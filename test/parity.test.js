// Parity test (ticket 02): config.js (host copy) and the verbatim mirror of
// the same pure layer inside client.js must behave identically. The client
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
