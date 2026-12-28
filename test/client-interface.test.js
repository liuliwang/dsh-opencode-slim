// Interface harness tests (ticket 02, B layer): exercise client.js exactly the
// way the DSH module system does — classic-script evaluation capturing the
// factory, then factory invocation with the seed-module require.
//
// Coverage per ticket 02: 中英文标题与各行文案、总开关、单个启用开关、停用行
// 置灰且设置保留、带版本号写回。The `__test` convention (documented in
// client.js) exposes the pure layer, dictionaries and components; the loader
// ignores unknown keys.

import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { jsx } from 'react/jsx-runtime';

import { loadClientHalf, materialize } from './helpers/client-module.js';
import { fakeRequire } from './helpers/fake-require.js';
import { dom, mount, getByRole, getAllByRole, click, press, mouseDown } from './helpers/dom.js';

const PLUGIN_ID = 'dsh-opencode-slim';
const here = dirname(fileURLToPath(import.meta.url));

// Materialization IS production: the factory runs with the page realm active
// (it injects the claimed stylesheet there), so the realm is exposed first.
const clientHalf = loadClientHalf();
clientHalf.exposePageGlobals({ window: dom.window, document: dom.document });
const mod = materialize(clientHalf.registrations[0], fakeRequire);
const T = mod.__test;

const zhDict = T.dictionaries.zh;
const enDict = T.dictionaries.en;

// The client half evaluates in its own realm (vm classic script), so its
// arrays/objects carry a different Object.prototype than this module's
// literals and deepStrictEqual would reject them on structure alone. The
// contract is about the rendered/serialized values, so compare canonical
// JSON (configs carry no undefined values, so the round-trip is total).
const same = (a, b, message) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), message);

// ── test-side mirrors of the apply() wiring ─────────────────────────────────

/** Localized t() with {param} replacement, built from one dictionary. */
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

/** The display-copy bundle derivePageState expects (same shape apply() builds). */
function makeCopy(dict) {
  return {
    followMain: dict.followMain,
    follow: dict.follow,
    defaultEffort: dict.defaultEffort,
    allTools: dict.allTools,
    noneTools: dict.noneTools,
    notConnected: dict.notConnected,
    notConnectedError: dict.notConnectedError,
    noUsableTools: dict.noUsableTools,
    notConnectedGuide: dict.notConnectedGuide,
    notConnectedHostNote: dict.notConnectedHostNote,
    schemeDefault: dict.schemeNameDefault,
    selectedCount: (n) => dict.selectedCount.split('{n}').join(String(n)),
    agentName: (agent) => dict[`agent.${agent}.name`],
    agentDuty: (agent) => dict[`agent.${agent}.duty`],
  };
}

/** (config, dictionary, services?) → page state, via the shipped pure function. */
function pageOf(config, dict, services) {
  return T.derivePageState(config, makeCopy(dict), undefined, services);
}

/** A ready service snapshot: two usable services, one without query tools. */
function connectedServices() {
  return {
    status: 'ready',
    value: T.normalizeServiceSnapshot({ connected: [
      { id: 'github', tools: ['create_issue', 'search_code'] },
      { id: 'fetch', tools: ['fetch_url'] },
      { id: 'internal', tools: [] },
    ], failures: [] }),
  };
}

/** Mount DelegationSection with a plain snapshot provider and recording actions. */
async function mountSection(page, dict, actions) {
  const calls = [];
  const recording = actions ?? {
    toggleMaster: (value) => calls.push(['toggleMaster', value]),
    toggleSpecialist: (agent, value) => calls.push(['toggleSpecialist', agent, value]),
    selectDelegationStrategy: (id) => calls.push(['selectDelegationStrategy', id]),
  };
  const view = await mount(
    jsx(T.DelegationSection, { t: makeT(dict), usePage: () => page, actions: recording }),
  );
  return { view, calls };
}

// ── fakes for the apply()-level integration tests ───────────────────────────

/** Stand-in for the client ConfigFormController surface the module uses. */
function makeFakeForm(initialState) {
  let state = initialState;
  let revision = 0;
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
    setUnavailable() {
      state = { status: 'unavailable' };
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

/** Fake client context: locale + configForms + slots, recording everything. */
function makeFakeCtx(form, t) {
  const calls = { localeRegister: [], slotInject: [], slotRegister: [], events: {}, effects: [] };
  const ctx = {
    effect(fn, name) {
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
        return t;
      },
    },
    configForms: {
      get: () => form,
    },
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
  const face = () => calls.slotRegister[0].options.inject();
  return { ctx, calls, face };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

// ── loader contract ─────────────────────────────────────────────────────────

test('client.js evaluates as a classic script registering exactly one factory under the package id', () => {
  assert.equal(clientHalf.registrations.length, 1, 'exactly one __ModuleLoader__.load call');
  assert.equal(clientHalf.registrations[0].id, PLUGIN_ID);
  assert.equal(typeof clientHalf.registrations[0].factory, 'function');
});


test('materializing the factory yields the loader contract with its client services', () => {
  assert.equal(typeof mod.apply, 'function');
  same(mod.inject, ['slots', 'locale', 'configForms', 'remote', 'remote.session']);
});

test('materialization injects the claimed plugin stylesheet exactly once', () => {
  const selector = `style[data-plugin="${PLUGIN_ID}"]`;
  const tags = dom.document.querySelectorAll(selector);
  assert.equal(tags.length, 1, 'exactly one style tag claimed by the module system');
  assert.match(tags[0].dataset.pluginCss, new RegExp(`^${PLUGIN_ID}/`), 'data-plugin-css names the stylesheet');
  assert.ok(
    tags[0].textContent.includes('dsh-opencode-slim'),
    'stylesheet text is carried inside the tag so eviction drops the styles too',
  );
  // Remount path (eviction + HMR): the guard must not duplicate the tag.
  materialize(clientHalf.registrations[0], fakeRequire);
  assert.equal(dom.document.querySelectorAll(selector).length, 1);
});

test('stylesheet uses only theme variables and prefixed classes', () => {
  const css = T.clientCss;
  for (const line of css.split('\n')) {
    // Colors may only appear as var(--dsw-...) (possibly with a plain fallback).
    if (/[#][0-9a-fA-F]{3,8}\b/.test(line)) {
      assert.ok(line.includes('var(--dsw-'), `hex color outside a theme variable: ${line}`);
    }
    if (line.startsWith('@media') || line.startsWith('@keyframes')) {
      // At-rule segments (ticket 28 pulse) stay plugin-scoped: the wrapped
      // selector / animation name carries the plugin prefix.
      assert.ok(line.includes('dsh-opencode-slim-'), `at-rule must carry the plugin prefix: ${line}`);
    } else {
      assert.ok(line.startsWith('.dsh-opencode-slim-'), `selector must carry the plugin prefix: ${line}`);
    }
  }
  // Keyboard operability: visible focus ring for the switch and the buttons.
  assert.ok(css.includes('-switch:focus-visible'), 'switch needs a :focus-visible ring');
  assert.ok(css.includes('-btn:focus-visible'), 'buttons need a :focus-visible ring');
});

test('ticket 29: the danger button is a solid state-error fill with no hover recolor', () => {
  const css = T.clientCss;
  const rules = [...css.matchAll(/\.dsh-opencode-slim-btndanger\{[^}]*\}/g)].map((m) => m[0]);
  assert.ok(rules.length >= 1, 'the -btndanger rule exists');
  const effective = rules.at(-1); // later rules win at equal specificity
  assert.ok(
    effective.includes('background:var(--dsw-alias-state-error-primary'),
    'the solid fill rides the host error token',
  );
  assert.ok(
    effective.includes('color:var(--dsw-alias-label-primary-foreground'),
    'the label rides the inverted foreground token',
  );
  assert.ok(!css.includes('-btndanger:hover'), 'no danger-solid hover token exists — no hover recolor');
  assert.ok(!css.includes('-btndanger:focus-visible'), 'focus ring stays on the shared -btn rule');
});

test('harness self-check: mount the probe, find it by role and name, click, assert visible text', async () => {
  const Probe = T.Probe;
  assert.equal(typeof Probe, 'function', 'the factory must expose __test.Probe for the harness self-check');
  const view = await mount(jsx(Probe, {}));
  const button = getByRole(view.container, 'button', { name: 'probe:idle' });
  await click(button);
  assert.equal(view.container.textContent, 'probe:clicked');
  await view.unmount();
});

// ── dictionaries ────────────────────────────────────────────────────────────

test('dictionaries carry every rendered key, non-empty, in zh and en', () => {
  const keys = [
    'nav', 'title', 'intro',
    'schemeLabel', 'schemeDescription', 'schemeNameDefault', 'schemeNew', 'schemeRename', 'schemeDelete',
    'schemeCreateTitle', 'schemeRenameTitle', 'schemeDeleteTitle', 'schemeDeleteMessage',
    'schemeNamePlaceholder', 'schemeConfirm', 'schemeDeleteConfirm', 'schemeCancel',
    'schemeNameHintEmpty', 'schemeNameHintLong', 'schemeNameHintDuplicate', 'schemeMenuTrigger',
    'masterLabel', 'masterDescription', 'specialistsFirstLabel', 'specialistsFirstDescription',
    'specialistsFirstHelp', 'specialistsFirstHelpLabel',
    'strategyLabel', 'strategyDescription', 'strategyConservative', 'strategyBalanced', 'strategyAggressive', 'strategyMenuTrigger',
    'modelColumn', 'effortColumn', 'fallbackModelColumn', 'fallbackEffortColumn', 'toolsColumn',
    'followMain', 'follow', 'defaultEffort', 'allTools', 'noneTools', 'selectedCount',
    'notConnected', 'notConnectedError', 'noUsableTools', 'notConnectedGuide', 'notConnectedHostNote',
    'reloaded', 'loading', 'unavailable',
    'composerRowLabel', 'composerRowOff', 'composerRowCount',
    'visionShortNote', 'agentsSectionHead',
    ...T.AGENT_IDS.flatMap((agent) => [`agent.${agent}.name`, `agent.${agent}.duty`, `agent.${agent}.brief`]),
  ];
  for (const dict of [zhDict, enDict]) {
    for (const key of keys) {
      assert.equal(typeof dict[key], 'string', `${key} must be a string`);
      assert.ok(dict[key].length > 0, `${key} must be non-empty`);
    }
  }
});

test('zh copy matches the spec H 2026-12-12 wording verbatim', () => {
  assert.equal(zhDict.title, '智能体团队');
  assert.equal(zhDict.nav, '智能体团队');
  assert.equal(zhDict.intro, '给每个智能体指定模型，改完立即生效。');
  assert.equal(zhDict.schemeLabel, '智能体团队名称');
  assert.equal(zhDict.schemeDescription, '保存好的模型分配，可备多套随时切换。');
  assert.equal(zhDict.masterLabel, '启用智能体团队');
  assert.equal(zhDict.masterDescription, '关掉后全部停用，设置保留。至少启用一名专家才会生效。');
  assert.equal(zhDict.specialistsFirstLabel, '智能体团队优先');
  assert.equal(zhDict.specialistsFirstDescription, '默认只走智能体团队，隐藏 subagent、subagent_fork、workflow 三个子智能体工具。');
  assert.equal(zhDict.specialistsFirstHelpLabel, '智能体团队优先说明');
  assert.equal(
    zhDict.specialistsFirstHelp,
    '打开后只走智能体团队，`subagent_fork`、`workflow` 与通用 `subagent` 一并隐藏，委派只经五名专家。继承当前会话上下文或大规模并行扇出没有专用工具承载，需要时请先关闭本开关。关掉后恢复全部子智能体工具。',
  );
  assert.equal(zhDict.strategyLabel, '子智能体调用策略');
  assert.equal(zhDict.strategyDescription, '控制主智能体派活给智能体的积极程度。');
  assert.equal(zhDict.strategyConservative, '保守');
  assert.equal(zhDict.strategyBalanced, '标准');
  assert.equal(zhDict.strategyAggressive, '激进');
  assert.equal(zhDict.strategyMenuTrigger, '选择调用策略');
  assert.equal(zhDict.modelUnavailableHint, '该模型当前不可用，派任务时会改用备选或主会话模型');
  assert.equal(zhDict.reloaded, '设置已更新，已为你重新载入');
  assert.equal(zhDict.schemeNameDefault, '默认');
  assert.equal(zhDict.composerRowLabel, '智能体团队');
  assert.equal(zhDict.composerRowOff, '已停用');
  assert.equal(zhDict.composerRowCount, '已启用 {n}/{total} 名专家');
  assert.equal(zhDict.followMain, '跟随主会话');
  assert.equal(zhDict.follow, '跟随');
  assert.equal(zhDict.allTools, '全部');
  same(
    T.AGENT_IDS.map((agent) => [agent, zhDict[`agent.${agent}.name`], zhDict[`agent.${agent}.duty`]]),
    [
      ['explorer', '侦察', '读代码、读文档、查资料，把问题找出来。不改文件。'],
      ['oracle', '顾问', '拿主意：方案取舍、风险评审、疑难问题分析。不改文件。'],
      ['designer', '设计', '写界面和交互。可以改文件。'],
      ['fixer', '修复', '修问题、改代码。可以改文件。'],
      ['observer', '观察', '看图：截图、PDF、图表。不改文件。'],
    ],
    'names and duties must follow the spec C directory verbatim',
  );
  // Ticket 21: the one-line duty briefs shown on the card name row, verbatim
  // from the ticket; the full duty sentences stay in the dictionary.
  same(
    T.AGENT_IDS.map((agent) => [agent, zhDict[`agent.${agent}.brief`]]),
    [
      ['explorer', '读代码查资料'],
      ['oracle', '方案取舍、评风险'],
      ['designer', '写界面和交互'],
      ['fixer', '修问题、改代码'],
      ['observer', '看图：截图与图表'],
    ],
    'short duty briefs must follow the ticket 21 wording verbatim',
  );
  assert.equal(zhDict.visionShortNote, '当前模型不支持图片输入');
  assert.equal(zhDict.agentsSectionHead, '子智能体设置');
});

test('en copy: section title, specialist names, and key phrases', () => {
  assert.equal(enDict.title, 'Agent team');
  assert.equal(enDict.schemeNameDefault, 'Default');
  assert.equal(enDict.followMain, 'Follow main session');
  assert.equal(enDict.composerRowLabel, 'Agent team');
  assert.equal(enDict.composerRowOff, 'Off');
  assert.equal(enDict.composerRowCount, '{n}/{total} specialists on');
  assert.equal(enDict.strategyLabel, 'Delegation strategy');
  assert.equal(enDict.strategyBalanced, 'Balanced');
  assert.equal(enDict.strategyMenuTrigger, 'Choose a delegation strategy');
  same(
    T.AGENT_IDS.map((agent) => enDict[`agent.${agent}.name`]),
    ['Explorer', 'Oracle', 'Designer', 'Fixer', 'Observer'],
  );
  same(
    T.AGENT_IDS.map((agent) => enDict[`agent.${agent}.brief`]),
    ['Read code and docs', 'Decide calls, review risks', 'Build UI and flows', 'Fix bugs, change code', 'Read images: shots and charts'],
    'en short duty briefs are drafted to match the zh rhythm',
  );
  assert.equal(enDict.visionShortNote, 'The current model does not accept images');
  assert.equal(enDict.agentsSectionHead, 'Specialist settings');
});

// ── pure page derivation ────────────────────────────────────────────────────

test('derivePageState: defaults read as 跟随主会话 / 跟随 / 全部 with factory scheme 默认', () => {
  const page = pageOf(T.defaultConfig(), zhDict, connectedServices());
  assert.equal(page.status, 'ready');
  assert.equal(page.masterEnabled, true);
  assert.equal(page.schemeName, '默认');
  assert.equal(page.schemeIsFactory, true);
  assert.deepEqual(page.agents.map((agent) => agent.agent), T.AGENT_IDS);
  for (const agent of page.agents) {
    assert.equal(agent.enabled, true);
    assert.equal(agent.modelLabel, '跟随主会话');
    assert.equal(agent.effortLabel, '跟随');
    assert.equal(agent.externalLabel, '全部');
  }
  // Without the service snapshot the read-only rows cannot resolve their
  // allow list live (ticket 05): they fall back to 未连接, and the button
  // disables; the read-write rows stay fixed 全部 regardless. (same(): the
  // mirror realm's Array identity differs, so compare canonical JSON.)
  const offline = pageOf(T.defaultConfig(), zhDict);
  same(offline.agents.map((agent) => agent.externalLabel), [
    '未连接', '未连接', '全部', '全部', '未连接',
  ]);
  assert.equal(offline.agents[0].externalDisabled, true);
});

test('derivePageState: custom scheme shows its own name', () => {
  const config = T.normalizeConfig({ schemes: [{ id: 'cheap', name: '省钱' }], activeScheme: 'cheap' });
  const page = pageOf(config, zhDict);
  assert.equal(page.schemeName, '省钱');
  assert.equal(page.schemeIsFactory, false);
});

test('derivePageState: model refs render provider · model and the raw effort', () => {
  const config = T.normalizeConfig({
    schemes: [{ id: 'default', specialists: { oracle: { model: { provider: 'openai', model: 'gpt-6' }, effort: 'high' } } }],
  });
  const oracle = pageOf(config, zhDict).agents.find((agent) => agent.agent === 'oracle');
  assert.equal(oracle.modelLabel, 'openai · gpt-6');
  assert.equal(oracle.effortLabel, 'high');
});

test('derivePageState: external tool labels honor the read-only allow list only', () => {
  const config = T.normalizeConfig({
    schemes: [{
      id: 'default',
      specialists: {
        explorer: { externalTools: ['github'] },
        oracle: { externalTools: ['github', 'fetch'] },
        observer: { externalTools: [] },
        designer: { externalTools: ['github'] },
        fixer: { externalTools: [] },
      },
    }],
  });
  const labels = Object.fromEntries(pageOf(config, zhDict, connectedServices()).agents.map((agent) => [agent.agent, agent.externalLabel]));
  // Read-only agents honor their list; empty means 无; read-write agents always show 全部.
  assert.equal(labels.explorer, '已选 1 个');
  assert.equal(labels.oracle, '已选 2 个');
  assert.equal(labels.observer, '无');
  assert.equal(labels.designer, '全部', 'designer is read-write and ignores externalTools');
  assert.equal(labels.fixer, '全部', 'fixer is read-write and ignores externalTools');
  // Spec H: N is the stored list's length — stale names stay stored and count.
  const stale = T.normalizeConfig({
    schemes: [{ id: 'default', specialists: { explorer: { externalTools: ['github', 'ghost'] } } }],
  });
  const stalePage = pageOf(stale, zhDict, connectedServices());
  assert.equal(stalePage.agents[0].externalLabel, '已选 2 个');
});

test('derivePageState: disabled states and the {n} placeholder localize', () => {
  const disabled = T.applyAction(T.defaultConfig(), { type: 'toggleMaster', value: false });
  assert.equal(pageOf(disabled, zhDict).masterEnabled, false);
  const page = pageOf(T.defaultConfig(), enDict);
  assert.equal(page.agents[0].modelLabel, 'Follow main session');
  const config = T.normalizeConfig({
    schemes: [{ id: 'default', specialists: { observer: { externalTools: ['github', 'fetch', 'internal', 'ghost'] } } }],
  });
  // 'internal' and 'ghost' stay stored and count towards N (spec H: N is the
  // stored list's length, regardless of current connectivity; ticket 31: the
  // stale name also breaks the exact-set equality, keeping the count label).
  assert.equal(pageOf(config, enDict, connectedServices()).agents.at(-1).externalLabel, '4 selected');
  // Ticket 31: an explicit list equal to the usable set as a set reads 全部
  // (order does not matter; storage stays the list).
  const full = T.normalizeConfig({
    schemes: [{ id: 'default', specialists: { observer: { externalTools: ['internal', 'github', 'fetch'] } } }],
  });
  assert.equal(pageOf(full, enDict, connectedServices()).agents.at(-1).externalLabel, 'All');
});

// ── component rendering (zh) ────────────────────────────────────────────────

test('zh page renders every row of ticket 02 in order with live switches', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict, connectedServices()), zhDict);
  const text = view.container.textContent;

  assert.equal(getByRole(view.container, 'heading', { name: '智能体团队' }).textContent, '智能体团队');
  assert.ok(text.includes('给每个智能体指定模型，改完立即生效。'));
  assert.ok(text.includes(zhDict.schemeDescription));
  assert.ok(text.includes(zhDict.masterDescription), 'master row carries its description');
  assert.ok(!text.includes('备选模型：指派的模型启动前用不了时改用'), 'the footnote is gone (spec H 2026-12-12)');

  // Scheme row (ticket 03): dropdown trigger showing 默认 plus 新建/重命名/删除.
  // On the protected factory scheme the latter two are disabled (spec B).
  const trigger = getByRole(view.container, 'button', { name: zhDict.schemeLabel });
  assert.equal(trigger.getAttribute('aria-haspopup'), 'listbox', 'the dropdown announces its listbox popup');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.ok(trigger.textContent.includes('默认'));
  assert.equal(getByRole(view.container, 'button', { name: '新建' }).disabled, false, '新建 stays enabled');
  assert.equal(getByRole(view.container, 'button', { name: '重命名' }).disabled, true, 'the factory scheme cannot be renamed');
  assert.equal(getByRole(view.container, 'button', { name: '删除' }).disabled, true, 'the factory scheme cannot be deleted');
  // Button inventory (ticket 04 + 21 + 03): the page card contributes the
  // scheme dropdown trigger + 新建/重命名/删除; every agent card contributes a
  // model, an effort, an external-tools trigger, and the fallback chain
  // panel's add button (the read-write rows' tools trigger is disabled but
  // still a button; ticket 05 replaced the two fallback slots with one panel
  // whose entries are created on demand).
  // Switches carry role="switch" and are excluded by the filter.
  const schemeButtons = getAllByRole(view.container, 'button').filter((el) => el.getAttribute('role') !== 'switch');
  assert.deepEqual(
    schemeButtons.map((el) => el.getAttribute('aria-label') ?? el.textContent).map((s) => s.slice(0, 4)),
    ['智能体团', '新建', '重命名', '删除', '智能体团', '子智能体', '运行自检', // the second 智能体团 is the ticket 22 help trigger; 子智能体 is the strategy dropdown; 运行自检 is the ticket 04 doctor row
    '主智能体', '主智能体', '主智能体', // the read-only route triggers carry the card name so the specialist column triggers keep their exact-name queries; the third is the 2026-12-27 ? help trigger (mainChainHelpLabel)
    '添加备选', // ticket 07: the chain card leads the card area; ticket 08 feedback: the add reuses the specialist wording 添加备选
    ...['侦察', '顾问', '设计', '修复', '观察'].flatMap(() => ['模型', '推理强度', '外部工具', '添加备选']),
    ],
  );

  // Switches: master first, then 专家委派优先, then the five specialists in the
  // fixed directory order.
  assert.ok(text.includes(zhDict.specialistsFirstDescription), 'the specialists-first card carries its description');
  const switches = getAllByRole(view.container, 'switch');
  assert.deepEqual(
    switches.map((el) => el.getAttribute('aria-label')),
    [zhDict.masterLabel, zhDict.specialistsFirstLabel, '侦察', '顾问', '设计', '修复', '观察'],
  );
  for (const el of switches) {
    assert.equal(el.tagName, 'BUTTON', 'switches are native buttons so the keyboard operates them');
    assert.equal(el.getAttribute('aria-checked'), 'true');
    assert.equal(el.disabled, false);
  }

  // Row order in the text flow: 中文名 代号 then the one-line duty brief
  // (ticket 21 card name row).
  let cursor = -1;
  for (const [name, brief] of [
    ['侦察 explorer', '读代码查资料'],
    ['顾问 oracle', '方案取舍、评风险'],
    ['设计 designer', '写界面和交互'],
    ['修复 fixer', '修问题、改代码'],
    ['观察 observer', '看图：截图与图表'],
  ]) {
    const at = text.indexOf(name);
    assert.ok(at > cursor, `${name} must follow the directory order`);
    cursor = at;
    assert.ok(text.indexOf(brief, at) !== -1, `${name} carries its duty brief`);
  }

  // The display-only cells keep their captions and current values.
  assert.ok(text.includes('模型'), 'model column caption');
  assert.ok(text.includes('推理强度'), 'effort column caption');
  assert.ok(text.includes(zhDict.fallbackChainColumn), 'fallback chain panel caption (ticket 05)');
  assert.ok(!text.includes('备选强度'), 'the old fallback effort column caption is gone');
  assert.ok(text.includes('外部工具'), 'tools column caption');
  // Ticket 05: 5 agent model cells + 5 chain-lock notes (one per chain panel)
  // say 跟随主会话; ticket 08 feedback adds the two read-only route cells and
  // the conversation hint on the chain card (all pinned to 跟随主会话).
  assert.ok((text.match(/跟随主会话/g) ?? []).length === 13, 'every agent shows the inherited model');
  // 5 agent cells + 1 master-description mention (关掉后全部停用…).
  assert.ok((text.match(/全部/g) ?? []).length === 6, 'every agent shows the all-tools default');

  // The idle doctor live region (ticket 04) exists but renders nothing; the
  // reload notice would be the second status region.
  assert.equal(view.container.querySelectorAll('[role="status"]').length, 1, 'only the idle doctor live region on a fresh page');
  await view.unmount();
});

test('ticket 21: one page card carries the scheme/master/preference rows, then the specialist heading', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict, connectedServices()), zhDict);
  const root = view.container;

  // The page card holds all five settings rows; the scheme row keeps its
  // dropdown and the 新建/重命名/删除 buttons, rows 2-3 keep the master and
  // preference switches, row 4 keeps the delegation-strategy dropdown (ADR
  // 0005), row 5 keeps the doctor button (ticket 04). Row separators are CSS
  // (-prow + -prow).
  const pageCard = root.querySelector('[class*="-pagecard"]');
  assert.ok(pageCard, 'the page card exists');
  const prows = [...pageCard.querySelectorAll('[class*="-prow"]')];
  assert.equal(prows.length, 5, 'five rows: scheme, master, specialists-first, delegation strategy, doctor');
  assert.ok(prows[0].querySelector('[class*="-trigger"]'), 'the scheme dropdown sits in row 1');
  for (const name of ['新建', '重命名', '删除']) {
    assert.ok(prows[0].contains(getByRole(prows[0], 'button', { name })), `${name} sits in row 1`);
  }
  assert.equal(prows[1].querySelectorAll('[role="switch"]').length, 1, 'row 2: the master switch');
  assert.equal(prows[2].querySelectorAll('[role="switch"]').length, 1, 'row 3: the preference switch');
  assert.equal(prows[3].querySelectorAll('[role="switch"]').length, 0, 'row 4 has no switch');
  assert.ok(
    prows[3].contains(getByRole(prows[3], 'button', { name: zhDict.strategyLabel })),
    'row 4: the strategy dropdown trigger',
  );
  assert.equal(prows[4].querySelectorAll('[role="switch"]').length, 0, 'row 5 has no switch');
  assert.ok(
    prows[4].contains(getByRole(prows[4], 'button', { name: zhDict.doctorRun })),
    'row 5: the doctor run button',
  );
  const doctorResult = pageCard.querySelector('[class*="-doctor"]');
  assert.ok(doctorResult, 'the doctor result container exists');
  assert.ok(doctorResult.className.includes('is-empty'), 'an idle doctor result renders empty');
  assert.equal(doctorResult.children.length, 0, 'no verdict lines before the first run');

  // The specialist heading introduces the per-agent cards; the page card and
  // the agent cards stay separate (-pagecard is not matched by -card) and the
  // chain card (-mainchain, ticket 07) is filtered out.
  const heads = [...root.querySelectorAll('[class*="-sechead"]')];
  assert.equal(heads.length, 1, 'exactly one section heading');
  assert.equal(heads[0].textContent, zhDict.agentsSectionHead);
  const cards = [...root.querySelectorAll('[class*="-card"]')]
    .filter((el) => !el.className.includes('-mainchain'));
  assert.equal(cards.length, 5, 'five specialist cards');
  await view.unmount();
});

test('ticket 21: every specialist card is a name row over a 3-cell grid and a fallback-chain panel', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict, connectedServices()), zhDict);
  const root = view.container;
  const cards = [...root.querySelectorAll('[class*="-card"]')]
    .filter((el) => !el.className.includes('-mainchain'));
  assert.equal(cards.length, 5);
  cards.forEach((card, i) => {
    const agent = T.AGENT_IDS[i];
    // Name row: 中文名 + 代号 + one-line brief, and the 只读 badge on the
    // three read-only agents only.
    const arow = card.querySelector('[class*="-arow"]');
    assert.ok(arow, `${agent}: name row`);
    assert.ok(arow.textContent.includes(zhDict[`agent.${agent}.name`]), `${agent}: name`);
    assert.ok(arow.textContent.includes(agent), `${agent}: id code`);
    assert.ok(arow.textContent.includes(zhDict[`agent.${agent}.brief`]), `${agent}: duty brief`);
    const readOnly = T.READ_ONLY_AGENT_IDS.includes(agent);
    assert.equal(card.querySelectorAll('[class*="-chip"]').length, readOnly ? 1 : 0, `${agent}: badge presence`);
    if (readOnly) {
      assert.equal(card.querySelector('[class*="-chip"]').textContent, zhDict.readOnlyBadge);
    }
    // Grid: 模型 / 推理强度 / 外部工具 in that column order, one cell each.
    const grid = card.querySelector('[class*="-agrid"]');
    assert.ok(grid, `${agent}: grid`);
    const cells = [...grid.children];
    assert.equal(cells.length, 3, `${agent}: three grid cells`);
    assert.deepEqual(
      cells.map((cell) => cell.querySelector('[class*="-cellcaption"]').textContent),
      ['模型', '推理强度', '外部工具'],
    );
    // Fallback chain panel (ticket 05): one 备选模型链 panel below the grid.
    // On the fresh default (primary on 跟随主会话) it shows no entries, a
    // disabled add button, and the group-lock note.
    const panel = card.querySelector('[class*="-fbpanel"]');
    assert.ok(panel, `${agent}: fallback chain panel`);
    assert.equal(panel.querySelector('[class*="-cellcaption"]').textContent, zhDict.fallbackChainColumn);
    assert.equal(panel.querySelectorAll('button').length, 1, `${agent}: only the add button on a fresh chain`);
    assert.equal(panel.querySelector('[class*="-fbadd"]').disabled, true, `${agent}: add disabled while the primary follows`);
    assert.ok(panel.textContent.includes(zhDict.fallbackGroupLockNote), `${agent}: group-lock note`);
  });
  await view.unmount();
});

test('ticket 29: the duty line carries the full duty text as its native tooltip title', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict, connectedServices()), zhDict);
  const cards = [...view.container.querySelectorAll('[class*="-card"]')]
    .filter((el) => !el.className.includes('-mainchain'));
  assert.equal(cards.length, 5);
  cards.forEach((card, i) => {
    const agent = T.AGENT_IDS[i];
    const duty = card.querySelector('[class*="-aduty"]');
    assert.ok(duty, `${agent}: duty line`);
    assert.equal(
      duty.getAttribute('title'),
      zhDict[`agent.${agent}.duty`],
      `${agent}: title carries the full duty text (native tooltip)`,
    );
  });
  await view.unmount();
});

test('ticket 21: the two long vision warnings collapse to the short gray note; the positive one stays verbatim', async () => {
  // Render-layer rule: the derive level keeps emitting the full sentences
  // (model-effort.test.js asserts them); the card swaps the two soft
  // warnings for the one-liner and renders the standing note verbatim.
  const longPage = pageOf(T.defaultConfig(), zhDict, connectedServices());
  longPage.agents[4].visionNote = zhDict.observerVisionHint;
  const { view } = await mountSection(longPage, zhDict);
  let text = view.container.textContent;
  assert.ok(text.includes(zhDict.visionShortNote), 'the short note renders');
  assert.ok(!text.includes(zhDict.observerVisionHint), 'the long hint is not rendered verbatim');
  await view.unmount();

  const offPage = pageOf(T.defaultConfig(), zhDict, connectedServices());
  offPage.agents[4].visionNote = zhDict.followMainVisionOffHint;
  const off = await mountSection(offPage, zhDict);
  text = off.view.container.textContent;
  assert.ok(text.includes(zhDict.visionShortNote));
  assert.ok(!text.includes(zhDict.followMainVisionOffHint));
  await off.view.unmount();

  const okPage = pageOf(T.defaultConfig(), zhDict, connectedServices());
  okPage.agents[4].visionNote = zhDict.followMainVisionHint;
  const ok = await mountSection(okPage, zhDict);
  assert.ok(
    ok.view.container.textContent.includes(zhDict.followMainVisionHint),
    'the positive standing sentence stays verbatim',
  );
  await ok.view.unmount();
});

test('ticket 22: the preference help popover opens, closes on Esc / outside mousedown, and manages focus', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict, connectedServices()), zhDict);
  const trigger = getByRole(view.container, 'button', { name: zhDict.specialistsFirstHelpLabel });
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(trigger.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(getAllByRole(view.container, 'dialog').length, 0, 'no popover before it opens');

  await click(trigger);
  const popover = getByRole(view.container, 'dialog', { name: zhDict.specialistsFirstHelpLabel });
  assert.ok(popover.textContent.includes('subagent_fork'), 'the popover carries the fork tip');
  assert.ok(popover.textContent.includes('workflow'), 'and the workflow tip');
  assert.equal(popover.querySelector('code')?.textContent, 'subagent_fork', 'backticked tool names render as code');
  assert.equal(trigger.getAttribute('aria-expanded'), 'true');
  assert.equal(dom.document.activeElement, popover, 'focus moves into the dialog on open');

  await press(popover, 'Escape');
  assert.equal(getAllByRole(view.container, 'dialog').length, 0, 'Esc closes the popover');
  assert.equal(dom.document.activeElement, trigger, 'focus returns to the trigger');

  await click(trigger);
  assert.equal(getAllByRole(view.container, 'dialog').length, 1, 'it opens again');
  await mouseDown(getByRole(view.container, 'heading', { name: '智能体团队' }));
  assert.equal(getAllByRole(view.container, 'dialog').length, 0, 'an outside mousedown closes it');

  await click(trigger);
  await click(trigger); // toggling the trigger again closes it too
  assert.equal(getAllByRole(view.container, 'dialog').length, 0, 'the trigger toggles it closed');
  await view.unmount();
});

test('en page renders the same structure with English copy', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), enDict), enDict);
  const text = view.container.textContent;
  assert.equal(getByRole(view.container, 'heading', { name: 'Agent team' }).textContent, 'Agent team');
  assert.ok(text.includes('Explorer explorer'), 'row title shows name plus code');
  assert.ok(text.includes('Follow main session'));
  assert.equal(getByRole(view.container, 'button', { name: enDict.schemeLabel }).textContent.includes('Default'), true);
  assert.equal(getByRole(view.container, 'button', { name: 'Rename' }).disabled, true, 'rename is disabled on Default');
  assert.equal(getByRole(view.container, 'button', { name: 'Delete' }).disabled, true, 'delete is disabled on Default');
  assert.deepEqual(
    getAllByRole(view.container, 'switch').map((el) => el.getAttribute('aria-label')),
    [enDict.masterLabel, enDict.specialistsFirstLabel, 'Explorer', 'Oracle', 'Designer', 'Fixer', 'Observer'],
  );
  await view.unmount();
});

test('master off: every other control greys out but every setting stays visible', async () => {
  const config = T.applyAction(T.defaultConfig(), { type: 'toggleMaster', value: false });
  const { view } = await mountSection(pageOf(config, zhDict, connectedServices()), zhDict);
  const master = getByRole(view.container, 'switch', { name: zhDict.masterLabel });
  assert.equal(master.getAttribute('aria-checked'), 'false');

  const switches = getAllByRole(view.container, 'switch');
  assert.equal(switches.length, 7);
  for (const el of switches.slice(1)) {
    assert.equal(el.disabled, true, 'every dependent switch is disabled while the master is off');
    assert.equal(el.getAttribute('aria-checked'), 'true', 'each switch still reports its stored value');
  }
  const strategyTrigger = getByRole(view.container, 'button', { name: zhDict.strategyLabel });
  assert.equal(strategyTrigger.disabled, true, 'the strategy dropdown greys out while the master is off');
  // Greyed rows keep their content (设置保留): cells still show their values.
  const text = view.container.textContent;
  // Ticket 05: 5 model triggers + 5 chain-lock notes under the chain panels
  // (the panels replace the old 备选模型/备选强度 sub row), plus the master
  // description (关掉后全部停用); ticket 08 feedback adds the two read-only
  // route cells and the conversation hint; the footnote is gone.
  assert.ok((text.match(/跟随主会话/g) ?? []).length === 13);
  assert.ok((text.match(/全部/g) ?? []).length === 6);
  for (const el of switches.slice(1)) {
    assert.ok(el.closest('[class*="-muted"]') !== null, 'the row is visually muted');
  }
  await view.unmount();
});

test('single agent off: only that row mutes, its settings stay, others stay live', async () => {
  const config = T.applyAction(T.defaultConfig(), { type: 'toggleSpecialist', agent: 'explorer', value: false });
  const { view } = await mountSection(pageOf(config, zhDict), zhDict);
  const explorer = getByRole(view.container, 'switch', { name: '侦察' });
  const oracle = getByRole(view.container, 'switch', { name: '顾问' });
  assert.equal(explorer.getAttribute('aria-checked'), 'false');
  assert.equal(explorer.disabled, false, 'the specialist switch stays operable when just that agent is off');
  assert.ok(explorer.closest('[class*="-muted"]') !== null);
  assert.equal(oracle.getAttribute('aria-checked'), 'true');
  assert.equal(oracle.disabled, false);
  assert.ok(oracle.closest('[class*="-muted"]') === null);
  await view.unmount();
});

test('toggles forward the right action with the flipped value', async () => {
  const { view, calls } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  await click(getByRole(view.container, 'switch', { name: zhDict.masterLabel }));
  await click(getByRole(view.container, 'switch', { name: '侦察' }));
  await click(getByRole(view.container, 'switch', { name: '设计' }));
  assert.deepEqual(calls, [
    ['toggleMaster', false],
    ['toggleSpecialist', 'explorer', false],
    ['toggleSpecialist', 'designer', false],
  ]);
  await view.unmount();
});

test('delegation strategy dropdown forwards setDelegationStrategy and skips re-picking the tier (ADR 0005)', async () => {
  const { view, calls } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  const trigger = getByRole(view.container, 'button', { name: zhDict.strategyLabel });
  assert.equal(trigger.textContent.includes(zhDict.strategyBalanced), true, 'balanced is the factory tier');
  await click(trigger);
  const options = getAllByRole(view.container, 'option');
  assert.deepEqual(
    options.map((el) => el.textContent),
    [zhDict.strategyConservative, '✓' + zhDict.strategyBalanced, zhDict.strategyAggressive],
    'the three ADR 0005 tiers, in canonical order, current one checked',
  );
  await click(options[2]); // 激进
  assert.deepEqual(calls, [['selectDelegationStrategy', 'aggressive']]);
  assert.equal(getAllByRole(view.container, 'listbox').length, 0, 'the popup closes after choosing');
  await click(trigger);
  await click(getAllByRole(view.container, 'option')[1]); // 标准 = the current tier per the snapshot
  assert.deepEqual(calls, [['selectDelegationStrategy', 'aggressive']], 'no write for re-selecting the current tier');
  await view.unmount();
});

// ── ticket 04 (upstream-parity): the one-shot self-check row ────────────────

/** A page with the doctor store snapshot layered on (recompute folds it in). */
function doctorPage(doctor) {
  return { ...pageOf(T.defaultConfig(), zhDict, connectedServices()), doctor };
}

test('ticket 04: the doctor button is runnable while idle and records runDoctor', async () => {
  const calls = [];
  const { view } = await mountSection(doctorPage({ phase: 'idle' }), zhDict, {
    runDoctor: () => calls.push(['runDoctor']),
  });
  const button = getByRole(view.container, 'button', { name: zhDict.doctorRun });
  assert.equal(button.disabled, false, 'idle → runnable');
  await click(button);
  assert.deepEqual(calls, [['runDoctor']]);
  await view.unmount();
});

test('ticket 04: a running doctor disables the button and announces the phase', async () => {
  const { view } = await mountSection(doctorPage({ phase: 'running' }), zhDict, { runDoctor: () => {} });
  const button = getByRole(view.container, 'button', { name: zhDict.doctorRunning });
  assert.equal(button.disabled, true, 'one-shot: a running self-check cannot be re-armed');
  const result = view.container.querySelector('[class*="-doctor"]');
  assert.equal(result.children.length, 0, 'a running result block prints nothing yet');
  await view.unmount();
});

test('ticket 04: a finished doctor joins the host verdicts with the stored chains', async () => {
  const config = T.normalizeConfig({
    schemes: [{
      id: 'default',
      specialists: {
        explorer: { model: 'inherit', fallbacks: [{ provider: '', model: '' }] },
        oracle: { model: { provider: 'openai', model: 'gpt-5' } },
        designer: {
          model: { provider: 'gone', model: 'gpt-x' },
          fallbacks: [{ provider: 'gone', model: 'm1' }, { provider: 'openai', model: 'gpt-5' }],
        },
      },
    }],
  });
  const page = {
    ...pageOf(config, zhDict, connectedServices()),
    doctor: {
      phase: 'done',
      result: {
        spawnProvider: true,
        llmService: true,
        mcpFailures: 2,
        generatedAt: '2026-12-14T00:00:00.000Z',
        capture: { at: '2026-12-14T00:00:00.000Z', subagents: 'SubagentRuntime', llm: 'LlmRuntime' },
        wire: { at: '2026-12-14T00:00:00.000Z', liveAtCapture: 'live', liveNow: 'live', parentSurfaces: 1 },
        rootLive: { subagents: 'SubagentRuntime', llm: 'LlmRuntime' },
        fiber: { childState: 2, pluginState: 2, pluginInject: 'webServer' },
        specialists: [
          { code: 'explorer', enabled: true, primary: null, fallbacks: [{ ok: true }] },
          { code: 'oracle', enabled: true, primary: { ok: true }, fallbacks: [] },
          { code: 'designer', enabled: true, primary: { ok: false, reason: 'NO_ADAPTER: no adapter' }, fallbacks: [{ ok: false, reason: 'NO_ADAPTER' }, { ok: true }] },
          { code: 'fixer', enabled: true, primary: null, fallbacks: [] },
          { code: 'observer', enabled: false, primary: null, fallbacks: [] },
        ],
      },
    },
  };
  const { view } = await mountSection(page, zhDict, { runDoctor: () => {} });
  const text = view.container.textContent;
  // Faces, with the two broken services counted.
  assert.ok(text.includes(zhDict.doctorFaceSpawn), 'the subagent channel line prints');
  assert.ok(text.includes(zhDict.doctorFaceLlm), 'the model service line prints');
  assert.ok(text.includes('外部服务异常2 个'), 'the external-failure count prints');
  // Specialist lines: verdicts joined with the stored chains, so an
  // unconfigured slot reads as 跟随主会话 rather than a bare ok.
  assert.ok(text.includes('主指派：跟随主会话（委派时预检）'), 'an inherit primary reports follow');
  assert.ok(text.includes('主指派：可用'), 'a usable primary reports ok');
  assert.ok(text.includes('主指派：不可用（NO_ADAPTER: no adapter）'), 'a failed primary carries its reason');
  assert.ok(text.includes('备选 1：不可用（NO_ADAPTER）'), 'a failed fallback entry carries its reason');
  assert.ok(text.includes('备选 2：可用'), 'a usable fallback entry reports ok');
  assert.ok(text.includes('已停用'), 'a disabled expert skips the verdicts');
  // Both repair hints land (the fallback one wins: it is checked last).
  assert.ok(text.includes(zhDict.doctorHintModel), 'a failed primary points at the model dropdown');
  assert.ok(text.includes(zhDict.doctorHintChain), 'a failed fallback points at the chain panel');
  // Dots: faces ok/ok/bad + explorer muted, oracle ok, designer bad, fixer
  // muted, observer muted.
  assert.equal(view.container.querySelectorAll('[class*="-dot is-bad"]').length, 2);
  assert.equal(view.container.querySelectorAll('[class*="-dot is-muted"]').length, 3);
  assert.equal(view.container.querySelectorAll('[class*="-dot"]').length, 8);
  // The issue-25 probe string collapses into a native <details> that stays
  // closed by default — the panel reads dots-first, diagnostics on demand.
  const probe = view.container.querySelector('[class*="-doctorprobe"]');
  assert.ok(probe, 'the probe disclosure exists when capture data is present');
  assert.equal(probe.tagName, 'DETAILS', 'the probe is a native details disclosure');
  assert.equal(probe.hasAttribute('open'), false, 'the probe stays closed by default');
  assert.ok(probe.querySelector('summary').textContent.includes(zhDict.doctorProbeLabel), 'the summary shows the 诊断详情 label');
  assert.ok(probe.textContent.includes('SubagentRuntime'), 'the expanded content keeps the probe facts');
  await view.unmount();
});

// ── ticket 02: the main-session fallback chain record line ──────────────────

function mainChainPage(mainChain) {
  const page = doctorPage({ phase: 'done', result: faceResult(true, true) });
  page.doctor.result.mainChain = mainChain;
  return page;
}

test('ticket 02: the doctor prints the main-chain record line (empty, then a reroute)', async () => {
  // No mainChain at all: hosts predating the chain keep the old line set.
  // (The description mentions the chain too, so assert on the line's name
  // span, not the whole container text.)
  const chainLine = (container) => [...container.querySelectorAll('[class*="-doctorname"]')]
    .find((el) => el.textContent === zhDict.doctorChainName);
  const { view: absent } = await mountSection(doctorPage({ phase: 'done', result: faceResult(true, true) }), zhDict, { runDoctor: () => {} });
  assert.equal(chainLine(absent.container), undefined, 'no chain field → no line');
  await absent.unmount();

  // Wired but untouched: the availability line grades entries (none here),
  // and the record line shows 未接管 with its own muted dot.
  const { view: empty } = await mountSection(mainChainPage({ persistent: false, entries: [], last: null }), zhDict, { runDoctor: () => {} });
  let text = empty.container.textContent;
  assert.ok(text.includes(zhDict.doctorChainName), 'the chain line prints');
  assert.ok(text.includes(zhDict.doctorChainEmpty), 'an empty entry list reads as 未配置条目');
  assert.ok(text.includes(zhDict.doctorChainRecordName), 'the record line prints beside the availability line');
  assert.ok(text.includes(zhDict.doctorChainNone), 'an empty record reads as not-yet-rerouted');
  await empty.unmount();

  // A reroute record renders from → to with the failure code.
  const record = {
    at: '2026-12-27T08:00:00.000Z',
    from: { provider: 'deepseek', model: 'deepseek-chat', effort: 'default' },
    to: { provider: 'anthropic', model: 'claude', effort: 'high' },
    code: 'PROVIDER_ERROR',
    message: 'boom',
  };
  const { view: filled } = await mountSection(mainChainPage({ persistent: true, entries: [{ ok: true }], last: record }), zhDict, { runDoctor: () => {} });
  text = filled.container.textContent;
  assert.ok(
    text.includes('上次接管 deepseek/deepseek-chat → anthropic/claude（PROVIDER_ERROR）'),
    'the reroute line carries from → to and the failure code',
  );
  await filled.unmount();
});

test('ticket 02: the main-chain line localizes (en)', async () => {
  const page = doctorPage({ phase: 'done', result: faceResult(true, true) });
  page.doctor.result.mainChain = {
    persistent: false,
    entries: [],
    last: null,
  };
  const enPage = { ...pageOf(T.defaultConfig(), enDict, connectedServices()), doctor: page.doctor };
  const { view } = await mountSection(enPage, enDict, { runDoctor: () => {} });
  const text = view.container.textContent;
  assert.ok(text.includes(enDict.doctorChainName), 'the en chain line prints');
  assert.ok(text.includes(enDict.doctorChainNone), 'the en empty read prints');
  await view.unmount();
});

test('ticket 04: the chain availability line grades entries with dot states', async () => {
  // One broken, one fine, one unset: the line shows all three verdicts and
  // the dot goes red because at least one entry failed.
  const entries = [
    { ok: false, reason: 'llm 服务缺失' },
    { ok: true },
    { ok: true, unset: true },
  ];
  const { view } = await mountSection(mainChainPage({ persistent: true, entries, last: null }), zhDict, { runDoctor: () => {} });
  const text = view.container.textContent;
  assert.ok(text.includes(zhDict.doctorBad + '（llm 服务缺失）'), 'a failed verdict names its reason');
  assert.ok(text.includes(zhDict.doctorOk), 'a passing verdict shows 通过');
  assert.ok(text.includes(zhDict.doctorChainUnset), 'an unset entry reads as not configured');
  const chainLine = [...view.container.querySelectorAll('[class*="-doctorline"]')]
    .find((el) => el.textContent.includes(zhDict.doctorChainName));
  assert.ok(chainLine.querySelector('[class*="is-bad"]'), 'a failed entry turns the chain dot bad');
  await view.unmount();

  // All-unset entries stay muted: nothing configured is not a failure.
  const muted = await mountSection(mainChainPage({ persistent: true, entries: [{ ok: true, unset: true }], last: null }), zhDict, { runDoctor: () => {} });
  const mutedLine = [...muted.view.container.querySelectorAll('[class*="-doctorline"]')]
    .find((el) => el.textContent.includes(zhDict.doctorChainName));
  assert.ok(mutedLine.querySelector('[class*="is-muted"]'), 'an all-unset chain keeps the dot muted');
  await muted.view.unmount();
});

test('ticket 04: a face-unavailable error renders the honest copy and a retryable button', async () => {
  const { view } = await mountSection(doctorPage({ phase: 'error', reason: 'face' }), zhDict, { runDoctor: () => {} });
  assert.ok(view.container.textContent.includes(zhDict.doctorFaceError));
  const button = getByRole(view.container, 'button', { name: zhDict.doctorRerun });
  assert.equal(button.disabled, false, 'an error state can be retried');
  await view.unmount();
});

test('ticket 04: an rpc error carries the failure message', async () => {
  const { view } = await mountSection(
    doctorPage({ phase: 'error', reason: 'rpc', message: 'timed out' }),
    zhDict,
    { runDoctor: () => {} },
  );
  assert.ok(view.container.textContent.includes('自检没有完成：timed out'));
  await view.unmount();
});

test('ticket 04: the doctor row localizes (en)', async () => {
  const page = {
    ...pageOf(T.defaultConfig(), enDict),
    doctor: {
      phase: 'done',
      result: {
        spawnProvider: true,
        llmService: false,
        mcpFailures: 0,
        generatedAt: '2026-12-14T00:00:00.000Z',
        specialists: [
          { code: 'explorer', enabled: true, primary: null, fallbacks: [] },
          { code: 'oracle', enabled: true, primary: null, fallbacks: [] },
          { code: 'designer', enabled: true, primary: null, fallbacks: [] },
          { code: 'fixer', enabled: true, primary: null, fallbacks: [] },
          { code: 'observer', enabled: false, primary: null, fallbacks: [] },
        ],
      },
    },
  };
  const { view } = await mountSection(page, enDict, { runDoctor: () => {} });
  const text = view.container.textContent;
  assert.ok(text.includes(enDict.doctorLabel), 'the row label localizes');
  assert.ok(text.includes(enDict.doctorHintLlm), 'the broken llm face carries its hint');
  assert.ok(text.includes('Primary: follows the main session (preflighted at delegation time)'), 'the follow note localizes');
  assert.ok(text.includes('Off'), 'a disabled expert localizes');
  await view.unmount();
});

// ── ticket 28 (spec 2026-12-15 增量决策 4): state-word color + running pulse ─

/** A done result carrying the two faces only (no specialist verdicts). */
function faceResult(spawn, llm) {
  return {
    phase: 'done',
    result: {
      spawnProvider: spawn,
      llmService: llm,
      mcpFailures: 0,
      generatedAt: '2026-12-14T00:00:00.000Z',
      specialists: [],
    },
  };
}

test('ticket 28: face verdict words carry -docstate is-ok/is-bad on the same tokens as their dot', async () => {
  const { view } = await mountSection(doctorPage(faceResult(true, false)), zhDict, { runDoctor: () => {} });
  const okWords = view.container.querySelectorAll('[class*="-docstate is-ok"]');
  const badWords = view.container.querySelectorAll('[class*="-docstate is-bad"]');
  assert.equal(okWords.length, 1, 'the healthy face prints exactly one 正常 state word');
  assert.equal(badWords.length, 1, 'the broken face prints exactly one 不可用 state word');
  assert.equal(okWords[0].textContent, zhDict.doctorOk);
  assert.equal(badWords[0].textContent, zhDict.doctorBad);
  // Same color without asserting values: the word rules reuse the exact var()
  // expressions the dot rules use, so both resolve to one theme color.
  const css = T.clientCss;
  assert.ok(
    css.includes('-docstate.is-ok{color:var(--dsw-alias-state-success-primary,#22c55e)}'),
    'is-ok rides the success token the dot base uses',
  );
  assert.ok(
    css.includes('-docstate.is-bad{color:var(--dsw-alias-state-danger,#e5484d)}')
      && css.includes('-dot.is-bad{background:var(--dsw-alias-state-danger,#e5484d)}'),
    'is-bad and the dot override share one danger token',
  );
  await view.unmount();
});

test('ticket 28: the running button appends a decorative three-dot pulse', async () => {
  const { view } = await mountSection(doctorPage({ phase: 'running' }), zhDict, { runDoctor: () => {} });
  const button = getByRole(view.container, 'button', { name: zhDict.doctorRunning });
  const pulse = button.querySelector('[class*="-dotrun"]');
  assert.ok(pulse, 'the pulse element rides the running button');
  assert.equal(pulse.getAttribute('aria-hidden'), 'true', 'the pulse stays decorative');
  assert.equal(pulse.querySelectorAll('i').length, 3, 'exactly three dots');
  await view.unmount();
});

test('ticket 28: idle and error buttons stay text-only', async () => {
  for (const page of [doctorPage({ phase: 'idle' }), doctorPage({ phase: 'error', reason: 'face' })]) {
    const { view } = await mountSection(page, zhDict, { runDoctor: () => {} });
    assert.equal(view.container.querySelector('[class*="-dotrun"]'), null, 'no pulse outside the running phase');
    await view.unmount();
  }
});

test('ticket 28: the pulse stops under reduced motion and the result block keeps its 4px rhythm', () => {
  const css = T.clientCss;
  const mediaAt = css.indexOf('@media (prefers-reduced-motion: reduce)');
  assert.notEqual(mediaAt, -1, 'the reduced-motion block exists');
  const media = css.slice(mediaAt);
  assert.ok(media.includes('-dotrun'), 'the reduced-motion rule targets the pulse dots');
  assert.ok(media.includes('animation:none'), 'the reduced-motion rule stops the animation');
  assert.ok(media.includes('opacity:1'), 'the reduced-motion rule pins the dots visible');
  assert.ok(/-dotrun i\{[^}]*animation:dsh-opencode-slim-dotpulse 1\.2s/.test(css), 'the pulse loops on 1.2s');
  assert.ok(
    css.includes('-dotrun i:nth-child(2){animation-delay:0.2s}')
      && css.includes('-dotrun i:nth-child(3){animation-delay:0.4s}'),
    'the three dots stagger by 0.2s',
  );
  // Row rhythm: the container gap is the only spacing source, and the hint
  // indents by dot (8px) + gap (6px) so its text aligns with the verdict text.
  assert.ok(/-doctor\{[^}]*gap:4px/.test(css), 'the result block keeps its 4px gap');
  assert.ok(css.includes('-doctorline{margin:0}'), 'verdict lines zero their margins');
  assert.ok(css.includes('-doctorhint{margin:0;padding-left:14px}'), 'hints indent to the dot center');
});

test('reload notice renders as a polite status region when set', async () => {
  const page = { ...pageOf(T.defaultConfig(), zhDict), reloadNotice: true };
  const { view } = await mountSection(page, zhDict);
  const notice = view.container.querySelectorAll('[role="status"]');
  // Two live regions: the reload notice and the (idle, empty) doctor result
  // container (ticket 04). The notice is the one carrying the reload text.
  assert.equal(notice.length, 2);
  assert.equal(notice[0].getAttribute('aria-live'), 'polite');
  assert.equal(notice[0].textContent, '设置已更新，已为你重新载入');
  assert.equal(notice[1].getAttribute('aria-live'), 'polite');
  assert.equal(notice[1].children.length, 0, 'the doctor container stays empty');
  await view.unmount();
});

test('loading and unavailable states render the status copy', async () => {
  for (const [status, expected] of [['loading', '正在加载设置…'], ['unavailable', '设置暂时不可用。']]) {
    const { view } = await mountSection({ status }, zhDict);
    assert.equal(view.container.textContent, `智能体团队${expected}`);
    assert.equal(getAllByRole(view.container, 'switch').length, 0, 'no controls before the form is ready');
    await view.unmount();
  }
});

// ── apply(): wiring the form to the page store and the slot ────────────────

const zhT = makeT(zhDict);

test('apply registers dictionaries, injects the section slot with order 12', async () => {
  const form = makeFakeForm({ status: 'loading' });
  const { ctx, calls } = makeFakeCtx(form, zhT);
  const disposer = mod.apply(ctx);

  same(calls.localeRegister, [['opencode-slim', { zh: zhDict, en: enDict }]]);
  assert.deepEqual(calls.slotInject, ['settings.section', 'conversation.input.model.options']);
  assert.equal(calls.slotRegister.length, 2);
  const { options, component } = calls.slotRegister[0];
  assert.equal(typeof component, 'function');
  assert.notEqual(component, T.DelegationSection, 'registered entry is the boundary wrapper');
  assert.equal(options.name, 'settings.section');
  assert.equal(options.id, 'opencode-slim', 'the section id is the settings namespace');
  assert.equal(options.locale, 'opencode-slim');
  assert.equal(options.order, 12, 'between 模型 (10) and 内置插件 (15)');
  assert.equal(options.label(), zhDict.nav);
  const face = () => calls.slotRegister[0].options.inject();
  const composed = face();
  assert.equal(composed.t('title'), zhDict.title);
  // The wrapper passes outlet props through to DelegationSection: mounting it
  // with the composed face renders the section body (loading branch here).
  const wrapped = await mount(
    jsx(component, {
      t: composed.t,
      usePage: () => composed.hooks.page.getSnapshot(),
      actions: composed.actions,
    }),
  );
  assert.match(wrapped.container.textContent, new RegExp(zhDict.title));
  await wrapped.unmount();
  disposer();
});

test('apply injects the composer row into the model menu slot (order 20)', async () => {
  const form = makeFakeForm({ status: 'loading' });
  const { ctx, calls } = makeFakeCtx(form, zhT);
  const disposer = mod.apply(ctx);

  const composer = calls.slotRegister[1];
  assert.ok(composer, 'a second slot entry is registered');
  assert.equal(composer.options.name, 'conversation.input.model.options');
  assert.equal(composer.options.id, 'opencode-slim');
  assert.equal(composer.options.locale, 'opencode-slim');
  assert.equal(composer.options.order, 20, 'after the Team 模式 entry, which registers no order');
  assert.equal(composer.options.label(), zhDict.composerRowLabel);
  assert.equal(composer.component, T.ComposerDelegationRow, 'the row component mounts directly');

  // The composer face carries the same t / page store / actions as the section
  // face, so the row mirrors live settings state.
  const composerFace = () => calls.slotRegister[1].options.inject();
  const face = composerFace();
  assert.equal(face.t('composerRowLabel'), zhDict.composerRowLabel);
  assert.equal(typeof face.hooks.page.getSnapshot, 'function');
  assert.equal(typeof face.hooks.page.subscribe, 'function');
  assert.equal(typeof face.actions.toggleMaster, 'function');

  // Loading page: the row renders nothing inside the menu.
  const loading = await mount(
    jsx(composer.component, {
      t: face.t,
      hooks: { page: face.hooks.page },
      actions: face.actions,
    }),
  );
  assert.equal(loading.container.textContent, '');
  await loading.unmount();

  // Ready page: the row summarizes enabled specialists and mirrors the master
  // switch; clicking it toggles delegation from inside the menu.
  form.setReady(T.defaultConfig());
  const toggles = [];
  const row = await mount(
    jsx(composer.component, {
      t: face.t,
      hooks: { page: face.hooks.page },
      actions: Object.assign({}, face.actions, {
        toggleMaster: function (next) { toggles.push(next); },
      }),
    }),
  );
  const rowSwitch = getByRole(row.container, 'switch');
  assert.match(row.container.textContent, new RegExp(zhDict.composerRowLabel));
  assert.match(row.container.textContent, /已启用 5\/5 名专家/);
  assert.equal(rowSwitch.getAttribute('aria-checked'), 'true');
  await click(rowSwitch);
  assert.deepEqual(toggles, [false]);
  await row.unmount();
  disposer();
});

// ── ComposerDelegationRow: the model-menu summary row ───────────────────────

/** Recording actions for direct component calls (calls keyed per action). */
function recordingComposerActions() {
  const calls = { toggleMaster: [], toggleSpecialist: [] };
  return {
    calls,
    toggleMaster: (value) => calls.toggleMaster.push([value]),
    toggleSpecialist: (agent, value) => calls.toggleSpecialist.push([agent, value]),
  };
}

/**
 * The row is plain JSX (a div with text spans and one Switch), so the
 * usePage branch (the settings-shell adaptation) is asserted structurally:
 * call the component and walk the returned element tree. The production
 * wiring (bare store → live re-render, real switch clicks) is covered by the
 * apply-driven mounts above.
 */
function renderRow(page, dict, actions) {
  const element = T.ComposerDelegationRow({ t: makeT(dict), usePage: () => page, actions });
  const out = { text: '', switches: [] };
  const walk = (node) => {
    if (node === null || node === undefined || typeof node === 'boolean') return;
    if (typeof node === 'string' || typeof node === 'number') { out.text += String(node); return; }
    if (Array.isArray(node)) { for (const child of node) walk(child); return; }
    if (typeof node.type === 'function') { out.switches.push(node); return; }
    if (node.props) walk(node.props.children);
  };
  walk(element);
  return out;
}

test('composer row renders the enabled count and mirrors the master switch', () => {
  const actions = recordingComposerActions();
  const row = renderRow(pageOf(T.defaultConfig(), zhDict), zhDict, actions);
  assert.match(row.text, /智能体团队/);
  assert.match(row.text, /已启用 5\/5 名专家/);
  assert.equal(row.switches.length, 1);
  assert.equal(row.switches[0].props.checked, true);
  assert.equal(typeof row.switches[0].props.onToggle, 'function', 'the switch toggles delegation from inside the menu');
  row.switches[0].props.onToggle(false);
  assert.deepEqual(actions.calls.toggleMaster, [[false]]);
});

test('composer row says 已停用 when delegation is off', () => {
  const actions = recordingComposerActions();
  const off = T.applyAction(T.defaultConfig(), { type: 'toggleMaster', value: false });
  const row = renderRow(pageOf(off, zhDict), zhDict, actions);
  assert.match(row.text, /智能体团队/);
  assert.match(row.text, /已停用/);
  assert.equal(row.switches[0].props.checked, false);
});

test('composer row hides until the page is ready', () => {
  const row = renderRow({ status: 'loading' }, zhDict, recordingComposerActions());
  assert.equal(row.text, '');
  assert.equal(row.switches.length, 0, 'no controls before the form is ready');
});

test('composer row renders the English summary copy', () => {
  const row = renderRow(pageOf(T.defaultConfig(), enDict), enDict, recordingComposerActions());
  assert.match(row.text, /Agent team/);
  assert.match(row.text, /5\/5 specialists on/);
});

test('apply derives the page from the form and fences writes with the revision', async () => {
  const form = makeFakeForm({ status: 'loading' });
  const { ctx, face } = makeFakeCtx(form, zhT);
  const disposer = mod.apply(ctx);
  const store = face().hooks.page;

  same(store.getSnapshot(), { status: 'loading' });

  // First ready arrival after subscription: the initial load stays silent.
  form.setReady(T.defaultConfig());
  const ready = store.getSnapshot();
  assert.equal(ready.status, 'ready');
  assert.equal(ready.masterEnabled, true);
  assert.equal(ready.reloadNotice, false);

  // An external change bumps the revision → the page reloads and says so.
  form.setReady(T.applyAction(T.defaultConfig(), { type: 'toggleMaster', value: false }));
  assert.equal(store.getSnapshot().reloadNotice, true);
  assert.equal(store.getSnapshot().masterEnabled, false);

  // Our own write folds back in silently and retires the notice.
  face().actions.toggleMaster(true);
  await tick();
  const after = store.getSnapshot();
  assert.ok(after.reloadNotice !== true, 'own writes retire the reload notice');
  assert.equal(after.masterEnabled, true);
  same(form.calls.mutate.at(-1), {
    ops: [{ op: 'set', path: ['enabled'], value: true }],
    rev: 2,
  }, 'the write carried the observed revision (version fence)');

  // Specialist writes replace the whole schemes field, still fenced.
  face().actions.toggleSpecialist('fixer', false);
  await tick();
  const last = form.calls.mutate.at(-1);
  assert.equal(last.rev, 3);
  same(last.ops, [{ op: 'set', path: ['schemes'], value: last.ops[0].value }]);
  assert.equal(last.ops[0].value[0].specialists.fixer.enabled, false);
  assert.ok(store.getSnapshot().reloadNotice !== true, 'own writes never claim an external reload');

  // Main-chain writes (ticket 03 regression, live-reported): the four main
  // actions must carry mainFallbacks. Falling through to the schemes branch
  // produced a no-op write whose authoritative fold-back wiped the optimistic
  // row (添加备选 先出现后消失).
  face().actions.addMainFallback();
  await tick();
  const addOps = form.calls.mutate.at(-1);
  same(addOps.ops, [{ op: 'set', path: ['mainFallbacks'], value: addOps.ops[0].value }]);
  assert.equal(addOps.ops[0].value.length, 1);
  assert.equal(addOps.ops[0].value[0].provider, '');

  face().actions.selectMainFallbackModel(0, { provider: 'p', model: 'm' });
  await tick();
  const routeOps = form.calls.mutate.at(-1);
  same(routeOps.ops, [{ op: 'set', path: ['mainFallbacks'], value: routeOps.ops[0].value }]);
  assert.equal(routeOps.ops[0].value[0].model, 'm');

  face().actions.selectMainFallbackEffort(0, 'high');
  await tick();
  const effOps = form.calls.mutate.at(-1);
  same(effOps.ops, [{ op: 'set', path: ['mainFallbacks'], value: effOps.ops[0].value }]);
  assert.equal(effOps.ops[0].value[0].effort, 'high');

  face().actions.removeMainFallback(0);
  await tick();
  const rmOps = form.calls.mutate.at(-1);
  same(rmOps.ops, [{ op: 'set', path: ['mainFallbacks'], value: rmOps.ops[0].value }]);
  assert.equal(rmOps.ops[0].value.length, 0);

  disposer();
});

test('apply survives a failed write and still flags later external changes', async () => {
  const form = makeFakeForm({ status: 'loading' });
  const { ctx, face } = makeFakeCtx(form, zhT);
  const disposer = mod.apply(ctx);
  const store = face().hooks.page;
  form.setReady(T.defaultConfig());

  form.failNextMutate();
  face().actions.toggleSpecialist('oracle', false); // write rejects; counter must recover
  await tick();
  assert.equal(store.getSnapshot().agents[1].enabled, true, 'failed write leaves the page state alone');

  // pendingOwnWrites returned to 0, so the next external change is reported.
  form.setReady(T.applyAction(T.defaultConfig(), { type: 'toggleSpecialist', agent: 'oracle', value: false }));
  assert.equal(store.getSnapshot().reloadNotice, true);
  disposer();
});

test('unavailable and locale events flow through the wired store', () => {
  const form = makeFakeForm({ status: 'loading' });
  const { ctx, calls, face } = makeFakeCtx(form, zhT);
  const disposer = mod.apply(ctx);
  const store = face().hooks.page;

  form.setUnavailable();
  same(store.getSnapshot(), { status: 'unavailable' });

  assert.ok(Array.isArray(calls.events['locale/change']), 'the module listens for locale changes');
  form.setReady(T.defaultConfig());
  calls.events['locale/change'][0]();
  assert.equal(store.getSnapshot().status, 'ready', 'a locale switch re-derives the ready page');
  disposer();

  // After disposal the form subscription is gone: the store no longer updates.
  form.setReady(T.applyAction(T.defaultConfig(), { type: 'toggleMaster', value: false }));
  assert.equal(store.getSnapshot().masterEnabled, true, 'stale on purpose: disposed wiring stays disposed');
});
// ── 0.3.0 models face: the throwing probe and the runtime fork (ADR 0006) ────

test('0.3.0 host: the remote.models probe throws, apply survives, and the runtime fork picks the face up', async () => {
  const form = makeFakeForm({ status: 'ready', value: T.normalizeConfig() });
  const { ctx, calls, face } = makeFakeCtx(form, zhT);

  // cordis on 0.3.0 resolves chained reads on injected services as dotted
  // service paths: 'remote.models' is not in the module inject list, so the
  // read throws AccessError instead of returning undefined. The session face
  // lost modelCatalog on 0.3.0 — it must not satisfy the pull either.
  const modelsFace = {
    catalog: async () => ({ ok: true, value: { groups: [{ id: 'p1', name: 'P1', models: [{ id: 'm1', name: 'M1' }] }] } }),
  };
  const remoteFace = { session: {} };
  Object.defineProperty(remoteFace, 'models', {
    get() { throw new Error('cannot get property "remote.models" without inject'); },
  });
  ctx.remote = remoteFace;

  // Cordis inject fork: the callback fires once the service exists.
  const forks = [];
  ctx.inject = (deps, cb) => { forks.push({ deps, cb }); return { dispose: () => {} }; };

  const disposer = mod.apply(ctx);
  try {
    assert.equal(calls.slotInject.includes('settings.section'), true, 'apply survived the throwing probe');
    assert.equal(forks.length, 1, 'exactly one runtime fork');
    // deps comes from the client realm (vm sandbox): copy before comparing,
    // deepStrictEqual would reject the foreign Array prototype.
    assert.deepEqual(Array.from(forks[0].deps), ['remote.models']);
    assert.equal(face().hooks.page.getSnapshot().catalogStatus, 'idle', 'no pull before the face arrives');

    // The fork resolves: the face arrives, loadCatalog runs and lands ready.
    forks[0].cb({ remote: { models: modelsFace } });
    await tick();
    await tick();
    await tick();
    assert.equal(face().hooks.page.getSnapshot().catalogStatus, 'ready', 'the fork-fed models face loads the catalog');
  } finally {
    disposer();
  }
});

test('issue 23: an armed fork that never delivers is diagnosed by the face watchdog, and a late delivery heals', async () => {
  const form = makeFakeForm({ status: 'ready', value: T.normalizeConfig() });
  const { ctx, face } = makeFakeCtx(form, zhT);

  // The watchdog's exact case: ctx.remote exists (so the runtime fork is
  // armed) but the inject callback never fires — the host never delivers a
  // models face, and the old client sat on 「正在加载模型目录…」 forever.
  const modelsFace = {
    catalog: async () => ({ ok: true, value: { groups: [{ id: 'p1', name: 'P1', models: [{ id: 'm1', name: 'M1' }] }] } }),
  };
  const remoteFace = { session: {} };
  Object.defineProperty(remoteFace, 'models', {
    get() { throw new Error('cannot get property "remote.models" without inject'); },
  });
  ctx.remote = remoteFace;
  const forks = [];
  ctx.inject = (deps, cb) => { forks.push({ deps, cb }); return { dispose: () => {} }; };

  mock.timers.enable({ apis: ['setTimeout'] });
  clientHalf.exposePageGlobals({ setTimeout, clearTimeout });
  try {
    const disposer = mod.apply(ctx);
    try {
      await tick();
      assert.equal(face().hooks.page.getSnapshot().catalogStatus, 'idle', 'no pull before the face arrives');

      mock.timers.tick(10000);
      const diagnosed = face().hooks.page.getSnapshot();
      assert.equal(diagnosed.catalogStatus, 'error', 'the never-delivered fork is diagnosed');
      assert.equal(diagnosed.catalogErrorReason, 'face');

      // The fork belatedly resolves: the delivery heals the page without a
      // manual reload.
      forks[0].cb({ remote: { models: modelsFace } });
      await tick();
      await tick();
      await tick();
      assert.equal(face().hooks.page.getSnapshot().catalogStatus, 'ready', 'a late face delivery heals the page');
    } finally {
      disposer();
    }
  } finally {
    mock.timers.reset();
  }
});

test('0.2.2 host: the session face loads the catalog and the armed fork stays inert', async () => {
  const form = makeFakeForm({ status: 'ready', value: T.normalizeConfig() });
  const { ctx, calls, face } = makeFakeCtx(form, zhT);

  // 0.2.2: plain property reads — no models face at all (undefined, no
  // throw), the session face carries the only catalog pull.
  ctx.remote = {
    session: { modelCatalog: async () => ({ ok: true, value: { groups: [{ id: 'p2', name: 'P2', models: [{ id: 'm2', name: 'M2' }] }] } }) },
  };
  const forks = [];
  ctx.inject = (deps, cb) => { forks.push({ deps, cb }); return { dispose: () => {} }; };

  const disposer = mod.apply(ctx);
  try {
    assert.equal(forks.length, 1, 'the fork is armed on 0.2.2 too (it just never fires there)');
    assert.deepEqual(Array.from(forks[0].deps), ['remote.models']);
    await tick();
    await tick();
    await tick();
    assert.equal(face().hooks.page.getSnapshot().catalogStatus, 'ready', 'the session face loads the catalog directly');

    // A late fork delivery without a usable face must not clobber anything.
    forks[0].cb({ remote: {} });
    await tick();
    assert.equal(face().hooks.page.getSnapshot().catalogStatus, 'ready', 'empty fork delivery is a no-op');
  } finally {
    disposer();
  }
});


// ── ticket 13-B: the service face survives failure ──────────────────────────

test('ticket 13-B wiring: strikes accumulate over timed retries, fatal at three, visibility heals', async () => {
  const form = makeFakeForm({ status: 'ready', value: T.normalizeConfig() });
  const { ctx, face } = makeFakeCtx(form, zhT);
  // A snapshot whose payload is fine but carries no usable service, so the
  // explorer label reads the not-connected copy — the only surface where
  // fatal vs transient is visible.
  const noUsable = { connected: [], failures: [] };
  let snapshotImpl = () => Promise.reject(new Error('gateway down'));
  let watchImpl = () => Promise.reject(new Error('stream refused'));
  ctx.remote = { $mount: async () => () => {} };
  ctx.inject = (deps, cb) => {
    // Cordis inject returns a fiber handle: the wiring disposes it via .dispose.
    const d = cb({ remote: { opencodeSlim: { snapshot: () => snapshotImpl(), watch: () => watchImpl() } } });
    return { dispose: typeof d === 'function' ? d : () => {} };
  };
  Object.defineProperty(dom.document, 'visibilityState', { value: 'visible', configurable: true });

  const label = () => face().hooks.page.getSnapshot().agents[0].externalLabel;
  const settle = async () => { for (let i = 0; i < 6; i += 1) await tick(); };

  // The boot round costs ONE strike: the snapshot rejection is retired by the
  // generation guard once the watch half re-armed, so the watch rejection is
  // the counted one — still transient. The client realm (vm sandbox) has no
  // timer globals of its own: hand it the faked ones so scheduleServiceRetry
  // and the 13-C boot watchdog can arm.
  mock.timers.enable({ apis: ['setTimeout'] });
  clientHalf.exposePageGlobals({ setTimeout, clearTimeout });
  try {
    const disposer = mod.apply(ctx);
    try {
      await settle();
      assert.equal(label(), zhDict.notConnected, 'one boot strike: plain 未连接 (transient)');

      // The 30s retry is the failure unit, and the 13-C boot watchdog (15s)
      // fires inside the first tick window: watchdog strike two, then the
      // timed retry strike three — fatal lands after ONE tick now.
      mock.timers.tick(30000);
      await settle();
      // The failing half here is the watch stream (rpc) — the suffix names it.
      assert.equal(label(), zhDict.notConnectedErrorRpc, 'watchdog + retry: 连接异常 (fatal, rpc)');

      // Recovery: the page becomes visible, one healthy round resets everything.
      // The healed stream delivers one payload and then ends (strike one, kept
      // transient) — an endless stream would starve the macrotask queue.
      let healedPayload = true;
      snapshotImpl = () => Promise.resolve({ ok: true, value: noUsable });
      watchImpl = () => Promise.resolve({
        [Symbol.asyncIterator]() { return this; },
        async next() {
          if (healedPayload) { healedPayload = false; return { done: false, value: noUsable }; }
          return { done: true, value: undefined };
        },
      });
      Object.defineProperty(dom.document, 'visibilityState', { value: 'visible', configurable: true });
      dom.document.dispatchEvent(new dom.window.Event('visibilitychange'));
      await settle();
      assert.equal(label(), zhDict.notConnected, 'a healthy round heals back to plain 未连接');

      // A hidden page never counts as a recovery probe: the guard ignores it,
      // so the failing stream end above stays a single counted strike.
      snapshotImpl = () => Promise.reject(new Error('gateway down'));
      watchImpl = () => Promise.reject(new Error('stream refused'));
      Object.defineProperty(dom.document, 'visibilityState', { value: 'hidden', configurable: true });
      dom.document.dispatchEvent(new dom.window.Event('visibilitychange'));
      await settle();
      assert.equal(label(), zhDict.notConnected, 'hidden page: the visibility probe is a no-op');
    } finally {
      disposer();
    }
  } finally {
    Object.defineProperty(dom.document, 'visibilityState', { value: 'visible', configurable: true });
    mock.timers.reset();
  }
});

test('ticket 13-C wiring: a boot that never settles is counted, re-mounted, then heals', async () => {
  const form = makeFakeForm({ status: 'ready', value: T.normalizeConfig() });
  const { ctx, face } = makeFakeCtx(form, zhT);
  const noUsable = { connected: [], failures: [] };
  // The silent-boot regression: ctx.inject never calls back, so remoteFace
  // stays null forever. The old client sat on plain 未连接 with no strikes,
  // no retry, and a dead manual refresh; the watchdog must now re-mount.
  let injectCb = null;
  let mountCalls = 0;
  const snapshotImpl = () => Promise.resolve({ ok: true, value: noUsable });
  // The healed stream delivers one payload and then ends: the snapshot half
  // of the heal round is retired by the watch's generation bump, so the
  // payload (not the snapshot) is what resets the fatal state — and the
  // trailing stream end stays a single transient strike.
  let healedPayload = true;
  const watchImpl = () => Promise.resolve({
    [Symbol.asyncIterator]() { return this; },
    async next() {
      if (healedPayload) { healedPayload = false; return { done: false, value: noUsable }; }
      return { done: true, value: undefined };
    },
  });
  ctx.remote = { $mount: async () => { mountCalls += 1; return () => {}; } };
  ctx.inject = (deps, cb) => { injectCb = cb; return { dispose: () => {} }; };
  Object.defineProperty(dom.document, 'visibilityState', { value: 'visible', configurable: true });

  const label = () => face().hooks.page.getSnapshot().agents[0].externalLabel;
  const settle = async () => { for (let i = 0; i < 6; i += 1) await tick(); };

  mock.timers.enable({ apis: ['setTimeout'] });
  clientHalf.exposePageGlobals({ setTimeout, clearTimeout });
  try {
    const disposer = mod.apply(ctx);
    try {
      await settle();
      assert.equal(mountCalls, 1, 'one mount attempt, inject still pending');
      assert.equal(label(), zhDict.notConnected, 'silent boot: plain 未连接, nothing recorded yet');

      // t=30s: the 15s boot watchdog fires — strike one, retry armed for 45s.
      mock.timers.tick(30000);
      await settle();
      assert.equal(label(), zhDict.notConnected, 'watchdog strike: still transient');
      assert.equal(mountCalls, 1, 'retry not due yet');

      // t=60s: the retry re-runs the whole mount chain (the old null guard
      // made this a silent no-op); its watchdog fires at 75s.
      mock.timers.tick(30000);
      await settle();
      assert.equal(mountCalls, 2, 'retry re-mounted the face');
      assert.equal(label(), zhDict.notConnected, 'one counted strike so far: still transient');

      // t=90s: the round-two watchdog strikes two, retry armed for 120s.
      mock.timers.tick(30000);
      await settle();
      assert.equal(label(), zhDict.notConnected, 'second strike: still transient');

      // t=120s: retry re-mounts again; its watchdog fires at 135s — strike
      // three, fatal.
      mock.timers.tick(30000);
      await settle();
      assert.equal(mountCalls, 3, 'second retry re-mounted again');

      mock.timers.tick(15000);
      await settle();
      assert.equal(label(), zhDict.notConnectedErrorMount, 'third strike: 连接异常 (fatal, mount)');

      // The inject finally settles with a healthy face: the pending callback
      // still wires up, one successful round resets the fatal state.
      injectCb({ remote: { opencodeSlim: { snapshot: () => snapshotImpl(), watch: () => watchImpl() } } });
      await settle();
      assert.equal(label(), zhDict.notConnected, 'late inject heals back to a healthy empty snapshot');
    } finally {
      disposer();
    }
  } finally {
    Object.defineProperty(dom.document, 'visibilityState', { value: 'visible', configurable: true });
    mock.timers.reset();
  }
});

test('ensureStylesheet refreshes a stale <style> in place (long-lived host document)', () => {
  // Materialization may already have installed the tag; start from a clean
  // head so the three phases below are observed from scratch.
  for (const stale of dom.document.head.querySelectorAll('style[data-plugin="' + PLUGIN_ID + '"]')) {
    stale.remove();
  }
  try {
    // Phase 1: fresh document — create the tag with the bundle's CSS.
    const tag = T.ensureStylesheet(dom.document);
    assert.equal(tag.getAttribute('data-plugin'), PLUGIN_ID);
    assert.equal(tag.textContent, T.clientCss, 'a fresh tag carries the current bundle CSS');

    // Phase 2: the 3be0ef5 regression — the host GUI document is long-lived,
    // so a bundle update must refresh the existing tag's text in place; the
    // old short-circuit kept the stale CSS forever (unconstrained svg fell
    // back to the SVG defaults and rendered as a giant triangle).
    tag.textContent = '.stale-probe{}';
    const again = T.ensureStylesheet(dom.document);
    assert.equal(again, tag, 'the existing tag is reused, not duplicated');
    assert.equal(again.textContent, T.clientCss, 'stale CSS is refreshed to the current bundle');

    // Phase 3: identical content keeps the node and skips the write.
    const third = T.ensureStylesheet(dom.document);
    assert.equal(third, tag, 'idempotent: identical content reuses the same tag');
    assert.equal(
      dom.document.head.querySelectorAll('style[data-plugin="' + PLUGIN_ID + '"]').length,
      1,
      'exactly one plugin stylesheet remains',
    );
  } finally {
    for (const stale of dom.document.head.querySelectorAll('style[data-plugin="' + PLUGIN_ID + '"]')) {
      stale.remove();
    }
  }
});

test('envelope scan: every unary RPC consumption unwraps through unwrapRpc', async () => {
  // issue 25, root cause one: the doctor path consumed the raw {ok, value}
  // envelope shell while catalog/vision/snapshot hand-unwrapped it. The
  // helper is now the single unwrap point — the source must contain the
  // success pattern exactly once (inside unwrapRpc).
  const source = await readFile(join(here, '..', 'client.js'), 'utf8');
  const okTrueHits = source.split('response.ok === true').length - 1;
  assert.equal(okTrueHits, 1, '.ok === true appears only inside unwrapRpc — new consumers call unwrapRpc');
  assert.ok(source.includes('function unwrapRpc(response)'), 'the unwrap helper exists');
  assert.equal(typeof T.unwrapRpc, 'function', 'unwrapRpc is exported through __test');
  // Behavior spot-checks against the live helper (mirror realm JSON-safe).
  assert.deepEqual(JSON.parse(JSON.stringify(T.unwrapRpc({ ok: true, value: { a: 1 } }))), { a: 1 });
  assert.equal(T.unwrapRpc({ ok: false, error: { message: 'x' } }), null, 'an error envelope unwraps to null');
  assert.equal(T.unwrapRpc(null), null);
  assert.equal(T.unwrapRpc('envelope'), null);

  // The failure half of the envelope lives in unwrapRpcError — the review
  // finding that the doctor branch inlined the failure shape, leaving it
  // outside every mechanical enforcement.
  assert.ok(source.includes('function unwrapRpcError(response)'), 'the error-variant helper exists');
  assert.equal(typeof T.unwrapRpcError, 'function', 'unwrapRpcError is exported through __test');
  const okFalseHits = source.split('response.ok === false').length - 1;
  assert.equal(okFalseHits, 1, '.ok === false appears only inside unwrapRpcError');
  assert.equal(T.unwrapRpcError({ ok: false, error: { message: 'gateway refused' } }), 'gateway refused');
  assert.equal(T.unwrapRpcError({ ok: true, value: { a: 1 } }), null, 'a success envelope has no error message');
  assert.equal(T.unwrapRpcError({ ok: false, error: { message: '' } }), null, 'an empty message is not a usable error');
  assert.equal(T.unwrapRpcError({ ok: false, error: null }), null, 'a null error object unwraps to null');
  assert.equal(T.unwrapRpcError(null), null);
});

// ── 工具级例外（spec Q6）：the doctor staleness report ──────────────────────

test('the doctor reports stale tool exceptions and stays silent when none', async () => {
  const stale = [
    { name: 'mcp__gone__x', verdict: 'allow', kind: 'missing-service' },
    { name: 'mcp__github__create_issue', verdict: 'allow', kind: 'missing-tool' },
    { name: 'mcp__docs__anything', verdict: 'deny', kind: 'no-detail' },
  ];
  const page = doctorPage({ phase: 'done', result: faceResult(true, true) });
  page.doctor.result.toolExceptions = stale;
  const { view } = await mountSection(page, zhDict, { runDoctor: () => {} });
  const line = [...view.container.querySelectorAll('[class*="-doctorline"]')]
    .find((el) => el.textContent.includes(zhDict.doctorToolStaleTitle));
  assert.ok(line, 'the stale-exceptions line prints');
  const text = view.container.textContent;
  assert.ok(text.includes('mcp__gone__x') && text.includes('mcp__github__create_issue') && text.includes('mcp__docs__anything'), 'each stale name prints');
  assert.ok(text.includes(zhDict.doctorToolStaleMissingService), 'the missing-service kind words print');
  assert.ok(text.includes(zhDict.doctorToolStaleMissingTool), 'the missing-tool kind words print');
  assert.ok(text.includes(zhDict.doctorToolStaleNoDetail), 'the no-detail kind words print');
  await view.unmount();

  const enPage = { ...page };
  enPage.dict = enDict;
  const en = await mountSection(enPage, enDict, { runDoctor: () => {} });
  assert.ok(en.view.container.textContent.includes(enDict.doctorToolStaleTitle), 'the en title prints');
  await en.view.unmount();

  // No report without entries: absent (old host) and empty both stay silent.
  for (const value of [undefined, []]) {
    const quiet = doctorPage({ phase: 'done', result: faceResult(true, true) });
    if (value !== undefined) quiet.doctor.result.toolExceptions = value;
    const quietView = await mountSection(quiet, zhDict, { runDoctor: () => {} });
    assert.equal(
      [...quietView.view.container.querySelectorAll('[class*="-doctorline"]')]
        .some((el) => el.textContent.includes(zhDict.doctorToolStaleTitle)),
      false,
      'no stale line without entries',
    );
    await quietView.view.unmount();
  }
});
