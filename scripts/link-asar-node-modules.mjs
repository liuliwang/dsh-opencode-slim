// Rebuild a real node_modules tree from the flat asar extraction, so tests can
// import the host's own loader / registry / protocol packages exactly as the
// running desktop app does. The extraction stores each file as
// `dsh__node_modules__[@scope__]pkg__<package-relative path with __ separators>`;
// this script copies the files back into package directories. Idempotent.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const EXTRACTED = process.argv[2] ?? 'C:\\Users\\79937\\AppData\\Local\\Temp\\dsh-extracted';
const TARGET = join(EXTRACTED, 'node_modules');
const PREFIX = 'dsh__node_modules__';

mkdirSync(TARGET, { recursive: true });
let copied = 0;
let skipped = 0;
for (const entry of readdirSync(EXTRACTED, { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.startsWith(PREFIX)) continue;
  const rest = entry.name.slice(PREFIX.length);
  const segments = rest.split('__');
  if (segments.length < 2) continue;
  let packageDir;
  let innerSegments;
  if (segments[0].startsWith('@')) {
    // "@deepseek-ai", "dsh-typert-protocol", ["lib", …]
    packageDir = join(TARGET, segments[0], segments[1]);
    innerSegments = segments.slice(2);
  } else {
    packageDir = join(TARGET, segments[0]);
    innerSegments = segments.slice(1);
  }
  if (innerSegments.length === 0) continue;
  const fileSegments = [packageDir, ...innerSegments];
  const destination = join(...fileSegments);
  if (existsSync(destination)) {
    skipped += 1;
    continue;
  }
  mkdirSync(join(destination, '..'), { recursive: true });
  copyFileSync(join(EXTRACTED, entry.name), destination);
  copied += 1;
}
console.log(`asar node_modules ready at ${TARGET} (+${copied} files, ${skipped} already present)`);
