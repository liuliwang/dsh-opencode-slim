# dsh-opencode-slim

English · [简体中文](./README.md)

[![npm version](https://img.shields.io/npm/v/dsh-opencode-slim)](https://www.npmjs.com/package/dsh-opencode-slim) [![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**Swap "one model does everything" for a tunable team of specialists.** dsh-opencode-slim is a DeepSeek Harness (DSH) plugin that gives your lead session an `orchestrator` tool: bounded work — reconnaissance, architecture review, UI, mechanical edits, image analysis — is handed to five dedicated subagents. Each specialist runs on its own provider, model and reasoning effort, with an optional fallback-model chain of up to three entries; read-only specialists sit behind a tool gate; and the whole team is configured from one settings section that includes a one-click self-check card.

Just talk to your lead agent as usual: 智能体团队优先 is on by default, so the lead receives a built-in delegation guide plus the delegation tool and decides by itself when to delegate to whom. It is for DSH users who want quality, speed and cost to each get their due in a long session — a fast, cheap model for scouting, the strongest reasoning model for review.

Ported from the OpenCode plugin [oh-my-opencode-slim](https://github.com/alvinunreal/oh-my-opencode-slim). Canonical terminology lives in [GLOSSARY.md](./GLOSSARY.md); upstream lineage and license obligations are recorded in [NOTICE](./NOTICE).

[What is this](#what-is-this) · [How it works](#how-it-works) · [Install](#install) · [Quick start](#quick-start) · [Settings reference](#settings-reference) · [FAQ](#faq) · [Known limitations](#known-limitations)

## What is this

Once the plugin is installed and DSH restarted, your lead session is no longer one model doing everything alone — it leads a team of duty-scoped specialists. The lead keeps the full tool surface; the five specialists each carry their own model assignment and (for read-only ones) a tool gate, all configured in the 「智能体团队」 section of the settings dialog.

```mermaid
flowchart LR
    U(["你<br/>像平时一样提需求"]) --> M["主会话<br/>orchestrator 工具 + 委派说明"]
    M --> X["侦察 explorer<br/>只读"]
    M --> A["顾问 oracle<br/>只读"]
    M --> D["设计 designer<br/>读写"]
    M --> F["修复 fixer<br/>读写"]
    M --> O["观察 observer<br/>只读 · 看图"]
    X --> C["每名专家各配各的：<br/>供应商 + 模型 + 推理强度<br/>+ 备选模型链（至多 3 条）"]
    A --> C
    D --> C
    F --> C
    O --> C
```

## How it works

Delegation mounts automatically on a **parent-less session** (no `parentSession` in its header) when 启用智能体团队 is on and at least one specialist is enabled. The lead session receives two things:

- **The `orchestrator` tool** — `agent` (an enabled specialist), `task` (a self-contained description), optional `cwd` (working directory); two variants on top: `inheritContext: true` (a context-inheriting hand-off) and `pipeline` (a multi-stage pipeline), see below.
- **The delegation guide** (`slim:delegation`) — a compact list of the enabled specialists with duties and read-only/write markers, telling the model when to delegate and to whom; how eagerly it delegates is set by the 子智能体调用策略 tier.

**Assignments and the fallback chain**: each specialist carries an assignment (model + reasoning effort, plus a fallback-model chain of up to three entries, each = fallback model + fallback effort). Every delegation reads the assignment live; before spawn the route is pre-checked — 主指派 → 备选 1 → … → 备选 3 → 跟随主会话, each entry verified for availability, and the **first route that passes** spawns the child; only if the whole chain fails does it fall back to the main session's route. If a child **fails mid-run**, the plugin automatically re-delegates the same task on the first available fallback after the route actually used (a fresh child; a chain of N fallbacks tolerates N runtime failures; a cancelled delegation is never revived).

```mermaid
flowchart TD
    A["发起一次委派"] --> B["现读该专家指派：<br/>模型 + 推理强度 + 备选模型链"]
    B --> P{"预检主指派"}
    P -- "可用" --> S["按主指派 spawn 子代理"]
    P -- "不可用" --> F{"预检 备选 1"}
    F -- "可用" --> S1["按 备选 1 spawn<br/>回执写明替换"]
    F -- "不可用" --> E{"预检 备选 2 … 依此沿链"}
    E -- "有可用备选" --> S2["按第一条可用备选 spawn"]
    E -- "整链不可用" --> G["回落主会话路线<br/>回执写明替换"]
    S --> T["子代理运行<br/>回执先行，完成通知随后"]
    S1 --> T
    S2 --> T
    G --> T
```

What happens next: the tool returns a receipt immediately — the child's name and the model route actually used, including chain substitutions and why each skipped fallback was skipped — while the result itself arrives later as a completion notice to the main session.

**Context-inheriting hand-off (`inheritContext: true`)**: skips assignment and pre-check and spawns a one-shot continuation child through the host's fork channel — it starts from the completed conversation prefix captured at dispatch time and cannot see later lead-session progress; the model route follows the main session, and a missing fork backend surfaces as its own honest error. Use it to hand the current discussion to a specialist — a hand-off channel beside ordinary delegation, not a replacement.

**Pipeline (`pipeline`)**: `{ stages: [{ agent, task }, …] }` dispatches serial stages in one call — each stage's text output (truncated at 8000 characters) is injected at the head of the next stage's task. The whole pipeline runs in the background: the dispatch receipt returns at once and the final result arrives via the last stage's completion notice; on a mid-run failure or cancellation the session instead receives a partial-completion notice stating exactly what finished, what failed (with the reason) and what never started. `pipeline` is mutually exclusive with `task` and `inheritContext`, and every stage's specialist must be enabled.

**Main-session fallback chain (「主会话备用链」)**: the specialist chains protect delegated turns, but the lead session's own conversation turns previously had no fallback protection at all — one provider hiccup, rate limit or broken stream failed the whole turn. The 「主智能体」 card leading the settings area closes that gap (a ? button carries the full guide): you keep an ordered list of fallback routes (each = model + reasoning effort; empty by default, which means off), and when a lead-session turn's model call fails the plugin moves to the next route on the chain and silently regenerates the whole segment (the text already on screen disappears and the new model streams in). Every turn still starts from the model you picked in the session — nothing sticks, so a recovered main model is back automatically — and a turn you cancel never switches models. Only when the whole chain is exhausted does the turn fail the old way, with the list of tried routes attached; the most recent fallback is visible in the settings page's diagnostic row. Title generation, compaction and every child session stay out of scope; on a host without the interception contract the feature stays off and the section shows 「当前宿主版本不支持」. Mechanism details: [docs/adr/0013](./docs/adr/0013-main-agent-llm-fallback-chain.md) (Chinese).

## Meet the five specialists

| Specialist | What it is good at | Writes files? | Delegate to it when |
| --- | --- | --- | --- |
| 侦察 `explorer` | Read-only. Codebase recon, parallel searches, official docs, locating tricky bugs; returns relevant paths, lines and a direct answer | No | 「Where is this feature implemented?」「How is this library used now?」 |
| 顾问 `oracle` | Read-only. Architecture, high-risk trade-offs, risk review, and the last-resort diagnosis after repeated failures | No | 「Which of these two approaches?」「This bug came back a third time」 |
| 设计 `designer` | Read-write. All UI/UX work: layout, hierarchy, motion, styling, responsive behavior | Yes | Rework an interface, build a page, visual polish |
| 修复 `fixer` | Read-write. Bounded multi-file or mechanical edits from a clear specification | Yes | 「Replace A with B across these files」 |
| 观察 `observer` | Read-only. Analyzes images, screenshots, PDFs and charts (pass the full file path) | No | 「Look at this error screenshot」「Read this mock」 |

## ✨ Highlights

- **Per-specialist model with a fallback chain** — assign each agent its own provider + model + reasoning effort plus a fallback-model chain of up to three entries; every delegation is pre-checked along the chain (主指派 → 备选 → 跟随主会话) and the first available route spawns the child; a mid-run failure re-delegates along the chain automatically — a chain of N fallbacks tolerates N failures.
- **主会话备用链** — the lead session's own conversation turns get fallback protection too: a failed model call moves down the chain and silently regenerates the segment; every turn starts from your picked model, cancellations never switch, and only a fully exhausted chain errors out — with the tried routes attached.
- **One-click self-check** — the 「自检」 card in the settings section checks the delegation channel and every specialist's model assignment (main assignment and each fallback get their own 可用/不可用 verdict), keeps results on screen, and attaches a diagnosis plus a fix hint to every unavailable entry.
- **Read-only gating** — 侦察/顾问/观察 children see an allow mask: inspection and search tools plus query-class tools of the MCP services you allow. Write, execute, browser, config, messaging and delegation tools never pass.
- **智能体团队优先** — the host's `subagent`, `subagent_fork`, and `workflow` tools all stay hidden so ordinary delegation flows through the five specialists; context-inheriting hand-offs stay available regardless — they run through `orchestrator`'s `inheritContext` — while the host's native `subagent_fork`/`workflow` have no carrier while the switch is on; turn it off first when needed.
- **Saves as you click** — settings apply optimistically and take effect immediately, including in sessions that are already open; a failed save rolls back visibly with 「更改未保存，请重试」 and never retries silently.
- **Vision-aware** — models that accept image input are tagged 「视觉」 in the dropdowns, the 观察 row shows a grey note when its model cannot take images, and `modlens_read_image` remains the text-transcription fallback.

## Install

### Install from the marketplace

The package is published to npm as `dsh-opencode-slim` and is being listed for inclusion in the community catalog [awesome-dsh-plugin-pro](https://github.com/bruc3van/awesome-dsh-plugin-pro) — the shared data source behind the [DSH Market Pro](https://github.com/bruc3van/dsh-market-pro) marketplace and the official Discover page's community feed. Listing takes maintainer verification (days to weeks), so marketplace search may not show it yet: if you find it there, install it there; otherwise install by package name — same result:

- **DSH Market Pro**: search `dsh-opencode-slim` in the marketplace sidebar.
- **Official Discover page** (subscribed to the community feed): Plugins page → More → Custom plugin market → Discover.

Command-line install (Web GUI profile):

```
dsh plugin --profile web add dsh-opencode-slim
```

Or ask the AI in your session to install it through the official plugin manager:

```
plugin_manager install_bundle --target "dsh-opencode-slim"
```

Compatibility: the package declares `engines.dsh` `>=0.2.2-rc.5 <0.2.3 || >=0.3.0-rc.1`; the plugin feature-detects and serves both host lines — other rc builds are not guaranteed to work.

### Install on this machine

The profile's `node_modules\dsh-opencode-slim` is an NTFS junction (a link, not a copy), so the installed plugin always reflects one source directory.

1. Clone or place this repository in any directory on your machine; once installed, do not move or rename that folder — the junction depends on the exact path. `<repo>` below stands for it.
2. If a previous install exists (it pointed at another directory), remove it first — the plugin manager refuses to re-link the same package name from a new directory:

   ```
   plugin_manager remove_bundle dsh-opencode-slim
   ```

3. Install from the directory path:

   ```
   plugin_manager install_bundle --target "<repo>"
   ```

4. **Restart DSH.** The install reports `application: restart-required`; the Loader row in [cordis.patch.yml](./cordis.patch.yml), the plugins-page entry from [locale](./locale), the served client half, and the settings section only materialize after a restart.

Updates afterwards: ordinary edits in the source directory followed by a **DSH restart** — no reinstall, no build. Uninstall with `plugin_manager remove_bundle dsh-opencode-slim`, then restart.

## Quick start

After installing and restarting DSH there is nothing else to run: delegation mounts automatically under the [conditions in How it works](#how-it-works). Talk to your lead agent as usual — it decides when to delegate to whom:

```mermaid
sequenceDiagram
    participant U as 你
    participant M as 主会话
    participant C as 子代理（专家）
    U->>M: 提需求（或点名 orchestrator）
    M->>M: 按委派说明决定派给谁
    M->>C: 派出（自包含 task）
    M-->>U: 立即返回回执：名称 / 实际模型 / 替换说明
    C->>C: 全新上下文里独立干活
    C->>M: 完成通知（结果）
    M->>U: 汇总结果答复
```

You can also name a specialist explicitly, for example:

```
orchestrator({
  "agent": "explorer",
  "task": "Find every file in this repo that handles token refresh; return paths and key line numbers and explain the refresh call chain. Do not change any files."
})
```

Write the `task` self-contained: goal, scope, relevant paths, and the expected return, all in one message; pass full file paths when the child must read images or PDFs. Several specialists can run concurrently.

Delegation does not recurse: every plugin-spawned child is a leaf — it may report back and message other agents, but it cannot spawn agents of its own, and it never sees this settings surface.

Settings changes apply live: reassign models, extend the fallback chain, toggle specialists, or flip 智能体团队优先 and the next delegation already follows the new configuration; a session created while delegation was off is mounted the moment the master switch comes back on. To confirm a change actually works, run the [one-click self-check](#settings-reference) in the settings section.

## Settings reference

The section sits between 「模型」 and 「内置插件」 in the DSH settings dialog, rendered by the plugin itself and following the DSH interface language (中文 / English). The conversation input's model menu also carries a 「智能体团队」 entry row.

![「智能体团队」设置分区示意稿：左侧导航选中分区，右侧自上而下是名称、启用、优先、调用策略、自检卡与专家卡列表](./design/slim-delegation/img/settings.png)

*The 「智能体团队」 settings section · design mock (layout in sync with the current implementation; on-screen wording subject to the actual UI)*

| Setting | Meaning and behavior |
| --- | --- |
| 智能体团队名称 | Saved model-assignment schemes, several can be kept and switched at will. 「默认」 is pinned, cannot be renamed or deleted (its contents can); 新建 clones the current scheme and switches to it; names are 1–40 characters, deduplicated case-insensitively; deleting the current scheme falls back to 「默认」, deleting another never changes the current selection. |
| 启用智能体团队 | Master switch. When off, new sessions no longer receive the delegation tool or the delegation guide; sessions already open lose them on the next settings write (turning it back on restores them, no restart). Settings are kept. |
| 智能体团队优先 | On by default; only meaningful while the master switch is on. When on, the lead session's own `subagent`, `subagent_fork`, and `workflow` tools are hidden and ordinary delegation flows through the five specialists; off restores all three. Context-inheriting hand-offs stay available while it is on (via `orchestrator`'s `inheritContext`); the host's native `subagent_fork`/`workflow` have no dedicated carrier while it is on — turn the switch off first when needed. Applies live to open sessions. |
| 子智能体调用策略 | The eagerness tier of the delegation guide's "when to delegate" section: 保守 (delegate only when a task is clearly delegable, do small things yourself) / 标准 (default; self-contained subtasks are delegated to the matching specialist by default) / 激进 (delegate as much as possible, run in parallel, keeping only the "pure-confirmation tasks are not delegated" guardrail). Default 标准; changes apply live, taking effect the next time the delegation guide is assembled. Tier semantics, measured differences and limits: [docs/delegation-strategy-tiers.md](./docs/delegation-strategy-tiers.md) (Chinese). |
| 启用（每个智能体） | A disabled specialist keeps its settings but cannot be delegated to; its controls grey out and it disappears from the tool enumeration and the input row count. |
| 模型 | First entry 「跟随主会话」 (default), the rest grouped by provider. Currently unavailable models are marked 「当前不可用」; selecting one turns the dropdown red with the hint 「该模型当前不可用，派任务时会改用备选或主会话模型」, and the setting is kept. A stalled catalog pull reports itself: timeout shows 「模型目录加载超时。」, a not-ready host catalog service shows 「模型目录服务未就绪。」, with an inline 「重试」 button that re-pulls in place; when the host recovers the diagnosis clears and the pull reruns automatically. 「跟随主会话」 sends no model option on delegation. Assignments are not limited by the host's per-session model whitelist. |
| 推理强度 | First entry 「默认」, the rest are the tiers the chosen model declares; locked to 「跟随」 while the model is 「跟随主会话」. 「默认」 passes only the model, no effort. |
| 备选模型链 | Each agent has one ordered fallback chain of up to three entries, each = 备选模型 + 备选强度. 「添加备选」 appends, 「×」 removes, and a full chain says 「最多 3 条，已满」; when the main assignment is 「跟随主会话」 the whole chain locks (that delegation also ignores it). Delegations pre-check along the chain: 主指派 → 备选 → 跟随主会话, first available route spawns the child. |
| 主会话备用链 | The leading 「主智能体」 card of the settings area (a ? button carries the full guide); its read-only 模型 / 推理强度 cells stay pinned to 「跟随主会话」 — the session's model is changed in the host's model settings. The body is the lead session's ordered list of fallback routes for its own conversation turns, up to 3 entries, each = model + reasoning effort; empty by default, which means off. When a turn's model call fails the plugin moves to the next route and silently regenerates the whole segment; every turn starts from the session's current model (nothing sticks), a user cancellation never triggers it, and only an exhausted chain fails the old way — with the 「已依次尝试」 route list attached. Entries reuse the self-check availability verdict (doctor reports them on their own line), and the most recent fallback shows in the diagnostic row below. Under the 启用智能体团队 master switch; schemes (智能体团队名称) do not carry it; on a host without the interception contract the whole group locks with 「当前宿主版本不支持」. |
| 外部工具（只读智能体） | The MCP surface read-only specialists may use, four states: 「全部 / 已选 N 个 / 无 / 未连接」. 「全部」 = the query-class tools of every connected service, with two sources: the stored value itself is 「全部」, or the explicit check list exactly equals the current usable service set (the latter is display-only — storage keeps the list — so connectivity changes flip the button between 「全部」 and 「已选 N 个」: disconnecting a usable service or connecting a new one falls back to the count, and equality restored reads 「全部」 again). The picker groups by connected service and greys out services with 「没有可用工具」; with no connected services the whole row disables. Each checked or confirmed read-only service row expands into a snapshot tool list with per-tool three-state toggles (默认判定 / 允许 / 禁止) and the default verdict's reason shown in place. 设计/修复 are fixed to 「全部」 and not clickable. |
| 一键自检 | Click 「运行自检」 on the 「自检」 card: it checks the delegation channel (子代理通道) and every specialist's model assignment — the main assignment and each fallback get their own 可用/不可用 verdict, 「跟随主会话」 is annotated 「委派时预检」 — and unavailable entries carry a diagnosis with a fix hint (e.g. 「到「备选模型链」移除或更换不可用条目。」). Results stay on screen until the next run; change the config and run it again to re-verify. |
| 输入框入口行 | The conversation input's model menu gains a 「智能体团队」 row: 「已启用 n/N 名专家」 or 「已停用」, with a master toggle right on the row; re-rendered live, and the row disappears entirely when the host slot is unavailable. |

The fallback chain's three shapes (empty / two entries / full), the scheme-delete confirmation, and the self-check run state:

![备选模型链示意稿：空链、两条备选、加满提示「最多 3 条，已满」，以及删除方案确认弹窗与自检运行态](./design/slim-delegation/img/settings-detail.png)

*Fallback-chain states + scheme-delete confirmation + self-check run · design mock (layout in sync with the current implementation; on-screen wording subject to the actual UI)*

The whole dialog at a narrow width (the self-check card folds with the section):

![窄窗模式下的设置对话框示意稿：左侧导航变窄，「智能体团队」分区与自检卡纵向排布](./design/slim-delegation/img/settings-fill.png)

*The section and self-check card at a narrow width · design mock (layout in sync with the current implementation; on-screen wording subject to the actual UI)*

The input row's two states (side by side):

| Enabled | Disabled |
| --- | --- |
| ![输入框模型菜单中的智能体团队行，启用态示意稿](./design/slim-delegation/img/conversation.png) | ![输入框模型菜单中的智能体团队行，停用态示意稿](./design/slim-delegation/img/conversation-off.png) |

*The 「智能体团队」 row: enabled shows 「已启用 5/5 名专家」, disabled shows 「已停用」 · design mock (on-screen wording subject to the actual UI)*

Across the page:

- 保存即生效（乐观写入）：点按立即生效，包括已打开的会话；写入失败回滚显示并提示「更改未保存，请重试」，不会静默重试。
- 外部改动（配置文件被另一处修改）→「设置已更新，已为你重新载入」。
- 模型目录只在适配器更新时刷新，刷新不清空已有内容（不闪变）；观察卡在其模型不支持图片输入时显示灰注记。
- 模型目录拉取挂起（超时或宿主目录服务未就绪）→ 下拉内嵌诊断文案与「重试」按钮就地重拉；宿主恢复时自动清除诊断并重拉。

## What read-only specialists may do

侦察/顾问/观察 children get an **allow mask** (anything not on it is invisible to the model, and tools registered later stay invisible):

```mermaid
flowchart LR
    R["只读子代理<br/>侦察 · 顾问 · 观察"]
    subgraph OK["允许清单（能看到）"]
        A1["内置只读工具<br/>read / glob / grep / 网络搜索…"]
        A2["允许服务的查询类 MCP 工具"]
        A3["纯查询服务整体<br/>context7 · sequential-thinking"]
    end
    subgraph NO["清单外（不可见）"]
        B1["写入 / 执行 / 浏览器<br/>配置 / 消息 / 委派"]
        B2["带副作用的 MCP 工具"]
    end
    R --> A1
    R --> A2
    R --> A3
    R -.->|永远看不到| B1
    R -.->|永远看不到| B2
```

- the plugin's built-in read-only candidates (read/glob/grep-style inspection, web search, and similar query-class surfaces — the maintained list is `READ_ONLY_TOOL_CANDIDATES` in [delegation.js](./delegation.js)), intersected with what is actually registered at spawn time;
- query-class MCP tools (names starting `get_ list_ search_ read_ query_ find_ fetch_ describe_ lookup_`) of the services the agent's 外部工具 setting allows — 「全部」 = every connected service, a list = those services, empty = none;
- two services are treated as query-only wholesale (`ALWAYS_QUERY_SERVICES` in [config.js](./config.js): `context7`, `sequential-thinking`).

They can never see write/execute/browser/config/scheduling/messaging/delegation tools, and mutating MCP tools never pass the mask. Per-tool exceptions (工具级例外) rewrite the verdict point by point: deny > allow > confirmed read-only > name-prefix heuristic, and deny always wins; an exception does nothing while its service is unchecked, and entries referencing tools no longer connected are reported by the self-check. 设计/修复 children keep the main agent's toolset (they may write files and run commands; they still cannot delegate further).

## FAQ

- **Why don't I see `orchestrator` in my session?** Delegation mounts only on a parent-less session with 启用智能体团队 on and at least one specialist enabled; delegated children never get the surface. With 智能体团队优先 on, the host's `subagent`, `subagent_fork`, and `workflow` tools are hidden instead.
- **The model dropdown is red — what happens on delegation?** The assigned model is currently unavailable. The pre-spawn check walks the chain (主指派 → 备选 → 跟随主会话) and the first available route spawns the child; only a fully unavailable chain falls back to the main session's model. The receipt states the route actually used and why each skipped fallback was skipped, and your setting is kept.
- **The model catalog is stuck at 「正在加载模型目录…」?** A stuck pull says so: 「模型目录加载超时。」 when the pull times out, 「模型目录服务未就绪。」 when the host's catalog service is not ready; the dropdown carries an inline 「重试」 button that re-pulls in place, and when the host recovers the diagnosis clears and the pull reruns automatically — no restart needed.
- **What if the model fails in the middle of a run?** The child ends with an error notice, and the plugin automatically re-delegates the same task on the first available fallback after the route actually used — a fresh child with a name suffix, carrying the note 「上次尝试运行中失败，可能有半成品改动，先检查现状再继续。」. A chain of N fallbacks tolerates N runtime failures; a cancelled delegation is never revived; and if the whole chain was already exhausted during pre-check there is no fallback left to continue on. Both notices reach the main session.
- **And the main session itself?** With 「主会话备用链」 configured the turn heals itself: the plugin moves to the next route on the chain and silently regenerates the segment; every turn still starts from your picked model, cancelled turns never switch, and an exhausted chain errors out with the tried-routes list attached. Unconfigured (the default) everything behaves as before — the turn errors and you retry by hand.
- **How do I confirm the current config can actually delegate?** Use the 「一键自检」 card in the settings section: it checks the delegation channel (子代理通道) and every specialist's model assignment (main assignment and each fallback get 可用/不可用 verdicts, 「跟随主会话」 is annotated 「委派时预检」), with diagnoses and fix hints on unavailable entries; results stay until the next run, so change the config and run it again to re-verify.
- **Can a specialist delegate further?** No. Every plugin-spawned child is a leaf: `subagent`, `subagent_fork`, and `workflow` are masked in every child, regardless of 智能体团队优先.
- **Do I need to restart DSH after changing settings?** No — settings apply live, including to sessions that are already open. A restart is only needed when the plugin's code changes: install, uninstall, or an ordinary update.
- **Why can't the observer read my screenshot?** Its assigned model doesn't report image input, so the row shows the grey note 「当前模型不支持图片输入」; if an observer delegation falls back to a non-vision model (along the chain or to the main session), the receipt warns about it up front. `modlens_read_image` still works in that case — a text transcription instead of native vision (requires the modlens plugin).

## Known limitations

- Targets DSH **0.2.2-rc.5 / 0.3.0-rc.1** internal interfaces: the settings-section API, the model catalog faces (dual-host fork, ADR 0006), the model-menu options slot, the tools DSL, typert remote-service markers, and the subagent spawn options. A DSH upgrade can break the plugin until it is adjusted.
- 主会话备用链 relies on the `llm/stream` interception contract (ADR 0013): a host without it keeps the feature off silently (the settings section says so); alongside the same-model retry plugin (`dsh-llm-retry`) the chain wins for lead-session conversation turns — that plugin's same-model retries no longer take effect on those turns (child sessions are unaffected).
- The fallback chain leans on the same internals: the runtime re-delegation relies on the host's error-terminal child events, and the host's subagent message interface offers no model override mid-conversation — also version-anchored.
- MCP tools register only after their service connects and unregister on disconnect, so the external-tools list and the read-only mask are always computed live per read/delegation.
- The 「全部是查询类」 service list (`ALWAYS_QUERY_SERVICES`) and the built-in read-only candidate list are maintained constants; widening them is a one-line change each.
- The 「视觉」 tag is only as good as the llm adapters' `inputModalities` reporting: an adapter that omits it leaves its models untagged (treated as unknown, never assumed non-vision).
- The client half carries a verbatim copy of the host-half pure config layer (the two run in separate realms); `test/parity.test.js` keeps them byte-identical.
- The settings page is rendered by the plugin (no auto-generated form): if the host's settings UI changes shape, the section may need adjusting.
- Per-specialist generation parameters (temperature, options, etc.) are unsupported: the host's AgentOptions face currently carries `{provider, model, reasoningEffort?}` only, and the plugin does not pretend otherwise.
- Per-specialist prompt customization (the upstream inline / @file / append triad) is unsupported: the former extra-instructions field (promptAppend) was removed (ADR 0009), and specialists run on their factory prompt.
- The upstream runtime hooks (tool-loop-guard, phase-reminder, cache-monitor, and the rest): the DSH plugin surface has no matching event channels.
- The upstream /killall global delegation abort: no host face; stopping delegation is the settings page's master switch.
- The aggregated council (the plugin composing councillor agents and merging opinions): depends on a host subagent-messaging face; until it exists there is zero mechanism — the delegation guide keeps the consensus-review recipe line instead.
- TUI sidebar / companion / ACP external agents: not applicable; ACP's DSH-side counterpart is MCP external tools, covered by the settings page's external-tools picker.
- The /preset command family: scheme management lives in the settings page; no same-named commands are registered.

## Source and license

- Derived from [alvinunreal/oh-my-opencode-slim](https://github.com/alvinunreal/oh-my-opencode-slim), itself derived from [code-yeongyu/oh-my-opencode](https://github.com/code-yeongyu/oh-my-opencode) — see [NOTICE](./NOTICE).
- This package: MIT, see [LICENSE](./LICENSE).

## Development

```sh
npm install      # dev deps (react, react-dom, happy-dom) + the single runtime dep (zod)
npm test         # node --test test/ — one command, all layers
npm run check    # the pre-commit gate: syntax-check every .js + the full suite
```

The pre-commit hook (`core.hooksPath` → `scripts/hooks`) runs the same gate. Maintainer details — test layers and client-half constraints — live in [docs/development.md](./docs/development.md); the coding standards are in [CODING_STANDARDS.md](./CODING_STANDARDS.md).
