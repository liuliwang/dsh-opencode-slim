// Main-session fallback chain (ADR 0013, tickets 01/02) — the conversation-
// turn model call falls through the configured backup routes when the primary
// one fails.
//
// Mechanism (retry-driven reroute, read off the 0.3.0 host sources — see the
// 依据 section of ADR 0013): a listener pair over two host waterfalls, both
// thin adapters; every decision lives in the pure route state machine below.
//
//   * `agent/request-finish` fires after EVERY attempt of the agent loop. On a
//     terminal `error` finish of a parent-less session the core picks the next
//     chain route and the listener returns the host's retry decision whose
//     `beforeResend` writes the pending-reroute index (abort-safe: the host
//     re-checks the signal after it). Every hop appends a non-surface
//     `llm/chain-fallback` timeline event.
//   * `llm/stream` then sees the retry's fresh dispatch with the pending index
//     and re-dispatches it to that route through `ctx.llm.stream` on a cloned,
//     re-marked agent-loop envelope (the intercept semantics — ADR 0006's
//     session-title precedent). A dispatch with no pending state passes
//     straight through; a pending 'exhaust' marker throws the sentinel
//     chain-exhausted error instead of dispatching anything (no extra network
//     call) — the step fails with a message carrying the whole tried-route
//     trail. That throw uses the host's intentional middleware-throw semantics
//     (listener failures stay thrown; only adapter-terminal failures convert
//     into error finishes).
//
// Each route leg is its own loop attempt, so the client (which renders per
// attempt) discards the partial view and the backup regenerates from scratch
// — the ADR's 「已流出的文字消失、换模型重新流」. Failed legs settle as the
// host's own non-surface assistant/attempt records for free.
//
// Scope guards: only parent-less sessions (the main session) and only
// agent-loop-marked requests; title generation, compaction and every
// subagent session stay on the primary route. The chain never sticks: every
// round starts from the session's current selection, and each round captures
// its chain from the live config at creation (a settings write mid-round
// applies from the next round on).

import { isConcreteFallback, normalizeMainFallbacks } from './config.js';
import { liveConfigSnapshot } from './delegation.js';

// ── pure route state machine ────────────────────────────────────────────────

/** Stable route identity: provider/model/effort with an empty effort → 'default'. */
export function routeKeyOf(route) {
  const provider = typeof route?.provider === 'string' ? route.provider : '';
  const model = typeof route?.model === 'string' ? route.model : '';
  const effort = typeof route?.effort === 'string' && route.effort !== '' ? route.effort : 'default';
  return `${provider}\u0000${model}\u0000${effort}`;
}

/** Human-readable route label for events and the exhaustion error. */
export function routeLabelOf(route) {
  const provider = typeof route?.provider === 'string' ? route.provider : '?';
  const model = typeof route?.model === 'string' ? route.model : '?';
  const effort = typeof route?.effort === 'string' && route.effort !== '' ? route.effort : 'default';
  return effort === 'default' ? `${provider}/${model}` : `${provider}/${model}(${effort})`;
}

/** Shape-clamped copy of a route (never trusts the input). */
export function normalizeRoute(route) {
  return {
    provider: typeof route?.provider === 'string' ? route.provider : '',
    model: typeof route?.model === 'string' ? route.model : '',
    effort: typeof route?.effort === 'string' && route.effort !== '' ? route.effort : 'default',
  };
}

/** Clamped {code, message} summary of an llm failure (never trusts the input). */
function failureSummaryOf(failure) {
  return {
    code: typeof failure?.code === 'string' ? failure.code : '',
    message: typeof failure?.message === 'string' ? failure.message : '',
  };
}

/**
 * One in-flight round: created at the round's first failure, deleted on
 * success / abort / turn or step boundary / disposal. `chain` is the
 * concrete-route snapshot captured at creation (a settings write mid-round
 * applies from the next round on); `primaryKey` enters `triedKeys` right away
 * so entries identical to the current selection are never picked.
 */
export function createRoundState(chain, primaryKey) {
  return {
    chain,
    primaryKey,
    currentKey: primaryKey,
    triedKeys: new Set([primaryKey]),
    trail: [],
    exhausted: false,
    pending: null,
  };
}

/**
 * Pick the next route after one more failure. Candidates are the chain
 * entries not yet tried this round (an entry identical to the round's primary
 * is tried from the start). Marks the winner tried, moves `currentKey` onto
 * it and returns { kind: 'reroute', index, route }; when nothing is left
 * flips `exhausted` and returns { kind: 'exhausted' }.
 */
export function decideNextRoute(state) {
  for (let index = 0; index < state.chain.length; index++) {
    const route = state.chain[index];
    const key = routeKeyOf(route);
    if (state.triedKeys.has(key)) continue;
    state.triedKeys.add(key);
    state.currentKey = key;
    return { kind: 'reroute', index, route };
  }
  state.exhausted = true;
  return { kind: 'exhausted' };
}

/** The route object of the leg that just failed (key-tracked by the round). */
function failedRouteOf(state, callConfig) {
  if (state.currentKey === state.primaryKey) {
    return normalizeRoute({ provider: callConfig?.provider, model: callConfig?.model, effort: callConfig?.reasoningEffort });
  }
  for (const route of state.chain) {
    if (routeKeyOf(route) === state.currentKey) return normalizeRoute(route);
  }
  return normalizeRoute(null);
}

/** Append one trail hop ({route, code, message}) for the exhaustion error. */
export function recordTrailHop(state, route, failure) {
  state.trail.push({
    route: normalizeRoute(route),
    code: typeof failure?.code === 'string' ? failure.code : '',
    message: typeof failure?.message === 'string' ? failure.message : '',
  });
}

/** The trail as one label line: A → B → C. */
export function trailTextOf(state) {
  return state.trail.map((hop) => routeLabelOf(hop.route)).join(' → ');
}

/**
 * The sentinel error (ADR 0013 链走完收场): thrown by the llm/stream listener
 * on the exhaust leg — no request is sent; the step fails with this message,
 * which names every tried route and the last hop's failure reason.
 */
export function chainExhaustedError(state) {
  const last = state.trail[state.trail.length - 1];
  const lastParts = last === undefined ? [] : [last.code, last.message].filter((part) => part !== '');
  const reason = lastParts.length > 0 ? lastParts.join(': ') : '未知';
  const error = new Error(`主会话备用链已全部失败（已依次尝试：${trailTextOf(state)}）；最后一跳失败原因：${reason}`);
  error.name = 'FallbackChainExhausted';
  return error;
}

/** The concrete routes of a live config snapshot, in stored order. */
export function concreteChainOf(snapshot) {
  return normalizeMainFallbacks(snapshot?.mainFallbacks).filter(isConcreteFallback);
}

// ── wiring (thin adapters — ADR 0013) ───────────────────────────────────────

/**
 * Wire the fallback chain onto the plugin context. `capability` injects the
 * loop-marker helpers for tests; production lazily imports them from the host
 * tree so an older host without the interception contract keeps the plugin
 * loadable and the feature off (ADR 0006 pattern). `store` (ticket 02) is the
 * last-fallback record store — every successful reroute appends one record so
 * the settings page diagnostic line can read it back; null keeps the chain
 * working with no record. `hooks` (ticket 08) is optional:
 * { onConversationCapture } fires after each captured conversation route so
 * the settings snapshot can wake its watch streams. Returns
 * { supported: boolean } — false means nothing was wired.
 */
export async function wireFallbackChain(ctx, config, capability = null, store = null, hooks = null) {
  try {
    if (typeof ctx?.on !== 'function' || typeof ctx?.effect !== 'function') return { supported: false };

    let helpers = capability;
    if (helpers === null) {
      try {
        const dshLlm = await import('@deepseek-ai/dsh-llm');
        helpers = { isAgentLoopRequest: dshLlm.isAgentLoopRequest, markAgentLoopRequest: dshLlm.markAgentLoopRequest };
      } catch {
        return { supported: false };
      }
    }
    if (typeof helpers?.isAgentLoopRequest !== 'function' || typeof helpers?.markAgentLoopRequest !== 'function') {
      return { supported: false };
    }
    const isLoop = helpers.isAgentLoopRequest;
    const markLoop = helpers.markAgentLoopRequest;

    // sessionId -> round state. Entries live at most one round: success,
    // abort, turn/step boundaries and disposal all delete them.
    const rounds = new Map();
    // sessionId -> the turn/step key of the exhaust leg, so a host that feeds
    // our own sentinel back into request-finish cannot start a new round in
    // the same step (ping-pong guard). Cleared on turn boundaries.
    const exhaustedAt = new Map();
    // Ticket 08: sessionId -> the route key of that session's last LOOP
    // llm/stream dispatch. A request-finish whose config route matches is a
    // completed model leg of this session — the only observation a settings
    // "conversation route" can trust. Non-loop dispatches (session titles,
    // compaction) never enter the map, so they can never be captured.
    const observed = new Map();

    /** Live chain snapshot under the master switch, or null when off. */
    const chainOf = () => {
      try {
        const snapshot = liveConfigSnapshot(config);
        if (snapshot === null || snapshot.enabled !== true) return null;
        return concreteChainOf(snapshot);
      } catch {
        return null;
      }
    };

    /** Best-effort non-surface timeline event. */
    const appendEvent = (agent, type, data) => {
      try {
        agent.session.append(type, data);
      } catch {
        /* degrade: the timeline event never breaks the retry decision */
      }
    };

    const warn = (message, error) => {
      try {
        ctx.logger?.warn?.(`fallback-chain: ${message}: ${error?.message ?? error}`);
      } catch {
        /* degrade: logging is best-effort */
      }
    };

    const stepKeyOf = (sessionId, payload) => `${sessionId}\u0000${payload?.turn}\u0000${payload?.step}`;

    /**
     * Ticket 08: capture the main session's last used conversation route.
     * Guards, in order — every mismatch degrades to a no-op:
     *   * a store must exist (nothing to write into);
     *   * main sessions only (subagent sessions carry a parent header);
     *   * aborted finishes are skipped (an interrupted turn re-observes on
     *     the next completed one);
      *   * the finish config route must match the session's last LOOP
      *     dispatch (`observed`) — a reroute turn's finish still carries the
      *     primary identity (the agent never learns about the reroute) while
      *     `observed` holds the backup leg's key, so the mismatch excludes
      *     reroute turns; non-loop utility calls never enter `observed`.
     * A utility loop under the main session that still passes every guard
     * re-stamps on the next real turn — accepted freshness skew, not a
     * schema change. The observed entry is consumed either way so the map
     * never grows with the session.
     */
    const captureConversationRoute = (payload, sessionId) => {
      if (store === null) return;
      if (payload?.agent?.session?.header?.parentSession !== undefined) return;
      if (payload?.reason?.kind === 'aborted') return;
      try {
        const finishConfig = payload?.config;
        const leg = observed.get(sessionId);
        observed.delete(sessionId);
        const key = routeKeyOf({
          provider: finishConfig?.provider,
          model: finishConfig?.model,
          effort: finishConfig?.reasoningEffort,
        });
        if (leg === undefined || leg !== key) return;
        const route = store.noteConversationRoute({
          provider: finishConfig?.provider,
          model: finishConfig?.model,
          effort: finishConfig?.reasoningEffort,
        });
        hooks?.onConversationCapture?.(route);
      } catch (error) {
        warn('conversation capture failed', error);
      }
    };

    ctx.effect(() => {
      // Reroute dispatcher: consumes the pending index the request-finish
      // listener wrote and re-dispatches to that route. Non-loop dispatches
      // (session titles, compaction) never consume state, so one racing in
      // the retry window cannot steal the reroute.
      const offStream = ctx.on('llm/stream', (options, next) => {
        let state;
        try {
          if (typeof options?.sessionId !== 'string') return next();
          if (!isLoop(options)) return next();
          // Ticket 08: remember this loop leg's route — every loop dispatch
          // (clean turns included) re-stamps the observation the matching
          // request-finish captures. Set before the pending handling so the
          // reroute clone re-dispatch overwrites the primary's key with the
          // backup's; that mismatch is what excludes reroute turns below.
          observed.set(options.sessionId, routeKeyOf({
            provider: options.provider,
            model: options.model,
            effort: options.reasoningEffort,
          }));
          state = rounds.get(options.sessionId);
          if (state === undefined) return next();
        } catch (error) {
          warn('stream listener guard failed', error);
          return next();
        }
        if (state.pending === 'exhaust') {
          // Sentinel leg: fail the step with the full trail. The throw is
          // intentional middleware-throw semantics — the host keeps listener
          // failures thrown, so the step dies with the trail message.
          rounds.delete(options.sessionId);
          throw chainExhaustedError(state);
        }
        if (typeof state.pending !== 'number') return next();
        const route = state.chain[state.pending];
        state.pending = null;
        if (route === undefined) return next();
        try {
          // Clone the frozen one-shot envelope with the backup route's
          // identity; everything else (messages, tools, temperature, …)
          // stays the primary's. effort 'default' clears the tier so the
          // model's own default applies instead of the primary's.
          const clone = markLoop({
            ...options,
            provider: route.provider,
            model: route.model,
            reasoningEffort: route.effort === 'default' ? undefined : route.effort,
          });
          state.currentKey = routeKeyOf(route);
          return ctx.llm.stream(clone);
        } catch (error) {
          // A failed reroute dispatch degrades to the primary leg; the next
          // failure re-decides from the tried set (this route stays tried).
          warn('reroute dispatch failed', error);
          return next();
        }
      }, { global: true, prepend: true });

      // Retry driver: on a main session's terminal error finish, pick the
      // next route and let the host's own retry machinery run the leg. All
      // other finishes end the round (the chain never sticks; a cancelled
      // round never reroutes).
      const offFinish = ctx.on('agent/request-finish', (payload, next) => {
        try {
          const agent = payload?.agent;
          const sessionId = agent?.session?.id;
          if (typeof sessionId !== 'string') return next();
          const kind = payload?.reason?.kind;
          if (kind !== 'error') {
            // Ticket 08: a successful finish is also the conversation-route
            // observation point — every guard inside degrades to a no-op.
            captureConversationRoute(payload, sessionId);
            rounds.delete(sessionId);
            return next();
          }
          // Our own sentinel coming back (a host that re-enters the finish
          // waterfall with the exhaustion failure) must not start a new
          // round for the same step.
          if (payload?.reason?.failure?.name === 'FallbackChainExhausted') return next();
          if (exhaustedAt.get(sessionId) === stepKeyOf(sessionId, payload)) return next();
          // Main sessions only: every subagent session (specialists, fork,
          // generic) carries a parent header and stays untouched.
          if (agent?.session?.header?.parentSession !== undefined) return next();
          const chain = chainOf();
          if (chain === null || chain.length === 0) {
            // Feature off (or a mid-flight switch-off): never intervene.
            rounds.delete(sessionId);
            return next();
          }
          let state = rounds.get(sessionId);
          if (state === undefined) {
            const callConfig = payload?.config;
            state = createRoundState(chain, routeKeyOf({
              provider: callConfig?.provider,
              model: callConfig?.model,
              effort: callConfig?.reasoningEffort,
            }));
            rounds.set(sessionId, state);
          }
          // Trail hop for the leg that just failed, then the decision —
          // both read the failed route BEFORE it moves (decideNextRoute
          // already moves currentKey onto the winner).
          const failedRoute = failedRouteOf(state, payload?.config);
          const failure = payload?.reason?.failure;
          recordTrailHop(state, failedRoute, failure);
          const decision = decideNextRoute(state);
          if (decision.kind === 'reroute') {
            // Ticket 02: one record per successful reroute. The store clamps
            // and timestamps itself; persistence is fire-and-forget (the
            // memory mirror is already updated by the time record returns).
            if (store !== null) {
              try {
                store.record({ from: failedRoute, to: decision.route, failure });
              } catch (recordError) {
                warn('fallback record failed', recordError);
              }
            }
            appendEvent(agent, 'llm/chain-fallback', {
              turn: payload?.turn,
              step: payload?.step,
              from: failedRoute,
              to: normalizeRoute(decision.route),
              reason: failureSummaryOf(failure),
            });
            return {
              kind: 'retry',
              beforeResend: () => {
                state.pending = decision.index;
              },
            };
          }
          // Chain exhausted: one more retry round whose dispatch never
          // happens — the stream listener throws the trail sentinel instead.
          exhaustedAt.set(sessionId, stepKeyOf(sessionId, payload));
          appendEvent(agent, 'llm/chain-exhausted', {
            turn: payload?.turn,
            step: payload?.step,
            trail: state.trail.map((hop) => ({ route: hop.route, reason: failureSummaryOf(hop) })),
            reason: failureSummaryOf(failure),
          });
          return {
            kind: 'retry',
            beforeResend: () => {
              state.pending = 'exhaust';
            },
          };
        } catch (error) {
          warn('request-finish listener failed', error);
          return next();
        }
      }, { global: true, prepend: true });

      // Round boundaries: a stale pending index (an abort that landed between
      // beforeResend and the next dispatch) must never reroute a later round.
      const offEvents = ctx.on('session/event', (session, event) => {
        try {
          const id = session?.id;
          if (typeof id !== 'string') return;
          if (event?.type === 'turn/start' || event?.type === 'step/start' || event?.type === 'session/disposed') {
            rounds.delete(id);
            exhaustedAt.delete(id);
            observed.delete(id);
          }
        } catch {
          /* degrade: cleanup is best-effort */
        }
      });

      return () => {
        offStream?.();
        offFinish?.();
        offEvents?.();
        rounds.clear();
        exhaustedAt.clear();
      };
    });

    return { supported: true };
  } catch {
    return { supported: false };
  }
}
