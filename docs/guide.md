# 使用手册

完整的手册：[README](../README.md) 是快速开始，这一份讲清格式、工具、面板、路由、配置与诊断。

本文件覆盖：三种落盘形态 · 档案格式（v1）· 角色 → 档案 → 产物（v2）· 正文引用 · 公共知识 · 字段归宿 · 能力要求 · 档案空间 · 左侧栏面板 · 工具 · 命令行 · 路由 · 配置 · 诊断 · 与 `dsh-agent-teams` 的关系。

## 长会话为什么会腐烂，档案层怎么应对

一个会话一直用下去，会在三个地方出问题。这里说的不是「模型不行」，是上下文这件工具有上限。

**精度腐烂。** 折叠是有损的：折过几次之后，留在上下文里的是一棵摘要树。路径、错误原文、「当时为什么否掉另一个方案」这类细节最先掉——它们不在任何一条摘要的结论里。表现是会话开始重议已经定过的事，或者「记得」一个其实没定过的决定。

档案层的做法是**把结论放到文件里**，让它不参与折叠：

- 角色正文写清分工、边界、为什么这么定；`handover` 写换代时要做的动作（含定时器、唤醒、归档这类）；
- `knowledge/` 只把标题、概要、路径放进提示词（每条概要 ≤200 字符，一次最多 8 条），正文按需打开；
- 成员的上下文包带旧会话 id 与会话日志路径，摘要压掉的东西还能回去读原话。

它做不到的：**没写下来的东西找不回来**。折叠丢掉的口头推理，如果没有在当下落进档案，换代之后就真的没有了。所以「写档案」要趁会话还记得的时候做。

**底噪变贵。** 每一回合重发的不是只有新话，还有系统提示、工具 schema、以及之前所有摘要。会话跑到三百回合，问一句「今天几号」也按几十 K 计价。压缩能压低上限，但压不到零。

换代把这条曲线截断：新会话从零开始，只收到一条起始消息——交接摘要（≤2000 字符）、每名成员一段（≤800 字符）、可执行的分步清单。知识只给标题与路径。旧对话不进入新上下文。

它做不到的：新会话仍然要付系统提示与工具 schema 的固定成本，也会重新开始积累。这是「定期换机油」，不是「永不磨损」。

**单点污染。** 一次糟糕的折叠把关键约束摘掉了，后面所有推理都建立在它上面。这种错不会报错，只会让会话越来越不讲道理。

所以档案层把「可核对」当第一性：

- `validate` / `compile` 出错时带**文件路径与字段**（例如 `unknown-role (/path/rosters/x/roster.yaml · captain.role)`），不通过就是红；
- 编排的门必须有可执行 `verify`（命令 + 期望退出码），没有就报 `gate-unverifiable`，挡在编译期；
- `roster_verify` 拿档案比运行时**真正存下的值**：模型、工具边界、人设、运行中的人设是否已经过期、交接包是否真的送到成员手里；
- 证据不够时写「无法核对」，不写「通过」。

它做不到的：判断一个**自洽但错误**的决定。档案能保证「跑起来的团队和文件一致」，保证不了「文件里的判断是对的」——那要靠评审和门里的判据。

一句话：它不让单个会话永葆青春，也不迁移对话；它让换代变得便宜，并且换完能核对。

## 三种落盘形态

| 形态 | 目录特征 | 由谁产生 |
|---|---|---|
| **平铺库（v1）** | `<根>/<id>/roster.yaml` | 手写、单份安装、老库 |
| **空间（v2）** | `<根>/shared-roles/` + `<根>/rosters/`（+ 可选 `snippets/`、`space.yaml`；旧名 `<根>/roles/` 仍读） | 手写、`migrate`、`clone` |
| **拉取副本** | 空间或平铺库 + `.dsh-roster-origin.json`（来源账本） | `clone` / 面板「拉取整个空间」 |

两种档案版本语义同一套，只是磁盘形态不同；面板的档案详情与 `roster_list` / `roster_show` 都会标出 `format: roster@1 | roster@2`。**v1 已冻结**：只修 bug、不再加字段；需要角色复用、`{{> …}}` 引用、公共知识或编排时用 v2。按合集安装（`/install`）落的是摊平后的 v1，要保留空间布局请用整空间拉取。

`space.yaml` 是**可选**的登记层：有它就有「声明了几份、实际几份、缺了谁、谁没登记」的核对；没有它，库仍按目录扫描，只是没有这层对账。收藏存在库根的 `.dsh-roster-favorites.json`（点文件，扫描器跳过）。

### 人设档案（没有成员的档案）

`members: []` 是合法写法，但**必须有队长人设**（`captain.persona` 指一个文件，或 `captain.role` 引一个角色）；否则报 `persona-without-captain`。这种档案叫**人设档案**：它描述的是「一个会话该以谁的身份工作」，不建团队、没有成员。

三条用法：① 面板「应用」到已有会话；② `roster_adopt({ref})` 绑到**调用它的那个会话**（同名 section 每步重读，账本记在 `<DSH_HOME>/roster-persona-bindings.json`，重启/重载后自动补挂）；③ `roster_iterate` 换代——先问落点（新开会话 / 当前会话），交接摘要写进 `.dsh-handover/`，人设绑到目标会话，**不建团队**。

`roster_team` 仍会对人设档案返回 `persona-roster`：建团至少要有一个成员。

## 档案格式（v1，平铺库）

```yaml
kind: dsh-agent-roster/v1
roster: core-review          # 必须与所在目录名一致
version: 1.0.0               # 精确 SemVer
title: 核心评审组
description: 负责代码评审与发布把关的固定成员。
license: MIT
maintainers: [STofone]
tags: [review, release]

defaults:                    # 成员共享的路由默认值
  provider: deepseek-official
  model: deepseek-flash
  reasoningEffort: high

members:
  - name: reviewer           # kebab-case，团队内唯一
    role: 代码评审
    systemPrompt: |
      你先找语义错误，再看风格。
    toolPolicy: readonly
  - name: release-manager
    role: 发布把关
    systemPrompt: |
      你核对变更、版本号与回滚方案。
    model: deepseek-v4-pro

captain:                     # 可选：记录队长（= 创建团队的那个会话）应该是什么样
  name: lead
  provider: deepseek-official
  model: deepseek-flash
  personaPrefix: |
    派活前先复述目标与验收标准。
```

| 键 | 必填 | 说明 |
|---|---|---|
| `kind` | 是 | `dsh-agent-roster/v1` |
| `roster` | 是 | kebab-case id，必须等于目录名（位置即身份） |
| `version` | 是 | 精确 SemVer，不接受范围 |
| `title` / `description` / `license` / `maintainers` / `tags` | 否 | 展示与检索元数据 |
| `defaults` | 否 | 成员继承的 `provider` / `model` / `reasoningEffort` |
| `members` | 是 | 1–32 个 |
| `captain` | 否 | 不创建会话、不写团队状态；人设由插件注入队长会话的 system prompt（会话级 section，与成员侧同构）。`roster_verify` 报「已嵌入 / 未嵌入」，与部署 preset 的 persona 差距仍报 `needs-config` |

成员键：`name`、`role`、`systemPrompt`（必填），以及 `provider`、`model`、`reasoningEffort`、`toolPolicy`、`fallback`、`toolScope`、`maxTokens`、`title`、`tags`、`notes`、`description`、`aliases`、`skills`、`examples`。

同一目录按 `roster.yaml` → `roster.yml` → `roster.json` 探测，**只认一份**；出现第二份是 error，绝不静默挑一份。未知键一律 error。

## 角色 → 档案 → 产物（v2）

### 角色

角色有两处作用域，指向同一套 `AGENT.md` 格式：

- **共享角色** `shared-roles/<name>/AGENT.md`：整座库都能引用，适合通用角色；旧名 `roles/` 仍能读（**已弃用**），报一条 info 并给出改名命令。
- **档案本地角色** `rosters/<id>/roles/<name>/AGENT.md`：只被这一份档案解析得到，另一份档案引用它会在编译期报 `unknown-role`。
- 两处同名时按**就近原则**用本地这一份，并报 info `role-local-overrides-shared`（覆盖不静默）。

`shared-roles/<name>/AGENT.md` 的格式：

角色是「一个目录 + 一份精确命名为 `AGENT.md` 的文件」；目录可以嵌套（最多 3 层），但**一个目录只能有一份角色**。角色身份取 frontmatter 的 `name`，不是目录名；重名是 error。

```yaml
---
kind: "dsh-agent-roster/role@1"
name: "core-review-lead"
version: "1.0.0"
role: "队长"
title: "编排与取舍"
description: "编排这次审查、拆任务、合并结论；不写具体代码"
tags: ["orchestration"]
route:
  provider: "deepseek-official"
  model: "deepseek-flash"
  reasoningEffort: "high"
tools:
  policy: "read-only"
requires:
  skills: ["frontend-skill"]
---
```

正文就是人设。`prompt.parts` 可以再拆若干片段，按顺序拼在正文之后；片段必须位于角色目录内（越界即 error）。

### 档案 `rosters/<id>/roster.yaml`

```yaml
kind: dsh-agent-roster/roster@2
id: core-review
version: 1.0.0
title: 核心评审组
description: 一个小团队：队长拆任务，评审把关，修复收尾。
license: MIT
maintainers: [stofone]
tags: [review, example]

defaults:
  route:
    provider: deepseek-official
    model: deepseek-flash
    reasoningEffort: high
targets: [agent-teams/members]

members:
  - as: reviewer            # 团队里的名字
    role: reviewer@1.0.0    # 引用角色与精确版本
  - as: fixer
    role: fixer@1.0.0
    prompt:
      append: overrides/fixer.md   # 成员级追加，拼在执行提示词末尾

captain:
  role: lead@1.0.0
  persona: captains/lead.md    # 文件路径（相对档案目录），内容是队长人设

orchestration:
  shape: gate-pipeline
  stages:
    - id: build
      serial: [fixer]
    - id: audit
      parallel: [reviewer]
  gates:
    - id: tests-pass
      after: [audit]
      by: reviewer
      requires: [现有测试全部通过]
      verify:
        - command: node --test
          expectExit: 0

requires:
  toolPolicies: [member-safe]
onMissing: refuse
```

档案级键：`kind`、`id`、`version`、`title`、`description`、`license`、`maintainers`、`tags`、`defaults`、`targets`、`members`、`captain`、`orchestration`、`handover`、`requires`、`onMissing`、`notes`。

执行提示词只有一种拼法（`lib/frontmatter.js#assemblePrompt`）：

```
executionPrompt = join("\n\n", [成员 prepend, 展开引用后的正文, ...prompt.parts, 成员 append])
```

预算口径按**字符**：正文 8000、单片段 6000、片段 16 个、展开后 12000、成员追加 6000。

### 编排与门

`orchestration.stages` 是阶段（`serial` / `parallel` 列表，可选 `join`、`on`、`maxRounds`），`gates` 是门（`after`、`by`、`requires`、`verify`）。

门没有可执行判据就是 error（`gate-unverifiable`）：每条 `verify` 必须给出 `command` 与 `expectExit`（1–8 条）。**能被机器跑的才算门**，纯文字标准只能写进 `requires` 供人看。

门还可以声明**失败回边**：没过时回到哪个阶段、最多重试几轮。

```yaml
gates:
  - id: tests-pass
    after: [audit]
    onFail: { to: repair, maxRounds: 2 }
```

- `onFail.to` 必须是已声明的阶段，且不能在本门自己的 `after` 里（那是原地重试，没有修复动作）——`onfail-immediate`。
- 它必须被另一个门的 `after` 覆盖，否则修完回不到任何一个门，这条回边没有出口——`onfail-dangling`。
- `maxRounds` 必填（1~5）——没有上限的重试等于死循环。
- 两条回边可以互相指，但环上的轮数乘积必须 ≤ 5（`onfail-unbounded`）。`after` 只声明先后，不构成可判定的环。

### 编译产物

```bash
npx dsh-agent-roster compile --roster examples/rosters/core-review --write
```

- `dist/<id>-<version>.json`（`compiled@1`）：自包含，成员带 `executionPrompt`、`promptStats`（字符数、逐段 `{path, kind, line?, sha256}`、整体 sha256）与 `provenance`；`source` 里带发现元数据（标题、描述、标签、许可、维护者）。
- `dist/<id>-<version>.tasks.json`（`plan@1`）：有编排时生成，`executor: "captain"`，队长按图施工。
- 失败轮次可用 `--run <回执>` 把 `run@1` 的失败并入重试卡。

## 正文里的引用

人设正文可以就地引用一段共享片段，**独占一行**才算：

```markdown
{{> snippets/report-shape.md}}
```

- `snippets/…` 与 `knowledge/…` 相对**库根**；其余路径相对**角色目录**，越界即 error。
- 只展开一层：被引文件里再出现 `{{>` 是 `include-nested`。
- 同一文件引两次就展开两次；`prompt.parts` 仍拒绝重复。
- 预算按**展开后**算：单片段 6000、整篇 12000、最多 32 处。
- 报错带整份文件的行号，`promptStats` 记 `{path, kind: "include", line, sha256}`。
- 不做条件、循环、变量：档案要能逐字读懂，也要能被静态校验。

`snippets/` 与 `knowledge/` 只属于 v2 库；`dist/` 不随 `clone` 拉取，需要本地重新编译。

## 公共知识

`knowledge/` 是库根的**共享知识**目录，与 `snippets/` 同级但**消费方式不同**：

| 方式 | 写法 | 去向 | 适合 |
|---|---|---|---|
| 内联全文 | 正文里 `{{> knowledge/xxx.md}}`（独占一行） | 整段进 `executionPrompt`，受 12000 预算 | 短规则、约定、清单 |
| **概要 + 路径** | 角色或 roster 的 `knowledge: [xxx]` | 「标题 + 一行概要 + 库根相对路径」进队长与成员的 `executionPrompt` | 大多数项目知识：模型知道有什么、要时自己打开 |
| 指针（空间登记） | `space.yaml` 的 `knowledge:` | 「绝对路径 + 哈希 + 标题」给队长起始消息；`clone`/`update` 据此拉取与核对 | 长文档、只在交接时用到的材料 |

```yaml
# roles/writer/AGENT.md 的 frontmatter（roster 级同名字段作用于全员）
knowledge:
  - project-map            # 简写，等价于 knowledge/project-map.md
```

```markdown
<!-- knowledge/project-map.md：标题与概要可直接写在 frontmatter -->
---
title: 项目地图
summary: 仓库布局、关键目录与验证命令。
---

正文……（不进提示词，模型按路径打开）
```

- 没有 frontmatter 也能用：标题取第一个 `# 标题`，概要取第一个非标题段落（截断到 200 字符）。
- **只有概要进提示词，正文永不进**——概要缺失时退化成「只有标题 + 路径」，不会静默贴全文。
- 缺失文件是 error `missing-knowledge`（编译即红）；声明超过 8 条时提示词只放前 8 条，其余仍可按路径打开。
- `space.yaml` 的登记仍是**声明**：`clone` 会按登记把文件拉下来（没被任何角色引用也拉），`validate` 核对存在与哈希（缺文件 error `space-knowledge-missing`、哈希不符 warn `space-knowledge-drift`、未登记 info `space-knowledge-undeclared`）。
- 不做第二真源：知识只有这一份文件，登记只记路径与哈希，不复制正文。

## 每个字段到底落在哪

| 归宿 | 字段 | 运行时是否真的接收 |
|---|---|---|
| **direct** | `name`、`role`、`systemPrompt`、`provider`、`model`、`reasoningEffort`、`toolPolicy` | 传给 `agent_teams_add_member` |
| **config** | 档案库目录、团队状态目录、语言、索引源等 | 插件自己的配置，不进团队 |
| **declaration** | `description`、`aliases`、`skills`、`examples`、`tags`、`notes` | 只做文档与校验；`skills` 永不自动加载 |

`captain` 是独立一段：它不是成员字段，也不进 `agent_teams_add_member`；人设由插件在队长会话上注册 `deployment:persona-prefix` section 注入，模型仍来自部署。

`roster_create` 输出的每个字段都带这一类标注；`roster_verify` 只比对运行时实际存下的值。

## 能力要求（`capabilities.yaml`）

档案旁可以有一份兄弟文件，声明「建这支队伍前，部署侧必须提供什么」：

```yaml
requires:
  skills: [frontend-skill]
  toolPolicies: [member-safe]
  documents:
    - path: docs/runbook.md
      sha256: 3f2a…            # 可选：钉住内容，而不只是文件名
onMissing: refuse        # refuse（默认）| degraded
```

- 只声明**能核对**的三类：技能是否装进目录、策略 id 是否在部署里声明过、文档是否在（写了 sha256 就连内容一起核）。
- 三态：`present` / `missing` / `unknown`；只有 `missing` 触发 `onMissing`，`unknown`（证据源缺席）不算通过。
- `refuse` 时 `roster_create` 不出参数并说明缺什么；`degraded` 出参数但逐条标注。
- 文档路径相对**档案库根**（不是档案目录），`..` 与绝对路径一律拒绝。文件不在是 `missing`；文件在但内容与写死的 sha256 对不上，同样是 `missing`（`why: sha-mismatch`）。文档**永远不会拼进** `executionPrompt`——它是证据，不是人设正文。

## 档案空间（`space.yaml`）

```yaml
kind: dsh-agent-roster/space@1
space: agent-roster            # 必须等于目录名
title: 团队档案合集
description: 多份档案放在同一个仓库里。
license: MIT
homepage: https://github.com/…
maintainers: [STofone]
layout: monorepo               # monorepo | flat
rosters:
  - id: core-review
  - id: research
    status: active             # active | archived
roles: [core-review-lead, reviewer]   # 可选：声明角色
```

- `layout` 描述文件布局，不描述数量：`monorepo` 是 `rosters/<id>/roster.yaml`，`flat` 是 `<id>/roster.yaml`。
- 登记与磁盘对账：缺 → error `space-roster-missing`；多 → warn `space-roster-undeclared`；归档但仍在 → info。
- 库根可以只是"容器"：`clone` / 面板「拉取整个空间」把空间落在 `<库根>/<space-id>/`，面板与工具会把每座空间各自展开成一座库；库根本身不是空间，也不该把 `space.yaml` 放在库根冒充。
- 来源坐标 `github:owner/repo` 与 `owner/repo` 等价：拼 `raw.githubusercontent.com` 前会先归一。
- 一份档案都没拉到不是"成功"：会以 `clone-no-rosters` 失败，而不是留下一个只有 `space.yaml` 的空空间（那会让面板显示"已拉取"却一份档案都看不到）。
- **仓库里写 `origin` 是 error**：来源就是仓库本身，再写一遍等于第二个真源。只有拉下来的本地副本可以带 `origin: {repo, ref, path}`。

### 整空间拉取

```bash
npx dsh-agent-roster clone --repo dsh-agent-roster/agent-teams --space agent-teams --dir /tmp/clone
```

按原布局拉 rosters、roles、`parts/`、`snippets/`、`knowledge/` 与 `space.yaml`，并写一份来源账本 `.dsh-roster-origin.json`（`origin`、`commit`、`pulledAt`、每个文件的 `sha256` 与 blob id）。`dist/` 有意不拉。

### 让副本保持更新

```bash
npx dsh-agent-roster update --dir /tmp/clone/agent-teams           # 只看
npx dsh-agent-roster update --dir /tmp/clone/agent-teams --write   # 快进
npx dsh-agent-roster update --dir /tmp/clone/agent-teams --accept  # 把本地内容记成新基线
```

逐文件三方对比（账本 / 磁盘 / 该 ref 的远端），七态。除了账本里记过的文件，它还会读远端 `space.yaml` 的声明，发现**远端新增、本地账本里没有的** `knowledge/` 与 `rosters/` 文件——这类文件原来永远显示「干净」。

逐文件三方对比（账本 / 磁盘 / 该 ref 的远端），七态：

| 状态 | 含义 | `--write` |
|---|---|---|
| `clean` | 两边都没动 | 不动 |
| `local-only` | 本地改了、远端没动 | 不动 |
| `remote-only` | 远端改了、本地没动 | 替换并更新账本 |
| `diverged` | 两边都改了 | **不动**，打印两边 sha 与 diff |
| `remote-deleted` | 远端删了 | 不动，本地保留并标记 |
| `missing` | 本地没了 | 只报告 |
| `unverified` | 远端没回话 | 不动；**不算干净** |

刻意**不做自动合并**：这些是 YAML 加散文，没有 merge base，三方合并只会悄悄造出重名角色或改了一半的成员。要真合并就用 `git clone` 让 git 做——那会把凭据与推送带进插件，不作为默认。`--accept` 只认 `local-only`；`diverged` 永不认账。

## 左侧栏面板

左侧全局栏一行 **Agent 档案** 图标（`sidebar.panellist`），主区域同 id 注册整页；四个页签：

| 页签 | 能做什么 |
|---|---|
| **档案** | 默认只列收藏（分段控件切「全部」）；新建 / 编辑 / 复制 / 删除 / 导入（选文件或拖拽，可一次多份）/ 导出；按路径分组与平铺可切换；每行「创建团队」；展开看成员、应用队长、复制成员参数；搜索与标签池 |
| **档案库** | 跨本机与订阅来源找档案：搜索、标签筛选、按来源聚合（本机按库根分组）或平铺；本机的打开，其余的收藏；每个空间可「拉取整个空间」；本地空间章头显示「检查更新 / 应用 N 处更新 / N 处冲突 / N 处无法核对 / 无基线」 |
| **团队** | 读状态目录（默认 `.agent-teams`），列出运行时真正建出来的团队、成员路由、逐成员是否与档案一致、任务 |
| **体检** | 目录解析、状态目录、声明未确认项，指出该改哪个设置 |

设计上是**账本，不是卡片墙**：一行一份档案——左沿 3px 状态色（只有 error/warn 才亮）、等宽 id 列、标题与一句话、右侧计数、安静的操作；整页只有面板根滚动，展开多少内容就撑多高。窄于 860px 时标签池移到顶部、空间章头折两行。

设置只在面板头部的齿轮弹窗里（语言、下载区、镜像、档案库目录、自动登记的库、只读摘要），**不再注册 DSH 设置页的节**。

两件事常被混在一起：**团队**读的是每个宿主工作区下的 `.agent-teams`（不要求那台工作区里有被登记的档案库，所以在别处建的团队也能看到）；**档案**只来自「档案库目录」里登记的那些库——目录没登记，档案就不会出现在面板上（在齿轮弹窗里加一行即可，改完即时生效）。

本地有多个库根时，档案页默认**按路径分组**（章头是库根路径，右侧是份数），可切成平铺；档案库页的本机组也按库根拆开，平铺时行内仍标来源。导入只收 `v1` 单文件（`.yaml/.yml/.json`），选文件或拖进来即可，同名默认覆盖并留 `.bak`。 保存时按档案**原本所在的布局**写回：v2 档案落到 `rosters/<id>/roster.yaml`，v1 仍在 `<id>/roster.yaml`；把 v1 文档存进 v2 库会报 `layout-mismatch`，不会另建一份同名档案。

用工具建过团队（`roster_team`/`roster_iterate` 的 `path=`、面板的创建团队）的库会被**自动登记**：不用改配置，下次刷新面板就在「档案」里出现，标题后会标「自动登记」。登记表在全局库根的 `.dsh-roster-preferences.json` 里（最多 16 条），用 `node bin/cli.mjs libraries` 查看、`libraries --add <目录>` 手动登记、`libraries --forget <目录>` 撤销。

### 创建团队

档案行上的「创建团队」与 `roster_team` 工具走同一段 `applyCaptain`：

- **新建会话**：选工作区（下拉，重名时补一级目录）+ 会话名；建好后自动改名。选中项以宿主的 `workspaceId` 发出（不是只给目录），会话因此会登记到该空间；只给目录时也会先按路径解析成工作区 id。
- **已有会话**：只显示「空间 · 会话名」，不显示 id 与路径。
- **已有会话建团**：那个会话自己成为队长。团队记录（`.agent-teams/<team>/team.json`）落盘后，插件把档案的队长人设挂到它身上；重启后会话重新打开时按团队记录恢复。
- 队长人设走两条路：起始消息里原样带一份（一次性），以及会话建立后注入 `deployment:persona-prefix` section（每轮生效）。详见下节。模型仍来自部署，插件不写运行时。
- **队长模型**：下拉列出这台部署**真的提供**的 provider/model（来自宿主的模型目录）。档案里的 `captain.route` 是作者那台机器的坐标，换一台可能不存在——声明的模型在目录里就默认沿用，不在则选项禁选并当场说明，默认落“部署默认（不切换）”。选中项随 `model` 一起发给 `/apply`，覆盖档案的 route；`reasoningEffort` 仍沿用档案。
- 队长应用（`/apply`）与工具都只**排队**提示词，建队由会话里的模型调用 `agent_teams_*` 完成。

### 团队引擎

建团只走 **Agent Teams**（`@nanmicoder/dsh-agent-teams`）：成员逐字段建（provider/model/persona/toolPolicy 都进运行时），团队有 `team.json`，可核对、捕获、迭代，队长人设可注入。

面板不再提供引擎选择——只有它一个；没装时创建团队对话框里直接写「未安装」并禁用提交（依赖不静默）。探测语义是“这个 profile 里能解析到这个包”，不是“已经启用”。

`POST /apply` 与 `roster_team` 的 `target` 是闭集（只有 `agent-teams`），其他值报 `unknown-target`。两者都接受 `model` 覆盖 `{provider, model, reasoningEffort?}`：面板只列本部署真服务的模型，`roster_team` 对不可用的模型直接报 `model-unavailable`。

### 队长人设怎么进会话

成员的人设由 `dsh-agent-teams` 在**成员子会话**上注册一个与部署 persona 同名的 `systemPrompt.section`（`deployment:persona-prefix`），靠同名遮蔽生效；队长是顶层会话，不在它的管辖里。本插件补上这另一半：

- 在队长会话的 ctx 上注册**同一个 section 名**，内容是档案里的队长人设。取值与成员同一套规则：v2 先看 `captain.persona` 文件，没有就看 `captain.role` 指向角色的**组装正文**（`AGENT.md` 的 body + parts + `{{> …}}`，真实档案里队长几乎都是角色引用）；两端还可以用 `captain.prompt.prepend` / `captain.prompt.append` 各加一份文件（与成员的 `members[].prompt` 同义，只加不改）；v1 看 `captain.systemPrompt` / `captain.personaPrefix`。
- `text` 传的是函数，宿主每个模型步都会求值 ⇒ 改档案立即生效，不用重启、不用重建会话；文件读失败时沿用上一次的好值，**绝不用空串遮蔽部署 persona**。
- 归属不靠猜：读团队的 `captainSessionId`，再看团队 `description` 里的 `roster:<id>@<ver>#<sha8>` 找到档案。新会话是「先建会话、队长再建团队」，所以团队晚落盘时会短暂轮询（30 分钟内），落盘即挂上。
- **注入读哪座库，跟着建会话时用的 `path` 走**：`roster_team({path})` 允许指向任意库，建会话时会把该库的根记在这个会话上；找不到时再退回 `rosterDirs`。两边都没有时不再静默——日志里有一行 `captain persona not attached: roster "<id>" not found in roots [...]`，`roster_verify` 也会如实写「找不到档案目录：…搜过 …」，而不是把所有情况都猜成「会话太老」。
- 这是**进程内的 contribution**，不是写进磁盘的 preset：插件停用就回到部署 persona；跨重启仍在，因为重启后 `agent/created` 会重新解析团队并挂上。
- `roster_verify` 会额外打印一行「队长人设：已嵌入 <id>（N 字符 · #sha8 · 来源 file/role/inline）→ 会话 …」；插件启用前就存在的会话会显示「未嵌入」，此时会话只按起始消息里那份人设工作。
- 不想用就把 `injectCaptainPersona` 设为 `false`；行为回到「只有起始消息」。
- 应用队长（面板「创建团队」/ `roster_team` / `POST /apply`）时，服务端会**重新读盘上的档案**再拼起始消息——面板快照是给界面用的，不带 `captain` 正文与 route；只靠快照会让角色式队长的 route 与人设在这一跳被静默丢掉。

### 收藏

收藏写在库根的 `.dsh-roster-favorites.json`（`dsh-agent-roster/favorites@1`，最多 500 条，原子替换）。保存/导入会自动收藏新档案；删除会取消收藏；坏文件只报一条 warn，面板照常可用。收藏**只影响视图**，不会移动文件。

### 迭代与交接

档案不会因为团队跑得好而自动变新——运行时单向消费档案。要把运行时的调整带回来，用两个工具：

- `roster_capture`：把 `team.json` 与档案逐成员比一遍（`role` 比**展开后的角色名**，引用只作注记；`provider`/`model`/`reasoningEffort`/`toolPolicy` 比原值；人设只比拼装后的哈希与字数）。默认只读，并会把「可写回哪些字段」列出来问一句；`apply: true` 才把**机械字段**写回 `roster.yaml`，版本号 patch+1 并重编译 `dist/`；`apply: true` + `remember: true` 同时把「以后都自动写回」记下来（优先改配置 `captureAutoApply`，写不进配置就写进库根的 `.dsh-roster-preferences.json`）。人设写不回去：运行时存的是拼装结果，写回角色文件会把 `parts`/`{{> …}}` 结构压平——改人设请改角色正文。
- `roster_iterate`：按溯源行找到旧团队 →（可选）先 capture/apply → 按落点排入建团提示。落点由 `mode` 决定：
  - `mode: "new"`：新建会话，旧团队原样保留。**新会话没有旧会话的对话记录**——上下文要靠 `handover.summary` 带过去；
  - `mode: "session"`：在当前（或 `sessionId` 指定的）会话里换代。会话已经在领导一支**同源**团队时，先问是否归档：`archiveOld: true` 或配置 `iterateArchive: "replace"` 才动手；归档写进起始消息的第一步（让会话自己调 `agent_teams_delete`——中断成员、把任务与邮箱移进 `archive/`），插件不直接改状态目录。会话领导的团队来自别的档案时拒绝（`session-leads-other-team`）；没有溯源行时要求显式 `archiveOld: true`；一个会话同时领导多支队时也直接拒绝（先归档到只剩一支）——都不猜。
  - 未传 `mode` 时看配置 `iterateMode`（`ask` / `new` / `session`，默认 `ask`）：`ask` 先返回「新开会话还是当前会话」并**停住、不建会话**；选定后加 `remember: true`，它会把 `iterateMode`（以及确认过的 `iterateArchive: "replace"`）写进配置，写不进配置就记进库根偏好，以后不再问。
- 成员上下文：`handover.members`（≤32 条，`{name, summary}`，每条 ≤800 字符）由**旧会话**为每名成员写「做到哪、结论、坑」。插件另外自动补上客观事实：该成员的旧会话 id、会话日志目录、最近 2 个任务及回执（每条截到 180 字符）。每名成员的包还会**单独写成一份文件**（`.dsh-handover/<档案>-<时间>-members/<成员>.md`，含总结、旧会话 id 与日志路径、最近任务回执），起始消息里只列路径、一句总结和可直接照抄的 `agent_teams_send_message` 投递指令——十名成员的完整回执有十几 k 字符，塞进消息只会被截断。并明确要求新队长在 `agent_teams_add_member` 之后把每名成员的包**发给他本人一条消息**——成员还没启动时，这条消息就是它的初始提示（引擎 `deliverToMember` 在 `member.id === ""` 时直接拿它当 `initialPrompt` 去 spawn，只发一次）。不要再往第一个任务的 description 里塞——那条路不会在成员启动时送达。成员之间不共享对话记录，这是唯一能把上一代经验送到成员手里的地方。不走 `executionPrompt`：那是 spawn 时冻结的人设，也会在每次自动派单里重复，还会让 `roster_verify` 报人设漂移。没写总结的成员如实标「未写」，不拿任务回执冒充总结。
- 投递核对：包写盘之后，「队长到底发了没有」不必靠信任。`roster_verify` 会读每名成员的会话日志（`<DSH_HOME>/sessions/…/session.v4.jsonl.zstd`），按「包所在目录 + 文件名」找这条投递，给出三档：**已送达**（日志里出现该路径）、**未见送达**（有会话日志但没出现，请队长确认）、**无法核对**（成员还没有会话 id，或日志读不到）。只认带目录的路径，不认裸文件名——成员名也常出现在任务标题与回执里，用基名比对会把「没收到」判成「已送达」。
- 运行时人设核对：成员的**系统提示在 spawn 时就被冻结**（引擎存进 `member.runtimeSetup.persona`），之后改档案、`executionPrompt` 或重新编译，都不会回写到已经存在的成员里——只比 `team.json` 看不出来。`roster_verify` 因此多比一层：取档案当前的人设正文，看它是否出现在冻结值里，给出三档：**与档案当前正文一致**、**已过期**（成员仍是创建时那一份，重加成员或换代才会更新）、**无法核对**（没有运行时记录，或档案没写人设）。空白差异不算过期。
- 队长上下文：`handover.summary`（≤2000 字符）由**当前会话**写下——做到哪了、结论与理由、未完成项、踩过的坑——随起始消息送到新会话；没写摘要就只能靠交接清单与档案，细节得回旧会话日志里翻。清单本身（`handover.steps`）只承载动作，不承载上下文。
- **旧会话指针**：交接文件（与起始消息里的同段内容）会写明上一代队长会话的 id 与日志目录（来自 `handover.from.captainSessionId`，由工具自动填，不用手写）。总结写得再细也会有缺口，新队长据此回查原文；本机找不到该会话目录时如实写「未找到」，不假装查得到。
- 有可写回差异而 `capture` 未指定时，它先返回差异并**停住、不建会话**，等你选：`capture: true`（写回再换代）、`capture: true` + `remember: true`（写回并记住以后都自动）、`capture: false`（不改档案直接换代）。

档案自己也能写交接指南：`handover` 是「换代时先读什么」的长期意见，不是动作脚本。条目可以是字符串，也可以是 `{title, detail?, verify?}`（最多 32 条，`title` ≤120 字符，`detail`/`verify` ≤400 字符）。它随 `roster_iterate` 进入新队长的起始消息，顺序是**档案指南 → 本次步骤（若有）→ 系统兜底**；插件不会照着它执行任何东西。

```yaml
handover:
  - "先读角色正文里的闸序与验收标准"
  - title: "把 09:30 的唤醒重建到新会话"
    detail: "旧 session id 不能沿用；定时器属于宿主 schedule"
    verify: "schedule list 里出现指向新会话的任务"
```

交接步骤放在 `handover.steps`（`timer.cancel`/`timer.create`/`wake.update`/`archive`/`notify`/`verify`/`note` 等），工具把它写成 `<库根>/.dsh-handover/<档案>-YYYYMMDD-HHmmss.json`，并渲染成一段清单附在新队长起始消息末尾，由新队长逐条执行。**插件只承载、校验、交付，不代跑**：定时器属于宿主 `schedule`，唤醒路由属于团队脚本，归档走 workspace 接口，都不在档案层的能力边界内；`verify` 一栏写的是新队长执行后该用哪条命令确认。缺 `verify` 的步骤会记一条 warn。

## 工具

十四个工具：`roster_team`、`roster_iterate`、`roster_adopt` 会动运行时（adopt 只碰当前会话的系统提示，不建团队），`roster_capture` 的 `apply:true` 会写档案；其余只读。

| 工具 | 作用 | 主要参数 |
|---|---|---|
| `roster_list` | 列出档案与成员 | `path?` |
| `roster_show` | 一份档案的全部字段、归宿与诊断 | `ref`、`member?`、`path?` |
| `roster_adopt` | 把一份人设档案绑到**调用它的会话**：同名 section 每步重读、写账本、重启后补挂 | `ref`、`path?` |
| `roster_create` | 产出可直接用的建员参数 + 溯源行 `roster:<id>@<ver>#<sha8>` | `ref`、`path?` |
| `roster_verify` | 比对 `team.json` 里实际存下的值 | `ref`、`team?`、`path?` |
| `roster_diff` | 两份档案的语义差异 | `from`、`to`、`path?` |
| `roster_index` | 公共索引状态；collection 附 `pulled` / `space` / `layout` | `collection?`、`source?`、`refresh?` |
| `roster_space` | 空间的登记 vs 在库、角色、来源与账本 commit；有账本时带 `changes` 段（更新摘要） | `path?`、`refresh?` |
| `roster_search` | 跨本机与订阅来源搜索（多词为「且」；远端最多 8 个来源，超出报 info） | `query`、`path?`、`remote?`、`limit?` |
| `roster_compile` | 编译预览（不写盘） | `ref`、`path?` |
| `roster_changes` | **[已废弃]** 逐文件更新检查；改用 `roster_space` 的 `changes`，2.0 移除 | `path?`、`refresh?` |
| `roster_team` | 从档案创建团队（新会话或已有会话） | `id`、`teamName?`、`mode?`、`workspace?`、`sessionName?`、`sessionId?`、`target?`、`model?`、`path?` |
| `roster_capture` | 比对 `team.json` 与档案；`apply:true` 才把机械字段写回，`remember:true` 记住以后都自动 | `id`、`team?`、`stateDir?`、`fields?`、`apply?`、`remember?`、`path?` |
| `roster_iterate` | 从当前团队迭代出新一代：可选写回 + 新会话或当前会话 + 交接清单 | `id`、`mode?`、`sessionId?`、`archiveOld?`、`teamName?`、`sessionName?`、`workspace?`、`target?`、`model?`、`capture?`、`remember?`、`handover?`、`path?` |

只有这三个工具会改东西，其余十个只读。档案的保存/导入/删除仍走 CLI 与面板 HTTP 路由。

## 命令行

| 命令 | 用途 |
|---|---|
| `validate [--dir…] [--json]` | 校验档案库，有 error 时退出码 1 |
| `list [--dir…] [--json]` | 列出档案与成员 |
| `compile --roster <目录> [--write] [--run <回执>] [--json]` | 编译 v2 档案；`--write` 才写 `dist/` |
| `migrate --dir <目录> [--from <子目录>] [--repo <owner/repo>] [--write]` | v1 → v2 原地迁移 |
| `clone --repo <owner/repo> [--ref] [--path] [--space] [--dir]` | 整空间拉成本地副本（带账本） |
| `update --dir <空间> [--write] [--accept] [--json]` | 检查/快进/认账 |
| `registry validate --file <路径>` | 校验公共索引 |
| `registry fetch --file <路径> [--local-only]` | 逐条确认真能取到 |
| `registry sync --file <路径> [--write]` | 按仓库实际内容重算 roster 列表与文件映射 |
| `import-agency --from <包目录|assets> --dir <目标库> [--write] [--force]` | 把 `@michengai/dsh-agency-agents` 的专家素材转成一座 v2 库（角色 + 按领域分块的档案 + NOTICE）；默认只预览 |
| `libraries [--add <目录>] [--forget <目录>] [--json]` | 查看 / 登记 / 撤销「用过的库根」；自动登记由工具在成功建团时写入，换机器仍在 |

### 从 `agency-agents` 导入专家素材

`@michengai/dsh-agency-agents`（Apache-2.0）带 331 位中文专家，每位是一份带 frontmatter 的 Markdown。它不是档案格式，所以只能**一次性转换**，不能当第二真源：

```bash
node bin/cli.mjs import-agency --from ~/.dsh/profiles/web/node_modules/@michengai/dsh-agency-agents \
  --dir ~/.dsh/agent-roster/agency-experts --write
```

- 每位专家 → 一个角色（`shared-roles/agency-<slug>/AGENT.md`），frontmatter 的 `notes` 记来源文件与正文哈希。
- 每个领域 → 若干份档案（每份 ≤24 人，`as` 用专家 slug），`targets: [agent-teams/members]`。
- 正文超过 8000 字符的拆成 `parts/rest.md`；超过 12000 的**跳过并写明原因**（当前 331 位里有 23 位）。
- 库根写 `NOTICE-agency.txt` 保留 Apache-2.0 归属；导入后与源包再无联动，源包升级不会自动更新。

## 路由（十二条）

| 路由 | 方法 | 用途 |
|---|---|---|
| `/plugins/dsh-agent-roster/library` | GET | 面板快照：工作区、库、档案、团队、提示、计数、`hostWorkspaces` |
| `/plugins/dsh-agent-roster/document` | GET | 单份档案原文与解析结果 |
| `/plugins/dsh-agent-roster/rosters` | POST | 新建 / 更新 / 删除 / 导入 / 导出 |
| `/plugins/dsh-agent-roster/apply` | POST | 应用队长：新会话（工作区 + 会话名）或已有会话 |
| `/plugins/dsh-agent-roster/collection` | GET | 只读拉取某个 collection |
| `/plugins/dsh-agent-roster/install` | POST | 把 collection 落盘（幂等，默认不覆盖） |
| `/plugins/dsh-agent-roster/install-space` | POST | 整空间拉取到本地目录 |
| `/plugins/dsh-agent-roster/catalog` | GET | 本机 + 每个订阅源的全部档案 |
| `/plugins/dsh-agent-roster/search` | GET | `?q=`：带命中原因 |
| `/plugins/dsh-agent-roster/favorites` | POST | 收藏 / 取消收藏 |
| `/plugins/dsh-agent-roster/space-update` | POST | `check` / `apply` / `accept` |
| `/plugins/dsh-agent-roster/locale` | GET | 面板词典（`zh` / `en`） |

都是 `exact` 路由，走宿主 `connection` 围栏，方法不符返回 405；写路由还会校验根目录白名单与请求体。

## 配置

| 键 | 默认值 | 含义 |
|---|---|---|
| `rosterDirs` | `[]` | 档案库目录。留空 = 全局库 `$DSH_HOME/agent-roster`；绝对路径或 `~` 开头同样是全局的；只有相对路径按工作区解析。第一项是工具默认目录 |
| `knownToolPolicies` | `[]` | 部署已声明的 toolPolicy id；填了才做交叉校验 |
| `agentTeamsStateDir` | `.agent-teams` | 只读：`roster_verify`、`roster_team` 与会话注入的状态目录 |
| `injectCaptainPersona` | `true` | 把档案 captain 段的人设注入队长会话的 system prompt（同名 section 遮蔽部署 persona，每个模型步重读）。关掉后只剩起始消息里那份 |
| `iterateMode` | `"ask"` | `roster_iterate` 没传 `mode` 时的落点：`ask` 先问；`new` 直接新开会话；`session` 在当前会话换代。工具里的 `remember: true` 会写这一项 |
| `iterateArchive` | `"ask"` | 在当前会话换代、而该会话已领导一支团队时：`ask` 先问；`replace` 直接归档旧队再重建。`remember: true` 会写这一项 |
| `captureAutoApply` | `false` | 比对发现可写回的机械字段时直接写回（版本号 +1、重编译 `dist/`），不再询问。工具里的「以后都自动」会把它设为 `true`；写不进配置时落到库根的偏好文件 |
| `language` | `"auto"` | `auto` 跟随 DSH，或固定 `zh` / `en` |
| `indexes` | `[]` | 公共源：`https` 的 `registry.json` 或 `npm:pkg`；留空 = 官方源；`false` = 不连远端 |
| `region` | `"auto"` | 下载区：`china` 走腾讯 npm 镜像；`auto` 等同 `global`，不探测 |
| `registryMirror` | `""` | 自定义镜像地址（可带子路径），留空用下载区预置 |

十一项都是 volatile：改完不需要重启，但运行中的宿主重新注册工具时才生效。

## 诊断

诊断统一是 `{severity, code, path, message, file}`；`validate` 有 error 时退出码 1。按族看：

| 族 | 例子 |
|---|---|
| 格式 | `unknown-field`、`unknown-format`、`multiple-roster-files`、`duplicate-roster-id`、`duplicate-role` |
| 角色与拼装 | `missing-part`、`prompt-part-too-long`、`include-syntax`、`missing-include`、`unsafe-include`、`include-nested` |
| 编排 | `gate-unverifiable`、`gate-without-stage`、`empty-stage`、`onfail-unknown-stage`、`onfail-immediate`、`onfail-dangling`、`onfail-unbounded` |
| 能力 | `capability-policy-missing`、`capability-skills-unverified`、`capability-cross-check-skipped`、`invalid-document-path`、`invalid-document-sha` |
| 策略 | `tool-policy-cross-check-skipped`（没配 `knownToolPolicies` 时是 warn：写错的 id 也会通过，无法核对） |
| 空间 | `space-roster-missing`、`space-roster-undeclared`、`space-roster-archived`、`multiple-space-files`、`space-origin-not-allowed`、`space-knowledge-missing`（error）、`space-knowledge-drift`（warn）、`space-knowledge-undeclared`（info） |
| 账本 | `no-origin-ledger`、`origin-ledger-broken`、`clone-unsafe-path`、`clone-snippet-missing`、`clone-knowledge-missing`、`clone-no-rosters`（一份档案都没拉到，按失败处理） |
| 会话 | `session-controller-unavailable`、`session-create-failed`、`session-rename-failed`、`prompt-not-queued` |
| 收藏/写入 | `favorites-unreadable`、`write-failed`、`delete-failed` |

## 与 `dsh-agent-teams` 的关系

- `roster_create` 的成员参数可直接喂给 `agent_teams_add_member`；每个字段标注 direct / config / declaration。
- 溯源行 `roster:<id>@<version>#<sha8>` 建议写进 `agent_teams_create` 的 `description`；`roster_verify` 会解析它并回显 `match` / `differ` / `id-only` / `absent`。
- `roster_verify` 读 `team.json` 的持久化字段；人设（`executionPrompt`）**会**持久化（DSH 0.2.2 实测，bridge 的 `stateKey` 就是它）。输出里的「未核实」只表示拿不到回执，不是「设计上不持久化」。
- **队长人设现在真的进会话了**：插件在队长会话上注册与成员侧同名的 `deployment:persona-prefix` section（每轮重读档案），`roster_verify` 报「已嵌入 / 未嵌入」而不是 `differ`。它与部署 preset 的 persona 仍是两份文本：如果还要让「插件不在时也生效」，需要把正文落进 profile preset，`roster_verify` 对那份差距报 `needs-config` 并给出 `profiles/<name>/cordis.patch.yml` 与 preset 名。
- `toolFilter` 是策略物化后的结果，team.json 不存，故显示「无法核对」；要核对策略定义得在部署侧。
- 插件不写团队状态，也不做 transfer。

## 开发

设计说明：`docs/design.md`（模块地图、字段归宿、能力矩阵，以及「加一个能力要改哪些地方」的落点清单）。

```bash
node --test                 # 468 个测试
npm run smoke               # 宿主侧 14 个工具 + 客户端两槽位
npm run check:host         # 宿主契约（单测里的假件证明不了它）
npm run e2e                    # 起一个一次性宿主，问它真正看见了什么（不调模型，约 9 秒）
npm run e2e -- --depth=apply   # 同上，再真的建一支队（会调用模型，慢）
npm run e2e -- --depth=persona # 同上，再读队长会话的系统提示词，验证人设是「替换」而不是「追加」
npm run check:locale        # 中英词典键对齐
npx dsh-agent-roster validate --dir examples
npx dsh-agent-roster registry validate --file index/registry.json
```

## 验证状态

- 全仓 **440/440**；smoke 双段；`check:locale` 四项 0；三座库 `validate` 0 error（`examples-orchestration` 保留一条既有的 `captain-not-targeted` info：队长人设运行时注入，不落 preset）；`registry validate` 5 条 collection、0 error。
- CI `registry`（Node 22）重算索引、重编示例，并在 `dist/` 与源码不一致时失败。
- **脚本化 e2e**（`npm run e2e`）：把工作区打包、装进生产 profile 的**临时副本**，在空闲端口起一个一次性 `dsh web`，然后只问运行中的宿主：版本、库与队长投影、`hostTeamTargets`、`hostModels`、`/catalog`、未知引擎 400、未知档案 404、收藏往返——17 项断言，不调模型，约 9 秒。`--depth=apply` 才真建一支队并检查 `team.json`（慢、会调用模型）。`--depth=persona` 在 apply 之上再解码队长会话日志：团队落盘前的第一步系统提示词里**没有**档案人设，落盘后的系统提示词里**有**、且部署人设前缀**已消失**——证明注入走的是同名 section 遮蔽，不是往起始消息里塞一段。生产 profile 只读。
- 已知边界：`npm run e2e` 复制的是**生产 profile 的快照**（含已装插件），因此它验证「宿主怎么加载我们」，不替代针对单个模块的单测；`dist/` 不随 clone 拉取；按合集安装（`/install`）会把档案摊平成 v1 文档，整空间拉取（`clone` / `/install-space`）才保留 v2 布局与账本；`toolFilter` 无法从 team.json 核对；升级后需重启 `dsh web`。
