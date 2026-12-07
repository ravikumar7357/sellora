# Module: sales — owner Vansh

**No code yet (Step 1).** This module will port, one route at a time, what Pricing-API (Apps Script) does today for the
Sales screens: Sales Dashboard, Live vs Last Year, Sales Alerts, Forecast, Action Tracker, Returns, Sales Analysis, Parent Listing Review, Brand Analytics, Profit & Margin. Until a route is ported, this backend answers it with 501 "not ported yet" and the
pages keep calling Apps Script (`frontend/config/backend.js`).

How a route moves: [docs/migration-plan.md](../../../../docs/migration-plan.md). Source of these lists:
[docs/ownership.md](../../../../docs/ownership.md) (built from Pricing-API/Code.gs doGet / doPost on 4 Dec 2026 — re-read
Code.gs before porting; it keeps changing until Step 4).

## Routes to port (13)

| Route | Method | Apps Script function | .gs file | Called from (Pricing-App/src/app) | Status | Notes |
|---|---|---|---|---|---|---|
| `daily:recent` | GET | dailyRecent_ | WeeklyPpc.gs | ads/account-trends.js, sales/sales-dashboard.js | AS |  |
| `live:yoy` | GET | liveYoy_ | SalesLive.gs | sales/live-yoy.js | AS |  |
| `live:range` | GET | liveRange_ | SalesLive.gs | sales/live-yoy.js | AS |  |
| `live:hist` | GET | liveHist_ | SalesLive.gs | sales/live-yoy.js | AS |  |
| `live:months` | GET | liveMonths_ | SalesLive.gs | sales/live-yoy.js | AS |  |
| `ba:check` | GET | baCheck_ | BrandAnalytics.gs | — | AS | no caller in Sellora; no caller found in the repo — confirm, then retire |
| `ba:create` | GET | baCreate_ | BrandAnalytics.gs | sales/brand-analytics.js | AS |  |
| `ba:poll` | GET | baPoll_ | BrandAnalytics.gs | sales/brand-analytics.js | AS |  |
| `sales:cat` | GET | saCatalog_ | SalesAnalysis.gs | listing/listing-rules.js, sales/sales-analysis.js | AS |  |
| `sales:chunk` | GET | saChunk_ | SalesAnalysis.gs | sales/sales-analysis.js | AS |  |
| `POST lads:put` | POST | liveAdsPut_ | SalesLive.gs | sales/live-yoy.js | AS |  |
| `POST lads:drop` | POST | liveAdsDrop_ | SalesLive.gs | sales/live-yoy.js | AS |  |
| `POST ai:sales_insight` | POST | saiInsight_ | SalesAI.gs | sales/sales-insight.js | AS |  |

## Pricing-API .gs files (7)

| File | What it is | Kind | Status | Notes |
|---|---|---|---|---|
| BrandAnalytics.gs | Brand Analytics reports (SQP, top terms) | Sellora | AS | Analytics screen (hidden), also MSI |
| OrderAudits.gs | Editor audits of Orders data and nightly caches | Sellora (editor-only) | AS | also holds mcfCheck/shopifyCheck (ERP) and accCheck (nightly scratch) |
| Returns.gs | FBA customer returns into cache "returns" | Sellora | AS | header says NOT DEPLOYED YET |
| SalesAI.gs | "This week in plain English" Claude summary | Sellora | AS |  |
| SalesAnalysis.gs | Sales Analysis from Orders workbooks in chunks | Sellora | AS |  |
| SalesLive.gs | Live vs Last Year, snapshot sheet, month/ads caches | Sellora | AS | liveSnapshotJob 15 min; LIVE_SHEET_ID |
| Shopify.gs | Shopify tokens, REST, orders, daily totals | shared | AS | shopifyDaily_ feeds nightly shop phase and SalesLive; shopifyOrders_/photos also serve ERP Shopify Orders |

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
| liveSnapshotJob | Live snapshot sheet, months, MSI, publish | Pricing-API/SalesLive.gs:424 (liveSnapshotSetup) | AS |
| selloraLiveTick | Amazon sales/ads, Shopify, Meta → Supabase | Sellora-Backend/src/index.ts:18-20 | AS |
| live YoY reload | Reloads today's live figures | sales/live-yoy.js:69 | AS |
| task bell | Re-reads tasks for the bell | sales/tasks.js:756 | AS |
| forecast fresh stock | Auto stock pull if older than 24 h, lock plus poll | sales/forecast.js:1116 (FO_RS) | AS |
