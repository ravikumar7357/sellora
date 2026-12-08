# Module: ads — owner Vishesh

This module ports what Pricing-API (Apps Script) does for the Ads screens: Account trends, Search Terms, Placement,
Daypart, PPC & Organic, Deal Calendar, Planner, HDA, inventory guard. The pages keep calling Apps Script until a route is
switched (`frontend/config/backend.js`); a ported route is **SHADOW**: built here, compared with `tools/parity.ts`.

How a route moves: [docs/migration-plan.md](../../../../docs/migration-plan.md). Source of these lists:
[docs/ownership.md](../../../../docs/ownership.md).

## Routes (17): 13 SHADOW (batch 6), 3 retired, 1 to come (batch 8)

| Route | Method | Apps Script function | .gs file | Called from (Pricing-App/src/app) | Status | Here |
|---|---|---|---|---|---|---|
| `ads:profiles` | GET | adsProfilesBoth_ | AdsApi.gs | — (a connection test) | **SHADOW** (6) | `ppc.ts` |
| `ads:ppcCreate` | GET | ppcCreate_ | AdsApi.gs | listing/launch.js | **SHADOW** (6) | `ppc.ts` |
| `ads:ppcRange` | GET | ppcCreateRange_ (+ SearchTerms.gs adsAsk_) | AdsApi.gs | ads/placement.js, ads/ppc-organic.js | **SHADOW** (6) | `ppc.ts` |
| `ads:ppcStatus` | GET | ppcStatus_ | AdsApi.gs | ads/placement.js, ads/ppc-organic.js, listing/launch.js | **SHADOW** (6) | `ppc.ts` |
| `ads:ppcFetch` | GET | ppcFetch_ | AdsApi.gs | ads/placement.js, ads/ppc-organic.js, listing/launch.js | **SHADOW** (6) | `ppc.ts` |
| `daily:sales` | GET | dailySalesChunk_ | WeeklyPpc.gs | ads/placement.js | **SHADOW** (6) | `weekly.ts` |
| `imgs` | GET | lhImages_ | Research.gs | ads/deal-calendar.js, ads/planner.js, listing/flat-file.js, listing/stock-import.js | **SHADOW** (6) | `catalog.ts` |
| `parents` | GET | catParents_ | Research.gs | ads/placement-decide.js, ads/ppc-new.js, ads/search-terms.js, listing/… | **SHADOW** (6) | `catalog.ts` |
| `weekly:sales` | GET | weeklySalesChunk_ | WeeklyPpc.gs | ads/ppc-organic.js, core/nav.js | **SHADOW** (6) | `weekly.ts` |
| `weekly:keys` | GET | weeklyKeys_ | WeeklyPpc.gs | — | **SHADOW** (6) | `weekly.ts` |
| `traffic:create` | GET | trafficCreate_ | WeeklyPpc.gs | ads/ppc-organic.js | **SHADOW** (6) | `weekly.ts` |
| `traffic:status` | GET | trafficStatus_ | WeeklyPpc.gs | ads/ppc-organic.js | **SHADOW** (6) | `weekly.ts` |
| `traffic:fetch` | GET | trafficFetch_ | WeeklyPpc.gs | ads/ppc-organic.js | **SHADOW** (6) | `weekly.ts` |
| `agNow:ask` | GET | agNowAsk_ | SearchTerms.gs | — | **retire** (6) | not ported: 501 |
| `agNow:get` | GET | agNowGet_ | SearchTerms.gs | — | **retire** (6) | not ported: 501 |
| `adState:build` | GET | adStateAll_ | SearchTerms.gs | — | **retire** (6) | not ported: 501 |
| `POST ai:plan` | POST | aiPlan_ | ListingAI.gs | ads/search-terms.js | AS | batch 8 |

`ads:profiles` and `weekly:keys` have no caller in the page either, but are ported: `weekly:sales` needs the same code,
and `ads:profiles` is the quickest check that the droplet's Ads keys work.

### Why three routes are retired

`agNow:ask`, `agNow:get` and `adState:build` have **no caller**: not in the page copy, not in any ridhi-apps app (searched
on 8 Dec: the current commit, devA, main and devB; the only mentions are route lists, docs, and a Replenish test that names
`adState` as "a GET that writes"). Here they answer 501 "not ported yet". Deleting them from Apps Script needs a yes from
whoever has Apps Script access first.

**The `adGroup` cache is not lost with them.** `agNow:get` and `adState:build` rewrote it by hand, but the nightly ads pass
writes it every night (Nightly.gs ~line 903, `cacheWrite_('adGroup', …)`) and then marks each row's running / paused
letter itself (Nightly.gs:906 calls `adStateAll_()`). The nightly moves in **batch 13**: the FUNCTIONS `adStateAll_`,
`adStateOf_`, `adsListAll_` (the `/sp/productAds|adGroups|campaigns/list` reads) and `adsWideFoldAg_` are ported then, as
part of the nightly; only the ROUTES are retired here. Until batch 13, Apps Script's nightly keeps writing `adGroup` and the
cache mirror copies it.

## What these routes read, and the read-only list

Nothing here changes Amazon. Every Amazon call is on the read-only list (`core/amazon/writes.ts`), tested by name:

| Call | Routes | List |
|---|---|---|
| Ads `GET /v2/profiles` (listProfiles) | `ads:profiles`, the profile lookup | `ADS_KNOWN_READS` |
| Ads `POST /reporting/reports` (createAsyncReport), type `spAdvertisedProduct` | `ads:ppcCreate`, `ads:ppcRange` | `ADS_KNOWN_READS`, `ADS_REPORT_TYPES_READ` |
| Ads `GET /reporting/reports/{id}` (getAsyncReport) | `ads:ppcStatus`, `ads:ppcFetch` | `ADS_KNOWN_READS` |
| SP `createReport` `GET_SALES_AND_TRAFFIC_REPORT` | `traffic:create` | `SP_REPORT_TYPES_READ` |
| SP `getReport`, `getReportDocument` | `traffic:status`, `traffic:fetch` | `SP_KNOWN_READS` (7b) |
| SP `searchCatalogItems` | `imgs`, `parents` | `SP_KNOWN_READS` (batch 3) |

The report download links (Ads and SP) are Amazon's own storage, fetched plain with none of our headers, as Apps Script does.

**Where things come from**

- The brand: `brand=CPC` (any case) is CPC, anything else is Ridhi (SP), as Code.gs `setBrand_`. `ads:profiles` always
  answers both brands.
- The Ads login, call, host and profile: core (`core/ads/login.ts`, the port of AdsApi.gs's `adsToken_`, `adsCall_`,
  `adsHost_`, `adsProfileId_`), with the settings of the same names (`SP_ADS_CLIENT_ID` …, `SP_ADS_PROFILE_ID` …).
- The orders (`daily:sales`, `weekly:sales`): `bookOpen_` (`core/data/books.ts`), from Sellora's hourly copy of the ERP's
  orders. Book 0 = Ridhi, book 1 = CPC, the same rows and row numbers as Apps Script.
- `chanOk_` and the 20,000-row chunk size have their own copy in `plumbing.ts` (the listing module has its own for
  sales30). They move to one shared place after go-live.
- `weeklySalesChunk_` keeps its `withDays` parameter (the per-ASIN per-day figures) for the nightly run in batch 13; the
  `?weekly=sales` route never passes it.
- Ported from this repo's copy of the .gs files, which matches ridhi-apps commit `e23c2c7d` line for line. The live Apps
  Script was not compared (`apps-script-live` was not there on 8 Dec): compare before the switch.

## Odd behaviour kept (not fixed)

1. **Thrown, not answered.** `ads:ppcCreate`, `ads:ppcStatus`, `ads:ppcFetch` (download), `traffic:create`,
   `traffic:status` and `traffic:fetch` throw on an Amazon error instead of answering `ok:false`; the door turns it into
   `{ ok: false, error }`, cut to 300 characters, as Code.gs's catch does. The other routes catch their own errors.
2. **A bad-JSON error's wording comes from Node.** When a downloaded report is not JSON (`ads:ppcFetch`, `traffic:fetch`),
   the error text is the JavaScript engine's own (`Unexpected token '<', "<html>…" is not valid JSON` in Node 24). Apps
   Script's engine words it differently, so that one error text cannot be copied exactly. Every other error text is
   Apps Script's.
3. **`ads:ppcCreate` has no duplicate handling.** A second identical ask the same day gets Amazon's 425 as an error;
   `ads:ppcRange` (through `adsAsk_`) answers it with the report Amazon already has (`status: 'DUPLICATE'`, `dup: true`).
4. **`ads:ppcCreate` days:** `days=0` or not a number → 30; under 1 → 1; over 90 → 90. Ends yesterday (Pacific).
5. **`ads:ppcRange` dates** are checked only for their shape (`yyyy-MM-dd`, anything after the 10th character dropped). A
   date that is not a real day (say `2026-13-01`) gives a day count of NaN, passes both range checks, and Amazon is asked.
6. **`ads:ppcFetch` shapes:** a SUMMARY report gives flat totals per ASIN even with `gran=day`; a DAILY one gives per ASIN
   per week (Sunday→Saturday); `gran=day` gives whole-account totals per date only; `gran=both` gives both plus per ASIN
   per day for the last 45 days. A row whose date is not a date is skipped per ASIN but still counted per date. A
   download that is plain JSON (not gzip) is read as it is; empty, `[]`, `null` or `{}` → `{ ok, n: 0, weekly: false, asins: {} }`.
7. **`ads:ppcFetch` / `ads:ppcStatus`**: "not ready" covers FAILED too (`Report is not ready yet (FAILED). <reason>`).
8. **`ads:profiles`**: an answer that is not a list fails that brand with `list.map is not a function`.
9. **`weekly:sales`** answers `dayFrom: ''` and no `asinDays` (the route never asks for days). Weeks outside the window are
   dropped; `weeks` 0 or not a number → 26, at most 104.
10. **`daily:sales`** counts an order once per CHANGE of order id between neighbouring lines, so an order split across two
    chunks is counted in both (the page compares `firstOrder` / `lastOrder`). Rows with no ASIN are counted (weekly drops them).
    `days` 0 → 400, at most 800.
11. **`book`** not a number → book 0; a book that does not exist → `No orders workbook #<n>.` (negative numbers too).
12. **`traffic:create` with no `start` / `end`** sends `undefinedT00:00:00Z` to Amazon, and its answer has no `start` / `end`.
13. **`traffic:fetch`**: a document that says GZIP but is not → `Could not decompress gzip.` (no plain-text fallback here,
    unlike `ads:ppcFetch`). Buy Box page views = `buyBoxPercentage × pageViews / 100`, rounded to a whole number.
14. **`imgs` / `parents`** drop anything that is not a 10-character ASIN (`N/A`…) before asking, keep at most 20, and
    answer `no valid ASINs in the request` when nothing is left.
15. **`weekly:keys`** goes by the Pacific day: Saturday evening in Pacific time is still the old week even though UTC has
    moved on.
