// Host-module resolution hook for A-layer tests (dev-only, never shipped).
//
// The host half (index.js) imports real host packages — at least
// `@deepseek-ai/schemastery` — which do not exist in this repo's npm
// node_modules. This helper registers synchronous module hooks (Node ≥ 23.5
// `module.registerHooks`, present in the Node 26 this repo tests on) that
// resolve those bare specifiers by extracting the package straight out of the
// installed Desktop app's asar into `node_modules/.dsh-host/<pkg>/` and
// resolving to the extracted entry file. The extraction is cached on disk and
// in memory, so repeated runs are cheap.
//
// Usage: import this module FIRST in any test file that imports `../index.js`
// (ESM evaluates imports in order, so the hooks are active before index.js is
// resolved). Transitive dependencies of an extracted package (for example
// schemastery's `@deepseek-ai/cosmokit` and `@standard-schema/spec`) are
// resolved through the same hook chain.
//
// Override the archive location with `DSH_ASAR` when testing against another
// installation.

import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, '..', '..');
const extractRoot = path.join(packageRoot, 'node_modules', '.dsh-host');

const DEFAULT_ASAR = 'C:\\Users\\79937\\AppData\\Local\\Programs\\DeepSeek Harness\\resources\\app.asar';
const ASAR_PATH = process.env.DSH_ASAR ?? DEFAULT_ASAR;

// Every bare specifier that does not resolve normally is attempted here if it
// lives in the asar under one of these roots.
const ASAR_ROOTS = ['/dsh/node_modules/', '/node_modules/'];

// ── minimal asar reader (same wire format the Electron asar module reads) ──

function readAsarHeader(asarPath) {
  const fd = fs.openSync(asarPath, 'r');
  const sizeBuf = Buffer.alloc(16);
  fs.readSync(fd, sizeBuf, 0, 16, 0);
  const headerPickleSize = sizeBuf.readUInt32LE(4);
  const jsonLength = sizeBuf.readUInt32LE(12);
  const jsonBuf = Buffer.alloc(jsonLength);
  fs.readSync(fd, jsonBuf, 0, jsonLength, 16);
  const header = JSON.parse(jsonBuf.toString('utf8'));
  const dataOffset = 8 + headerPickleSize;
  return { fd, header, dataOffset };
}

function walk(node, prefix, out) {
  if (node.files) {
    for (const [name, child] of Object.entries(node.files)) walk(child, `${prefix}/${name}`, out);
  } else {
    out.push({ path: prefix, size: node.size, offset: node.offset, unpacked: !!node.unpacked });
  }
  return out;
}

function listFiles(header, prefix) {
  return walk(header, '', []).filter((f) => f.path.toLowerCase().startsWith(prefix.toLowerCase()));
}

function readAsarFile(asar, headerInfo, internalPath) {
  const matches = listFiles(headerInfo.header, internalPath)
    .filter((f) => f.path === internalPath.replace(/\\/g, '/'));
  if (matches.length === 0) throw new Error(`not found in asar: ${internalPath}`);
  const f = matches[0];
  if (f.unpacked) throw new Error(`file is unpacked outside the archive: ${internalPath}`);
  const buf = Buffer.alloc(f.size);
  fs.readSync(headerInfo.fd, buf, 0, f.size, headerInfo.dataOffset + Number(f.offset));
  return buf;
}

function extractSubtree(asar, headerInfo, internalPrefix, outDir) {
  let count = 0;
  for (const f of listFiles(headerInfo.header, internalPrefix)) {
    if (f.unpacked) continue;
    const rel = f.path.slice(internalPrefix.length).replace(/^\//, '');
    const target = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const buf = Buffer.alloc(f.size);
    fs.readSync(headerInfo.fd, buf, 0, f.size, headerInfo.dataOffset + Number(f.offset));
    fs.writeFileSync(target, buf);
    count += 1;
  }
  return count;
}

// ── package resolution over the extracted tree ──────────────────────────────

const extracted = new Set();

function packageJsonPath(specifier) {
  const [pkg] = specifier.startsWith('@')
    ? [specifier.split('/').slice(0, 2).join('/')]
    : [specifier.split('/')[0]];
  const subpath = specifier.slice(pkg.length); // '' or '/sub/path'
  return { pkg, subpath };
}

function extractPackage(pkg) {
  if (extracted.has(pkg)) return true;
  const target = path.join(extractRoot, pkg);
  const pkgJsonPath = path.join(target, 'package.json');
  // Trust the on-disk cache only when the entry file actually exists: an
  // interrupted extraction (package.json written, entry missing) used to
  // poison the cache forever, because re-extraction ran only when
  // package.json itself was absent.
  if (fs.existsSync(pkgJsonPath)) {
    try {
      const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
      const entry = resolveExport(pkg, '', pkgJson);
      if (fs.existsSync(entry)) {
        extracted.add(pkg);
        return true;
      }
    } catch {
      // Unreadable or unresolvable package.json: fall through and re-extract
      // from the asar (extractSubtree clears the target first). A package
      // that genuinely has no usable entry still fails later in the resolve
      // hook with the original message.
    }
  }
  let headerInfo;
  try {
    headerInfo = readAsarHeader(ASAR_PATH);
  } catch {
    return false;
  }
  try {
    for (const root of ASAR_ROOTS) {
      const prefix = `${root}${pkg}`;
      const probe = readAsarFile(ASAR_PATH, headerInfo, `${prefix}/package.json`);
      if (probe.length === 0) continue;
      fs.rmSync(target, { recursive: true, force: true });
      extractSubtree(ASAR_PATH, headerInfo, prefix, target);
      extracted.add(pkg);
      return true;
    }
  } finally {
    fs.closeSync(headerInfo.fd);
  }
  return false;
}

/** Pick the ESM entry (or subpath target) from an extracted package.json. */
function resolveExport(pkg, subpath, pkgJson) {
  const dir = path.join(extractRoot, pkg);
  const exportsField = pkgJson.exports;
  if (exportsField !== undefined) {
    const conditions = exportsField[subpath === '' ? '.' : subpath] ?? exportsField[`.${subpath}`];
    if (conditions !== undefined) {
      const target = typeof conditions === 'string'
        ? conditions
        : conditions.import ?? conditions.default;
      if (target !== undefined) return path.join(dir, target);
    }
    throw new Error(`host-module-hook: ${pkg} has no exports entry for "${subpath || '.'}"`);
  }
  if (subpath !== '') return path.join(dir, subpath);
  return path.join(dir, pkgJson.main ?? pkgJson.module ?? 'index.js');
}

let registered = false;

export function ensureHostModuleHook() {
  if (registered) return;
  registered = true;
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const isScoped = specifier.startsWith('@deepseek-ai/');
      const isKnownVendored = specifier === '@standard-schema/spec';
      if (!isScoped && !isKnownVendored) return nextResolve(specifier, context);
      try {
        // Prefer a real installation when one exists (normal resolution wins).
        return nextResolve(specifier, context);
      } catch {
        const { pkg, subpath } = packageJsonPath(specifier);
        if (!extractPackage(pkg)) {
          throw new Error(
            `host-module-hook: cannot resolve "${specifier}" — package not found in ${ASAR_PATH} ` +
              '(set DSH_ASAR to point at another installation)',
          );
        }
        const pkgJson = JSON.parse(fs.readFileSync(path.join(extractRoot, pkg, 'package.json'), 'utf8'));
        const entry = resolveExport(pkg, subpath, pkgJson);
        return { url: pathToFileURL(entry).href, shortCircuit: true };
      }
    },
  });
}

ensureHostModuleHook();
