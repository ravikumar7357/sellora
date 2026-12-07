# Module: ads — owner Vishesh

**No code yet (Step 1).** This module will port, one route at a time, what Pricing-API (Apps Script) does today for the
Ads screens: Account trends, Search Terms, Placement, Daypart, PPC & Organic, Deal Calendar, Planner, HDA, inventory guard. Until a route is ported, this backend answers it with 501 "not ported yet" and the
pages keep calling Apps Script (`frontend/config/backend.js`).

How a route moves: [docs/migration-plan.md](../../../../docs/migration-plan.md). Source of these lists:
[docs/ownership.md](../../../../docs/ownership.md) (built from Pricing-API/Code.gs doGet / doPost on 4 Dec 2026 — re-read
Code.gs before porting; it keeps changing until Step 4).

## Routes to port (17)

| Route | Method | Apps Script function | .gs file | Called from (Pricing-App/src/app) | Status | Notes |
|---|---|---|---|---|---|---|
| `ads:profiles` | GET | adsProfilesBoth_ | AdsApi.gs | — | AS | no caller in Sellora; R-one Backend/ has a port |
| `ads:ppcCreate` | GET | ppcCreate_ | AdsApi.gs | listing/launch.js | AS |  |
| `ads:ppcRange` | GET | ppcCreateRange_ | AdsApi.gs | ads/placement.js, ads/ppc-organic.js | AS |  |
| `ads:ppcStatus` | GET | ppcStatus_ | AdsApi.gs | ads/placement.js, ads/ppc-organic.js, listing/launch.js | AS |  |
| `ads:ppcFetch` | GET | ppcFetch_ | AdsApi.gs | ads/placement.js, ads/ppc-organic.js, listing/launch.js | AS |  |
| `daily:sales` | GET | dailySalesChunk_ | WeeklyPpc.gs | ads/placement.js | AS |  |
| `imgs` | GET | lhImages_ | Research.gs | ads/deal-calendar.js, ads/planner.js, listing/flat-file.js, listing/stock-import.js | AS |  |
| `parents` | GET | catParents_ | Research.gs | ads/placement-decide.js, ads/ppc-new.js, ads/search-terms.js, listing/launch.js, listing/listing-content.js, listing/listing-workspace.js, listing/season-planner.js, listing/title-fix.js | AS |  |
| `weekly:sales` | GET | weeklySalesChunk_ | WeeklyPpc.gs | ads/ppc-organic.js, core/nav.js | AS |  |
| `weekly:keys` | GET | weeklyKeys_ | WeeklyPpc.gs | — | AS | no caller in Sellora; R-one Backend/ has a port |
| `traffic:create` | GET | trafficCreate_ | WeeklyPpc.gs | ads/ppc-organic.js | AS |  |
| `traffic:status` | GET | trafficStatus_ | WeeklyPpc.gs | ads/ppc-organic.js | AS |  |
| `traffic:fetch` | GET | trafficFetch_ | WeeklyPpc.gs | ads/ppc-organic.js | AS |  |
| `agNow:ask` | GET | agNowAsk_ | SearchTerms.gs | — | AS | no caller in Sellora; no caller found in the repo — confirm, then retire |
| `agNow:get` | GET | agNowGet_ | SearchTerms.gs | — | AS | no caller in Sellora; no caller found in the repo — confirm, then retire |
| `adState:build` | GET | adStateAll_ | SearchTerms.gs | — | AS | no caller in Sellora; no caller found in the repo — confirm, then retire |
| `POST ai:plan` | POST | aiPlan_ | ListingAI.gs | ads/search-terms.js | AS |  |

## Pricing-API .gs files (12)

| File | What it is | Kind | Status | Notes |
|---|---|---|---|---|
| AdsApi.gs | Amazon Ads API: token, profiles, PPC reports, editor checks | shared core (Ads login) | AS |  |
| AdsDecide.gs | Search terms/targets split settled vs recent days | Sellora | AS | writes stSettled…plcRecent to the Ads cache; decStart/decTick timers |
| AdsEntities.gs | SP campaigns/ad groups/keywords IDs, bids; Ads cache book | Sellora | AS | adsBook_/adsPut_/adsCacheRead_ (:81/:101/:114), ADS_TABS (:77) |
| AmazonMatch.gs | Amazon's own day totals (matchBiz/matchAds) | Sellora | AS | **unclear**: read by ads/account-trends.js and sales/sales-check.js |
| CreatorProbe.gs | Editor probe: Ads key vs Creator Connections/Attribution | Sellora (editor-only) | AS | **unclear**: may serve ERP Content Creators |
| SearchTerms.gs | Search-term/targeting/ad-group/placement report plumbing | Sellora | AS | also holds diagnostics fulfilDiag_/shopTest_/mcfDiag_ (ERP, DEBUG_ROUTES) |
| V2Ads.gs | ORDERS_V2: ad report with units column | Sellora | AS |  |
| V2Merge.gs | ORDERS_V2: merges keeping extra positions | Sellora | AS |  |
| V2Nightly.gs | Second nightly worker: v2_* caches | Sellora | AS | v2Tick 10 min; scratch V2N_SCRATCH_ID |
| V2Orders.gs | ORDERS_V2: orders per ASIN chunk reader | Sellora | AS |  |
| V2Test.gs | Editor checks for ORDERS_V2 (test_* caches) | Sellora (editor-only) | AS |  |
| WideTest.gs | Hand-run test of four 30-day ad reports | Sellora (editor-only) | AS |  |

## Cache tabs it reads or writes (19, via `?cache=`)

| Tab | What it is | Written by | Status |
|---|---|---|---|
| weekly | Per-ASIN week units/revenue (Orders) | Nightly.gs:504 | AS |
| dailyAsin | Per-ASIN per-day units, 45 days | Nightly.gs:505 | AS |
| ads | Ad spend/sales per day per brand | Nightly.gs:898 | AS |
| adsAsin | SP ads per ASIN per week | Nightly.gs:899 | AS |
| adsAsinDay | SP ads per ASIN per day | Nightly.gs:900 | AS |
| srchTerm | 30-day search terms | Nightly.gs:901 | AS |
| targeting | 30-day targets | Nightly.gs:902 | AS |
| adGroup | 30-day ad groups / advertised products | Nightly.gs:903; SearchTerms.gs:263,288 (agNow) | AS |
| placement | 30-day placement report | Nightly.gs:904 | AS |
| sessions | Sessions/page views per ASIN week | Nightly.gs:992,1031 | AS |
| matchBiz | Seller Central day totals | AmazonMatch.gs:294 | AS |
| matchAds | Ads console day totals | AmazonMatch.gs:295 | AS |
| v2_weekly, v2_dailyAsin | Orders per ASIN, second worker | V2Nightly.gs:181-182 | AS |
| v2_adsAsin, v2_adsAsinDay | Ad units per ASIN, second worker | V2Nightly.gs:315-316 | AS |
| stD14, stD60, tgtD14, tgtD60, plcD14, plcD60 | 14/60-day search-term/target/placement windows | **no writer** | NEW |
| adEntities | SP campaigns, ad groups, IDs, bids, negatives | AdsEntities.gs:229 | AS |
| stSettled, stRecent | Search terms, settled vs recent 7-day sales | AdsDecide.gs:314,429 | AS |
| tgtSettled, tgtRecent | Targets, settled vs recent | AdsDecide.gs:314,429 | AS |
| plcSettled, plcRecent | Placements, settled vs recent | AdsDecide.gs:314,429 | AS |

## Timers (1)

| Timer | What it does | Where | Status |
|---|---|---|---|
| entTick | Ads entities read | Pricing-API/AdsEntities.gs:146 (entSetup) | AS |
