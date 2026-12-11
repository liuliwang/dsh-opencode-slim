// Wire-contract regression test for the CLIENT half (the side that failed live):
// the descriptor handed to `ctx.remote.$mount` must survive the host registry's
// own registration validation — the exact step that rejected `mode: 'json'`
// with "strict codec has no create() factory" and left every 外部工具 button
// stuck on 未连接.
//
// Runs the host's real RemoteStore.register (`@deepseek-ai/dsh-typert-registry`),
// so a codec regression fails here instead of on the user's screen.
import './helpers/host-module-hook.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import { loadClientHalf, materialize } from './helpers/client-module.js';
import { fakeRequire } from './helpers/fake-require.js';
import { dom } from './helpers/dom.js';

const { Context } = await import('@deepseek-ai/cordis');
const { TypertRegistry } = await import('@deepseek-ai/dsh-typert-registry/lib/index.js');

const clientHalf = loadClientHalf();
clientHalf.exposePageGlobals({ window: dom.window, document: dom.document });
const mod = materialize(clientHalf.registrations[0], fakeRequire);
const T = mod.__test;

test('the client descriptor passes the host registry registration', () => {
  const ctx = new Context();
  new TypertRegistry(ctx);

  const dispose = ctx.typert.remotes.register({
    package: 'dsh-opencode-slim',
    descriptors: T.externalToolsInfo.descriptors,
  });

  const snapshot = ctx.typert.remotes.get('opencodeSlim/snapshot');
  const watch = ctx.typert.remotes.get('opencodeSlim/watch');
  assert.ok(snapshot, 'snapshot descriptor was not registered');
  assert.ok(watch, 'watch descriptor was not registered');
  assert.equal(watch.mode, 'stream');
  assert.equal(watch.cancellation.parameter, 'signal');

  dispose();
  assert.equal(ctx.typert.remotes.get('opencodeSlim/snapshot'), undefined);
});

test('the client descriptor keeps JSON pass-through codecs', () => {
  // `src-json` is what the registry validates without a create() factory; the
  // host side owns the strict schema (typert.js). If this ever becomes
  // `mode: 'json'` again, registration above fails with the live error.
  for (const descriptor of T.externalToolsInfo.descriptors) {
    assert.equal(descriptor.result.mode, 'src-json', descriptor.id);
    if (descriptor.id.endsWith('opencodeSlim/vision')) {
      assert.equal(descriptor.parameters.length, 1, descriptor.id);
      assert.equal(descriptor.parameters[0].name, 'providers', descriptor.id);
      assert.equal(descriptor.parameters[0].source, 'json', descriptor.id);
      assert.equal(descriptor.parameters[0].codec.mode, 'src-json', descriptor.id);
    } else {
      assert.equal(descriptor.parameters.length, 0, descriptor.id);
    }
  }
});
