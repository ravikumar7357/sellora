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

## Not ported

The editor tools `lmSetup`, `lmStop`, `lmStatus` (its lines are the screen's summary), `lmSku`, `lmCheck`, `lmAplus`,
`lmAplusCheck`, `lmQuota_`, `lmUsageLog_`. `lmBook_` has no twin: the database is in the timer's needs.
