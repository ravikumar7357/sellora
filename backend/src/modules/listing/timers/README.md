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

## kws — the bestseller keyword scout (12c)

Once a week (and when a person presses "Run now" on the Winning keywords screen) it searches Amazon's catalogue for each
of our product types (tablecloth, napkin, placemat, table runner, pillow cover, plus the extra ones Sellora found in our
listings, `KWS_EXTRA`), keeps the top 25 bestsellers that are not ours, and counts which words and 2–3 word phrases
their titles and bullet points use. It writes one cache, `kwScout` (store main), which the page reads through
`?cache=kwScout`.

| | Apps Script | Sellora |
|---|---|---|
| When | a trigger every hour; a run every 7 days, or after "Run now" | the scheduler, every hour (only with `TIMERS=1` and live) |
| State | Script Properties `KWS_STATE`, `KWS_EXTRA` | `sellora.job_cursor` `KWS_STATE`, `KWS_EXTRA` (side run: `side_KWS_STATE`, `side_KWS_EXTRA`) |
| Output | tab `kwScout` in the nightly cache spreadsheet | `cache_doc`, store `main`, `kwScout` (side run: `side_kwScout`) |
| Never two at once | the script lock (shared with `apmTick`) | the lease `job:kws`, 7 minutes |
| Amazon login | Ridhi's (`setBrand_('SP')`: the catalogue is the same for both brands) | Ridhi's SP-API login only (`SP_*`); CPC's and the Ads logins are not needed |
| By hand | `kwsNow()`, `kwsStatusLog()` in the editor | `sellora adsjobs kws [--until-done] [--reset] [--extra-paste]` (`--reset` = `kwsNow`); `sellora adsjobs status` |

**Live or side**: LIVE only when `kwScout` is in `MIRROR_SKIP`. Otherwise a run by hand is a side run: `side_` names
only, and only while Apps Script's own scout is NOT running and NOT asked to run (it asks Apps Script's `?kwscout=status`,
which only reads). A side run never calls `?kwscout=run` (that would start a real scan there). Its first run starts
from the mirror's `kwScout` (as Apps Script's run starts from its last). Before it, `side_KWS_EXTRA` is filled once
from the product types in that `kwScout` beyond our five (Apps Script's own `KWS_EXTRA` is not readable from here;
`--extra-paste` sets it exactly).

**`--extra-paste`** reads a JSON list from the keyboard (paste, then Ctrl-D): `[["type","search","PT"], …]`, at most
15, each entry three texts. Anything else is refused and nothing is saved. It saves under the timer's naming:
`KWS_EXTRA` when live, `side_KWS_EXTRA` in a side run. A tick follows it, as with every by-hand run.

### Odd behaviour kept (the same as KeywordScout.gs)

1. **A run is due 7 days after the last one FINISHED** (not started), at any hour; "Run now" starts one at the next tick.
   `--reset` (`kwsNow`) while a run is under way does nothing: it carries on.
2. **A failed search is tried on 3 ticks**, not 3 times in a row (each failure ends the tick). After the third, the
   product type keeps the LAST run's words and items, with `err` saying why and when; it counts in `fail`. A type that
   never had a record gets an empty one with that `err`.
3. **A failure on page 2 or 3 keeps the pages already read** (no error). A search with no results is a normal, empty record.
4. **A 429 ends the tick** (after `limgSp_`'s own three retries) and does not count as a try; the run goes on next tick.
5. **The budget is checked between product types**: a type is started only with more than 45 s left of 4.5 minutes, so a
   tick can run past 4.5 minutes by one type's calls. `calls` counts a failed type as at least 1.
6. **A tick that read anything writes `kwScout` with `partial: true`**; `at`, `ms`, `by`, `top`, `min` are set
   only when the run is finished. A product type no longer in the run is dropped from `kwScout` only then.
7. **The same-product-type filter**: when at least 10 results have the product type of the search (e.g. `NAPKIN`), the
   others are left out and counted in `other`; with fewer than 10, all are kept.
8. **"Ours" is matched by whole words** in the brand and in the first 4 words of the title (`ridhi`, `whimsical corner`,
   `cpc`, `cotton print club`). An ASIN seen twice counts once; a result without a rank or a title is skipped.
9. **The words**: brands of the bestsellers, ASINs, numbers and a fixed list of joining and low-value words are left out;
   phrases never cross a comma or a dash; a word counts once per bestseller; kept when at least 30 % of them use it (at
   least 1; 30 % is rounded up), at most 200, most used first.
10. **If Amazon cannot be reached at all** the tick fails. A run it had just started stays saved (at product type 0).

### Where Sellora differs, on purpose

- **`kws` and `apm` can run at the same time** (see apm above: different Amazon operations, each with its own limit,
  each keeps Apps Script's pause; `kws` makes at most 2 calls a second, 700 ms apart).
- **The tick's answer** (for `job_runs`) is new: the tab written and the run's progress. When nothing is due, it says
  when the next run is.
- **`kwsInstall` and `kwsStatusLog` are not ported**: the scheduler is the trigger; `sellora adsjobs status` shows the
  state's line.
- **The side-run gate also refuses when Apps Script was asked to run** (`asked` in its status): its run would start within
  the hour and the two would scan at the same time.

### "Run now" and the status: the routes (12c-2)

`?kwscout=run[&types=type~search~PT,…]` (`kwsAsk_`) and `?kwscout=status` (`kwsStatus_`) answer word for word as
Apps Script's: `{ ok, running, asked, last, next, progress }`. `brand=` is ignored. They always use the REAL
`KWS_STATE` / `KWS_EXTRA` (as every route does), live or not.

- **run** saves the types (when at least one entry has a `~`; at most 15) as `KWS_EXTRA`, sets `ask` when no run is
  under way, then asks for a run 1 s later: Apps Script made a one-off `kwsKick` trigger (deleting the old one); here
  `services.kick('kws', 1000)` asks the scheduler (`core/jobs/scheduler.ts` `kick`), which runs job `kws` once,
  through the runner and its lease (`job_runs` details `via: kick`). **Only with `TIMERS=1` and kws live**; otherwise
  nothing more happens and the hourly tick starts the asked run once kws is live. A second "Run now" replaces a waiting
  kick; stopping the server cancels it.
- **Odd behaviour kept**: `asked` stays set while a run is under way only if it was set before (a run under way is not
  asked again); a "Run now" with types but a run under way still replaces `KWS_EXTRA` (used by the NEXT run); types
  without a `~` are dropped silently, and an empty list leaves `KWS_EXTRA` as it was.
- **Before switch day** the page still calls Apps Script; a call here (by hand) writes the real `KWS_STATE` here, which
  switch day's `state:copy KWS_STATE` replaces.

### Parity

`sellora parity --side batch-12c` compares Apps Script's `?cache=kwScout` with Sellora's `?cache=side_kwScout`, after
`sellora adsjobs kws --until-done` (a side run does a run when the last side run is 7 days old or `--reset`). Ignored:
`at`, `ms`, `by`. **Ranks move by the hour**, so the two scans (made at different times) rarely match exactly: small
differences in `items`, `r` and the counts are expected. A person compares: the SAME product types, the SAME shape (every
field there), and similar top words for each type (most of the first ten the same). A type with `err` on one side only
is Amazon's failure that day: compare again after the next run.

## style — the house-style learning (12d)

It reads every listing of both brands from the Listing cache (`lmMeta` and its listing tabs, always under their REAL
names: the mirror's copy, or `lmTick`'s once that is live), groups them by product type, and asks Claude: the fast model
(Haiku) writes notes on 60 listings at a time, then the main model (Sonnet) writes ONE draft house-style guide per product
type. A person approves the guides in Listing Rules; a writing task (`ai:ask`) follows an approved guide only.

**It spends real AI money** from the same monthly limit as `ai:ask` (`AI_MONTH_LIMIT_USD`, default $50). The same Claude
rules: `aiClaude_` with `AI_SYSTEM`, the schemas `AI_LEARN.notes` / `AI_LEARN.guide` (copied exactly), one
`sellora.ai_calls` row per call (`learn style`), and the month's spend checked BEFORE every call.

| | Apps Script | Sellora |
|---|---|---|
| Start | `aiLearnStyle()` in the editor, or "Learn again" (`?ai=ask&task=learn_style`) | `sellora adsjobs style --start --spend-ok`, or "Learn again" once style is live |
| Steps | ~4.5 minutes each; a one-off trigger runs the next a minute later | the same; the next step 60 s later through the scheduler (`againInMs`, only with `TIMERS=1` and live) |
| A lost chain | (none: the one-off trigger always fires) | **Sellora only:** an hourly check resumes it (below) |
| State | Script Property `AI_STYLE_STATE` | `sellora.job_cursor` `AI_STYLE_STATE` (side run: `side_AI_STYLE_STATE`) |
| Output | tabs `lmAiStyle`, `lmAiStyleWork` in "Sellora Listing Cache" | `cache_doc`, store `lm`, the same names (side run: `side_lmAiStyle`, `side_lmAiStyleWork`, store main) |
| The AI log and the spend | "AI log" tab, `AI_USAGE_<yyyyMM>` | `sellora.ai_calls` (one row per call; the month = the sum of its rows) |
| Never two at once | (one trigger) | the lease `job:style`, 10 minutes (a step ~4.5 minutes plus one Claude call) |

**`--start`** (= `aiLearnStyle`'s start): prints the estimate in US dollars (one notes call per 60 listings at $0.01,
one guide per product type at $0.06 — Apps Script's safe guesses) and this month's spend, and:
- **refuses unless `--spend-ok`** is added (nothing saved, no Claude call);
- refuses when the estimate does not fit in this month's limit (Apps Script's text: "about $… needed, $… left this
  month — not started.");
- **refuses while Apps Script's own learning is running** (it asks `?ai=ask&task=style_get`, read-only: not finished,
  not stopped, a step in the last 30 minutes — `aiLearnStart_`'s rule), unless `--force`;
- a learning already under way here: nothing new, the tick carries it on.
A tick always follows (the first step). `--until-done` runs a step a minute until the learning is finished or stopped.

**The hourly check (Sellora only, not in Apps Script):** the scheduler runs `style` every hour; that run does a step
ONLY when `AI_STYLE_STATE` says a learning is running (not finished, not stopped) and its last step is more than 10
minutes old — the chain was lost (the server restarted between two steps). Otherwise it does nothing and says why. Steps of
the server's own chain and "Learn again"'s first step are let through (`styleRate_`, `AI_STYLE_CHAIN`). The AI limit is
still checked before every call. Only with `TIMERS=1` and live, like every timer; it never starts a learning by itself.

**Live or side**: LIVE only when `lmAiStyle` AND `lmAiStyleWork` are in `MIRROR_SKIP`. Otherwise a run by hand is a
side run: `side_` names only (store main), only while Apps Script's learning is not running; its first learning starts
from the real guides (`lmAiStyle` in store `lm`, the copy-once copy) and never writes them.

**"Learn again" (`ai:ask task=learn_style`)**: the same checks as before (key, a learning already running, an empty
cache, the budget). Until style is live here it answers `LEARN_LATER` ("Learning the house style still runs on the old
backend (batch 12)"); once live, it starts the learning here and answers as Apps Script does
(`{ ok, started, estimateUsd, listings, productTypes, monthUsd, limitUsd }`); the first step runs 60 s later through
`services.kick` (TIMERS=1; otherwise the hourly check picks it up once TIMERS=1).

### Odd behaviour kept (the same as ListingAI.gs)

1. **The biggest product type first** (most listings), ties by name; a listing without a product type counts as `OTHER`.
   Parents and listings with no title are skipped. "Good" = BUYABLE, in stock (FBA, else quantity) and no ERROR issue; the
   good ones are read first and give the best titles.
2. **The budget is checked between calls**: a step starts a call only before 4.5 minutes are up, so a step can run past
   4.5 minutes by one call. A step that ends early writes everything so far (state, notes, guides).
3. **A failed Claude call does not stop the learning**: a failed notes call adds no notes but the batch still moves on; a
   failed guide leaves that type without a new guide (the old guide, if any, stays). Every call has its `ai_calls` row and
   costs what Claude used.
4. **At the limit the learning STOPS** (`stopped: 'Monthly AI limit reached — learning stopped at <PT>'`), it does not
   wait for the next month; start it again next month.
5. **Each notes answer keeps at most 12 notes of 300 characters; a guide gets at most 150 notes and 10 best titles.**
   `examples` are kept only when they are our real titles (else the first two best titles); `always` only words found in
   2 or more of our listings of that type; `never` cut to 40 characters; at most 15 each.
6. **Guides learnt before stay** until their product type is learnt again; a re-learnt guide is a new draft (it must be
   approved again). Notes of an older learning are dropped.
7. **`--start` while a learning runs does not start a new one** (it carries on), as `aiLearnStyle` did.

### Where Sellora differs, on purpose

- **The hourly check that resumes a lost chain** (above), Sellora only.
- **`--start` refuses without `--spend-ok`**, and while Apps Script's own learning runs (unless `--force`).
- **The AI log and the spend** are `sellora.ai_calls` rows, as for `ai:ask` (brand `ALL`, route `learn style`).
- **The tick's answer** (for `job_runs`) is new: the caches written, the progress, the cost so far.
- **Nothing at Amazon**: the learning reads the Listing cache only. Apps Script is asked only `?ai=ask&task=style_get`
  (never `learn_style`, which would start a paid learning there).
  Its timer entry says `noAmazon: true`, so a refused side run does not say it "would share Amazon's limits"
  (`core/jobs/side-run.ts`; every other timer's refusal is unchanged).

### Parity

**None** (`learn_style` is never a parity example, and there is no `--side` group): it costs money on each side and
Claude writes different words every time. It was checked against the old `.gs` with a stand-in Claude, step by step
(`backend/test/listing-12d-style.test.ts`). After a real learning a person compares `?ai=ask&task=style_get` on both
sides: the same product types, the same guide shape (every field there), drafts, similar costs.

### Switch day

In `docs/runbook.md`, "Listing timers (12b–12d)".
