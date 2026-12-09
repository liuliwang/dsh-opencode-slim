# dsh-opencode-slim

A DeepSeek Harness (DSH) plugin that brings OpenCode-style agent delegation to DSH sessions: a lead agent routes work to read-only / read-write specialist agents (`explorer`, `oracle`, `designer`, `fixer`, `observer`) under a per-scheme policy, with a settings section for the master switch, per-agent model and reasoning effort, and external-tool gating.

Canonical terminology lives in [GLOSSARY.md](./GLOSSARY.md). Upstream lineage and license obligations are recorded in [NOTICE](./NOTICE).

## Status

**Ticket 02 — settings section (implemented on this branch).** The plugin now has its full configuration layer and the 「智能体委派」 settings section:

- Config schema (`enabled`, `activeScheme`, `schemes` — all volatile, top-level only) with a pure normalization / write-planning layer (`config.js`), duplicated verbatim into the client half and kept in lockstep by a parity test.
- Client half: the section registers into `settings.section` with `order: 12` (between 模型 and 内置插件), bilingual copy from the plugin locale table, master + per-agent switches as native `role="switch"` buttons, and revision-fenced writes (`expectedRevision`) that surface 「设置已更新，已为你重新载入」 on external changes.
- Host half: declares the volatile `Config` and registers the settings presentation with `auto: false` — no auto-generated form page.
- 63 tests green via `npm test` (8 manifest + 7 host-half + 19 config + 5 parity + 24 interface).

Install state on this machine: the profile's `node_modules\dsh-opencode-slim` junction now points at **this** worktree (installed from here, enabled, `restart-required` pending). After a DSH restart the section appears in 设置; the on-screen human review is tracked in the ticket-02 issue comments.

**Ticket 01 — package skeleton (done).** The package installs as a DSH bundle:

- Manifest, Loader row, bilingual plugins-page meta, license docs — all contract-tested.
- Local install is **a link, not a copy** (NTFS junction from the profile's `node_modules` to the worktree), so code updates are ordinary edits + a DSH restart.

## Install on this machine

This plugin is developed against the running DSH installation and installed **as a link, not a copy** (verified: `node_modules\dsh-opencode-slim` in the profile is an NTFS junction pointing at this worktree directory).

1. Keep this directory where it is — the junction depends on it.
2. Install the bundle from the absolute directory path (via the DSH plugin manager / agent):

   ```
   plugin_manager install_bundle --target "C:\Users\79937\dsh-slim-worktrees\01-package-skeleton"
   ```

   Measured result: pnpm links the directory into the profile (`+ dsh-opencode-slim 0.0.0 <- ..\..\..\dsh-slim-worktrees\01-package-skeleton`), installs **production dependencies only** (none exist — it pruned 48 unrelated packages), and enables the bundle.
3. **Restart DSH.** The install reports `application: restart-required` (`package-moved`); the Loader row in [cordis.patch.yml](./cordis.patch.yml), the plugins-page entry from [locale](./locale), and the served `client.js` only materialize after a restart. (Verified facts end at the install step; live loading was not verifiable from inside a running DSH.)

### Update on this machine

Because the profile links this directory, updates are ordinary edits here (or `git pull` into this worktree) followed by a **DSH restart**. Re-run the `install_bundle` step only if the package moves to another directory or its dependency tree changes (it has none). Uninstall with `plugin_manager remove_bundle dsh-opencode-slim`, then restart.

## Source and license

- Derived from [alvinunreal/oh-my-opencode-slim](https://github.com/alvinunreal/oh-my-opencode-slim), itself derived from [code-yeongyu/oh-my-opencode](https://github.com/code-yeongyu/oh-my-opencode) — see [NOTICE](./NOTICE).
- This package: MIT, see [LICENSE](./LICENSE).

## Development

```sh
npm install      # dev deps only (react, react-dom, happy-dom); runtime deps: none
npm test         # node --test test/ — one command, all layers
```

Test layers:

- `test/manifest.test.js` — manifest, patch file, locale meta, license docs.
- `test/host-half.test.js` — loads `index.js` as native ESM (exactly what the Cordis loader does) and drives `apply` with a hostile `Proxy` context to prove the no-op.
- `test/client-interface.test.js` + `test/helpers/` — interface harness: evaluates `client.js` from disk as a **classic script in a `node:vm` context** (a module-syntax slip dies with a `SyntaxError`), captures the `__ModuleLoader__.load` registration, then materializes the factory with a `fakeRequire` that resolves only the React seed specifiers and throws for anything else. React is driven in a happy-dom document through `act`, and the self-check mounts the probe component, queries it by accessible role + name, clicks, and asserts the visible text.

Dev notes:

- **DOM implementation: happy-dom 21.0.4.** Chosen over jsdom because it is pure JavaScript (no native build step on Windows), lighter to install, and sufficient for this plugin's simulated-DOM needs (mount → render → click → text). The React seeds are matched to the host's React 18.3.1 by the `react@^18.3.1` dev dependency, so materialized components run the same runtime as production.
- **Registry.** Development installs used the default `registry.npmjs.org`. If it is unreachable, rerun installs with `--registry=https://registry.npmmirror.com`.
- **`__test` convention.** The client factory's return may expose `__test` holding pure, host-independent pieces (constants, components) for the harness self-check. The loader ignores unknown keys, so this is harmless in production; keep `__test` contents free of host-coupled side effects.
- **Top-level purity.** The harness deliberately withholds `document` while evaluating `client.js` (only `window` exists), so any factory-closure side effect fails loudly instead of silently running at script-load time. All side effects must run inside the factory at materialization — that is also when the claimed `<style data-plugin="dsh-opencode-slim">` tag is injected and evicted by the module system.
- **Client language.** `client.js` is hand-written classic-script JavaScript (no bundler, no import/export, no JSX). Host React seeds it gets: `react`, `react/jsx-runtime`.
