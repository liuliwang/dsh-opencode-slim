# dsh-opencode-slim

A DeepSeek Harness (DSH) plugin that brings OpenCode-style agent delegation to DSH sessions: a lead agent hands bounded tasks to five specialist agents (`explorer` 侦察 / `oracle` 顾问 / `designer` 设计 / `fixer` 修复 / `observer` 观察), runs each on its own model and reasoning effort, and gates what read-only specialists may touch — all configured from one settings section. Port of the OpenCode plugin [oh-my-opencode-slim](https://github.com/alvinunreal/oh-my-opencode-slim). By default it also hides the host's generic `subagent` tool, so ordinary delegation goes through the specialists (`subagent_fork` and `workflow` stay available).

Canonical terminology lives in [GLOSSARY.md](./GLOSSARY.md). Upstream lineage and license obligations are recorded in [NOTICE](./NOTICE).

Package shape: zero runtime dependencies, no build step, plain JavaScript. The host half is native ESM; the client half is a classic script the DSH web client materializes with the host's own React seeds.

## Install on this machine

The profile's `node_modules\dsh-opencode-slim` is an NTFS junction (a link, not a copy), so the installed plugin always reflects one source directory.

1. Keep the source directory where it is — the junction depends on it. Current source of truth: `D:\BaiduSyncdisk\AI works\dsh-opencode-slim` (branch `integration/slim`).
2. If a previous install exists (it pointed at an older worktree), remove it first — the plugin manager refuses to re-link the same package name from a new directory:

   ```
   plugin_manager remove_bundle dsh-opencode-slim
   ```

3. Install from the directory path:

   ```
   plugin_manager install_bundle --target "D:\BaiduSyncdisk\AI works\dsh-opencode-slim"
   ```

4. **Restart DSH.** The install reports `application: restart-required`; the Loader row in [cordis.patch.yml](./cordis.patch.yml), the plugins-page entry from [locale](./locale), the served client half, and the settings section only materialize after a restart.

Updates afterwards: ordinary edits in the source directory followed by a **DSH restart** — no reinstall, no build. Uninstall with `plugin_manager remove_bundle dsh-opencode-slim`, then restart.

## Settings section 「智能体委派」

The section sits between 「模型」 and 「内置插件」 and follows the DSH interface language (中文 / English).

- **总开关** — turns the whole feature off. Off means: new sessions get neither the `slim_delegate` tool nor the routing section, and live lead sessions lose the tool on the next settings write (it is restored in the same session when switched back on — no restart).
- **专家委派优先** — on by default, only meaningful while 总开关 is on. While on, the lead session's own `subagent` tool is masked off (invisible from the next tool assembly) and the routing section steers delegation to `slim_delegate`; `subagent_fork` (continue this conversation in a fresh agent) and `workflow` (script-level fan-out) stay available because no specialist covers those cases. Off restores `subagent`. Flipping applies to open lead sessions live, and a lead session created while delegation was off is mounted — tool, routing section and mask — the moment it is switched back on.
- **方案行** — scheme dropdown (the factory scheme 「默认」 is pinned first and cannot be renamed or deleted, but its contents are editable), plus 新建 / 重命名 / 删除. 新建 copies the current scheme and switches to it; names must be 1–40 characters and unique case-insensitively; deleting the current scheme falls back to 「默认」; deleting any other scheme leaves the selection where it is.
- **每个智能体一行**：
  - **启用** switch — a disabled agent keeps its settings but cannot be delegated to and its controls grey out.
  - **模型** — defaults to 「跟随主会话」 (`inherit`); otherwise a concrete provider+model from the session's model catalog, grouped by provider. A model that is currently unavailable (provider not routable, catalog failure record, or no longer listed) shows red with the hint 「这个模型现在用不了。派任务时会改用主会话的模型，这里的设置会保留。」 — the setting is kept, delegation falls back to the main session's model. The catalog refreshes live when providers update; no reopen needed.
  - **推理强度** — 「默认」 or one of the selected model's declared tiers; locked to 「跟随」 while the model is 「跟随主会话」.
  - **外部工具** (read-only rows only: 侦察/顾问/观察) — 「全部」 / 「已选 N 个」 / 「无」 / 「未连接」. The popover lists currently connected MCP services as checkboxes; a service without query-class tools is greyed with 「没有可用工具」. designer/fixer always show 「全部」 and are not clickable.
- Changes save immediately with a revision fence; an external change surfaces 「设置已更新，已为你重新载入」.
- **输入框模型菜单里的委派行** — the session input box's model menu (the `conversation.input.model.options` slot) gains a 「智能体委派」 summary row: the enabled count (「已启用 5/5 名专家」, or 「已停用」) plus a master switch you can flip without opening the settings page. The row is live — it re-renders with settings and disappears from menus when the host slot is unavailable.

## Using delegation

Delegation activates automatically in a **parent-less session** (no `parentSession` in its header) when the master switch is on and at least one specialist is enabled. Delegated children never get the surface — delegation does not recurse.

A lead session receives:

- **Routing section** (`slim:delegation`) — a compact (~300 token) list of the enabled specialists with duties and read-only/write markers, placed right after the host's built-in `subagent` tool section.
- **`slim_delegate` tool** — `agent` (enum of enabled specialists, each described by its duty sentence), `task` (self-contained: goal, scope, paths, expected return; pass full file paths when the child must read images/PDFs), optional `cwd`. The child spawns in a **fresh context** with the specialist's system prompt, named after the specialist (`-2` suffix on collision), labelled 「智能体名 · 任务首行」. The tool returns a receipt immediately; the child's final answer arrives as a completion notice. Several delegations can run concurrently.
- **Model assignment** — an explicitly assigned provider/model+effort is passed to the spawn; `inherit` passes nothing; 「默认」 effort passes the model without an effort. A pre-spawn route check mirrors the built-in `subagent` tool: if the assigned model cannot start, the child still spawns on the main session's model and the receipt says why. A model that fails only at runtime surfaces as an error notice to the main session — no retry, no duplicate child. Assignment bypasses the host's per-session model whitelist.
- **Vision awareness** (ticket 10) — the settings page asks the host's llm service which models accept image input and marks them 「视觉」 in the model dropdown. The observer row shows a muted note when its assigned model (or the default it follows) is known to reject images; when an observer delegation falls back to the main session's model, the receipt warns that `read_image` may be unavailable in the child. Adapters that don't report `inputModalities` read as unknown — no tag, no note, everything still works. Fallback path: on a non-vision main session with no vision-capable model configured, the `modlens_read_image` tool still works (it returns a text transcription instead of native vision and depends on the user's modlens plugin installation).
All plugin-spawned children are leaves: they may report back and message other agents, but they cannot spawn agents of their own (`subagent`, `subagent_fork`, and `workflow` are masked in every child — whether 专家委派优先 is on or off). The surface never appears in a child of a lead session.

- **Mid-session changes** — assignments and the enabled set are re-read on every delegation; MCP connect/disconnect affects the next delegation.

## What read-only specialists may do

侦察/顾问/观察 children get an **allow mask** (anything not on it is invisible to the model, and tools registered later stay invisible):

- the plugin's built-in read-only candidates (read/glob/grep-style inspection, web search, and similar query-class surfaces — the maintained list is `READ_ONLY_TOOL_CANDIDATES` in [delegation.js](./delegation.js)), intersected with what is actually registered at spawn time;
- query-class MCP tools (names starting `get_ list_ search_ read_ query_ find_ fetch_ describe_ lookup_`) of the services the agent's 外部工具 setting allows — `all` = every connected service, a list = those services, empty = none;
- two services are treated as query-only wholesale (`ALWAYS_QUERY_SERVICES` in [config.js](./config.js): `context7`, `sequential-thinking`).

They can never see write/execute/browser/config/scheduling/messaging/delegation tools, and mutating MCP tools never pass the mask. designer/fixer children keep the main agent's toolset (they may write files and run commands; they still cannot delegate further).

## Known limitations

- Targets DSH **0.2.2-rc.5** internal interfaces: the settings-section API, the model-menu options slot, the tools DSL, typert remote-service markers, and the subagent spawn options. A DSH upgrade can break the plugin until it is adjusted.
- MCP tools register only after their service connects and unregister on disconnect, so the external-tools list and the read-only mask are always computed live per read/delegation.
- The 「全部是查询类」 service list and the built-in read-only candidate list are maintained constants; widening them is a one-line change each.
- The 「视觉」 tag is only as good as the llm adapters' `inputModalities` reporting: an adapter that omits it leaves its models untagged (treated as unknown, never assumed non-vision).
- The client half carries a verbatim copy of the host-half pure config layer (the two run in separate realms); `test/parity.test.js` keeps them byte-identical.
- The settings page is rendered by the plugin (no auto-generated form): if the host's settings UI changes shape, the section may need adjusting.

## Source and license

- Derived from [alvinunreal/oh-my-opencode-slim](https://github.com/alvinunreal/oh-my-opencode-slim), itself derived from [code-yeongyu/oh-my-opencode](https://github.com/code-yeongyu/oh-my-opencode) — see [NOTICE](./NOTICE).
- This package: MIT, see [LICENSE](./LICENSE).

## Development

```sh
npm install      # dev deps only (react, react-dom, happy-dom); runtime deps: none
npm test         # node --test test/ — one command, all layers (318 tests)
```

Test layers:

- `test/manifest.test.js` — manifest, patch file, locale meta, license docs.
- `test/host-half.test.js` + `test/delegation.test.js` — A-layer fake-host tests: `index.js` loaded as native ESM exactly as the Cordis loader does, delegation catalog/prompts/tool schema/spawn bookkeeping/live-config selectors/child rules.
- `test/parity.test.js` — runs the host `config.js` pure layer and the verbatim client-half mirror over a shared input battery and asserts byte-identical results.
- `test/*-ui.test.js` + `test/helpers/` — B-layer interface tests: `client.js` evaluated as a **classic script in a `node:vm` context**, materialized with a `fakeRequire` that resolves only the host React seeds, driven in happy-dom through `act`.

Dev notes:

- **DOM: happy-dom.** Pure JavaScript (no native build on Windows), sufficient for mount → render → click → text. React seeds match the host's React 18.3.1 via the `react@^18.3.1` dev dependency.
- **Registry.** Development installs used the default `registry.npmjs.org`; if unreachable, rerun with `--registry=https://registry.npmmirror.com`.
- **`__test` convention.** The client factory may expose `__test` with pure, host-independent pieces for the harness; the loader ignores unknown keys. Keep `__test` free of host-coupled side effects.
- **Top-level purity.** The harness withholds `document` while evaluating `client.js`; all side effects must run inside the factory at materialization (that is also when the `<style data-plugin="dsh-opencode-slim">` tag is injected and evicted).
- **Client language.** `client.js` is hand-written classic-script JavaScript (no bundler, no import/export, no JSX). Host React seeds: `react`, `react/jsx-runtime`.
