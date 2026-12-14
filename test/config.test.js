// A-layer tests for the pure configuration layer (ticket 02):
// defaults, read-time normalization, action validation, and write planning.
// config.js is the host copy; the identical logic inside client.js is compared
// against it in parity.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AGENT_IDS,
  FACTORY_SCHEME_ID,
  isPlainObject,
  cloneJson,
  defaultAssignment,
  factoryScheme,
  defaultConfig,
  normalizeAssignment,
  isModelRef,
  normalizeConfig,
  activeSchemeOf,
  applyAction,
  createSchemeFrom,
  planWrite,
} from '../config.js';

test('AGENT_IDS is the fixed directory in display order', () => {
  assert.deepEqual(AGENT_IDS, ['explorer', 'oracle', 'designer', 'fixer', 'observer']);
});

test('defaultAssignment matches spec B exactly', () => {
  assert.deepEqual(defaultAssignment(), {
    enabled: true,
    model: 'inherit',
    effort: 'default',
    fallbacks: [],
    externalTools: 'all',
    promptAppend: '',
  });
});

test('factoryScheme: id "default", no name, five enabled specialists on inherit', () => {
  const scheme = factoryScheme();
  assert.equal(scheme.id, FACTORY_SCHEME_ID);
  assert.equal(scheme.name, '');
  assert.deepEqual(Object.keys(scheme.specialists), AGENT_IDS);
  for (const agent of AGENT_IDS) {
    assert.deepEqual(scheme.specialists[agent], defaultAssignment());
  }
  // Mutating the returned scheme must not corrupt the next factoryScheme().
  scheme.specialists.explorer.enabled = false;
  assert.equal(factoryScheme().specialists.explorer.enabled, true);
});

test('defaultConfig: master on, factory scheme selected, exactly one scheme', () => {
  const config = defaultConfig();
  assert.deepEqual(config, {
    enabled: true,
    specialistsFirst: true,
    delegationStrategy: 'balanced',
    activeScheme: FACTORY_SCHEME_ID,
    schemes: [factoryScheme()],
    externalToolPolicies: {},
  });
});

test('normalizeAssignment repairs every invalid field to schema-valid shape', () => {
  assert.deepEqual(
    normalizeAssignment({ enabled: 'yes', model: { provider: 1 }, effort: 42, externalTools: 5 }),
    defaultAssignment(),
  );
  assert.deepEqual(normalizeAssignment(undefined), defaultAssignment());
  assert.deepEqual(normalizeAssignment('garbage'), defaultAssignment());
  // Model refs survive (cloned, never shared with the input); invalid ones fall back to inherit.
  const ref = { provider: 'openai', model: 'gpt-5' };
  const normalized = normalizeAssignment({ model: ref });
  assert.deepEqual(normalized.model, ref);
  assert.notEqual(normalized.model, ref, 'the output is a copy, never the input object');
  assert.equal(normalizeAssignment({ model: { provider: 'openai' } }).model, 'inherit');
  // A tool list survives; a list with non-string members falls back to all.
  assert.deepEqual(normalizeAssignment({ externalTools: ['github', 'fetch'] }).externalTools, ['github', 'fetch']);
  assert.equal(normalizeAssignment({ externalTools: ['github', 3] }).externalTools, 'all');
  assert.deepEqual(normalizeAssignment({ externalTools: [] }).externalTools, [], 'an empty list is kept (a copy)');
  // Unknown fields are preserved (spec: 未知字段保留不动).
  assert.equal(normalizeAssignment({ note: 'keep me', enabled: true }).note, 'keep me');
  // The input is never mutated.
  const input = { enabled: false, model: 'nope' };
  const snapshot = cloneJson(input);
  normalizeAssignment(input);
  assert.deepEqual(input, snapshot);
});

// ── ticket 05: fallback chain (fallbacks list; the legacy slot migrates in) ──

test('ticket 05: normalizeAssignment migrates the legacy slot into the list', () => {
  // A stored legacy ref migrates to entry 0; the old fields are dropped, so
  // the next whole-schemes write stores the converged shape exactly once.
  const migrated = normalizeAssignment({ fallbackModel: { provider: 'openai', model: 'gpt-5' }, fallbackEffort: 'high' });
  assert.deepEqual(migrated.fallbacks, [{ provider: 'openai', model: 'gpt-5', effort: 'high' }]);
  assert.equal('fallbackModel' in migrated, false);
  assert.equal('fallbackEffort' in migrated, false);
  // A legacy slot on 跟随主会话 migrates to an empty list.
  assert.deepEqual(normalizeAssignment({ fallbackModel: 'inherit' }).fallbacks, []);
  // Missing list fills with []; bad entries repair item by item; cap at 3.
  assert.deepEqual(normalizeAssignment({}).fallbacks, []);
  assert.deepEqual(normalizeAssignment({ fallbacks: 42 }).fallbacks, []);
  assert.deepEqual(
    normalizeAssignment({ fallbacks: [{ provider: 'p', model: 'm', effort: 'high' }, 42, { provider: 1 }, 'garbage'] }).fallbacks,
    [
      { provider: 'p', model: 'm', effort: 'high' },
      { provider: '', model: '', effort: 'default' },
      { provider: '', model: '', effort: 'default' },
    ],
  );
  assert.equal(normalizeAssignment({ fallbacks: [{}, {}, {}, {}] }).fallbacks.length, 3, 'the list caps at MAX_FALLBACKS');
  // The input is never mutated (including during migration).
  const raw = { fallbackModel: { provider: 'p', model: 'm' }, fallbackEffort: 'low' };
  const snapshot = cloneJson(raw);
  normalizeAssignment(raw);
  assert.deepEqual(raw, snapshot);
});

test('ticket 05: scheme copy and createScheme carry the fallback chain through', () => {
  const source = normalizeConfig({
    schemes: [
      {
        id: 'base',
        name: 'Base',
        specialists: {
          oracle: { fallbacks: [{ provider: 'openai', model: 'gpt-5', effort: 'high' }] },
        },
      },
    ],
    activeScheme: 'base',
  });
  const copy = createSchemeFrom(activeSchemeOf(source), 'copy-1', 'Copy');
  assert.deepEqual(copy.specialists.oracle.fallbacks, [{ provider: 'openai', model: 'gpt-5', effort: 'high' }]);
  // applyAction's createScheme copies the active scheme — the chain rides along.
  const created = applyAction(source, { type: 'createScheme', name: 'Gamma' });
  const gamma = created.schemes.find((scheme) => scheme.name === 'Gamma');
  assert.deepEqual(gamma.specialists.oracle.fallbacks, [{ provider: 'openai', model: 'gpt-5', effort: 'high' }]);
  // A legacy stored slot also rides along (already migrated on read).
  const legacy = normalizeConfig({
    schemes: [{ id: 'legacy', name: 'Legacy', specialists: { oracle: { fallbackModel: { provider: 'openai', model: 'gpt-5' } } } }],
    activeScheme: 'legacy',
  });
  const legacyCopy = createSchemeFrom(activeSchemeOf(legacy), 'copy-2', 'Copy2');
  assert.deepEqual(legacyCopy.specialists.oracle.fallbacks, [{ provider: 'openai', model: 'gpt-5', effort: 'default' }]);
});

// ── ticket 05: fallback chain writes ─────────────────────────────────────────

test('ticket 05: the fallback writes follow the same shape-only validation as the primary route', () => {
  const config = applyAction(undefined, { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-6' } });
  // addFallback appends an unset placeholder entry.
  const added = applyAction(config, { type: 'addFallback', agent: 'explorer' });
  assert.deepEqual(activeSchemeOf(added).specialists.explorer.fallbacks, [{ provider: '', model: '', effort: 'default' }]);
  // A valid ref is stored as a plain entry (catalog-independent).
  const withModel = applyAction(added, { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: { provider: 'anthropic', model: 'claude' } });
  assert.deepEqual(activeSchemeOf(withModel).specialists.explorer.fallbacks[0], { provider: 'anthropic', model: 'claude', effort: 'default' });
  // There is no 'inherit' entry state: removal goes through removeFallback.
  assert.equal(applyAction(withModel, { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: 'inherit' }), null);
  // Bad shapes are rejected, never stored.
  assert.equal(applyAction(withModel, { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: { provider: 1, model: 'm' } }), null);
  assert.equal(applyAction(withModel, { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: 'garbage' }), null);
  assert.equal(applyAction(withModel, { type: 'selectFallbackModel', agent: 'chief', index: 0, model: { provider: 'p', model: 'm' } }), null);
  assert.equal(applyAction(withModel, { type: 'selectFallbackModel', agent: 'explorer' }), null);
  assert.equal(applyAction(withModel, { type: 'selectFallbackModel', agent: 'explorer', index: 1, model: { provider: 'p', model: 'm' } }), null, 'out-of-bounds index');
  assert.equal(applyAction(withModel, { type: 'selectFallbackModel', agent: 'explorer', index: -1, model: { provider: 'p', model: 'm' } }), null);
  // An effort string is required and stored verbatim, per entry.
  const withEffort = applyAction(withModel, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'high' });
  assert.equal(activeSchemeOf(withEffort).specialists.explorer.fallbacks[0].effort, 'high');
  assert.equal(applyAction(withModel, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: '' }), null);
  assert.equal(applyAction(withModel, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 7 }), null);
  assert.equal(applyAction(withModel, { type: 'selectFallbackEffort', agent: 'explorer' }), null);
  // The list caps at MAX_FALLBACKS (3).
  let capped = withModel;
  while (activeSchemeOf(capped).specialists.explorer.fallbacks.length < 3) {
    capped = applyAction(capped, { type: 'addFallback', agent: 'explorer' });
  }
  assert.equal(activeSchemeOf(capped).specialists.explorer.fallbacks.length, 3);
  assert.equal(applyAction(capped, { type: 'addFallback', agent: 'explorer' }), null, 'the fourth entry is refused');
  // removeFallback splices the entry at the index.
  const removed = applyAction(capped, { type: 'removeFallback', agent: 'explorer', index: 1 });
  const kept = activeSchemeOf(removed).specialists.explorer.fallbacks;
  assert.equal(kept.length, 2);
  assert.deepEqual(kept[0], { provider: 'anthropic', model: 'claude', effort: 'default' });
  assert.equal(applyAction(removed, { type: 'removeFallback', agent: 'explorer', index: 5 }), null);
  // Writes never mutate the input.
  const snapshot = cloneJson(withModel);
  applyAction(withModel, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'max' });
  applyAction(withModel, { type: 'removeFallback', agent: 'explorer', index: 0 });
  assert.deepEqual(withModel, snapshot);
});

test('ticket 05: the two-stage lock gates every fallback write, per entry', () => {
  // Group lock: while the primary model follows the main session, no fallback
  // write may slip through — not even onto a migrated concrete entry.
  const stored = normalizeConfig({
    schemes: [{
      id: 'base',
      specialists: {
        explorer: { model: 'inherit', fallbackModel: { provider: 'openai', model: 'gpt-5' }, fallbackEffort: 'high' },
      },
    }],
    activeScheme: 'base',
  });
  assert.equal(applyAction(stored, { type: 'addFallback', agent: 'explorer' }), null);
  assert.equal(applyAction(stored, { type: 'removeFallback', agent: 'explorer', index: 0 }), null);
  assert.equal(applyAction(stored, { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: { provider: 'p', model: 'm' } }), null);
  assert.equal(applyAction(stored, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'max' }), null);
  // Unlock with a concrete primary model: the migrated concrete entry makes
  // the effort half writable at once.
  const unlocked = applyAction(stored, { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-6' } });
  const early = applyAction(unlocked, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'low' });
  assert.equal(activeSchemeOf(early).specialists.explorer.fallbacks[0].effort, 'low');
  // Second stage on a fresh seed: the group unlocked, but with the entry's
  // own model unset the effort half stays locked (per entry).
  const unlockedFresh = applyAction(undefined, { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-6' } });
  const seeded = applyAction(unlockedFresh, { type: 'addFallback', agent: 'explorer' });
  assert.equal(applyAction(seeded, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'max' }), null);
  assert.equal(applyAction(seeded, { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: { provider: 'p', model: 'm' } }).schemes[0].specialists.explorer.fallbacks[0].provider, 'p');
  // Unlocking works both ways: setting the primary back to inherit locks
  // again but keeps the stored chain intact (设置保留).
  const withEffort = applyAction(early, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'max' });
  const back = applyAction(withEffort, { type: 'selectModel', agent: 'explorer', model: 'inherit' });
  const explorer = activeSchemeOf(back).specialists.explorer;
  assert.deepEqual(explorer.fallbacks, [{ provider: 'openai', model: 'gpt-5', effort: 'max' }]);
  assert.equal(applyAction(back, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'high' }), null);
  // planWrite routes every fallback action through the schemes subtree; on
  // the fresh seed (entry model unset) the effort write plans nothing.
  const ops = planWrite(seeded, { type: 'selectFallbackModel', agent: 'explorer', index: 0, model: { provider: 'p', model: 'm' } });
  assert.equal(ops.length, 1);
  assert.deepEqual(ops[0].path, ['schemes']);
  assert.equal(planWrite(seeded, { type: 'selectFallbackEffort', agent: 'explorer', index: 0, effort: 'high' }), null);
  assert.deepEqual(planWrite(seeded, { type: 'addFallback', agent: 'explorer' }).map((op) => op.path), [['schemes']]);
  assert.deepEqual(planWrite(seeded, { type: 'removeFallback', agent: 'explorer', index: 0 }).map((op) => op.path), [['schemes']]);
});

// ── ticket 03 (upstream-parity): per-specialist extra instructions (promptAppend) ──

test('ticket 03: promptAppend stores the string verbatim and repairs non-strings to ""', () => {
  // A string survives verbatim — stored without trimming (trimming happens
  // at attach time); normalization must not "tidy" user prose.
  assert.equal(normalizeAssignment({ promptAppend: '  keep the prose  ' }).promptAppend, '  keep the prose  ');
  assert.equal(normalizeAssignment({ promptAppend: '多行\n说明' }).promptAppend, '多行\n说明');
  // Non-strings repair to the default empty string.
  assert.equal(normalizeAssignment({}).promptAppend, '');
  assert.equal(normalizeAssignment({ promptAppend: 42 }).promptAppend, '');
  assert.equal(normalizeAssignment({ promptAppend: null }).promptAppend, '');
  // The input is never mutated.
  const raw = { promptAppend: 'x' };
  const snapshot = cloneJson(raw);
  normalizeAssignment(raw);
  assert.deepEqual(raw, snapshot);
});

test('ticket 03: setPromptAppend writes through withSpecialistField and rejects garbage', () => {
  const config = applyAction(undefined, { type: 'setPromptAppend', agent: 'oracle', value: 'Read the ADRs first.' });
  assert.equal(activeSchemeOf(config).specialists.oracle.promptAppend, 'Read the ADRs first.');
  // Other specialists stay on the default.
  assert.equal(activeSchemeOf(config).specialists.explorer.promptAppend, '');
  // Rejection cases: unknown agent, missing/invalid value.
  assert.equal(applyAction(config, { type: 'setPromptAppend', agent: 'chief', value: 'x' }), null);
  assert.equal(applyAction(config, { type: 'setPromptAppend', agent: 'oracle', value: 42 }), null);
  assert.equal(applyAction(config, { type: 'setPromptAppend', agent: 'oracle' }), null);
  assert.equal(applyAction(config, { type: 'setPromptAppend' }), null);
  // Writes never mutate the input.
  const snapshot = cloneJson(config);
  applyAction(config, { type: 'setPromptAppend', agent: 'oracle', value: 'more' });
  assert.deepEqual(config, snapshot);
  // scheme copy and createScheme carry the prose through.
  const created = applyAction(config, { type: 'createScheme', name: 'Gamma' });
  const gamma = created.schemes.find((scheme) => scheme.name === 'Gamma');
  assert.equal(gamma.specialists.oracle.promptAppend, 'Read the ADRs first.');
});

test('ticket 03: planWrite routes setPromptAppend through the schemes subtree only', () => {
  const ops = planWrite(undefined, { type: 'setPromptAppend', agent: 'explorer', value: 'one line' });
  assert.deepEqual(ops.map((op) => op.path), [['schemes']]);
  // Rejections plan nothing.
  assert.equal(planWrite(undefined, { type: 'setPromptAppend', agent: 'chief', value: 'x' }), null);
  assert.equal(planWrite(undefined, { type: 'setPromptAppend', agent: 'explorer', value: 3 }), null);
});

test('normalizeConfig repairs garbage into the canonical default', () => {
  for (const raw of [undefined, null, 42, 'x', [], true]) {
    assert.deepEqual(normalizeConfig(raw), defaultConfig());
  }
});

test('normalizeConfig backfills missing specialist entries and repairs corrupted ones', () => {
  const config = normalizeConfig({
    schemes: [
      {
        id: 'x',
        name: 'N',
        specialists: {
          explorer: { enabled: false },
          // oracle missing entirely
          designer: { model: { provider: 'p', model: 'm' } },
          fixer: 'not-an-object',
        },
      },
    ],
    activeScheme: 'x',
  });
  assert.equal(config.schemes.length, 2); // factory re-created at the front
  const x = config.schemes.find((scheme) => scheme.id === 'x');
  assert.equal(x.specialists.explorer.enabled, false);
  assert.equal(x.specialists.explorer.model, 'inherit');
  assert.deepEqual(x.specialists.oracle, defaultAssignment());
  assert.deepEqual(x.specialists.designer.model, { provider: 'p', model: 'm' });
  assert.deepEqual(x.specialists.fixer, defaultAssignment());
  assert.deepEqual(x.specialists.observer, defaultAssignment());
});

test('normalizeConfig keeps unknown fields, unknown specialists, and dedupes ids', () => {
  const config = normalizeConfig({
    schemes: [
      { id: 'a', futureField: 'kept', specialists: { explorer: { enabled: false, extra: 1 }, mystery: { x: 1 }, junk: 3 } },
      { id: 'a', name: 'duplicate dropped' },
      { id: 'b', specialists: { notanagent: 'scalar-dropped', valid: { enabled: true } } },
    ],
    activeScheme: 'a',
  });
  // The factory scheme is ensured even when the user never mentions it,
  // and a user scheme reusing the factory id merges into it (first one wins).
  assert.deepEqual(config.schemes.map((scheme) => scheme.id), [FACTORY_SCHEME_ID, 'a', 'b']);
  const a = config.schemes.find((scheme) => scheme.id === 'a');
  const b = config.schemes.find((scheme) => scheme.id === 'b');
  assert.equal(a.futureField, 'kept');
  assert.equal(a.specialists.explorer.extra, 1);
  assert.equal(a.specialists.mystery.x, 1);
  assert.equal('junk' in a.specialists, false);
  assert.equal(b.specialists.notanagent, undefined);
  // Unknown specialists are preserved verbatim (unknown fields stay untouched).
  assert.deepEqual(b.specialists.valid, { enabled: true });
});

test('normalizeConfig re-creates the factory scheme at the front when gone', () => {
  const config = normalizeConfig({ schemes: [{ id: 'only' }], activeScheme: 'only' });
  assert.deepEqual(config.schemes.map((scheme) => scheme.id), [FACTORY_SCHEME_ID, 'only']);
  assert.equal(config.activeScheme, 'only');
});

test('normalizeConfig falls back to "default" when activeScheme dangles', () => {
  const config = normalizeConfig({ schemes: [{ id: 'real' }], activeScheme: 'ghost' });
  assert.equal(config.activeScheme, FACTORY_SCHEME_ID);
  assert.equal(activeSchemeOf(config).id, FACTORY_SCHEME_ID);
});

test('normalizeConfig never mutates its input', () => {
  const raw = { enabled: false, activeScheme: 'zz', schemes: [{ id: 'zz', specialists: { explorer: { enabled: false } } }] };
  const snapshot = cloneJson(raw);
  normalizeConfig(raw);
  assert.deepEqual(raw, snapshot);
});

test('applyAction rejects invalid actions and never mutates the input config', () => {
  const config = defaultConfig();
  const snapshot = cloneJson(config);
  assert.equal(applyAction(config, null), null);
  assert.equal(applyAction(config, {}), null);
  assert.equal(applyAction(config, { type: 'toggleMaster' }), null);
  assert.equal(applyAction(config, { type: 'toggleMaster', value: 'off' }), null);
  assert.equal(applyAction(config, { type: 'toggleSpecialistsFirst' }), null);
  assert.equal(applyAction(config, { type: 'toggleSpecialistsFirst', value: 'yes' }), null);
  assert.equal(applyAction(config, { type: 'toggleSpecialist', agent: 'explorer' }), null);
  assert.equal(applyAction(config, { type: 'toggleSpecialist', agent: 'chief', value: true }), null);
  assert.equal(applyAction(config, { type: 'toggleSpecialist', agent: 'explorer', value: 1 }), null);
  assert.equal(applyAction(config, { type: 'deleteScheme' }), null);
  assert.deepEqual(config, snapshot);
});

test('applyAction toggleMaster flips only the master switch', () => {
  const next = applyAction(defaultConfig(), { type: 'toggleMaster', value: false });
  assert.equal(next.enabled, false);
  // Everything else untouched: settings are kept while disabled.
  assert.equal(next.activeScheme, FACTORY_SCHEME_ID);
  assert.deepEqual(next.schemes, defaultConfig().schemes);
  assert.equal(applyAction(next, { type: 'toggleMaster', value: true }).enabled, true);
});

test('applyAction toggleSpecialistsFirst flips only that switch', () => {
  const next = applyAction(defaultConfig(), { type: 'toggleSpecialistsFirst', value: false });
  assert.equal(next.specialistsFirst, false);
  // Everything else untouched.
  assert.equal(next.enabled, true);
  assert.equal(next.activeScheme, FACTORY_SCHEME_ID);
  assert.deepEqual(next.schemes, defaultConfig().schemes);
  assert.equal(applyAction(next, { type: 'toggleSpecialistsFirst', value: true }).specialistsFirst, true);
});

test('applyAction setDelegationStrategy accepts only known tiers', () => {
  assert.equal(applyAction(defaultConfig(), { type: 'setDelegationStrategy', value: 'conservative' }).delegationStrategy, 'conservative');
  assert.equal(applyAction(defaultConfig(), { type: 'setDelegationStrategy', value: 'aggressive' }).delegationStrategy, 'aggressive');
  assert.equal(applyAction(defaultConfig(), { type: 'setDelegationStrategy', value: 'loud' }), null);
  assert.equal(applyAction(defaultConfig(), { type: 'setDelegationStrategy', value: 42 }), null);
  // normalizeConfig repairs an unknown stored tier back to the default.
  assert.equal(normalizeConfig({ delegationStrategy: 'loud' }).delegationStrategy, 'balanced');
  assert.equal(normalizeConfig({}).delegationStrategy, 'balanced');
});

test('applyAction toggleSpecialist flips one agent and repairs a corrupted assignment', () => {
  const corrupted = {
    enabled: true,
    activeScheme: FACTORY_SCHEME_ID,
    schemes: [{ id: FACTORY_SCHEME_ID, specialists: { explorer: { enabled: true, model: 'bogus', effort: null } } }],
  };
  const next = applyAction(corrupted, { type: 'toggleSpecialist', agent: 'explorer', value: false });
  const explorer = activeSchemeOf(next).specialists.explorer;
  assert.equal(explorer.enabled, false);
  // The corrupted assignment was repaired so the written value is schema-valid.
  assert.deepEqual(explorer, { ...defaultAssignment(), enabled: false });
  assert.deepEqual(activeSchemeOf(next).specialists.oracle, defaultAssignment());
});

test('applyAction toggleSpecialist works on a non-factory scheme and keeps others', () => {
  const config = normalizeConfig({
    schemes: [{ id: 'cheap', specialists: { oracle: { enabled: false } } }],
    activeScheme: 'cheap',
  });
  const next = applyAction(config, { type: 'toggleSpecialist', agent: 'oracle', value: true });
  assert.equal(activeSchemeOf(next).specialists.oracle.enabled, true);
  assert.equal(next.schemes.length, 2, 'factory scheme still present');
});

test('planWrite maps actions to whole-volatile-field writes with a version fence', () => {
  const config = defaultConfig();

  const master = planWrite(config, { type: 'toggleMaster', value: false });
  assert.deepEqual(master, [{ op: 'set', path: ['enabled'], value: false }]);

  const specialistsFirst = planWrite(config, { type: 'toggleSpecialistsFirst', value: false });
  assert.deepEqual(specialistsFirst, [{ op: 'set', path: ['specialistsFirst'], value: false }]);

  const strategy = planWrite(config, { type: 'setDelegationStrategy', value: 'conservative' });
  assert.deepEqual(strategy, [{ op: 'set', path: ['delegationStrategy'], value: 'conservative' }]);

  const specialist = planWrite(config, { type: 'toggleSpecialist', agent: 'fixer', value: false });
  assert.equal(specialist.length, 1);
  assert.equal(specialist[0].op, 'set');
  assert.deepEqual(specialist[0].path, ['schemes']);
  const schemes = specialist[0].value;
  assert.equal(schemes[0].specialists.fixer.enabled, false);

  // Every invalid action plans nothing.
  assert.equal(planWrite(config, { type: 'toggleSpecialist', agent: 'ghost', value: true }), null);
});

test('planned writes round-trip: apply them to a stored config, re-read stays stable', () => {
  // Simulates the store: ops apply by path onto the stored value object.
  let stored = defaultConfig();
  const applyOps = (ops) => {
    for (const { path, value } of ops) {
      let target = stored;
      for (const key of path.slice(0, -1)) target = target[key];
      target[path[path.length - 1]] = cloneJson(value);
    }
  };

  applyOps(planWrite(stored, { type: 'toggleSpecialist', agent: 'explorer', value: false }));
  applyOps(planWrite(stored, { type: 'toggleMaster', value: false }));
  applyOps(planWrite(stored, { type: 'toggleSpecialistsFirst', value: false }));
  applyOps(planWrite(stored, { type: 'setDelegationStrategy', value: 'conservative' }));
  applyOps(planWrite(stored, { type: 'toggleSpecialist', agent: 'designer', value: false }));

  const reread = normalizeConfig(stored);
  assert.equal(reread.enabled, false);
  assert.equal(reread.specialistsFirst, false);
  assert.equal(reread.delegationStrategy, 'conservative');
  const scheme = activeSchemeOf(reread);
  assert.equal(scheme.specialists.explorer.enabled, false);
  assert.equal(scheme.specialists.designer.enabled, false);
  assert.equal(scheme.specialists.oracle.enabled, true, 'untouched agent keeps its setting');
});

test('isModelRef accepts only { provider: string, model: string }', () => {
  assert.equal(isModelRef({ provider: 'a', model: 'b' }), true);
  assert.equal(isModelRef({ provider: 'a' }), false);
  assert.equal(isModelRef({ provider: 1, model: 'b' }), false);
  assert.equal(isModelRef('inherit'), false);
  assert.equal(isModelRef(null), false);
  assert.equal(isModelRef([]), false);
});

test('small pure helpers behave', () => {
  assert.equal(isPlainObject({}), true);
  assert.equal(isPlainObject([]), false);
  assert.equal(isPlainObject(null), false);
  assert.equal(isPlainObject('x'), false);
  const value = { a: { b: [1] } };
  const copy = cloneJson(value);
  assert.deepEqual(copy, value);
  assert.notEqual(copy, value);
  assert.notEqual(copy.a, value.a);
});
