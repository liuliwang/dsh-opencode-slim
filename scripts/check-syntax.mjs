#!/usr/bin/env node
// Syntax gate: `node --check` every source file. Run by `npm run check` and
// CI. Catches edits that leave a file unparseable before the test suite even
// boots (a broken client.js would otherwise surface as a confusing heap of
// test failures, or worse — as nothing, when the browser bundle silently
// skips the broken plugin).
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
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

console.log(`${files.length} file(s) checked, ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
