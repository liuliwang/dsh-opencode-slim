// Host-half contract tests (ticket 01, layer A: fake-host objects).
//
// The Cordis module system loads index.js as a plain native ESM module on the
// Node side and reads three named exports: `name` (must equal the Loader row
// id in cordis.patch.yml — the same id becomes the settings namespace in
// ticket 02), `inject` (host services the module wants), and `apply(ctx)`.
// No Config export exists yet: adding one is ticket 02's job, and its
// absence here is itself part of the ticket 01 contract.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plugin = await import('../index.js');

test('exports the loader contract: name matches the Loader row id, inject is an array', () => {
  assert.equal(plugin.name, 'opencode-slim');
  const yaml = readFileSync(path.join(packageRoot, 'cordis.patch.yml'), 'utf8');
  assert.match(yaml, /^\s*- id:\s*opencode-slim\s*$/m, 'name must equal the row id (settings namespace)');
  assert.ok(Array.isArray(plugin.inject));
  assert.equal(plugin.inject.length, 0, 'ticket 01 injects no host service');
});

test('apply is a synchronous no-op that never touches the context', () => {
  assert.equal(typeof plugin.apply, 'function');
  const hostile = new Proxy(
    {},
    {
      get(_target, key) {
        throw new Error(`apply must not read ctx.${String(key)} in ticket 01`);
      },
      set(_target, key) {
        throw new Error(`apply must not write ctx.${String(key)} in ticket 01`);
      },
    },
  );
  const result = plugin.apply(hostile);
  assert.equal(result, undefined, 'apply returns nothing in ticket 01');
});

test('no Config export exists yet (ticket 02 adds the schema)', () => {
  assert.equal(plugin.Config, undefined, 'ticket 01 must not declare a Config schema');
});

test('client and host halves agree on the settings namespace (row id)', () => {
  // Ticket 02 will read ctx.settings under this namespace from both halves;
  // pinning the id here keeps host and client from drifting apart.
  const clientSource = readFileSync(path.join(packageRoot, 'client.js'), 'utf8');
  assert.match(clientSource, /PLUGIN_ID\s*=\s*['"]dsh-opencode-slim['"]/, 'client registers under the package id');
  const yaml = readFileSync(path.join(packageRoot, 'cordis.patch.yml'), 'utf8');
  assert.match(yaml, /- id:\s*opencode-slim/, 'row id stays opencode-slim');
});
