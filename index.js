// Host half of dsh-opencode-slim — native ESM, zero runtime dependencies, no
// build step. The Cordis module system loads this file on the Node side and
// reads four named exports:
//
//   * `name`   — must equal the Loader row id in cordis.patch.yml; the same id
//                ('opencode-slim') is this plugin's settings namespace.
//   * `inject` — host services this module wants on its own context. The
//                settings service is a soft dependency, declared per-child
//                inside apply() instead, so the plugin still loads without it.
//   * `Config` — the volatile settings schema (the 智能体委派 page's data).
//                Only the three top-level fields are volatile; everything
//                inside a scheme is an ordinary value carried by the schemes
//                subtree (schemastery forbids volatile fields nested inside a
//                volatile field).
//   * `apply(ctx, config)` — the module body. It registers a settings
//                presentation with `auto: false`: no auto-generated form page
//                appears in 设置 — the client half (client.js) owns the real
//                section UI and writes back through the same namespace.
//
// Pure normalization / write-planning helpers live in config.js, duplicated
// verbatim inside client.js (a parity test keeps them in lockstep).

import z from '@deepseek-ai/schemastery';
import { FACTORY_SCHEME_ID, factoryScheme } from './config.js';

const AssignmentSchema = z.object({
  enabled: z.boolean().default(true),
  model: z
    .union([
      z.const('inherit'),
      z.object({ provider: z.string().required(), model: z.string().required() }),
    ])
    .default('inherit'),
  effort: z.string().default('default'),
  externalTools: z.union([z.const('all'), z.array(z.string())]).default('all'),
});

const SchemeSchema = z.object({
  id: z.string().required(),
  name: z.string().default(''),
  specialists: z.dict(AssignmentSchema).default({}),
});

export const Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  activeScheme: z.string().default(FACTORY_SCHEME_ID).volatile(),
  schemes: z.array(SchemeSchema).default([factoryScheme()]).volatile(),
});

export const name = 'opencode-slim';

export const inject = [];

export function apply(ctx) {
  // Declare the settings presentation lazily, once the settings service is
  // actually present. `auto: false` suppresses the auto-generated form page;
  // the owner fiber ties the document to this plugin's Loader row (ns).
  // This is the exact shape every shipped settings plugin uses — apply()
  // returns nothing: the module system disposes inject effects on unload.
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber));
  });
}
