// Wire-contract tests for the strict Typert host face (typert.js).
//
// These run the HOST'S OWN code — @deepseek-ai/dsh-typert-loader (the
// validateTypertManifest the real app's loader calls) and
// @deepseek-ai/dsh-typert-registry (the registry the gateway claims through) —
// against the plugin's manifest, so a restart is not needed to know whether
// the gateway will accept it. `npm run prepare-test-env` wires the host
// packages in from the asar extraction; see that script's header.
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Context } from '@deepseek-ai/cordis';
import { validateTypertManifest } from '@deepseek-ai/dsh-typert-loader/lib/index.js';
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry/lib/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const { TYPERT } = await import('../typert.js');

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
  assert.ok(snapshot, 'snapshot endpoint missing from the registry');
  assert.ok(watch, 'watch endpoint missing from the registry');
  assert.equal(snapshot.id, 'dsh-opencode-slim#opencodeSlim/snapshot');
  assert.equal(watch.mode, 'stream');
  assert.equal(watch.cancellation.parameter, 'signal');
  assert.equal(snapshot.service, 'opencodeSlim');
  assert.equal(watch.service, 'opencodeSlim');
  assert.equal(local.hasSeen('opencodeSlim/snapshot'), true);
  assert.deepEqual(
    local.list().map((descriptor) => `${descriptor.namespace}/${descriptor.method}`).sort(),
    ['opencodeSlim/snapshot', 'opencodeSlim/watch'],
  );
});

test('result codec round-trips a real snapshot and rejects malformed payloads', () => {
  const ctx = new Context();
  new TypertRegistry(ctx).register(TYPERT);
  const create = ctx.typert.local.get('opencodeSlim/snapshot').result.create;

  const value = create().parse({
    connected: [{ id: 'sequential-thinking', tools: [{ name: 'mcp__sequential-thinking__sequentialthinking', readOnly: null }] }],
    failures: [{ id: 'github', message: 'connect failed' }],
  });
  assert.equal(value.connected[0].id, 'sequential-thinking');
  assert.equal(value.failures[0].message, 'connect failed');

  assert.throws(() => create().parse({ connected: [{ id: 'x' }] }));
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
  });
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

test('client.js inlines the same endpoints the typert face declares', async () => {
  const source = await readFile(join(here, '..', 'client.js'), 'utf8');
  assert.ok(source.includes('opencodeSlim/snapshot'), 'client.js lost the snapshot endpoint');
  assert.ok(source.includes('opencodeSlim/watch'), 'client.js lost the watch endpoint');
});
