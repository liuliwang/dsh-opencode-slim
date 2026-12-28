// Wire-contract tests for the strict Typert host face (typert.js).
//
// These run the HOST'S OWN code — @deepseek-ai/dsh-typert-loader (the
// validateTypertManifest the real app's loader calls) and
// @deepseek-ai/dsh-typert-registry (the registry the gateway claims through) —
// against the plugin's manifest, so a restart is not needed to know whether
// the gateway will accept it. test/helpers/host-module-hook.js (imported
// first below) wires the host packages in from the asar extraction on
// demand; `npm run prepare-test-env` pre-links them for whole `npm test`
// runs — see that script's header.
import './helpers/host-module-hook.js';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { Context } = await import('@deepseek-ai/cordis');
const { validateTypertManifest } = await import('@deepseek-ai/dsh-typert-loader/lib/index.js');
const { TypertRegistry } = await import('@deepseek-ai/dsh-typert-registry/lib/index.js');

const here = dirname(fileURLToPath(import.meta.url));
const { TYPERT } = await import('../typert.js');
const { volatileConfig } = await import('./helpers/volatile-config.js');

test('manifest passes the host typert-loader validation', () => {
  const manifest = validateTypertManifest('dsh-opencode-slim', TYPERT);
  assert.equal(manifest.face, 'host');
  assert.equal(manifest.model.services.length, 1);
  assert.equal(manifest.model.services[0].key, 'opencodeSlim');
});

test('registry claims the endpoints and marks watch as a cancellable stream', () => {
  const ctx = new Context();
  new TypertRegistry(ctx).register(TYPERT);
  const local = ctx.typert.local;

  const snapshot = local.get('opencodeSlim/snapshot');
  const watch = local.get('opencodeSlim/watch');
  const vision = local.get('opencodeSlim/vision');
  const doctor = local.get('opencodeSlim/doctor');
  assert.ok(snapshot, 'snapshot endpoint missing from the registry');
  assert.ok(watch, 'watch endpoint missing from the registry');
  assert.ok(vision, 'vision endpoint missing from the registry');
  assert.ok(doctor, 'doctor endpoint missing from the registry');
  assert.equal(snapshot.id, 'dsh-opencode-slim#opencodeSlim/snapshot');
  assert.equal(watch.mode, 'stream');
  assert.equal(watch.cancellation.parameter, 'signal');
  assert.equal(snapshot.service, 'opencodeSlim');
  assert.equal(watch.service, 'opencodeSlim');
  assert.equal(vision.service, 'opencodeSlim');
  assert.equal(doctor.service, 'opencodeSlim');
  assert.equal(doctor.mode, undefined, 'doctor is a plain call, not a stream');
  assert.equal(doctor.parameters.length, 0, 'doctor takes no parameters');
  assert.equal(local.hasSeen('opencodeSlim/snapshot'), true);
  assert.deepEqual(
    local.list().map((descriptor) => `${descriptor.namespace}/${descriptor.method}`).sort(),
    ['opencodeSlim/doctor', 'opencodeSlim/snapshot', 'opencodeSlim/vision', 'opencodeSlim/watch'],
  );
});

test('vision: strict providers parameter parses strings and rejects garbage', () => {
  const ctx = new Context();
  new TypertRegistry(ctx).register(TYPERT);
  const vision = ctx.typert.local.get('opencodeSlim/vision');
  assert.notEqual(vision.mode, 'stream', 'vision is a plain call, not a stream');
  assert.equal(vision.parameters.length, 1, 'exactly the providers parameter');
  const parameter = vision.parameters[0];
  assert.equal(parameter.wire, 'providers');
  assert.equal(parameter.source, 'json');
  assert.equal(parameter.codec.mode, 'strict', 'the host parses the array before dispatch');
  assert.deepEqual(parameter.codec.create().parse(['openai', 'anthropic']), ['openai', 'anthropic']);
  assert.throws(() => parameter.codec.create().parse(['openai', 7]), 'non-string entries are rejected');
  assert.throws(() => parameter.codec.create().parse('openai'), 'a bare string is not an array');
});

test('vision: result codec round-trips a real capability view and rejects malformed payloads', () => {
  const ctx = new Context();
  new TypertRegistry(ctx).register(TYPERT);
  const create = ctx.typert.local.get('opencodeSlim/vision').result.create;

  const value = create().parse({
    providers: [{ id: 'openai', models: [{ id: 'gpt-6', vision: true }, { id: 'gpt-5', vision: false }] }],
    failures: [{ id: 'ghost', message: 'adapter down' }],
  });
  assert.equal(value.providers[0].models[0].vision, true);
  assert.equal(value.failures[0].message, 'adapter down');

  assert.throws(() => create().parse({ providers: [{ id: 'openai' }] }), 'models list is required');
  assert.throws(() => create().parse({ providers: [{ id: 'openai', models: [{ id: 'x', vision: 'yes' }] }] }), 'vision must be boolean');
});

test('result codec round-trips a real snapshot and rejects malformed payloads', () => {
  const ctx = new Context();
  new TypertRegistry(ctx).register(TYPERT);
  const create = ctx.typert.local.get('opencodeSlim/snapshot').result.create;

  const value = create().parse({
    connected: [{ id: 'sequential-thinking', tools: [{ name: 'mcp__sequential-thinking__sequentialthinking', readOnly: null }] }],
    failures: [{ id: 'github', message: 'connect failed' }],
    chainSupported: true,
  });
  assert.equal(value.connected[0].id, 'sequential-thinking');
  assert.equal(value.failures[0].message, 'connect failed');

  // Ticket 13-A: an empty tool list is a legal no-detail entry
  // (manager-connected, registry detail unreadable), not a malformed payload.
  const noDetail = create().parse({ connected: [{ id: 'ghost', tools: [] }], failures: [], chainSupported: false });
  assert.deepEqual(noDetail.connected, [{ id: 'ghost', tools: [] }]);

  assert.throws(() => create().parse({ connected: [{ id: 'x' }] }));
  assert.throws(() => create().parse({ connected: [], failures: [] }), 'chainSupported is required (ticket 05)');
});

test('direct invocation adapters dispatch onto the service implementation', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');

  const ctx = new Context();
  const mcpManager = {
    list: () => [
      { name: 'sequential-thinking', status: { state: 'connected' } },
      { name: 'broken-server', status: { state: 'failed', lastError: 'boom' } },
    ],
  };
  const tools = {
    definitions: () => [
      { name: 'mcp__sequential-thinking__sequentialthinking' },
      { name: 'mcp__sequential-thinking__get_status' },
    ],
  };
  const service = new OpencodeSlimToolsService(ctx, 'opencodeSlim', mcpManager, tools);

  const registryCtx = new Context();
  new TypertRegistry(registryCtx).register(TYPERT);
  const snapshotDescriptor = registryCtx.typert.local.get('opencodeSlim/snapshot');

  const result = await snapshotDescriptor.invoke({ opencodeSlim: service }, {}, undefined);
  assert.deepEqual(result, {
    connected: [
      {
        id: 'sequential-thinking',
        tools: [
          { name: 'mcp__sequential-thinking__sequentialthinking', readOnly: null },
          { name: 'mcp__sequential-thinking__get_status', readOnly: null },
        ],
      },
    ],
    failures: [{ id: 'broken-server', message: 'boom' }],
    chainSupported: false,
  });
});

test('ticket 13-A: a manager-connected server with no registry detail arrives as tools: []', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');

  const ctx = new Context();
  const mcpManager = {
    list: () => [
      { name: 'ghost-registry', status: { state: 'connected' } },
      { name: 'still-connecting', status: { state: 'connecting' } },
      { name: 'broken-server', status: { state: 'failed', reason: 'auth' } },
    ],
  };
  const service = new OpencodeSlimToolsService(ctx, 'opencodeSlim', mcpManager, { definitions: () => [] });

  const registryCtx = new Context();
  new TypertRegistry(registryCtx).register(TYPERT);
  const snapshotDescriptor = registryCtx.typert.local.get('opencodeSlim/snapshot');

  const result = await snapshotDescriptor.invoke({ opencodeSlim: service }, {}, undefined);
  assert.deepEqual(result, {
    connected: [{ id: 'ghost-registry', tools: [] }],
    failures: [{ id: 'broken-server', message: 'auth' }],
    chainSupported: false,
  }, 'connected-without-detail counts as connected; non-terminal states stay absent');
});

test('dual-host enumeration: tools.getAll (0.3.x) drives the snapshot; a throwing getAll degrades to 13-A', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');

  const ctx = new Context();
  const managerViews = [{ name: 'sequential-thinking', status: { state: 'connected' } }];

  // 0.3.x shape (upgrade guide v0.2.3-alpha.2 "tool-registry-roots"):
  // `definitions()` is gone; `getAll()` returns the selected root's
  // registrations. The snapshot must read it identically.
  const getAllService = new OpencodeSlimToolsService(
    ctx,
    'opencodeSlim',
    { list: () => managerViews },
    { getAll: () => [{ name: 'mcp__sequential-thinking__sequentialthinking' }] },
  );

  const registryCtx = new Context();
  new TypertRegistry(registryCtx).register(TYPERT);
  const snapshotDescriptor = registryCtx.typert.local.get('opencodeSlim/snapshot');

  const withAll = await snapshotDescriptor.invoke({ opencodeSlim: getAllService }, {}, undefined);
  assert.deepEqual(withAll, {
    connected: [
      { id: 'sequential-thinking', tools: [{ name: 'mcp__sequential-thinking__sequentialthinking', readOnly: null }] },
    ],
    failures: [],
    chainSupported: false,
  }, 'the 0.3.x getAll enumeration feeds the snapshot like definitions() did');

  // 0.3.x `getAll()` THROWS while the scope has no selected root
  // (TOOL_REGISTRY_UNAVAILABLE). That means "no tools visible right now",
  // not a broken server: the connected manager still arrives as tools: []
  // instead of taking the whole snapshot down (the 0.3.0 connection-anomaly
  // regression).
  const throwingCtx = new Context(); // one service per context (cordis provide guard)
  const throwingService = new OpencodeSlimToolsService(
    throwingCtx,
    'opencodeSlim',
    { list: () => managerViews },
    { getAll: () => { throw new Error('TOOL_REGISTRY_UNAVAILABLE: no selected root'); } },
  );
  const degraded = await snapshotDescriptor.invoke({ opencodeSlim: throwingService }, {}, undefined);
  assert.deepEqual(degraded, {
    connected: [{ id: 'sequential-thinking', tools: [] }],
    failures: [],
    chainSupported: false,
  }, 'a throwing getAll degrades to the 13-A fallback');
});

test('watch streams the first snapshot and reacts to a root event', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');

  const ctx = new Context();
  const tools = { definitions: () => [{ name: 'mcp__sequential-thinking__sequentialthinking' }] };
  const managerViews = [{ name: 'sequential-thinking', status: { state: 'connected' } }];
  const service = new OpencodeSlimToolsService(ctx, 'opencodeSlim', { list: () => managerViews }, tools);

  const iterator = service.watch()[Symbol.asyncIterator]();
  const first = await iterator.next();
  assert.equal(first.value.connected.length, 1);

  // The client keeps its button current from these events; emit one and
  // expect a fresh snapshot without any polling.
  ctx.emit('tools/change', {});
  const second = await Promise.race([
    iterator.next(),
    new Promise((resolve) => setTimeout(() => resolve({ value: undefined, timedOut: true }), 250)),
  ]);
  assert.equal(second.timedOut, undefined, 'watch did not wake on the root event');

  await iterator.return?.(undefined);
});

test('vision dispatch resolves modality booleans through the llm service and isolates failures', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');

  const ctx = new Context();
  const llm = {
    listModels: async (provider) => {
      if (provider === 'ghost') throw new Error('adapter down');
      if (provider === 'openai') {
        return [
          { id: 'gpt-6', inputModalities: ['text', 'image'] },
          { id: 'gpt-5', inputModalities: ['text'] },
          { id: 'o4-mini' },
          42,
        ];
      }
      return [];
    },
  };
  const service = new OpencodeSlimToolsService(ctx, 'opencodeSlim', { list: () => [] }, { definitions: () => [] }, llm);

  const registryCtx = new Context();
  new TypertRegistry(registryCtx).register(TYPERT);
  const visionDescriptor = registryCtx.typert.local.get('opencodeSlim/vision');

  const result = await visionDescriptor.invoke(
    { opencodeSlim: service },
    { providers: ['openai', 'ghost', 'openai', 7, 'empty'] },
    undefined,
  );
  // Dedupe collapses the repeated openai; non-string ids drop; image in
  // inputModalities is the only vision signal (absent modalities → false);
  // garbage model entries are skipped.
  assert.deepEqual(result.providers, [
    { id: 'openai', models: [
      { id: 'gpt-6', vision: true },
      { id: 'gpt-5', vision: false },
      { id: 'o4-mini', vision: false },
    ] },
    { id: 'empty', models: [] },
  ]);
  assert.deepEqual(result.failures, [{ id: 'ghost', message: 'adapter down' }]);
});

test('vision dispatch without an llm service fails every provider loudly', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');
  const ctx = new Context();
  const service = new OpencodeSlimToolsService(ctx, 'opencodeSlim', { list: () => [] }, { definitions: () => [] }, null);

  const registryCtx = new Context();
  new TypertRegistry(registryCtx).register(TYPERT);
  const visionDescriptor = registryCtx.typert.local.get('opencodeSlim/vision');

  const result = await visionDescriptor.invoke({ opencodeSlim: service }, { providers: ['openai'] }, undefined);
  assert.deepEqual(result.providers, []);
  assert.deepEqual(result.failures, [{ id: 'openai', message: 'llm service unavailable' }]);
});

test('client.js inlines the same endpoints the typert face declares', async () => {
  const source = await readFile(join(here, '..', 'client.js'), 'utf8');
  assert.ok(source.includes('opencodeSlim/snapshot'), 'client.js lost the snapshot endpoint');
  assert.ok(source.includes('opencodeSlim/watch'), 'client.js lost the watch endpoint');
  assert.ok(source.includes('opencodeSlim/vision'), 'client.js lost the vision endpoint');
  assert.ok(source.includes('opencodeSlim/doctor'), 'client.js lost the doctor endpoint');
});

test('the doctor descriptor sourceLocation points at the real doctor method', async () => {
  const source = await readFile(join(here, '..', 'index.js'), 'utf8');
  const lines = source.split('\n');
  const doctor = TYPERT.invocations.find((entry) => `${entry.namespace}/${entry.method}` === 'opencodeSlim/doctor');
  const { line } = doctor.sourceLocation;
  const declaration = (lines[line - 1] ?? '').trim();
  assert.ok(
    declaration.startsWith('async doctor('),
    `index.js:${line} is "${declaration}", not the async doctor() declaration — sourceLocation drifted`,
  );
});

// ── ticket 04 (upstream-parity): the one-shot self-check ────────────────────

test('doctor dispatch reports the faces and per-specialist route verdicts', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');

  const ctx = new Context();
  const llm = {
    resolveCallConfig: async (config) => {
      if (config.provider === 'gone') {
        throw Object.assign(new Error('no adapter registered for provider "gone"'), { code: 'NO_ADAPTER' });
      }
      return config;
    },
  };
  const config = volatileConfig({
    schemes: [{
      id: 'default',
      specialists: {
        explorer: { model: { provider: 'openai', model: 'gpt-5' }, fallbacks: [{ provider: 'anthropic', model: 'claude' }] },
        oracle: { model: 'inherit', fallbacks: [{ provider: '', model: '' }] },
        designer: {
          model: { provider: 'gone', model: 'gpt-x' },
          fallbacks: [{ provider: 'gone', model: 'm1' }, { provider: 'openai', model: 'gpt-5' }],
        },
        observer: { enabled: false },
      },
    }],
  });
  const service = new OpencodeSlimToolsService(
    ctx,
    'opencodeSlim',
    { list: () => [{ name: 'broken', status: { state: 'failed', lastError: 'boom' } }] },
    { definitions: () => [] },
    llm,
    config,
    { getProvider: (name) => (name === 'spawn' ? {} : null) },
  );

  const registryCtx = new Context();
  new TypertRegistry(registryCtx).register(TYPERT);
  const doctorDescriptor = registryCtx.typert.local.get('opencodeSlim/doctor');

  const result = await doctorDescriptor.invoke({ opencodeSlim: service }, {}, undefined);
  assert.equal(result.spawnProvider, true, 'the spawn provider answers the channel face');
  assert.equal(result.llmService, true);
  assert.equal(result.mcpFailures, 1, 'the failed manager entry counts');
  assert.equal(typeof result.generatedAt, 'string');
  const byCode = Object.fromEntries(result.specialists.map((entry) => [entry.code, entry]));
  assert.deepEqual(byCode.explorer, { code: 'explorer', enabled: true, primary: { ok: true }, fallbacks: [{ ok: true }] });
  assert.deepEqual(
    byCode.oracle,
    { code: 'oracle', enabled: true, primary: null, fallbacks: [{ ok: true }] },
    'inherit rides primary: null; the unset entry counts as follow',
  );
  assert.equal(byCode.designer.primary.ok, false);
  assert.ok(byCode.designer.primary.reason.includes('NO_ADAPTER'), 'the stable error code leads the reason');
  assert.equal(byCode.designer.fallbacks[0].ok, false);
  assert.deepEqual(byCode.designer.fallbacks[1], { ok: true });
  assert.deepEqual(byCode.observer, { code: 'observer', enabled: false, primary: null, fallbacks: [] }, 'a disabled expert is skipped');
  assert.deepEqual(
    byCode.fixer,
    { code: 'fixer', enabled: true, primary: null, fallbacks: [] },
    'normalizeConfig fills the unconfigured expert with inherit defaults',
  );
});

test('doctor unwraps the volatile config refs before resolving assignments', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');
  const { liveConfigSnapshot } = await import('../delegation.js');

  // liveConfigSnapshot: plain values pass through, refs unwrap, null stays null.
  assert.deepEqual(liveConfigSnapshot(null), null);
  assert.deepEqual(liveConfigSnapshot(undefined), null);
  const plain = { enabled: true, activeScheme: 's', schemes: [] };
  assert.deepEqual(liveConfigSnapshot(plain), plain, 'a plain-object config passes through untouched');
  const vola = {
    enabled: { get: () => true },
    activeScheme: { get: () => 'scheme-1' },
    schemes: { get: () => [{ id: 'scheme-1', specialists: {} }] },
  };
  const snap = liveConfigSnapshot(vola);
  assert.equal(snap.enabled, true);
  assert.equal(snap.activeScheme, 'scheme-1');
  assert.deepEqual(snap.schemes, [{ id: 'scheme-1', specialists: {} }]);
  // ADR 0013: the chain field rides the snapshot when the caller carries it.
  const withChain = liveConfigSnapshot({ ...vola, mainFallbacks: { get: () => [{ provider: 'p', model: 'm', effort: 'high' }] } });
  assert.deepEqual(withChain.mainFallbacks, [{ provider: 'p', model: 'm', effort: 'high' }]);
  // …and the passthrough contract stays key-for-key for configs predating it.
  assert.deepEqual(liveConfigSnapshot(plain), plain, 'a plain-object config passes through untouched');

  // Doctor regression (issue 25 follow-up): the host wraps every config field
  // in a Volatile ref. Scheme-1 assigns explorer a dead provider, so a
  // correct read reports a failed preflight — the old bare read fell back to
  // the factory scheme and reported primary: null (跟随主会话) instead.
  const ctx = new Context();
  const llm = {
    resolveCallConfig: async (config) => {
      if (config.provider === 'gone') {
        throw Object.assign(new Error('no adapter registered for provider "gone"'), { code: 'NO_ADAPTER' });
      }
      return config;
    },
  };
  const config = volatileConfig({
    enabled: true,
    activeScheme: 'scheme-1',
    schemes: [
      {
        id: 'scheme-1',
        specialists: {
          explorer: { enabled: true, model: { provider: 'gone', model: 'gpt-x' }, fallbacks: [] },
        },
      },
    ],
  });
  const service = new OpencodeSlimToolsService(
    ctx,
    'opencodeSlim',
    { list: () => [] },
    { definitions: () => [] },
    llm,
    config,
    { getProvider: () => null },
  );

  const registryCtx = new Context();
  new TypertRegistry(registryCtx).register(TYPERT);
  const doctorDescriptor = registryCtx.typert.local.get('opencodeSlim/doctor');
  const result = await doctorDescriptor.invoke({ opencodeSlim: service }, {}, undefined);
  const byCode = Object.fromEntries(result.specialists.map((entry) => [entry.code, entry]));
  assert.equal(byCode.explorer.primary.ok, false, 'the volatile assignment is seen and preflighted');
  assert.ok(byCode.explorer.primary.reason.includes('NO_ADAPTER'), 'the preflight ran against scheme-1 model');
});

test('doctor degrades a broken environment in place and never throws', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');
  const ctx = new Context();
  const service = new OpencodeSlimToolsService(
    ctx,
    'opencodeSlim',
    { list: () => { throw new Error('manager down'); } },
    { definitions: () => { throw new Error('registry down'); } },
    null,
    null, // no live config snapshot
    { getProvider: () => { throw new Error('provider walk exploded'); } },
  );
  const result = await service.doctor();
  assert.equal(result.spawnProvider, false, 'a throwing provider walk reports no channel');
  assert.equal(result.llmService, false);
  assert.equal(result.mcpFailures, 0, 'a broken snapshot degrades to zero failures');
  assert.equal(result.specialists.length, 5, 'every specialist still gets an entry');
  for (const entry of result.specialists) {
    // No live config snapshot: normalizeConfig falls back to the defaults
    // (every expert enabled on inherit), so the verdicts stay honest.
    assert.deepEqual(entry, { code: entry.code, enabled: true, primary: null, fallbacks: [] });
  }
});

test('doctor without an llm service fails every concrete verdict with the llm-missing reason', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');
  const ctx = new Context();
  const config = volatileConfig({
    schemes: [{
      id: 'default',
      specialists: {
        explorer: { model: { provider: 'openai', model: 'gpt-5' }, fallbacks: [{ provider: 'anthropic', model: 'claude' }] },
      },
    }],
  });
  const service = new OpencodeSlimToolsService(
    ctx,
    'opencodeSlim',
    { list: () => [] },
    { definitions: () => [] },
    null,
    config,
    { getProvider: () => ({}) },
  );
  const result = await service.doctor();
  assert.equal(result.llmService, false);
  const explorer = result.specialists.find((entry) => entry.code === 'explorer');
  assert.equal(explorer.primary.ok, false);
  assert.ok(explorer.primary.reason.includes('llm 服务缺失'), 'the llm-missing reason leads');
  assert.equal(explorer.fallbacks[0].ok, false);
  assert.ok(explorer.fallbacks[0].reason.includes('llm 服务缺失'));
});

// ── ticket 02 (main-session fallback chain): the record view ────────────────

test('doctor carries the mainChain record view: null without a store, shaped with one', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');
  const { createFallbackStore } = await import('../fallback-store.js');
  const base = { list: () => [] };
  // One Context per service: the Service base registers itself per context,
  // and a second registration on the same context throws (cordis).
  const makeService = (store) => new OpencodeSlimToolsService(
    new Context(), 'opencodeSlim', base, { definitions: () => [] }, null, null, { getProvider: () => ({}) }, null, store,
  );

  // No store: the strict wire schema demands the key, so the view degrades
  // to null (the chain feature is simply not wired on this host).
  const bareView = await makeService(undefined).doctor();
  assert.equal(bareView.mainChain, null, 'no store → mainChain is null');

  // Memory-only store with no reroute yet: persistent false, last null.
  const emptyView = await makeService(createFallbackStore()).doctor();
  assert.deepEqual(emptyView.mainChain, { persistent: false, entries: [], last: null });

  // After a reroute record: the clamped record surfaces verbatim.
  const store = createFallbackStore();
  store.record({
    at: '2026-12-27T08:00:00.000Z',
    from: { provider: 'deepseek', model: 'deepseek-chat', effort: 'default' },
    to: { provider: 'anthropic', model: 'claude', effort: 'high' },
    failure: { code: 'PROVIDER_ERROR', message: 'boom' },
  });
  const view = await makeService(store).doctor();
  assert.equal(view.mainChain.persistent, false, 'memory-only mirror never claims persistence');
  assert.deepEqual(view.mainChain.last, {
    at: '2026-12-27T08:00:00.000Z',
    from: { provider: 'deepseek', model: 'deepseek-chat', effort: 'default' },
    to: { provider: 'anthropic', model: 'claude', effort: 'high' },
    code: 'PROVIDER_ERROR',
    message: 'boom',
  });

  // The strict registry schema accepts every shape the view produces.
  const registryCtx = new Context();
  new TypertRegistry(registryCtx).register(TYPERT);
  const doctorDescriptor = registryCtx.typert.local.get('opencodeSlim/doctor');
  for (const sample of [bareView, emptyView, view]) {
    const echoed = await doctorDescriptor.invoke(
      { opencodeSlim: { doctor: async () => sample } },
      {},
      undefined,
    );
    assert.deepEqual(echoed, sample, 'the strict wire schema admits the doctor view');
  }
});

test('the doctor result schema declares mainChain beside the specialists', async () => {
  const source = await readFile(join(here, '..', 'typert.js'), 'utf8');
  assert.ok(source.includes('mainChain'), 'typert.js lost the mainChain schema field');
  const jsonSchemaText = source.slice(source.indexOf("jsonSchema: {", source.indexOf("'opencodeSlim/doctor'")));
  assert.ok(jsonSchemaText.includes("required: ['persistent', 'entries', 'last']"), 'the mainChain jsonSchema object shape drifted');
});

test('the doctor result schema declares toolExceptions beside mainChain', async () => {
  const source = await readFile(join(here, '..', 'typert.js'), 'utf8');
  const jsonSchemaText = source.slice(source.indexOf("jsonSchema: {", source.indexOf("'opencodeSlim/doctor'")));
  assert.ok(jsonSchemaText.includes('toolExceptions'), 'typert.js lost the doctor toolExceptions schema field');
});

// ── ticket 05: the chain-support probe rides the snapshot view ──────────────

test('the snapshot view carries the chain-support probe verdict', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');
  const ctx = new Context();
  const service = new OpencodeSlimToolsService(ctx, 'opencodeSlim', { list: () => [] }, { definitions: () => [] });
  // Default: unknown host → off (an unknown host must not advertise a chain).
  assert.equal(service.snapshot().chainSupported, false);
  // The wire probe writes the verdict right after construction (index.js).
  service.chainSupported = true;
  assert.equal(service.snapshot().chainSupported, true);
});

// ── ticket 04: the chain entries availability verdicts ──────────────────────

test('doctor grades mainChain entries with the specialist-chain verdict', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');
  const { createFallbackStore } = await import('../fallback-store.js');
  const base = { list: () => [] };
  const makeService = (llm, config) => new OpencodeSlimToolsService(
    new Context(), 'opencodeSlim', base, { definitions: () => [] }, llm, config, { getProvider: () => ({}) }, null, createFallbackStore(),
  );

  // No live config: no chain entries are declared, so the list is empty.
  const bareView = await makeService(null, null).doctor();
  assert.deepEqual(bareView.mainChain.entries, [], 'no config → no entry verdicts');

  // llm missing: a configured entry fails with the llm-missing reason; an
  // unset entry is skipped by the walker, so its verdict says unset.
  const config = volatileConfig({
    mainFallbacks: [
      { provider: 'anthropic', model: 'claude', effort: 'high' },
      { provider: '', model: '', effort: 'default' },
    ],
    schemes: [{ id: 'default', specialists: {} }],
  });
  const view = await makeService(null, config).doctor();
  assert.equal(view.mainChain.entries.length, 2);
  assert.equal(view.mainChain.entries[0].ok, false);
  assert.ok(view.mainChain.entries[0].reason.includes('llm 服务缺失'));
  assert.deepEqual(view.mainChain.entries[1], { ok: true, unset: true });

  // The verdict walks the same resolveCallConfig the reroute uses — the
  // effort rides along as reasoningEffort, with no inherit placeholder.
  const seen = [];
  const llm = {
    resolveCallConfig: (callConfig) => {
      seen.push(callConfig);
      return { provider: callConfig.provider, model: callConfig.model, apiKey: 'k', baseUrl: 'u' };
    },
  };
  await makeService(llm, config).doctor();
  assert.deepEqual(seen[0], { provider: 'anthropic', model: 'claude', reasoningEffort: 'high' }, 'the effort rides into the preflight');
});

// ── 工具级例外：doctor staleness（spec Q6）─────────────────────────────────

test('doctor reports tool exceptions the live snapshot can no longer explain', async () => {
  const { OpencodeSlimToolsService } = await import('../index.js');
  const base = {
    list: () => [
      { name: 'github', status: { state: 'connected' } },
      { name: 'docs', status: { state: 'connected' } },
    ],
  };
  const tools = { definitions: () => [{ name: 'mcp__github__list_issues', readOnly: true }] };
  const config = volatileConfig({
    externalToolExceptions: {
      'mcp__github__create_issue': 'allow',
      'mcp__gone__x': 'allow',
      'mcp__docs__anything': 'deny',
      'mcp__github__list_issues': 'deny', // fresh — never reported
    },
    schemes: [{ id: 'default', specialists: {} }],
  });
  const service = new OpencodeSlimToolsService(
    new Context(), 'opencodeSlim', base, tools, null, config, { getProvider: () => ({}) },
  );
  const view = await service.doctor();
  assert.deepEqual(view.toolExceptions, [
    { name: 'mcp__github__create_issue', verdict: 'allow', kind: 'missing-tool' },
    { name: 'mcp__gone__x', verdict: 'allow', kind: 'missing-service' },
    { name: 'mcp__docs__anything', verdict: 'deny', kind: 'no-detail' },
  ], 'input order kept, fresh entries skipped, verdicts carried');

  // No live config snapshot: the strict wire schema demands the key, so the
  // view degrades to null (the feature is not wired on this host).
  const bare = new OpencodeSlimToolsService(
    new Context(), 'opencodeSlim', base, tools, null, null, { getProvider: () => ({}) },
  );
  const bareView = await bare.doctor();
  assert.equal(bareView.toolExceptions, null, 'no live config → toolExceptions is null');

  // The strict registry schema admits every shape the view produces.
  const registryCtx = new Context();
  new TypertRegistry(registryCtx).register(TYPERT);
  const doctorDescriptor = registryCtx.typert.local.get('opencodeSlim/doctor');
  for (const sample of [bareView, view]) {
    const echoed = await doctorDescriptor.invoke(
      { opencodeSlim: { doctor: async () => sample } },
      {},
      undefined,
    );
    assert.deepEqual(echoed, sample, 'the strict wire schema admits the doctor view');
  }
});
