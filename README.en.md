# dsh-opencode-slim

English · [简体中文](./README.md)

**Five-specialist delegation for DeepSeek Harness** — hand bounded tasks to 侦察 `explorer` / 顾问 `oracle` / 设计 `designer` / 修复 `fixer` / 观察 `observer`, each on its own model and reasoning effort, with read-only gating and a single settings section.

A DeepSeek Harness (DSH) plugin that brings OpenCode-style agent delegation to DSH sessions: the lead agent of a session delegates bounded work to five specialists, runs each on its own provider, model and reasoning effort, and gates what the read-only specialists may touch. Every specialist also carries a one-slot fallback model, and the whole team is configured from one settings section — 「智能体团队」 — inside the DSH settings dialog.

By default 智能体团队优先 is on, which hides the host's generic `subagent` tool so ordinary delegation flows through the specialists; `subagent_fork` (continue this conversation in a fresh agent) and `workflow` (script-level fan-out) stay available because no specialist covers those cases. Delegation does not recurse — every specialist child is a leaf. Package shape: no build step, plain JavaScript, one runtime dependency (`zod`). Port of the OpenCode plugin [oh-my-opencode-slim](https://github.com/alvinunreal/oh-my-opencode-slim).

![「智能体团队」设置分区示意稿](./design/slim-delegation/img/settings.png)

*「智能体团队」设置分区 · 示意稿（与当前实现同步）*

Canonical terminology lives in [GLOSSARY.md](./GLOSSARY.md). Upstream lineage and license obligations are recorded in [NOTICE](./NOTICE).

## ✨ Highlights

- **Per-specialist model, effort and a fallback chain** — each agent gets its own provider + model + reasoning effort plus a one-slot fallback model; every delegation is pre-checked along 指派模型 → 备选模型 → 跟随主会话 before spawn, and a mid-run failure re-delegates the same task once on the fallback, automatically.
- **Read-only gating** — 侦察/顾问/观察 children see an allow mask: inspection and search tools plus query-class tools of the MCP services you allow. Write, execute, browser, config, messaging and delegation tools never pass.
- **智能体团队优先** — the host's generic `subagent` tool stays hidden so ordinary delegation flows through the specialists; `subagent_fork` and `workflow` remain for the cases no specialist covers.
- **Saves as you click** — settings apply optimistically and take effect immediately, including in sessions that are already open; a failed save rolls back visibly with 「更改未保存，请重试」 and never retries silently.
- **Vision-aware** — models that accept image input are tagged 「视觉」 in the dropdowns, the 观察 row shows a grey note when its model cannot take images, and `modlens_read_image` remains the text-transcription fallback.

## Install from the marketplace

The package is published to npm as `dsh-opencode-slim` and is on its way into the community catalog [awesome-dsh-plugin-pro](https://github.com/bruc3van/awesome-dsh-plugin-pro) — the shared data source behind both the [DSH Market Pro](https://github.com/bruc3van/dsh-market-pro) marketplace and the official Discover page's subscription feed (`https://dsh-market-pro.com/index.json`). Inclusion flow: once the repository is public and carries the `dsh-plugin` topic, the daily snapshot picks it up, and after maintainer verification it shows up in both marketplaces' search (days to weeks).

- **DSH Market Pro users**: search `dsh-opencode-slim` in the marketplace sidebar and install with one click.
- **Official Discover page users** (subscribed to the community feed): Plugins page → More → Custom plugin market → Discover, then search and install.

No need to wait for inclusion — install by package name from any entry point right now:

```
plugin_manager install_bundle --target "dsh-opencode-slim"
```

Compatibility: the package declares a dual-window `engines.dsh` range `>=0.2.2-rc.5 <0.2.3 || >=0.3.0-rc.1` — the plugin feature-detects and serves both host lines (0.2.2 via the session catalog face, 0.3.0 via the models face, see ADR 0006); other rc builds are not guaranteed to work.

## Install on this machine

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

## Using delegation

Delegation activates automatically in a **parent-less session** (no `parentSession` in its header) when 启用智能体团队 is on and at least one specialist is enabled. Delegated children never get the surface — delegation does not recurse.

A lead session receives:

- **Routing section** (`slim:delegation`) — a compact (~300 token) list of the enabled specialists with duties and read-only/write markers, placed right after the host's built-in `subagent` tool section.
- **`slim_delegate` tool** — `agent` (enum of enabled specialists, each described by its duty sentence), `task` (self-contained: goal, scope, paths, expected return; pass full file paths when the child must read images/PDFs), optional `cwd`. The child spawns in a **fresh context** with the specialist's system prompt, named after the specialist (`-2` suffix on collision), labelled 「智能体名 · 任务首行」. The tool returns a receipt immediately — the 代号, the child's name, the model actually used (or 跟随主会话), any fallback explanation, and a note that results arrive later as a completion notice. Several delegations can run concurrently.
- **Model routing along the fallback chain** — the assigned provider/model+effort is passed to the spawn; 跟随主会话 passes no model options; 「默认」 effort passes the model without an effort. Before spawn the route is pre-checked: 指派模型 → 备选模型 (if configured and available) → 跟随主会话, and the receipt explains any substitution. A model that fails only at runtime surfaces as an error notice — and if a fallback model is configured and passes the pre-check, the same task is automatically re-delegated once on the fallback (fresh child, name suffix, plus a note to check current state first: the failed attempt may have left half-finished changes). Without a fallback, on a failing pre-check, or on a second failure it stops there. Both notices reach the main session. Assignment bypasses the host's per-session model whitelist.
- **Vision awareness** — the settings page asks the host's llm service which models accept image input and marks them 「视觉」 in the model dropdowns; the 观察 row shows the grey note 「当前模型不支持图片输入」 when its assigned model is known to reject images, and an observer delegation that falls back to a non-vision main-session model is warned about in the receipt. Adapters that don't report `inputModalities` read as unknown — no tag, no note, everything still works. Fallback path: on a non-vision main session with no vision-capable model configured, the `modlens_read_image` tool still works (it returns a text transcription instead of native vision and depends on the user's modlens plugin installation).

All plugin-spawned children are leaves: they may report back and message other agents, but they cannot spawn agents of their own (`subagent`, `subagent_fork`, and `workflow` are masked in every child — whether 智能体团队优先 is on or off). The surface never appears in a child of a lead session.

Mid-session changes apply live: assignments and the enabled set are re-read on every delegation; MCP connect/disconnect affects the next delegation; flipping 智能体团队优先 restores or hides `subagent` on the next settings write; a lead session created while delegation was off is mounted — tool, routing section and mask — the moment 启用智能体团队 is switched back on.

## Settings reference — 「智能体团队」

The section sits between 「模型」 and 「内置插件」 in the DSH settings dialog, rendered by the plugin itself and following the DSH interface language (中文 / English).

![输入框模型菜单的智能体团队行示意稿](./design/slim-delegation/img/conversation.png)

*输入框模型菜单中的「智能体团队」行 · 示意稿（与当前实现同步）*

| 设置项 | 含义与行为 |
| --- | --- |
| 智能体团队名称 | 保存的模型分配方案，可备多套随时切换。「默认」置顶、不可改名不可删除（内容可改）；新建 复制当前方案并切换；名称 1–40 字符、忽略大小写去重；删除当前方案回落「默认」，删除其他方案不动当前选择。 |
| 启用智能体团队 | 总开关。关闭后新会话不再获得委派工具与路由说明；已打开的主会话在下一次设置写入时同步失去（重新打开即恢复，无需重启）。设置保留。 |
| 智能体团队优先 | 默认开，仅在总开关开着时有意义。开启时主会话自身的 `subagent` 工具被隐藏，普通委派只走专家；关闭即恢复 `subagent`。`subagent_fork` 与 `workflow` 不受影响。对已打开的会话实时生效。 |
| 启用（每个智能体） | 停用的智能体保留设置但不能被委派，控件置灰，并从工具枚举与输入框计数中消失。 |
| 模型 | 首项「跟随主会话」（默认），其余按供应商分组。当前不可用的模型标「当前不可用」；选中不可用模型时下拉标红并提示「该模型当前不可用，派任务时会改用备选或主会话模型」，设置保留。「跟随主会话」派任务时不带模型选项。指派不受宿主单会话模型白名单限制。 |
| 推理强度 | 首项「默认」，其余为该模型声明的档位；模型为「跟随主会话」时锁定「跟随」。「默认」只传模型、不传档位。 |
| 备选模型 / 备选强度 | 每个智能体的单槽备选链。结构与主选一致，首项均为「跟随主会话」（默认）；主指派为「跟随主会话」时整组锁定「跟随」（该次派任务不读备选字段）。 |
| 外部工具（只读智能体） | 只读智能体可用的 MCP 面宽，四态：「全部 / 已选 N 个 / 无 / 未连接」。「全部」= 每个已连接服务的查询类工具；勾选列表按已连接服务分组，没有查询类工具的服务置灰「没有可用工具」；没有任何已连接服务时整项禁用。设计/修复固定「全部」，不可点。 |
| 输入框入口行 | 会话输入框的模型菜单中新增「智能体团队」行：显示「已启用 n/N 名专家」或「已停用」，带总开关可直接开合；实时重渲染，宿主槽位不可用时整行消失。 |

Across the page:

- 保存即生效（乐观写入）：点按立即生效，包括已打开的会话；写入失败回滚显示并提示「更改未保存，请重试」，不会静默重试。
- 外部改动（配置文件被另一处修改）→「设置已更新，已为你重新载入」。
- 模型目录只在适配器更新时刷新，刷新不清空已有内容（不闪变）；观察卡在其模型不支持图片输入时显示灰注记。

## What read-only specialists may do

侦察/顾问/观察 children get an **allow mask** (anything not on it is invisible to the model, and tools registered later stay invisible):

- the plugin's built-in read-only candidates (read/glob/grep-style inspection, web search, and similar query-class surfaces — the maintained list is `READ_ONLY_TOOL_CANDIDATES` in [delegation.js](./delegation.js)), intersected with what is actually registered at spawn time;
- query-class MCP tools (names starting `get_ list_ search_ read_ query_ find_ fetch_ describe_ lookup_`) of the services the agent's 外部工具 setting allows — 「全部」 = every connected service, a list = those services, empty = none;
- two services are treated as query-only wholesale (`ALWAYS_QUERY_SERVICES` in [config.js](./config.js): `context7`, `sequential-thinking`).

They can never see write/execute/browser/config/scheduling/messaging/delegation tools, and mutating MCP tools never pass the mask. 设计/修复 children keep the main agent's toolset (they may write files and run commands; they still cannot delegate further).

## FAQ

- **Why don't I see `slim_delegate` in my session?** Delegation mounts only on a parent-less session with 启用智能体团队 on and at least one specialist enabled; delegated children never get the surface. With 智能体团队优先 on, the host's `subagent` tool is hidden instead — `subagent_fork` and `workflow` remain.
- **The model dropdown is red — what happens on delegation?** The assigned model is currently unavailable. The pre-spawn check switches to the fallback model (备选模型) if configured and available, otherwise to the main session's model; the receipt explains the substitution and your setting is kept.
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
