#!/usr/bin/env node
// List or extract entries from a Chromium asar archive.
// Usage:
//   node asar-tool.mjs list <asar> <prefix-filter>
//   node asar-tool.mjs cat  <asar> <entry-path>
//   node asar-tool.mjs grep <asar> <regex> <max-bytes-per-file>
import fs from 'node:fs';

const [, , cmd, asarPath, arg1, arg2] = process.argv;
const buf = fs.readFileSync(asarPath);

// asar layout: uint32(4) at 0 = pickle header size marker; uint32 at 4 = header pickle size;
// pickle: uint32 at 8+? ... standard recipe: string length at offset 12, JSON at 16.
const headerPickleSize = buf.readUInt32LE(4);
let header;
try {
  const strLen = buf.readUInt32LE(12);
  header = JSON.parse(buf.subarray(16, 16 + strLen).toString('utf8'));
} catch {
  // fallback: find first '{' after byte 8
  const start = buf.indexOf(0x7b, 8);
  header = JSON.parse(buf.subarray(start).toString('utf8').slice(0, buf.readUInt32LE(8)));
}
const dataBase = 8 + headerPickleSize;

function* walk(node, prefix) {
  if (node.files) {
    for (const [name, child] of Object.entries(node.files)) yield* walk(child, prefix + name + (child.files ? '/' : ''));
  } else if (node.size !== undefined) {
    yield { path: prefix, size: node.size, offset: node.offset };
  }
}

function extract(entryPath) {
  const parts = entryPath.split(/[\\/]/).filter(Boolean);
  let node = header;
  for (const part of parts) {
    if (!node.files || !node.files[part]) throw new Error(`not found in asar: ${entryPath}`);
    node = node.files[part];
  }
  if (node.files) throw new Error(`is a directory: ${entryPath}`);
  return buf.subarray(dataBase + Number(node.offset), dataBase + Number(node.offset) + node.size);
}

if (cmd === 'list') {
  const filter = (arg1 || '').toLowerCase();
  for (const entry of walk(header, '')) {
    if (!filter || entry.path.toLowerCase().includes(filter)) console.log(`${entry.size}\t${entry.path}`);
  }
} else if (cmd === 'cat') {
  process.stdout.write(extract(arg1));
} else if (cmd === 'grep') {
  const re = new RegExp(arg1, 'i');
  const maxBytes = arg2 ? Number(arg2) : 400000;
  for (const entry of walk(header, '')) {
    if (entry.size > maxBytes) continue;
    if (!/\.(ts|js|mjs|cjs|json|md)$/i.test(entry.path)) continue;
    const text = buf.subarray(dataBase + Number(entry.offset), dataBase + Number(entry.offset) + entry.size).toString('utf8');
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i])) console.log(`${entry.path}:${i + 1}: ${lines[i].trim().slice(0, 400)}`);
    }
  }
} else {
  console.error('unknown command');
  process.exitCode = 1;
}
