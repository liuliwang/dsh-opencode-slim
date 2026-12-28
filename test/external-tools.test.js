// External tools (ticket 05, pure layer): the shared query-class predicate
// (spec F — ticket 08 reuses it), the hardened service snapshot, the four
// button states, the popover rows (gray-out), and the toggle→config mapping.
// Everything here runs against config.js directly; the client mirror of the
// same functions is held to parity in parity.test.js.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MCP_TOOL_PREFIX,
  QUERY_TOOL_PREFIXES,
  READ_ONLY_AGENT_IDS,
  isQueryToolName,
  hasQueryTools,
  normalizeServiceSnapshot,
  usableServiceNames,
  externalToolsState,
  explicitListEqualsUsable,
  serviceRows,
  toggleExternalService,
  normalizeExternalToolExceptions,
  toggleToolException,
  toolDefaultReason,
  staleToolExceptions,
  toolRowsForService,
  applyAction,
  planWrite,
  defaultConfig,
} from '../config.js';

const same = (a, b, message) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), message);

/** The representative live snapshot used across the battery. */
function liveSnapshot() {
  return {
    connected: [
      { id: 'github', tools: [`mcp__github__list_issues`, `mcp__github__create_issue`] },
      { id: 'fetch', tools: [`mcp__fetch__fetch_url`] },
      { id: 'internal', tools: [{ name: 'mcp__internal__deploy_site', readOnly: false }] },
      { id: 'docs', tools: [] },
    ],
    failures: [{ id: 'broken', message: 'connect ECONNREFUSED' }],
  };
}

// ── the shared query-class predicate (spec F) ───────────────────────────────

test('isQueryToolName: query-class verbs after the mcp__ prefix', () => {
  // Every whitelist prefix matches in the bare and the prefixed spelling.
  for (const prefix of QUERY_TOOL_PREFIXES) {
    assert.equal(isQueryToolName(`${prefix}things`), true, `bare ${prefix}*`);
    assert.equal(isQueryToolName(`mcp__svc__${prefix}things`), true, `mcp__svc__${prefix}*`);
  }
  // Case-insensitive on the part after the prefix.
  assert.equal(isQueryToolName(`mcp__GitHub__LIST_issues`), true);
  assert.equal(isQueryToolName('mcp__fetch__Fetch_URL'), true);
  // Spec F's exact underscored prefixes: a bare non-MCP name is the tool
  // part itself, so `find_x`/`lookup_x` pass while `getterFoo` fails.
  assert.equal(isQueryToolName('find_x'), true);
  assert.equal(isQueryToolName('lookup_x'), true);
  assert.equal(isQueryToolName('getterFoo'), false, 'bare verb without the underscore is not query-class');
});

test('isQueryToolName: write-class and malformed names are rejected', () => {
  assert.equal(isQueryToolName('mcp__internal__deploy_site'), false, 'deploy_* is not query-class');
  assert.equal(isQueryToolName('mcp__github__create_issue'), false);
  assert.equal(isQueryToolName('mcp__github__delete_branch'), false);
  assert.equal(isQueryToolName('run_tests'), false, 'verb outside the whitelist');
  assert.equal(isQueryToolName(''), false);
  assert.equal(isQueryToolName('mcp__'), false, 'prefix with no verb left over');
  assert.equal(isQueryToolName(undefined), false, 'non-strings are never query tools');
  assert.equal(isQueryToolName(null), false);
  assert.equal(isQueryToolName(42), false);
  assert.equal(isQueryToolName(['mcp__x__list']), false);
});

test('the prefix constants and the read-only agent directory stay pinned', () => {
  assert.equal(MCP_TOOL_PREFIX, 'mcp__');
  same(READ_ONLY_AGENT_IDS, ['explorer', 'oracle', 'observer']);
  // The whitelist is spec F's nine exact underscored prefixes; the shared
  // constant ticket 08 consumes.
  same(QUERY_TOOL_PREFIXES, ['get_', 'list_', 'search_', 'read_', 'query_', 'find_', 'fetch_', 'describe_', 'lookup_']);
});

test('hasQueryTools: at least one query-class tool decides usability', () => {
  assert.equal(hasQueryTools(['mcp__x__deploy', 'mcp__x__list_files']), true);
  assert.equal(hasQueryTools(['mcp__x__deploy']), false);
  assert.equal(hasQueryTools([]), false);
  assert.equal(hasQueryTools(undefined), false);
  assert.equal(hasQueryTools('mcp__x__list'), false, 'a bare string is not a tool list');
});

// ── service snapshot hardening ──────────────────────────────────────────────

test('normalizeServiceSnapshot: accepts anything, drops malformed entries, keeps order', () => {
  for (const raw of [undefined, null, 42, 'x', [], { connected: 42, failures: null }]) {
    // Ticket 05: the chain-support probe rides the view; absent/undefined
    // degrades to true (older payloads never lock the panel on missing data).
    same(normalizeServiceSnapshot(raw), { connected: [], failures: [], chainSupported: true }, String(raw));
  }
  const view = normalizeServiceSnapshot({
    connected: [
      null,
      42,
      { id: '' },
      { id: 7, tools: ['mcp__x__list'] },
      { id: 'github' },
      { id: 'fetch', tools: ['mcp__fetch__fetch_url', 42, null, '', 'ok_tool'] },
    ],
    failures: [{ id: 'broken' }, { id: 42, message: 'x' }, 'junk', { id: 'b2', message: 7 }],
  });
  same(view, {
    connected: [
      { id: 'github', tools: [] },
      { id: 'fetch', tools: [{ name: 'mcp__fetch__fetch_url', readOnly: null }, { name: 'ok_tool', readOnly: null }] },
    ],
    failures: [{ id: 'broken', message: '' }, { id: 'b2', message: '' }],
    chainSupported: true,
  });
});

test('usableServiceNames: snapshot order; read-only verdicts plus no-detail services', () => {
  same(usableServiceNames(liveSnapshot()), ['github', 'fetch', 'docs'], 'docs has no tool detail → undetermined counts as usable (ticket 13-A); internal lacks query tools');
  same(usableServiceNames(undefined), []);
  same(usableServiceNames({ connected: [{ id: 'only', tools: ['mcp__only__query_data'] }] }), ['only']);
});

// ── the four button states ──────────────────────────────────────────────────

test('externalToolsState: not-connected only while nothing is connected; no-detail services count', () => {
  for (const snapshot of [undefined, null, {}, { connected: [] }]) {
    same(externalToolsState('all', snapshot), { mode: 'not-connected', usable: [], selected: [] });
  }
  // Ticket 13-A: a face whose only entry has no tool detail still shows 全部 —
  // 未连接 is reserved for "nothing connected at all".
  same(externalToolsState('all', { connected: [{ id: 'docs', tools: [] }] }), {
    mode: 'all', usable: ['docs'], selected: [],
  });
  same(externalToolsState('all', liveSnapshot()).mode, 'all', 'liveSnapshot has usable services (docs counts as undetermined)');
});

test('externalToolsState: all / none / partial derive from the stored list vs usable', () => {
  const snapshot = liveSnapshot();
  same(externalToolsState('all', snapshot), { mode: 'all', usable: ['github', 'fetch', 'docs'], selected: [] });
  same(externalToolsState([], snapshot), { mode: 'none', usable: ['github', 'fetch', 'docs'], selected: [] });
  same(externalToolsState(['github'], snapshot), { mode: 'partial', usable: ['github', 'fetch', 'docs'], selected: ['github'] });
  // Spec H: N is the stored list's length — stale names stay stored and count.
  same(externalToolsState(['fetch', 'docs'], snapshot), {
    mode: 'partial', usable: ['github', 'fetch', 'docs'], selected: ['fetch', 'docs'],
  }, 'docs stays stored and counts even though it has no tool detail');
  same(externalToolsState(['ghost'], snapshot), { mode: 'partial', usable: ['github', 'fetch', 'docs'], selected: ['ghost'] }, 'a stale-only list is still partial with N = stored length');
  // Garbage values read as 'all'.
  same(externalToolsState(42, snapshot).mode, 'all');
  same(externalToolsState(null, snapshot).mode, 'all');
  same(externalToolsState(['github', 1], snapshot).mode, 'all', 'a list with a non-string is garbage → all');
});

// ── ticket 31: 勾满 reads 全部 (exact set equality, display only) ───────────

test('explicitListEqualsUsable: exact set equality; stale and new names break it', () => {
  const usable = ['github', 'fetch', 'docs'];
  assert.equal(explicitListEqualsUsable(['github', 'fetch', 'docs'], usable), true, 'exact match → true');
  assert.equal(explicitListEqualsUsable(['docs', 'github', 'fetch'], usable), true, 'order is irrelevant (set semantics)');
  assert.equal(explicitListEqualsUsable(['github', 'github', 'fetch', 'docs'], usable), true, 'duplicates collapse (set semantics)');
  assert.equal(explicitListEqualsUsable(['github', 'fetch', 'ghost'], usable), false, 'a stale stored name breaks equality');
  assert.equal(explicitListEqualsUsable(['github', 'fetch'], usable), false, 'a missing usable service breaks equality');
  // The connectivity scenarios from the ticket: a usable service dropping
  // offline breaks equality; its reconnection restores it; a newly connected
  // usable service (usable grows beyond the snapshot) breaks it again.
  assert.equal(explicitListEqualsUsable(['github', 'fetch', 'docs'], ['github', 'fetch']), false, 'a disconnected usable service breaks equality');
  assert.equal(explicitListEqualsUsable(['github', 'fetch', 'docs'], ['github', 'fetch', 'docs']), true, 'the reconnect restores 全部');
  assert.equal(explicitListEqualsUsable(['github', 'fetch', 'docs'], ['github', 'fetch', 'docs', 'fresh']), false, 'a newly connected usable service breaks equality');
  // Robustness: hostile shapes never throw and never read as equal.
  assert.equal(explicitListEqualsUsable(undefined, usable), false);
  assert.equal(explicitListEqualsUsable(42, usable), false);
  assert.equal(explicitListEqualsUsable(['github', 7], usable), false, 'non-strings are dropped before comparing');
  assert.equal(explicitListEqualsUsable(['github'], 'garbage'), false);
  assert.equal(explicitListEqualsUsable([], []), true);
});

test('ticket 31 stays display-only: checking the last service stores the list, not all', () => {
  // toggleExternalService semantics are unchanged (ticket 05): growing the
  // list to the full usable set stores the complete list — never 'all' — so
  // future services do not join until the user checks them.
  const fullList = toggleExternalService(['github', 'fetch'], 'docs', true, ['github', 'fetch', 'docs']);
  same(fullList, ['github', 'fetch', 'docs']);
  assert.notEqual(fullList, 'all');
  // And externalToolsState keeps its four modes: a checked-full list is
  // still 'partial' (the 全部 reading is the client label derivation).
  same(externalToolsState(['github', 'fetch', 'docs'], liveSnapshot()), {
    mode: 'partial', usable: ['github', 'fetch', 'docs'], selected: ['github', 'fetch', 'docs'],
  });
});

// ── popover rows: gray-out + checked ────────────────────────────────────────

test('serviceRows: every connected service shows, classification, gating and checked state', () => {
  const brief = (rows) => rows.map(({ id, status, usable, checked }) => ({ id, status, usable, checked }));
  same(brief(serviceRows(liveSnapshot(), 'all')), [
    { id: 'github', status: 'read-only', usable: true, checked: false },
    { id: 'fetch', status: 'read-only', usable: true, checked: false },
    { id: 'internal', status: 'write', usable: false, checked: false },
    { id: 'docs', status: 'undetermined', usable: false, checked: false },
  ], 'in all mode the stored value is not an explicit list (the client renders usable rows checked)');
  same(brief(serviceRows(liveSnapshot(), ['github'])), [
    { id: 'github', status: 'read-only', usable: true, checked: true },
    { id: 'fetch', status: 'read-only', usable: true, checked: false },
    { id: 'internal', status: 'write', usable: false, checked: false },
    { id: 'docs', status: 'undetermined', usable: false, checked: false },
  ]);
  same(serviceRows(undefined, ['github']), []);
  same(brief(serviceRows(liveSnapshot(), 42)), [
    { id: 'github', status: 'read-only', usable: true, checked: false },
    { id: 'fetch', status: 'read-only', usable: true, checked: false },
    { id: 'internal', status: 'write', usable: false, checked: false },
    { id: 'docs', status: 'undetermined', usable: false, checked: false },
  ], 'garbage stored values read as all');
  // An explicit policy flips an undecided service to a usable, confirmed row
  // — even a no-detail one (ticket 13-A: the policy outranks undetermined).
  same(
    brief(serviceRows(liveSnapshot(), 'all', { docs: 'read-only' })).at(-1),
    { id: 'docs', status: 'read-only', usable: true, checked: false },
  );
});

// ── toggle → config mapping ─────────────────────────────────────────────────

test('toggleExternalService: checking starts or grows the explicit list', () => {
  same(toggleExternalService('all', 'github', true, ['github', 'fetch']), ['github'], 'all → first pick');
  same(toggleExternalService(['github'], 'fetch', true, ['github', 'fetch']), ['github', 'fetch']);
  assert.equal(toggleExternalService(['github'], 'github', true, ['github', 'fetch']), null, 'already chosen — no-op');
  same(toggleExternalService([], 'docs', true, ['docs']), ['docs'], 'usable comes from the caller, not the snapshot');
});

test('toggleExternalService: unchecking shrinks, and all-mode uncheck seeds the full usable list', () => {
  same(toggleExternalService(['github', 'fetch'], 'github', false, ['github', 'fetch']), ['fetch']);
  same(toggleExternalService(['github'], 'github', false, ['github', 'fetch']), [], 'empty result means 无, stored as []');
  same(toggleExternalService('all', 'github', false, ['github', 'fetch']), ['fetch'], 'all minus one = usable list without it');
  same(toggleExternalService('all', 'github', false, ['github']), [], 'the only usable service unchecked → 无');
  assert.equal(toggleExternalService(['fetch'], 'github', false, ['github', 'fetch']), null, 'not chosen — no-op');
  // Invalid input never throws.
  assert.equal(toggleExternalService('all', '', true, ['a']), null);
  assert.equal(toggleExternalService('all', 'a', 'yes', ['a']), null);
  assert.equal(toggleExternalService('all', null, false, ['a']), null);
  assert.equal(toggleExternalService('all', 'a', true, 'garbage') && true, true, 'non-array usable reads as empty list');
  same(toggleExternalService('all', 'a', true, 'garbage'), ['a']);
});

// ── the selectExternalTools action ──────────────────────────────────────────

test('selectExternalTools writes only read-only agents, shape-validated, snapshot-independent', () => {
  const base = defaultConfig();
  for (const agent of READ_ONLY_AGENT_IDS) {
    const next = applyAction(base, { type: 'selectExternalTools', agent, value: ['github'] });
    assert.notEqual(next, null, `${agent} is writable`);
    same(next.schemes[0].specialists[agent].externalTools, ['github']);
    const back = applyAction(next, { type: 'selectExternalTools', agent, value: 'all' });
    same(back.schemes[0].specialists[agent].externalTools, 'all');
  }
  // designer/fixer keep the fixed 全部 policy.
  for (const agent of ['designer', 'fixer']) {
    assert.equal(applyAction(base, { type: 'selectExternalTools', agent, value: ['github'] }), null, `${agent} is not writable`);
  }
  // Shape-only validation: unknown ids are legal stored values.
  const ghost = applyAction(base, { type: 'selectExternalTools', agent: 'explorer', value: ['ghost-service'] });
  same(ghost.schemes[0].specialists.explorer.externalTools, ['ghost-service']);
  // Hostile shapes are rejected.
  for (const value of [42, null, ['ok', 1], { all: true }, true]) {
    assert.equal(
      applyAction(base, { type: 'selectExternalTools', agent: 'explorer', value }),
      null,
      `value ${JSON.stringify(value)} is invalid`,
    );
  }
  assert.equal(applyAction(base, { type: 'selectExternalTools', agent: 'chief', value: ['x'] }), null);
  assert.equal(applyAction(base, { type: 'selectExternalTools', value: ['x'] }), null);
  assert.equal(applyAction(base, { type: 'selectExternalTools' }), null);
});

test('planWrite emits the same whole-schemes subtree for selectExternalTools', () => {
  const config = defaultConfig();
  const action = { type: 'selectExternalTools', agent: 'oracle', value: ['github', 'fetch'] };
  const ops = planWrite(config, action);
  assert.ok(Array.isArray(ops) && ops.length === 1, 'one volatile-subtree write');
  same(ops[0], { op: 'set', path: ['schemes'], value: applyAction(config, action).schemes });
  assert.equal(planWrite(config, { type: 'selectExternalTools', agent: 'fixer', value: ['x'] }), null);
});

// ── tool-level exceptions: the flat dict, toggles, verdicts, staleness ──────
// Spec: .scratch/external-tool-exceptions/spec.md (Q5 global top-level dict,
// Q6 exact-name verdicts with deny > allow > confirmed > predicate ordering,
// Q7 per-tool three-state rows, Q8 doctor staleness).

test('normalizeExternalToolExceptions: flat allow/deny dict; anything else degrades to {}', () => {
  for (const raw of [undefined, null, 42, 'x', [], true]) {
    same(normalizeExternalToolExceptions(raw), {}, String(raw));
  }
  same(
    normalizeExternalToolExceptions({
      'mcp__github__list_issues': 'allow',
      'mcp__github__create_issue': 'deny',
      '': 'allow', // empty name
      'mcp__x__list': 'ALLOW', // verdicts are case-sensitive
      'mcp__x__search': ' allow ', // no trimming
      'mcp__x__read': true, // boolean verdict
      'mcp__x__query': null, // null verdict
      'mcp__x__find': 'auto', // unknown verdict
      'mcp__x__fetch': 'allow', // kept
    }),
    {
      'mcp__github__list_issues': 'allow',
      'mcp__github__create_issue': 'deny',
      'mcp__x__fetch': 'allow',
    },
  );
  const input = { 'mcp__a__t': 'allow' };
  assert.notEqual(normalizeExternalToolExceptions(input), input, 'always a new object');
});

test('toggleToolException: set allow/deny, clear back to default; null on invalid input', () => {
  same(toggleToolException({}, 'mcp__github__create_issue', 'allow'), { 'mcp__github__create_issue': 'allow' });
  same(
    toggleToolException({ 'mcp__github__create_issue': 'allow' }, 'mcp__github__create_issue', 'deny'),
    { 'mcp__github__create_issue': 'deny' },
    'flip replaces the verdict',
  );
  same(toggleToolException({ 'mcp__github__create_issue': 'deny' }, 'mcp__github__create_issue', null), {}, 'clear removes the key');
  same(toggleToolException(undefined, 'mcp__a__t', 'allow'), { 'mcp__a__t': 'allow' }, 'tolerates a missing dict');
  same(toggleToolException({ other: 'allow' }, 'mcp__a__t', 'deny'), { other: 'allow', 'mcp__a__t': 'deny' });
  // No-ops return null; callers keep the stored dict unchanged.
  assert.equal(toggleToolException({}, '', 'allow'), null);
  assert.equal(toggleToolException({}, 'mcp__a__t', 'bogus'), null);
  assert.equal(toggleToolException({}, 42, 'allow'), null);
  assert.equal(toggleToolException({}, 'mcp__a__t', undefined), null, 'undefined is not a clear signal (strict null)');
});

test('toolDefaultReason: policy > always > predicate > blocked; non-MCP names read null', () => {
  assert.equal(toolDefaultReason('mcp__github__list_issues', 'github', {}), 'predicate');
  assert.equal(toolDefaultReason('mcp__github__create_issue', 'github', {}), 'blocked');
  assert.equal(toolDefaultReason('mcp__context7__resolve-library-id', 'context7', {}), 'always');
  assert.equal(toolDefaultReason('mcp__docs__anything', 'docs', { docs: 'read-only' }), 'policy');
  assert.equal(toolDefaultReason('mcp__context7__resolve-library-id', 'context7', { context7: 'read-only' }), 'policy', 'policy outranks always');
  assert.equal(toolDefaultReason('read', 'github', {}), null, 'builtin candidates are out of scope');
  assert.equal(toolDefaultReason(undefined, 'github', {}), null);
  assert.equal(toolDefaultReason('mcp__internal__deploy_site', 'internal', {}), 'blocked');
});

test('staleToolExceptions: missing-service / missing-tool / no-detail kinds, input order kept', () => {
  const exceptions = {
    'mcp__github__list_issues': 'deny', // alive
    'mcp__ghost__probe': 'allow', // service gone → missing-service
    'mcp__fetch__fetch_v2': 'deny', // service alive, tool gone → missing-tool
    'mcp__docs__anything': 'allow', // no-detail service → no-detail
    'mcp__fetch__fetch_url': 'allow', // alive
  };
  same(staleToolExceptions(exceptions, liveSnapshot()), [
    { name: 'mcp__ghost__probe', verdict: 'allow', kind: 'missing-service' },
    { name: 'mcp__fetch__fetch_v2', verdict: 'deny', kind: 'missing-tool' },
    { name: 'mcp__docs__anything', verdict: 'allow', kind: 'no-detail' },
  ]);
  same(staleToolExceptions(undefined, liveSnapshot()), []);
  same(
    staleToolExceptions({ 'mcp__x__t': 'allow' }, undefined),
    [{ name: 'mcp__x__t', verdict: 'allow', kind: 'missing-service' }],
    'no snapshot → everything is missing-service',
  );
  same(
    staleToolExceptions({ plain_tool: 'allow' }, liveSnapshot()),
    [{ name: 'plain_tool', verdict: 'allow', kind: 'missing-service' }],
    'a name that does not parse as mcp__<service>__<tool> falls under missing-service',
  );
});

test('toolRowsForService: per-tool exception state and default reason, snapshot order', () => {
  const entry = {
    id: 'github',
    tools: [
      { name: 'mcp__github__list_issues', readOnly: null },
      { name: 'mcp__github__create_issue', readOnly: null },
    ],
  };
  same(toolRowsForService(entry, {}, { 'mcp__github__create_issue': 'allow' }), [
    { name: 'mcp__github__list_issues', exception: 'default', defaultReason: 'predicate' },
    { name: 'mcp__github__create_issue', exception: 'allow', defaultReason: 'blocked' },
  ]);
  same(toolRowsForService({ id: 'docs', tools: [] }, {}, {}), [], 'no tool detail → no rows');
  same(toolRowsForService(undefined, {}, {}), []);
  // A garbage exception dict degrades to all-default rows; a confirmed policy
  // flips every reason.
  same(toolRowsForService(entry, { github: 'read-only' }, 42), [
    { name: 'mcp__github__list_issues', exception: 'default', defaultReason: 'policy' },
    { name: 'mcp__github__create_issue', exception: 'default', defaultReason: 'policy' },
  ]);
});

test('setToolException writes the top-level dict; planWrite emits one volatile-subtree op', () => {
  const base = defaultConfig();
  const next = applyAction(base, { type: 'setToolException', name: 'mcp__github__create_issue', verdict: 'allow' });
  assert.notEqual(next, null);
  same(next.externalToolExceptions, { 'mcp__github__create_issue': 'allow' });
  // Accumulate, flip and clear on top of a stored dict.
  const flip = applyAction(next, { type: 'setToolException', name: 'mcp__github__create_issue', verdict: 'deny' });
  same(flip.externalToolExceptions, { 'mcp__github__create_issue': 'deny' });
  const clear = applyAction(flip, { type: 'setToolException', name: 'mcp__github__create_issue', verdict: null });
  same(clear.externalToolExceptions, {});
  // Invalid inputs are rejected.
  assert.equal(applyAction(base, { type: 'setToolException', name: '', verdict: 'allow' }), null);
  assert.equal(applyAction(base, { type: 'setToolException', name: 'mcp__a__t', verdict: 'yes' }), null);
  assert.equal(applyAction(base, { type: 'setToolException', verdict: 'allow' }), null);
  // The write plan replaces the whole volatile subtree.
  const ops = planWrite(base, { type: 'setToolException', name: 'mcp__a__t', verdict: 'deny' });
  same(ops, [{ op: 'set', path: ['externalToolExceptions'], value: { 'mcp__a__t': 'deny' } }]);
});
