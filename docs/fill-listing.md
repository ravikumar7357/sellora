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
  - **no** `WARNING` line (a warning names a `MIRROR_SKIP` entry that the rules do not allow, CLAUDE.md rule 4: take it out).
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
| nightly + v2 | `nightlysales` | daily, weekly, dailyAsin, v2_weekly, v2_dailyAsin | ads, adsAsin, adsAsinDay, srchTerm, targeting, adGroup, placement, sessions; v2_adsAsin, v2_adsAsinDay | `modules/ads/timers/nightly-sales.ts` |
| live | `liveSales` | recent, monthWip, monthAsin, amzPage, amzWip | adsDay, plus the Live vs Last Year snapshot and the months copy | `modules/sales/timers/job.ts` (registered in `modules/ads/timers/jobs.ts`) |

**Order:** matchBiz (switch 1) and the product sales (switch 2) in either order, then live (switch 3).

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

**Switch 2, the product sales (`nightlysales`, 2 Jan 2027: one timer for the sales halves of the nightly and of v2).** It adds up Sellora's own
orders, which Sellora already pulls from Amazon (`ORDERS_SOURCE=amazon`), instead of the order sheets another app fills. **No Amazon report of its
own**; the orders pull asks for one orders report more a day per brand, half an hour after US midnight, so that yesterday is whole soon after it
ended. Two passes a day: in the morning (05:00 in India), and after that pull (about 14:00 to 15:00 in India). What changes on the pages: the
single products' sales, units and order items, in Product Performance, PPC & Organic, Parent Performance, Profit & Margin, Sales Alerts, the
Forecast and Variation Insights. `sessions` stays a copy.

1. **A look first** (side copies only, no Amazon call), after about 12:00 in India, when old Sellora's own passes of the day are over:
   ```
   sudo /opt/sellora/sellora adsjobs nightlysales --until-done
   ```
   Its first line says `SIDE RUN`. Its last one must say `phase done` and how far the new figures are from the ones there, such as
   `last 30 finished days against the figures there: Ridhi +0.3%, CPC -0.1%`. Within 1% is right; a brand whose sheet lacks days reads higher. If it
   says `HELD`, stop here and pass on what follows it. Figure by figure: `sudo /opt/sellora/sellora parity --side batch-sales-2` (the newest days may
   differ: the sheets and the orders were read at different hours).
2. Add the five names to the end of the `MIRROR_SKIP=` line in `/opt/sellora/.env` (the first line does nothing when they are there already):
   ```
   sudo grep -q '^MIRROR_SKIP=.*dailyAsin' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,daily,weekly,dailyAsin,v2_weekly,v2_dailyAsin/' /opt/sellora/.env
   sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
   ```
   The second line shows it: **all five must be at its end**. With fewer, the mirror stops copying them and nothing builds them.
3. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
4. `sudo /opt/sellora/sellora adsjobs status`: `nightlysales` says `LIVE`; `nightly` and `v2` stay `WAITING`. Within 20 minutes it says
   `published …`.

It never publishes less than what is there: a brand with no orders, a finished day gone, or the last 30 finished days more than 3% lower, and the
figures stay as they are; `adsjobs status` says `HELD` and why.

**Kill switch for switch 2:** take the five names out, look, and restart as in step 3. The mirror copies the five caches again at its next pass.
```
sudo sed -i 's/,daily,weekly,dailyAsin,v2_weekly,v2_dailyAsin//' /opt/sellora/.env
sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
```

**Each switch, on the droplet:**

1. `sudo nano /opt/sellora/.env`: add that step's names to the end of the `MIRROR_SKIP=` line, keeping the six listing
   names.
2. Restart with the same image: `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
3. `sudo /opt/sellora/sellora adsjobs status`: the new sales timer is `LIVE`, the old timer stays `WAITING`.
4. For 2–3 days: twice a day the 429 check (above, "Kill switch and watching old Sellora"), and parity against old
   Sellora's copy of the same day.

Before switch 3, run `liveSales` with `--reset`: the mirrored `monthWip` carries Apps
Script's row number.

**The holds stay with the old timers** and matter only on switch day: `NIGHTLY_ERP_BUILDS_SHOPSKU` (the ERP's shopSku)
on the ads `nightly`, `LIVE_PAGE_READS_SELLORA` (live.html's published sheet) on `live`.

**Kill switch for sales:** take the sales names out of `MIRROR_SKIP` (keep the six listing names) and restart as in
step 2. The sales timers go back to WAITING and the mirror copies those caches again at its next pass. `liveSales` needs
`--reset` when it is turned on again.

`sellora health` knows the names that may go live now, because it asks the running version for them
(`backend/src/modules/ads/timers/agreed-names.ts`). It prints a `WARNING` for any other name. It only prints; nothing is blocked.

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
  portfolio names, and each campaign's portfolio and end date) under the real name; the mirror never copied that one (Apps Script has none).
- **match** starts its own state, `MATCH_STATE` (the real one; the side run used `side_MATCH_STATE`), from the mirrored
  `matchAds`, and re-reads the last 62 days each day, as Apps Script does. Its report names are Apps Script's (`amm-…`),
  so Amazon mostly answers with the reports it already made.
- **dec** starts its own `DEC_STATE`. If Apps Script asks without the optional columns (its `stSettled` says
  `cols: without …`), the first live pass asks once with them, Amazon refuses, and it asks without them from then on, as
  Apps Script once did.

**Kill switch for PPC:** take that step's names out of `MIRROR_SKIP` (keep all the others) and restart as in step 4. The
timer goes back to `WAITING`, and the mirror copies its caches from old Sellora again at its next pass (within 15
minutes). Its state stays, so turning it on again carries on from there.

## 14 and 60 days on the Advertising pages (from 22 Dec 2026, Vishesh)

The "14 days" and "60 days" chips of Search Term Analysis, N-Gram Analysis and Placement said "coming soon": the page was
ready, but nothing wrote their reports. The timer `windows` (`backend/src/modules/ads/timers/windows.ts`) now builds them,
from Amazon, read only. Old Sellora never had them, so there is nothing to compare them with (no parity step) and nothing
for the mirror to copy: the timer can go live on **any day**, before, between or after the three PPC steps above.

| Caches into `MIRROR_SKIP` | What they hold | When it runs |
|---|---|---|
| stD14, stD60 (search terms), tgtD14, tgtD60 (targets), plcD14, plcD60 (placements) | the last 14 and the last 60 days, ending yesterday (Amazon's day), both brands, with 7-day sales | a pass a day, from 17:00 India time (Apps Script's own ads reports start at 15:00): 18 reports, at most 6 asked every 10 minutes |

**Why they end yesterday, and what that means.** Amazon keeps about 65 days of search terms, so 60 days that end 8 days ago
(as the 30-day window does) would miss their first days. So the last 7 days' sales are still coming in: from these two
windows Sellora suggests no negative, no pause, and no Raise or Lower on Placement. They are to look at; **30 days stays
the window to act on**. The Keywords page's proven terms use the 60 days too, once they are there (30 days until then).

**Switch it on, on the droplet:**

1. Add the six names to the end of the `MIRROR_SKIP=` line in `/opt/sellora/.env`, keeping every name already there
   (`sudo nano /opt/sellora/.env`, or this line, which does nothing when they are there already):
   ```
   sudo grep -q '^MIRROR_SKIP=.*stD14' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,stD14,stD60,tgtD14,tgtD60,plcD14,plcD60/' /opt/sellora/.env
   ```
2. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
3. `sudo /opt/sellora/sellora adsjobs status`: `windows` says `LIVE`. Before 17:00 it waits; the chips switch on by
   themselves that evening, as each report comes in (Amazon may take an hour or two for all of them). Switched on after 17:00, it starts at its next 10-minute tick.
4. For the first 2–3 days, the 429 check ("Kill switch and watching old Sellora" above): old Sellora uses the same Amazon
   Ads keys. The timer stops for that tick at Amazon's first "slow down" and carries on 10 minutes later.

To look before switching it on (side copies only, the pages do not change): `sudo /opt/sellora/sellora adsjobs windows
--until-done`, from about 17:00. It refuses until Apps Script's own ads pass of the day is done. A new pass by hand once it
is live: `sudo /opt/sellora/sellora adsjobs windows --reset`; the timer's next ticks do the rest.

**Kill switch:** take the six names out of `MIRROR_SKIP` and restart as in step 2. The timer stops. The mirror has nothing to
put in their place, so the two chips keep showing the last reports, with their days on the chip.

## Last week and This month on the Advertising pages (from 29 Dec 2026, Vishesh)

Search Term Analysis, N-Gram Analysis and Placement showed "Last week" and "This month" greyed: the page reads Amazon's reports,
and none was asked for those days. The timer `periods` (`backend/src/modules/ads/timers/windows.ts`, beside `windows`) now
builds them, from Amazon, read only. Old Sellora never had them: no parity step, nothing for the mirror to copy, so it can go
live on **any day**. It is a timer of its own: `windows` (14 and 60 days) keeps running whether this one is on or not.

| Caches into `MIRROR_SKIP` | What they hold | When it runs |
|---|---|---|
| stLastWeek, tgtLastWeek, plcLastWeek | the last full week, Sunday to Saturday (Amazon's days), both brands, with 7-day sales | a pass a day, from 16:00 India time (an hour before `windows`): 12 reports, at most 6 asked every 10 minutes |
| stMonth, tgtMonth, plcMonth | this month from its 1st to yesterday (Amazon's day), both brands, with 7-day sales | the same pass. On the 1st no day of the month is over: 6 reports, the week's only |

**What the pages do with them.** Both ranges hold days whose sales are still coming in, so, as with 14 and 60 days, Sellora
suggests no negative and no pause from them, and no Raise or Lower on Placement: **30 days stays the window to act on**. A
button is on only while its report is for the days the button means. Amazon's day begins at about 1 PM India time and the
pass runs from 4 PM, so "Last week" is greyed for a few hours on a Sunday afternoon (India time), and "This month" from the
afternoon of the 1st, when no day of the new month is over, until the pass of the 2nd.

**Switch it on, on the droplet:**

1. Add the six names to the end of the `MIRROR_SKIP=` line in `/opt/sellora/.env`, keeping every name already there
   (`sudo nano /opt/sellora/.env`, or this line, which does nothing when they are there already):
   ```
   sudo grep -q '^MIRROR_SKIP=.*stLastWeek' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,stLastWeek,tgtLastWeek,plcLastWeek,stMonth,tgtMonth,plcMonth/' /opt/sellora/.env
   ```
2. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
3. `sudo /opt/sellora/sellora adsjobs status`: `periods` says `LIVE`. Before 16:00 it waits; switched on after 16:00, it starts
   at its next 10-minute tick. The two buttons switch on by themselves as each report comes in.
4. For the first 2–3 days, the 429 check ("Kill switch and watching old Sellora" above): old Sellora uses the same Amazon
   Ads keys. The timer stops for that tick at Amazon's first "slow down" and carries on 10 minutes later.

To look before switching it on (side copies only, the pages do not change): `sudo /opt/sellora/sellora adsjobs periods
--until-done`, from about 16:00. It refuses until Apps Script's own ads pass of the day is done. Its last lines give the days
it read: `last week 2026-12-20 – 2026-12-26 · this month 2026-12-01 – 2026-12-28`. A new pass by hand once it is live:
`sudo /opt/sellora/sellora adsjobs periods --reset`.

**Kill switch:** take the six names out of `MIRROR_SKIP` and restart as in step 2. The timer stops; the two buttons keep
their last reports until their days are over, then grey out again.

## Campaign budgets, every night (from 23 Dec 2026, Vishesh)

The Advertising menu's Budgets page and the Overview's Out of budget card say which campaigns run out of their daily budget. Since
26 Dec 2026 a campaign is out of budget when it used 90% or more of that day's own budget on both of the last two days, so both need
this step and two nights of it: Amazon tells a budget only as it is now. Without it they show today's budgets and the last 7 days' spend,
and say "not known yet". The timer `budgets`
(`backend/src/modules/ads/timers/budgets.ts`) writes every campaign's budget and spend down each night, from Amazon, read only. Old
Sellora never had it, so there is nothing to compare it with and nothing for the mirror to copy: it can go live on **any day**.

| Cache into `MIRROR_SKIP` | What it holds | When it runs |
|---|---|---|
| adBudgets | each Sponsored Products campaign's spend a day (31 days at first, then growing to 62) and its daily budget of every night since it was switched on, both brands | a pass a day, from 18:00 India time: 2 reports (6 the first evening) |

**Switch it on, on the droplet** (three commands, any time of day):

1. Add the name to the end of the `MIRROR_SKIP=` line in `/opt/sellora/.env` (this line does nothing when it is there already):
   ```
   sudo grep -q '^MIRROR_SKIP=.*adBudgets' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,adBudgets/' /opt/sellora/.env
   ```
2. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
3. `sudo /opt/sellora/sellora adsjobs status`: `budgets` says `LIVE`. Its first pass is at 18:00 that day (switched on after 18:00:
   at its next 10-minute tick). From then on the page's table has a fifth column, "Days at 90%": "0 of 1" the first evening, "of 7"
   after a week.

The same switch starts PPC History's **results** (from the same reports, cache `adCampDays`: nothing to add to the line for it): the
14 days before a change against the 14 days after. The first evening reads three months back, so changes of the last weeks have a
result the next time the page is opened. Switched on before that part was built? The next evening's pass reads it by itself.

To look before switching it on (a side copy only, the page does not change): `sudo /opt/sellora/sellora adsjobs budgets
--until-done`, from about 18:00. A new pass by hand once it is live: `sudo /opt/sellora/sellora adsjobs budgets --reset`.

**Kill switch:** take `adBudgets` out of `MIRROR_SKIP` and restart as in step 2. The page goes back to the last 7 days' report by
itself once the last saved night is over two days old, and calls no campaign out of budget then. The nights that are missed cannot be filled in later.

## What was changed at Amazon, every night (from 26 Dec 2026, Vishesh)

PPC History shows every change made from Sellora. Changes made in Amazon's own screens are missing there, and Sellora says so. The timer
`changes` (`backend/src/modules/ads/timers/changes.ts`) reads Amazon's own record of changes ("Change history", `POST /history`) once a night,
**read only**, and the page lays it beside Sellora's: bids, budgets, placements, negatives, new keywords and campaigns, what was paused or
switched on. The first night brings the last 89 days. Old Sellora never had it, so there is nothing to compare it with and nothing for the
mirror to copy: it can go live on **any day**. **No SQL and no new setting is needed**, and until it is on the page is exactly as it was.

| Cache into `MIRROR_SKIP` | What it holds | When it runs |
|---|---|---|
| adChanges | every change Amazon holds for the Sponsored Products campaigns of both brands: when, what, from and to. 89 days at first, then growing to a year (Amazon forgets after 90 days) | a pass a day, from 20:00 India time: about one request for every ten campaigns |

What it cannot tell: **who** made a change (Amazon does not say), and Sponsored Brands and Display (Amazon's record has no Display; Sellora keeps no list of
the Sponsored Brands campaigns to ask about). A change sent from Sellora, or done by hand and ticked as done, that is also in Amazon's record shows once.

**What the Amazon login needs:** the right to *view* campaigns, in both brands' ad accounts. The right to change them (Editor) is not needed for this. The login is
the one Sellora already reads the ad reports with; whether it may read this record too is what step 1 shows.

**Switch it on, on the droplet** (any time of day, after the deploy that holds this code):

1. **A look first, always:** `sudo /opt/sellora/sellora adsjobs changes --until-done --reset`. While its name is not in `MIRROR_SKIP` it writes a side
   copy only (`side_adChanges`), which no page reads, so nothing changes for anybody. Its first line says `SIDE RUN`. It takes a few minutes; with many
   campaigns it goes on after 10 minutes with a line `tick 2`. **A good answer** ends like this, with your own numbers:
   ```
   tick 1: ok · pass of 2026-12-28: done · SP 120 of 120 campaigns read, 800 changes since 2026-09-30 · CPC 90 of 90 campaigns read, 300 changes since 2026-09-30 · ended 2026-12-28 10:34 · wrote side_adChanges
   The pass is done.
   ```
   **A refused one** has these words in it, for one brand or both:
   ```
   SP GAVE UP: REFUSED: Amazon does not let this login read the change history (Ads API 401 on /history …)
   ```
   Then stop here: whoever manages the users of that brand's ad account gives the login the right to view campaigns, and the same look is run again. Stop as
   well, and pass on the whole line, when it says `GAVE UP` with other words, or 0 changes for a brand whose bids were changed in the last weeks.
2. Add the name to the end of the `MIRROR_SKIP=` line in `/opt/sellora/.env` (the first line does nothing when it is there already):
   ```
   sudo grep -q '^MIRROR_SKIP=.*adChanges' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,adChanges/' /opt/sellora/.env
   sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
   ```
   The second line shows it: **`adChanges` must be at its end**. (Nothing shown: there is no such line in the file, so add one by hand.)
3. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
4. `sudo /opt/sellora/sellora adsjobs status`: `changes` says `LIVE`. Its first pass is at 20:00 that evening; to have it at once:
   `sudo /opt/sellora/sellora adsjobs changes --until-done --reset`. After that PPC History's title reads "Every change, from Sellora and at Amazon".

**One server at a time:** two servers that both have it on ask Amazon the same questions twice. When Sellora moves to another server, take the name out on the old one first.

**When a night fails**, for a brand or for a campaign, the page keeps what it has and says so in the line above the table; the next night reads what was missed.

**Kill switch:** take the name out again, look, and restart as in step 3:
```
sudo sed -i 's/,adChanges//' /opt/sellora/.env
sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
```
Nothing is read any more. What was read stays on the page, with the time of the last read beside it.

## Which product an ad was for: 7, 14 and 60 days (from 30 Dec 2026, Vishesh)

Campaigns' **Parents** tab shows each product's own spend and sales in every campaign. It opens on the 30 days to yesterday, which the nightly has; its 7, 14 and 60 days stay shut, "not read yet", until the
timer `adproducts` (`backend/src/modules/ads/timers/ad-products.ts`) has read them, **read only**. Old Sellora never kept them, so there is nothing to compare and nothing for the mirror to copy: it can go live
on **any day**. **No SQL and no new setting is needed.**

| Caches into `MIRROR_SKIP` (all three) | What they hold | When it runs |
|---|---|---|
| agD7, agD14, agD60 | the spend, clicks, orders and 7-day sales of every advertised product in each ad group, the last 7, 14 and 60 days to yesterday (Amazon's day), both brands | a pass a day, from 19:00 India time: 8 reports, at most 6 asked every 10 minutes |

**Switch it on, on the droplet** (after the deploy that holds this code):

1. Add the names to the end of the `MIRROR_SKIP=` line in `/opt/sellora/.env` (the first line does nothing when they are there already), and look:
   ```
   sudo grep -q '^MIRROR_SKIP=.*agD7' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,agD7,agD14,agD60/' /opt/sellora/.env
   sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
   ```
2. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
3. `sudo /opt/sellora/sellora adsjobs status`: `adproducts` says `LIVE`. Before 19:00 it waits; to have it at once: `sudo /opt/sellora/sellora adsjobs adproducts --reset`, and the timer's next ticks do the
   rest, within about half an hour. The three buttons open by themselves.

To look before switching it on (side copies only, the page does not change): `sudo /opt/sellora/sellora adsjobs adproducts --until-done`.

**One server at a time**, and the **kill switch**: take the names out, look, and restart as in step 2:
```
sudo sed -i 's/,agD7,agD14,agD60//' /opt/sellora/.env
sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
```
Nothing is read any more; the page keeps the last days that were read, with their dates beside them.

## Amazon's Ad IDs, once a day (from 26 Dec 2026, Vishesh)

Ads on a product that is out of stock can go on spending. A whole campaign can be paused through Sellora's bulk file; **one product ad** can not, because
Amazon's sheet takes it only by its Ad ID, and Sellora had no Ad IDs. The timer `adids` (`backend/src/modules/ads/timers/ad-ids.ts`) reads them once a day, **read
only**. Old Sellora never kept them, so there is nothing to compare them with and nothing for the mirror to copy: it can go live on **any day**. **No SQL and no new
setting is needed**, and until it is on every page is exactly as it was.

| Cache into `MIRROR_SKIP` | What it holds | When it runs |
|---|---|---|
| adIds | the Ad ID of every Sponsored Products product ad that is on or paused, with its ad group, campaign and SKU, both brands | a pass a day, from 08:00 India time: one request for every 1,000 ads |

**What the Amazon login needs:** the right to *view* campaigns, in both brands' ad accounts. The nightly reads the same list already (the ads' on/off letters), with the same
login, so nothing new should be asked for. Step 1 shows it.

**Switch it on, on the droplet** (any time of day, after the deploy that holds this code):

1. **A look first, always:** `sudo /opt/sellora/sellora adsjobs adids --until-done --reset`. While its name is not in `MIRROR_SKIP` it writes a side copy
   only (`side_adIds`), which no page reads, so nothing changes for anybody. Its first line says `SIDE RUN`. It takes under a minute; when an answer fails it waits ten minutes
   and asks again, three times at most. **A good answer** ends like this, with your own numbers:
   ```
   tick 1: ok · pass of 2026-12-28: done · SP 800 product ads (600 on, 200 paused), for example MADE-UP-01: Ad ID 111, Ad Group ID 222, Campaign ID 333 · CPC 300 product ads (250 on, 50 paused), for example … · ended 2026-12-28 10:34 · wrote side_adIds
   The pass is done.
   ```
   **Lay that one ad of each brand beside Amazon's own sheet before step 2:** in Campaign Manager of the brand, *Bulk operations*, download the Sponsored Products campaigns and find the row with
   Entity *Product Ad* and that Ad ID. Its SKU, Ad Group ID and Campaign ID must be the same. (Amazon's help says that the ids of its bulk sheets are not those of its advertising console, so do not
   compare with an address or a report there.) Not the same, or no such row: stop here, and say so.
   Stop here, and pass on the whole line, when it says `GAVE UP` (with `REFUSED`: that brand's login may not list the ads) or `left out`.
2. Add the name to the end of the `MIRROR_SKIP=` line in `/opt/sellora/.env` (the first line does nothing when it is there already):
   ```
   sudo grep -q '^MIRROR_SKIP=.*adIds' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,adIds/' /opt/sellora/.env
   sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
   ```
   The second line shows it: **`adIds` must be at its end**. (Nothing shown: there is no such line in the file, so add one by hand.)
3. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
4. `sudo /opt/sellora/sellora adsjobs status`: `adids` says `LIVE`. Its first pass is within ten minutes (switched on before 08:00: at 08:00), then every morning; to
   have it at once: `sudo /opt/sellora/sellora adsjobs adids --until-done --reset`.

**What changes on the pages:** Today's "Ads on out-of-stock SKUs" and Inventory Guard's product ads can be added to the bulk file, and "Undo this file" can put them back.
A change that was put on the review list before the switch has no Ad ID: remove it there and add it again.

**The first such line at Amazon: try one ad, before anybody sends many.** Amazon has not taken a line like this from Sellora yet.

1. Do step 1 above first, with its comparison: the three numbers of one ad of each brand are those of Amazon's own bulk sheet.
2. In Sellora, open Today, "Ads on out-of-stock SKUs": *Untick all*, tick **one line that says "Pause product ad"** (a product without stock: nothing is lost while it is off), and add it.
3. Open the *Review list*, tick only that change (the list is shared, and without a tick the file takes everybody's approved changes), then *Preview bulk file*. It must have **one row**, with the SKU and its
   Ad ID. Download it.
4. In the Campaign Manager of the same brand, *Bulk operations*, upload that file and read Amazon's report: one row, no error. In Campaign Manager that ad, and only that one, is paused.
5. After the next night Sellora shows it as done (Review list, "Downloaded and done"). *Undo this file* there gives a file that turns the ad on again: worth trying once too.

**One server at a time:** two servers that both have it on ask Amazon the same questions twice. When Sellora moves to another server, take the name out on the old one first.

**When a morning fails** for a brand, it keeps the ids it has, and the next morning reads them again. An Ad ID never changes. What can be a day old, or older after
such a morning, is the list itself: a new ad is not in it yet, and whether an ad is on is as it was then. The time of the read is kept with it.

**Kill switch:** take the name out again, look, and restart as in step 3:
```
sudo sed -i 's/,adIds//' /opt/sellora/.env
sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
```
Nothing is read any more. The pages go by the last list until it is 72 hours old, then they are as they were before. A change that has its Ad ID already keeps it.

## Whole campaigns in the bulk file: their portfolio and end date (from 26 Dec 2026, Vishesh)

Amazon's help on its bulk sheets says two things about a row that changes **a whole campaign**: a campaign that is in a portfolio leaves it when the row has no Portfolio ID, and an empty End Date takes
its end date away. Sellora's row to pause a campaign, or to turn one on again, had neither. Since 26 Dec 2026 it has both, from a read of the last 26 hours, and a campaign whose portfolio and end date
Sellora does not know **stays out of the file**: the page says why, and "Done" on Today and in the review list still takes one that was paused in Amazon by hand. Rows of keywords, targets, product ads,
negatives and placements are not a campaign's own and stay as they were.

Both come from the timer `ent` (its cache `adPortfolios`; no new Amazon call, no SQL, no new setting). So whole campaigns go in the file:

- **by themselves, every day,** once `ent` is live: step 1 of "PPC from Amazon, one timer at a time" above. Its first run after that is at 07:00 or 19:00 India time;
- **for the next 26 hours,** after one read by hand. It only reads at Amazon and writes side copies, so nothing else changes:
  ```
  sudo /opt/sellora/sellora adsjobs ent
  ```
  Its line must end with `wrote side_adEntities, side_adPortfolios`. Then open the page again. (It says `Refused` while old Sellora's own read of 07:00 or 19:00 is not in: try again a little
  later.) Where the server has a read of its own too, the newer of the two counts.

**Before the first such file goes to Amazon,** lay one campaign that is in a portfolio, and one that has an end date, beside Amazon's own sheet (*Bulk operations*, download the Sponsored Products campaigns, the
rows with Entity *Campaign*): *Portfolio ID* and *End Date* must be the same as in Sellora's file. Then upload a file with that one campaign, read Amazon's report, and look at the campaign in Campaign Manager:
paused, in the same portfolio, with the same end date. A campaign that somebody moves to another portfolio, or gives another end date, after Sellora's last read would go back to what it was at that read.

## Today's list and the ready words, every night (from 24 Dec 2026, Vishesh)

Advertising's Today page and the Campaign builder work out their lists in the browser, from about 20 reports, each time somebody opens
them. The timer `today` (`backend/src/modules/ads/timers/today.ts`) makes both once the night's reports are in, so the pages open on them at
once and everybody sees the same. It uses the page's own code (`frontend/scripts/night-run.js`), so there are no second rules that could
say something else. **It makes no Amazon call.** It reads what Sellora keeps and writes the two caches below, nothing else: what people
postponed or removed and the review list are read, never written. Old Sellora never had it, so there is nothing to compare it with and nothing
for the mirror to copy: it can go live on **any day**. **No SQL and no new setting is needed.**

| Caches into `MIRROR_SKIP` (both together) | What they hold | When it runs |
|---|---|---|
| adTodayList, adReadyWords | Today's list for both brands and for each; the Campaign builder's five boxes and the words ready to launch, a brand | a look every 10 minutes: it runs when an ad report is newer than its last lists, none came in the last 30 minutes, and the last lists are 2 hours old. On an ordinary day 3 to 5 times, from the early morning on |

One run is about 40 reads of Sellora's own database (30 to 50 MB) and 5 to 10 seconds, in a process of its own with about 400 MB of memory
at most; the backend answers the pages meanwhile. If the server is ever short of memory, that process ends first and the last lists stay.

**Switch it on, on the droplet** (any time of day, after the deploy that holds this code):

1. **A look first, always:** `sudo /opt/sellora/sellora adsjobs today --reset`. While the two names are not in `MIRROR_SKIP` it writes side copies
   only (`side_adTodayList`, `side_adReadyWords`), which no page reads, so nothing changes for anybody. Its first line says `SIDE RUN`. Its last line must
   read like this, with today's figures:
   ```
   tick 1: ok · made 2026-12-24 08:05 in 5.1 s (37 reads, 49 MB; 390 MB of memory) · Today: both 9, SP 7, CPC 4 · ready words: SP 20, CPC 12 · wrote side_adTodayList, side_adReadyWords
   ```
   This is the one thing that shows that the server may read the saved targets, the postponed and removed suggestions and the review list in this database. If it says
   `tick 1: failed (…)` instead, stop here and pass on what stands in the brackets.
2. Add both names to the end of the `MIRROR_SKIP=` line in `/opt/sellora/.env` (this line does nothing when they are there already):
   ```
   sudo grep -q '^MIRROR_SKIP=.*adTodayList' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,adTodayList,adReadyWords/' /opt/sellora/.env
   sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
   ```
   The second line shows it: **both names must be at its end**. (Nothing shown: there is no such line in the file, so add one by hand.)
3. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
4. `sudo /opt/sellora/sellora adsjobs status`: `today` says `LIVE`, and within an hour `made …` (after a restart every report counts as new
   once, and it waits until none has come for 30 minutes). To have it at once: `sudo /opt/sellora/sellora adsjobs today --reset`. (`WAITING … the page's files are not in this
   image`: the backend was built without them. Run "Sellora — deploy TEST" again.)

**When the pages use it:** only a list made in the last 36 hours, by the same version of the page and for the target ACoS and break-even saved now, and that
reads as it should. No list goes by a unit cost (Profit & Margin's `audit/costs` is not read for them).
After a deploy that changes the page, the old lists are left out until new ones are made (within an hour, or at once with the command in step 4). In
every other case the pages work as before. On Today, a newer list that a person's visit made comes first.

**Kill switch:** take the two names out again, look, and restart as in step 3:
```
sudo sed -i 's/,adTodayList,adReadyWords//' /opt/sellora/.env
sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
```
The pages stop using the last lists after 36 hours, or at once after the next deploy that changes the page.

## Last night's figures, saved before anybody opens Sellora (from 25 Dec 2026, Vishesh)

Units, sales, ads and sessions of every product, a week each, are kept in one store (`audit/weekly` and `weeklyrows/0, 1, 2 …`) that Product
Performance, PPC & Organic, Inventory Guard and Parent Performance read, in new and in old Sellora. Until now the **first page opened in the
morning** put the night's three reports (`weekly`, `adsAsin`, `sessions`) into it and saved the whole of it, some 60 documents, one after the
other. The timer `weeksave` (`backend/src/modules/ads/timers/week-save.ts`) does that once the reports are in. Every page opened after it, new or
old, finds the night in the store and saves nothing. No figure and no page changes. **It makes no Amazon call.**

It uses the page's own code (`frontend/scripts/night-weekly.js`), saves the same documents in the same order and through the same function as a
page (`core.rt_save`, `audit/weekly` last), and holds the result against the old store first: a product, week or figure that changed without a
new report for it, and nothing is saved. When somebody is saving at that moment it waits 10 minutes. If it does not run, the first page of the
day does what it always did.

**This is the one place where Sellora's server writes into the ERP's database**: these two kinds of documents, which are Sellora's own
(`docs/ownership.md`), and nothing else (`backend/src/core/db/weekly-save.ts`). Its saves stand in the ERP's log as `sellora server weeksave`.

| Name into `MIRROR_SKIP` | What it holds | When it runs |
|---|---|---|
| weekSaved | nothing a page reads: a few words about the last save | a look every 10 minutes: it runs when one of the three reports is newer than at its last run and none came in the last 20 minutes. On an ordinary day about three times, early in the morning (the reports come more than 20 minutes apart) |

One run is under a minute (some 10 to 20 MB read and saved), with the sums in a process of their own as for Today's list.

**Before it goes live: the ERP side says okay.** It is the first save from Sellora's server into the ERP's live database, and into the very documents
that old Sellora reads and saves every morning. Merging changes nothing yet; without that okay, stop before step 2 below. **Only one server may have
it on.** No SQL and no new setting is needed.

**Switch it on, on the droplet** (any time of day, after the deploy that holds this code):

1. **A look first, always:** `sudo /opt/sellora/sellora adsjobs weeksave --reset`. While its name is not in `MIRROR_SKIP` it does everything but
   the save. Its first line says `SIDE RUN`. Its last line must read like this, with today's figures:
   ```
   tick 1: ok · looked (nothing saved) 2026-12-26 09:05: 3660 products (4 new) in 61 parts, from weekly 2026-12-26 05:12, sessions 2026-12-26 07:20 (3.1 s, 14 MB; 320 MB of memory) · wrote side_weekSaved
   ```
   `tick 1: ok · nothing saved yet · weeksave: nothing newer than what is in the store: a page had saved it` is just as good: somebody opened
   Sellora first that day, and the server read the whole store. If it says `tick 1: failed (…)` instead, stop here and pass on what stands in the brackets.
2. Add the name to the end of the `MIRROR_SKIP=` line in `/opt/sellora/.env` (the first line does nothing when it is there already):
   ```
   sudo grep -q '^MIRROR_SKIP=.*weekSaved' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,weekSaved/' /opt/sellora/.env
   sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
   ```
   The second line shows it: **`weekSaved` must be at its end**.
3. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
4. `sudo /opt/sellora/sellora adsjobs status`: `weeksave` says `LIVE`. The next morning it says `saved …` with that morning's time.

**Later, when the server makes the sales reports itself** (sales switch 2 above): their stamps are then other ones than Apps Script's, so old Sellora
saves once more when it is opened, as it does today. New Sellora does not.

**Kill switch:** take the name out again, look, and restart as in step 3:
```
sudo sed -i 's/,weekSaved//' /opt/sellora/.env
sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
```
From the next morning on the first page saves the night again, as before. Nothing has to be put back.

## Sellora against Amazon, every day (`figures`, 2 Jan 2027)

The Dashboard's "Numbers checked" chip compares Sellora with Amazon when somebody opens the page. The timer `figures`
(`backend/src/modules/ads/timers/figures-check.ts`) does it when nobody does. It reads only what Sellora and the live feed have saved: **no Amazon
call**, nothing any page reads is written.

| Looks at | How often | Tells a person when |
|---|---|---|
| the live feed: how its last reads of Amazon went | every 10 minutes | a brand's sales have had no good read for 30 minutes, its ad figures for 50 (90 when no read was even tried) |
| Sellora's figures against Amazon's own, per brand: the days' sales and units, what the product rows add up to, the products' ad spend | once a day, after 16:00 in India, when the US day is over and the second pass of the sales is in | 7, 14 or 30 days are more than 1% apart, or the last day more than 3%; a day is missing |

Amazon's own sales are its Business Report, and its Sales API for the newest days, as on the pages. One ordinary day can be up to 2% apart, because
Amazon's own screens count a few orders on another day. The ad **sales** of the product rows are not compared: they count 30 days after a click,
Campaign Manager counts 7.

**How it tells:** always in `adsjobs status` and the server's log. By mail only once `JOB_MAILS=1` is set (`docs/runbook.md`, "Mails when a job fails"),
then at most once in 6 hours for the same trouble.

**The live feed itself** is not in this repo. Since 9 Dec 2026 it is part of R-one's backend, the ERP's server on the same droplet: the `ridhi-apps` repo,
`R-one/backend/src/mis`, by the timers `mis-sales` (every 5 minutes: sales) and `mis-live` (every 30: ads too). It fills the Supabase tables
`sales_hourly`, `sales_daily` and `ads_daily` and writes down every read in `fetch_runs`. Its Amazon keys are its own, in `/opt/rone/.env`: when this job
says that Amazon refuses a sign-in, the new key has to be put **there**, because the keys of this server (`/opt/sellora/.env`) and of Apps Script are
other places. Its code is deployed from `ridhi-apps` by hand: GitHub → Actions → "R-one backend — test, deploy" on `main`, after an approval there.
The older Firebase functions (Sellora-Backend) are paused, as the way back.

**Switch it on, on the droplet** (any time of day, after the deploy that holds this code):

1. **A look first:** `sudo /opt/sellora/sellora adsjobs figures --reset`. Its first line says `SIDE RUN`. Its last one says how the live feed is and what
   is off, such as `live feed: in order · compared with Amazon 2027-01-03 16:20: all 32 within the limits`.
2. Add its name to the end of the `MIRROR_SKIP=` line in `/opt/sellora/.env` (the first line does nothing when it is there already):
   ```
   sudo grep -q '^MIRROR_SKIP=.*figuresCheck' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,figuresCheck/' /opt/sellora/.env
   sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
   ```
   The second line shows it: **`figuresCheck` must be at its end**.
3. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
4. `sudo /opt/sellora/sellora adsjobs status`: `figures` says `LIVE`, and after 10 minutes the time of its last look.

**Kill switch:** take the name out again, look, and restart as in step 3:
```
sudo sed -i 's/,figuresCheck//' /opt/sellora/.env
sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
```

## Switch day (old Sellora turned off)

New Sellora's listing timers already run: Apps Script's `lmTick`, `apmTick` and `kwsTick` triggers go off. So do the
triggers of every timer already live here from the sales and PPC steps (for example `entTick`, `matchTick`,
`decStart` / `decTick`). The other sales and PPC timers move as `docs/runbook.md` ("Ads timers") says, once Vishesh's
split is in. `aiLearnStyleTick` (style)
moves on its own when someone adds its caches to `MIRROR_SKIP` (it costs money).

## Every finished month's ad figures per product, kept for good (`admonths`, 2 Jan 2027)

Dashboard › Overview shows calendar months. The nightly run keeps the ad figures per product by day for 45 days only (`adsAsinDay`), so a month's
figures would be gone two weeks after it ends. The timer `admonths` (`backend/src/modules/ads/timers/ad-months.ts`) adds up every finished month
that lies wholly inside those days, once a day from 12:00 in India, and keeps it in the cache `adsAsinMonth`. **It makes no Amazon call.** A month only
partly inside the 45 days is never written. A kept month is not replaced by a smaller sum (a night whose report came in short): the state says so.

**December 2026 leaves the 45 days around 15 January 2027.** Switched on before then, December is kept; after that, December's ad figures per
product need the Ads console's Advertised product report, uploaded.

To switch it on (the test server; only its own cache name, which Apps Script never wrote):

1. **A look first:** `sudo /opt/sellora/sellora adsjobs admonths --reset`. Its first line says `SIDE RUN`. Its last one names the months it added up,
   such as `SP 2026-12, CPC 2026-12`, and how many months are kept.
2. The switch:
   ```
   sudo grep -q '^MIRROR_SKIP=.*adsAsinMonth' /opt/sellora/.env || sudo sed -i 's/^MIRROR_SKIP=.*/&,adsAsinMonth/' /opt/sellora/.env
   sudo grep '^MIRROR_SKIP=' /opt/sellora/.env
   ```
   The second line shows it: **`adsAsinMonth` must be at its end**.
3. **Restart with the same image:** `sudo /opt/sellora/deploy-sellora.sh "$(cat /opt/sellora/.last_good)"`.
4. `sudo /opt/sellora/sellora adsjobs status`: `admonths` says `LIVE`, and after its first look of the day the months it kept.

**Kill switch:** take the name out again (`sudo sed -i 's/,adsAsinMonth//' /opt/sellora/.env`), look, and restart as in step 3. The months already kept stay.
