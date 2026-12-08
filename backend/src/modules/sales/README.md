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

## Still to port (other batches)

| Route | Method | Apps Script function | .gs file | Called from (Pricing-App/src/app) | Status |
|---|---|---|---|---|---|
| `POST lads:put` | POST | liveAdsPut_ | SalesLive.gs | sales/live-yoy.js | AS |
| `POST lads:drop` | POST | liveAdsDrop_ | SalesLive.gs | sales/live-yoy.js | AS |
| `POST ai:sales_insight` | POST | saiInsight_ | SalesAI.gs | sales/sales-insight.js | AS |

## Pricing-API .gs files (7)

| File | What it is | Kind | Status | Notes |
|---|---|---|---|---|
| BrandAnalytics.gs | Brand Analytics reports (SQP, top terms) | Sellora | SHADOW (batch 5) | `baCheck_` retired |
| OrderAudits.gs | Editor audits of Orders data and nightly caches | Sellora (editor-only) | AS | also holds mcfCheck/shopifyCheck (ERP) and accCheck (nightly scratch) |
| Returns.gs | FBA customer returns into cache "returns" | Sellora | AS | header says NOT DEPLOYED YET |
| SalesAI.gs | "This week in plain English" Claude summary | Sellora | AS |  |
| SalesAnalysis.gs | Sales Analysis from Orders workbooks in chunks | Sellora | SHADOW (batch 5) |  |
| SalesLive.gs | Live vs Last Year, snapshot sheet, month/ads caches | Sellora | routes SHADOW (batch 5); liveSnapshotJob AS (batch 11) | LIVE_SHEET_ID |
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
| monthAds | Uploaded monthly ad reports | SalesLive.gs:559,582 (liveAdsPut_/Drop_) | AS |
| amzPage, amzWip | MSI data for live.html | SalesLive.gs:762-763 (liveAmzTick_) | AS |

## Timers (5)

| Timer | What it does | Where | Status |
|---|---|---|---|
| liveSnapshotJob | Live snapshot sheet, months, MSI, publish | Pricing-API/SalesLive.gs:424 (liveSnapshotSetup) | AS: batch 11, after Vishesh's batch 6 |
| selloraLiveTick | Amazon sales/ads, Shopify, Meta → Supabase | Sellora-Backend/src/index.ts:18-20 | AS |
| live YoY reload | Reloads today's live figures | sales/live-yoy.js:69 | AS |
| task bell | Re-reads tasks for the bell | sales/tasks.js:756 | AS |
| forecast fresh stock | Auto stock pull if older than 24 h, lock plus poll | sales/forecast.js:1116 (FO_RS) | AS |
