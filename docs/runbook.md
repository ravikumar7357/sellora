# Runbook

## Where settings live: only on the droplet

There is **no `.env` on our PCs**. Every setting and key lives only in the droplet's environment on DigitalOcean
(`/opt/sellora/.env` on the shared Ridhi droplet, mode 600, root only, read by the containers). `.env.example` in git is the list of
names, with no values. Nobody is ever asked to fill a `.env` on a PC.

**`WRITE_KEY` and `REQUIRE_SIGNIN` must match old Sellora exactly.** On the droplet, set both exactly as they are in old
Sellora's Script Properties (Apps Script → Project Settings → Script Properties): the same value, or left empty if it is
empty there. If they differ, the page's saves are refused after the switch. The ads upload on Live vs Last Year
(`lads:put`, "By product") sends the read key and no sign-in, so it only works where `WRITE_KEY` is empty (or equal to
`API_KEY`) and `REQUIRE_SIGNIN` is not 1 — as on Apps Script today. Every other save checks the same two settings.

**`AMAZON_WRITES` stays `0` on the test server** (and on every PC; on the shared droplet `AMAZON_WRITES` and `MAIL_OUT` are forced
to `0` in `infra/server/docker-compose.yml`, and `TIMERS` to `1`, so `.env` cannot change them). Batch 10's listing writes (`limg:patch`,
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

## CI and test deploys: what runs, and what is skipped when (21 Dec 2026)

A push to `main` reaches the test server in about **5 minutes** (it was about 20). "Sellora — CI"
(`.github/workflows/ci.yml`) runs on every push and pull request; "Sellora — deploy TEST" (`deploy-test.yml`) deploys a
push to `main` only after CI passed on **that exact commit**. Deploy LIVE is unchanged: by hand, with approval.

**The parts run side by side**, each on its own machine, after a few seconds of "What to check":

| Part | Before (one machine, in a row) | Now |
|---|---|---|
| Lint, typecheck, page build, ownership + infra checks | 12 s (+ 25 s setup) | its own machine, 25 s in all |
| Backend tests + build | 28 s | its own machine, 35 s in all |
| Frontend suites (154, 13 in headless Chrome) | **16 min** | 6 machines at once, about 3 min each (`run-tests.js --shard k/6`) |
| Docker images, compose and front-door files | 35 s (already its own machine) | the same |
| **CI in all** | **about 17 min** | **about 4 min** when everything runs; about 1 min when only the backend changed |
| Deploy TEST (after CI) | about 50 s | 30–50 s (only the changed image is built) |

**A part is skipped when exactly the same files already passed it** in the last 7 days, on any branch or pull request
of this repository. Each part has a fingerprint of the files it reads; when it passes it leaves a small note (an
artifact named `ci-passed-<part>-<fingerprint>`). The lists of what each part never reads are at the top of the
"What to check" job in `ci.yml`:

| Change | Lint | Backend | Frontend | Docker |
|---|---|---|---|---|
| only `backend/` (code or tests) | runs | runs | skipped | runs (skipped for tests only) |
| only `frontend/src`, `frontend/tests` or `frontend/public` (not `frontend/src/app/reimb/`) | runs | skipped | runs | runs (skipped for tests only) |
| only `docs/` | runs | runs (its tests read the docs) | skipped | skipped |
| only `supabase/` | runs | runs | skipped | skipped |
| `ci.yml`, a root file (`package.json`, …) or any new top-level file | runs | runs | runs | runs |
| a merge to `main` whose files are the ones a pull request's run just passed | skipped | skipped | skipped | skipped |

When in doubt a part runs: a file that is in no list counts for every part. Also:
- **A push to a branch that has an open pull request** skips everything: the pull request's own run checks the same code
  merged with `main`, so it is not done twice (and the machines stay free for `main`).
- **Every night at 03:00 (India)** a run checks everything on `main`, nothing skipped. It catches what a skip cannot see:
  a test that depends on today's date, or a change on GitHub's machines (a new Chrome).
- **To check everything now:** Actions → "Sellora — CI" → Run workflow. A run started by hand never skips anything; the
  by-hand deploy TEST runs everything too.
- **Why was something skipped?** The run's summary page has a table: each part, ran or skipped, and the earlier run that
  passed the same files (a link).
- A newer push still cancels the older run of the same branch.

**Deploy TEST builds only the image whose files changed.** Each image is pushed to ghcr.io as `test-<commit>` and also as
`src-<fingerprint>` (backend: `backend/` + `tools/` + the page's code; frontend: `frontend/`; both also `deploy-test.yml` and the week).
When that `src-` image already exists, it is not built again: it gets this commit's `test-<commit>` tag too. So a change of the
page's looks (`styles.css`, `runtime/`, `index.html`), pictures or tests builds only the frontend image. A change of its code (`frontend/src/app/`)
builds both since 24 Dec 2026: the backend makes the night's Advertising lists with that very code (`docs/fill-listing.md`). Each image is still rebuilt at least once a week, so fixes in the
base images (Node, nginx) come in. `deploy-sellora.sh` still switches both containers to `test-<commit>`, so the backend
container restarts on the same image. A reused backend image's `/version` shows the commit it was built from: the last
commit that changed `backend/`, `tools/` or the page's code.

**The frontend suites on a PC:** `npm test --prefix frontend` still runs all of them, one after another.
`node frontend/scripts/run-tests.js --shard 2/6` runs one of CI's six shares. The split uses each suite's running time
(`SECONDS` in `run-tests.js`, measured on GitHub's machine). The longest suite, `sellora-sidebar-chrome-test.js` (about
3 minutes), sets the floor. If a share gets slow, update its numbers from a CI log.

## Real runs: on the droplet

Anything that needs a real key runs on the droplet, with the droplet's settings:

| What | How, on the droplet |
|---|---|
| Health | `sellora health`: the version, **the three switches**, the database, the NAMES of missing settings (never values), both containers and their memory |
| Copy the caches from Apps Script once (`npm run mirror`) | `sellora mirror` |
| Copy the ERP's orders, catalog + stock (`npm run erp-copy`) | `sellora erp-copy` (`--full` for the first copy, or after a doubt). Reads the ERP only through the ERP team's endpoint (`ERP_SYNC_URL` + `ERP_SYNC_TOKEN`; GET only; no Amazon call). Without those two it lists their names and does nothing. The rules are in "The ERP copy" below |
| Build the reimbursement caches (`npm run reimb`, batch 14) | `sellora reimb` — all three; or add `paid`, `ledger` or `inbound` for one; `--full` reads 18 months again (the first run does anyway); `--brand SP` (or `CPC`) reads one brand, the other keeps its copy. **Reads only at Amazon; writes only `cache_doc`.** Needs both brands' SP-API keys and the database. It prints each report's header line and row counts, the rows per brand and the bytes: **over 5 MB, tell the team**. A cache is never saved with a brand missing: if one has never been read, the run says why and nothing is saved (the page keeps its uploads). Read the result back with `?cache=reimbPaid` (`reimbLedger`, `reimbInbound`), as the page does. With `TIMERS=1` the server does it every night (06:00, 07:00, 08:00 India time) |
| Ads timers by hand (`npm run adsjobs`, batch 13) | `sellora adsjobs status` (or `nightly`, `nightly --until-done` …): **only by the rules in "Ads timers" below** — a side run starts only after Apps Script's own pass that day, one at a time, and writes `side_` copies only. Reads only at Amazon |
| Search terms from DataDive, by hand (`npm run keywords`, 17 Dec) | `sellora keywords <SKU|ASIN>` (`--brand SP|CPC`, `--niche <id>`, `--refresh`, `--raw`): DataDive's quota (Dive tokens used / left), the product, how its niche was found, the niche's **top 30 keywords** and **the search terms Sellora would write** (≤ 249 bytes) — used, held back and left out, with why. **Reads only**: DataDive GET (never a dive, so no Dive tokens), Sellora's own listing and catalog copies; writes only Sellora's DataDive cache (`sellora.dd_cache`, migration 0011); nothing is sent to Amazon. Works whatever `SEARCH_TERMS_SOURCE` says: run it on a few SKUs of both brands (`--raw` shows DataDive's own field names) **before** setting `SEARCH_TERMS_SOURCE=datadive`. Needs `DD_API_KEY`. No niche → it says so, with **our DataDive niche rule (17 Dec): "Make a Niche Dive in DataDive: 15 competitors for big sellers (tablecloths, cushion covers), 10 for others; always include one of our own ASINs; one niche per product type; it uses Dive tokens (X left)"** — make it in DataDive, then run again with `--refresh` |
| Parity (`tools/parity.ts`) | `sellora parity --examples batch-7a` — from inside the live backend image (the same commit's examples; no Node or checkout on the droplet). `--record` only from a checkout |
| Trim `job_runs` by hand (`npm run job-runs -- trim`) | `sellora job-runs trim --dry-run` counts; `sellora job-runs trim` deletes; `--days N` for another age (7 or more). The rules are in "Health" below. Needs migration 0009. With `TIMERS=1` the server does it itself every day at 03:00 India time |
| The one-time data copy (`npm run copy-once`) | `sellora copy-once [--dry-run] [--id-token]` — **switch day only, after the freeze**: the list in "The one-time data copy" below |
| Parity for POSTs (batches 8, 9) | `sellora parity --post --examples batch-9` (or `batch-8`: `POST ai:plan`, both examples refused before Claude, no paid one). Each example is refused before anything is saved. To get past the sign-in, add `--id-token`: it asks for a signed-in person's token on the keyboard, for that one run only (it stops working within an hour; never saved). `--ai` adds the one example that calls Claude |

`sellora` is `/opt/sellora/sellora` on the shared Ridhi droplet: run it as `sudo /opt/sellora/sellora …`, or, for Vansh
and Vishesh, `ssh -t sellora-ops@<droplet> …` (the optional login whose key runs only this command). Each run is a
one-off container of the live image, with the droplet's settings and the switches forced to 0. Batch 0 (Vansh,
`infra/server/`, its README.md is the setup guide). Until the droplet is set up, these runs wait: they never move to a PC.

## Ads timers (batch 13): side runs by hand, and switch day

**THE BLOCKER, FIRST: the nightly cannot move here until the ERP has its own way to build `shopSku` / `shopSkuCPC`**
(Replenish-App reads them). Apps Script's nightly builds them in its `shopSku` step and Sellora never will (they are the
ERP's), so turning Apps Script's nightly off would stop them. Its `daily` and `shop` steps are in (batch 11a), so the code
holds the nightly back on purpose: `NIGHTLY_ERP_BUILDS_SHOPSKU = false` in `backend/src/modules/ads/timers/nightly.ts`.
`sellora adsjobs status` keeps saying WAITING until a commit sets it to true, on the day the ERP builds them itself (it
also says what each other timer still waits for).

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
   nothing new came for 30 minutes (as for match, no Apps Script route shows `DEC_STATE`). For live (batch 11b, Apps
   Script's `liveSnapshotJob`, every 15 minutes, so there is no pass to wait for): only in Apps Script's **quiet gap**,
   when its `?cache=recent` was written 4 to 8 minutes ago (its run is over, the next one is at least 7 minutes away)
   and (12-0) its `?cache=amzWip` and `?cache=monthWip`, written after `recent`, have not changed for 2 minutes (read,
   wait 2 minutes, read again; still 4 to 8 minutes after `recent`), checked before EVERY run, at most one side run per
   Apps Script run. For lm (batch 12a, Apps Script's `lmTick`): Apps Script's latest DUE full pass has finished — its
   `?cache=lmMeta` has a `lastFull` that started at or after 12:30 (the 13:00 pass) or 17:30 (the 18:00 pass) and has a
   `finishedAt` (before 12:30: yesterday's 17:30 pass).
2. **One side run at a time, of any job:** a 15-minute slot (`side-run` in `job_cursor`), taken again before every tick.
3. **It never writes a real name.** It writes `side_<name>` (`side_weekly`, `side_v2_weekly`, `side_matchBiz` …), its
   state `side_NIGHTLY_STATE` / `side_V2N_STATE` / `side_MATCH_STATE` / `side_DEC_STATE` / `side_LM_STATE` (ent keeps none) and its scratch `side_nightly` / `side_v2` / `side_lm`. The real names stay the mirror's. Where a cache adds onto what is already there (sessions),
   the side run starts from the mirror's real copy.

| What | How, on the droplet |
|---|---|
| Each timer: LIVE or WAITING (and why), its real and side state | `sellora adsjobs status` |
| One tick now | `sellora adsjobs nightly` |
| The whole pass, a tick every 10 minutes (at most 12 hours) | `sellora adsjobs nightly --until-done`, in the foreground. Ctrl-C or a closed SSH stops it politely and frees the slot; **the same command again carries on** from where it got to. A run killed hard keeps the slot for at most 15 minutes |
| A fresh pass whatever the hour (`nightlyRunNow`) | `sellora adsjobs nightly --reset` (waits up to 8 minutes for a running tick) |
| Ask for the ad reports again (`adsRedo`) | `sellora adsjobs nightly --redo-ads` |
| Ask again for the last N weeks of sessions (`sessionsRecollect`) | `sellora adsjobs nightly --recollect-sessions 8` |
| v2: one tick now · today's round, a tick every 10 minutes · a fresh round now (`v2RunNow`) | `sellora adsjobs v2` · `sellora adsjobs v2 --until-done` · `sellora adsjobs v2 --reset` (the same stop-and-carry-on rules as the nightly) |
| match: the same (`matchRunNow` = `--reset`; `matchStatus` = `status`). Since the split (21 Dec 2026) `match` builds only `matchAds` (SP, SB, SD) | `sellora adsjobs match` · `sellora adsjobs match --until-done` · `sellora adsjobs match --reset` |
| matchbiz (21 Dec 2026, "Sales from Amazon" switch 1): match's Business Reports part, `matchBiz`, its own state `MATCH_BIZ_STATE`; the same commands. A scheduled pass never starts a two-year first fill: it reads 62 days and says `first fill HELD`; `--allow-first-fill` does the fill once (`docs/fill-listing.md`) | `sellora adsjobs matchbiz` · `sellora adsjobs matchbiz --until-done` · `sellora adsjobs matchbiz --reset` · `sellora adsjobs matchbiz --allow-first-fill` |
| ent: one read of both brands now (`entRunNow`, `entTest`; there is no pass, so no `--reset`) | `sellora adsjobs ent` |
| dec: the same as match (`decRunNow` = `--reset`; `decStatus` = `status`) | `sellora adsjobs dec` · `sellora adsjobs dec --until-done` · `sellora adsjobs dec --reset` |
| windows (22 Dec 2026): the 14- and 60-day reports of the Advertising pages; new here, no Apps Script twin and no parity (`docs/fill-listing.md`) | `sellora adsjobs windows` · `sellora adsjobs windows --until-done` · `sellora adsjobs windows --reset` |
| periods (29 Dec 2026): last week's and this month's reports of the Advertising pages; new here, no Apps Script twin and no parity (`docs/fill-listing.md`) | `sellora adsjobs periods` · `sellora adsjobs periods --until-done` · `sellora adsjobs periods --reset` |
| budgets (23 Dec 2026): each campaign's daily budget and spend, every night; new here, no Apps Script twin and no parity (`docs/fill-listing.md`) | `sellora adsjobs budgets` · `sellora adsjobs budgets --until-done` · `sellora adsjobs budgets --reset` |
| today (24 Dec 2026): Today's list and the Campaign builder's ready words, every night; new here, no Apps Script twin, no parity, no Amazon call (`docs/fill-listing.md`) | `sellora adsjobs today` · `sellora adsjobs today --reset` (made now) |
| weeksave (25 Dec 2026): last night's figures saved into the weekly store before anybody opens a page; new here, no Apps Script twin, no parity, no Amazon call (`docs/fill-listing.md`) | `sellora adsjobs weeksave --reset` (now; while it is not switched on: a look, nothing saved) |
| nightlysales (2 Jan 2027): the products' sales from Sellora's own orders, in the morning and after the US day; no Amazon call (`docs/fill-listing.md`, switch 2) | `sellora adsjobs nightlysales --until-done` (a side run while it is not switched on) · `sellora adsjobs nightlysales --reset` (a fresh pass now) · `sellora parity --side batch-sales-2` |
| admonths (2 Jan 2027): every finished month's ad figures per product, added up from the nightly run's days once a day and kept for Dashboard › Overview; new here, no Apps Script twin, no parity, no Amazon call (`docs/fill-listing.md`) | `sellora adsjobs admonths` (does nothing before 12:00 or twice a day) · `sellora adsjobs admonths --reset` (now) |
| figures (2 Jan 2027): Sellora's figures against Amazon's, once a day, and a look at the live feed every 10 minutes; new here, no Apps Script twin, no parity, no Amazon call (`docs/fill-listing.md`) | `sellora adsjobs figures` (the live feed now) · `sellora adsjobs figures --reset` (and the comparison, now) |
| live, first (once): Apps Script's own `LIVE_ADS_*` / `LIVE_ADSB_*` into its side state (no Apps Script route shows them: editor → Project Settings → Script properties) | `sellora adsjobs state:copy LIVE_ADS_SP --side`, paste, Ctrl-D; the same for `LIVE_ADS_CPC`, `LIVE_ADSB_SP`, `LIVE_ADSB_CPC`. Without them a live side run is refused (unless `--force`) |
| live: one run now (in a quiet gap) · a fresh months pass, then a run in each quiet gap until it is done | `sellora adsjobs live` · `sellora adsjobs live --reset --until-done` (`--until-done` waits for each gap, the first one too: a check a minute, at most 30 minutes) |
| lm (batch 12a): one tick now · a fresh full pass now (`lmRunNow`), then a tick every 10 minutes until it, and (after 13:00) the day's A+ read, are done · A+ now (`lmAplusNow`) | `sellora adsjobs lm` · `sellora adsjobs lm --reset --until-done` · `sellora adsjobs lm --aplus-now` (after the gate above: run it once Apps Script's latest full pass has finished, best after 13:30 so its A+ read of the day is done too) |
| Compare with Apps Script | `sellora parity --side batch-13a` (the nightly's `daily`, 11a: `--side batch-11a`; v2: `--side batch-13b`; match: `--side batch-13c` (both caches), `matchBiz` alone after a `matchbiz` side run: `--side batch-13c-biz`, `matchAds` alone: `--side batch-13c-ads`; ent and dec: `--side batch-13d`, one at a time before a PPC switch (`docs/fill-listing.md` "PPC from Amazon"): `--side batch-13d-ent`, `--side batch-13d-dec`; the live job and `daily`: `--side batch-11`; lm: `--side batch-12a` — `lmMeta`, every part tab Apps Script's `lmMeta` names, `lmAplus_SP`, `lmAplus_CPC`, right after the side run: Apps Script's light pass changes its part tabs every 10 minutes; one cache: `--side cache=weekly`): Apps Script's `?cache=<name>` against Sellora's `?cache=side_<name>`. Refused when the two copies were built on different days (`adsDay`: its newest day; `monthAsin`: its pass's `day`); `at`, `stAt` and `against` are ignored, and in `amzPage` the report times and the inventory (each side reads its own copy of the ERP's stock, at its own time) |

The first side run copies `sessHave` (the weeks of sessions Apps Script already holds) from `?cacheState`, so it asks
only for the weeks Apps Script would. The report names are Apps Script's own, so Amazon answers a repeat with the report
it already has (425 "duplicate"): a side run after Apps Script's pass mostly reuses Apps Script's reports. v2's side
run is the same (`ppcwu-` names); it waits whenever Apps Script's MAIN nightly is in a heavy step (it asks `?cacheState`
each tick), and checks its orders against the mirror's real `weekly`. A match side run starts from the mirror's
`matchBiz` / `matchAds` (their history) and re-reads the last 62 days, as Apps Script's pass does each day; its ad
reports have Apps Script's names (`amm-…`), so Amazon mostly answers them with the reports it already has. An ent side
run reads both brands' eight lists afresh (list calls only, no reports). A dec side run asks for twelve reports under
Apps Script's names (`dec-…`), so Amazon mostly answers them with Apps Script's; when Apps Script's caches say it asks
without the optional columns (`cols: without …`), the side run does too (the same `-b` names). A windows side run asks for 18
reports of its own (`win-…`: Apps Script never made them), so it waits for the same sign as dec: Apps Script's pass of the
day is over.

### Switch day, per timer (rule 12: in one go, the same day)

A timer runs here only when every cache it writes is in `MIRROR_SKIP` and nothing else holds it back. So adding its
names to `MIRROR_SKIP` IS the switch on this side: the mirror stops copying them and (with `TIMERS=1`) the server starts
the timer — the mirror and a job never both write one cache. The server's start-up log says, for each timer, `job is
LIVE` or `job is WAITING` with the names still missing.

**nightly** — blocked until the ERP builds `shopSku` itself (above):
1. A commit sets `NIGHTLY_ERP_BUILDS_SHOPSKU = true` (the ERP builds `shopSku` / `shopSkuCPC` itself now) and is deployed.
   `sellora adsjobs status`: nothing waiting but the `MIRROR_SKIP` names.
2. After Apps Script's pass is done that morning (`?cacheState`: phase `done`), whoever has Apps Script access runs
   `removeNightly` in the editor (its trigger off).
3. Run the mirror once (`sellora mirror`), so the real caches are today's.
4. Copy its state: `sellora adsjobs state:copy NIGHTLY_STATE --from-apps-script` (keeps `sessHave`).
5. In the droplet's environment add `daily,weekly,dailyAsin,ads,adsAsin,adsAsinDay,srchTerm,targeting,adGroup,placement,sessions`
   to `MIRROR_SKIP`, `TIMERS=1`; restart. The log must say `job is LIVE` for `nightly`.
6. The next morning: `?cacheState` here shows today's pass with phase `done`, the `nightly` rows in `job_runs` are `ok`,
   and `?cache=weekly` here has today's `at`.

**v2** — the SAME day as the nightly, right after it (v2 follows the main pass here and checks against its `weekly`;
`status` shows v2 WAITING until the nightly is live):
1. After Apps Script's v2 round is done that day (`?cache=v2_adsAsin` has today's `at`), run `removeV2Nightly` in the
   editor (its trigger off). Run the mirror once more.
2. Optional: in the editor run `v2Status`, then copy the Script property `V2N_STATE` and paste it into
   `sellora adsjobs state:copy V2N_STATE` (Ctrl-D to end). Without it v2 runs one extra round here that day; Amazon answers its
   asks with Apps Script's reports (425 "duplicate"), so it costs a few report checks, nothing more.
3. Add `v2_weekly,v2_dailyAsin,v2_adsAsin,v2_adsAsinDay` to `MIRROR_SKIP` together with the nightly's names (step 5
   above); restart. The log must say `job is LIVE` for `v2` too.
4. The next morning: `sellora adsjobs status` shows v2's round for today with phase `done`, and `?cache=v2_adsAsin` here has
   today's `at` and `missing: []` (or the windows Amazon would not deliver).

**match** — can move on its own, any day (no ERP blocker):
1. `sellora adsjobs status`: match WAITING only for `matchBiz, matchAds` in `MIRROR_SKIP`.
2. Before 14:00 India time (when Apps Script's pass starts), or after that day's pass is over: run `matchStop` in the
   editor (its trigger off).
3. Run the mirror once, so Sellora's `matchBiz` / `matchAds` are Apps Script's latest (two years of history).
4. Copy its state: in the editor, Project Settings → Script properties → copy the value of `MATCH_STATE`; then
   `sellora adsjobs state:copy MATCH_STATE`, paste, Ctrl-D. It carries the first-fill marks, so the first pass here re-reads
   62 days instead of two years (and none at all if Apps Script already did today's).
5. Add `matchBiz,matchAds` to `MIRROR_SKIP` (and `TIMERS=1`, if it is not 1 yet); restart. The log must say `job is
   LIVE` for `match` and `matchbiz` (the split, 21 Dec 2026: `match` builds `matchAds`, `matchbiz` builds `matchBiz`).
   If `matchbiz` is already LIVE ("Sales from Amazon" switch 1, `docs/fill-listing.md`), only `matchAds` is new here and
   step 4 is the only state to copy. If not, paste the same value as `MATCH_BIZ_STATE` too
   (`sellora adsjobs state:copy MATCH_BIZ_STATE`): each timer drops the other's reports from what was pasted.
6. After 14:00 the next day plus about an hour: `sellora adsjobs status` shows that day's pass with phase `done`,
   `?cache=matchBiz` here has its `at`, and the `match` rows in `job_runs` are `ok`.

**ent** — can move on its own, any day (no ERP blocker; it keeps no state):
1. `sellora adsjobs status`: ent WAITING only for `adEntities` in `MIRROR_SKIP`.
2. Between two reads (after 07:00 or 19:00, once `?cache=adEntities` shows that read's `at`): run `entStop` in the
   editor (its two triggers off).
3. Run the mirror once, so Sellora's `adEntities` is Apps Script's latest (a brand that fails here keeps that copy).
4. Add `adEntities` to `MIRROR_SKIP` (and `TIMERS=1`, if it is not 1 yet); restart. The log must say `job is LIVE` for
   `ent`. There is nothing to copy.
5. After the next 07:00 or 19:00: `?cache=adEntities` here has that read's `at` and `err: {}`, and the `ent` rows in
   `job_runs` are `ok`.

**dec** — can move on its own, any day (no ERP blocker):
1. `sellora adsjobs status`: dec WAITING only for `stSettled, stRecent, tgtSettled, tgtRecent, plcSettled, plcRecent` in
   `MIRROR_SKIP`.
2. Before 15:00 India time (when Apps Script's `decStart` fires), or after that day's pass is over (its six caches
   written today and quiet for 30 minutes): run `decStop` in the editor (both its triggers off).
3. Run the mirror once, so Sellora's six caches are Apps Script's latest.
4. Only when switching after that day's pass: in the editor, Project Settings → Script properties → copy the value of
   `DEC_STATE`; then `sellora adsjobs state:copy DEC_STATE`, paste, Ctrl-D. Without it the first tick here runs that day's
   pass again (twelve reports, mostly answered with Apps Script's). It also carries "without the optional columns", if
   Amazon refused them there. Before 15:00 there is nothing to copy.
5. Add `stSettled,stRecent,tgtSettled,tgtRecent,plcSettled,plcRecent` to `MIRROR_SKIP` (and `TIMERS=1`); restart. The log
   must say `job is LIVE` for `dec`.
6. The next day after about 16:00: `sellora adsjobs status` shows that day's pass with phase `done` and 12 reports in, the six
   caches here have its `at`, and the `dec` rows in `job_runs` are `ok`.

**live** (`liveSnapshotJob`, batch 11b) — moves LAST, with the page, after the freeze. It is held in the code:
`LIVE_PAGE_READS_SELLORA = false` (`backend/src/modules/sales/timers/job.ts`), because `live.html`, `channels.html` and
Sellora-Backend's backfill read Apps Script's published live sheet, which only Apps Script's job writes. Before the day:
`sellora.orders` is full (`sellora erp-copy` works: `ERP_SYNC_URL` + `ERP_SYNC_TOKEN`), or the months report comes out
empty; and a side run plus `sellora parity --side batch-11` looked right. The MSI tab's inventory (`amzPage.<b>.inv`)
comes from Sellora's copy of the ERP's stock (`sellora.erp_stock`, filled every hour by the same `sellora erp-copy`; 11b-6):
a brand never copied keeps Apps Script's last copy.
1. The commit that moves the page to Sellora sets `LIVE_PAGE_READS_SELLORA = true` and is deployed. `sellora adsjobs
   status`: live WAITING only for its `MIRROR_SKIP` names.
2. Right after an Apps Script run (its `?cache=recent` written a minute or two ago), whoever has Apps Script access deletes
   `liveSnapshotJob`'s trigger in the editor (Triggers page: Apps Script has no stop function for it; `liveSnapshotSetup`
   only adds one).
3. Run the mirror once (`sellora mirror`), so the real caches are Apps Script's latest.
4. Copy its four stored values, BEFORE its names go into `MIRROR_SKIP` (`state:copy` refuses once the job is LIVE): in the
   editor, Project Settings → Script properties → copy `LIVE_ADS_SP`; then `sellora adsjobs state:copy LIVE_ADS_SP` (no
   `--side`), paste, Ctrl-D. The same for `LIVE_ADS_CPC`, `LIVE_ADSB_SP`, `LIVE_ADSB_CPC`. Without them the job starts every
   ad type empty and asks Amazon for the whole archive again.
5. In the droplet's environment add `adsDay,shopCPC,recent,monthAsin,monthWip,amzPage,amzWip,monthAds` to `MIRROR_SKIP`
   (`monthAds` because `lads:put` / `lads:drop` move to Sellora the same day: they write `monthAds` and `adsDay`), and
   `TIMERS=1`; restart. The log must say `job is LIVE` for `live`.
6. First the ERP copy must have run on this server: run `sellora erp-copy` once (it fills `sellora.orders` and
   `sellora.erp_stock`; it then runs every hour by itself). Then `sellora adsjobs live --reset`: today's months pass from
   Sellora's own orders (not Apps Script's half-done one), and MSI's inventory from Sellora's stock copy.
7. The same day, with the page change (Vansh's part, after the freeze): `live:yoy`, `live:range`, `live:hist`,
   `live:months` and `lads:put` / `lads:drop` switch to Sellora, and the page reads the snapshot and the months copy
   from Sellora (`sellora.live_snapshot`) instead of the published sheet.
8. After 15 minutes: the `live` rows in `job_runs` are `ok`; `sellora adsjobs status` shows a snapshot made in the last
   15 minutes; `?cache=recent` here has a fresh `at`. Within the hour, `?cache=amzPage` here has each brand's `inv` with the
   ERP's `at` and an empty `invErr`. By the end of the day, `status` shows today's months pass done.

**lm** (`lmTick`, batch 12a) — NOT before Vansh's `apmTick` (12b) and `aiLearnStyleTick` (12d): Apps Script's `apmTick`
reads `lmMeta` and `lmAplus_<b>`, and its `aiLearnStyleTick` reads `lmMeta` and the part tabs, all from Apps Script's own
Listing Cache spreadsheet. Once `lmTick` stops there, those tabs stop changing. So `lm` moves on the SAME day as those two,
or after them.
1. `sellora adsjobs status`: lm WAITING only for `lmMeta, lmAplus_SP, lmAplus_CPC` in `MIRROR_SKIP`; `apm` and `style`
   are LIVE here, or move today too.
2. Between 13:30 and 17:30 India time, once Apps Script's 13:00 pass and its A+ read are done (its `?cache=lmMeta`:
   `lastFull.finishedAt` today, `aplus.SP.at` and `aplus.CPC.at` today): run `lmStop` in the editor (its trigger off).
3. Run the mirror once (`sellora mirror`): `lmMeta`, every part tab it names and `lmAplus_<b>` are Apps Script's latest.
4. Copy its state: in the editor, Project Settings → Script properties → copy the value of `LM_STATE`; then
   `sellora adsjobs state:copy LM_STATE`, paste, Ctrl-D. It carries today's slots (the 13:00 pass done), the A+ day and
   where the light passes go on from. Without it the first tick here runs today's full pass and A+ read again (the same
   Amazon reads twice).
5. Add `lmMeta,lmAplus_SP,lmAplus_CPC` to `MIRROR_SKIP` (the part tabs follow `lmMeta`: the mirror copies only the ones
   a copied `lmMeta` names); `TIMERS=1`; restart. The log must say `job is LIVE` for `lm`.
6. Within 15 minutes (09:00–21:00): `?cache=lmMeta` here has `kind: 'light'` and a fresh `finishedAt`; the `lm` rows in
   `job_runs` are `ok`. After 18:30: its `lastFull` started at 17:30 today. The next day after 13:30: `aplus.<b>.at` is
   that day.

To undo: take the names out of `MIRROR_SKIP` and restart (the timer stops here, the mirror copies again), then turn the
Apps Script trigger back on (live: run `liveSnapshotSetup` in the editor; it makes a new trigger and writes a snapshot;
lm: run `lmSetup`).

## Listing timers (12b–12d, Vansh): apm, kws, style — side runs and switch day

They use the same command and the same rules as the ads timers above (`sellora adsjobs <name>`: LIVE only when every
cache the timer writes is in `MIRROR_SKIP`; otherwise a run by hand is a SIDE RUN that writes `side_` names only, one
side run at a time). What each does and every odd behaviour kept: `backend/src/modules/listing/timers/README.md`.

### apm — the A+ documents' modules (`apmTick`, AplusModules.gs)

| What | How, on the droplet |
|---|---|
| Where it is | `sellora adsjobs status` (the `apm` lines: LIVE or WAITING, its real and side `APM_STATE`) |
| One tick now | `sellora adsjobs apm` |
| Today's whole read, a tick every 10 minutes | `sellora adsjobs apm --until-done` |
| Read today's modules again, whatever the hour (`apmNow`) | `sellora adsjobs apm --reset` |
| Compare with Apps Script | `sellora parity --side batch-12b` |

**A side run** starts only after Apps Script's own module read of the day is done: it asks Apps Script (read-only) for
`?cache=lmMeta` and `?cache=lmAplus_Mods_<b>`; for every brand that has an A+ read there, the tab must be from today and
not `partial`. That is some time after 14:00 India time. It reads the A+ read (`lmMeta`, `lmAplus_<b>`) from Sellora's
mirror copy, so the mirror must have run since Apps Script's 13:00 A+ read (it runs every 15 minutes; `sellora mirror`
by hand). It writes `side_lmAplus_Mods_SP`, `side_lmAplus_Mods_CPC` and `side_APM_STATE`.

**Switch day for apm** — it can move on its own, any day (best the same day as `lmTick`):
1. `sellora adsjobs status`: apm WAITING only for `lmAplus_Mods_SP, lmAplus_Mods_CPC` in `MIRROR_SKIP`.
2. After Apps Script's module read of the day is done (`?cache=lmAplus_Mods_SP` and `_CPC` from today, not partial):
   whoever has Apps Script access deletes `apmTick`'s trigger in the editor (Triggers page; there is no stop function).
3. Run the mirror once (`sellora mirror`), so the real tabs are Apps Script's latest (a document that fails here keeps
   that answer).
4. Copy its state, BEFORE the names go into `MIRROR_SKIP`: editor → Project Settings → Script properties → copy
   `APM_STATE`; then `sellora adsjobs state:copy APM_STATE`, paste, Ctrl-D. Without it the first tick reads every
   document once more that day (harmless, about one call per document).
5. Add `lmAplus_Mods_SP,lmAplus_Mods_CPC` to `MIRROR_SKIP` (and `TIMERS=1`, if it is not 1 yet); restart. The log must
   say `job is LIVE` for `apm`.
6. The next day after about 14:30: `sellora adsjobs status` shows `last finished day` = that day, `?cache=lmAplus_Mods_SP`
   here has that day's `at`, and the `apm` rows in `job_runs` are `ok`.

While `lmTick` is still Apps Script's, apm here reads the A+ read from the mirror's copy: a brand is read on the first
tick after the mirror has brought today's `lmMeta`. To undo: take the two names out of `MIRROR_SKIP`, restart, and run
`apmInstall` in the editor.

### kws — the bestseller keyword scout (`kwsTick`, KeywordScout.gs)

| What | How, on the droplet |
|---|---|
| Where it is | `sellora adsjobs status` (the `kws` lines: LIVE or WAITING, its real and side `KWS_STATE`) |
| One tick now | `sellora adsjobs kws` |
| A whole run, a tick every 10 minutes | `sellora adsjobs kws --until-done` |
| A run now, whatever the week (`kwsNow`) | `sellora adsjobs kws --reset` |
| Set the extra product types exactly | `sellora adsjobs kws --extra-paste`, paste the JSON list, Ctrl-D |
| Compare with Apps Script | `sellora parity --side batch-12c` |

**A side run** starts only while Apps Script's scout is not running and not asked to run: it asks Apps Script's
`?kwscout=status` (read-only). It never calls `?kwscout=run`. It writes `side_kwScout`, `side_KWS_STATE` and
`side_KWS_EXTRA`; the first one starts from the mirror's `kwScout` and fills `side_KWS_EXTRA` from its product types.
The first side run is a whole run (about 15–45 calls, a few minutes).

**The routes** (12c-2): `node tools/parity.ts --examples batch-12c` compares `kwscout:status` (2 examples); it is the
same only after `sellora adsjobs state:copy KWS_STATE` (each side answers from its own state; copy it again if Apps
Script's state has moved on). `kwscout:run` is HELD: it would start a real scan on both sides. "Run now" here runs the
scan 1 s later only with `TIMERS=1` and kws live (otherwise the hourly tick starts it once live).

**Comparing kwScout** (`--side batch-12c`): Amazon's ranks move by the hour, so small differences are EXPECTED. Check
by eye: the same product types on both sides, the same shape (every field there), and similar top words for each type
(most of the first ten the same). Not a reason to stop: a few items or counts different, a word moving a few places.

**Switch day for kws** — it can move on its own, any day:
1. `sellora adsjobs status`: kws WAITING only for `kwScout` in `MIRROR_SKIP`.
2. Check Apps Script's `?kwscout=status` says `running: false` and `asked: 0`. Then whoever has Apps Script access
   deletes `kwsTick`'s trigger in the editor (Triggers page; also any one-off `kwsKick` trigger there).
3. Run the mirror once (`sellora mirror`), so the real `kwScout` is Apps Script's latest.
4. Copy the state, BEFORE `kwScout` goes into `MIRROR_SKIP`: editor → Project Settings → Script properties → copy
   `KWS_STATE`; then `sellora adsjobs state:copy KWS_STATE`, paste, Ctrl-D. Without it the first tick starts a
   whole run at once (harmless: one run early).
5. Add `kwScout` to `MIRROR_SKIP` (and `TIMERS=1`, if it is not 1 yet); restart. The log must say `job is LIVE` for
   `kws`.
6. **Prefer the pasted list for the extra product types**: copy `KWS_EXTRA` from the same Script properties, then
   `sellora adsjobs kws --extra-paste`, paste, Ctrl-D (it saves the real `KWS_EXTRA` now that kws is live, then does
   one tick, which does nothing unless a run is due). The page's next "Run now" sends the list again anyway.
7. After the next run: `?cache=kwScout` here has its `at`, `sellora adsjobs status` shows the last run, and the
   `kws` rows in `job_runs` are `ok`.

To undo: take `kwScout` out of `MIRROR_SKIP`, restart, and run `kwsInstall` in the editor.

### style — the house-style learning (`aiLearnStyle` / `aiLearnStyleTick`, ListingAI.gs)

It **spends real AI money** from this month's limit (`AI_MONTH_LIMIT_USD`). It never starts by itself.

| What | How, on the droplet |
|---|---|
| Where it is | `sellora adsjobs status` (the `style` lines: LIVE or WAITING, its `AI_STYLE_STATE`) |
| See the estimate (nothing starts) | `sellora adsjobs style --start` |
| Start a learning | `sellora adsjobs style --start --spend-ok` (refused while Apps Script's learning runs; `--force` to override) |
| Carry it on in this terminal, a step a minute | `sellora adsjobs style --until-done` |
| What it learnt | `?ai=ask&task=style_get` (live: here; a side run: `?cache=side_lmAiStyle`) |

**Parity: none** — Claude's words differ each time and each run costs money. After a real learning on each side, compare
`?ai=ask&task=style_get` by eye: the same product types, the same guide shape, drafts, similar costs.

**"Learn again" on the page** (`aiLearnStart_`): until switch day the page calls Apps Script, and `learn_style` here
keeps answering "Learning the house style still runs on the old backend (batch 12)". Once `style` is live here (step 4
below), `learn_style` here starts the learning in this server.

**Switch day for style** — any day after the one-time data copy (best with `lm`, see above):
1. No learning may be running in Apps Script: `?ai=ask&task=style_get` → `learning` is null, or `finished: true`, or
   `stopped` (or its `at` is more than 30 minutes old). If one runs, wait for it. (Its one-off trigger
   `aiLearnStyleTick` exists only while it runs; nothing to delete otherwise.)
2. The one-time data copy of the house style: `sellora copy-once --only style,stylework` (section "The one-time data
   copy" above; `lmAiStyleWork.csv` downloaded by hand).
3. Copy the state: editor → Project Settings → Script properties → copy `AI_STYLE_STATE` (if there is one); then
   `sellora adsjobs state:copy AI_STYLE_STATE`, paste, Ctrl-D. (It only tells `style_get` about the last learning.)
4. **Right after the copy**: add `lmAiStyle,lmAiStyleWork` to `MIRROR_SKIP` (and `TIMERS=1`, if it is not 1 yet);
   restart. The log must say `job is LIVE` for `style`. From now on Sellora writes the house style; copy-once keeps
   what `style` wrote (it never overwrites another job's copy).
5. Check: `?ai=ask&task=style_get` here shows the copied guides; `sellora adsjobs status` shows the `style` line.
To undo: take the two names out of `MIRROR_SKIP` and restart (Apps Script's learning is started again from its editor).

## The ERP copy (orders, catalog, stock): `sellora erp-copy`

Sellora reads the ERP **only** through the ERP team's endpoint ERP_SYNC (their spec, unchanged:
`docs/erp-sync-endpoint-2026-12-10.md`), with GET requests and Sellora's own token. It holds no login to the ERP's
database. Every hour (with `TIMERS=1`), or by hand with `sellora erp-copy`, it copies what changed into
`sellora.orders`, `sellora.catalog` and `sellora.erp_stock`. Code and every rule: `backend/src/core/erp/README.md`.

**Settings** (in `/opt/sellora/.env`; names only):

| Name | What |
|---|---|
| `ERP_SYNC_URL` | the endpoint's base, ending in `/erp-sync`. **The TEST address on the test server, the LIVE one on live** (both are in the spec). Always https |
| `ERP_SYNC_TOKEN` | secret, from Umesh / Ravi by hand, never through chat or git. TEST and LIVE each have their own: the TEST token does not work on LIVE |
| `ORDERS_SOURCE`, `CATALOG_SOURCE`, `STOCK_SOURCE` | leave **empty** (= `erp-sync`), or `none` to switch that part off |

A missing or unusable `ERP_SYNC_URL` / `ERP_SYNC_TOKEN` stops **only the ERP copy**: the backend starts, every other
route works, and `sellora health` lists the name under "missing" (with why, when it is set but not usable).

**Before the deploy that brings this in:** open `/opt/sellora/.env` and check the lines `ORDERS_SOURCE=` and
`CATALOG_SOURCE=` are **empty**. The old value (the name of the ERP-database source) is no longer allowed, and a value
the backend does not know stops it from starting. The two old ERP-database lines can be deleted; they are no longer read.
Migration `0010_erp_stock.sql` must be run first (Vishesh), or the stock part fails while orders and catalog go on.

**First real run** (once the ERP team says the endpoint is up and has sent the token):

1. Fill `ERP_SYNC_URL` and `ERP_SYNC_TOKEN`, restart, then `sellora health`: neither name is
   under "missing".
2. `sellora erp-copy --full`. **The call goes from the `sellora-backend` container to the public https address, which is
   on this same droplet.** If it cannot connect from inside the box (the details say `the ERP endpoint did not answer`),
   **stop and ask the ERP team. Never switch to http**, and never point it at an inside address: the token must travel
   only over https.
3. Read the printed details: `orders<B>`, `catalog<B>`, `stock<B>` for SP and CPC, and `requests`. Note
   `stock<B>.bytes` for each brand: **over 5 MB the details say `big` — tell the team** (the row still copies).
4. `sellora erp-copy` again: every part says `same`, and `requests` is 8.

**Orders straight from Amazon (`ORDERS_SOURCE=amazon`, 12 Dec, the hybrid plan).** No ERP_SYNC needed for orders:
Sellora asks Amazon for the orders report itself (read-only, with the brand's SP-API login), by InvSync.gs's rules
(`backend/src/core/erp/orders-amazon.ts`; `backend/src/core/erp/README.md`).
1. In `/opt/sellora/.env`: `ORDERS_SOURCE=amazon`. While the ERP endpoint is not there, set `CATALOG_SOURCE` and
   `STOCK_SOURCE` to `none` (or `repl` once the replrows bridge is merged), or the job waits for `ERP_SYNC_URL`. Restart.
2. **The history (once):** `sellora erp-copy --full`. It loads every order from 2025-01-01, 30 days per Amazon report, for
   SP then CPC (about 24 reports per brand; roughly 1–2 minutes each). It keeps its place: if it stops, run it again and
   it carries on. The details say `history: done: N order lines, 2025-01-01 → <today>` for each brand when finished.
3. **Then every hour** (`TIMERS=1`) or by hand `sellora erp-copy`: the last 20 Pacific days are pulled again every 6 hours
   (`rolling: N order lines, …`); in between, `same: next pull after …`. Once `nightlysales` is switched on, also at the first hourly run after
   US midnight.
4. **Check:** compare one month of `sellora.orders` with old Sellora for both brands, e.g. in the SQL editor
   `select brand, day_pt, count(*), sum(units), sum(revenue) from sellora.orders where day_pt >= '2026-11-01' group by 1, 2 order by 1, 2;`
   against old Sellora's daily sales page for the same days.

**Catalog + stock straight from Amazon (`CATALOG_SOURCE=amazon`, `STOCK_SOURCE=amazon`, 12 Dec, the hybrid plan).** No
ERP_SYNC and no replrows bridge: Sellora builds each brand's catalog and stock set from Amazon itself (read-only, with the
brand's SP-API login), by InvSync.gs's rules (`backend/src/core/erp/catalog-amazon.ts`, `stock-amazon.ts`; every rule and
every difference in `backend/src/core/erp/README.md`, "Source amazon: catalog + stock"). It REPLACES the replrows bridge,
but only once its numbers match. Until then the droplet stays on `repl` (or `erp-sync`).
1. **The tables must already hold a copy** (the catalog's hand-typed values exist only there): run with
   `CATALOG_SOURCE=repl` and `STOCK_SOURCE=repl` (or `erp-sync`) and `sellora erp-copy` at least once. The amazon catalog
   refuses to build a brand that has no catalog rows yet.
2. **The ERP's stock settings:** ask Ravi for the ERP app's Settings (Air / Sea / AWD transit days, month cutoff day) and
   put them in `/opt/sellora/.env` as `AMAZON_STOCK_SETTINGS=air=15,sea=80,awd=7,cutoff=20` (those are the defaults when
   empty). Restart.
3. **Compare, writing nothing:** right after a fresh `sellora erp-copy` (so the tables are the repl / ERP copy of this
   hour), run
   ```
   sellora erp-copy --compare 5
   ```
   For each brand it builds the stock and the catalog from Amazon NOW (reads only; up to 30 minutes per brand while
   Amazon makes the two catalog reports) and prints, next to what `sellora.erp_stock` / `sellora.catalog` hold:
   `columns the same, same order` (must be), the SKU counts and the SKUs only on one side, six column totals, and for the
   5 best sellers every main column (`Total Stock`, `fulfillable`, `reserved`, `inbound_*`, `AWD *`, `Last 7/30/90 Days`,
   `Last 90 Days $`, `Air DoS`) and the catalog fields (`asin`, `fnsku`, `parent_asin`, `title`, `image_url`, `color`,
   `size`, `sub_category`, `listing_type`). Equal values print as `name=value`; a difference as `name: amazon X ≠ held Y`.
   Nothing is written, no state is kept. (`--compare 10` for 10 SKUs, at most 50.)
4. **Then old Sellora:** open old Sellora's Inventory page (the FabriCrush Inventory app) for the same 5 SKUs per brand
   and check `Total Stock`, `inbound_*`, `Last 30 Days`, `Last 90 Days $` and `Air DoS` against the `amazon` values.
5. **Expected small differences** (not a reason to wait): stock that moved between the two builds (the repl / ERP set is
   rebuilt every 3 hours: compare right after its build); `Today` / `Yesterday` / `Last 7 Days` when the orders tables
   differ; `Air DoS` / `Sea DoS` by a few days when the AWD or shipment dates differ by a day.
6. **Switch** only when, for **both** brands, on two compares on different days: the columns are the same, the SKU counts
   match (a few new / gone listings at most), the stock figures of the 5 SKUs are equal, and `Last 30 Days` /
   `Last 90 Days $` match old Sellora. Then in `/opt/sellora/.env`: `CATALOG_SOURCE=amazon`, `STOCK_SOURCE=amazon`;
   restart; `sellora erp-copy --full`; the details say `stock<B>: rows …` and `catalog<B>: rows …` for SP and CPC.
7. **Then every hour** (`TIMERS=1`) or by hand `sellora erp-copy`: the stock is built every 3 hours (0, 3 … 21 o'clock
   India time), the catalog once a day from 06:00; in between the details say `same: built … next …`. A catalog report
   Amazon is still making says `inProgress: … (goes on next hour)`. To go back: set the two names to `repl` again, restart.

**Reading a run** (`job_runs`, job `erpCopy`; the same details are printed by `sellora erp-copy`):

| You see | It means | Do |
|---|---|---|
| `ok`, parts with `same` | nothing moved in the ERP since the last copy | nothing |
| `kept_old` with `incomplete` | the ERP was in the middle of rewriting that set (a chunk missing, or a chunk newer than its index). Sellora kept its old copy | nothing: it is tried again next hour. The log line `this set is incomplete in the ERP` has the set and both times |
| a mail or log line "…has been incomplete for more than 12 hours" | the same set stayed incomplete hour after hour (told once per set) | ask the ERP team: their rebuild did not finish |
| `kept_old` with a part's `error` | the endpoint was down, answered `ok:false`, stayed busy (429) or sent a broken answer for that part. The other parts went on | next hour again; if it stays, send the ERP team the error text |
| failed: "the ERP endpoint refused the token … check ERP_SYNC_TOKEN" | 401: a wrong token, or the TEST token with the LIVE address (or the other way round) | fix the setting, restart |
| `notInErp` | a month Sellora has is no longer in the ERP's summary. Its rows are kept | nothing |

The token is never printed: not in the log, an error or `job_runs`. `ship` documents are not used by Sellora.

## The one-time data copy (switch day, after the freeze): `sellora copy-once`

It copies what no other tool copies: the change logs (`LIMG_LOG`, `LFIX_LOG`, the feed log), the kept "This week in
plain English" answers (`SAI_KEEP`), the house style (`lmAiStyle`, `lmAiStyleWork`), the "AI log" tab and this month's AI
spend (`AI_USAGE_<yyyyMM>`), and the reimbursement screens' Firestore data (`reimbData`, `reimbCases`). Not here: the
caches (`sellora mirror`), the timers' stored values (`sellora adsjobs state:copy …`), orders, catalog and stock (`erp-copy`).
**Read-only on old Sellora**: only the GET routes the page uses, Firestore reads, and files exported by hand. No Amazon
call, no Claude call. Code: `backend/src/core/jobs/copy-once.ts` (what each part reads and writes is listed at its top).

| Part | Comes from | Goes to |
|---|---|---|
| `limg`, `lfix`, `feed` | `?limg=history`, `?lfix=history`, `?lfeed=log` (the feed log's last 100 rows: all `lfeed:log` ever shows; older rows stay in the old "Sent" sheet) | `listing_changes` |
| `sai` | hand export `SAI_KEEP.json` | `ai_saved` (kind `sales_insight`) |
| `style` | `?ai=ask&task=style_get` | `cache_doc`, store `lm`, `lmAiStyle` (where `ai.ts` reads it) |
| `stylework` | hand export `lmAiStyleWork.csv` | `cache_doc`, store `lm`, `lmAiStyleWork` |
| `ailog` | hand export `ai-log.csv` | `ai_calls`, one row per sheet row |
| `usage` | `?ai=ask&task=status` (`monthUsd`) | `ai_calls`: ONE opening row = `monthUsd` less this month's rows of `ai-log.csv`, so the month adds up to Apps Script's figure exactly (never counted twice) |
| `reimbdata`, `reimbcases` | Firestore `reimbData` (each report's newest whole upload, put back together as the page does) and `reimbCases`, read with a signed-in person's token | `reimb_uploads`, `reimb_cases` (migration 0008) |

**Switch-day list** (in this order):
1. **The freeze is on**: nobody sends listing changes, uploads reimbursement reports, edits a case or asks the AI on old
   Sellora any more.
2. **No style learning may be running** (the house-style learning on the Listing Rules page, `aiLearnStyle` /
   `aiLearnStyleTick`). Check: `sellora copy-once --dry-run --only style` must NOT print `WARNING: a style learning is
   still running`. If it does, wait until it has finished (or stopped) — a half-done learning cannot be carried over.
3. **Migration 0008 has been run** (Vishesh, in the Supabase SQL editor).
4. **The hand exports — they need someone with Apps Script editor access, done on switch day after the freeze** (so they
   hold the last values). Nothing is run or changed in the editor or the sheet: only looked at and downloaded.
   - `SAI_KEEP.json`: Apps Script editor → Project Settings → Script properties → `SAI_KEEP` → copy its value exactly
     (it starts with `{`) into a file named `SAI_KEEP.json`. No property → no file (the part says it was not there).
   - `ai-log.csv`: open the spreadsheet "Sellora Listing Cache" (its id is the Script property `LM_CACHE_ID`), tab
     **AI log** → File → Download → Comma-separated values (.csv). Rename the file `ai-log.csv`.
   - `lmAiStyleWork.csv`: the same spreadsheet, tab **lmAiStyleWork** → File → Download → .csv, renamed
     `lmAiStyleWork.csv`. No tab → no file.
5. **Put the files on the droplet**: `sudo mkdir -p /opt/sellora/copy-in`, copy them there (e.g. `scp` to your home
   folder, then `sudo mv`), `sudo chmod 644 /opt/sellora/copy-in/*`. A missing file only skips its part.
6. **A token for Firestore** (reimbursement data): a person who can open the Reimbursement screens signs in to the page;
   `--id-token` asks for their token on the keyboard (as `sellora parity --id-token`; it stops working within an hour,
   never saved). Without it the two reimbursement parts are skipped and say `COPY_ID_TOKEN`.
7. **Count first**: `sellora copy-once --dry-run --id-token` — it reads everything and prints per part: found · would
   add · already there · kept (newer here). Nothing is written. If the AI log's dates cannot be told apart (d/M or M/d),
   it says so: add `--dates dmy` (India) or `--dates mdy`.
8. **Copy**: `sellora copy-once --id-token`. Exit 0 = done; a part that failed is named (the others still ran) — fix it
   and run again. **Running it again is safe**: rows already copied are never added twice; what is newer here is kept.
   `--only limg,lfix` runs only some parts.
9. **Check**: `?limg=history`, `?lfix=history` and `?lfeed=log` here answer what Apps Script answered;
   `?ai=ask&task=status` here shows the same `monthUsd`; `select key, part, parts from sellora.reimb_uploads` lists each
   report of each brand.
10. **Delete the hand exports** (they hold people's e-mails and AI answers): `sudo rm /opt/sellora/copy-in/*`.

The reimbursement data people kept only in their own browser (when the Firestore rule was not deployed: IndexedDB
`selloraReimb`, evidence files in `selloraReimbFiles`, localStorage `reimbCases`) cannot be reached from here: the page
connection after the freeze must read them, or offer to send them.

## Live vs Last Year: page_data closed to anonymous callers (switch day)
New Sellora's page reads Live vs Last Year through the backend (`?route=live:page`, 17 Dec 2026), never with the public
key. Old Sellora (ridhi-apps) and the public `live.html` still call `sellora.page_data()` straight from the browser, so the
anonymous right stays until they stop. **On switch day, after old Sellora has stopped:** Vishesh runs
`supabase/migrations/0021_page_data_private.sql` in the Supabase SQL editor. Check afterwards: Live vs Last Year still loads
on new Sellora, and a call with only the publishable key answers "permission denied".

## Health

- `GET /health` → `{ ok, service, version, uptimeSec, routesPorted, modules, database }`. No settings and no values.
- Frontend container: `GET /healthz` → `ok`.
- Jobs (once there are any): `select * from sellora.job_runs order by started_at desc limit 50;`
  `failed` = the job threw. `kept_old` = the source answered with nothing, so the last good copy was kept.
- **A job with a fixed hour that the server missed** (a deploy or a restart at that very moment: `jobRunsTrim`, `ent`, the three
  reimbursement jobs) runs later the same day, once, about 5 minutes after the server is back: its row says `via: late` under
  `details`. Two such jobs run one after the other. Not started again: a job that had already begun at its hour, also when it
  failed or a restart cut it off (run that one by hand). A job that never ran on the server waits for its hour.
- **`job_runs` is trimmed** (job `jobRunsTrim`, every day at 03:00 India time, only with `TIMERS=1`): rows older than
  `JOB_RUNS_KEEP_DAYS` days go (not set = 30; a whole number from 7 to 3650 — anything else is ignored, 30 is used and
  the log says so). **Never deleted: a row still `running`, and the newest row of each job** (so a job that runs once
  a year still shows its last run). By hand: `sellora job-runs trim --dry-run` (only counts), then
  `sellora job-runs trim`; `--days N` for one run (fewer than 7 is refused).
- **A `running` row older than those days is a run that crashed** (the server stopped in the middle). The trim never
  deletes it: it counts them and names each one's job and start in the log and in the command's answer (at most 20).
  Look at it, then close it by hand in the SQL editor if it is truly dead (Vishesh):
  `update sellora.job_runs set status = 'failed', finished_at = now(), error = 'crashed: closed by hand' where id = <id>;`
  — the next trim then treats it like any finished row.

## Mails when a job fails (`JOB_MAILS`, 24 Dec 2026)

Off until somebody switches it on. One switch for one kind of mail: with `JOB_MAILS=1` the server tells the people in `ALERT_TO` when a job went
wrong. Every other mail (the approval mails) stays off with `MAIL_OUT=0`.

| A mail comes when | Its subject |
|---|---|
| a job the server runs by itself fails | New Sellora: the job ent failed |
| it fails again at its next run | New Sellora: the job ent failed twice in a row |
| a run ends well but gave up on a part (ent, dec, windows, periods, budgets: a report Amazon did not make after 3 tries, as adproducts; changes: a brand whose change history could not be read; adids: a brand whose product ads could not be listed) | New Sellora: the job dec could not finish everything |
| the nightly, AmazonMatch, ListingMatch or the ERP copy gives up (as before) | New Sellora: job failed: AmazonMatch |
| Amazon answers "slow down" (429) more than 10 times in an hour | New Sellora: Amazon said "slow down" 11 times in an hour |

- **Never a flood:** each of these at most once in 6 hours for the same job, and 10 mails in one hour whatever happens. The rest is in the log.
  The counts are kept in the server's memory, so a deploy starts them again.
- **No mail comes** for: a run that was skipped because the same job was still running; a run by hand (it says it on the screen); a server that is
  down altogether.
- **What it says:** the job, the time in India and the error, without keys, addresses, order numbers or Amazon's raw answers. The whole text is in the
  server's log and in `sellora.job_runs`.
- **No job waits for a mail, and none fails by it**, however slow or dead the mail service is. A mail is given up on after 45 seconds; the log then says
  `job mail could not be sent` (or `jobAlert_ could not send`), and why.

**Switch it on, on the server** (after the deploy that holds this code):

1. **Which mail port is open?** DigitalOcean keeps 25, 465 and 587 closed on its servers unless its support opens them
   (docs.digitalocean.com/support/why-is-smtp-blocked), so look first:
   ```
   for p in smtp.gmail.com:587 smtp.gmail.com:465 smtp.mailgun.org:2525; do timeout 5 bash -c "</dev/tcp/${p%:*}/${p#*:}" 2>/dev/null && echo "$p open" || echo "$p closed"; done
   ```
   587 open: the company's own mail account can send (for Google: an app password, not the normal one). Only 2525 open: a mail service that takes 2525
   is needed (Mailgun and others have it). Every port but 465 must offer STARTTLS; without it nothing is sent.
2. `sudo nano /opt/sellora/.env` (values are typed there and nowhere else): `SMTP_HOST`, `SMTP_PORT` (empty = 587), `SMTP_USER`, `SMTP_PASS`,
   `MAIL_FROM` (an address that account may send from), `ALERT_TO` (who gets the mails, comma-separated) and `JOB_MAILS=1`.
   **A password with a `$` in it goes in single quotes:** `SMTP_PASS='...'`. Without them Docker takes what follows the `$` for a name and leaves it out.
3. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
4. `sudo docker exec sellora-backend printenv JOB_MAILS` must print `1`.
5. **A test that breaks nothing:** `sudo /opt/sellora/sellora job-runs mail-test`. A made-up job fails twice. It must print
   ```
   JOB_MAILS=1  MAIL_OUT=0  addresses: 1
   mail "the job mailTest failed": handed to the mail service
   mail "the job mailTest failed twice in a row": handed to the mail service
   ```
   and two mails arrive (look in Spam too). `NOT sent: …` says why; `Not set: …` names what is missing in `.env`.

**Off again:** `JOB_MAILS=0` in `.env`, then step 3.

## Something is wrong with a switched route

1. Switch it back: delete its line in `frontend/config/backend.js`, then build and deploy the page. Apps Script answers
   again at once.
2. Then look, on the droplet: the backend log (JSON lines; request lines carry query names, never values) and
   `sellora parity <route> …` (`sellora logs backend 500` shows the log).

## The server's logs (24 Dec 2026)

**Every deploy makes new containers, and Docker deletes a container's log together with the container.** So `deploy-sellora.sh` packs both logs into
`/opt/sellora/logs` right before it switches (and before it goes back from a version that did not come up). A deploy never waits long for it and never
fails because of it.

| Where | What is kept |
|---|---|
| the running containers (`sellora logs backend 200`) | backend: 10 files of 20 MB, page: 5 of 10 MB, the finished ones packed |
| `/opt/sellora/logs`, one file a container: `sellora-backend-<made, UTC>-<id>.log.gz` | 14 days, at most 300 MB (the oldest go first); nothing new is kept while the disk has less than 2 GB free (`deploy.log` says so) |

Root only, because a log names people's addresses on the web. Look in it, with sudo on the server:

```
sudo ls -lh /opt/sellora/logs
sudo sh -c 'zgrep -h "job failed" /opt/sellora/logs/sellora-backend-*.gz; docker logs --timestamps sellora-backend 2>&1 | grep "job failed"' | cut -c1-300
```

The second line shows every failed job of the last two weeks: each line starts with its time (UTC). Put another word in both places of `job failed` to look
for something else.

**To put a change of these two files on the server** (a deploy does not copy them): from a PC with `main` checked out,
`scp infra/server/docker-compose.yml infra/server/deploy-sellora.sh <user>@<droplet>:/tmp/`, then on the server:

```
df -h /opt/sellora; free -m
sudo cp /opt/sellora/docker-compose.yml /opt/sellora/docker-compose.yml.before
sudo cp /opt/sellora/deploy-sellora.sh /opt/sellora/deploy-sellora.sh.before
diff /opt/sellora/docker-compose.yml /tmp/docker-compose.yml
sudo install -m 644 -o root -g root /tmp/docker-compose.yml /opt/sellora/docker-compose.yml
sudo install -m 755 -o root -g root /tmp/deploy-sellora.sh /opt/sellora/deploy-sellora.sh
sudo sed -i 's/\r$//' /opt/sellora/docker-compose.yml /opt/sellora/deploy-sellora.sh
sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"
sudo ls -lh /opt/sellora/logs
```

`df` must show at least 3 GB under "Avail". `diff` shows what will change: if it shows anything besides the known changes of the file, stop and ask. The
deploy ends with `deployed …`, and the last line lists two files. To go back: put the two `.before` files in place and run the deploy line again.

**The `sellora` command** is copied in the same way, on its own, and needs no deploy: `scp infra/server/sellora <user>@<droplet>:/tmp/`, then

```
sudo cp /opt/sellora/sellora /opt/sellora/sellora.before
sudo install -m 755 -o root -g root /tmp/sellora /opt/sellora/sellora
sudo sed -i 's/\r$//' /opt/sellora/sellora
sudo /opt/sellora/sellora health
```

## Secrets — names only (values never in git, chat or logs)

**On the droplet only**, in `/opt/sellora/.env` (mode 600, root only), typed on the server (infra/server/README.md, step 8). No PC has these values. The names are
in `.env.example`:
`API_KEY`, `WRITE_KEY`, `FIREBASE_WEB_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, and later `SP_CLIENT_ID`,
`SP_CLIENT_SECRET`, `SP_REFRESH_TOKEN`, `CPC_CLIENT_ID`, `CPC_CLIENT_SECRET`, `CPC_REFRESH_TOKEN`, `SP_ADS_CLIENT_ID`,
`SP_ADS_CLIENT_SECRET`, `SP_ADS_REFRESH_TOKEN`, `CPC_ADS_CLIENT_ID`, `CPC_ADS_CLIENT_SECRET`, `CPC_ADS_REFRESH_TOKEN`,
and `ERP_SYNC_URL`, `ERP_SYNC_TOKEN` (the ERP team's endpoint and Sellora's token for it, for the orders, catalog and
stock reads: "The ERP copy" above; the token comes from Umesh / Ravi by hand, not from Script Properties). **Sellora
holds no login to the ERP's database**, on any server.
Copy the values from Apps Script's Script Properties, where the names are the same.

**In GitHub**, Settings → Environments:

| Environment | Secrets | Also |
|---|---|---|
| `sellora-test` | `SELLORA_DEPLOY_HOST`, `SELLORA_DEPLOY_SSH_KEY`, `SELLORA_DEPLOY_KNOWN_HOSTS` | the same three values in both: one droplet, one `deploy-sellora` key (Ravi made it on his own PC; the private half went only into these secrets) |
| `sellora-live` | `SELLORA_DEPLOY_HOST`, `SELLORA_DEPLOY_SSH_KEY`, `SELLORA_DEPLOY_KNOWN_HOSTS` | **Required reviewers** (the manual approval) |

Until they exist, the deploy workflows build the images and say "nothing was deployed".

Both deploy workflows do their SSH through `.github/scripts/sellora-ssh.sh`. Its first step, "Deploy secrets are
readable", checks the three secrets in seconds, before anything is pushed. It prints the key's fingerprint, which must
match the key in `~deploy-sellora/.ssh/authorized_keys` on the droplet. **How to save `SELLORA_DEPLOY_SSH_KEY`:**
- Safest: save it as ONE base64 line, which nothing can mangle. Make it on the PC that holds the key with
  `base64 -w0 <the private key file>` in Git Bash, and paste that line.
- A pasted key also works. The script undoes Windows line ends, a BOM, literal `\n` and line breaks turned into spaces.
- It must be the private half, without a passphrase, in OpenSSH format, never the `.pub` half. If it is a PuTTY `.ppk`
  file, convert it in PuTTYgen with Conversions → Export OpenSSH key.

**How to make `SELLORA_DEPLOY_KNOWN_HOSTS`:** `ssh-keyscan -t ed25519 <the exact address in SELLORA_DEPLOY_HOST>`.

## The droplet: the shared Ridhi droplet (batch 0, Vansh)

**No new droplet and no Caddy** (the team's decision, 9 Dec 2026). Sellora runs on the shared Ridhi droplet
(`143.244.134.189`, 4 GB) in `/opt/sellora`, added exactly the way Flowmerce and Creator Setu were: two containers
(`sellora-backend`, `sellora-frontend`) with no published port, on the shared `edge` network, behind the shared front
door (nginx in `/opt/edge`). Sellora lives **under the ERP's own address**: the page at
`https://erp.ridhiblockprint.info/sellora/`, the backend at `https://erp.ridhiblockprint.info/sellora/backend/` (`…/health`,
`…/exec?…`). The front door needs request bodies up to **16 MB** (`limg:upload`: a 10 MB picture is ≈ 13.4 MB of base64; the
backend's own limit is 16 MB), `…/events` never buffered, and no query values in the access log.

Everything — the files, who does what and in which order, going back — is in **`infra/server/README.md`** (the setup
guide). In short: `deploy-sellora.sh <test-|live-commit>` pulls both images from ghcr.io, starts them, waits until both
are healthy and goes back to the last good tag if not; the `deploy-sellora` login's key can run only that script; the
three switches are forced in `infra/server/docker-compose.yml` (`AMAZON_WRITES` and `MAIL_OUT` to 0, `TIMERS` to 1).
Nothing of Sellora's ever installs software, touches the firewall or certificates, reboots, or touches another
project's folder.

## Database

Vishesh runs every migration in the Supabase SQL editor, in number order (each is safe to run twice). 0007 (batch 10)
makes the test picture bucket `listing-images-test`.

**0021 waits for switch day** ("Live vs Last Year" above). A later number does not need it: run 0022 and 0023 without it.

**A login that can only read** (0023, `sellora_reader`): for looking things up and checking figures by hand. It changes
nothing. It reads every table of the schema `sellora`, so also the team's email addresses (who may save, who changed or
asked what). When the file has run, it shows a small table: what the login can read and change, next to what it should say.
Use the login only when every line says what it should. How to sign in and how to take it out again are in the file.

Only Vishesh sets its password, and the password never goes into a file, a message or the SQL editor: the database keeps the
text of what was typed there. Supabase gets a hash instead, as psql's `\password` does it. On a Windows PC without psql,
paste this into PowerShell. It makes a password, shows it once, and puts the line for the SQL editor on the clipboard:

```powershell
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$raw = New-Object byte[] 24; $rng.GetBytes($raw)
$salt = New-Object byte[] 16; $rng.GetBytes($salt)
$pass = [BitConverter]::ToString($raw).Replace('-', '').ToLower()
$utf8 = [Text.Encoding]::UTF8
$key = New-Object Security.Cryptography.Rfc2898DeriveBytes($utf8.GetBytes($pass), $salt, 4096, [Security.Cryptography.HashAlgorithmName]::SHA256)
$mac = New-Object Security.Cryptography.HMACSHA256
$mac.Key = $key.GetBytes(32)
$stored = [Convert]::ToBase64String([Security.Cryptography.SHA256]::Create().ComputeHash($mac.ComputeHash($utf8.GetBytes('Client Key'))))
$server = [Convert]::ToBase64String($mac.ComputeHash($utf8.GetBytes('Server Key')))
$hash = 'SCRAM-SHA-256$4096:' + [Convert]::ToBase64String($salt) + '$' + $stored + ':' + $server
Set-Clipboard "alter role sellora_reader password '$hash';"
"Password: $pass"
```

Save the password in a password manager, paste the clipboard into a new query of the SQL editor and run it, then close the
PowerShell window. The same steps change the password later.

Run `supabase/migrations/0001_foundation.sql` in the Supabase SQL editor. It can be run again safely, and it does not
touch Sellora-Backend's tables. Backups use Supabase's own, plus the nightly Drive backup that runs today.
