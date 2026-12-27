// Declaration-driven fake plugin context (retro 2026-12-10, item #1b).
//
// The ONLY plugin-level services this fake provides are the ones index.js
// declares in its `inject` export — the same set the real cordis host grants
// reads for. A declared service without a factory below throws, so extending
// the declaration forces this fake to grow (loudly) instead of quietly
// providing a service the real host would never grant: a fake that granted
// undeclared services is exactly what hid the inject-guard failure through
// two green-test misdiagnoses (R6/R7 → R7b, probed live 2026-12-10).
//
// Import discipline (same as every host-half test): this helper statically
// imports ./host-module-hook.js FIRST and then loads ../index.js with a
// top-level await — static imports of host modules would resolve at link
// time, before the hook registers, and bypass it.
import assert from 'node:assert/strict';

import './host-module-hook.js';

const plugin = await import('../../index.js');

/** Factories keyed by declared inject name (index.js `inject` export). */
const SERVICE_FACTORIES = {
  subagents: ({ providers, state }) => ({
    getProvider: (name) => (providers.has(name) ? { name } : undefined),
    async startActivation(spec) {
      state.specs.push(spec);
      return { childId: spec.childId, name: spec.name };
    },
  }),
  // Declared for the model preflight (`resolveLlm` → specialists preflight).
  // No test reads it off the plugin context today, so the stub stays
  // `undefined` exactly like the previous hand-written fakes; extend here
  // (and only here) when a test needs a real double.
  llm: () => undefined,
  // Declared for the fallback record store (ticket 02). Like llm, no test
  // reads it today: `undefined` keeps apply() on its probe-skip path (no
  // facility → memory-only records), matching the hand-written fakes that
  // preceded this helper.
  storageDomain: () => undefined,
};

/** Factories for services requested inside ctx.inject(['name', …]) children
 * (index.js:212 settings / index.js:228 mcpManager+tools). */
const CHILD_FACTORIES = {
  settings: () => ({ configure() {} }),
  mcpManager: () => ({}),
  tools: () => ({}),
};

/**
 * Plugin-context fake: records injects, keeps named event handlers, and
 * provides only the services index.js declares. `state.specs` collects the
 * spawn specs the captured registry takes. Signature-compatible with the
 * previous per-file hand-written fakes.
 */
export function makePluginCtx({ providers = new Set(['spawn']) } = {}) {
  const state = { injects: [], handlers: new Map(), specs: [] };
  const services = {};
  for (const name of plugin.inject) {
    const factory = SERVICE_FACTORIES[name];
    if (!factory) {
      throw new Error(
        `plugin-ctx fake: index.js declares inject "${name}" but this helper has no factory for it. ` +
          'Extend SERVICE_FACTORIES — the real host grants the read only because of that declaration, ' +
          'and a fake granting undeclared services hides inject-guard failures (R6/R7 lesson).',
      );
    }
    services[name] = factory({ providers, state });
  }
  const ctx = {
    fiber: Symbol('fiber'),
    ...services,
    on(name, handler) {
      state.handlers.set(name, handler);
      return () => state.handlers.delete(name);
    },
    effect(fn) {
      return fn();
    },
    inject(names, callback) {
      state.injects.push([...names]);
      const child = {};
      for (const name of names) {
        const factory = CHILD_FACTORIES[name];
        if (!factory) {
          throw new Error(
            `plugin-ctx fake: child inject "${name}" has no factory in CHILD_FACTORIES ` +
              '(check the ctx.inject call sites in index.js).',
          );
        }
        child[name] = factory();
      }
      child.effect = (fn) => fn();
      // Inject-guard-faithful child (regression 2026-12-11): the real cordis
      // inject-child proxy THROWS for any property read outside its own
      // declared list ("cannot get property … without inject") — it never
      // resolves through the parent chain. This fake used to be a plain
      // object whose undeclared reads silently returned undefined, which let
      // `child.llm ?? null` survive the suite green while the face was dead
      // on the host. Undeclared child reads must fail loudly HERE too.
      const granted = new Set([...names, 'effect']);
      const guarded = new Proxy(child, {
        get(target, prop) {
          if (typeof prop !== 'symbol' && !granted.has(prop)) {
            throw new Error(
              `cannot get property "${String(prop)}" without inject — this child only grants ` +
                `${JSON.stringify([...names])}. Read declared services off the child; read the ` +
                "plugin's own inject services off the module ctx.",
            );
          }
          return Reflect.get(target, prop);
        },
      });
      return callback(guarded);
    },
    emit(name, payload) {
      const handler = state.handlers.get(name);
      assert.ok(handler, `no handler registered for ${name}`);
      return handler(payload);
    },
  };
  return { ctx, state };
}
