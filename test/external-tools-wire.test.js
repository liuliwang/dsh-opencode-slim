// Wire-contract regression test for the CLIENT half (the side that failed live):
// the descriptor handed to `ctx.remote.$mount` must survive BOTH host validations
// — the gateway's `requireStrictCodec` ("has no strict codec") and the typert
// registry's strict-codec `create()` factory check — the two rejections that
// left every 外部工具 button stuck on 未连接.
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

test('the client descriptor keeps strict parameter codecs', () => {
  // The gateway only strict-validates business INPUTS (`requireStrictInputs`);
  // results may stay src-json (they carry no decode). Each input carries the
  // canonical pair: `codec` for the host registry decode and `strictCodec` for
  // the page-side zod input — both need a `create()` factory and a jsonSchema.
  const assertCodec = (codec) => {
    assert.equal(codec.mode, 'strict');
    assert.equal(typeof codec.create, 'function', 'strict codec must carry create()');
    assert.ok(codec.jsonSchema, 'strict codec must carry a jsonSchema');
  };
  for (const descriptor of T.externalToolsInfo.descriptors) {
    assert.equal(descriptor.result.mode, 'src-json', descriptor.id);
    for (const parameter of descriptor.parameters) {
      if (parameter.source === 'json') assertCodec(parameter.codec);
      if (parameter.strictCodec !== undefined) assertCodec(parameter.strictCodec);
    }
  }
});

test('gateway-style strict-inputs gate rejects any src-json business parameter', () => {
  // Mirrors the gateway's `requireStrictInputs` walk (client.browser.js) over
  // the WHOLE contribution the page hands to $mount — not just the vision
  // endpoint. A single src-json business input here is exactly the 13-E bug
  // class: the contribution is rejected before the namespace is installed and
  // the settings page freezes on 未连接.
  const violations = [];
  for (const descriptor of T.externalToolsInfo.descriptors) {
    for (const parameter of descriptor.parameters) {
      if (parameter.source !== 'json') continue;
      if (parameter.codec.mode !== 'strict') {
        violations.push(`${descriptor.id}:${parameter.name} codec=${parameter.codec.mode}`);
      }
      if (typeof parameter.codec.create !== 'function') {
        violations.push(`${descriptor.id}:${parameter.name} codec lacks create()`);
      }
      if (!parameter.codec.jsonSchema) {
        violations.push(`${descriptor.id}:${parameter.name} codec lacks jsonSchema`);
      }
    }
  }
  assert.deepEqual(violations, [], 'gateway strict-inputs gate would reject the contribution');
});
