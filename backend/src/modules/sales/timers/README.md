# The live job (`liveSnapshotJob`): batch 11b, Vishesh

Apps Script's `liveSnapshotJob` (SalesLive.gs) runs every 15 minutes. It builds everything the live page (`live.html`)
shows: today against last year, the ad figures, the daily ad archive, CPC's Shopify days, the last days read again in
full, the month-by-product report and the MSI tab.

Here it is the timer **`live`**. It runs through the same runner, lease, live-or-side rule and by-hand command as the
ads timers (`backend/src/modules/ads/timers/`). By hand on the droplet: `sellora adsjobs live`.

It is built in 5 steps. Each step is pushed on its own, and the job stays **held** the whole time.

| Step | What | State |
|---|---|---|
| 11b-1 | The store for `sellora.live_snapshot` (core) and the job's shell: the parts' order, each part in its own try, the lease `job:live` (7 minutes), the hold, its `writes` | done (10 Dec) |
| 11b-2 | The ad parts: `liveAdsTick_`, `liveAdsBackTick_`; a side run starts from Apps Script's own `LIVE_ADS_*` / `LIVE_ADSB_*`, copied in first | done (10 Dec) |
| 11b-3 | The snapshot: `liveYoy_`, `liveRange_`, `liveHist_` (Vansh's functions, reused), `liveShopCpcTick_`, `liveRecentTick_` | done (10 Dec) |
| 11b-4 | `liveMonthsTick_`, the months copy, `liveAmzTick_` (MSI) | to do |
| 11b-5 | The side-run gate (Apps Script's quiet gap), `--until-done`, `--reset`, parity `--side batch-11`, the switch-day steps | to do |

## Files

| File | What |
|---|---|
| `job.ts` | The job: the parts in Apps Script's order (`LIVE_PARTS`, `LIVE_ORDER`), the snapshot (`liveSnapshot_`), where the live page's rows go (`livePut_`), the hold (`LIVE_HOLDS`), the timer (`LIVE_TIMER`) |
| `deps.ts` | What each part is handed (`LiveCtx`), and the side view of Vansh's sales functions (`liveSalesDeps`) |
| `ads.ts` | The ad parts: `liveAdsTick_` (`LIVE_ADS_<b>`) and `liveAdsBackTick_` (`LIVE_ADSB_<b>`, cache `adsDay`) |
| `snapshot.ts` | The snapshot's parts: Vansh's `liveYoy_` / `liveRange_` / `liveHist_` as they are, `liveShopCpcTick_` (cache `shopCPC`), `liveRecentTick_` (cache `recent`) |

## The parts, in Apps Script's order

Each part runs in its own try, so one that fails never stops the others.

1. **The snapshot** (`liveSnapshot_`). For Ridhi, then CPC: `liveAdsTick_`, `liveAdsBackTick_`, `liveYoy_`, `liveRange_`
   (15 Nov – 1 Dec). Then `liveShopCpcTick_`, `liveRecentTick_`, `liveHist_`. The snapshot JSON is written last.
2. `liveMonthsTick_`: the month-by-product report, one slice of the orders per run.
3. `liveAmzTick_`: the MSI tab's data.
4. The months copy: the data `liveMonthsPublish_` copies into the sheet's `months` tab.

A part that isn't built yet is `null` in `LIVE_PARTS`. It is skipped, the run's note names it, and the job stays WAITING.

## Where it writes

- **The caches in `writes`:** `adsDay`, `shopCPC`, `recent`, `monthAsin`, `monthWip`, `amzPage`, `amzWip`.
- **Stored values:** `LIVE_ADS_<b>`, `LIVE_ADSB_<b>`, `LIVE_MONTHS_STAMP`.
- **The live page's two rows:**
  - **LIVE:** in `sellora.live_snapshot` (`snapshot`, `months`). Each write signals `table:live_snapshot`.
  - **SIDE:** in the cache documents `side_liveSnapshot` / `side_liveMonths`. A side run never writes the table.

A side run (by hand, while the job is not live) writes `side_` copies of the caches and stored values only. It never
touches a real name (`backend/src/core/jobs/live.ts`).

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
  week, the week by day, the ad figures `liveAdsTick_` stored a moment before, the brand's Shopify store, Meta.
- `liveRange_(b, 15 Nov, 1 Dec, 364)` for each brand: this year's Black Friday / Cyber Monday run against last year's.
- `liveHist_(day)` once, after `shopCPC` and `recent` are written, so it carries this run's.

What they answer goes into the snapshot as `brands.<b>.yoy`, `brands.<b>.range` and `hist`.

**`liveShopCpcTick_`** keeps CPC's Shopify store day by day (the nightly keeps Ridhi's store only). Every run reads the
last 3 days again (late orders, refunds) and one more 60-day slice further back, until 1 January of last year. Cache
`shopCPC`: `{ at, back: the oldest day read, d: { date: [sales, units, orders] } }`.

**`liveRecentTick_`** reads the last finished days again whole, because the nightly runs mid-afternoon of the day before
in Pacific time (its newest day is only part of a day). Amazon's Sales API by day for both brands, 7 days; Ridhi's
Shopify store, 3 days. Cache `recent`: `{ at, to: yesterday, d: { SP, CPC, SHOP: { date: [sales, units, orders] } }, err }`.
`liveHist_` lays it over the nightly's figures.

**Reads only.** Amazon: `getOrderMetrics` (`GET /sales/v1/orderMetrics`, on the read-only list since batch 5). Shopify:
`GET /orders.json` of the two stores, through `core/shopify`. Meta: `liveYoy_`'s own read, only when `META_TOKEN` is set.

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
2. `yoyErr`, `rangeErr`, `shopCpcErr`, `recentErr` and `histErr` hold the first 200 characters of the error, in the
   snapshot itself, as in Apps Script.
3. The snapshot keeps Apps Script's field order:
   `asOf, day, ly, lw, from, to, brands{SP, CPC}, shopCpcErr?, recentErr?, hist | histErr, monthsGid`.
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
13. `shopCPC`'s walk back stops at 1 January of **last** year, counted from today: on 1 January it moves on a year and the
    walk stops; the days already read stay. The slice that crosses 1 January is cut there. `shopCPC` is never trimmed.
14. A Shopify read has Apps Script's own time limit (90 seconds for `shopCPC`, 60 for `recent`'s store). A read cut
    short is left out whole. `shopCPC` is still written that run, with `back` as it was (today, on a first run).
15. A Shopify error in either of `shopCPC`'s reads writes nothing that run, not even the 3 days read before it. The
    snapshot's `shopCpcErr` says why.
16. `recent`: a brand's days are replaced whole by the 7 just read (an older day drops out, and the nightly's figure
    stands for it). A brand that fails or answers nothing keeps its last days. Other keys in `d` are kept.
17. `recent`'s Ridhi store (`SHOP`) is replaced even when it had no order in the 3 days (`{}`). Without `SHOPIFY_TOKEN`
    it is left as it was, with no error.
18. `recent`'s errors are `SP: …`, `CPC: …`, `SHOP: …`, 120 characters each, joined with ` · ` (`''` when none). The
    cache is written even when every read failed.
19. The checks look at the token only (`CPC_SHOPIFY_TOKEN`, `SHOPIFY_TOKEN`), like Apps Script's `prop_`. A store name
    that is missing shows up as the read's error (`CPC_SHOPIFY_STORE missing …`).
20. `at` is when the cache was written (ISO text); `to` is yesterday, Pacific.
21. `liveCached_`'s six-hour cache (Amazon's answers for windows that are over) is shared by the routes, side runs and
    live runs, like Apps Script's one script cache. It holds Amazon's own figures, not state. So a brand whose Sales API
    fails can still get its `range` (and last year) from the cache, with only `yoyErr`.

**Sellora-only:** the snapshot is written only once every part in it is built, so the table never gets a half-made
snapshot. From 11b-3 every part of it is built, so every run writes it.
