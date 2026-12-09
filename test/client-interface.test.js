// Interface harness tests (ticket 01, B layer): exercise client.js exactly the
// way the DSH module system does — classic-script evaluation capturing the
// factory, then factory invocation with the seed-module require.
//
// The `__test` convention: the factory return may expose `__test` carrying
// pure, host-independent helpers (a probe component, exported constants) for
// the harness self-check. The loader ignores unknown keys, so shipping it is
// harmless; the convention is documented in client.js and the README.

import test from 'node:test';
import assert from 'node:assert/strict';
import { jsx } from 'react/jsx-runtime';

import { loadClientHalf, materialize } from './helpers/client-module.js';
import { fakeRequire } from './helpers/fake-require.js';
import { dom, mount, getByRole, click } from './helpers/dom.js';

const PLUGIN_ID = 'dsh-opencode-slim';

// Materialization IS production: the factory runs with the page realm active
// (it injects the claimed stylesheet there), so every test that materializes
// exposes the simulated realm first. Loading without exposing stays possible
// and is what proves the script itself touches `window` only.
function preparedClient() {
  const client = loadClientHalf();
  client.exposePageGlobals({ window: dom.window, document: dom.document });
  return client;
}

test('client.js evaluates as a classic script registering exactly one factory under the package id', () => {
  const client = preparedClient();
  assert.equal(client.registrations.length, 1, 'exactly one __ModuleLoader__.load call');
  assert.equal(client.registrations[0].id, PLUGIN_ID);
  assert.equal(typeof client.registrations[0].factory, 'function');
});

test('materializing the factory yields the loader contract (named apply + inject) and no forbidden requires', () => {
  const client = preparedClient();
  const mod = materialize(client.registrations[0], fakeRequire);
  assert.equal(typeof mod.apply, 'function');
  assert.ok(Array.isArray(mod.inject));
  assert.equal(mod.inject.length, 0, 'ticket 01 uses no client service');
});

test('materialization injects the claimed plugin stylesheet exactly once', () => {
  const client = preparedClient();
  materialize(client.registrations[0], fakeRequire);
  const selector = `style[data-plugin="${PLUGIN_ID}"]`;
  const tags = dom.document.querySelectorAll(selector);
  assert.equal(tags.length, 1, 'exactly one style tag claimed by the module system');
  assert.match(tags[0].dataset.pluginCss, new RegExp(`^${PLUGIN_ID}/`), 'data-plugin-css names the stylesheet');
  assert.ok(
    tags[0].textContent.includes('dsh-opencode-slim'),
    'stylesheet text is carried inside the tag so eviction drops the styles too',
  );
  // Remount path (eviction + HMR): the guard must not duplicate the tag.
  materialize(client.registrations[0], fakeRequire);
  assert.equal(dom.document.querySelectorAll(selector).length, 1);
});

test('apply() stays a no-op: it must not touch any client service in ticket 01', () => {
  const client = preparedClient();
  const mod = materialize(client.registrations[0], fakeRequire);
  const hostile = new Proxy(
    {},
    {
      get(_target, key) {
        throw new Error(`apply must not use the "${String(key)}" service in ticket 01`);
      },
    },
  );
  assert.doesNotThrow(() => mod.apply(hostile));
});

test('harness self-check: mount the probe, find it by role and name, click, assert visible text', async () => {
  const client = preparedClient();
  const mod = materialize(client.registrations[0], fakeRequire);
  const Probe = mod.__test?.Probe;
  assert.equal(typeof Probe, 'function', 'the factory must expose __test.Probe for the harness self-check');
  const view = await mount(jsx(Probe, {}));
  const button = getByRole(view.container, 'button', { name: 'probe:idle' });
  await click(button);
  assert.equal(view.container.textContent, 'probe:clicked');
  await view.unmount();
});
