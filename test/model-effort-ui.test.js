// Model + effort UI flows (ticket 04, B layer): the grouped model dropdown and
// the effort dropdown on each agent row, their apply()-level wiring through the
// revision-fenced form, the red/hint treatment of an unavailable current model,
// and the live catalog refresh subscription. Same harness as scheme-ui.test.js
// with a fake remote.session for the catalog API.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { jsx } from 'react/jsx-runtime';

import { loadClientHalf, materialize } from './helpers/client-module.js';
import { fakeRequire } from './helpers/fake-require.js';
import { dom, mount, getByRole, getAllByRole, click, press, mouseDown, hover } from './helpers/dom.js';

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

function configWith(agent, patch) {
  const base = patch.model !== undefined
    ? { type: 'selectModel', agent, model: patch.model }
    : { type: 'noop' };
  let config = T.defaultConfig();
  if (patch.model !== undefined) config = T.applyAction(config, base);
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

async function openModelDropdown(view, agent, dict = zhDict) {
  await click(modelTrigger(view, agent, dict));
  return getByRole(view.container, 'listbox');
}

async function openEffortDropdown(view, agent, dict = zhDict) {
  await click(effortTrigger(view, agent, dict));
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
    retryCatalog: () => calls.push(['retryCatalog']),
  };
  const view = await mount(
    jsx(T.DelegationSection, { t: makeT(dict), usePage: () => page, actions: recording }),
  );
  return { view, calls };
}

// ── grouped model dropdown ──────────────────────────────────────────────────

test('model dropdown: 跟随主会话 first, provider group headers, models after their header', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict, readyCatalog()), zhDict);
  await openModelDropdown(view, 'explorer');
  const listbox = getByRole(view.container, 'listbox');
  assert.equal(listbox.getAttribute('aria-label'), `${zhDict['agent.explorer.name']} · ${zhDict.modelColumn}`);

  const options = getAllByRole(view.container, 'option');
  assert.deepEqual(options.map((el) => el.textContent), [
    '✓跟随主会话', 'GPT-6', 'GPT-5', 'Claude',
  ]);
  assert.deepEqual(
    options.map((el) => el.getAttribute('aria-selected')),
    ['true', 'false', 'false', 'false'],
    'inherit is the current selection on a fresh config',
  );
  const headers = listbox.querySelectorAll('[class*="optgroup"]');
  assert.deepEqual([...headers].map((el) => el.textContent), ['OpenAI', 'Anthropic'], 'one header per provider, in catalog order');
  // The failure-recorded provider is not listed.
  assert.equal([...headers].some((el) => el.textContent.includes('Failed')), false);
  await view.unmount();
});

test('model dropdown: keyboard nav skips headers, Enter writes the pair, Esc cancels', async () => {
  const { view, calls } = await mountSection(pageOf(T.defaultConfig(), zhDict, readyCatalog()), zhDict);
  const listbox = await openModelDropdown(view, 'explorer');
  const options = getAllByRole(view.container, 'option');

  await press(listbox, 'ArrowDown');
  assert.equal(listbox.getAttribute('aria-activedescendant'), options[1].id, 'ArrowDown lands on the first model, not the OpenAI header');
  await press(listbox, 'ArrowDown');
  await press(listbox, 'Enter');
  same(calls, [['selectModel', 'explorer', { provider: 'openai', model: 'gpt-5' }]]);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0, 'closed after the pick');

  const trigger = modelTrigger(view, 'explorer');
  await click(trigger);
  await press(getByRole(view.container, 'listbox'), 'Escape');
  assert.deepEqual(calls.length, 1, 'Esc writes nothing');
  assert.equal(document.activeElement, trigger, 'focus returns to the trigger');
  await view.unmount();
});

test('clicking the current model option closes without a write; outside mousedown closes too', async () => {
  const { view, calls } = await mountSection(pageOf(T.defaultConfig(), zhDict, readyCatalog()), zhDict);
  await openModelDropdown(view, 'fixer');
  await click(getAllByRole(view.container, 'option')[0]); // 跟随主会话 = current
  assert.deepEqual(calls, []);
  await mouseDown(dom.document.body);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0);
  await view.unmount();
});

test('picking a concrete model marks it current on the next render', async () => {
  const config = configWith('designer', { model: { provider: 'anthropic', model: 'claude' } });
  const { view, calls } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  const trigger = modelTrigger(view, 'designer');
  assert.equal(labelOf(trigger), 'Claude', 'the trigger shows the model display name');
  await openModelDropdown(view, 'designer');
  const options = getAllByRole(view.container, 'option');
  assert.deepEqual(
    options.map((el) => el.getAttribute('aria-selected')),
    ['false', 'false', 'false', 'true'],
  );
  assert.equal(options[3].className.includes('is-current'), true);
  await click(options[0]); // back to 跟随主会话
  assert.deepEqual(calls, [['selectModel', 'designer', 'inherit']]);
  await view.unmount();
});

// ── effort dropdown: tiers, lock, disable ───────────────────────────────────

test('effort dropdown lists 默认 plus the selected model tiers; writes the tier', async () => {
  const config = configWith('oracle', { model: { provider: 'openai', model: 'gpt-6' } });
  const { view, calls } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  const trigger = effortTrigger(view, 'oracle');
  assert.equal(labelOf(trigger), '默认', 'fresh effort shows 默认');
  assert.equal(trigger.disabled, false, 'unlocked once a model is picked');

  const listbox = await openEffortDropdown(view, 'oracle');
  const options = getAllByRole(view.container, 'option');
  assert.deepEqual(options.map((el) => el.textContent), ['✓默认', 'High', 'Mid']);
  await click(options[1]);
  same(calls, [['selectEffort', 'oracle', 'high']]);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0);
  // (The trigger label re-derivation after the recorded action is covered at
  // apply()-level in the wiredPlugin tests, where the form actually updates.)
  await view.unmount();
});

test('a model without declared tiers offers only 默认', async () => {
  const config = configWith('oracle', { model: { provider: 'openai', model: 'gpt-5' } });
  const { view } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  const listbox = await openEffortDropdown(view, 'oracle');
  assert.deepEqual(getAllByRole(view.container, 'option').map((el) => el.textContent), ['✓默认']);
  await view.unmount();
});

test('the effort control is locked (non-opening) while the model follows the main session', async () => {
  const { view, calls } = await mountSection(pageOf(T.defaultConfig(), zhDict, readyCatalog()), zhDict);
  const trigger = effortTrigger(view, 'explorer');
  assert.equal(labelOf(trigger), '跟随');
  assert.equal(trigger.disabled, true, 'locked to 跟随');
  await click(trigger);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0, 'locked triggers do not open');
  assert.deepEqual(calls, []);
  await view.unmount();
});

test('a disabled agent greys out both model and effort controls', async () => {
  const config = configWith('observer', { model: { provider: 'openai', model: 'gpt-6' }, enabled: false });
  const { view, calls } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  assert.equal(modelTrigger(view, 'observer').disabled, true);
  assert.equal(effortTrigger(view, 'observer').disabled, true);
  await click(modelTrigger(view, 'observer'));
  assert.equal(getAllByRole(view.container, 'listbox').length, 0, 'no dropdown while the agent is off');
  assert.deepEqual(calls, []);
  // Other agents are unaffected.
  assert.equal(modelTrigger(view, 'explorer').disabled, false);
  await view.unmount();
});

// ── unavailable current model: red trigger + hint line ──────────────────────

test('unavailable current model: red trigger, tagged option gone, exact hint, settings kept', async () => {
  const ref = { provider: 'ghost', model: 'x' };
  const config = configWith('explorer', { model: ref });
  const { view, calls } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
  const trigger = modelTrigger(view, 'explorer');
  assert.equal(trigger.className.includes('is-bad'), true, 'the dropdown is red');
  assert.equal(labelOf(trigger), 'ghost · x', 'the stored pair still labels the trigger');
  const alert = getByRole(view.container, 'alert');
  assert.equal(alert.tagName, 'P');
  assert.equal(alert.textContent, '该模型当前不可用，派任务时会改用备选或主会话模型');
  // The dropdown still opens (the user may want to pick another model); the
  // unavailable pair is simply not among the options.
  await openModelDropdown(view, 'explorer');
  const options = getAllByRole(view.container, 'option');
  assert.equal(options.some((el) => el.textContent.includes('ghost')), false);
  await click(options[2]);
  same(calls, [['selectModel', 'explorer', { provider: 'openai', model: 'gpt-5' }]], 'the user can move off an unavailable model');
  await view.unmount();
});

test('unavailable across all three glossary conditions; healthy and inherit never flag', async () => {
  const cases = [
    { ref: { provider: 'ghost', model: 'x' }, why: 'provider unroutable' },
    { ref: { provider: 'p-failed', model: 'gpt-6' }, why: 'catalog failure record' },
    { ref: { provider: 'openai', model: 'gpt-9' }, why: 'model dropped from catalog' },
  ];
  for (const { ref, why } of cases) {
    const { view } = await mountSection(pageOf(configWith('fixer', { model: ref }), zhDict, readyCatalog()), zhDict);
    assert.equal(modelTrigger(view, 'fixer').className.includes('is-bad'), true, why);
    assert.equal(getByRole(view.container, 'alert').textContent, zhDict.modelUnavailableHint, why);
    await view.unmount();
  }
  for (const config of [T.defaultConfig(), configWith('fixer', { model: { provider: 'openai', model: 'gpt-6' } })]) {
    const { view } = await mountSection(pageOf(config, zhDict, readyCatalog()), zhDict);
    assert.equal(modelTrigger(view, 'fixer').className.includes('is-bad'), false);
    assert.equal(getAllByRole(view.container, 'alert').length, 0);
    await view.unmount();
  }
});

test('the red flag and hint render in English under the en locale', async () => {
  const config = configWith('explorer', { model: { provider: 'ghost', model: 'x' } });
  const { view } = await mountSection(pageOf(config, enDict, readyCatalog()), enDict);
  assert.equal(getAllByRole(view.container, 'button', { name: enDict.modelColumn }).length, 5);
  assert.equal(modelTrigger(view, 'explorer', enDict).className.includes('is-bad'), true);
  assert.equal(
    getByRole(view.container, 'alert').textContent,
    'This model is currently unavailable. Tasks will use the fallback or the main session model.',
  );
  // Effort labels localize too.
  const config2 = configWith('oracle', { model: { provider: 'openai', model: 'gpt-6' } });
  const view2 = await mountSection(pageOf(config2, enDict, readyCatalog()), enDict);
  const trigger = effortTrigger(view2.view, 'oracle', enDict);
  assert.equal(labelOf(trigger), 'Default');
  await openEffortDropdown(view2.view, 'oracle', enDict);
  assert.deepEqual(getAllByRole(view2.view.container, 'option').map((el) => el.textContent), ['✓Default', 'High', 'Mid']);
  await view2.view.unmount();
  await view.unmount();
});

// ── catalog empty states in the dropdown ────────────────────────────────────

test('without a ready catalog the dropdown opens with a status line instead of options', async () => {
  const config = configWith('explorer', { model: { provider: 'openai', model: 'gpt-6' } });
  for (const [status, expected] of [
    ['idle', zhDict.catalogLoading],
    ['loading', zhDict.catalogLoading],
  ]) {
    const { view } = await mountSection(pageOf(config, zhDict, { status }), zhDict);
    await openModelDropdown(view, 'explorer');
    const listbox = getByRole(view.container, 'listbox');
    assert.equal(listbox.textContent, expected, `status line for ${status}`);
    assert.equal(getAllByRole(view.container, 'option').length, 0, `no options while ${status}`);
    await view.unmount();
  }
  // Error names the failure and carries the in-place 重试 (issue 23).
  const errorView = await mountSection(pageOf(config, zhDict, { status: 'error' }), zhDict);
  await openModelDropdown(errorView.view, 'explorer');
  const errorListbox = getByRole(errorView.view.container, 'listbox');
  assert.equal(errorListbox.textContent, zhDict.catalogError + zhDict.catalogRetry, 'error line + 重试 button');
  assert.equal(getAllByRole(errorView.view.container, 'option').length, 0, 'no options while error');
  await errorView.view.unmount();
  // Effort keeps at least 默认 without a catalog; the lock still applies.
  const { view } = await mountSection(pageOf(config, zhDict, { status: 'idle' }), zhDict);
  await openEffortDropdown(view, 'explorer');
  assert.deepEqual(getAllByRole(view.container, 'option').map((el) => el.textContent), ['✓默认']);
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
 * Wire the real plugin with a fake form and a fake remote.session exposing the
 * model catalog API. catalogResponses is a FIFO of payloads (or Errors); once
 * empty, further loadCatalog calls repeat the last payload.
 */
async function wiredPlugin(initialValue, { catalogResponses = [rawCatalog()], remote = true, catalogSurface = 'both', mockTimers = false } = {}) {
  const form = makeFakeForm({ status: 'ready', value: initialValue ?? T.defaultConfig(), revision: 1 });
  const calls = { localeRegister: [], slotInject: [], slotRegister: [], events: {}, remoteEvents: {}, catalogRequests: 0, legacyCatalogRequests: 0 };
  let queue = [...catalogResponses];
  const pullCatalog = async () => {
    const next = queue.length > 0 ? queue.shift() : queue.at(-1);
    if (next instanceof Error) throw next;
    if (next && next.__fail) return { ok: false, error: 'catalog unavailable' };
    // A queued thenable stands in for a pull that is still in flight
    // (stale-while-revalidate tests release it manually). It must resolve
    // back INTO the {ok, value} envelope — a bare `return next` would
    // unwrap it and look like a failure.
    if (next && typeof next.then === 'function') return next.then((value) => ({ ok: true, value }));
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
  const remoteSession = remote
    ? {
        // ADR 0006 fork faces: the models face is the 0.3.0 surface, the
        // session face the 0.2.2 one; catalogSurface controls which of the
        // two the fake host actually exposes.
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
      }
    : undefined;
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
  // Issue 23: timer-driven tests arm the diagnosis clocks with mocked
  // timers — the vm realm has no timer globals of its own, so the faked
  // ones are handed over first (the same injection the 13-B/13-C service
  // tests use in client-interface.test.js).
  if (mockTimers) {
    mock.timers.enable({ apis: ['setTimeout'] });
    clientHalf.exposePageGlobals({ setTimeout, clearTimeout });
  }
  mod.apply(ctx);
  await settle();
  const face = () => calls.slotRegister[0].options.inject();
  const actions = face().actions;
  const page = () => face().hooks.page.getSnapshot();
  return {
    form,
    actions,
    page,
    calls,
    /** Queue the next catalog payload and fire a refresh event. */
    async refreshCatalogWith(payload, event = 'llm/adapters-updated') {
      queue = Array.isArray(payload) ? [...payload] : [payload];
      for (const handler of calls.remoteEvents[event] ?? []) handler();
      await settle();
    },
  };
}

const agentRow = (page, agent) => page.agents.find((entry) => entry.agent === agent);

test('the plugin loads the catalog at apply() and the page derives from it', async () => {
  const { page, calls } = await wiredPlugin();
  assert.equal(calls.catalogRequests, 1, 'one initial load');
  assert.equal(page().catalogStatus, 'ready');
  const row = agentRow(page(), 'explorer');
  assert.equal(row.modelEntries.length, 6, 'inherit + OpenAI header + 2 models + Anthropic header + 1 model');
  assert.equal(row.effortLocked, true);
});

test('selecting a model writes the {provider, model} pair through the form', async () => {
  const { form, actions, page } = await wiredPlugin();
  actions.selectModel('explorer', { provider: 'openai', model: 'gpt-6' });
  await tick();
  assert.equal(form.calls.mutate.length, 1);
  same(form.calls.mutate[0].ops.map((op) => op.path), [['schemes']]);
  const stored = form.getSnapshot().value.schemes[0].specialists.explorer.model;
  same(stored, { provider: 'openai', model: 'gpt-6' });
  const row = agentRow(page(), 'explorer');
  assert.equal(row.modelKey, 'openai/gpt-6');
  assert.equal(row.modelLabel, 'GPT-6');
  assert.equal(row.effortLocked, false, 'the effort control unlocks');
});

test('selecting 跟随主会话 writes inherit back', async () => {
  const initial = configWith('oracle', { model: { provider: 'anthropic', model: 'claude' }, effort: 'max' });
  const { form, actions, page } = await wiredPlugin(initial);
  actions.selectModel('oracle', 'inherit');
  await tick();
  const stored = form.getSnapshot().value.schemes[0].specialists.oracle;
  assert.equal(stored.model, 'inherit');
  assert.equal(stored.effort, 'max', 'the effort value is preserved');
  const row = agentRow(page(), 'oracle');
  assert.equal(row.modelKey, 'inherit');
  assert.equal(row.modelLabel, '跟随主会话');
  assert.equal(row.effortLocked, true);
  assert.equal(row.effortLabel, '跟随');
});

test('selecting an effort writes it through the form; tiers come from the catalog', async () => {
  const initial = configWith('fixer', { model: { provider: 'openai', model: 'gpt-6' } });
  const { form, actions, page } = await wiredPlugin(initial);
  actions.selectEffort('fixer', 'mid');
  await tick();
  assert.equal(form.calls.mutate.length, 1);
  same(form.calls.mutate[0].ops.map((op) => op.path), [['schemes']]);
  assert.equal(form.getSnapshot().value.schemes[0].specialists.fixer.effort, 'mid');
  const row = agentRow(page(), 'fixer');
  assert.equal(row.effortKey, 'mid');
  assert.equal(row.effortLabel, 'Mid');
  same(row.effortEntries.map((entry) => entry.label), ['默认', 'High', 'Mid']);
});

test('an effort selection on an inherit model never reaches the form', async () => {
  const { form, actions } = await wiredPlugin();
  actions.selectEffort('explorer', 'high');
  await tick();
  assert.deepEqual(form.calls.mutate, []);
});

test('an unavailable stored model shows the red flag and the exact hint after the catalog lands', async () => {
  const initial = configWith('explorer', { model: { provider: 'ghost', model: 'x' } });
  const { page } = await wiredPlugin(initial);
  const row = agentRow(page(), 'explorer');
  assert.equal(row.modelUnavailable, true);
  assert.equal(row.modelUnavailableHint, '该模型当前不可用，派任务时会改用备选或主会话模型');
  same(row.model, { provider: 'ghost', model: 'x' }, 'settings preserved');
  // The other rows never flag.
  for (const agent of T.AGENT_IDS.filter((entry) => entry !== 'explorer')) {
    assert.equal(agentRow(page(), agent).modelUnavailable, false);
  }
});

test('catalog refresh: adapters-updated swaps the option lists without reopening settings', async () => {
  const { form, page, calls, refreshCatalogWith } = await wiredPlugin();
  assert.deepEqual(Object.keys(calls.remoteEvents).sort(), ['llm/adapters-updated', 'llm/models-updated'], 'adapter + model-list events are subscribed (ADR 0002 + ADR 0006); settings/document-updated is not');

  const next = rawCatalog();
  next.groups.push({ id: 'moonshot', name: 'Moonshot', models: [
    { id: 'kimi', name: 'Kimi', reasoning: { efforts: [{ id: 'think', name: 'Think' }] } },
  ] });
  await refreshCatalogWith(next);

  assert.equal(calls.catalogRequests, 2, 'the refresh fetched the catalog again');
  const entries = agentRow(page(), 'explorer').modelEntries;
  assert.equal(entries.some((entry) => entry.key === 'header-moonshot'), true, 'the new provider group appears');
  assert.equal(entries.some((entry) => entry.key === 'moonshot/kimi'), true);
  // The effort tier of the new model feeds its row too: derive a page from the
  // post-refresh form value with the REFRESHED catalog view.
  const pick = T.applyAction(form.getSnapshot().value, { type: 'selectModel', agent: 'designer', model: { provider: 'moonshot', model: 'kimi' } });
  const refreshed = T.normalizeCatalogView(next);
  const kimi = agentRow(pageOf(pick, zhDict, { status: 'ready', value: refreshed }), 'designer');
  same(kimi.effortEntries.map((entry) => entry.label), ['默认', 'Think']);
});

test('catalog refresh: settings/document-updated is not a trigger (ADR 0002)', async () => {
  const { page, calls } = await wiredPlugin();
  // A settings write cannot change the catalog; the event is not even
  // subscribed, so nothing re-pulls when it fires (or ever did).
  assert.equal(calls.remoteEvents['settings/document-updated'], undefined, 'no subscription recorded');
  assert.equal(calls.catalogRequests, 1, 'only the initial apply() pull');
  assert.equal(page().catalogStatus, 'ready');
});

test('a catalog failure at refresh time flips the page to the error state, not the lists', async () => {
  const { page, refreshCatalogWith } = await wiredPlugin();
  await refreshCatalogWith(new Error('gateway gone'));
  assert.equal(page().catalogStatus, 'error');
  assert.equal(agentRow(page(), 'explorer').modelEntries, null);
  // A good catalog on the next event recovers the lists.
  await refreshCatalogWith(rawCatalog());
  assert.equal(page().catalogStatus, 'ready');
  assert.equal(agentRow(page(), 'explorer').modelEntries.length, 6);
});

test('catalog refresh is stale-while-revalidate: the old lists stay on screen until the fresh pull lands (ADR 0002)', async () => {
  const initial = configWith('explorer', { model: { provider: 'anthropic', model: 'claude' } });
  const { page, calls, refreshCatalogWith } = await wiredPlugin(initial);
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  refreshCatalogWith(pending); // deliberately not awaited: it settles while the pull is still in flight

  // Mid-flight: the previous snapshot is still the derived truth — no
  // loading wipe, no `provider · model` label downgrade.
  assert.equal(page().catalogStatus, 'ready', 'no loading state while a ready snapshot is on screen');
  assert.equal(agentRow(page(), 'explorer').modelEntries.length, 6, 'old entries stay visible');
  assert.equal(agentRow(page(), 'explorer').modelLabel, 'Claude', 'the display label never downgrades mid-refresh');

  release((() => {
    const next = rawCatalog();
    next.groups.push({ id: 'moonshot', name: 'Moonshot', models: [
      { id: 'kimi', name: 'Kimi', reasoning: { efforts: [{ id: 'think', name: 'Think' }] } },
    ] });
    return next;
  })());
  await settle();
  assert.equal(calls.catalogRequests, 2, 'the refresh fetched the catalog again');
  assert.equal(agentRow(page(), 'explorer').modelEntries.some((entry) => entry.key === 'header-moonshot'), true, 'the fresh list swapped in');
  assert.equal(agentRow(page(), 'explorer').modelLabel, 'Claude', 'the label still resolves after the swap');
});

test('a model pick renders optimistically before the write folds back (ADR 0003)', async () => {
  const { form, actions, page } = await wiredPlugin();
  actions.selectModel('explorer', { provider: 'openai', model: 'gpt-6' });
  assert.equal(agentRow(page(), 'explorer').modelKey, 'openai/gpt-6', 'click-time render, before any fold-back');
  assert.equal(agentRow(page(), 'explorer').modelLabel, 'GPT-6');
  assert.equal(agentRow(page(), 'explorer').effortLocked, false, 'the effort control unlocks optimistically');
  await settle();
  assert.equal(form.calls.mutate.length, 1);
  assert.equal(agentRow(page(), 'explorer').modelKey, 'openai/gpt-6', 'the fold-back agrees with the optimistic render');
  assert.equal(page().reloadNotice, false, 'own writes never flash the external-change notice');
});

test('a failed write rolls the row back and surfaces the writeFailed notice until the next write (ADR 0003)', async () => {
  const { form, actions, page, calls } = await wiredPlugin();
  form.failNextMutate();
  actions.selectModel('explorer', { provider: 'openai', model: 'gpt-6' });
  assert.equal(agentRow(page(), 'explorer').modelKey, 'openai/gpt-6', 'optimistic first');
  await settle();
  assert.equal(form.getSnapshot().value.schemes[0].specialists.explorer.model, 'inherit', 'the mirror never moved');
  assert.equal(agentRow(page(), 'explorer').modelKey, 'inherit', 'rolled back to the mirror');
  assert.equal(page().writeFailedNotice, true, 'the failure is visible instead of silently swallowed');
  // A plain re-derive (locale switch rides along) must not wipe the notice.
  for (const handler of calls.events['locale/change'] ?? []) handler();
  assert.equal(page().writeFailedNotice, true, 'the notice survives a re-derive');
  // The next own write clears it and lands.
  actions.selectModel('explorer', { provider: 'openai', model: 'gpt-6' });
  await settle();
  assert.equal(page().writeFailedNotice, false, 'the next own write retires the notice');
  assert.equal(agentRow(page(), 'explorer').modelKey, 'openai/gpt-6');
});

test('two quick picks serialize: the second write re-plans against the freshest revision (ADR 0003)', async () => {
  const { form, actions, page } = await wiredPlugin();
  actions.selectModel('explorer', { provider: 'openai', model: 'gpt-6' });
  actions.selectModel('oracle', { provider: 'anthropic', model: 'claude' });
  await settle();
  assert.equal(form.calls.mutate.length, 2, 'both writes attempted, neither dropped');
  const stored = form.getSnapshot().value.schemes[0].specialists;
  assert.equal(stored.explorer.model.model, 'gpt-6');
  assert.equal(stored.oracle.model.model, 'claude');
  assert.equal(agentRow(page(), 'oracle').modelKey, 'anthropic/claude');
  assert.equal(page().writeFailedNotice, false, 'no version-fence rejection notice');
});

test('dropdown hover updates the highlight and aria-activedescendant through the memoized rows', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict, readyCatalog()), zhDict);
  const listbox = await openModelDropdown(view, 'explorer');
  const options = getAllByRole(view.container, 'option');
  assert.equal(options[0].className.includes('is-highlight'), true, 'starts on the current option');
  // Simulate the mouse crossing into the fourth option (Claude).
  await hover(options[3]);
  const refreshed = getAllByRole(view.container, 'option');
  assert.equal(refreshed[3].className.includes('is-highlight'), true, 'the hovered row is highlighted');
  assert.equal(refreshed[0].className.includes('is-highlight'), false, 'the previously highlighted row released it');
  assert.equal(listbox.getAttribute('aria-activedescendant'), refreshed[3].id, 'aria follows the hover like before');
  await view.unmount();
});

test('an ok:false catalog response is an error, and connection/reset re-pulls (issue 23)', async () => {
  const { page, calls, refreshCatalogWith } = await wiredPlugin(undefined, { catalogResponses: [{ __fail: true }] });
  assert.equal(page().catalogStatus, 'error');
  assert.equal(calls.catalogRequests, 1);

  for (const handler of calls.events['connection/reset'] ?? []) handler();
  await tick();
  assert.equal(page().catalogStatus, 'error', 'the re-pull repeats the failing payload');
  assert.equal(calls.catalogRequests, 2, 'connection reset re-pulls immediately (issue 23)');

  await refreshCatalogWith(rawCatalog());
  assert.equal(page().catalogStatus, 'ready');
});

test('without a remote the plugin still works: no catalog requests, idle status, valid writes', async () => {
  const { form, actions, page, calls } = await wiredPlugin(undefined, { remote: false });
  assert.equal(calls.catalogRequests, 0);
  assert.equal(page().catalogStatus, 'idle');
  assert.equal(agentRow(page(), 'explorer').modelEntries, null);
  actions.selectModel('explorer', { provider: 'openai', model: 'gpt-6' });
  await tick();
  assert.equal(form.calls.mutate.length, 1, 'model writes do not depend on the catalog');
});

test('a failed model write does not wedge the model controls', async () => {
  const { form, actions, page } = await wiredPlugin();
  form.failNextMutate();
  actions.selectModel('explorer', { provider: 'openai', model: 'gpt-6' });
  await tick();
  assert.equal(form.getSnapshot().value.schemes[0].specialists.explorer.model, 'inherit', 'the failed write was not applied');
  actions.selectModel('explorer', { provider: 'openai', model: 'gpt-6' });
  await tick();
  assert.equal(form.calls.mutate.length, 2, 'writes resume');
  assert.equal(agentRow(page(), 'explorer').modelKey, 'openai/gpt-6');
});

test('catalog fork (ADR 0006): the 0.3.0 models face is preferred when both faces exist', async () => {
  const { page, calls } = await wiredPlugin();
  assert.equal(calls.catalogRequests, 1, 'the models face serves the initial pull');
  assert.equal(calls.legacyCatalogRequests, 0, 'the 0.2.2 session face stays untouched');
  assert.equal(page().catalogStatus, 'ready');
});

test('catalog fork (ADR 0006): a session-only host (0.2.2) still loads through the legacy face', async () => {
  const { page, calls } = await wiredPlugin(undefined, { catalogSurface: 'session' });
  assert.equal(calls.legacyCatalogRequests, 1, 'the session face serves the initial pull');
  assert.equal(calls.catalogRequests, 0, 'no models face is offered, none is touched');
  assert.equal(page().catalogStatus, 'ready');
  const row = agentRow(page(), 'explorer');
  assert.equal(row.modelEntries.length, 6, 'the fallback pull yields the same catalog view');
});

test('issue 23: a hung catalog pull times out into a diagnosable error, and a late settle is ignored', async () => {
  let release;
  const hung = new Promise((resolve) => { release = resolve; });
  const { page } = await wiredPlugin(undefined, { catalogResponses: [hung], mockTimers: true });
  try {
    assert.equal(page().catalogStatus, 'loading', 'the pull is in flight');
    mock.timers.tick(30000); // the 10s face watchdog sees a pending pull and stays silent
    assert.equal(page().catalogStatus, 'error', 'the hung pull was diagnosed');
    assert.equal(page().catalogErrorReason, 'timeout');
    release({ ok: true, value: rawCatalog() });
    await settle();
    assert.equal(page().catalogStatus, 'error', 'the late settle is retired by the generation guard');
  } finally {
    mock.timers.reset();
  }
});

test('issue 23: an error-state dropdown explains itself and offers an in-place 重试', async () => {
  const { view, calls } = await mountSection(pageOf(T.defaultConfig(), zhDict, { status: 'error', reason: 'pull' }), zhDict);
  try {
    await openModelDropdown(view, 'explorer');
    const listbox = getByRole(view.container, 'listbox');
    assert.equal(listbox.textContent.includes(zhDict.catalogError), true, 'the upstream-failure copy is spelled out');
    await click(getByRole(view.container, 'button', { name: zhDict.catalogRetry }));
    assert.deepEqual(calls[0], ['retryCatalog'], 'the button routes to actions.retryCatalog');
    // A loading (not error) catalog explains itself but offers no retry.
    const other = await mountSection(pageOf(T.defaultConfig(), zhDict, { status: 'loading' }), zhDict);
    try {
      await openModelDropdown(other.view, 'explorer');
      assert.equal(getAllByRole(other.view.container, 'button', { name: zhDict.catalogRetry }).length, 0, 'loading offers no retry');
    } finally {
      await other.view.unmount();
    }
  } finally {
    await view.unmount();
  }
});

test('issue 23: actions.retryCatalog re-pulls the catalog and a good response heals the page', async () => {
  const { actions, page, calls, refreshCatalogWith } = await wiredPlugin(undefined, { catalogResponses: [{ __fail: true }] });
  assert.equal(page().catalogStatus, 'error');
  actions.retryCatalog();
  await settle();
  assert.equal(calls.catalogRequests, 2, 'the manual retry hit the same faces');
  assert.equal(page().catalogStatus, 'error', 'still honest about the failing upstream');
  await refreshCatalogWith(rawCatalog());
  assert.equal(page().catalogStatus, 'ready');
  assert.equal(agentRow(page(), 'explorer').modelEntries.length, 6);
});
