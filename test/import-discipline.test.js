// Mechanical enforcement of the import discipline (CODING_STANDARDS.md,
// 机械规则 #2). Bare @deepseek-ai specifiers resolve through the asar
// fallback in test/helpers/host-module-hook.js — but a static import is
// resolved at link time, BEFORE any module body (the hook's included) runs,
// so it bypasses the hook entirely and only works when
// `npm run prepare-test-env` has already junctioned the packages in.
// Host-module tests therefore import the hook as their FIRST import line and
// dynamically `await import` every host module after it.
//
// Rules over test/*.test.js (helpers manage themselves):
//  1. no static `import … from '@deepseek-ai/…'`;
//  2. any dynamic import of a bare `@deepseek-ai/…` specifier or a `../`
//     repo source requires `import './helpers/host-module-hook.js';` as the
//     file's first import line.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const here = path.dirname(fileURLToPath(import.meta.url));
const HOOK_IMPORT = "import './helpers/host-module-hook.js';";

const files = readdirSync(here)
  .filter((name) => name.endsWith('.test.js'))
  .sort();

for (const name of files) {
  test(`import discipline: ${name}`, () => {
    const source = readFileSync(path.join(here, name), 'utf8');
    const lines = source.split('\n');

    const staticHostImports = lines.filter((line) =>
      /^import\s[^;]*from\s+['"]@deepseek-ai\//.test(line),
    );
    assert.deepEqual(
      staticHostImports,
      [],
      'static @deepseek-ai imports resolve at link time and bypass the host-module hook; await import them dynamically instead',
    );

    const loadsHostOrRepoSource = /await\s+import\(\s*['"](?:@deepseek-ai\/|\.\.\/)/.test(source);
    if (!loadsHostOrRepoSource) return;

    const firstImport = lines.find((line) => /^import\b/.test(line));
    assert.ok(
      firstImport,
      `${name} dynamically imports host/repo modules but has no import statements`,
    );
    assert.equal(
      firstImport.trim(),
      HOOK_IMPORT,
      `${name} must import './helpers/host-module-hook.js' as its first import line before dynamically loading host modules`,
    );
  });
}
