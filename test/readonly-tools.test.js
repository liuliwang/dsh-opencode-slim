// Read-only child tool mask tests (ticket 08, layer A: fake-host objects).
//
// Covers the spec F allow-list computation (config.js: ALWAYS_QUERY_SERVICES /
// isAlwaysQueryService / normalizeExternalTools; delegation.js:
// READ_ONLY_TOOL_CANDIDATES / readonlyAllowList) and the wiring
// (restrictReadOnlyChild + the agent/created listener branch that applies it
// to plugin-spawned read-only specialists only).
//
// Same import discipline as delegation.test.js: the host-module hook MUST be
// imported first, then every module with bare-specifier host dependencies
// dynamically (delegation.js → @deepseek-ai/dsh-tools, config.js →
// schemastery).

import './helpers/host-module-hook.js';

import test from 'node:test';
import assert from 'node:assert/strict';
import { makePluginCtx } from './helpers/plugin-ctx.js';

const { AGENT_IDS, ALWAYS_QUERY_SERVICES, isAlwaysQueryService, isQueryToolName, normalizeExternalTools } =
  await import('../config.js');
const {
  DELEGATE_TOOL_NAME,
  READ_ONLY_TOOL_CANDIDATES,
  readonlyAllowList,
  restrictReadOnlyChild,
  wireDelegation,
} = await import('../delegation.js');
const { SPECIALISTS } = await import('../specialists.js');

// ---------------------------------------------------------------------------
// Fake hosts

/** Live-config stub with the same `.get()` accessors the volatile Config has. */
function configStub({ specialistsFirst = true, enabled = true } = {}) {
  return configAccessors({ enabled, specialistsFirst });
}

/** Accessor bundle shared by the fixed and the mutable stubs. */
function configAccessors(state) {
  return {
    enabled: { get: () => state.enabled },
    specialistsFirst: { get: () => state.specialistsFirst },
    activeScheme: { get: () => 'default' },
    schemes: {
      get: () => [
        {
          id: 'default',
          name: '',
          specialists: Object.fromEntries(
            AGENT_IDS.map((id) => [
              id,
              { enabled: true, model: 'inherit', effort: 'default', externalTools: 'all' },
            ]),
          ),
        },
      ],
    },
  };
}

/** Mutable accessor stub: tests flip `state` and emit `loader/volatile-update`. */
function mutableConfig(initial = {}) {
  const state = { enabled: true, specialistsFirst: true, ...initial };
  return { state, stub: configAccessors(state) };
}

// makePluginCtx lives in test/helpers/plugin-ctx.js: declaration-driven fake
// plugin context — it provides ONLY the services index.js declares in
// `inject`, mirroring the real host's inject guard (retro 2026-12-10).

/**
 * Agent fake whose tools service is backed by a fixed global registry of
 * tool names (definitions returns one `{ name }` per seeded name). Records
 * every restrict call. `restrictImpl` overrides restrict for retry tests.
 */
function makeMaskedAgent({ id = 'slim-test', parentless = false, names = [], restrictImpl, logger } = {}) {
  const calls = { restrict: [], lifted: [], sections: 0, registered: [] };
  const tools = {
    register(tool) {
      calls.registered.push(tool?.name);
      return () => {};
    },
    definitions() {
      return names.map((name) => ({ name, description: '', schema: {} }));
    },
    restrict(filter) {
      if (restrictImpl !== undefined) return restrictImpl(filter, calls);
      calls.restrict.push(filter);
      // The real host returns a disposable; record the lift so live-flip
      // tests can assert the mask is actually removed.
      return () => calls.lifted.push(filter);
    },
  };
  const agent = {
    id,
    session: { header: parentless ? {} : { parentSession: 'parent-1', origin: 'subagent' } },
    ctx: {
      // Scope services the surface attach itself reads (tools/systemPrompt);
      // the `subagents` live gate now comes from the plugin context instead.
      subagents: { getProvider: (name) => (name === 'spawn' ? { name } : undefined) },
      tools,
      logger,
      systemPrompt: {
        getSectionOrder: (name) => ({ TOOL_SUBAGENT: 2800, DEPLOYMENT_PERSONA_PREFIX: 0 })[name],
        section() {
          calls.sections += 1;
          return () => {};
        },
      },
      effect(fn) {
        return fn();
      },
    },
  };
  return { agent, calls };
}

/** Names covering every allow-list decision branch (see per-test comments). */
const MIXED_REGISTRY = [
  'read', // builtin candidate → kept
  'write', // builtin write-class → dropped
  'bash', // builtin write-class → dropped
  DELEGATE_TOOL_NAME, // re-delegation → dropped
  'list_mcp_resources', // MCP resource tool, but NOT mcp__-prefixed → dropped
  'read_image', // builtin candidate → kept
  'modlens_read_image', // plugin query tool candidate → kept
  'mcp__github__get_file_contents', // MCP query tool, service allowed under 'all' → kept
  'mcp__github__create_issue', // MCP write-class → dropped
  'mcp__web-archive__search_pages', // MCP query tool → kept under 'all'
  'mcp__web-archive__delete_page', // MCP write-class → dropped
  'mcp__zotero__zotero_search_items', // allowed service, but the tool part ('zotero_search_items') carries NO query prefix → dropped
  'mcp__context7__resolve-library-id', // no query prefix, but always-query service → kept
];

const sorted = (list) => [...list].sort();

// ---------------------------------------------------------------------------
// config.js: always-query services + the shared normalizer

test('ALWAYS_QUERY_SERVICES covers Context7 and sequential-thinking, case-insensitively', () => {
  assert.deepEqual(sorted(ALWAYS_QUERY_SERVICES), ['context7', 'sequential-thinking']);
  assert.equal(isAlwaysQueryService('context7'), true);
  assert.equal(isAlwaysQueryService('Context7'), true);
  assert.equal(isAlwaysQueryService('sequential-thinking'), true);
  assert.equal(isAlwaysQueryService('Sequential-Thinking'), true);
  assert.equal(isAlwaysQueryService('github'), false);
  assert.equal(isAlwaysQueryService('zotero'), false);
  assert.equal(isAlwaysQueryService(''), false);
  assert.equal(isAlwaysQueryService(undefined), false);
  assert.equal(isAlwaysQueryService(42), false);
});

test('normalizeExternalTools: only "all" or all-string arrays survive; the rest → "all"', () => {
  assert.equal(normalizeExternalTools('all'), 'all');
  assert.deepEqual(normalizeExternalTools(['github', 'zotero']), ['github', 'zotero']);
  assert.deepEqual(normalizeExternalTools([]), []);
  // Malformed shapes degrade to 'all' — the permissive default.
  assert.equal(normalizeExternalTools(undefined), 'all');
  assert.equal(normalizeExternalTools('github'), 'all');
  assert.equal(normalizeExternalTools(['github', 42]), 'all');
  assert.equal(normalizeExternalTools(42), 'all');
  // The returned array is a copy: mutating it cannot corrupt the stored value.
  const stored = ['github'];
  const copy = normalizeExternalTools(stored);
  copy.push('zotero');
  assert.deepEqual(stored, ['github']);
});

// ---------------------------------------------------------------------------
// delegation.js: candidate list + pure allow-list computation

test('READ_ONLY_TOOL_CANDIDATES: read-only builtins only — no write/exec/re-delegate/MCP-resource tools', () => {
  for (const forbidden of ['write', 'edit', 'bash', 'powershell', DELEGATE_TOOL_NAME, 'subagent', 'schedule_create', 'create_goal', 'config_backup', 'dsh_browser_open', 'list_mcp_resources', 'read_mcp_resource']) {
    assert.equal(READ_ONLY_TOOL_CANDIDATES.includes(forbidden), false, `must not contain ${forbidden}`);
  }
  for (const required of ['read', 'read_image', 'glob', 'grep', 'web_fetch', 'web_search', 'skill', 'working_directory']) {
    assert.equal(READ_ONLY_TOOL_CANDIDATES.includes(required), true, `must contain ${required}`);
  }
});

test('readonlyAllowList: builtin candidates ∩ registry, plus query-class tools of allowed MCP services', () => {
  const allow = readonlyAllowList(MIXED_REGISTRY, 'all');
  assert.deepEqual(sorted(allow), sorted([
    'read',
    'read_image',
    'modlens_read_image',
    'mcp__github__get_file_contents',
    'mcp__web-archive__search_pages',
    'mcp__context7__resolve-library-id', // always-query service bypasses the prefix rule
  ]));
  // zotero is a perfectly ordinary allowed service, but none of its tool
  // names carries a query prefix ('zotero_search_items' starts with the
  // tool's own domain word) — nothing leaks in without an explicit prefix or
  // an ALWAYS_QUERY_SERVICES entry.
  assert.equal(allow.includes('mcp__zotero__zotero_search_items'), false);
});

test('readonlyAllowList: externalTools list keeps only the listed services; [] keeps none', () => {
  const githubOnly = readonlyAllowList(MIXED_REGISTRY, ['github']);
  assert.deepEqual(sorted(githubOnly), sorted([
    'read',
    'read_image',
    'modlens_read_image',
    'mcp__github__get_file_contents',
  ]));

  const archiveOnly = readonlyAllowList(MIXED_REGISTRY, ['web-archive']);
  assert.deepEqual(sorted(archiveOnly), sorted([
    'read',
    'read_image',
    'modlens_read_image',
    'mcp__web-archive__search_pages',
  ]));

  const none = readonlyAllowList(MIXED_REGISTRY, []);
  assert.deepEqual(sorted(none), sorted(['read', 'read_image', 'modlens_read_image']));
});

test('readonlyAllowList: malformed externalTools degrades to "all"; service ids match case-sensitively', () => {
  for (const malformed of [undefined, 'github', 42, ['github', null]]) {
    const allow = readonlyAllowList(['read', 'mcp__web-archive__search_pages'], malformed);
    assert.deepEqual(sorted(allow), sorted(['read', 'mcp__web-archive__search_pages']));
  }
  // The stored list ['Web-Archive'] does not match service id 'web-archive' —
  // ids flow verbatim from the same service snapshot on both sides, so exact match.
  const caseMismatch = readonlyAllowList(['read', 'mcp__web-archive__search_pages'], ['Web-Archive']);
  assert.deepEqual(caseMismatch, ['read']);
});

test('readonlyAllowList: tolerates garbage name inputs', () => {
  assert.deepEqual(readonlyAllowList(undefined, 'all'), []);
  assert.deepEqual(readonlyAllowList('read', 'all'), []);
  assert.deepEqual(readonlyAllowList([42, null, '', 'read'], 'all'), ['read']);
});

test('readonlyAllowList: the MCP query predicate is config.isQueryToolName, not a reimplementation', () => {
  // Cross-check the predicate the allow list relies on (spec F: one shared notion).
  assert.equal(isQueryToolName('mcp__web-archive__search_pages'), true);
  assert.equal(isQueryToolName('mcp__web-archive__delete_page'), false);
  assert.equal(isQueryToolName('mcp__zotero__zotero_search_items'), false); // tool part starts with 'zotero'
  assert.equal(isQueryToolName('mcp__context7__resolve-library-id'), false); // always-query list covers it instead
});

// ---------------------------------------------------------------------------
// restrictReadOnlyChild: the mask application seam

test('restrictReadOnlyChild: restricts the child scope with the computed allow list', () => {
  const { agent, calls } = makeMaskedAgent({ names: MIXED_REGISTRY });
  restrictReadOnlyChild(agent, ['github']);
  assert.equal(calls.restrict.length, 1);
  const filter = calls.restrict[0];
  assert.deepEqual(Object.keys(filter), ['allow']);
  assert.deepEqual(sorted(filter.allow), sorted([
    'read',
    'read_image',
    'modlens_read_image',
    'mcp__github__get_file_contents',
  ]));
});

test('restrictReadOnlyChild: the 0.3.x getAll enumeration drives the same allow mask', () => {
  const calls = { restrict: [] };
  const agent = {
    id: 'slim-030',
    session: { header: { parentSession: 'parent-1', origin: 'subagent' } },
    ctx: {
      tools: {
        // 0.3.x shape: definitions() is gone (tool-registry-roots);
        // getAll() returns the selected root's registrations.
        getAll(scope) {
          return MIXED_REGISTRY.map((name) => ({ name, description: '', schema: {} }));
        },
        restrict(filter) {
          calls.restrict.push(filter);
          return () => {};
        },
      },
    },
  };
  restrictReadOnlyChild(agent, ['github']);
  assert.equal(calls.restrict.length, 1, 'the mask applies on the 0.3.x tools surface');
  assert.deepEqual(sorted(calls.restrict[0].allow), sorted([
    'read',
    'read_image',
    'modlens_read_image',
    'mcp__github__get_file_contents',
  ]));
});

test('restrictReadOnlyChild: a throwing getAll (no selected root) hides everything without crashing', () => {
  const calls = { restrict: [] };
  const agent = {
    id: 'slim-030-empty',
    session: { header: { parentSession: 'parent-1', origin: 'subagent' } },
    ctx: {
      tools: {
        // 0.3.x `getAll()` THROWS while the scope has no selected root;
        // an unreadable registry means an empty surface, not an error.
        getAll() {
          throw new Error('TOOL_REGISTRY_UNAVAILABLE: no selected root');
        },
        restrict(filter) {
          calls.restrict.push(filter);
          return () => {};
        },
      },
    },
  };
  restrictReadOnlyChild(agent, 'all');
  assert.deepEqual(calls.restrict, [{ allow: [] }], 'an unreadable registry is an empty allow mask, not a crash');
});

test('restrictReadOnlyChild: undefined externalTools (older callers) degrades to "all"', () => {
  const { agent, calls } = makeMaskedAgent({ names: ['read', 'mcp__web-archive__search_pages'] });
  restrictReadOnlyChild(agent, undefined);
  assert.deepEqual(sorted(calls.restrict[0].allow), sorted(['read', 'mcp__web-archive__search_pages']));
});

test('restrictReadOnlyChild: silent no-op without a tools service (minimal fake hosts keep working)', () => {
  assert.doesNotThrow(() => restrictReadOnlyChild({ id: 'a', ctx: {} }, 'all'));
  assert.doesNotThrow(() => restrictReadOnlyChild({ id: 'a', ctx: { tools: {} } }, 'all'));
  assert.doesNotThrow(() =>
    restrictReadOnlyChild({ id: 'a', ctx: { tools: { definitions: () => [] } } }, 'all'),
  );
  assert.doesNotThrow(() =>
    restrictReadOnlyChild({ id: 'a', ctx: { tools: { getAll: () => [] } } }, 'all'),
  );
  assert.doesNotThrow(() => restrictReadOnlyChild(undefined, 'all'));
});

test('restrictReadOnlyChild: one retry against a fresh registry when restrict rejects unknown names', () => {
  let restrictCalls = 0;
  const { agent, calls } = makeMaskedAgent({
    names: ['read', 'ghost-tool'], // 'ghost-tool' vanishes between reads
    restrictImpl(filter, rec) {
      restrictCalls += 1;
      if (restrictCalls === 1) throw new Error('tools.restrict() names unknown global tool(s) "ghost-tool"');
      rec.restrict.push(filter);
    },
  });
  // Definitions drop the ghost after the first read, mirroring the race.
  const tools = agent.ctx.tools;
  const realDefinitions = tools.definitions.bind(tools);
  let reads = 0;
  tools.definitions = () => {
    reads += 1;
    return reads === 1 ? realDefinitions() : realDefinitions().filter((t) => t.name !== 'ghost-tool');
  };
  restrictReadOnlyChild(agent, 'all');
  assert.equal(restrictCalls, 2, 'first call rejected, retry succeeded');
  assert.deepEqual(calls.restrict[0].allow, ['read'], 'the retry recomputed against the fresh registry');
});

test('restrictReadOnlyChild: a second failure is swallowed, not thrown into agent creation', () => {
  const { agent, calls } = makeMaskedAgent({
    names: ['read'],
    restrictImpl() {
      throw new Error('tools.restrict() names unknown global tool(s) "read"');
    },
  });
  assert.doesNotThrow(() => restrictReadOnlyChild(agent, 'all'));
  assert.equal(calls.restrict.length, 0);
});

// ── Tool-level exceptions: deny > allow > confirmed > predicate, service gate first ──
// Spec: .scratch/external-tool-exceptions/spec.md (Q6). The service gate
// (externalTools) stays ahead of everything; inside it a per-tool exception
// wins over both the confirmed policy and the query predicate.

test('readonlyAllowList: exceptions deny or allow individual tools after the service gate', () => {
  const registry = ['read', 'mcp__github__list_issues', 'mcp__github__create_issue', 'mcp__internal__deploy_site'];
  assert.deepEqual(sorted(readonlyAllowList(registry, 'all')), sorted(['read', 'mcp__github__list_issues']), 'baseline all-mode: predicate only');
  // deny beats the confirmed policy FOR THAT TOOL — but the policy stays
  // service-wide, so the other github tools remain allowed.
  assert.deepEqual(
    sorted(readonlyAllowList(registry, ['github'], { github: 'read-only' }, { 'mcp__github__list_issues': 'deny' })),
    sorted(['read', 'mcp__github__create_issue']),
  );
  // …and beats the predicate, while allow rescues a predicate miss.
  assert.deepEqual(
    sorted(readonlyAllowList(registry, 'all', {}, { 'mcp__github__list_issues': 'deny', 'mcp__github__create_issue': 'allow' })),
    sorted(['read', 'mcp__github__create_issue']),
  );
  // An allow is still bound by the service gate: github unchecked → nothing.
  assert.deepEqual(
    sorted(readonlyAllowList(registry, [], { github: 'read-only' }, { 'mcp__github__create_issue': 'allow' })),
    ['read'],
  );
  // A malformed verdict value reads as no exception (case-sensitive strict).
  assert.deepEqual(
    sorted(readonlyAllowList(registry, 'all', {}, { 'mcp__github__list_issues': 'ALLOW' })),
    sorted(['read', 'mcp__github__list_issues']),
  );
});

test('restrictReadOnlyChild: tool exceptions pass through as the fourth argument', () => {
  const { agent, calls } = makeMaskedAgent({
    names: ['read', 'mcp__github__list_issues', 'mcp__github__create_issue'],
  });
  restrictReadOnlyChild(agent, ['github'], {}, { 'mcp__github__create_issue': 'allow' });
  assert.deepEqual(
    sorted(calls.restrict[0].allow),
    sorted(['read', 'mcp__github__list_issues', 'mcp__github__create_issue']),
  );
});

// ---------------------------------------------------------------------------
// agent/created wiring: masks reach plugin-spawned read-only children only

test('agent/created: an explorer child gets the role section AND the allow mask', () => {
  assert.equal(SPECIALISTS.explorer.readOnly, true, 'explorer is a read-only specialist');
  const { ctx } = makePluginCtx();
  const delegation = wireDelegation(ctx, configStub());
  delegation.reserveChild('slim-abc', 'explorer', ['github']);
  const { agent, calls } = makeMaskedAgent({
    id: 'slim-abc',
    names: ['read', 'write', 'mcp__github__get_file_contents', 'mcp__github__create_issue'],
  });
  ctx.emit('agent/created', { agent });
  assert.equal(calls.sections, 1, 'role section attached');
  assert.equal(calls.restrict.length, 2, 'allow mask + spawn deny mask');
  assert.deepEqual(sorted(calls.restrict[0].allow), sorted(['read', 'mcp__github__get_file_contents']));
  assert.deepEqual(calls.restrict[1].deny, ['subagent', 'subagent_fork', 'workflow']);
});

test('agent/created: designer/fixer children get the section and ONLY the spawn deny mask', () => {
  for (const code of ['designer', 'fixer']) {
    assert.notEqual(SPECIALISTS[code]?.readOnly, true, `${code} is not read-only`);
    const { ctx } = makePluginCtx();
    const delegation = wireDelegation(ctx, configStub());
    delegation.reserveChild('slim-abc', code, 'all');
    const { agent, calls } = makeMaskedAgent({ id: 'slim-abc', names: MIXED_REGISTRY });
    ctx.emit('agent/created', { agent });
    assert.equal(calls.sections, 1, `${code}: role section attached`);
    assert.equal(calls.restrict.length, 1, `${code}: only the leaf mask`);
    assert.deepEqual(calls.restrict[0].deny, ['subagent', 'subagent_fork', 'workflow']);
  }
});

test('agent/created: an oracle child with "all" keeps query-class tools of every connected service', () => {
  assert.equal(SPECIALISTS.oracle.readOnly, true);
  const { ctx } = makePluginCtx();
  const delegation = wireDelegation(ctx, configStub());
  delegation.reserveChild('slim-abc', 'oracle', 'all');
  const { agent, calls } = makeMaskedAgent({ id: 'slim-abc', names: MIXED_REGISTRY });
  ctx.emit('agent/created', { agent });
  assert.equal(calls.restrict.length, 2, 'allow mask + spawn deny mask');
  assert.deepEqual(sorted(calls.restrict[0].allow), sorted([
    'read',
    'read_image',
    'modlens_read_image',
    'mcp__github__get_file_contents',
    'mcp__web-archive__search_pages',
    'mcp__context7__resolve-library-id',
  ]));
  assert.deepEqual(calls.restrict[1].deny, ['subagent', 'subagent_fork', 'workflow']);
});

test('agent/created: children with only the legacy register-only tools fake stay untouched', () => {
  const { ctx } = makePluginCtx();
  const delegation = wireDelegation(ctx, configStub());
  delegation.reserveChild('slim-abc', 'observer', 'all');
  const attached = { tools: [], sections: [] };
  const agent = {
    id: 'slim-abc',
    session: { header: { parentSession: 'parent-1', origin: 'subagent' } },
    ctx: {
      tools: { register: (tool) => (attached.tools.push(tool), () => {}) },
      systemPrompt: {
        getSectionOrder: (name) => ({ TOOL_SUBAGENT: 2800, DEPLOYMENT_PERSONA_PREFIX: 0 })[name],
        section: (section) => (attached.sections.push(section), () => {}),
      },
      effect(fn) {
        return fn();
      },
    },
  };
  ctx.emit('agent/created', { agent });
  assert.equal(attached.sections.length, 1, 'role section still attached');
  assert.equal(attached.tools.length, 0, 'no tool registration');
});

test('agent/created: non-plugin children are never restricted', () => {
  // A delegated child with a parent header we did not spawn: gets nothing.
  {
    const { ctx } = makePluginCtx();
    wireDelegation(ctx, configStub());
    const { agent, calls } = makeMaskedAgent({ id: 'agent-child', parentless: false, names: MIXED_REGISTRY });
    ctx.emit('agent/created', { agent });
    assert.equal(calls.sections, 0);
    assert.equal(calls.restrict.length, 0);
    assert.equal(calls.registered.length, 0);
  }
  // A main session (parent-less, not ours): gets the parent surface plus the
  // 专家委派优先 spawn mask — `subagent`, `subagent_fork` and `workflow` all
  // hidden (widened 2026-12-20).
  {
    const { ctx } = makePluginCtx();
    wireDelegation(ctx, configStub());
    const { agent, calls } = makeMaskedAgent({ id: 'agent-main', parentless: true, names: MIXED_REGISTRY });
    ctx.emit('agent/created', { agent });
    assert.equal(calls.sections > 0, true, 'parent surface sections attached');
    assert.deepEqual(calls.restrict.map((f) => f.deny), [['subagent'], ['subagent_fork'], ['workflow']], 'one per-tool spawn mask each');
    assert.equal(calls.registered.includes(DELEGATE_TOOL_NAME), true, 'orchestrator registered');
  }

  // 专家委派优先 off: the main session keeps the generic `subagent` tool.
  {
    const { ctx } = makePluginCtx();
    wireDelegation(ctx, configStub({ specialistsFirst: false }));
    const { agent, calls } = makeMaskedAgent({ id: 'agent-main', parentless: true, names: MIXED_REGISTRY });
    ctx.emit('agent/created', { agent });
    assert.equal(calls.restrict.length, 0, 'no spawn mask when specialists-first is off');
    assert.equal(calls.registered.includes(DELEGATE_TOOL_NAME), true);
  }
});

// Per-tool degrade: a host that rejects a restriction naming an unregistered
// tool must not lose the masks for the spawn tools it does have — the
// widened mask is three independent restricts, never one combined call.
test('spawn mask: an unregistered spawn tool degrades alone, the others stay masked', () => {
  const { ctx } = makePluginCtx();
  wireDelegation(ctx, configStub());
  const rejectWorkflow = (filter, calls) => {
    if (filter.deny[0] === 'workflow') throw new Error('host rejects a restriction naming an unregistered tool');
    calls.restrict.push(filter);
    return () => calls.lifted.push(filter);
  };
  const { agent, calls } = makeMaskedAgent({ id: 'agent-main', parentless: true, names: MIXED_REGISTRY, restrictImpl: rejectWorkflow });
  ctx.emit('agent/created', { agent });
  assert.deepEqual(calls.restrict.map((f) => f.deny), [['subagent'], ['subagent_fork']], 'workflow alone is degraded');
});

// Ticket 06 ④: a degrade is observable exactly once per tool — the warn fires
// on the first restrict failure and stays quiet on later syncs of the same
// wireDelegation scope, while the rest of the surface (orchestrator tool and
// the other two masks) mounts untouched.
test('spawn mask: a degraded tool warns once per tool and the surface still mounts', () => {
  const { ctx } = makePluginCtx();
  const { state, stub } = (() => {
    const s = { enabled: true, specialistsFirst: true };
    return { state: s, stub: configAccessors(s) };
  })();
  wireDelegation(ctx, stub);
  const warns = [];
  const rejectWorkflow = (filter, calls) => {
    if (filter.deny[0] === 'workflow') throw new Error('host rejects a restriction naming an unregistered tool');
    calls.restrict.push(filter);
    return () => calls.lifted.push(filter);
  };
  const { agent, calls } = makeMaskedAgent({
    id: 'agent-main',
    parentless: true,
    names: MIXED_REGISTRY,
    restrictImpl: rejectWorkflow,
    logger: { warn: (message) => warns.push(message) },
  });
  ctx.emit('agent/created', { agent });
  assert.equal(warns.length, 1, 'one warn for the degraded tool');
  assert.ok(warns[0].includes('spawn mask') && warns[0].includes('"workflow"'), 'the warn names the mask seam and the tool');
  assert.equal(calls.registered.includes(DELEGATE_TOOL_NAME), true, 'the orchestrator tool still mounts');

  // Flip off/on to force a fresh sync: workflow degrades again, but the
  // per-tool warn dedupe keeps the log quiet.
  state.specialistsFirst = false;
  ctx.emit('loader/volatile-update', {});
  state.specialistsFirst = true;
  ctx.emit('loader/volatile-update', {});
  assert.equal(warns.length, 1, 'still exactly one warn across syncs');
  assert.equal(calls.restrict.length, 4, 'subagent and subagent_fork re-applied (2 + 2)');
});
// 专家委派优先: a main session created while delegation is off must be
// mounted when the feature is switched on (no plugin re-registration).
test('delegation off at creation: switch-on mounts the session and its spawn mask live', () => {
  const { ctx } = makePluginCtx();
  const { state, stub } = mutableConfig({ enabled: false, specialistsFirst: true });
  wireDelegation(ctx, stub);
  const { agent, calls } = makeMaskedAgent({ id: 'agent-main', parentless: true, names: MIXED_REGISTRY });
  ctx.emit('agent/created', { agent });
  assert.equal(calls.registered.length, 0, 'nothing registered while delegation is off');
  assert.equal(calls.restrict.length, 0, 'no spawn mask while delegation is off');

  state.enabled = true;
  ctx.emit('loader/volatile-update', {});
  assert.equal(calls.registered.includes(DELEGATE_TOOL_NAME), true, 'surface mounted on switch-on');
  assert.deepEqual(calls.restrict.map((f) => f.deny), [['subagent'], ['subagent_fork'], ['workflow']], 'spawn mask applied with the surface, one restrict per tool');

  state.specialistsFirst = false;
  ctx.emit('loader/volatile-update', {});
  assert.equal(calls.lifted.length, 3, 'all three masks lifted when specialists-first flips off');
  state.specialistsFirst = true;
  ctx.emit('loader/volatile-update', {});
  assert.equal(calls.restrict.length, 6, 'all three masks re-applied when specialists-first flips on');
});

test('master switch off lifts the spawn mask live and back on re-applies it', () => {
  const { ctx } = makePluginCtx();
  const { state, stub } = mutableConfig({ enabled: true, specialistsFirst: true });
  wireDelegation(ctx, stub);
  const { agent, calls } = makeMaskedAgent({ id: 'agent-main', parentless: true, names: MIXED_REGISTRY });
  ctx.emit('agent/created', { agent });
  assert.equal(calls.restrict.length, 3);

  state.enabled = false;
  ctx.emit('loader/volatile-update', {});
  assert.equal(calls.lifted.length, 3, 'master off lifts all three masks live');

  state.enabled = true;
  ctx.emit('loader/volatile-update', {});
  assert.equal(calls.restrict.length, 6, 'master back on re-applies the masks');
});
