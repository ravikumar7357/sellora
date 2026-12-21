# Listing from Amazon (19 Dec 2026)

**What it is.** On the test server (the shared droplet) new Sellora builds its **Listing** caches itself, from Amazon
(our keys, reads only). Every other cache (PPC / ads, sales, the ads tabs) is still **copied from old Sellora by the cache
mirror**, every 15 minutes, as before. Old Sellora (Apps Script) keeps running unchanged until switch day.

Sales follows the same way, one timer at a time: see "Sales from Amazon, step by step" below. So do three PPC timers
(ent, match, dec), one a day: see "PPC from Amazon, one timer at a time" below.

## How it works (no new switch in code)

The existing rule (`core/jobs/live.ts`): a timer runs on its own only when **every** cache it writes is in `MIRROR_SKIP`,
and the mirror leaves every name in `MIRROR_SKIP` alone. So the server sets:

- `TIMERS=1`: forced in `infra/server/docker-compose.yml` (a reviewed change). `AMAZON_WRITES=0` and `MAIL_OUT=0` stay forced.
- in `/opt/sellora/.env`, the six listing caches (the list is in `backend/src/modules/listing/timers/from-amazon.ts`):

```
MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout
```

What then runs on its own:

| Job | What | How often | Amazon |
|---|---|---|---|
| cacheMirror | copies every cache from old Sellora **except** the six above (with `lmMeta` skipped, also the `lmListings_*` / `lmCatalog_*` tabs it names) | every 15 min | none (reads Apps Script) |
| jobRunsTrim | trims `sellora.job_runs` | daily 03:00 | none |
| erpCopy | orders, catalog, stock into Sellora's tables (`ORDERS_SOURCE` / `CATALOG_SOURCE` / `STOCK_SOURCE` = `amazon`) | every hour | reads only |
| lm | listings + catalog + A+ read → `lmMeta`, `lmListings_*`, `lmCatalog_*`, `lmAplus_SP/CPC` | every 5–10 min | reads only (SP-API reports, catalog) |
| apm | A+ modules → `lmAplus_Mods_SP/CPC` | every 15 min (from 14:00) | reads only |
| kws | keyword scout → `kwScout` | hourly check, a run every 7 days | reads only (catalog search) |

What stays off (not planned, so no Amazon call): **nightly, v2, match, ent, dec, live** (their caches are not in
`MIRROR_SKIP`; the sales and PPC steps below turn some on, one at a time), **style** (Claude, costs money; left out on purpose), and the three **reimbursement** jobs (`reimbPaid`,
`reimbLedger`, `reimbInbound`: since this change each one names the cache it writes, so it waits until that name is in
`MIRROR_SKIP`; Apps Script builds none of them, so the mirror never copies them anyway; `sellora reimb` by hand still works).

**Works with PR #35** (the mirror every 15 minutes with `TIMERS_ONLY`): with `TIMERS=1` every planned job runs, the mirror
included, so `TIMERS_ONLY` has no effect here; #35's "an unchanged cache is not written again" works the same for the names
the mirror still copies.

## The droplet commands (once, after `devA` is merged into `main`)

Order matters: **the new image first**, then the new compose file. An old image with `TIMERS=1` would start the
reimbursement jobs (they did not name their caches before this change).

1. **Merge, then wait for the test deploy.** GitHub's checks pass → "Sellora — deploy TEST" puts `test-<commit>` on the
   droplet by itself (still with the old compose file: `TIMERS=0`, nothing new runs). Check:
   `sudo /opt/sellora/sellora health` → `version` shows the new commit.
2. **The two changed server files** (someone with sudo; from the repository's `main`, Unix line endings). From a PC with
   a checkout of `main`: `scp infra/server/docker-compose.yml infra/server/sellora <user>@<droplet>:/tmp/`, then on the
   droplet:
   ```
   sudo install -m 644 -o root -g root /tmp/docker-compose.yml /opt/sellora/docker-compose.yml
   sudo install -m 755 -o root -g root /tmp/sellora /opt/sellora/sellora
   sudo sed -i 's/\r$//' /opt/sellora/docker-compose.yml /opt/sellora/sellora
   rm /tmp/docker-compose.yml /tmp/sellora
   ```
3. **The setting**: `sudo nano /opt/sellora/.env`, one line (replace an empty `MIRROR_SKIP=` line if there is one):
   ```
   MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout
   ```
   Nothing else changes in `.env` (`ORDERS_SOURCE`, `CATALOG_SOURCE`, `STOCK_SOURCE` are already `amazon`; `TIMERS` in
   `.env` does nothing, the compose file wins).
4. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`

## How to check it worked

- `sudo /opt/sellora/sellora health`:
  - `switches    AMAZON_WRITES=0  MAIL_OUT=0  TIMERS=1`
  - `from Amazon lmMeta, lmAplus_SP, lmAplus_CPC, lmAplus_Mods_SP, lmAplus_Mods_CPC, kwScout (the mirror skips these; …)`
  - **no** `WARNING` line (a warning names a `MIRROR_SKIP` entry outside the listing caches: take it out).
- `sudo /opt/sellora/sellora adsjobs status`: `lm: LIVE`, `apm: LIVE`, `kws: LIVE`; nightly, v2, match, ent, dec, live,
  style: `WAITING … not in MIRROR_SKIP: …`. Under each, the `real` line shows the timer's progress (lm: listings n/m,
  catalog n/m).
- `sudo /opt/sellora/sellora logs backend 400 | grep -E "job planned|job is LIVE|job is WAITING"`: planned = `cacheMirror`,
  `erpCopy`, `jobRunsTrim`, `lm`, `apm`, `kws` only; `reimbPaid` / `reimbLedger` / `reimbInbound` are WAITING. (If
  `erpCopy` or `cacheMirror` is missing, `sellora health`'s `not set` lines name the settings it needs.)
- After about an hour, in Supabase (Vishesh): `sellora.cache_doc` row `lmMeta` has `job = lm` (not `cacheMirror`), and
  `sellora.job_runs` has `lm` runs that finished `ok`; `cacheMirror` runs list the six names under `skipped`.

## Kill switch and watching old Sellora

Both backends use the **same Amazon keys** until switch day, so they share Amazon's limits. For the first 2 days, twice a
day: `sudo /opt/sellora/sellora logs backend 400 | grep -iE "429|quota|throttl"` and ask the team whether old Sellora's
Listing screens still update. On a limit error or a listing screen in old Sellora that stopped updating:

1. `sudo nano /opt/sellora/.env` → delete the `MIRROR_SKIP=…` line (or leave it empty);
2. `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.

lm, apm and kws stop (WAITING again); the mirror copies the listing caches from old Sellora again at its next pass; the
mirror, the trim and erpCopy keep running. Tell Vansh and Vishesh. Putting the line back turns listing on again (lm goes
on from its stored state).

## Sales from Amazon, step by step (from 21 Dec 2026, Vishesh)

The timers that build the sales caches also write PPC caches, so their sales part cannot go live on its own. Each one is
split first (Vishesh's ads code): a new **sales timer** writes only the sales caches and goes live once they are in
`MIRROR_SKIP`; the old timer keeps the PPC caches and stays WAITING, so the mirror keeps copying those from old Sellora.
Until a timer is split, nothing changes for it. CLAUDE.md rules 4 and 12 allow this.

| Timer today | New sales timer | Sales caches (into `MIRROR_SKIP` at its switch) | PPC caches that stay mirrored | Code |
|---|---|---|---|---|
| match | `matchbiz` | matchBiz | matchAds | `modules/ads/timers/match.ts` |
| nightly | `nightlySales` | daily, weekly, dailyAsin, sessions | ads, adsAsin, adsAsinDay, srchTerm, targeting, adGroup, placement | `modules/ads/timers/nightly.ts` |
| v2 | `v2sales` | v2_weekly, v2_dailyAsin | v2_adsAsin, v2_adsAsinDay | `modules/ads/timers/v2.ts` |
| live | `liveSales` | recent, monthWip, monthAsin, amzPage, amzWip | adsDay, plus the Live vs Last Year snapshot and the months copy | `modules/sales/timers/job.ts` (registered in `modules/ads/timers/jobs.ts`) |

**Order:** 1. matchBiz. 2. the nightly, then v2 a day later (v2 follows the nightly's pass and checks against its
`weekly`). 3. live.

**Switch 1, matchBiz (split done: `match` = matchAds, `matchbiz` = matchBiz).** The line for `/opt/sellora/.env` (the
code keeps it in `backend/src/modules/ads/timers/sales-from-amazon.ts`, and a test checks this page names it):

```
MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout,matchBiz
```

- Before it, a check by hand (side copy only), once Apps Script's match pass of the day is over (its `matchBiz` written
  today after 14:00 and quiet for 30 minutes; the command checks and refuses otherwise):
  `sudo /opt/sellora/sellora adsjobs matchbiz --until-done`, then `sudo /opt/sellora/sellora parity --side batch-13c-biz`.
- After it, `adsjobs status` shows `matchbiz: LIVE` and `match: WAITING · not in MIRROR_SKIP: matchAds`. Each day after
  14:00 `matchbiz` asks for 2 Business Reports (62 days, Ridhi and CPC), next to Apps Script's own pass. `MATCH_STATE` is
  not used by it: its state is `MATCH_BIZ_STATE`.
- **First-fill hold (new):** a scheduled `matchbiz` pass never asks for two years of reports. If Sellora's `matchBiz` does
  not reach back far enough (the mirror never copied it), the pass reads only the 62 days and `adsjobs status` says
  `first fill HELD for SP|biz, CPC|biz`. Then either let the mirror copy it again (take `matchBiz` out of the line for
  one mirror pass), or, after checking the 429 count, `sudo /opt/sellora/sellora adsjobs matchbiz --allow-first-fill`
  (8 reports, 3 asks a tick, once).

**Each switch, on the droplet:**

1. `sudo nano /opt/sellora/.env`: add that step's names to the end of the `MIRROR_SKIP=` line, keeping the six listing
   names.
2. Restart with the same image: `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
3. `sudo /opt/sellora/sellora adsjobs status`: the new sales timer is `LIVE`, the old timer stays `WAITING`.
4. For 2–3 days: twice a day the 429 check (above, "Kill switch and watching old Sellora"), and parity against old
   Sellora's copy of the same day.

Before switch 2, copy `sessHave` from Apps Script's nightly state into the sales timer's state, or about 50 weeks of
sessions reports are asked again. Before switch 3, run `liveSales` with `--reset`: the mirrored `monthWip` carries Apps
Script's row number.

**The holds stay with the old timers** and matter only on switch day: `NIGHTLY_ERP_BUILDS_SHOPSKU` (the ERP's shopSku)
on the ads `nightly`, `LIVE_PAGE_READS_SELLORA` (live.html's published sheet) on `live`.

**Kill switch for sales:** take the sales names out of `MIRROR_SKIP` (keep the six listing names) and restart as in
step 2. The sales timers go back to WAITING and the mirror copies those caches again at its next pass. `liveSales` needs
`--reset` when it is turned on again.

Until the health check learns the sales names, `sellora health` prints a `WARNING` for them. It only prints; nothing is
blocked.

## PPC from Amazon, one timer at a time (from 21 Dec 2026, Vishesh)

Three ads timers write **only PPC caches**, and no sales timer shares them, so each can go live on its own, next to Apps
Script's own timer (reads only at Amazon, the same keys; CLAUDE.md rules 4 and 12). Nothing changes in code or in the
compose file: a step is one line in `/opt/sellora/.env`. The code keeps the steps in
`backend/src/modules/ads/timers/ppc-from-amazon.ts`, and a test checks that this page names each line.

| Step | Timer (Apps Script twin) | Caches into `MIRROR_SKIP` | When it runs here | Side run by hand (side copies only) | Parity |
|---|---|---|---|---|---|
| 1 | `ent` (`entTick`) | adEntities | 07:00 and 19:00 India time | `sudo /opt/sellora/sellora adsjobs ent`, once Apps Script's read of the slot is done (its `adEntities` written at or after 07:00 / 19:00) | `--side batch-13d-ent` |
| 2 | `match` (`matchTick`, its Ads part) | matchAds | a pass a day, after 14:00 | `sudo /opt/sellora/sellora adsjobs match --until-done`, from about 14:30 (Apps Script's `matchAds` written today after 14:00 and quiet for 30 minutes) | `--side batch-13c-ads` |
| 3 | `dec` (`decStart` + `decTick`) | stSettled, stRecent, tgtSettled, tgtRecent, plcSettled, plcRecent | a pass a day, from 15:00 | `sudo /opt/sellora/sellora adsjobs dec --until-done`, from about 15:30 (Apps Script's six caches written today after 15:00 and quiet for 30 minutes) | `--side batch-13d-dec` |

**What stays mirrored** (copied from old Sellora every 15 minutes, as now): the nightly's ads caches (`ads`, `adsAsin`,
`adsAsinDay`, `srchTerm`, `targeting`, `adGroup`, `placement`), v2's (`v2_adsAsin`, `v2_adsAsinDay`) and the live job's
(`adsDay`, the Live vs Last Year snapshot, the months copy). Those timers also write sales caches, so they wait for their
sales split ("Sales from Amazon" above) and their ads parts move at switch time.

**Before step 1, once:** `sudo /opt/sellora/sellora adsjobs status`. ent, match and dec must **not** say `left out` (that
line names the missing settings: both brands' SP-API and Ads logins, and the database). Each one says
`WAITING · not in MIRROR_SKIP: …`.

**Each step, on the droplet (one step a day, ent first):**

1. **Side run** from the table, at its time. It writes `side_` copies only, and refuses when Apps Script's own pass is not
   done yet, or another side run is going. A match side run is also refused when it would be a first fill (Sellora's
   mirrored `matchAds` must reach back at least 50 days; if not, run `sudo /opt/sellora/sellora mirror` first).
2. **Parity:** `sudo /opt/sellora/sellora parity --side <group>`. Exit 0 = the same. On differences: stop, leave the step
   off, and send the output to Vishesh.
3. **Only if parity matched**, best the next morning (before 14:00 for match, before 15:00 for dec, so the first live
   pass is a normal one): `sudo nano /opt/sellora/.env` and add the step's names to the end of the `MIRROR_SKIP=` line,
   keeping every name already there.
4. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
5. `sudo /opt/sellora/sellora adsjobs status`: the step's timer is `LIVE`; nightly, v2 and live stay `WAITING`.
6. **For 2–3 days**, twice a day: the 429 check ("Kill switch and watching old Sellora" above), and a look at the pages
   that read the step's caches (ent: Campaigns, and the bids in Search Term Analysis and Inventory Guard; match: the
   Overview's and Product Performance's ad totals; dec: Search Term Analysis, Campaigns and Placement). Then the next
   step.

The lines, with the six listing names and `matchBiz` (sales switch 1) already there. If your line holds other names too,
keep them and add only the step's names to the end.

- After step 1 (ent):
  ```
  MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout,matchBiz,adEntities
  ```
- After step 2 (match):
  ```
  MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout,matchBiz,adEntities,matchAds
  ```
- After step 3 (dec):
  ```
  MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC,lmAplus_Mods_SP,lmAplus_Mods_CPC,kwScout,matchBiz,adEntities,matchAds,stSettled,stRecent,tgtSettled,tgtRecent,plcSettled,plcRecent
  ```

Good to know:

- **ent** keeps no state: each run reads everything. Once it is live it also writes `adPortfolios` (the Campaigns page's
  portfolio names) under the real name; the mirror never copied that one (Apps Script has none).
- **match** starts its own state, `MATCH_STATE` (the real one; the side run used `side_MATCH_STATE`), from the mirrored
  `matchAds`, and re-reads the last 62 days each day, as Apps Script does. Its report names are Apps Script's (`amm-…`),
  so Amazon mostly answers with the reports it already made.
- **dec** starts its own `DEC_STATE`. If Apps Script asks without the optional columns (its `stSettled` says
  `cols: without …`), the first live pass asks once with them, Amazon refuses, and it asks without them from then on, as
  Apps Script once did.

**Kill switch for PPC:** take that step's names out of `MIRROR_SKIP` (keep all the others) and restart as in step 4. The
timer goes back to `WAITING`, and the mirror copies its caches from old Sellora again at its next pass (within 15
minutes). Its state stays, so turning it on again carries on from there.

Until the health check learns these names, `sellora health` prints a `WARNING` for them too (the check lives in
`infra/server/sellora`, Vansh's). It only prints; nothing is blocked.

## Switch day (old Sellora turned off)

New Sellora's listing timers already run: Apps Script's `lmTick`, `apmTick` and `kwsTick` triggers go off. So do the
triggers of every timer already live here from the sales and PPC steps (for example `entTick`, `matchTick`,
`decStart` / `decTick`). The other sales and PPC timers move as `docs/runbook.md` ("Ads timers") says, once Vishesh's
split is in. `aiLearnStyleTick` (style)
moves on its own when someone adds its caches to `MIRROR_SKIP` (it costs money).

Note: `infra/server/README.md` still says `TIMERS=0` (step 10 and the `TIMERS_ONLY` part). #35 is merged (21 Dec) but did
not change those lines, so they still need an update.
