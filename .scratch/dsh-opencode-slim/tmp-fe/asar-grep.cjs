// Scan a whole asar archive for a byte string and attribute each hit to the
// header-declared file that contains it. Usage: node asar-grep.cjs <asar> <needle> [more needles...]
'use strict';
const fs = require('fs');

const [, , asarPath, ...needles] = process.argv;
const buf = fs.readFileSync(asarPath);
const jsonLen = buf.readUInt32LE(12);
const header = JSON.parse(buf.toString('utf8', 16, 16 + jsonLen));
const dataBase = 8 + buf.readUInt32LE(4);

const files = [];
(function walk(node, prefix) {
  if (node === null || typeof node !== 'object') return;
  if (node.files) {
    for (const name of Object.keys(node.files)) walk(node.files[name], prefix + '/' + name);
    return;
  }
  if (node.offset === undefined || node.unpacked === true) return;
  files.push({ path: prefix, start: dataBase + Number(node.offset), end: dataBase + Number(node.offset) + node.size });
})(header, '');
files.sort((a, b) => a.start - b.start);

for (const needle of needles) {
  const nbuf = Buffer.from(needle, 'utf8');
  console.log('=== "' + needle + '"');
  let i = buf.indexOf(nbuf);
  let count = 0;
  while (i >= 0 && count < 40) {
    let lo = 0, hi = files.length - 1, owner = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (files[mid].start <= i) { owner = files[mid]; lo = mid + 1; } else hi = mid - 1;
    }
    if (owner && i < owner.end) { console.log('  ' + owner.path + '  @' + i); count++; }
    i = buf.indexOf(nbuf, i + 1);
  }
  if (count === 0) console.log('  (no hits)');
}
