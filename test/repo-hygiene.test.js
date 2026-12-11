// Repo hygiene (retro 2026-12-11).
//
// Two mechanical guards born from real incidents: a directory-level `git add
// .scratch` once swept debug artifacts into a commit (118 files, incl. a
// cookie-shaped file), and host-half tests once asserted on temporary diag
// probes, so stripping the probes before commit broke the suite. Production
// wiring only: debug artifacts stay untracked, and the production sources
// carry no diag probe wiring — a probe that earned a permanent place gets
// promoted into a real module and its own test, never smuggled in as diag.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const trackedPaths = () =>
  execFileSync('git', ['ls-files', '-z'], { cwd: packageRoot, maxBuffer: 16 * 1024 * 1024 })
    .toString()
    .split('\0')
    .filter(Boolean);

test('git index stays free of debug artifacts and credential-shaped files', () => {
  const forbidden = [
    /(?:^|\/)tmp-debug\//,
    /(?:^|\/)ui-mock\//,
    /(?:^|\/)host-diag\.log$/,
    /\.baiduyun\.uploading\.cfg$/,
    /cookie/i,
  ];
  const hits = trackedPaths().filter((p) => forbidden.some((re) => re.test(p)));
  assert.deepEqual(
    hits,
    [],
    'tracked paths must not include artifact/cookie files — stage tracker pages by path, never by directory',
  );
});

test('production sources carry no diag probe wiring', () => {
  const probeMarkers = [
    /from\s+['"]\.\/diag(\.js)?['"]/,
    /import\s*\(\s*['"]\.\/diag/,
    /require\(\s*['"]\.\/diag/,
    /\bdiag\.(probe|mark|inject|log|point|note)\b/,
  ];
  const sources = readdirSync(packageRoot).filter((f) => f.endsWith('.js'));
  assert.ok(sources.length >= 5, 'expected the production sources at the package root');
  for (const file of sources) {
    const text = readFileSync(path.join(packageRoot, file), 'utf8');
    for (const re of probeMarkers) {
      assert.doesNotMatch(
        text,
        re,
        `${file} must not wire diag probes — archive them under .scratch/dsh-opencode-slim/tmp-debug/`,
      );
    }
  }
});
