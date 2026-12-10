// Extract exact internal paths from an asar archive. Usage: node asar-file.cjs <asar> <outDir> <internal path> [...]
'use strict';
const fs = require('fs');
const path = require('path');

const [, , asarPath, outDir, ...wanted] = process.argv;
const buf = fs.readFileSync(asarPath);
const jsonLen = buf.readUInt32LE(12);
const header = JSON.parse(buf.toString('utf8', 16, 16 + jsonLen));
const dataBase = 8 + buf.readUInt32LE(4);

fs.mkdirSync(outDir, { recursive: true });
for (const w of wanted) {
  const key = '/' + w.replace(/\\/g, '/').replace(/^\//, '');
  let node = header;
  let ok = true;
  for (const seg of key.split('/').filter(Boolean)) {
    if (node && node.files && node.files[seg]) node = node.files[seg]; else { ok = false; break; }
  }
  if (!ok || node.offset === undefined || node.unpacked === true) {
    console.log('MISS ' + key);
    continue;
  }
  const flat = key.replace(/[\\/]/g, '__').replace(/^__/, '');
  const dest = path.join(outDir, flat);
  fs.writeFileSync(dest, buf.subarray(dataBase + Number(node.offset), dataBase + Number(node.offset) + node.size));
  console.log('OK   ' + flat + '  (' + node.size + ' bytes)');
}
