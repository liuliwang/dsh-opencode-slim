# ticket 33: gate environment repairs (.git metadata loss + zod bridging)

## What happened

Full gate run exposed two environment faults, both outside the ticket 32 change set:

1. `repo-hygiene` test failed with `fatal: not a git repository` — the netdrive
   sync had stripped `.git` down to `objects/ refs/ ORIG_HEAD packed-refs`.
   Missing: `HEAD`, `config`, `index`.
2. `typert.test.js` + `external-tools-wire.test.js` failed with
   `Cannot find package 'zod' imported from
   C:\Users\79937\AppData\Local\Temp\dsh-extracted\node_modules\@deepseek-ai\dsh-typert-registry\lib\index.js`
   — the asar probe extraction (`scripts/asar-extract.mjs`) had only ever been
   run with the `@deepseek-ai` path prefix, so bare deps of the extraction tree
   were never extracted.

## Repairs

- `.git/HEAD` rewritten to `ref: refs/heads/main` (loose `refs/heads/main` =
  `dec0b1516b1660f7b63c75fdc81d655c79ba1730`, confirmed via
  `refs/remotes/origin/HEAD`); index rebuilt with `git reset -q` (166 tracked
  files; `git rev-parse HEAD` verified).
- `scripts/prepare-test-env.mjs` now bridges bare deps the extraction lacks:
  junctions workspace `node_modules/zod` (declared dep, package.json:80
  `"zod": "^4.6.6"`) into the extraction tree's `node_modules/zod`. Idempotent;
  fails loudly if workspace zod is missing instead of resurfacing as the
  confusing resolver error.

## Open follow-up

- `.git/config` is still lost — the `origin` remote URL cannot be recovered
  locally. Local gate (ls-files / status) works; push / PR operations need the
  user to re-add the remote before any remote step.

## Status

ready-for-human (repairs done and verified by the gate run; remote-config
decision left to the user)

## Comments

- 2026-12-20 agent: both repairs applied before the final gate run of ticket
  32; see ticket 32's Comments for the green result.
