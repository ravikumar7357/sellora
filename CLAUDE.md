# Sellora — rules for every Claude working in this repo

This repo is the NEW Sellora: today's page (a copy of ridhi-apps/Pricing-App) + a NEW backend in Node.js (TypeScript),
data in Sellora's own Supabase, hosted on DigitalOcean. Old Sellora (ridhi-apps + Apps Script) keeps running unchanged
until the team switches. Two people write code on it, in parallel on two PCs: **Vansh** and **Vishesh** (who also owns
Supabase).
Explain things to them in simple English; they often ask "what does this do?".

Read first: `README.md`, `docs/port-map.md` (every route, timer, data store and the 15 batches), `docs/ownership.md`,
`docs/runbook.md`, `docs/live-updates.md`, and `docs/providers.md` once it exists.

## Who does what (from 8 Dec 2026: two people write code again, in parallel)
| Vansh | Vishesh |
|---|---|
| `core/` (he owns it), the timers, `infra/`, `.github/workflows/` | Batches **4 → 6 → 8 → 14 → 13 → 11 → 12** (inventory, ads, reimbursement, sales timers, listing timers), in that order; 11 and 12 moved from Vansh (agreed 9 Dec). **Batch 12 is split (agreed 10 Dec): Vishesh does 12-0 and `lmTick`** (12a; `backend/src/modules/listing/timers/lm*.ts`) |
| Batch **0** (server + deploy: the shared Ridhi droplet, `/opt/sellora`, behind the shared nginx front door, no Caddy; `infra/server/`, automatic test deploys) | Runs **every** migration (both people's) in the Supabase SQL editor |
| Then batches **5 → 9 → 10**, in that order (11 and 12 moved to Vishesh, 9 Dec). **Of batch 12 (split, 10 Dec): 12b `apmTick`, 12c `kwsTick` + `kwsKick` + the `kwscout` routes, 12d `aiLearnStyleTick`** (`backend/src/modules/listing/timers/apm.ts`, `kws.ts`, `style.ts`) | Keeps the tables, the project's settings and the backups |
| Then the one-time data copy, the page connection + Supabase sign-in (after the freeze), go-live | If his batch needs a change in `core/`, he describes it in his plan and **Vansh decides** |

Each person's Claude writes the migrations for its own batch (rule 9). Done: the foundation (Step B), 7a, 7b, 7c, 2, 3,
4, 5, 6, 8, 9, 10, 11, 13, 14, live updates, providers, catch-up 1, the one-time data copy tool, the job_runs trim.

Before starting a batch, check `git log` and `docs/ownership.md`: never redo a route already marked SHADOW.

## Rules for every task
1. **Git:** `git pull` before starting. At the end: run every check, then `git pull --rebase`, then `git push origin main`.
   Small batches, pushed often. On a clash in a shared file (`docs/ownership.md`, `docs/port-map.md`, `tools/parity.ts`,
   `backend/src/modules/index.ts`, `backend/src/core/amazon/writes.ts`), keep BOTH people's lines.
2. **Never edit ridhi-apps.** Never touch the live Apps Script: no `clasp push`, ever; `backend/apps-script/` is a
   read-only copy. **New Sellora owns its page (decided 16 Dec 2026):** `frontend/src`, `frontend/public` and
   `frontend/tests` ARE edited here, on a branch, as a PR into `main`. The sync from ridhi-apps is switched off (a plain
   run refuses); a fix made later in ridhi-apps is copied over by hand. If both agree to run it (`--copy`), it never
   overwrites or deletes a file changed or made here (`frontend/SYNCED-FILES.json`; a file changed on both sides stops
   it for a merge by hand: `frontend/README.md`). The old `--overwrite-page` (it wiped the page edits) is gone.
3. **No key values anywhere**: not in files in git, not in logs, not in chat. **There is NO `.env` on our PCs**: every
   setting and key lives only in the droplet's environment on DigitalOcean. Never ask anyone to fill a `.env`.
   `.env.example` is the list of NAMES: add NEW names there with no value. A missing key → list its NAME, skip that
   part, go on.
4. **The three switches stay 0** on PCs: `AMAZON_WRITES`, `MAIL_OUT`, `TIMERS`. On the test server `AMAZON_WRITES` and
   `MAIL_OUT` stay 0 and `TIMERS=1` (agreed 19 Dec 2026, "listing from Amazon", `docs/fill-listing.md`): the mirror, the trim, `erpCopy` and only the timers
   whose caches are ALL in `MIRROR_SKIP` run there. `MIRROR_SKIP` names the six listing caches and, step by step as each
   sales timer is split out (Vishesh, from 21 Dec 2026, `docs/fill-listing.md` "Sales from Amazon"), its sales caches:
   `matchBiz`; then `daily`, `weekly`, `dailyAsin`, `sessions`, `v2_weekly`, `v2_dailyAsin`; then `recent`, `monthWip`,
   `monthAsin`, `amzPage`, `amzWip`. PPC / ads caches stay copied by the mirror, except three ads timers that write
   only PPC caches (Vishesh, from 21 Dec 2026, `docs/fill-listing.md` "PPC from Amazon"): one timer at a time, each only
   after its side copy matched Apps Script's (`sellora parity --side batch-13d-ent` / `batch-13c-ads` / `batch-13d-dec`),
   `MIRROR_SKIP` may also name `adEntities` (ent); then `matchAds` (match); then `stSettled`, `stRecent`, `tgtSettled`,
   `tgtRecent`, `plcSettled`, `plcRecent` (dec). The other ads caches (the ads parts of the nightly, v2 and live) stay
   mirrored. It may also name `stD14`, `stD60`, `tgtD14`, `tgtD60`, `plcD14`, `plcD60` (the timer `windows`: 14 and 60 days on
   the Advertising pages; Vishesh, from 22 Dec 2026, `docs/fill-listing.md`), on any day: Apps Script never wrote them, so
   there is no side copy to match first. The same goes for `stLastWeek`, `tgtLastWeek`, `plcLastWeek`, `stMonth`, `tgtMonth`,
   `plcMonth` (the timer `periods`: last week and this month on the same pages; Vishesh, from 29 Dec 2026), for `adBudgets` (the timer `budgets`: each campaign's daily budget and
   spend, saved every night; Vishesh, from 23 Dec 2026), for `adChanges` (the timer `changes`: Amazon's own record of ad changes, read every
   night for PPC History; Vishesh, from 26 Dec 2026), for `adIds` (the timer `adids`: Amazon's Ad ID of every product ad, read once a day;
   Vishesh, from 26 Dec 2026), for `agD7`, `agD14` and `agD60`, the three together (the timer `adproducts`: which product an ad was for in the last 7, 14 and 60 days, for
   Campaigns' Parents tab; Vishesh, from 30 Dec 2026), and for `adTodayList` and `adReadyWords`, the two together (the timer `today`: Today's
   list and the Campaign builder's ready words; no Amazon call; Vishesh, from 24 Dec 2026), and for `weekSaved` (the timer `weeksave`:
   last night's figures saved into the weekly store before anybody opens a page; no Amazon call; Vishesh, from 25 Dec 2026),
   and for `figuresCheck` (the timer `figures`: Sellora's figures against Amazon's once a day, and a look at the live feed every 10 minutes; no Amazon call; Vishesh, from 2 Jan 2027), and for `adsAsinMonth` (the timer `admonths`: every finished month's ad figures per product, added up from `adsAsinDay` once a day and kept for Dashboard › Overview; no Amazon call; Vishesh, from 2 Jan 2027). Every call that changes Amazon must be refused unless `AMAZON_WRITES=1`; a call that only reads is added to
   the read-only list in `core/amazon/writes.ts` with a test.
5. **Translate, don't redesign.** Each route keeps the old request parameters, calculations, JSON answer (field names,
   order, types) and error texts. Odd old behaviour is kept and listed in the module's `README.md`, never "fixed".
6. **Modules never talk to the database directly**: they go through the stores in `core/` (once Providers lands, a lint
   rule checks this).
7. **Tests use stand-ins only** (no real Amazon, Supabase, Claude or mail). For each route: normal, empty, error,
   missing parameter, both brands (Ridhi and CPC); reports also "in progress" and FATAL.
8. **Parity, ready for the end:** add each route to `tools/parity.ts` with 2 example requests (values from `PARITY_*`
   names in the droplet's environment; parity itself runs on the droplet). Mark ported routes **SHADOW** in `docs/ownership.md` and `docs/port-map.md`.
9. **Migrations:** each person's Claude writes the migrations for its own batch; Vishesh runs them all in the Supabase
   SQL editor. Numbers: **Vansh's next is 0011 (0007–0010 are used), then 0012, …; Vishesh's batches use 0020, 0021, …**. `git pull` first
   and take the next free number in your own range. Service_role only, RLS on, safe to run twice. Never run SQL on
   Supabase yourself: name the file in the report for Vishesh to run.
10. **No new npm packages** unless truly needed (the office network may block npm): list them instead.
11. **No hidden background servers.** A server you start for a check runs in the foreground and is stopped after.
12. **Timers move in one go** at switch time (off in Apps Script, on here, the same day), never both at once. Three
    exceptions, all on the test server only (reads only, same Amazon keys as Apps Script, `docs/fill-listing.md`):
    - 19 Dec 2026: the listing timers lm, apm and kws already run there while the cache mirror keeps copying every other
      cache.
    - 21 Dec 2026 (Vishesh, "Sales from Amazon"): the sales parts of match, nightly, v2 and live (the split-out timers
      `matchbiz`, `nightlysales` (the sales parts of nightly and v2), `liveSales`) run there once their names are in `MIRROR_SKIP`, while Apps
      Script's own timers keep running. Their ads parts (except match's, below), and the holds
      `NIGHTLY_ERP_BUILDS_SHOPSKU` and `LIVE_PAGE_READS_SELLORA`, still move at switch time.
    - 21 Dec 2026 (Vishesh, "PPC from Amazon"): the ads timers `ent`, `match` (since the split it builds only `matchAds`)
      and `dec` run there, one timer a day in that order, once their caches are in `MIRROR_SKIP` (rule 4), while Apps
      Script's `entTick`, `matchTick` and `decStart` / `decTick` keep running. The nightly, v2 and live ads parts still
      move at switch time. The ads timers `windows` (22 Dec 2026), `periods` (29 Dec 2026), `budgets` (23 Dec 2026), `changes` and `adids` (both 26 Dec 2026), `adproducts` (30 Dec 2026), `today` (24 Dec 2026), `weeksave` (25 Dec 2026), `figures` and `admonths` (both 2 Jan 2027), the last four without an Amazon call, have no Apps Script twin, so they are never "both at once".
      `weeksave` is the one exception to "reads only": it saves Sellora's weekly store (`audit/weekly`, `weeklyrows`) in the ERP's database, and is switched on only after the ERP side's okay.
13. **On a PC: build and test only, with stand-ins** (`npm run check`, `npm run build --prefix backend`). **Real runs
    happen on the droplet**: `npm run mirror`, `tools/parity.ts`, `/health` with real settings (`docs/runbook.md`).

## Parallel rules (two people pushing to main at the same time)
14. **After every `git pull --rebase`, run ALL checks again before pushing.** Fix any count or list the other person's
    batch changed (e.g. the router test's number of ported routes, the parity groups in `tools/parity.ts`), keeping
    both people's entries. Push only when everything passes on the rebased code.
15. **Migration numbers are split** (rule 9): Vansh's next is 0011 (0007–0010 are used), then 0012, …; Vishesh 0020, 0021, …. Never take a number from the
    other person's range.
16. **Each person keeps their own test helper files** (stand-ins such as `backend/test/*-standin.ts`). Make a new file
    for your batch rather than changing one the other person uses. If you must change a shared stand-in, say so in
    the report.
17. **Automatic deploys** (from the server batch on) run only after GitHub's checks have passed on that commit.

## Every report ends with, in simple English
What was built (one line each) · test results (lint, typecheck, tests, build) · odd behaviour kept · Amazon calls added
to the read-only list · new setting names (added to `.env.example`) · migrations to run · packages to install later ·
shared stand-ins changed (if any) · the commit id.
