// Fallback model + effort UI flows (ticket 17, B layer): the two new cells in
// the agent table between 推理强度 and 外部工具, the two-stage lock (the whole
// group follows while the primary model follows; the fallback effort follows
// while the fallback model itself follows), the shared grouped model list with
// the 「当前不可用」 marker, the bilingual hint/footnote copy from spec H, and
// the apply()-level wiring through the revision-fenced form (writes, scheme
// copy, preserved slot). Same harness as model-effort-ui.test.js.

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
  };
}

function pageOf(config, dict = zhDict, catalog) {
  return T.derivePageState(config, makeCopy(dict), catalog);
}

const readyCatalog = () => ({ status: 'ready', value: T.normalizeCatalogView(rawCatalog()) });
const readyBrokenCatalog = () => ({ status: 'ready', value: T.normalizeCatalogView(brokenCatalog()) });

/** Build a config by applying real actions; fallback patches need an unlocked
 * group, so a bare fallback patch unlocks with the primary openai/gpt-6. */
function configWith(agent, patch) {
  let config = T.defaultConfig();
  if (patch.model !== undefined) config = T.applyAction(config, { type: 'selectModel', agent, model: patch.model });
  else if (patch.fallbackModel !== undefined || patch.fallbackEffort !== undefined) {
    config = T.applyAction(config, { type: 'selectModel', agent, model: { provider: 'openai', model: 'gpt-6' } });
  }
  if (patch.fallbackModel !== undefined) config = T.applyAction(config, { type: 'selectFallbackModel', agent, model: patch.fallbackModel });
  if (patch.effort !== undefined) config = T.applyAction(config, { type: 'selectEffort', agent, effort: patch.effort });
  if (patch.fallbackEffort !== undefined) config = T.applyAction(config, { type: 'selectFallbackEffort', agent, effort: patch.fallbackEffort });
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

function fallbackModelTrigger(view, agent, dict = zhDict) {
  return getAllByRole(view.container, 'button', { name: dict.fallbackModelColumn })[agentIndex(agent)];
}

function fallbackEffortTrigger(view, agent, dict = zhDict) {
  return getAllByRole(view.container, 'button', { name: dict.fallbackEffortColumn })[agentIndex(agent)];
}

async function openFallbackModelDropdown(view, agent, dict = zhDict) {
  await click(fallbackModelTrigger(view, agent, dict));
  return getByRole(view.container, 'listbox');
}

async function openFallbackEffortDropdown(view, agent, dict = zhDict) {
  await click(fallbackEffortTrigger(view, agent, dict));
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
    selectFallbackModel: (agent, model) => calls.push(['selectFallbackModel', agent, model]),
    selectFallbackEffort: (agent, effort) => calls.push(['selectFallbackEffort', agent, effort]),
    setPromptAppend: (agent, value) => calls.push(['setPromptAppend', agent, value]),
  };
  const view = await mount(
    jsx(T.DelegationSection, { t: makeT(dict), usePage: () => page, actions: recording }),
  );
  return { view, calls };
}

// ── column order + locked defaults ──────────────────────────────────────────

test('the fallback columns sit between effort and tools; fresh rows lock both to 跟随', async () => {
  const { view, calls } = await mountSection(pageOf(T.defaultConfig(), zhDict, readyCatalog()), zhDict);
  // Column order per ticket 21: grid = 模型 | 推理强度 | 外部工具, then the
  // sub row = 备选模型 | 备选强度.
  const card = fallbackModelTrigger(view, 'explorer').closest('[class*="-card"]');
  const captions = [...card.querySelectorAll('[class*="cellcaption"]')].map((el) => el.textContent);
  assert.deepEqual(captions, ['模型', '推理强度', '外部工具', '备选模型', '备选强度', '补充说明']);

  const modelCell = fallbackModelTrigger(view, 'explorer');
  const effortCell = fallbackEffortTrigger(view, 'explorer');
  assert.equal(labelOf(modelCell), '跟随', 'the locked group shows 跟随, not 跟随主会话');
  assert.equal(labelOf(effortCell), '跟随');
  assert.equal(modelCell.disabled, true);
  assert.equal(effortCell.disabled, true);
  await click(modelCell);
  await click(effortCell);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0, 'locked cells do not open');
  assert.deepEqual(calls, [], 'locked cells write nothing');
  await view.unmount();
});

test('every agent row shows both fallback cells; disabled agents grey them out too', async () => {
  const config = configWith('observer', { enabled: false, model: { provider: 'openai', model: 'gpt-6' } });
  const { view } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  for (const dict of [zhDict]) {
    assert.equal(getAllByRole(view.container, 'button', { name: dict.fallbackModelColumn }).length, 5);
    assert.equal(getAllByRole(view.container, 'button', { name: dict.fallbackEffortColumn }).length, 5);
  }
  // The disabled row keeps both fallback cells unclickable regardless of locks.
  const config2 = configWith('observer', { enabled: false, model: { provider: 'openai', model: 'gpt-6' }, fallbackModel: { provider: 'anthropic', model: 'claude' } });
  const view2 = await mountSection(pageOf(config2, zhDict, readyCatalog()), zhDict);
  assert.equal(fallbackModelTrigger(view2.view, 'observer').disabled, true);
  assert.equal(fallbackEffortTrigger(view2.view, 'observer').disabled, true);
  await view2.view.unmount();
  await view.unmount();
});

// ── the shared model list in the fallback dropdown ──────────────────────────

test('the fallback model dropdown shares the primary list: 跟随主会话 first, groups, same current marker', async () => {
  const config = configWith('explorer', { model: { provider: 'openai', model: 'gpt-6' } });
  const page = pageOf(config, zhDict, readyCatalog());
  const row = page.agents.find((entry) => entry.agent === 'explorer');
  assert.equal(row.fallbackLocked, false);
  assert.equal(row.fallbackEffortLocked, true, 'the effort half stays locked under 跟随主会话');
  assert.equal(row.fallbackModelEntries, row.modelEntries, 'one shared list per page, not a rebuild');

  const { view } = await mountSection(page, zhDict);
  const trigger = fallbackModelTrigger(view, 'explorer');
  assert.equal(labelOf(trigger), '跟随主会话');
  const listbox = await openFallbackModelDropdown(view, 'explorer');
  assert.equal(listbox.getAttribute('aria-label'), `${zhDict['agent.explorer.name']} · ${zhDict.fallbackModelColumn}`);
  const options = getAllByRole(view.container, 'option');
  assert.deepEqual(options.map((el) => el.textContent), ['✓跟随主会话', 'GPT-6', 'GPT-5', 'Claude']);
  assert.deepEqual(options.map((el) => el.getAttribute('aria-selected')), ['true', 'false', 'false', 'false']);
  const headers = listbox.querySelectorAll('[class*="optgroup"]');
  assert.deepEqual([...headers].map((el) => el.textContent), ['OpenAI', 'Anthropic']);
  await view.unmount();
});

test('the fallback dropdown is keyboard-operable like the primary one', async () => {
  const config = configWith('explorer', { model: { provider: 'openai', model: 'gpt-6' } });
  const { view, calls } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  const trigger = fallbackModelTrigger(view, 'explorer');
  const listbox = await openFallbackModelDropdown(view, 'explorer');
  const options = getAllByRole(view.container, 'option');
  await press(listbox, 'ArrowDown');
  assert.equal(listbox.getAttribute('aria-activedescendant'), options[1].id, 'ArrowDown lands on GPT-6, skipping the header');
  await press(listbox, 'ArrowDown');
  await press(listbox, 'Enter');
  same(calls, [['selectFallbackModel', 'explorer', { provider: 'openai', model: 'gpt-5' }]]);
  assert.equal(document.activeElement, trigger, 'focus returns to the trigger');
  await click(trigger);
  await press(getByRole(view.container, 'listbox'), 'Escape');
  assert.equal(calls.length, 1, 'Esc writes nothing');
  await mouseDown(dom.document.body);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0);
  await view.unmount();
});

// ── fallback effort dropdown ────────────────────────────────────────────────

test('the fallback effort dropdown mirrors the effort control: 默认 plus the fallback model tiers', async () => {
  const config = configWith('oracle', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbackModel: { provider: 'anthropic', model: 'claude' },
  });
  const page = pageOf(config, zhDict, readyCatalog());
  const row = page.agents.find((entry) => entry.agent === 'oracle');
  assert.equal(row.fallbackEffortLocked, false);
  assert.equal(row.fallbackEffortKey, 'default');
  assert.equal(row.fallbackEffortLabel, '默认');

  const { view } = await mountSection(page, zhDict);
  const trigger = fallbackEffortTrigger(view, 'oracle');
  assert.equal(labelOf(trigger), '默认');
  const listbox = await openFallbackEffortDropdown(view, 'oracle');
  assert.equal(listbox.getAttribute('aria-label'), `${zhDict['agent.oracle.name']} · ${zhDict.fallbackEffortColumn}`);
  assert.deepEqual(getAllByRole(view.container, 'option').map((el) => el.textContent), ['✓默认', 'Max']);
  await view.unmount();

  // A fallback model without declared tiers offers only 默认.
  const bare = configWith('fixer', { model: { provider: 'openai', model: 'gpt-6' }, fallbackModel: { provider: 'openai', model: 'gpt-5' } });
  const view2 = await mountSection(pageOf(bare, zhDict, readyCatalog()), zhDict);
  await openFallbackEffortDropdown(view2.view, 'fixer');
  assert.deepEqual(getAllByRole(view2.view.container, 'option').map((el) => el.textContent), ['✓默认']);
  await view2.view.unmount();
});

// ── the two-stage lock ──────────────────────────────────────────────────────

test('two-stage lock: a stored fallback slot survives re-locking when the primary returns to 跟随主会话', async () => {
  const seeded = configWith('explorer', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbackModel: { provider: 'anthropic', model: 'claude' },
    fallbackEffort: 'max',
  });
  const back = T.applyAction(seeded, { type: 'selectModel', agent: 'explorer', model: 'inherit' });
  const explorer = back.schemes[0].specialists.explorer;
  assert.equal(explorer.model, 'inherit');
  same(explorer.fallbackModel, { provider: 'anthropic', model: 'claude' }, '设置保留: the slot is kept');
  assert.equal(explorer.fallbackEffort, 'max');

  const row = pageOf(back, zhDict, readyCatalog()).agents.find((entry) => entry.agent === 'explorer');
  assert.equal(row.fallbackLocked, true);
  assert.equal(row.fallbackEffortLocked, true);
  assert.equal(row.fallbackModelLabel, '跟随');
  assert.equal(row.fallbackEffortLabel, '跟随');
  assert.equal(row.fallbackModelEntries, null);
  assert.equal(row.fallbackEffortEntries, null);

  const { view, calls } = await mountSection(pageOf(back, zhDict, readyCatalog()), zhDict);
  await click(fallbackModelTrigger(view, 'explorer'));
  await click(fallbackEffortTrigger(view, 'explorer'));
  assert.equal(getAllByRole(view.container, 'listbox').length, 0, 're-locked cells do not open');
  assert.deepEqual(calls, []);
  await view.unmount();
});

// ── unavailable marking + hint/footnote copy ────────────────────────────────

test('the fallback dropdown carries the same 当前不可用 tag as the model column', async () => {
  const config = configWith('explorer', { model: { provider: 'openai', model: 'gpt-6' } });
  const { view } = await mountSection(pageOf(config, zhDict, readyBrokenCatalog()), zhDict);
  await openFallbackModelDropdown(view, 'explorer');
  const tagged = [...view.container.querySelectorAll('[class*="optiontag"]')].map((el) => el.textContent);
  assert.deepEqual(tagged, ['当前不可用'], 'the listed-but-failed Broken/BM option is marked; nothing else is');
  const bmOption = getAllByRole(view.container, 'option').find((el) => el.textContent.includes('BM'));
  assert.equal(bmOption.textContent.includes('当前不可用'), true);
  await view.unmount();
});

test('an unavailable assigned model shows the spec H hint naming the fallback (zh)', async () => {
  const config = configWith('explorer', { model: { provider: 'broken', model: 'bm' } });
  const page = pageOf(config, zhDict, readyBrokenCatalog());
  const row = page.agents.find((entry) => entry.agent === 'explorer');
  assert.equal(row.modelUnavailable, true);
  const { view } = await mountSection(page, zhDict);
  const alert = getByRole(view.container, 'alert');
  assert.equal(alert.textContent, zhDict.modelUnavailableHint);
  assert.equal(alert.textContent.includes('备选'), true, 'the hint names the fallback slot');
  assert.equal(view.container.textContent.includes('备选模型：指派的模型启动前用不了时改用'), false, 'the footnote is gone (spec H 2026-12-12)');
  await view.unmount();
});

test('bilingual: English labels, hint, and footnote follow the en dictionary', async () => {
  const config = configWith('explorer', { model: { provider: 'broken', model: 'bm' }, fallbackModel: { provider: 'anthropic', model: 'claude' } });
  const page = pageOf(config, enDict, readyBrokenCatalog());
  const row = page.agents.find((entry) => entry.agent === 'explorer');
  assert.equal(row.fallbackModelLabel, 'Claude');
  const { view } = await mountSection(page, enDict);
  assert.equal(getAllByRole(view.container, 'button', { name: enDict.fallbackModelColumn }).length, 5);
  assert.equal(getAllByRole(view.container, 'button', { name: enDict.fallbackEffortColumn }).length, 5);
  const alert = getByRole(view.container, 'alert');
  assert.equal(alert.textContent, enDict.modelUnavailableHint);
  assert.equal(alert.textContent.includes('fallback'), true);
  assert.equal(
    view.container.textContent.includes('The fallback model is used when the assigned model cannot start'),
    false,
    'the footnote is gone (spec H 2026-12-12)',
  );
  // The locked label localizes too (a fresh default row in English).
  const locked = pageOf(T.defaultConfig(), enDict, readyCatalog());
  assert.equal(locked.agents.find((entry) => entry.agent === 'oracle').fallbackModelLabel, 'Follow');
  assert.equal(locked.agents.find((entry) => entry.agent === 'oracle').fallbackEffortLabel, 'Follow');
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

test('locked fallback actions write nothing; unlocking writes go through the form', async () => {
  const { form, actions, page } = await wiredPlugin();
  // Group lock: both fallback writes are rejected on a fresh config.
  actions.selectFallbackModel('explorer', { provider: 'openai', model: 'gpt-5' });
  await tick();
  actions.selectFallbackEffort('explorer', 'high');
  await tick();
  assert.equal(form.calls.mutate.length, 0, 'no writes while the primary model follows');

  actions.selectModel('explorer', { provider: 'openai', model: 'gpt-6' });
  await tick();
  actions.selectFallbackModel('explorer', { provider: 'anthropic', model: 'claude' });
  await tick();
  assert.equal(form.calls.mutate.length, 2);
  same(form.calls.mutate[1].ops.map((op) => op.path), [['schemes']]);
  const stored = form.getSnapshot().value.schemes[0].specialists.explorer;
  same(stored.fallbackModel, { provider: 'anthropic', model: 'claude' });

  const row = agentRow(page(), 'explorer');
  assert.equal(row.fallbackModelKey, 'anthropic/claude');
  assert.equal(row.fallbackModelLabel, 'Claude');
  assert.equal(row.fallbackEffortLocked, false, 'the second stage unlocks with a concrete fallback model');
  same(row.fallbackEffortEntries.map((entry) => entry.label), ['默认', 'Max']);
});

test('selectFallbackEffort writes the tier; the re-locked slot survives a return to 跟随主会话', async () => {
  const initial = configWith('fixer', { model: { provider: 'openai', model: 'gpt-6' }, fallbackModel: { provider: 'anthropic', model: 'claude' } });
  const { form, actions, page } = await wiredPlugin(initial);
  actions.selectFallbackEffort('fixer', 'max');
  await tick();
  assert.equal(form.calls.mutate.length, 1);
  same(form.calls.mutate[0].ops.map((op) => op.path), [['schemes']]);
  assert.equal(form.getSnapshot().value.schemes[0].specialists.fixer.fallbackEffort, 'max');
  const row = agentRow(page(), 'fixer');
  assert.equal(row.fallbackEffortKey, 'max');
  assert.equal(row.fallbackEffortLabel, 'Max');

  // Back to 跟随主会话: the locks re-engage and the stored slot stays.
  actions.selectModel('fixer', 'inherit');
  await tick();
  const stored = form.getSnapshot().value.schemes[0].specialists.fixer;
  assert.equal(stored.model, 'inherit');
  same(stored.fallbackModel, { provider: 'anthropic', model: 'claude' });
  assert.equal(stored.fallbackEffort, 'max');
  const lockedRow = agentRow(page(), 'fixer');
  assert.equal(lockedRow.fallbackLocked, true);
  assert.equal(lockedRow.fallbackEffortLocked, true);
  assert.equal(lockedRow.fallbackModelLabel, '跟随');
  assert.equal(lockedRow.fallbackEffortLabel, '跟随');
});

test('createScheme copies the fallback slot through the form', async () => {
  const initial = configWith('oracle', {
    model: { provider: 'openai', model: 'gpt-6' },
    fallbackModel: { provider: 'anthropic', model: 'claude' },
    fallbackEffort: 'max',
  });
  const { form, actions } = await wiredPlugin(initial);
  actions.createScheme('Gamma');
  await tick();
  const gamma = form.getSnapshot().value.schemes.find((scheme) => scheme.name === 'Gamma');
  const oracle = gamma.specialists.oracle;
  same(oracle.fallbackModel, { provider: 'anthropic', model: 'claude' });
  assert.equal(oracle.fallbackEffort, 'max');
});

// ── ticket 03 (upstream-parity): the extra-instructions editor ──────────────
// One textarea + explicit save button per agent card; the draft is stored
// verbatim (no client-side trim), the saved write folds back through the same
// version-fenced form as every other control.

/** The prompt editor inside one agent card (the only textarea there). */
function promptEditor(view, agent, dict = zhDict) {
  const card = fallbackModelTrigger(view, agent, dict).closest('[class*="-card"]');
  const labels = [dict.promptAppendSave, dict.promptAppendSaved];
  return {
    area: card.querySelector('textarea'),
    save: [...card.querySelectorAll('button')].find((el) => labels.includes(el.textContent.trim())),
  };
}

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
    selectFallbackModel: (agent, model) => calls.push(['selectFallbackModel', agent, model]),
    selectFallbackEffort: (agent, effort) => calls.push(['selectFallbackEffort', agent, effort]),
    setPromptAppend: (agent, value) => calls.push(['setPromptAppend', agent, value]),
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

test('ticket 03: the editor renders stored prose; a save posts the draft verbatim', async () => {
  let config = configWith('oracle', { model: { provider: 'openai', model: 'gpt-6' } });
  config = T.applyAction(config, { type: 'setPromptAppend', agent: 'oracle', value: 'Read the ADRs first.' });
  const { view, calls } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  const { area, save } = promptEditor(view, 'oracle');
  assert.equal(area.value, 'Read the ADRs first.', 'the stored prose renders as the draft');
  assert.equal(save.disabled, true, 'a clean draft has nothing to save');

  await type(area, '  Second prose  ');
  assert.equal(save.disabled, false, 'an edited draft enables the save');
  await click(save);
  assert.deepEqual(calls.find((entry) => entry[0] === 'setPromptAppend'),
    ['setPromptAppend', 'oracle', '  Second prose  '], 'the draft is stored verbatim, no trim');
  await view.unmount();
});

test('ticket 03: the saved write folds back — the save disables and shows 已保存', async () => {
  // The editor is uncontrolled (onInput + defaultValue, the scheme-dialog
  // pattern): the seeded prose additionally proves the key remount shows the
  // stored value, and the fold-back below proves a write re-seeds the editor.
  let config = configWith('explorer', { model: { provider: 'openai', model: 'gpt-6' } });
  config = T.applyAction(config, { type: 'setPromptAppend', agent: 'explorer', value: 'Seed prose.' });
  const { view, calls, setPage } = await mountLive(pageOf(config, zhDict, readyCatalog()), zhDict, {
    setPromptAppend: (agent, value) => {
      calls.push(['setPromptAppend', agent, value]);
      config = T.applyAction(config, { type: 'setPromptAppend', agent, value });
      setPage(pageOf(config, zhDict, readyCatalog()));
    },
  });
  const before = promptEditor(view, 'explorer');
  await type(before.area, 'Fold back');
  assert.equal(before.save.disabled, false, 'the edited draft enables the save');
  await click(before.save);
  // The write folded back through the live page: the draft now equals the
  // stored value, the save is disabled, and the label reads 已保存 (the
  // simulated realm has timers, but the test finishes before the 2s reset).
  const after = promptEditor(view, 'explorer');
  assert.deepEqual(calls.find((entry) => entry[0] === 'setPromptAppend'), ['setPromptAppend', 'explorer', 'Fold back']);
  assert.equal(after.area.value, 'Fold back');
  assert.equal(after.save.disabled, true, 'the folded-back draft is clean again');
  assert.equal(after.save.textContent.trim(), zhDict.promptAppendSaved);
  await view.unmount();
});

test('ticket 03: a disabled agent greys the editor out', async () => {
  const config = configWith('observer', { enabled: false, model: { provider: 'openai', model: 'gpt-6' } });
  const { view } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  const { area } = promptEditor(view, 'observer');
  assert.equal(area.disabled, true, 'no editing on a disabled agent');
  await view.unmount();
});

test('ticket 03: the editor carries the en copy too', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), enDict, readyCatalog()), enDict);
  const { area } = promptEditor(view, 'explorer', enDict);
  assert.equal(area.getAttribute('placeholder'), enDict.promptAppendPlaceholder);
  await view.unmount();
});
