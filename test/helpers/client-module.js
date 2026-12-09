// Interface harness (B layer): loads the client half exactly the way the DSH
// module system does.
//
//   1. `loadClientHalf()` reads client.js from disk and evaluates it as a
//      CLASSIC script in a fresh vm context whose `window.__ModuleLoader__.load`
//      captures registrations. A file with top-level import/export throws a
//      SyntaxError here, so the harness itself enforces the no-modules rule.
//      Top-level code may only touch `window` — `document` is deliberately
//      absent at evaluation time, keeping factory-closure side effects
//      detectable (the loader contract: all side effects run at
//      materialization, not when the script loads).
//   2. `exposePageGlobals()` makes the simulated page realm visible for the
//      next step (in production script and factory share the page realm).
//   3. `materialize()` invokes the captured factory with a require — the same
//      handoff the host performs when it materializes the module row.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const packageRoot = path.resolve(here, '..', '..');

export function loadClientHalf({ file = 'client.js' } = {}) {
  const filePath = path.join(packageRoot, file);
  const source = readFileSync(filePath, 'utf8');
  const registrations = [];
  const window = {
    __ModuleLoader__: {
      load(registration) {
        if (typeof registration?.id !== 'string' || typeof registration?.factory !== 'function') {
          throw new TypeError('__ModuleLoader__.load: expected { id: string, factory: function }');
        }
        registrations.push(registration);
      },
    },
  };
  const sandbox = { window };
  vm.runInNewContext(source, sandbox, { filename: filePath });
  return {
    file: filePath,
    source,
    registrations,
    exposePageGlobals(globals) {
      Object.assign(sandbox, globals);
    },
  };
}

export function materialize(registration, require) {
  return registration.factory(require);
}
