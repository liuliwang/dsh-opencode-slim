<!-- Research note: DSH 0.2.2-rc.5 tool registry, restrictions, MCP tool naming, prompt sections and tool-definition shape (2026-12-09). Verified by the lead agent from source. -->

# DSH 0.2.2-rc.5 — tool registry, restrictions, MCP naming, prompt sections, tool definition

`ROOT` = `C:\Users\79937\AppData\Local\Programs\DeepSeek Harness\resources\app.asar\dsh\node_modules\@deepseek-ai\`. Read-only inspection.

## 1. Tool registry (`ROOT\dsh-tools\src\index.ts`)

- `definitions(scope?: ScopeKey, toolSet?: ResolvedToolSet): readonly ToolDefinition[]` (L305) — after scoped shadowing and restrictions. `schemas()` (L316). `get(name, scope?, toolSet?)` (L239). `resolve({ agent, modelSelection, signal })` (L264-297). **There is no `ctx.tools.list`.** Omitted scope = the global view.
- Registration/disposal emits `tools/change` (L106).
- Records carry only `name` / `description` / `parameters` / `deferLoading` — **no origin, no annotations** (`readOnlyHint` etc. exist nowhere). A plugin that needs "which MCP server does this tool come from" must keep its own name→origin map.

## 2. MCP tool names (`ROOT\dsh-mcp-client\src\tools.ts` L91-97, `src\index.ts:52`)

- Public name: `mcp__${serverName}__${rawName}`.
- `serverName` must match `/^[A-Za-z0-9_-]{1,32}$/`, so the text between `mcp__` and the next `__` is always the server name.
- MCP tools are host-plane/global (mounted through `ctx.mcpManager` → `ownerContext.plugin(McpClient…)`, `ROOT\dsh-mcp-manager\src\index.ts:288,500`), so child agents inherit them and they can be restricted.

## 3. `ctx.tools.restrict(filter)` (`ROOT\dsh-tools\src\index.ts:162-189`)

- `filter: { allow?: readonly string[]; deny?: readonly string[] }` (L395-400).
- Must be called on a **scoped** context (`agent.ctx`), else it throws:
  `tools.restrict() requires a scoped context (agent.ctx): a context-global restriction would mask every agent — deny the tool for the intended agent instead`
- An empty filter throws. The reserved name `run_code` is rejected.
- **Unknown names throw at call time**: `tools.restrict() names unknown global tool(s) "…"; known global tools: …` — checked against `view(scope).restrictableNames` (inherited global tools + ancestor tools; the scope's OWN registrations are exempt).
- `admits(name)` (L79-85): `(filter.allow !== undefined && !filter.allow.has(name)) || (filter.deny !== undefined && filter.deny.has(name))`.
  - An `allow` mask rejects **every** name outside the set, including tools registered later (fail-closed — use this for read-only specialists).
  - A `deny` mask does **not** cover names registered later.
- Masks intersect along the scope chain (L214). Scoped registrations stay visible to their own scope (L156-158).
- Hidden tools are removed from the schema shown to the model and refused at execution.

## 4. System prompt sections (`ROOT\dsh-system-prompt\src\index.ts`)

- `ctx.systemPrompt.section(section: PromptSection): () => void` (L485-494). `PromptSection = { name, order, text }`; `order` must be finite; `text: string | ((context) => string)` is re-evaluated on every assembly (`context.agent` is present at runtime); `{{var}}` is interpolated unless `interpolate: false`.
- A Host-root (global) section is included in **every** agent's assembly, root and children (L637-638). A same-name section registered through `agent.ctx` shadows the global one (L477-481). Duplicate global names throw:
  `prompt section "x" is already registered (for a per-agent override, register through that agent's agent.ctx instead)`
- `getSectionOrder(name)` (L501-503). Named order `TOOL_SUBAGENT = 2800`. Use `order: ctx.systemPrompt.getSectionOrder('TOOL_SUBAGENT') + 1`, never a literal. Equal orders sort by **name** (so `tool:slim_delegate` would sort before `tool:subagent`).
- `systemPrompt.context({ name, order, text })` also exists (the seam uses `subagent:delegation`, `ROOT\dsh-subagent\src\child-agent.ts:206-210`).

## 5. Tool definition (`ROOT\dsh-tools\src\schema.ts:484-546`)

- `defineTool({ name (unique), description, parameters (DSL), output: { schema, render(args, value): ContentBlock[], presentationMeta? } (required), deferLoading?, timeoutMs?, isConcurrencySafe?(args), execute(args, exec) })`.
- `exec` = `ToolRunContext`: `exec.agent`, `exec.signal`, `exec.arguments` (**not** `exec.args`).
- Reference implementation: `ROOT\dsh-tool-subagent\src\index.ts:218-279` — `startActivation({ provider, label, name?, …request, signal: exec.signal, delivery: 'parent' })`, `isConcurrencySafe: () => true`.

## 6. Standard inventory on Windows (names as seen in the Standard agent preset)

- **Read-only retrieval**: `read`, `read_image` (`ROOT\dsh-tool-fs\src\read.ts:78`, `read-image.ts:288`), `glob` (`ROOT\dsh-tool-fs-search\src\glob.ts:322`), `grep` (`grep.ts:287`), `web_fetch` `{url}`, `web_search` {queries}`, `skill`, `working_directory`, `list_subagent_models`, `list_mcp_resources` / `list_mcp_resource_templates` / `read_mcp_resource`, `load_workspace_dependencies`.
- **Mutating / executing**: `pwsh` (bash is disabled on win32), `write`, `edit`, `office_render` / `office_convert` / `office_recalculate`, `plugin_manager`, `job_kill`, `schedule_create` / `schedule_edit`, `create_goal` / `update_goal`, `todo_write`, `exit_plan_mode`.
- **Orchestration / side effects**: `subagent`, `subagent_fork`, `send_message`, `list_agents`, `wait_agent`, `workflow`, `job_output` / `job_list` / `job_kill`, `schedule_*`, `get_goal`, `ask_user_question`, `present`.
- No `run_code` in Standard.

Query tools present in this GUI but provided by **installed plugins** (not base packages): `advanced_search`, `multi_search`, `research`, `domain_search`, `cache_search`, `video_search`, `platform_search`, `free_search_test`, `weather`, `modlens_read_image`.

## 7. Design consequences for dsh-opencode-slim

- Read-only allow-list = (fixed built-in read names ∩ names known to the registry at delegation time) ∪ query-only MCP tools of the allowed servers, passed as **one `allow` mask** on the child's `agent.ctx`.
- Enumerate with `ctx.tools.definitions()` (global view) to get the known names; parse MCP server names from the `mcp__<server>__` prefix.
- Register `slim_delegate` and the routing section through `agent.ctx` of each main-session agent (per-agent, removable, never global).
