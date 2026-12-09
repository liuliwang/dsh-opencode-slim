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
  'activeSchemeOf',
  'validateSchemeName',
  'nextSchemeId',
  'createSchemeFrom',
  'applyAction',
  'planWrite',
  'isModelRef',
  'isPlainObject',
  'cloneJson',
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
    externalTools: 'all',
  });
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
