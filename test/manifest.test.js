// Manifest contract tests (ticket 01).
//
// These are plain `node --test` assertions on the package manifest and the
// files the DSH installer / plugin page depend on. The live resolution proof
// for the Loader row is the install smoke test (plugin_manager), not a regex —
// here we only check the declaration exists and points at real files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(packageRoot, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));
const manifest = readJson('package.json');

test('package identity: dsh-opencode-slim, publishable (ADR 0004), ESM, minimal runtime dependencies', () => {
  assert.equal(manifest.name, 'dsh-opencode-slim');
  assert.equal(manifest.type, 'module', 'host half is native ESM');
  // ADR 0004: the package is published to npm for marketplace distribution —
  // the manifest must stay publishable and carry the discovery metadata the
  // market feed and detail pages read.
  assert.ok(!('private' in manifest), 'private must stay removed so npm publish is possible');
  assert.equal(manifest.repository?.url, 'git+https://github.com/liuliwang/dsh-opencode-slim.git');
  // ADR 0006: two supported host windows — 0.2.2 (session catalog face) and
  // 0.3.0 (models catalog face); the client forks on feature detection.
  assert.equal(manifest.engines?.dsh, '>=0.2.2-rc.5 <0.2.3 || >=0.3.0-rc.1');
  // zod is the strict result codec of the typert face (typert.js) — the one
  // deliberate runtime dependency; nothing else may sneak in.
  assert.deepEqual(manifest.dependencies, { zod: '^4.6.6' });
});

test('exports provide "." and "./client", both pointing at existing files', () => {
  for (const key of ['.', './client']) {
    const target = manifest.exports?.[key];
    assert.equal(typeof target, 'string', `exports["${key}"] must be a plain string target`);
    assert.ok(existsSync(path.join(packageRoot, target)), `exports["${key}"] -> ${target} must exist`);
  }
});

test('dsh.client declares platform web and the host client packages it needs', () => {
  const client = manifest.dsh?.client;
  assert.equal(client?.platform, 'web');
  assert.ok(Array.isArray(client?.inject) && client.inject.length > 0, 'inject must list host client packages');
  // locale: dictionaries/label plumbing; ui-settings: the settings.section slot
  // home that ticket 02 registers into.
  for (const pkg of ['@deepseek-ai/dsh-client-locale', '@deepseek-ai/dsh-client-ui-settings']) {
    assert.ok(client.inject.includes(pkg), `dsh.client.inject must include ${pkg}`);
  }
});

test('dsh.bundle.patch points at an existing patch file declaring exactly one Loader row', () => {
  const patchRel = manifest.dsh?.bundle?.patch;
  assert.equal(typeof patchRel, 'string');
  const patchPath = path.join(packageRoot, patchRel);
  assert.ok(existsSync(patchPath), `${patchRel} must exist`);
  const yaml = read(patchRel);
  const insertCount = yaml.match(/^- insert:/gm)?.length ?? 0;
  assert.equal(insertCount, 1, 'exactly one insert operation (one Loader row)');
  assert.match(yaml, /^\s*- id:\s*opencode-slim\s*$/m, 'row id (this becomes the settings namespace)');
  assert.match(yaml, /^\s*name:\s*['"]?dsh-opencode-slim['"]?\s*$/m, 'row name resolves to this package');
});

test('plugins-page meta: zh and en both carry non-empty title and description', () => {
  for (const lang of ['en', 'zh']) {
    const dict = readJson(path.join('locale', `${lang}.json`));
    assert.equal(typeof dict.meta?.title, 'string');
    assert.ok(dict.meta.title.length > 0, `${lang} meta.title must be non-empty`);
    assert.equal(typeof dict.meta?.description, 'string');
    assert.ok(dict.meta.description.length > 0, `${lang} meta.description must be non-empty`);
  }
  // Ticket 29: the plugins-page meta.title follows the section's
  // 「智能体团队」 naming (spec 2026-12-15 增量决策 6), both languages alike.
  assert.equal(readJson(path.join('locale', 'zh.json')).meta.title, '智能体团队');
  assert.equal(readJson(path.join('locale', 'en.json')).meta.title, 'Agent team');
});

test('LICENSE is MIT; NOTICE records both upstream projects', () => {
  assert.match(read('LICENSE'), /MIT License/);
  const notice = read('NOTICE');
  assert.match(notice, /alvinunreal\/oh-my-opencode-slim/);
  assert.match(notice, /code-yeongyu\/oh-my-opencode/);
});

test('GLOSSARY.md carries every canonical term identifier from the spec', () => {
  const glossary = read('GLOSSARY.md');
  const identifiers = [
    'main session',
    'lead',
    'specialist',
    'explorer',
    'oracle',
    'designer',
    'fixer',
    'observer',
    'read-only specialist',
    'read-write specialist',
    'delegation',
    'routing section',
    'assignment',
    'scheme',
    'inherit',
    'reasoning effort',
    'external tools',
    'query-only tool',
    'unavailable',
    'master switch',
  ];
  for (const id of identifiers) {
    assert.ok(glossary.includes(id), `GLOSSARY.md must contain the term "${id}"`);
  }
});

test('.gitignore keeps node_modules out of the repository', () => {
  assert.match(read('.gitignore'), /node_modules/);
});
