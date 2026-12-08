# Runbook

## Where settings live: only on the droplet

There is **no `.env` on our PCs**. Every setting and key lives only in the droplet's environment on DigitalOcean
(`/opt/sellora/.env`, readable by the deploy user only, read by the containers). `.env.example` in git is the list of
names, with no values. Nobody is ever asked to fill a `.env` on a PC.

**`WRITE_KEY` and `REQUIRE_SIGNIN` must match old Sellora exactly.** On the droplet, set both exactly as they are in old
Sellora's Script Properties (Apps Script → Project Settings → Script Properties): the same value, or left empty if it is
empty there. If they differ, the page's saves are refused after the switch. The ads upload on Live vs Last Year
(`lads:put`, "By product") sends the read key and no sign-in, so it only works where `WRITE_KEY` is empty (or equal to
`API_KEY`) and `REQUIRE_SIGNIN` is not 1 — as on Apps Script today. Every other save checks the same two settings.

**`AMAZON_WRITES` stays `0` on the test server** (and on every PC). Batch 10's listing writes (`limg:patch`,
`lfix:patch`, `lcreate:put`, `lfeed:send`) then run Amazon's check only and answer "Amazon writes are off on this server
… was not sent." `AMAZON_WRITES=1` is set on live only, on the day those routes go live, by the rule in
docs/ownership.md ("Batch 10 — the go-live rule"): ONE agreed test SKU through each route once, checked on Amazon,
before the routes are switched.

**`STORAGE_BUCKET=listing-images-test` on the test server** (after migration 0007), so test pictures from `limg:upload`
never mix with live ones. Live leaves it empty (= `listing-images`).

## On a PC: build and test only

| | |
|---|---|
| Install | `cd sellora` · `npm ci` · `npm ci --prefix backend` |
| Check everything | `npm run check` (lint, typecheck, every test, with stand-ins: no real Amazon, Supabase, sign-in or mail) |
| Build | `npm run build --prefix backend` · `node frontend/scripts/assemble.js` |
| Look at the page | `npm run dev:frontend` → <http://localhost:8081> (Ctrl+C stops it). It still calls today's Apps Script. |

`npm run dev:backend` (or `docker compose -f infra/docker-compose.yml up --build`) also starts on a PC, but with no
settings: a GET answers "API_KEY is not set on the backend." and `/health` lists the missing names. That is expected.

## Real runs: on the droplet

Anything that needs a real key runs on the droplet, with the droplet's settings:

| What | How, on the droplet |
|---|---|
| Health | `curl -s http://127.0.0.1:3000/health`: the version, the providers, the switches, and the NAMES of missing settings (never values) |
| Copy the caches from Apps Script once (`npm run mirror`) | `docker compose exec backend node dist/cli/mirror.js`, in the folder of the droplet's compose file |
| Copy the ERP's orders + catalog (`npm run erp-copy`) | `docker compose exec backend node dist/cli/erp-copy.js` — only what changed since the last copy; add `--full` for the FIRST copy (or to copy everything again). Needs `ERP_SUPABASE_URL`, `ERP_SUPABASE_KEY` and migration 0006. Read-only on the ERP; no Amazon call. With `TIMERS=1` the server does it every hour by itself |
| Build the reimbursement caches (`npm run reimb`, batch 14) | `docker compose exec backend node dist/cli/reimb.js` — all three; or add `paid`, `ledger` or `inbound` for one; `--full` reads 18 months again (the first run does anyway); `--brand SP` (or `CPC`) reads one brand, the other keeps its copy. **Reads only at Amazon; writes only `cache_doc`.** Needs both brands' SP-API keys and the database. It prints each report's header line and row counts, the rows per brand and the bytes: **over 5 MB, tell the team**. A cache is never saved with a brand missing: if one has never been read, the run says why and nothing is saved (the page keeps its uploads). Read the result back with `?cache=reimbPaid` (`reimbLedger`, `reimbInbound`), as the page does. With `TIMERS=1` the server does it every night (06:00, 07:00, 08:00 India time) |
| Parity (`tools/parity.ts`) | from a checkout of this repo, with Node 24: `node --env-file=/opt/sellora/.env tools/parity.ts --examples batch-7a` |
| Parity for POSTs (batches 8, 9) | add `PARITY_POST=1` in front: `PARITY_POST=1 node --env-file=/opt/sellora/.env tools/parity.ts --examples batch-9` (or `batch-8`: `POST ai:plan`, both examples refused before Claude, no paid one). Each example is refused before anything is saved. To get past the sign-in, also put `PARITY_ID_TOKEN=<a signed-in person's token>` in front, for that one run only (it stops working within an hour; never save it in a file). `PARITY_AI=1` adds the one example that calls Claude |

The droplet's layout (its folder, its compose file, Node for `tools/`) is set up in Vishesh's batch 0
(`infra/server/`). Until that's done, these runs wait: they never move to a PC.

## Health

- `GET /health` → `{ ok, service, version, uptimeSec, routesPorted, modules, database }`. No settings and no values.
- Frontend container: `GET /healthz` → `ok`.
- Jobs (once there are any): `select * from sellora.job_runs order by started_at desc limit 50;`
  `failed` = the job threw. `kept_old` = the source answered with nothing, so the last good copy was kept.

## Something is wrong with a switched route

1. Switch it back: delete its line in `frontend/config/backend.js`, then build and deploy the page. Apps Script answers
   again at once.
2. Then look, on the droplet: the backend log (JSON lines; request lines carry query names, never values) and
   `node --env-file=/opt/sellora/.env tools/parity.ts <route> …`.

## Secrets — names only (values never in git, chat or logs)

**On the droplet only**, in `/opt/sellora/.env`, readable by the deploy user only. No PC has these values. The names are
in `.env.example`:
`API_KEY`, `WRITE_KEY`, `FIREBASE_WEB_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, and later `SP_CLIENT_ID`,
`SP_CLIENT_SECRET`, `SP_REFRESH_TOKEN`, `CPC_CLIENT_ID`, `CPC_CLIENT_SECRET`, `CPC_REFRESH_TOKEN`, `SP_ADS_CLIENT_ID`,
`SP_ADS_CLIENT_SECRET`, `SP_ADS_REFRESH_TOKEN`, `CPC_ADS_CLIENT_ID`, `CPC_ADS_CLIENT_SECRET`, `CPC_ADS_REFRESH_TOKEN`,
`ERP_SUPABASE_URL`, `ERP_SUPABASE_KEY` (the ERP's Supabase project, for the orders + catalog copy — read-only in the code).
Copy the values from Apps Script's Script Properties, where the names are the same.

**In GitHub**, Settings → Environments:

| Environment | Secrets | Also |
|---|---|---|
| `sellora-test` | `SELLORA_DEPLOY_HOST`, `SELLORA_DEPLOY_SSH_KEY`, `SELLORA_DEPLOY_KNOWN_HOSTS` | — |
| `sellora-live` | `SELLORA_DEPLOY_HOST`, `SELLORA_DEPLOY_SSH_KEY`, `SELLORA_DEPLOY_KNOWN_HOSTS` | **Required reviewers** (the manual approval) |

Until they exist, the deploy workflows build the images and say "nothing was deployed".

## Setting up the droplet (once, not done yet)

Docker + compose plugin. A user `deploy-sellora` whose `authorized_keys` line for the deploy key runs **only** the
deploy script (`command="/opt/sellora/deploy.sh",no-pty,no-port-forwarding …`). Given a tag (`test-<sha>` or
`live-<sha>`), the script pulls `ghcr.io/<owner>/sellora-backend:<tag>` and `…/sellora-frontend:<tag>`, starts them,
checks `/health`, and goes back to the previous tag if the check fails. HTTPS goes in front of both: Caddy or nginx with
Let's Encrypt. **Request bodies up to 16 MB must get through** (`limg:upload` sends a picture of up to 10 MB as base64,
≈ 13.4 MB; the backend's own limit is 16 MB): Caddy has no limit unless a `request_body { max_size … }` is added (keep it
≥ 16MB); nginx needs `client_max_body_size 16m;` (its default is 1 MB). This is Vishesh's to set up. It follows the same pattern as `rone-backend-test.yml`.

## Database

Vishesh runs every migration in the Supabase SQL editor, in number order (each is safe to run twice). 0007 (batch 10)
makes the test picture bucket `listing-images-test`.

Run `supabase/migrations/0001_foundation.sql` in the Supabase SQL editor. It can be run again safely, and it does not
touch Sellora-Backend's tables. Backups use Supabase's own, plus the nightly Drive backup that runs today.
