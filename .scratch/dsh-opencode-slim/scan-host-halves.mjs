// Dev-only probe: scan shipped plugin host halves for the settings pattern.
import fs from 'node:fs';
import path from 'node:path';

const ASAR = 'C:/Users/79937/AppData/Local/Programs/DeepSeek Harness/resources/app.asar';
const fd = fs.openSync(ASAR, 'r');
const sizeBuf = Buffer.alloc(16); fs.readSync(fd, sizeBuf, 0, 16, 0);
const headerPickleSize = sizeBuf.readUInt32LE(4);
const jsonLength = sizeBuf.readUInt32LE(12);
const jsonBuf = Buffer.alloc(jsonLength); fs.readSync(fd, jsonBuf, 0, jsonLength, 16);
const header = JSON.parse(jsonBuf.toString('utf8'));
const dataOffset = 8 + headerPickleSize;

function walk(node, prefix, out) {
  if (node.files) {
    for (const [n, c] of Object.entries(node.files)) walk(c, `${prefix}/${n}`, out);
  } else out.push({ path: prefix, size: node.size, offset: node.offset, unpacked: !!node.unpacked });
  return out;
}

const files = walk(header, '', []);
const candidates = files.filter((f) => /node_modules\/@deepseek-ai\/dsh-[a-z-]+\/src\/index\.ts$/.test(f.path));
const outDir = 'node_modules/.dsh-ref/host-halves';
const found = [];
for (const f of candidates) {
  const buf = Buffer.alloc(f.size);
  fs.readSync(fd, buf, 0, f.size, dataOffset + Number(f.offset));
  const text = buf.toString('utf8');
  if (text.includes("inject(['settings'])") || text.includes('settings.configure')) {
    const pkg = f.path.match(/dsh-[a-z-]+/)[0];
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, `${pkg}.ts`), text);
    found.push(pkg);
  }
}
console.log(`matches: ${found.join(', ')}`);
fs.closeSync(fd);
