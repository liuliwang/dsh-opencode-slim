// A-layer tests for the main-session LLM fallback chain (ADR 0013, tickets
// 01/02). The pure route state machine (route keys, ordering, in-round dedup,
// exhaustion) is tested directly; the two waterfall listeners are tested as
// thin adapters over a fake host context that records reroutes and lets the
// test drive `agent/request-finish` and `llm/stream` by hand. The loop-marker
// helpers arrive through the same injection seam production uses.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  chainExhaustedError,
  concreteChainOf,
  createRoundState,
  decideNextRoute,
  recordTrailHop,
  routeKeyOf,
  routeLabelOf,
  trailTextOf,
  wireFallbackChain,
} from '../fallback-chain.js';
import { createFallbackStore } from '../fallback-store.js';
import { volatileConfig } from './helpers/volatile-config.js';

// Test capability: mirrors the host's two helpers on an own marker key so the
// tests never depend on the real host tree.
const capability = {
  isAgentLoopRequest: (options) => options?.__loop === true,
  markAgentLoopRequest: (options) => Object.freeze({ ...options, __loop: true }),
};

// The volatile-shaped fixture CODING_STANDARDS rule 4 requires: face-level
// tests feed refs, never a bare object.
function fakeConfig(values) {
  return volatileConfig({ enabled: true, activeScheme: 'default', schemes: [], mainFallbacks: [], ...values });
}

function fakeHost() {
  const listeners = new Map();
  const reroutes = [];
  const warnings = [];
  const disposers = [];
  const sink = (options) => {
    reroutes.push(options);
    return { __stream: options };
  };
  const ctx = {
    logger: { warn: (message) => warnings.push(message) },
    llm: {
      // The production llm.stream re-enters the llm/stream waterfall (the
      // reroute clone re-dispatch must pass the listeners again, which is
      // what overwrites the ticket 08 observation with the backup's key),
      // so the fake mirrors that: dispatch, then the sink as next().
      stream: (options) => dispatch('llm/stream', options, () => sink(options)),
    },
    on(event, handler, options) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push({ handler, options });
      return () => {
        const list = listeners.get(event);
        const at = list.findIndex((entry) => entry.handler === handler);
        if (at !== -1) list.splice(at, 1);
      };
    },
    effect(fn) {
      disposers.push(fn());
    },
  };
  const dispatch = (event, payload, next) => {
    const list = listeners.get(event) ?? [];
    if (list.length === 0) return next === undefined ? undefined : next();
    return list[0].handler(payload, next ?? (() => 'PASSTHROUGH'));
  };
  return {
    ctx,
    listeners,
    reroutes,
    warnings,
    disposers,
    stream: (options, next) => dispatch('llm/stream', options, next),
    finish: (payload, next) => dispatch('agent/request-finish', payload, next),
    sessionEvent: (session, event) => dispatch('session/event', session, event),
  };
}

async function wired(mainFallbacks, values = {}) {
  const host = fakeHost();
  const result = await wireFallbackChain(host.ctx, fakeConfig({ mainFallbacks, ...values }), capability);
  return { ...host, result };
}

function loopOptions(provider = 'primary', model = 'pm', reasoningEffort = 'high') {
  return Object.freeze({ sessionId: 'main-1', provider, model, reasoningEffort, __loop: true });
}

function finishPayload(agent, config, failure, extra = {}) {
  return { turn: 0, step: 0, config, reason: { kind: 'error', failure }, agent, ...extra };
}

function fakeAgent(events, { parentSession } = {}) {
  return {
    session: {
      id: 'main-1',
      header: parentSession === undefined ? {} : { parentSession },
      append: (type, data) => events.push({ type, data }),
    },
  };
}

// Drives one full failure hop: the error finish returns the retry decision and
// runs its beforeResend (the host does this between finish and re-dispatch).
function hop(host, agent, config, failure, extra = {}) {
  const decision = host.finish(finishPayload(agent, config, failure, extra));
  assert.equal(decision.kind, 'retry');
  decision.beforeResend();
  return decision;
}

// ── pure route state machine ──────────────────────────────────────────────────

test('routeKeyOf and routeLabelOf: effort default collapses, shape-clamped', () => {
  assert.equal(routeKeyOf({ provider: 'p', model: 'm', effort: 'default' }), 'p\u0000m\u0000default');
  assert.equal(routeKeyOf({ provider: 'p', model: 'm', effort: undefined }), routeKeyOf({ provider: 'p', model: 'm' }));
  assert.equal(routeKeyOf({ provider: 'p', model: 'm', effort: 'high' }), 'p\u0000m\u0000high');
  assert.equal(routeLabelOf({ provider: 'p', model: 'm', effort: 'default' }), 'p/m');
  assert.equal(routeLabelOf({ provider: 'p', model: 'm', effort: 'high' }), 'p/m(high)');
  assert.equal(routeLabelOf(null), '?/?');
  assert.equal(routeKeyOf('garbage'), '\u0000\u0000default');
});

test('decideNextRoute walks the stored order, skips entries already tried, dedupes in round', () => {
  const chain = [
    { provider: 'p1', model: 'm1', effort: 'default' },
    { provider: 'p2', model: 'm2', effort: 'default' },
    { provider: 'p1', model: 'm1', effort: 'default' }, // duplicate of entry 0
    { provider: 'p3', model: 'm3', effort: 'high' },
  ];
  const state = createRoundState(chain, 'primary\u0000pm\u0000default');
  assert.deepEqual(decideNextRoute(state), { kind: 'reroute', index: 0, route: chain[0] });
  assert.deepEqual(decideNextRoute(state), { kind: 'reroute', index: 1, route: chain[1] });
  // The duplicate is already tried — the walk jumps to entry 3.
  assert.deepEqual(decideNextRoute(state), { kind: 'reroute', index: 3, route: chain[3] });
  assert.deepEqual(decideNextRoute(state), { kind: 'exhausted' });
  assert.equal(state.exhausted, true);
  // Exhaustion is sticky within the round.
  assert.deepEqual(decideNextRoute(state), { kind: 'exhausted' });
});

test('decideNextRoute never re-picks an entry identical to the primary', () => {
  const chain = [
    { provider: 'primary', model: 'pm', effort: 'high' }, // identical to the primary route
    { provider: 'p1', model: 'm1', effort: 'default' },
  ];
  const state = createRoundState(chain, 'primary\u0000pm\u0000high');
  assert.deepEqual(decideNextRoute(state), { kind: 'reroute', index: 1, route: chain[1] });
  assert.deepEqual(decideNextRoute(state), { kind: 'exhausted' });
});

test('recordTrailHop / trailTextOf / chainExhaustedError carry the full trail', () => {
  const chain = [{ provider: 'p1', model: 'm1', effort: 'default' }];
  const state = createRoundState(chain, 'primary\u0000pm\u0000default');
  recordTrailHop(state, { provider: 'primary', model: 'pm', effort: 'high' }, { code: 'E1', message: 'boom' });
  recordTrailHop(state, chain[0], { code: 'E2', message: 'kaputt' });
  assert.equal(trailTextOf(state), 'primary/pm(high) → p1/m1');
  const error = chainExhaustedError(state);
  assert.equal(error.name, 'FallbackChainExhausted');
  assert.match(error.message, /主会话备用链已全部失败/);
  assert.match(error.message, /primary\/pm\(high\) → p1\/m1/);
  assert.match(error.message, /E2: kaputt/);
});

test('concreteChainOf: live snapshot fields, placeholders skipped, hostile shapes empty', () => {
  const snapshot = { enabled: true, activeScheme: 'default', schemes: [], mainFallbacks: [
    { provider: '', model: '', effort: 'default' },
    { provider: 'p1', model: 'm1', effort: 'high' },
  ] };
  assert.deepEqual(concreteChainOf(snapshot), [{ provider: 'p1', model: 'm1', effort: 'high' }]);
  assert.deepEqual(concreteChainOf(null), []);
  assert.deepEqual(concreteChainOf({ enabled: true }), []);
});

// ── waterfall wiring (thin adapters) ─────────────────────────────────────────

test('wireFallbackChain: unsupported context or capability wires nothing', async () => {
  const bare = fakeHost();
  delete bare.ctx.on;
  assert.deepEqual(await wireFallbackChain(bare.ctx, fakeConfig({}), capability), { supported: false });
  const host = fakeHost();
  assert.deepEqual(await wireFallbackChain(host.ctx, fakeConfig({}), {}), { supported: false });
  assert.equal(host.listeners.size, 0);
});

test('wireFallbackChain: master off or no concrete entries — dispatches pass straight through', async () => {
  const off = await wired([{ provider: 'p1', model: 'm1', effort: 'default' }], { enabled: false });
  assert.deepEqual(off.result, { supported: true });
  assert.equal(off.stream(loopOptions(), () => 'NEXT'), 'NEXT');
  const empty = await wired([{ provider: '', model: '', effort: 'default' }]);
  assert.equal(empty.stream(loopOptions(), () => 'NEXT'), 'NEXT');
  const missing = await wired([]);
  const agent = fakeAgent([]);
  assert.equal(missing.finish(finishPayload(agent, loopOptions(), { code: 'x', message: 'y' }), () => 'NEXT'), 'NEXT');
  assert.equal(missing.finish(finishPayload(agent, loopOptions(), { code: 'x', message: 'y' }, { turn: 1 }), () => 'NEXT'), 'NEXT');
});

test('wireFallbackChain: subagent sessions and non-loop dispatches never reroute', async () => {
  const host = await wired([{ provider: 'p1', model: 'm1', effort: 'default' }]);
  const child = fakeAgent([], { parentSession: 'root-9' });
  assert.equal(host.finish(finishPayload(child, loopOptions(), { code: 'E', message: 'x' }), () => 'NEXT'), 'NEXT');
  assert.equal(host.reroutes.length, 0);
  // A non-loop dispatch (session title, compaction) with pending state set
  // must not consume it.
  const events = [];
  const main = fakeAgent(events);
  hop(host, main, loopOptions(), { code: 'E', message: 'x' });
  assert.equal(host.stream({ sessionId: 'main-1', provider: 'x', model: 'y' }, () => 'NEXT'), 'NEXT');
  assert.equal(host.reroutes.length, 0);
  // …and the pending reroute is still consumed by the next loop dispatch.
  const out = host.stream(loopOptions());
  assert.equal(host.reroutes.length, 1);
  assert.equal(host.reroutes[0].provider, 'p1');
  assert.equal(out.__stream.provider, 'p1');
});

test('wireFallbackChain: the round walks every route in order, then fails honestly (ADR 0013)', async () => {
  const host = await wired([
    { provider: '', model: '', effort: 'default' },        // placeholder — skipped
    { provider: 'bk1', model: 'bm1', effort: 'default' },
    { provider: 'bk2', model: 'bm2', effort: 'high' },
  ]);
  const events = [];
  const agent = fakeAgent(events);
  const primary = loopOptions();

  // Hop 1: primary fails → reroute to bk1 (index 0 in the CONCRETE chain).
  hop(host, agent, primary, { code: 'timeout', message: 'primary down' });
  const leg1 = host.stream(loopOptions());
  assert.equal(host.reroutes.length, 1);
  assert.deepEqual(
    { provider: host.reroutes[0].provider, model: host.reroutes[0].model, reasoningEffort: host.reroutes[0].reasoningEffort },
    { provider: 'bk1', model: 'bm1', reasoningEffort: undefined },
  );
  assert.equal(capability.isAgentLoopRequest(host.reroutes[0]), true);
  assert.equal(leg1.__stream.provider, 'bk1');

  // Hop 2: bk1 fails → reroute to bk2, effort tier carried.
  hop(host, agent, primary, { code: 'timeout', message: 'bk1 down' });
  host.stream(loopOptions());
  assert.equal(host.reroutes[1].provider, 'bk2');
  assert.equal(host.reroutes[1].reasoningEffort, 'high');

  // Hop 3: bk2 fails → chain exhausted → the next dispatch throws the trail.
  const decision = host.finish(finishPayload(agent, primary, { code: 'quota', message: 'bk2 out' }));
  assert.equal(decision.kind, 'retry');
  decision.beforeResend();
  assert.throws(() => host.stream(loopOptions()), (error) => {
    assert.equal(error.name, 'FallbackChainExhausted');
    assert.match(error.message, /primary\/pm\(high\) → bk1\/bm1 → bk2\/bm2\(high\)/);
    assert.match(error.message, /quota: bk2 out/);
    return true;
  });

  // The trail events exist and carry from/to routes plus the failure reason.
  assert.deepEqual(events.map((event) => event.type), ['llm/chain-fallback', 'llm/chain-fallback', 'llm/chain-exhausted']);
  assert.deepEqual(events[0].data, {
    turn: 0,
    step: 0,
    from: { provider: 'primary', model: 'pm', effort: 'high' },
    to: { provider: 'bk1', model: 'bm1', effort: 'default' },
    reason: { code: 'timeout', message: 'primary down' },
  });

  // After exhaustion the round is gone: a fresh dispatch passes through and a
  // new failure starts a fresh round from the top.
  assert.equal(host.stream(loopOptions(), () => 'NEXT'), 'NEXT');
  const eventsBefore = events.length;
  // The retry after exhaustion arrives on a later turn (the exhaust leg
  // killed the step), so the same-step ping-pong guard does not apply.
  hop(host, agent, primary, { code: 'timeout', message: 'again' }, { turn: 1 });
  host.stream(loopOptions());
  assert.equal(host.reroutes[host.reroutes.length - 1].provider, 'bk1');
  assert.equal(events.length, eventsBefore + 1);
});

test('wireFallbackChain: the sentinel failure never starts a new round (no exhaust ping-pong)', async () => {
  const host = await wired([{ provider: 'bk1', model: 'bm1', effort: 'default' }]);
  const events = [];
  const agent = fakeAgent(events);
  const primary = loopOptions();
  hop(host, agent, primary, { code: 'E', message: 'x' });
  host.stream(loopOptions()); // consume: the bk1 leg runs
  const decision = host.finish(finishPayload(agent, primary, { code: 'E', message: 'x' }));
  decision.beforeResend();
  assert.throws(() => host.stream(loopOptions()));
  // A host re-entering request-finish with our sentinel as the failure must
  // pass straight through, in either detection shape.
  assert.equal(host.finish(finishPayload(agent, primary, { name: 'FallbackChainExhausted', message: 'trail' }), () => 'NEXT'), 'NEXT');
  assert.equal(host.finish(finishPayload(agent, primary, { code: 'z', message: 'w' }, { turn: 0, step: 0 }), () => 'NEXT'), 'NEXT');
  assert.equal(events.length, 2); // one fallback + one exhausted, no new round
});

test('wireFallbackChain: turn boundaries reset the round — stale pending cannot reroute', async () => {
  const host = await wired([{ provider: 'bk1', model: 'bm1', effort: 'default' }]);
  const agent = fakeAgent([]);
  hop(host, agent, loopOptions(), { code: 'E', message: 'x' });
  host.sessionEvent(agent.session, { type: 'turn/start' });
  assert.equal(host.stream(loopOptions(), () => 'NEXT'), 'NEXT');
  // session/disposed cleans up the same way.
  hop(host, agent, loopOptions(), { code: 'E', message: 'x' });
  host.sessionEvent(agent.session, { type: 'session/disposed' });
  assert.equal(host.stream(loopOptions(), () => 'NEXT'), 'NEXT');
});

test('wireFallbackChain: aborts, successes and a mid-round master-off end the round', async () => {
  const host = await wired([{ provider: 'bk1', model: 'bm1', effort: 'default' }]);
  const agent = fakeAgent([]);
  const primary = loopOptions();
  // A user abort ends the round without touching the chain.
  assert.equal(host.finish({ turn: 0, step: 0, config: primary, reason: { kind: 'aborted', reason: 'user' }, agent }, () => 'NEXT'), 'NEXT');
  assert.equal(host.stream(loopOptions(), () => 'NEXT'), 'NEXT');
  // A cancel landing between beforeResend and the re-dispatch kills the
  // pending reroute: the next dispatch passes through.
  hop(host, agent, primary, { code: 'E', message: 'x' });
  assert.equal(host.finish({ turn: 0, step: 0, config: primary, reason: { kind: 'aborted', reason: 'user' }, agent }, () => 'NEXT'), 'NEXT');
  assert.equal(host.stream(loopOptions(), () => 'NEXT'), 'NEXT');
  // A success finish ('stop') ends the round too.
  assert.equal(host.finish({ turn: 0, step: 0, config: primary, reason: { kind: 'stop' }, agent }, () => 'NEXT'), 'NEXT');

  // Mid-round master-off: the settings flip lands between legs, read
  // through a mutable ref like a real volatile field.
  let masterOn = true;
  const live = {
    enabled: { get: () => masterOn },
    activeScheme: { get: () => 'default' },
    schemes: { get: () => [] },
    mainFallbacks: { get: () => [{ provider: 'bk1', model: 'bm1', effort: 'default' }] },
  };
  const host2 = fakeHost();
  await wireFallbackChain(host2.ctx, live, capability);
  const agent2 = fakeAgent([]);
  hop(host2, agent2, primary, { code: 'E', message: 'x' });
  host2.stream(loopOptions()); // the bk1 leg runs
  masterOn = false;
  assert.equal(host2.finish(finishPayload(agent2, primary, { code: 'E', message: 'x' }), () => 'NEXT'), 'NEXT');
  assert.equal(host2.reroutes.length, 1); // no second leg, no exhaust leg
  // Turning the master back on starts a fresh round on the next failure.
  masterOn = true;
  const events2 = [];
  hop(host2, fakeAgent(events2), primary, { code: 'E', message: 'x' }, { turn: 1 });
  host2.stream(loopOptions());
  assert.equal(host2.reroutes.length, 2);
  assert.deepEqual(events2.map((event) => event.type), ['llm/chain-fallback']);
});

test('wireFallbackChain: plain-object configs (tests, minimal fake hosts) work too', async () => {
  const host = fakeHost();
  const plain = { enabled: true, activeScheme: 'default', schemes: [], mainFallbacks: [{ provider: 'p1', model: 'm1', effort: 'default' }] };
  assert.deepEqual(await wireFallbackChain(host.ctx, plain, capability), { supported: true });
  const agent = fakeAgent([]);
  hop(host, agent, loopOptions(), { code: 'E', message: 'x' });
  host.stream(loopOptions()); // the reroute happens on the retry dispatch
  assert.equal(host.reroutes[0].provider, 'p1');
});

test('wireFallbackChain: the plugin teardown unregisters every listener', async () => {
  const host = await wired([{ provider: 'bk1', model: 'bm1', effort: 'default' }]);
  assert.deepEqual(host.result, { supported: true });
  assert.equal(host.listeners.get('llm/stream').length, 1);
  assert.equal(host.listeners.get('agent/request-finish').length, 1);
  assert.equal(host.listeners.get('session/event').length, 1);
  for (const dispose of host.disposers) dispose();
  assert.equal(host.listeners.get('llm/stream').length, 0);
  assert.equal(host.listeners.get('agent/request-finish').length, 0);
  assert.equal(host.listeners.get('session/event').length, 0);
});

// ── ticket 08: the conversation-route observation ───────────────────────────

test('ticket 08: a completed main-session turn stamps the conversation route', async () => {
  const store = createFallbackStore();
  const captures = [];
  const host = fakeHost();
  await wireFallbackChain(
    host.ctx,
    fakeConfig({ mainFallbacks: [{ provider: 'bk1', model: 'bm1', effort: 'default' }] }),
    capability,
    store,
    { onConversationCapture: (route) => captures.push(route) },
  );
  assert.equal(store.readConversationRoute(), null, 'nothing observed before the first completed turn');

  // A clean turn: the LOOP dispatch runs, then the request finishes
  // successfully with the same identity → the route lands in the store and
  // the snapshot hook fires with the clamped observation.
  const primary = loopOptions();
  host.stream(primary);
  host.finish({ turn: 0, step: 0, config: primary, reason: { kind: 'stop' }, agent: fakeAgent([]) });
  const route = store.readConversationRoute();
  assert.deepEqual(
    { provider: route?.provider, model: route?.model, effort: route?.effort },
    { provider: 'primary', model: 'pm', effort: 'high' },
  );
  assert.equal(typeof route?.at, 'string');
  assert.deepEqual(captures, [route], 'the watch-loop hook sees exactly the clamped observation');

  // The next clean turn overwrites (last observation wins, not a log).
  host.finish({ turn: 1, step: 0, config: primary, reason: { kind: 'stop' }, agent: fakeAgent([]) }, () => 'NEXT');
  assert.equal(store.readConversationRoute(), route, 'a finish without a loop dispatch behind it never re-stamps');
});

test('ticket 08: subagents, aborted turns and reroute turns never re-stamp', async () => {
  const store = createFallbackStore();
  const host = fakeHost();
  await wireFallbackChain(
    host.ctx,
    fakeConfig({ mainFallbacks: [{ provider: 'bk1', model: 'bm1', effort: 'default' }] }),
    capability,
    store,
  );
  const primary = loopOptions();
  // Seed one good observation so every "no stamp" below is visible.
  host.stream(primary);
  host.finish({ turn: 0, step: 0, config: primary, reason: { kind: 'stop' }, agent: fakeAgent([]) });
  const seed = store.readConversationRoute();
  assert.notEqual(seed, null);

  // Subagent success: the parent header skips the capture entirely.
  const child = fakeAgent([], { parentSession: 'root-9' });
  host.stream({ ...primary, sessionId: 'child-1' });
  host.finish({ turn: 0, step: 0, config: { ...primary, sessionId: 'child-1' }, reason: { kind: 'stop' }, agent: child });
  assert.equal(store.readConversationRoute(), seed, 'subagent turns stay out of the conversation route');

  // Aborted main turn: interrupted, the next completed turn re-observes.
  host.stream(primary);
  host.finish({ turn: 0, step: 0, config: primary, reason: { kind: 'aborted', reason: 'user' }, agent: fakeAgent([]) });
  assert.equal(store.readConversationRoute(), seed, 'aborts never stamp');

  // A reroute turn: the retry dispatch carries the backup identity (observed
  // is overwritten), while the finish still reports the primary — the
  // mismatch excludes the turn, so a backup-assisted turn never lies about
  // what the next conversation will use.
  hop(host, fakeAgent([]), primary, { code: 'E', message: 'x' });
  host.stream(loopOptions()); // the bk1 leg runs (observed = backup key)
  host.finish({ turn: 1, step: 0, config: primary, reason: { kind: 'stop' }, agent: fakeAgent([]) });
  assert.equal(store.readConversationRoute(), seed, 'reroute turns do not re-stamp');
});

test('ticket 08: a throwing store or hook degrades the capture without touching the turn', async () => {
  const captures = [];
  const host = fakeHost();
  const store = {
    noteConversationRoute: () => { throw new Error('store down'); },
    readConversationRoute: () => null,
  };
  await wireFallbackChain(
    host.ctx,
    fakeConfig({ mainFallbacks: [{ provider: 'bk1', model: 'bm1', effort: 'default' }] }),
    capability,
    store,
    { onConversationCapture: () => { throw new Error('hook down'); } },
  );
  const primary = loopOptions();
  host.stream(primary);
  const events = [];
  host.finish({ turn: 0, step: 0, config: primary, reason: { kind: 'stop' }, agent: fakeAgent(events) }, () => 'NEXT');
  assert.deepEqual(host.warnings.filter((message) => message.includes('conversation capture failed')).length, 1, 'the capture failure is logged once');
  assert.equal(events.length, 0, 'the finish passes through untouched');
  assert.deepEqual(captures, []);
});
