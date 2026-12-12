// Repo hygiene (retro 2026-12-11).
//
// Two mechanical guards born from real incidents: a directory-level `git add
// .scratch` once swept debug artifacts into a commit (118 files, incl. a
// cookie-shaped file), and host-half tests once asserted on temporary diag
// probes, so stripping the probes before commit broke the suite. Production
// wiring only: debug artifacts stay untracked, and the production sources
// carry no diag probe wiring — a probe that earned a permanent place gets
// promoted into a real module and its own test, never smuggled in as diag.
//
// Two more mechanical guards followed (retro 2026-12-12, after an absolute
// personal path shipped in the README install steps): user-facing READMEs
// stay machine-agnostic (a `<repo>`-style placeholder, never a real path),
// and the bilingual READMEs carry the same heading structure so one language
// cannot gain a section the other never hears about.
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

test('user-facing READMEs stay machine-agnostic', () => {
  const personal = [
    // A drive path like C:\repo or D:/repo — but not the "s:/" inside https://
    // (the letter must start a word) and not a scheme's double slash.
    /(?<![A-Za-z])[A-Za-z]:[\\/](?!\/)/, // Windows drive letters (C:\repo, d:/repo)
    /(?<![A-Za-z])\/Users\//, // macOS home directories
    /(?<![A-Za-z])\/home\//, // Linux home directories
    /BaiduSyncdisk/i, // this machine's sync root
  ];
  const hits = [];
  for (const name of ['README.md', 'README.en.md']) {
    const text = readFileSync(path.join(packageRoot, name), 'utf8');
    for (const marker of personal) {
      if (marker.test(text)) hits.push(`${name}: ${marker}`);
    }
  }
  assert.deepEqual(
    hits,
    [],
    'README install steps address every machine — write them with a <repo>-style placeholder; real absolute paths live in each reader\'s own setup, never in the doc',
  );
});

test('bilingual READMEs keep the same heading structure', () => {
  const levels = (name) =>
    readFileSync(path.join(packageRoot, name), 'utf8')
      .split('\n')
      .filter((line) => /^#{1,6}\s/.test(line))
      .map((line) => line.match(/^#+/)[0].length);
  const zh = levels('README.md');
  const en = levels('README.en.md');
  assert.deepEqual(
    zh,
    en,
    'README.md and README.en.md must carry the same sections in the same order — add a section to both languages or to neither',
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
