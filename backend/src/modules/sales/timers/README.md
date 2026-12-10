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
| 11b-2 | The ad parts: `liveAdsTick_`, `liveAdsBackTick_` | to do |
| 11b-3 | The snapshot: `liveYoy_`, `liveRange_`, `liveHist_` (Vansh's functions, reused), `liveShopCpcTick_`, `liveRecentTick_` | to do |
| 11b-4 | `liveMonthsTick_`, the months copy, `liveAmzTick_` (MSI) | to do |
| 11b-5 | The side-run gate (Apps Script's quiet gap), `--until-done`, `--reset`, parity `--side batch-11`, the switch-day steps | to do |

## Files

| File | What |
|---|---|
| `job.ts` | The job: the parts in Apps Script's order (`LIVE_PARTS`, `LIVE_ORDER`), the snapshot (`liveSnapshot_`), where the live page's rows go (`livePut_`), the hold (`LIVE_HOLDS`), the timer (`LIVE_TIMER`) |
| `deps.ts` | What each part is handed (`LiveCtx`), and the side view of Vansh's sales functions (`liveSalesDeps`) |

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

**Sellora-only (it matters only while parts are missing):** the snapshot is written only once every part in it is
built, so the table never gets a half-made snapshot.
