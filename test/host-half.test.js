// Host-half contract tests (ticket 02, layer A: fake-host objects).
//
// The Cordis module system loads index.js as a plain native ESM module on the
// Node side and reads four named exports: `name` (must equal the Loader row
// id in cordis.patch.yml — the same id is the settings namespace), `inject`
// (host services the module wants), `Config` (the volatile settings schema),
// and `apply(ctx, config)` (declares the settings presentation with auto: false).
//
// NOTE: the host-module hook MUST be imported first — ESM evaluates imports
// in order, so the bare-specifier hooks for @deepseek-ai/schemastery (and its
// transitive deps) are active before index.js is resolved.

import './helpers/host-module-hook.js';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plugin = await import('../index.js');
const { factoryScheme, FACTORY_SCHEME_ID } = await import('../config.js');

test('exports the loader contract: name matches the Loader row id, inject is an array', () => {
  assert.equal(plugin.name, 'opencode-slim');
  const yaml = readFileSync(path.join(packageRoot, 'cordis.patch.yml'), 'utf8');
  assert.match(yaml, /^\s*- id:\s*opencode-slim\s*$/m, 'name must equal the row id (settings namespace)');
  assert.ok(Array.isArray(plugin.inject));
  assert.deepEqual(
    plugin.inject,
    ['subagents', 'llm', 'storageDomain'],
    'the subagents/llm/storageDomain services resolve onto the module context (agent-scoped reads are inject-guarded on the host)',
  );
});

test('Config exists and declares exactly the eight volatile top-level fields', () => {
  const Config = plugin.Config;
  assert.equal(typeof Config, 'function', 'Config is a schemastery schema (callable validator)');
  assert.equal(Config.type, 'object');
  const fields = Config.dict ?? {};
  assert.deepEqual(Object.keys(fields), ['enabled', 'specialistsFirst', 'delegationStrategy', 'activeScheme', 'schemes', 'externalToolPolicies', 'externalToolExceptions', 'mainFallbacks']);
  assert.equal(fields.enabled?.type, 'boolean');
  assert.equal(fields.specialistsFirst?.type, 'boolean');
  assert.equal(fields.delegationStrategy?.type, 'string');
  assert.equal(fields.activeScheme?.type, 'string');
  assert.equal(fields.schemes?.type, 'array');
  assert.equal(fields.externalToolPolicies?.type, 'dict');
  assert.equal(fields.externalToolExceptions?.type, 'dict');
  assert.equal(fields.mainFallbacks?.type, 'array');
  // Every top-level field is volatile (hot-reloadable); nothing else exists.
  for (const field of Object.values(fields)) {
    assert.equal(typeof field.volatile, 'function', `${field.type} field must carry the volatile marker`);
  }
});

test('Config validation fills spec defaults through volatile accessors', () => {
  const resolved = plugin.Config(undefined);
  assert.equal(resolved.enabled.get(), true);
  assert.equal(resolved.specialistsFirst.get(), true);
  assert.equal(resolved.delegationStrategy.get(), 'balanced');
  assert.equal(resolved.activeScheme.get(), FACTORY_SCHEME_ID);
  const schemes = resolved.schemes.get();
  assert.deepEqual(schemes, [factoryScheme()]);
});

test('Config validation preserves provided values and rejects invalid assignments', () => {
  const custom = plugin.Config({
    enabled: false,
    schemes: [{ id: 'cheap', name: 'Cheap', specialists: { explorer: { enabled: false, model: { provider: 'openai', model: 'gpt-5' } } } }],
  });
  assert.equal(custom.enabled.get(), false);
  const schemes = custom.schemes.get();
  assert.equal(schemes[0].id, 'cheap');
  assert.deepEqual(schemes[0].specialists.explorer.model, { provider: 'openai', model: 'gpt-5' });

  // A malformed model ref is a hard schema error at the exact path — this is
  // why the pure layer normalizes before writing: written values must always
  // be schema-valid or the volatile commit silently refuses them.
  assert.throws(
    () => plugin.Config({ schemes: [{ id: 'x', specialists: { explorer: { model: { provider: 'p' } } } }] }),
    (error) => error.name === 'ValidationError' || /expected/.test(String(error)),
  );

  // The fallback chain is capped by the schema itself (ticket 05, MAX_FALLBACKS
  // from config.js): the pure layer truncates, the UI refuses a fourth entry,
  // and hand-edited stored values must not survive the volatile commit either.
  const chain = [0, 1, 2, 3].map((n) => ({ provider: 'p', model: 'm' + n, effort: 'default' }));
  assert.throws(
    () => plugin.Config({ schemes: [{ id: 'x', specialists: { explorer: { fallbacks: chain } } }] }),
    (error) => error.name === 'ValidationError' || /expected/.test(String(error)),
  );
});

test('apply declares the settings presentation once the settings service exists', () => {
  assert.equal(typeof plugin.apply, 'function');
  const calls = { inject: [], configure: [] };
  const FIBER = Symbol('owner fiber');

  const child = {
    effect(fn) {
      calls.effectArity = fn.length;
      return fn();
    },
    settings: {
      configure(presentation, fiber) {
        calls.configure.push({ presentation, fiber });
        return () => calls.configure.push({ disposed: true });
      },
    },
    // Ticket 05: the external-tools face needs both live services. The face
    // service extends cordis Service, whose constructor calls
    // `ctx.reflect.provide(name, …)` — the stub carries a no-op reflect so the
    // construction inside the inject callback succeeds without a real fiber.
    mcpManager: { status: () => ({ servers: [] }) },
    tools: { definitions: () => [] },
    reflect: { provide() {} },
  };
  const ctx = {
    fiber: FIBER,
    inject(names, callback) {
      calls.inject.push([...names]);
      return callback(child);
    },
  };

  // Cordis calls `apply(ctx, config)` with the fiber's validated config
  // (cordis Fiber.start: `runtime.callback(this.ctx, config)`).
  const returned = plugin.apply(ctx, plugin.Config(undefined));
  assert.deepEqual(
    calls.inject,
    [['settings'], ['mcpManager', 'tools']],
    'settings per-child soft dependency, then the external-tools face services (ticket 05); delegation wires no root-level inject — the subagents service is session-scoped and resolves per agent (this fake has no on/effect, so delegation wiring stays inert)',
  );
  assert.deepEqual(
    calls.configure,
    [{ presentation: { auto: false }, fiber: FIBER }],
    'auto: false suppresses the auto-generated form page; the owner fiber ties the document to this Loader row',
  );
  // Shipped precedent (dsh-client-ui-settings-general and friends): apply()
  // returns nothing — the module system disposes inject effects on unload.
  assert.equal(returned, undefined, 'apply follows the shipped convention and returns nothing');
});

test('apply stays silent when the settings service is absent (soft dependency)', () => {
  // No `settings` service in this runtime: inject must never be called with
  // it at module top level, and apply must not blow up on a context without it.
  const calls = { inject: 0, names: [] };
  plugin.apply(
    {
      fiber: null,
      inject(names, callback) {
        calls.inject += 1;
        calls.names.push([...names]);
        // Simulate the services being absent: nothing to activate.
      },
    },
    plugin.Config(undefined),
  );
  assert.equal(calls.inject, 2);
  assert.deepEqual(calls.names, [['settings'], ['mcpManager', 'tools']]);
});

test('client and host halves agree on the settings namespace (row id)', () => {
  // Both halves read ctx.settings under this namespace; pinning the id keeps
  // host and client from drifting apart.
  const clientSource = readFileSync(path.join(packageRoot, 'client.js'), 'utf8');
  assert.match(clientSource, /PLUGIN_ID\s*=\s*['"]dsh-opencode-slim['"]/, 'client registers under the package id');
  assert.match(clientSource, /NS\s*=\s*['"]opencode-slim['"]/, 'client uses the row id as the settings namespace');
  const yaml = readFileSync(path.join(packageRoot, 'cordis.patch.yml'), 'utf8');
  assert.match(yaml, /- id:\s*opencode-slim/, 'row id stays opencode-slim');
});

// ── ticket 02: the fallback record store mount in apply ─────────────────────

test('apply mounts the fallback store on a storageDomain facility, fire-and-forget', async () => {
  const { createFallbackStore } = await import('../fallback-store.js');
  const opened = [];
  const facility = {
    open: async (spec) => {
      opened.push(spec);
      return {
        global: {
          get: () => ({ last: null }),
          set: async () => {},
        },
        close: async () => {},
      };
    },
  };
  const disposers = [];
  const ctx = {
    storageDomain: facility,
    logger: { warn() {} },
    inject(names, callback) { return callback({ settings: { configure() {} }, effect(fn) { /* face effect: never invoked by the fake */ } }); },
    // Real cordis effect semantics (fiber.ts: the body executes now, the
    // returned function is the disposer): run the body and collect only a
    // function return — a body that closes in place registers nothing.
    effect(fn) {
      const dispose = fn();
      if (typeof dispose === 'function') disposers.push(dispose);
    },
    // wireFallbackChain capability probes read these; a fake-host null keeps
    // the chain itself unwired (its own tests cover the wired paths).
    llm: null,
  };
  plugin.apply(ctx, plugin.Config(undefined));
  // apply stays synchronous: nothing is awaited at declaration time.
  assert.equal(disposers.length, 1, 'the store mount registers exactly one unload disposer');
  // The dynamic import of the real dsh-storage-domain resolves against the
  // asar-linked peers; open() is the observable boundary.
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(opened.length, 1, 'the domain spec was opened on the facility');
  assert.equal(opened[0].name, 'opencode_slim_main_fallback');
  // The disposer closes the handle; a second call stays harmless.
  await disposers[0]();
  await disposers[0]();
});

test('apply degrades silently without a storageDomain facility', async () => {
  const ctx = {
    logger: { warn() {} },
    inject(names, callback) { return callback({ settings: { configure() {} }, effect() {} }); },
    // No storageDomain, no effect: the soft dependency path.
  };
  plugin.apply(ctx, plugin.Config(undefined));
});

test('a 0.2.2-shaped host loads apply with storageDomain declared (rule 3)', async () => {
  // CODING_STANDARDS rule 3 / ADR 0006: a static inject entry the old host
  // does not provide must not block loading. The 0.2.2 inject resolver is
  // lenient — a declared name without a service resolves to a plain
  // undefined property read (the inject-guard throw is 0.3.0 behavior) — so
  // pin the whole load path on that shape: apply runs to completion, the
  // inject calls stay unchanged, and with no facility nothing registers (no
  // mount disposer, no wire effect): the plugin stays fully inert.
  const calls = { inject: [], disposers: [] };
  const known = { settings: { configure() {} }, mcpManager: undefined, tools: undefined };
  const ctx = {
    logger: { warn() {} },
    inject(names, callback) {
      calls.inject.push([...names]);
      // 0.2.2 resolver shape: only known services resolve; the rest come
      // through as plain undefined property reads. The child context itself
      // still carries the standard lifecycle methods.
      const resolved = { effect() {} };
      for (const name of names) resolved[name] = known[name];
      return callback(resolved);
    },
    effect(fn) { calls.disposers.push(fn); },
  };
  assert.doesNotThrow(() => plugin.apply(ctx, plugin.Config(undefined)));
  assert.deepEqual(
    calls.inject,
    [['settings'], ['mcpManager', 'tools']],
    'the storageDomain declaration adds no inject call (service probes are plain ctx reads)',
  );
  assert.equal(calls.disposers.length, 0, 'no facility, no mount — memory-only and fully inert');
});

// ── issue: 主会话备用链设置卡死锁 — the async wire verdict must reach the face ─

test('apply settles the chain verdict onto the face once the wire probe resolves', async () => {
  // wireFallbackChain is async in production (the interception helpers are a
  // lazy host import). Reading `supported` off the returned promise at
  // declaration time is always undefined, which stamped a permanent false
  // onto every face: the settings card froze at 「当前宿主版本不支持」 even
  // on hosts that expose the interception contract. The settled verdict must
  // land on the constructed face.
  const provided = [];
  const wired = [];
  const child = {
    effect(fn) { return fn(); },
    settings: { configure() {} },
    mcpManager: { status: () => ({ servers: [] }) },
    tools: { definitions: () => [] },
    reflect: { provide(name, instance) { provided.push({ name, instance }); } },
  };
  const ctx = {
    logger: { warn() {} },
    inject(names, callback) { return callback(child); },
    // Real cordis effect semantics: the body runs now; the returned function
    // is the disposer.
    effect(fn) { const dispose = fn(); return typeof dispose === 'function' ? dispose : undefined; },
    on(name) { wired.push(name); return () => {}; },
    // No storageDomain: the verdict must not depend on the record store
    // (records degrade to memory-only).
  };
  plugin.apply(ctx, plugin.Config(undefined));
  const face = provided.map((entry) => entry.instance).find((instance) => instance && 'chainSupported' in instance);
  assert.ok(face, 'the external-tools face is constructed and provided');
  assert.equal(face.chainSupported, false, 'apply stays synchronous: the honest default until the probe settles');
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(face.chainSupported, true, 'the settled wire verdict reaches the face (the settings card unlocks)');
  // apply also wires the delegation trunk's own listeners (agent/created,
  // loader/volatile-update, subagent/provider-added) — assert containment of
  // the chain's three, not the whole list.
  for (const name of ['llm/stream', 'agent/request-finish', 'session/event']) {
    assert.ok(wired.includes(name), `the chain listener "${name}" is wired on a capable host`);
  }
});

test('apply settles a negative chain verdict honestly (host without the interception contract)', async () => {
  // Without ctx.on the wire gives up before probing (fallback-chain.js
  // returns {supported:false}); the face must stay false after the settle.
  const provided = [];
  const child = {
    effect(fn) { return fn(); },
    settings: { configure() {} },
    mcpManager: { status: () => ({ servers: [] }) },
    tools: { definitions: () => [] },
    reflect: { provide(name, instance) { provided.push({ name, instance }); } },
  };
  const ctx = {
    logger: { warn() {} },
    inject(names, callback) { return callback(child); },
    effect(fn) { const dispose = fn(); return typeof dispose === 'function' ? dispose : undefined; },
  };
  plugin.apply(ctx, plugin.Config(undefined));
  const face = provided.map((entry) => entry.instance).find((instance) => instance && 'chainSupported' in instance);
  assert.ok(face);
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(face.chainSupported, false, 'an incapable host stays honestly unsupported after the settle');
});
