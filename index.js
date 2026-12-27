// Host half of dsh-opencode-slim — native ESM, zero runtime dependencies, no
// build step. The Cordis module system loads this file on the Node side and
// reads four named exports:
//
//   * `name`   — must equal the Loader row id in cordis.patch.yml; the same id
//                ('opencode-slim') is this plugin's settings namespace.
//   * `inject` — host services this module wants on its own context. The
//                settings service is a soft dependency, declared per-child
//                inside apply() instead, so the plugin still loads without it.
//   * `Config` — the volatile settings schema (the 智能体委派 page's data).
//                All six top-level fields are volatile; everything inside a
//                scheme is an ordinary value carried by the schemes subtree
//                (schemastery forbids volatile fields nested inside a
//                volatile field).
//   * `apply(ctx, config)` — the module body. It registers a settings
//                presentation with `auto: false`: no auto-generated form page
//                appears in 设置 — the client half (client.js) owns the real
//                section UI and writes back through the same namespace. It
//                also wires the delegation trunk (delegation.js): the
//                `orchestrator` tool + routing section on main sessions and
//                the specialist prompt on plugin-spawned children, all driven
//                by the live volatile config.
//
// Pure normalization / write-planning helpers live in config.js, duplicated
// verbatim inside client.js (a parity test keeps them in lockstep).

import z from '@deepseek-ai/schemastery';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { AGENT_IDS, FACTORY_SCHEME_ID, MAX_FALLBACKS, factoryScheme, activeSchemeOf, isModelRef, normalizeConfig } from './config.js';
import { rootOf } from './root-context.js';
import { describeService, doctorRouteVerdict, liveConfigSnapshot, wireDelegation } from './delegation.js';
import { normalizeRoute, wireFallbackChain } from './fallback-chain.js';
import { createFallbackStore } from './fallback-store.js';

const AssignmentSchema = z.object({
  enabled: z.boolean().default(true),
  model: z
    .union([
      z.const('inherit'),
      z.object({ provider: z.string().required(), model: z.string().required() }),
    ])
    .default('inherit'),
  effort: z.string().default('default'),
  // Ticket 05 fallback chain: an ordered list (max MAX_FALLBACKS=3) of
  // {provider, model, effort} routes the delegation preflight tries in order.
  // An empty list means 跟随主会话. Legacy single-slot writes
  // (fallbackModel/fallbackEffort) are migrated by the pure layer's
  // normalizeAssignment (config.js) on the next read.
  fallbacks: z
    .array(
      z.object({
        provider: z.string().default(''),
        model: z.string().default(''),
        effort: z.string().default('default'),
      }),
    )
    .max(MAX_FALLBACKS)
    .default([]),
  externalTools: z.union([z.const('all'), z.array(z.string())]).default('all'),
});

const SchemeSchema = z.object({
  id: z.string().required(),
  name: z.string().default(''),
  specialists: z.dict(AssignmentSchema).default({}),
});

export const Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  // 专家委派优先 (default on): main sessions keep only the specialist path —
  // `subagent`, `subagent_fork` and `workflow` are all masked off (widened
  // 2026-12-20; while on, context-inheriting hand-offs and script fan-out
  // have no carrier — the accepted price of the strict mode). Plugin
  // children never spawn further agents. Off restores the built-in surface.
  specialistsFirst: z.boolean().default(true).volatile(),
  // 子智能体调用策略 (ADR 0005): propensity tier of the routing section —
  // 'conservative' | 'balanced' (default) | 'aggressive'. Plain string like
  // the fields above (z.const is not available in every host runtime);
  // normalizeConfig repairs anything else back to the default.
  delegationStrategy: z.string().default('balanced').volatile(),
  activeScheme: z.string().default(FACTORY_SCHEME_ID).volatile(),
  schemes: z.array(SchemeSchema).default([factoryScheme()]).volatile(),
  // Per-service read-only confirmations set from the external-tools picker.
  // 'read-only' means the user vetted a service whose readOnly status could
  // not be determined; it participates in 「全部」 and the runtime allow mask.
  // Only 'read-only' is ever written; the string dict keeps the schema portable
  // across schemastery builds (z.const is not available in every host runtime),
  // and normalizeConfig/serviceReadOnlyness drop any other stored mode.
  externalToolPolicies: z.dict(z.string()).default({}).volatile(),
  // Main-session LLM fallback chain (ADR 0013): the ordered backup routes the
  // conversation model call falls through when the primary fails. Same entry
  // shape as the per-specialist fallbacks; entries with an empty provider or
  // model are unset placeholders the pure layer skips at read time. An empty
  // list keeps the chain off.
  mainFallbacks: z
    .array(
      z.object({
        provider: z.string().default(''),
        model: z.string().default(''),
        effort: z.string().default('default'),
      }),
    )
    .max(MAX_FALLBACKS)
    .default([])
    .volatile(),
});

export const name = 'opencode-slim';

// Host services resolved onto THIS plugin's context (granted realm). Both are
// read at wire time in delegation.js — capturing the instance once is safe
// because both expose live registry methods (`getProvider`,
// `resolveCallConfig`), so mid-session adapter/provider changes stay visible.
// Reading the same services off `agent.ctx` does NOT work: the cordis inject
// guard rejects cross-plugin property reads with
// `cannot get property "subagents" without inject` (probed live on the real
// desktop host, 2026-12-10 — the tool was silently skipped on every new
// session until this declaration existed).
export const inject = ['subagents', 'llm', 'storageDomain'];

// ── external-tools face (ticket 05) ──────────────────────────────────────────
// The 未决项 verdict (verified against the DSH source, see the ticket's
// Comments): the shipped mcpManager remote face exposes statuses with only a
// toolCount — never tool NAMES — and probe() is a heavyweight fresh connect
// per call, so the client half cannot build the picker from it. The plugin
// therefore exposes its own tiny remote face: two zero-argument endpoints
// declared by the strict Typert artifact in typert.js (discovered through
// package.json's exports["./typert"], registered app-wide by the typert
// loader, and claimed by the gateway from the registry's own descriptor
// table — the same first-class path every shipped plugin uses; live-service
// SRC discovery is only a last resort and its claim cache can go stale).
//
//   * `opencodeSlim/snapshot` — one hardened { connected, failures } view,
//     recomputed per read from `mcpManager.list()` plus the global tool
//     registry (MCP tools are the only ones named `mcp__<server>__<tool>`,
//     and they register only after connect / unregister on disconnect, so the
//     registry IS the ground truth for "currently connected").
//   * `opencodeSlim/watch` — a stream of the same view: the current snapshot
//     on subscription, then a fresh one after every MCP status change or
//     tool-registry mutation. The client half keeps its button and popover
//     current from this stream without reopening settings.
//   * `opencodeSlim/vision` — which models of the requested providers accept
//     image input, from one llm.listModels round trip per provider. Per-listing
//     failures land in `failures`; the call itself still succeeds.
//
// The wire facts (endpoints, stream mode, cancellation parameter, result
// schema) live ONLY in typert.js; this class is its plain implementation.

/**
 * Live `mcp__<server>__*` tools of one server, from the global registry, as
 * `{ name, readOnly }`. readOnly carries MCP's readOnlyHint when the registry
 * definition exposes one (today it does not — dsh-mcp-client drops the
 * annotations before registering, verified against its lib/index.js); the
 * client's classifier treats null as "undetermined".
 */
/**
 * The global tool registry's current definitions, across host generations
 * (ADR 0006 dual-host). 0.3.x renamed the enumeration API (upgrade guide
 * v0.2.3-alpha.2 "tool-registry-roots"): `definitions()` is gone and
 * `getAll()` returns the selected root's registrations — THROWING while no
 * root is selected, which here simply means "no tools visible right now".
 * 0.2.x keeps `definitions()`. Both return a list of `{ name, ... }` views.
 */
function toolDefinitions(tools) {
  if (tools === null || typeof tools !== 'object') return [];
  if (typeof tools.getAll === 'function') {
    try {
      const listed = tools.getAll();
      return Array.isArray(listed) ? listed : [];
    } catch {
      return []; // no selected root on this scope: no tools visible
    }
  }
  if (typeof tools.definitions === 'function') {
    const listed = tools.definitions();
    return Array.isArray(listed) ? listed : [];
  }
  return [];
}

function serverTools(tools, serverName) {
  const prefix = `mcp__${serverName}__`;
  const out = [];
  for (const definition of toolDefinitions(tools)) {
    if (typeof definition?.name === 'string' && definition.name.startsWith(prefix)) {
      const hint = definition?.readOnly ?? definition?.annotations?.readOnlyHint;
      out.push({ name: definition.name, readOnly: typeof hint === 'boolean' ? hint : null });
    }
  }
  return out;
}

/**
 * One hardened view of the connected MCP services. `connected` lists servers
 * with registered tools (each tool carrying `{ name, readOnly }`) and, since
 * ticket 13-A, servers the manager reports `connected` whose tool detail is
 * unreadable right now (they arrive as `{ id, tools: [] }` — 可用但无法判定
 * on the client); `failures` lists the manager's terminal / blocked statuses
 * for diagnostics. Both recomputed per call, never cached.
 */
function buildServiceSnapshot(mcpManager, tools) {
  const connected = [];
  const failures = [];
  if (mcpManager !== null && typeof mcpManager.list === 'function') {
    for (const view of mcpManager.list()) {
      const listed = tools !== null ? serverTools(tools, view.name) : [];
      if (listed.length > 0) {
        connected.push({ id: view.name, tools: listed });
        continue;
      }
      const status = view.status;
      const state = status !== null && typeof status === 'object' ? status.state : null;
      if (state === 'connected') {
        // Ticket 13-A: the manager says the server is connected but the
        // global tool registry exposes no `mcp__<server>__*` entries for it
        // right now (e.g. a scope where the registry has not been replayed).
        // Surface the service with no tool detail instead of pretending it
        // is absent — the client renders it 可用但无法判定 and the button
        // stays honest. The runtime gate is name-based, so this grants
        // nothing by itself.
        connected.push({ id: view.name, tools: [] });
        continue;
      }
      if (state === 'failed' || state === 'waiting-credentials') {
        failures.push({
          id: view.name,
          message:
            typeof status.lastError === 'string' && status.lastError !== ''
              ? status.lastError
              : typeof status.reason === 'string'
                ? status.reason
                : status.state,
        });
      }
    }
  }
  return { connected, failures };
}

export class OpencodeSlimToolsService extends TypertRemoteService {
  constructor(ctx, serviceKey, mcpManager, tools, llm, config = null, subagents = null, delegation = null, fallbackStore = null) {
    super(ctx, serviceKey);
    this.mcpManager = mcpManager ?? null;
    this.tools = tools ?? null;
    /** Soft dependency: absent when the host exposes no llm service. */
    this.llm = llm ?? null;
    /** The live volatile settings object; doctor reads assignments from it. */
    this.config = config ?? null;
    /** Soft dependency: absent when the host exposes no subagents service. */
    this.subagents = subagents ?? null;
    /** The delegation trunk, kept only for its doctor probe (issue 25). */
    this.delegation = typeof delegation?.probe === 'function' ? delegation : null;
    /** Soft dependency: the main-session fallback record store (ticket 02). */
    this.fallbackStore = fallbackStore;
    /**
     * Ticket 05: whether the host exposed the interception contract. The
     * plugin's wire probe writes the verdict onto the instance right after
     * construction (see the inject effect); until then the honest default is
     * off — an unknown host must not advertise a working chain.
     */
    this.chainSupported = false;
    /**
     * Ticket 08: the watch loop's local notify, registered while a watch
     * stream is open; conversation captures call it to push a fresh
     * snapshot. Null between watches — a capture then only updates the
     * store, and the next snapshot yield picks it up.
     */
    this._captureNotify = null;
    /**
     * Capture probe (issue 25 diagnosis): exactly what this face saw at
     * construction, so the doctor can tell "captured null" apart from
     * "captured live but the provider is gone now".
     */
    this.captureProbe = {
      at: new Date().toISOString(),
      subagents: describeService(subagents),
      llm: describeService(llm),
    };
    /** Aborted when the plugin unloads, ending every open watch stream. */
    this.lifetime = new AbortController();
  }

  /** End every watch stream (plugin unload). */
  stop() {
    this.lifetime.abort();
  }

  /**
   * Ticket 08: wake every open watch stream after a conversation-route
   * capture, so the settings card reflects the observation without waiting
   * for an unrelated mcp/tool event. No open watch — nothing happens; the
   * capture must never break the finish waterfall either way.
   */
  notifyCapture() {
    try {
      this._captureNotify?.();
    } catch {
      /* degrade: waking the watch is best-effort */
    }
  }

  snapshot() {
    return this.snapshotOf();
  }

  snapshotOf() {
    // Ticket 05: the chain-support probe rides every snapshot/watch payload
    // so the settings page can lock the panel with an honest explanation.
    const view = buildServiceSnapshot(this.mcpManager, this.tools);
    // Ticket 08: the main session's last observed conversation route rides
    // the same payload, read live from the store so every yield carries the
    // current observation (null before the first completed turn).
    return {
      ...view,
      chainSupported: this.chainSupported === true,
      conversation: this.fallbackStore?.readConversationRoute?.() ?? null,
    };
  }

  /**
   * One read-only self-check view (ticket 04): the faces delegation needs
   * plus a route preflight verdict for every assigned primary model and
   * fallback entry. The preflights run the same llm.resolveCallConfig walk
   * the delegation chain uses, but without a parent session
   * (doctorRouteVerdict). A primary on 跟随主会话 reports `primary: null`
   * and an unconfigured fallback entry reports `ok: true` — both are
   * preflighted at spawn time against the live parent route instead. Every
   * piece degrades in place; a broken component never fails the call.
   *
   * The result also carries the issue-25 capture probes (capture/wire/
   * rootLive/fiber) so the settings page can show which layer lost the
   * services when a face reports 不可用. Every probe degrades in place.
   */
  async doctor() {
    const view = {
      spawnProvider: false,
      llmService: false,
      mcpFailures: 0,
      generatedAt: new Date().toISOString(),
      specialists: [],
    };
    try {
      view.spawnProvider =
        typeof this.subagents?.getProvider === 'function' && this.subagents.getProvider('spawn') != null;
    } catch {
      // degraded: spawnProvider stays false
    }
    view.llmService = this.llm !== null && typeof this.llm.resolveCallConfig === 'function';
    try {
      view.mcpFailures = this.snapshotOf().failures.length;
    } catch {
      // degraded: the count stays 0
    }
    // Capture probes: what this face captured at construction…
    view.capture = { ...this.captureProbe };
    // …what the delegation trunk captured at apply time (and answers now)…
    try {
      const probe = typeof this.delegation?.probe === 'function' ? this.delegation.probe() : null;
      view.wire =
        probe === null
          ? null
          : {
              at: String(probe.at ?? ''),
              subagents: String(probe.subagents ?? ''),
              liveAtCapture: String(probe.liveAtCapture ?? ''),
              liveNow: String(probe.liveNow ?? ''),
              parentSurfaces: Number(probe.parentSurfaces ?? 0) || 0,
              pendingParents: Number(probe.pendingParents ?? 0) || 0,
            };
    } catch {
      view.wire = null;
    }
    // …what the root context still resolves for the same names (no inject,
    // strict=false: reports a registered value even if its fiber is quiet).
    try {
      const root = rootOf(this.ctx);
      const read = (serviceName) => {
        try {
          return describeService(root?.reflect?.get?.(serviceName, false));
        } catch (error) {
          return `throw:${error?.message ?? error}`;
        }
      };
      view.rootLive = { subagents: read('subagents'), llm: read('llm') };
    } catch {
      view.rootLive = null;
    }
    // …and the plugin/face-child fiber states with their inject/committed
    // key lists, so a stale fiber (empty inject map) is visible in the view.
    try {
      const childFiber = this.ctx.fiber;
      const pluginFiber = childFiber?.parent?.fiber ?? childFiber;
      const listKeys = (store) => {
        try {
          return Object.keys(store ?? {}).join(',');
        } catch {
          return '';
        }
      };
      view.fiber = {
        childState: String(childFiber?.state ?? ''),
        pluginState: String(pluginFiber?.state ?? ''),
        pluginInject: listKeys(pluginFiber?.inject),
        pluginCommitted: listKeys(pluginFiber?.committed),
        childInject: listKeys(childFiber?.inject),
        childCommitted: listKeys(childFiber?.committed),
      };
    } catch {
      view.fiber = null;
    }
    let normalized = null;
    try {
      // The host config is volatile: every field is a ref with .get(), so the
      // snapshot must be unwrapped first (issue 25 follow-up — a bare
      // normalizeConfig(config) read refs as values and silently fell back to
      // the factory scheme, reporting 跟随主会话 for assigned routes).
      normalized = normalizeConfig(liveConfigSnapshot(this.config) ?? null);
    } catch {
      normalized = null;
    }
    for (const code of AGENT_IDS) {
      const entry = { code, enabled: false, primary: null, fallbacks: [] };
      try {
        const assignment = normalized === null ? null : (activeSchemeOf(normalized)?.specialists?.[code] ?? null);
        if (assignment !== null) {
          entry.enabled = assignment.enabled === true;
          if (isModelRef(assignment.model)) {
            entry.primary = await doctorRouteVerdict(
              this.llm,
              {
                provider: assignment.model.provider,
                model: assignment.model.model,
                ...(assignment.effort && assignment.effort !== 'default' ? { reasoningEffort: assignment.effort } : {}),
              },
            );
          }
          for (const fallback of Array.isArray(assignment.fallbacks) ? assignment.fallbacks : []) {
            if (!isModelRef(fallback) || fallback.provider === '' || fallback.model === '') {
              // Unconfigured entry (跟随主会话): preflighted at spawn time.
              entry.fallbacks.push({ ok: true });
              continue;
            }
            entry.fallbacks.push(
              await doctorRouteVerdict(
                this.llm,
                {
                  provider: fallback.provider,
                  model: fallback.model,
                  ...(fallback.effort && fallback.effort !== 'default' ? { reasoningEffort: fallback.effort } : {}),
                },
              ),
            );
          }
        }
      } catch {
        // per-item degrade: keep whatever was computed for this entry
      }
      view.specialists.push(entry);
    }
    // 主会话备用链记录面（ticket 02）：持久化标志与最近一次成功换道。
    // 每一步降级安全——缺 store、读抛错都只是 null/空记录，不影响其余视图。
    // null 只表达「链未接线」；接了 store 但还没发生过接管是 persistent:false
    // + last:null，客户端据此显示「尚未发生接管」而不是整行隐藏。
    // 票 04：entries 是逐条目可用性判定，与专家链条目同款 doctorRouteVerdict；
    // 未配置条目（空 provider/model）由换道器跳过，因此报 unset 而不是假装可用。
    try {
      const chainEntries = Array.isArray(normalized?.mainFallbacks) ? normalized.mainFallbacks : [];
      const chainVerdicts = [];
      for (const chainEntry of chainEntries) {
        try {
          if (!isModelRef(chainEntry) || chainEntry.provider === '' || chainEntry.model === '') {
            chainVerdicts.push({ ok: true, unset: true });
            continue;
          }
          chainVerdicts.push(
            await doctorRouteVerdict(
              this.llm,
              {
                provider: chainEntry.provider,
                model: chainEntry.model,
                ...(chainEntry.effort && chainEntry.effort !== 'default' ? { reasoningEffort: chainEntry.effort } : {}),
              },
            ),
          );
        } catch {
          // per-item degrade: a broken verdict names itself instead of
          // failing the whole chain line
          chainVerdicts.push({ ok: false, reason: 'verdict failed' });
        }
      }
      const record = this.fallbackStore && typeof this.fallbackStore.read === 'function' ? this.fallbackStore.read() : null;
      view.mainChain = !this.fallbackStore
        ? null
        : {
              persistent: this.fallbackStore?.persistent === true,
              entries: chainVerdicts,
              last:
                record && typeof record === 'object'
                  ? {
                      at: typeof record.at === 'string' ? record.at : '',
                      from: normalizeRoute(record.from),
                      to: normalizeRoute(record.to),
                      code: typeof record.code === 'string' ? record.code : '',
                      message: typeof record.message === 'string' ? record.message : '',
                    }
                  : null,
            };
    } catch {
      view.mainChain = null;
    }
    return view;
  }

  /**
   * Which models of the requested providers accept image input. One
   * llm.listModels round trip per provider, deduplicated, in request order;
   * non-string ids drop. `inputModalities` containing "image" is the only
   * vision signal — models without modality facts report false, and garbage
   * listing entries are skipped. A provider whose listing fails lands in
   * `failures` with the reason; the call itself still succeeds. Without an
   * llm service every requested provider fails loudly instead of pretending
   * nothing is vision-capable.
   */
  async vision(providers) {
    const ids = [];
    if (Array.isArray(providers)) {
      for (const provider of providers) {
        if (typeof provider === 'string' && provider !== '' && !ids.includes(provider)) ids.push(provider);
      }
    }
    if (this.llm === null || typeof this.llm.listModels !== 'function') {
      return { providers: [], failures: ids.map((id) => ({ id, message: 'llm service unavailable' })) };
    }
    const settled = await Promise.allSettled(ids.map((id) => this.llm.listModels(id)));
    const out = { providers: [], failures: [] };
    ids.forEach((id, index) => {
      const attempt = settled[index];
      if (attempt.status === 'rejected') {
        const reason = attempt.reason;
        out.failures.push({ id, message: reason?.message ?? String(reason) });
        return;
      }
      const models = [];
      const listed = attempt.value;
      if (Array.isArray(listed)) {
        for (const model of listed) {
          if (model === null || typeof model !== 'object' || typeof model.id !== 'string' || model.id === '') continue;
          const modalities = Array.isArray(model.inputModalities) ? model.inputModalities : [];
          models.push({ id: model.id, vision: modalities.includes('image') });
        }
      }
      out.providers.push({ id, models });
    });
    return out;
  }

  async *watch(signal) {
    const ended = AbortSignal.any([signal ?? this.lifetime.signal, this.lifetime.signal]);
    let wake = Promise.withResolvers();
    let dirty = true;
    const notify = () => {
      dirty = true;
      wake.resolve();
    };
    // Ticket 08: conversation captures wake this stream through the instance
    // hook (notifyCapture); cleared in finally so a stale capture after
    // teardown wakes nothing.
    this._captureNotify = notify;
    // Status changes surface on the manager's own context events, tool
    // registrations on the registry's — both bubble to the root, where
    // listeners survive regardless of which fiber did the emitting.
    // rootOf handles the cordis generation split (0.2.x string property vs
    // 0.3.0 Context.root symbol); see root-context.js and ADR 0007.
    const root = rootOf(this.ctx);
    const disposers = [];
    for (const event of ['mcp-manager/status', 'tools/change', 'loader/volatile-update']) {
      if (typeof root.on === 'function') disposers.push(root.on(event, notify));
    }
    ended.addEventListener('abort', notify, { once: true });
    try {
      while (!ended.aborted) {
        if (!dirty) await wake.promise;
        if (ended.aborted) break;
        dirty = false;
        wake = Promise.withResolvers();
        yield this.snapshot();
      }
    } finally {
      ended.removeEventListener('abort', notify);
      this._captureNotify = null;
      for (const dispose of disposers) dispose();
    }
  }
}

export function apply(ctx, config) {
  // Declare the settings presentation lazily, once the settings service is
  // actually present. `auto: false` suppresses the auto-generated form page;
  // the owner fiber ties the document to this plugin's Loader row (ns).
  // This is the exact shape every shipped settings plugin uses — apply()
  // returns nothing: the module system disposes inject effects on unload.
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber));
  });

  // Delegation trunk (ticket 06): soft dependency on the subagents service —
  // the tool, the routing section and the specialist prompt assembly all wire
  // from the live volatile `config`, so setting changes apply without a
  // restart. wireDelegation returns null (and wires nothing) when the
  // context or config cannot support it.
  const delegation = wireDelegation(ctx, config);

  // Main-session fallback chain (ADR 0013, ticket 01): the conversation-turn
  // model call falls through the configured backup routes on failure. Soft —
  // wireFallbackChain returns {supported:false} (and wires nothing) on any
  // host without the interception contract; see the module header.
  // The fallback record store (ticket 02, ADR 0013) mounts on the host's
  // storageDomain facility when present: one record per successful reroute,
  // read back by the settings diagnostic line. Soft — no facility, failed
  // mount, or unload all degrade to memory-only records; the chain itself is
  // never blocked by persistence.
  const fallbackStore = createFallbackStore();
  try {
    const facility = ctx.storageDomain;
    if (facility !== undefined && facility !== null && typeof facility.open === 'function') {
      // Fire-and-forget mount: apply stays synchronous (shipped convention —
      // it returns nothing), the chain and the doctor read the memory mirror
      // meanwhile, and the durable layer lands whenever the dynamic import
      // resolves. Unload closes the handle; an already-closed medium must
      // never reject teardown. Cordis effect semantics: the body runs now and
      // its returned function becomes the disposer — the body must return the
      // close disposer; closing in the body would run at apply time and
      // register no teardown, leaking the handle at unload.
      fallbackStore.attach(facility).then((attached) => {
        if (!attached) ctx.logger?.warn('fallback chain: storage domain unavailable, records stay in-memory only');
      }, (error) => {
        ctx.logger?.warn('fallback chain: storage domain mount failed', error);
      });
      ctx.effect(() => () => { fallbackStore.close(); });
    }
  } catch (error) {
    // degrade: the memory mirror keeps serving the doctor view
    ctx.logger?.warn('fallback chain: storage domain facility probe failed', error);
  }
  // Ticket 08: the conversation-route capture wake. The hook object is
  // created before the service exists; the arrow reads the holder at call
  // time, so the capture path works in both construction orders (same
  // pattern as the chainSupported holder below).
  let chainCaptureNotify = null;
  const chainWire = wireFallbackChain(ctx, config, null, fallbackStore, {
    onConversationCapture: () => chainCaptureNotify?.(),
  });
  // Ticket 05: the probe verdict rides the snapshot view so the settings
  // page can lock the chain panel with an honest 「当前宿主版本不支持」
  // instead of leaving the rows editable against a chain that never fires.
  //
  // The wire is async — production resolves the interception helpers with a
  // lazy host import — so the verdict only exists once that promise settles:
  // reading `supported` off the promise object itself is always undefined,
  // which stamped a permanent false onto every face and froze the settings
  // card on every capable host. apply() must stay synchronous (shipped
  // convention), so the verdict lives in a settled-later holder: the face
  // adopts whatever verdict is current at construction, and the continuation
  // re-stamps the live service once the probe lands — both construction
  // orders end on the same flag.
  let chainSupported = false;
  let chainService = null;
  chainWire.then((wire) => {
    chainSupported = wire?.supported === true;
    if (chainService !== null) chainService.chainSupported = chainSupported;
  }, () => {});

  // External-tools face (ticket 05): soft dependency on the MCP manager and
  // the tool registry — without either the face stays absent and the client
  // half simply shows the 未连接 button. Constructing the service registers
  // it in the inject child's service store (Service extends its parent's
  // Reflect); the gateway binds requests to it through the strict typert
  // registry (typert.js), which the typert loader feeds from this package.
  ctx.inject(['mcpManager', 'tools'], (child) => {
    child.effect(() => {
      // llm is a soft dependency: it is declared on the plugin's own inject
      // list, so it must be read from the plugin context — the inject child
      // only resolves what its own list declares, and reading an undeclared
      // service name throws ("cannot get property without inject") instead of
      // returning undefined, which would kill this whole effect.
      const service = new OpencodeSlimToolsService(child, 'opencodeSlim', child.mcpManager, child.tools, ctx.llm ?? null, config, ctx.subagents ?? null, delegation, fallbackStore);
      // The constructor defaults to false (an unknown host must not
      // advertise a working chain). The wire probe settles asynchronously
      // (lazy host import), so hand the instance to the settle holder above
      // and adopt the current verdict — a host whose services resolve after
      // the probe still lands on the right flag.
      chainService = service;
      // Ticket 08: register the capture wake so a conversation-route note
      // pushes a fresh snapshot to every open watch stream.
      chainCaptureNotify = () => service.notifyCapture();
      service.chainSupported = chainSupported;
      return () => {
        chainService = null;
        chainCaptureNotify = null;
        service.stop();
      };
    }, 'opencode-slim external-tools face');
  });
}
