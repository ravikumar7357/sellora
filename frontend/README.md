# frontend — the Sellora page

| Folder / file | What it is | Edit here? |
|---|---|---|
| `src/` | The page's source (page, styles, `src/app/<group>/*.js`, `ORDER`). Started as a copy of `Pricing-App/src`; ours since 16 Dec 2026 | Yes, by PR |
| `public/` | Static files (started as Pricing-App's). `public/index.html` is built here and is not in git | Yes, by PR (not index.html) |
| `tests/` | The page's tests (started as Pricing-App's). Files named `sellora-*-test.js` were ours from the start | Yes, by PR |
| `config/backend.js` | Which backend answers each route. All on Apps Script in Step 1 | Yes, one route at a time (Step 3) |
| `runtime/backend-switch.js` | Sends a route set to `"new"` to the new backend. Everything else goes to the browser's fetch untouched | Yes |
| `scripts/sync-from-pricing-app.js` | Switched off 16 Dec 2026. `--check` lists files that differ from Pricing-App (for copying a fix by hand) | Yes |
| `scripts/assemble.js` | This page's own build. A port of the current join, with no dependency on Replenish-App | Yes |
| `scripts/run-tests.js` | Runs every suite and summarises | Yes |
| `scripts/serve.js` | Serves `public/` on :8081 without Docker | Yes |
| `nginx.conf`, `Dockerfile` | Serves `public/` the way Firebase Hosting does today, as a non-root user | Yes |

## Same page as today

`node scripts/assemble.js --plain` builds the page without the switch. `tests/sellora-assemble-test.js` checks that it is
byte for byte `Pricing-App/public/index.html` whenever the copy is in step (skipped once the page is edited here, which is
expected since 16 Dec 2026). The real build adds one classic `<script>`
before `</head>` (config + switch). With every route on `"apps-script"`, that script hands every request to the
browser's own fetch with the same arguments, so the page behaves exactly as today.

## The copied tests

They pass on the copy exactly as they do on Pricing-App. On 4 Dec 2026 (devA `3bde6360`): 91 suites pass, and
`core-hash-test` and `tasks-test` fail on **both** Pricing-App and the copy, with the same assertions. `run-tests.js`
lists those two as KNOWN_FAILING. The run still fails if any other assertion fails, and it fails if one of them starts to
pass, so the list is kept up to date.

The sync points a few test paths at the real files in **ridhi-apps** (next to this repo, or `RIDHI_APPS`):
`Pricing-API/*.gs`, `Pricing-App/firestore.rules`, `database.rules.next.json`, and ridhi-apps' git history for the tests
that compare with an older version. They are only read. The list is `REWRITES` in the sync script. CI checks out
ridhi-apps at the commit named in `SYNCED-FROM.txt`.
