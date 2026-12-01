/**
 * 工具层契约测试。
 *
 * 这里锁的是两件在真机上翻过车的事：
 * 1. 模型读到的是 `render()` 产出的文本，不是返回对象——所以每个工具的首行必须是
 *    可解析的 `k=v` 状态行，否则"成功没有"只能靠中文措辞去猜。
 * 2. 返回值必须能无损往返 JSON，否则运行时会整次拒绝（`value is not lossless JSON`）。
 *
 * 依赖 `@deepseek-ai/dsh-tools`（devDependency）提供真实的 `defineTool`；
 * 版本与宿主未必一致，所以这里只断言形状契约，不断言宿主内部行为。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

import { isLossless } from "../lib/json.js";
import { registerRosterTools } from "../lib/tools.js";
import { sha256Of, writeOrigin } from "../lib/origin.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const examples = path.join(root, "examples");

/** 用最小的假 ctx 注册工具，返回 name → tool 的映射。 */
function register(overrides = {}) {
  const { services = {}, remember = () => {}, favorite = () => {}, ...config } = overrides;
  const tools = new Map();
  const disposers = [];
  const ctx = {
    tools: {
      register(tool) {
        tools.set(tool.name, tool);
        return () => tools.delete(tool.name);
      },
    },
    effect(fn) {
      disposers.push(fn());
    },
    get(name) {
      return services[name];
    },
  };
  // remember 注入成空实现：测试不该把临时目录写进真实用户的全局偏好。
  registerRosterTools(
    ctx,
    { rosterDirs: ["rosters"], knownToolPolicies: [], agentTeamsStateDir: ".agent-teams", ...config },
    { version: "0.1.0" },
    { remember, favorite },
  );
  return { tools, disposers };
}

const exec = { agent: { session: { header: { cwd: root } } } };

/** 调一次工具，返回返回值与首行文本；顺带断言无损与渲染形状。 */
async function call(tools, name, args) {
  const tool = tools.get(name);
  assert.ok(tool, `未注册 ${name}`);
  const value = await tool.execute(args, exec);

  const losslessCheck = isLossless(value);
  assert.equal(losslessCheck.ok, true, `${name} 返回值不可无损往返：${losslessCheck.reason}`);

  const blocks = tool.output.render(args, value);
  assert.ok(Array.isArray(blocks) && blocks.length > 0, `${name} 必须渲染出内容块`);
  assert.equal(typeof blocks[0].text, "string");
  const firstLine = blocks[0].text.split("\n")[0];
  assert.match(firstLine, new RegExp(`^\\[${name}\\] `), `${name} 首行应是 [${name}] 状态行，实际：${firstLine}`);
  return { value, firstLine, text: blocks[0].text };
}

test("注册十四个工具，旧的六个能在 examples 上执行", async () => {
  const { tools } = register();
  assert.deepEqual([...tools.keys()].sort(), [
    "roster_adopt",
    "roster_capture",
    "roster_changes",
    "roster_compile",
    "roster_create",
    "roster_diff",
    "roster_index",
    "roster_iterate",
    "roster_list",
    "roster_search",
    "roster_show",
    "roster_space",
    "roster_team",
    "roster_verify",
  ]);

  const list = await call(tools, "roster_list", { path: examples });
  assert.match(list.firstLine, /total=2/);
  assert.match(list.firstLine, /ok=2/);

  const show = await call(tools, "roster_show", { ref: "core-review", path: examples });
  assert.match(show.firstLine, /found=true/);
  assert.match(show.firstLine, /members=3/);

  const create = await call(tools, "roster_create", { ref: "research", path: examples });
  assert.match(create.firstLine, /ok=true/);
  assert.match(create.firstLine, /calls=2/);
  // v2 库里的档案也要拿得到内容哈希：少了 #sha，团队溯源只能对到"哪一版"，对不到"哪一份"。
  assert.match(create.value.text, /roster:research@\d+\.\d+\.\d+#[0-9a-f]{8}/);

  const verify = await call(tools, "roster_verify", { path: examples, stateDir: path.join(root, "test", "no-such-state") });
  assert.match(verify.firstLine, /state=unavailable/);
  assert.match(verify.firstLine, /missing=5/);
});

test("roster_compile：平铺库（没有 space.yaml）也该正常返回，而不是在最后一行崩掉", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "flat-compile-"));
  cpSync(examples, lib, { recursive: true });
  rmSync(path.join(lib, "space.yaml"));
  const { tools } = register();
  const { text, value } = await call(tools, "roster_compile", { ref: "core-review", path: lib });
  assert.equal(value.ok, true);
  assert.match(text, /平铺库，无 space\.yaml/);
});

test("新工具：空间、搜索、编译预览、更新检查、建团队", async () => {
  const { tools } = register();

  const space = await call(tools, "roster_space", { path: examples });
  assert.match(space.firstLine, /space=examples/);
  assert.match(space.firstLine, /layout=monorepo/);
  assert.equal(space.value.missing.length, 0);

  const found = await call(tools, "roster_search", { query: "review", path: examples, remote: false });
  assert.match(found.firstLine, /hits=\d+/);
  assert.ok(Array.isArray(found.value.results));

  const preview = await call(tools, "roster_compile", { ref: "core-review", path: examples });
  assert.match(preview.firstLine, /id=core-review/);
  assert.equal(preview.value.ok, true);

  const changes = await call(tools, "roster_changes", { path: examples, refresh: false });
  assert.match(changes.firstLine, /ok=false|ok=true/);

  // 没有 sessionController 时如实报 unavailable，而不是假装建了团队。
  const team = await call(tools, "roster_team", { id: "core-review", path: examples });
  assert.equal(team.value.ok, false);
  assert.match(team.firstLine, /ok=false/);

  // existing 模式缺 sessionId 时先拦住，不去碰 sessionController。
  const noSession = await call(tools, "roster_team", { id: "core-review", mode: "existing", path: examples });
  assert.equal(noSession.value.code, "missing-session");

  // 索引：collection 上要能看出本机有没有对应副本（这里没拉过，就是 false）。
  const index = await call(tools, "roster_index", {});
  assert.equal(index.value.collections.length > 0, true);
  assert.equal(index.value.collections[0].pulled.present, false);
});

test("roster_team：引擎与模型入参都透传，未知模型先拦", async () => {
  const calls = [];
  const sessionController = {
    async create(request) {
      calls.push(["create", request]);
      return { sessionId: "session-test" };
    },
    async rename(request) {
      calls.push(["rename", request]);
      return { title: request.title };
    },
    async selectModel(request) {
      calls.push(["selectModel", request]);
      return { selected: { provider: request.provider, model: request.model, reasoningEffort: request.reasoningEffort ?? "" } };
    },
    async prompt(request, signal) {
      signal.throwIfAborted();
      calls.push(["prompt", request]);
      return {};
    },
    async list() {
      return { items: [] };
    },
  };
  const llm = {
    listProviders: () => [{ id: "tsing", displayName: "Tsing" }],
    listModels: async () => [{ id: "deepseek-v4.1-flash", name: "flash" }],
  };
  const workspaceRegistry = { list: () => [{ id: "ws-1", path: root, title: "示例" }] };
  const favorites = [];
  const { tools } = register({
    services: { sessionController, llm, workspaceRegistry },
    favorite: (dir, ids) => favorites.push([dir, ids]),
  });

  const ok = await call(tools, "roster_team", {
    id: "core-review",
    path: examples,
    target: "agent-teams",
    model: { provider: "tsing", model: "deepseek-v4.1-flash" },
    sessionName: "probe-team",
  });
  assert.equal(ok.value.ok, true);
  assert.equal(ok.value.target, "agent-teams");
  assert.match(ok.value.text, /团队引擎：agent-teams/);
  assert.match(ok.value.text, /队长模型：tsing\/deepseek-v4\.1-flash/);
  // 注入根必须是传进来的 path，而不是它的上一层：早先这里记成 cwd，注入层静默失配。
  assert.equal(ok.value.rosterRoot, path.resolve(examples));
  // 从档案建团即收藏：否则档案页（默认只看收藏）里刚用过的档案反而看不见。
  assert.deepEqual(favorites, [[path.resolve(examples), ["core-review"]]]);
  const selection = calls.find((entry) => entry[0] === "selectModel");
  assert.ok(selection, "必须真的切模型");
  assert.equal(selection[1].provider, "tsing");
  assert.equal(selection[1].model, "deepseek-v4.1-flash");

  // 第二个引擎已删：任何非白名单目标都必须明确拒绝，不能静默按默认建团。
  const rejected = await call(tools, "roster_team", { id: "core-review", path: examples, target: "experimental-agent-team" });
  assert.equal(rejected.value.ok, false);
  assert.equal(rejected.value.code, "unknown-target");

  const bad = await call(tools, "roster_team", {
    id: "core-review",
    path: examples,
    model: { provider: "tsing", model: "no-such-model" },
  });
  assert.equal(bad.value.ok, false);
  assert.equal(bad.value.code, "model-unavailable");
  assert.match(bad.value.text, /本部署不服务 tsing\/no-such-model/);
});

test("找不到档案时也是同一套状态行，而不是自由文本", async () => {
  const { tools } = register();
  const show = await call(tools, "roster_show", { ref: "no-such-roster", path: examples });
  assert.equal(show.value.found, false);
  assert.match(show.firstLine, /found=false/);

  const create = await call(tools, "roster_create", { ref: "no-such-roster", path: examples });
  assert.equal(create.value.ok, false);
  assert.match(create.firstLine, /ok=false/);
});

test("显式 path 覆盖配置目录（真机回归点）", async () => {
  const { tools } = register();
  const byDefault = await call(tools, "roster_list", {});
  assert.equal(byDefault.value.rootDir, path.resolve(root, "rosters"), "默认应走配置的 rosters");

  const overridden = await call(tools, "roster_list", { path: examples });
  assert.equal(overridden.value.rootDir, path.resolve(examples));
  assert.match(overridden.firstLine, /total=2/);
});

test("释放后不残留工具", () => {
  const { tools, disposers } = register();
  assert.equal(tools.size, 14);
  for (const dispose of disposers) dispose();
  assert.equal(tools.size, 0);
});

test("roster_index 能真的跑起来：工具体里引用的函数都 import 了", async () => {
  // 这条针对 0.10.2 的事故：execute() 里用了 loadRemotePanel / fetchCollection，
  // 文件顶部却没 import，模块加载期不报错，一调用就 ReferenceError。
  const { tools } = register({ indexes: false });
  const { value, firstLine } = await call(tools, "roster_index", {});
  assert.match(firstLine, /^\[roster_index\] /);
  assert.deepEqual(value.collections, []);
  assert.deepEqual(value.indexes, []);
});

test("队长核对：会话实际模型与档案声明不一致时，如实报 differ（不拿部署默认值冒充）", async () => {
  const stateDir = mkdtempSync(path.join(tmpdir(), "dsh-captain-session-"));
  mkdirSync(path.join(stateDir, "demo"), { recursive: true });
  writeFileSync(
    path.join(stateDir, "demo", "team.json"),
    JSON.stringify(
      {
        id: "demo",
        name: "demo",
        phase: "ready",
        description: "roster:core-review@1.2.0",
        captainSessionId: "session-1",
        members: [],
        tasks: [],
      },
      null,
      2,
    ),
  );
  const services = {
    sessionController: {
      async list() {
        return {
          items: [
            {
              sessionId: "session-1",
              origin: "main",
              cwd: root,
              updatedAt: 1,
              running: false,
              blank: false,
              projections: {
                values: {
                  modelSelection: {
                    lastUsed: { provider: "deepseek", model: "deepseek-v4-pro", reasoningEffort: "high" },
                  },
                },
              },
            },
          ],
        };
      },
    },
  };
  const { tools } = register({ services });
  const { value } = await call(tools, "roster_verify", { ref: "core-review", path: examples, stateDir });
  const captain = value.captain.find((item) => item.rosterId === "core-review");
  assert.ok(captain !== undefined);
  const model = captain.checks.find((item) => item.field === "session.model");
  assert.equal(model.status, "differ");
  assert.equal(model.declared, "deepseek-flash");
  assert.equal(model.actual, "deepseek-v4-pro");
});

test("roster_verify：空库且没给 path 时，提示改用 path=", async () => {
  const { tools } = register();
  const { text } = await call(tools, "roster_verify", { ref: "money-lab" });
  assert.match(text, /没有档案或成员叫 "money-lab"/);
  assert.match(text, /path=/);
});

test("roster_verify：没注入时说出真实原因（找不到档案根），不再把所有情况都算成“会话太老”", async () => {
  const { installCaptainInjector, markCaptainCandidate, resetCaptainInjector } = await import("../lib/captain-inject.js");
  resetCaptainInjector();
  const stateDir = mkdtempSync(path.join(tmpdir(), "dsh-captain-miss-"));
  mkdirSync(path.join(stateDir, "demo"), { recursive: true });
  writeFileSync(
    path.join(stateDir, "demo", "team.json"),
    JSON.stringify(
      { id: "demo", name: "demo", phase: "ready", description: "roster:core-review@1.2.0", captainSessionId: "session-miss", members: [], tasks: [] },
      null,
      2,
    ),
  );
  const handlers = new Map();
  let dispose = () => {};
  try {
    // 注入层只认配置根，而这里配的是空的——正是用户踩到的形态。
    dispose = installCaptainInjector(
      { on: (name, fn) => handlers.set(name, fn), off: () => {} },
      { agentTeamsStateDir: stateDir },
      { roots: () => [], watchIntervalMs: 5, watchTimeoutMs: 50 },
    );
    markCaptainCandidate("session-miss", { rosterRoot: "" });
    handlers.get("agent/created")?.({
      agent: {
        id: "session-miss",
        session: { header: { cwd: root } },
        ctx: { systemPrompt: { section: () => () => {}, getSectionOrder: () => 0 } },
      },
    });
    // 团队匹配要读会话列表；注入层的 miss 记录与它无关，但 verify 会先取会话。
    const { tools } = register({ services: { sessionController: { list: async () => ({ items: [] }) } } });
    const { text, value } = await call(tools, "roster_verify", { ref: "core-review", path: examples, stateDir });
    assert.match(text, /找不到档案目录/);
    const captain = value.captain.find((item) => item.rosterId === "core-review");
    assert.equal(captain.personaMiss.reason, "roster-not-found");
  } finally {
    dispose();
    resetCaptainInjector();
  }
});

test("roster_space：有账本时自带更新摘要（refresh:false 不连远端）", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "space-changes-"));
  cpSync(examples, lib, { recursive: true });
  const text = readFileSync(path.join(lib, "space.yaml"), "utf8");
  writeOrigin(lib, {
    origin: { repo: "dsh-agent-roster/agent-roster-examples", ref: "main", path: "" },
    commit: "abc1234",
    files: { "space.yaml": { sha256: sha256Of(text), blob: "b1" } },
  });
  const { tools } = register();
  const { value } = await call(tools, "roster_space", { path: lib, refresh: false });
  assert.ok(value.changes, "有账本时应带出 changes");
  assert.equal(value.changes.summary.clean, 1);
  assert.equal(value.changes.pending, 0);
  assert.match(value.text, /更新：待快进 0/);
});

test("roster_iterate：档案里的交接指南会排进起始消息，并与本次步骤、系统补充一起下发", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-guide-"));
  cpSync(examples, lib, { recursive: true });
  const file = path.join(lib, "rosters/core-review/roster.yaml");
  // examples 自带 handover：把其中一条换成可断言的标记，避免再插一个重复键。
  const text = readFileSync(file, "utf8").replace("先读角色正文里的闸序与验收标准", "先读 core-review 的 review 清单");
  writeFileSync(file, text);

  const prompts = [];
  const sessionController = {
    async create() {
      return { sessionId: "session-iter" };
    },
    async rename(request) {
      return { title: request.title };
    },
    async selectModel() {
      return { selected: {} };
    },
    async prompt(request, signal) {
      signal.throwIfAborted();
      prompts.push(request.content?.[0]?.text ?? "");
      return {};
    },
    async list() {
      return { items: [] };
    },
  };
  const workspaceRegistry = { list: () => [{ id: "ws-1", path: lib, title: "示例" }] };
  const { tools } = register({ services: { sessionController, workspaceRegistry } });
  const { value } = await call(tools, "roster_iterate", {
    id: "core-review",
    path: lib,
    mode: "new",
    sessionName: "iter-1",
    capture: false,
    handover: { steps: [{ kind: "note", detail: "把旧会话的读数贴过来" }] },
  });
  assert.equal(value.ok, true);
  const sent = prompts[0] ?? "";
  assert.match(sent, /档案里的交接指南（换代时先读；这是指导，不是动作脚本）/);
  assert.match(sent, /先读 core-review 的 review 清单/);
  assert.match(sent, /交接清单/);
  assert.match(sent, /系统级迭代补充/);
  // 档案指南排在本次步骤之前。
  assert.ok(sent.indexOf("档案里的交接指南") < sent.indexOf("交接清单"));
});

test("roster_capture：把运行时差异算出来，默认不写回", async () => {
  const stateDir = mkdtempSync(path.join(tmpdir(), "capture-state-"));
  mkdirSync(path.join(stateDir, "demo"), { recursive: true });
  writeFileSync(
    path.join(stateDir, "demo", "team.json"),
    JSON.stringify({
      id: "demo",
      name: "demo",
      phase: "running",
      description: "roster:core-review@1.0.0#abc12345",
      captainSessionId: "session-1",
      members: [
        { name: "lead", role: "队长", provider: "deepseek-official", model: "deepseek-v4-pro", reasoningEffort: "high", executionPrompt: "runtime text" },
      ],
    }),
  );
  const { tools } = register();
  const { text, value } = await call(tools, "roster_capture", { id: "core-review", path: examples, stateDir });
  assert.match(text, /^\[roster_capture\] /);
  assert.match(text, /differ=1/);
  assert.match(text, /deepseek-v4-pro/);
  assert.match(text, /人设/);
  assert.ok(value.written === null || value.written.length === 0);
  assert.ok(value.summary.differ > 0);

  // 写回必须在副本上做：仓库里的 examples 是只读夹具。
  const lib = mkdtempSync(path.join(tmpdir(), "capture-lib-"));
  const { cpSync } = await import("node:fs");
  cpSync(examples, lib, { recursive: true });
  const applied = await call(tools, "roster_capture", { id: "core-review", path: lib, stateDir, apply: true });
  assert.match(applied.firstLine, /^\[roster_capture\] /);
  assert.ok(Array.isArray(applied.value.written.written) && applied.value.written.written.length > 0, applied.text);
});

test("roster_capture：默认把「可写回什么」问出来；设置打开后直接写回", async () => {
  const stateDir = mkdtempSync(path.join(tmpdir(), "capture-ask-"));
  mkdirSync(path.join(stateDir, "demo"), { recursive: true });
  writeFileSync(
    path.join(stateDir, "demo", "team.json"),
    JSON.stringify({
      id: "demo",
      name: "demo",
      phase: "running",
      description: "roster:core-review@1.0.0#abc12345",
      captainSessionId: "session-1",
      members: [
        { name: "lead", role: "core-review-lead@1.0.0", provider: "deepseek-official", model: "deepseek-v4-pro", reasoningEffort: "high", executionPrompt: "runtime text" },
      ],
    }),
  );
  const { cpSync } = await import("node:fs");
  const lib = mkdtempSync(path.join(tmpdir(), "capture-ask-lib-"));
  cpSync(examples, lib, { recursive: true });

  const { tools } = register();
  const asked = await call(tools, "roster_capture", { id: "core-review", path: lib, stateDir });
  assert.equal(asked.value.needsConfirmation, true);
  assert.ok(Array.isArray(asked.value.pending) && asked.value.pending.length > 0);
  assert.match(asked.text, /apply: true/);
  assert.match(asked.text, /captureAutoApply/);

  const auto = register({ captureAutoApply: true });
  const applied = await call(auto.tools, "roster_capture", { id: "core-review", path: lib, stateDir });
  assert.ok(applied.value.written.written.length > 0);
  assert.equal(applied.value.needsConfirmation, false);
  assert.match(applied.text, /captureAutoApply/);
});

test("roster_capture：remember:true 优先改配置，写不进配置就写库偏好", async () => {
  const { cpSync } = await import("node:fs");
  const stateDir = mkdtempSync(path.join(tmpdir(), "capture-remember-"));
  mkdirSync(path.join(stateDir, "demo"), { recursive: true });
  writeFileSync(
    path.join(stateDir, "demo", "team.json"),
    JSON.stringify({
      id: "demo",
      name: "demo",
      phase: "running",
      description: "roster:core-review@1.0.0#abc12345",
      captainSessionId: "session-1",
      members: [
        { name: "lead", role: "core-review-lead@1.0.0", provider: "deepseek-official", model: "deepseek-v4-pro", reasoningEffort: "high", executionPrompt: "runtime text" },
      ],
    }),
  );
  const edits = [];
  const configEditor = {
    entries: () => [{ id: "agent-roster", name: "@stofone/dsh-agent-roster" }],
    async edit(entry, change) {
      edits.push(change({}, {}));
    },
  };
  const libA = mkdtempSync(path.join(tmpdir(), "capture-remember-a-"));
  cpSync(examples, libA, { recursive: true });
  const withEditor = register({ services: { configEditor } });
  const saved = await call(withEditor.tools, "roster_capture", { id: "core-review", path: libA, stateDir, apply: true, remember: true });
  assert.equal(saved.value.remembered, "config");
  assert.equal(edits.length, 1);
  assert.equal(edits[0].captureAutoApply, true);

  const libB = mkdtempSync(path.join(tmpdir(), "capture-remember-b-"));
  cpSync(examples, libB, { recursive: true });
  const noEditor = register();
  const fellBack = await call(noEditor.tools, "roster_capture", { id: "core-review", path: libB, stateDir, apply: true, remember: true });
  assert.equal(fellBack.value.remembered, "library");
  const prefs = JSON.parse(readFileSync(path.join(libB, ".dsh-roster-preferences.json"), "utf8"));
  assert.equal(prefs.captureAutoApply, true);
});

test("roster_iterate：有可写回差异时先问，不建会话；capture:false 才继续", async () => {
  const { cpSync } = await import("node:fs");
  const lib = mkdtempSync(path.join(tmpdir(), "iterate-ask-lib-"));
  const stateDir = mkdtempSync(path.join(tmpdir(), "iterate-ask-state-"));
  const ws = mkdtempSync(path.join(tmpdir(), "iterate-ask-ws-"));
  cpSync(examples, lib, { recursive: true });
  mkdirSync(path.join(stateDir, "old-team"), { recursive: true });
  writeFileSync(
    path.join(stateDir, "old-team", "team.json"),
    JSON.stringify({
      id: "old-team",
      name: "old-team",
      phase: "running",
      description: "roster:core-review@1.0.0#abc12345",
      captainSessionId: "session-old",
      members: [
        { name: "lead", role: "core-review-lead@1.0.0", provider: "deepseek-official", model: "deepseek-v4-pro", reasoningEffort: "high", executionPrompt: "runtime text" },
      ],
    }),
  );
  const calls = [];
  const sessionController = {
    async list() { return { items: [] }; },
    async create(request) { calls.push(["create", request]); return { sessionId: "session-new" }; },
    async rename(request) { calls.push(["rename", request]); return {}; },
    async selectModel(request) { calls.push(["selectModel", request]); return {}; },
    async prompt(request, signal) { signal.throwIfAborted(); calls.push(["prompt", request]); return {}; },
  };
  const { tools } = register({
    services: { sessionController, workspaceRegistry: { list: () => [{ id: "ws-1", path: ws, title: "ws" }] } },
    agentTeamsStateDir: stateDir,
  });

  const asked = await call(tools, "roster_iterate", { id: "core-review", path: lib, stateDir, mode: "new", sessionName: "next", workspace: ws });
  assert.equal(asked.value.needsConfirmation, true);
  assert.equal(asked.value.sessionId, null);
  assert.equal(calls.filter((item) => item[0] === "create").length, 0);
  assert.match(asked.text, /capture: true/);

  const skipped = await call(tools, "roster_iterate", { id: "core-review", path: lib, stateDir, mode: "new", sessionName: "next", capture: false, workspace: ws });
  assert.equal(skipped.value.sessionId, "session-new");
  assert.equal(calls.filter((item) => item[0] === "create").length, 1);
});

test("roster_iterate：旧团队按溯源匹配，交接清单落盘并附进起始消息", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iterate-lib-"));
  const stateDir = mkdtempSync(path.join(tmpdir(), "iterate-state-"));
  const ws = mkdtempSync(path.join(tmpdir(), "iterate-ws-"));
  const { cpSync } = await import("node:fs");
  cpSync(examples, lib, { recursive: true });
  mkdirSync(path.join(stateDir, "old-team"), { recursive: true });
  writeFileSync(
    path.join(stateDir, "old-team", "team.json"),
    JSON.stringify({
      id: "old-team",
      name: "old-team",
      phase: "running",
      description: "roster:core-review@1.0.0#abc12345",
      captainSessionId: "session-old",
      members: [],
    }),
  );
  const calls = [];
  const sessionController = {
    async list() { return { items: [] }; },
    async create(request) { calls.push(["create", request]); return { sessionId: "session-new" }; },
    async rename(request) { calls.push(["rename", request]); return {}; },
    async selectModel(request) { calls.push(["selectModel", request]); return {}; },
    async prompt(request, signal) { signal.throwIfAborted(); calls.push(["prompt", request]); return {}; },
  };
  const { tools } = register({
    services: {
      sessionController,
      workspaceRegistry: { list: () => [{ id: "ws-1", path: ws, title: "ws" }] },
    },
    agentTeamsStateDir: stateDir,
  });
  const { text, value } = await call(tools, "roster_iterate", {
    id: "core-review",
    path: lib,
    stateDir,
    mode: "new",
    sessionName: "core-review-next",
    teamName: "core-review-next",
    workspace: ws,
    handover: { steps: [{ kind: "note", detail: "先看一遍差异" }] },
  });
  assert.match(text, /^\[roster_iterate\] /);
  assert.match(text, /交接清单/);
  assert.equal(value.sessionId, "session-new");
  assert.ok(value.handover.file.endsWith(".json"));
  const promptCall = calls.find((item) => item[0] === "prompt");
  assert.match(promptCall[1].content[0].text, /交接清单/);
  assert.match(promptCall[1].content[0].text, /系统级迭代补充/);
});

test("roster_iterate：handover.summary 是唯一上下文载体，写进起始消息并落盘", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-summary-"));
  const stateDir = mkdtempSync(path.join(tmpdir(), "iter-summary-state-"));
  const ws = mkdtempSync(path.join(tmpdir(), "iter-summary-ws-"));
  cpSync(examples, lib, { recursive: true });
  const calls = [];
  const sessionController = {
    async create() { return { sessionId: "session-summary" }; },
    async selectModel() { return { selected: {} }; },
    async prompt(request, signal) { signal.throwIfAborted(); calls.push(["prompt", request]); return {}; },
    async list() { return { items: [] }; },
  };
  const { tools } = register({
    services: { sessionController, workspaceRegistry: { list: () => [{ id: "ws-1", path: ws, title: "ws" }] } },
    agentTeamsStateDir: stateDir,
  });
  const { text, value } = await call(tools, "roster_iterate", {
    id: "core-review",
    path: lib,
    stateDir,
    mode: "new",
    sessionName: "core-review-summary",
    capture: false,
    workspace: ws,
    handover: { summary: "做到 0.7 了，卡在验证脚本超时；结论：不要重跑全量。" },
  });
  assert.equal(value.ok, true);
  assert.equal(value.handover.steps, 0);
  assert.ok(value.handover.summaryChars > 0);
  assert.match(text, /上下文：新会话没有旧会话的对话记录/);
  const sent = calls.find((item) => item[0] === "prompt")[1].content[0].text;
  assert.match(sent, /交接摘要（来自旧会话/);
  assert.match(sent, /卡在验证脚本超时/);
  assert.doesNotMatch(sent, /交接清单（这些动作不在档案里/);
});

test("roster_iterate：为每名成员生成上下文包，上一代的总结随首个任务注入", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-members-"));
  const stateDir = mkdtempSync(path.join(tmpdir(), "iter-members-state-"));
  const ws = mkdtempSync(path.join(tmpdir(), "iter-members-ws-"));
  cpSync(examples, lib, { recursive: true });
  writeTeamFixture(stateDir, {
    id: "members-team",
    name: "members-team",
    phase: "running",
    description: "roster:core-review@1.0.0#abc12345",
    captainSessionId: "session-members",
    members: [
      { id: "sess-dev-1", name: "reviewer", role: "reviewer", status: "idle" },
      { id: "", name: "helper", role: "helper", status: "idle" },
    ],
    tasks: [{ id: "t1", subject: "审一遍入职流程", status: "completed", assignee: "reviewer", updatedAt: 2, output: "结论：缺回滚步骤" }],
  });
  const calls = [];
  const sessionController = {
    async create() { return { sessionId: "session-next" }; },
    async selectModel() { return { selected: {} }; },
    async prompt(request, signal) { signal.throwIfAborted(); calls.push(["prompt", request]); return {}; },
    async list() { return { items: [] }; },
  };
  const { tools } = register({
    services: { sessionController, workspaceRegistry: { list: () => [{ id: "ws-1", path: ws, title: "ws" }] } },
    agentTeamsStateDir: stateDir,
  });
  const { text, value } = await call(tools, "roster_iterate", {
    id: "core-review",
    path: lib,
    stateDir,
    mode: "new",
    sessionName: "core-review-members",
    capture: false,
    workspace: ws,
    handover: { members: [{ name: "reviewer", summary: "上一代查过入职流程，只差回滚" }] },
  });
  assert.equal(value.ok, true);
  assert.equal(value.handover.members, 2);
  assert.match(text, /2 名成员包/);
  const sent = calls.find((item) => item[0] === "prompt")[1].content[0].text;
  assert.match(sent, /成员上下文（来自旧团队 members-team，2 名成员/);
  assert.match(sent, /投递方式：`agent_teams_add_member` 之后，逐个成员发一条消息/);
  assert.match(sent, /上一代查过入职流程，只差回滚/);
  assert.match(sent, /agent_teams_send_message\(\{ to: "reviewer", content: "你的上一代交接包：/);
  // 包落盘：文件存在、里面有总结与任务回执
  const packetFile = sent.match(/你的上一代交接包：([^。]+。?md)/)[1].trim();
  const packetText = readFileSync(packetFile, "utf8");
  assert.match(packetText, /# 上一代交接包：reviewer/);
  assert.match(packetText, /上一代查过入职流程，只差回滚/);
  assert.match(packetText, /### t1 审一遍入职流程（completed）/);
  assert.match(packetText, /结论：缺回滚步骤/);
  assert.match(sent, /helper（idle）：未写总结/);
});

/** 写一份最小的团队状态（只放迭代要读的字段）。 */
function writeTeamFixture(stateDir, team) {
  mkdirSync(path.join(stateDir, team.id), { recursive: true });
  writeFileSync(path.join(stateDir, team.id, "team.json"), JSON.stringify(team, null, 2));
}

test("roster_iterate：多支队都声称来自同一份档案时拒绝，不猜换代哪一支", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-amb-"));
  const stateDir = mkdtempSync(path.join(tmpdir(), "iter-amb-state-"));
  const ws = mkdtempSync(path.join(tmpdir(), "iter-amb-ws-"));
  cpSync(examples, lib, { recursive: true });
  for (const id of ["core-review-a", "core-review-b"]) {
    writeTeamFixture(stateDir, { id, name: id, phase: "running", description: "roster:core-review@1.0.0#abc12345", captainSessionId: `session-${id}`, members: [], tasks: [] });
    // 第一支队写完就被第二支队覆盖同一目录 → 这里显式写两次不同目录名
  }
  const sessionController = {
    async create() { return { sessionId: "session-amb" }; },
    async selectModel() { return { selected: {} }; },
    async prompt() { return {}; },
    async list() { return { items: [] }; },
  };
  const { tools } = register({ services: { sessionController, workspaceRegistry: { list: () => [{ id: "ws-1", path: ws, title: "ws" }] } }, agentTeamsStateDir: stateDir });
  const { value } = await call(tools, "roster_iterate", { id: "core-review", path: lib, stateDir, mode: "new", capture: false });
  assert.equal(value.ok, false);
  assert.equal(value.code, "ambiguous-team");
  assert.deepEqual(value.teams.sort(), ["core-review-a", "core-review-b"]);
});

test("roster_iterate：没传 mode 时先问落点，不建会话、不改档案", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-ask-mode-"));
  cpSync(examples, lib, { recursive: true });
  const calls = [];
  const sessionController = {
    async create() { calls.push("create"); return { sessionId: "session-x" }; },
    async prompt() { calls.push("prompt"); return {}; },
    async list() { return { items: [] }; },
  };
  const { tools } = register({ services: { sessionController } });
  const asked = await call(tools, "roster_iterate", { id: "core-review", path: lib });
  assert.equal(asked.value.ok, true);
  assert.equal(asked.value.needsConfirmation, true);
  assert.deepEqual(asked.value.options, ["new", "session"]);
  assert.equal(calls.length, 0);
  assert.match(asked.text, /mode: "new"/);
  assert.match(asked.text, /remember: true/);
});

test("roster_iterate：session 模式遇到别的档案的团队时拒绝，不归档别人的队", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-other-lib-"));
  const stateDir = mkdtempSync(path.join(tmpdir(), "iter-other-state-"));
  cpSync(examples, lib, { recursive: true });
  writeTeamFixture(stateDir, {
    id: "other-team",
    name: "other-team",
    phase: "running",
    description: "roster:other-roster@1.0.0#deadbeef",
    captainSessionId: "session-live",
    members: [],
  });
  const { tools } = register({ services: { sessionController: { async list() { return { items: [] }; } } }, agentTeamsStateDir: stateDir });
  const blocked = await call(tools, "roster_iterate", {
    id: "core-review",
    path: lib,
    stateDir,
    mode: "session",
    sessionId: "session-live",
    capture: false,
  });
  assert.equal(blocked.value.ok, false);
  assert.equal(blocked.value.code, "session-leads-other-team");
  assert.match(blocked.text, /other-roster/);
});

test("roster_iterate：session 模式已有同源团队时先问是否归档，不动手", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-archive-ask-"));
  const stateDir = mkdtempSync(path.join(tmpdir(), "iter-archive-state-"));
  cpSync(examples, lib, { recursive: true });
  writeTeamFixture(stateDir, {
    id: "live-team",
    name: "live-team",
    phase: "running",
    description: "roster:core-review@1.0.0#abc12345",
    captainSessionId: "session-live",
    members: [],
  });
  const calls = [];
  const sessionController = {
    async create() { calls.push("create"); return { sessionId: "session-y" }; },
    async prompt() { calls.push("prompt"); return {}; },
    async list() { return { items: [] }; },
  };
  const { tools } = register({ services: { sessionController }, agentTeamsStateDir: stateDir });
  const asked = await call(tools, "roster_iterate", {
    id: "core-review",
    path: lib,
    stateDir,
    mode: "session",
    sessionId: "session-live",
    capture: false,
  });
  assert.equal(asked.value.needsConfirmation, true);
  assert.equal(asked.value.team, "live-team");
  assert.equal(calls.length, 0);
  assert.match(asked.text, /agent_teams_delete/);
  assert.match(asked.text, /archiveOld: true/);
});

test("roster_iterate：归档确认后在同一会话重建，起始消息第一步调 agent_teams_delete，并记住选择", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-archive-run-"));
  const stateDir = mkdtempSync(path.join(tmpdir(), "iter-archive-run-state-"));
  cpSync(examples, lib, { recursive: true });
  writeTeamFixture(stateDir, {
    id: "live-team",
    name: "live-team",
    phase: "running",
    description: "roster:core-review@1.0.0#abc12345",
    captainSessionId: "session-live",
    members: [],
  });
  const calls = [];
  const sessionController = {
    async create() { calls.push(["create"]); return { sessionId: "session-z" }; },
    async selectModel() { return { selected: {} }; },
    async prompt(request, signal) { signal.throwIfAborted(); calls.push(["prompt", request]); return {}; },
    async list() { return { items: [] }; },
  };
  const patches = [];
  const configEditor = {
    entries: () => [{ name: "@stofone/dsh-agent-roster", config: {} }],
    async edit(entry, mutate) { patches.push(mutate(entry.config)); },
  };
  const { tools } = register({ services: { sessionController, configEditor }, agentTeamsStateDir: stateDir });
  const { text, value } = await call(tools, "roster_iterate", {
    id: "core-review",
    path: lib,
    stateDir,
    mode: "session",
    sessionId: "session-live",
    archiveOld: true,
    capture: false,
    remember: true,
  });
  assert.equal(value.ok, true);
  assert.equal(value.sessionId, "session-live");
  assert.equal(calls.filter((item) => item[0] === "create").length, 0);
  assert.match(text, /已排队归档旧团队：live-team/);
  assert.doesNotMatch(text, /已归档旧团队/);
  assert.equal(value.archiveQueued, true);
  assert.equal(value.archivedNow, false);
  const sent = calls.find((item) => item[0] === "prompt")[1].content[0].text;
  assert.match(sent, /agent_teams_delete/);
  assert.ok(sent.indexOf("agent_teams_delete") < sent.indexOf("档案里的交接指南"));
  assert.equal(patches.length, 1);
  assert.equal(patches[0].iterateArchive, "replace");
  assert.equal(patches[0].iterateMode, "session");
});

test("roster_iterate：配置 iterateMode=new 时不再询问，直接新开会话", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-config-new-"));
  const ws = mkdtempSync(path.join(tmpdir(), "iter-config-new-ws-"));
  cpSync(examples, lib, { recursive: true });
  const calls = [];
  const sessionController = {
    async create() { calls.push("create"); return { sessionId: "session-cfg" }; },
    async rename() { return {}; },
    async selectModel() { return { selected: {} }; },
    async prompt() { return {}; },
    async list() { return { items: [] }; },
  };
  const { tools } = register({
    services: { sessionController, workspaceRegistry: { list: () => [{ id: "ws-1", path: ws, title: "ws" }] } },
    iterateMode: "new",
  });
  const done = await call(tools, "roster_iterate", { id: "core-review", path: lib, sessionName: "cfg-next", capture: false, workspace: ws });
  assert.equal(done.value.ok, true);
  assert.equal(done.value.sessionId, "session-cfg");
  assert.equal(calls.filter((item) => item === "create").length, 1);
});

test("roster_iterate：一个会话同时领导两支队时拒绝，不猜该归档哪一支", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-multi-lib-"));
  const stateDir = mkdtempSync(path.join(tmpdir(), "iter-multi-state-"));
  cpSync(examples, lib, { recursive: true });
  for (const id of ["team-a", "team-b"]) {
    writeTeamFixture(stateDir, {
      id,
      name: id,
      phase: "running",
      description: "roster:core-review@1.0.0#abc12345",
      captainSessionId: "session-live",
      members: [],
    });
  }
  const { tools } = register({ services: { sessionController: { async list() { return { items: [] }; } } }, agentTeamsStateDir: stateDir });
  const blocked = await call(tools, "roster_iterate", {
    id: "core-review",
    path: lib,
    stateDir,
    mode: "session",
    sessionId: "session-live",
    capture: false,
  });
  assert.equal(blocked.value.ok, false);
  assert.equal(blocked.value.code, "session-leads-multiple-teams");
  assert.deepEqual(blocked.value.teams, ["team-a", "team-b"]);
});

test("roster_iterate：档案不在任何工作区内时不兜底，直接拒绝并列出可选工作区（issue #61）", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-unresolved-lib-"));
  const ws = mkdtempSync(path.join(tmpdir(), "iter-unresolved-ws-"));
  cpSync(examples, lib, { recursive: true });
  const calls = [];
  const sessionController = {
    async create() { calls.push("create"); return { sessionId: "session-should-not-exist" }; },
    async rename() { return {}; },
    async selectModel() { return { selected: {} }; },
    async prompt() { return {}; },
    async list() { return { items: [] }; },
  };
  const { tools } = register({
    services: { sessionController, workspaceRegistry: { list: () => [{ id: "ws-1", path: ws, title: "money" }] } },
  });
  const { text, value } = await call(tools, "roster_iterate", { id: "core-review", path: lib, mode: "new", capture: false });
  assert.equal(value.ok, false);
  assert.equal(value.code, "workspace-unresolved");
  assert.equal(value.sessionId ?? null, null);
  assert.equal(calls.length, 0, "拒绝时不得建会话");
  assert.deepEqual(value.options, [{ workspaceId: "ws-1", title: "money", path: ws }]);
  assert.match(text, /不在任何工作区内/);
  assert.match(text, /money/);
});

test("roster_iterate：成功时回显落点（工作区 id/title/path 与 cwd）", async () => {
  const lib = mkdtempSync(path.join(tmpdir(), "iter-echo-lib-"));
  const ws = mkdtempSync(path.join(tmpdir(), "iter-echo-ws-"));
  cpSync(examples, lib, { recursive: true });
  let created = null;
  const sessionController = {
    async create(request) { created = request; return { sessionId: "session-echo" }; },
    async rename() { return {}; },
    async selectModel() { return { selected: {} }; },
    async prompt() { return {}; },
    async list() { return { items: [] }; },
  };
  const { tools } = register({
    services: { sessionController, workspaceRegistry: { list: () => [{ id: "ws-9", path: ws, title: "AxonGUI" }] } },
  });
  const { text, value } = await call(tools, "roster_iterate", {
    id: "core-review",
    path: lib,
    mode: "new",
    sessionName: "echo-next",
    capture: false,
    workspace: "AxonGUI",
  });
  assert.equal(value.ok, true);
  assert.deepEqual(value.workspace, { workspaceId: "ws-9", title: "AxonGUI", path: ws });
  // 宿主 SessionCreateRequest 里 workspaceId 与 cwd 互斥：给了工作区就不再传目录（lib/apply.js:388-392）。
  assert.equal(created?.workspaceId, "ws-9");
  assert.equal(created?.cwd, undefined);
  assert.match(text, /落点：AxonGUI（ws-9 · /);
});
