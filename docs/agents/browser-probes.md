# Browser probes (agent notes)

Use this when the plugin's settings page misbehaves in the DESKTOP app and the
cause is client-side (未连接 / 连接异常, missing rows, frozen buttons). The page
runtime is the browser bundle; unit tests cannot see it.

## Live page console (fastest)

`node scripts/boot-check.cjs <gui-port>` reloads the GUI, prints:

- `BOOT` — whether `window.__DSH_BOOT__` contains `opencode-slim`;
- `BODY` — first visible text of the app;
- `FLOW` — mount state of the 智能体委派 section (`.dsh-opencode-slim-settings`,
  trigger count, section text);
- `EVENTS` — first 30 console entries (warnings, exceptions, log entries).

`<gui-port>` is the port in the session's GUI URL (`http://127.0.0.1:56560` →
`56560`). The CDP endpoint is discovered from
`%USERPROFILE%\.dsh\dsh-builtin-browser-host\edge-profile\DevToolsActivePort`
(first line = port; the window is the page whose URL contains the GUI port).

Interpretation:

- `$mount rejected` in EVENTS → wire-declaration regression; run
  `npm test` (test/external-tools-wire.test.js) to confirm.
- settings-page red banner 本页面的插件未能完成同步 / console
  `web boot: warning: 1 entry did not activate` → a client entry threw during
  activate; the banner text names the fault verbatim (e.g.
  `cannot get property "…" without inject`). Reproduce in
  `npm test` (test/client-interface.test.js); see CODING_STANDARDS.md rule 3
  and docs/adr/0006 for the injected-service read semantics.
- no `opencode-slim` in BOOT → the composed client bundle did not load; check
  the plugin entry in the boot graph, not the client code.
- card or rows say 未连接（连接异常）→ two known causes. Client strikes
  (mount/rpc three-strikes, tickets 13-C/D/E) leave traces in EVENTS/console.
  A clean mount with a dead card points at a HOST-HALF service throw instead —
  e.g. issue 24: a raw host-API call (`tools.definitions()`) TypeError'd
  through the face, and the card renders any rpc failure the same way. For
  that branch: grep the production sources for raw host-API calls
  (test/repo-hygiene.test.js pins the dual-host adapters) and read the host
  version's upgrade guide inside the asar (docs/development.md 桌面联调链路).

## Host-side source

The desktop app ships the dsh tree inside `app.asar`:

```
node scripts/asar-extract.mjs "<install>\resources\app.asar" dsh/node_modules/@deepseek-ai/dsh-api-gateway/src/client <dest>
```

The script header documents the archive layout (prologue + JSON tree + content
base `8 + headerSize`).

## Scanning discipline

Before whole-tree listings or whole-file byte scans, write a grep/filter script
that prints only matching lines — full dumps cost a context window each and
rarely survive compression.
