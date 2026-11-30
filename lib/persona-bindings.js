/**
 * 会话 ↔ 人设档案的绑定账本。
 *
 * 团队会话的人设归属写在 `team.json` 的 `captainSessionId` 与 description 溯源串里，
 * 但**没有团队的会话**（定时任务、单人工作会话）不产生这些字段，而它们的系统提示同样
 * 需要一个稳定人设。这份账本补的就是这一格：一条 `sessionId → 档案` 的记录，
 * 让插件在重启、重载、会话被再次唤醒时都能把人设重新挂上。
 *
 * 位置在 `$DSH_HOME/roster-persona-bindings.json`（`DSH_HOME` 优先）。为什么不放库根：
 * 挂载发生在"只知道会话 id"的时刻，那时还来不及判断它属于哪座库；放全局一处，
 * 查找是 O(1)，也不会因为库搬家而丢绑定。
 *
 * 读写都是全量替换 + 临时文件 rename，避免半截 JSON 把整张账本读废。
 *
 * @module dsh-agent-roster/persona-bindings
 */
import fs from "node:fs";
import os from "node:os";
import nodePath from "node:path";

/** 宿主数据目录：优先 `DSH_HOME`，否则 `~/.dsh`。 */
export function dshHomeDir() {
  const fromEnv = typeof process.env.DSH_HOME === "string" ? process.env.DSH_HOME.trim() : "";
  return fromEnv === "" ? nodePath.join(os.homedir(), ".dsh") : fromEnv;
}

/** 账本文件路径。 */
export function bindingsFile(home = dshHomeDir()) {
  return nodePath.join(home, "roster-persona-bindings.json");
}

/** 读整张账本；文件缺失、损坏、形状不对都当作空账本，不抛。 */
export function readBindings(home = dshHomeDir()) {
  try {
    const parsed = JSON.parse(fs.readFileSync(bindingsFile(home), "utf8"));
    const sessions = parsed?.sessions;
    if (sessions === null || typeof sessions !== "object" || Array.isArray(sessions)) return {};
    const out = {};
    for (const [sessionId, entry] of Object.entries(sessions)) {
      if (typeof sessionId !== "string" || sessionId === "") continue;
      if (entry === null || typeof entry !== "object") continue;
      out[sessionId] = entry;
    }
    return out;
  } catch {
    return {};
  }
}

/** 写整张账本（原子替换）。 */
function writeAll(sessions, home = dshHomeDir()) {
  const file = bindingsFile(home);
  fs.mkdirSync(nodePath.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify({ version: 1, sessions }, null, 2)}\n`);
  fs.renameSync(temp, file);
  return file;
}

/** 一条绑定；没有就返回 null。 */
export function bindingOf(sessionId, home = dshHomeDir()) {
  if (typeof sessionId !== "string" || sessionId === "") return null;
  return readBindings(home)[sessionId] ?? null;
}

/** 记下/覆盖一条绑定。 */
export function setBinding(sessionId, entry, home = dshHomeDir()) {
  if (typeof sessionId !== "string" || sessionId === "") return null;
  const sessions = readBindings(home);
  const record = { ...entry, boundAt: new Date().toISOString() };
  sessions[sessionId] = record;
  writeAll(sessions, home);
  return record;
}

/** 删掉一条绑定；返回是否真的删了。 */
export function dropBinding(sessionId, home = dshHomeDir()) {
  const sessions = readBindings(home);
  if (!(sessionId in sessions)) return false;
  delete sessions[sessionId];
  writeAll(sessions, home);
  return true;
}
