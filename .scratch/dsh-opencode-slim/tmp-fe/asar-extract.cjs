// Minimal asar single-file extractor: parse the JSON header of an Electron
// asar archive, list big JS assets, and extract them to an output directory.
// Usage: node asar-extract.js <archive.asar> <outDir> [nameRegex]
'use strict';
const fs = require('fs');
const path = require('path');

const [, , asarPath, outDir, regexArg] = process.argv;
const filter = regexArg ? new RegExp(regexArg) : /index-[\w-]*\.js$/i;

const buf = fs.readFileSync(asarPath);
// Header layout: [u32 @0 = 4][u32 @4 = header pickle size][u32 @8 = object size][u32 @12 = json length][json...]
const jsonLen = buf.readUInt32LE(12);
const header = JSON.parse(buf.toString('utf8', 16, 16 + jsonLen));
const dataBase = 8 + buf.readUInt32LE(4);

const hits = [];
(function walk(node, prefix) {
  if (node === null || typeof node !== 'object') return;
  if (node.files) {
    for (const name of Object.keys(node.files)) walk(node.files[name], prefix + '/' + name);
    return;
  }
  if (node.file === false || node.offset === undefined) return;
  const p = prefix;
  if (filter.test(path.basename(p)) && (node.size || 0) > 200000) {
    hits.push({ path: p, offset: Number(node.offset), size: node.size });
  }
})(header, '');

hits.sort((a, b) => b.size - a.size);
fs.mkdirSync(outDir, { recursive: true });
for (const hit of hits.slice(0, 8)) {
  const flat = hit.path.replace(/[\\/]/g, '__').replace(/^__/, '');
  const dest = path.join(outDir, flat);
  fs.writeFileSync(dest, buf.subarray(dataBase + hit.offset, dataBase + hit.offset + hit.size));
  console.log(flat + '  (' + hit.size + ' bytes)');
}
if (hits.length === 0) console.log('no match');
