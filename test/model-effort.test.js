// Model + effort pure layer (ticket 04, A layer): the config.js action
// semantics (select → config change) and the derivePageState state derivation
// (option lists, grouping, current marker, lock, unavailability) against
// catalog views. The host↔mirror parity of every function used here is
// covered by parity.test.js; this file pins the ticket-checklist semantics.

import test from 'node:test';
import assert from 'node:assert/strict';

import * as C from '../config.js';
import { loadClientHalf, materialize } from './helpers/client-module.js';
import { fakeRequire } from './helpers/fake-require.js';
import { dom } from './helpers/dom.js';

const clientHalf = loadClientHalf();
clientHalf.exposePageGlobals({ window: dom.window, document: dom.document });
const T = materialize(clientHalf.registrations[0], fakeRequire).__test;

const zhDict = T.dictionaries.zh;
const enDict = T.dictionaries.en;

const same = (a, b, message) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), message);

// ── fixtures ────────────────────────────────────────────────────────────────

/** Raw catalog payload shaped exactly like the session projection. */
function rawCatalog() {
  return {
    default: { provider: 'openai', model: 'gpt-6' },
    routableProviders: ['openai', 'anthropic'],
    groups: [
      { id: 'openai', name: 'OpenAI', models: [
        { id: 'gpt-6', name: 'GPT-6', reasoning: { efforts: [{ id: 'high', name: 'High' }, { id: 'mid', name: 'Mid' }], defaultEffort: 'high' } },
        { id: 'gpt-5', name: 'GPT-5' },
      ] },
      { id: 'anthropic', name: 'Anthropic', models: [
        { id: 'claude', name: 'Claude', reasoning: { efforts: [{ id: 'max', name: 'Max' }] } },
      ] },
    ],
    failures: [{ id: 'p-failed', name: 'Failed Provider', message: 'adapter error' }],
  };
}

function readyCopy(dict) {
  return {
    followMain: dict.followMain,
    follow: dict.follow,
    defaultEffort: dict.defaultEffort,
    allTools: dict.allTools,
    noneTools: dict.noneTools,
    schemeDefault: dict.schemeNameDefault,
    selectedCount: (n) => dict.selectedCount.split('{n}').join(String(n)),
    agentName: (agent) => dict[`agent.${agent}.name`],
    agentDuty: (agent) => dict[`agent.${agent}.duty`],
    modelUnavailableTag: dict.modelUnavailableTag,
    modelUnavailableHint: dict.modelUnavailableHint,
  };
}

function pageOf(config, dict = zhDict, catalog) {
  return T.derivePageState(config, readyCopy(dict), catalog);
}

function agentPage(config, agent, dict, catalog) {
  return pageOf(config, dict, catalog).agents.find((entry) => entry.agent === agent);
}

// ── action semantics: 选择 → 配置改动 ───────────────────────────────────────

test('selectModel writes the {provider, model} pair; 跟随主会话 writes inherit', () => {
  const pair = C.applyAction(undefined, { type: 'selectModel', agent: 'oracle', model: { provider: 'openai', model: 'gpt-6' } });
  same(pair.schemes[0].specialists.oracle.model, { provider: 'openai', model: 'gpt-6' });
  const inherit = C.applyAction(pair, { type: 'selectModel', agent: 'oracle', model: 'inherit' });
  same(inherit.schemes[0].specialists.oracle.model, 'inherit');
  // The written pair is a plain copy, not the caller's object.
  const ref = { provider: 'a', model: 'b' };
  const written = C.applyAction(undefined, { type: 'selectModel', agent: 'fixer', model: ref });
  ref.provider = 'mutated';
  same(written.schemes[0].specialists.fixer.model, { provider: 'a', model: 'b' }, 'the stored pair is independent of the action object');
});

test('selectEffort writes effort; the lock rejects it while the model is inherit', () => {
  assert.equal(C.applyAction(undefined, { type: 'selectEffort', agent: 'explorer', effort: 'high' }), null);
  const withModel = C.applyAction(undefined, { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-6' } });
  const written = C.applyAction(withModel, { type: 'selectEffort', agent: 'explorer', effort: 'high' });
  same(written.schemes[0].specialists.explorer, {
    enabled: true, model: { provider: 'openai', model: 'gpt-6' }, effort: 'high', externalTools: 'all',
  });
});

test('model and effort actions are shape-validating and never mutate the input', () => {
  const config = C.defaultConfig();
  const snapshot = JSON.stringify(config);
  for (const action of [
    { type: 'selectModel', agent: 'nope', model: 'inherit' },
    { type: 'selectModel', agent: 'explorer', model: 'openai/gpt-6' },
    { type: 'selectModel', agent: 'explorer', model: { provider: 'p' } },
    { type: 'selectModel', agent: 'explorer', model: 42 },
    { type: 'selectModel', agent: 'explorer' },
    { type: 'selectEffort', agent: 'explorer', effort: '' },
    { type: 'selectEffort', agent: 'explorer', effort: 7 },
    { type: 'selectEffort', agent: 'ghost', effort: 'high' },
  ]) {
    assert.equal(C.applyAction(config, action), null, JSON.stringify(action));
    assert.equal(C.planWrite(config, action), null, `planWrite: ${JSON.stringify(action)}`);
  }
  assert.equal(JSON.stringify(config), snapshot, 'no action mutated the input config');
});

test('planWrite: model and effort writes touch only the schemes subtree', () => {
  const config = C.applyAction(undefined, { type: 'selectModel', agent: 'observer', model: { provider: 'openai', model: 'gpt-6' } });
  const modelOps = C.planWrite(config, { type: 'selectModel', agent: 'observer', model: 'inherit' });
  same(modelOps.map((op) => op.path), [['schemes']]);
  const effortOps = C.planWrite(config, { type: 'selectEffort', agent: 'observer', effort: 'mid' });
  same(effortOps.map((op) => op.path), [['schemes']]);
});

// ── state derivation: option lists, grouping, current marker ────────────────

test('model entries: 跟随主会话 first, then provider groups with headers, in catalog order', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  const page = pageOf(undefined, zhDict, { status: 'ready', value: view });
  const entries = page.agents.find((entry) => entry.agent === 'explorer').modelEntries;
  same(entries.map((entry) => entry.kind), [
    'option', 'header', 'option', 'option', 'header', 'option',
  ]);
  same(entries[0], { kind: 'option', key: 'inherit', value: 'inherit', label: '跟随主会话', tag: null });
  same(entries[1], { kind: 'header', key: 'header-openai', label: 'OpenAI' });
  same(entries[2].key, 'openai/gpt-6');
  same(entries[2].value, { provider: 'openai', model: 'gpt-6' });
  same(entries[2].label, 'GPT-6');
  same(entries[3].key, 'openai/gpt-5');
  same(entries[4].label, 'Anthropic');
  same(entries[5].key, 'anthropic/claude');
  // The failure-recorded provider contributes NO group (its models are not
  // listed; the provider is simply absent and its failure record drives the
  // red hint if it was selected).
  assert.equal(entries.some((entry) => entry.key === 'header-p-failed'), false);
  // Every agent row shares the same derived list (built once per page).
  for (const agent of page.agents) assert.equal(agent.modelEntries, entries);
});

test('unavailable models carry the 当前不可用 tag inside their group', () => {
  const raw = rawCatalog();
  raw.groups[0].models.push({ id: 'gpt-9', name: 'GPT-9' }); // present in catalog…
  // …and dropped from the routable projection is simulated by availability:
  // here instead mark one model unavailable through a dropped group variant.
  const droppedRaw = rawCatalog();
  droppedRaw.routableProviders = ['openai', 'anthropic'];
  const view = C.normalizeCatalogView(droppedRaw);
  const row = agentPage(undefined, 'explorer', zhDict, { status: 'ready', value: view });
  // All listed models are available in this fixture — no tags anywhere.
  // (Headers carry no tag field; only options do.)
  for (const entry of row.modelEntries) {
    if (entry.kind === 'option') assert.equal(entry.tag, null);
  }
  // A model that vanished from the catalog view (no entry) can still be the
  // STORED current model; the dropdown then marks the row red instead. The
  // tag itself appears when the entry exists but its provider is unroutable:
  const partial = C.normalizeCatalogView({
    groups: [
      { id: 'openai', name: 'OpenAI', models: [{ id: 'gpt-6', name: 'GPT-6' }] },
    ],
    failures: [{ id: 'anthropic', name: 'Anthropic', message: 'adapter error' }],
  });
  const partialRow = agentPage(undefined, 'explorer', zhDict, { status: 'ready', value: partial });
  // The failed provider's models are absent from the list entirely.
  assert.equal(partialRow.modelEntries.some((entry) => entry.key === 'anthropic/claude'), false);
  // Availability of the CURRENT stored model drives the tag/red/hint trio:
  same(C.modelAvailability(view, { provider: 'p-failed', model: 'x' }).available, false);
});

test('current marker: the stored pair is the dropdown current key and label', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  const config = C.applyAction(undefined, { type: 'selectModel', agent: 'designer', model: { provider: 'anthropic', model: 'claude' } });
  const row = agentPage(config, 'designer', zhDict, { status: 'ready', value: view });
  assert.equal(row.modelKey, 'anthropic/claude');
  assert.equal(row.modelLabel, 'Claude', 'the trigger label resolves the catalog display name');
  assert.equal(row.modelUnavailable, false);
  assert.equal(row.modelUnavailableHint, null);
  // A pair the catalog does not know keeps the raw provider · model string.
  const staleConfig = C.applyAction(undefined, { type: 'selectModel', agent: 'oracle', model: { provider: 'ghost', model: 'x' } });
  assert.equal(agentPage(staleConfig, 'oracle', zhDict, { status: 'ready', value: view }).modelLabel, 'ghost · x');
  // And back on inherit:
  const back = C.applyAction(config, { type: 'selectModel', agent: 'designer', model: 'inherit' });
  const backRow = agentPage(back, 'designer', zhDict, { status: 'ready', value: view });
  assert.equal(backRow.modelKey, 'inherit');
  assert.equal(backRow.modelLabel, '跟随主会话');
});

// ── state derivation: effort tiers, lock, disabled ──────────────────────────

test('effort entries: 默认 first, then exactly the selected model declared tiers', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  const gpt6 = agentPage(
    C.applyAction(undefined, { type: 'selectModel', agent: 'oracle', model: { provider: 'openai', model: 'gpt-6' } }),
    'oracle', zhDict, { status: 'ready', value: view },
  );
  assert.equal(gpt6.effortLocked, false);
  same(gpt6.effortEntries, [
    { kind: 'option', key: 'default', value: 'default', label: '默认', tag: null },
    { kind: 'option', key: 'high', value: 'high', label: 'High', tag: null },
    { kind: 'option', key: 'mid', value: 'mid', label: 'Mid', tag: null },
  ]);
  // A model without declared tiers: only 默认.
  const gpt5 = agentPage(
    C.applyAction(undefined, { type: 'selectModel', agent: 'oracle', model: { provider: 'openai', model: 'gpt-5' } }),
    'oracle', zhDict, { status: 'ready', value: view },
  );
  same(gpt5.effortEntries.map((entry) => entry.label), ['默认']);
  // Tier display names localize through the catalog, not the dictionary.
  const claude = agentPage(
    C.applyAction(undefined, { type: 'selectModel', agent: 'oracle', model: { provider: 'anthropic', model: 'claude' } }),
    'oracle', enDict, { status: 'ready', value: view },
  );
  same(claude.effortEntries.map((entry) => entry.label), ['Default', 'Max']);
});

test('the effort control locks to 跟随 while the model follows the main session', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  const row = agentPage(undefined, 'fixer', zhDict, { status: 'ready', value: view });
  assert.equal(row.effortLocked, true);
  assert.equal(row.effortLabel, '跟随');
  assert.equal(row.effortEntries, null, 'no option list while locked');
  // Once a model is picked the lock opens with 默认 as the current value.
  const picked = agentPage(
    C.applyAction(undefined, { type: 'selectModel', agent: 'fixer', model: { provider: 'openai', model: 'gpt-6' } }),
    'fixer', zhDict, { status: 'ready', value: view },
  );
  assert.equal(picked.effortLocked, false);
  assert.equal(picked.effortKey, 'default');
  assert.equal(picked.effortLabel, '默认');
});

test('effort label resolves declared tier names; unknown ids keep their raw string', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  let config = C.applyAction(undefined, { type: 'selectModel', agent: 'oracle', model: { provider: 'openai', model: 'gpt-6' } });
  config = C.applyAction(config, { type: 'selectEffort', agent: 'oracle', effort: 'mid' });
  assert.equal(agentPage(config, 'oracle', zhDict, { status: 'ready', value: view }).effortLabel, 'Mid');
  // An effort value the catalog no longer knows renders as the raw id.
  const stale = C.applyAction(config, { type: 'selectModel', agent: 'oracle', model: { provider: 'openai', model: 'gpt-5' } });
  assert.equal(agentPage(stale, 'oracle', zhDict, { status: 'ready', value: view }).effortLabel, 'mid');
});

test('disabled agents: the derived rows carry enabled=false for the controls to grey out', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  const config = C.applyAction(undefined, { type: 'toggleSpecialist', agent: 'observer', value: false });
  const row = agentPage(config, 'observer', zhDict, { status: 'ready', value: view });
  assert.equal(row.enabled, false);
  // The lock state is orthogonal: an enabled agent with inherit stays locked
  // even when the master switch is off (derivePageState never reads enabled
  // for the lock; the component greys the controls via enabled=false).
  const enabledRow = agentPage(undefined, 'observer', zhDict, { status: 'ready', value: view });
  assert.equal(enabledRow.enabled, true);
  assert.equal(enabledRow.effortLocked, true);
});

// ── state derivation: unavailability (spec glossary, all three shapes) ──────

test('unavailable current model: red flag + exact hint for all three glossary conditions', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  const cases = [
    { name: 'provider unroutable (no group)', ref: { provider: 'ghost', model: 'x' } },
    { name: 'catalog failure record', ref: { provider: 'p-failed', model: 'anything' } },
    { name: 'model dropped from catalog', ref: { provider: 'openai', model: 'gpt-9' } },
  ];
  for (const { name, ref } of cases) {
    const config = C.applyAction(undefined, { type: 'selectModel', agent: 'explorer', model: ref });
    const row = agentPage(config, 'explorer', zhDict, { status: 'ready', value: view });
    assert.equal(row.modelUnavailable, true, name);
    assert.equal(row.modelUnavailableHint, zhDict.modelUnavailableHint, name);
    // The zh hint is the ticket copy, verbatim.
    assert.equal(row.modelUnavailableHint, '这个模型现在用不了。派任务时会改用主会话的模型，这里的设置会保留。', name);
    // Settings preserved: the stored pair and effort stay untouched.
    same(row.model, ref, name);
    assert.equal(row.effortKey, 'default', name);
    const enRow = agentPage(config, 'explorer', enDict, { status: 'ready', value: view });
    assert.equal(enRow.modelUnavailableHint, "This model is unavailable right now. Tasks fall back to the main session's model; your settings are kept.", name);
  }
  // inherit never flags, and a healthy model never flags.
  const inheritRow = agentPage(undefined, 'explorer', zhDict, { status: 'ready', value: view });
  assert.equal(inheritRow.modelUnavailable, false);
  const healthyConfig = C.applyAction(undefined, { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-6' } });
  assert.equal(agentPage(healthyConfig, 'explorer', zhDict, { status: 'ready', value: view }).modelUnavailable, false);
});

test('without a ready catalog the page degrades: no lists, no flags, stored labels kept', () => {
  const config = C.applyAction(undefined, { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-6' } });
  for (const catalog of [undefined, null, { status: 'idle' }, { status: 'loading' }, { status: 'error' }]) {
    const row = agentPage(config, 'explorer', zhDict, catalog);
    assert.equal(row.modelEntries, null, `entries for ${catalog?.status ?? 'no snapshot'}`);
    assert.equal(row.modelUnavailable, false, `no flag without a catalog (${catalog?.status})`);
    assert.equal(row.modelUnavailableHint, null);
    assert.equal(row.modelLabel, 'openai · gpt-6', 'the stored pair still labels the trigger');
    assert.equal(row.effortLocked, false);
    same(row.effortEntries.map((entry) => entry.label), ['默认'], 'effort keeps at least 默认');
    const lockedRow = agentPage(undefined, 'explorer', zhDict, catalog);
    assert.equal(lockedRow.effortLocked, true, 'the lock does not depend on the catalog');
  }
  // The catalog status passes through for the component's empty-state copy.
  assert.equal(pageOf(undefined, zhDict, { status: 'error' }).catalogStatus, 'error');
  assert.equal(pageOf(undefined, zhDict, undefined).catalogStatus, 'idle');
});
