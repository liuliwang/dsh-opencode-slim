// A-layer tests for the scheme CRUD pure functions (ticket 03): name
// validation, create-from-copy (deep + independent), rename, delete with the
// two selection rules, factory-scheme protection, and minimal write planning.
// config.js is the host copy; the identical logic inside client.js is compared
// against it in parity.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  AGENT_IDS,
  FACTORY_SCHEME_ID,
  SCHEME_NAME_MAX,
  cloneJson,
  factoryScheme,
  defaultConfig,
  normalizeConfig,
  applyAction,
  planWrite,
  validateSchemeName,
  nextSchemeId,
  createSchemeFrom,
} from '../config.js';

// A second scheme to build scenarios against: one specialist switched off so
// "deep copy" assertions have something non-default to compare.
function customScheme(id, name) {
  const scheme = factoryScheme();
  scheme.id = id;
  scheme.name = name;
  scheme.specialists.explorer.enabled = false;
  scheme.specialists.oracle.model = { provider: 'openai', model: 'gpt-5' };
  return scheme;
}

function configWith(...schemes) {
  const config = defaultConfig();
  config.schemes.push(...schemes);
  return normalizeConfig(config);
}

test('SCHEME_NAME_MAX is 40 (spec B: 1–40 characters)', () => {
  assert.equal(SCHEME_NAME_MAX, 40);
});

// ── validateSchemeName ──────────────────────────────────────────────────────

test('validateSchemeName trims and accepts a unique name', () => {
  const schemes = [{ id: 'a', name: 'Alpha' }];
  assert.deepEqual(validateSchemeName('  Beta  ', schemes), { ok: true, name: 'Beta' });
});

test('validateSchemeName rejects empty and whitespace-only names', () => {
  const schemes = [];
  assert.deepEqual(validateSchemeName('', schemes), { ok: false, reason: 'empty' });
  assert.deepEqual(validateSchemeName('   ', schemes), { ok: false, reason: 'empty' });
  assert.deepEqual(validateSchemeName(null, schemes), { ok: false, reason: 'empty' });
  assert.deepEqual(validateSchemeName(42, schemes), { ok: false, reason: 'empty' });
  assert.deepEqual(validateSchemeName(undefined, schemes), { ok: false, reason: 'empty' });
});

test('validateSchemeName rejects names longer than 40 characters after trimming', () => {
  const schemes = [];
  assert.equal(validateSchemeName('x'.repeat(SCHEME_NAME_MAX), schemes).ok, true);
  assert.equal(validateSchemeName(' ' + 'x'.repeat(SCHEME_NAME_MAX) + ' ', schemes).ok, true, 'trimming brings it back to the limit');
  assert.deepEqual(validateSchemeName('x'.repeat(SCHEME_NAME_MAX + 1), schemes), { ok: false, reason: 'long' });
});

test('validateSchemeName is case-insensitive on duplicates', () => {
  const schemes = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: '写代码' }];
  assert.deepEqual(validateSchemeName('ALPHA', schemes), { ok: false, reason: 'duplicate' });
  assert.deepEqual(validateSchemeName(' alpha ', schemes), { ok: false, reason: 'duplicate' });
  assert.deepEqual(validateSchemeName('写代码', schemes), { ok: false, reason: 'duplicate' });
  assert.equal(validateSchemeName('写代码2', schemes).ok, true);
});

test('validateSchemeName duplicate check compares trimmed stored names', () => {
  const schemes = [{ id: 'a', name: ' Alpha ' }];
  assert.deepEqual(validateSchemeName('alpha', schemes), { ok: false, reason: 'duplicate' });
});

test('validateSchemeName excludeId leaves one scheme out of the duplicate check', () => {
  const schemes = [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }];
  assert.equal(validateSchemeName('Alpha', schemes, 'a').ok, true, 'a scheme may keep its own name on rename');
  assert.deepEqual(validateSchemeName('Alpha', schemes, 'b'), { ok: false, reason: 'duplicate' });
  // Unknown excludeId behaves like no exclusion.
  assert.deepEqual(validateSchemeName('Alpha', schemes, 'zzz'), { ok: false, reason: 'duplicate' });
});

// ── nextSchemeId ────────────────────────────────────────────────────────────

test('nextSchemeId hands out the smallest unused scheme-N', () => {
  assert.equal(nextSchemeId([]), 'scheme-1');
  assert.equal(nextSchemeId([{ id: 'scheme-1' }]), 'scheme-2');
  assert.equal(nextSchemeId([{ id: 'scheme-1' }, { id: 'scheme-3' }]), 'scheme-2');
  assert.equal(nextSchemeId([{ id: 'scheme-2' }]), 'scheme-1');
  assert.equal(nextSchemeId([{ id: FACTORY_SCHEME_ID }, { id: 'scheme-1' }]), 'scheme-2');
  // Malformed entries are ignored, not fatal.
  assert.equal(nextSchemeId([null, 'x', { id: 3 }, {}]), 'scheme-1');
});

// ── createSchemeFrom ────────────────────────────────────────────────────────

test('createSchemeFrom returns a full deep copy under a new id and name', () => {
  const source = customScheme('a', 'Alpha');
  const copy = createSchemeFrom(source, 'scheme-1', 'Beta');
  assert.equal(copy.id, 'scheme-1');
  assert.equal(copy.name, 'Beta');
  assert.deepEqual(copy.specialists, source.specialists, 'content is a full copy');
  assert.notEqual(copy, source);
  assert.notEqual(copy.specialists, source.specialists);
  assert.notEqual(copy.specialists.explorer, source.specialists.explorer);
});

test('editing the created scheme does not affect the source (independent copy)', () => {
  const source = customScheme('a', 'Alpha');
  const copy = createSchemeFrom(source, 'scheme-1', 'Beta');
  copy.specialists.explorer.enabled = true;
  copy.specialists.oracle.model = { provider: 'anthropic', model: 'opus' };
  copy.name = 'Renamed';
  assert.equal(source.specialists.explorer.enabled, false);
  assert.deepEqual(source.specialists.oracle.model, { provider: 'openai', model: 'gpt-5' });
  assert.equal(source.name, 'Alpha');
});

test('createSchemeFrom tolerates a garbage source', () => {
  assert.deepEqual(createSchemeFrom(null, 'x', 'N'), { id: 'x', name: 'N' });
  assert.deepEqual(createSchemeFrom(42, 'x', 'N'), { id: 'x', name: 'N' });
});

// ── applyAction: selectScheme ───────────────────────────────────────────────

test('selectScheme switches the selection and nothing else', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  const next = applyAction(config, { type: 'selectScheme', id: 'a' });
  assert.equal(next.activeScheme, 'a');
  assert.deepEqual(next.schemes, config.schemes);
  assert.equal(next.enabled, config.enabled);
});

test('selectScheme rejects unknown and malformed ids', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  assert.equal(applyAction(config, { type: 'selectScheme', id: 'ghost' }), null);
  assert.equal(applyAction(config, { type: 'selectScheme' }), null);
  assert.equal(applyAction(config, { type: 'selectScheme', id: 3 }), null);
});

// ── applyAction: createScheme ───────────────────────────────────────────────

test('createScheme copies the CURRENT scheme in full and switches to the copy', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  config.activeScheme = 'a';
  const current = config.schemes.find((scheme) => scheme.id === 'a');
  const next = applyAction(config, { type: 'createScheme', name: ' Beta ' });
  const created = next.schemes[next.schemes.length - 1];
  assert.equal(next.schemes.length, 3, 'factory + custom + created');
  assert.equal(created.id, 'scheme-1');
  assert.equal(created.name, 'Beta', 'the name is trimmed');
  assert.deepEqual(created.specialists, current.specialists, 'the copy carries the current scheme content');
  assert.equal(next.activeScheme, 'scheme-1', 'the new scheme becomes active');
  assert.equal(next.schemes[0].id, FACTORY_SCHEME_ID, 'factory stays first');
  // The created scheme is independent: editing it must not touch the source.
  created.specialists.explorer.enabled = true;
  assert.equal(current.specialists.explorer.enabled, false);
});

test('createScheme appends in creation order and ids do not collide', () => {
  const config = configWith(
    customScheme('a', 'Alpha'),
    customScheme('b', 'Beta'),
  );
  config.schemes.push({ id: 'scheme-1', name: '占用', specialists: factoryScheme().specialists });
  const next = applyAction(config, { type: 'createScheme', name: 'Gamma' });
  const created = next.schemes[next.schemes.length - 1];
  assert.equal(created.id, 'scheme-2', 'scheme-1 is already taken');
});

test('createScheme against the factory copy also works (factory stays first)', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  const next = applyAction(config, { type: 'createScheme', name: 'Beta' });
  const created = next.schemes[next.schemes.length - 1];
  assert.equal(created.id, 'scheme-1');
  assert.equal(created.name, 'Beta');
  assert.equal(created.specialists.explorer.enabled, true, 'the copy mirrors the active (factory) scheme');
  assert.deepEqual(created.specialists, config.schemes[0].specialists);
});

test('createScheme rejects invalid names and writes nothing', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  assert.equal(applyAction(config, { type: 'createScheme', name: '   ' }), null, 'empty');
  assert.equal(applyAction(config, { type: 'createScheme', name: 'x'.repeat(41) }), null, 'too long');
  assert.equal(applyAction(config, { type: 'createScheme', name: 'alpha' }), null, 'duplicate case-insensitive');
  assert.equal(applyAction(config, { type: 'createScheme' }), null, 'missing name');
});

// ── applyAction: renameScheme ───────────────────────────────────────────────

test('renameScheme trims the name and changes nothing else', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  const before = config.schemes.find((scheme) => scheme.id === 'a');
  const next = applyAction(config, { type: 'renameScheme', id: 'a', name: '  写代码  ' });
  const renamed = next.schemes.find((scheme) => scheme.id === 'a');
  assert.equal(renamed.name, '写代码');
  assert.deepEqual(renamed.specialists, before.specialists, 'content is unchanged');
  assert.equal(next.activeScheme, config.activeScheme, 'selection is unchanged');
  assert.equal(next.schemes.length, config.schemes.length);
});

test('renameScheme allows keeping the current name (trimmed) but not duplicates', () => {
  const config = configWith(customScheme('a', 'Alpha'), customScheme('b', 'Beta'));
  const next = applyAction(config, { type: 'renameScheme', id: 'a', name: 'Alpha' });
  assert.equal(next.schemes.find((scheme) => scheme.id === 'a').name, 'Alpha', 'own name is fine');
  assert.equal(applyAction(config, { type: 'renameScheme', id: 'a', name: 'beta' }), null, 'another scheme name is not');
  assert.equal(applyAction(config, { type: 'renameScheme', id: 'a', name: '  ' }), null, 'empty is not');
  assert.equal(applyAction(config, { type: 'renameScheme', id: 'ghost', name: 'X' }), null);
  assert.equal(applyAction(config, { type: 'renameScheme', name: 'X' }), null);
});

test('the factory scheme cannot be renamed', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  assert.equal(applyAction(config, { type: 'renameScheme', id: FACTORY_SCHEME_ID, name: 'Nope' }), null);
});

// ── applyAction: deleteScheme ───────────────────────────────────────────────

test('deleting the CURRENT scheme falls back to the factory scheme', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  config.activeScheme = 'a';
  const next = applyAction(config, { type: 'deleteScheme', id: 'a' });
  assert.equal(next.schemes.length, 1);
  assert.equal(next.activeScheme, FACTORY_SCHEME_ID);
});

test('deleting a NON-current scheme leaves the selection unchanged', () => {
  const config = configWith(customScheme('a', 'Alpha'), customScheme('b', 'Beta'));
  config.activeScheme = 'b';
  const next = applyAction(config, { type: 'deleteScheme', id: 'a' });
  assert.equal(next.schemes.length, 2);
  assert.equal(next.schemes.some((scheme) => scheme.id === 'a'), false);
  assert.equal(next.activeScheme, 'b');
});

test('deleteScheme rejects the factory scheme and unknown ids', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  assert.equal(applyAction(config, { type: 'deleteScheme', id: FACTORY_SCHEME_ID }), null);
  assert.equal(applyAction(config, { type: 'deleteScheme', id: 'ghost' }), null);
  assert.equal(applyAction(config, { type: 'deleteScheme' }), null);
});

// ── input immutability ──────────────────────────────────────────────────────

test('no scheme action mutates the input config', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  const snapshot = cloneJson(config);
  for (const action of [
    { type: 'selectScheme', id: 'a' },
    { type: 'createScheme', name: 'Beta' },
    { type: 'createScheme', name: '' },
    { type: 'renameScheme', id: 'a', name: 'Gamma' },
    { type: 'renameScheme', id: FACTORY_SCHEME_ID, name: 'X' },
    { type: 'deleteScheme', id: 'a' },
    { type: 'deleteScheme', id: FACTORY_SCHEME_ID },
  ]) {
    applyAction(config, action);
    assert.deepEqual(config, snapshot, `input unchanged after ${action.type}`);
  }
});

// ── planWrite ───────────────────────────────────────────────────────────────

test('planWrite: selectScheme touches only activeScheme', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  assert.deepEqual(planWrite(config, { type: 'selectScheme', id: 'a' }), [
    { op: 'set', path: ['activeScheme'], value: 'a' },
  ]);
});

test('planWrite: createScheme writes schemes + activeScheme in one revision', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  const ops = planWrite(config, { type: 'createScheme', name: 'Beta' });
  assert.deepEqual(ops.map((op) => op.path), [['schemes'], ['activeScheme']]);
  const next = applyAction(config, { type: 'createScheme', name: 'Beta' });
  assert.deepEqual(ops[0].value, next.schemes);
  assert.deepEqual(ops[1].value, next.activeScheme);
});

test('planWrite: deleteScheme writes schemes + activeScheme (fallback included)', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  config.activeScheme = 'a';
  const ops = planWrite(config, { type: 'deleteScheme', id: 'a' });
  assert.deepEqual(ops.map((op) => op.path), [['schemes'], ['activeScheme']]);
  assert.deepEqual(ops[1].value, FACTORY_SCHEME_ID, 'the fallback rides along in the same revision');
});

test('planWrite: renameScheme and toggleSpecialist touch only schemes', () => {
  const config = configWith(customScheme('a', 'Alpha'));
  const renameOps = planWrite(config, { type: 'renameScheme', id: 'a', name: 'Gamma' });
  assert.deepEqual(renameOps.map((op) => op.path), [['schemes']]);
  const toggleOps = planWrite(config, { type: 'toggleSpecialist', agent: 'oracle', value: false });
  assert.deepEqual(toggleOps.map((op) => op.path), [['schemes']]);
});

test('planWrite returns null exactly when applyAction does', () => {
  const config = configWith(customScheme('a', 'Alpha'), customScheme('b', 'Beta'));
  for (const action of [
    { type: 'deleteScheme', id: FACTORY_SCHEME_ID },
    { type: 'renameScheme', id: 'a', name: 'beta' },
    { type: 'createScheme', name: 'x'.repeat(41) },
    { type: 'selectScheme', id: 'ghost' },
    { type: 'toggleMaster', value: 'yes' },
    { type: 'unknown' },
  ]) {
    assert.equal(planWrite(config, action), null, action.type);
    assert.equal(applyAction(config, action), null, action.type);
  }
});

// ── round-trip: writes reproduce applyAction exactly ────────────────────────

function applyOps(config, ops) {
  const next = cloneJson(config);
  for (const op of ops) {
    let cursor = next;
    for (let i = 0; i < op.path.length - 1; i++) cursor = cursor[op.path[i]];
    cursor[op.path[op.path.length - 1]] = cloneJson(op.value);
  }
  return next;
}

test('creating, renaming, selecting and deleting round-trip through planWrite', () => {
  let config = configWith(customScheme('a', 'Alpha'));

  config = applyOps(config, planWrite(config, { type: 'createScheme', name: ' Beta ' }));
  assert.deepEqual(config.schemes.map((scheme) => scheme.id), [FACTORY_SCHEME_ID, 'a', 'scheme-1']);
  assert.equal(config.activeScheme, 'scheme-1');
  assert.deepEqual(config, applyAction(configWith(customScheme('a', 'Alpha')), { type: 'createScheme', name: ' Beta ' }));

  config = applyOps(config, planWrite(config, { type: 'renameScheme', id: 'scheme-1', name: '写代码' }));
  assert.equal(config.schemes[2].name, '写代码');
  assert.equal(config.activeScheme, 'scheme-1');

  config = applyOps(config, planWrite(config, { type: 'selectScheme', id: 'a' }));
  assert.equal(config.activeScheme, 'a');

  config = applyOps(config, planWrite(config, { type: 'deleteScheme', id: 'a' }));
  assert.deepEqual(config.schemes.map((scheme) => scheme.id), [FACTORY_SCHEME_ID, 'scheme-1']);
  assert.equal(config.activeScheme, FACTORY_SCHEME_ID, 'deleting the current scheme falls back to 默认');
});
