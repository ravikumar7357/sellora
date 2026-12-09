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
| Ads timers by hand (`npm run adsjobs`, batch 13) | `docker compose exec backend node dist/cli/adsjobs.js status` (or `nightly`, `nightly --until-done` …): **only by the rules in "Ads timers" below** — a side run starts only after Apps Script's own pass that day, one at a time, and writes `side_` copies only. Reads only at Amazon |
| Parity (`tools/parity.ts`) | from a checkout of this repo, with Node 24: `node --env-file=/opt/sellora/.env tools/parity.ts --examples batch-7a` |
| Parity for POSTs (batches 8, 9) | add `PARITY_POST=1` in front: `PARITY_POST=1 node --env-file=/opt/sellora/.env tools/parity.ts --examples batch-9` (or `batch-8`: `POST ai:plan`, both examples refused before Claude, no paid one). Each example is refused before anything is saved. To get past the sign-in, also put `PARITY_ID_TOKEN=<a signed-in person's token>` in front, for that one run only (it stops working within an hour; never save it in a file). `PARITY_AI=1` adds the one example that calls Claude |

The droplet's layout (its folder, its compose file, Node for `tools/`) is set up in Vishesh's batch 0
(`infra/server/`). Until that's done, these runs wait: they never move to a PC.

## Ads timers (batch 13): side runs by hand, and switch day

**THE BLOCKER, FIRST: the nightly cannot move here until the ERP has its own way to build `shopSku` / `shopSkuCPC`**
(Replenish-App reads them). Apps Script's nightly builds them in its `shopSku` step and Sellora never will (they are the
ERP's), so turning Apps Script's nightly off would stop them. The nightly also waits for Vansh's batch 11 (its `daily`
and `shop` steps). `adsjobs.js status` says what each timer still waits for.

### Side runs (to compare with Apps Script before the switch)

A side run uses the SAME Amazon keys as the live Apps Script timers, so it must never make old Sellora fail (shared rate
limits and report quotas). The command enforces these rules; `--force` skips the first two, only when you are sure:

1. **Only after Apps Script's own pass is done that day.** For the nightly: Apps Script's `?cacheState` shows today's
   date and phase `done`. For v2: Apps Script's `?cache=v2_adsAsin` was written today (its v2 round is over). For match:
   Apps Script's `?cache=matchBiz` and `?cache=matchAds` were both written today after 14:00 and nothing new came for 30
   minutes (no Apps Script route shows `MATCH_STATE`, so this is the sign its pass is over). Otherwise the command refuses
   (it asks Apps Script, read-only). A match side run is also refused when it would be a FIRST FILL (two years of reports):
   run the mirror first, so it starts from Sellora's copy of `matchBiz` / `matchAds`. For ent: Apps Script's
   `?cache=adEntities` was written at or after its latest 07:00 / 19:00 read. For dec: Apps Script's six caches
   (`stSettled`, `stRecent`, `tgtSettled`, `tgtRecent`, `plcSettled`, `plcRecent`) were all written today after 15:00 and
   nothing new came for 30 minutes (as for match, no Apps Script route shows `DEC_STATE`).
2. **One side run at a time, of any job:** a 15-minute slot (`side-run` in `job_cursor`), taken again before every tick.
3. **It never writes a real name.** It writes `side_<name>` (`side_weekly`, `side_v2_weekly`, `side_matchBiz` …), its
   state `side_NIGHTLY_STATE` / `side_V2N_STATE` / `side_MATCH_STATE` / `side_DEC_STATE` (ent keeps none) and its scratch `side_nightly` / `side_v2`. The real names stay the mirror's. Where a cache adds onto what is already there (sessions),
   the side run starts from the mirror's real copy.

| What | How, on the droplet |
|---|---|
| Each timer: LIVE or WAITING (and why), its real and side state | `docker compose exec backend node dist/cli/adsjobs.js status` |
| One tick now | `… adsjobs.js nightly` |
| The whole pass, a tick every 10 minutes (at most 12 hours) | `… adsjobs.js nightly --until-done`, in the foreground. Ctrl-C or a closed SSH stops it politely and frees the slot; **the same command again carries on** from where it got to. A run killed hard keeps the slot for at most 15 minutes |
| A fresh pass whatever the hour (`nightlyRunNow`) | `… adsjobs.js nightly --reset` (waits up to 8 minutes for a running tick) |
| Ask for the ad reports again (`adsRedo`) | `… adsjobs.js nightly --redo-ads` |
| Ask again for the last N weeks of sessions (`sessionsRecollect`) | `… adsjobs.js nightly --recollect-sessions 8` |
| v2: one tick now · today's round, a tick every 10 minutes · a fresh round now (`v2RunNow`) | `… adsjobs.js v2` · `… adsjobs.js v2 --until-done` · `… adsjobs.js v2 --reset` (the same stop-and-carry-on rules as the nightly) |
| match: the same (`matchRunNow` = `--reset`; `matchStatus` = `status`) | `… adsjobs.js match` · `… adsjobs.js match --until-done` · `… adsjobs.js match --reset` |
| ent: one read of both brands now (`entRunNow`, `entTest`; there is no pass, so no `--reset`) | `… adsjobs.js ent` |
| dec: the same as match (`decRunNow` = `--reset`; `decStatus` = `status`) | `… adsjobs.js dec` · `… adsjobs.js dec --until-done` · `… adsjobs.js dec --reset` |
| Compare with Apps Script | `node --env-file=/opt/sellora/.env tools/parity.ts --side batch-13a` (v2: `--side batch-13b`; match: `--side batch-13c`; ent and dec: `--side batch-13d`; one cache: `--side cache=weekly`): Apps Script's `?cache=<name>` against Sellora's `?cache=side_<name>`. Refused when the two copies were built on different days; `at`, `stAt` and `against` are ignored |

The first side run copies `sessHave` (the weeks of sessions Apps Script already holds) from `?cacheState`, so it asks
only for the weeks Apps Script would. The report names are Apps Script's own, so Amazon answers a repeat with the report
it already has (425 "duplicate"): a side run after Apps Script's pass mostly reuses Apps Script's reports. v2's side
run is the same (`ppcwu-` names); it waits whenever Apps Script's MAIN nightly is in a heavy step (it asks `?cacheState`
each tick), and checks its orders against the mirror's real `weekly`. A match side run starts from the mirror's
`matchBiz` / `matchAds` (their history) and re-reads the last 62 days, as Apps Script's pass does each day; its ad
reports have Apps Script's names (`amm-…`), so Amazon mostly answers them with the reports it already has. An ent side
run reads both brands' eight lists afresh (list calls only, no reports). A dec side run asks for twelve reports under
Apps Script's names (`dec-…`), so Amazon mostly answers them with Apps Script's; when Apps Script's caches say it asks
without the optional columns (`cols: without …`), the side run does too (the same `-b` names).

### Switch day, per timer (rule 12: in one go, the same day)

A timer runs here only when every cache it writes is in `MIRROR_SKIP` and nothing else holds it back. So adding its
names to `MIRROR_SKIP` IS the switch on this side: the mirror stops copying them and (with `TIMERS=1`) the server starts
the timer — the mirror and a job never both write one cache. The server's start-up log says, for each timer, `job is
LIVE` or `job is WAITING` with the names still missing.

**nightly** — blocked until the ERP builds `shopSku` itself (above) and batch 11's `daily` + `shop` are in:
1. `adsjobs.js status`: nothing waiting but the `MIRROR_SKIP` names.
2. After Apps Script's pass is done that morning (`?cacheState`: phase `done`), whoever has Apps Script access runs
   `removeNightly` in the editor (its trigger off).
3. Run the mirror once (`mirror.js`), so the real caches are today's.
4. Copy its state: `adsjobs.js state:copy NIGHTLY_STATE --from-apps-script` (keeps `sessHave`).
5. In the droplet's environment add `daily,weekly,dailyAsin,ads,adsAsin,adsAsinDay,srchTerm,targeting,adGroup,placement,sessions`
   to `MIRROR_SKIP`, `TIMERS=1`; restart. The log must say `job is LIVE` for `nightly`.
6. The next morning: `?cacheState` here shows today's pass with phase `done`, the `nightly` rows in `job_runs` are `ok`,
   and `?cache=weekly` here has today's `at`.

**v2** — the SAME day as the nightly, right after it (v2 follows the main pass here and checks against its `weekly`;
`status` shows v2 WAITING until the nightly is live):
1. After Apps Script's v2 round is done that day (`?cache=v2_adsAsin` has today's `at`), run `removeV2Nightly` in the
   editor (its trigger off). Run the mirror once more.
2. Optional: in the editor run `v2Status`, then copy the Script property `V2N_STATE` and paste it into
   `adsjobs.js state:copy V2N_STATE` (Ctrl-D to end). Without it v2 runs one extra round here that day; Amazon answers its
   asks with Apps Script's reports (425 "duplicate"), so it costs a few report checks, nothing more.
3. Add `v2_weekly,v2_dailyAsin,v2_adsAsin,v2_adsAsinDay` to `MIRROR_SKIP` together with the nightly's names (step 5
   above); restart. The log must say `job is LIVE` for `v2` too.
4. The next morning: `adsjobs.js status` shows v2's round for today with phase `done`, and `?cache=v2_adsAsin` here has
   today's `at` and `missing: []` (or the windows Amazon would not deliver).

**match** — can move on its own, any day (no ERP or batch 11 blocker):
1. `adsjobs.js status`: match WAITING only for `matchBiz, matchAds` in `MIRROR_SKIP`.
2. Before 14:00 India time (when Apps Script's pass starts), or after that day's pass is over: run `matchStop` in the
   editor (its trigger off).
3. Run the mirror once, so Sellora's `matchBiz` / `matchAds` are Apps Script's latest (two years of history).
4. Copy its state: in the editor, Project Settings → Script properties → copy the value of `MATCH_STATE`; then
   `adsjobs.js state:copy MATCH_STATE`, paste, Ctrl-D. It carries the first-fill marks, so the first pass here re-reads
   62 days instead of two years (and none at all if Apps Script already did today's).
5. Add `matchBiz,matchAds` to `MIRROR_SKIP` (and `TIMERS=1`, if it is not 1 yet); restart. The log must say `job is
   LIVE` for `match`.
6. After 14:00 the next day plus about an hour: `adsjobs.js status` shows that day's pass with phase `done`,
   `?cache=matchBiz` here has its `at`, and the `match` rows in `job_runs` are `ok`.

**ent** — can move on its own, any day (no ERP or batch 11 blocker; it keeps no state):
1. `adsjobs.js status`: ent WAITING only for `adEntities` in `MIRROR_SKIP`.
2. Between two reads (after 07:00 or 19:00, once `?cache=adEntities` shows that read's `at`): run `entStop` in the
   editor (its two triggers off).
3. Run the mirror once, so Sellora's `adEntities` is Apps Script's latest (a brand that fails here keeps that copy).
4. Add `adEntities` to `MIRROR_SKIP` (and `TIMERS=1`, if it is not 1 yet); restart. The log must say `job is LIVE` for
   `ent`. There is nothing to copy.
5. After the next 07:00 or 19:00: `?cache=adEntities` here has that read's `at` and `err: {}`, and the `ent` rows in
   `job_runs` are `ok`.

**dec** — can move on its own, any day (no ERP or batch 11 blocker):
1. `adsjobs.js status`: dec WAITING only for `stSettled, stRecent, tgtSettled, tgtRecent, plcSettled, plcRecent` in
   `MIRROR_SKIP`.
2. Before 15:00 India time (when Apps Script's `decStart` fires), or after that day's pass is over (its six caches
   written today and quiet for 30 minutes): run `decStop` in the editor (both its triggers off).
3. Run the mirror once, so Sellora's six caches are Apps Script's latest.
4. Only when switching after that day's pass: in the editor, Project Settings → Script properties → copy the value of
   `DEC_STATE`; then `adsjobs.js state:copy DEC_STATE`, paste, Ctrl-D. Without it the first tick here runs that day's
   pass again (twelve reports, mostly answered with Apps Script's). It also carries "without the optional columns", if
   Amazon refused them there. Before 15:00 there is nothing to copy.
5. Add `stSettled,stRecent,tgtSettled,tgtRecent,plcSettled,plcRecent` to `MIRROR_SKIP` (and `TIMERS=1`); restart. The log
   must say `job is LIVE` for `dec`.
6. The next day after about 16:00: `adsjobs.js status` shows that day's pass with phase `done` and 12 reports in, the six
   caches here have its `at`, and the `dec` rows in `job_runs` are `ok`.

To undo: take the names out of `MIRROR_SKIP` and restart (the timer stops here, the mirror copies again), then turn the
Apps Script trigger back on.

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
