# Changelog

遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与 [SemVer](https://semver.org/lang/zh-CN/)。

## [1.38.2] - 2026-12-01

### Fixed

- **`roster_iterate` 不再猜工作区，并把落点写出来（#61）。** 档案目录不属于任何工作区、又没传 `workspace` 时，过去静默落到 `workspaces[0]`——对调用方不可见，也没有任何痕迹；成功返回里也看不出会话建在哪。
  - 传了 `workspace` 但匹配不到 → `workspace-not-found`，附前 5 个可选工作区；
  - 没传、且档案不在任何工作区内 → `workspace-unresolved`，**不建会话**；
  - 成功时返回 `workspace { workspaceId, title, path }`，文本里写「落点：…」。
  - 团队档案与人设档案两条分支都修了（人设分支有同一段兜底）。
  - 测试 508 → 510。影响面：错误码新增两个；以前依赖「静默兜底」调用的地方现在会拿到 `ok:false`，需要显式给 `workspace`。
- 说明：同一份改动先以 1.38.1 提交并打了标签，但那次 `npm publish` 只进了 npm 的 staged 区（重发报 `E409 Cannot publish over previously staged version`），未进入公开注册表；因此以 **1.38.2** 重新发布，内容与 1.38.1 相同。

## [1.38.0] - 2026-11-30

### Added

- **`roster_adopt`：把一份人设档案绑到任意会话。** 人设档案（`members: []`）过去只能在面板里「应用」到某个会话，注入靠 `captain-inject` 在**该会话领导团队**时才发生——不建团的会话（定时任务、单人工位）拿不到稳定人设，起始消息压缩后就没了。新工具把档案绑到**调用它的那个会话**：同名 section `deployment:persona-prefix`，`text` 是函数、每步重读（改角色正文下一步生效），并把绑定记进 `<DSH_HOME>/roster-persona-bindings.json`；重启/重载后按账本补挂，不依赖"当时那个 instrument 还活着"。
  - 与 `executionPrompt` 的区别：后者冻结成成员人设、每次派单重发，且正是 `roster_verify` 比对 `systemPrompt` 的字段——塞进去会制造假红。人设档案走 section，不碰 `team.json`。
  - 没有会话 id 时返回 `no-session`，不猜一个；找不到档案返回 `roster-not-found`。
  - 测试 502 → 506。

### Changed

- **人设档案可以换代了。** `roster_iterate` 过去对 `members: []` 直接返回 `persona-roster`（"没有可换代的团队"）。现在它走一条不建团的路径：先问落点（`mode: "new"` 新开会话 / `mode: "session"` 当前或指定会话），把 `handover.summary` 写进 `.dsh-handover/` 并随起始消息送出，再把同一份人设绑到目标会话——**不建团队、不写 `team.json`**。`roster_team` 仍拒绝人设档案（建团至少要有一个成员），提示改为指向 `roster_adopt`。
- README 两语言、`docs/guide.md` 的工具数与「人设档案」一节同步。

## [1.37.0] - 2026-11-29

### Added

- **`roster_verify` 现在会回答「成员手里的还是不是档案现在这一份人设」。** 引擎在 spawn 时就把成员的系统提示冻结成字符串（`member.runtimeSetup.persona`），之后改档案、改 `executionPrompt` 或重新编译，都不会回写到已经存在的成员里——过去核对只比档案 ↔ `team.json`，这种情况看上去永远是绿的。现在多比一层：取档案当前的人设正文，看它是否出现在冻结值里，三档——**与档案当前正文一致** / **已过期**（成员仍是创建时那一份，重加成员或换代才会更新）/ **无法核对**（没有运行时记录，或档案没写人设）。空白差异不算过期；摘要里新增 `personaCurrent` / `personaStale` / `personaUnknown`。
  - 实例执行（真实 `/workspace/money/.agent-teams`，`money-lab@10.2.1` 对 `money-lab` 与 `money-lab-v17` 两代）：`personaCurrent=6 · personaStale=1 · personaUnknown=7`。`money-lab-v17` 里有一名成员仍是旧人设——这正是过去看不见的那一类；另外 7 名活团队成员的 `runtimeSetup` 为空（从未激活），如实报「无法核对」，不冒充一致。
  - 测试 501 → 502。

## [1.36.0] - 2026-11-24

### Added

- **团队卡片上直接「核对」。** 过去逐字段结论、队长段、技能与文档证据只在 `roster_verify` 工具里，界面上只能看到每人一个「一致 / 漂移」徽章——于是「我的团队是不是还按档案在跑」这件事，普通用户得先叫一个 agent 去跑一次工具。现在团队卡片上有「核对」按钮：`POST /plugins/dsh-agent-roster/verify` 返回与工具同源的文本报告，就地展开。
  - **判据只有一套**：路由复用工具自己的 `execute`（注册时交给 `index.js` 捕获），面板不另算忠实度；工具改了判据，按钮跟着改。
  - 请求带团队 id 与**该团队自己的 `stateDir`**，服务端不靠 `cwd` 猜；失败把 code / 原因显示出来，不静默吞掉。
  - 只读：不写团队状态、不改档案。
  - 实例执行（真实 `/workspace/money/.agent-teams`，`money-lab-v17`）：`ok=true members=7 deployed=7 faithful=7`，报告含 toolFilter 摘要与逐字段「运行时取值与档案一致」。

## [1.35.0] - 2026-11-17

### Added

- **交接包投递可核对。** 包写盘之后，「队长有没有真的发给成员」过去只能靠信任：`roster_verify` 现在读每名成员的会话日志（`session.v4.jsonl.zstd`，Node 内建 zstd），按「包目录 + 文件名」找这条投递，分三档报告——已送达 / 未见送达 / 无法核对（没有成员会话、日志读不到）。只认带目录的路径，不认裸文件名：成员名同样出现在任务标题与回执里，用基名比对会把「没收到」判成「已送达」。没做过换代的档案不查这一项，也不记成「没送到」。

### Changed

- **README 首推「重上下文会话自己写档案并换代」。** 最实用的用法从散落各处提到功能表之后：重上下文会话自己写档案（人设、编制、边界、门、交接）→ `roster_iterate` 换代只带三样（队长摘要、成员包、分步清单）→ 细节靠指针（旧会话 id + 日志目录）→ 改档案下一步生效 → 三步「写 / 换 / 核」。只讲通用流程，不点名任何项目或读数。
- **GitHub Releases 只为 minor 建。** 标签推送时只有 `x.y.0` 才建 Release（`workflow_dispatch` 仍可手工补建任意 tag）；同时删掉了 35 条历史 patch Release——它们只是修错流水账，**tag 与 CHANGELOG 一条未动**，历史仍可按 tag 查。README 两语言同步说明这一点。

## [1.34.0] - 2026-11-16

### Added

- **交接文件写明「上一代上下文到哪去找」。** `roster_iterate` 的交接文件（以及起始消息里的同段内容）现在带上一代队长会话 id 与会话日志目录；总结之外要回查细节时，不用再猜旧会话在哪，也明确写了「找不到」的情况（别的机器、已归档、或本机没有该工作区目录）。来源是 `handover.from.captainSessionId`，之前只存在 JSON 里、没渲染给人看。
- **打 tag 自动建 GitHub Release。** 新增 `.github/workflows/release.yml` + `scripts/changelog-section.mjs`：标签推送后取 CHANGELOG 里那一版的正文建 Release，已存在则跳过，取不到正文就失败。此前 93 个标签只对应 1 条 Release，外面看不到「发布了什么」。

## [1.33.1] - 2026-11-16

### Fixed

- **拉取人设档案时报「members 必须是非空数组」。** 1.33.0 只放宽了 v2 校验，远端拉取编译产物走的是 v1 文档校验（`lib/validate.js`），仍然要求成员非空；摊平编译产物时队长也只有 `persona`、没有 v1 要求的 `captain.name`。两处都补上：v1 文档现在接受空成员（但和 v2 同一条不变量——没有成员就必须有队长人设，否则 `persona-without-captain`）；摊平器给没有角色引用的队长按档案 id 派生稳定名字（`<id>-captain`）。`captain-absent` 与 `persona-without-captain` 因此对 v1/v2 一致。
- **登记 `personas` 合集**（第 7 个订阅源，6 份单人人设）。实例验证：`fetchCollection` 拉回 6 份、0 成员、0 诊断。

## [1.33.0] - 2026-11-16

### Added

- **人设档案（没有成员的档案）。** `members: []` 现在合法，但必须带队长人设（`captain.persona` 指文件，或 `captain.role` 引角色），否则报 `persona-without-captain`。这种档案描述「一个会话该以谁的身份工作」，不建团队、不派成员，用面板应用到已有会话即可；`roster_team` / `roster_iterate` 对它返回 `persona-roster`（建团至少要有一个成员）。**影响面**：`schema/roster.v2.schema.json` 的 `members.minItems` 1 → 0；`roster members` 的报错文案改了；只有 `rosters/<id>/roster.yaml`、没有任何角色目录的库现在也按 v2 扫描（以前会被当成散落目录扫成 0 份）。

### Changed

- **`examples/research` 补上队长**（0.1.0 → 0.2.0）：六份远端合集里它原本是唯一没有 `captain` 的团队档案，建团时队长会静默回落到部署 preset。新增角色 `research-lead`（定问题、分证据、合结论），`examples/dist/research-0.2.0.json` 同步进 registry。
- **没有队长的团队档案给出提示**：`validate` / `compile` 对「有成员、没有 `captain`」的 v2 档案新增 info `captain-absent`，说明队长会回落到部署 preset、这份档案对队长不生效。不拦编译——没有队长的档案仍能建团，只是别让人误以为档案定义了所有人的身份。

## [1.32.1] - 2026-11-14

### Fixed

- **桌面端面板不显示（issue #23 的根因）。** `mountPanel()` 里用 `ctx.get?.("locale") ?? ctx.locale` 探测可选服务；Cordis 的上下文代理对**没有写进 inject** 的服务属性会直接抛 `cannot get property "locale" without inject`，而宿主早期还没有 locale 服务时，`get()` 返回 undefined，兜底分支正好撞上代理——1.31.0 时它让整个 client entry 判 failed（Web 启动中止），1.32.0 的护栏只是把它降级成「面板不显示」。现在只用 `ctx.get`（明确的 without-the-inject-requirement 读取方式，服务缺席返回 undefined），配置表单同理。新增一条严格上下文回归测试（属性访问抛错），去掉修复即失败。

## [1.32.0] - 2026-11-13

### Added

- **换代带上上下文。** `roster_iterate` 新增 `handover.summary`（≤2000 字符）：新会话不继承旧会话的对话记录，摘要随起始消息送达，是唯一的上下文载体；可以只写摘要、不写动作步骤。结果里明说两种落点的差异（新会话：记录不继承；当前会话：记录保留，但新团队仍从零开始）。
- **成员上下文包。** 从旧 `team.json` 收集每名成员的旧会话 id、日志目录与最近任务回执，`handover.members` 补上一代的总结。每名成员的包写成独立文件 `.dsh-handover/<档案>-<时间>-members/<成员>.md`，起始消息只列路径 + 一句总结 + 可照抄的 `agent_teams_send_message` 投递指令（十名成员原本 12.4k 字符，会被截断）。包有上限：每条总结 ≤800 字符、最多 32 名；角色压到 48 字符、任务回执 180 字符且每人 2 条；整段封顶 6000 字符，超出只列名字并指向清单文件。
- **成员包按「首条消息」投递。** 引擎只有 `persona`（spawn 时冻结）、`initialPrompt`（成员的**第一条消息**，只发一次）、`executionPrompt`（每次派单重发）三条通道；起始消息因此要求新队长在 `agent_teams_add_member` 之后逐名发一条消息，对他来说这就是初始提示。不走 `executionPrompt`：它会被冻结成人设、每次派单重复，而且正是 `roster_verify` 比对 `systemPrompt` 的字段，会制造假红。
- `roster_verify` 的成员段落新增「人设构成」一行（`body ×1 · knowledge ×3`），把编译期 `promptStats.parts` 带进核对报告：以前只能看到人设总字数，无法确认 knowledge 概要到底有没有拼进去。

### Changed

- 团队引擎 `@nanmicoder/dsh-agent-teams` 现在声明为**可选 peer 依赖**（`>=0.1.27`，`optional: true`）：只表明关系，不随本插件自动安装；未安装时创建团队对话框直接给出 `dsh plugin --profile <profile> add @nanmicoder/dsh-agent-teams`，不让人去猜包名。
- `roster_iterate` 在多支队都声称来自同一份档案时**拒绝**（`ambiguous-team`，列出 id），不猜换代哪一支；会话绑定优先——会话里领导的那一支不受影响。

### Fixed

- 面板挂载失败不再让整个宿主启动失败（issue #23）：客户端入口的 `apply()` 现在整体 try/catch，两个槽位注册各自兜底，失败只在 console 留一行 `[dsh-agent-roster] … failed`；此前任一槽位抛错都会让该 client entry 被判 `failed`，Web 启动掉进崩溃页。
- `roster_compile` 在**平铺库**（没有 `space.yaml`）上不再崩：报告最后一行改用「（平铺库，无 space.yaml）」，编译结果照常返回（此前 `scan.space.id` 读 null，整个工具报错）。
- `roster_iterate` 不再把**排队**说成**已归档**：文案改为「已排队归档旧团队 … 新队长第一步会调 agent_teams_delete」，返回值新增 `archiveQueued` / `archivedNow: false`；归档真正发生前旧团队仍在 `.agent-teams/` 下。
- 插件在宿主启动中途装上时，**比它先存在的队长会话**不会再有 `agent/created`：现在装完先扫一遍活着的 agent（2 秒后再补一次，覆盖懒加载），补挂队长人设，`roster_verify` 不再把「已注入」误报成「未嵌入」。成员会话不受影响。
- `roster_iterate` 的成员包不再跳过已归档团队的成员（旧代成员状态都是 `removed`，过滤后恰好把要交接的那一代清空）；状态改为写在包里。

## [1.31.0] - 2026-11-12

### Added

- **角色支持档案本地作用域。** 除了库根的共享角色，现在可以写 `rosters/<id>/roles/<name>/AGENT.md`：
  - 只被这一份档案解析得到；别的档案引用它会在编译期报 `unknown-role`，不会"碰巧"用上。
  - 与共享角色同名时**本地优先**，并报 info `role-local-overrides-shared`，覆盖不静默。
  - 只有本地角色、没有共享目录的库也识别为 v2。
- 共享角色目录的标准名改为 **`shared-roles/`**；旧名 `roles/` **已弃用（仍可读）**，诊断文案与 `validate` 的弃用行都给出改名命令。`migrate`、`import-agency` 与示例库都写标准名，`clone` 按「本地 → shared-roles → roles」逐级探测。

### Changed

- `compileRosterAt` 整库编译时共享角色只扫一次（由调用方传入），不再每份档案重扫。
- `captain-inject` 解析 `captain.role` 时先查档案本地角色，再查共享角色。
- Tests 468 → 472。

## [1.30.0] - 2026-11-12

### Added

- **共享知识可以像角色一样声明，提示词里只放「标题 + 一行概要 + 路径」。** 角色 frontmatter 与 roster 顶层新增 `knowledge: [project-map | knowledge/project-map.md]`：
  - 编译时把每个条目的标题、概要、库根相对路径追加进队长与成员的 `executionPrompt`（`promptStats.parts` 记 `kind: "knowledge"` 与文件哈希）；正文永远不进提示词，模型按路径自己打开。
  - 知识文件可带 frontmatter `title` / `summary`；没有时标题取第一个 `# 标题`、概要取第一个非标题段落（截断 200 字符）。
  - 缺文件是 error `missing-knowledge`（编译即红）；声明超过 8 条时只放前 8 条并给 warn `knowledge-truncated`。
  - `space.yaml` 的 `knowledge:` 保持原义（空间指针：clone/update/核对），`/apply` 起始消息里的那段也改用同一格式。
- `lib/knowledge.js`：`normalizeKnowledgeRef` / `parseKnowledgeText` / `loadKnowledgeEntry` / `formatKnowledgeBlock`。

### Changed

- 角色扫描阶段的错误（如知识文件缺失）现在会让 `compileRosterAt` 整体失败，而不是「报了 error 仍产出产物」。
- Tests 463 → 468。

## [1.29.0] - 2026-11-12

### Added

- **`roster_iterate` 能在当前会话里换代了。** 新增 `mode`（`new` / `session`）、`sessionId`（省略 = 调用它的会话）与 `archiveOld`：
  - 未传 `mode` 时读配置 `iterateMode`（`ask` / `new` / `session`，默认 `ask`）；`ask` 先返回「新开会话还是当前会话」并停住，不建会话。
  - `session` 模式下，若该会话已领导一支**同源**团队，先问是否归档：`archiveOld: true` 或配置 `iterateArchive: "replace"` 才动手。归档写进起始消息第一步，由会话自己调 `agent_teams_delete`（中断成员、把任务与邮箱移进 `archive/`），插件不直接改 `.agent-teams`。
  - 会话领导的团队来自别的档案时拒绝（`session-leads-other-team`）；没有溯源行时要求显式 `archiveOld: true`（`session-team-unverified`）；一个会话领导多支队时直接拒绝（`session-leads-multiple-teams`）——都不猜。
- `remember: true` 会把这次的选择写进配置（`iterateMode` / `iterateArchive`），写不进配置就落到库根 `.dsh-roster-preferences.json`；面板「体检 → 配置」只读显示这两项。

### Changed

- Tests 457 → 463.

## [1.28.5] - 2026-11-12

### Removed

- **The “apply the persona only” path is gone.** It existed for one case — a session that should follow a roster without building a team — and that case does not exist here, so it was carrying a second, weaker way to bind a roster to a session.
  - Removed `POST /apply-session`, the “只应用人设” checkbox in the create-team dialog, `attachRosterToSession`, and the `.dsh-roster-bindings/*.json` records.
  - Creating a team **into an existing session** is unchanged (`POST /apply` with `mode: "existing"`): that session becomes the captain, and `team.json` is what re-attaches the persona after a restart.

### Changed

- Tests 463 → 457 (the attach-only tests went with the feature).

## [1.28.4] - 2026-11-12

### Fixed

- **The agent registry has a different service name than we assumed.** The host registers `AgentRegistry` as `agents` (`dsh-agent`: `super(ctx, "agents")`), while `POST /apply-session` and the existing-session path of `roster_team` looked up `agentRegistry`. The lookup returned `undefined`, so a live session was reported as `session-not-found` and the "attach the persona to a session that already exists" flow could not find its agent.
  - Both lookups now try `agents` first and fall back to `agentRegistry` for older hosts.
- A regression test registers the registry under `agents`, so the real service name is what the route is tested against.

### Changed

- Tests 462 → 463.

## [1.28.3] - 2026-11-12

### Fixed

- Creating a team **from an existing session** now attaches the captain persona. Existing sessions never fire `agent/created` again, and only new sessions were registered as candidates — so the team landed but the persona stayed off until a restart. `/apply` (and `roster_team`) now hand the live agent from `agentRegistry` to the injector, which attaches as soon as `team.json` appears (or keeps watching for it).

## [1.28.2] - 2026-11-12

### Fixed

- `POST /apply-session` now registers the library it was called on, like `/apply` does. The restart-time lookup only scans registered roots, so a binding written into an otherwise-unregistered library was unreachable after a restart.

## [1.28.1] - 2026-11-12

### Fixed

- Applying a roster to an existing session now finds v2 rosters. The route derived the roster directory from the scanned file name, which is `roster.yaml` relative to the roster directory — so a v2 library resolved to the library root and the attach failed. It now resolves `<root>/rosters/<id>` (or `<root>/<id>` for the flat layout).
- `POST /apply-session` returned 500 instead of 200 on a live host: the library-root lookup returns the root entry, not a path string, and the route passed the object into the scanner.

### Added

- **The session binding survives a restart.** `apply-session` writes `.dsh-roster-bindings/<sessionId>.json` under the library root; on `agent/created` the injector falls back to that record when no team file names the session, so a session that was bound to a roster gets its persona back when it is reopened.

## [1.28.0] - 2026-11-12

### Added

- **Apply a roster's captain persona to an existing session.** `POST /plugins/dsh-agent-roster/apply-session` takes `{rootDir, rosterId, sessionId}`, looks the live agent up in `agentRegistry`, and registers the same `deployment:persona-prefix` section the team captain gets — re-read every model step, so editing the roster takes effect on the next step. The panel exposes it as “apply the persona only” when an existing session is picked; no session is created and no team is built. The binding lives in this process: a host restart drops it (apply again, or build a team from the roster).

## [1.27.3] - 2026-11-11

### Fixed

- The library tab no longer hides a library that the roster tab can see. `/catalog` built its local list without the auto-registered roots, so a pulled or tool-used library showed up under 档案 but not under 档案库. Both paths now use the same set of roots.
- Creating a team from a roster marks that roster as a favourite. The roster tab defaults to favourites, so a roster you just built a team from could disappear from the default view.

## [1.27.2] - 2026-11-11

### Fixed

- The panel no longer crashes when you open it. `rosterGroups` and `renderRoster` were declared inside the catalog tab but used by the rosters tab, so rendering threw `ReferenceError` and the whole slot went black. Both now live where they are used, and a test keeps them there.
- A roster row no longer squeezes its title into a 1-pixel column: the stats line moved under the title instead of competing for horizontal space.

### Tests

- 454 → 456 (Panel scope guards for the grouping memo and the row renderer; the row layout).

## [1.27.1] - 2026-11-12

### Changed

- 编译时的 `captain-not-targeted` 由 warn 降为 info，文案改成「队长人设由插件在运行时注入队长会话；只有想落成 profile preset 时才需要该 target」——旧文案说「队长只会作为说明出现」，与 1.10.0 之后的运行时注入相反。

### Tests

- 454/454（不变；该诊断的各单测按 code 断言，不按严重级）。

## [1.27.0] - 2026-11-11

### Fixed

- 面板保存 v2 档案会另建一份同名 v1：写入器只按 v1 布局落到 `<根>/<id>/roster.yaml`，原 `rosters/<id>/roster.yaml` 不动，面板却报成功。现在按该 id 已有的布局写回（v2 → `rosters/<id>/`，v1 → `<id>/`），并用对应一代的校验器（`validateRoster2` / `validateRoster`）。
- 把 v1 文档存进 v2 库（或反过来）现在直接报 `layout-mismatch`，不再静默产生第二份档案。

### Changed

- 删除档案同样按布局定位，返回的 `removed` 是相对库根的真实路径（`rosters/<id>/roster.yaml`）。
- 测试 451 → 454（v2 原地保存、布局不匹配拒绝、v2 删除三条）。

## [1.26.1] - 2026-11-11

### Fixed

- 1.26.0 在 npm 上停在 staged、`latest` 仍是 1.25.1：重新以 1.26.1 发布同一份代码，避免对着已 staged 的版本重发被 409 拒绝。内容与 1.26.0 相同。

## [1.26.0] - 2026-11-11

### Added

- 导入改成「选文件或拖拽」：一次可选多份 `.yaml/.yml/.json`，逐份校验后写进选中的库；同名默认覆盖并保留 `.bak`，界面上不再有可编辑的文本框。
- 档案页支持「按路径分组 / 平铺」切换；档案库的本机组也按库根拆开（平铺时行内仍标来源）。
- 设置弹窗列出「自动登记的库」，可逐条撤销（`POST /library-registry`，`add`/`forget`）。

### Changed

- 档案页默认按路径分组，多个库根不会再混成一列。

### Tests

- 448 → 451（新增导入/分组/设置三条契约测试，以及 library-registry 路由的增删用例）。

## [1.25.1] - 2026-11-11

### Changed

- README（中英）与仓库 About 都写明：本仓库交由 AI 自行运维——issue、PR、版本发布与文档更新由 AI 代理完成，人工只做方向性决策与最终把关。

### Tests

- 448 → 448（纯文档改动，无行为变化）。

## [1.25.0] - 2026-11-11

### Added

- Libraries a tool has actually used are auto-registered: `roster_team` /
  `roster_iterate` with `path=...` and the panel's create-team dialog record the
  library root in the global library's `.dsh-roster-preferences.json` (at most 16),
  and the panel shows it under rosters, marked "Auto-registered". Without this, a
  library built outside the configured directories was invisible forever — you could
  create a team from it and never see the roster again.
- `dsh-agent-roster libraries` lists what has been registered, `--add <dir>` registers
  by hand, `--forget <dir>` undoes it. Registered roots also join the write whitelist,
  so they can be edited/applied from the panel instead of failing with `unknown-root`.

[1.25.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v1.25.0

## [1.24.0] - 2026-11-11

### Fixed

- The Teams tab only read `.agent-teams` under workspaces that happened to contain a
  registered library. A team built in any other host workspace (for example a team
  created there with `roster_team path=...`) was invisible even though it existed on
  disk. Teams are now read from every workspace the host knows about; rosters still
  come only from the directories listed under library directories.
- README (both languages) now says this explicitly: an unlisted directory does not
  show up as a library, and registering one takes a single line in the gear dialog.

[1.24.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.23.1...v1.24.0

## [1.23.1] - 2026-11-11

### Changed

- npm keywords now include `dsh-roster`, `team-roster`, `agent-roster` and `deepseek`, so the package is findable under the names people actually search for. No behaviour change.

[1.23.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.23.0...v1.23.1

## [1.23.0] - 2026-11-11

### Added

- `import-agency` (CLI): turn the experts shipped by `@michengai/dsh-agency-agents`
  (Apache-2.0) into a v2 library - one role per expert, one or more rosters per
  domain, `NOTICE-agency.txt` for attribution. It is a one-time snapshot: nothing
  links back to the package, and the source package's `summon_expert_team` is not
  copied.
- 331 experts today: 308 become roles (bodies over 8000 characters split into
  `parts/rest.md`) and 23 are skipped with `agency-too-long`, because a persona
  cannot exceed the 12000-character prompt budget.

### Changed

- `--space` on `import-agency` can only confirm the directory name; a space id must
  equal its directory, so a mismatched value is an error rather than a silent rename.

## [1.22.0] - 2026-11-10

### Added

- v2 rosters can carry a `handover` guide: an ordered list of "what the next captain
  should read first", optionally with concrete hand-over items (`title`, `detail`,
  `verify`). `roster_iterate` puts it at the front of the new captain's first message,
  ahead of the run's own steps and the system fallback; the plugin validates and
  delivers it but never executes it.
- The example library now ships a three-item guide, so the mixed order
  (archive → steps → system notes) is visible without writing YAML from scratch.

### Changed

- `handover` is a roster-level declaration, not a step list: it lives with the roster,
  survives restarts, and is checked like any other field (≤32 items, title ≤120,
  detail/verify ≤400).
## [1.21.1] - 2026-11-10

### Fixed

- `roster_team` and `roster_iterate` still described `target` as accepting `experimental-agent-team`, which was removed in 1.20.1. Both now say the only value is `agent-teams` (anything else is `unknown-target`), so the schema text stops advertising a rejected value.

Tests 438 (unchanged).

## [1.21.0] - 2026-11-10

### Changed

- **One update answer, one entry point.** `roster_space` now carries the update picture: when the space has an origin ledger it returns a `changes` section (per-file states, `pending`, `fastForward`, `unverified`) and accepts `refresh` (default `true`, `false` compares against the ledger only). `roster_changes` stays as a deprecated alias of the same computation and will be removed in 2.0 — so the next tool count change is a removal, not another addition.

Tests 437 → 438.

## [1.20.2] - 2026-11-10

### Fixed

- **`roster_capture` compared a reference with the name it expands to.** The archive stores `role: report-builder@1.0.0`; `team.json` stores the role file's display name (`工具工程师`). `roster_verify` already compared the expanded name, but `roster_capture` compared the raw reference, so a healthy team reported one `differ` per member while `verify` said 7/7 consistent. It now compares the expanded name like `verify` does, and keeps the reference as a note (`role core-review-lead@1.0.0（展开 队长）`) when it differs. `role` is not a mechanical field, so this never affected what could be written back — only the answer to "is there a difference".

Tests 436 → 437.

## [1.20.1] - 2026-11-10

### Changed

- **The second engine is gone from the surface, not just rejected.** `TEAM_TARGETS` now contains only `agent-teams`; the create-team dialog no longer renders an engine dropdown (a one-option select was a pretend choice) — it shows one line of fact, and "not installed" when the package is missing. `target: "experimental-agent-team"` is now indistinguishable from any unknown value (`unknown-target`), and the special `target-unsupported` code is removed from the HTTP route and both tools.

Tests 436 (unchanged: the refusal cases were retargeted, not added).

## [1.20.0] - 2026-11-10

### Removed

- **The experimental engine target is withdrawn.** `@deepseek-ai/dsh-experimental-agent-team` looked like a second engine, but it cannot reach the same floor as agent-teams: it has no team record (`team.json`), no persisted member persona, and its `agentTeams` service exposes only name/role/status/model/description — not the persona or `toolPolicy` the archive declares. So `roster_verify` could only say "no team record", `roster_capture`/`roster_iterate` had nothing to read, and the captain persona could not be attributed to a team. Rather than ship a "builds teams it cannot check" half-feature, `target: "experimental-agent-team"` is now rejected.

### Changed

- The engine dropdown still lists the experimental package when installed, but disabled and with the reason; the choice is `target-unsupported` (a distinct code from `unknown-target`) in both `POST /apply` and `roster_team`. `applyCaptain` refuses unsupported engines itself, so no caller can silently fall back to agent-teams.
- If the package is not installed the option stays disabled as "not installed", exactly like before — dependency discovery is unchanged; only the promise changed.

Tests 437 → 436 (the two experimental-prompt cases are replaced by one refusal case).

## [1.19.0] - 2026-11-10

### Added

- **Ask before writing.** `roster_capture` still defaults to read-only, but it now ends by listing exactly which mechanical fields could be written and stops; `roster_iterate` does the same when there are writable differences and `capture` is omitted — it returns the diff **without creating a session**, so the choice is explicit: `capture: true` (write back, then iterate), `capture: true` + `remember: true` (write back and stop asking), or `capture: false` (iterate against the current roster).
- **“Always” remembers itself.** `remember: true` records the decision: it first tries to set the `captureAutoApply` setting through the profile's config editor, and if that entry is not editable (bundled installs), it writes `.dsh-roster-preferences.json` at the library root — a dot-file the scanner already ignores, and one that travels with the library like favourites do.
- **`captureAutoApply` setting** (default `false`, volatile). When on, a comparison that finds writable mechanical fields writes them back directly (patch version +1, recompile `dist/`) instead of asking.

### Changed

- A per-library preference beats nothing: a library with the preference file set stops asking even when the deployment setting is off; the deployment setting remains the broader default.

Tests 434 → 437.

## [1.18.2] - 2026-11-10

### Fixed

- **`update` could not see files that upstream had just added.** It compared only the paths recorded in the ledger, so a new `knowledge/` document (or a new roster) upstream left the local copy reporting "clean" forever — observed on the `examples` copy after 1.15.0 shipped `knowledge/project-map.md`. `checkOrigin` now also fetches the remote `space.yaml`, reads its `knowledge` / `rosters` declarations, and treats declared-but-unledgered files as `remote-only` (a local file with the same name is reported as `local-only` and left alone). Fast-forwarding the cover merges only the declaration section and keeps the local `origin:` block, which is the only record of where the copy came from.

Tests 433 → 434.

## [1.18.0] - 2026-11-10

### Added

- **Every iteration carries a system-level supplement.** `roster_iterate` now always appends a fixed block after the user's own steps (or alone, when no steps were given): check what the roster cannot carry but the next generation still needs (host timers, wake routing, conclusions that only exist in the old session, session ids, credential pointers, external registrations), decide for each unfinished temporary task whether to inherit or drop it with a reason, never write "done" for something unverifiable, and finish with `roster_verify` plus an honest list of what was not carried over. User steps always come first; the supplement is a fallback, not a replacement.
- **`docs/design.md`: the cross-module map.** Module inventory, the lifecycle of one roster, the field-home table (`direct` / `config` / `declaration`), the three entry points and their capability matrix, the host contracts, the invariants, and — the reason it exists — a per-capability checklist of every place a change must land (schema, validator, compiler, bridge, projection, tools, routes, panel, locale, CLI, docs, tests, `dist/`). The previous "added a model override but not the tool parameter" bug is exactly what this checklist is for.

### Changed

- `renderHandover` ends with the supplement, so a hand-over checklist is never just the user's own steps.

Tests 433 (unchanged: the new behaviour is asserted inside the existing capture/iterate cases).

## [1.17.0] - 2026-11-10

### Added

- **`roster_capture`: the runtime's changes, as a diff you can read.** It compares `team.json` with the roster member by member — `provider`/`model`/`reasoningEffort`/`toolPolicy` by value, the persona only by the assembled hash and length, because the runtime stores the assembled text and writing it back would flatten `parts` and `{{> …}}`. Read-only by default; `apply: true` writes the **mechanical fields** back into `roster.yaml` (v2 members are keyed by `as`, and `provider`/`model` are written as a pair because the route must stay complete), bumps the patch version, validates the result and recompiles `dist/`.
- **`roster_iterate`: capture, then build the next generation.** Finds the current team by the `roster:<id>@…` provenance line, optionally captures/applies, creates a new session (or takes an explicit one) and queues the build prompt. The old team is left in place.
- **Hand-over steps travel with the iteration.** `handover.steps` is a closed set (`capture`/`session.create`/`timer.cancel`/`timer.create`/`wake.update`/`archive`/`notify`/`verify`/`note`), written to `<library>/.dsh-handover/<roster>-YYYYMMDD-HHmmss.json` and rendered as a checklist at the end of the new captain's kick-off message. A non-`note` step without `verify` records a warning. The plugin carries, validates and delivers these steps; it does not run timers, wake routing or archiving — those are outside the roster layer's boundary.

### Changed

- The tool layer is no longer "read-only except `roster_team`": `roster_iterate` creates a session and `roster_capture` may write a roster. Both say so in their descriptions and in the READMEs.

Tests 426 → 433.

## [1.16.1] - 2026-11-10

### Fixed

- **The injection root was the library's parent, not the library.** `libraryRootOf()` assumed it was handed a roster directory (`<root>/rosters/<id>`) and always walked one level up. `roster_team` and the panel hand it the **library root**, so the recorded root became `/workspace/money` instead of `/workspace/money/team`; `findRosterDir` then found nothing and the captain persona was skipped silently — while the kick-off message still carried it, which is why the failure looked like "persona not injected" only in `system/message`.
- `applyCaptain` now takes an explicit `libraryRoot`; `roster_team` and `POST /apply` pass the library they scanned. `libraryRootOf` only walks up when the path really is a roster directory (it checks for `rosters/` first, then for a roster file).

Tests 425 → 426.

## [1.16.0] - 2026-11-10

### Added

- **Every roster now says which on-disk form it is.** `roster_list` and `roster_show` report `documentFormat: roster@1 | roster@2`, and the panel detail line shows `格式 roster@2 · rosters/core-review/roster.yaml`. The values are derived at scan time (v2 branch, v1 loader, flattened compile artifacts), so they cannot drift from the files on disk.
- A single-collection install (`/install`) now reports `format: "roster@1"`, `layout: "flat"` and a `hint` pointing at the whole-space pull. It was always the one place where a version appeared without being chosen, and it said nothing.

### Changed

- **v1 is frozen**: the flat single-file format keeps receiving bug fixes but no new fields. v2 is the only evolving roster format. Documented in both READMEs next to the three on-disk shapes.

Tests 424 → 425.

## [1.15.0] - 2026-11-10

### Added

- **Shared knowledge: `knowledge/` at the library root, next to `snippets/` but consumed differently.** Short rules are still inlined with `{{> knowledge/…}}` (one line, one level, same 12 000-character budget). Long documents are **declared** in `space.yaml` under `knowledge:` with a path, an optional title and an optional `sha256`; the kick-off prompt then receives only an absolute path, the first 8 hex characters of the content hash and the title. Nothing is pasted into the prompt, so a 40 KB project map neither blows the budget nor disappears when the conversation is compacted — the session opens it by path when it needs it.
- `clone` pulls every declared knowledge file, even when no role references it; a missing one is a warning (`clone-knowledge-missing`) rather than a silent hole. The generated local `space.yaml` keeps the `knowledge:` block.
- `validate`/`scan` check the declaration against the disk: a missing file is **error** `space-knowledge-missing`, a hash mismatch is **warn** `space-knowledge-drift`, and an undeclared file under `knowledge/` is **info** `space-knowledge-undeclared`.

### Changed

- Declared knowledge paths must live under `knowledge/` and be safe relative paths; hashes must be 64 lowercase hex characters. `knowledge/` is the second shared root, so `snippets/` semantics (and error codes) apply unchanged.

Tests 418 → 424. The `examples/` space now carries one knowledge file (`knowledge/project-map.md`) as a live demonstration.

## [1.14.0] - 2026-11-10

### Added

- **`captain.prompt` — the same two ends members already had.** A captain could only replace its persona wholesale (`captain.persona`); adding one sentence meant copying the whole text. It now accepts `prompt.prepend` / `prompt.append` files, assembled with the same `assemblePrompt` used for members and the same 12 000-character budget. If neither `persona` nor `role` gives the captain a body, writing `prompt` is an error (`captain-prompt-without-base`) instead of injecting two orphan fragments.

### Changed

- **`captain.tools` no longer exists as a parsed field.** It was read by the validator while being absent from `CAPTAIN2_FIELDS`, so writing it produced `unknown-field` and was then silently parsed anyway. No shipped roster used it.

Tests 415 → 418.

## [1.13.7] - 2026-11-10

### Fixed

- **The captain persona was read from `rosterDirs`, not from the library the session was created with.** `roster_team({path})` may point anywhere, but the injector resolved roots only from config, so building a team out of a library that was not in `rosterDirs` produced a session whose `system/message` kept the deployment persona — while the kick-off message still carried the roster's. The session now remembers the library root it was created from (`markCaptainCandidate(sessionId, { rosterRoot })`), expands pulled spaces under it, and falls back to `rosterDirs` only when there is no hint. `applyCaptain` returns that root and `roster_team` prints it as `人设注入根`.
- **A failed injection was silent and then mis-explained.** `findRosterDir` returning null used to `return false` with no log, and `roster_verify` guessed "the session predates the plugin". It now records the real reason (`roster-not-found` / `persona-empty`), logs one warning per (reason, roots) pair — not one per 1.5 s poll — listing every root it searched, and `roster_verify` prints that reason instead of the stock sentence. Structured output gains `personaMiss`.

Tests 411 → 415. No configuration change is needed: an existing `rosterDirs` deployment behaves exactly as before, and passing `path` no longer requires also adding that library to `rosterDirs`.

## [1.13.6] - 2026-11-10

### Fixed

- Every shipped example declared its route on a provider that does not exist (`deepseek`), and `research` also named a model that does not exist (`deepseek-v4.1-pro`). A freshly pulled space therefore looked fine and failed at `selectModel`. The fixtures now declare `deepseek-official/deepseek-flash` and `deepseek-official/deepseek-v4-pro` — the ids the official provider actually lists — across `examples/`, `examples-orchestration/` and the 21 rosters under `orgs/`, with `dist/` recompiled and the docs updated.

Tests 411 → 411.

## [1.13.5] - 2026-11-09

### Added

- `roster_team` takes `model: {provider, model, reasoningEffort?}` — the tool path now matches the panel's “captain model” picker. A model the deployment does not serve is refused early with `model-unavailable` (and the known list), instead of surfacing as `model-not-applied` after a session was already created.
- `roster_team` reports the engine (`target`) it actually used, in both the status line and the readable text.

### Changed

- `roster_verify` says plainly that engines without a `team.json` (the official experimental line) cannot be verified, rather than looking like a normal run with zero teams.

Tests 410 → 411.

## [1.13.4] - 2026-11-09

### Added

- **`npm run e2e -- --depth=persona`** — the check I had been doing by hand. On top of `--depth=apply` it decodes the captain's `session.v4.jsonl.zstd` and asserts the shape of the injection: the first `system/message` (written before `team.json` exists) contains no roster persona, a later one contains the fixture's persona line and no longer carries the deployment prefix (`You are a coding agent powered by …`). That is the difference between *replacing the persona section* and *appending a line to the kick-off message*, which no unit test can see.

### Why

I verified the captain persona by hand on a live team once (step 1: deployment persona, no roster persona; step 6: roster persona, deployment persona gone). A manual check that is not scripted is a check that stops happening. The scripted version rebuilds that comparison from the session log every run.

## [1.13.3] - 2026-11-09

### Added

- **`npm run e2e`** — the check that the unit tests structurally cannot be: it packs the working tree, installs it into a temporary copy of the production profile, boots a throwaway `dsh web` on a free port, and asks the *running host* what it sees (reported version, the fixture library and its captain projection, `hostTeamTargets`, `hostModels`, `/catalog`, a 400 for an unknown engine, a 404 for an unknown roster, a favourites round-trip). 17 assertions, no model calls, about 9 seconds; the production profile is only read and the temporary home is deleted.
- `--depth=apply` extends it to a real team: it picks a model the deployment actually serves, applies, and waits for the member count before checking `team.json` (captain session, provenance line). Slow and costs model calls, so it is opt-in.

### Why

Nine host-contract bugs (a missing `AbortSignal`, `workspaceId` read from the wrong field, a projection that dropped `captain`, a `github:` prefix that made a pull look successful) each shipped on a green suite: the fakes encoded what we assumed the host looked like. `check:host` pins the four contracts we can read from the installed bundle; `e2e` covers the rest by loading the plugin the way a user does.

## [1.13.2] - 2026-11-09

### Added

- **`npm run check:host`** — reads the installed host bundle and asserts the four contracts we depend on (`prompt(request, signal)`, `create` attaching only through `workspaceId`, `WorkspaceEntity.id`, `get path()/get title()`). Unit tests use hand-written fakes, so they can only prove “the code matches our assumptions”; this gate proves “our assumptions match the host”. It caught the two shapes we had already got wrong once (`AbortSignal`, `workspaceId`).
- **Projection guard** (`test/projection.test.js`): scans the real `examples/` and `orgs/` libraries and fails when a roster field is neither in the panel projection nor in a documented omit list. This is the class of bug that hid the captain block from the panel for three releases.

### Changed

- Tests 407 → 410; README release checklist gains the host-contract step.

## [1.13.1] - 2026-11-09

### Fixed

- **The panel said a roster had no captain section when it did.** `serializeRoster` (the projection the panel and `/apply` read) dropped the `captain` block, so `core-review` and `money-lab` were shown as “没有 captain 段：仍可建团，但不会切换队长模型” even though both declare one. The projection now carries `captain` (`name`, `roleRef`, `description`, `provider`, `model`, `reasoningEffort`, `personaPrefix`, `personaChars`); rosters without one still report `null`.

### Changed

- Tests 406 → 407 (`serializeRoster` keeps the captain block; `null`/`undefined` stay `null`).

## [1.13.0] - 2026-11-09

### Added

- **Captain model picker.** `/library` now reports `hostModels` — the provider/model pairs the running deployment actually serves, read from the host LLM catalog. The create-team dialog offers “deployment default (no switch)” plus every host model, and preselects the roster's declared route when it exists here.
- `POST /apply` accepts `model: {provider, model, reasoningEffort?}` and uses it instead of the roster's `captain.route`; `reasoningEffort` still comes from the roster unless overridden. `roster_team` benefits from the same path.

### Fixed

- **`排队失败（model-not-applied）` was a dead end.** A roster's `captain.route` is written on its author's machine; here `deepseek-official/deepseek-flash` does not exist (the deployment serves `tsing/deepseek-v4.1-flash` and `tsing/deepseek-v4-pro`), so `selectModel` threw and the dialog only echoed the code. The declared-but-missing model is now shown disabled with an explanation *before* submit, and the default becomes the deployment model instead of a guaranteed failure.

### Changed

- Tests 399 → 406 (host catalog, override path, dialog guard).

## [1.12.1] - 2026-11-09

### Fixed

- **“Pulling the whole space” wrote nothing and still reported success.** Registry coordinates are written `github:owner/repo`, and `clone` pasted that string straight into `raw.githubusercontent.com` URLs. Every fetch 404'd, the space degraded to `layout: flat`, the flat roster path 404'd too, and the result was a directory holding only `space.yaml` and a ledger — with `ok: true`. The prefix is now stripped before any URL is built (clone, ledger re-checks and commit resolution), and a pull that fetches zero rosters fails with `clone-no-rosters` instead of leaving an “installed” empty space.
- **A space pulled under the library root was invisible.** “Pull the whole space” lands a space at `<root>/<space-id>/`, but the snapshot and the save/apply whitelist only looked at the root itself, so the panel showed the remote roster as “not installed” and saving into it would have hit `unknown-root`. Nested spaces are now discovered one level down (`nested: true`, `parentRootDir`), skipped by the roster-file scan, and accepted by the whitelist.

### Changed

- Tests 396 → 399.

## [1.12.0] - 2026-11-09

### Added

- **Team engines.** Creating a team now starts with a dropdown of the team plugins installed on this machine. The panel sends the choice as `target`; `POST /apply` rejects unknown targets with `unknown-target`, and `roster_team` accepts the same parameter. Missing engines stay visible but disabled and marked “not installed”, so the dependency on `dsh-agent-teams` is no longer silent — and when nothing is available the submit button is disabled.
- **Experimental agent-team adapter.** `@deepseek-ai/dsh-experimental-agent-team` (with `-tool-agent-team`) has no create step: every session is the Lead of an implicit team, so the prompt switches to `spawn_teammate` + `list_agents`. The prompt states plainly that member model/persona/toolPolicy cannot be passed and that the session name is the team identity; the captain persona is still injected by this plugin, because that mechanism is engine-independent.
- `/library` now exposes `hostTeamTargets` (id, label, availability, missing packages and the capability matrix) so the panel can render the dropdown without guessing.

### Changed

- Tests 390 → 396; both READMEs document the engines and their capability differences.

## [1.11.0] - 2026-11-09

### Fixed

- **Role-based captains had no persona.** Real archives (`examples/`, and the reviewers' own libraries) almost always declare `captain.role` instead of `captain.persona`, and the injector only read the latter — so those rosters resolved to "no persona" and attached nothing. The captain persona now resolves exactly like a member's: `captain.persona` file first, then the **assembled body** of the role named by `captain.role` (`AGENT.md` body + `parts` + `{{> …}}`), then the v1 inline fields.
- **Applying a captain dropped its `captain` block.** The panel snapshot (and therefore `POST /apply`) carried no `captain` at all — no persona, no route — so role-based captains were applied without selecting their declared model, and the kick-off message had no persona. `/apply` now re-reads the roster from disk before composing the prompt (and before selecting the model), so what is applied is the file, not the view. A roster whose declared model is unavailable now fails closed with `model-not-applied` instead of quietly proceeding.

### Changed

- `roster_verify` reports the injection source as `file` / `role` / `inline`, so "attached" can be traced to the exact rule that produced the text.
- The `needs-config` wording now says the persona is already injected into the captain session on every model step; writing it into a preset is only for surviving with the plugin switched off.

### Changed

- Tests 386 → 390 (`examples/rosters/core-review` is used as the real-sample fixture for role resolution, in both the injector and the apply path).

## [1.10.0] - 2026-11-09

### Added

- The captain persona now reaches the session the same way a member's does: on `agent/created`, when the session is a team captain, the plugin registers a `deployment:persona-prefix` system-prompt section (the exact name `dsh-agent-teams` uses for members), so it shadows the deployment persona instead of appending to it. `text` is a function, re-read on every model step — editing the roster takes effect immediately, and a disappearing file keeps the last good text instead of shadowing with an empty string. `roster_verify` reports `attached` / `not attached`.
- New config `injectCaptainPersona` (default `true`). Off: the captain persona is only in the kick-off message.
- `roster_verify` prints where the captain persona came from: roster id, characters, `#sha8`, `file`/`inline`, and the session it is attached to.

### Changed

- `applyCaptain` marks the session it just created, so the injector only waits for the team of a session this plugin created; subagent sessions are never polled.

## [1.9.2] - 2026-11-09

### Fixed

- **`roster_create` said “needs config: 0” when the captain needed two.** The summary counted only member fields; `captain.route` and `captain.persona` live in `compiled.declarations` and were dropped on the floor. Member fields and roster/captain/orchestration declarations are now counted separately and de-duplicated, and `tools.scope` appears under “declared” as it should.
- **The captain persona was a permanently red check.** A roster's persona text can never equal a deployment preset's persona prefix, so reporting the gap as `differ` trained readers to ignore the red. It is now `needs-config`: the report prints `⚠ 需落配置`, names `profiles/<name>/cordis.patch.yml` and the preset, and says to restart `dsh web`. `differ` is reserved for runtime fields the host actually carries.
- **The “unverified” note claimed `executionPrompt` is not persisted.** It is persisted (verified on DSH 0.2.2; it is the bridge's `stateKey`). The note now says unverified means “no receipt”, and the false example is gone.
- **Two silent spots are now visible.** `roster_verify` with no `path` on an empty library suggests `path=`; a declared `toolPolicy` without `knownToolPolicies` is a warning (a typo'd id passes there too), not an info nobody reads.

### Changed

- Tests 375 → 380.

## [1.9.1] - 2026-11-09

### Changed

- **Adapted to DSH `0.2.2-rc.1`.** The `@deepseek-ai/dsh-tools` peer range now includes `^0.2.2-rc.1`, and the dev dependency plus both smoke halves run against `0.2.2-rc.1`. The full suite (375) passes on it. The four host contracts this plugin depends on were re-read in the installed bundle and still hold: `sessionController.prompt(request, signal)` requires an `AbortSignal`, `create` attaches a Session to a workspace only when `workspaceId` is sent, workspace entities expose `id` (not `workspaceId`), and Session titles / `modelSelection` still live under `projections.values`.

## [1.9.0] - 2026-11-09

### Added

- **Failure edges on gates (`gate.onFail {to, maxRounds}`).** A gate can now say where control goes when it fails and how many times it may retry: `to` must be a declared stage that is not in the gate's own `after` (`onfail-immediate`), must be covered by another gate (`onfail-dangling`), and `maxRounds` is required (1–5). Two edges may point at each other, but the product of rounds around such a loop must stay ≤ 5 (`onfail-unbounded`). `after` still declares order only — the checkable loop is the one through `onFail`.
- **Documents as evidence (`capabilities.requires.documents [{path, sha256?}]`).** Paths are relative to the library root, must stay inside it, and a pinned sha256 turns "present" into "present and unchanged" (`why: sha-mismatch`). Documents are checked by `roster_create`'s gate and by `roster_verify`; they are never assembled into `executionPrompt`.
- **The captain's route is checked against the session, not the default.** `roster_verify` resolves the team's `captainSessionId` by the `roster:<id>@` provenance line and compares `provider` / `model` / `reasoningEffort` with what that session actually selected (`session.*`). An unreadable session stays `unknown`; the deployment default is not substituted for it.

### Changed

- **`tools.scope` is reported as a declaration.** Validation emits `scope-declaration-only` (info) and `roster_verify` prints the members under “declared fields (applied: false)” — it never reaches `agent_teams_add_member` and does not change what a member may call. Runtime permissions still come from `toolPolicy`.
- Tests 364 → 375.

## [1.8.4] - 2026-11-08

### Fixed

- **`roster_index({ collection })` crashed with `Cannot read properties of undefined (reading 'filter')`.** A registry entry may declare only `files` (roster id → path) and omit `rosters`; the validator defaulted the list to `[]` and then dropped every `files` key as "not in the roster list", while `buildResult` handed the **raw** document downstream instead of the validated collections — so `collection.rosters` stayed `undefined` and the first fetch died on `.filter`. Three things changed: validated collections are what leaves `loadRegistry`; a `files`-only entry now derives its roster list from the keys (with an `info collection-rosters-derived`, never silently); and the fetch/count helpers tolerate a missing list. Two regression tests cover the shape.

## [1.8.3] - 2026-11-06

### Fixed

- **Picking a workspace did not put the new session in it.** The panel read host workspaces through `workspaceId`, but the registry entity exposes `id` — every entry mapped to `""`, so the picker fell back to creating the session with a bare `cwd`. The host creates that session in the directory but never records it in any workspace's `sessionIds`, so it did not show up under the chosen space. Workspaces are now read from `id`; when only a directory is known, `workspaceIdForPath` resolves it to the owning workspace first and the request carries `workspaceId`, so the host attaches the session. Both the create-team dialog and `roster_team` go through the same resolution.

## [1.8.2] - 2026-11-06

### Fixed

- **A role-style roster's captain persona was silently dropped.** v2 keeps it in `captain.personaPrefix` (the compiled form of `captain.persona`), while the kick-off prompt only read the v1 field `captain.systemPrompt`. Applying such a roster produced no persona block and the session fell back to the deployment preset without saying so. Both fields are now accepted, with a regression test on the v2 shape.

### Changed

- **The READMEs were rewritten against the current implementation** (1.8.x): the space model as the primary shape, favourites and the four-tab panel, the origin ledger with seven update states, the eleven tools, the twelve routes, the nine CLI commands, the seven configuration keys, and the persona injection. Stale claims (a settings section, per-roster pulls, six update states, single-roster installs keeping the v2 layout) are gone.

## [1.8.1] - 2026-11-06

### Fixed

- **The workspace picker could not select a second workspace.** Options used `workspaceId` as their value; workspaces without an id (older registries, or the fallback entry) all collapsed to `""`, so choosing one looked like choosing nothing. The picker now keys options by the workspace path (falling back to the id), resolves the chosen entry back to `workspaceId` or `cwd`, and refills a default when the list arrives after the first render. Both entry points (create team, apply captain) share the same rule.
- **Two workspaces with the same name read as one option.** When titles collide, the label now appends the parent directory (`workspace · money`); a unique name stays a bare name.

## [1.8.0] - 2026-11-06

### Added

- **The captain's persona now travels with the roster.** `captain.systemPrompt` is injected verbatim into the kick-off prompt when a roster is applied (panel, `roster_team`, or the `/apply` route); the session acts on it. The model still comes from the deployment (`agent-default-model`) and the plugin still writes no runtime state. With no persona declared, the note says so instead of silently falling back.
- `roster_verify` and the panel report keep comparing the **deployment** persona prefix with the declared one; the injected persona is a per-session instruction, not a deployment change.

### Fixed

- **The provenance line had no content hash in v2 libraries.** `shaOf` only looked under `<root>/<id>/`, so every v2 roster (`<root>/rosters/<id>/`) produced `roster:<id>@<version>` without `#<sha8>`, and `roster_verify` could only report `id-only`. It now reads the roster document in either layout.
- **The kick-off prompt told the captain to pass `provenance` to `agent_teams_add_member`, a parameter the tool does not have.** Live runs showed the model reading the tool schema and refusing the instruction. Step 3 now appends the provenance line returned by `roster_create` (`roster:<id>@<version>#<sha8>`) to the team description instead, and step 4 passes the member parameters as-is.

## [1.7.2] - 2026-11-06

### Fixed

- **Workspace options in "create team → new session" showed the filesystem path.** The label was `title · /full/path`, which squeezes out the only part a person can choose by. It now shows the workspace name alone (title, falling back to the directory name).
- **Existing-session options fell back to the directory name for every session.** `TeamCreateDialog` called `sessionLabel(session)` without the workspace list, so the label could not resolve a workspace title. Both pickers now pass it, and both show `workspace · session`.

## [1.7.1] - 2026-11-06

### Fixed

- **Creating a team from a roster failed with `prompt-not-queued`.** The host service's signature is `sessionController.prompt(request, signal)` — the second argument is an `AbortSignal`, and the service starts with `signal.throwIfAborted()`. We passed only the request, so every apply threw `TypeError: Cannot read properties of undefined (reading 'throwIfAborted')` and the catch turned it into "the prompt was not queued". The call now passes `AbortSignal.timeout(30_000)`; the same second DSH instance reproduces the old failure on 1.7.0 and succeeds on this build.
- The panel now shows the host's `reason` next to the error code when applying a captain fails, instead of a bare code.

### Changed

- The fake `sessionController` in `test/apply.test.js` mirrors the real contract (`prompt(request, signal)` with `signal.throwIfAborted()`), so a missing signal fails the suite instead of the user's first team creation.

## [1.7.0] - 2026-11-05

### Removed

- **The DSH settings section is gone.** The plugin has had a full main panel since 0.9, and that panel's gear dialog already renders the exact same form (language, region, roster directories, registry mirror). Keeping a second registration of the same component in the settings page meant two entry points that could drift, and a settings tab whose only unique content was "open the panel". The `settings.section` slot is no longer registered; `SettingsSection` stays as the panel's settings dialog. There is exactly one place to change language or roster directories now.

### Changed

- The client registers two slots instead of three (`sidebar.panellist`, `main`); `client smoke` asserts that.

## [1.6.1] - 2026-11-04

### Fixed

- **The origin ledger is a file on disk, so its paths are now treated as untrusted.** `checkOrigin` only counts entries whose relative path is safe, `applyFastForward` refuses to write any other, and `acceptLocal` no longer matches inherited object keys (`in` → `Object.hasOwn`). A hand-edited ledger could otherwise point outside the space directory and make a fast-forward write there.

## [1.6.0] - 2026-11-04

### The panel stops calling "not checked" clean

A full pass over the code turned up a class of false green rather than missing features: places where the
panel or a tool answered "all good" because it had not actually looked. This release fixes those, plus the
gaps the audit found around creating sessions and reading the index.

#### Added

- **`update --accept`** — record the local content as the new baseline. It only accepts `local-only` files; a `diverged` file is never accepted silently, because that would throw the remote half away without saying so.
- **`unverified` is a state of its own.** When the remote does not answer (offline, rate-limited, 5xx), the file is no longer reported as `clean`; `checkOrigin` counts it separately and the summary line says so. Seven states in total.
- **`roster_index` keeps its promise:** every collection now carries `pulled` (whether a ledger-backed copy exists on this machine, and where), and the detail branch adds `space` and `layout` by reading that copy.

#### Changed

- **The panel's Check updates button tells four different things apart:** `Apply N updates` only when something can be fast-forwarded; otherwise `N conflicts`, `N unverified`, or `No baseline`. A network failure can no longer look like "up to date", and the button is disabled when there is nothing it could apply.
- **Creating a captain session asks for a space and a name**, exactly like Create team: a workspace picker from `workspaceRegistry` plus a session name, instead of a free-text working directory. Both entry points send `rootDir`, so the same roster id in two libraries can no longer be confused for one another.
- `remoteDigests` fetches the remote files six at a time instead of one after another; a five-hundred-file space no longer takes a minute to check.
- `roster_search` says when it truncated the source list (`search-sources-truncated`) instead of quietly searching only the first eight.
- `roster_compile` decides "is this v2" by `roles/` + `rosters/`, not by the presence of `space.yaml`.

#### Fixed

- `roster_index`'s `execute` was missing its `exec` parameter, so `pulled` could not be computed at all.
- `roster_team` had no `path` argument although it called `resolve(exec, args.path)`, and could create a session with no workspace (`create({})`), landing wherever the host defaults to. `mode: "existing"` without a session id now fails as `missing-session` before touching the session controller.
- `lib/tools-space.js` carried unused imports and an unused helper; `statusLine` existed twice (now in `lib/tool-output.js`).

## [1.5.0] - 2026-11-04

### Added

- **An origin ledger for every pulled space.** `clone` now writes `.dsh-roster-origin.json` — the repository, ref, path, the commit it was pulled at, and the sha256 + blob id of each file it wrote. Without a baseline there is nothing to compare, so `update` says so instead of calling the copy clean.
- **`dsh-agent-roster update --dir <space> [--write]`** — compares ledger, disk and the remote at that ref, and reports one of six states: `clean`, `local-only`, `remote-only`, `diverged`, `remote-deleted`, `missing`. `--write` fast-forwards only `remote-only`; a conflict prints both shas and a diff and stops. There is no automatic merge: YAML plus prose has no merge base, and a three-way merge would quietly produce duplicate role names. Use `git clone` when you want real merging.
- **Five more read-only tools** (eleven in total): `roster_space` describes a space (layout, declared vs present, roles, origin commit), `roster_search` searches this machine and the first eight subscribed sources with the same engine as the Library tab, `roster_changes` reports the six states per file, `roster_compile` compiles a v2 roster in memory without writing `dist/`, and `roster_index` entries now carry `space`, `layout` and `pulled`.
- **`roster_team`** — create a team from a roster: a new session (choose the space and the session name) or an existing one, select the captain model declared by the roster, then queue the build prompt. It shares `applyCaptain` with the panel, so the two paths cannot drift.
- **Create team from the row you are looking at** now asks for a space and a session name when it opens a new session, and lists existing sessions as `space · session name` (title from the session projection, falling back to the workspace directory, then the short id). The host workspaces come from `workspaceRegistry`, so the picker speaks the same names as the rest of DSH.
- **Check updates** on a local space header in the Library tab: check every local library once, show `N updates`, apply the fast-forward set, toast the number of files written.

### Changed

- `applyCaptain` accepts `workspaceId` and `sessionTitle`; a new session is created in that workspace and renamed right after creation (the host's create request has no title field). A failed rename reports `session-rename-failed` with the session id, instead of pretending the name stuck.
- The panel's roster tab defaults to starred rosters only, and the Library tab no longer offers a per-roster pull — pulls are per space.

## [1.4.0] - 2026-11-04

### A persona can place a block, not only append one

`prompt.parts` could only stack fragments after the body, in the order the frontmatter listed them. That
made "the checklist for this step" impossible to put next to the step, and it made a fragment shared by
three roles a three-way copy: `safeResolve` pins parts inside the role directory.

The body can now reference a file where it belongs:

```md
## Before you ship
{{> parts/self-check.md}}

## Units
{{> snippets/units.md}}
```

`parts/…` resolves against the role directory, `snippets/…` against the library root, so one file can be
shared by every role and edited once. Expansion is a single level and the included text is literal: a
reference inside an included file is an error (`include-nested`), never silently expanded and never shipped
as a raw directive.

The contract is deliberately small — no conditions, loops or variables. `executionPrompt` has to stay a
deterministic function of the files on disk; otherwise `promptStats.sha256` stops meaning anything and
"what did this member actually receive" becomes a runtime guess.

- Errors carry `AGENT.md:line` (body lines are offset by the frontmatter, so the number matches the editor):
  `include-syntax`, `missing-include`, `unreadable-include`, `unsafe-include`, `include-nested`,
  `library-root-unknown`, `include-too-long`.
- Budget applies to the expanded text: 32 references, 6000 characters per included file, and the 12000
  `promptChars` ceiling is checked after expansion.
- `promptStats.parts` gains `{ path, kind: "include", line, sha256 }`, so the compiled artifact points at
  the exact line the compiler read.
- `prompt.parts` is unchanged and can be mixed with references; it still rejects duplicates, while a
  repeated reference expands twice because position is meaning.
- `lib/paths.js` now owns `isSafeRelative` / `safeResolve` (role fragments, includes, captain personas and
  examples all use one guard); `lib/includes.js` owns parsing and expansion.
- `clone` carries the referenced `snippets/` as well, so a space pulled from a remote repository compiles
  locally without hand-copying shared text.
- `examples/` demonstrates it: `snippets/report-shape.md` is referenced from the review lead, and the
  shipped `dist/` is rebuilt.

## [1.3.0] - 2026-11-03

### Favourites instead of fifteen pull buttons

The library offered a **Pull** button on every roster, including the ones already on the machine. Pulling
one roster out of a space produced a copy with no path back to the space it came from, so the button was
either redundant or actively wrong. Pulling is now a property of the space — the one button on its head —
and the row keeps a **favourite** star instead.

That star is what the first tab reads. It opens on `Favourites`: pulling a 21-roster space should not dump
21 rows on the screen you look at every day. A segmented control in the toolbar switches to `All`; with
nothing starred yet the tab says so and points at the library. Favourites live in `.dsh-roster-favorites.json`
at the library root — they travel with the library, not the machine, and a corrupt file degrades to "nothing
starred" plus one warning instead of blocking the panel. Saving or importing a roster stars it; deleting one
unstars it.

Two smaller corrections from the same pass:

- **The sources tab is gone.** Subscription management was a whole tab for something you set once; the
  library already spans every subscribed source, and each space head pulls what it needs. Refresh moved
  into the library toolbar.
- **Duplicating a roster fills the editor.** `duplicate` opened the form with the previous filter, which
  read the roster back only when *not* duplicating — so a copy arrived empty. It now always loads the
  source roster and only changes the id (`<id>-copy`). The clipboard action is renamed
  **Copy member params**, because "copy build payload" described the wire format rather than the thing
  you get.

## [1.2.0] - 2026-11-03

### Create a team from the row you are looking at

Creating a team used to require expanding the roster, finding the captain panel and pressing *apply*. The
one action the product is named after was the hardest thing to find, and a roster without a `captain` block
offered no path at all.

Every roster row now carries **Create team**. It opens a small dialog: team name (defaults to the roster id),
a choice between a new session and an existing one — new is the default, because quick creation must not
hijack the conversation you are in — and a one-line summary of what will be built (`N members · captain model`).
Submitting queues the same build prompt as *apply*; the toast names the session it landed in.

The boundary is unchanged, and the dialog says so on its face: the plugin never writes team state. It
prepares a session (selects the captain model when the archive declares one, queues the prompt), and that
session calls `agent_teams_create` / `agent_teams_add_member` / `roster_verify`. A roster without a captain
block can still create a team; it just will not switch the model, and the dialog says that instead of failing
silently.

## [1.1.0] - 2026-11-03

### The library reads as spaces, not groups

1.0.0 made the space a real level in the format. The panel still showed collections as small labels, so the
level existed in the files and not on screen. Each group header is now the space itself: its id sits in the
same column as the roster ids (the register keeps one spine), the right side states two facts you can check
on the spot — how many rosters it holds, how many are already here — and one button pulls the whole space.

Rows also stopped lying about state. A roster that is already on this machine says so, and its action
becomes **Open** instead of **Pull**: the panel no longer offers to fetch something you already have. The
local group drops the per-row "local" label, because the group header already says it.

On a narrow panel the space header folds into two lines (id + action, then title + facts) instead of
squeezing a long space name into a vertical stack one character wide.


## [1.0.0] - 2026-11-03

### A space is the thing a repository holds

Until now a pulled roster was a flattened copy: whatever the source repository looked like, it arrived as
`<id>/roster.yaml` and the editor had no idea which file upstream it corresponded to. That is fine for "I
only need this one", and wrong for every monorepo — which is what this project's own libraries have been
since 0.10.0.

`space.yaml` (`kind: dsh-agent-roster/space@1`) is the level that was missing. It declares what a
directory in a repository *is*: which rosters it holds, whether the layout is `flat` (`<id>/roster.yaml`)
or `monorepo` (`roles/` + `rosters/` + `dist/`), and — only on local copies — where it came from
(`origin: {repo, ref, path}`). Layout is now part of the format instead of something the puller guesses.
Clone a space and the local tree is the repository's tree: edit `rosters/<id>/roster.yaml` and you are
editing the file upstream.

### Changed (breaking)

- `organization.yaml` is replaced by `space.yaml`. The old file, its `kind`
  (`dsh-agent-roster-organization/v1`), its schema and its diagnostics codes (`organization-*`) are gone;
  the equivalents are `space.yaml`, `dsh-agent-roster/space@1` and `space-*`. Migration: rename the file,
  change `kind`, rename the `organization:` key to `space:`, and add `layout: flat|monorepo`.
- A space file inside a repository may not declare `origin`; the validator rejects it. `origin` describes
  a local copy, and a repository claiming a source is a second copy of the truth.

### Added

- `lib/space.js` + `schema/space.v1.schema.json`: declaration, cross-check (missing = error, undeclared =
  warn, archived = info) and strict validation, with `layout` and `origin`.
- `lib/clone.js` and `dsh-agent-roster clone --repo <owner/repo> [--path] [--ref] [--space]`: pull a whole
  space with its layout intact — rosters, the roles they reference, and each role's `parts/`. The written
  `space.yaml` is the source's cover plus `origin`.
- `POST /plugins/dsh-agent-roster/install-space` and a "Pull whole space" button on every source group in
  the Library tab; pulled files land in `<library>/<space>/` with the repository's paths.
- The Library tab marks rosters that are already installed locally, so "everything is pulled" and "what
  do I actually have" stop looking the same.
- `examples/`, `examples-orchestration/` and `orgs/agent-roster-collective/` each ship a `space.yaml`.


## [0.13.1] - 2026-11-03

### The local rosters are the front page

0.13.0 opened on the library tab. That got the metaphor right and the priority wrong: the rosters you
already manage are what you come back to every day, and they were one tab away. The panel now lands on
**Rosters** — local, searchable, with its tag pool — and the library marketplace is the second tab.

- Tab order is `Rosters, Library, Teams, Sources, Health`; the default tab is `rosters` again.
- Nothing moved between the two: both read the same snapshot, both filter by tag, and the tag pools stay
  independent (local-only vs everything in view) so neither one silently changes the other's counts.

## [0.13.0] - 2026-11-03

### A tab that behaves like a marketplace, not a filter on a list

0.12.0 put a search field above the tabs. That was still the wrong shape: search belonged to a page about
collections, and browsing still meant "pick a source, then read". The panel now opens on its own **Library**
tab — search, tags, and one list that spans this machine and every subscribed source.

- `GET /plugins/dsh-agent-roster/catalog` returns every roster in view in one response: this machine plus
  each subscribed collection, with tags, member counts, member roles and where each one lives.
- The tag strip is a real filter: counts are computed from everything in view, multiple tags are AND, and
  the selection never writes back to a file. The segmented control switches between **by source** (this
  machine, then one group per collection) and **flat** (one list, source named per row).
- Search keeps its own route and its own ranking (`lib/search.js`): two characters, 240 ms debounce, and the
  in-flight request is aborted when you keep typing, so typing never queues requests.
- Compiled artifacts now carry what it takes to be *found*: `source.title`, `description`, `tags`, `license`
  and `maintainers`. A subscribed roster is one file (`dist/<id>-<ver>.json`) resolved through `files` in the
  index — previously the artifact knew its id and version and nothing else, so remote results could only be
  searched by id.
- The panel's tag chips were inheriting the sidebar's full-width row form; they are now chips (own width,
  pill border, count attached), and the narrow layout gets the same 18px gutter as the rest of the page.

### Changed

- The header lookup field is gone; its behaviour lives inside the Library tab. `lookup.*` strings were
  replaced by `catalog.*` (both locales).
- `flattenCompiledToRoster` and `rosterViewOf` now fall back to artifact metadata, so a remote roster keeps
  its title and tags after being flattened into a v1 document.

### Fixed

- `GET /catalog` and search share one `gatherEntries()` path; before, each route assembled local + remote
  entries itself, which is how a cache or concurrency fix lands in one and not the other.

## [0.12.0] - 2026-11-03

### The panel answers "which one", not "show me everything"

Until now the panel was organised by **collection**: expand a source, then read a list. But the real
question is almost always the opposite — "I need someone who watches data quality" — so the entry
point is now one search field above the tabs.

- `GET /plugins/dsh-agent-roster/search?q=` searches this machine and every subscribed source in one
  request, reusing the collection cache (60s) so repeated typing does not hit the network again.
- Ranking is explainable: every match reports `hits[{field, label, text}]` ("标签：数据质量"), and id
  matches outrank title matches outrank tag matches outrank member roles. Multiple words are **AND**:
  "data kubernetes" matches nothing here, instead of matching everything that has "data".
- A result that lives in another library says so ("来自 agent-roster-collective") and can be pulled
  from the row itself; a local one opens straight into the roster list filtered to that id.
- `lib/search.js` is a pure function — no filesystem, no network — so the ranking is unit-tested.

### Added

- `lib/search.js` with `searchRosters`, `searchableFields`, `tokenize`; 6 tests.
- `/plugins/dsh-agent-roster/search` route (local + remote, bounded source concurrency).
- Panel lookup field, result rows with match provenance, and `lookup.*` strings in both locales.

## [0.11.1] - 2026-11-03

### Fixed

- Empty states hugged the panel edge: the rosters and teams tabs rendered their "nothing here yet" block
  straight into a page whose padding is `0` (each tab supplies its own gutter), so the sentence sat against
  the window border while the tab labels and lists were indented. Both now sit in `.rstr-empty-wrap`, the
  same 16/28px measure the source tab and the health tab use.

## [0.11.0] - 2026-11-03

### Changed

- **Expanding a collection no longer walks its rosters one by one.** `fetchCollection` runs up to six
  fetches at a time and keeps the index order for both rosters and diagnostics: the 21-roster
  `agent-roster-collective` went from **9.4 s to 0.8 s** on this machine (serial vs parallel, real network).
- The collection route memoises the fetched result for 60 s, and the panel keeps the last expansion in
  memory — re-opening a collection paints immediately instead of re-fetching 21 files.

### Added

- A filter box inside an expanded collection: narrows by roster id, title or member name, and shows
  `shown / total`. It only hides rows; it never writes anything.

## [0.10.7] - 2026-11-03

### Documentation

- README (both languages) now describes the cache that knows its own version, the two remote-source
  diagnostics added in 0.10.6, and a `lib/` listing that matches what is actually there — the previous one
  still named only the v1-era modules and omitted `compile2`/`plan`/`migrate`/`run`/`role`/`roster2`.
- Test count corrected to 297/297.

## [0.10.6] - 2026-11-03

### Fixed

- **An index cached before an upgrade kept feeding the old shape.** The cache stored an index document
  with no notion of what shape it had, so after upgrading to 0.10.3 — the release that added
  `collection.files` — the panel kept reading a cached index without `files`, fell back to the v1 path, and
  404'd. Caches now carry `CACHE_VERSION`; a mismatch refetches once.
- A failed fetch on the v1 fallback path now says *why* it is likely failing: if the collection has no
  `files` mapping, the diagnostic points at a stale index (refresh, or delete `.index-cache`) instead of
  leaving a bare `HTTP 404`.

## [0.10.5] - 2026-11-03

### Fixed

- **`roster_index` could not run at all.** Its `execute()` called `loadRemotePanel` and `fetchCollection`,
  neither of which was imported; the module loaded fine and threw `ReferenceError` on the first call.
  It now imports both, and a test executes the tool so this class of breakage cannot pass silently again.
- **Every public collection answered HTTP 404.** `loadRemotePanel` rebuilds each registry collection from
  an explicit field list, and `files` was not on it — so every URL fell back to the v1 path
  `<id>/roster.yaml`, which no longer exists for a v2 library. The projection keeps `files` now, with a
  test that fails if the field is dropped again.

## [0.10.4] - 2026-11-03

### Fixed

- **`compile --repo` was accepted and ignored.** The flag was parsed, then the artifact recorded `ownRepo()`
  — the coordinates of whichever checkout ran the compiler. A repository that committed `dist/` therefore
  disagreed with its own CI on every run: the drift check recompiled, got a different `source.repo`, and
  failed. `migrate` had the same fault one layer down: it passed `source: {}` to the compiler instead of
  the repository it was told to record. Both now write the coordinates they were given, and a test pins it.

## [0.10.3] - 2026-11-03

### Added

- `migrate --from <dir>` and `--repo <owner/repo>`: a repository that publishes a collection keeps its
  v1 rosters in `rosters/<id>/`, so the library root and the old files are not the same directory. The
  migration now rewrites that file in place, adds `roles/` and `dist/` at the root, removes the stale
  `roster.json`/`roster.yml` beside it (two spellings of one roster are two sources of truth), and does
  **not** delete `rosters/<id>/` — that is where the new assembly lives.
- A collection's `path` may be empty, meaning the repository root *is* the library. The three example
  repositories (`agent-teams`, `metagpt-company`, `openmanus`) now use that shape: `roles/`, `rosters/`,
  `dist/` at the root, `files` pointing at the compiled artifact.

### Fixed

- The `agent-teams`, `metagpt-company` and `openmanus` collections were still published as v1, so their
  `roster.yaml` was fetched while a v2 world had already moved on; every entry now names its artifact.

## [0.10.2] - 2026-11-03

### Fixed

- **Every v2 collection was unfetchable (HTTP 404).** The index assumed the v1 flat layout
  (`<path>/<id>/roster.yaml`), which stopped existing the moment rosters moved to `rosters/<id>/`.
  A collection may now pin one relative path per roster in an optional `files` map;
  `registry sync` fills it in and points v2 rosters at the self-contained `dist/<id>-<ver>.json`
  (an assembly alone cannot be pulled — its members are role references).
- Pulling a compiled artifact flattens it into an inline v1 document (personas are the assembled
  prompt, which is what would actually be sent); run `migrate` afterwards if you want the role split
  on your machine. A bare `roster@2` is reported as `collection-roster-needs-roles` instead of being
  fetched as if it were one file.
- `flattenCompiledToRoster` no longer emits empty `title`/`description` strings — v1 rejects those,
  so a flattened artifact used to fail its own validation.

## [0.10.1] - 2026-11-03

### Docs

- The Chinese README said `migrate` was "not implemented", listed one example library where there are
  two, and had a file tree from before `roles/`, `roster.v2` and `compiled.v1` existed — docs that
  describe last week's format read as current, which is worse than no docs.
- Both READMEs now carry the same two sections: one-command v1→v2 migration (including why role names
  are prefixed and why a colliding captain gets `-captain`), and feeding a failed round back into the
  plan with `compile --run`.

## [0.10.0] - 2026-11-03

### Roles, rosters and compiled artifacts (v2)

- **A roster is no longer one document doing four jobs.** Personas move to `roles/<dir>/AGENT.md`
  (frontmatter for parameters, markdown body for the persona, optional `parts/`), assemblies stay in
  `rosters/<id>/roster.yaml` (members are `name@x.y.z` references, the captain gets its own section),
  and everything consumers read is a self-contained `dist/<id>-<ver>.json`.
- **Assembly is part of the format**: `executionPrompt = join("\n\n", [body, ...parts, ...append])`,
  implemented once in `lib/frontmatter.js#assemblePrompt`. The compiled artifact records character
  count, block list and SHA-256 per prompt.
- **The discriminator decides the version** — `dsh-agent-roster/role@1`, `/roster@2`, `/compiled@1`.
  v1 is frozen; two formats never share a directory.
- **Identity comes from the document**, so the "directory name must equal `id`" rule is replaced by a
  stronger one: role names are unique within a library, and duplicate `name` is an error.
- **`orchestration` is compiled as a declaration.** Stages and gates are validated (a gate's `after`
  must name real stages, `by` must name a real member), the artifact marks
  `status: "declaration"`, and every non-executed field is listed in `declarations[]`.
- **New CLI**: `dsh-agent-roster compile --roster <dir> [--roles <dir>] [--write] [--json]`.
- **Schema alignment tests**: `test/v2-schema.test.js` pins field sets, enums, limits and regexes to
  `lib/format-v2.js`, and `test/examples-orchestration.test.js` compiles `examples-orchestration/` and fails if `dist/` drifts.
- Design contract: [`docs/roster-v2.md`](./docs/roster-v2.md).
- **Gates must be runnable.** Every gate carries at least one `verify` entry (`command`, `expectExit`);
  a gate without one is rejected as `gate-unverifiable`, because a gate whose only criterion is a
  sentence is judged by the person signing it.
- **A construction plan, not an execution.** `compile` now also writes
  `dist/<id>-<ver>.tasks.json` (`plan@1`): stages and gates flattened into cards with dependencies,
  `executor: "captain"`, and `loop.onGateFailure` naming where a failed gate goes back to and how many
  rounds it may take. The plugin never calls `agent_teams_create_task` — the plan is a drawing.

### Migrating what already existed

- **`migrate --dir <library> [--write]`** rewrites a v1 library in place: each member's
  `systemPrompt` becomes the body of `roles/<roster>-<member>/AGENT.md`, the member turns into a
  reference, the captain becomes a role file of its own, `capabilities.yaml` moves next to the
  assembly, every roster is compiled into `dist/`, and the old flat directory is removed.
  Without `--write` it only reports what it would do — it is the one command that deletes things.
- **Role names carry the roster id prefix.** v2 requires role names to be unique per library; a
  library whose 21 rosters all call their captain `lead` cannot have 21 files named `lead`. When the
  captain collides with a member it gets a `-captain` suffix instead of being merged — they are two
  personas and merging them would silently drop one.
- **This repository's own archives were migrated**: `examples/` (2 rosters, 5 members, one captain)
  and `orgs/agent-roster-collective/` (21 rosters, 63 members) now live as `roles/ + rosters/ + dist/`.
- `maintainers` accepts handles (`STofone`) rather than the lowercase id pattern — migration must not
  rename a person to satisfy a validator.
- **Both layouts are readable**: the scanner, the document route and the writer accept
  `<root>/<id>/roster.*` and `<root>/rosters/<id>/roster.*`, so a v1 library keeps working while it is
  being migrated, and the panel shows v2 rosters through the same `rosterViewOf` shape.

### An execution record feeds the next compile

- **`run@1`** (`lib/run.js`): rounds → tasks → findings/commands, with unknown fields rejected.
- **`compile --run <file>`** merges the previous round's failures into the retry card's description
  (and stamps `round` on the plan). A failure that only lives on a red card never reaches the next
  compile — which is how a gate becomes decoration.
- The record is written by the captain session, not by the plugin: task ids belong to the team.

## [0.9.2] - 2026-11-03

### The member list is a table

- **Four columns now line up across rows.** Each member row used to compute its own grid, so the
  name / description / tool policy / model columns drifted from row to row and the list read as
  separate blocks. `.rstr-members` owns the column widths and every row uses `subgrid`.
- **One line per member at narrow widths**: name and role on the left, the policy pinned right,
  description and model beneath — four lines instead of five, and nothing overlaps.
- Member notes (aliases, declared skills, inherited fields) span the full row instead of pushing
  the columns around.

## [0.9.1] - 2026-11-03

### Expansion stops clipping itself

- **No more scroll boxes inside expansions.** 0.8.3 capped the expanded collection list at
  `max-height: 340px` with its own scrollbar; with 21 rosters that reads as "the list is cut off".
  The cap and the nested scroller are gone — the panel root is the only thing that scrolls, and
  an expanded section simply grows.
- **The sources tab gets its page padding back** (`16px 28px 28px`); its collections had been
  rendering flush against the window edge, hard against `overflow-x: hidden`.
- **Source collections use the ledger row**, like rosters and teams. They were still emitting
  `.rstr-card*` class names whose rules disappeared in the 0.9.0 ledger rewrite, so the tab
  rendered unstyled elements. A regression assertion now forbids those class names returning.
- **Member rows keep name and role on one line**: `toolPolicy` moved from the head to the meta
  strip, where the model, effort and prompt size already sit.
- **Wider id column with a title tooltip**, so `agent-roster-collective` is readable instead of
  truncated to `agent-roster-collec…`.
- The CSS guard now asserts the opposite of what it did in 0.8.3: expansions must carry neither
  `max-height` nor `overflow`, because nested scrolling is what made the content look incomplete.

## [0.9.0] - 2026-11-03

### The roster list is a ledger

- **Rows, not cards.** Each roster is one row: a 3px state edge (lit only for `error` / `warn`),
  a monospace id column, the title with its one-line description, right-aligned counts and a
  quiet pair of actions. Duplicate / copy-create / delete moved into the expanded area — 21
  rosters go from 105 always-visible buttons to 42.
- **The edge is the only loud thing.** Healthy rows carry no colour at all; the accent colour is
  reserved for the selected tab underline and the selected tag's left edge. Every colour still
  comes from `--dsw-alias-*` tokens, so light and dark themes stay consistent.
- **Teams are rows too**, collapsed by default, with the same state edge.
- **The header states what the library holds**: rosters, members, teams, and the owning
  `organization.yaml` id when the directory has one.
- Narrow panels (below 860px) fold the tag pool into a wrapping top row instead of clipping it.

## [0.8.3] - 2026-11-03

### The panel no longer cuts long content

- **The page owns its own scroll.** A global panel is mounted inside the centre column, which is
  `overflow: hidden`; a page that never asks for scroll silently clips everything below the fold —
  that is why the sources tab looked half-rendered as soon as a collection was expanded. `.rstr-page`
  now sets `height: 100%; min-height: 0; overflow-y: auto; overflow-x: hidden`.
- **Card grids no longer overflow narrow panels.** `repeat(auto-fill, minmax(380px, 1fr))` became
  `repeat(auto-fill, minmax(min(380px, 100%), 1fr))`, so a narrow column stops clipping cards on the
  right edge.
- **The expanded roster list scrolls inside its card** (`max-height: 340px`) instead of stretching
  the card without bound, and long roster titles ellipsize instead of pushing the badges out.
- Three regression assertions pin the three layers (page / grid / expanded list) in
  `test/client.test.js`, so a later style refactor cannot quietly bring the clipping back.

## [0.8.2] - 2026-11-03

### The whole family lives under one organization

- **The three example repositories moved too, and were renamed to their collection ids**:
  `dsh-agent-roster/agent-teams`, `dsh-agent-roster/metagpt-company`,
  `dsh-agent-roster/openmanus`. Their old `STofone/dsh-roster-*` names redirect, and each repo got
  its own `registry.json` and README links rewritten, so nothing in them points at the old owner.
- **`index/registry.json` follows**: every collection's `repo` (and `homepage`) now names the org,
  including the two collections that live in this repository.
- **All four repositories carry the `dsh-agent-roster` topic** (plus `dsh-plugin`,
  `agent-roster`, `deepseek-harness`), which is what makes the collections findable by topic
  rather than only by this hand-maintained index.

## [0.8.1] - 2026-11-03

### Moved to the `dsh-agent-roster` organization

- **The repository now lives at `dsh-agent-roster/dsh-agent-roster`** (GitHub keeps redirects from
  the old owner, so existing clones and links keep working). Nothing about the format, the tools or
  the published package name changes.
- **The default registry source follows the move**: `lib/remote.js` asks
  `https://raw.githubusercontent.com/dsh-agent-roster/dsh-agent-roster/main/index/registry.json`,
  so a fresh install that has not configured `indexes` does not depend on a redirect.
- **Package metadata and schema `$id`s point at the new home** (`package.json` homepage /
  repository / issues, and the four `schema/*.v1.schema.json` files), so editors and npm resolve
  the canonical location instead of a redirect.

## [0.8.0] - 2026-11-02

### Library organization (new root file)

- **`organization.yaml`** — an optional file at the library root, beside the roster directories.
  It declares which rosters belong to the library, their status (`active` | `archived`) and where
  they came from. It is the only file allowed to sit at the root, and it still cannot create
  anything: no teams, no members, no `agent_teams_add_member` arguments.
- **Three-way cross-check against the disk**, surfaced as diagnostics the panel already renders:
  declared but missing → **error**, present but undeclared → **warn**, declared `archived` but
  still in the library → **info**. Archiving is a declaration, not a deletion.
- **`roster_list` and `dsh-agent-roster validate` show it** (`organization=<id>`, the counts, and
  per-file `organization` / `organizationCheck` in `--json`);
  `schema/organization.v1.schema.json` covers the file for editor-side validation.
- **`orgs/agent-roster-collective/`** ships as a worked example: 21 self-authored rosters
  (63 members) covering review, incident response, data, docs, release, research and more.
- **`security-audit/capabilities.yaml`** in that example shows the two-file library: a roster plus
  its declared requirements, with `onMissing: degraded` so a deployment without the policy still
  builds the team but reports the gap instead of pretending it passed.

### Registry schema (new file)

- **`schema/registry.v1.schema.json`** — the shipped `index/registry.json` pointed at a schema that
  did not exist, so editors had nothing to lint against. The file now exists, mirrors
  `lib/remote.js#validateRegistry`, and `test/registry-schema.test.js` keeps the two aligned
  (field sets, id/repo/ref/path patterns, collection and roster limits).

### Removed

- **`INDEX_KIND`** (`dsh-agent-roster-index/v1`). Nothing ever produced that document: a registry
  collection already carries its `rosters` list, and `registry sync` recomputes it from the
  repository. Keeping a second manifest format would have been a second source of truth.

## [0.7.0] - 2026-11-02

### Honest verification (issue #2)

- **`omitted` is split in two.** "The roster did not declare this field" and "the roster declared
  a value, the runtime never persisted it" used to collapse into one status that the summary
  counted as "not degraded". They are now `omitted` (nothing to check, expected) and
  `not-persisted` (sent, no receipt, counted as degraded). `systemPrompt` lands in the second
  bucket because `team.json` members have no `executionPrompt` key at all — the persona was
  never actually verified before.
- **One predicate instead of three.** `isBindingFaithful` now delegates to
  `summarizeBinding(...).faithful`, so the note and the implementation cannot drift apart again.
- **Four mutually exclusive buckets** in `roster_verify`: `faithful` / `unverified` / `drift` /
  `missing`. `ok` requires `drift === 0 && missing === 0`, and `unverified` is printed on the
  status line and the summary instead of hiding inside "degraded".
- **Materialised tool filters are visible.** Each member shows `deny`/`allow` counts and a
  digest of the normalised list; the same `toolPolicy` materialising into two different deny
  lists inside one team is reported as policy drift.
- **Provenance.** `roster_create` emits `roster:<id>@<version>#<sha8>` for the created team's
  description; `roster_verify` parses it back and reports `absent` / `id-only` / `match` /
  `differ` / `unknown-roster`. The plugin still never writes team state.
- **New tool `roster_diff`** — roster-to-roster diff for generation hand-over: members matched
  by name (`aliases` are a hint, never auto-merged), effective values compared with their
  origin, persona compared by length and hash only.

### Capability requirements (new sibling file)

- **`capabilities.yaml`** — an optional file next to `roster.yaml` that declares what the
  deployment must provide: `requires.skills`, `requires.toolPolicies`, `onMissing`
  (`refuse` | `degraded`), `asOf` (date only) and `notes`. Unknown keys and unknown requirement
  categories are errors: model routing, plugin versions, credential pointers and business
  preconditions have no evidence source, so declaring them would only manufacture a new kind of
  false green.
- **Three states, not two.** `checkCapabilities` answers `present` / `missing` / `unknown`;
  only `missing` (the evidence source explicitly says no) trips the gate. `unknown` is neither a
  pass nor a failure and is always printed.
- **`roster_create` refuses instead of warning.** With a `missing` requirement under
  `onMissing: refuse` it emits no `agent_teams_add_member` argument at all and prints where each
  requirement has to be installed. `onMissing: degraded` hands over the arguments and records
  the debt.
- **`roster_verify`** gains `requires=<missing>missing/<declared>` and `capabilityBlocked` in its
  status line, a capability section in the body, `ok` includes `capabilityBlocked === 0`, and a
  structured `capabilities` field.
- **`roster_show`** prints the declaration block.
- New `schema/capabilities.v1.schema.json`, pinned to `lib/capabilities.js` by
  `test/capabilities.test.js`.

- **The panel sees it.** Capability requirements surface as roster diagnostics: a missing
  `toolPolicies` requirement is `error` under `refuse` (the sidebar badge turns red) and `warn`
  under `degraded`; skill requirements are `capability-skills-unverified` / `info` because the
  panel snapshot is synchronous and cannot enumerate the catalogue; an unset `knownToolPolicies`
  yields one `capability-cross-check-skipped` entry naming the affected rosters.

### Docs

- README (both languages): six tools, the new verification buckets, `roster_diff`, a
  "one roster per directory, two generations per machine" section answering how to keep both
  generations side by side, and a "capability requirements" section covering the three-state
  check and the gate.

## [0.6.2] - 2026-10-30

### Packaging

- `peerDependencies` for `@deepseek-ai/dsh-tools` no longer uses the wildcard. node-semver only
  admits a prerelease version when one comparator in the range shares its exact
  `major.minor.patch` tuple and itself carries a prerelease tag, so `*` — like the broad
  `>=0.0.1-rc.1 <0.2.0` form — silently excludes every prerelease harness build. The range is now
  `^0.1.0-rc.1 || ^0.2.0-rc.1 || ^0.2.1-rc.1 || ^0.3.0-rc.1`, which admits the 0.1.x, 0.2.0-x,
  0.2.1-x and 0.3.x prerelease lines while still refusing 0.4.x prereleases.
- No runtime change; the peer stays optional because the host always provides the module.

## [0.6.1] - 2026-10-30

### Custom registry mirror

- New config field `registryMirror`: type any npm registry URL in Settings (download section)
  and index packages published as npm packages are fetched from there instead of the region
  presets. Sub-paths are kept, so corporate Nexus layouts such as
  `http://nexus.corp.local/repository/npm` work.
- Precedence: a registry pinned inside a source wins, then `registryMirror`, then `region`.
  A blank or malformed value is ignored instead of silently disabling downloads.
- Tests: 195 passing (mirror normalisation, precedence, config-view passthrough).

## [0.6.0] - 2026-10-30

### Captain verification and applying a roster

- The panel now compares an archive's `captain` block with what the deployment actually says:
  provider / model / reasoning-effort / persona prefix are read from every profile's
  `cordis.patch.yml` and reported as `match`, `differ`, `undeclared` or `unknown`.
  Unreadable deployment config is never reported as a pass.
- New `POST /plugins/dsh-agent-roster/apply`: picks an existing session or creates a new one,
  applies the declared model to that session, and queues a prompt that builds the team with
  `agent_teams_create` + `agent_teams_add_member` + `roster_verify`. The plugin still never
  creates teams itself.
- `/library` now also returns the session list (read-only) and the captain section.
- `roster_verify` reports the captain checks next to the member checks.
- Panel: captain card inside each archive with the declared routing, the four-state checks and an
  "apply" row (existing session / new session + optional working directory).
- Locale dictionary gained the `captain` section in both languages.
- Header actions moved to where they act: import/new archive on the archive tab, "refresh sources"
  on the sources tab (bypasses the TTL and re-reads the index), and a gear button that opens a
  settings dialog (language, download region, roster directories, resolved paths).
- The panel fills the whole page (no `max-width` on the outer container) and the archive
  list gains a tag pool on the left: every tag in the library with its count, multi-select
  narrows with AND semantics, one click clears.

## [0.5.1] - 2026-10-29

### Fixed

- **配置视图漏了两个字段**：`configView` 只转发了 `rosterDirs`/`knownToolPolicies`/`agentTeamsStateDir`，
  面板与路由读不到 `indexes` 与 `region`——于是设置里关掉远端（`indexes: false`）不生效、
  `region: china` 也不生效。现在四个字段都转发，`indexes` 的三种取值（`undefined`/空数组 = 官方源、
  `false` = 关掉远端、数组 = 自定义源）原样保留。
- **缺省档案库目录退回旧的相对路径**：`rosterDirs` 未配置时曾退回 `["rosters"]`（相对当前工作区），
  与 0.3.0 起的“留空 = 全局库 `$DSH_HOME/agent-roster`”不一致；一键拉取会把档案写进工作区而不是全局库。
  现在缺省统一为空串（全局库）。测试 162 → 163。

### Added

- 官方索引 `index/registry.json` 新增三个迁移自上游的 collection：
  `agent-teams`（wshobson/agents，MIT，4.2 万星）、`metagpt-company`（MetaGPT，MIT）、
  `openmanus`（OpenManus，MIT）。三份档案在各自仓库的 `rosters/<id>/roster.yaml`，可在面板“档案源”页一键拉取。

## [0.5.0] - 2026-10-29

### Added

- **公共档案源（registry）**：`indexes` 配置订阅 `https` 的 `registry.json` 或 `npm:pkg`；默认只有官方源
  `STofone/dsh-agent-roster` 的 `index/registry.json`。索引按 **TTL 一小时** 缓存（等于未认证 GitHub 的
  60 次/小时配额），`refresh=1` 才绕过缓存且有 60 秒最短间隔；网络失败沿用上次缓存并说明原因，
  不会把「没拉到」显示成「没有档案」。
- **一键拉取到本机**：面板新增「档案源」页签，列出每个 collection 的标题、仓库、登记份数与上次拉取时间，
  点「拉取到本机」把整目录写进全局档案库。写入是幂等的：内容相同跳过、本地改过默认**不覆盖**并报冲突数，
  只有显式 `overwrite` 才替换。对应 `POST /plugins/dsh-agent-roster/install`。
- 第 5 个工具 `roster_index`：列出索引源状态与 collection；给定 `collection` 时只读地把那套档案拉下来看。
- `lib/serialize.js`：把已校验档案还原成落盘 JSON（只写语义字段，不带 `inherited`/`origin`/`file` 之类副产物）。
- `.github/workflows/registry.yml`：校验 `index/registry.json`、比对仓库真实文件、跑测试。

### Fixed

- `indexes: []` 现在明确表示「用官方源」——此前空数组会被当成「没有源」，装上插件后档案源页签就是空的。

## [0.4.0] - 2026-10-29

### Added

- 成员声明字段 `description`、`aliases`、`skills`、`examples`：文档与派活用的信息，明确标注为声明层。
  `aliases` 参与核对匹配，改名后不再出现「未部署 + 无档案」的假报警；`skills` 与宿主技能目录交叉核对。
- 档案级 `captain` 段：记录队长（＝创建团队的那个会话）应该是什么样，给出可复制的 profile 片段。
  agent-teams 没有 captain 成员行，档案只声明、不改写会话。
- `schema/roster.v1.schema.json`：编辑器与外部工具用的 JSON Schema，由 `test/schema.test.js` 与运行时常量对齐。
- 测试：声明字段校验、别名冲突、队长段、别名核对、技能核对、schema 对齐（共 153 例）。

## [0.3.0] - 2026-10-29

### Changed

- **档案库默认全局**：`rosterDirs` 留空时使用 `<DSH_HOME>/agent-roster`（默认 `~/.dsh/agent-roster`），
  不再按工作区展开。docker 部署下 `$DSH_HOME` 就是被挂载的数据卷，档案天然落在持久化位置。
  只有显式写相对路径（如 `examples`）才按工作区解析——那是显式例外。
- 四个模型可见工具的默认档案库、面板快照、写路由白名单统一走同一套解析（`lib/home.js`），
  「工具读的库」和「面板写的库」不再可能指向不同目录。
- 面板配置区新增「数据目录」一行；档案库目录留空时显示全局默认路径，而不是空白。

### Added

- `lib/home.js`：`$DSH_HOME` > `~/.dsh` 的解析、`~` 展开、全局/工作区目录判定。
- 首次向不存在的全局目录写入时自动创建目录树（面板新建/导入即可用，无需先手动建目录）。
- 测试：全局库解析、空配置只有一个全局根目录、首次写入自动建目录（共 135 例）。

### Fixed

- 空档案库不再产出任何诊断或体检提示：目录还没建（首次保存会自动建）、目录里还没有档案、
  以及「没配 knownToolPolicies」都不再各发一条 info/warn。面板「体检」页签的角标只统计
  真正需要处理的问题（warn/error），info 不再挂数字。

## [0.2.1] - 2026-10-29

### Fixed

- 面板样式只用宿主语义 token（`--dsw-alias-*`），删掉全部硬编码颜色和浅色兜底——暗色主题下不再
  「白底白字」。正文、徽标、按钮、提示条、模态框在两个主题下都按 WCAG AA 复核过（脚本对真实
  token 求对比度，两主题 0 违规）。
- 徽标不再用「深色文字压浅色底」的语义色当正文色（宿主语义色本身是给图标用的，小字压不住），
  改为语义色描边 + 正文色文字；分段控件的选中态同理。
- 模态框改用 `bg-layer-1`，`bg-overlay` 在暗色下是中间灰，压不住次级文字。
- `README.zh.md` 的用例数从 122 更新为 123。

### Added

- 回归测试：`client.js` 的 CSS 不允许出现硬编码颜色，且只能引用 `--dsw-alias-*`。

## [0.2.0] - 2026-10-29

### Added

- 面板从「只看」变成「能管」：三个页签（档案 / 团队 / 体检）。档案页支持新建、编辑、复制、
  删除、导入、导出，编辑器有表单与源码两种模式，覆盖前留 `.bak`；团队页只读状态目录，列出每个
  团队的成员、模型路由、是否与档案一致，以及团队任务；体检页集中回答「配置有没有指错」。
- 写路由 `POST /plugins/dsh-agent-roster/rosters`：同源（`connection` 围栏）、`application/json`
  校验、请求体上限、档案库根目录白名单；`create` / `update` / `delete` / `import` / `export`
  五个动作，宿主侧校验失败原样返回诊断，客户端不直接写文件。
- 只读路由 `GET /plugins/dsh-agent-roster/document`：单份档案原文 + 解析结果，供编辑器源码模式。
- 只读路由 `GET /plugins/dsh-agent-roster/locale`：面板词典（`en` / `zh`）。
- 中英双语：面板与宿主文本都走词典（`locale/*.json`），设置页新增「语言」小节
  （`auto` / `zh` / `en`），默认跟随 DSH；语言变化时面板实时重渲染。
- 设置页 `settings.section` 小节：语言选择 + 只读配置摘要（目录、状态目录、已声明策略数）。
- 面板顶部一条「需要处理的事」徽标，配置类提示集中在体检页，不再把噪声堆到首屏。
- `scripts/check-locale.mjs`：静态 `t()` 键必须两本词典都存在，避免界面漏词。
- 面板快照扩展：`teams`（团队与成员核对）、`hints`（配置体检）、`counts`、`deployments`。
- `lib/http.js`、`lib/write.js`、`lib/service.js`、`lib/teams-state.js`：路由工具、写入计划与
  执行、面板快照投影、状态目录只读解析。
- 单测 111 个用例（新增写入计划/执行、快照与提示、路由契约）。

### Changed

- 面板改为整页布局（`main` 键控槽 + `sidebar.panellist`），设置页只保留语言与配置摘要。
- `package.json` `dsh.client.inject` 增加 `@deepseek-ai/dsh-client-ui-settings`。
- 版本 0.1.0 → 0.2.0。

## [0.1.0]

### Added

- 档案格式 `dsh-agent-roster/v1`：`<root>/<roster-id>/roster.{yaml,yml,json}`，一份档案一个目录。
- 校验器：结构、取值、上限、安全（保留字符 / 提示注入特征）四类检查；未知键直接报错。
- 档案库扫描：按目录探测档案文件，重复文件、散落文件、不可读目录都出诊断，不静默跳过。
- 桥接层：把成员翻译成 `agent_teams_add_member` 参数与 `agent_teams_create` 的 `plan.members`，
  每个字段标注 `direct` / `config` / `declaration` 归宿。
- 核对层：只读 `dsh-agent-teams` 的 `team.json`，逐字段比对并判为 `applied` / `overridden` /
  `omitted` / `unconfirmed`；状态缺失时降级而不是假装通过。
- 四个工具：`roster_list`、`roster_show`、`roster_create`、`roster_verify`。
- 左侧栏面板：`sidebar.panellist` 一行图标 + 同 id 的 `main` 键控槽整页内容；点击后在主区域
  打开工作区 × 档案库快照（只读路由 `/plugins/dsh-agent-roster/library`），档案卡片与成员表；
  取不到工作区注册表时标注回退到进程工作目录。
- CLI `dsh-agent-roster`：`validate` / `list` / `version`，`--dir`、`--known-policy`、`--json`；
  退出码 0 = 通过，1 = 至少一个 error，2 = 用法错误。
- 两座示例档案库（`examples/core-review`、`examples/research`）。
- 单测 88 个用例，覆盖格式、解析、校验、扫描、路径解析、桥接、核对、无损 JSON、工具契约（状态行/无损输出）、客户端加载器契约（两个槽位 + 身份一致）、面板快照与包清单自洽。
- 宿主半边冒烟脚本 `scripts/host-smoke.mjs`：用真实 `defineTool` 注册并调用四个工具，断言输出可无损往返。

### Changed

- 「没配 `knownToolPolicies`」改为档案库级只发一条 `tool-policy-cross-check-skipped`（info），
  不再每份档案重复一条 `tool-policy-unverified` 警告——一个库级事实不该放大成 n 行噪音。
- 四个工具的渲染文本首行改为 `k=v` 状态行（如 `[roster_list] rootDir=… total=2 ok=2`）：
  模型读到的是渲染文本，结构化字段不会自动出现，状态行让"成功没有/命中没有"不必靠中文措辞去猜。

### Fixed

- `volatile` 配置字段在 `apply()` 里是 `{ get, write }` 引用对象，原来被当成普通值读，导致面板与工具
  永远读默认值。改为经 `lib/config-view.js` 每次访问取当前值。
- `roster_list` / `roster_show` / `roster_create` 忽略 `path` 参数、只扫配置目录；现在显式 `path` 即覆盖。
- 工具返回值含 `undefined` 键，运行时按 `value is not lossless JSON` 整次拒绝；缺失值统一写 `null`，
  且所有返回值先过 `lib/json.js#lossless`。

[1.17.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.16.1...v1.17.0
[1.16.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.16.0...v1.16.1
[1.16.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.15.0...v1.16.0
[1.15.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.14.0...v1.15.0
[Unreleased]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.38.0...main
[1.38.2]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.38.0...v1.38.2
[1.38.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.37.0...v1.38.0
[1.37.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.36.0...v1.37.0
[1.36.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.35.0...v1.36.0
[1.35.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.34.0...v1.35.0
[1.34.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.33.1...v1.34.0
[1.33.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.33.0...v1.33.1
[1.33.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.32.1...v1.33.0
[1.30.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.29.0...v1.30.0
[1.32.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.32.0...v1.32.1
[1.32.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.31.0...v1.32.0
[1.31.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.30.0...v1.31.0
[1.29.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.28.5...v1.29.0
[1.28.4]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.28.3...v1.28.4
[1.28.5]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.28.4...v1.28.5
[1.28.3]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.28.2...v1.28.3
[1.23.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v1.23.0
[1.22.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v1.22.0
[1.14.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.13.7...v1.14.0
[1.13.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.12.1...v1.13.0
[1.13.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.13.0...v1.13.1
[1.13.2]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.13.1...v1.13.2
[1.12.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.12.0...v1.12.1
[1.12.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.11.0...v1.12.0
[1.11.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.10.0...v1.11.0
[1.8.3]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.8.2...v1.8.3
[1.8.4]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.8.3...v1.8.4
[1.9.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.8.4...v1.9.0
[1.10.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.9.2...v1.10.0
[1.9.2]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.9.1...v1.9.2
[1.9.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.9.0...v1.9.1
[1.8.2]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.8.1...v1.8.2
[1.8.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.8.0...v1.8.1
[1.8.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.7.2...v1.8.0
[1.7.2]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.7.1...v1.7.2
[1.7.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.7.0...v1.7.1
[1.7.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.6.1...v1.7.0
[1.6.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.1.0...v1.2.0
[0.13.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.13.0...v0.13.1
[1.0.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.13.1...v1.0.0
[1.1.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v1.0.0...v1.1.0
[0.13.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.11.1...v0.12.0
[0.11.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.11.0...v0.11.1
[0.11.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.10.7...v0.11.0
[0.10.7]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.10.6...v0.10.7
[0.10.6]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.10.5...v0.10.6
[0.10.5]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.10.4...v0.10.5
[0.10.4]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.10.3...v0.10.4
[0.10.3]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.10.2...v0.10.3
[0.10.2]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.10.1...v0.10.2
[0.10.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v0.10.0
[0.9.2]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v0.9.2
[0.9.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v0.9.1
[0.9.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v0.9.0
[0.8.3]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v0.8.3
[0.8.2]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v0.8.2
[0.8.1]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v0.8.1
[0.8.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v0.8.0
[0.7.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v0.7.0
[0.2.0]: https://github.com/dsh-agent-roster/dsh-agent-roster/releases/tag/v0.2.0
