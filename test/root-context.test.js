// root-context.js unit tests (ADR 0007): the root-key split between cordis
// generations and the fake-host fallback. The real @deepseek-ai/cordis (via
// prepare-test-env junctions) is the 0.3.0 build, so ROOT_KEY resolves to the
// static symbol here; the 0.2.x string-key branch is covered by feeding
// findRoot a 'root' key directly against a legacy-shaped fake.
import './helpers/host-module-hook.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { findRoot, rootOf, ROOT_KEY } = await import('../root-context.js');
const { Context } = await import('@deepseek-ai/cordis');

test('ROOT_KEY tracks the installed cordis generation', () => {
  // 0.3.0 cordis exposes Context.root as a static symbol; 0.2.x had no
  // static root at all (the string property lived on the context instead).
  if (typeof Context.root === 'symbol') {
    assert.equal(ROOT_KEY, Context.root);
  } else {
    assert.equal(ROOT_KEY, 'root');
  }
});

test('findRoot resolves a legacy 0.2.x-shaped root (own string property)', () => {
  const root = { on() {} };
  root.root = root; // 0.2.x constructor: this.root = self (own property of the root context)
  const ctx = Object.create(root); // children inherit `root` via the prototype chain
  assert.equal(findRoot(ctx, 'root'), root);
});

test('findRoot resolves a 0.3.0-shaped root (own symbol property)', () => {
  const root = { on() {} };
  const ctx = { [Context.root ?? Symbol('root')]: root };
  const key = typeof Context.root === 'symbol' ? Context.root : Object.getOwnPropertySymbols(ctx)[0];
  assert.equal(findRoot(ctx, key), root);
});

test('findRoot falls back to ctx for minimal fake hosts (neither key present)', () => {
  const ctx = { on() {} };
  assert.equal(findRoot(ctx, 'root'), ctx);
  assert.equal(findRoot(ctx, Symbol('missing')), ctx);
  assert.equal(findRoot(undefined, 'root'), undefined);
});

test('findRoot rejects a root that cannot take listeners', () => {
  const ctx = { root: { nope: true }, on() {} };
  assert.equal(findRoot(ctx, 'root'), ctx);
});

test('rootOf against a plain fake ctx returns ctx itself', () => {
  const ctx = { on() {} };
  assert.equal(rootOf(ctx), ctx);
});
