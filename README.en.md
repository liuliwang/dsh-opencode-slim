# dsh-opencode-slim

English · [简体中文](./README.md)

**Swap "one model does everything" for a tunable team of specialists.** dsh-opencode-slim is a DeepSeek Harness (DSH) plugin that gives your lead session a `slim_delegate` tool: bounded work — reconnaissance, architecture review, UI, mechanical edits, image analysis — is handed to five dedicated subagents. Each specialist runs on its own provider, model and reasoning effort; read-only specialists sit behind a tool gate, and the whole team is configured from one settings section.

Just talk to your lead agent as usual: 智能体团队优先 is on by default, so the lead receives a built-in routing guide plus the delegation tool and decides by itself when to delegate to whom. It is for DSH users who want quality, speed and cost to each get their due in a long session — a fast, cheap model for scouting, the strongest reasoning model for review.

Ported from the OpenCode plugin [oh-my-opencode-slim](https://github.com/alvinunreal/oh-my-opencode-slim). Canonical terminology lives in [GLOSSARY.md](./GLOSSARY.md); upstream lineage and license obligations are recorded in [NOTICE](./NOTICE).

[Install](#install) · [Quick start](#quick-start) · [Settings reference](#settings-reference) · [FAQ](#faq) · [Known limitations](#known-limitations)

![「智能体团队」设置分区示意稿](./design/slim-delegation/img/settings.png)

*The 「智能体团队」 settings section · design mock, in sync with the current implementation*

## Meet the five specialists

| Specialist | What it is good at | Writes files? | Delegate to it when |
| --- | --- | --- | --- |
| 侦察 `explorer` | Read-only. Codebase recon, parallel searches, official docs, locating tricky bugs; returns relevant paths, lines and a direct answer | No | 「Where is this feature implemented?」「How is this library used now?」 |
| 顾问 `oracle` | Read-only. Architecture, high-risk trade-offs, risk review, and the last-resort diagnosis after repeated failures | No | 「Which of these two approaches?」「This bug came back a third time」 |
| 设计 `designer` | Read-write. All UI/UX work: layout, hierarchy, motion, styling, responsive behavior | Yes | Rework an interface, build a page, visual polish |
| 修复 `fixer` | Read-write. Bounded multi-file or mechanical edits from a clear specification | Yes | 「Replace A with B across these files」 |
| 观察 `observer` | Read-only. Analyzes images, screenshots, PDFs and charts (pass the full file path) | No | 「Look at this error screenshot」「Read this mock」 |

## ✨ Highlights

- **Per-specialist model with a fallback chain** — assign each agent its own provider + model + reasoning effort plus a one-slot fallback; every delegation is pre-checked along 指派模型 → 备选模型 → 跟随主会话, and a mid-run failure re-delegates the same task once on the fallback, automatically.
- **Read-only gating** — 侦察/顾问/观察 children see an allow mask: inspection and search tools plus query-class tools of the MCP services you allow. Write, execute, browser, config, messaging and delegation tools never pass.
- **智能体团队优先** — the host's generic `subagent` tool stays hidden so ordinary delegation flows through the specialists; `subagent_fork` and `workflow` remain for the cases no specialist covers.
- **Saves as you click** — settings apply optimistically and take effect immediately, including in sessions that are already open; a failed save rolls back visibly with 「更改未保存，请重试」 and never retries silently.
- **Vision-aware** — models that accept image input are tagged 「视觉」 in the dropdowns, the 观察 row shows a grey note when its model cannot take images, and `modlens_read_image` remains the text-transcription fallback.

## Install

### Install from the marketplace

The package is published to npm as `dsh-opencode-slim` and is being listed for inclusion in the community catalog [awesome-dsh-plugin-pro](https://github.com/bruc3van/awesome-dsh-plugin-pro) — the shared data source behind the [DSH Market Pro](https://github.com/bruc3van/dsh-market-pro) marketplace and the official Discover page's community feed. Listing takes maintainer verification (days to weeks), so marketplace search may not show it yet: if you find it there, install it there; otherwise install by package name — same result:

- **DSH Market Pro**: search `dsh-opencode-slim` in the marketplace sidebar.
- **Official Discover page** (subscribed to the community feed): Plugins page → More → Custom plugin market → Discover.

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

After installing and restarting DSH there is nothing else to run: delegation activates automatically in a **parent-less session** (no `parentSession` in its header) when 启用智能体团队 is on and at least one specialist is enabled. Talk to your lead agent as usual — it decides when to delegate. The lead session receives two things:

- **The `slim_delegate` tool** — `agent` (an enabled specialist), `task` (a self-contained description), optional `cwd` (working directory).
- **A routing section** (`slim:delegation`) — a compact list of the enabled specialists with duties and read-only/write markers, telling the model when to delegate and to whom.

You can also name a specialist explicitly, for example:

```
slim_delegate({
  "agent": "explorer",
  "task": "Find every file in this repo that handles token refresh; return paths and key line numbers and explain the refresh call chain. Do not change any files."
})
```

Write the `task` self-contained: goal, scope, relevant paths, and the expected return, all in one message; pass full file paths when the child must read images or PDFs.

What happens next: the tool returns a receipt immediately — the child's name, the model actually used (or 跟随主会话), and any fallback explanation — while the result itself arrives later as a completion notice to the main session. Several specialists can run concurrently. Children spawn in a fresh context, named after the specialist (`-2` suffix on collision).

If a model misbehaves: the route is pre-checked along 指派模型 → 备选模型 → 跟随主会话 before spawn; a model that fails only at runtime re-delegates the same task once on the fallback, if one is configured and available. Details in the [FAQ](#faq).

Delegation does not recurse: every plugin-spawned child is a leaf — it may report back and message other agents, but it cannot spawn agents of its own, and it never sees this settings surface.

Settings changes apply live: reassign models, toggle specialists, or flip 智能体团队优先 and the next delegation already follows the new configuration; a session created while delegation was off is mounted the moment the master switch comes back on.

## Settings reference

The section sits between 「模型」 and 「内置插件」 in the DSH settings dialog, rendered by the plugin itself and following the DSH interface language (中文 / English). The conversation input's model menu also carries a 「智能体团队」 entry row.

![输入框模型菜单的智能体团队行示意稿](./design/slim-delegation/img/conversation.png)

*The 「智能体团队」 row in the input's model menu · design mock, in sync with the current implementation*

| 设置项 | 含义与行为 |
| --- | --- |
| 智能体团队名称 | 保存的模型分配方案，可备多套随时切换。「默认」置顶、不可改名不可删除（内容可改）；新建 复制当前方案并切换；名称 1–40 字符、忽略大小写去重；删除当前方案回落「默认」，删除其他方案不动当前选择。 |
| 启用智能体团队 | 总开关。关闭后新会话不再获得委派工具与路由说明；已打开的主会话在下一次设置写入时同步失去（重新打开即恢复，无需重启）。设置保留。 |
| 智能体团队优先 | 默认开，仅在总开关开着时有意义。开启时主会话自身的 `subagent` 工具被隐藏，普通委派只走专家；关闭即恢复 `subagent`。`subagent_fork` 与 `workflow` 不受影响。对已打开的会话实时生效。 |
| 子智能体调用策略 | 路由说明「何时委派」段的档位：保守（说得清才派，小事自做）/ 标准（默认；自包含子任务默认派给职责相符的智能体）/ 激进（能派尽派、并行推进，只留「纯确认类不派」一条护栏）。默认标准；改动实时生效，下一次路由说明组装起用新档。See [docs/delegation-strategy-tiers.md](./docs/delegation-strategy-tiers.md) (Chinese) for the measured differences, probe evidence and implementation notes. |
| 启用（每个智能体） | 停用的智能体保留设置但不能被委派，控件置灰，并从工具枚举与输入框计数中消失。 |
| 模型 | 首项「跟随主会话」（默认），其余按供应商分组。当前不可用的模型标「当前不可用」；选中不可用模型时下拉标红并提示「该模型当前不可用，派任务时会改用备选或主会话模型」，设置保留。目录拉取挂起时给出诊断：超时显示「模型目录加载超时。」、宿主目录服务未就绪显示「模型目录服务未就绪。」，下拉内嵌「重试」按钮就地重拉；宿主恢复时自动清除诊断并重拉。「跟随主会话」派任务时不带模型选项。指派不受宿主单会话模型白名单限制。 |
| 推理强度 | 首项「默认」，其余为该模型声明的档位；模型为「跟随主会话」时锁定「跟随」。「默认」只传模型、不传档位。 |
| 备选模型 / 备选强度 | 每个智能体的单槽备选链。结构与主选一致，首项均为「跟随主会话」（默认）；主指派为「跟随主会话」时整组锁定「跟随」（该次派任务不读备选字段）。 |
| 外部工具（只读智能体） | 只读智能体可用的 MCP 面宽，四态：「全部 / 已选 N 个 / 无 / 未连接」。「全部」= 每个已连接服务的查询类工具；勾选列表按已连接服务分组，没有查询类工具的服务置灰「没有可用工具」；没有任何已连接服务时整项禁用。设计/修复固定「全部」，不可点。 |
| 输入框入口行 | 会话输入框的模型菜单中新增「智能体团队」行：显示「已启用 n/N 名专家」或「已停用」，带总开关可直接开合；实时重渲染，宿主槽位不可用时整行消失。 |

Across the page:

- 保存即生效（乐观写入）：点按立即生效，包括已打开的会话；写入失败回滚显示并提示「更改未保存，请重试」，不会静默重试。
- 外部改动（配置文件被另一处修改）→「设置已更新，已为你重新载入」。
- 模型目录只在适配器更新时刷新，刷新不清空已有内容（不闪变）；观察卡在其模型不支持图片输入时显示灰注记。
- 模型目录拉取挂起（超时或宿主目录服务未就绪）→ 下拉内嵌诊断文案与「重试」按钮就地重拉；宿主恢复时自动清除诊断并重拉。

## What read-only specialists may do

侦察/顾问/观察 children get an **allow mask** (anything not on it is invisible to the model, and tools registered later stay invisible):

- the plugin's built-in read-only candidates (read/glob/grep-style inspection, web search, and similar query-class surfaces — the maintained list is `READ_ONLY_TOOL_CANDIDATES` in [delegation.js](./delegation.js)), intersected with what is actually registered at spawn time;
- query-class MCP tools (names starting `get_ list_ search_ read_ query_ find_ fetch_ describe_ lookup_`) of the services the agent's 外部工具 setting allows — 「全部」 = every connected service, a list = those services, empty = none;
- two services are treated as query-only wholesale (`ALWAYS_QUERY_SERVICES` in [config.js](./config.js): `context7`, `sequential-thinking`).

They can never see write/execute/browser/config/scheduling/messaging/delegation tools, and mutating MCP tools never pass the mask. 设计/修复 children keep the main agent's toolset (they may write files and run commands; they still cannot delegate further).

## FAQ

- **Why don't I see `slim_delegate` in my session?** Delegation mounts only on a parent-less session with 启用智能体团队 on and at least one specialist enabled; delegated children never get the surface. With 智能体团队优先 on, the host's `subagent` tool is hidden instead — `subagent_fork` and `workflow` remain.
- **The model dropdown is red — what happens on delegation?** The assigned model is currently unavailable. The pre-spawn check switches to the fallback model (备选模型) if configured and available, otherwise to the main session's model; the receipt explains the substitution and your setting is kept.
- **The model catalog is stuck at 「正在加载模型目录…」?** A stuck pull says so: 「模型目录加载超时。」 when the pull times out, 「模型目录服务未就绪。」 when the host's catalog service is not ready; the dropdown carries an inline 「重试」 button that re-pulls in place, and when the host recovers the diagnosis clears and the pull reruns automatically — no restart needed.
- **What if the model fails in the middle of a run?** The child ends with an error notice. If a fallback model is configured and passes the pre-check, the same task is automatically re-delegated once on the fallback (fresh child, name suffix, and a note to check current state first — the failed attempt may have left half-finished changes). Without a fallback, on a failing pre-check, or on a second failure it stops there. Both notices reach the main session.
- **Can a specialist delegate further?** No. Every plugin-spawned child is a leaf: `subagent`, `subagent_fork`, and `workflow` are masked in every child, regardless of 智能体团队优先.
- **Do I need to restart DSH after changing settings?** No — settings apply live, including to sessions that are already open. A restart is only needed when the plugin's code changes: install, uninstall, or an ordinary update.
- **Why can't the observer read my screenshot?** Its assigned model doesn't report image input, so the row shows the grey note 「当前模型不支持图片输入」; if an observer delegation falls back to a non-vision main-session model, the receipt warns about it. `modlens_read_image` still works in that case — a text transcription instead of native vision (requires the modlens plugin).

## Known limitations

- Targets DSH **0.2.2-rc.5 / 0.3.0-rc.1** internal interfaces: the settings-section API, the model catalog faces (dual-host fork, ADR 0006), the model-menu options slot, the tools DSL, typert remote-service markers, and the subagent spawn options. A DSH upgrade can break the plugin until it is adjusted.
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
- The aggregated council (the plugin composing councillor agents and merging opinions): depends on a host subagent-messaging face; until it exists there is zero mechanism — the routing section keeps the consensus-review recipe line instead.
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
