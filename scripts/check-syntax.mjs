#!/usr/bin/env node
// Syntax gate: `node --check` every source file. Runs as the first leg of
// `npm run check` (which then goes on to run the full test suite, so the
// single "check" command is the honest local gate), and standalone in CI
// ahead of `npm test` so a broken file surfaces in seconds instead of as a
// confusing heap of test failures — or worse, as nothing, when the browser
// bundle silently skips the broken plugin.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const roots = ['index.js', 'client.js', 'typert.js', 'config.js', 'specialists.js', 'delegation.js', 'scripts', 'test'];
const files = [];

function walk(path) {
  const stats = statSync(path);
  if (stats.isDirectory()) {
    for (const name of readdirSync(path)) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      walk(join(path, name));
    }
    return;
  }
  if (/\.m?js$/.test(path)) files.push(path);
}

for (const root of roots) walk(root);

let failures = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (error) {
    failures += 1;
    console.error(`${relative(process.cwd(), file)}: ${String(error.stderr ?? error.message).trim()}`);
  }
}

// ── UI hygiene gates ─────────────────────────────────────────────────────────
// Retro follow-ups: two rules the test suite cannot see. (1) client.js CSS
// colors must ride host alias vars — a bare literal outside a var(...) fallback
// breaks dark mode. (2) a test scrubbing a glyph with .replace('<glyph>', '')
// is dead code once the glyph disappears from client.js: the suite stays green
// while asserting nothing.

const ALLOWED_COLORS = new Set(['rgba(0,0,0,.2)']); // switch-knob box-shadow only
const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|light-dark\(/g;
const GLYPH_RE = /\.replace\(\s*'([^']+)'\s*,\s*''\s*\)/g;

const clientSrc = readFileSync('client.js', 'utf8');

// Blank out var(...) spans in place — same-length spaces keep offsets valid,
// so reported line numbers stay real. The content matcher stops at the first
// closing paren no nested var( blocks, so both `var(--a, rgba(…))` and
// `var(--a, var(--b, #fff))` converge to spaces after a few rounds; any stray
// `)` left behind is inert for the color scan.
let masked = clientSrc;
for (let previous = ''; masked !== previous; ) {
  previous = masked;
  masked = masked.replace(/var\((?:(?!var\()[^)])*\)/g, (whole) => ' '.repeat(whole.length));
}
for (const match of masked.matchAll(COLOR_RE)) {
  if (ALLOWED_COLORS.has(match[0])) continue;
  const line = clientSrc.slice(0, match.index).split('\n').length;
  failures += 1;
  console.error(`client.js:${line}: bare CSS color '${match[0]}' — colors must ride a host alias var(...) fallback (or join ALLOWED_COLORS here)`);
}

for (const file of files.filter((path) => /(^|[\\/])test[\\/]/.test(path))) {
  const src = readFileSync(file, 'utf8');
  for (const match of src.matchAll(GLYPH_RE)) {
    const glyph = match[1];
    if (clientSrc.includes(glyph)) continue;
    const line = src.slice(0, match.index).split('\n').length;
    failures += 1;
    console.error(`${relative(process.cwd(), file)}:${line}: dead scrub .replace('${glyph}', '') — '${glyph}' no longer exists in client.js; drop the scrub (the glyph became an SVG) or check what came back`);
  }
}

console.log(`${files.length} file(s) checked, ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
