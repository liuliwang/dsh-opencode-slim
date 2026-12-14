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

// Retro 2026-12-14 (issue 23 docs): the catalog diagnostics quote three
// interface strings verbatim in six places — both READMEs × settings row /
// behavior bullet / FAQ — and structure-only guards cannot watch content.
// Extract the strings from client.js itself (the single source of truth; its
// zh locale block precedes the en one) so any interface-text change turns red
// here until the READMEs follow in the same commit.
test('READMEs quote the catalog interface strings verbatim from client.js', () => {
  const client = readFileSync(path.join(packageRoot, 'client.js'), 'utf8');
  const zhString = (key) => {
    const values = [...client.matchAll(new RegExp(`${key}:\\s*'([^']+)'`, 'g'))]
      .map((m) => m[1])
      .filter((s) => /\p{Script=Han}/u.test(s));
    assert.ok(values.length >= 1, `client.js locale must carry a zh string for ${key}`);
    return values[0];
  };
  const pinned = ['catalogErrorTimeout', 'catalogErrorFace', 'catalogRetry'].map(zhString);
  for (const name of ['README.md', 'README.en.md']) {
    const text = readFileSync(path.join(packageRoot, name), 'utf8');
    for (const s of pinned) {
      assert.ok(
        text.includes(s),
        `${name} must quote the client.js interface string 「${s}」 verbatim — update both READMEs in the same commit as the locale change`,
      );
    }
  }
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

// Retro 2026-12-13 (issue 24): 0.3.0 deleted `tools.definitions()`, and with
// two raw call sites one adapted while the other silently died (the readonly
// allowlist stopped applying on the new host). The enumeration now lives only
// inside the two dual-host adapters — index.js `toolDefinitions` and the
// `enumerate` closure of delegation.js `restrictReadOnlyChild` — so the next
// host-side rename is absorbed at two pinned places. Honest boundary: this
// cannot catch the deletion itself (local tests run against the 0.2.2 peers);
// it catches a NEW raw call site outside the adapters. Live-host verification
// stays on the manual smoke checklist (docs/development.md 桌面联调链路).
test('host tools enumeration stays inside the declared dual-host adapters', () => {
  const expected = new Map([
    // [file, expected raw-call count]: .getAll( / .definitions( occurrences.
    ['index.js', { getAll: 1, definitions: 1 }],
    ['delegation.js', { getAll: 1, definitions: 1 }],
  ]);
  const sources = readdirSync(packageRoot).filter((f) => f.endsWith('.js'));
  const outside = [];
  const inside = new Map([...expected].map(([file]) => [file, { getAll: 0, definitions: 0 }]));
  for (const file of sources) {
    const text = readFileSync(path.join(packageRoot, file), 'utf8');
    for (const name of ['getAll', 'definitions']) {
      const count = (text.match(new RegExp(`\\.${name}\\(`, 'g')) ?? []).length;
      if (expected.has(file)) inside.get(file)[name] = count;
      else if (count > 0) outside.push(`${file}: ${count} raw .${name}( call(s)`);
    }
  }
  assert.deepEqual(
    outside,
    [],
    'raw tools enumeration belongs in the dual-host adapters (index.js toolDefinitions, delegation.js restrictReadOnlyChild) — route new call sites through them instead of calling the host API directly',
  );
  for (const [file, want] of expected) {
    assert.deepEqual(
      inside.get(file),
      want,
      `${file} adapter call counts drifted — if the adapters changed shape, update this pin in the same commit`,
    );
  }
});
