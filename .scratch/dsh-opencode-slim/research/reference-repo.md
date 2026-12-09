<!-- Research note: alvinunreal/oh-my-opencode-slim @ 3cdd726 (3.0.9): feature inventory, agent-to-model config, prompts, package facts (2026-12-09). -->

# Reference report: `alvinunreal/oh-my-opencode-slim` @ `3cdd726`

All facts below are read from the repo at the pinned commit (raw file fetches + GitHub listings). Nothing was created or modified.

**Head-line correction to the brief:** this fork has **no `/slim` command, no `models`/`primary`/`fallback` keys, no `promptMode`, no `defaults` key** — those belong to the original oh-my-opencode. Slim uses a **preset + per-agent override** model instead (details in §2).

## 1. Feature inventory

### (a) Agents

Default models come from the installer-generated `openai` preset (`src/cli/providers.ts` `MODEL_MAPPINGS`); `DEFAULT_MODELS` in `src/config/constants.ts` is all `undefined` (agents inherit the session model when unconfigured).

| Agent | Role | Shipped default | `mode` | Trigger / notes |
|---|---|---|---|---|
| `orchestrator` | Primary agent; plans, delegates, reconciles ("Master delegator") | `openai/gpt-6.1-sol` v`medium` | `primary` (only one) | Replaces main agent (`setDefaultAgent: true`); `stripOrchestratorModel` omits its model unless the preset sets `orchestrator.model` |
| `explorer` | Read-only recon, docs, tricky bugs | `openai/gpt-6-luna` v`low` | `subagent` | Auto-delegation or `@explorer`; aliases `explore`, `librarian`; `task: TASK_OBSERVER_DISPATCH_ONLY` |
| `oracle` | Architecture / high-risk trade-offs / debugger of last resort | `openai/gpt-6.1-sol` v`high` | `subagent` | Delegated; observer-only dispatch |
| `designer` | UI/UX implementation | `openai/gpt-6-luna` v`medium` | `subagent` | Delegated |
| `fixer` | Bounded multi-file edits | `openai/gpt-6.1-sol` v`low` | `subagent` | `task: TASK_NO_NESTED_DISPATCH`; falls back to explorer's model if unset |
| `observer` | Vision: images, PDFs, diagrams | `openai/gpt-6-luna` (README), `opencode-go/mimo-v2.5` in `opencode-go` preset | `subagent` | **Disabled by default** (`disabled_agents: ["observer"]`); read-only; `image_routing: auto\|direct` |
| `council` | Synthesis of councillor replies | from `council` agent config | `subagent` | Keyword-triggered (`council`, `@council`, `consensus`, `共识`) via `council-inject` hook; `createSynthesisOnlyPermission()` (deny read/grep) |
| `councillor-<seat>` | One seat per model in `council.presets.<preset>` | per seat `{model, variant?, prompt?}` | `subagent`, `hidden: true` | Dynamic (`buildCouncillorAgents`); read-only (`lsp`, `codesearch`, `ast_grep_search` allowed) |
| custom `agents.*` | User-defined specialists | `model` required | `subagent` | Name `/^[a-z][a-z0-9_-]*$/i`, not a builtin, not `councillor-*` |
| `acpAgents.*` | External ACP agents (Claude Code, Gemini) as subagents | `wrapperModel ?? primaryModel` | `subagent` | Only tool allowed: `acp_run`; fields `command, args, env, cwd, description, prompt, orchestratorPrompt, timeoutMs, permissionMode` |
| marketplace packs | Community agents (`alvin/paladin` …) | session model | `subagent` | `marketplace install/enable` CLI; join registry on next load |

- **Chain property:** `model` may be an **array** → stored as `_modelArray` on `AgentDefinition`, resolved at runtime by `ForegroundFallbackManager` (`fallback.enabled` true, `maxRetries` 3, `retryDelayMs` 500).
- **`lastOnly`:** 0 occurrences in the repo (not used). UNVERIFIED whether the OpenCode host itself supports it.
- `replaceBuiltinSubagents: true` hides native `general`/`explore`.
- Protected agents (cannot be disabled): `orchestrator`, `councillor`.

### (b) Slash commands
- `/preset [name]` — keymap command `omo.preset` (`src/v2/tui-impl.ts`). Bare → three-level TUI preset manager; with name → binds preset inference to the current session (no restart). Server-side text variant (`src/v2/preset-command.ts`) lists presets for Web/Desktop.
- `/killall` (alt+w) — abort every running subagent of the visible session.
- `/subagent` — navigate to the newest child session.
- Skill-backed: `/deepwork <goal>`, `/reflect`; `interview` is a web-only flow (`interview.enabled`).
- All gated by `disabled_commands` ∈ {`interview`,`implement`,`deepwork`,`reflect`,`preset`,`killall`,`subagent`}.

### (c) Runtime features
- **Hooks** (`disabled_hooks` values): `phase-reminder`, `council-inject`, `deepwork-goal`, `foreground-fallback`, `chat-headers`, `cache-monitor`, `tool-loop-guard`, `search-path-guard`, `absolute-path-rescue`, `apply-patch`. Registered via V2 API: `session.hook('context'|'prompt'|'model.request'|'compaction'|'generate')`, `tool.hook('execute.before'|'execute.after')`, `event.subscribe`, `agent.transform/reload`, `tool.transform`, `command.transform`, `skill.transform`, `mcp.transform`, `rpc.register`, `storage.get/set` (`src/v2/types.ts`). `compaction` hook strips Slim-tagged reminders; child permissions applied with `session.update({sessionID, permissions})`.
- **Tools shipped:** `webfetch` (llms.txt probe, readability), `ast_grep_search/replace`, `task_status/cancel/reply`, `task_report`, `interview_submit_state`, `marketplace_inspect/manage`, `acp_run`, `preset_switch`.
- **Worktrees:** no runtime worktree manager — a skill (`src/skills/worktrees/SKILL.md`, lanes under `.slim/worktrees/<slug>`, orchestrator-only); apply-patch hook honors `ctx.worktree`.
- **LSP / semantic search:** none shipped; `lsp` and `codesearch` appear only as permission keys granted in `createReadOnlyAgentPermission()` (`src/agents/permissions.ts`).
- **External dirs:** permission pattern map `external_directory`.
- **Skills/rules:** 11 bundled skills in `src/skills/` registered in-process (`codemap, deepwork, verification-planning, simplify, worktrees, clonedeps, step-back, deanchor, ai-estimates, reflect, oh-my-opencode-slim`); per-agent grants `skills`, `skills_add`, `skills_remove`, `skills_include_local` (`"*"`, `"!name"`).
- **TUI:** sidebar widget (`src/tui.ts`; `sidebar`, `compactSidebar`, `sidebarShowHiddenAgents`, `agentNameColor`, `modelColor`) showing each agent's model/variant and the bound preset; update badge; question timeout; optional Companion floating window; Multiplexer panes (tmux/zellij/herdr/rex/kitty/wezterm/orca/cmux-tui).

### (d) Removed / out-of-scope vs original
`.out-of-scope/` (20 files): no new default agents (`reviewer` not bundled), no smart routing / provider policy, no bundled community presets, no preset-to-preset fallback, no `delegation.mode`, no interview TUI, no isolated install / launcher CLI, no core-tool restriction, **no ports to other hosts** ("Forking and reusing the ideas, agents, and prompts elsewhere is explicitly welcome"). Retired keys that refuse startup: `continuationPolicy`, `initialRetryDelayMs`, `fallback.timeoutMs`, `webfetch`, `tmux`, `backgroundJobs.strategy/enabled/...`, `council.master*`, `multiplexer.zellij_pane_mode`. README: "Slim removed its five-minute idle TODO reminder."

## 2. Agent → model configuration

- **Files:** `~/.config/opencode/oh-my-opencode-slim.json[c]` (user; `$OPENCODE_CONFIG_DIR` / `$XDG_CONFIG_HOME/opencode` honored) and `.opencode/oh-my-opencode-slim.json[c]` (project + ancestors, root→cwd). `opencode.json` holds only `plugins` + native providers — **not** a `slim` key.
- **Merge:** user → ancestor projects; objects merge, **arrays replace**; `{env:NAME}` substitution; `OPENCODE_DISABLE_PROJECT_CONFIG` skips project layers.
- **Precedence:** ancestor preset < child preset (`extends`, single parent) < root `agents` < native host `agent` block (`mergeHostAgentConfigs`, host wins per agent).
- **Per-agent override fields** (`AgentOverrideConfigSchema`, `src/config/schema.ts`): `model` (string or non-empty array of `string | {id, variant}`), `variant`, `temperature` (0–2), `options`, `inheritModelFrom: "session"|"orchestrator"`, `prompt`, `orchestratorPrompt` (must start with `@`; appended under `# Project-specific routing guidance`), `description`, `displayName`, `color`, `skills*`, `mcps`, `permission`.
- **Variants** = provider-defined strings (`medium`, `high`, `low`, `thinking`, `xhigh`); no enum, no "minimal/useless" tiers.
- **Wildcards:** `"*"` only inside `skills`/`mcps`; no agent wildcard. Disable lists: `disabled_agents`, `disabled_tools`, `disabled_hooks`, `disabled_commands`, `disabled_mcps`, `disabled_skills`.
- **Council:** `council: { presets: { <name>: { <seat>: {model, variant?, prompt?} } }, default_preset }`.

README example (`~/.config/opencode/oh-my-opencode-slim.json`, generated by `install`):
```jsonc
{
  "$schema": "https://unpkg.com/oh-my-opencode-slim@latest/oh-my-opencode-slim.schema.json",
  "preset": "openai",
  "presets": {
    "openai": {
      "orchestrator": { "model": "openai/gpt-6.1-sol", "variant": "medium", "skills": ["*"] },
      "oracle":       { "model": "openai/gpt-6.1-sol", "variant": "high",   "skills": ["simplify"] },
      "explorer":     { "model": "openai/gpt-6-luna",   "variant": "low",    "skills": [] },
      "designer":     { "model": "openai/gpt-6-luna",   "variant": "medium", "skills": [] },
      "fixer":        { "model": "openai/gpt-6.1-sol",  "variant": "low",    "skills": [] }
    }
  }
}
```

## 3. UI for configuration
- **Yes, TUI-only:** `src/v2/preset-manager.ts` (`openPresetManagerV2`) — L1 preset list (Apply/Edit/Delete/Create), L2 agent arrangement (`extends`, add/remove agents), L3 "Pick model → variant → temperature → options JSON". The model list comes from `fetchModelOptions()` in `src/tui-preset.ts` (`api.client.config.providers()` / `client.model.list()`), value `"<provider.id>/<modelId>"`, variants from `Object.keys(model.variants)`. Apply offers **Current session** (stored in `ctx.storage`, RPC `oh-my-opencode-slim.session-preset.v1`) vs **Global default** (writes `preset` to config).
- Entry chain: root `tui.js` → `dist/tui2.js` → `src/v2/tui.ts` (gate `tui: true`) → `src/v2/tui-impl.ts`.
- No Web/Desktop settings panel; those get the text `/preset` output. README's primary path is still hand-editing JSON.

## 4. Prompt / definition mechanics
- Prompts are TypeScript constants: `src/agents/role-prompts.ts` (`EXPLORER_PROMPT`, `ORACLE_PROMPT`, `DESIGNER_PROMPT`, `FIXER_PROMPT`, `OBSERVER_PROMPT`), `orchestrator.ts`, `council.ts`; roles assembled in `role-definitions.ts` + `role-descriptions.ts`.
- `resolvePrompt(agent, inline, file, default, append)`: inline `prompt` > `oh-my-opencode-slim/<agent>.md` > built-in, then `<agent>_append.md` appended. No `{file:...}` include syntax or prompt translation found (UNVERIFIED absent). OpenCode-native `agent/<name>.md` replacement suppresses the Slim prompt.
- Runtime injection goes through `src/hooks/cache-safe-injection.ts` (`appendTaggedSyntheticPart`, `stripTaggedContent`); compaction strips tags. `AGENTS.md` mandates cache-safe, append-only injection.

`src/` layout (one line each): `plugin.ts` (`{id, setup}` → `v2/setup.ts`) · `v2/setup.ts` (174 KB adapter) · `v2/adapters.ts` (`bash`→`shell`, `task`→`subagent`) · `v2/types.ts` (V2 hook API) · `v2/session-presets.ts`, `session-preset-apply.ts`, `preset-rpc.ts`, `preset-command.ts`, `preset-manager.ts`, `runtime-profiles.ts`, `tui.ts`, `tui-impl.ts`, `event-adapter.ts`, `client-shim.ts`, `permissions.ts` · `config/schema.ts`, `loader.ts`, `presets.ts`, `model-id-schema.ts`, `constants.ts`, `council-schema.ts`, `runtime.ts`, `removed-keys.ts` · `agents/index.ts` (registry), `orchestrator.ts`, `role-*.ts`, `<role>.ts`, `council.ts`, `permissions.ts` · `hooks/*` (one dir per hook) · `tools/*` · `tui.ts`, `tui-preset.ts`, `tui-kill.ts`, `tui-state.ts` · `cli/index.ts`, `install.ts`, `doctor.ts`, `providers.ts`, `marketplace.ts`, `skills.ts`, `companion.ts` · `skills/<name>/SKILL.md`.

## 5. Model / provider vocabulary
- `ProviderModelIdSchema = /^[^/\s]+\/.+$/` (`src/config/model-id-schema.ts`): provider id has no slash/space; rest may.
- Ids seen: `openai/gpt-6.1-sol`, `openai/gpt-6-luna`, `opencode-go/minimax-m3`, `opencode-go/qwen3.8-max`, `anthropic/claude-sonnet-4-6`, `google/gemini-3-pro`, `openai/gpt-5.3-codex`.
- **No existence check** at load — only the regex. `doctor` validates schema and preset references, not models; invalid ids fail at the host at run time. TUI picker only lists what the host registry returns.
- Catalog: two generated presets (`GENERATED_PRESETS = ['openai','opencode-go']`) + doc-only presets (author's, $30, $40).

## 6. Package facts
`oh-my-opencode-slim` **3.0.9**, MIT, ESM, `packageManager: bun@1.3.14`, `engines.opencode ">=2.4.3"`; built with `bun build` (node target; `npx` works). Exports: `.`→`dist/index.js`, `./server`→`dist/server/index.js`, `./tui`→`dist/tui2.js`, `./marketplace-contract`; root `server.js`/`tui.js` are forwarders; bin `oh-my-opencode-slim`. Deps: `@opencode-ai/plugin` + `@opencode-ai/sdk` 1.18.32, `zod ^4.6.5`, `jsonc-parser`, `semver`, `lru-cache`, `turndown`, `@mozilla/readability`; optional `@ast-grep/cli`, `@opentui/core|solid` 0.7.0, `solid-js`, `jsdom`. Plugin ids `oh-my-opencode-slim`, `oh-my-opencode-slim:tui`.

## 7. Minimum viable core (my judgement)
**Must port:** config loader (JSONC, layered user/project merge, env vars) + zod schema; preset resolution (`extends`, precedence) and per-agent override merge; agent registry with `mode`, prompt, permission, `displayName`; orchestrator prompt + `orchestratorPrompt` routing; `model`/`variant`/`temperature`/`options` with array fallback chain and `inheritModelFrom`; `disabled_agents`; `install`/`doctor` CLI equivalents; the six role prompts.
**Optional extras:** TUI sidebar + preset manager, session-scoped preset binding, council + councillors, ACP agents, marketplace, multiplexer, companion, deepwork/reflect/interview skills, tool guards (loop/search-path/apply-patch), cache-monitor, chat-headers, update notice, evals.
