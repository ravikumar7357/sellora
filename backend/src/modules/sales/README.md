# Module: sales (owner Vansh)

This module ports what Pricing-API (Apps Script) does for the Sales screens: Sales Dashboard, Live vs Last Year, Sales
Alerts, Forecast, Action Tracker, Returns, Sales Analysis, Parent Listing Review, Brand Analytics, Profit & Margin.

A route that isn't ported yet answers 501 "not ported yet". The pages keep calling Apps Script until a route is
switched in `frontend/config/backend.js`, one route at a time, after parity says "Same answer". How a route moves:
[docs/migration-plan.md](../../../../docs/migration-plan.md).

## Batch 5: the sales reads (8 Dec 2026), SHADOW

| Route | Apps Script | File here | Reads | Status |
|---|---|---|---|---|
| `daily:recent` | dailyRecent_ (WeeklyPpc.gs) | `recent.ts` | orders (bookOpen_), Ridhi's Shopify | SHADOW |
| `live:yoy` | liveYoy_ (SalesLive.gs) | `live.ts` | Sales API `getOrderMetrics`, script cache, stored value `LIVE_ADS_<b>`, the brand's Shopify, Meta | **SHADOW: switch only after batch 11** |
| `live:range` | liveRange_ | `live.ts` | Sales API `getOrderMetrics`, script cache | SHADOW |
| `live:hist` | liveHist_ | `live.ts` | cache tabs `daily`, `ads`, `shopCPC`, `recent`, `adsDay` | SHADOW |
| `live:months` | liveMonths_ | `live.ts` | cache tabs `monthAsin`, `monthAds`, `monthWip`, `amzPage` | SHADOW |
| `ba:create` | baCreate_ (BrandAnalytics.gs) | `index.ts` → `listing/reports.ts` (7c) | asks Amazon for a report (a read) | SHADOW |
| `ba:poll` | baPoll_ | `index.ts` → `listing/reports.ts` (7c) | report status, then its file | SHADOW |
| `sales:cat` | saCatalog_ (SalesAnalysis.gs) | `analysis.ts` | catalog (bookOpen_) | SHADOW |
| `sales:chunk` | saChunk_ | `analysis.ts` | orders (bookOpen_) | SHADOW |
| `ba:check` | baCheck_ | — | — | **retire**: nothing calls it; not ported, still answers 501 |

**Nothing here changes Amazon, Shopify or Meta:**
- `getOrderMetrics` is a GET, on the read list in `core/amazon/writes.ts`.
- Brand Analytics `createReport` only asks Amazon to build a file; it was already on the read list from 7c.
- Shopify is reached only through `core/shopify/shopify.ts`, which has no write. `shopifyWrite_` is not ported.
- Meta is reached only through `core/meta/graph.ts`.
- `test/shopify-meta-readonly.test.ts` fails if either connection ever sends anything but a GET, or if another file
  talks to Shopify or Meta.

**The ERP:** nothing new is read. `invReadSet_` (the stock snapshot) is used only by `liveAmzInv_`, which only the
15-minute job calls (batch 11). `live:months` reads the cache `amzPage` that this job writes, and the mirror copies it.

### Why `live:yoy` waits for batch 11
`ads` comes from the stored value `LIVE_ADS_SP` / `LIVE_ADS_CPC`. Apps Script's 15-minute `liveSnapshotJob` writes it
(through `liveAdsTick_`). It is a Script Property, not a cache, so the cache mirror cannot copy it. Until
`liveAdsTick_` runs here, `ads` is `null` on this backend, and the page would lose ad spend and TACoS on Live vs Last
Year. Parity skips `ads` for this route.

**Batch 11's `liveAdsTick_` (and `liveAdsBackTick_`) needs Vishesh's batch 6 first.** They ask the Ads API for reports
and read them with `ppcStatus_`, `adsWideRows_` and `adsCall_`, which batch 6 (ads) ports.

### Odd behaviour kept (Apps Script does the same; don't "fix" it)
1. **`ba:create` and `ba:poll` always use Ridhi's (SP) keys**, whatever `brand` says. Code.gs calls them without
   `setBrand_`. `ba:create` never passes `back`, so it always asks for the most recent complete period.
2. **`ba:create`'s `window` uses the arrow "â†’"**: BrandAnalytics.gs's own characters (the live file spells "→" that
   way). This also corrected 7c's `listing:sqpAsk`, which uses the same function. MarketBasket.gs has a real "→", so
   `listing:basketAsk` keeps it.
3. **Search Terms rows: `clickShare` holds the click-share RANK.** The shaper takes the first key matching
   /click.?share/, and Amazon's `clickShareRank` comes before `clickShare`.
4. **`daily:recent` reads only Ridhi's Shopify store**, and only when both `SHOPIFY_STORE` and `SHOPIFY_TOKEN` are set.
   Otherwise the answer has no `SHOP`, and says nothing about it. A Shopify failure goes in `d.shopError`, inside `d`
   beside `SHOP`, cut to 160 characters. An orders book that can't be opened is skipped without an error.
5. **`live:yoy` hides some failures:**
   - If the week's call fails, `week` is `[]`.
   - With no token for the brand's store, `shop` is `{err:'no Shopify store set up for <b>'}`.
   - Any other Shopify failure goes in `shop.err` (200 characters).
   - A Meta failure gives `{configured:true, err}`.
   - With no Meta settings, `meta` is `{configured:false}`.
   - A failure of today's, last year's or last week's call fails the whole answer.
6. **On the days US clocks change, hour 0 carries the wrong UTC offset.** `liveIso_` takes the offset at noon. For
   example, 1 Nov 2026 00:00 is written `-08:00`, but the clocks only change at 2 am.
7. **`live:range` keys rows by their day**, so a second row on the same day replaces the first.
8. **`live:hist` with a bad or missing `day` uses today** (Pacific). The ad archive is cut at `> day`, so today's archive
   row is included, while every other slice stops at `< day`.
9. **`sales:cat` on an empty catalog has no `book` field** in the answer. `book` is FriBooks's name for the workbook,
   "FabriCrush Inventory · Ridhi".
10. **Error texts keep the old files' exact characters**, including Shopify.gs's "â€”" and "â†’".
11. **The script cache:** a finished day is kept 6 hours, Meta's answer 5 minutes. A value over 100 KB is not kept, it
    is just asked again. A restart empties the cache, which is the same as Apps Script dropping it.
12. **Small differences that can't be avoided:** an error raised inside Node (e.g. "not valid JSON") is worded the way
    Node words it, which may differ slightly from Apps Script. A Shopify or Meta address that can't be reached says
    "Address unavailable: <address>", as UrlFetchApp does.

### Settings (names only; the values live on the droplet)
- `SHOPIFY_STORE`, `SHOPIFY_TOKEN`: Ridhi's store.
- `CPC_SHOPIFY_STORE`, `CPC_SHOPIFY_TOKEN`: CPC's store.
- `META_TOKEN`, `META_AD_ACCOUNT`, `CPC_META_AD_ACCOUNT`, `META_API_VERSION`: Meta (not set = "not configured"; version
  not set = v23.0).
- `SP_*` / `CPC_*`: Amazon.
- `SUPABASE_*`: the cache tabs, the orders, the catalog, `LIVE_ADS_<b>`.

### Parity (on the droplet)
1. Run the mirror and the ERP copy first, so both sides read the same data: `sellora mirror` (for `live:hist`,
   `live:months`), then `sellora erp-copy` (for `daily:recent`, `sales:*`).
2. Then run `node tools/parity.ts --examples batch-5`.

- The `live:*` examples use finished past days, whose figures no longer move.
- `ba:create` asks Amazon for 1 report on each side, each run.
- `ba:poll` needs `PARITY_BA_TERMS_ID` and `PARITY_BA_SQP_ID`.
- Skipped fields: `asOf`, `at`, `live:yoy`'s `ads`, `live:months`'s `building`, `ba:create`'s `reportId`.

## Batch 9: the sales writes, ours, not Amazon (8 Dec 2026), SHADOW

| Route | Apps Script | File here | What it saves, and where | Status |
|---|---|---|---|---|
| `POST lads:put` | liveAdsPut_ (SalesLive.gs) | `uploads.ts` | an old Ads console report, summed by month → cache tab `monthAds`; its days → `adsDay` | **SHADOW: switch only together with `liveSnapshotJob`** |
| `POST lads:drop` | liveAdsDrop_ (SalesLive.gs) | `uploads.ts` | takes one uploaded month out of `monthAds`, and its uploaded days out of `adsDay` | **SHADOW: switch only together with `liveSnapshotJob`** |
| `POST ai:sales_insight` | saiInsight_ (SalesAI.gs) | `insight.ts` | Claude's 2–3 sentences → `sellora.ai_saved` (kind `sales_insight`); each call → `sellora.ai_calls` | SHADOW |

**The door is Code.gs's doPost, unchanged:**
- `AUTH_PROVIDER=none` refuses every POST first.
- Then WRITE_KEY (else API_KEY) must match.
- Then the sign-in check; `REQUIRE_SIGNIN=1` refuses a POST with nobody signed in.
- `ai:sales_insight` also keeps Code.gs's own line: with nobody signed in it answers "Sign in again — the backend could
  not confirm who you are (…)." even while REQUIRE_SIGNIN is not 1, so the Claude budget is never spent through the key
  alone.

**Nothing here reaches Amazon** (the tests check that no Amazon request is sent). Nothing was added to the read-only list.

**Where it is saved:**
- `lads:*`: the main cache tabs, through `cacheWrite_` (`sellora.cache_doc`). Each write sends its own live signal
  (`cache:monthAds`, `cache:adsDay`).
- `ai:sales_insight`: the kept weeks were the Script Property `SAI_KEEP`. Now each brand-week is one row of
  `sellora.ai_saved`, key `SP|2026-11-15` (store: `core/db/ai-saved.ts`). The table has existed since migration 0002, so
  **no new migration**.
- The AI log and the month's spend are `sellora.ai_calls`, as for `ai:ask`. The Claude engine is ListingAI.gs's, shared
  with `ai:ask` (`listing/ai.ts`).

### When they can switch
- **`lads:put` / `lads:drop` switch only together with `liveSnapshotJob` (batch 11, which moves last).**
  - Apps Script's 15-minute job also writes `adsDay` (Amazon's own days).
  - The cache mirror copies `monthAds` and `adsDay` from Apps Script, so an upload saved here is replaced at the next
    mirror run. On the test server that is harmless.
  - Apps Script's published live sheet reads its own `monthAds`.
  - On the switch day: set `MIRROR_SKIP=monthAds,adsDay` on the droplet.
- **`ai:sales_insight`** can switch once checked. Best after the one-time copy of `SAI_KEEP` into `ai_saved`.
  Otherwise each brand-week Apps Script already summarised costs one extra Claude call here.
- **Settings:** on the droplet, `WRITE_KEY` and `REQUIRE_SIGNIN` must be exactly as in old Sellora's Script Properties
  (docs/runbook.md), or the page's saves are refused after the switch.

### How it is checked
`test/sales-9.test.ts` runs **the old code itself** (SalesLive.gs, ListingAI.gs, SalesAI.gs, the read-only copies) in a
sandbox, next to the new routes:
- the same clock and the same stand-in Claude;
- every answer, every saved cache tab, the kept weeks and every request sent to Claude must be the same;
- `SAI_SYSTEM` is compared character for character.

### Odd behaviour kept (Apps Script does the same; don't "fix" it)
1. **The page's ads upload sends the READ key and no sign-in token.** `live-yoy.js` `yoyPost` sends `key: API.key`
   and no idToken. So the upload works only where WRITE_KEY is empty (or equal to API_KEY) and REQUIRE_SIGNIN is not 1.
   Otherwise it answers "Unauthorized." or "Sign in again before saving — …". `ai:sales_insight` (sent with
   `adsPost`) carries the write key and the token.
2. **`lads:put` cuts and rounds what it saves:**
   - at most 6,000 rows a month;
   - an item that is not a list is dropped;
   - ASIN upper-cased and cut to 12 characters, SKU cut to 80, the file name to 120;
   - numbers rounded to cents;
   - the file list keeps the newest 60.
   A month key only has to look like `yyyy-MM`, so `2026-13` is accepted. The brand must be `SP` or `CPC` in any case;
   "Ridhi" is refused.
3. **`lads:put` with no ad type means `sp`.** `lads:drop` with no ad type, or a brand or type that is not one, just
   answers "Nothing uploaded for that month.".
4. **`lads:drop` leaves the file in the file list.** It takes out only that month's uploaded days of that type;
   Amazon's own days stay.
5. **An uploaded day never replaces Amazon's own figure for that type.** It does replace an earlier upload.
   In `adsDay`, five of the day's six numbers are stored, re-ordered (impressions, clicks, spend, ad orders, ad sales);
   ad units are not kept. SalesLive.gs does the same.
6. **No lock:** two uploads at the same moment, and the later one wins.
7. **`ai:sales_insight` makes at most one Claude call per brand per week:**
   - The same facts again: the kept text, free.
   - Other facts for a week already written: no call, `{ ok: false, error, kept }`.
   - Only the newest 12 brand-weeks are kept. That limit came from a Script Property's size; it is kept.
   - The brand may be `ALL` (Ridhi + CPC).
8. **An answer with a number that is not in the facts is refused.** It is logged twice: the call with its cost, then a
   $0 row "refused: a number not in the facts" (Apps Script wrote a second "AI log" line). The $0 row counts in the
   month's number of calls, not in its dollars.
9. **A kept week that cannot be read counts as nothing kept** (as a property that did not parse). Saving a new kept
   week that fails answers "The AI summary failed: …" after Claude was paid, as Apps Script did.
10. **A Claude call that fails before Claude answers is still one `ai_calls` row, at $0** (e.g. 429 busy). Apps Script
    only wrote the log line. The dollars are the same.

### Parity (on the droplet)
POST examples are sent only with `PARITY_POST=1`. **Each one is refused before anything is saved, on both sides:**
- `lads:put`: brand `X`, and no month in the right form;
- `lads:drop`: a month never uploaded, for each brand;
- `ai:sales_insight`: brand `XX` (free).

The second `ai:sales_insight` example is **PAID** (`PARITY_AI=1` too). It is saiTest's made-up week (SP, 2000-01-02),
which calls Claude once on each side and is then kept as one of the 12 weeks, as running saiTest in the editor does.

How to run them:
- POSTs carry the droplet's `WRITE_KEY`.
- To get past the sign-in, add `PARITY_ID_TOKEN=…` (a signed-in person's token) **in the shell for that one run**. It
  stops working within an hour and is never saved.
- Skipped fields: `text`, `model`, `cached`, `costUsd`, `monthUsd`, `limitUsd` (Claude's own words, and each side's
  own budget).
- By hand, a POST is never sent.

## NEW: `POST ai:variation_insight` (16 Dec 2026, Vansh), no Apps Script original

The "✨ Ask AI" button of Sales → Variation Insights (`frontend/src/app/sales/variation-insights.js`). The page works out
its own findings (restock, ad money wasted, growing, shrinking, a missing size, dead stock, the colour / size / category
mix), writes each as one plain sentence with its numbers, and sends only those. Claude writes 3–6 short points.

| Route | Code | What it does | Status |
|---|---|---|---|
| `POST ?route=ai:variation_insight` | `variation-ai.ts` (vaiInsight_) | `{ ai, brand: SP \| CPC \| ALL, facts: { brand, period, window, compare, totals, findings } }` → `{ ok, points, model, cached, costUsd, monthUsd, limitUsd }` or `{ ok: false, error }` | NEW |

- **Sent with `?route=` in the address.** Code.gs has no such POST, so the POST list in `core/router/route-key.ts` (and the
  page's switch) stays exactly as Code.gs's: a plain POST `{ ai: 'variation_insight' }` answers "Unknown POST action.",
  as Apps Script would.
- **The same Claude rules as `ai:sales_insight`:** signed-in people only (index.ts); no `CLAUDE_API_KEY` → "AI not set up
  yet", no call; the monthly limit (`AI_MONTH_LIMIT_USD`, default 50) is checked before any call; one `ai_calls` row per
  call; AI_MODEL_FAST (default `claude-haiku-5-5`).
- **The number check:** an answer that names a number not in the facts is refused ("…Sellora's own points are shown")
  and logged as its own $0 row. The page checks the same again and always shows its own points.
- **Kept 6 hours only** (the shared cache, as `ai:ask`): the same facts again → the same points, free, even at the limit.
  Nothing goes into `ai_saved`: the page asks only when someone clicks, after seeing the price.
- **No parity** (nothing to compare with), no migration, no new setting.
- Tests: `backend/test/sales-variation-ai.test.ts` (stand-in Claude; both brands and both together; every error before
  Claude; AI off; the limit; the number check; every Claude failure; points cut to 6).

## Still to port (other batches)

No routes: every route of this module is ported (batches 5 and 9). What is left is the timers below (batch 11).

## Pricing-API .gs files (7)

| File | What it is | Kind | Status | Notes |
|---|---|---|---|---|
| BrandAnalytics.gs | Brand Analytics reports (SQP, top terms) | Sellora | SHADOW (batch 5) | `baCheck_` retired |
| OrderAudits.gs | Editor audits of Orders data and nightly caches | Sellora (editor-only) | AS | also holds mcfCheck/shopifyCheck (ERP) and accCheck (nightly scratch) |
| Returns.gs | FBA customer returns into cache "returns" | Sellora | AS | header says NOT DEPLOYED YET |
| SalesAI.gs | "This week in plain English" Claude summary | Sellora | SHADOW (batch 9) | `saiTest` (editor only) not ported |
| SalesAnalysis.gs | Sales Analysis from Orders workbooks in chunks | Sellora | SHADOW (batch 5) |  |
| SalesLive.gs | Live vs Last Year, snapshot sheet, month/ads caches | Sellora | routes SHADOW (batches 5, 9); liveSnapshotJob AS (batch 11) | LIVE_SHEET_ID |
| Shopify.gs | Shopify tokens, REST, orders, daily totals | shared | read part in `core/shopify` (batch 5) | shopifyDaily_ feeds nightly shop phase and SalesLive; shopifyOrders_/photos also serve ERP Shopify Orders |

## Cache tabs it reads or writes (8, via `?cache=`)

| Tab | What it is | Written by | Status |
|---|---|---|---|
| daily | Day totals per brand + SHOP, ~800 days | Nightly.gs:756 (nPhaseShop_) | AS |
| returns | FBA customer returns | Returns.gs:79 | AS |
| recent | Last days live top-up per brand | SalesLive.gs:356 | AS |
| shopCPC | CPC Shopify store days | SalesLive.gs:323 | AS |
| adsDay | Daily ad archive for live page | SalesLive.gs:273,571,586 | AS |
| monthAsin, monthWip | Month-by-product report plus work in progress | SalesLive.gs:525-529 | AS |
| monthAds | Uploaded monthly ad reports | SalesLive.gs:559,582 (liveAdsPut_/Drop_) | AS (written here too in batch 9, SHADOW: see above) |
| amzPage, amzWip | MSI data for live.html | SalesLive.gs:762-763 (liveAmzTick_) | AS |

## Timers (5)

| Timer | What it does | Where | Status |
|---|---|---|---|
| liveSnapshotJob | Live snapshot sheet, months, MSI, publish | Pricing-API/SalesLive.gs:424 (liveSnapshotSetup) | AS: batch 11, after Vishesh's batch 6 |
| selloraLiveTick | Amazon sales/ads, Shopify, Meta → Supabase | Sellora-Backend/src/index.ts:18-20 | AS |
| live YoY reload | Reloads today's live figures | sales/live-yoy.js:69 | AS |
| task bell | Re-reads tasks for the bell | sales/tasks.js:756 | AS |
| forecast fresh stock | Auto stock pull if older than 24 h, lock plus poll | sales/forecast.js:1116 (FO_RS) | AS |

### NEW (17 Dec 2026): `live:page` — Live vs Last Year through this backend
`?route=live:page[&day=yyyy-MM-dd][&days=1…800]` answers `sellora.page_data()`'s own JSON, read with the service role
(`core/db/live-figures.ts`). The page (`public/live-data.js`) uses it on new Sellora through `window.LIVE_DATA_VIA`
(set in `sales/brand-analytics.js`), so the browser no longer needs the public key there. Answers of 10 days or fewer are
kept 60 s in memory (many pages at once = one database call). No Apps Script function, so no parity. Once old Sellora stops,
migration `0021_page_data_private.sql` takes the anonymous right away (docs/runbook.md).

### NEW (2 Jan 2027): `hov:months` — Dashboard › Overview's months by parent
`?route=hov:months&brand=SP|CPC[&month=yyyy-MM]` (`overview.ts`, the sums in `overview-calc.ts`) answers ONE prepared answer
for the page `frontend/src/app/sales/hov.js`: the brand's parents (with the month of their first sale, and `g: 'mwc'` for
My Whimsical Corner in CPC's account), every month's figures per parent, the children of the month asked and the one
before, the ad report types uploaded per month, the brand's own order count, and Amazon's own month totals to compare
with. Read only: the cache tabs `monthAsin`, `monthAds`, `adsAsinDay`, `adsAsinMonth`, `hovLaunch`, `matchBiz`, `matchAds` and the brand's catalog. No Amazon call,
nothing written. An answer is kept 5 minutes in memory. No month = the month running (Pacific).
- Ad figures per product: the month's uploaded report (`monthAds`); with none, the nightly read `adsAsinDay` (Sponsored Products, by day, 45 days) when the whole month lies inside it (type `auto`; the running month: its days so far); then the month the job `admonths` kept while it was whole (`adsAsinMonth`, type `kept`). A month with none of these has `null` ad figures, never 0, and never a part of a month.
- A listing in the catalog with no parent is its own row; a listing the catalog no longer has goes under the one row `GONE`.
- A parent's orders are its children's added up (an order with two sizes counts twice); `orders` is the brand's own count.
- New and old: by default the page goes by the first sale (the 6 months that end with the month on view). When the cache tab `hovLaunch` holds a kept list for the brand, `{ v, at, d: { SP | CPC: { new: [parent ASINs], groups: { name: [parent ASINs] } } } }`, the answer hands it on as `launch` and the page goes by it: the listed parents are New, each named group has its own card, everything else is old. Nothing in the backend writes `hovLaunch`: it is a row Vishesh adds by hand.
No Apps Script function, so no parity.
