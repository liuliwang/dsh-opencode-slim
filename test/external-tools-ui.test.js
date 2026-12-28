// External tools UI flows (ticket 05, B layer): the per-row 外部工具 button in
// its four states, the checkbox popover over connected MCP services (gray-out
// of services without query-class tools), the check/uncheck write-back through
// the pure toggle mapping, focus/Esc/outside-close, and bilingual copy. Same
// harness as model-effort-ui.test.js with a services snapshot next to the
// catalog.

import test from 'node:test';
import assert from 'node:assert/strict';
import { jsx } from 'react/jsx-runtime';
import { act } from 'react';

import { loadClientHalf, materialize } from './helpers/client-module.js';
import { fakeRequire } from './helpers/fake-require.js';
import { dom, mount, getByRole, getAllByRole, click, press, mouseDown } from './helpers/dom.js';

const clientHalf = loadClientHalf();
clientHalf.exposePageGlobals({ window: dom.window, document: dom.document });
const mod = materialize(clientHalf.registrations[0], fakeRequire);
const T = mod.__test;

const zhDict = T.dictionaries.zh;
const enDict = T.dictionaries.en;

const same = (a, b, message) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), message);

// ── fixtures ────────────────────────────────────────────────────────────────

/** Live service snapshot: github/fetch usable, internal (write-only) and docs (empty) grayed. */
function readyServices() {
  return {
    status: 'ready',
    value: T.normalizeServiceSnapshot({
      connected: [
        { id: 'github', tools: ['mcp__github__list_issues', 'mcp__github__create_issue'] },
        { id: 'fetch', tools: ['mcp__fetch__fetch_url'] },
        { id: 'internal', tools: [{ name: 'mcp__internal__deploy_site', readOnly: false }] },
        { id: 'docs', tools: [] },
      ],
      failures: [],
    }),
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
    notConnected: dict.notConnected,
    notConnectedError: dict.notConnectedError,
    noUsableTools: dict.noUsableTools,
    notConnectedGuide: dict.notConnectedGuide,
    notConnectedHostNote: dict.notConnectedHostNote,
    schemeDefault: dict.schemeNameDefault,
    selectedCount: (n) => dict.selectedCount.split('{n}').join(String(n)),
    agentName: (agent) => dict[`agent.${agent}.name`],
    agentDuty: (agent) => dict[`agent.${agent}.duty`],
    modelUnavailableTag: dict.modelUnavailableTag,
    modelUnavailableHint: dict.modelUnavailableHint,
  };
}

function pageOf(config, dict, services = readyServices()) {
  return T.derivePageState(config, makeCopy(dict), undefined, services);
}

const agentIndex = (agent) => T.AGENT_IDS.indexOf(agent);

/** The 外部工具 trigger of one agent row (buttons carry aria-label 外部工具). */
function toolsTrigger(view, agent, dict = zhDict) {
  return getAllByRole(view.container, 'button', { name: dict.toolsColumn })[agentIndex(agent)];
}

/**
 * Toggle a checkbox like a real user click. happy-dom implements the
 * checkbox pre-click activation step (flips `checked` before dispatching),
 * which is what React's ChangeEventPlugin reads — so a bare click on the
 * checkbox in its opposite state is the whole gesture. The resulting
 * controlled re-render is asserted by the tests through the recorded
 * write-back calls and re-queried boxes.
 */
async function check(element, value) {
  assert.equal(element.checked, !value, 'the checkbox starts in the opposite state');
  await act(async () => {
    element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
  });
}

async function mountSection(page, dict) {
  const calls = [];
  const recording = {
    toggleMaster: (value) => calls.push(['toggleMaster', value]),
    toggleSpecialist: (agent, value) => calls.push(['toggleSpecialist', agent, value]),
    selectExternalTools: (agent, value) => calls.push(['selectExternalTools', agent, JSON.parse(JSON.stringify(value))]),
    setExternalPolicy: (serviceId, mode) => calls.push(['setExternalPolicy', serviceId, mode]),
    setToolException: (name, verdict) => calls.push(['setToolException', name, verdict]),
  };
  const view = await mount(
    jsx(T.DelegationSection, { t: makeT(dict), usePage: () => page, actions: recording }),
  );
  return { view, calls };
}

async function openPopover(view, agent, dict = zhDict) {
  await click(toolsTrigger(view, agent, dict));
  const group = getByRole(view.container, 'group', { name: `${dict[`agent.${agent}.name`]} · ${dict.toolsColumn}` });
  return group;
}

// ── the four button states ──────────────────────────────────────────────────

test('button states: 全部 / 已选 N 个 / 无 / 未连接, disabled only for 未连接', () => {
  const config = T.normalizeConfig({
    schemes: [{
      id: 'default',
      specialists: {
        explorer: { externalTools: ['github'] },
        oracle: { externalTools: [] },
        observer: { externalTools: 'all' },
      },
    }],
  });
  const page = pageOf(config, zhDict);
  const byAgent = Object.fromEntries(page.agents.map((agent) => [agent.agent, agent]));
  same(byAgent.explorer.externalLabel, '已选 1 个');
  assert.equal(byAgent.explorer.externalDisabled, false);
  same(byAgent.oracle.externalLabel, '无');
  assert.equal(byAgent.oracle.externalDisabled, false);
  same(byAgent.observer.externalLabel, '全部');
  same(byAgent.designer.externalLabel, '全部');
  same(byAgent.fixer.externalLabel, '全部');

  const offline = pageOf(config, zhDict, { status: 'ready', value: T.normalizeServiceSnapshot({ connected: [], failures: [] }) });
  const offlineByAgent = Object.fromEntries(offline.agents.map((agent) => [agent.agent, agent]));
  for (const agent of T.READ_ONLY_AGENT_IDS) {
    same(offlineByAgent[agent].externalLabel, '未连接');
    assert.equal(offlineByAgent[agent].externalDisabled, true, `${agent} disables while nothing is connected`);
  }
});

test('ticket 31: a checked-full list reads 全部 and flips with connectivity, storage unchanged', () => {
  // readyServices(): usable = github, fetch, docs — the stored list matches
  // it exactly, so the button shows 全部 even though the value is a list.
  const config = T.normalizeConfig({
    schemes: [{ id: 'default', specialists: { explorer: { externalTools: ['github', 'fetch', 'docs'] } } }],
  });
  const labelOf = (page) => page.agents.find((a) => a.agent === 'explorer').externalLabel;
  same(labelOf(pageOf(config, zhDict)), '全部');

  // One usable service disconnects (github offline) → the set no longer
  // matches → 已选 3 个 (N is the stored length, including the offline name).
  const githubOffline = {
    status: 'ready',
    value: T.normalizeServiceSnapshot({ connected: [
      { id: 'fetch', tools: ['mcp__fetch__fetch_url'] },
      { id: 'internal', tools: [{ name: 'mcp__internal__deploy_site', readOnly: false }] },
      { id: 'docs', tools: [] },
    ], failures: [] }),
  };
  same(labelOf(pageOf(config, zhDict, githubOffline)), '已选 3 个');

  // The service reconnects → equality restored → 全部 again.
  same(labelOf(pageOf(config, zhDict)), '全部');

  // A NEW usable service connects (usable grows beyond the checked set) →
  // the label stays 已选 3 个 and the stored list is untouched.
  const freshService = {
    status: 'ready',
    value: T.normalizeServiceSnapshot({ connected: [
      { id: 'github', tools: ['mcp__github__list_issues', 'mcp__github__create_issue'] },
      { id: 'fetch', tools: ['mcp__fetch__fetch_url'] },
      { id: 'fresh', tools: ['mcp__fresh__list_x'] },
      { id: 'internal', tools: [{ name: 'mcp__internal__deploy_site', readOnly: false }] },
      { id: 'docs', tools: [] },
    ], failures: [] }),
  };
  same(labelOf(pageOf(config, zhDict, freshService)), '已选 3 个');
  same(config.schemes[0].specialists.explorer.externalTools, ['github', 'fetch', 'docs'], 'storage keeps the explicit list — no write-back to all');

  // The other states keep their original readings (ticket 31 touches only
  // the partial branch): stored 'all', empty list, nothing connected, and
  // the read-write rows.
  const mixed = T.normalizeConfig({
    schemes: [{ id: 'default', specialists: {
      oracle: { externalTools: 'all' },
      observer: { externalTools: [] },
      explorer: { externalTools: ['github', 'fetch', 'docs'] },
    } }],
  });
  const mixedByAgent = Object.fromEntries(pageOf(mixed, zhDict).agents.map((a) => [a.agent, a]));
  same(mixedByAgent.oracle.externalLabel, '全部', "stored 'all' still reads 全部");
  same(mixedByAgent.observer.externalLabel, '无');
  same(mixedByAgent.designer.externalLabel, '全部');
  same(mixedByAgent.fixer.externalLabel, '全部');
  const offline = pageOf(mixed, zhDict, { status: 'ready', value: T.normalizeServiceSnapshot({ connected: [], failures: [] }) });
  const offlineByAgent = Object.fromEntries(offline.agents.map((a) => [a.agent, a]));
  for (const agent of T.READ_ONLY_AGENT_IDS) {
    same(offlineByAgent[agent].externalLabel, '未连接');
  }
});

test('designer/fixer render the fixed 全部 and their buttons are not clickable', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  for (const agent of ['designer', 'fixer']) {
    const trigger = toolsTrigger(view, agent);
    assert.equal(trigger.disabled, true, `${agent} tools trigger is disabled (fixed 全部)`);
    assert.ok(trigger.textContent.includes('全部'));
  }
  // The read-only rows stay clickable.
  for (const agent of ['explorer', 'oracle', 'observer']) {
    assert.equal(toolsTrigger(view, agent).disabled, false);
  }
  await view.unmount();
});

test('an off specialist greys its tools trigger like every other live control', async () => {
  const config = T.applyAction(T.defaultConfig(), { type: 'toggleSpecialist', agent: 'oracle', value: false });
  const { view } = await mountSection(pageOf(config, zhDict), zhDict);
  assert.equal(toolsTrigger(view, 'oracle').disabled, true);
  assert.equal(toolsTrigger(view, 'explorer').disabled, false);
  await view.unmount();
});

// ── the popover: rows, gray-out, checked state ──────────────────────────────

test('popover lists every connected service with a classification badge', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  const group = await openPopover(view, 'explorer');
  const boxes = getAllByRole(group, 'checkbox');
  assert.equal(boxes.length, 4, 'github, fetch, internal, docs in snapshot order');

  // All mode: every usable row renders checked; gray rows never do.
  const labels = group.parentElement.textContent;
  assert.ok(labels.includes('github') && labels.includes('fetch') && labels.includes('internal') && labels.includes('docs'));
  const muted = Array.from(group.querySelectorAll(`[class*="-svc-is-muted"], [class*="is-muted"]`));
  assert.equal(muted.length, 2, 'internal + docs carry the muted class');
  assert.ok(group.textContent.includes(zhDict.writeBadge), 'the write-capable service is tagged 含写操作');
  assert.ok(group.textContent.includes(zhDict.unknownBadge), 'the undecided service is tagged 未判定');
  assert.ok(group.textContent.includes(zhDict.readOnlyBadge), 'query-class services are tagged 只读');

  // Usable rows enabled + checked (all mode); gray rows disabled + unchecked.
  assert.equal(boxes[0].checked, true);
  assert.equal(boxes[1].checked, true);
  assert.equal(boxes[0].disabled, false);
  assert.equal(boxes[2].checked, false);
  assert.equal(boxes[2].disabled, true);
  assert.equal(boxes[3].disabled, true);
  await view.unmount();
});

test('popover in explicit mode checks exactly the stored usable services', async () => {
  const config = T.applyAction(T.defaultConfig(), { type: 'selectExternalTools', agent: 'oracle', value: ['fetch'] });
  const { view } = await mountSection(pageOf(config, zhDict), zhDict);
  const group = await openPopover(view, 'oracle');
  const boxes = getAllByRole(group, 'checkbox');
  assert.equal(boxes[0].checked, false, 'github unchecked');
  assert.equal(boxes[1].checked, true, 'fetch checked');
  assert.equal(boxes[2].checked, false, 'gray rows are never checked');
  await view.unmount();
});

// ── write-back ──────────────────────────────────────────────────────────────

test('unchecking inside 全部 starts the explicit list at usable-minus-one', async () => {
  const { view, calls } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  const group = await openPopover(view, 'explorer');
  await check(getAllByRole(group, 'checkbox')[0], false); // github
  same(calls, [['selectExternalTools', 'explorer', ['fetch']]]);
  await view.unmount();
});

test('checking and unchecking grow and shrink the explicit list', async () => {
  const config = T.applyAction(T.defaultConfig(), { type: 'selectExternalTools', agent: 'explorer', value: ['github'] });
  const { view, calls } = await mountSection(pageOf(config, zhDict), zhDict);
  const group = await openPopover(view, 'explorer');
  await check(getAllByRole(group, 'checkbox')[1], true); // fetch
  same(calls, [['selectExternalTools', 'explorer', ['github', 'fetch']]]);

  const config2 = T.applyAction(config, { type: 'selectExternalTools', agent: 'explorer', value: ['github', 'fetch'] });
  const second = await mountSection(pageOf(config2, zhDict), zhDict);
  const group2 = await openPopover(second.view, 'explorer');
  await check(getAllByRole(group2, 'checkbox')[0], false); // uncheck github
  same(second.calls, [['selectExternalTools', 'explorer', ['fetch']]]);
  await second.view.unmount();
  await view.unmount();
});

test('unchecking the last selected service stores [] (无), not all', async () => {
  const config = T.applyAction(T.defaultConfig(), { type: 'selectExternalTools', agent: 'observer', value: ['github'] });
  const { view, calls } = await mountSection(pageOf(config, zhDict), zhDict);
  const group = await openPopover(view, 'observer');
  await check(getAllByRole(group, 'checkbox')[0], false);
  same(calls, [['selectExternalTools', 'observer', []]]);
  // The round trip reads back as 无.
  const next = T.applyAction(config, { type: 'selectExternalTools', agent: 'observer', value: [] });
  same(pageOf(next, zhDict).agents.find((a) => a.agent === 'observer').externalLabel, '无');
  await view.unmount();
});

test('gray rows never write: toggling a disabled checkbox is a no-op', async () => {
  const { view, calls } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  const group = await openPopover(view, 'oracle');
  const boxes = getAllByRole(group, 'checkbox');
  assert.equal(boxes[2].disabled, true);
  await check(boxes[2], true); // internal — disabled, nothing may fire
  same(calls, []);
  await view.unmount();
});

// ── focus + close behaviors ─────────────────────────────────────────────────

test('Esc closes the popover and returns focus to the trigger', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  const trigger = toolsTrigger(view, 'explorer');
  await click(trigger);
  const group = getByRole(view.container, 'group');
  await act(async () => { group.focus(); });
  await press(group, 'Escape');
  assert.equal(getAllByRole(view.container, 'group').length, 0, 'the popover is gone');
  assert.equal(dom.document.activeElement, trigger, 'focus is back on the trigger');
  await view.unmount();
});

test('a mousedown outside the popover closes it', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  await click(toolsTrigger(view, 'explorer'));
  assert.equal(getAllByRole(view.container, 'group').length, 1);
  await mouseDown(view.container); // outside the menu and the trigger
  assert.equal(getAllByRole(view.container, 'group').length, 0);
  await view.unmount();
});

// ── bilingual copy ──────────────────────────────────────────────────────────

test('the tools column localizes: 外部工具 / All / None / N selected / Not connected', async () => {
  const config = T.normalizeConfig({
    schemes: [{ id: 'default', specialists: { explorer: { externalTools: ['github'] }, oracle: { externalTools: [] } } }],
  });
  const zhPage = pageOf(config, zhDict);
  const zhByAgent = Object.fromEntries(zhPage.agents.map((a) => [a.agent, a]));
  same(zhByAgent.explorer.externalLabel, '已选 1 个');
  same(zhByAgent.oracle.externalLabel, '无');

  const enPage = pageOf(config, enDict);
  const enByAgent = Object.fromEntries(enPage.agents.map((a) => [a.agent, a]));
  same(enByAgent.explorer.externalLabel, '1 selected');
  same(enByAgent.oracle.externalLabel, 'None');
  same(enByAgent.observer.externalLabel, 'All');

  const offline = pageOf(config, enDict, { status: 'ready', value: T.normalizeServiceSnapshot({ connected: [], failures: [] }) });
  same(offline.agents.find((a) => a.agent === 'explorer').externalLabel, 'Not connected');
  assert.equal(enDict.toolsColumn, 'External tools');
  assert.equal(enDict.noUsableTools, 'No usable tools');
});

// ── ticket 12: not-connected guidance card ──────────────────────────────────

test('guidance: with nothing connected the page shows the generic guidance card and triggers lock', async () => {
  const config = T.defaultConfig();
  const offline = pageOf(config, zhDict, { status: 'ready', value: T.normalizeServiceSnapshot({ connected: [], failures: [] }) });
  assert.equal(offline.externalGuidance, true, 'healthy face + zero connected services → guidance on');

  // Fatal (ticket 13-B) hides the card: the label already says 连接异常.
  const fatal = pageOf(config, zhDict, { status: 'error', fatal: true });
  assert.equal(fatal.externalGuidance, false);
  // 13-C narrowed the card to the honest empty state: any error round —
  // fatal or transient — must not advertise 「去配置服务」, and neither
  // must the loading state.
  const transient = pageOf(config, zhDict, { status: 'error' });
  assert.equal(transient.externalGuidance, false, 'failed round: no guidance card');
  const loading = pageOf(config, zhDict, { status: 'loading' });
  assert.equal(loading.externalGuidance, false, 'loading: no guidance card');

  const { view } = await mountSection(offline, zhDict);
  const text = view.container.textContent;
  assert.ok(text.includes(zhDict.notConnectedGuide), 'guidance line points at the host MCP settings');
  assert.ok(text.includes(zhDict.notConnectedHostNote), 'host-reconnect background note present');
  assert.ok(!text.includes('连接器'), 'no integrator-specific wording anywhere');
  for (const agent of T.READ_ONLY_AGENT_IDS) {
    assert.equal(toolsTrigger(view, agent).disabled, true, `${agent} trigger disabled while nothing is connected`);
  }
  await view.unmount();
});

test('guidance: with services connected no guidance card renders', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  const text = view.container.textContent;
  assert.ok(!text.includes(zhDict.notConnectedGuide), 'no guidance while services are connected');
  assert.ok(!text.includes(zhDict.notConnectedHostNote), 'no host note while services are connected');
  await view.unmount();
});

test('connection changes re-derive button + rows without any cached service list', async () => {
  // The derivation is a pure function of (config, services): a snapshot
  // change alone flips the button state and the row set — the subscription
  // just re-runs it (the apply-level wiring re-derives on every store update).
  const config = T.normalizeConfig({
    schemes: [{ id: 'default', specialists: { explorer: { externalTools: ['github'] } } }],
  });
  const before = pageOf(config, zhDict).agents[0];
  same(before.externalLabel, '已选 1 个');

  const dropped = { status: 'ready', value: T.normalizeServiceSnapshot({ connected: [{ id: 'fetch', tools: ['mcp__fetch__fetch_url'] }], failures: [] }) };
  const after = pageOf(config, zhDict, dropped).agents[0];
  same(after.externalLabel, '已选 1 个', 'github dropped off; N is the stored list length (spec H), so the label does not change');
  same(after.externalRows.map((row) => row.id), ['fetch']);

  const backOnline = pageOf(config, zhDict).agents[0];
  same(backOnline.externalLabel, '已选 1 个', 'github reconnects — same pure derivation, no cache to clear');
});

// ── 工具级例外（spec Q5）：per-tool three-state rows inside the popover ─────

test('derivePageState carries per-tool rows onto services with tool detail', () => {
  const config = T.normalizeConfig({
    schemes: [{ id: 'default', specialists: {} }],
    externalToolExceptions: { 'mcp__github__create_issue': 'allow' },
  });
  const rows = pageOf(config, zhDict).agents.find((a) => a.agent === 'explorer').externalRows;
  same(rows.find((row) => row.id === 'github').toolRows, [
    { name: 'mcp__github__list_issues', exception: 'default', defaultReason: 'predicate' },
    { name: 'mcp__github__create_issue', exception: 'allow', defaultReason: 'blocked' },
  ]);
  same(rows.find((row) => row.id === 'docs').toolRows, [], 'a no-detail service has nothing to point at');
});

test('usable rows with tool detail grow a 工具明细 expander; gray and no-detail rows do not', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  const group = await openPopover(view, 'explorer');
  assert.equal(getAllByRole(group, 'button', { name: `github · ${zhDict.toolExceptionsExpand}` }).length, 1, 'github (usable + detail) has the expander');
  assert.equal(getAllByRole(group, 'button', { name: `fetch · ${zhDict.toolExceptionsExpand}` }).length, 1, 'fetch too');
  assert.equal(getAllByRole(group, 'button', { name: `internal · ${zhDict.toolExceptionsExpand}` }).length, 0, 'the write service has no expander');
  assert.equal(getAllByRole(group, 'button', { name: `docs · ${zhDict.toolExceptionsExpand}` }).length, 0, 'the no-detail service has no expander');
  await view.unmount();
});

test('expanding github lists its snapshot tools with the default verdict reasons', async () => {
  const { view } = await mountSection(pageOf(T.defaultConfig(), zhDict), zhDict);
  const group = await openPopover(view, 'explorer');
  await click(getByRole(group, 'button', { name: `github · ${zhDict.toolExceptionsExpand}` }));
  const region = getByRole(group, 'region', { name: `github · ${zhDict.toolExceptionsExpand}` });
  const listIssues = getByRole(region, 'button', { name: `mcp__github__list_issues · ${zhDict.toolStateDefault}` });
  assert.ok(listIssues.textContent.includes(zhDict.toolReasonPredicate), 'the default allow names its reason');
  const createIssue = getByRole(region, 'button', { name: `mcp__github__create_issue · ${zhDict.toolStateDefault}` });
  assert.ok(createIssue.textContent.includes(zhDict.toolReasonBlocked), 'the default deny names its reason');
  assert.equal(getAllByRole(region, 'button').length, 2, 'one three-state button per snapshot tool');
  await view.unmount();
});

test('the three-state button dispatches the next verdict from the stored state', async () => {
  const cycle = async (exceptions) => {
    const config = T.normalizeConfig({
      schemes: [{ id: 'default', specialists: {} }],
      externalToolExceptions: exceptions,
    });
    const { view, calls } = await mountSection(pageOf(config, zhDict), zhDict);
    const group = await openPopover(view, 'explorer');
    await click(getByRole(group, 'button', { name: `github · ${zhDict.toolExceptionsExpand}` }));
    const region = getByRole(group, 'region', { name: `github · ${zhDict.toolExceptionsExpand}` });
    const state = exceptions['mcp__github__create_issue'];
    const word = state === 'allow' ? zhDict.toolStateAllow : state === 'deny' ? zhDict.toolStateDeny : zhDict.toolStateDefault;
    await click(getByRole(region, 'button', { name: `mcp__github__create_issue · ${word}` }));
    await view.unmount();
    return calls;
  };
  same(await cycle({}), [['setToolException', 'mcp__github__create_issue', 'allow']], 'default → allow');
  same(await cycle({ 'mcp__github__create_issue': 'allow' }), [['setToolException', 'mcp__github__create_issue', 'deny']], 'allow → deny');
  same(await cycle({ 'mcp__github__create_issue': 'deny' }), [['setToolException', 'mcp__github__create_issue', null]], 'deny → default');
});

test('an overridden tool shows its state word without the default-reason hint (en too)', async () => {
  const config = T.normalizeConfig({
    schemes: [{ id: 'default', specialists: {} }],
    externalToolExceptions: { 'mcp__github__create_issue': 'deny' },
  });
  const zh = await mountSection(pageOf(config, zhDict), zhDict);
  const zhGroup = await openPopover(zh.view, 'explorer');
  await click(getByRole(zhGroup, 'button', { name: `github · ${zhDict.toolExceptionsExpand}` }));
  const zhRegion = getByRole(zhGroup, 'region', { name: `github · ${zhDict.toolExceptionsExpand}` });
  const zhButton = getByRole(zhRegion, 'button', { name: `mcp__github__create_issue · ${zhDict.toolStateDeny}` });
  assert.ok(!zhButton.textContent.includes(zhDict.toolReasonBlocked), 'no default reason on an override');
  await zh.view.unmount();

  const en = await mountSection(pageOf(config, enDict), enDict);
  const enGroup = await openPopover(en.view, 'explorer', enDict);
  await click(getByRole(enGroup, 'button', { name: `github · ${enDict.toolExceptionsExpand}` }));
  const enRegion = getByRole(enGroup, 'region', { name: `github · ${enDict.toolExceptionsExpand}` });
  getByRole(enRegion, 'button', { name: `mcp__github__create_issue · ${enDict.toolStateDeny}` });
  await en.view.unmount();
});
