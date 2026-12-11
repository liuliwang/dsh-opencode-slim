// Inject-realm mechanical checks (retro 2026-12-10, item #1a).
//
// The R6/R7 misdiagnosis was a test-fake/host-service gap: the fake host
// granted plugin-context service reads the real cordis inject guard rejects,
// so the plugin ran 253/253 green tests while being silently inert on the
// host. These checks pin the realm rules to the SOURCE, independent of any
// fake:
//
//   1. every plugin-context service read (`ctx.X` / `ctx?.X`, where `ctx` is
//      the module context apply()/wireDelegation receive) must be covered by
//      a `plugin.inject` declaration — the real host rejects the read
//      otherwise ("cannot get property … without inject");
//   2. agent-scoped service reads (`agent.ctx.X` / `agentCtx?.X`) must stay
//      inside the per-agent scope realm, and must never reach a declared
//      inject service (agent-scoped reads of those are inject-guarded —
//      probed live 2026-12-10).
//
// Scope: the HOST half only (index.js + delegation.js). client.js is the
// client realm, governed by the `dsh.client.inject` manifest block, not by
// this declaration. Pure regex over comment-stripped sources — zero new
// dependencies, matching the repo's zero-dep test setup. Extend the
// allow-lists deliberately, with a reason, never to silence a failure.
import './helpers/host-module-hook.js';

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plugin = await import('../index.js');

// cordis Context API surface (methods, not services) that may appear on the
// module context without any declaration.
const CTX_API = new Set([
  'on',
  'once',
  'off',
  'emit',
  'serial',
  'parallel',
  'waterfall',
  'bail',
  'effect',
  'inject',
  'get',
  'root',
  'fiber',
  'logger',
  'events',
  'start',
  'stop',
  'dispose',
]);

// Per-agent scope realm: services a real agent context carries and the wiring
// may read. `effect` is the child-context API, not a service.
const AGENT_SCOPE_ALLOWED = new Set(['tools', 'systemPrompt', 'effect']);

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/[^\n]*/g, '$1');
}

function lineOf(src, index) {
  return src.slice(0, index).split('\n').length;
}

/** End index of a block body starting at `openBraceIndex` (brace counting on
 * comment-stripped source; string literals in these bodies are brace-free). */
function blockEnd(src, openBraceIndex) {
  let depth = 0;
  for (let i = openBraceIndex; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return src.length;
}

test('plugin.inject is a unique string array', () => {
  assert.ok(Array.isArray(plugin.inject), 'index.js must export `inject` as an array');
  for (const name of plugin.inject) {
    assert.equal(typeof name, 'string', `inject entries must be strings, got ${String(name)}`);
  }
  assert.equal(new Set(plugin.inject).size, plugin.inject.length, 'inject entries must be unique');
});

test('every plugin-context service read is covered by the declared inject', () => {
  const declared = plugin.inject;
  for (const file of ['index.js', 'delegation.js']) {
    const src = stripComments(readFileSync(path.join(packageRoot, file), 'utf8'));
    // Matches ctx.X and ctx?.X but NOT agent.ctx.X / agentCtx?.X (the
    // lookbehind excludes `ctx` preceded by an identifier or a dot).
    const re = /(?<![\w$.])ctx(?:\?\.)?\.(\w+)/g;
    let match;
    while ((match = re.exec(src)) !== null) {
      const name = match[1];
      if (CTX_API.has(name)) continue;
      assert.ok(
        declared.includes(name),
        `${file}:${lineOf(src, match.index)} reads ctx.${name} — the real host's inject guard rejects a ` +
          `read not covered by plugin.inject ${JSON.stringify(declared)}. Add "${name}" to the declaration ` +
          '(and a factory in test/helpers/plugin-ctx.js) or move the read to the agent scope.',
      );
    }
  }
});

test('agent-scoped service reads stay inside the per-agent scope realm', () => {
  const declared = plugin.inject;
  for (const file of ['index.js', 'delegation.js']) {
    const src = stripComments(readFileSync(path.join(packageRoot, file), 'utf8'));
    // Matches agentCtx.X / agent?.ctx?.X / agent.ctx.X (property-form), and
    // agentCtx.get('X') (string-form — the exact shape the inject guard
    // rejected live).
    const re = /(?<![\w$.])agent(?:Ctx|(?:\?\s*\.)?\s*ctx)(?:\?\s*\.)?\s*\.\s*(?:(\w+)|get\(\s*['"](\w+)['"]\s*\))/g;
    let match;
    while ((match = re.exec(src)) !== null) {
      const name = match[1] ?? match[2];
      const form = match[1] !== undefined ? `agent.ctx.${name}` : `agent.ctx.get('${name}')`;
      assert.ok(
        !declared.includes(name),
        `${file}:${lineOf(src, match.index)} reads ${form} — agent-scoped reads of a declared inject ` +
          `service (${JSON.stringify(declared)}) are inject-guarded on the real host and resolve to ` +
          'nothing. Read the service off the module context (plugin.inject covers it there).',
      );
      assert.ok(
        AGENT_SCOPE_ALLOWED.has(name),
        `${file}:${lineOf(src, match.index)} reads ${form} — not a known agent-scope service ` +
          `(${[...AGENT_SCOPE_ALLOWED].join(', ')}). If the host added it, extend AGENT_SCOPE_ALLOWED ` +
          'with a reason; if not, this read is dead on the real host.',
      );
    }
  }
});

// Regression 2026-12-11: apply() read `child.llm ?? null` inside
// ctx.inject(['mcpManager', 'tools'], (child) => …). The inject-child proxy
// throws for any name outside ITS OWN list, and `?? null` never runs because
// the throw precedes it — the external-tools face died silently on the host
// (gateway/service-unavailable → the client renders 永久未连接) while the
// suite stayed green: rule 1 above only matches the identifier `ctx`, so the
// `child`-named parameter escaped both static rules, and the fake host used
// to return undefined for undeclared child reads instead of throwing. The
// fake is now guard-faithful (test/helpers/plugin-ctx.js); this rule pins
// the source side: an inject-callback parameter may only read names from
// that call's own declared list (plus the context API).
test('inject-callback children only read names from their own declared list', () => {
  for (const file of ['index.js', 'delegation.js']) {
    const src = stripComments(readFileSync(path.join(packageRoot, file), 'utf8'));
    // ctx.inject(['a', 'b'], (child) => … — capture the list and the
    // callback parameter (plain identifier only; destructuring is not used).
    const injectRe = /\.inject\(\s*(\[[^\]]*\])\s*,\s*(?:async\s+)?\(?(\w+)\)?\s*=>/g;
    let inject;
    while ((inject = injectRe.exec(src)) !== null) {
      const declaredList = inject[1]
        .split(',')
        .map((entry) => entry.trim().replace(/[[\]]/g, '').replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
      const param = inject[2];
      if (param === 'ctx') continue; // module context — governed by rule 1
      // Scope the scan to THIS callback's body so multiple inject calls with
      // different lists don't cross-contaminate. Expression-body arrows are
      // not used at these call sites; a blockless body falls back to the
      // rest of the statement.
      let bodyStart = src.indexOf('{', inject.index + inject[0].length);
      let bodyEndIndex;
      if (bodyStart !== -1 && /^\s*(?:\/\/.*)?$/.test(src.slice(inject.index + inject[0].length, bodyStart))) {
        bodyEndIndex = blockEnd(src, bodyStart);
      } else {
        bodyStart = inject.index;
        const stop = src.indexOf(');', inject.index + inject[0].length);
        bodyEndIndex = stop === -1 ? src.length : stop;
      }
      const body = src.slice(bodyStart, bodyEndIndex + 1);
      const granted = new Set([...declaredList, ...CTX_API, 'then']);
      const readRe = new RegExp(`(?<![\\w$.])${param}(?:\\?)?\\.(\\w+)`, 'g');
      let read;
      while ((read = readRe.exec(body)) !== null) {
        const name = read[1];
        assert.ok(
          granted.has(name),
          `${file}:${lineOf(src, bodyStart + read.index)} reads ${param}.${name} — an inject child only ` +
            `resolves its own list ${JSON.stringify(declaredList)}; the real host throws "cannot get ` +
            `property "${name}" without inject" for anything else. Read ${name} off the module ctx instead ` +
            '(plugin.inject covers it there), or add it to this inject list if the child truly needs it.',
        );
      }
    }
  }
});
