// Host half of dsh-opencode-slim — native ESM, zero runtime dependencies, no
// build step. The Cordis module system loads this file on the Node side and
// reads three named exports:
//
//   * `name`   — must equal the Loader row id in cordis.patch.yml; the same id
//                becomes this plugin's settings namespace in ticket 02.
//   * `inject` — host services this module wants on its context. Ticket 01
//                wires none.
//   * `apply(ctx)` — the module body. Ticket 01 is a skeleton: a deliberate
//                no-op that must not touch the context at all, so the
//                host-half test drives it with a hostile Proxy.
//
// There is intentionally no Config export yet — adding the volatile master
// switch schema is ticket 02's job.

export const name = 'opencode-slim';

export const inject = [];

export function apply() {}
