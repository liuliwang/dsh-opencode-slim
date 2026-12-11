#!/usr/bin/env node
// Extract files from a DSH `app.asar` archive (host source lives there: the
// Electron desktop app ships `app.asar/dsh/` with the full dsh tree —
// src/*.ts, lib/*.js, docs, README). Reading host behaviour (gateway, remote
// access, bus contracts) starts here.
//
// Archive layout as observed in DSH builds (asar v1 with a small prologue):
//   bytes 0..3:   UInt32LE  4
//   bytes 4..7:   UInt32LE  headerSize     (used for the content base)
//   bytes 8..11:  UInt32LE  headerStringSize (JSON byte length)
//   bytes 12..15: UInt32LE  (usually headerStringSize - 4; skipped)
//   bytes 16..:   JSON header `{ files: { name: { ... } } }` — a TREE; every
//                 directory node nests its children under `files`, files carry
//                 `{ size, offset }`.
//   file content: 8 + headerSize + Number(offset)
// The JSON blob is padded to a 4-byte boundary; trimming to the last '}'
// makes JSON.parse tolerant of the trailing spaces.
//
// Usage:
//   node scripts/asar-extract.mjs <app.asar> <targetPathPrefix> <destDir>
//   node scripts/asar-extract.mjs "...\resources\app.asar" \
//     dsh/node_modules/@deepseek-ai/dsh-api-gateway/src/client %TEMP%\gateway
//
// Paths are archive-relative WITHOUT a leading slash (e.g. `dsh/package.json`).
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const [archivePath, target, destDir] = process.argv.slice(2);
if (!archivePath || !target || !destDir) {
  console.error('usage: node scripts/asar-extract.mjs <app.asar> <path-prefix> <dest-dir>');
  process.exit(2);
}

const archive = readFileSync(archivePath);
const headerSize = archive.readUInt32LE(4);
const jsonLength = archive.readUInt32LE(8);
const jsonStart = archive.indexOf('{"files"');
if (jsonStart < 0) {
  console.error('not an asar archive: no {"files" header found');
  process.exit(1);
}
const headerText = archive.subarray(jsonStart, jsonStart + jsonLength).toString('utf8');
const header = JSON.parse(headerText.slice(0, headerText.lastIndexOf('}') + 1));
const base = 8 + headerSize;

const prefix = target.replace(/^\/+/, '');
const collected = [];
(function walk(node, path) {
  for (const [name, entry] of Object.entries(node.files || {})) {
    const childPath = path ? `${path}/${name}` : name;
    if (entry && typeof entry.size === 'number' && entry.offset !== undefined) {
      if (childPath.startsWith(prefix)) collected.push([childPath, entry]);
    } else if (entry && entry.files) {
      walk(entry, childPath);
    }
  }
})(header, '');

if (collected.length === 0) {
  console.error(`no entries under ${prefix}`);
  process.exit(1);
}

const root = resolve(destDir);
for (const [key, entry] of collected) {
  const relative = key.slice(prefix.length).replace(/^\/+/, '');
  // A target that names a file exactly lands as its basename in destDir.
  const outPath = relative === '' ? join(root, key.split('/').pop()) : join(root, relative);
  const start = base + Number(entry.offset);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, archive.subarray(start, start + entry.size));
  console.log(`${entry.size}\t${outPath}`);
}
console.log(`extracted ${collected.length} entr${collected.length === 1 ? 'y' : 'ies'} from ${archivePath}`);
