#!/usr/bin/env node
// Render design mockups to PNGs (retro 2026-12-12).
//
// The recipe this script freezes was expensive to rediscover by hand: opening
// a screen HTML directly renders an EMPTY <c-slim-settings> slot, because the
// custom element is injected by the design workbench, not by the file itself.
// So the pipeline here inlines every <c-name> slot tag (attributes allowed:
// `<c-name>`, `<c-name/>`, `<c-name attr="1"></c-name>`) from
// components/<name>.html, sizes the shot from the `dsh-design` meta
// ("dshplugin 1280x800"), drives a headless Edge/Chrome, and writes
// design/<dir>/img/<screen>.png. Usage:
//
//   node scripts/render-design-shots.mjs              # every screen
//   node scripts/render-design-shots.mjs settings     # name prefix(es)
//
// Override the browser with DSH_RENDER_BROWSER when Edge/Chrome sit elsewhere.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const designRoot = resolve(process.cwd(), 'design');
const wanted = process.argv.slice(2);

function findBrowser() {
  const candidates = [
    process.env.DSH_RENDER_BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ].filter(Boolean);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) {
    console.error('no headless browser found — set DSH_RENDER_BROWSER to an Edge/Chrome executable');
    process.exit(1);
  }
  return found;
}

const FRAGMENT_RE = /<c-([a-z0-9-]+)(?:\s[^>]*)?(?:\/>|><\/c-\1>)/g;

function inlineFragments(dirPath, source) {
  return source.replace(FRAGMENT_RE, (whole, name) => {
    const fragmentPath = join(dirPath, 'components', `${name}.html`);
    if (!existsSync(fragmentPath)) {
      throw new Error(`${whole} has no fragment at components/${name}.html`);
    }
    return readFileSync(fragmentPath, 'utf8');
  });
}

const browser = findBrowser();
const profile = mkdtempSync(join(tmpdir(), 'dsh-render-'));
let failures = 0;

try {
  const dirs = readdirSync(designRoot).filter((name) => statSync(join(designRoot, name)).isDirectory());
  for (const dir of dirs) {
    const dirPath = join(designRoot, dir);
    const screens = readdirSync(dirPath).filter(
      (file) => file.endsWith('.html') && (wanted.length === 0 || wanted.some((prefix) => file.startsWith(prefix))),
    );
    for (const screen of screens) {
      const source = inlineFragments(dirPath, readFileSync(join(dirPath, screen), 'utf8'));
      const size = source.match(/name="dsh-design"[^>]*content="[^"]*\s(\d+)x(\d+)"/);
      const width = size?.[1] ?? '1280';
      const height = size?.[2] ?? '800';

      const tempHtml = join(dirPath, `.${screen}.render-tmp.html`);
      const outDir = join(dirPath, 'img');
      mkdirSync(outDir, { recursive: true });
      const outPath = join(outDir, screen.replace(/\.html$/, '.png'));
      try {
        writeFileSync(tempHtml, source);
        const { status } = spawnSync(
          browser,
          [
            '--headless',
            '--disable-gpu',
            '--hide-scrollbars',
            `--user-data-dir=${profile}`,
            `--window-size=${width},${height}`,
            '--default-background-color=FFFFFFFF',
            '--virtual-time-budget=5000',
            `--screenshot=${outPath}`,
            pathToFileURL(tempHtml).href,
          ],
          { stdio: 'ignore' },
        );
        const bytes = existsSync(outPath) ? statSync(outPath).size : 0;
        if (status !== 0 || bytes === 0) {
          failures += 1;
          console.error(`${dir}/${screen}: render failed (exit ${status}, ${bytes} bytes written)`);
        } else {
          console.log(`${dir}/${screen} -> img/${screen.replace(/\.html$/, '.png')} (${bytes} bytes, ${width}x${height})`);
        }
      } finally {
        rmSync(tempHtml, { force: true });
      }
    }
  }
} finally {
  rmSync(profile, { recursive: true, force: true });
}

process.exit(failures === 0 ? 0 : 1);
