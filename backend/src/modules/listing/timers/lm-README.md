# lmTick — the Listing cache timer (batch 12a, Vishesh)

ListingMatch.gs `lmTick`, moved to Sellora. It keeps Amazon's own listing data for every Sellora Listing screen: the
cache `lmMeta`, the part tabs `lmListings_<b>_<P>_<i>` and `lmCatalog_<b>_<P>_<i>`, and the daily A+ read `lmAplus_<b>`
(store `lm` in `sellora.cache_doc`, where `?cache=` reads them). It reads Amazon only: reports, Listings Items, Catalog
Items and A+ content. Nothing it does changes anything at Amazon.

Vansh's timers in this folder (`apm.ts`, `kws.ts`, `style.ts`, batches 12b–12d) are his. This file and `lm*.ts` are mine.

## Files

| File | What |
|---|---|
| `lm-core.ts` | the constants, `LM_STATE` (`lmState_`, `lmSave_`), the error and note lines, the time helpers, the tab and scratch names |
| `lm-reports.ts` | step 1 of a full pass (12a-2): the three reports (`lmReports_`, `lmAsk_`, `lmCollect_`, `lmDoc_`, `lmRepRetry_`, `lmReportsIn_`) and the SKU list (`lmSkuList_`) |
| `lm-read.ts` | steps 2 and 3 (12a-3): every SKU from Listings Items (`lmItems_`, `lmItem_`) and every ASIN from Catalog Items (`lmCatalogStep_`, `lmAsinsRead_`, `lmCatRead_`, `lmCat_`, `lmPathOf_`, `lmIsAsin_`); `lmListingDeps` hands Vansh's `limgSp_` / `limgSeller_` what they need |
| `lm.ts` | the tick (`lmTick` / `lmTick_`: the order), a full pass's step (`lmFullStep_`), the rate (`lmTimer_`, `lmRate`), the script minutes (`lmUsageAdd_`), `--reset` (`lmRunNow`), `--aplus-now` (`lmAplusNow`), the screen's summary and `LM_TIMER` |

## Built in 5 commits

| Commit | Parts |
|---|---|
| 12a-1 | the shell: the order, `LM_STATE`, `lmPlanFull_`, the lease `job:lm`, the rate (`LM_TIMER_MIN` 5 / 10), `lmUsageAdd_`, `--reset`, `--aplus-now`; held |
| 12a-2 | the reports and the SKU list: `lmReports_`, `lmReportsIn_`, `lmSkuList_` |
| 12a-3 | Listings Items and Catalog: `lmItems_`, `lmCatalogStep_` |
| 12a-4 | writing the caches: `lmWrite_` … `lmFinishFull_` |
| 12a-5 | the light pass and the daily A+ read; the side-run check, parity, the switch-day steps |

A part not built yet is `null` in `LM_PARTS`: the tick skips it and names it in its note ("not built yet: …"), and the
timer stays WAITING, even with all its names in `MIRROR_SKIP`. It never goes live half-made.

## How it runs here

- Job `lm` in the ads timers' list (`modules/ads/timers/jobs.ts`), by hand `sellora adsjobs lm [--until-done] [--reset]
  [--aplus-now]`. A run by hand without its names in `MIRROR_SKIP` is a SIDE RUN: it writes `side_` copies only
  (`side_LM_STATE`, `side_lmMeta`, …, scratch job `side_lm`).
- It needs both brands' SP-API logins and the database. It needs no Ads login, so it runs on a server that has none.
- **The rate.** Apps Script swaps its trigger: every 5 minutes while a full pass runs, else every 10. It keeps the rate in
  `LM_TIMER_MIN`. Here the job is scheduled every 5 minutes, and a scheduled run goes only on the minutes `LM_TIMER_MIN`
  gives (10: at :00, :10, :20 …). A run that is not its minute does nothing and says so ("not this minute: …"). A run by
  hand always goes. A run that does nothing is not counted as a tick in `LM_USAGE`.
- The lease: the runner's `job:lm`, 7 minutes (Apps Script's own `LM_LEASE`). A tick works at most 4.5 minutes.

## Odd behaviour kept (as Apps Script)

- `LM_STATE` is trimmed past 8,800 characters (the oldest errors, then the oldest notes go first). Script Properties hold
  9 KB a value; `job_cursor` has no such limit, but the trimming is kept so `LM_STATE` is the same in both places.
- The script minutes (`LM_USAGE`: today's minutes, runs, the longest run, gaps of over 25 minutes between two ticks) are
  counted as Apps Script does. The daily limit beside them (`lmDailyLimit_`: 90 or 360 minutes, from the account's kind)
  is Apps Script's. Sellora has no such limit, so it is shown on the screen only.

- **The reports (12a-2).** A report Amazon has not finished after 50 minutes is asked for again; a report that fails is
  asked again up to 3 times, then given up. Without the All Listings report the brand is 'gave' for this pass: nothing of
  it is touched and the cache keeps the last good data. A Suppressed listings report that ends CANCELLED means "none
  suppressed" (Amazon cancels a report with nothing in it). An All Listings report with no listings is a failure, never
  "no listings". A report whose first line does not contain "sku" counts as "came back without its header row" (any
  first line that contains "sku" counts as the header).
- **The FBA stock report** comes through Inventory's own `ageCreate_` / `agePoll_` (batch 4), which keep only the 3,000
  SKUs with the most ageing stock: a SKU past those has no stock number from this pass.
- The reports wait in scratch `lmScr_<b>_R` (one piece, the last copy kept) until the write; the SKU list in `lmScr_<b>_K`.
  Before the All Listings report is in, the SKU list is the last pass's (the SKUs in `lmMeta`'s part tabs); the very first
  pass waits for the report.

- **Listings Items and Catalog (12a-3).** 20 SKUs a call, 250 ms apart (Amazon allows 5 calls a second); 20 ASINs a call,
  600 ms apart (2 a second). Both calls are READS (`searchListingsItems`, `searchCatalogItems` on the read-only list).
  - Amazon slowing us down (429, after `limgSp_`'s own three waits of 1.5, 3 and 4.5 seconds) ends this tick's reading:
    the next tick goes on from there. Any other failure is tried again on the next two ticks; after 3 tries those 20 are
    skipped and keep their last good data at the write. No answer at all (the network) → next tick.
  - A SKU Amazon does not return is left out: it keeps its last good data at the write.
  - The reading is written to scratch in pieces of 1,200,000 characters (`lmScr_<b>_L` / `_C`, piece n = Apps Script's tab
    `lmScr_<b>_L_<n>`); a full piece is written and the reading goes on in the same tick. A piece that cannot be written
    is read again. No call starts with 40 seconds or less left in the tick.
  - The catalog starts once the SKU list is read, before the report is in. Its ASIN list (`lmScr_<b>_A`) is every ASIN
    of the listings read so far, and of the All Listings report once it is in. A parent ASIN that Amazon names joins the
    end of the list and is read in the same pass, in the batch it falls in. The catalog is finished only once the
    listings are.
  - The report's new SKUs (not in the last pass's list) are added to the SKU list once the report is in, and read after.
  - If a scratch piece the reading needs is gone (the SKU list, the report, the ASIN list), that step starts again and
    says so in `LM_STATE`'s errors.
  - An error line in `LM_STATE` keeps 180 characters: a long one ("no answer" names the whole address) loses its end.
  - A catalog attribute with only its language tag (no value) is kept as `[object Object]` in the entry's values
    (`attrVal_` hands back the entry itself).
  - The seller id: the setting `SP_SELLER_ID` / `CPC_SELLER_ID`, else the stored one, else asked of Amazon once (a fee
    estimate, a read) and kept, as the listing routes do (Vansh's `limgSeller_`). A side run reads the stored one and keeps
    what it learns under `side_` only.

## Not ported

The editor tools `lmSetup`, `lmStop`, `lmStatus` (its lines are the screen's summary), `lmSku`, `lmCheck`, `lmAplus`,
`lmAplusCheck`, `lmQuota_`, `lmUsageLog_`. `lmBook_` has no twin: the database is in the timer's needs.
