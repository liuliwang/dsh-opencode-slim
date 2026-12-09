// Stand-in for the host module loader's synchronous `require`.
//
// Production resolves ONLY the frozen platform seed table (react,
// react/jsx-runtime, react-dom, react-dom/client, @deepseek-ai/cordis, zod,
// @tanstack/react-virtual and the four @deepseek-ai/dsh-client-* packages)
// plus packages listed in `dsh.client.external`; anything else throws
// ("missed the module table"). This fake maps the React seeds to the
// dev-only npm packages (React 18.3.x, same major as the host) and refuses
// everything else — so a client half that grows a forbidden dependency fails
// the tests, not the page.

import { createRequire } from 'node:module';

const nodeRequire = createRequire(import.meta.url);

const seeds = {
  react: () => nodeRequire('react'),
  'react/jsx-runtime': () => nodeRequire('react/jsx-runtime'),
  'react-dom': () => nodeRequire('react-dom'),
  'react-dom/client': () => nodeRequire('react-dom/client'),
};

export function fakeRequire(specifier) {
  const load = seeds[specifier];
  if (load === undefined) {
    throw new Error(
      `fakeRequire: "${specifier}" is not a platform seed module — ` +
        'the client half may only require the host seed table or dsh.client.external entries',
    );
  }
  return load();
}

export const seedSpecifiers = Object.keys(seeds);
