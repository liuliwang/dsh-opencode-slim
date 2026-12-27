// fallback-store.js — 主会话备用链的「最近一次回退」记录存储（ADR 0013 /
// spec 实现决策：存于插件自身持久存储，非用户配置字段）。
//
// 两层设计：
//   * memory  —— 进程内镜像，永远维护；record() 同步更新后立即返回，链的
//                重试监听器绝不等待磁盘。
//   * domain  —  storageDomain 上的一个单记录域（defineDomain global 槽），
//                打开成功后 record() 追加一次 fire-and-forget 持久写。
//
// 宿主没有 storageDomain 服务、dsh-storage-domain 包不可解析、open() 或
// set() 失败，任何一步都只降级为纯记忆（重启后诊断行显示「未持久化」由
// face 的 persistent 标志承载），绝不影响插件加载或链本身（ADR 0006 模式）。
//
// 域规格约束（dsh-storage-domain）：global 槽的 schema 不允许接受 null
// （defineDomain 加载即抛），因此外层是对象信封、`last` 字段可空；
// 域名必须匹配 UNIT_NAME_RE（^[a-z][a-z0-9_]*$）。

import { z } from 'zod';
import { normalizeRoute } from './fallback-chain.js';

/** Shape-clamped route: {provider, model, effort}, strings only. */
const RouteShape = z.object({
  provider: z.string(),
  model: z.string(),
  effort: z.string(),
});

/** One reroute record: timestamp, from/to routes, failure summary. */
const RecordShape = z.object({
  at: z.string(),
  from: RouteShape,
  to: RouteShape,
  code: z.string(),
  message: z.string(),
});

/** The global envelope — itself never null (defineDomain round-trip guard). */
const LastEnvelope = z.object({
  last: RecordShape.nullable(),
});

/**
 * The domain declaration, built lazily so a host without the storage stack
 * never even loads the module.
 * @returns the plain spec object handed to `defineDomain`.
 */
export function fallbackDomainSpec() {
  return {
    name: 'opencode_slim_main_fallback',
    version: 1,
    tables: {},
    global: {
      schema: LastEnvelope,
      initial: { last: null },
    },
  };
}

/**
 * Create the store. Memory-first: `read()` serves the mirror, `record()`
 * updates it synchronously and pushes a best-effort durable write when a
 * domain handle is attached.
 * @param {object} [options] - Test seams; production uses the defaults.
 * @param {() => Promise<object>} [options.loadDomainModule] - resolves the
 *   `@deepseek-ai/dsh-storage-domain` module (tests inject a stub so the
 *   real host package is not needed).
   * @returns the store: { persistent, read, record, noteConversationRoute,
   *   readConversationRoute, attach, close }.
 */
export function createFallbackStore(options = {}) {
  const loadDomainModule = typeof options.loadDomainModule === 'function'
    ? options.loadDomainModule
    : () => import('@deepseek-ai/dsh-storage-domain');

  // The in-memory mirror; the single source of truth while detached, a cache
  // synced from the durable value while attached.
  let last = null;
  // Ticket 08: the main session's last observed conversation route. Memory
  // only — the domain schema (version 1) stays untouched, because a version
  // bump and migration would cost more than the observation is worth: after
  // a restart the next completed main-session turn re-observes and re-stamps
  // it, so nothing needs to survive the process.
  let conversationRoute = null;
  // The open domain handle; null = memory-only (never attached, attach
  // failed, or closed).
  let domain = null;
  // Guards against a second attach racing the first (single-open per domain
  // name fails loud in the facility).
  let attaching = false;

  /**
   * Attach the persistent layer. Best effort: any failure — missing module,
   * missing facility, open rejection — leaves the store memory-only and
   * resolves false.
   * @param {object} facility - the host `storageDomain` facility.
   * @returns {Promise<boolean>} true once the domain handle is live.
   */
  async function attach(facility) {
    if (domain !== null || attaching || facility == null || typeof facility.open !== 'function') return false;
    attaching = true;
    try {
      const mod = await loadDomainModule();
      if (typeof mod?.defineDomain !== 'function') return false;
      const spec = mod.defineDomain(fallbackDomainSpec());
      const opened = await facility.open(spec);
      domain = opened;
      // Sync the mirror with whatever the medium already holds.
      try {
        const stored = opened.global.get();
        if (stored && typeof stored === 'object') last = stored.last ?? null;
      } catch {
        /* degrade: the mirror keeps whatever it had */
      }
      return true;
    } catch {
      domain = null;
      return false;
    } finally {
      attaching = false;
    }
  }

  /** Release the domain handle (plugin unload). Idempotent. */
  async function close() {
    const opened = domain;
    domain = null;
    if (opened !== null) {
      try {
        await opened.close();
      } catch {
        /* degrade: an already-closed medium must not reject unload */
      }
    }
  }

  /**
   * The last record, or null when none was ever written.
   * @returns {{ at: string, from: object, to: object, code: string, message: string } | null}
   */
  function read() {
    if (domain !== null) {
      try {
        const value = domain.global.get();
        if (value && typeof value === 'object') return value.last ?? null;
      } catch {
        /* degrade: fall through to the mirror */
      }
    }
    return last;
  }

  /**
   * Append the latest reroute. Updates the mirror synchronously (the chain's
   * retry listener never awaits this) and fires the durable write detached.
   * @param {object} entry - { from, to, failure }; clamped, never trusted.
   * @returns the clamped record that was stored.
   */
  function record(entry) {
    const failure = entry?.failure;
    const next = {
      at: typeof entry?.at === 'string' ? entry.at : new Date().toISOString(),
      from: normalizeRoute(entry?.from),
      to: normalizeRoute(entry?.to),
      code: typeof failure?.code === 'string' ? failure.code : '',
      message: typeof failure?.message === 'string' ? failure.message : '',
    };
    last = next;
    if (domain !== null) {
      domain.global.set({ last: next }).catch(() => {
        /* degrade: the mirror already holds the record */
      });
    }
    return next;
  }

  /**
   * Ticket 08: note the route a completed main-session turn actually used.
   * Clamps and timestamps, replacing the previous observation (memory only).
   * @param {object} route - { provider, model, effort }; never trusted.
   * @returns the clamped observation that was stored.
   */
  function noteConversationRoute(route) {
    conversationRoute = {
      ...normalizeRoute(route),
      at: new Date().toISOString(),
    };
    return conversationRoute;
  }

  /**
   * The last observed conversation route, or null before the first completed
   * main-session turn (and after every restart until the next one).
   * @returns {{ provider: string, model: string, effort: string, at: string } | null}
   */
  function readConversationRoute() {
    return conversationRoute;
  }

  return {
    /** Whether the durable layer is currently live. */
    get persistent() {
      return domain !== null;
    },
    read,
    record,
    noteConversationRoute,
    readConversationRoute,
    attach,
    close,
  };
}
