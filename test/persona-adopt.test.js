/**
 * 人设档案的「采纳」与「换代」：没有团队的会话也要有稳定人设。
 *
 * 锁两件事：
 * 1. `roster_adopt` 真的把同名 section 挂到调用它的会话上（每步重读），并记进账本——
 *    重启后按账本补挂，否则"采纳"只是一次性提示。
 * 2. 人设档案也能换代：摘要进交接文件，人设绑到目标会话，且**不建团队**。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import nodePath from "node:path";

import { CAPTAIN_SECTION } from "../lib/captain-inject.js";
import { bindingsFile, readBindings } from "../lib/persona-bindings.js";
import { registerRosterTools } from "../lib/tools.js";

function tempRoot() {
  return fs.mkdtempSync(nodePath.join(os.tmpdir(), "roster-adopt-"));
}

function write(file, text) {
  fs.mkdirSync(nodePath.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

/** 一座只有人设档案的库。 */
function makePersonaLibrary(lib, { id = "debugger", persona = "你是调试者：先复现，一次一个假设。" } = {}) {
  write(nodePath.join(lib, "rosters", id, "personas", "self.md"), persona);
  write(
    nodePath.join(lib, "rosters", id, "roster.yaml"),
    ["kind: dsh-agent-roster/roster@2", `id: ${id}`, "version: 1.0.0", "members: []", "captain:", "  persona: personas/self.md"].join("\n"),
  );
  return lib;
}

/** 假会话：只提供注入层与建会话/排提示真正用到的那几处。 */
function fakeAgent(sessionId = "session-a") {
  const sections = [];
  return {
    id: sessionId,
    session: { header: { cwd: process.cwd() } },
    ctx: {
      systemPrompt: {
        section(section) {
          sections.push(section);
          return () => {};
        },
        getSectionOrder() {
          return 0;
        },
      },
    },
    sections,
  };
}

function harness({ services = {} } = {}) {
  const tools = new Map();
  const ctx = {
    tools: {
      register(tool) {
        tools.set(tool.name, tool);
        return () => {};
      },
    },
    effect(fn) {
      fn();
    },
    get(name) {
      return services[name];
    },
  };
  return { ctx, tools };
}

test("roster_adopt：把同名 section 挂到调用它的会话，并把绑定写进账本", async () => {
  const home = tempRoot();
  const lib = makePersonaLibrary(tempRoot());
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  try {
    const { ctx, tools } = harness();
    registerRosterTools(ctx, { rosterDirs: [lib], agentTeamsStateDir: ".agent-teams" }, { version: "0.1.0" }, { remember: () => {}, favorite: () => {} });
    const agent = fakeAgent("session-adopt");
    const tool = tools.get("roster_adopt");
    assert.ok(tool, "roster_adopt 必须注册");

    const value = await tool.execute({ ref: "debugger" }, { agent });
    assert.equal(value.ok, true);
    assert.equal(value.attached, true);
    assert.match(tool.output.render({ ref: "debugger" }, value)[0].text, /^\[roster_adopt\] ok=true/);

    assert.equal(agent.sections.length, 1);
    assert.equal(agent.sections[0].name, CAPTAIN_SECTION);
    assert.equal(agent.sections[0].text(), "你是调试者：先复现，一次一个假设。");

    const bound = readBindings(home)["session-adopt"];
    assert.equal(bound.rosterId, "debugger");
    assert.equal(bound.version, "1.0.0");
    assert.ok(fs.existsSync(bindingsFile(home)));

    // 改档案：section 的 text 是函数，下一次求值就拿到新正文（不用重挂）。
    write(nodePath.join(lib, "rosters", "debugger", "personas", "self.md"), "你是调试者：先复现，再最小修复。");
    assert.equal(agent.sections[0].text(), "你是调试者：先复现，再最小修复。");
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
  }
});

test("roster_adopt：没有会话 id 时不猜一个，直接拒绝", async () => {
  const lib = makePersonaLibrary(tempRoot());
  const { ctx, tools } = harness();
  registerRosterTools(ctx, { rosterDirs: [lib], agentTeamsStateDir: ".agent-teams" }, { version: "0.1.0" }, { remember: () => {}, favorite: () => {} });
  const value = await tools.get("roster_adopt").execute({ ref: "debugger" }, {});
  assert.equal(value.ok, false);
  assert.equal(value.code, "no-session");
});

test("人设档案换代：先问落点；选会话后绑人设、排摘要，且不建团队", async () => {
  const home = tempRoot();
  const lib = makePersonaLibrary(tempRoot());
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  try {
    const agent = fakeAgent("session-iterate");
    const prompts = [];
    const services = {
      sessionController: {
        async create() {
          throw new Error("人设档案换代不应新建会话（这次选的是 session 模式）");
        },
        async prompt(request) {
          prompts.push(request);
        },
      },
      agentRegistry: { get: (id) => (id === agent.id ? agent : undefined) },
      workspaceRegistry: { list: () => [] },
    };
    const { ctx, tools } = harness({ services });
    registerRosterTools(ctx, { rosterDirs: [lib], agentTeamsStateDir: ".agent-teams" }, { version: "0.1.0" }, { remember: () => {}, favorite: () => {} });
    const iterate = tools.get("roster_iterate");

    const asked = await iterate.execute({ id: "debugger" }, { agent });
    assert.equal(asked.ok, false);
    assert.equal(asked.code, "needs-confirmation");
    assert.deepEqual(asked.options, ["new", "session"]);

    const done = await iterate.execute(
      { id: "debugger", mode: "session", handover: { summary: "做到哪：复现完成，还差最小修复。" } },
      { agent },
    );
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal(done.sessionId, "session-iterate");
    assert.equal(prompts.length, 1);
    assert.match(prompts[0].content[0].text, /复现完成，还差最小修复/);
    // 人设档案不建团：起始消息里不能出现建团步骤，否则新会话会照着调 agent_teams_create 然后被拒。
    assert.doesNotMatch(prompts[0].content[0].text, /agent_teams_create/);
    assert.match(prompts[0].content[0].text, /没有成员，也不建团队/);
    assert.equal(agent.sections.length, 1);
    assert.equal(readBindings(home)["session-iterate"].rosterId, "debugger");
    assert.equal(fs.existsSync(nodePath.join(lib, ".agent-teams")), false);
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
  }
});

test("人设档案换代：不在任何工作区内时不兜底，拒绝并列出可选工作区（issue #61）", async () => {
  const lib = makePersonaLibrary(tempRoot());
  const ws = fs.mkdtempSync(nodePath.join(os.tmpdir(), "persona-ws-"));
  const created = [];
  const services = {
    sessionController: {
      async create(request) { created.push(request); return { sessionId: "session-should-not-exist" }; },
      async prompt() { return {}; },
    },
    workspaceRegistry: { list: () => [{ id: "ws-1", title: "money", path: ws }] },
  };
  const { ctx, tools } = harness({ services });
  registerRosterTools(ctx, { rosterDirs: [lib], agentTeamsStateDir: ".agent-teams" }, { version: "0.1.0" }, { remember: () => {}, favorite: () => {} });
  const value = await tools.get("roster_iterate").execute({ id: "debugger", mode: "new" }, { agent: fakeAgent("session-persona-unresolved") });
  assert.equal(value.ok, false);
  assert.equal(value.code, "workspace-unresolved");
  assert.equal(created.length, 0, "拒绝时不得建会话");
  assert.deepEqual(value.options, [{ workspaceId: "ws-1", title: "money", path: ws }]);
  assert.match(value.text, /不在任何工作区内/);
});

test("人设档案换代：显式给 workspace 时成功并回显落点", async () => {
  const lib = makePersonaLibrary(tempRoot());
  const ws = fs.mkdtempSync(nodePath.join(os.tmpdir(), "persona-ws2-"));
  const created = [];
  const services = {
    sessionController: {
      async create(request) { created.push(request); return { sessionId: "session-persona-new" }; },
      async prompt() { return {}; },
    },
    workspaceRegistry: { list: () => [{ id: "ws-7", title: "AxonGUI", path: ws }] },
  };
  const { ctx, tools } = harness({ services });
  registerRosterTools(ctx, { rosterDirs: [lib], agentTeamsStateDir: ".agent-teams" }, { version: "0.1.0" }, { remember: () => {}, favorite: () => {} });
  const value = await tools.get("roster_iterate").execute(
    { id: "debugger", mode: "new", workspace: "AxonGUI", sessionName: "persona-next" },
    { agent: fakeAgent("session-persona-new") },
  );
  assert.equal(value.ok, true, JSON.stringify(value));
  assert.deepEqual(value.workspace, { workspaceId: "ws-7", title: "AxonGUI", path: ws });
  assert.equal(created[0]?.workspaceId, "ws-7");
  assert.match(value.text, /落点：AxonGUI（ws-7 · /);
});
