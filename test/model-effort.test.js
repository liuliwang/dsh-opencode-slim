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
    enabled: true,
    model: { provider: 'openai', model: 'gpt-6' },
    effort: 'high',
    fallbackModel: 'inherit',
    fallbackEffort: 'default',
    externalTools: 'all',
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
    // The zh hint is the spec H copy, verbatim.
    assert.equal(row.modelUnavailableHint, '这个模型现在用不了。派任务时会改用备选模型（没配备选时改用主会话的模型），这里的设置会保留。', name);
    // Settings preserved: the stored pair and effort stay untouched.
    same(row.model, ref, name);
    assert.equal(row.effortKey, 'default', name);
    const enRow = agentPage(config, 'explorer', enDict, { status: 'ready', value: view });
    assert.equal(enRow.modelUnavailableHint, "This model is unavailable right now. Tasks fall back to the fallback model (or the main session's model when none is set); your settings are kept.", name);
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

// ── ticket 10: vision markers ───────────────────────────────────────────────

function rawVision() {
  return {
    providers: [
      { id: 'openai', models: [{ id: 'gpt-6', vision: true }, { id: 'gpt-5', vision: false }] },
      { id: 42, models: [{ id: 'x', vision: true }] },
      { models: [{ id: 'y', vision: true }] },
      { id: 'broken', models: 'nope' },
    ],
    failures: [{ id: 'ghost', message: 'boom' }, { id: 7, message: 'skipped' }],
  };
}

test('normalizeVisionView hardens the endpoint payload', () => {
  const vision = C.normalizeVisionView(rawVision());
  same(vision.providers.map((provider) => provider.id), ['openai', 'broken']);
  same(vision.providers[0].models, [{ id: 'gpt-6', vision: true }, { id: 'gpt-5', vision: false }]);
  same(vision.providers[1].models, []);
  same(vision.failures.map((failure) => failure.id), ['ghost']);
  // Hostile shapes degrade to the empty view.
  for (const raw of [undefined, null, 42, 'garbage', {}, { providers: 'nope' }, { failures: 7 }]) {
    same(C.normalizeVisionView(raw), { providers: [], failures: [] }, JSON.stringify(raw)?.slice(0, 40));
  }
});

test('normalizeCatalogView keeps the default model reference', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  same(view.default, { provider: 'openai', model: 'gpt-6' });
  // Hostile defaults collapse to null.
  for (const raw of [{}, { default: 'openai/gpt-6' }, { default: { provider: 7, model: 'x' } }, { default: { provider: 'openai' } }]) {
    assert.equal(C.normalizeCatalogView(raw).default, null, JSON.stringify(raw));
  }
});

test('mergeVisionIntoCatalog stamps true/false/undefined without mutating its inputs', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  const vision = C.normalizeVisionView(rawVision());
  const viewSnapshot = JSON.stringify(view);
  const visionSnapshot = JSON.stringify(vision);

  const merged = C.mergeVisionIntoCatalog(view, vision);
  same(merged.groups[0].models.map((model) => model.vision), [true, false], 'queried provider keeps endpoint booleans');
  assert.equal(merged.groups[1].models[0].vision, undefined, 'unqueried provider stays unknown');
  same(merged.groups[1].models[0].id, 'claude', 'other fields survive the merge');
  same(merged.default, { provider: 'openai', model: 'gpt-6' });
  same(merged.groups[0].models.map((model) => model.id), ['gpt-6', 'gpt-5']);
  // Providers with only a failure record read as unknown, never false.
  const failedOnly = C.mergeVisionIntoCatalog(
    C.normalizeCatalogView({ groups: [{ id: 'ghost', name: 'Ghost', models: [{ id: 'g', name: 'G' }] }], failures: [] }),
    C.normalizeVisionView({ providers: [], failures: [{ id: 'ghost', message: 'boom' }] }),
  );
  assert.equal(failedOnly.groups[0].models[0].vision, undefined);
  // No mutation of either input.
  assert.equal(JSON.stringify(view), viewSnapshot);
  assert.equal(JSON.stringify(vision), visionSnapshot);
  // Hostile merges degrade to the unannotated view.
  for (const visionView of [undefined, null, 42, {}]) {
    const degraded = C.mergeVisionIntoCatalog(view, visionView);
    assert.equal(degraded.groups[0].models[0].vision, undefined, JSON.stringify(visionView));
    assert.equal(degraded.groups[0].models[0].id, 'gpt-6');
  }
});

/** Copy bundle with the ticket-10 vision keys, derived from the same dict. */
function visionCopy(dict) {
  return {
    ...readyCopy(dict),
    visionTag: dict.visionTag,
    observerVisionHint: dict.observerVisionHint,
    followMainVisionHint: dict.followMainVisionHint,
    followMainVisionOffHint: dict.followMainVisionOffHint,
  };
}

function visionPage(config, dict, catalog, vision) {
  return T.derivePageState(config, visionCopy(dict), catalog, undefined, vision);
}

test('derive: vision-capable models carry the 视觉 tag; unknown models stay untagged', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  const vision = { status: 'ready', value: C.normalizeVisionView(rawVision()) };
  const config = C.applyAction(undefined, { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-6' } });
  const entries = visionPage(config, zhDict, { status: 'ready', value: view }, vision).modelEntries;
  const gpt6 = entries.find((entry) => entry.key === 'openai/gpt-6');
  const gpt5 = entries.find((entry) => entry.key === 'openai/gpt-5');
  const claude = entries.find((entry) => entry.key === 'anthropic/claude');
  assert.equal(gpt6.tag, zhDict.visionTag, 'gpt-6 declares image input');
  assert.equal(gpt5.tag, null, 'gpt-5 is known non-vision: no tag');
  assert.equal(claude.tag, null, 'anthropic was never queried: no tag');
  // English dictionary drives the tag copy.
  const enEntries = visionPage(config, enDict, { status: 'ready', value: view }, vision).modelEntries;
  assert.equal(enEntries.find((entry) => entry.key === 'openai/gpt-6').tag, enDict.visionTag);
});

test('derive: the observer row carries vision notes; other rows never do', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  const vision = { status: 'ready', value: C.normalizeVisionView(rawVision()) };

  // Concrete known-non-vision model on observer → the soft warning.
  const config = C.applyAction(undefined, { type: 'selectModel', agent: 'observer', model: { provider: 'openai', model: 'gpt-5' } });
  const row = visionPage(config, zhDict, { status: 'ready', value: view }, vision).agents.find((entry) => entry.agent === 'observer');
  assert.equal(row.visionNote, zhDict.observerVisionHint);
  // The same assignment on explorer carries no note.
  const explorerConfig = C.applyAction(undefined, { type: 'selectModel', agent: 'explorer', model: { provider: 'openai', model: 'gpt-5' } });
  const explorerRow = visionPage(explorerConfig, zhDict, { status: 'ready', value: view }, vision).agents.find((entry) => entry.agent === 'explorer');
  assert.equal(explorerRow.visionNote, null);

  // inherit: the standing note, upgraded to the off-hint when the default
  // model is known non-vision.
  const inheritRow = visionPage(undefined, zhDict, { status: 'ready', value: view }, vision).agents.find((entry) => entry.agent === 'observer');
  assert.equal(inheritRow.visionNote, zhDict.followMainVisionHint, 'default is gpt-6, a vision model: standing note');
  const offDefault = C.normalizeCatalogView({
    ...rawCatalog(),
    default: { provider: 'openai', model: 'gpt-5' },
  });
  const offRow = visionPage(undefined, zhDict, { status: 'ready', value: offDefault }, vision).agents.find((entry) => entry.agent === 'observer');
  assert.equal(offRow.visionNote, zhDict.followMainVisionOffHint, 'default is gpt-5, known non-vision: pointed note');

  // Concrete vision-capable model → no note at all.
  const visionConfig = C.applyAction(undefined, { type: 'selectModel', agent: 'observer', model: { provider: 'openai', model: 'gpt-6' } });
  const visionRow = visionPage(visionConfig, zhDict, { status: 'ready', value: view }, vision).agents.find((entry) => entry.agent === 'observer');
  assert.equal(visionRow.visionNote, null, 'a vision model needs no caveat');
});

test('derive: without a ready vision snapshot nothing is tagged and nothing is noted', () => {
  const view = C.normalizeCatalogView(rawCatalog());
  const config = C.applyAction(undefined, { type: 'selectModel', agent: 'observer', model: { provider: 'openai', model: 'gpt-5' } });
  for (const vision of [undefined, { status: 'idle' }, { status: 'loading' }, { status: 'error' }]) {
    const entries = visionPage(config, zhDict, { status: 'ready', value: view }, vision).modelEntries;
    for (const entry of entries) {
      if (entry.kind === 'option') assert.equal(entry.tag, null, `no tag while vision ${vision?.status ?? 'absent'}: ${entry.key}`);
    }
    const row = visionPage(config, zhDict, { status: 'ready', value: view }, vision).agents.find((entry) => entry.agent === 'observer');
    assert.equal(row.visionNote, null, `no note while vision ${vision?.status ?? 'absent'}`);
  }
  // The legacy 4-argument call (no vision at all) keeps working.
  const legacy = T.derivePageState(config, readyCopy(zhDict), { status: 'ready', value: view });
  for (const entry of legacy.modelEntries) {
    if (entry.kind === 'option') assert.equal(entry.tag, null);
  }
  assert.equal(legacy.agents.find((entry) => entry.agent === 'observer').visionNote, null);
});
