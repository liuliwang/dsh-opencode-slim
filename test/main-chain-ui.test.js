// Main-session fallback chain UI (ticket 03, ADR 0013): the top-level ordered
// route list, rendered as the leading card above the specialist cards since
// ticket 07 (ticket 03 had it last). A chain entry is always a concrete
// route — its dropdown list drops the 「跟随主会话」 option — the per-entry
// two-stage effort lock matches the specialist chains, there is no group lock
// (the master switch only greys the panel), and the list is scheme-independent
// because mainFallbacks lives at the config top level, not inside a scheme.
// Pure-function coverage rides T.applyAction/T.derivePageState; rendering
// coverage rides the same mount harness as fallback-settings-ui.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';
import { jsx } from 'react/jsx-runtime';

import { loadClientHalf, materialize } from './helpers/client-module.js';
import { fakeRequire } from './helpers/fake-require.js';
import { dom, mount, getByRole, getAllByRole, click } from './helpers/dom.js';

const clientHalf = loadClientHalf();
clientHalf.exposePageGlobals({ window: dom.window, document: dom.document });
const mod = materialize(clientHalf.registrations[0], fakeRequire);
const T = mod.__test;

const zhDict = T.dictionaries.zh;
const enDict = T.dictionaries.en;

const same = (a, b, message) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), message);

// ── fixtures (shared shape with fallback-settings-ui.test.js) ───────────────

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
    failures: [],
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
    mainChainEmptyEntry: dict.mainChainEmptyEntry,
  };
}

function pageOf(config, dict = zhDict, catalog) {
  return T.derivePageState(config, makeCopy(dict), catalog);
}

const readyCatalog = () => ({ status: 'ready', value: T.normalizeCatalogView(rawCatalog()) });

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
    addMainFallback: () => calls.push(['addMainFallback']),
    removeMainFallback: (index) => calls.push(['removeMainFallback', index]),
    selectMainFallbackModel: (index, model) => calls.push(['selectMainFallbackModel', index, model]),
    selectMainFallbackEffort: (index, effort) => calls.push(['selectMainFallbackEffort', index, effort]),
  };
  const view = await mount(
    jsx(T.DelegationSection, { t: makeT(dict), usePage: () => page, actions: recording }),
  );
  return { view, calls };
}

// The chain card carries its own -mainchain class (since ticket 07 it is a
// -card, so the agent fallback panels' -fbpanel selector no longer reaches it).
function mainPanel(view) {
  return view.container.querySelector('[class*="-mainchain"]');
}

function mainAdd(view) {
  return mainPanel(view).querySelector('[class*="-fbadd"]');
}

async function openMainModelDropdown(view, entryNo) {
  const trigger = getAllByRole(mainPanel(view), 'button', { name: zhDict.fallbackModelColumn })[entryNo - 1];
  await click(trigger);
  return getByRole(view.container, 'listbox');
}

// ── pure-function layer: the action surface ─────────────────────────────────

test('addMainFallback seeds a placeholder entry; the entry effort stays locked until a model lands', () => {
  let config = T.defaultConfig();
  same(config.mainFallbacks, [], 'the factory config ships an empty chain');
  const next = T.applyAction(config, { type: 'addMainFallback' });
  same(next.mainFallbacks, [{ provider: '', model: '', effort: 'default' }]);

  const page = pageOf(next, zhDict, readyCatalog());
  const entry = page.mainChain.entries[0];
  assert.equal(entry.index, 0);
  assert.equal(entry.modelKey, null);
  assert.equal(entry.modelLabel, zhDict.mainChainEmptyEntry, 'the placeholder shows 未选择');
  assert.equal(entry.effortLocked, true, 'two-stage lock: no model, no effort menu');
  assert.equal(entry.effortEntries, null);
  assert.equal(entry.effortLabel, zhDict.defaultEffort);
  // The route list has NO follow-main option: never an {key:'inherit'} option.
  assert.equal(entry.modelEntries.some((e) => e.kind === 'option' && e.key === 'inherit'), false, 'no 跟随主会话 option in the chain list');
  assert.equal(page.mainChain.full, false);
});

test('selectMainFallbackModel concretes the entry and unlocks its effort tiers', () => {
  let config = T.applyAction(T.defaultConfig(), { type: 'addMainFallback' });
  config = T.applyAction(config, { type: 'selectMainFallbackModel', index: 0, model: { provider: 'openai', model: 'gpt-6' } });
  same(config.mainFallbacks, [{ provider: 'openai', model: 'gpt-6', effort: 'default' }], 'the effort default survives the model pick');

  const page = pageOf(config, zhDict, readyCatalog());
  const entry = page.mainChain.entries[0];
  assert.equal(entry.modelKey, 'openai/gpt-6');
  assert.equal(entry.modelLabel, 'GPT-6');
  assert.equal(entry.effortLocked, false);
  same(entry.effortEntries.map((e) => e.value), ['default', 'high', 'mid'], '默认 plus the entry model tiers');
  assert.equal(entry.effortLabel, zhDict.defaultEffort);
});

test('selectMainFallbackEffort writes the tier only on a concrete entry', () => {
  let config = T.applyAction(T.defaultConfig(), { type: 'addMainFallback' });
  assert.equal(T.applyAction(config, { type: 'selectMainFallbackEffort', index: 0, effort: 'high' }), null, 'the placeholder refuses an effort write');
  config = T.applyAction(config, { type: 'selectMainFallbackModel', index: 0, model: { provider: 'openai', model: 'gpt-6' } });
  config = T.applyAction(config, { type: 'selectMainFallbackEffort', index: 0, effort: 'high' });
  same(config.mainFallbacks, [{ provider: 'openai', model: 'gpt-6', effort: 'high' }]);
  const page = pageOf(config, zhDict, readyCatalog());
  assert.equal(page.mainChain.entries[0].effortLabel, 'High');
});

test('removeMainFallback deletes in place; out-of-range indexes are rejected', () => {
  let config = T.defaultConfig();
  config = T.applyAction(config, { type: 'addMainFallback' });
  config = T.applyAction(config, { type: 'addMainFallback' });
  config = T.applyAction(config, { type: 'selectMainFallbackModel', index: 1, model: { provider: 'anthropic', model: 'claude' } });
  assert.equal(T.applyAction(config, { type: 'removeMainFallback', index: 5 }), null, 'out of range');
  assert.equal(T.applyAction(config, { type: 'removeMainFallback', index: -1 }), null);
  const cut = T.applyAction(config, { type: 'removeMainFallback', index: 0 });
  same(cut.mainFallbacks, [{ provider: 'anthropic', model: 'claude', effort: 'default' }], 'the concrete entry shifts up');
});

test('the chain caps at three entries; the full page exposes it', () => {
  let config = T.defaultConfig();
  for (let i = 0; i < 3; i++) config = T.applyAction(config, { type: 'addMainFallback' });
  assert.equal(T.applyAction(config, { type: 'addMainFallback' }), null, 'the cap refuses a fourth entry');
  const page = pageOf(config, zhDict, readyCatalog());
  assert.equal(page.mainChain.full, true);
  assert.equal(page.mainChain.entries.length, 3);
});

test('the chain is scheme-independent: createScheme copies nothing, switching schemes preserves the chain', () => {
  let config = T.defaultConfig();
  config = T.applyAction(config, { type: 'addMainFallback' });
  config = T.applyAction(config, { type: 'selectMainFallbackModel', index: 0, model: { provider: 'openai', model: 'gpt-6' } });
  const created = T.applyAction(config, { type: 'createScheme', name: 'Work' });
  const work = created.schemes.find((s) => s.id !== T.FACTORY_SCHEME_ID);
  assert.equal('mainFallbacks' in work, false, 'a new scheme carries no chain field');
  const switched = T.applyAction(created, { type: 'selectScheme', id: work.id });
  same(switched.mainFallbacks, [{ provider: 'openai', model: 'gpt-6', effort: 'default' }], 'the chain survives the scheme switch');
  const back = T.applyAction(switched, { type: 'selectScheme', id: T.FACTORY_SCHEME_ID });
  same(back.mainFallbacks, [{ provider: 'openai', model: 'gpt-6', effort: 'default' }]);
});

test('the master switch is reflected on the view, not stored per chain', () => {
  let config = T.applyAction(T.defaultConfig(), { type: 'toggleMaster', value: false });
  config = T.applyAction(config, { type: 'addMainFallback' });
  const page = pageOf(config, zhDict, readyCatalog());
  assert.equal(page.mainChain.enabled, false);
  assert.equal(page.masterEnabled, false);
});

// ── rendering layer ──────────────────────────────────────────────────────────

test('the chain card leads the card area with caption, guide and add control (ticket 07)', async () => {
  const page = pageOf(T.defaultConfig(), zhDict, readyCatalog());
  const { view, calls } = await mountSection(page, zhDict);
  const panel = mainPanel(view);
  assert.equal(panel.className.includes('-card'), true, 'the chain renders as a full card');
  // 2026-12-27: the title is 主智能体 + code; the long guide rides a ? popover.
  assert.equal(panel.querySelector('[class*="-aname"]').textContent.includes(zhDict.mainAgentName), true);
  const helpBtn = getByRole(panel, 'button', { name: zhDict.mainChainHelpLabel });
  assert.equal(getAllByRole(panel, 'dialog').length, 0, 'the guide stays hidden until the ? is clicked');
  await click(helpBtn);
  const dialog = getByRole(panel, 'dialog');
  assert.equal(dialog.textContent, zhDict.mainChainGuide);
  await click(helpBtn);
  assert.equal(getAllByRole(panel, 'dialog').length, 0, 'the trigger toggles the popover closed');
  // 2026-12-27: the main agent shows its code like the specialist rows do,
  // and the chain block sits in the same grey -fbpanel shell.
  assert.equal(panel.querySelector('[class*="-acode"]').textContent, 'orchestrator');
  const shell = panel.querySelector('[class*="-fbpanel"]');
  assert.ok(shell, 'the chain block lives in the grey fbpanel shell');
  assert.equal(shell.textContent.includes(zhDict.fallbackChainColumn), true, 'the caption is inside the shell');
  const agentCard = [...view.container.querySelectorAll('[class*="-card"]')]
    .find((el) => !el.className.includes('-mainchain'));
  assert.ok(agentCard, 'a specialist card exists');
  assert.equal(
    (panel.compareDocumentPosition(agentCard) & 4) !== 0, // 4 = Node.DOCUMENT_POSITION_FOLLOWING
    true,
    'the chain card comes before every specialist card',
  );
  const add = mainAdd(view);
  assert.equal(add.textContent.trim(), zhDict.fallbackAdd);
  assert.equal(panel.textContent.includes(zhDict.fallbackChainColumn), true, 'the chain caption labels the rows');
  assert.equal(add.disabled, false, 'an empty chain is legal today, so the add stays open');
  await click(add);
  assert.deepEqual(calls, [['addMainFallback']], 'the add drives its own action');
  await view.unmount();
});

test('an entry renders two dropdowns and a × remove; the model list has no 跟随主会话 option', async () => {
  let config = T.defaultConfig();
  config = T.applyAction(config, { type: 'addMainFallback' });
  config = T.applyAction(config, { type: 'selectMainFallbackModel', index: 0, model: { provider: 'openai', model: 'gpt-6' } });
  const page = pageOf(config, zhDict, readyCatalog());
  const { view } = await mountSection(page, zhDict);
  const panel = mainPanel(view);
  assert.equal(getAllByRole(panel, 'button', { name: zhDict.fallbackModelColumn }).length, 1);
  assert.equal(getAllByRole(panel, 'button', { name: zhDict.fallbackEffortColumn }).length, 1);
  const remove = panel.querySelectorAll('[class*="-fbremove"]')[0];
  assert.equal(remove.getAttribute('aria-label'), zhDict.mainChainCaption + ' · ' + zhDict.fallbackRemove + ' 1');

  const listbox = await openMainModelDropdown(view, 1);
  const options = [...listbox.querySelectorAll('[role="option"]')].map((el) => el.textContent);
  assert.equal(options.some((text) => text.includes(zhDict.followMain)), false, 'a chain entry is always a concrete route');
  assert.equal(options.some((text) => text.includes('GPT-6')), true);
  await click(listbox.querySelector('[role="option"]'));
  await view.unmount();
});

test('the master switch off greys the panel and explains itself; the add stays closed', async () => {
  let config = T.defaultConfig();
  config = T.applyAction(config, { type: 'addMainFallback' });
  config = T.applyAction(config, { type: 'toggleMaster', value: false });
  const page = pageOf(config, zhDict, readyCatalog());
  const { view, calls } = await mountSection(page, zhDict);
  const panel = mainPanel(view);
  assert.equal(panel.className.includes('is-locked'), true);
  assert.equal(panel.textContent.includes(zhDict.mainChainLockedNote), true);
  const add = mainAdd(view);
  assert.equal(add.disabled, true);
  await click(add);
  assert.deepEqual(calls, [], 'locked controls write nothing');
  const remove = panel.querySelectorAll('[class*="-fbremove"]')[0];
  assert.equal(remove.disabled, true, 'remove is locked too');
  await view.unmount();
});

test('a full chain disables the add and shows the cap note; remove drives its action', async () => {
  let config = T.defaultConfig();
  for (let i = 0; i < 3; i++) config = T.applyAction(config, { type: 'addMainFallback' });
  config = T.applyAction(config, { type: 'selectMainFallbackModel', index: 2, model: { provider: 'anthropic', model: 'claude' } });
  const page = pageOf(config, zhDict, readyCatalog());
  const { view, calls } = await mountSection(page, zhDict);
  const add = mainAdd(view);
  assert.equal(add.disabled, true);
  assert.equal(mainPanel(view).textContent.includes(zhDict.fallbackCapNote), true);
  const remove = mainPanel(view).querySelectorAll('[class*="-fbremove"]')[0];
  await click(remove);
  assert.deepEqual(calls, [['removeMainFallback', 0]]);
  await view.unmount();
});

test('the en face localizes the panel', async () => {
  let config = T.defaultConfig();
  config = T.applyAction(config, { type: 'addMainFallback' });
  const page = pageOf(config, enDict, readyCatalog());
  assert.equal(page.mainChain.entries[0].modelLabel, enDict.mainChainEmptyEntry);
  const { view } = await mountSection(page, enDict);
  const panel = mainPanel(view);
  assert.equal(panel.querySelector('[class*="-aname"]').textContent.includes(enDict.mainAgentName), true);
  await click(getByRole(panel, 'button', { name: enDict.mainChainHelpLabel }));
  assert.equal(getByRole(panel, 'dialog').textContent, enDict.mainChainGuide);
  assert.equal(mainAdd(view).textContent.trim(), enDict.fallbackAdd);
  await view.unmount();
});

// ── ticket 05: the host-support probe locks the panel ───────────────────────

test('a host without the interception contract locks the chain panel with the honest note', async () => {
  // The snapshot normalizer passes the probe through; an absent key stays
  // true so an older payload degrades to supported instead of locking.
  same(T.normalizeServiceSnapshot({ connected: [], failures: [] }).chainSupported, true);
  same(T.normalizeServiceSnapshot({ connected: [], failures: [], chainSupported: false }).chainSupported, false);

  let config = T.defaultConfig();
  config = T.applyAction(config, { type: 'addMainFallback' });
  const services = { status: 'ready', value: { connected: [], failures: [], chainSupported: false } };
  const page = T.derivePageState(config, makeCopy(zhDict), readyCatalog(), services, null);
  assert.equal(page.mainChain.supported, false, 'the probe verdict reaches the page state');

  const { view } = await mountSection(page, zhDict);
  const panel = mainPanel(view);
  assert.ok(panel.className.includes('is-locked'), 'the panel renders locked');
  assert.ok(view.container.textContent.includes(zhDict.mainChainUnsupportedNote), 'the unsupported note prints');
  assert.equal(mainAdd(view).disabled, true, 'add stays disabled');
  assert.equal(panel.querySelector('[class*="-fbremove"]').disabled, true, 'remove stays disabled');
  await view.unmount();

  // A services store that is not ready keeps the panel usable: unknown ≠ broken.
  const unknownPage = T.derivePageState(config, makeCopy(zhDict), readyCatalog(), null, null);
  assert.equal(unknownPage.mainChain.supported, true, 'no services snapshot → supported stays true');
});
