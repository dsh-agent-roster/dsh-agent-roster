/**
 * “应用队长档案”：把一份档案搬到某个会话里，让那个会话按档案去建团队。
 *
 * 为什么是这个形态：队长**不是**能被 `agent_teams_add_member` 创建出来的对象，
 * 它就是"创建团队的那个会话"。所以要"应用队长档案"，能做的只有三件事：
 *
 * 1. 选一个会话（已有的，或新建一个）；
 * 2. 把档案声明的模型选到那个会话上（`sessionController.selectModel`）；
 * 3. 往那个会话里排一条提示，让它按档案建团队（`sessionController.prompt`）。
 *
 * 第 2 步是**真的写进运行时**（模型选择是会话级持久投影），第 3 步只是让会话开始干活。
 * 人格（persona）：队员由 dsh-agent-teams 注入，队长由本插件的 `captain-inject`
 * 在同一个 `systemPrompt.section` 名上注入；起始消息里也带一份，作为无注入时的退路。
 *
 * 这一层不 import 任何宿主包：`sessionController` 由调用方传进来，方便测试。
 *
 * @module dsh-agent-roster/apply
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import nodePath from "node:path";
import { parse as parseYaml } from "yaml";

import { bindPersonaToSession, markCaptainCandidate, resolveCaptainPersona } from "./captain-inject.js";
import { TEAM_TARGET_IDS } from "./team-targets.js";

import { MEMBER_FIELDS } from "./format.js";
import { KNOWLEDGE_DIR } from "./format-v2.js";
import { formatKnowledgeBlock, parseKnowledgeText } from "./knowledge.js";
import { sha256Hex } from "./digest.js";

/** 排一条提示给宿主的等待上限；到达上限只是"这次没排上"，重试即可。 */
const PROMPT_TIMEOUT_MS = 30_000;

/**
 * 会话头上的模型投影：`next` 是下一次请求要用的，`lastUsed` 是上一次真正用过的。
 *
 * @param {object | null | undefined} summary `SessionSummary`
 * @returns {{ provider: string, model: string, reasoningEffort: string } | null}
 */
export function pickSessionModel(summary) {
  const values = summary?.projections?.values;
  const projection = values?.modelSelection;
  const selection = projection?.next ?? projection?.lastUsed ?? null;
  if (selection === null || typeof selection !== "object") return null;
  return {
    provider: typeof selection.provider === "string" ? selection.provider : "",
    model: typeof selection.model === "string" ? selection.model : "",
    reasoningEffort: typeof selection.reasoningEffort === "string" ? selection.reasoningEffort : "",
  };
}

/**
 * 会话标题：宿主列表的 `SessionSummary` 不带 title，它只活在投影值里
 * （`projections.values.title`，最后一次 `session/title` 事件）。取不到就返回空串，
 * 由前端退回工作区目录名——不编造一个看起来像名字的东西。
 *
 * @param {object | null | undefined} summary
 * @returns {string}
 */
export function sessionTitleOf(summary) {
  const title = summary?.projections?.values?.title;
  return typeof title === "string" ? title.trim() : "";
}

/**
 * 列宿主的"空间"（工作区注册表）。新建会话时要选的就是它。
 *
 * 没有 `workspaceRegistry` 时退回当前进程目录一项——不假装"没有工作区"。
 *
 * @param {object | null | undefined} registry 宿主 `workspaceRegistry` 服务
 * @returns {{ workspaceId: string, title: string, path: string }[]}
 */
export function listHostWorkspaces(registry) {
  const items = typeof registry?.list === "function" ? registry.list() : [];
  const mapped = (Array.isArray(items) ? items : [])
    .map((item) => ({
      // 宿主 WorkspaceEntity 的字段是 `id`（`workspaceId` 只出现在 API 请求里）。
      // 只读 `workspaceId` 会让每一项都映射成 ""，面板退回用目录建会话——
      // 那样会话确实落在该目录，却不会被登记进工作区的 sessionIds。
      workspaceId: String(item?.id ?? item?.workspaceId ?? ""),
      title: typeof item?.title === "string" ? item.title : "",
      path: typeof item?.path === "string" ? item.path : "",
    }))
    .filter((item) => item.path !== "");
  if (mapped.length === 0) return [{ workspaceId: "", title: "", path: process.cwd() }];
  return mapped.sort((a, b) => (a.title || a.path).localeCompare(b.title || b.path));
}

/**
 * 列可选会话（剔除子代理会话，它们不是队长候选）。
 *
 * @param {object | null | undefined} sessionController 宿主 `sessionController` 服务
 * @returns {Promise<{ ok: boolean, code?: string, sessions: object[] }>}
 */
export async function listSessions(sessionController) {
  if (sessionController === null || typeof sessionController !== "object" || typeof sessionController.list !== "function") {
    return { ok: false, code: "session-controller-unavailable", sessions: [] };
  }
  try {
    const page = await sessionController.list({});
    const items = Array.isArray(page?.items) ? page.items : [];
    const sessions = items
      .filter((item) => item?.origin !== "subagent")
      .map((item) => ({
        sessionId: String(item.sessionId ?? ""),
        // 会话标题在投影里（宿主列表本身不带 title）；没有标题就让前端退回工作区名。
        title: sessionTitleOf(item),
        cwd: typeof item.cwd === "string" ? item.cwd : "",
        updatedAt: typeof item.updatedAt === "number" ? item.updatedAt : 0,
        running: item.running === true,
        blank: item.blank === true,
        model: pickSessionModel(item),
      }))
      .filter((item) => item.sessionId !== "");
    return { ok: true, sessions };
  } catch (error) {
    return { ok: false, code: "session-list-failed", reason: String(error?.message ?? error), sessions: [] };
  }
}

/**
 * 一段能给会话照着执行的提示词。
 *
 * 只写"要它做什么"和"从哪拿参数"，不复制成员人设原文：人设可能很长，
 * 而 `roster_show` 已经会把它和建员参数一起给出，重复一遍只会浪费上下文。
 *
 * @param {{ roster: object, teamName?: string }} input
 * @returns {string}
 */
export function buildCaptainPrompt(input) {
  const roster = input.roster;
  const id = String(roster?.id ?? "");
  const title = typeof roster?.title === "string" && roster.title !== "" ? roster.title : id;
  const teamName = typeof input.teamName === "string" && input.teamName !== "" ? input.teamName : id;
  const members = Array.isArray(roster?.members) ? roster.members : [];
  // 队长的人设是这份档案对“队长本人”的声明，和成员人设不是一回事：
  // 成员人设仍走 roster_show（避免把整份档案塞进上下文），队长人设必须直接给，
  // 否则新会话只能按部署的 preset persona 行动，档案里的 captain 段就白写了。
  // v1 把队长人设放在 `captain.systemPrompt`；v2 的角色式档案放在
  // `captain.personaPrefix`（编译产物里是 captain.persona 的正文）。两处都认，
  // 否则角色式档案的队长人设会被静默丢掉——那正是「发了档案却没生效」的假绿。
  const captainPersona = [roster?.captain?.systemPrompt, roster?.captain?.personaPrefix]
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .find((value) => value !== "") ?? "";
  const personaBlock =
    captainPersona === ""
      ? []
      : [
          "你的队长人设（来自档案 captain 段，本次会话按它行动）：",
          "---",
          captainPersona,
          "---",
          "",
        ];
  const knowledge = Array.isArray(input.knowledge) ? input.knowledge : [];
  const knowledgeBlock =
    knowledge.length === 0
      ? []
      : [
          formatKnowledgeBlock(
            knowledge.map((item) => ({
              path: item.abs,
              title: item.title,
              summary: item.summary,
            })),
          ).trimEnd(),
          "",
        ];
  if (members.length === 0) {
    // 人设档案：没有成员、不建团队。起始消息只交代"以谁的身份工作"，
    // 不要发建团步骤——否则新会话会照着去调 agent_teams_create，然后被引擎拒绝。
    return [
      `你现在按档案 \`${id}\`（${title}）这份**人设**工作：它没有成员，也不建团队。`,
      "",
      ...personaBlock,
      ...knowledgeBlock,
      "从现在起用这份人设的身份、判断标准与边界工作；需要旧会话的细节时，按交接摘要里的指针回读日志，不要凭空补。",
    ].join("\n");
  }

  const table = members
    .map((member) => {
      const bits = [`name: ${member.name}`, `role: ${member.role}`];
      for (const field of MEMBER_FIELDS) {
        if (field === "name" || field === "role" || field === "systemPrompt") continue;
        const value = member[field];
        if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) continue;
        bits.push(`${field}: ${Array.isArray(value) ? value.join(",") : value}`);
      }
      return `- ${bits.join(" | ")}`;
    })
    .join("\n");

  return [
    `请按档案 \`${id}\`（${title}）创建一个多 Agent 团队，队长就是你（当前会话）。`,
    "",
    ...personaBlock,
    ...knowledgeBlock,
    "步骤：",
    `1. 调用 \`roster_show\`，参数 id: "${id}"。它会给出每个成员的字段归宿（哪些进运行时、哪些只是声明）。`,
    `2. 调用 \`roster_create\`，参数 id: "${id}"。它给出可直接使用的建员参数，以及一行团队溯源（形如 \`roster:${id}@<version>#<sha8>\`）。`,
    `3. 调用 \`agent_teams_create\`，参数 name: "${teamName}"，description 用档案的 description 或你自己概括，并把第 2 步的溯源行追加在最后，approval: "automatic"。`,
    `4. 对每个成员调用 \`agent_teams_add_member\`：参数按第 2 步给出的原样传（这个工具没有 provenance 参数，不要传）。`,
    `5. 成员都加上后调用 \`roster_verify\`（teamId 用第 3 步返回的团队 id），确认每个成员的字段是否如实进了运行时。`,
    "6. 把核对结果摘要给我（哪几个成员、哪些字段 not-carried），不要粘贴成员人设原文。",
    "",
    "本次要建的成员：",
    table === "" ? "- （档案里没有成员）" : table,
    "",
    captainPersona === ""
      ? "注意：这份档案的 captain 段没有人设，本次会话的行为以部署的 preset persona 为准；档案里的成员模型/provider 若与事实不符，以档案为准去 add_member，不要臆造。"
      : "注意：上面的人设是本档案声明的队长人格，建团队与后续工作都以它为准；模型仍由部署的 agent-default-model 决定，插件不写运行时。档案里的成员模型/provider 若与事实不符，以档案为准去 add_member，不要臆造。",
  ].join("\n");
}

/**
 * 把一个目录解析成宿主工作区 id（找不到返回空串）。
 *
 * 只给目录创建会话时，宿主会照目录建，但**不会**把会话登记进任何工作区的
 * `sessionIds`——界面上看就是"没建在选中的空间里"。能解析出工作区时，
 * 宁可发 workspaceId，让宿主完成登记。
 *
 * @param {object | null | undefined} registry
 * @param {string | undefined} cwd
 * @returns {string}
 */
export function workspaceIdForPath(registry, cwd) {
  if (typeof cwd !== "string" || cwd === "") return "";
  const items = typeof registry?.list === "function" ? registry.list() : [];
  let best = null;
  for (const item of Array.isArray(items) ? items : []) {
    const path = typeof item?.path === "string" ? item.path : "";
    if (path === "") continue;
    if (!(cwd === path || cwd.startsWith(`${path}/`))) continue;
    if (best === null || path.length > best.path.length) {
      best = { path, id: String(item?.id ?? item?.workspaceId ?? "") };
    }
  }
  return best === null ? "" : best.id;
}

/**
 * 把档案“应用”到一个会话：新建或复用会话 → 选模型 → 排提示。
 *
 * @param {object} input
 * @param {object | null | undefined} input.sessionController 宿主 `sessionController` 服务
 * @param {object} input.roster 已校验的档案（含 captain 段）
 * @param {"new" | "existing"} input.mode
 * @param {string} [input.sessionId] `existing` 时必填
 * @param {string} [input.cwd] `new` 时可指定会话工作目录，缺省用当前工作区
 * @param {string} [input.requestId] 便于测试固定 requestId
 * @returns {Promise<object>}
 */
/**
 * 档案目录：`rootDir` + `file` 拼出来；拼不出来就返回空串。
 *
 * `file` 在 v2 是 `rosters/<id>/roster.yaml`，v1 是裸文件名，两种都落在 rootDir 之下。
 */
/**
 * 档案目录所属的库根。
 *
 * v2 是 `<root>/rosters/<id>`，v1 是 `<root>/<id>`；注入层按"库根"去找 id，
 * 所以这里把档案目录还原成库根再交出去——直接给 `<root>/rosters/<id>` 会让
 * `findRosterDir` 拼出 `<root>/rosters/<id>/rosters/<id>`，一次都找不到。
 */
function libraryRootOf(rosterDir) {
  if (typeof rosterDir !== "string" || rosterDir === "") return "";
  // 调用方给的可能是**库根**（含 rosters/ 与 roles/），也可能是**档案目录**
  // （<root>/rosters/<id> 或 v1 的 <root>/<id>）。早先这里一律"往上走一层"，
  // 于是 roster_team / 面板把库根传进来时，注入层会去库根的父目录找档案——静默失配。
  if (existsSync(nodePath.join(rosterDir, "rosters"))) return rosterDir;
  for (const name of ["roster.yaml", "roster.yml", "roster.json"]) {
    if (existsSync(nodePath.join(rosterDir, name))) {
      const parent = nodePath.dirname(rosterDir);
      return nodePath.basename(parent) === "rosters" ? nodePath.dirname(parent) : parent;
    }
  }
  // 认不出来就原样返回：宁可让 findRosterDir 报"找不到"，也不要再悄悄挪一层。
  return rosterDir;
}

function rosterDirFrom(roster) {
  const rootDir = typeof roster?.rootDir === "string" ? roster.rootDir : "";
  const file = typeof roster?.file === "string" ? roster.file : "";
  if (rootDir === "" || file === "") return "";
  return nodePath.join(rootDir, nodePath.dirname(file));
}


/**
 * 空间登记的知识（只取指针，不读正文）。
 *
 * 知识不是提示词：正文可能几十 KB，塞进去既超预算又会被压缩掉。
 * 这里只给"绝对路径 + 内容哈希（+ 标题）"，让会话在需要时自己打开。
 * 传的是库根（不是档案目录），与 `space.yaml` 的位置一致。
 */
function knowledgePointers(rosterDir) {
  const libraryRoot = libraryRootOf(rosterDir);
  if (libraryRoot === "") return [];
  let raw = null;
  let file = "";
  for (const name of ["space.yaml", "space.yml", "space.json"]) {
    try {
      raw = readFileSync(nodePath.join(libraryRoot, name), "utf8");
      file = name;
      break;
    } catch {
      // 换下一个候选
    }
  }
  if (raw === null) return [];
  let doc = null;
  try {
    doc = file.endsWith(".json") ? JSON.parse(raw) : parseYaml(raw);
  } catch {
    return [];
  }
  const list = Array.isArray(doc?.knowledge) ? doc.knowledge : [];
  const out = [];
  for (const item of list) {
    const relative = typeof item?.path === "string" ? item.path : "";
    if (!relative.startsWith(`${KNOWLEDGE_DIR}/`)) continue;
    const abs = nodePath.join(libraryRoot, relative);
    let sha = typeof item?.sha256 === "string" ? item.sha256 : "";
    if (sha === "") {
      try {
        sha = sha256Hex(readFileSync(abs));
      } catch {
        sha = "";
      }
    }
    let text = "";
    try {
      text = readFileSync(abs, "utf8");
    } catch {
      text = "";
    }
    const parsed = text === "" ? { title: "", summary: "" } : parseKnowledgeText(text, { file: relative });
    out.push({
      path: relative,
      abs,
      sha,
      title: typeof item?.title === "string" && item.title !== "" ? item.title : parsed.title,
      summary: parsed.summary,
    });
  }
  return out;
}

export async function applyCaptain(input) {
  const sessionController = input.sessionController;
  if (
    sessionController === null ||
    typeof sessionController !== "object" ||
    typeof sessionController.create !== "function" ||
    typeof sessionController.prompt !== "function"
  ) {
    return { ok: false, code: "session-controller-unavailable" };
  }

  // 引擎闭集：调用方（HTTP / 工具）都校验过，这里再兜一次，保证未知引擎
  // 绝不悄悄按默认建团——静默降级的代价是团队建出来了、但规格没生效。
  const requestedTarget = typeof input.target === "string" ? input.target : "";
  if (requestedTarget !== "" && !TEAM_TARGET_IDS.includes(requestedTarget)) {
    return { ok: false, code: "unknown-target" };
  }

  const roster = input.roster;
  const captain = roster?.captain ?? {};
  const mode = input.mode === "new" ? "new" : "existing";
  // 队长人设可能不在 roster 对象里（面板快照不带 captain；v2 角色式队长也不带正文）。
  // 起始消息与注入层必须同源，所以这里按档案目录再解析一次。
  const rosterDir = typeof input.rosterDir === "string" && input.rosterDir !== ""
    ? input.rosterDir
    : rosterDirFrom(roster);
  const declaredPersona = [captain.systemPrompt, captain.personaPrefix]
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .find((value) => value !== "") ?? "";
  const resolvedPersona = declaredPersona === "" ? resolveCaptainPersona(rosterDir) : null;
  const captainPersona = declaredPersona !== "" ? declaredPersona : resolvedPersona?.text ?? "";

  let sessionId = typeof input.sessionId === "string" ? input.sessionId : "";
  let renamed = null;
  let personaBinding = null;
  if (mode === "new") {
    // 新会话可以落在某个"空间"（工作区）里，也可以直接给一个目录；
    // 两者互斥（宿主 SessionCreateRequest 就是这么定义的），优先 workspaceId。
    const request = {};
    const requested = typeof input.workspaceId === "string" ? input.workspaceId : "";
    const resolved = requested !== "" ? requested : workspaceIdForPath(input.workspaceRegistry, input.cwd);
    if (resolved !== "") request.workspaceId = resolved;
    else if (input.cwd) request.cwd = input.cwd;
    try {
      const created = await sessionController.create(request);
      sessionId = String(created?.sessionId ?? "");
    } catch (error) {
      return { ok: false, code: "session-create-failed", reason: String(error?.message ?? error) };
    }
    if (sessionId === "") return { ok: false, code: "session-create-failed" };
    // 人设档案（没有成员）不会建团队，所以不能等 `team.json` 落盘——直接按账本绑定。
    // 有成员的档案仍走队长候选登记：人设要等团队落盘后，按 captainSessionId + 溯源串解析。
    if (Array.isArray(roster.members) && roster.members.length === 0) {
      const bound = bindPersonaToSession(sessionId, {
        rosterId: roster.id,
        version: roster.version,
        rosterDir,
        agent: input.agentRegistry?.get?.(sessionId),
        logger: input.logger,
      });
      personaBinding = bound;
    } else {
      // 队长人设的注入挂在团队落盘之后；先登记这个会话，注入层才会等它的团队。
      // 把这次用的档案库根一并记下：注入层据此读取同一座库，而不是只认 rosterDirs。
      markCaptainCandidate(sessionId, {
        rosterRoot:
          typeof input.libraryRoot === "string" && input.libraryRoot !== ""
            ? input.libraryRoot
            : libraryRootOf(rosterDir),
        agent: input.agentRegistry?.get?.(sessionId),
      });
    }
    // 会话名字：宿主 create 不接受 title，只能建完再改名（一次事件，可追溯）。
    const title = typeof input.sessionTitle === "string" ? input.sessionTitle.trim().slice(0, 120) : "";
    if (title !== "" && typeof sessionController.rename === "function") {
      try {
        const value = await sessionController.rename({ sessionId, title });
        renamed = typeof value?.title === "string" ? value.title : title;
      } catch (error) {
        // 改名失败不该让已经建好的会话作废；如实报告，交给调用方提示。
        return { ok: false, code: "session-rename-failed", sessionId, reason: String(error?.message ?? error) };
      }
    }
  } else if (sessionId === "") {
    return { ok: false, code: "missing-session" };
  } else {
    // 已有会话也能当队长：它不会再触发一次 `agent/created`，所以这里主动登记，
    // 并把 live agent 一起交给注入层，团队一落盘人设就挂上。人设档案则当场绑定。
    if (Array.isArray(roster.members) && roster.members.length === 0) {
      personaBinding = bindPersonaToSession(sessionId, {
        rosterId: roster.id,
        version: roster.version,
        rosterDir,
        agent: input.agentRegistry?.get?.(sessionId),
        logger: input.logger,
      });
    } else {
      markCaptainCandidate(sessionId, {
        rosterRoot:
          typeof input.libraryRoot === "string" && input.libraryRoot !== ""
            ? input.libraryRoot
            : libraryRootOf(rosterDir),
        agent: input.agentRegistry?.get?.(sessionId),
      });
    }
  }

  let model = null;
  // 档案里的 route 是"档案作者那台部署"的模型；调用方可以用 input.model 覆盖它
  // （面板在提交前会把宿主真实可用的模型列出来，选中的那一项走这里）。
  const override = input.model && typeof input.model === "object" ? input.model : null;
  const provider =
    typeof override?.provider === "string" && override.provider !== ""
      ? override.provider
      : typeof captain.provider === "string"
        ? captain.provider
        : "";
  const modelId =
    typeof override?.model === "string" && override.model !== ""
      ? override.model
      : typeof captain.model === "string"
        ? captain.model
        : "";
  if (provider !== "" && modelId !== "") {
    if (typeof sessionController.selectModel !== "function") {
      return { ok: false, code: "model-selection-unavailable", sessionId };
    }
    const selection = { sessionId, provider, model: modelId };
    const effort =
      typeof override?.reasoningEffort === "string" && override.reasoningEffort !== ""
        ? override.reasoningEffort
        : typeof captain.reasoningEffort === "string"
          ? captain.reasoningEffort
          : "";
    if (effort !== "" && effort !== "default") selection.reasoningEffort = effort;
    try {
      const applied = await sessionController.selectModel(selection);
      model = applied?.selected ?? { provider, model: modelId, reasoningEffort: selection.reasoningEffort ?? "" };
    } catch (error) {
      // 选不上就**不要**继续排提示：那样会建出一个模型与档案不符的团队，比直接失败更难查。
      return { ok: false, code: "model-not-applied", sessionId, reason: String(error?.message ?? error) };
    }
  }

  const rosterForPrompt =
    captainPersona === ""
      ? roster
      : { ...roster, captain: { ...captain, personaPrefix: captainPersona } };
  // 当前只支持 agent-teams：它把成员规格与团队记录都持久化，核对/捕获/迭代
  // 才有落点。官方实验线的能力差距见 lib/team-targets.js 的 reason；
  // 支持的校验（400 target-unsupported）在 HTTP 层与 roster_team 里做。
  const target = "agent-teams";
  const baseText = buildCaptainPrompt({
    roster: rosterForPrompt,
    teamName: input.teamName,
    knowledge: knowledgePointers(rosterDir),
  });
  // 迭代交接：清单由档案层托管，但不该由档案层"执行"。把渲染好的清单附在起始消息末尾，
  // 让新会话在开工前逐条处理（定时器、唤醒路由、归档这些都不在插件的能力边界里）。
  const extra = typeof input.instructions === "string" ? input.instructions.trim() : "";
  const text = extra === "" ? baseText : `${baseText}\n\n${extra}`;

  try {
    // 宿主的 `sessionController.prompt(request, signal)` 第二个参数是 **AbortSignal**，
    // 进来第一句就是 `signal.throwIfAborted()`。少传这个参数，宿主会抛
    // `Cannot read properties of undefined (reading 'throwIfAborted')`，
    // 被我们包成 `prompt-not-queued`——排队失败的真实原因跟"队列"无关。
    await sessionController.prompt(
      {
        requestId: typeof input.requestId === "string" && input.requestId !== "" ? input.requestId : randomUUID(),
        sessionId,
        mode: "queue",
        content: [{ type: "text", text }],
      },
      AbortSignal.timeout(PROMPT_TIMEOUT_MS),
    );
  } catch (error) {
    return { ok: false, code: "prompt-not-queued", sessionId, reason: String(error?.message ?? error) };
  }

  return {
    ok: true,
    sessionId,
    rosterRoot: libraryRootOf(rosterDir),
    sessionTitle: renamed,
    model,
    queued: true,
    mode,
    target,
    ...(personaBinding === null ? {} : { personaBound: personaBinding.attached === true, personaChars: personaBinding.chars }),
  };
}
