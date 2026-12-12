[assistant • read]
{"file_path":"C:\\Users\\79937\\AppData\\Local\\Temp\\dsh-b4.txt"}

[tool • read]
<acp tokens="13K" type="read" time="2026-12-09 16:49:04">m00254</acp>
<path>C:\Users\79937\AppData\Local\Temp\dsh-b4.txt</path>
<type>file</type>
<content>
1: [user]
2: <acp tokens="4.3K" type="text" time="2026-12-09 12:28:37">m00046</acp>
3: Background subagent dsh-runtime-research finished and will do no further work unless you send it more.Its closing message:# DSH plugin research report — for `dsh-opencode-slim`
4: 
5: **Sources**: dsh-doc references/templates (read in full), package `src/` code inside the installed ASAR (DSH `0.2.2-rc.5`). Paths below are relative to
6: `C:\Users\79937\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\` (abbreviated `<pkg>\src\...`).
7: **Limits**: live Client inspection (`Slots.listSubTree`) failed twice ("timed out after 10000ms"; browser guest quarantined), and this harness rejects every *parameterized* `cordis_inspect_query` (`input must be an object`). All slot/service facts below therefore come from the slot-contract/source files, which are the authoritative declarations; nothing live was verified in the browser.
8: 
9: ## 1. Agents / subagents in DSH
10: 
11: - **Agent** = `Agent { readonly id: SessionId }` (`dsh-agent\src\types.ts:16`) — a Session plus model, tools and prompt sections. Created via `CreateAgentOptions` (`dsh-agent\src\index.ts:66`): `{ sessionId, meta?: { cwd?, parentSession?, origin?: 'subagent', delegationDepth?, agentPreset? }, agentOptions?: AgentOptions, signal?, setup?: AgentSetup }`. `setup` composes the agent's scoped world (tools, prompt sections, `restrict()`, listeners) before `agent/created`.
12: - **AgentOptions** (`dsh-agent\src\runtime-types.ts:32-41`): `{ provider?: string; model?: string; reasoningEffort?: ReasoningEffortId | undefined; maxTokens?: number }` — *only* route/output fields. "Persona belongs to system-prompt sections"; tools are not in it.
13: - **Agent presets (compositions)**: `PresetDefinition` (`dsh-agent-preset-registry\src\definition.ts:5-10`) `{ id: string; name?; description?; order?: number; plugins: EntryOptions[] }` — an ordered list of Loader plugin rows (persona, instructions, tools, skills, `cordis:group` isolates). **No model/provider field exists at preset level.** Registry = `AgentPresetRegistry extends TypertRemoteService`, service key `agentPresets` (`dsh-agent-preset-registry\src\index.ts:54-68`): `register(definition): Promise<() => Promise<void>>` :97, `list()` :193, `resolve(id?)` :220, `mount(ctx, id?)` :297, `select(agent, agentPreset)` :365, `presetForSession(session)` :89, `readDocument(agentPreset)` :234. Event `'agent-preset/selected'(sessionId, agentPreset)` (emit); RemoteError codes `agent-preset/not-found|invalid|locked`. Shipped presets: `standard`, `cordis` (Creator), `ptc`, `minimal` (`dsh-web-app\presets\*.patch.yml`).
14: - **Bundle registers a preset** with the plugin `@deepseek-ai/dsh-agent-preset` (`dsh-agent-preset\src\index.ts`: `static inject = ['agentPresets']`, `Config = { id (required), name, description, order, plugins (required) }`); one patch row per preset (docs example `compositions.md:29-45`: row `id: preset-review`, `name: '@deepseek-ai/dsh-agent-preset'`, `config: { id: review, name, description, order: 10, plugins: [...] }`). Creator mode = the `cordis` preset, which authors such bundles (`dsh-client-ui-agent-preset\README.md:76`).
15: - **Named subagents**: two different notions.
16:   (a) *Run names* — `SubagentActivationSpec.name` (`dsh-subagent\src\types.ts:29-46`): a label for one spawned instance (lower-case/digits/hyphens ≤32, `lead` reserved, default `agent-N`); listed in `SubagentCatalogState` (`catalog.ts:57`). Not reusable definitions.
17:   (b) *Presets at spawn* — `dsh-tool-subagent` Config has `agentPreset` (default) and `allowedAgentPresets` (`dsh-tool-subagent\src\index.ts:99-100`); when set, the tool exposes an `agent_preset` enum parameter (:239-245) and requires the provider capability `SubagentCapabilities.agentPreset` (`preset-selection.ts:53`). The `subagent` tool in this profile has no `agent_preset` parameter, so the shipped composition does not enable it. **There is no registry that maps a name to a model**; per-child models come from `AgentOptions` (below).
18: - **How `subagent`/`subagent_fork` choose a model**: both are instances of `dsh-tool-subagent` (`standard.patch.yml` delegation group: `{ provider: spawn, toolName: subagent, modelSelection: true, modelDiscovery: true }` and `{ provider: fork, toolName: subagent_fork }`). Config :82-102: `provider` (required), `toolName`, `modelSelection`, `modelDiscovery`, `agentOptions { provider, model, reasoningEffort, maxTokens }`, `agentPreset`, `allowedAgentPresets`, `maxDepth`. Model params `provider`, `model`, `reasoning_effort` exist only when `modelSelection` is on (:246-258). Resolution `requestedAgentOptions(configured, request, enabled, policy, parentOptions)` (`model-selection.ts:100`): no request → the tool row's `agentOptions` ("child defaults"); provider+model must come together; the per-Session policy (`subagentModelSelectionPolicy`, projection maintained by `SubagentModelSelectionConfig`, `dsh-tool-subagent\src\model-selection-settings.ts:26-52`, default `enabled: false`, inherited from the parent session) restricts routes — undefined policy ⇒ only the parent route (`assertAllowedModelSelection` :136). Then `preflightChildLlmRoute` → `llm.resolveCallConfig`. Effort inherits the parent only when the route is unchanged.
19: - **Plugin influence points**: (1) multiple `tool-subagent` rows with different `id`/`toolName` and fixed `agentOptions` (design implication: one tool per specialised agent); (2) `SubagentProvider.agentRouteDefaults?: { provider; model }` (`dsh-subagent\src\types.ts:321-364`); (3) `ctx.on('agent/created', ({ agent }) => …)` — child agents have `meta.origin === 'subagent'`/`meta.agentPreset`, and `agent.model.select({ provider, model, reasoningEffort })` (`runtime-types.ts:54-71`) replaces the next step's selection; (4) `tools/pre-execute` waterfall can rewrite args (practices.md:209); (5) events `subagent/provider-added|provider-removed` (`index.ts:189, 350-353`). Child `AgentOptions` need `capabilities.agentOptions` (`SubagentStartRequest.agentOptions`, `types.ts:177`).
20: - `list_subagent_models` tool (`dsh-tool-subagent\src\list-models.ts`): reads the policy, then `llm.listProviders()`, `llm.listModels(provider)`, `llm.resolveModelInfo(provider, model)` → `reasoning.efforts[]`, `defaultEffort`.
21: 
22: ## 2. Host services for providers/models and model switching
23: 
24: - **`LlmRuntime extends TypertRemoteService`**, service key `llm` (`dsh-llm\src\index.ts:369-378`):
25:   `@Remote listProviders(): LlmProviderInfo[]` :497 · `@Remote listConfigurableProviders(): LlmConfigurableProvider[]` :569 · `discoverModels(settingsNs: string, request: LlmModelDiscoveryRequest, signal?): Promise<LlmDiscoveredModel[]>` :616 · `listModels(provider: string): Promise<LlmModelInfo[]>` :733 · `resolveModelInfo(provider, model, signal?): Promise<LlmResolvedModelInfo>` :775 · `resolveCallConfig(config: LlmCallConfig, signal?)` :913 · `registerAdapter(providers, adapter): AdapterRegistrationHandle` :416.
26:   Types (`dsh-llm\src\types.ts`): `LlmProviderInfo { id; name }` :230; `LlmModelInfo { provider; id; name; description?; inputModalities?; badge? }` :369; `LlmResolvedModelInfo extends LlmModelInfo { context?: { contextWindow }; defaultMaxTokens?; reasoning?: { efforts: { id; name; description? }[]; defaultEffort? } }` :414-465. Events (emit): `'llm/adapters-updated'()`, `'llm/models-updated'(provider)` :13-32.
27: - **Switch model**: per agent `agent.model.current()` / `agent.model.select(selection: ModelSelection)` (`ModelSelection { provider; model; reasoningEffort? }`, `dsh-agent\src\types.ts:79-86`; event `'model/selection'`). Session-level Remote (`ctx.remote.session`, `SessionController` namespace `'session'`, `dsh-api-session-controller\src\index.ts:135,179`): `@Remote('modelCatalog') modelCatalog(): Promise<ModelCatalog>` :343 and `@Remote('selectModel') selectModel(request: SessionSelectModelRequest)` :316 → `commands.ts:166-195`: `requireModel`, `llm.resolveCallConfig`, `agent.model.select`, `ctx.agentDefaultModel.saveSelection`; error `session/model-unavailable`. Default model owner `dsh-agent-default-model` (`ctx.agentDefaultModel`, Config `{ provider: Volatile<string>, model: Volatile<string>, reasoningEffort: Volatile<string|undefined> }`). At spawn: `SubagentStartRequest.agentOptions` (§1).
28: 
29: ## 3. Persistent plugin configuration
30: 
31: - **Plugin `Config`**: `static Config = z.object({...})` (schemastery), validated at activation; editing an ordinary field restarts the plugin; `.volatile()` fields update in place via `this.config.field.get()` (configuration.md:184). Self-persist after `apply` only through the config editor (configuration.md:5-12):
32:   ```js
33:   const entry = ctx.fiber.entry
34:   const editor = ctx.get('configEditor')
35:   if (entry === undefined || editor === undefined) throw new Error('Configuration cannot be saved in this profile')
36:   await editor.edit(entry, current => ({ ...current, field: value }))
37:   ```
38:   Never rewrite the profile's `cordis.patch.yml` directly. Live schema discovery = Host inspect provider `Config.listConfigs` (directory by `name`, entry → exact JSON Schema + `packageDir`); it is not a runtime service. Secrets: `ctx.credentials.modifyRecord()` records, not config.
39: - **User-editable settings documents**: `SettingsForms extends Service`, key `settings`, `inject = ['configEditor','profileContext']` (`dsh-settings\src\index.ts:223-231`): `describe(options?): SettingsDescriptor[]` :302, `update(ns, patch, expectedRevision?)` :348, `replace(ns, section, expectedRevision?)` :358, `mutate(ns, ops: SettingsPathOp[], expectedRevision?)` :368, `configure({ auto? }, owner?)` :266 — "Register the calling plugin instance's page policy without changing its Config. Automatic-page policy … `auto` defaults to true" ⇒ a generic auto-generated page exists per plugin Config. `SettingsConflictError(ns, expected, actual)` :45 = optimistic revision.
40: - **Client read/write channel**: `ctx.remote.settings.describe()`, `ctx.remote.settings.mutate(ns, ops, expectedRevision)`, `ctx.remote.settings.openSettingsDocument()`; typed forms `ctx.configForms.get<T>(ns): ConfigFormController<T>`, `configForms.whileServed(namespaces, register)`, `configForms.describe()`. Custom operations: implement once as a Host method on a `TypertRemoteService` (`@Remote`), call it as `ctx.remote.<ns>.<method>()`, expose the same to the agent as a tool (user-actions.md:7-9); invalidate on `settings/document-updated`, `llm/adapters-updated` (`dsh-client-ui-settings-subagent\src\client\index.ts`).
41: - Other storage: `dsh-storage` (`ctx.storage` hub) and `dsh-storage-domain` (`ctx.storage.domain`: schema-validated, event-emitting KV domains) (packages.md:693-694). Do not append custom Session event types (practices.md:214).
42: 
43: ## 4. UI extension points (from slot contracts)
44: 
45: Slot map: `dsh-client-ui-settings\src\client\contract\slots.ts`. Registration: `ctx.slots.register({ name, id, order, label, locale, inject, children? }, Component)` → disposer; wrap in `ctx.slots.inject(key, () => register)` (`dsh-client-ui-renderer\src\client\registry.ts`, service `slots`, :84-100, :209). Component props = `PropsRuntime<slot> & PropsLocale<NS> & PropsRenderSlots<child> & InjectFace<…>`.
46: 
47: | Candidate | Slot id (contract line) | Options / props | User sees |
48: |---|---|---|---|
49: | Own settings page | `'settings.section'` list, scope root (:57) | `id` (nav key), `order`, `label`; owner props `{ close }` | New entry in Settings nav; icon via `'settings.section.icon'` (:65, registration `id` = section id, props `{ size, active }`) |
50: | Tab inside Plugins section | `'settings.plugins.tab'` list (:74) | `id`, `order`, `label` (`all` inventory uses order 10) | A tab beside "All plugins" |
51: | Card on a plugin's row | `'plugins.item'` (plugin-manager) | `id`, `order`, `label`, `locale`, `inject` | Inline card under the plugin, like `SubagentCard` |
52: 
53: Other relevant ids: `settings.general.item` (:100, `id`/`order`, no props), `settings.action` (:39), `settings.onboarding` (:85), `plugins.detail.section`, `plugins.bundle.config`, `plugins.row.config`, `plugins.add.actions`, `plugins.tab`, `main` (full page, used by `PluginManagerPage`), `sidebar.panellist` + `sidebar.panel.icon` (left sidebar entry), `shell.overlay`. Session-scoped dock = `'sidebar.right.pane.tab'` (keyed, scope `session`) and `'sidebar.right.pane.tab.title'` (`dsh-client-ui-sidebar-right\src\client\contract\slots.ts:59-73`). **No `session.panel.*` slot exists** in this build (searched all 70 `dsh-client*` packages); the `render_ui panel:true` dock is a dsh-ui channel, not a plugin slot.
54: 
55: Exact patterns (shipped): section — `dsh-client-ui-settings-plugins\src\client\index.ts:76-84` `ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'plugins', order: 15, label: () => t('nav'), locale: NS, inject: sectionInjected, children: { 'settings.plugins.tab': { kind: 'list', scope: 'root' } } }, PluginsSettingsSection))`; tab — `dsh-client-ui-settings-plugin-inventory\src\client\index.ts:56-63` (`id: 'all', order: 10`). `export const inject = ['slots', 'locale', 'remote', …]`, `apply(ctx)`.
56: 
57: - **Locale**: `ctx.locale.register(ns, { zh, en, ja, … })` (returns disposer, put in `ctx.effect`), `const t = ctx.locale.bind(ns)`, `ctx.locale.getSnapshot()/subscribe(fn)/resolveText(text)/setLocale(id)`, event `'locale/change'(snapshot)` (`dsh-client-locale\src\client\index.ts:97, 228-239, 404, 460`); `locale: NS` on a registration synthesizes the `t` prop.
58: - **React**: bare specifiers resolved by the browser module table — observed imports in shipped `lib/client.js`: `react`, `react/jsx-runtime`, `react-dom`, `react-dom/client`, `@deepseek-ai/cordis`, `@deepseek-ai/dsh-client-store`, `@deepseek-ai/dsh-client-ui-slots`, `@deepseek-ai/dsh-client-ui-primitives` (docs: do not `require('@deepseek-ai/dsh-client-ui-primitives')`; copy its `src/*.tsx` instead).
59: - **`dsh.client`** (`dsh-client-modules\src\client\manifest.ts:179-188`): `{ platform: 'web' (required string), inject?: string[] (packages activated first), immediately?: boolean, external?: string[] (non-baseline module requests) }`; package `exports["./client"] = "./lib/client.js"`, plus `"./locale/*.json"`.
60: 
61: ## 5. Manifest + patch essentials (host-plugin.md:11-27, 117-140)
62: 
63: ```json
64: { "name": "@local/my-plugin", "version": "1.0.0", "private": true, "type": "module",
65:   "exports": { ".": "./index.js", "./client": "./lib/client.js", "./locale/*.json": "./locale/*.json", "./icon": "./icon.svg" },
66:   "files": ["index.js", "lib/client.js", "cordis.patch.yml", "locale/*.json", "docs", "icon.svg"],
67:   "dsh": { "bundle": { "patch": "./cordis.patch.yml" }, "client": { "platform": "web", "inject": [...] } } }
68: ```
69: Patch = list of operations; row format `- insert: [ { id, name, config } ]`. Title/description come from `locale/en.json` `meta.title` / `meta.description` (sentence case), optional `meta.detail: "docs/DETAIL.md"` (locale-specific `DETAIL.zh.md`), icon ≤256 KiB inside the package. Install: `plugin_manager action: install_bundle, target: <absolute bundle dir>`. Package names: docs only show scoped `@local/<name>`; no `dsh-` prefix rule found — UNVERIFIED whether one is enforced.
70: 
71: ## 6. Agent modes and tools
72: 
73: - "Standard" and "Creator" are **agent modes (presets), not installation layouts" (locate-docs.md:7). Creator = the `cordis` preset; it starts a task that authors a preset bundle (`dsh-client-ui-agent-preset\README.md:28-38, 50`). Settings shows built-in and custom card groups; "Web creates and edits no preset" (:76). With Coding Tools off only Standard/Creator/custom are offered (:30).
74: - **Per-preset tools** = whichever `dsh-tool-*` rows the preset composes (`standard.patch.yml`: bash/pwsh via `disabled: !!js process.platform …`, fs, fs-search, jobs, schedule, skill, goal, ask-user, todo, web, present, office, plugin-manager) plus `plan-mode` inside an isolated `cordis:group` (`isolate: { planMode: true }`). Skills via `@deepseek-ai/dsh-skill-filesystem` (`customSkillDirs`), persona via `@deepseek-ai/dsh-persona` `prefix`, instructions via `dsh-agent-instructions` (`maxBytes: 65536`).
75: - **"Tool policy"** is not a single API; it is the ladder in practices.md:210: `ctx.tools.restrict(ctx)` (hide tools, schema-aligned) → `ctx.tools.guard()` (synchronous monotonic deny, after the `tools/pre-execute` waterfall) → `tools/pre-execute` waterfall (allow/deny/`ask`) → `tools/post-execute` (transform result). Related packages: `dsh-permission-presets` (sandbox mode + approval policy), `dsh-sandbox-policy`, `dsh-tool-call-timeout-policy`.
76: 
77: ## 7. i18n
78: 
79: - Bundle locale files: `locale/<lang>.json` with `meta.title`, `meta.description`, `meta.detail` (host-plugin.md:33-47), exported via `"./locale/*.json"` and listed in `files`.
80: - Client panel strings: own namespace, e.g. `export const NS = 'settings.subagent'`; `ctx.effect(() => ctx.locale.register(NS, { zh, en, … }))`; `const t = ctx.locale.bind(NS)`; JSX `t('key')`; `locale: NS` in `ctx.slots.register` so the renderer injects `t`; re-register on locale change by subscribing to `ctx.locale` / `ctx.slots.getVersion(...)` (pattern in `dsh-client-ui-settings-plugins\src\client\index.ts`). Host-side user text goes through `ctx.locale` dictionaries too (UNVERIFIED for Host half beyond the client API above).
81: 
82: [user]
83: <acp tokens="65" type="text" time="2026-12-09 12:28:37">m00047</acp>
84: Time sampled while preparing turn 3, step 1: 2026-12-09T12:28:37+08:00[Asia/Shanghai]
85: Browser time zone for this request: unavailable. Ask the user to clarify otherwise-unqualified dates and times.
86: Elapsed since the preceding model-visible message: 17m 28s.
87: 
88: [assistant]
89: Now both research subagents have returned. The user hasn't answered Round 1 yet. I now have the DSH runtime facts, which unlock the next set of questions: UI surface and delegation wiring.
90: 
91: Important facts from subagent B:
92: 1. Agent presets (compositions) have no model field. Presets at spawn exist via `dsh-tool-subagent` Config `agentPreset` / `allowedAgentPresets`, but not enabled in this profile.
93: 2. **No registry maps a name to a model.** Per-child models come from `AgentOptions`.
94: 3. Plugin influence points for per-child models:
95:    - (1) multiple `dsh-tool-subagent` rows with different `id`/`toolName` and fixed `agentOptions` → one tool per specialized agent (e.g., `slim_explorer`, `slim_oracle`). But `agentOptions` are static in the row config; the settings UI would need to rewrite those rows' config... via the config editor `editor.edit(entry, ...)`? Each row is a Loader entry; `ctx.fiber.entry` is the plugin's own entry. Editing other rows... hmm, the config editor edits by entry — it takes `entry` (an entry id?), "editor.edit(entry, current => ({...current, field: value}))" where entry = ctx.fiber.entry. So possibly any entry can be edited if you know its id? Unclear. Risky.
96:    - (2) `SubagentProvider.agentRouteDefaults` — provider-level default route.
97:    - (3) `ctx.on('agent/created', ({agent}) => …)` — child agents have `meta.origin === 'subagent'`, `meta.agentPreset`; `agent.model.select({provider, model, reasoningEffort})` replaces the next step's selection. But how to identify which specialist a child is? By run name (`SubagentActivationSpec.name`), e.g. `explorer`. The subagent tool's `name` param: "Optional short name for the subagent, unique among the subagents you create, lower-case letters, digits and hyphens". The lead would pass `name: "explorer"`. But name collisions: names must be unique among subagents in the tree (e.g., "reviewer/checker" paths) — so a second spawn of explorer would need `explorer-2`. Fragile: matching by name prefix is hacky.
98:    - (4) `tools/pre-execute` waterfall can rewrite args: intercept the `subagent` tool call when args carry a specialist marker and inject `provider/model/reasoning_effort` — but the per-Session policy `subagentModelSelectionPolicy` (default `enabled: false`) restricts routes; "undefined policy ⇒ only the parent route (assertAllowedModelSelection)". So model selection for subagents is disabled by default in the session policy! The settings page "Subagent delegation" has "the models agents may choose for subagents". So with the stock `subagent` tool, overriding provider/model requires the policy to allow. Hmm. That's a potential blocker: if the session's subagent model selection policy is disabled (default), then a `tools/pre-execute` rewrite of model args would be rejected by `assertAllowedModelSelection`? Order of operations: the waterfall rewrite happens in pre-execute, then the tool executes `requestedAgentOptions(configured, request, enabled, policy, parentOptions)` which checks the policy. If policy is undefined → only parent route allowed → rewritten model → error. Unless the plugin also maintains the policy (it's a projection maintained by `SubagentModelSelectionConfig`).
99: 
100:    Alternative approach that avoids the policy: register our own subagent *provider* + our own tool rows. I.e., the plugin registers a `SubagentProvider` (named-provider registry `ctx.subagents`) with `agentRouteDefaults`, and registers its own tool(s) that call the spawn backend directly with `agentOptions`... Or simpler: the plugin's own tool calls `ctx.subagents` seam to start a child on the existing `spawn`/`fork` backend but with its own `agentOptions` and `setup` — bypassing `dsh-tool-subagent`'s policy check. Need to understand the `ctx.subagents` API: `SubagentActivationSpec`, `SubagentStartRequest` (has `agentOptions`, requires `capabilities.agentOptions`).
101: 
102:    Hmm. This is getting deep. The precise wiring is a technical decision I need to make after a closer look at the source (`dsh-subagent` and `dsh-tool-subagent`). This is "my job" (facts), not the user's. But the user-facing decision that follows from it: **how specialists are invoked by the lead** — via dedicated tools (one per specialist: e.g., `slim_explorer`, `slim_oracle`, …, or one tool `slim_delegate` with an `agent` enum) vs. via the stock `subagent` tool with a `name` convention. And whether the plugin must touch the "Subagent delegation" policy (models agents may choose for subagents).
103: 
104:    Let me think about which design is best:
105: 
106:    **Design A — dedicated tool `slim_delegate({ agent, task, cwd? })`** (one tool; enum of enabled specialists; schema carries each agent's description → good routing). The plugin implements it as a tool that starts a child via the subagent seam (`ctx.subagents`), with a `setup` composing: read-only restriction (for read-only specialists), a persona/system-prompt section (specialist prompt), and `agent.model.select(route)` from the configured assignment. The result is returned as the tool result (and the child appears in the agent tree as a continuable descendant). It reuses the shipped spawn backend (`spawn-in-process`) and its capabilities. Need to check the `ctx.subagents` API to see whether a plugin can start a child with custom `agentOptions` + `setup` without going through `dsh-tool-subagent`'s policy: `SubagentStartRequest.agentOptions` exists; `SubagentCapabilities.agentOptions` is a backend capability. The policy `subagentModelSelectionPolicy` is enforced inside `dsh-tool-subagent`'s model-selection (the tool), not in the seam, I think ("the per-Session policy restricts routes" is in `model-selection.ts` of dsh-tool-subagent). So our own tool that talks to the seam directly isn't bound by that policy... but is bypassing the user's "models agents may choose for subagents" policy legit? That policy governs what the *model* may choose ad hoc. In our design, the *user* explicitly assigns models per specialist in the settings panel — that's the user's choice, so it's legitimate that user-configured assignments are honored regardless of the ad-hoc selection policy. However, we must be careful not to create a loophole: the `slim_delegate` tool's `agent` param only selects among user-configured specialists; the model can't pick arbitrary routes. Good — that's a clean security story: "routes come from user config only".
107: 
108:    **Design B — stock `subagent` tool + name convention + `agent/created` hook**: fragile (name uniqueness, name collisions with other plugins' children, the model may omit or misspell names), and interacts with the policy. Rejected.
109: 
110:    **Design C — multiple `dsh-tool-subagent` rows with fixed `agentOptions`** (one tool per specialist, e.g., `explorer`, `oracle`): uses the stock tool implementation fully (supports background tasks, continuation, list_agents, etc.). But `agentOptions` are static row config → to make them user-configurable through the settings panel, the plugin would need to rewrite those rows' config at runtime (config editor on foreign entries) → plugin restarts → heavy; and read-only restriction/persona per specialist would need an `agent/created` hook keyed by... the tool name? Child `meta` doesn't carry the tool name. Hmm: `SubagentActivationSpec` might carry the provider name → each specialist gets its own named provider registration (e.g., provider `slim-explorer`) → then the rows use `provider: slim-explorer`. And the provider's `agentRouteDefaults: { provider, model }` gives the model! "SubagentProvider.agentRouteDefaults?: { provider; model }" — a provider-level default route. So Design C': the plugin registers N subagent *providers* (named `slim-explorer`, `slim-oracle`, …), each with `agentRouteDefaults` computed from config (dynamic getter?), and the patch inserts N `dsh-tool-subagent` rows: `{ id: slim-explorer-tool, name: '@deepseek-ai/dsh-tool-subagent', config: { provider: slim-explorer, toolName: explorer, modelSelection: false } }`. The stock tool then spawns through the provider; the provider wraps the `spawn` backend and applies `setup` (restrict tools, prompt section). When the user changes a model in the panel, the plugin updates its provider's `agentRouteDefaults` in place (if the provider object is consulted at spawn time) — no restart of tool rows. That's elegant if `agentRouteDefaults` is read at each spawn. Need to verify in source (`dsh-subagent\src\types.ts:321-364`).
111: 
112:    With C', the lead sees N tools (explorer, oracle, designer, fixer, observer), each a full-featured subagent tool (description can be customized per row? Config has no description field... the stock tool's description is generic: "Delegate a self-contained task to a subagent"; with toolName `explorer` the model wouldn't know it's read-only recon unless the tool description says so. Hmm, is there a `description` config in dsh-tool-subagent? Subagent B listed Config: `provider`, `toolName`, `modelSelection`, `modelDiscovery`, `agentOptions`, `agentPreset`, `allowedAgentPresets`, `maxDepth`. No description. But the system-prompt routing section can describe each tool.)
113: 
114:    Versus Design A: a single tool with an `agent` enum and rich per-agent descriptions in the schema — but then I must reimplement the tool's behaviors (background job, result returning, child registration in the tree, continuation messaging). If I call the same seam (`ctx.subagents.start(...)`) the child is registered in the tree and continuable via send_message regardless of which tool started it. The tool result = child's final answer. This is a moderate amount of code but all on public seams... risk: the seam's API details (`SubagentStartRequest`, capabilities, events) are complex.
115: 
116:    Hmm. What about Design D — a hybrid: register N providers (as C') but only ONE stock tool row can't target different providers... no.
117: 
118:    What about Design E — stock `subagent` tool (existing row, `modelSelection: true` in standard preset) + `tools/pre-execute` waterfall rewrite when args include a specialist hint? There's no specialist param in the stock tool. Could use `name` param (e.g., `name: "explorer"`). As discussed, fragile + policy-gated.
119: 
120:    I need to look at the actual source to decide between A and C'. That's fact-finding → my job, can be done by another subagent or by me directly. The decision that belongs to the user: the *user-visible shape of delegation*: (i) one tool per specialist (`explorer`, `oracle`, `designer`, `fixer`, `observer`) vs. (ii) one `slim_delegate` tool with an agent picker; (iii) piggyback on stock `subagent`. The user likely doesn't care much; recommend whichever is feasible/robust. Per the grilling method: decisions belong to the user, facts to me. I'd present the trade-off at a user-visible level: "主代理看到的委派入口" — N 个专职工具 vs 一个统一工具. And the technical feasibility is a prerequisite → need facts first. I can dispatch a focused subagent now to read `dsh-subagent` and `dsh-tool-subagent` source and answer the feasibility questions, while I ask the user the other unlocked questions (UI surface etc.).
121: 
122:    Let me now also consider the policy issue: with the stock tool + `modelSelection: true` (standard preset has it on) and the session policy default `enabled: false` — "the models agents may choose for subagents" is a setting the user controls in Settings → Plugins → Subagent delegation. For Design C' with `modelSelection: false` and `agentRouteDefaults` from the provider: does the stock tool apply provider route defaults without the policy? `requestedAgentOptions(configured, request, enabled, policy, parentOptions)`: "no request → the tool row's agentOptions ('child defaults')" — the row's `agentOptions` config; where do provider `agentRouteDefaults` come in? Probably in the spawn backend or the seam: when no explicit route, the provider may supply defaults. And the policy check `assertAllowedModelSelection` — is it applied to defaults as well? If the policy restricts to the parent route, then even provider defaults would be rejected unless they're "not a selection". I need to read the code. → subagent task.
123: 
124:    So the next fact-finding mission (subagent C): read `dsh-subagent/src/*` and `dsh-tool-subagent/src/*` to determine:
125:    1. How to register a `SubagentProvider` (`ctx.subagents.registerProvider`?), the `SubagentProvider` interface (start? capabilities?), how `agentRouteDefaults` is consumed and when it is read (each spawn or at registration).
126:    2. Where the per-session `subagentModelSelectionPolicy` is enforced and whether provider defaults/`agentOptions` pass through it; what happens when the policy is disabled/undefined.
127:    3. Whether a plugin can start a child directly through the seam with custom `agentOptions` + `setup` (persona/restrict) — the exact call; how the stock tool does it (`dsh-tool-subagent/src/index.ts` execute path), and what extras the stock tool provides (job integration, timeouts, result formatting, catalog).
128:    4. How the child agent's identity appears in the tree (name), and how to attach per-child setup (read-only restrict + prompt section): via the provider's start path or via `agent/created` with `meta` (does `meta` include provider name / activation name?).
129:    5. Whether `tools/pre-execute` could rewrite args for the stock subagent tool under the default policy.
130:    6. The shipped settings page for subagent (`dsh-client-ui-settings-subagent`): how it's registered (exact code pattern for a settings page: slot `settings.section` with id/order/label; and the alternative `settings.plugins.tab`), and how it reads/writes config through `ctx.remote.settings` / `configForms`; and the Host side: how its Config is declared and whether a plugin can use `SettingsForms.configure` / `configForms.whileServed` to make its Config editable by a custom page. I.e., the minimal end-to-end pattern for "custom settings page ↔ plugin Config persisted via config editor, volatile fields, no restart".
131: 
132:    That last one matters: "Editing an ordinary field restarts the plugin so apply rebuilds its state; a field declared .volatile() updates in place and is read with config.field.get()". So preset data (model assignments) should be `.volatile()` fields so saving in the panel doesn't restart the plugin. But the tool rows' config (static `agentOptions`) wouldn't update without restart → hence provider `agentRouteDefaults` read dynamically, or Design A.
133: 
134:    Also for the UI: the client needs the model catalog: `ctx.remote.session.modelCatalog()` is session-level; is there a Host Remote for the global model catalog (settings models page uses something: `dsh-client-ui-settings-models` — "Models settings ... over existing settings and credential joins"; and `llm.listProviders()` is `@Remote` on LlmRuntime → callable from the client as `ctx.remote.llm.listProviders()`? Typert Remote services are exposed under `ctx.remote.<serviceKey>`; `llm` is a TypertRemoteService with `@Remote` methods → `ctx.remote.llm.listProviders()`, `ctx.remote.llm.listModels(provider)`, `ctx.remote.llm.resolveModelInfo(provider, model)`. `list_subagent_models` reads these. Whether the Remote access policy allows client peers to call them — `dsh-api-remote-access`: "Method-level Remote access control for non-owner Peers". The Web client is probably the owner peer. Probably OK. → verify in subagent C.
135: 
136:    OK so there's a second fact-finding round needed. Per the grilling skill: dispatch a sub-agent; don't block; ask the rest of the frontier now.
137: 
138: **What can I ask the user now (frontier with settled prerequisites)?**
139: 
140: From the UI facts (slot map), the UI-surface question is now askable:
141: - Option 1: Own Settings section (`settings.section`, new entry in Settings nav: "智能体模型" / "Opencode Slim") — like "Plugins"/"General".
142: - Option 2: A tab inside Settings → Plugins (`settings.plugins.tab`), like "All plugins"/"Subagent delegation"/"Agent loop" pages. These are feature-owned tabs: "Settings page of Subagent delegation on the dsh web client's Plugins page". That is the established home for plugin settings pages! Recommend Option 2: a tab "Opencode Slim" in 设置 → 插件, next to "子代理委派" etc. Hmm, wait. Let me think about which is better for the user. The user asked: "需要ui界面的设置面板实现不同智能体模型的设置". A settings page is natural. Option 2 is the convention for plugin settings pages in this build ("Settings page of the agent loop on the dsh web client's Plugins page", "Settings page of Subagent delegation on the dsh web client's Plugins page"). Recommend Option 2, with (later, optional) a card under the plugin row (`plugins.item`) as a shortcut. Keep v1 to one surface.
143: 
144: - Option 3: left sidebar page (`sidebar.panellist`), Option 4: right-sidebar session panel (`sidebar.right.pane.tab`, session-scoped) — would suit per-session binding (v2).
145: 
146: So Q15: 面板位置 — 设置 → 插件 → 新标签页"Opencode Slim 智能体"(recommend) vs 独立设置分区 vs 侧栏.
147: 
148: Next: delegation entry shape (user-visible): 
149: - Q16: 委派入口 — "每个智能体一个专用工具（explorer / oracle / designer / fixer / observer）" vs "一个统一的 `slim_delegate` 工具 + agent 枚举" vs "沿用原生 subagent 工具 + 命名约定". My recommendation depends on feasibility research (pending). Hmm. Is this a decision whose prerequisite is unsettled? Yes — feasibility. So defer Q16 to the next round, after subagent C. But I could ask the preference question now with the caveat... The skill says: "Only questions downstream of it need to wait." The entry shape is downstream of feasibility. Wait for it. But I can ask about user-facing *aspects* that don't depend on feasibility: e.g., "specialist children should appear in the agent tree as continuable descendants, like normal subagents (lead can message them later)" — that's a behavior that follows from using the seam; fine either way.
150: 
151: Other unlocked questions:
152: 
153: - Q17: 与"子代理委派"设置页的关系: DSH already has Settings → Plugins → "Subagent delegation" page with "the models agents may choose for subagents". Should the slim panel be *merged into* that page (as a card) or be its own page? That's the same as Q15 (option: a tab vs. a card in the existing subagent page). There's no slot for adding a card into the subagent settings page presumably (feature-owned tab). So own tab. Fine — fold into Q15.
154: 
155: - Q18: 模型清单来源: dropdown lists DSH model catalog (configured providers → models → reasoning efforts). If a configured model disappears (provider removed), the panel shows it as "不可用" but keeps the value. That's a sensible default; state as assumption rather than ask. Hmm, "nothing silently assumed" — the skill wants every branch visited. I can state it as a question with recommendation: "已配置但当前不可用的模型：保留配置并标红提示，而不是自动清空？" Recommend yes. Minor but real.
156: 
157: - Q19: 路由说明的注入方式: a system-prompt section (ctx.systemPrompt.section()) listing enabled specialists + when to use → adds tokens to every session in the profile. When all specialists are disabled or no model configured... should the routing section still be injected? If the plugin is enabled, specialists exist regardless of model (inherit). Ask: "插件启用时，所有会话的系统提示都会多一段路由说明（约 200–300 token）；停用全部智能体时是否自动撤掉这段说明和委派工具？" Recommend yes. Hmm, that's a design detail I can decide; but it's user-visible (token cost in every session). I'd include as a brief question.
158: 
159: - Q20: 观察者 observer: vision; default disabled — already in Q13.
160: 
161: - Q21: Preset import/export: slim has JSON config with `$schema`. Should the panel support importing/exporting the config as JSON (e.g., copy from the reference project's `oh-my-opencode-slim.json`)? Recommend: v1 no import; maybe export later. Hmm — "参照…功能": config file is the reference's primary path. In DSH, config lives in plugin Config (YAML patch) editable via panel. An import function mapping `presets.<name>.<agent>.model`/`variant` → ours would be a nice-to-have. Ask? It's scope creep; I'd mention as backlog in Q1... Let me ask it explicitly as a small question: "是否需要从 slim 的 JSON 配置文件导入预设？" Recommend: 不做 (v1).
162: 
163:   Actually, let me limit the number of questions; the user has 15 already. The grilling method wants all frontier questions asked in a round, though. But "frontier" = decisions with settled prerequisites. I should include all meaningful ones, but can bundle small ones.
164: 
165: Let me also reconsider Q11 (presets) given DSH's Config mechanism: presets as a volatile config field (JSON object) → editing in place. OK feasible: `editor.edit(entry, current => ({...current, presets: next, activePreset: id}))` with `.volatile()` fields → updates in place without restart. 
166: 
167: Then also the question on **config storage**: plugin Config (profile patch, via config editor) vs storage domain (`ctx.storage.domain`). Recommend plugin Config with volatile fields — consistent with DSH's "Put tunable values in the plugin's Config so users change them in cordis.patch.yml; the user's patch layer survives upgrades". That's a technical choice → mine. But one user-visible consequence: the config is stored in the profile's `cordis.patch.yml` (YAML) — user can hand-edit. Good. I'll state it as a decision in the summary later, not a question.
168: 
169: Also **Q22: 面板的交互形态** — table: rows = agents, columns = enabled / model / reasoning effort; top bar = preset selector + 新建/重命名/删除. Ask the user to confirm the layout (recommend a table + preset selector). This is UI design; user-facing → ask. Also the `plugins.item` card shortcut (optional) — skip.
170: 
171: Now, regarding the wiring facts, let me dispatch subagent C now with precise questions. I need to write a careful prompt. Let me define the questions:
172: 
173: **Feasibility questions for subagent C (DSH subagent seam & tool):**
174: 
175: Source dirs (inside ASAR, readable with the `read` tool by full path):
176: - `...\node_modules\@deepseek-ai\dsh-subagent\` (README.md, src/*.ts)
177: - `...\node_modules\@deepseek-ai\dsh-tool-subagent\` (README.md, src/*.ts)
178: - `...\node_modules\@deepseek-ai\dsh-subagent-spawn-in-process\`, `dsh-subagent-fork-in-process\`
179: - `...\node_modules\@deepseek-ai\dsh-agent\src\index.ts`, `runtime-types.ts`, `types.ts`
180: - `...\node_modules\@deepseek-ai\dsh-client-ui-settings-subagent\` (README, src/client/index.ts and its Host half) — the closest shipped analog of the panel (settings page for subagent models).
181: - `...\node_modules\@deepseek-ai\dsh-settings\` (README, src/index.ts) — SettingsForms/config forms.
182: - `...\node_modules\@deepseek-ai\dsh-tool-subagent-control` (child discovery/messaging).
183: - `...\node_modules\@deepseek-ai\dsh-tools` README — `ctx.tools.restrict`, guard, tool registration API (`ctx.tools.register`?).
184: 
185: Since `read` can read ASAR paths but `glob`/`grep` can't list inside ASAR... The subagent B managed: "package `src/` code inside the installed ASAR" — it read files by path. For directory listing inside ASAR, use the Electron runtime with ELECTRON_RUN_AS_NODE (per locate-docs.md). Subagent B apparently found file names somehow (maybe via package.json `files` or by trying known names, or by the pwsh approach). I'll mention both options in the prompt: use `read` by full path; to list a directory inside ASAR, use the PowerShell snippet from locate-docs.md with `$env:DSH_NODE_EXECUTABLE` + `ELECTRON_RUN_AS_NODE=1` running `fs.readdirSync`.
186: 
187: Hmm, the memory notes say: "DSH 沙箱…受限模式 pwsh 命令无法启动" for the BaiduSyncdisk workspace in restricted mode; but now the policy is danger-full-access, so pwsh works (earlier sessions ran commands). OK.
188: 
189: Questions:
190: 1. `ctx.subagents` seam API: how does a Host plugin register a subagent provider? (method name, the `SubagentProvider` interface: fields/methods such as `start`, `capabilities`, `agentRouteDefaults`, `describe`?), how to unregister, events. When is `agentRouteDefaults` read — at each start or at registration (static object vs getter)? Is it merged into `SubagentStartRequest.agentOptions`? Where in the code?
191: 2. In `dsh-tool-subagent`: the full Config schema (all fields incl. description-like fields), how the tool description text is produced and whether a row can customize the tool description; the execute path (what it does beyond starting the child: job integration, timeouts, waiting, result formatting, name assignment, catalog, continuation); where `subagentModelSelectionPolicy` is enforced (`assertAllowedModelSelection`) and exactly which routes are checked — do the row's `agentOptions` ("child defaults") and provider `agentRouteDefaults` pass through the policy check? What happens under default settings (policy undefined/disabled) for (a) a row with fixed `agentOptions` and `modelSelection: false`, (b) provider `agentRouteDefaults`?
192: 3. Direct seam use: can a plugin tool start a child itself via `ctx.subagents` (method signature for starting: e.g., `ctx.subagents.start(request)`/`activate(spec)`), passing `agentOptions` and a `setup` that restricts tools and adds a system-prompt section for the child? What capabilities must the backend declare (`capabilities.agentOptions`, `setup`?)? Which backends are mounted in the shipped `standard` preset (`spawn` = spawn-in-process, `fork` = fork-in-process)? Show the minimal code path the stock tool uses to start a child and obtain its final result (await which event/promise).
193: 4. Child identity & per-child customization: in `agent/created`, what does `meta` contain for a child (origin, parentSession, delegationDepth, agentPreset, name?), and is there a way to tag a child so a listener can identify it (e.g., provider name or activation spec)? How does `agent.model.select()` behave for a child's first step (is it applied before the first LLM request)? How to add read-only restriction: exact `ctx.tools.restrict(ctx)` signature / usage for an agent's context, and how to add a system-prompt section on the child's context (`ctx.systemPrompt.section(...)` signature) — cite file:line.
194: 5. The shipped analog UI: `dsh-client-ui-settings-subagent` — full pattern: package.json (`dsh.client`), `cordis.patch.yml` rows (which plugin rows: a Host plugin + client), the client registration code (slot ids, how the page gets `t`, how it reads model catalog — which Remote calls: `ctx.remote.llm.listProviders()`? `ctx.remote.settings.describe()`?), how it persists (which Host Remote / settings namespace), and its Host half (how the Host plugin exposes methods; TypertRemoteService pattern: `static remoteNs`? decorators `@Remote`?). Also how its Config relates to `ctx.settings.configure` / auto page policy. Provide a minimal skeleton (Host plugin class + client.js) that a new plugin can copy to get: (a) a settings tab with two dropdowns, (b) reading providers/models, (c) saving into its own plugin Config via the config editor as volatile fields with no restart.
195: 6. Model catalog from the client: can a client plugin call `ctx.remote.llm.listProviders()` / `listModels(provider)` / `resolveModelInfo(provider, model)` directly (are these methods exposed to the Web peer under the Remote access policy), or must the plugin expose its own Host Remote that wraps `ctx.llm`? What does `list_subagent_models` do on the Host — cite code.
196: 7. Package naming: any constraint on bundle package names (must they be scoped? can a package be named `dsh-opencode-slim` unscoped)? Check `dsh-plugin-manager` source for name validation rules. Also: does `install_bundle` with a local directory require the dir to be outside `$DSH_HOME`? And does a client plugin need `"./client"` export under `dsh.client.platform: "web"` plus `inject` list; what packages must be in `inject` (e.g., `@deepseek-ai/dsh-client-ui-settings`, `dsh-client-ui-settings-plugins`)?
197: 
198: That's a big but well-defined job. Let me write the prompt concisely but completely. I'll ask for under ~2200 words.
199: 
200: Meanwhile, the user hasn't answered. In this turn, I should (1) dispatch subagent C, (2) post the newly unlocked questions (Round 1 续 / Round 2) to the user: UI surface, panel layout, unavailable-model handling, routing prompt injection & auto-withdraw, import from slim JSON.
201: 
202: Wait — should I post more questions before the user has answered the first 16? The user is probably still reading. Posting a third message adds more. But the method says to ask the whole frontier. And the user may prefer answering all at once. I'll post a compact "第 2 轮（调研②已返回）" with 4–5 questions. And note the delegation-entry question comes after the wiring feasibility check (调研③).
203: 
204: Let me think about Q-content for this round more concretely, with recommendations grounded in facts:
205: 
206: **Q15 - 面板位置**: Options:
207:  (a) 设置 → 插件 页面里的一个新标签页（与"子代理委派""Agent loop""Shell"等内置插件设置页并列）— slot `settings.plugins.tab`.
208:  (b) 设置 里独立分区（与"通用""插件"并列的左侧导航项）— slot `settings.section`.
209:  (c) 左侧边栏独立页面 / 右侧会话面板.
210:  Recommend (a): follows the host convention for plugin settings pages, consistent look, least surprise; also keeps the "one application" principle. If later the plugin grows (session binding), add a right-sidebar session panel.
211: 
212: **Q16 - 面板布局**: 顶部：预设选择器 + 新建/重命名/删除 + "设为当前"；主体：一张表，每行一个智能体：启用开关、名称与职责说明、模型下拉（按供应商分组）、推理强度下拉（跟随所选模型支持的档位；留空=继承）。Recommend yes.
213: 
214: **Q17 - 不可用模型的处理**: 已保存的模型若当前供应商未配置/下线：保留配置，行内标红"模型不可用，暂按继承处理"，不自动清空. Recommend yes. Hmm, "暂按继承处理" vs "委派直接报错"? If the assigned model is unavailable, what should delegation do: fall back to inherit (parent's model) or refuse? Safety says: refuse or warn? I think fall back to inherit with a notice in the tool result is friendlier; but it may silently use an expensive/unexpected model... Inherit = the lead's model, which the user chose for the session; that's a reasonable fallback. Recommend: 继承主会话模型并在工具结果里注明。 Let me fold this into Q17.
215: 
216: **Q18 - 路由说明与令牌成本**: 插件启用即向本 profile 所有会话的系统提示注入一段"可委派智能体 + 何时使用"的说明（约 200–300 token，启用几个就写几个）；全部智能体停用时自动撤掉说明和委派入口. Recommend yes. Alternatively make the routing section optional via a toggle in the panel. I'd include: 面板上有一个总开关"启用智能体委派"。 Fine: fold in.
217: 
218: **Q19 - 导入 slim JSON**: v1 不做从 `oh-my-opencode-slim.json` 导入预设；模型 id 的写法（provider/model）两边不一定一致. Recommend 不做.
219: 
220: Also **Q20 - 名称与显示**: 插件在插件列表里的显示名："Opencode Slim 智能体"（zh）/ "Opencode Slim agents"（en）? Detail. Minor; can decide: title "Opencode Slim" . Skip.
221: 
222: I think Q15–Q19 is good for this round. Also remind the user of the pending list: Q1(修订), Q2, Q3(修订), Q4–Q14.
223: 
224: Also mention key facts from research ② briefly: no native "named agent → model" registry in DSH; child model is chosen at spawn; agent presets carry no model; settings page slots exist: `settings.plugins.tab` (feature-owned tab) and `settings.section`; subagent model selection is governed by a per-session policy ("子代理委派"设置页) which the design must respect — I'm verifying the wiring (调研③).
225: 
226: Now write the subagent C prompt. Then the message to the user.
227: 
228: For the subagent C prompt, I need to provide paths and the listing technique. Let me write it.
229: 
230: Base: `C:\Users\79937\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\`
231: 
232: For directory listing inside ASAR — PowerShell approach with `$env:DSH_NODE_EXECUTABLE`. I'll include the snippet from locate-docs.md (listing variant):
233: 
234: ```powershell
235: $script = @'
236: const fs = require('node:fs');
237: for (const dir of process.argv.slice(1)) { try { console.log(dir + '\n  ' + fs.readdirSync(dir).slice(0, 200).join('\n  ')) } catch (e) { console.log(dir + ' ERR ' + e.message) } }
238: '@
239: $start = [System.Diagnostics.ProcessStartInfo]::new($env:DSH_NODE_EXECUTABLE)
240: foreach ($argument in @('-e', $script, '--') + $dirs) { $start.ArgumentList.Add($argument) }
241: $start.Environment['ELECTRON_RUN_AS_NODE'] = '1'
242: ...
243: ```
244: 
245: Hmm, the note in the pwsh tool description: "In both confined modes, programs cannot open named pipes, so a command that captures another program's output through piped stdio fails with EPERM" — but we're in FullLanguage/danger-full-access; and the locate-docs snippet uses RedirectStandardOutput (which is a pipe, but anonymous pipes created by .NET Process, not named pipes). Subagent B presumably did this successfully. I'll just point to locate-docs.md for the technique and say "use the `read` tool for file contents by full path".
246: 

(Output capped. Showing lines 1-246. Use offset=247 to continue.)
</content>

[assistant]
The b4 block included the research report (m00046) plus my own thinking. The rest (lines 247–58231 chars) includes later content (maybe the wiring report b6 "Round-2 reply + wiring report"). I've got the main report. Let me continue reading from line 247 to see the remaining portion — probably subagent C's dispatch prompt and its results (the wiring report), which are crucial (how to wire the delegation: `ctx.subagents` API, `settings.section` pattern, config persistence...). The file is 58K chars ≈ 13K tokens total; I've read about half (lines 1–246). Let me read the rest (offset=247).

[assistant • read]
{"file_path":"C:\\Users\\79937\\AppData\\Local\\Temp\\dsh-b4.txt","offset":247}

[tool • read]
<acp tokens="625" type="read" time="2026-12-09 16:49:09">m00257</acp>
<path>C:\Users\79937\AppData\Local\Temp\dsh-b4.txt</path>
<type>file</type>
<content>
247: Subagent B found line numbers in source files, so it managed to read sources by path. Good.
248: 
249: Let me write the prompt for subagent C.
250: 
251: [assistant • subagent]
252: {"description":"Verify DSH subagent wiring feasibility","name":"dsh-wiring-research","prompt":"You are verifying implementation facts in the installed DeepSeek Harness (DSH 0.2.2-rc.5, Desktop) so another engineer can wire up a new plugin. This is READ-ONLY research: do not create, edit or delete any files, do not install/enable/disable any plugin, do not change preset or profile state, do not call mutating `plugin_manager` actions.\n\n## Where the sources are\nInside an ASAR archive: `C:\\Users\\79937\\AppData\\Local\\Programs\\DeepSeek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\<package>\\` (each has `README.md`, `package.json`, `src/*.ts`, `lib/`). The `read` file tool CAN read these by full path (use offset/limit for long files). Native `ls`, `cat`, glob and grep cannot traverse the archive; to list a directory, run the running Electron as Node (`ELECTRON_RUN_AS_NODE=1`, executable `$env:DSH_NODE_EXECUTABLE`, `require('node:fs').readdirSync(dir)`) with the PowerShell `System.Diagnostics.Process` pattern shown in\n`C:\\Users\\79937\\AppData\\Local\\Programs\\DeepSeek Harness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai\\dsh-agent-preset\\skills\\dsh-doc\\references\\locate-docs.md` (lines 37–60). Note: an earlier attempt at live Client inspection timed out, so rely on source, not on `cordis_inspect_query`.\n\nPackages to read (README + the relevant `src/` files): `dsh-subagent`, `dsh-tool-subagent`, `dsh-tool-subagent-control`, `dsh-subagent-spawn-in-process`, `dsh-subagent-fork-in-process`, `dsh-agent` (`src/index.ts`, `src/runtime-types.ts`, `src/types.ts`), `dsh-tools` (README + `src/` for `restrict`/`guard`/registration), `dsh-system-prompt` (README), `dsh-settings`, `dsh-client-ui-settings-subagent` (the closest shipped analog of the panel we must build: a settings page for subagent models), `dsh-client-ui-settings-plugins` (`src/client/index.ts`), `dsh-client-ui-settings-plugin-inventory` (`src/client/index.ts`), `dsh-config-edi... (line truncated to 2000 chars)
253: 
254: [tool • subagent]
255: <acp tokens="9" type="subagent" time="2026-12-09 12:31:16">m00050</acp>
256: started subagent dsh-wiring-research

(End of file - total 256 lines)
</content>

[assistant]
OK. b4 didn't include the wiring report itself (subagent C's results). That's b6 ("Round-2 reply + wiring report (redundant with b4)") and b11 (nested b9, b10: "Interim replies after the user's 24 answers"), b13 ("Mockup round 1, asar reading method, whitelist-policy verification"), b12 ("dsh-ui-patterns report (host settings-page patterns; needed for spec/tickets)").

The wiring report (subagent C's result) is key: the API for registering a provider, direct seam use, policy check, the settings-page pattern, model catalog from client, package naming. Where is it? b6 = "Round-2 reply + wiring report (redundant with b4)" — 7.0K original → 146 summary. So the wiring report's original is in b6. Let me decompress b6 to file (original 7K tokens). And b12 (dsh-ui-patterns report) I've written to Temp (40K chars) — read it. And b11/b13 for extra verification (whitelist-policy verification, asar reading method) — b13 (24K) contains mockup round 1 + "asar reading method, whitelist-policy verification" — the verification that the whitelist is enforced only inside the stock `subagent` tool. I may not need more than the summaries. Let me read b6 (wiring report) and b12 (ui patterns) now.

Let me decompress b6 toFile and read both b12 file and b6 file.

[assistant • decompress]
{"blockId":"b6","toFile":"C:\\Users\\79937\\AppData\\Local\\Temp\\dsh-b6-full.txt"}

[assistant • read]
{"file_path":"C:\\Users\\79937\\AppData\\Local\\Temp\\dsh-b12.txt"}

[tool • decompress]
<acp tokens="37" type="decompress" time="2026-12-09 16:49:15">m00261</acp>
[Block b6 content — 2 item(s)]
Content (25532 chars) written to: C:\Users\79937\AppData\Local\Temp\dsh-b6-full.txt
Use the read tool to access it.

[tool • read]
<acp tokens="11K" type="read" time="2026-12-09 16:49:15">m00262</acp>
<path>C:\Users\79937\AppData\Local\Temp\dsh-b12.txt</path>
<type>file</type>
<content>
1: [user]
2: <acp tokens="10K" type="text" time="2026-12-09 14:04:07">m00113</acp>
3: Background subagent dsh-ui-patterns finished and will do no further work unless you send it more.Its closing message:**Sources & method.** `NM\` = `C:\Users\79937\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\`. Read-only (Electron-as-Node `fs`, `read`). Three corrections to the brief:
4: - The token prefix is `--dsw-alias-*`; no `--dsh-alias-*` exists. `--dsh-*` names are shell variables (`--dsh-hairline-width`, `--dsh-frame-overlay-top`, `--dsh-toast-hold`).
5: - `dsh-client-ui-primitives` ships only `lib/client.js`. Control CSS below is quoted from the built sheet `NM\dsh-web-frontend\dist\assets\index-CSAdOBx6.css` (hashed classes such as `_switch_1ik0f_2`), and behaviour from `index-Ciz7DZxv.js`.
6: - Each package's `locale/*.json` holds only package `meta`. UI strings live in `src/client/locales.ts`.
7: 
8: ## 1. Settings shell
9: 
10: **Surface.** Settings is a body-portalled modal, not a page route (`NM\dsh-client-ui-settings-general\src\client\SettingsRoot.tsx:70–113`): `div.overlay > div.mask + div.panel[role="dialog"][aria-modal="true"][aria-labelledby=titleId]`. The panel is a CSS grid with a **left nav rail** (SettingsRoot.module.css:95–118):
11: 
12: ```css
13: .panel{display:grid;grid-template-columns:188px minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);
14:  grid-template-areas:'title header' 'nav options';width:800px;height:min(800px,calc(100vh - 2*max(24px,var(--dsh-frame-overlay-top,24px))));
15:  max-width:calc(100vw - 48px);border-radius:var(--dsw-radius-panel);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent)}
16: ```
17: 
18: - **Rail:** `.nav{padding:10px 12px 0}`; title `.navTitle{padding:22px 12px 8px 24px;font-size:16px;line-height:24px;font-weight:500}` (:139–146).
19: - **Nav cells:** `.navCell{display:flex;align-items:center;gap:8px;height:40px;padding:9px 16px 9px 12px;border-radius:var(--dsw-radius-md);font-size:14px;line-height:22px;font-weight:400;color:var(--dsw-alias-label-primary)}`, list gap 4px; hover `--dsw-alias-interactive-bg-hover`; active `--dsw-specific-sidebar-nav-item-active`, `aria-current="true"` (:159–186; SettingsRoot.tsx:82–97).
20: - **Header:** 54px high, `padding:20px 14px 8px 10px`, holding `settings.action` entries and a 28×28 close button (`radius-sm`) (:202–236).
21: - **Content column:** `.options{grid-area:options;min-width:0;min-height:0;padding:0 24px 24px;overflow-y:auto}` (:245–251). The usable width is about 564px.
22: - **Narrow windows:** below 768px, outside the Windows/macOS titlebar layouts, the rail becomes a horizontal strip (`.navList{flex-direction:row;padding:12px 16px 14px;overflow-x:auto}`, cells `min-width:108px`) and `.options{padding:0 16px 24px}` (:258–327).
23: 
24: **How a section is hosted.**
25: - The shell owns the scroll container. A section renders as the root of `div.options` via `renderSlot('settings.section', { close: onClose }, { only: active })` (SettingsRoot.tsx:108–110).
26: - The only owner prop is `SettingsSectionOwnerProps { close: () => void }` (`NM\dsh-client-ui-settings\src\client\contract\slots.ts:134–137`).
27: - The shell supplies no header to a section. The page draws its own title and intro; the General section is just a column (`GeneralSection.tsx:14–19`).
28: - Models page chrome (`NM\dsh-client-ui-settings-models\src\client\ModelsSection.module.css`, used at `ModelsSection.tsx:347–349`): `.section{display:flex;flex-direction:column;gap:12px;max-width:720px;color:var(--dsw-alias-label-primary)}`, `.title{margin:0;font-size:16px;line-height:24px;font-weight:500}`, `.intro{margin:0;font-size:14px;line-height:22px;color:var(--dsw-alias-label-tertiary)}`.
29: 
30: **Registration (verbatim).**
31: - Simple section with a child slot, `NM\dsh-client-ui-settings-general\src\client\index.ts:266–273`:
32: 
33: ```ts
34: ctx.slots.inject('settings.section', () => ctx.slots.register({
35:   name: 'settings.section',
36:   id: 'general',
37:   order: 0,
38:   label: () => t('general.nav'),
39:   locale: NS,
40:   children: { 'settings.general.item': { kind: 'list', scope: 'root' } },
41: }, GeneralSection))
42: ```
43: 
44: - Section with injected data, `NM\dsh-client-ui-settings-models\src\client\index.ts:136–146`:
45: 
46: ```ts
47: ctx.slots.inject('settings.section', () => ctx.slots.register({
48:   name: 'settings.section',
49:   id: 'models',
50:   order: 10,
51:   label: () => t('nav'),
52:   inject: injected,            // () => ({ controller, hooks: { snapshot }, operations, schema, t })  (:93–99)
53:   children: {
54:     'settings.models.provider-card': { kind: 'keyed', scope: 'root' },
55:     'settings.models.footer': { kind: 'list', scope: 'root' },
56:   },
57: }, ModelsSection))
58: ```
59: 
60: - `label` is a thunk resolved on each render, so the nav re-localises without re-registration (contract/slots.ts:47–52).
61: - `locale: NS` gives the component the framework `t` seat. Props are composed as `PropsRuntime<'settings.section'> & PropsLocale<NS> & InjectFace<YourFace>`.
62: - `hooks: { x }` entries in the inject face are read as `props.useX(selector)` (e.g. `useDeveloperTools`, DeveloperToolsRow.tsx:21).
63: - The slot declaration is `'settings.section': { kind: 'list'; scope: 'root'; owner: SettingsSectionOwnerProps }` (contract/slots.ts:57).
64: 
65: **Existing sections.**
66: 
67: | id | order | en | zh | registered at |
68: |---|---|---|---|---|
69: | `account` | -10 | Account | 账号与余额 | `NM\dsh-client-ui-settings-account\src\client\index.ts:323–324` |
70: | `general` | 0 | General | 通用设置 | settings-general index.ts:266–273; `locales.ts:53,125` |
71: | `models` | 10 | Models | 模型 | settings-models index.ts:136–146; `locales.ts:5,185` |
72: | `plugins` | 15 | Built-in plugins | 内置插件 | `NM\dsh-client-ui-settings-plugins\src\client\index.ts:76–84`; `locales.ts:8,17` |
73: | `agent-presets` | 20 | Agent presets | Agent 预设 | `NM\dsh-client-ui-agent-preset\src\client\index.ts:283–289`; `locales.ts:45,90` |
74: 
75: - There is no "appearance" section: Appearance is a `settings.general.item` row (contract/slots.ts:89–100; row itself not inspected).
76: - `archived-sessions` only has an icon mapping (SettingsRoot.tsx:40) and no shipped registration.
77: 
78: **Icons.**
79: - Declaration: `'settings.section.icon': { kind: 'list'; scope: 'root'; inline: true; owner: SettingsSectionIconOwnerProps }`, with owner props `{ size: number; active: boolean }` (contract/slots.ts:58–65, 139–145).
80: - The registration `id` must equal the section id.
81: - The shell renders `renderSlot('settings.section.icon', { size: 16, active }, { only: row.id, fallback: navIcon(row.id) })` (SettingsRoot.tsx:91–95).
82: - No shipped package registers one; all use the built-in mapping by id (account, models, agent-presets, plugins, archived-sessions, else gear) (SettingsRoot.tsx:35–42).
83: 
84: ## 2. Row patterns
85: 
86: **(a) Setting row.** This is the "Setting-Cell" pattern (`NM\dsh-client-locale\src\client\LanguageRow.module.css:1–40`, `NM\dsh-client-ui-settings-general\src\client\DesktopChannelRow.module.css:3–56`):
87: 
88: ```html
89: <div class="row" role="group" aria-label="…">        <!-- flex; align-items:center; gap:8px; padding:16px 0; border-bottom:.5px solid var(--dsw-alias-border-l2) -->
90:   <div class="rowText">                               <!-- flex:1; min-width:0; column; gap:4px; padding-right:48px (16px ≤767px) -->
91:     <div class="title">…</div>                        <!-- 14px/400 lh22 label-primary -->
92:     <div class="description">…</div>                 <!-- 12px lh18 label-tertiary -->
93:     <div role="alert">…</div>                        <!-- inline error -->
94:   </div>
95:   <button class="selector" aria-haspopup="menu" aria-expanded>…</button>   <!-- or <Switch/> -->
96: </div>
97: ```
98: 
99: - Switch variant: `justify-content:space-between; gap:24px`, description in `label-secondary` with `margin-top:4px` (DeveloperToolsRow.module.css:1–19).
100: - The parent removes the last separator: `.section > :global([data-slot='settings.general.item']) > :last-child { border-bottom: none }` (GeneralSection.module.css:10–12).
101: 
102: **(b) Group header inside a page.**
103: - Page title is `<h2 class="title">` at 16/500 lh24 with an `.intro` at 14 lh22 tertiary.
104: - In-page groups use `<section aria-labelledby>` + `<h3 class="heading">`: `.section{min-width:0;padding:16px 0}`, `.heading{margin:0;font-size:13px;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-primary)}` (`NM\dsh-client-ui-settings-subagent\src\client\SubagentCard.tsx:34–49`, `SubagentCard.module.css`).
105: - Field labels: 13/500 lh1.5, `.field+.field{border-top:.5px solid var(--dsw-alias-border-l2)}` (`_field_181ew_*`).
106: - Small group label above a list: `.providerName{padding:0 6px;font-size:11px;font-weight:500;color:var(--dsw-alias-label-tertiary)}` (SubagentModelSelectionFields.module.css).
107: 
108: **(c) Bordered card / list of rows.**
109: - Models provider list (ModelsSection.module.css): `.rows{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:8px}`.
110: - Card: `.rowCard{border:0.5px solid var(--dsw-alias-settings-card-stroke);background:var(--dsw-alias-settings-card-fill);border-radius:var(--dsw-radius-xl);padding:12px 14px;display:flex;flex-direction:column;gap:12px}`.
111: - Card head: `.rowHead{display:flex;align-items:center;gap:10px}`, `.rowName{font-size:14px;line-height:22px;font-weight:500}`, `.rowTag{padding:1px 6px;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-xs);font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary)}`, an 8px status dot, and `.rowActions{margin-left:auto;gap:4px}` (ModelsSection.tsx:464–531).
112: - Inset editor/setup cards: `.addCard,.setupCard{border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-module-platform);padding:14px 16px;gap:14px}`.
113: - Scrollable bordered list: `.models{display:grid;gap:6px;max-height:280px;padding:10px;overflow:auto;border:0.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-lg)}`, rows `.model{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;padding:6px;border-radius:var(--dsw-radius-md)}`, group divider `border-top:0.5px solid var(--dsw-alias-border-l3)`.
114: 
115: **(d) Inline warning / error.**
116: - All are 12px, `margin:0`.
117: - Warning: `.notice{font-size:12px;line-height:18px;color:var(--dsw-alias-state-warn-label)}` (ModelsSection.tsx:417).
118: - Error: `.error{…color:var(--dsw-alias-state-error-primary)}` inside `role="alert"` (:338, :433, :753).
119: - Saved: `role="status" aria-live="polite"` in `--dsw-alias-state-success-primary` (:421).
120: - Subagent variants (`.hint/.notice/.invalid/.conflict{font-size:12px;line-height:1.5}`): tertiary for hint/notice, error colour for invalid/conflict.
121: - Retry link button: `border:0;padding:0;background:transparent;color:var(--dsw-alias-brand-primary)`.
122: 
123: **(e) Empty state.**
124: - Text only, tertiary 12/18: `<div class="empty" role="status">` (`NM\dsh-client-ui-model-selection\src\client\ModelSelect.tsx:613–614`), and Models `modelsEmpty` / `fetchEmpty` lines.
125: - "Nothing here yet" affordances are dashed: `.addButton{height:44px;border:1px dashed var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-lg)}`; its CSS comment says "Dashed, like every other 'nothing here yet' affordance on this page".
126: 
127: **Skeleton** (the chevron SVG is written out on each trigger; in a real plugin use `IconChevronDownOutlineRegular`):
128: 
129: ```html
130: <style>
131: .page{display:flex;flex-direction:column;gap:12px;max-width:720px;color:var(--dsw-alias-label-primary,#0f1115);font:14px/22px -apple-system,'Segoe UI','PingFang SC','Microsoft YaHei',sans-serif}
132: .page h2{margin:0;font-size:16px;line-height:24px;font-weight:500;color:var(--dsw-alias-label-primary,#0f1115)}
133: .intro{margin:0;color:var(--dsw-alias-label-tertiary,#81858c)}
134: .row{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:16px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1))}
135: .rowText{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;padding-right:48px}
136: .desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#61666b)}
137: .select{display:inline-flex;align-items:center;gap:12px;height:36px;padding:0 14px;border:0;border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-module-platform,#f5f6f7);font:inherit;color:var(--dsw-alias-label-primary,#0f1115);cursor:pointer}
138: .select:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(38,49,72,.06))}
139: .select:disabled,.btn:disabled{opacity:.4;cursor:not-allowed}
140: .switch{position:relative;flex:none;width:36px;height:20px;padding:2px;border:0;border-radius:999px;background:var(--dsw-alias-border-l3,rgba(0,0,0,.12));cursor:pointer}
141: .switch[aria-checked=true]{background:var(--dsw-alias-brand-primary,#0f1115)}
142: .switch i{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-switch-thumb,#fff);transition:transform .12s ease}
143: .switch[aria-checked=true] i{background:var(--dsw-alias-label-primary-foreground,#fff);transform:translate(16px)}
144: .switch:disabled{opacity:.5;cursor:default}
145: .rows{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
146: .card{border:.5px solid var(--dsw-alias-settings-card-stroke,rgba(0,0,0,.16));background:var(--dsw-alias-settings-card-fill,#fff);border-radius:var(--dsw-radius-xl,20px);padding:12px 14px}
147: .head{display:flex;align-items:center;gap:10px}
148: .name{font-weight:500;color:var(--dsw-alias-label-primary,#0f1115)}
149: .tag{padding:1px 6px;border:.5px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:var(--dsw-radius-xs,4px);font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#61666b)}
150: .dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-error-primary,#ec1313)}
151: .dot.ok{background:var(--dsw-alias-state-success-primary,#22c55e)}
152: .agent{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;align-items:center;gap:8px;padding:12px 0 8px;border-top:.5px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1))}
153: .status{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#81858c)}
154: .warn{display:flex;align-items:center;gap:6px;margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-state-warn-label,#dd8629)}
155: .footer{display:flex;justify-content:flex-end;gap:8px;padding-top:16px}
156: .btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;height:36px;padding:0 14px;border:0;border-radius:var(--dsw-radius-md,12px);font:inherit;background:transparent;color:var(--dsw-alias-label-primary,#0f1115);cursor:pointer}
157: .btn.primary{background:var(--dsw-alias-button-primary-fill,#0f1115);color:var(--dsw-alias-label-primary-foreground,#fff)}
158: .btn.outline{box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l3,rgba(0,0,0,.12))}
159: .btn.danger{color:var(--dsw-alias-state-error-primary,#ec1313)}
160: .select:focus-visible,.switch:focus-visible,.btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-alias-state-business-primary,#4176e6);outline-offset:2px}
161: </style>
162: <div class="page">
163:   <h2>Agents</h2>
164:   <p class="intro">Choose the model and reasoning effort each specialised agent uses.</p>
165:   <div class="row" role="group" aria-label="Fallback model">
166:     <div class="rowText"><div>Fallback model</div><div class="desc">Used by agents without a model of their own.</div></div>
167:     <button type="button" class="select" aria-haspopup="menu" aria-expanded="false">deepseek-v4 <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
168:   </div>
169:   <div class="row" role="group" aria-label="Enable agents">
170:     <div class="rowText"><div>Enable agents</div><div class="desc">Turn the whole agent team on or off.</div></div>
171:     <button type="button" role="switch" class="switch" aria-checked="true" aria-label="Enable agents"><i></i></button>
172:   </div>
173:   <ul class="rows" aria-label="Agents">
174:     <li class="card">
175:       <div class="head"><span class="dot ok" role="img" aria-label="API key configured"></span><span class="name">deepseek</span><span class="tag">provider</span></div>
176:       <div class="agent"><div><div class="name">Researcher</div><div class="status">web research</div></div>
177:         <button type="button" class="select" aria-haspopup="menu" aria-label="Researcher model">deepseek-reasoner <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
178:         <button type="button" class="select" aria-haspopup="menu" aria-label="Researcher reasoning effort">high <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
179:         <button type="button" role="switch" class="switch" aria-checked="true" aria-label="Enable Researcher"><i></i></button></div>
180:       <div class="agent"><div><div class="name">Reviewer</div><div class="status">code review</div></div>
181:         <button type="button" class="select" aria-haspopup="menu" aria-label="Reviewer model">deepseek-chat <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
182:         <button type="button" class="select" aria-haspopup="menu" aria-label="Reviewer reasoning effort">Default <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
183:         <button type="button" role="switch" class="switch" aria-checked="false" aria-label="Enable Reviewer"><i></i></button></div>
184:     </li>
185:     <li class="card">
186:       <div class="head"><span class="dot" role="img" aria-label="API key missing"></span><span class="name">OpenAI</span></div>
187:       <div class="agent"><div><div class="name">Planner</div><div class="status">currently unavailable</div></div>
188:         <button type="button" class="select" aria-haspopup="menu" disabled>gpt-5 <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
189:         <button type="button" class="select" aria-haspopup="menu" disabled>Default <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
190:         <button type="button" role="switch" class="switch" aria-checked="false" aria-label="Enable Planner" disabled><i></i></button></div>
191:     </li>
192:   </ul>
193:   <p class="warn" role="alert">Some model providers could not be loaded; saved choices remain removable.</p>
194:   <div class="footer"><button type="button" class="btn danger">Delete</button><button type="button" class="btn outline">Cancel</button><button type="button" class="btn primary">Save</button></div>
195: </div>
196: ```
197: 
198: ## 3. Controls
199: 
200: All are imported from `@deepseek-ai/dsh-client-ui-primitives`.
201: 
202: | Control | Essential props (from usage sites) | Key CSS |
203: |---|---|---|
204: | **Select**: none shipped (import inventory has no `Select`). Use `Menu` + trigger | `Menu`: `open, onClose, items: {id,label}[], selectedId, onSelect(id), anchor, align ('end'), portal, dense, footer, submenuBackLabel, returnFocus` (DesktopChannelRow.tsx:32–45, LanguageRow.tsx:41–64) | List: `padding:4px;box-shadow:var(--dsw-elevation-prominent);min-width:min(144px,…);max-width:min(360px,…)`, positioned `top:calc(100% + 4px)`. Item: `min-height:34px;padding:6px 8px;border-radius:radius-md;font-size:13px;line-height:20px`, hover/focus `--dsw-alias-interactive-bg-hover`. Group label 11/15 tertiary. Separator `.5px border-l2`. Danger item `color:state-error-primary`. |
205: | Trigger pill (page-local class) | `aria-haspopup="menu" aria-expanded aria-label aria-busy` | `.selector{display:inline-flex;gap:12px;height:36px;padding:0 14px;border:none;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-module-platform);font-size:14px;line-height:22px;color:label-primary}` hover `interactive-bg-hover` |
206: | Native `<select>` (Models page) | `value, aria-label, disabled` | `.input{height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4);border-radius:radius-md;background:var(--dsw-alias-bg-layer-1);font-size:14px;line-height:22px}`, `:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}`; `.selectInput{appearance:none;padding-right:32px;background-image:url(chevron #81858C)…}`. No grouped select is shipped. |
207: | **Switch** | `checked, onChange(next), label, disabled, title, className` | `<button type="button" role="switch" aria-checked aria-label title disabled>` + `span.thumb`. `width:36px;height:20px;padding:2px;border-radius:999px;background:var(--dsw-alias-border-l3)`; checked `background:var(--dsw-alias-brand-primary)`; thumb 16px circle, checked `translate(16px)`, `.12s ease`; focus ring 2px offset 2px; disabled `opacity:.5`. |
208: | **Button** | `variant`, `size`, `icon`, `disabled`, `type` | Base: `inline-flex;gap:4px;border-radius:radius-md;font-size:14px;line-height:22px;padding:0 14px;color:label-primary;background:transparent`. `md` 36px; `sm` 28px, 12px/18px, padding 0 10px, `radius-sm`. `primary`: `background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)`, hover `button-primary-hover`. `outline`: inset hairline `box-shadow:inset 0 0 0 var(--dsh-hairline-width,.5px) var(--dsw-button-outline-color,var(--dsw-alias-border-l3))`. `ghost`: hover `interactive-bg-hover`, active `interactive-bg-active`. `toolbar`: `button-tool-bar-fill`. Disabled `opacity:.4`. |
209: | Danger / secondary | no danger variant | Danger = outline with `--dsh-button-outline-color:var(--dsw-alias-state-error-primary);color:…` (`.deleteConfirm`), or ghost text in error colour (`.dangerButton`). Secondary = `outline`. |
210: | **Input** | `aria-label, placeholder, value, onChange, type, icon, readOnly, disabled, maxLength, aria-invalid, autoComplete, spellCheck` | Wrap `height:32px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l4);border-radius:radius-md;background:var(--dsw-alias-bg-layer-1)`; `:focus-within{border-color:state-business-primary}`; input 14/22; placeholder `--dsw-alias-label-dimmed`. |
211: | **Tag** | `tone`, `className` | `border-radius:999px;padding:1px 8px;font-size:11px;line-height:17px;font-weight:500`. Tones: `outline, solid, neutral, quiet, success, info, warning, danger` (tinted = 10–12% colour-mix of the state colour). |
212: | **Tooltip** | `label, side, align, delayMs, focusDelayMs, portal, disabled, shortcutKeys, openOnClick, maxWidth, onlyWhenClipped` | Bubble `background:var(--dsw-alias-tooltip-bg);color:var(--dsw-alias-tooltip-label);font-size:11px;line-height:14px`. |
213: | **Notice/Alert**: none shipped | — | Use page-local `role="alert"` / `role="status"` lines (§2d). Transient: **Toast** (`text, tone:'success', icon, holdMs, actions:[{label,onClick}], onDone`): `position:fixed;top:40px` centred, `padding:12px 16px;border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-toast-bg);color:var(--dsw-alias-toast-label);font-size:14px;line-height:22px`. |
214: | **Modal** | `open, onClose, title, description, footer, variant, closeLabel, className` | Delete dialog `.deleteDialog{width:min(480px,100%)}`; cancel = `<Button variant="outline" data-modal-autofocus">`; confirmation buttons `min-width:72px` / `136px`. |
215: | SegmentedControl / Tabs | `value, options, label, id, disabled, onChange` | Control `inline-grid;gap:2px;padding:4px;border-radius:radius-md;background:var(--dsw-alias-interactive-bg-hover)`; tab 28px, padding 0 16px, 13/20 500; selected `label-primary`; sliding indicator. Tabs: tab 34px, 14px 600 selected (`data-size="sm"` 30px/500). |
216: | Checkbox | `checked, onChange, label, disabled` | 16px input, `accent-color:var(--dsw-alias-brand-primary)`, label 14/20. |
217: | Pill | — | 24px high, 999px, 12/18, `background:var(--dsw-alias-bg-layer-2)`; active: `button-ghost-active-fill` + inset 1px `button-ghost-active-border`. |
218: 
219: **A11y to preserve.**
220: - Switch: `role="switch"` + `aria-checked` + `aria-label` (bundle: `function OH({checked,onChange,label,disabled,title,className})` → `m.jsx("button",{type:"button",role:"switch","aria-checked":e,"aria-label":r,…})`).
221: - Menu trigger: `aria-haspopup="menu"` + `aria-expanded` (+ `aria-controls`).
222: - Menu container: `role="menu"`. Items: `role="menuitem"`. Choice rows: `role="menuitemradio"` + `aria-checked` (ModelSelect.tsx:580–581, 634–635). Disabled: `aria-disabled="true"`.
223: - Focus ring: 2px `--dsw-alias-state-business-primary`, only in keyboard modality (`NM\dsh-client-ui-theme\src\styles\focus.css:10–21`).
224: - Menu keys (bundle):
225:   - `Escape` → `preventDefault` + close.
226:   - `Tab` is trapped inside the active list.
227:   - ArrowDown/ArrowUp/Home/End cycle `button:not(:disabled)` with wrap-around.
228:   - `ArrowLeft` returns from a submenu; `ArrowRight` opens an `aria-haspopup="menu"` item.
229: - Rows: `role="group" aria-label`. Async status: `role="status"` / `aria-live="polite"` / `aria-busy`. Errors: `role="alert"`.
230: - Dialog: `role="dialog" aria-modal="true" aria-labelledby`; closes on Escape and mask click (`useModalLayer`); focus lands on the active nav cell (`data-modal-autofocus`).
231: 
232: ## 4. Models & Subagent pages
233: 
234: **Models page** is a card list (`ul.rows > li.rowCard`), one card per provider directory entry; it is not a table (ModelsSection.tsx:425–531).
235: - Head: 8px credential dot + display name 14/500 + 'Custom' tag + status text 13/20 + right-aligned Edit / Delete buttons.
236: - Rows still in first-run setup render as `li.setupCard` (inset fill).
237: - An unavailable or unauthenticated provider is expressed only by the missing-key dot and status text. There is no banner (a fuller state enumeration was not read: UNVERIFIED).
238: 
239: Strings are in `NM\dsh-client-ui-settings-models\src\client\locales.ts` (173 keys; `en` from :4, `zh` from :184).
240: 
241: | key | en | zh |
242: |---|---|---|
243: | title / nav | Models | 模型 |
244: | intro | Enter your API keys to use models from the following providers. | 填入各提供商的 API 密钥即可使用其模型。 |
245: | credentialConfigured / credentialMissing | API key configured / API key missing | API 密钥已配置 / API 密钥缺失 |
246: | accountSignedIn | Signed in | 已登录 |
247: | edit / editProvider | Edit / Edit {provider} | 编辑 / 编辑 {provider} |
248: | remove / removeProvider | Delete / Delete {provider} | 删除 / 删除 {provider} |
249: | deleteTitle / deleteConfirm | Delete {provider}? / Delete {provider} | 删除 {provider}？ / 删除 {provider} |
250: | deleteDescription | Deleting {provider} removes its configuration. Any credential it uses is managed elsewhere and will be kept. | 删除 {provider} 会移除其配置；其使用的凭证（如有）由其他位置管理，将会保留。 |
251: | add / addCatalog / addCustom | Add model provider / Third-party model provider / Custom model API | 添加模型提供商 / 第三方模型提供商 / 自定义模型 API |
252: | provider / apply / applying / cancel / close | Provider / Apply / Applying… / Cancel / Close | 提供商 / 保存 / 保存中… / 取消 / 关闭 |
253: | savedProvider | Saved {provider}. | 已保存 {provider}。 |
254: | readOnly | The settings document is read-only in this deployment. | 当前部署的设置文档为只读。 |
255: | loadFailed / retry | Loading the provider directory failed / Retry | 加载提供商目录失败 / 重试 |
256: | conflict | These settings changed elsewhere while this card was open. Close it and reopen to edit the current values. | 这张卡片打开期间，这些设置已被其他地方改动。请关闭后重新打开，在当前值上编辑。 |
257: | models / modelsInherited / modelsCustomized / resetModels | Model catalog / Using adapter default models / Customized model catalog / Restore default models | 模型目录 / 正在使用适配器默认模型 / 已自定义模型目录 / 恢复默认模型 |
258: | modelId / addModel / removeModel | Model ID / Add model / Delete model | 模型 ID / 添加模型 / 删除模型 |
259: | fetchTitle / fetchEmpty | Select models / This provider lists no models; add them by hand. | 选择模型 / 该提供商没有列出任何模型，请手动添加。 |
260: | modelsEmpty | No model will appear in the model picker; IDs outside the catalog can still be sent directly. | 模型选择器中将不显示任何模型；目录外 ID 仍可直接发送。 |
261: 
262: - The `conflict`, `modelsInherited`, `modelsCustomized`, `fetchEmpty` and `modelsEmpty` English texts are paraphrased back from the zh. The en literals were not captured: UNVERIFIED.
263: - Model-editor column headers come from the keys `model`, `modelName`, `contextWindow`, `maxTokens`, `modelInputTypes`, `modelReasoning`. The exact header set is UNVERIFIED (`ModelListEditor.tsx` not read).
264: 
265: **Reasoning effort on the Models page** (`ModelReasoningEfforts.tsx`).
266: - A `role="group"` block "Reasoning levels" / 推理等级， gated by a Switch.
267: - A two-column table with headers `modelReasoningLevel` "Level" / 档位 and `modelReasoningValue` "API value" / API 参数值.
268: - `INITIAL_LEVELS = ['off','low','medium','high']` (:15). The API value defaults to the level name; 'off' has none, with placeholder "Turns reasoning off" / 关闭思考.
269: - Level is a native `<select>`; value is a text input; add button "Add level" / 添加档位.
270: - There is no literal "default" level here. The effort ids and names are adapter-owned (§7).
271: 
272: **Subagent page** is a Plugins sub-page (`plugins.item` id `'subagent'`, order 10), not a `settings.section` (`NM\dsh-client-ui-settings-subagent\src\client\index.ts:44–92`).
273: - Two `<section>`s: "Limits" / 运行限制 and "Model selection" / 模型选择， wrapped in `SettingsForm`.
274: - Form labels: Save / 保存， Saving… / 保存中…, Overridden / 已覆盖， Reset to default / 恢复默认.
275: - Model selection:
276:   - Switch "Allow agents to choose models for Subagents" / 允许 Agent 为子智能体选择模型.
277:   - A bordered scrollable `<fieldset>` with legend "Models agents may choose" / Agent 可选择的模型， grouped by provider (11/500 tertiary provider label).
278:   - Each row is a native checkbox + model display name (13px) + route `'{providerName} · {provider}/{model}'` (11px tertiary) + optional "Currently unavailable" / 当前不可用.
279:   - Saved-but-unavailable models sit under "Saved but currently unavailable" / 已保存但当前不可用.
280: - States: loading "Loading models…" / 正在加载模型…; failed "Models could not be loaded." / 无法加载模型。 + Retry / 重试； partial "Some model providers could not be loaded; saved choices remain removable." / 部分模型提供方暂时无法加载；已保存的选择仍可移除。; empty "No model provider currently advertises a model." / 当前没有模型提供方公布模型。; required "Select at least one model before saving." / 保存前请至少选择一个模型。; conflict "Settings changed elsewhere. Discard your draft and try again." / 设置已在其他位置更新。请放弃修改后重试。
281: 
282: ## 5. Theme tokens
283: 
284: From `NM\dsh-client-ui-theme\src\styles\design-platform.css` (palette :4–88, light aliases :176–324, dark :328–474) and `base.css` (:18–33). The static palette is identical in both themes, so the values below are resolved.
285: 
286: | Token | Light | Dark |
287: |---|---|---|
288: | `--dsw-alias-bg-base` (app page) | #fff | #151517 |
289: | `--dsw-alias-bg-layer-1/2/3` (surface; the settings panel is layer-2) | #fff | #232324 / #2c2c2e / #353638 |
290: | `--dsw-alias-bg-module-platform` (inset cards, select pill) | #f5f6f7 | #353638 |
291: | `--dsw-alias-settings-card-fill` / `-stroke` (= layer-2 / border-l4) | #fff / rgba(0,0,0,.16) | #2c2c2e / rgba(255,255,255,.2) |
292: | `--dsw-alias-bg-mask-1` | rgba(0,0,0,.24) | rgba(0,0,0,.5) |
293: | `--dsw-alias-label-primary` | #0f1115 | #f9fafb |
294: | `--dsw-alias-label-secondary` | #61666b | #cfd3d6 |
295: | `--dsw-alias-label-tertiary` | #81858c | #adb2b8 |
296: | `--dsw-alias-label-caption` / `-dimmed` | #adb2b8 / #e1e5ee | #81858c / #43454a |
297: | `--dsw-alias-border-l1/l2/l3/l4` | rgba(0,0,0,.04/.1/.12/.16) | rgba(255,255,255,.06/.12/.16/.2) |
298: | `--dsw-alias-brand-primary` (checked switch) and `-text` | #0f1115 | #f9fafb |
299: | `--dsw-alias-label-primary-foreground` (on-brand text, switch thumb) | #fff | #0f1115 |
300: | `--dsw-alias-button-primary-fill` / `-hover` | #0f1115 / #43454a | #f9fafb / #ebeef2 |
301: | `--dsw-alias-state-business-primary` (accent, focus ring, selected border) | #4176e6 | #7aaaff |
302: | `--dsw-alias-state-error-primary` | #ec1313 | #f25a5a |
303: | `--dsw-alias-state-warn-label` / `-primary` / `-secondary` | #dd8629 / #f59e0b / #f7ad31 | same |
304: | `--dsw-alias-state-warn-tertiary` (warning bg) | #fef5e7 | #27241f |
305: | `--dsw-alias-state-success-primary` | #22c55e | #22c55e |
306: | `--dsw-alias-interactive-bg-hover` / `-active` | rgba(38,49,72,.06) / .1 | rgba(255,255,255,.08) / .14 |
307: | `--dsw-alias-hover-danger` | rgba(236,19,19,.05) | rgba(242,90,90,.15) |
308: | `--dsw-alias-switch-thumb` (off) | #fff | #adb2b8 |
309: | `--dsw-alias-toast-bg` / `-label` / `-action` | #353638 / #fff / #7aaaff | #43454a / #fff / #7aaaff |
310: | `--dsw-alias-tooltip-bg` / `-label` | #2c2c2e / #fff | #43454a / #fff |
311: | `--dsw-alias-menu-surface-fill` | rgba(252,253,254,.7) | rgba(48,49,54,.64) |
312: | `--dsw-specific-sidebar-nav-item-active` | #ebeef2 | #43454a |
313: | `--dsw-focus-ring-color` / `-width` | fallback business-primary / 2px | same |
314: 
315: - Radii: `--dsw-radius-xs 4px` (tags), `sm 8px` (small buttons, nav close), `md 12px` (buttons, inputs, nav cells, menu items), `lg 16px` (inset cards, fieldset, toast), `xl 20px` (provider cards), `panel 28px`; pills and switches 999px.
316: - There are no font-size or spacing tokens; values are literal px. Sizes in use: 11/14–17 (tags, group labels, tooltips), 12/18 (helper, notices), 12/1.5, 13/20 (status, menu items), 13/1.5 500 (field labels), 14/22 (row titles, buttons, nav), 16/24 500 (page title).
317: - Spacing in use: rows `16px 0`, title→description gap 4px, 48px label gutter, page gap 12px, cards gap 8px, card padding `12px 14px`, inset card `14px 16px`, column padding `0 24px 24px`.
318: - Referenced by component CSS but not defined in the alias list (values UNVERIFIED): `--dsw-alias-bg-layer-4`, `--dsw-alias-label-error`, `--dsw-elevation-prominent/soft`, `--dsw-mask-blur`, `--dsw-shadow-lv3`.
319: 
320: ## 6. Locale
321: 
322: - **Register:** `ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'plugin: dictionaries')`. The typed form requires both `zh` and `en`; a duplicate (ns, locale) throws (`NM\dsh-client-locale\src\client\index.ts:390–441`).
323: - **Bind:** `const t = ctx.locale.bind(NS)` is stable per namespace and reads the active locale at call time (:452–468). Placeholders are `{name}` (:470–478). Lookup goes ns → `common` → key.
324: - **Typing:** `declare module '@deepseek-ai/dsh-client-ui-slots' { interface LocaleNamespaceMap { 'settings.x': Key } }` (settings-models index.ts:37–42).
325: - **Slot side:** `locale: NS` on the registration gives the component `t` via `PropsLocale<NS>`. The nav label is a `label: () => t('nav')` thunk.
326: - **Re-render is automatic.** `register` and `setLocale` both call `publish()`, which bumps `revision` and notifies listeners (:496–516). The framework `t` seat is backed by `getSnapshot`/`subscribe` (`ctx.slots.installLocale`, README:86). Only a locale switch emits `locale/change`. Text captured in a registry outside render keeps its old language (README:139).
327: - **Host-side text is English-only.** Across 1392 host-side `src` files, 67 contain a literal `description:` and only 5 reference locale (packages `dsh-llm-deepseek`, `dsh-tool-cordis`). Samples:
328:   - `NM\dsh-tool-ask-user\src\index.ts`: "Questions to ask the user before continuing."
329:   - `NM\dsh-plan-mode\src\index.ts`: "Enter or leave plan mode"
330:   - `NM\dsh-subagent\src\structured.ts`: "Report your final structured result. Call this exactly once, when your answer is complete; …"
331:   - Whether `dsh-tool-cordis` localises its descriptions is UNVERIFIED.
332: 
333: ## 7. Model catalog consumption
334: 
335: **Wire and types** (`NM\dsh-api-session-controller\src\types.ts`, host builder `src\catalog.ts:30–40`, host endpoint `src\index.ts:344`):
336: 
337: ```ts
338: ctx.remote.session.modelCatalog(): Promise<RemoteResult<ModelCatalog>>   // inject 'remote.session'
339: ModelCatalog          { groups: readonly ModelProviderGroup[]; failures: readonly ModelCatalogFailure[] }   // :135–140
340: ModelProviderGroup    { id; name; models: readonly ModelCatalogModel[] }                                   // :121
341: ModelCatalogModel     { id; name; badge?; reasoning?: ModelReasoning }                                    // :111–115
342: ModelReasoning        { efforts: readonly ModelReasoningEffort[]; defaultEffort?: string }                // :106–107
343: ModelReasoningEffort  { id; name }                                                                        // :98
344: ModelSelection        { provider; model; reasoningEffort?: string }                                       // :91–94
345: ```
346: 
347: **Who loads it.**
348: - **Models page:** injects `'remote.session'` and refetches on `ctx.remote.$on('llm/adapters-updated' | 'settings/document-updated' | 'credentials/record-updated' | 'credentials/reference-updated')` and `ctx.on('connection/reset')` (settings-models index.ts:67–70, 121–134).
349: - **Subagent controller:** `loadCatalog()` calls `this.ctx.remote.session.modelCatalog()`; `catalogPartial = response.value.failures.length > 0` (`NM\dsh-client-ui-settings-subagent\src\client\subagent-model-selection-card-controller.ts:315–331`). It groups `response.value.groups` by provider into candidates `{ provider, model, providerName: group.name, modelName: model.name, available, selected }` (:87–118).
350: - **Session picker:** `ModelCatalogDirectory` shares one in-flight load per Host generation, keeps `model.reasoning` in a Map keyed `[group.id, model.id]`, and refreshes on `llm/adapters-updated`, `llm/models-updated`, `settings/document-updated` and the two credentials events (`NM\dsh-client-ui-model-selection\src\client\catalog.ts:15–80`, `service.ts:37–59`, exposed as `ctx.modelDirectories`).
351: 
352: **Effort dropdown** (`NM\dsh-client-ui-model-selection\src\client\ModelSelect.tsx`):
353: ```ts
354: :138–149  effortChoices = reasoning === undefined ? [] : [
355:   ...(reasoning.defaultEffort === undefined ? [] : [{ key: 'provider-default', effort: undefined, label: t('effort.providerDefault') }]),
356:   ...reasoning.efforts.map((effort) => ({ key: `effort:${effort.id}`, effort: effort.id, label: effort.name }))]
357: :381–390  chooseEffort(effort) → select({ provider, model, ...(effort === undefined ? {} : { reasoningEffort: effort }) })
358: ```
359: 
360: - "Default" is `effort.providerDefault` = **'Default' in both zh and en** (model-selection `locales.ts:25, 55`), and it is offered only when the model has a `defaultEffort`.
361: - Rendering: `MenuSurface role="menu"` → `MenuGroup label={provider.name}` → `button[role="menuitemradio"][aria-checked]` with a check icon (:563–609, 627–648). Models are grouped by provider and ranked by `rankByName`; `deepseek-account` is relabelled `t('provider.account')` (:96–102).
362: - Trigger caption is `` `${modelLabel} · ${effortLabel}` `` (:400), with aria `t('trigger.ariaEffort', { model, effort })` = "Select model, current {model}, reasoning effort {effort}" / “选择模型，当前 {model}，推理等级 {effort}”.
363: - Empty effort: "This model provides no reasoning effort levels." / “当前模型未提供推理等级。”; empty models: "No models available." / “暂无可用模型”； group failure "{name} failed to load: {message}" / “{name} 加载失败：{message}”; retry "Reload" / “重新加载”.
364: 
365: ## Implications for `dsh-opencode-slim`
366: 
367: - Register a `settings.section` with `id: 'opencode'`, an `order` between 20 and the next section, `label: () => t('nav')`, `locale: NS`, and `inject` returning a controller plus `hooks: { snapshot }`, as the Models page does.
368: - For persistence, reuse `ctx.configForms.get(NS)` / `whileServed([NS], …)` and the `SettingsFormShell` / `SettingsFormScope` pattern that the agent-loop and subagent pages use (`NM\dsh-client-ui-settings-agent-loop\src\client\index.ts:45–49`): `scope.mutate([{ op:'set', path:[…], value }], draftRevision)`.
369: - For the model dropdown grouped by provider, copy `ModelSelect`'s `MenuSurface + MenuGroup + menuitemradio` structure. For effort, map `model.reasoning.efforts` to `{id, name}` and prepend the "Default" row only when `defaultEffort` exists.
370: - For the preset bar, use `SegmentedControl` (or `Pill`) plus `Button size="sm" variant="ghost"` icon buttons. Put destructive actions in the error colour, and confirm deletes in a `Modal` with an autofocused outline Cancel.
371: 
372: [user]
373: <acp tokens="65" type="text" time="2026-12-09 14:04:07">m00114</acp>
374: Time sampled while preparing turn 8, step 1: 2026-12-09T14:04:07+08:00[Asia/Shanghai]
375: Browser time zone for this request: unavailable. Ask the user to clarify otherwise-unqualified dates and times.
376: Elapsed since the preceding model-visible message: 13m 16s.

(End of file - total 376 lines)
</content>