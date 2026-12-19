# Module: listing — owner Vansh

This module ports, one route at a time, what Pricing-API (Apps Script) does today for the Listing screens: Listing
Health, Listing Rules, Workspace, Fix all, Image Manager, Listing Errors, Create Listing, Listing Optimiser, A+ Content,
BSR Audit, Bought Together, launch review. A route not ported yet answers 501 "not ported yet"; the pages keep calling
Apps Script (`frontend/config/backend.js`) until a route is switched.

## Ported: batch 7a (7 Dec 2026) — SHADOW

The 11 read routes of Listing Fix, Images and Feed, line for line: `plumbing.ts` (limgSp_, limgErr_, limgSeller_),
`images.ts` (ListingImages.gs), `fix.ts` (ListingFix.gs + Code.gs's inline `lfix:cat`), `create.ts` (lcreateComp_),
`feed.ts` (ListingFeed.gs), `logs.ts` (the LIMG_LOG / LFIX_LOG lists, from `listing_changes`); `../research/prices.ts`
(Research.gs pricesForAsins_, which `lfix:comp` uses). Tests: `backend/test/listing.test.ts`. None of them changes
Amazon (their only POSTs are a fees estimate and a batch price lookup, both reads).

**Kept the same although odd** (translate, don't redesign — fix them in Apps Script and here together, if at all):

1. `lfix:cat` keeps only UPPER-case 10-character ASINs (lower case is dropped, unlike `lfix:comp`); with none left it
   still asks Amazon with an empty list and answers Amazon's error.
2. `lfix:schema` adds `_required` only when at least one attribute was not in its 6-hour cache; a cached entry is cut
   at 95,000 characters, and a cut one fails to parse on the next read (the route then answers `{ ok: false }`).
3. `lfix:schema` skips `language_tag` / `marketplace_id` at the first level but not one level down.
4. `limg:page` / `limg:get`: a value Amazon leaves empty (`size: [{}]`, a `mainImage` with no link) is `undefined`, so
   the field is missing from the JSON instead of `''`.
5. `lfeed:status` writes a "feed report" log row every time a finished report is read (`p.log !== false` can never be
   false on a GET): asking twice writes two rows.
6. `lfeed:log` takes the last 100 rows of BOTH brands, then keeps one brand's: a brand can see fewer than 100.
7. `limg:history` / `lfix:history` mix both brands (the logs never had a brand filter).
8. The seller id: with none known, `limg:get` answers the seller-id error before "Give a SKU or an ASIN."; the error
   still says "Set Script Property <B>_SELLER_ID" (here: the `.env` setting of that name); any ASIN is used to ask
   for it (the old map mixed both brands).
9. `lfix:comp` asks a price one by one (1.8 s apart) also for ASINs Amazon's catalog did not return.
10. LIMG_LOG / LFIX_LOG keep only what fits in 8,500 characters (about the last 50 changes).
11. (9 Dec catch-up) `lfix:comp`'s `imgN` is `null` when Amazon sends no images block at all, but `0` when the block is
    there and empty; only the FIRST marketplace's pictures are counted (each variant once: MAIN, PT01 …).
12. (9 Dec catch-up) `lfix:comp`'s `dims` comes from `dimensions[0].item` only (never the package size); Amazon's
    `{ value, unit }` objects are kept as they are, a missing one is `null`.

## Ported: batch 7b (7 Dec 2026) — SHADOW

Listing Health, A+ and BSR, line for line: `health.ts` (ListingHealth.gs: `lh:create`, `lh:poll`, `lh:content`,
`lh:bsr`, `lh:aplusasin`, with InventoryAge.gs parseTsv_ / pick_ and Research.gs attrVal_), `aplus.ts` (ListingMatch.gs
lmAplusDoc_ and what it calls; the lmTick timer is batch 12), `notify.ts` (Notifications.gs notifyApproval_). Tests:
`backend/test/listing-7b.test.ts` (stand-ins shared with 7a in `backend/test/listing-standin.ts`).

- **Amazon:** asking for a report (createReport, getReport, getReportDocument) and reading A+ content
  (searchContentPublishRecords, getContentDocument, listContentDocumentAsinRelations) are READS: they are named in
  `SP_KNOWN_READS` (core/amazon/writes.ts) and pass with `AMAZON_WRITES=0`. Nothing here changes Amazon.
- **Mail:** `notify:approval` sends through the Step B mail sender, behind `MAIL_OUT`. With `MAIL_OUT=0` nothing leaves,
  the answer is the one Apps Script gives after a send, and the log says "mail not sent (MAIL_OUT=0)" with the count of
  recipients only.
- **`lh:aplus` (lhAplus_) is not ported:** nothing calls it — **retire**.

**Kept the same although odd:**

1. `lh:aplusdoc` can list a rejection reason twice: once from the document's metadata, then again when the whole record
   is read (`m.rr.concat(lmAplusReasons_(rec))`).
2. `lh:aplusdoc` drops a repeated reason by comparing the TRIMMED text with the kept text, which is CUT and
   whitespace-folded: a long or multi-space reason is not seen as a repeat.
3. `lh:content`: attrVal_ hands back the attribute ENTRY when it has no `value`, so a description with no value counts
   as 15 characters ("[object Object]") and `brand` can be an object instead of text.
4. `lh:poll` puts the report id in Amazon's path as typed (not encoded).
5. `lh:poll`: a "GZIP" document that does not unzip is read as it is, with no error.
6. `lh:create`: when Amazon's answer has no `reportId`, the field is missing from the JSON (not `null`).
7. `lh:poll`'s `parent` comes from the catalog table (`sellora.catalog.parent_asin`, Apps Script: the ERP's catalog),
   which batch 2 fills every hour from the ERP (empty until the first copy runs on the droplet).
8. `lh:aplusasin` leaves an ASIN whose lookup failed OUT of `map` (only the first 3 errors are listed), and asks only the
   first 10 ASINs, without saying so.
9. `lh:content` / `lh:bsr` / `lh:aplusasin` keep ASINs as typed (no upper-casing, no check): a lower-case ASIN is
   "missing" in `lh:content` because Amazon answers it in upper case.
10. `notify:approval`: `quotaLeft` is `null` (Apps Script: MailApp's remaining daily quota, a number; SMTP has no such
    number). Parity ignores it.
11. `notify:approval` sends one mail per address, so with `MAIL_OUT=0` it logs one "mail not sent" line per address,
    each with `recipients: 1`.
12. `notify:approval` is a GET with the addresses, subject and body in the address bar (the door's log hides query
    values, but a proxy log would not).

How a route moves: [docs/migration-plan.md](../../../../docs/migration-plan.md). Source of these lists:
[docs/ownership.md](../../../../docs/ownership.md) (built from Pricing-API/Code.gs doGet / doPost on 4 Dec 2026 — re-read
Code.gs before porting; it keeps changing until Step 4).

## Ported: batch 7c (7 Dec 2026) — SHADOW

The last Listing reads, line for line: `optimiser.ts` (ListingOptimiser.gs: `listing:review`, GET and its POST form,
which only reads), `ai.ts` + `ai-prompts.ts` (ListingAI.gs: ✨ `ai:ask`), `reports.ts` (BrandAnalytics.gs,
the SQP part of ListingOptimiser.gs, MarketBasket.gs: `listing:sqpAsk`, `listing:periods`, `listing:sqpGet`,
`listing:basketAsk`, `listing:basketGet`, `listing:basketAll`), `sales30.ts` (Research.gs: `sales30`, `sales30:chunk`).
Tests: `backend/test/listing-7c-review.test.ts`, `listing-7c-reports.test.ts`, `listing-7c-ai.test.ts` (a stand-in
Claude: no real call, no money).

- **Amazon:** reading a catalog item (getCatalogItem) and asking for the three Brand Analytics reports (Search Query
  Performance, Search Terms, Market Basket) are READS: named in `SP_KNOWN_READS` / `SP_REPORT_TYPES_READ`
  (core/amazon/writes.ts) and allowed with `AMAZON_WRITES=0`. Nothing here changes Amazon.
- **`listing:sqpAsk`'s `window` (changed in batch 5):** BrandAnalytics.gs writes its arrow as "â†’" (the live file's own
  characters), so `baCreate_` now answers that, as Apps Script does. `listing:basketAsk` keeps a real "→" (MarketBasket.gs).
- **`listing:audit` and `listing:keywords` are not routes:** nothing calls them — **retire**. Their functions stay in
  `optimiser.ts` as helpers, because `listing:review` and `ai:ask` use them.
- **✨ `ai:ask`:** the same prompt (AI_SYSTEM, character for character, with its FORMAT and WORDS OF THE TYPE lines), the
  same tasks, models, limits, prices, texts and answer shape; the test compares them with the read-only ListingAI.gs.
  - The models are the settings `AI_MODEL` (default `claude-sonnet-5-5`) and `AI_MODEL_FAST` (default `claude-haiku-5-5`),
    as the Script Properties were. `AI_FALLBACK=1` turns on the fallback beta, as before.
  - Every Claude call is one row in `sellora.ai_calls` (AiCallStore). This month's spend is the sum of this month's rows
    (the month starts at midnight India time, SCRIPT_TZ). It is checked **before** any call: at or over
    `AI_MONTH_LIMIT_USD` (default 50) → "Monthly AI limit reached" and no call.
  - No `CLAUDE_API_KEY` → "AI not set up yet", the same text as Apps Script, and no call. The key is sent only to
    api.anthropic.com; it is never in an answer, a log line or an ai_calls row.
  - No AI log on this backend (no database settings) → "The AI request failed: the AI log (sellora.ai_calls) is not set
    up on this backend …" and no call: without the log the spend cannot be checked, so nothing is spent.
  - **`learn_style` (batch 12d)** makes the same checks as Apps Script (key, a learning already running, an empty listing
    cache, the budget). Until the house-style timer `style` is live here (`lmAiStyle` and `lmAiStyleWork` in
    `MIRROR_SKIP`) it answers `{ ok: false, reason: 'Learning the house style still runs on the old backend (batch 12)' }`;
    once live it starts the learning here, answering as Apps Script does, and its first step runs 60 s later through the
    scheduler (`timers/style.ts`, `timers/README.md`). It is **never in parity** (`tools/parity.ts` refuses it: it starts
    a paid learning).
  - Parity for `ai:ask` is **off by default** (every real call costs money): only `task=status` runs, unless
    `PARITY_AI=1` is set on the droplet.
  - **The Claude engine is shared (batch 9):** `ai:sales_insight` (modules/sales/insight.ts) uses `aiClaude_`, `aiMonth_`,
    `aiLog_`, `aiHash_`, `aiCut_` and `aiObj_` from `ai.ts`, as SalesAI.gs used ListingAI.gs's. `aiClaude_` takes back
    ListingAI.gs's 5th argument, `system` (another task's own prompt; AI_SYSTEM when not given). `aiLog_` also takes the
    brand `ALL` and the signed-in person's email. `ai:ask`'s answers do not change (its tests are unchanged).
  - **Caught up to old Sellora on 9 Dec 2026** (ridhi-apps 4328fc1d + adbedce8, Create Listing's competitor mix and "What's
    true for OUR product"): the new task `mix_rewrite` (fast model; `{ items: [{ id, text }] }`), `new_listing`'s new
    facts (competitors' `highlights` + `description`, `mix`, `ours.features`), the AI_SYSTEM lines THE MIX, WHAT IS TRUE
    and MIX REWRITE, and `price` in the `status` answer (aiPriceNow_). New texts: "No sentence to rewrite", "The AI
    rewrote no sentence". Not ported (editor only): aiMixTest, aiTruthTest. **Parity differs until the live Apps Script
    has the 9 Dec paste (Parts 1 and 2)** — `Pricing-App/docs/apps-script-paste-2026-12-09.md`, copied to `frontend/docs/`.
  - **Kept the same although odd (9 Dec catch-up):**
    1. Every `new_listing` request now sends `"mix": null` and `"features": []` even from an older page, so the facts —
       and the 6-hour cache key — changed for every call: answers cached before the change are not reused.
    2. `ours.features` and `mix.points` are cut first and blanks dropped after (20 sent with one blank → 19); `points`
       stops at 12, `features`, `never` and `notOurs` at 20.
    3. `mix_rewrite` takes each text cut to 400 but answers with it cut to 450; an id is cut to 10 characters, and a
       number id (`0`) comes back as the string `'0'`.
    4. The `status` answer now shows the model names (`price.models`), and a model not in the price table is shown at
       the dearest price.
- **`sales30`, `sales30:chunk`** (moved onto `bookOpen_` in batch 2): the orders come through `core/data/books.ts`
  (FriBooks.gs), from Sellora's hourly copy of the ERP's orders (sellora.orders, `core/jobs/erp-copy.ts`) — the same rows,
  row numbers and order Apps Script reads. With no database settings, `sales30:chunk` answers "Could not open orders
  workbook #0: Error: the orders table is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY)" and
  `sales30` skips both books (as Apps Script does with a workbook it cannot open). Parity runs them again (batch 2).

**Changes under the answers (the answers are the same):**

- The month's AI spend was the `AI_USAGE_<yyyyMM>` property; now it is the sum of `ai_calls`. **The one-time data copy
  must bring this month's "AI log" rows over**, or the new backend starts the month at $0: `sellora copy-once` (10 Dec,
  parts `ailog` + `usage`) copies every "AI log" row and one opening row, so this month adds up to Apps Script's
  `AI_USAGE_<yyyyMM>` exactly. During shadow each backend counts only its own calls, so each one alone can go up to the
  limit.
- The AI log keeps every row (the sheet was cut to 5,000 rows: the month's sum needs them all) and writes no leading `'`
  before text that starts with `=` (that guarded the sheet's formulas; a table needs no guard). Migration 0005 adds the
  sheet's `who` column and the cache-write tokens.
- The house style (`lmAiStyle`, `lmAiStyleWork`) lives in `sellora.cache_doc`, store `lm`, where `lmGet_` reads it
  (decided 10 Dec 2026: not `ai_saved`, so batch 12 needs no change). Apps Script's `?cache=` never served those tabs, so
  the mirror cannot copy them: `sellora copy-once` does, once, on switch day (parts `style`, `stylework`). Until then
  `style_get` answers `{ guides: {} }` and writing tasks run without a house style (an approved guide the page names is
  not found, so `style` is `null`). No style learning may be running in Apps Script at switch time.
- `sales30` reads Sellora's COPY of the ERP's orders, refreshed every hour: a month the ERP rewrote in the last hour can
  differ from Apps Script until the next copy (run `npm run erp-copy` before parity).
- Market Basket's SKU list per ASIN (from the catalog table) comes in SKU order, not the ERP sheet's row order.

**Kept the same although odd:**

1. `listing:review` GET reads the catalog item twice (once for the audit, once for the review).
2. `listing:review`: an ASIN with no ad group in the caches loses the `trust`, `groups`, `nTerms`, `nClean`, `note` and
   `checked` fields (they are missing from the JSON, not empty).
3. `listing:review` with no `asin` answers `That is not an ASIN: "undefined"`.
4. The bullet check's `/\\./` looks for a backslash, so the dot in a size such as 3.75 is never escaped and can split
   a sentence.
5. The title suggestion can add the colour twice.
6. `target` (the title length) is clamped to 30–200 without saying so.
7. The keyword helper walks every brand in the search-term and ad-group caches, not only the one asked for, and drops
   search terms that look like an ASIN. An item type that is the shelf (the same as the category, or ending in
   accessories / products / supplies / sets / items / goods) is not judged: the title check for it is skipped.
8. The POST form's audit cuts the facts the page sends to fixed lengths, keeps at most 10 bullets (empty ones dropped)
   and only https pictures in the known slots (MAIN, PT01–PT08, SWCH), before judging them.
9. With no ads caches, the review's note tells you to run nightlyStatus() (an Apps Script editor function).
10. `listing:sqpGet` keeps at most 40 search queries per ASIN (SQP_MAX_Q): the listing's orders first, then its clicks,
    then the query's size; the rest are only counted.
11. `listing:sqpGet` / `listing:basketGet`: a FATAL or CANCELLED report brings Amazon's reason document (unzipped when
    it is gzip); "still processing" answers `{ ok: true, status: 'processing', raw }`.
12. Market Basket's share column is found by its name (`combination…percent`, `percentage` or `share`), whatever Amazon
    calls it that month.
13. `sales30:chunk` does not round revenue (it is a partial sum; `sales30` rounds to 2 decimals). Rows are numbered from
    2 as in the sheet (row 1 was the header), so `start`, `lastRow` and `next` keep their meaning.
14. `sales30` counts a row with NO sales channel (the column was added part way through), and only amazon.com otherwise.
15. `ai:ask` answers "Unknown AI task" for `style_notes` and for any name that is not a task (Object's own names too).
16. `ai:ask`: a refused or cut-off Claude answer is still paid for, logged and counted in the month (as before).
17. `ai:ask` `fix_first` keeps only SKUs the page sent; any SKU Claude invents is dropped without saying so.

## Ported: batch 10 (8 Dec 2026) — SHADOW, HELD from parity (they change real listings)

The five listing WRITES, line for line, in ONE file so every Amazon change is easy to review: `writes.ts` —
`POST limg:patch` (limgPatch_), `POST lfix:patch` (lfixPatch_), `POST lcreate:put` (lcreatePut_), `POST lfeed:send`
(lfeedSend_ with lfeedConvert_ and the feed log) and `POST limg:upload` (limgUpload_). The key and the sign-in check are
the door's, as Code.gs doPost. Tests: `backend/test/listing-10-sandbox.test.ts` (THE OLD .gs CODE run side by side with
the new, against one stand-in Amazon: the same answers, the same requests in the same order, the same feed upload, the
same pauses and the same log rows) and `listing-10-safety.test.ts` (the switch, the door, no database). Stand-ins:
`backend/test/listing-10-standin.ts`. No real Amazon call in any test.

**Safety — one switch, `AMAZON_WRITES` (core/amazon/writes.ts).** With it not `1` (every PC, the test server):

- The real listing PATCH / PUT, createFeedDocument and createFeed are refused inside the SP-API client: nothing is sent
  (not even the login), a warning `Amazon write refused: AMAZON_WRITES is not 1` is logged, and the route answers
  `{ ok: false, error: 'Amazon writes are off on this server (AMAZON_WRITES is not 1): SP-API PATCH /listings/2021-08-01/items/<seller>/<sku> was not sent.' }`.
- The feed upload (a PUT to the address createFeedDocument hands out — not SP-API) has its own guard,
  `guardAmazonUpload`, called first in `lfeedUpload_`. The address's query (Amazon's signature) is never logged.
- Amazon's CHECK — the same PATCH / PUT with `mode=VALIDATION_PREVIEW` — changes nothing and is sent whatever the switch:
  it is on the read-only list by name (`patchListingsItem (mode=VALIDATION_PREVIEW)`, `putListingsItem
  (mode=VALIDATION_PREVIEW)`), for that exact path and exactly ONE `mode`, written exactly so. The same call without it,
  with two modes, encoded, after a `#`, or on another path, is a write. `getListingsItem` (the "is this SKU new?" read) is
  named too.
- So with the switch off, every route still answers Amazon's check (apply false), and `apply: true` answers the refusal
  after the check passed — never a half-sent change. The old order is kept exactly: the check first; the real send only
  when `apply` is true and the check passed; ≤ 20 feed rows one by one through the Listings Items API, more as ONE
  JSON_LISTINGS_FEED; PATCH for a row Amazon already has (Partial update), PUT for a new one or a chosen Full update.
- **No database** (no change log): a request with `apply: true` is refused BEFORE anything reaches Amazon (the settings
  are named), so a change Amazon takes is always logged. Amazon's check alone still works. (New: Apps Script always had
  its Script Properties.)
- `limg:upload` saves the picture in OUR storage — Supabase Storage, the public bucket `STORAGE_BUCKET`
  (`listing-images`; the test server uses `listing-images-test`, migration 0007). Nothing there reaches Amazon, so it
  works with the switch off. The request body may be up to **16 MB** (a 10 MB picture is about 13.4 MB of base64):
  `server.ts` and the door's text parser — Caddy in front must allow it too (batch 0).

**Go-live rule (agreed 8 Dec 2026):** these five routes switch only on LIVE, with `AMAZON_WRITES=1` there, after ONE
agreed test SKU has gone through each route once and been checked on Amazon. The steps: docs/ownership.md, "Batch 10 —
the go-live rule".

**Kept the same although odd** (translate, don't redesign):

1. `limg:patch` stops only on an issue of severity ERROR: an INVALID status with only warnings is still sent.
   `lfix:patch`, `lcreate:put` and `lfeed:send` also stop on INVALID.
2. Only `lfeed:send` needs a person the backend confirmed (even with `REQUIRE_SIGNIN` off) and logs THAT person.
   `limg:patch`, `lfix:patch`, `lcreate:put` and `limg:upload` need only the write key unless `REQUIRE_SIGNIN=1`, and
   log the `by` the browser sent (empty or anything).
3. A failing change-log write AFTER Amazon took the change answers that error (the change WAS sent), as Apps Script's
   setProperty failing would. Only the feed's "Sent" sheet row is swallowed (written to the log instead).
4. LIMG_LOG / LFIX_LOG: every row is kept in `listing_changes`, but `limg:history` / `lfix:history` read back only what
   the Script Property held — the newest 200 that fit in 8,500 characters (batch 7a's `cutRows`).
5. A feed (more than 20 rows) is ONE LFIX_LOG row, under its FIRST SKU; its text names at most 30 SKUs.
6. `lfeed:send`: `from` (resume a check) is ignored when `apply` is true — a send checks every row again. A check that
   runs out of time answers `ok: true` with `resume` even when rows have problems (each row has its own `ok`). The
   4.5-minute limit is kept, though this server has no 6-minute limit.
7. `lfeed:send`, ≤ 20 rows: the rows are sent one by one; if some fail, the others ARE sent (answer `ok: false`, "N
   row(s) not accepted — see each row.").
8. `lfeed:send`: a "put" over a SKU Amazon has is a problem for that row unless the person chose Full update
   (`replace`); a read error other than 404 makes that row bad, which stops the whole send.
9. `limg:patch` with `set` as text: its letters become "slots" (`0 is not a slot; 1 is not a slot …`); a built-in name
   such as `toString` is found as a slot (the old object lookup).
10. `lfix:patch` with `patches` as text answers the JavaScript error `patches.filter is not a function` (Code.gs's catch).
11. 220 ms pause after each check and each send (Amazon's 5 a second), as before.
12. The seller-id error still says "Set Script Property <B>_SELLER_ID" (here: the `.env` setting of that name).

**Different, and why** (unavoidable): `limg:upload`'s `id` and `url` are our storage's (the file's place in the bucket
and its public address), not Drive's — the page uses only `url`. A `b64` that is not base64 is decoded as far as it goes
(Apps Script answered "Could not decode string."); the page always sends real base64.

## NEW: Create Listing · DataDive (10 Dec 2026) — not a port

A new listing written from a **DataDive niche**: the keywords up to 30 competitors rank for decide what goes in the title,
item highlights, bullets, description and search terms; Claude writes it in our house style; Sellora scores and checks it
and hands back the flat-file columns. Nothing in Apps Script does this, so there is **no parity** and the routes are called
with `?route=…`. Files: `create-dd.ts` (the routes), `create-dd-score.ts` (the keyword maths). Tests:
`backend/test/listing-dd.test.ts` (a stand-in DataDive and a stand-in Claude: no real call, no money).

| Route | What it does | Costs |
|---|---|---|
| `GET ?route=lcreate:ddNiches&search=&asin=&page=` | our DataDive niches, 50 a page | nothing |
| `POST ?route=lcreate:ddPlan` `{ niche, brand, ours, avoid, max, hlMax, kwMax }` | which keyword goes where (title, highlights, bullets, description, backend), what was left out and why | nothing |
| `POST ?route=lcreate:ddWrite` `{ …the same…, heads, order, facts, words, style }` | Claude writes 3 titles, 2 options a bullet, 3 highlights, 2 descriptions, the search terms; the best option per field is kept; score, leaderboard, checks, flat file | one Claude call |
| `POST ?route=lcreate:ddScore` `{ niche, brand, title, highlights, bullets, description, kw }` | the person's edited text scored and checked again | nothing |

`ours` is `new_listing`'s own (`brand, productType, product, colour, size, shape, material, design, pack, print, textile,
features`). The POSTs need the write key, as every POST; they change nothing (not Amazon, not DataDive).

- **DataDive:** the key is the setting **`DD_API_KEY`** (already there for the Keywords page's `?dd=`), on the droplet only.
  Only READS: `/v1/niches`, and per niche `/keywords`, `/roots`, `/competitors`, `/ranking-juices`. Nothing starts a dive, so
  no Dive ASIN credits are spent; the niche must already exist in DataDive (Niche Dive, 30 competitors). A niche is kept 7
  days in `sellora.dd_cache` (17 Dec, migration 0011; before: 6 hours in the script cache), read again on Refresh; DataDive down
  with a kept copy → the kept copy, with a warning. Only Master Keyword List keywords are used (outliers and residue are counted, not used).
- **Amazon:** one READ (Catalog Items, as `lfix:comp`) for the bullets and description of the 8 best-selling competitors;
  when it fails they are scored on their titles and the answer says so (`compText`). Nothing is sent to Amazon.
- **Claude:** the same key, model (`AI_MODEL`), AI log (`sellora.ai_calls`, route `lcreate ddWrite`) and monthly limit as
  ✨ `ai:ask`. The prompt is `AI_SYSTEM` unchanged + `DD_PROMPT` (the keyword plan's rules). The same question within 6 hours
  is answered from the cache, free. An approved house style guide is used when the page names it (`style=<PT>@<date>`).
- **The plan** (`ddPlan_`): highest search volume × relevancy first → title (what fits after our own fixed words, at most 4
  phrases) → highlights (never a title word, our rule) → 15 bullet phrases → 10 description phrases → the rest's words to
  the backend (≤ `kwMax` bytes). Left out, with the reason: another brand's name, a colour or material that is not ours, a
  number that is not our size or pack, a word in `avoid`. Held back as `check`: a claim we did not type (memory foam,
  waterproof, outdoor, with ties …). Spanish keywords go to the backend only.
- **The score** (`ddScore_`) is OUR copy of DataDive's Ranking Juice: search volume × match credit (exact 1, plural 0.7,
  phrase 0.5, broad 0.3) × field weight (title 3, bullets 2, description 1 — DataDive's Help Center; **item highlights 2.5
  is our guess**), each keyword once, in its most important field. The numbers are on our scale: the leaderboard scores the
  competitors with the same function. DataDive's own numbers are shown beside it (`ddJuice`) and are not comparable.
- **The checks** (`ddChecks_`): title length, special symbols, a word 3 times, number words, restricted and sale words,
  another brand's name, emoji, the highlight / bullet / description / search-term limits.
- **The flat file** (`flat`): `feed_product_type, brand_name, item_name, title_differentiation, bullet_point1…,
  product_description, generic_keywords` as columns + one row, as tab-delimited text, and as attributes. Amazon's full
  template, the colours × sizes rows and the SKUs stay the page's flat-file card (`frontend/src/app/listing/flat-file.js`).

**Not done here:** the PAGE. The Create Listing screen still needs a "From a DataDive niche" start (`frontend/src/app/listing/
create-new.js` / `create-wizard.js`; since 16 Dec New Sellora edits its own page, on a branch, as a PR). **Not yet run
against the real DataDive:** the answer shapes come from DataDive's API docs and the Keywords page's own reads; check one
niche on the droplet (`/health`, then the three routes) before the page uses it.

## NEW: Search terms from DataDive (17 Dec 2026) — not a port; PR 1 of 2 (backend + `sellora keywords`)

The **search terms** (the hidden backend keywords, ≤ 249 bytes) from the product's **DataDive niche**, for every place
Sellora makes or checks them: Listing Health, the Listing Optimiser, Create Listing (an existing listing and a new one).
Only the search terms: title, bullets and the rest stay as they are, and in Create Listing the ditto copies everything else.
Nothing in Apps Script does this, so there is **no parity** and the routes are called with `?route=…`. PR 1 is the backend
and the by-hand command; **the screens come in PR 2**, after real DataDive answers have been checked on the droplet.
Files: `st-dd-terms.ts` (the maths), `st-dd.ts` (the routes, finding the niche, the ASIN index, the quota), `st-dd-hand.ts`
(`sellora keywords`). Tests: `backend/test/search-terms-dd.test.ts` with its own stand-ins (`search-terms-dd-standin.ts`: a
stand-in DataDive that answers GET only; no real call).

**The setting `SEARCH_TERMS_SOURCE`** = `legacy` (the default) or `datadive`. With `legacy` every screen stays as today and
the st:* routes answer `{ ok: true, source: 'legacy', note }` without asking DataDive. A wrong value stops the backend at start.

| Route | What it does | Writes |
|---|---|---|
| `GET ?route=st:status` | the setting, where things are kept, DataDive's quota (Dive tokens used / left, kept 10 minutes), the ASIN index | — |
| `GET ?route=st:index[&refresh=1]` | one step of reading our niches into the ASIN index (the list, then 25 niches' competitors a step); call again while `done` is false | `dd_cache` |
| `POST ?route=st:terms` `{ brand, sku \| asin, parent?, asins? (competitors), niche?, productType?, title?, bullets?, now?, ours?, avoid?, keep?, kwMax?, refresh? }` | the search terms for one product: `{ niche, kw, bytes, kwMax, kept, used, left, held, warnings, quota }` | `dd_cache` |
| `POST ?route=st:check` `{ brand, items: [{ sku, asin?, parent?, title?, bullets?, kw? }] (≤ 50), top?, missing?, waste?, kwMax? }` | Listing Health's "Search terms vs DataDive": per listing the missing top keywords, the wasted bytes, fail / pass, and a suggestion | `dd_cache` |
| `POST ?route=st:pick` `{ brand, asin, niche ('' = forget), label? }` | the niche a person picked for a product (per brand + parent ASIN, else ASIN) | `dd_cache` |

- **DataDive, READ ONLY:** every call is a GET through `ddRead_` → `ddProxy_` (the Keywords page's `?dd=` client; no second
  client): `/v1/quota`, `/v1/niches` (the list, `?searchAsin=`), `/v1/niches/<id>/competitors`, and `ddNiche_`'s four reads.
  Sellora never starts a dive, re-dives or adds keywords (those spend Dive tokens). The key is **`DD_API_KEY`**, on the
  droplet only.
- **Finding the niche** (the first that answers wins; several → the one researched most recently, the others listed):
  the niche given (Create Listing's pick) → a person's pick (`st:pick`) → the ASIN index: this ASIN, its parent, a sibling,
  a competitor's ASIN (a new listing) → DataDive's own `?searchAsin=` (one product at a time; never in Listing Health's
  bulk check) → **our niche rule, one niche per product type**: the niche that holds one of our ASINs of the same Amazon
  product type. No niche → `{ niche: null, fallback: 'legacy', note: 'No DataDive niche for this product.', how }`, where
  `how` is our niche rule (17 Dec): "Make a Niche Dive in DataDive: 15 competitors for big sellers (tablecloths, cushion
  covers), 10 for others; always include one of our own ASINs; one niche per product type; it uses Dive tokens (X left)".
- **Kept** in `sellora.dd_cache` (migration 0011; `DdCacheStore`, `core/db/dd-cache.ts`; memory only without the database):
  a niche's keywords 7 days (shared with Create Listing · DataDive), the ASIN index 7 days, an ASIN search 7 days (1 day
  when no niche holds it), a pick until changed. A second ask is free. Refresh reads again. DataDive down → a kept copy is
  used (with a warning), else `{ ok: false, fallback: 'legacy', error }` and the screen keeps today's search terms.
- **The search terms** (`stTerms_`): the niche's Master Keyword List ranked as `ddPlan_` (search volume × (0.5 + relevancy),
  English before Spanish); our protected words in today's search terms first, once each (our brands, the hand-block-print
  words: listing-rules.js LR_KW_OURS / LR_SW_IDENTITY); only keywords true for our product (`ddWhyNot_`: no other brand —
  the niche's competitors' brands and the ones the team watches —, no colour / material / number that is not ours, no
  restricted word; a claim our own text does not make is held back); never a title or bullet word, never a word twice, no
  joining word, number or ASIN; whole keywords while they fit in 249 bytes (Amazon's count: spaces and ; , . do not count).
  Everything left out says why. What the request sends (title, bullets, today's terms, facts) wins over Sellora's copy, so
  a hand edit on the screen is what is checked.
- **Listing Health's check** (`stCheck_`): DataDive's top 15 keywords true for us (English) that have a word in none of the
  title, bullets or search terms, and the bytes wasted (a title / bullet word, a word said twice, another brand, a joining
  word). Fails at 3 or more missing, or 20 or more wasted bytes (Listing Rules' params, editable there in PR 2).
- **By hand on the droplet:** `sellora keywords <SKU|ASIN> [--brand SP|CPC] [--niche <id>] [--refresh] [--raw]` prints the
  quota, the product, how the niche was found (or our niche rule), the top 30 keywords and the search terms it would write
  (`docs/runbook.md`). `--raw` prints DataDive's own field names: **the answer shapes come from DataDive's API spec and the
  Keywords page and are not yet checked against real answers — check them before `SEARCH_TERMS_SOURCE=datadive`.**
- **Odd things kept on purpose:** `st:check` never searches DataDive per listing (50 searches at once); read the index first
  (`needIndex: true` says so). The quota is shown only as DataDive gives it (`features.DIVED_ASINS`); another shape is said,
  never guessed.

## Routes to port (39)

| Route | Method | Apps Script function | .gs file | Called from (Pricing-App/src/app) | Status | Notes |
|---|---|---|---|---|---|---|
| `kwscout:run` | GET | kwsAsk_ | KeywordScout.gs | listing/kw-win.js | SHADOW | 12c-2: `timers/kws.ts`; parity HELD (a real scan) |
| `kwscout:status` | GET | kwsStatus_ | KeywordScout.gs | listing/kw-win.js | SHADOW | 12c-2: `timers/kws.ts` |
| `limg:get` | GET | limgGet_ | ListingImages.gs | listing/image-manager.js, listing/listing-bf.js, listing/listing-history.js, listing/listing-match.js, listing/listing-rules.js, listing/listing-send-check.js, listing/listing-sync.js, listing/listing-workspace.js | SHADOW |  |
| `lfix:get` | GET | lfixGet_ | ListingFix.gs | listing/aplus-audit.js, listing/create-listing.js, listing/debug-90244.js, listing/family-check.js, listing/family-format.js, listing/fix-all.js, listing/image-manager.js, listing/kw-fix.js, listing/listing-bf.js, listing/listing-errors.js, listing/listing-history.js, listing/listing-match.js, listing/listing-rules.js, listing/listing-send-check.js, listing/listing-sync.js, listing/listing-workspace.js, listing/season-planner.js, listing/title-fix.js | SHADOW |  |
| `lfix:schema` | GET | lfixSchema_ | ListingFix.gs | listing/create-listing.js, listing/create-new.js, listing/listing-errors.js, listing/listing-workspace.js, listing/season-planner.js | SHADOW |  |
| `lfix:history` | GET | lfixHistory_ | ListingFix.gs | listing/debug-90244.js | SHADOW |  |
| `lfix:content` | GET | lfixContent_ | ListingFix.gs | listing/fix-all.js, listing/listing-content.js, listing/listing-sync.js, listing/listing-workspace.js, listing/season-planner.js | SHADOW |  |
| `lfix:cat` | GET | limgSp_ (inline in Code.gs) | Code.gs → ListingImages.gs | listing/create-new.js, listing/family-check.js, listing/listing-match.js | SHADOW |  |
| `lfix:comp` | GET | lcreateComp_ | ListingCreate.gs | listing/create-new.js | SHADOW | parity differs until the live Apps Script has the 9 Dec paste (Parts 1 and 2) |
| `lfeed:status` | GET | lfeedStatus_ | ListingFeed.gs | listing/listing-feed.js | SHADOW |  |
| `lfeed:log` | GET | lfeedLogRead_ | ListingFeed.gs | listing/listing-feed.js | SHADOW |  |
| `limg:history` | GET | limgHistory_ | ListingImages.gs | listing/image-manager.js | SHADOW |  |
| `limg:page` | GET | limgPage_ | ListingImages.gs | listing/image-manager.js, listing/listing-match.js | SHADOW |  |
| `listing:audit` | GET | listingAudit_ | ListingOptimiser.gs | — | retire | nothing calls it (searched the whole repo) — **not ported** in batch 7c (7 Dec 2026); delete it from Apps Script when Code.gs is cleaned up |
| `listing:keywords` | GET | listingKeywords_ | ListingOptimiser.gs | — | retire | nothing calls it (searched the whole repo) — **not ported** in batch 7c (7 Dec 2026); delete it from Apps Script when Code.gs is cleaned up |
| `listing:review` | GET | listingReview_ | ListingOptimiser.gs | listing/listing-errors.js, listing/listing-optimiser.js | SHADOW | GET form; the optimiser sends the POST form |
| `ai:ask` | GET | aiAsk_ | ListingAI.gs | listing/listing-ai.js | SHADOW | learn_style (12d): "still runs on the old backend" until `style` is live, then starts the learning here; parity only with PARITY_AI=1 (it costs money); parity differs until the live Apps Script has the 9 Dec paste (Parts 1 and 2) |
| `listing:sqpAsk` | GET | baCreate_ | BrandAnalytics.gs | listing/listing-optimiser.js | SHADOW |  |
| `listing:periods` | GET | baPeriods_ | BrandAnalytics.gs | listing/bought-together.js, listing/listing-optimiser.js | SHADOW |  |
| `listing:sqpGet` | GET | sqpAllCollect_ | ListingOptimiser.gs | listing/listing-optimiser.js | SHADOW |  |
| `listing:basketAsk` | GET | basketAsk_ | MarketBasket.gs | listing/bought-together.js, listing/listing-optimiser.js | SHADOW |  |
| `listing:basketGet` | GET | basketGet_ | MarketBasket.gs | listing/listing-optimiser.js | SHADOW |  |
| `listing:basketAll` | GET | basketAll_ | MarketBasket.gs | listing/bought-together.js | SHADOW |  |
| `sales30:chunk` | GET | sales30Chunk_ | Research.gs | listing/launch.js | SHADOW | reads through bookOpen_ (batch 2); parity on |
| `sales30` | GET | sales30All_ | Research.gs | listing/launch.js | SHADOW | reads through bookOpen_ (batch 2); parity on |
| `lh:create` | GET | lhCreate_ | ListingHealth.gs | listing/listing-health-data.js | SHADOW |  |
| `lh:poll` | GET | lhPoll_ | ListingHealth.gs | listing/listing-health-data.js | SHADOW |  |
| `lh:content` | GET | lhContent_ | ListingHealth.gs | listing/listing-health-data.js | SHADOW |  |
| `lh:aplusasin` | GET | lhAplusAsins_ | ListingHealth.gs | listing/aplus-audit.js, listing/listing-health-data.js, listing/listing-rules.js, listing/listing-workspace.js | SHADOW |  |
| `lh:aplusdoc` | GET | lmAplusDoc_ | ListingMatch.gs | listing/aplus-audit.js | SHADOW |  |
| `lh:bsr` | GET | lhBsr_ | ListingHealth.gs | listing/bsr-audit.js | SHADOW |  |
| `notify:approval` | GET | notifyApproval_ | Notifications.gs | listing/launch.js | SHADOW |  |
| `lh:aplus` | GET | lhAplus_ | ListingHealth.gs | — | retire | nothing calls it (searched the whole repo) — **not ported** in Step C2 (7 Dec 2026); delete it from Apps Script when Code.gs is cleaned up |
| `POST limg:patch` | POST | limgPatch_ | ListingImages.gs | listing/image-manager.js, listing/listing-history.js, listing/listing-send-check.js | SHADOW | batch 10; HELD from parity (changes Amazon); go-live rule above |
| `POST lfix:patch` | POST | lfixPatch_ | ListingFix.gs | listing/create-listing.js, listing/family-check.js, listing/fix-all.js, listing/kw-fix.js, listing/listing-ai.js, listing/listing-content.js, listing/listing-errors.js, listing/listing-history.js, listing/listing-send-check.js, listing/season-planner.js, listing/title-fix.js | SHADOW | batch 10; HELD from parity (changes Amazon); go-live rule above |
| `POST lcreate:put` | POST | lcreatePut_ | ListingCreate.gs | listing/create-listing.js | SHADOW | batch 10; HELD from parity (changes Amazon); go-live rule above |
| `POST lfeed:send` | POST | lfeedSend_ | ListingFeed.gs | listing/listing-feed.js | SHADOW | batch 10; HELD from parity (changes Amazon); go-live rule above |
| `POST listing:review` | POST | listingReview_ | ListingOptimiser.gs | listing/listing-errors.js, listing/listing-optimiser.js | SHADOW |  |
| `POST limg:upload` | POST | limgUpload_ | ListingImages.gs | listing/image-manager.js | SHADOW | batch 10; our storage (Supabase), not Drive; HELD from parity |

## Pricing-API .gs files (12)

| File | What it is | Kind | Status | Notes |
|---|---|---|---|---|
| AplusModules.gs | Daily read of A+ document modules | Sellora | AS | lmAplus_Mods_<b>; apmTick 15 min |
| FixStatus.gs | Optional daily "Still not fixed on Amazon" email | Sellora | AS | header says NOT DEPLOYED; reads history/fixstatus |
| KeywordScout.gs | Weekly bestseller keyword scout (kwScout cache) | Sellora | SHADOW | kwsTick hourly, runs weekly (12c-1: `timers/kws.ts`) |
| ListingAI.gs | ✨ AI writing ?ai=ask, style learning | Sellora | SHADOW | lmAiStyle tabs; the learning: 12d, `timers/style.ts` |
| ListingCreate.gs | Create Listing: new SKU, validation preview first | Sellora | AS |  |
| ListingFeed.gs | Create Listing "Send to Amazon" JSON feed, status, log | Sellora | AS |  |
| ListingFix.gs | Listing Errors: issues, allowed values, attribute patches | Sellora | AS |  |
| ListingHealth.gs | Listing Health: merchant listings report | Sellora | AS |  |
| ListingImages.gs | Image Manager: image stack read/patch, Drive uploads | Sellora | AS | Drive folder LIMG_FOLDER_ID (:388) |
| ListingMatch.gs | Amazon's own listing data → LM cache sheet | Sellora | AS | lmTick 10 (5) min; LM_CACHE_ID |
| ListingOptimiser.gs | Listing Optimiser audit, keywords, SQP, suggestions | Sellora | AS | reads srchTerm/adGroup caches |
| MarketBasket.gs | Bought Together (Market Basket Analysis) | Sellora | AS | listing/bought-together.js |

## Cache tabs it reads or writes (8, via `?cache=`)

| Tab | What it is | Written by | Status |
|---|---|---|---|
| kwScout | Bestseller keyword scout results | KeywordScout.gs:292 | SHADOW (12c-1: job `kws`, `timers/kws.ts`) |
| lmMeta | ListingMatch index: parts, passes, A+ tabs | ListingMatch.gs:782,879,932,1424,1438 | AS |
| lmListings_{b}_{P}_{i} | Our listings (submitted, status, issues), hashed parts | ListingMatch.gs:747 (lmWrite_), :978 (lmUpdateParts_) | AS |
| lmCatalog_{b}_{P}_{i} | Catalog (what shoppers see), hashed parts | ListingMatch.gs:767, :978 | AS |
| lmAplus_{b} | A+ documents, status, ASINs | ListingMatch.gs:1420 | AS |
| lmAplus_Mods_{b} | A+ document modules | AplusModules.gs:97 | SHADOW (12b: job `apm`, `timers/apm.ts`) |
| lmAiStyle, lmAiStyleWork | Learned AI style guide plus work | ListingAI.gs:892-958 | SHADOW (12d: job `style`, `timers/style.ts`) |
| lmScr_{b}_{kind}_{n}, lmApScr_{b} | ListingMatch scratch | ListingMatch.gs:474-662, 1327,1387 | AS |

## Timers (9)

The module's own server timers — `apm` (12b), `kws` (12c), `style` (12d) — are in `timers/README.md`; `lmTick` is Vishesh's
(`timers/lm-README.md`).

**Listing from Amazon (19 Dec 2026, Vansh; `docs/fill-listing.md`):** on the test server `lm`, `apm` and `kws` run LIVE
(reads only) because `MIRROR_SKIP` names every cache they write: `timers/from-amazon.ts` (`LISTING_FROM_AMAZON`:
lmMeta, lmAplus_SP, lmAplus_CPC, lmAplus_Mods_SP, lmAplus_Mods_CPC, kwScout). `style` stays off (Claude, costs money). No
timer code changed.

| Timer | What it does | Where | Status |
|---|---|---|---|
| lmTick | ListingMatch reads | Pricing-API/ListingMatch.gs:243 (lmSetup), :1581 (lmTimer_) | AS |
| aiLearnStyleTick | AI style learning chain | Pricing-API/ListingAI.gs:875 (aiStyleTrigger_) | SHADOW (12d: job `style`) |
| bsrDaily starter | Daily BSR snapshot from the first BSR user's browser | listing/bsr-audit.js:640-650, 614 | AS |
| fcCheckNewer | Family check: newer snapshot saved? | listing/family-check.js:838 | AS |
| fsRefresh | Fix status refresh (fixwatch/fixstatus) | listing/fix-status.js:676 | AS |
| lmRefresh | Newer ListingMatch pass? (lmMeta) | listing/listing-match.js:166 | AS |
| lmMinute | Re-applies ListingMatch when ok-state changes | listing/listing-match.js:975 | AS |
| lyBeat / lyCycle | Listing sync leader heartbeat plus 2-hour cycle | listing/listing-sync.js:114, 32-37, 160 | AS |
| kwScoutPoll | Polls scout status after Run now | listing/kw-win.js:195,218 | AS |
