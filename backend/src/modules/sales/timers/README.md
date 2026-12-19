# The live job (`liveSnapshotJob`): batch 11b, Vishesh

Apps Script's `liveSnapshotJob` (SalesLive.gs) runs every 15 minutes. It builds everything the live page (`live.html`)
shows: today against last year, the ad figures, the daily ad archive, the last days read again in full, the
month-by-product report and the MSI tab.

> **Changed on purpose (19 Dec 2026, Vansh): no Shopify.** We sell only on Amazon (Ridhi and CPC), so new Sellora has no
> Shopify at all. This is a deliberate change, not a translation of Apps Script:
> - the part `liveShopCpcTick_` (CPC's Shopify store → the cache `shopCPC`) is gone; `shopCPC` is no longer in `writes`;
> - `liveRecentTick_` no longer reads Ridhi's store: the cache `recent` holds `SP` and `CPC` only (an old `SHOP` part
>   is dropped at the next write);
> - `liveYoy_` / `liveHist_` (`modules/sales/live.ts`) hand no `shop`, `SHOP`, `SHOP_CPC` or `shopCpcFrom`;
> - `tools/parity.ts` ignores those fields where Apps Script still sends them.
> Left for after Vishesh's open PRs (they hold the files or tests that pin it; it does nothing without the Shopify
> settings): `?daily=recent`'s Ridhi-store part (`modules/sales/recent.ts`, pinned by `test/sales-5-reads.test.ts`, #37),
> the nightly's `shop` step (`modules/ads/timers/nightly.ts`), `core/shopify/shopify.ts` (their reader), the
> `SHOPIFY_*` names (`core/config/env.ts`, `.env.example`, #35) and `shopCPC` in the cache mirror's list (#35).

Here it is the timer **`live`**. It runs through the same runner, lease, live-or-side rule and by-hand command as the
ads timers (`backend/src/modules/ads/timers/`). By hand on the droplet: `sellora adsjobs live`.

It was built in 5 steps (all done, 10 Dec: **SHADOW**). Each step was pushed on its own; the job stays **held** until
the page reads Sellora (below).

| Step | What | State |
|---|---|---|
| 11b-1 | The store for `sellora.live_snapshot` (core) and the job's shell: the parts' order, each part in its own try, the lease `job:live` (7 minutes), the hold, its `writes` | done (10 Dec) |
| 11b-2 | The ad parts: `liveAdsTick_`, `liveAdsBackTick_`; a side run starts from Apps Script's own `LIVE_ADS_*` / `LIVE_ADSB_*`, copied in first | done (10 Dec) |
| 11b-3 | The snapshot: `liveYoy_`, `liveRange_`, `liveHist_` (Vansh's functions, reused), `liveRecentTick_` (`liveShopCpcTick_` (gone 19 Dec 2026: no Shopify)) | done (10 Dec) |
| 11b-4 | `liveMonthsTick_`, the months copy, `liveAmzTick_` (MSI) | done (10 Dec) |
| 11b-5 | The side-run gate (Apps Script's quiet gap), `--until-done`, `--reset`, parity `--side batch-11`, the switch-day steps | done (10 Dec) |
| 12-0 | The quiet gap also waits until Apps Script's `amzWip` and `monthWip` have not changed for 2 minutes | done (10 Dec) |
| 11b-6 | MSI's inventory (`amzPage.<b>.inv`) from Sellora's copy of the ERP's stock (`sellora.erp_stock`): `liveAmzInvFrom_`, `liveStock_` | done (11 Dec) |

## Files

| File | What |
|---|---|
| `job.ts` | The job: the parts in Apps Script's order (`LIVE_PARTS`, `LIVE_ORDER`), the snapshot (`liveSnapshot_`), the hold (`LIVE_HOLDS`), the timer (`LIVE_TIMER`) |
| `deps.ts` | What each part is handed (`LiveCtx`), the side view of Vansh's sales functions (`liveSalesDeps`), where the live page's rows go (`livePut_`), and what the MSI part hands to the inventory and listing readers it reuses |
| `ads.ts` | The ad parts: `liveAdsTick_` (`LIVE_ADS_<b>`) and `liveAdsBackTick_` (`LIVE_ADSB_<b>`, cache `adsDay`) |
| `snapshot.ts` | The snapshot's parts: Vansh's `liveYoy_` / `liveRange_` / `liveHist_` as they are, `liveRecentTick_` (cache `recent`) |
| `months.ts` | The month-by-product report, `liveMonthsTick_` (caches `monthWip`, `monthAsin`), and the months copy, `liveMonthsPublish_` (the row `months`, `LIVE_MONTHS_STAMP`) |
| `amz.ts` | The MSI tab's data, `liveAmzTick_` (caches `amzPage`, `amzWip`), and its readers |
| `modules/ads/timers/report-doc.ts` | `liveAmzDoc_`, the traffic report's download. It sits outside `modules/sales` because no file there may fetch by itself (Vansh's guard in `test/shopify-meta-readonly.test.ts`) |

## The parts, in Apps Script's order

Each part runs in its own try, so one that fails never stops the others.

1. **The snapshot** (`liveSnapshot_`). For Ridhi, then CPC: `liveAdsTick_`, `liveAdsBackTick_`, `liveYoy_`, `liveRange_`
   (15 Nov – 1 Dec). Then `liveRecentTick_`, `liveHist_`. The snapshot JSON is written last.
2. `liveMonthsTick_`: the month-by-product report, one slice of the orders per run.
3. `liveAmzTick_`: the MSI tab's data.
4. The months copy: the data `liveMonthsPublish_` copies into the sheet's `months` tab.

A part that isn't built yet is `null` in `LIVE_PARTS`. It is skipped, the run's note names it, and the job stays WAITING.
Since 11b-4 every part is built.

## Where it writes

- **The caches in `writes`:** `adsDay`, `recent`, `monthAsin`, `monthWip`, `amzPage`, `amzWip`.
- **Stored values:** `LIVE_ADS_<b>`, `LIVE_ADSB_<b>`, `LIVE_MONTHS_STAMP`.
- **The live page's two rows:**
  - **LIVE:** in `sellora.live_snapshot` (`snapshot`, `months`). Each write signals `table:live_snapshot`.
  - **SIDE:** in the cache documents `side_liveSnapshot` / `side_liveMonths`. A side run never writes the table.

A side run (by hand, while the job is not live) writes `side_` copies of the caches and stored values only. It never
touches a real name (`backend/src/core/jobs/live.ts`). How to run one: "Side runs by hand (11b-5)" below.

## The ad parts (11b-2)

**`liveAdsTick_`**, every run, for each brand:
- It asks Amazon for three DAILY campaign reports, Products, Brands and Display (`spCampaigns`, `sbCampaigns`,
  `sdCampaigns`), from a week back through today.
- A report asked last run is collected once Amazon has finished it, then asked again.
- It keeps them in the stored value `LIVE_ADS_<b>`. Vansh's `liveAdsRead_` (`live:yoy`) adds the three up for the page.

**`liveAdsBackTick_`**, once a day per brand and type:
- It asks for every day Amazon still hands out: Products 90 days back, Brands 59, Display 64, up to yesterday.
- It adds them to the cache `adsDay`, so the archive grows past Amazon's window.
- Its own state is the stored value `LIVE_ADSB_<b>`.

Attribution is the one the Ads console shows a seller: Products uses 7-day (`purchases7d` / `sales7d`); Brands and
Display use their plain `purchases` / `sales`. These are report requests and reads only; the three report types are on
the read-only list.

**A side run starts from Apps Script's own stored values.** No Apps Script route shows `LIVE_ADS_*` / `LIVE_ADSB_*`, so
they are pasted in from its Script properties (Project Settings), one by one:

```
sellora adsjobs state:copy LIVE_ADS_SP --side      (paste the value, then Ctrl-D)
sellora adsjobs state:copy LIVE_ADS_CPC --side
sellora adsjobs state:copy LIVE_ADSB_SP --side
sellora adsjobs state:copy LIVE_ADSB_CPC --side
```

`--side` saves them as `side_LIVE_ADS_SP` …, never under a real name. While any is missing, `sellora adsjobs live` is
refused unless you add `--force`. Without the copies, the side run would start every type empty and ask Amazon for the
whole archive again (Amazon's report quotas are shared with Apps Script). On switch day the same command **without**
`--side` saves the real value; that is refused once the job is LIVE.

## The snapshot's parts (11b-3)

**`liveYoy_`, `liveRange_`, `liveHist_`** are Vansh's own functions (`modules/sales/live.ts`: what `?live=yoy`, `range`
and `hist` answer), called as they are, with the job's days:

- `liveYoy_(b, day, ly)` for each brand: today by hour against the same weekday last year (`ly`, 364 days back) and last
  week, the week by day, the ad figures `liveAdsTick_` stored a moment before, Meta.
- `liveRange_(b, 15 Nov, 1 Dec, 364)` for each brand: this year's Black Friday / Cyber Monday run against last year's.
- `liveHist_(day)` once, after `recent` is written, so it carries this run's.

What they answer goes into the snapshot as `brands.<b>.yoy`, `brands.<b>.range` and `hist`.

**`liveShopCpcTick_`** (gone 19 Dec 2026: no Shopify).

**`liveRecentTick_`** reads the last finished days again whole, because the nightly runs mid-afternoon of the day before
in Pacific time (its newest day is only part of a day). Amazon's Sales API by day for both brands, 7 days. Cache
`recent`: `{ at, to: yesterday, d: { SP, CPC: { date: [sales, units, orders] } }, err }` (Ridhi's Shopify store (gone 19 Dec 2026: no Shopify)).
`liveHist_` lays it over the nightly's figures.

**Reads only.** Amazon: `getOrderMetrics` (`GET /sales/v1/orderMetrics`, on the read-only list since batch 5). Meta: `liveYoy_`'s own read, only when `META_TOKEN` is set.

## The months report and its copy (11b-4)

**`liveMonthsTick_`** builds the month-by-product report: sales, units and orders per SKU (with its ASIN) per month,
from January 2025, for both brands. It reads the same Orders rows as every other sales figure and leaves out the same
rows (MCF, cancelled, other marketplaces). Here the Orders are `sellora.orders` (the ERP's copy), read through
`core/data/books.ts` exactly as the old workbooks were: Ridhi's `Orders`, then CPC's `CPC Orders`.

- The Orders run to 170–190 thousand rows, so a run reads 15,000 rows at a time for about a minute. The work in
  progress is cache `monthWip`. A finished pass is cache `monthAsin`:
  `{ v: 2, at, day, from: '2025-01', d: { SP, CPC: { skus: [[sku, asin]], m: { month: [[SKU index, sales, units, orders]] }, o: { month: orders }, ao: { asin: { month: orders } } } } }`.
- A new pass starts once a day (Pacific).

**The months copy** (`liveMonthsPublish_`). Vansh's `liveMonths_` (what `?live=months` answers: `monthAsin`,
`monthAds`, where the pass is, and `amzPage`) goes to the live page's row `months`, only when its stamp changed. The stamp
is the stored value `LIVE_MONTHS_STAMP`. Apps Script writes the sheet's `months` tab instead; that tab stays there
(decision 8a).

**Before the job goes LIVE, `sellora.orders` must be full.** It is filled by `sellora erp-copy` (batch 2), which waits
for `ERP_SYNC_URL` + `ERP_SYNC_TOKEN`. On an empty table the pass finishes with nothing, and the page's months report is
empty. With no table set up, the part fails every run (`the orders table is not set up on this backend …`).

## MSI: `liveAmzTick_` (11b-4)

The MSI tab's data, per brand, in cache `amzPage`. The page gets it inside the months copy.

| Key | What | Asked |
|---|---|---|
| `tr` | Sales & Traffic for the last 30 finished days: per day, and per child ASIN (the top 60 by sales) | once a day |
| `trLy` | The same 30 days a year back (364 days, so the same weekdays) | once a day |
| `age` | FBA Inventory Planning: units per age bucket, storage cost, the 25 SKUs with most units in the two oldest buckets | once a day |
| `sqp` | Brand Analytics Search Query Performance for a full month, per query over the brand's ASINs | once a month |
| `bask` | Brand Analytics Market Basket for a full month: our own pairs, other sellers' products bought with ours | once a month |
| `inv` | Stock: the totals, the SKUs out of stock that still sell, the low ones (under 21 days), 30 of each — from Sellora's copy of the ERP's stock (11b-6, below) | once an hour |

A report is asked in one run and collected in a later one. The state is cache `amzWip`. Each brand's figures keep their
last good copy when a report fails; the error is kept beside them (`trErr`, `ageErr`, …).

**Reused, not copied:** `trafficCreate_` (`modules/ads/weekly.ts`, batch 6), `ageCreate_` / `agePoll_`
(`modules/inventory/age.ts`, batch 4), and Vansh's `baCreate_` / `sqpAllCollect_` / `basketAsk_` / `basketAll_` /
`baPeriodWindow_` (`modules/listing/reports.ts`).

**Reads only.** `createReport` for the four report types (Amazon only builds a file; all four are on the read-only
list), `getReport`, `getReportDocument`, and the file's download.

**`inv`: from Sellora's copy of the ERP's stock (11b-6, 11 Dec; decision B done).** Apps Script reads the inventory
sync's per-SKU snapshot (Firestore `inv_<b>`, `invReadSet_`). Sellora reads its own copy of the same set: one row per
brand in `sellora.erp_stock` (`{ idx, rows }`), made every hour by `sellora erp-copy` from the ERP's endpoint (Vansh's
`ERP_SYNC`). The live job reads only that copy (`liveStock_`, through the timer's deps), never the ERP's endpoint.
`liveAmzInvFrom_` is Apps Script's `liveAmzInv_` line for line, without its read. Odd behaviour kept:
- Every column is looked up BY NAME in `idx.cols` (the monthly "Rec." columns move the others). A column that is missing
  counts as 0 (or empty text); a value that is not a number counts as 0.
- `out`: fulfillable 0 or less and sold in the last 30 days, most sold first. `low`: still in stock, sold, and 0 < days
  of stock by air < 21, fewest days first (then most sold). 30 of each. Only the row's days of stock are rounded; of the
  totals only the 90-day sales amount (`l90amt`).
- `at` is the ERP's own time (`idx.at`), 0 when it has none.
- A brand that was never copied (no row) has no rows: the answer is nothing, so `inv` keeps its last copy (the one
  mirrored from Apps Script) and `invErr` is empty, as Apps Script with no rows.
- A read that fails: `invErr` (its first 200 characters). With no database on the server it says "no stock copy on this
  server: Sellora's database is not set up here (sellora.erp_stock)". `inv` keeps its last copy.
- At most once an hour (`invReadAt`). The figures can be up to about two hours old (an hourly copy, read hourly).
- `amzPage` is written only when something in it changed that run (new figures, a report collected), as in Apps Script.
  A failed read alone is not saved: its `invErr` and `invReadAt` show up with the next write, and the next run reads again.
- A side run reads the same real `sellora.erp_stock` as a live run: it is a copy of the ERP's data, not one of the job's
  caches (the job never writes it).

## Side runs by hand (11b-5)

Until the switch, Sellora's live job runs only by hand, as a **side run** (`side_` copies), to compare with Apps Script.
A side run uses the same Amazon keys as Apps Script's live job, so it must never run at the same time as one (shared rate
limits and report quotas).

**The quiet gap.** Apps Script's run every 15 minutes writes cache `recent` part-way through. A side run goes only when
Apps Script's `?cache=recent` (asked read-only) was written **4 to 8 minutes ago**: that run is over (the steps after
`recent` take under 4 minutes) and the next one is at least 7 minutes away. Otherwise it is refused, and says why. The
check is made before **every** run, not only the first, and a side run goes at most once per Apps Script run.

**12-0: and Apps Script's run has stopped writing.** It writes `monthWip` and `amzWip` AFTER `recent` (its
`liveSnapshotJob`: the months report, then MSI). So inside those 4 to 8 minutes the check also reads Apps Script's
`?cache=amzWip` and `?cache=monthWip` (read-only), **waits 2 minutes, reads them again** (and `recent`): the gap opens
only if neither changed AND it is still 4 to 8 minutes after that same `recent`. Still changing → refused, naming which
one; `--until-done` keeps checking (a check a minute) and takes the next gap that is quiet. In practice a run starts 6 to
8 minutes after `recent`. Ctrl-C during the 2-minute wait stops at once.

**One side run at a time**, of any job: the same 15-minute slot as the ads timers (`side-run` in `job_cursor`).

| What | How, on the droplet |
|---|---|
| First, once: Apps Script's own `LIVE_ADS_*` / `LIVE_ADSB_*` into the side state (11b-2) | `sellora adsjobs state:copy LIVE_ADS_SP --side` (paste, Ctrl-D), the same for `LIVE_ADS_CPC`, `LIVE_ADSB_SP`, `LIVE_ADSB_CPC` |
| One run now (in a quiet gap) | `sellora adsjobs live` |
| A fresh months pass, then a run in each quiet gap until it is done | `sellora adsjobs live --reset --until-done` (foreground; Ctrl-C stops politely; the same command again carries on) |
| What it did | `sellora adsjobs status` (the snapshot's time, where the months pass is) |
| Compare with Apps Script | `sellora parity --side batch-11` |

- **`--until-done`** waits for the next quiet gap before each run: a check a minute, at most 30 minutes each time (also
  for the first run). It stops when today's months pass (Pacific) is done, or when no new gap came in 30 minutes (Apps
  Script stopped).
- **`--reset`** starts a fresh months pass (Sellora only: Apps Script has no such action). Without it a side run sees
  Apps Script's finished pass of today (the mirror's `monthAsin`) and reads nothing. It also keeps a side run from carrying
  on Apps Script's own half-done pass (the mirror's `monthWip`): that pass counts rows of Apps Script's workbooks, and
  Sellora's orders need not be in the same rows. LIVE it resets the real `monthWip` (switch day, step 6).
- **`--force`** skips the gap check and the one-at-a-time slot (then `--until-done` waits the usual 10 minutes). Only when
  you are sure Apps Script's job is not running.

**Parity: `sellora parity --side batch-11`** compares Apps Script's `?cache=<name>` with Sellora's `?cache=side_<name>`
for `daily` (the nightly's, 11a), `recent`, `adsDay`, `monthAsin` and `amzPage`. Both copies must be for the
same day, else nothing is compared:

- `adsDay` has no `at`: its day is its newest day;
- `monthAsin`'s day is its `day` (the Pacific day of the pass), not when it ended;
- the others: the date of their `at`.

Ignored: `at` (when each copy was written) and, in `amzPage`, when each side collected each report (`trAt`, `trLyAt`,
`ageAt`, `sqpAt`, `baskAt`) and the inventory (`inv`, `invErr`, `invReadAt`: each side reads its own copy of the ERP's stock, at its own time). Each side
asks Amazon for its own reports, so the newest days can differ a little (late orders, attribution).

**Switch day:** `docs/runbook.md`, "liveSnapshotJob". It moves with the page (after the freeze), together with `live:yoy`
and `lads:put` / `lads:drop`, by the commit that sets `LIVE_PAGE_READS_SELLORA = true`.

## Not here (decision 8a)

The Google Sheet itself stays in Apps Script until the page reads Sellora, after the freeze:

- `liveSnapshotSheet_`, `liveSnapshotWrite_`, and `liveMonthsPublish_`'s tab;
- the published CSV;
- `liveSnapshotSetup`;
- the stored values `LIVE_SHEET_ID` and `LIVE_MONTHS_GID`.

So the snapshot's `monthsGid` is `''` here.

## The hold: `LIVE_PAGE_READS_SELLORA = false`

`live.html`, `channels.html` and Sellora-Backend's backfill read the published sheet, and only Apps Script's run writes
it. So the job never goes LIVE, even with every name in `MIRROR_SKIP`, until the commit that moves the page to Sellora
sets this to `true`. `sellora adsjobs status` says so (WAITING). Until then, side runs are by hand only.

## Vansh's sales functions: reused, not copied

`liveYoy_`, `liveRange_`, `liveHist_`, `liveMetrics_` and the others (`modules/sales/live.ts`) read the real names. The
side view (`liveSalesDeps` in `deps.ts`) hands them the timer's naming instead:

- **Live:** the real names.
- **Side:**
  - a cache is read from its side copy, or from the real (mirrored) copy while there is no side copy yet;
  - a cache write goes to the side copy;
  - a stored value is read and written as `side_<NAME>`.

None of Vansh's files change.

## Odd behaviour kept

1. A part that fails is only logged, as Apps Script's `console.error`: no mail. The ad parts' failures are swallowed in
   Apps Script (their own stored values keep the error). Here they are logged too, and listed in the run's `errors`.
2. `yoyErr`, `rangeErr`, `recentErr` and `histErr` hold the first 200 characters of the error, in the
   snapshot itself, as in Apps Script.
3. The snapshot keeps Apps Script's field order:
   `asOf, day, ly, lw, from, to, brands{SP, CPC}, recentErr?, hist | histErr, monthsGid` (`shopCpcErr` (gone 19 Dec 2026: no Shopify)).
   `asOf` is taken after both brands are done.

4. The live report names carry the time in milliseconds (`live-sp-SP-1796688000000`; the archive's `liveback-…`), so
   Amazon never hands back an older identical report as a "duplicate".
5. A live report still building after 90 minutes counts as stuck and is asked again; in the archive, after 3 hours it is
   dropped and asked again on the next run.
6. Until it is collected, a live report is left alone: a type still building is not asked again in that run. A failed
   report (`report FAILED: …`) or one whose status can't be read (`read: …`) is asked again at once.
7. In the archive:
   - a failed report marks **the day it was asked** as done;
   - a refused ask (`ask: …`, `no report id (…)`) marks **today** as done, so it isn't tried again until tomorrow;
   - a status that can't be read (`read: …`) is asked again on the next run;
   - a collected report is not followed by a new ask in the same run.
8. Amazon's own figure replaces an uploaded one (`lads:put`): that type comes out of the day's `u` marks, and an empty
   `u: {}` stays.
9. The archive rounds spend and sales to cents per type. `LIVE_ADS_<b>` keeps them unrounded; `liveAdsRead_` rounds the
   three types' total.
10. Errors keep their first characters: 140 in `LIVE_ADS_<b>`, 160 in `LIVE_ADSB_<b>`, 120 / 160 for a failed report's
    reason.
11. `LIVE_ADS_<b>` without `t` (the Products-only shape of the first day) or that isn't JSON starts afresh as `{ t: {} }`.
12. A row with no date is left out of the fold.
13. – 15. (gone 19 Dec 2026: no Shopify): they were about `shopCPC`'s walk back, its time limits and errors.
16. `recent`: a brand's days are replaced whole by the 7 just read (an older day drops out, and the nightly's figure
    stands for it). A brand that fails or answers nothing keeps its last days. Other keys in `d` are kept, except an old
    `SHOP` (dropped since 19 Dec 2026).
17. (gone 19 Dec 2026: no Shopify): `recent`'s Ridhi store (`SHOP`).
18. `recent`'s errors are `SP: …` and `CPC: …`, 120 characters each, joined with ` · ` (`''` when none). The
    cache is written even when every read failed.
19. (gone 19 Dec 2026: no Shopify): the Shopify token checks.
20. `at` is when the cache was written (ISO text); `to` is yesterday, Pacific.
21. `liveCached_`'s six-hour cache (Amazon's answers for windows that are over) is shared by the routes, side runs and
    live runs, like Apps Script's one script cache. It holds Amazon's own figures, not state. So a brand whose Sales API
    fails can still get its `range` (and last year) from the cache, with only `yoyErr`.
22. The months pass starts once a day (Pacific), after the last one finished. A pass still running at midnight
    finishes first, and keeps the day it started (`monthAsin.day`); the next pass then starts at once.
23. A pass or a finished report of another version (not `v: 2`) is thrown away and built again.
24. 15,000 rows at a time. The minute is checked before each slice, so a run can read one slice past it.
25. The month is the order date's month in **UTC** (`yyyy-MM`), as in Apps Script; the day the pass is for is Pacific.
26. An order is counted when its Order ID differs from the line before. The lines of one order sit together, so it
    counts once per SKU, once per ASIN and once per brand-month. At a run's end the SKU and ASIN marks are cleared, but
    not the brand-month one: an order cut across two runs counts once more for its SKU and ASIN only.
27. Sales are rounded to cents at each line, not at the end.
28. A line with no Order ID adds its sales and units, but no order.
29. A SKU keeps the last non-empty ASIN read for it.
30. The finished report lists SKUs sorted as text; `monthWip` is then written as `{}`.
31. The months copy is written only when its stamp (`at | adsAt | book:row | amz.at`) moves: a run where nothing moved
    writes no row.
32. Brand Analytics is asked for the month before last, by UTC months (`baPeriodWindow_('MONTH', 1)`), so its month
    moves on at midnight UTC on the 1st.
33. A report still building is left for 6 hours from its ask, then given up with `report took too long`. A failed report
    (FATAL, CANCELLED) gives its status as the error. Either way it is not asked again until its next day (or month),
    and the error is stored only when something else in that run changed `amzPage` (Apps Script writes the page only
    then).
34. Any error while asking or collecting (a 429 or 500 on a status read, a failed download) gives the task up until its
    next day or month: no retry. A refused ask shows its error at once.
35. A traffic report whose status has no name is read as an empty report (Apps Script's `{ wait: '' }` is false).
36. The 100 seconds are checked before each task and each brand's inventory read: the rest wait for the next run.
37. The download's HTTP code is not checked: an error page is read as the report (and fails as JSON).
38. Traffic: days sorted by date; a child ASIN (else the parent), upper-cased, sums its rows; Buy Box % weighted by page
    views; unit session % = units ÷ sessions × 100; cents at the end; `nAsins` counts every ASIN before the top 60.
39. Search Query Performance per query: the largest volume and market figures over the ASINs, the sums of ours; the top
    40 by orders (then volume), and the 20 biggest with no order. Market Basket: the first 20 pairs and gaps as
    `basketAll_` gives them, titles cut to 80 characters.
40. `inv` is read at most once an hour. The hour (`invReadAt`) and `invErr` are stored only when something else changed
    `amzPage`.
41. Errors keep their first characters: 300 for a report, 200 for the inventory.
42. The oldest of the three ad types' times is the ad figures' "fresh as of" time (`liveAdsRead_`, Vansh's, reads
    `LIVE_ADS_<b>` as this job leaves it).
43. The snapshot's `monthsGid` is `''` here: Sellora has no sheet (`LIVE_MONTHS_GID` stays Apps Script's).

**Sellora-only:**

- The snapshot is written only once every part in it is built, so the table never gets a half-made snapshot. From
  11b-3 every part of it is built, so every run writes it.
- The side-run gate (the quiet gap), `--until-done` and `--reset` are Sellora's by-hand tools. Apps Script has none.
- The traffic report's download, `liveAmzDoc_`, sits in `modules/ads/timers/report-doc.ts` (no file in `modules/sales`
  may fetch by itself).
