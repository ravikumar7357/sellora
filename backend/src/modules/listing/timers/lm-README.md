# lmTick — the Listing cache timer (batch 12a, Vishesh)

ListingMatch.gs `lmTick`, moved to Sellora. It keeps Amazon's own listing data for every Sellora Listing screen: the
cache `lmMeta`, the part tabs `lmListings_<b>_<P>_<i>` and `lmCatalog_<b>_<P>_<i>`, and the daily A+ read `lmAplus_<b>`
(store `lm` in `sellora.cache_doc`, where `?cache=` reads them). It reads Amazon only: reports, Listings Items, Catalog
Items and A+ content. Nothing it does changes anything at Amazon.

Vansh's timers in this folder (`apm.ts`, `kws.ts`, `style.ts`, batches 12b–12d) are his. This file and `lm*.ts` are mine.

## Files

| File | What |
|---|---|
| `lm-core.ts` | the constants, `LM_STATE` (`lmState_`, `lmSave_`), the error and note lines, the time helpers, the tab and scratch names, what runs next (`lmNextRun_`) |
| `lm-reports.ts` | step 1 of a full pass (12a-2): the three reports (`lmReports_`, `lmAsk_`, `lmCollect_`, `lmDoc_`, `lmRepRetry_`, `lmReportsIn_`) and the SKU list (`lmSkuList_`) |
| `lm-read.ts` | steps 2 and 3 (12a-3): every SKU from Listings Items (`lmItems_`, `lmItem_`) and every ASIN from Catalog Items (`lmCatalogStep_`, `lmAsinsRead_`, `lmCatRead_`, `lmCat_`, `lmPathOf_`, `lmIsAsin_`); `lmListingDeps` hands Vansh's `limgSp_` / `limgSeller_` what they need |
| `lm-write.ts` | step 4 (12a-4): the caches — the part tabs and `lmMeta` (`lmWrite_`, `lmMerge_`, `lmOldPart_`, `lmDropNew_`, `lmJoin_`, `lmStale_`, `lmSup_`, `lmCounts_`) — and the end of a pass (`lmFinishFull_`) |
| `lm-light.ts` | the light pass (12a-5): the listings changed since the last pass (`lmLight_`, `lmChanged_`), written into the parts that hold them (`lmUpdateParts_`) |
| `lm-aplus.ts` | the daily A+ read (12a-5): `lmAplusDue_`, `lmAplusPlan_`, `lmAplusStep_`, the documents (`lmAplusDocs_`), their ASINs (`lmAplusAsins_`), the tab (`lmAplusWrite_`), a read given up (`lmAplusGave_`) |
| `lm.ts` | the tick (`lmTick` / `lmTick_`: the order), a full pass's step (`lmFullStep_`), the rate (`lmTimer_`, `lmRate`), the script minutes (`lmUsageAdd_`), `--reset` (`lmRunNow`), `--aplus-now` (`lmAplusNow`), the side-run check (`lmAppsScriptDone`, `lmLatestDue_`), the screen's summary and `LM_TIMER` |

## Built in 5 commits

| Commit | Parts |
|---|---|
| 12a-1 | the shell: the order, `LM_STATE`, `lmPlanFull_`, the lease `job:lm`, the rate (`LM_TIMER_MIN` 5 / 10), `lmUsageAdd_`, `--reset`, `--aplus-now`; held |
| 12a-2 | the reports and the SKU list: `lmReports_`, `lmReportsIn_`, `lmSkuList_` |
| 12a-3 | Listings Items and Catalog: `lmItems_`, `lmCatalogStep_` |
| 12a-4 | writing the caches: `lmWrite_` … `lmFinishFull_` |
| 12a-5 | the light pass and the daily A+ read; the side-run check, parity, the switch-day steps |

Every part is built (12a-5). A part not built is `null` in `LM_PARTS` (only in tests now): the tick skips it and names it in its note ("not built yet: …"), and the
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
- **A side run waits for Apps Script.** It goes only once Apps Script's latest due full pass has finished (12:30 for the
  13:00 pass, 17:30 for the 18:00 one, before 12:30 yesterday's 17:30). It reads that from Apps Script's own `lmMeta`
  (`?cache=lmMeta`, read-only): `lastFull` started at or after that time, and finished. Else it is refused ("Apps Script's
  full pass due … has not finished yet"); `--force` skips the check. `--until-done` stops once no full pass, no reset, no
  A+ read and no A+ read due is left (so after 13:00 a side run also reads A+, for parity).
- Apps Script's `apmTick` (AplusModules.gs) reads `lmMeta` and `lmAplus_<b>`, and `aiLearnStyleTick` (ListingAI.gs) reads
  `lmMeta` and the part tabs, all from Apps Script's own spreadsheet. So `lmTick` moves on the same day as those two
  (Vansh's 12b, 12d), or after them — never before (docs/runbook.md "Listing cache timer (lmTick)").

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

- **Writing the caches (12a-4).** Per brand, once its reports are in and its listings and catalog are read:
  - A SKU goes to part `lmHash_(SKU) % P`, an ASIN to `lmHash_(ASIN) % P` (Sellora's Listing screens use the same sum:
    "h31" in `lmMeta`). P is the last pass's number of parts, or one part for every 250 SKUs (ASINs) if that is more.
  - A part that would pass 1,000,000 characters (Apps Script's 25 cells of 40,000; `sellora.cache_doc` has no such
    limit, the rule is kept so the tabs are the same) lays the brand out again in twice the parts, under new tab names,
    and says so in `LM_STATE`'s notes ("Ridhi: listings laid out in 6 parts"). P only grows (up to 512).
  - `lmMeta` names the new parts only once all of them are written (it is read again just before, so the other brand's
    parts are kept). The scratch of the brand goes then.
  - **Kept, not deleted (the one difference).** Apps Script deletes the tabs of an older layout once `lmMeta` names the
    new ones, and the parts already written of a layout that turned out too small. `sellora.cache_doc` has no delete,
    so here such a tab stays as it was and the log says so ("an older layout's tab is kept"). No `lmMeta` names it, so
    no screen reads it; a later pass with the same layout writes over it. A delete in core is proposed to Vansh.
  - A listing's record is this pass's read, else the last good one marked `stale: 1`, else `noRead: 1` (Amazon has never
    returned it). The report's facts (status, quantity, price, channel) are always this pass's. A Suppressed listings or
    FBA stock report that was given up leaves the last pass's facts, marked `fypStale` / `fbaStale`.
  - "Suppressed" (`sup`): a status that is BUYABLE without DISCOVERABLE; else an issue whose enforcement action is
    SEARCH_SUPPRESSED or LISTING_SUPPRESSED; else the Suppressed listings report. An ERROR alone never is. The counts'
    `supReport` is everything Amazon's report lists, also a listing suppressed for one of the other reasons first;
    `supEnforced` is there only when at least one listing is suppressed by enforcement.
  - Only the ASINs of the report's SKUs and their parents are written: a SKU gone from the report takes its catalog
    entry with it. An ASIN the catalog did not return this pass keeps its last entry, marked `stale: 1`.
  - A write goes on only while more than 30 seconds of the tick are left; the next tick goes on from the part it reached.
    A write that fails ends the tick for both brands (the error in `LM_STATE`); the next tick writes that part again.
- **The end of a pass (`lmFinishFull_`).** `lmMeta` gets `kind: 'full'`, `lastFull` (the brands done and the brands given
  up), the pass's last 8 errors and last 6 notes, and what runs next. A brand given up (its All Listings report failed 3
  times) keeps its last parts and counts, and an alert goes out (`jobAlert_`: mailed only with `JOB_MAILS` or
  `MAIL_OUT` = 1, else only logged; the pass never waits for the mail; a side run alerts too, as `matchTick` does). If
  `lmMeta` cannot be written then, the error goes to `LM_STATE` and the pass is over all the same. The light passes start from the moment the full pass started.

- **The light pass (`lmLight_`).** 09:00–21:00, 15 minutes or more after the last pass, when no full pass and no A+
  read is under way. Per brand it asks Amazon for the listings changed since the last pass, from 5 minutes before it
  (`LM_LIGHT_OVERLAP_MS`), oldest change first, 20 a page, at most 200 (`LM_LIGHT_MAX`); then their catalog entries.
  - Only the parts that hold a changed SKU are read and written. A part that will not read is left alone, never replaced.
  - A light-pass record keeps the last full pass's report facts and stock (`rs`, `qty`, `price`, `ch`, `rAt`, `fyp`,
    `fba` and their `…Stale` marks); everything else is Amazon's Listings answer now. `sup` is worked out again.
  - More than 200 changed: the next light pass goes on from the last listing read (its change time + 5 minutes; asking
    from 5 minutes before that again, so a listing may be read twice). Else the next one asks from this one's start.
  - Amazon will not take the question (400 on its FIRST page only): the 200 listings read longest ago instead, by SKU
    (`how: 'oldest 200'`). A failed page of those is skipped without an error line.
  - Any other failure: the error line ("Ridhi light pass: …"), and the brand asks again from the same time next pass
    (what was read on the earlier pages is dropped). A catalog page that fails: those entries keep their last read.
  - `lmMeta` says `kind: 'light'`, `lastLight` (what each brand read and how), `finishedAt` / `upTo` of the light pass;
    `lastFull` stays the full pass's. A brand with no part tabs yet is skipped (not named in `lastLight`).
- **The daily A+ read (`lmAplusStep_`).** Once a day after today's 13:00 full pass was started (from 13:00, and once
  `lmMeta` exists), or at once with `--aplus-now`; never while a full pass runs. Every document page by page, then each
  document's ASINs page by page, into `lmAplus_<b>` (by document, and by ASIN unless that makes the tab too big:
  Sellora works the ASIN map out from the documents then). `lmMeta.aplus[b]` says when, with the counts.
  - The scratch `lmApScr_<b>` is not dropped when a full pass starts (only `lmScr_*` is).
  - The note counts every document Amazon LISTED ("Ridhi 5 documents"), a deleted one too; the tab leaves a deleted
    one out (its ASIN list answered 404), so its `nDocs` can be smaller.
  - The document list: 403 = no access to the A+ Content API, given up at once; any other code 3 times in a row = given
    up (one try a tick); 429 (after the SP-API's own waits) = next tick, no try counted.
  - A document's ASIN list that fails 3 times keeps that document's last good list (`as: 1`); with none, it counts as
    `partial`. Out of time inside a long ASIN list: that document is read again next tick, from its first page.
  - An answer that cannot be right is a failed read, not "no A+": no documents while the last read had some, or approved
    documents with no ASIN on any. Then and on any give-up the last good tab stays, and `lmMeta.aplus[b]` keeps its
    counts with `stale: 1`, `err` and `triedAt`.
  - A read that keeps failing (6 failed ticks, e.g. the tab cannot be written, or 3 hours after it started) is given up
    for today for every brand not done, so the light passes are not held back all day. Tomorrow's read tries again.

## Not ported

The editor tools `lmSetup`, `lmStop`, `lmStatus` (its lines are the screen's summary), `lmSku`, `lmCheck`, `lmAplus`,
`lmAplusCheck`, `lmQuota_`, `lmUsageLog_`. `lmBook_` has no twin: the database is in the timer's needs.
