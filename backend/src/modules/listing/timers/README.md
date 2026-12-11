# The listing module's own timers: apm, kws, style (batches 12b–12d, Vansh)

Three Apps Script timers of the Listing screens, moved to Sellora. They run through the timers' shared plumbing
(`modules/ads/timers/jobs.ts`: the runner, a lease, the live-or-side rule, the by-hand command `sellora adsjobs <name>`),
which is Vishesh's and is used unchanged. `lm*.ts` and `lm-README.md` in this folder are Vishesh's (`lmTick`).

| Timer | File | Old code | Built |
|---|---|---|---|
| `apm` | `apm.ts` | AplusModules.gs `apmTick` | 12b |
| `kws` | `kws.ts` | KeywordScout.gs `kwsTick`, `kwsKick`, `kwscout:run` / `kwscout:status` | 12c |
| `style` | `style.ts` | ListingAI.gs `aiLearnStyle`, `aiLearnStyleTick` | 12d |

**Every Amazon call is a read** (on the read-only list in `core/amazon/writes.ts`, with a test). Nothing here changes
anything at Amazon.

## apm — the modules of every A+ document (12b)

Once a day, after the Listing cache's A+ read, it reads each A+ document with Amazon's `getContentDocument` and keeps,
per document, how many modules it has, their types, the sub-type and the content type, in `lmAplus_Mods_SP` /
`lmAplus_Mods_CPC`. The A+ Content screen counts the modules against the team's standard from it.

| | Apps Script | Sellora |
|---|---|---|
| When | a trigger every 15 minutes | the scheduler, every 15 minutes (only with `TIMERS=1` and live) |
| State | Script Property `APM_STATE` | `sellora.job_cursor` `APM_STATE` (side run: `side_APM_STATE`) |
| Output | tabs `lmAplus_Mods_<b>` in "Sellora Listing Cache" | `cache_doc`, store `lm`, the same names (side run: `side_lmAplus_Mods_<b>`, main store) |
| Never two at once | the script lock | the lease `job:apm`, 7 minutes |
| By hand | `apmNow()`, `apmStatus()` in the editor | `sellora adsjobs apm [--until-done] [--reset]` (`--reset` = `apmNow`); `sellora adsjobs status` |

**Live or side** (`core/jobs/live.ts`): it is LIVE only when `lmAplus_Mods_SP` and `lmAplus_Mods_CPC` are both in
`MIRROR_SKIP` (the mirror copies both from Apps Script until then). Otherwise a run by hand is a side run: `side_` names
only, and only after Apps Script's own module read of the day is done (for every brand that has an A+ read there, its
`lmAplus_Mods_<b>` is from today and not `partial`).

**What it reads** — `lmMeta` and `lmAplus_<b>` — is always read under the REAL names, live or side: the mirror's copy of
Apps Script's, or `lmTick`'s own once that is live. So a side run reads the modules of the same A+ read Apps Script used.
For a brand to be read, the mirror must have copied today's `lmMeta` (it runs every 15 minutes).

### Odd behaviour kept (the same as AplusModules.gs)

1. **It works only from 14:00** (script time), only when the brand's A+ read is from today, and only until today's read is
   done. `--reset` (`apmNow`) skips the hour and the "from today" check.
2. **A partial tab keeps the last finished time.** While a brand is half read, its tab is written with `partial: true` and
   the OLD `at` / `atMs` (empty and 0 the first time). `at` moves only when the brand is finished.
3. **A document that fails is tried on 3 ticks**, not 3 times in a row: each failure ends that brand's tick. After the
   third, it is given up for today and keeps what the last read had (`failed` counts it). A 404 removes the document.
4. **A 429 ends the brand's tick** (after `limgSp_`'s own three retries). It does not count as a try.
5. **A brand with no A+ read is marked done and gets no tab.** A brand whose A+ read is not from today is waited for,
   and keeps the day open: the other brand's `done` is remembered in `APM_STATE.run`.
6. **The budget is checked between documents**: a tick starts a brand only with 30 s left of its 4.5 minutes and a
   document only with 20 s left. `calls` counts every ask, also a failed one, for the whole day.
7. **If Amazon cannot be reached at all** (no login, no network) the tick fails and `APM_STATE` is not saved: the calls
   that tick made are not counted. The tabs of brands finished earlier in that tick stay written.
8. **Documents no longer in the A+ read are dropped only when a brand is finished**, not on a partial write.

### Where Sellora differs, on purpose

- **`apm` and `kws` can run at the same time.** Apps Script's one script lock was shared by `apmTick` and `kwsTick`, so
  they never overlapped; here each has its own lease. What keeps Amazon's limits safe: they call different Amazon
  operations, each with its own limit (A+ `getContentDocument`, about 10 a second; Catalog `searchCatalogItems`, 2 a
  second), and each timer keeps Apps Script's own pause between its calls (150 ms; 700 ms). On a 429, `limgSp_` waits and
  asks again 3 times, then the timer stops for that tick. Note: these calls go through `limgSp_`, as in Apps Script, NOT
  through core's token-bucket gateway (`core/amazon/gateway.ts`), which no timer uses today. The pages' own calls to the
  same operations (`lh:aplusdoc`, Product research) could already overlap the timers in Apps Script.
- **The tick's answer** (for `job_runs` and the by-hand screen) is new: which tabs it wrote, the day, and each brand's
  progress. Apps Script's tick returned nothing.
- **`apmInstall` and `apmStatus` are not ported**: the scheduler is the trigger; `sellora adsjobs status` shows the
  state's line.

### Parity

`sellora parity --side batch-12b` compares Apps Script's `?cache=lmAplus_Mods_<b>` with Sellora's
`?cache=side_lmAplus_Mods_<b>`, after `sellora adsjobs apm --until-done`. Ignored: when each document was read and the
tab finished (`at`, `atMs`) and `calls`. Both copies must be from the same day. A document Amazon failed on for one
side only shows as a difference (its modules are the previous day's there): compare again the next day.

### Switch day

In `docs/runbook.md`, "Listing timers (12b–12d)".
