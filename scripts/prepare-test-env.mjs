// Prepare the local test environment (idempotent):
//
// 1. Rebuild node_modules over the flat asar extraction (host's exact
//    typert-loader / typert-registry / gateway code, used by the tests to run
//    the same validation the running desktop app performs).
// 2. Point the workspace's @deepseek-ai folder at per-package junctions so
//    bare imports resolve: plugin peers come from node_modules/.dsh-host (the
//    versions the host bundles for us), and the host-side test-only packages
//    (typert-loader, typert-registry, api-gateway) come from the asar
//    extraction. Without this, `import '@deepseek-ai/dsh-typert-loader'` in a
//    test cannot resolve — the app itself resolves it inside its own tree.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const workspace = join(here, '..');
const extraction = process.env.DSH_ASAR_EXTRACTION ?? 'C:\\Users\\79937\\AppData\\Local\\Temp\\dsh-extracted';

execFileSync(process.execPath, [join(here, 'link-asar-node-modules.mjs'), extraction], { stdio: 'inherit' });

// 1) ASAR extraction is there? Everything below fails loudly without it.
const extractionNodeModules = join(extraction, 'node_modules');
if (!existsSync(join(extractionNodeModules, '@deepseek-ai', 'dsh-typert-loader'))) {
  console.error(`prepare-test-env: no dsh-typert-loader under ${extractionNodeModules}`);
  console.error('extract it with the asar probe CLI (see scripts/link-asar-node-modules.mjs header)');
  process.exit(1);
}

// 2) Per-package junctions for @deepseek-ai imports.
const scopeDir = join(workspace, 'node_modules', '@deepseek-ai');
if (existsSync(scopeDir)) rmSync(scopeDir, { recursive: true, force: true });
mkdirSync(scopeDir, { recursive: true });

const hostPeersDir = join(workspace, 'node_modules', '.dsh-host', '@deepseek-ai');
if (!existsSync(hostPeersDir)) {
  console.error('prepare-test-env: node_modules/.dsh-host/@deepseek-ai is missing.');
  console.error("Fresh worktree? The folder is a git-ignored junction into the main checkout — recreate it there (cmd: mklink /J node_modules\\.dsh-host <main-repo>\\node_modules\\.dsh-host), npm install, then re-run.");
  process.exit(1);
}
const peers = readdirSync(hostPeersDir);
for (const name of peers) {
  symlinkSync(join(hostPeersDir, name), join(scopeDir, name), 'junction');
}

// Test-only host packages not shipped as plugin peers: resolve from the asar
// extraction (the host's exact code).
const fromExtraction = ['dsh-typert-loader', 'dsh-typert-registry', 'dsh-api-gateway'];
for (const name of fromExtraction) {
  const source = join(extractionNodeModules, '@deepseek-ai', name);
  const target = join(scopeDir, name);
  if (existsSync(join(source, 'lib', 'index.js')) && !existsSync(target)) {
    symlinkSync(source, target, 'junction');
  }
}

// 3) Bare deps imported by the extraction tree that the asar extraction does
//    not carry: the probe extraction covers only the @deepseek-ai scope, but
//    dsh-typert-registry also imports bare `zod`. Bridge it from the
//    workspace's own node_modules (a declared repo dependency) so resolution
//    from inside the extraction tree succeeds.
const zodSource = join(workspace, 'node_modules', 'zod');
if (!existsSync(join(zodSource, 'package.json'))) {
  console.error('prepare-test-env: workspace node_modules/zod is missing.');
  console.error('dsh-typert-registry imports bare zod and the asar extraction does not carry it — run npm install first.');
  process.exit(1);
}
const zodTarget = join(extractionNodeModules, 'zod');
if (!existsSync(zodTarget)) {
  symlinkSync(zodSource, zodTarget, 'junction');
}

console.log(`prepare-test-env: ${peers.length} peers + test-only host packages linked`);
