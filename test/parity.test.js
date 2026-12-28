// Parity test (ticket 02 + 03): config.js (host copy) and the verbatim mirror
// of the same pure layer inside client.js must behave identically. The client
// half cannot import ESM — it is a classic script with the pure layer
// duplicated inside — so a drift between the two copies would silently change
// what the user sees versus what gets written. This file loads both halves the
// way production does and compares them function-by-function over a battery of
// shared inputs (defaults, garbage repair, every action shape, write plans).

import test from 'node:test';
import assert from 'node:assert/strict';

import * as host from '../config.js';
import { loadClientHalf, materialize } from './helpers/client-module.js';
import { fakeRequire } from './helpers/fake-require.js';
import { dom } from './helpers/dom.js';

// Materializing the factory requires the page realm (stylesheet injection).
const client = loadClientHalf();
client.exposePageGlobals({ window: dom.window, document: dom.document });
const mod = materialize(client.registrations[0], fakeRequire);
const mirrored = mod.__test;

// Every function the parity contract covers, host and mirror side by side.
const PAIRED = [
  'defaultAssignment',
  'factoryScheme',
  'defaultConfig',
  'normalizeAssignment',
  'normalizeConfig',
  'normalizeMainFallbacks',
  'activeSchemeOf',
  'validateSchemeName',
  'nextSchemeId',
  'createSchemeFrom',
  'applyAction',
  'planWrite',
  'isModelRef',
  'isPlainObject',
  'cloneJson',
  // ticket 04: catalog normalization + availability/tier helpers.
  'normalizeCatalogView',
  'findCatalogModel',
  'modelAvailability',
  'effortTiers',
  // ticket 05: external-tools picker — the query-class predicate and its
  // service-snapshot derivations are shared with the ticket 08 whitelist
  // layer, so both copies must agree exactly.
  'isQueryToolName',
  'normalizeServiceSnapshot',
  'normalizeExternalToolPolicies',
  'serviceReadOnlyness',
  'isAlwaysQueryService',
  'usableServiceNames',
  'externalToolsState',
  'explicitListEqualsUsable',
  'serviceRows',
  'toggleExternalService',
  // 工具级例外 (spec Q5/Q6): the per-tool exception layer is pure and
  // mirrored — both copies must agree on normalization, toggling, the
  // default-reason lookup, staleness and the popover rows.
  'normalizeExternalToolExceptions',
  'toggleToolException',
  'toolDefaultReason',
  'staleToolExceptions',
  'toolRowsForService',
  // ticket 10: vision markers — the endpoint payload hardening and the
  // catalog×vision merge are pure and mirrored, so both copies must agree.
  'normalizeVisionView',
  'mergeVisionIntoCatalog',
];

// Both halves evaluate in separate realms (the vm classic script vs this ESM
// module), so their plain objects carry different Object.prototype identities
// and deepStrictEqual rejects cross-realm comparisons on structure. The parity
// contract is about the serialized settings document, so compare canonical
// JSON. (Configs never carry undefined values, so the round-trip is total.)
const json = (value) => JSON.parse(JSON.stringify(value));
const same = (a, b, message) => assert.deepEqual(json(a), json(b), message);

test('the mirror exposes every paired pure function under __test', () => {
  for (const name of PAIRED) {
    assert.equal(typeof mirrored?.[name], 'function', `client __test must expose ${name}`);
    assert.equal(typeof host[name], 'function', `config.js must export ${name}`);
  }
  same(mirrored.AGENT_IDS, host.AGENT_IDS);
  assert.equal(mirrored.FACTORY_SCHEME_ID, host.FACTORY_SCHEME_ID);
  assert.equal(mirrored.SCHEME_NAME_MAX, host.SCHEME_NAME_MAX, 'SCHEME_NAME_MAX parity (ticket 03)');
  // ticket 05 constants: the mcp prefix, the query-class prefixes (shared with
  // the ticket 08 whitelist) and the read-only agent ids (spec D).
  same(mirrored.QUERY_TOOL_PREFIXES, host.QUERY_TOOL_PREFIXES);
  same(mirrored.READ_ONLY_AGENT_IDS, host.READ_ONLY_AGENT_IDS);
  assert.equal(mirrored.MCP_TOOL_PREFIX, host.MCP_TOOL_PREFIX);
  // ADR 0005: the delegation-strategy tier list mirrors too.
  same(mirrored.DELEGATION_STRATEGIES, host.DELEGATION_STRATEGIES);
});

// Shared inputs: representative valid, degraded, and hostile states.
const INPUTS = [
  undefined,
  null,
  42,
  'garbage',
  {},
  defaultShape(),
  { enabled: false },
  { enabled: 0, activeScheme: 9 },
  // ADR 0005: an unknown tier normalizes to balanced in both halves.
  { delegationStrategy: 'loud' },
  { schemes: [] },
  { schemes: [{ id: 'x' }], activeScheme: 'x' },
  { schemes: [{ id: 'x', name: 7, specialists: 'nope' }], activeScheme: 'x' },
  {
    schemes: [
      { id: 'a', future: 1, specialists: { explorer: { enabled: false, extra: 'kept' }, broken: 2 } },
      { id: 'a', name: 'dup' },
      { id: 'b', specialists: { stranger: { any: true }, fixer: { model: { provider: 'p', model: 'm' }, externalTools: ['a'] } } },
    ],
    activeScheme: 'ghost',
  },
  { schemes: [{ id: 'default', specialists: {} }], extraTopLevel: 'ignored-by-derivation' },
  // ticket 03: a multi-scheme config with case-variant names, used by both the
  // action battery below and the dedicated name-validation battery.
  {
    schemes: [
      { id: 'default' },
      { id: 'a', name: 'Alpha', specialists: { explorer: { enabled: false } } },
      { id: 'b', name: 'alpha' },
      { id: 'c', name: ' ' },
    ],
    activeScheme: 'a',
  },
  {
    schemes: [{ id: 'default' }, { id: 'scheme-1' }, { id: 'scheme-3' }],
    activeScheme: 'scheme-1',
  },
  // ADR 0013: the main-session fallback chain — repair, placeholders, and the
  // over-limit truncation must converge identically in both halves.
  { mainFallbacks: [{ provider: 'p1', model: 'm1', effort: 'high' }] },
  { mainFallbacks: [{ provider: 9, model: 'm2' }, 'junk', { provider: 'p3', model: 'm3' }, { provider: 'p4', model: 'm4' }] },
  { mainFallbacks: 'nope' },
];

function defaultShape() {
  return {
    enabled: true,
    activeScheme: 'default',
    schemes: [{ id: 'default', specialists: { explorer: { enabled: true, model: 'inherit', effort: 'default', externalTools: 'all' } } }],
  };
}

// Actions: valid toggles for every agent in both directions plus the invalid shapes.
const ACTIONS = [
  undefined,
  null,
  'toggleMaster',
  { type: 'toggleMaster' },
  { type: 'toggleMaster', value: false },
  { type: 'toggleMaster', value: true },
  { type: 'toggleMaster', value: 'no' },
  ...['explorer', 'oracle', 'designer', 'fixer', 'observer'].flatMap((agent) => [
    { type: 'toggleSpecialist', agent, value: false },
    { type: 'toggleSpecialist', agent, value: true },
  ]),
  { type: 'toggleSpecialist', agent: 'chief', value: true },
  { type: 'toggleSpecialist', agent: 'explorer', value: 'yes' },
  { type: 'toggleSpecialist' },
  // ADR 0005: the delegation-strategy action — three legal tiers plus hostile
  // shapes (unknown tier, non-string, missing value).
  ...['conservative', 'balanced', 'aggressive'].map((id) => ({ type: 'setDelegationStrategy', value: id })),
  { type: 'setDelegationStrategy', value: 'loud' },
  { type: 'setDelegationStrategy', value: 42 },
  { type: 'setDelegationStrategy' },
  // ticket 03: scheme actions — select, create, rename, delete — in valid and
  // hostile shapes.
  { type: 'selectScheme', id: 'a' },
  { type: 'selectScheme', id: 'default' },
  { type: 'selectScheme', id: 'ghost' },
  { type: 'selectScheme', id: 7 },
  { type: 'selectScheme' },
  { type: 'createScheme', name: 'Gamma' },
  { type: 'createScheme', name: '  Gamma  ' },
  { type: 'createScheme', name: 'ALPHA' },
  { type: 'createScheme', name: 'alpha' },
  { type: 'createScheme', name: '   ' },
  { type: 'createScheme', name: '' },
  { type: 'createScheme', name: 'x'.repeat(41) },
  { type: 'createScheme', name: 'x'.repeat(40) },
  { type: 'createScheme', name: 42 },
  { type: 'createScheme' },
  { type: 'renameScheme', id: 'a', name: 'Renamed' },
  { type: 'renameScheme', id: 'a', name: 'alpha' },
  { type: 'renameScheme', id: 'a', name: 'Alpha' },
  { type: 'renameScheme', id: 'default', name: 'Nope' },
  { type: 'renameScheme', id: 'ghost', name: 'X' },
  { type: 'renameScheme', name: 'X' },
  { type: 'deleteScheme', id: 'a' },
  { type: 'deleteScheme', id: 'default' },
  { type: 'deleteScheme', id: 'ghost' },
  { type: 'deleteScheme' },
  // ticket 04: model + effort selection — valid and hostile shapes. `inherit`
  // is the only non-object model value; effort writes are rejected while the
  // model still follows the main session (spec H).
  { type: 'selectModel', agent: 'explorer', model: 'inherit' },
  { type: 'selectModel', agent: 'observer', model: { provider: 'p', model: 'm' } },
  { type: 'selectModel', agent: 'fixer', model: { provider: 1, model: 'm' } },
  { type: 'selectModel', agent: 'fixer', model: 'openai/gpt-6' },
  { type: 'selectModel', agent: 'chief', model: 'inherit' },
  { type: 'selectModel', agent: 'explorer' },
  { type: 'selectModel', model: 'inherit' },
  { type: 'selectModel' },
  { type: 'selectEffort', agent: 'explorer', effort: 'high' },
  { type: 'selectEffort', agent: 'explorer', effort: 'default' },
  { type: 'selectEffort', agent: 'explorer', effort: '' },
  { type: 'selectEffort', agent: 'explorer', effort: 7 },
  { type: 'selectEffort', agent: 'chief', effort: 'high' },
  { type: 'selectEffort' },
  // ticket 05: fallback chain writes — same shape-only validation as the
  // primary route; locked while the primary model follows (group lock), and
  // each entry's effort additionally while that entry's model is unset.
  { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: 'inherit' },
  { type: 'selectFallbackModel', agent: 'observer', index: 0, model: { provider: 'p', model: 'm' } },
  { type: 'selectFallbackModel', agent: 'fixer', index: 0, model: { provider: 1, model: 'm' } },
  { type: 'selectFallbackModel', agent: 'fixer', index: 0, model: 'openai/gpt-6' },
  { type: 'selectFallbackModel', agent: 'chief', index: 0, model: { provider: 'p', model: 'm' } },
  { type: 'selectFallbackModel', agent: 'explorer', index: -1, model: { provider: 'p', model: 'm' } },
  { type: 'selectFallbackModel', agent: 'explorer', index: 7, model: { provider: 'p', model: 'm' } },
  { type: 'selectFallbackModel', agent: 'explorer' },
  { type: 'selectFallbackModel' },
  { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'high' },
  { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'default' },
  { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: '' },
  { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 7 },
  { type: 'selectFallbackEffort', agent: 'chief', index: 0, effort: 'high' },
  { type: 'selectFallbackEffort', agent: 'explorer', index: 9, effort: 'high' },
  { type: 'selectFallbackEffort' },
  { type: 'addFallback', agent: 'explorer' },
  { type: 'addFallback', agent: 'chief' },
  { type: 'removeFallback', agent: 'explorer', index: 0 },
  { type: 'removeFallback', agent: 'explorer', index: -2 },
  { type: 'removeFallback' },
  // ticket 05: explicit external-tools list writes — read-only agents accept
  // them (spec D), designer/fixer/chief and garbage shapes are rejected. The
  // value is a service-id list, stored verbatim (shape-checked only).
  { type: 'selectExternalTools', agent: 'explorer', value: [] },
  { type: 'selectExternalTools', agent: 'oracle', value: ['github', 'fetch'] },
  { type: 'selectExternalTools', agent: 'explorer', value: 'all' },
  { type: 'selectExternalTools', agent: 'designer', value: [] },
  { type: 'selectExternalTools', agent: 'chief', value: [] },
  { type: 'selectExternalTools', agent: 'ghost', value: [] },
  { type: 'selectExternalTools', value: [] },
  { type: 'selectExternalTools', agent: 'explorer', value: ['github', 7] },
  // ticket 05 addendum: the per-service classification confirmation. Only
  // 'read-only' is a storable policy; 'auto' withdraws it. Anything else —
  // unknown service ids, wrong modes, garbage shapes — is rejected.
  { type: 'setExternalPolicy', id: 'zotero', mode: 'read-only' },
  { type: 'setExternalPolicy', id: 'github', mode: 'auto' },
  { type: 'setExternalPolicy', id: 'linear', mode: 'read-only' },
  { type: 'setExternalPolicy', id: 'zotero', mode: 'write' },
  { type: 'setExternalPolicy', id: '', mode: 'read-only' },
  { type: 'setExternalPolicy', id: 7, mode: 'read-only' },
  { type: 'setExternalPolicy', mode: 'read-only' },
  // external-tool-exceptions: per-tool allow/deny over the read-only mask.
  // Exact `mcp__<service>__<tool>` names only, verdict in {'allow','deny',
  // null}; null clears the exception (back to the default verdict).
  { type: 'setToolException', name: 'mcp__github__list_issues', verdict: 'deny' },
  { type: 'setToolException', name: 'mcp__fetch__fetch_url', verdict: 'allow' },
  { type: 'setToolException', name: 'mcp__github__create_issue', verdict: null },
  { type: 'setToolException', name: 'read', verdict: 'allow' },
  { type: 'setToolException', name: '', verdict: 'deny' },
  { type: 'setToolException', name: 'mcp__github__list_issues', verdict: 'yes' },
  { type: 'setToolException', name: 7, verdict: 'allow' },
  { type: 'setToolException', verdict: 'deny' },
  { type: 'unknown' },
];

test('defaults and normalization produce byte-identical results on every input', () => {
  for (const raw of INPUTS) {
    same(mirrored.normalizeConfig(raw), host.normalizeConfig(raw), `normalizeConfig(${JSON.stringify(raw)?.slice(0, 60)})`);
  }
  same(mirrored.defaultAssignment(), host.defaultAssignment());
  same(mirrored.factoryScheme(), host.factoryScheme());
  same(mirrored.defaultConfig(), host.defaultConfig());
  same(
    mirrored.normalizeAssignment({ enabled: 'x', model: { provider: 'p' }, effort: [], externalTools: [1] }),
    host.normalizeAssignment({ enabled: 'x', model: { provider: 'p' }, effort: [], externalTools: [1] }),
  );
  assert.equal(mirrored.isModelRef({ provider: 'a', model: 'b' }), host.isModelRef({ provider: 'a', model: 'b' }));
});

test('activeSchemeOf agrees on every derived config', () => {
  for (const raw of INPUTS) {
    const a = mirrored.normalizeConfig(raw);
    const b = host.normalizeConfig(raw);
    assert.equal(mirrored.activeSchemeOf(a)?.id ?? null, host.activeSchemeOf(b)?.id ?? null);
  }
});

test('applyAction and planWrite agree on every input × action pair', () => {
  for (const raw of INPUTS) {
    for (const action of ACTIONS) {
      const label = `input=${JSON.stringify(raw)?.slice(0, 40)} action=${JSON.stringify(action)}`;
      const nextA = mirrored.applyAction(raw, action);
      const nextB = host.applyAction(raw, action);
      assert.equal(nextA === null, nextB === null, `null-agreement: ${label}`);
      same(nextA, nextB, `applyAction: ${label}`);

      const opsA = mirrored.planWrite(raw, action);
      const opsB = host.planWrite(raw, action);
      assert.equal(opsA === null, opsB === null, `null-agreement: ${label}`);
      same(opsA, opsB, `planWrite: ${label}`);
    }
  }
});

test('both copies repair the same corrupted assignment during a toggle', () => {
  const corrupted = {
    schemes: [{ id: 'default', specialists: { observer: { enabled: 1, model: 0, effort: {}, externalTools: true } } }],
  };
  const action = { type: 'toggleSpecialist', agent: 'observer', value: false };
  const a = mirrored.applyAction(corrupted, action);
  const b = host.applyAction(corrupted, action);
  same(a, b);
  same(a.schemes[0].specialists.observer, {
    enabled: false,
    model: 'inherit',
    effort: 'default',
    fallbacks: [],
    externalTools: 'all',
  });
});

// ── ticket 05: both halves migrate a stored legacy fallback slot identically ──

test('both halves migrate the legacy fallback slot into the list on read', () => {
  const legacy = {
    schemes: [{
      id: 'default',
      specialists: { observer: { fallbackModel: { provider: 'openai', model: 'gpt-5' }, fallbackEffort: 'high' } },
    }],
  };
  const action = { type: 'toggleSpecialist', agent: 'observer', value: false };
  const a = mirrored.applyAction(legacy, action);
  const b = host.applyAction(legacy, action);
  same(a, b);
  same(a.schemes[0].specialists.observer.fallbacks, [{ provider: 'openai', model: 'gpt-5', effort: 'high' }]);
});

// ── ticket 03: scheme CRUD parity ───────────────────────────────────────────

test('validateSchemeName agrees on every name × scheme-list × excludeId triple', () => {
  const schemeLists = [
    [],
    [{ id: 'a', name: 'Alpha' }],
    [{ id: 'a', name: ' Alpha ' }, { id: 'b', name: '写代码' }],
    [{ id: 'a' }, { name: 'NoId' }],
    [{ id: 'a', name: 42 }],
    [null, 'garbage', 42],
    null,
    'garbage',
  ];
  const names = [
    undefined, null, 42, '', '   ', 'Alpha', ' ALPHA ', '写代码',
    'x'.repeat(40), 'x'.repeat(41), ' default ', 0,
  ];
  const excludeIds = [undefined, 'a', 'b', 'zzz'];
  for (const schemes of schemeLists) {
    for (const name of names) {
      for (const excludeId of excludeIds) {
        const a = mirrored.validateSchemeName(name, schemes, excludeId);
        const b = host.validateSchemeName(name, schemes, excludeId);
        assert.equal(a?.ok, b?.ok, `ok-agreement: name=${JSON.stringify(name)} exclude=${excludeId}`);
        same(a, b, `validateSchemeName: name=${JSON.stringify(name)} exclude=${excludeId}`);
      }
    }
  }
});

test('nextSchemeId and createSchemeFrom agree on every input', () => {
  const lists = [
    [],
    [{ id: 'scheme-1' }],
    [{ id: 'scheme-1' }, { id: 'scheme-3' }],
    [{ id: 'default' }, { id: 'scheme-2' }],
    [null, { id: 3 }, 'x', {}],
    'garbage',
  ];
  for (const list of lists) {
    assert.equal(mirrored.nextSchemeId(list), host.nextSchemeId(list), JSON.stringify(list));
  }
  const sources = [
    undefined,
    42,
    { id: 'a', name: 'A', specialists: { explorer: { enabled: false }, extra: { deep: true } } },
  ];
  for (const source of sources) {
    same(mirrored.createSchemeFrom(source, 'scheme-9', 'N'), host.createSchemeFrom(source, 'scheme-9', 'N'));
  }
});

test('scheme actions produce identical configs on the multi-scheme input', () => {
  const raw = INPUTS.find((input) => Array.isArray(input?.schemes) && input.schemes.some((scheme) => scheme?.name === 'alpha'));
  const actions = ACTIONS.filter((action) => typeof action === 'object' && action !== null && ['selectScheme', 'createScheme', 'renameScheme', 'deleteScheme'].includes(action.type));
  assert.ok(actions.length >= 20, 'the battery covers the scheme actions');
  for (const action of actions) {
    const a = mirrored.applyAction(raw, action);
    const b = host.applyAction(raw, action);
    assert.equal(a === null, b === null, `null-agreement: ${JSON.stringify(action)}`);
    same(a, b, `scheme applyAction: ${JSON.stringify(action)}`);
    same(mirrored.planWrite(raw, action), host.planWrite(raw, action), `scheme planWrite: ${JSON.stringify(action)}`);
  }
  // The create-then-edit independence contract holds in both halves: editing
  // the created scheme never leaks into the source scheme.
  const createA = mirrored.applyAction(raw, { type: 'createScheme', name: 'Gamma' });
  const createB = host.applyAction(raw, { type: 'createScheme', name: 'Gamma' });
  same(createA, createB);
  for (const created of [createA.schemes.at(-1), createB.schemes.at(-1)]) {
    created.specialists.explorer.enabled = true;
    created.name = 'mutated';
  }
  same(createA, createB, 'deep-copy independence agrees');
});

// ── ticket 04: model/effort selection + catalog helper parity ───────────────

// Raw catalog payloads in every shape the remote might hand over.
const CATALOG_INPUTS = [
  undefined,
  null,
  42,
  'garbage',
  {},
  { groups: null, failures: null },
  { groups: 'nope', failures: [] },
  { groups: [{}, 42, null], failures: [null, 7] },
  {
    groups: [
      { id: 'openai', name: 'OpenAI', models: [{ id: 'gpt-6', name: 'GPT-6', reasoning: { efforts: [{ id: 'high', name: 'High' }, { id: 'mid', name: 'Mid' }], defaultEffort: 'high' } }] },
      { id: 42, name: 42, models: [{ id: 'x', reasoning: 'nope' }] },
      { id: 'broken', name: 'Broken', models: 'nope' },
      { name: 'no-id' },
    ],
    failures: [{ id: 'p-failed', name: 'Failed Provider', message: 'adapter error' }],
  },
];

test('normalizeCatalogView agrees on every raw catalog input', () => {
  for (const raw of CATALOG_INPUTS) {
    same(
      mirrored.normalizeCatalogView(raw),
      host.normalizeCatalogView(raw),
      `normalizeCatalogView(${JSON.stringify(raw)?.slice(0, 60)})`,
    );
  }
  // The representative payload mirrors the real session catalog projection
  // (catalog.js buildModelCatalog): groups per provider, models carrying a
  // nested `reasoning` { efforts, defaultEffort }, and isolated failures.
  // Extra top-level fields (default, routableProviders) are simply not
  // consumed by this plugin.
  const view = mirrored.normalizeCatalogView({
    default: { provider: 'openai', model: 'gpt-6' },
    routableProviders: ['openai'],
    groups: [
      { id: 'openai', name: 'OpenAI', models: [
        { id: 'gpt-6', name: 'GPT-6', reasoning: { efforts: [{ id: 'high', name: 'High' }, { id: 'mid', name: 'Mid' }], defaultEffort: 'high' } },
        { id: 'gpt-5', name: 'GPT-5' },
      ] },
      { id: 'anthropic', name: 'Anthropic', models: [{ id: 'claude', name: 'Claude', reasoning: { efforts: [{ id: 'max', name: 'Max' }] } }] },
    ],
    failures: [{ id: 'p-failed', name: 'Failed Provider', message: 'adapter error' }],
  });
  same(view.groups.map((group) => group.id), ['openai', 'anthropic']);
  same(view.groups[0].models.map((model) => model.id), ['gpt-6', 'gpt-5']);
  same(view.groups[0].models[0].efforts.map((tier) => tier.id), ['high', 'mid']);
  same(view.groups[0].models[0].defaultEffort, 'high');
  same(view.groups[0].models[1].efforts, []);
  same(view.failures, [{ id: 'p-failed', name: 'Failed Provider', message: 'adapter error' }]);
});

test('findCatalogModel, modelAvailability and effortTiers agree on every catalog × ref pair', () => {
  const refs = [
    'inherit',
    null,
    42,
    'openai/gpt-6',
    { provider: 'openai', model: 'gpt-6' },
    { provider: 'openai', model: 'gpt-9' },
    { provider: 'ghost', model: 'x' },
    { provider: 'p-failed', model: 'x' },
    { provider: 'anthropic', model: 'claude' },
    { provider: 42, model: 42 },
    { provider: 'openai' },
  ];
  for (const raw of CATALOG_INPUTS) {
    for (const ref of refs) {
      const label = `catalog=${JSON.stringify(raw)?.slice(0, 40)} ref=${JSON.stringify(ref)}`;
      const viewA = mirrored.normalizeCatalogView(raw);
      const viewB = host.normalizeCatalogView(raw);
      same(mirrored.findCatalogModel(viewA, ref?.provider, ref?.model), host.findCatalogModel(viewB, ref?.provider, ref?.model), `findCatalogModel: ${label}`);
      assert.equal(
        mirrored.modelAvailability(viewA, ref).available,
        host.modelAvailability(viewB, ref).available,
        `availability agreement: ${label}`,
      );
      same(mirrored.modelAvailability(viewA, ref), host.modelAvailability(viewB, ref), `modelAvailability: ${label}`);
      same(mirrored.effortTiers(viewA, ref), host.effortTiers(viewB, ref), `effortTiers: ${label}`);
    }
  }
});

test('availability implements the spec glossary on the representative catalog', () => {
  const raw = {
    groups: [{ id: 'openai', name: 'OpenAI', models: [{ id: 'gpt-6', name: 'GPT-6', reasoning: { efforts: [{ id: 'high', name: 'High' }] } }] }],
    failures: [{ id: 'p-failed', name: 'Failed Provider', message: 'adapter error' }],
  };
  const view = mirrored.normalizeCatalogView(raw);
  // Glossary「不可用」, condition 1: the provider is unroutable (no group).
  assert.equal(mirrored.modelAvailability(view, { provider: 'ghost', model: 'x' }).available, false);
  // Condition 2: the catalog carries a failure record for the provider.
  assert.equal(mirrored.modelAvailability(view, { provider: 'p-failed', model: 'x' }).available, false);
  assert.equal(mirrored.modelAvailability(view, { provider: 'p-failed', model: 'x' }).reason, 'provider-failed');
  // Condition 3: the model is no longer in the catalog (dropped from its group).
  assert.equal(mirrored.modelAvailability(view, { provider: 'openai', model: 'gpt-9' }).available, false);
  assert.equal(mirrored.modelAvailability(view, { provider: 'openai', model: 'gpt-9' }).reason, 'model-missing');
  // Available model, and non-decidable cases: inherit and a missing catalog.
  assert.equal(mirrored.modelAvailability(view, { provider: 'openai', model: 'gpt-6' }).available, true);
  assert.equal(mirrored.modelAvailability(view, 'inherit').available, false);
  assert.equal(mirrored.modelAvailability(null, { provider: 'openai', model: 'gpt-6' }).available, false);
});

test('effortTiers expose exactly the selected model declared tiers', () => {
  const view = mirrored.normalizeCatalogView({
    groups: [{ id: 'openai', name: 'OpenAI', models: [
      { id: 'gpt-6', name: 'GPT-6', reasoning: { efforts: [{ id: 'high', name: 'High' }, { id: 'mid', name: 'Mid' }], defaultEffort: 'high' } },
      { id: 'gpt-5', name: 'GPT-5' },
    ] }],
    failures: [],
  });
  same(mirrored.effortTiers(view, { provider: 'openai', model: 'gpt-6' }), {
    ok: true, tiers: [{ id: 'high', name: 'High' }, { id: 'mid', name: 'Mid' }], defaultEffort: 'high',
  });
  same(mirrored.effortTiers(view, { provider: 'openai', model: 'gpt-5' }), { ok: true, tiers: [], defaultEffort: null });
  same(mirrored.effortTiers(view, 'inherit'), { ok: false, tiers: [], defaultEffort: null });
});

test('selectEffort is rejected while the model follows the main session, in both halves', () => {
  for (const half of [mirrored, host]) {
    const rejected = half.applyAction(undefined, { type: 'selectEffort', agent: 'explorer', effort: 'high' });
    assert.equal(rejected, null, `${half === mirrored ? 'mirror' : 'host'}: no effort write on an inherit model`);
    const withModel = half.applyAction(undefined, { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-6' } });
    const written = half.applyAction(withModel, { type: 'selectEffort', agent: 'explorer', effort: 'high' });
    same(written.schemes[0].specialists.explorer, {
      enabled: true,
      model: { provider: 'openai', model: 'gpt-6' },
      effort: 'high',
      fallbacks: [],
      externalTools: 'all',
    });
    // selectModel replaces the whole pair; a later pick of another model keeps
    // the effort untouched (spec B: the two fields are independent).
    const replaced = half.applyAction(written, { type: 'selectModel', agent: 'explorer', model: { provider: 'anthropic', model: 'claude' } });
    assert.equal(replaced.schemes[0].specialists.explorer.effort, 'high');
    // Back to 跟随主会话: model becomes inherit again, effort preserved.
    const back = half.applyAction(replaced, { type: 'selectModel', agent: 'explorer', model: 'inherit' });
    assert.equal(back.schemes[0].specialists.explorer.model, 'inherit');
    assert.equal(back.schemes[0].specialists.explorer.effort, 'high');
    // …and now the effort write locks again.
    assert.equal(half.applyAction(back, { type: 'selectEffort', agent: 'explorer', effort: 'high' }), null);
  }
});

// ── ticket 05: fallback chain write parity ──────────────────────────────────

test('fallback chain writes agree in both halves and respect the two locks', () => {
  for (const half of [mirrored, host]) {
    const tag = `${half === mirrored ? 'mirror' : 'host'}`;
    // Group lock: no fallback write while the primary model follows, even
    // onto a migrated concrete entry.
    const stored = half.normalizeConfig({
      schemes: [{
        id: 'base',
        specialists: {
          explorer: { model: 'inherit', fallbackModel: { provider: 'openai', model: 'gpt-5' }, fallbackEffort: 'high' },
        },
      }],
      activeScheme: 'base',
    });
    assert.equal(half.applyAction(stored, { type: 'addFallback', agent: 'explorer' }), null, tag);
    assert.equal(half.applyAction(stored, { type: 'removeFallback', agent: 'explorer', index: 0 }), null, tag);
    assert.equal(half.applyAction(stored, { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: { provider: 'p', model: 'm' } }), null, tag);
    assert.equal(half.applyAction(stored, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'max' }), null, tag);
    // Unlock with a concrete primary model: the migrated concrete entry 0
    // makes the effort half writable at once; add/remove are live too.
    const withModel = half.applyAction(stored, { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-6' } });
    const activeOf = (config) => half.activeSchemeOf(config).specialists;
    const withEffortEarly = half.applyAction(withModel, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'low' });
    assert.equal(activeOf(withEffortEarly).explorer.fallbacks[0].effort, 'low', tag);
    const added = half.applyAction(withEffortEarly, { type: 'addFallback', agent: 'explorer' });
    // `same`, not assert.deepEqual: the mirror runs in a vm realm, so its
    // objects carry a foreign Object.prototype and deepStrictEqual would
    // fail on identical structure (suite-wide convention, line 68).
    same(activeOf(added).explorer.fallbacks[1], { provider: '', model: '', effort: 'default' }, tag);
    const withFallback = half.applyAction(added, { type: 'selectFallbackModel', agent: 'explorer', index: 1, model: { provider: 'anthropic', model: 'claude' } });
    assert.equal(activeOf(withFallback).explorer.fallbacks[1].provider, 'anthropic', tag);
    const withEffort = half.applyAction(withFallback, { type: 'selectFallbackEffort', agent: 'explorer', index: 1, effort: 'max' });
    same(activeOf(withEffort).explorer, {
      enabled: true,
      model: { provider: 'openai', model: 'gpt-6' },
      effort: 'default',
      fallbacks: [
        { provider: 'openai', model: 'gpt-5', effort: 'low' },
        { provider: 'anthropic', model: 'claude', effort: 'max' },
      ],
      externalTools: 'all',
    }, tag);
    // Second stage on a fresh seed: the group unlocked, but with the entry's
    // own model unset the effort half stays locked (per entry).
    const unlockedFresh = half.applyAction(half.defaultConfig(), { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-6' } });
    const seeded = half.applyAction(unlockedFresh, { type: 'addFallback', agent: 'explorer' });
    assert.equal(half.applyAction(seeded, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'max' }), null, tag);
    assert.equal(half.applyAction(seeded, { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: { provider: 'p', model: 'm' } }).schemes[0].specialists.explorer.fallbacks[0].provider, 'p', tag);
    // removeFallback splices in both halves; back to 跟随主会话 on the primary
    // re-locks every fallback write and the stored chain survives (设置保留).
    const removed = half.applyAction(withEffort, { type: 'removeFallback', agent: 'explorer', index: 0 });
    same(activeOf(removed).explorer.fallbacks.map((entry) => entry.model), ['claude'], tag);
    const back = half.applyAction(removed, { type: 'selectModel', agent: 'explorer', model: 'inherit' });
    same(activeOf(back).explorer.fallbacks, [{ provider: 'anthropic', model: 'claude', effort: 'max' }], tag);
    assert.equal(half.applyAction(back, { type: 'addFallback', agent: 'explorer' }), null, tag);
    assert.equal(half.applyAction(back, { type: 'removeFallback', agent: 'explorer', index: 0 }), null, tag);
    assert.equal(half.applyAction(back, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'high' }), null, tag);
    // planWrite routes every fallback action through the schemes subtree.
    const ops = half.planWrite(seeded, { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: { provider: 'p', model: 'm' } });
    same(ops.map((op) => op.path), [['schemes']], tag);
    const effortOps = half.planWrite(withFallback, { type: 'selectFallbackEffort', agent: 'explorer', index: 1, effort: 'mid' });
    same(effortOps.map((op) => op.path), [['schemes']], tag);
    const addOps = half.planWrite(unlockedFresh, { type: 'addFallback', agent: 'explorer' });
    same(addOps.map((op) => op.path), [['schemes']], tag);
    const removeOps = half.planWrite(removed, { type: 'removeFallback', agent: 'explorer', index: 0 });
    same(removeOps.map((op) => op.path), [['schemes']], tag);
  }
});

// ── ticket 05: external-tools picker parity ─────────────────────────────────

// Raw service snapshots in every shape the host face might hand over.
const SERVICE_INPUTS = [
  undefined,
  null,
  42,
  'garbage',
  {},
  { connected: null, failures: null },
  { connected: 'nope', failures: [] },
  { connected: [{}, 42, null], failures: [null, 7] },
  {
    connected: [
      { id: 'github', tools: ['mcp__github__list_issues', 'mcp__github__create_issue', 'mcp__github__push_files'] },
      { id: 'fetch', tools: ['mcp__fetch__fetch_url'] },
      { id: 'internal', tools: ['mcp__internal__deploy_site', 'mcp__internal__restart_worker'] },
      { id: 'docs', tools: [] },
      { tools: ['mcp__noname__x'] },
      { id: 42, tools: ['mcp__x__y'] },
    ],
    failures: [{ id: 'p-failed', name: 'Failed MCP', message: 'connect timeout' }],
  },
];

// Tool-name shapes for the query-class predicate, shared with ticket 08.
const TOOL_NAMES = [
  'mcp__github__list_issues',
  'mcp__github__create_issue',
  'mcp__github__push_files',
  'mcp__fetch__fetch_url',
  'mcp__internal__deploy_site',
  'mcp__internal__restart_worker',
  'mcp__svc__run_batch',
  'mcp__svc__',
  'mcp__',
  'mcp',
  'mcp__SVC__LIST_things',
  'internal__list_things',
  'list_things',
  'read_file',
  'execute',
  '',
  null,
  42,
];

test('isQueryToolName agrees on every tool-name shape', () => {
  for (const name of TOOL_NAMES) {
    assert.equal(
      mirrored.isQueryToolName(name),
      host.isQueryToolName(name),
      `isQueryToolName(${JSON.stringify(name)})`,
    );
  }
  // The representative set pins the actual semantics: query-class prefixes
  // match case-insensitively, mutation verbs do not, and non-strings are false.
  assert.equal(host.isQueryToolName('mcp__github__list_issues'), true);
  assert.equal(host.isQueryToolName('mcp__fetch__FETCH_url'), true);
  assert.equal(host.isQueryToolName('mcp__github__create_issue'), false);
  assert.equal(host.isQueryToolName('mcp__internal__push_files'), false);
  assert.equal(host.isQueryToolName('mcp__svc__run_batch'), false);
  assert.equal(host.isQueryToolName('mcp__'), false);
  assert.equal(host.isQueryToolName(42), false);
});

test('normalizeServiceSnapshot agrees on every raw service input', () => {
  for (const raw of SERVICE_INPUTS) {
    same(
      mirrored.normalizeServiceSnapshot(raw),
      host.normalizeServiceSnapshot(raw),
      `normalizeServiceSnapshot(${JSON.stringify(raw)?.slice(0, 60)})`,
    );
  }
  // The representative payload shows the shape the client consumes: connected
  // services in list order, tools normalized to { name, readOnly } (bare
  // strings carry readOnly: null — the host may not know), failures kept.
  const view = mirrored.normalizeServiceSnapshot(SERVICE_INPUTS.at(-1));
  same(view.connected.map((service) => service.id), ['github', 'fetch', 'internal', 'docs']);
  same(view.connected[0].tools, [
    { name: 'mcp__github__list_issues', readOnly: null },
    { name: 'mcp__github__create_issue', readOnly: null },
    { name: 'mcp__github__push_files', readOnly: null },
  ]);
  same(view.connected[3].tools, []);
  same(view.failures, [{ id: 'p-failed', message: 'connect timeout' }]);
});

test('usableServiceNames agrees on every snapshot', () => {
  for (const raw of SERVICE_INPUTS) {
    const a = mirrored.normalizeServiceSnapshot(raw);
    const b = host.normalizeServiceSnapshot(raw);
    same(mirrored.usableServiceNames(a), host.usableServiceNames(b), `usableServiceNames(${JSON.stringify(raw)?.slice(0, 40)})`);
  }
  // Read-only verdicts plus no-detail services — ticket 13-A: an entry with
  // no tool detail counts as usable (undetermined) so the button stays
  // honest; the runtime gate stays name-based and grants it nothing.
  same(host.usableServiceNames(host.normalizeServiceSnapshot(SERVICE_INPUTS.at(-1))), ['github', 'fetch', 'docs']);
  same(host.usableServiceNames(host.normalizeServiceSnapshot(undefined)), []);
});

test('normalizeExternalToolPolicies agrees on every raw policy map', () => {
  const inputs = [undefined, null, 7, 'x', [], {}, { zotero: 'read-only' }, { zotero: 'auto' }, { zotero: 'write' }, { zotero: 1 }, { '': 'read-only' }, { linear: 'read-only', zotero: 'auto' }];
  for (const raw of inputs) {
    same(mirrored.normalizeExternalToolPolicies(raw), host.normalizeExternalToolPolicies(raw), `policies(${JSON.stringify(raw)})`);
  }
  same(host.normalizeExternalToolPolicies({ zotero: 'read-only', nope: 'write', '': 'read-only' }), { zotero: 'read-only' });
});

test('normalizeExternalToolExceptions and toggleToolException agree on every raw dict', () => {
  const dicts = [
    undefined, null, 42, 'garbage', {},
    { 'mcp__github__create_issue': 'allow' },
    { 'mcp__github__create_issue': 'deny', junk: 'allow', '': 'allow' },
    { builtin_tool: 'allow', 'mcp__fetch__fetch_url': 'deny' },
  ];
  for (const raw of dicts) {
    same(mirrored.normalizeExternalToolExceptions(raw), host.normalizeExternalToolExceptions(raw), `exceptions(${JSON.stringify(raw)})`);
  }
  // Verdict-filtered only (the policies precedent): any string name with a
  // valid verdict is kept — the mcp-prefix gate lives in the toggle path.
  same(
    host.normalizeExternalToolExceptions({ 'mcp__github__create_issue': 'allow', junk: 'deny', '': 'allow', bad: 7 }),
    { 'mcp__github__create_issue': 'allow', junk: 'deny' },
    'normalize keeps every name with a valid verdict',
  );
  const bases = [{}, { 'mcp__github__create_issue': 'allow' }];
  for (const base of bases) {
    for (const verdict of ['allow', 'deny', null, 'maybe', undefined]) {
      same(
        mirrored.toggleToolException(base, 'mcp__github__create_issue', verdict),
        host.toggleToolException(base, 'mcp__github__create_issue', verdict),
        `toggle(${JSON.stringify(base)}, ${String(verdict)})`,
      );
    }
  }
  for (const name of ['', 'mcp__github__create_issue', 'builtin_deploy']) {
    same(mirrored.toggleToolException({}, name, 'allow'), host.toggleToolException({}, name, 'allow'), `toggle name ${name}`);
  }
});

test('toolDefaultReason, staleToolExceptions and toolRowsForService agree on every input', () => {
  const policies = [{}, { github: 'read-only' }, { github: 'write' }];
  const toolNames = ['mcp__github__list_issues', 'mcp__github__create_issue', 'mcp__fetch__fetch_url', 'builtin_deploy', ''];
  for (const policy of policies) {
    for (const name of toolNames) {
      for (const service of ['github', 'fetch', 'context7', '', 'nope']) {
        same(
          mirrored.toolDefaultReason(name, service, policy),
          host.toolDefaultReason(name, service, policy),
          `reason(${name}, ${service}, ${JSON.stringify(policy)})`,
        );
      }
    }
  }
  const snapshots = [
    undefined, null, 42, {},
    { connected: [], failures: [] },
    { connected: [{ id: 'github', tools: [{ name: 'mcp__github__list_issues' }] }], failures: [] },
    { connected: [{ id: 'docs', tools: [] }], failures: [] },
    {
      connected: [
        { id: 'github', tools: [{ name: 'mcp__github__list_issues' }] },
        { id: 'docs', tools: [] },
      ],
      failures: [],
    },
  ];
  const exceptionDicts = [
    {},
    { 'mcp__github__create_issue': 'allow' },
    { 'mcp__docs__anything': 'deny', 'mcp__gone__x': 'allow', 'mcp__github__list_issues': 'deny' },
  ];
  for (const snapshot of snapshots) {
    for (const exceptions of exceptionDicts) {
      same(
        mirrored.staleToolExceptions(exceptions, snapshot),
        host.staleToolExceptions(exceptions, snapshot),
        `stale(${JSON.stringify(exceptions)}, ${JSON.stringify(snapshot)})`,
      );
    }
  }
  const entries = [
    undefined, null, {},
    { id: 'github', tools: [{ name: 'mcp__github__list_issues' }, { name: 'mcp__github__create_issue' }] },
    { id: 'docs', tools: [] },
    { id: 'fetch', tools: [{ name: 'mcp__fetch__fetch_url' }] },
  ];
  for (const entry of entries) {
    for (const policy of policies) {
      for (const exceptions of exceptionDicts) {
        same(
          mirrored.toolRowsForService(entry, policy, exceptions),
          host.toolRowsForService(entry, policy, exceptions),
          `rows(${JSON.stringify(entry)}, ${JSON.stringify(policy)}, ${JSON.stringify(exceptions)})`,
        );
      }
    }
  }
  // Ground-truth pins: the staleness kinds and the reason vocabulary.
  same(host.staleToolExceptions(
    {
      'mcp__github__create_issue': 'allow',
      'mcp__gone__x': 'allow',
      'mcp__docs__anything': 'deny',
      'mcp__github__list_issues': 'deny',
    },
    snapshots[7],
  ), [
    { name: 'mcp__github__create_issue', verdict: 'allow', kind: 'missing-tool' },
    { name: 'mcp__gone__x', verdict: 'allow', kind: 'missing-service' },
    { name: 'mcp__docs__anything', verdict: 'deny', kind: 'no-detail' },
  ]);
  assert.equal(host.toolDefaultReason('mcp__github__list_issues', 'github', {}), 'predicate');
  assert.equal(host.toolDefaultReason('mcp__github__create_issue', 'github', { github: 'read-only' }), 'policy');
  assert.equal(host.toolDefaultReason('mcp__context7__x', 'context7', {}), 'always');
  assert.equal(host.toolDefaultReason('mcp__github__create_issue', 'github', {}), 'blocked');
  assert.equal(host.toolDefaultReason('builtin_deploy', 'github', {}), null, 'non-MCP names carry no reason');
});

test('serviceReadOnlyness agrees on metadata, heuristic, policy and always-query precedence', () => {
  const entries = [
    undefined,
    { id: 'github', tools: ['mcp__github__list_issues'] },
    { id: 'github', tools: [{ name: 'mcp__github__list_issues', readOnly: null }] },
    { id: 'github', tools: [{ name: 'mcp__github__list_issues', readOnly: true }] },
    { id: 'internal', tools: [{ name: 'mcp__internal__deploy_site', readOnly: false }] },
    { id: 'internal', tools: [{ name: 'mcp__internal__deploy_site', readOnly: false }, { name: 'mcp__internal__list_x', readOnly: null }] },
    { id: 'zotero', tools: ['mcp__zotero__zotero_search_items'] },
    { id: 'zotero', tools: ['mcp__zotero__zotero_get_item_fulltext'] },
    { id: 'context7', tools: ['mcp__context7__query-docs'] },
    { id: 'empty', tools: [] },
  ];
  const policies = [undefined, {}, { zotero: 'read-only' }, { internal: 'read-only' }];
  for (const entry of entries) {
    for (const policy of policies) {
      const label = `readOnlyness(${JSON.stringify(entry)?.slice(0, 50)}, ${JSON.stringify(policy)})`;
      same(mirrored.serviceReadOnlyness(entry, policy), host.serviceReadOnlyness(entry, policy), label);
    }
  }
  // Concrete contract: write metadata wins, then the always-query allowlist,
  // then an explicit user confirmation, then no-detail (ticket 13-A:
  // `tools: []` → undetermined), then the name heuristic (needs one positive
  // tool), then metadata, then unknown.
  assert.equal(host.serviceReadOnlyness(entries[4], undefined).status, 'write');
  assert.equal(host.serviceReadOnlyness(entries[8], undefined).status, 'read-only', 'context7 rides the always-query allowlist');
  assert.equal(host.serviceReadOnlyness(entries[6], { zotero: 'read-only' }).source, 'policy', 'a confirmation outranks the unknown heuristic');
  assert.equal(host.serviceReadOnlyness(entries[6], undefined).status, 'unknown', 'zotero_search_items cannot be guessed');
  assert.equal(host.serviceReadOnlyness(entries[9], undefined).status, 'undetermined', 'no tool detail → 可用但无法判定 (ticket 13-A)');
  assert.equal(host.serviceReadOnlyness(entries[9], { empty: 'read-only' }).source, 'policy', 'a policy still unlocks a no-detail service');
});

test('serviceRows and usableServiceNames honour policy confirmations on both halves', () => {
  const snapshot = {
    connected: [
      { id: 'github', tools: [{ name: 'mcp__github__list_issues', readOnly: null }] },
      { id: 'zotero', tools: [{ name: 'mcp__zotero__zotero_search_items', readOnly: null }] },
      { id: 'linear', tools: [{ name: 'mcp__linear__create_issue', readOnly: false }] },
    ],
  };
  const policies = { zotero: 'read-only' };
  const a = mirrored.normalizeServiceSnapshot(snapshot);
  const b = host.normalizeServiceSnapshot(snapshot);
  same(mirrored.usableServiceNames(a, policies), ['github', 'zotero'], 'a confirmed service joins 全部');
  same(host.usableServiceNames(b, policies), ['github', 'zotero']);
  same(mirrored.serviceRows(a, 'all', policies), host.serviceRows(b, 'all', policies), 'serviceRows parity with policies');
  same(
    host.serviceRows(b, 'all', policies).map(({ id, status, usable, checked }) => ({ id, status, usable, checked })),
    [
      { id: 'github', status: 'read-only', usable: true, checked: false },
      { id: 'zotero', status: 'read-only', usable: true, checked: false },
      { id: 'linear', status: 'write', usable: false, checked: false },
    ],
    'all mode stores no explicit list, so checked stays false (the UI renders usable rows checked)',
  );
  same(
    host.serviceRows(b, ['zotero'], policies).map(({ id, checked }) => ({ id, checked })),
    [
      { id: 'github', checked: false },
      { id: 'zotero', checked: true },
      { id: 'linear', checked: false },
    ],
    'explicit mode checks exactly the stored services',
  );
  // Without the confirmation zotero stays undecided and out of 全部.
  same(host.usableServiceNames(b), ['github']);
});

test('externalToolsState agrees on every value × snapshot pair', () => {
  const values = [
    undefined, null, 'all', 42, '', 'ghost',
    [], ['github'], ['github', 'fetch'], ['github', 'ghost'], ['ghost'], [7], ['github', 7],
  ];
  // One connected snapshot per usable-set shape (every service query-capable),
  // plus ticket 13-A's no-detail shape: an empty-tools entry joins usable as
  // undetermined and the picker keeps its row greyed (serviceRows status
  // carries it; externalToolsState only decides the button).
  const snapshots = [
    undefined,
    { connected: [{ id: 'github', tools: ['mcp__github__list_issues'] }] },
    { connected: ['github', 'fetch', 'internal'].map((id) => ({ id, tools: [`mcp__${id}__get_state`] })) },
    { connected: ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, tools: [`mcp__${id}__search_x`] })) },
    { connected: [{ id: 'docs', tools: [] }, { id: 'q', tools: ['mcp__q__list_x'] }] },
  ];
  for (const snapshot of snapshots) {
    for (const value of values) {
      const label = `value=${JSON.stringify(value)} snapshot=${JSON.stringify(snapshot)?.slice(0, 50)}`;
      const a = mirrored.externalToolsState(value, snapshot);
      const b = host.externalToolsState(value, snapshot);
      assert.equal(a.mode, b.mode, `mode-agreement: ${label}`);
      same(a, b, `externalToolsState: ${label}`);
    }
  }
  // The spec-H button modes on the representative inputs: 未连接 (disabled)
  // wins whenever nothing is usable — even a stored 'all'; partial carries the
  // stored list verbatim (spec H: N is the stored list's length, stale names
  // stay stored and count; 无 only for a stored empty list).
  same(host.externalToolsState('all', snapshots[0]), { mode: 'not-connected', usable: [], selected: [] });
  same(host.externalToolsState('all', snapshots[3]), { mode: 'all', usable: ['a', 'b', 'c', 'd', 'e', 'f'], selected: [] });
  same(host.externalToolsState('all', snapshots[4]), { mode: 'all', usable: ['docs', 'q'], selected: [] }, 'ticket 13-A: a no-detail service counts as usable (undetermined)');
  same(host.externalToolsState(['github', 'ghost'], snapshots[1]), { mode: 'partial', usable: ['github'], selected: ['github', 'ghost'] });
  same(host.externalToolsState(['ghost'], snapshots[1]), { mode: 'partial', usable: ['github'], selected: ['ghost'] });
  same(host.externalToolsState([], snapshots[1]), { mode: 'none', usable: ['github'], selected: [] });
});

test('explicitListEqualsUsable agrees on every list × usable pair (ticket 31)', () => {
  const listInputs = [
    undefined, null, 42, 'garbage', [],
    ['github'], ['github', 'fetch'], ['github', 'fetch', 'docs'],
    ['fetch', 'github', 'docs'], ['github', 'github', 'fetch', 'docs'],
    ['github', 'fetch', 'ghost'], ['ghost'], ['github', 7], [7],
  ];
  // One usable set per connectivity shape: the snapshot itself, one usable
  // service dropped offline, and a newly connected service added on top.
  const usableInputs = [
    [], ['github'], ['github', 'fetch', 'docs'],
    ['github', 'fetch'],
    ['github', 'fetch', 'docs', 'fresh'],
  ];
  for (const selected of listInputs) {
    for (const usable of usableInputs) {
      const label = `selected=${JSON.stringify(selected)} usable=${JSON.stringify(usable)}`;
      assert.equal(
        mirrored.explicitListEqualsUsable(selected, usable),
        host.explicitListEqualsUsable(selected, usable),
        label,
      );
    }
  }
  // The ticket's four verdicts as contract anchors on the host half: exact
  // match → true; a stale stored name breaks it; a disconnected usable
  // service breaks it; the reconnection restores it; a newly connected
  // usable service breaks it again.
  const full = ['github', 'fetch', 'docs'];
  assert.equal(host.explicitListEqualsUsable(full, full), true, 'exact match');
  assert.equal(host.explicitListEqualsUsable([...full, 'ghost'], full), false, 'a stale stored name breaks equality');
  assert.equal(host.explicitListEqualsUsable(full, ['github', 'fetch']), false, 'a disconnected usable service breaks equality');
  assert.equal(host.explicitListEqualsUsable(full, ['github', 'fetch', 'docs']), true, 'the reconnect restores 全部');
  assert.equal(host.explicitListEqualsUsable(full, ['github', 'fetch', 'docs', 'fresh']), false, 'a newly connected usable service breaks equality');
});
test('serviceRows agrees on every snapshot × assignment pair', () => {
  const snapshot = host.normalizeServiceSnapshot(SERVICE_INPUTS.at(-1));
  const assignments = [
    'all',
    [],
    ['github'],
    ['github', 'ghost'],
    [7],
    null,
    undefined,
  ];
  for (const value of assignments) {
    const label = `value=${JSON.stringify(value)}`;
    const rowsA = mirrored.serviceRows(snapshot, value);
    const rowsB = host.serviceRows(snapshot, value);
    same(rowsA, rowsB, `serviceRows: ${label}`);
    assert.equal(rowsA.length, rowsB.length, `row-count: ${label}`);
  }
  // The representative projection: every connected service is listed in order,
  // gray rows carry no checked state and usable rows reflect the assignment.
  const rows = host.serviceRows(snapshot, ['github']);
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((row) => [row.id, row.usable, row.checked]), [
    ['github', true, true],
    ['fetch', true, false],
    ['internal', false, false],
    ['docs', false, false],
  ]);
  const all = host.serviceRows(snapshot, 'all');
  assert.deepEqual(all.map((row) => row.checked), [false, false, false, false]);
});

test('toggleExternalService agrees on every value × id × checked × usable tuple', () => {
  const values = ['all', [], ['github'], ['github', 'fetch'], ['fetch', 'ghost'], [7], null, undefined];
  const ids = ['github', 'fetch', 'ghost', ''];
  for (const value of values) {
    for (const id of ids) {
      for (const checked of [true, false]) {
        for (const usable of [[], ['github', 'fetch'], null]) {
          const label = `value=${JSON.stringify(value)} id=${JSON.stringify(id)} checked=${checked} usable=${JSON.stringify(usable)}`;
          const a = mirrored.toggleExternalService(value, id, checked, usable);
          const b = host.toggleExternalService(value, id, checked, usable);
          assert.equal(a === null, b === null, `null-agreement: ${label}`);
          same(a, b, `toggleExternalService: ${label}`);
        }
      }
    }
  }
  // The spec transitions: unchecking inside 'all' starts the explicit list as
  // the usable set minus that one service; checking from an explicit list
  // grows; shrinking to [] is 「无」; the no-ops (non-list ids, hostile usable
  // lists read as empty). Checking a service while stored 'all' means "keep
  // only this one" — the explicit list collapses to it.
  assert.deepEqual(host.toggleExternalService('all', 'github', false, ['github', 'fetch']), ['fetch']);
  assert.deepEqual(host.toggleExternalService('all', 'github', true, ['github', 'fetch']), ['github']);
  assert.deepEqual(host.toggleExternalService(['fetch'], 'github', true, ['github', 'fetch']), ['fetch', 'github']);
  assert.deepEqual(host.toggleExternalService(['fetch', 'github'], 'github', false, ['github', 'fetch']), ['fetch']);
  assert.equal(host.toggleExternalService(['fetch'], 'github', false, ['github', 'fetch']), null, 'unchecking a service not in the list is a no-op');
  assert.equal(host.toggleExternalService('all', '', false, ['github']), null);
  assert.equal(host.toggleExternalService('all', 7, false, ['github']), null);
  // A hostile stored value repairs to 'all' first, so checking from it yields
  // the explicit keep-only list (never null).
  assert.deepEqual(host.toggleExternalService(null, 'github', true, ['github']), ['github']);
  assert.deepEqual(host.toggleExternalService('all', 'github', false, null), []);
});

test('selectExternalTools writes only read-only agents, in both halves', () => {
  // String lists are stored verbatim (shape-only validation: ghost ids and
  // unknown names survive services coming and going, spec B); 'all' is also a
  // legal stored value (the picker can write it back); mixed-type lists and
  // non-list shapes are rejected.
  const valid = [[], ['github', 'fetch'], ['ghost'], ['x']];
  for (const half of [mirrored, host]) {
    for (const agent of host.READ_ONLY_AGENT_IDS) {
      for (const value of valid) {
        const next = half.applyAction(undefined, { type: 'selectExternalTools', agent, value });
        assert.ok(next, `${half === mirrored ? 'mirror' : 'host'}: ${agent} accepts ${JSON.stringify(value)}`);
        same(next.schemes[0].specialists[agent].externalTools, value, 'the list is stored verbatim');
        const ops = half.planWrite(undefined, { type: 'selectExternalTools', agent, value });
        assert.equal(ops.length, 1);
        assert.equal(ops[0].op, 'set');
        same(ops[0].path, ['schemes']);
      }
      const allNext = half.applyAction(undefined, { type: 'selectExternalTools', agent, value: 'all' });
      assert.equal(allNext.schemes[0].specialists[agent].externalTools, 'all');
    }
    // designer/fixer are never addressable; missing agent, mixed lists,
    // non-list shapes rejected.
    for (const bad of [
      { agent: 'designer', value: [] },
      { agent: 'fixer', value: [] },
      { agent: undefined, value: [] },
      { agent: 'explorer', value: ['github', 7] },
      { agent: 'explorer', value: 42 },
      { agent: 'explorer' },
    ]) {
      assert.equal(half.applyAction(undefined, { type: 'selectExternalTools', ...bad }), null);
    }
  }
});

// ── ticket 10: vision parity ────────────────────────────────────────────────

// Raw vision endpoint payloads in every shape the host might hand over.
const VISION_INPUTS = [
  undefined,
  null,
  42,
  'garbage',
  {},
  { providers: null, failures: null },
  { providers: 'nope', failures: [] },
  { providers: [{}, 42, null], failures: [null, 7] },
  {
    providers: [
      { id: 'openai', models: [{ id: 'gpt-6', vision: true }, { id: 'gpt-5', vision: false }, { id: 'o4' }, 42] },
      { id: 'broken', models: 'nope' },
      { models: [{ id: 'y', vision: true }] },
    ],
    failures: [{ id: 'ghost', message: 'boom' }],
  },
];

test('normalizeVisionView agrees on every raw vision input', () => {
  for (const raw of VISION_INPUTS) {
    same(
      mirrored.normalizeVisionView(raw),
      host.normalizeVisionView(raw),
      `normalizeVisionView(${JSON.stringify(raw)?.slice(0, 60)})`,
    );
  }
  // The representative payload pins the shape: providers in request order,
  // models as { id, vision } booleans, garbage entries dropped.
  const vision = mirrored.normalizeVisionView(VISION_INPUTS.at(-1));
  same(vision.providers.map((provider) => provider.id), ['openai', 'broken']);
  same(vision.providers[0].models, [
    { id: 'gpt-6', vision: true },
    { id: 'gpt-5', vision: false },
    { id: 'o4', vision: false },
  ]);
  same(vision.providers[1].models, []);
  same(vision.failures, [{ id: 'ghost', message: 'boom' }]);
});

test('mergeVisionIntoCatalog agrees on every catalog × vision pair', () => {
  const catalogViews = CATALOG_INPUTS.map((raw) => ({ raw, host: host.normalizeCatalogView(raw) }));
  for (const { raw, host: view } of catalogViews) {
    for (const visionRaw of VISION_INPUTS) {
      const label = `catalog=${JSON.stringify(raw)?.slice(0, 40)} vision=${JSON.stringify(visionRaw)?.slice(0, 40)}`;
      const mirroredVision = mirrored.normalizeVisionView(visionRaw);
      const hostVision = host.normalizeVisionView(visionRaw);
      const a = mirrored.mergeVisionIntoCatalog(mirrored.normalizeCatalogView(raw), mirroredVision);
      const b = host.mergeVisionIntoCatalog(view, hostVision);
      same(a, b, `mergeVisionIntoCatalog: ${label}`);
      // No mutation of either input on either side.
      same(mirrored.normalizeCatalogView(raw), host.normalizeCatalogView(raw), `view untouched: ${label}`);
    }
  }
  // The representative merge pins the three-state stamp on the rich catalog
  // (the same shape as the payload above). Vision knows a model the catalog
  // does not list (o4); merges only annotate catalog models.
  const view = host.normalizeCatalogView({
    groups: [
      { id: 'openai', name: 'OpenAI', models: [
        { id: 'gpt-6', name: 'GPT-6', reasoning: { efforts: [{ id: 'high', name: 'High' }], defaultEffort: 'high' } },
        { id: 'gpt-5', name: 'GPT-5' },
      ] },
      { id: 'anthropic', name: 'Anthropic', models: [{ id: 'claude', name: 'Claude' }] },
    ],
    failures: [],
  });
  const vision = host.normalizeVisionView(VISION_INPUTS.at(-1));
  const merged = host.mergeVisionIntoCatalog(view, vision);
  same(merged.groups[0].models.map((model) => model.vision), [true, false], 'openai: endpoint booleans verbatim');
  same(merged.groups[0].models.map((model) => model.id), ['gpt-6', 'gpt-5'], 'no phantom o4 model appears');
  assert.equal(merged.groups[1].models[0].vision, undefined, 'anthropic was never queried');
  same(merged.groups[1].models[0].id, 'claude', 'other fields survive the merge');
});

test('normalizeCatalogView keeps the default reference on both halves', () => {
  const raw = {
    default: { provider: 'openai', model: 'gpt-6' },
    groups: [{ id: 'openai', name: 'OpenAI', models: [{ id: 'gpt-6', name: 'GPT-6' }] }],
    failures: [],
  };
  for (const candidate of [raw, {}, { default: 'openai/gpt-6' }, { default: { provider: 7, model: 'x' } }]) {
    same(
      mirrored.normalizeCatalogView(candidate).default ?? null,
      host.normalizeCatalogView(candidate).default ?? null,
      `default parity: ${JSON.stringify(candidate)}`,
    );
  }
  same(host.normalizeCatalogView(raw).default, { provider: 'openai', model: 'gpt-6' });
  assert.equal(host.normalizeCatalogView({}).default, null);
});
