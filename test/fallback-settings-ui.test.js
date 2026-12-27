// Fallback chain UI flows (ticket 05, B layer): the 备选模型链 panel per agent
// card (an ordered list of up to three {provider, model, effort} entries, add/
// remove controls), the two locks (the whole panel follows while the primary
// model follows; an entry's effort follows while the entry model itself is
// unset), the shared grouped model list with the 「当前不可用」 marker, the
// bilingual copy, and the apply()-level wiring through the revision-fenced
// form (writes, scheme copy, preserved chain). Same harness as
// model-effort-ui.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import { jsx } from 'react/jsx-runtime';
import { useState } from 'react';

import { loadClientHalf, materialize } from './helpers/client-module.js';
import { fakeRequire } from './helpers/fake-require.js';
import { dom, mount, getByRole, getAllByRole, click, press, mouseDown, type } from './helpers/dom.js';

const clientHalf = loadClientHalf();
clientHalf.exposePageGlobals({ window: dom.window, document: dom.document });
const mod = materialize(clientHalf.registrations[0], fakeRequire);
const T = mod.__test;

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

/** A catalog whose Broken provider is still listed but failed: its models
 * stay in the group and carry the 「当前不可用」 tag. */
function brokenCatalog() {
  const raw = rawCatalog();
  raw.groups.push({ id: 'broken', name: 'Broken', models: [{ id: 'bm', name: 'BM' }] });
  raw.failures.push({ id: 'broken', name: 'Broken', message: 'adapter error' });
  return raw;
}

function makeT(dict) {
  return (key, params) => {
    let text = dict[key];
    if (typeof text !== 'string') throw new Error(`missing dictionary key: ${key}`);
    if (params !== undefined) {
      for (const [name, value] of Object.entries(params)) {
        text = text.split(`{${name}}`).join(String(value));
      }
    }
    return text;
  };
}

function makeCopy(dict) {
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
    mainChainEmptyEntry: dict.mainChainEmptyEntry,
  };
}

function pageOf(config, dict = zhDict, catalog) {
  return T.derivePageState(config, makeCopy(dict), catalog);
}

const readyCatalog = () => ({ status: 'ready', value: T.normalizeCatalogView(rawCatalog()) });
const readyBrokenCatalog = () => ({ status: 'ready', value: T.normalizeCatalogView(brokenCatalog()) });

/** Build a config by applying real actions; a fallback chain needs an
 * unlocked group, so a bare chain patch unlocks with the primary openai/gpt-6. */
function configWith(agent, patch) {
  let config = T.defaultConfig();
  if (patch.model !== undefined) config = T.applyAction(config, { type: 'selectModel', agent, model: patch.model });
  else if (patch.fallbacks !== undefined) {
    config = T.applyAction(config, { type: 'selectModel', agent, model: { provider: 'openai', model: 'gpt-6' } });
  }
  if (patch.fallbacks !== undefined) {
    patch.fallbacks.forEach((entry, index) => {
      config = T.applyAction(config, { type: 'addFallback', agent });
      config = T.applyAction(config, { type: 'selectFallbackModel', agent, index, model: { provider: entry.provider, model: entry.model } });
      if (entry.effort !== undefined && entry.effort !== 'default') {
        config = T.applyAction(config, { type: 'selectFallbackEffort', agent, index, effort: entry.effort });
      }
    });
  }
  if (patch.effort !== undefined) config = T.applyAction(config, { type: 'selectEffort', agent, effort: patch.effort });
  if (patch.enabled === false) config = T.applyAction(config, { type: 'toggleSpecialist', agent, value: false });
  return config;
}

// Explorer is the first agent row; the five rows render in AGENT_IDS order.
const agentIndex = (agent) => T.AGENT_IDS.indexOf(agent);

// Trigger text is the label; the caret is an SVG glyph, not text.
const labelOf = (el) => el.textContent.trim();

function modelTrigger(view, agent, dict = zhDict) {
  return getAllByRole(view.container, 'button', { name: dict.modelColumn })[agentIndex(agent)];
}

function effortTrigger(view, agent, dict = zhDict) {
  return getAllByRole(view.container, 'button', { name: dict.effortColumn })[agentIndex(agent)];
}

// The chain panel of one agent card, in row order.
function fallbackPanel(view, agent) {
  // Excludes the main-chain card's own -fbpanel (2026-12-27) so a global
  // order keeps meaning; stays dictionary-free for en-face mounts.
  const panels = [...view.container.querySelectorAll('[class*="-fbpanel"]')]
    .filter((el) => el.closest('[class*="-mainchain"]') === null);
  return panels[agentIndex(agent)];
}

// One entry's dropdown trigger inside the panel (entryNo is 1-based).
function fallbackEntryTrigger(view, agent, entryNo, dict = zhDict, kind = 'model') {
  const panel = fallbackPanel(view, agent);
  const name = kind === 'model' ? dict.fallbackModelColumn : dict.fallbackEffortColumn;
  return getAllByRole(panel, 'button', { name })[entryNo - 1];
}

function fallbackAdd(view, agent) {
  return fallbackPanel(view, agent).querySelector('[class*="-fbadd"]');
}

function fallbackRemove(view, agent, entryNo) {
  return fallbackPanel(view, agent).querySelectorAll('[class*="-fbremove"]')[entryNo - 1];
}

async function openFallbackEntryDropdown(view, agent, entryNo, dict = zhDict, kind = 'model') {
  await click(fallbackEntryTrigger(view, agent, entryNo, dict, kind));
  return getByRole(view.container, 'listbox');
}

/** Mount DelegationSection with recording actions for every action. */
async function mountSection(page, dict) {
  const calls = [];
  const recording = {
    toggleMaster: (value) => calls.push(['toggleMaster', value]),
    toggleSpecialist: (agent, value) => calls.push(['toggleSpecialist', agent, value]),
    selectScheme: (id) => calls.push(['selectScheme', id]),
    createScheme: (name) => calls.push(['createScheme', name]),
    renameScheme: (id, name) => calls.push(['renameScheme', id, name]),
    deleteScheme: (id) => calls.push(['deleteScheme', id]),
    selectModel: (agent, model) => calls.push(['selectModel', agent, model]),
    selectEffort: (agent, effort) => calls.push(['selectEffort', agent, effort]),
    selectFallbackModel: (agent, index, model) => calls.push(['selectFallbackModel', agent, index, model]),
    selectFallbackEffort: (agent, index, effort) => calls.push(['selectFallbackEffort', agent, index, effort]),
    addFallback: (agent) => calls.push(['addFallback', agent]),
    removeFallback: (agent, index) => calls.push(['removeFallback', agent, index]),
  };
  const view = await mount(
    jsx(T.DelegationSection, { t: makeT(dict), usePage: () => page, actions: recording }),
  );
  return { view, calls };
}

// ── panel layout + locked defaults ──────────────────────────────────────────

test('the chain panel sits after tools; a fresh row shows an empty locked panel', async () => {
  const { view, calls } = await mountSection(pageOf(T.defaultConfig(), zhDict, readyCatalog()), zhDict);
  // Column order per ticket 21: grid = 模型 | 推理强度 | 外部工具, then the
  // sub panel = 备选模型链.
  const card = modelTrigger(view, 'explorer').closest('[class*="-card"]');
  const captions = [...card.querySelectorAll('[class*="cellcaption"]')].map((el) => el.textContent);
  assert.deepEqual(captions, ['模型', '推理强度', '外部工具', '备选模型链']);

  const panel = fallbackPanel(view, 'explorer');
  assert.equal(getAllByRole(panel, 'button', { name: zhDict.fallbackModelColumn }).length, 0, 'no entries on a fresh row');
  const add = fallbackAdd(view, 'explorer');
  assert.equal(labelOf(add), '添加备选');
  assert.equal(add.disabled, true, 'the add control is locked with the group');
  assert.equal(panel.textContent.includes(zhDict.fallbackGroupLockNote), true, 'the lock note explains the panel');
  await click(add);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0, 'locked controls do not open');
  assert.deepEqual(calls, [], 'locked controls write nothing');
  await view.unmount();
});

test('every agent row has a chain panel; a disabled agent greys the whole panel out', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict, readyCatalog()), zhDict);
  // Ticket 07: the main-session chain is a -card now; 2026-12-27 it also
  // carries the grey -fbpanel shell, so the page counts six panels.
  assert.equal(view.container.querySelectorAll('[class*="-fbpanel"]').length, 6);
  assert.equal(getAllByRole(view.container, 'button', { name: zhDict.fallbackModelColumn }).length, 0);
  await view.unmount();

  const config = configWith('observer', {
    enabled: false,
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [{ provider: 'anthropic', model: 'claude', effort: 'default' }],
  });
  const view2 = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  assert.equal(fallbackEntryTrigger(view2.view, 'observer', 1).disabled, true);
  assert.equal(fallbackEntryTrigger(view2.view, 'observer', 1, zhDict, 'effort').disabled, true);
  assert.equal(fallbackAdd(view2.view, 'observer').disabled, true);
  assert.equal(fallbackRemove(view2.view, 'observer', 1).disabled, true);
  await view2.view.unmount();
});

// ── the shared model list in an entry dropdown ──────────────────────────────

test('a chain entry shares the primary model list: 跟随主会话 first, groups, per-entry labels', async () => {
  // An empty chain renders no entries — the add control is the entry point.
  // Seed one appended placeholder entry to inspect a real entry row.
  let config = configWith('explorer', { model: { provider: 'openai', model: 'gpt-6' } });
  config = T.applyAction(config, { type: 'addFallback', agent: 'explorer' });
  const page = pageOf(config, zhDict, readyCatalog());
  const row = page.agents.find((entry) => entry.agent === 'explorer');
  assert.equal(row.fallbackLocked, false);
  assert.equal(row.fallbackChain.length, 1, 'the appended placeholder is one empty entry');
  assert.equal(row.fallbackChain[0].modelEntries, row.modelEntries, 'one shared list per page, not a rebuild');
  assert.equal(row.fallbackChain[0].effortLocked, true, 'the entry effort stays locked while the entry model is unset');

  const { view } = await mountSection(page, zhDict);
  const trigger = fallbackEntryTrigger(view, 'explorer', 1);
  assert.equal(labelOf(trigger), '跟随主会话');
  const listbox = await openFallbackEntryDropdown(view, 'explorer', 1);
  assert.equal(listbox.getAttribute('aria-label'), `${zhDict['agent.explorer.name']} · ${zhDict.fallbackModelColumn} 1`);
  const options = getAllByRole(view.container, 'option');
  assert.deepEqual(options.map((el) => el.textContent), ['✓跟随主会话', 'GPT-6', 'GPT-5', 'Claude']);
  assert.deepEqual(options.map((el) => el.getAttribute('aria-selected')), ['true', 'false', 'false', 'false']);
  const headers = listbox.querySelectorAll('[class*="optgroup"]');
  assert.deepEqual([...headers].map((el) => el.textContent), ['OpenAI', 'Anthropic']);
  await view.unmount();
});

test('the chain entry dropdown is keyboard-operable like the primary one', async () => {
  let config = configWith('explorer', { model: { provider: 'openai', model: 'gpt-6' } });
  config = T.applyAction(config, { type: 'addFallback', agent: 'explorer' });
  const { view, calls } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  const trigger = fallbackEntryTrigger(view, 'explorer', 1);
  const listbox = await openFallbackEntryDropdown(view, 'explorer', 1);
  const options = getAllByRole(view.container, 'option');
  await press(listbox, 'ArrowDown');
  assert.equal(listbox.getAttribute('aria-activedescendant'), options[1].id, 'ArrowDown lands on GPT-6, skipping the header');
  await press(listbox, 'ArrowDown');
  await press(listbox, 'Enter');
  same(calls, [['selectFallbackModel', 'explorer', 0, { provider: 'openai', model: 'gpt-5' }]]);
  assert.equal(document.activeElement, trigger, 'focus returns to the trigger');
  await click(trigger);
  await press(getByRole(view.container, 'listbox'), 'Escape');
  assert.equal(calls.length, 1, 'Esc writes nothing');
  await mouseDown(dom.document.body);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0);
  await view.unmount();
});

// ── entry effort dropdown ───────────────────────────────────────────────────

test('an entry effort dropdown mirrors the effort control: 默认 plus the entry model tiers', async () => {
  const config = configWith('oracle', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [{ provider: 'anthropic', model: 'claude', effort: 'default' }],
  });
  const page = pageOf(config, zhDict, readyCatalog());
  const row = page.agents.find((entry) => entry.agent === 'oracle');
  assert.equal(row.fallbackChain[0].effortLocked, false);
  assert.equal(row.fallbackChain[0].effortKey, 'default');
  assert.equal(row.fallbackChain[0].effortLabel, '默认');

  const { view } = await mountSection(page, zhDict);
  const trigger = fallbackEntryTrigger(view, 'oracle', 1, zhDict, 'effort');
  assert.equal(labelOf(trigger), '默认');
  const listbox = await openFallbackEntryDropdown(view, 'oracle', 1, zhDict, 'effort');
  assert.equal(listbox.getAttribute('aria-label'), `${zhDict['agent.oracle.name']} · ${zhDict.fallbackEffortColumn} 1`);
  assert.deepEqual(getAllByRole(view.container, 'option').map((el) => el.textContent), ['✓默认', 'Max']);
  await view.unmount();

  // An entry model without declared tiers offers only 默认.
  const bare = configWith('fixer', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [{ provider: 'openai', model: 'gpt-5', effort: 'default' }],
  });
  const view2 = await mountSection(pageOf(bare, zhDict, readyCatalog()), zhDict);
  await openFallbackEntryDropdown(view2.view, 'fixer', 1, zhDict, 'effort');
  assert.deepEqual(getAllByRole(view2.view.container, 'option').map((el) => el.textContent), ['✓默认']);
  await view2.view.unmount();
});

// ── the two locks ───────────────────────────────────────────────────────────

test('two-stage lock: a stored chain survives re-locking when the primary returns to 跟随主会话', async () => {
  const seeded = configWith('explorer', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [{ provider: 'anthropic', model: 'claude', effort: 'max' }],
  });
  const back = T.applyAction(seeded, { type: 'selectModel', agent: 'explorer', model: 'inherit' });
  const explorer = back.schemes[0].specialists.explorer;
  assert.equal(explorer.model, 'inherit');
  same(explorer.fallbacks, [{ provider: 'anthropic', model: 'claude', effort: 'max' }], '设置保留: the chain is kept');

  const row = pageOf(back, zhDict, readyCatalog()).agents.find((entry) => entry.agent === 'explorer');
  assert.equal(row.fallbackLocked, true);
  assert.equal(row.fallbackChain[0].modelLabel, 'Claude', 'the entry label survives the re-lock');
  assert.equal(row.fallbackChain[0].effortLabel, '跟随');
  assert.equal(row.fallbackChain[0].modelEntries, null);
  assert.equal(row.fallbackChain[0].effortEntries, null);

  const { view, calls } = await mountSection(pageOf(back, zhDict, readyCatalog()), zhDict);
  await click(fallbackEntryTrigger(view, 'explorer', 1));
  await click(fallbackEntryTrigger(view, 'explorer', 1, zhDict, 'effort'));
  assert.equal(getAllByRole(view.container, 'listbox').length, 0, 're-locked entries do not open');
  await click(fallbackAdd(view, 'explorer'));
  await click(fallbackRemove(view, 'explorer', 1));
  assert.deepEqual(calls, [], 'every chain control is locked');
  await view.unmount();
});

// ── unavailable marking + hint copy ─────────────────────────────────────────

test('a chain entry dropdown carries the same 当前不可用 tag as the model column', async () => {
  let config = configWith('explorer', { model: { provider: 'openai', model: 'gpt-6' } });
  config = T.applyAction(config, { type: 'addFallback', agent: 'explorer' });
  const { view } = await mountSection(pageOf(config, zhDict, readyBrokenCatalog()), zhDict);
  await openFallbackEntryDropdown(view, 'explorer', 1);
  const tagged = [...view.container.querySelectorAll('[class*="optiontag"]')].map((el) => el.textContent);
  assert.deepEqual(tagged, ['当前不可用'], 'the listed-but-failed Broken/BM option is marked; nothing else is');
  const bmOption = getAllByRole(view.container, 'option').find((el) => el.textContent.includes('BM'));
  assert.equal(bmOption.textContent.includes('当前不可用'), true);
  await view.unmount();
});

test('an unavailable assigned model shows the spec H hint naming the chain (zh)', async () => {
  const config = configWith('explorer', { model: { provider: 'broken', model: 'bm' } });
  const page = pageOf(config, zhDict, readyBrokenCatalog());
  const row = page.agents.find((entry) => entry.agent === 'explorer');
  assert.equal(row.modelUnavailable, true);
  const { view } = await mountSection(page, zhDict);
  const alert = getByRole(view.container, 'alert');
  assert.equal(alert.textContent, zhDict.modelUnavailableHint);
  assert.equal(alert.textContent.includes('备选'), true, 'the hint names the fallback chain');
  assert.equal(view.container.textContent.includes('备选模型：指派的模型启动前用不了时改用'), false, 'the footnote is gone (spec H 2026-12-12)');
  await view.unmount();
});

test('bilingual: English labels, notes, and hint follow the en dictionary', async () => {
  const config = configWith('explorer', {
    model: { provider: 'broken', model: 'bm' },
    fallbacks: [{ provider: 'anthropic', model: 'claude', effort: 'default' }],
  });
  const page = pageOf(config, enDict, readyBrokenCatalog());
  const row = page.agents.find((entry) => entry.agent === 'explorer');
  assert.equal(row.fallbackChain[0].modelLabel, 'Claude');
  const { view } = await mountSection(page, enDict);
  // One panel per agent; the main-session chain carries its own shell too
  // (ticket 07 card + 2026-12-27 grey panel) — six on the page.
  assert.equal(view.container.querySelectorAll('[class*="-fbpanel"]').length, 6);
  assert.equal(getAllByRole(view.container, 'button', { name: enDict.fallbackModelColumn }).length, 1);
  assert.equal(labelOf(fallbackAdd(view, 'explorer')), enDict.fallbackAdd);
  const panel = fallbackPanel(view, 'explorer');
  assert.equal(panel.textContent.includes(enDict.fallbackCapNote), false, 'one entry is under the cap');
  const alert = getByRole(view.container, 'alert');
  assert.equal(alert.textContent, enDict.modelUnavailableHint);
  assert.equal(alert.textContent.includes('fallback'), true);
  assert.equal(
    view.container.textContent.includes('The fallback model is used when the assigned model cannot start'),
    false,
    'the footnote is gone (spec H 2026-12-12)',
  );
  // The locked labels localize too (a stored chain under a re-locked group).
  const seeded = configWith('oracle', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [{ provider: 'anthropic', model: 'claude', effort: 'default' }],
  });
  const lockedStored = T.applyAction(seeded, { type: 'selectModel', agent: 'oracle', model: 'inherit' });
  const lockedRow = pageOf(lockedStored, enDict, readyCatalog()).agents.find((entry) => entry.agent === 'oracle');
  assert.equal(lockedRow.fallbackChain[0].modelLabel, 'Claude', 'the stored entry keeps its catalog name');
  assert.equal(lockedRow.fallbackChain[0].effortLabel, 'Follow');
  // A never-unlocked row renders the lock note instead of entries.
  const locked = pageOf(T.defaultConfig(), enDict, readyCatalog());
  assert.equal(locked.agents.find((entry) => entry.agent === 'oracle').fallbackLocked, true);
  await view.unmount();
});

// ── apply()-level wiring: actions plan and perform real writes ──────────────

function makeFakeForm(initialState) {
  let state = initialState;
  let revision = initialState.revision ?? 0;
  const listeners = new Set();
  const calls = { mutate: [] };
  let forcedFailure = false;
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  return {
    calls,
    getSnapshot: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setReady(value) {
      state = { status: 'ready', value, revision: (revision += 1) };
      notify();
    },
    async mutate(ops, rev) {
      calls.mutate.push({ ops, rev });
      if (forcedFailure) {
        forcedFailure = false;
        throw new Error('simulated write failure');
      }
      if (state.status !== 'ready') throw new Error('form not ready');
      if (rev !== state.revision) {
        throw new Error(`version fence: expected revision ${state.revision}, got ${rev}`);
      }
      const value = structuredClone(state.value);
      for (const operation of ops) {
        assert.equal(operation.op, 'set');
        let target = value;
        for (const key of operation.path.slice(0, -1)) target = target[key];
        target[operation.path[operation.path.length - 1]] = structuredClone(operation.value);
      }
      state = { status: 'ready', value, revision: (revision += 1) };
      notify();
      return value;
    },
    failNextMutate() {
      forcedFailure = true;
    },
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));
const settle = async () => {
  for (let i = 0; i < 8; i += 1) await tick();
};

/**
 * Wire the real plugin with a fake form and a fake remote exposing the model
 * catalog API. catalogResponses is a FIFO of payloads (or Errors); once
 * empty, further pulls repeat the last payload. catalogSurface picks which
 * faces the fake host serves: 'both' (default — a 0.3.0 host), 'models'
 * (0.3.0 without the legacy face) or 'session' (a 0.2.2 host); the fork
 * preference itself is covered in model-effort-ui.test.js.
 */
async function wiredPlugin(initialValue, { catalogResponses = [rawCatalog()], catalogSurface = 'both' } = {}) {
  const form = makeFakeForm({ status: 'ready', value: initialValue ?? T.defaultConfig(), revision: 1 });
  const calls = { localeRegister: [], slotInject: [], slotRegister: [], events: {}, remoteEvents: {}, catalogRequests: 0, legacyCatalogRequests: 0 };
  let queue = [...catalogResponses];
  const pullCatalog = async () => {
    const next = queue.length > 0 ? queue.shift() : queue.at(-1);
    if (next instanceof Error) throw next;
    if (next && next.__fail) return { ok: false, error: 'catalog unavailable' };
    return { ok: true, value: next };
  };
  const pullViaModels = async () => {
    calls.catalogRequests += 1;
    return pullCatalog();
  };
  const pullViaSession = async () => {
    calls.legacyCatalogRequests += 1;
    return pullCatalog();
  };
  const remoteSession = {
    ...(catalogSurface !== 'session' ? { models: { catalog: pullViaModels } } : {}),
    ...(catalogSurface !== 'models' ? { session: { modelCatalog: pullViaSession } } : {}),
    $on: (event, fn) => {
      (calls.remoteEvents[event] ??= []).push(fn);
      return () => {
        const arr = calls.remoteEvents[event];
        const index = arr.indexOf(fn);
        if (index !== -1) arr.splice(index, 1);
      };
    },
  };
  const ctx = {
    effect(fn, name) {
      calls.effects = calls.effects ?? [];
      calls.effects.push(name ?? null);
      return fn();
    },
    on(event, fn) {
      (calls.events[event] ??= []).push(fn);
      return () => {
        const arr = calls.events[event];
        const index = arr.indexOf(fn);
        if (index !== -1) arr.splice(index, 1);
      };
    },
    locale: {
      register(ns, dicts) {
        calls.localeRegister.push([ns, dicts]);
        return () => {};
      },
      bind() {
        return makeT(zhDict);
      },
    },
    configForms: {
      get: () => form,
    },
    remote: remoteSession,
    slots: {
      inject(slot, register) {
        calls.slotInject.push(slot);
        return register();
      },
      register(options, component) {
        calls.slotRegister.push({ options, component });
        return () => calls.slotRegister.pop();
      },
    },
  };
  mod.apply(ctx);
  await settle();
  const face = () => calls.slotRegister[0].options.inject();
  const actions = face().actions;
  const page = () => face().hooks.page.getSnapshot();
  return { form, actions, page, calls };
}

const agentRow = (page, agent) => page.agents.find((entry) => entry.agent === agent);

test('ticket 04: the doctor action reports an honest face error on a face-less host', async () => {
  const { actions, page } = await wiredPlugin();
  // No $mount on the fake remote → the face never lands; the click must say
  // so instead of no-oping, and leave no pending timers behind.
  actions.runDoctor();
  await tick();
  const d = page().doctor;
  assert.deepEqual({ phase: d.phase, reason: d.reason }, { phase: 'error', reason: 'face' });
  // A second click re-arms without throwing and keeps the same verdict.
  actions.runDoctor();
  await tick();
  assert.deepEqual({ phase: page().doctor.phase, reason: page().doctor.reason }, { phase: 'error', reason: 'face' });
});

test('locked chain actions write nothing; the chain grows through the form', async () => {
  const { form, actions, page } = await wiredPlugin();
  // Group lock: every chain write is rejected on a fresh config.
  actions.selectFallbackModel('explorer', 0, { provider: 'openai', model: 'gpt-5' });
  await tick();
  actions.selectFallbackEffort('explorer', 0, 'high');
  await tick();
  actions.addFallback('explorer');
  await tick();
  actions.removeFallback('explorer', 0);
  await tick();
  assert.equal(form.calls.mutate.length, 0, 'no writes while the primary model follows');

  actions.selectModel('explorer', { provider: 'openai', model: 'gpt-6' });
  await tick();
  assert.equal(form.calls.mutate.length, 1);
  actions.addFallback('explorer');
  await tick();
  assert.equal(form.calls.mutate.length, 2, 'the append writes the schemes subtree');
  actions.selectFallbackModel('explorer', 0, { provider: 'anthropic', model: 'claude' });
  await tick();
  assert.equal(form.calls.mutate.length, 3);
  same(form.calls.mutate[2].ops.map((op) => op.path), [['schemes']]);
  const stored = form.getSnapshot().value.schemes[0].specialists.explorer;
  same(stored.fallbacks, [{ provider: 'anthropic', model: 'claude', effort: 'default' }]);

  const row = agentRow(page(), 'explorer');
  assert.equal(row.fallbackChain[0].modelKey, 'anthropic/claude');
  assert.equal(row.fallbackChain[0].modelLabel, 'Claude');
  assert.equal(row.fallbackChain[0].effortLocked, false, 'a concrete entry unlocks its effort');
  same(row.fallbackChain[0].effortEntries.map((entry) => entry.label), ['默认', 'Max']);
});

test('selectFallbackEffort writes the tier; the re-locked chain survives a return to 跟随主会话', async () => {
  const initial = configWith('fixer', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [{ provider: 'anthropic', model: 'claude', effort: 'default' }],
  });
  const { form, actions, page } = await wiredPlugin(initial);
  actions.selectFallbackEffort('fixer', 0, 'max');
  await tick();
  assert.equal(form.calls.mutate.length, 1);
  same(form.calls.mutate[0].ops.map((op) => op.path), [['schemes']]);
  assert.equal(form.getSnapshot().value.schemes[0].specialists.fixer.fallbacks[0].effort, 'max');
  const row = agentRow(page(), 'fixer');
  assert.equal(row.fallbackChain[0].effortKey, 'max');
  assert.equal(row.fallbackChain[0].effortLabel, 'Max');

  // Back to 跟随主会话: the locks re-engage and the stored chain stays.
  actions.selectModel('fixer', 'inherit');
  await tick();
  const stored = form.getSnapshot().value.schemes[0].specialists.fixer;
  assert.equal(stored.model, 'inherit');
  same(stored.fallbacks, [{ provider: 'anthropic', model: 'claude', effort: 'max' }]);
  const lockedRow = agentRow(page(), 'fixer');
  assert.equal(lockedRow.fallbackLocked, true);
  assert.equal(lockedRow.fallbackChain[0].modelLabel, 'Claude');
  assert.equal(lockedRow.fallbackChain[0].effortLabel, '跟随');
});

test('createScheme copies the fallback chain through the form', async () => {
  const initial = configWith('oracle', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [{ provider: 'anthropic', model: 'claude', effort: 'max' }],
  });
  const { form, actions } = await wiredPlugin(initial);
  actions.createScheme('Gamma');
  await tick();
  const gamma = form.getSnapshot().value.schemes.find((scheme) => scheme.name === 'Gamma');
  same(gamma.specialists.oracle.fallbacks, [{ provider: 'anthropic', model: 'claude', effort: 'max' }]);
});

// ── add/remove UI wiring with a live page ───────────────────────────────────

/** mountSection with a live page: the wrapper component holds the page in
 * real state, so the returned setPage swaps in a fresh snapshot through an
 * actual re-render — a recorded write folds back into the next render exactly
 * like the real version-fenced form does. */
async function mountLive(initialPage, dict, extraActions = {}) {
  const calls = [];
  const live = {};
  const recording = {
    toggleMaster: (value) => calls.push(['toggleMaster', value]),
    toggleSpecialist: (agent, value) => calls.push(['toggleSpecialist', agent, value]),
    selectScheme: (id) => calls.push(['selectScheme', id]),
    createScheme: (name) => calls.push(['createScheme', name]),
    renameScheme: (id, name) => calls.push(['renameScheme', id, name]),
    deleteScheme: (id) => calls.push(['deleteScheme', id]),
    selectModel: (agent, model) => calls.push(['selectModel', agent, model]),
    selectEffort: (agent, effort) => calls.push(['selectEffort', agent, effort]),
    selectFallbackModel: (agent, index, model) => calls.push(['selectFallbackModel', agent, index, model]),
    selectFallbackEffort: (agent, index, effort) => calls.push(['selectFallbackEffort', agent, index, effort]),
    addFallback: (agent) => calls.push(['addFallback', agent]),
    removeFallback: (agent, index) => calls.push(['removeFallback', agent, index]),
    ...extraActions,
  };
  function LiveSection({ initial }) {
    const state = useState(initial);
    live.setCurrent = state[1];
    return jsx(T.DelegationSection, { t: makeT(dict), usePage: () => state[0], actions: recording });
  }
  const view = await mount(jsx(LiveSection, { initial: initialPage }));
  return { view, calls, setPage: (next) => live.setCurrent(next) };
}

test('ticket 05: the panel add/remove controls drive the actions and fold back', async () => {
  let config = configWith('explorer', { model: { provider: 'openai', model: 'gpt-6' } });
  const { view, calls, setPage } = await mountLive(pageOf(config, zhDict, readyCatalog()), zhDict, {
    addFallback: (agent) => {
      calls.push(['addFallback', agent]);
      config = T.applyAction(config, { type: 'addFallback', agent });
      setPage(pageOf(config, zhDict, readyCatalog()));
    },
    selectFallbackModel: (agent, index, model) => {
      calls.push(['selectFallbackModel', agent, index, model]);
      config = T.applyAction(config, { type: 'selectFallbackModel', agent, index, model });
      setPage(pageOf(config, zhDict, readyCatalog()));
    },
    removeFallback: (agent, index) => {
      calls.push(['removeFallback', agent, index]);
      config = T.applyAction(config, { type: 'removeFallback', agent, index });
      setPage(pageOf(config, zhDict, readyCatalog()));
    },
  });
  const add = fallbackAdd(view, 'explorer');
  assert.equal(labelOf(add), '添加备选');
  await click(add);
  await click(add);
  assert.deepEqual(calls.filter((entry) => entry[0] === 'addFallback').length, 2);
  assert.equal(fallbackPanel(view, 'explorer').textContent.includes(zhDict.fallbackGroupLockNote), false, 'the lock note is gone once unlocked');
  assert.equal(fallbackEntryTrigger(view, 'explorer', 1).textContent.trim(), '跟随主会话', 'the appended entries fold back as 跟随主会话');
  assert.equal(fallbackEntryTrigger(view, 'explorer', 2).textContent.trim(), '跟随主会话');

  const listbox = await openFallbackEntryDropdown(view, 'explorer', 1);
  const options = getAllByRole(view.container, 'option');
  await click(options[2]); // GPT-5
  same(calls.find((entry) => entry[0] === 'selectFallbackModel'),
    ['selectFallbackModel', 'explorer', 0, { provider: 'openai', model: 'gpt-5' }]);
  assert.equal(fallbackEntryTrigger(view, 'explorer', 1).textContent.trim(), 'GPT-5', 'the pick folds back into the entry');

  // Removing the first entry splices: the second becomes the only entry.
  await click(fallbackRemove(view, 'explorer', 1));
  same(calls.find((entry) => entry[0] === 'removeFallback'), ['removeFallback', 'explorer', 0]);
  assert.equal(fallbackPanel(view, 'explorer').querySelectorAll('[class*="-fbentry"]').length, 1, 'the first entry was spliced out');
  assert.equal(fallbackEntryTrigger(view, 'explorer', 1).textContent.trim(), '跟随主会话');
  await view.unmount();
});

test('ticket 05: a full chain disables the add control and shows the cap note', async () => {
  const config = configWith('explorer', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [
      { provider: 'openai', model: 'gpt-5', effort: 'default' },
      { provider: 'anthropic', model: 'claude', effort: 'default' },
      { provider: 'openai', model: 'gpt-6', effort: 'default' },
    ],
  });
  const { view } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  const add = fallbackAdd(view, 'explorer');
  assert.equal(add.disabled, true, 'MAX_FALLBACKS entries fill the panel');
  assert.equal(fallbackPanel(view, 'explorer').textContent.includes(zhDict.fallbackCapNote), true);
  await view.unmount();
});

// ── ticket 26: panel visuals (empty guide, icon remove, lock grey-out) ──────

test('ticket 26: an empty chain renders the guide sentence, not a row area', async () => {
  // Locked-empty (a fresh config): guide + lock note + disabled add, no rows.
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict, readyCatalog()), zhDict);
  let panel = fallbackPanel(view, 'explorer');
  assert.equal(panel.querySelector('[class*="-fbrows"]'), null, 'no row area on an empty chain');
  assert.equal(panel.textContent.includes(zhDict.fallbackEmptyGuide), true, 'the guide explains the panel');
  assert.equal(panel.textContent.includes(zhDict.fallbackGroupLockNote), true, 'the lock note keeps its copy');
  assert.equal(fallbackAdd(view, 'explorer').disabled, true, 'the add bar stays locked with the group');
  await view.unmount();

  // Unlocked-empty: the guide remains, the add bar is live, no cap note.
  const unlocked = configWith('oracle', { model: { provider: 'openai', model: 'gpt-6' } });
  const view2 = await mountSection(pageOf(unlocked, zhDict, readyCatalog()), zhDict);
  panel = fallbackPanel(view2.view, 'oracle');
  assert.equal(panel.querySelector('[class*="-fbrows"]'), null);
  assert.equal(panel.textContent.includes(zhDict.fallbackEmptyGuide), true);
  assert.equal(panel.textContent.includes(zhDict.fallbackCapNote), false);
  assert.equal(fallbackAdd(view2.view, 'oracle').disabled, false);
  await view2.view.unmount();
});

test('ticket 26: each row is a number badge, two dropdowns and an × icon remove', async () => {
  const config = configWith('explorer', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [
      { provider: 'openai', model: 'gpt-5', effort: 'default' },
      { provider: 'anthropic', model: 'claude', effort: 'default' },
    ],
  });
  const { view } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  const rows = fallbackPanel(view, 'explorer').querySelectorAll('[class*="-fbentry"]');
  assert.equal(rows.length, 2);
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const badge = row.querySelector('[class*="-fbno"]');
    assert.equal(badge.textContent, String(i + 1), 'the badge carries the 1-based order');
    assert.equal(getAllByRole(row, 'button', { name: zhDict.fallbackModelColumn }).length, 1, 'one model dropdown per row');
    assert.equal(getAllByRole(row, 'button', { name: zhDict.fallbackEffortColumn }).length, 1, 'one effort dropdown per row');
    const remove = row.querySelector('[class*="-fbremove"]');
    assert.equal(
      remove.getAttribute('aria-label'),
      `${zhDict['agent.explorer.name']} · ${zhDict.fallbackRemove} ${i + 1}`,
      'the aria-label keeps the agent · 移除 n format',
    );
    assert.equal(remove.textContent.trim(), '', 'the remove control is an icon button: no 「移除」 text');
    assert.notEqual(remove.querySelector('svg'), null, 'the remove control draws the × glyph');
  }
  assert.equal(
    fallbackPanel(view, 'explorer').textContent.includes(zhDict.fallbackEmptyGuide),
    false,
    'the guide is an empty-state-only line',
  );
  await view.unmount();
});

test('ticket 26: a locked group greys the whole panel out; unlocking removes it', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict, readyCatalog()), zhDict);
  assert.equal(fallbackPanel(view, 'explorer').className.includes('is-locked'), true);
  await view.unmount();

  const unlocked = configWith('explorer', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [{ provider: 'anthropic', model: 'claude', effort: 'default' }],
  });
  const view2 = await mountSection(pageOf(unlocked, zhDict, readyCatalog()), zhDict);
  assert.equal(fallbackPanel(view2.view, 'explorer').className.includes('is-locked'), false);
  await view2.view.unmount();
});

test('ticket 26: the empty guide is bilingual; the en remove keeps its aria format', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), enDict, readyCatalog()), enDict);
  const panel = fallbackPanel(view, 'explorer');
  assert.equal(panel.textContent.includes(enDict.fallbackEmptyGuide), true);
  assert.equal(panel.textContent.includes(zhDict.fallbackEmptyGuide), false, 'the zh copy never leaks into an en face');
  await view.unmount();

  const seeded = configWith('oracle', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbacks: [{ provider: 'anthropic', model: 'claude', effort: 'default' }],
  });
  const view2 = await mountSection(pageOf(seeded, enDict, readyCatalog()), enDict);
  const remove = fallbackRemove(view2.view, 'oracle', 1);
  assert.equal(remove.getAttribute('aria-label'), `${enDict['agent.oracle.name']} · ${enDict.fallbackRemove} 1`);
  assert.equal(remove.textContent.trim(), '', 'the en face draws the same × glyph');
  await view2.view.unmount();
});
