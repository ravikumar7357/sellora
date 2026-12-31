# Module: ads — owner Vishesh

This module ports what Pricing-API (Apps Script) does for the Ads screens: Account trends, Search Terms, Placement,
Daypart, PPC & Organic, Deal Calendar, Planner, HDA, inventory guard. The pages keep calling Apps Script until a route is
switched (`frontend/config/backend.js`); a ported route is **SHADOW**: built here, compared with `tools/parity.ts`.

How a route moves: [docs/migration-plan.md](../../../../docs/migration-plan.md). Source of these lists:
[docs/ownership.md](../../../../docs/ownership.md).

## Routes (17): 14 SHADOW (13 in batch 6, `POST ai:plan` in batch 8), 3 retired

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
| `POST ai:plan` | POST | aiPlan_ | ListingAI.gs | ads/search-terms.js | **SHADOW** (8) | `plan.ts`, `plan-prompt.ts` |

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

## `POST ai:plan` — Plan my moves (batch 8)

**It only writes a plan. It never changes ads.** Search Term Analysis sends its own top ~50 suggestions (`rows`, each with
a key `k`); Claude groups and orders them into at most 7 moves (title, one sentence why, the keys it covers), and a move
may only name keys that were sent. The page then ticks those rows; anything that really changes a bid, budget, campaign or
keyword goes through the page's own review list later, never through this route. **No Amazon call at all**, so there is
nothing for `AMAZON_WRITES` to block: a test runs it with `AMAZON_WRITES=0` and checks that the only request it sends goes
to Claude. What it writes is Sellora's own:

| Old (Apps Script) | Here |
|---|---|
| the "AI log" tab + `AI_USAGE_<yyyyMM>` | one `sellora.ai_calls` row per Claude call (route `plan SP` / `plan CPC` / `plan ALL`, the signed-in person's email); this month's spend = the sum of its rows |
| Script Property `AI_PLAN_DAY` (`{ day, n: { SP, CPC, ALL } }`) | the same stored value in `sellora.job_cursor` (`core/gas/properties.ts`), counted BEFORE the call, as the old code |
| CacheService, 6 hours (`aiplan2_…`) | core's ScriptCache, the same key and time |
| Script Property `AI_MODEL_PLAN` | the setting `AI_MODEL_PLAN` (new in batch 8, `core/config/env.ts`); not set → `AI_MODEL_FAST` → `claude-haiku-5-5` |

- **The Claude engine is shared**, not copied: `aiClaude_` (with the 5th argument, the plan's own prompt), `aiMonth_`,
  `aiLog_`, `aiHash_`, `aiCost_`, `aiCut_` from `modules/listing/ai.ts` (exported in batch 9). `aiNum_` is not exported
  there, so `plan.ts` keeps a one-line copy. The prompt `AI_PLAN_SYSTEM` and the task `AI_PLAN` are copied character for
  character into `plan-prompt.ts`; the test runs the read-only ListingAI.gs and compares them, every error text, and every
  answer and every request to Claude, side by side.
- **Who may ask:** only a signed-in person, even while `REQUIRE_SIGNIN` is not 1 (Code.gs line 403): otherwise "Sign in
  again — the backend could not confirm who you are (<why>)." It spends the Claude budget, so never through the key alone.
- **Checks before any Claude call, in the old order:** signed in → `CLAUDE_API_KEY` set ("AI not set up yet") → brand
  SP / CPC / ALL → at least one usable row → this month's spend under `AI_MONTH_LIMIT_USD` (default 50) → the kept plan →
  fewer than 6 Claude calls today for this brand.
- **Parity:** two POST examples, sent only with `PARITY_POST=1`, both refused before Claude on either side (a brand that is
  not one; no rows). No paid example: a real plan costs money and uses one of the brand's 6 a day.
- **Side by side with Apps Script** (SHADOW): each backend keeps its own month's spend and its own day count, so together
  they can spend up to twice the limit (port map, risk 9).

## The timers (batch 13)

Apps Script runs five timers for the ads screens. They come here in four parts: **13a the nightly** (built), **13b `v2Tick`** (built),
**13c `matchTick`** (built), **13d `entTick` + `decStart` / `decTick`** (built). Code: `timers/`; by hand: `npm run adsjobs` (docs/runbook.md
"Ads timers").

| Timer | When | What it reads | What it writes | Status |
|---|---|---|---|---|
| `nightly` (Nightly.gs `nightlyTick`) | every 10 minutes; a fresh pass at the first tick of a new day at or after 05:00 India time (or after `--reset`) | the orders (Sellora's copy of the ERP's); Ridhi's Shopify store (orders, 800 days); per brand 3 × 31-day PPC reports and one 30-day search-term, targeting, ad-group and placement report; the Sponsored Products lists (product ads, ad groups, campaigns); SP Sales & Traffic per week | caches `daily`, `weekly`, `dailyAsin`, `ads`, `adsAsin`, `adsAsinDay`, `srchTerm`, `targeting`, `adGroup`, `placement`, `sessions`; state `NIGHTLY_STATE`; scratch job `nightly` | SHADOW (its steps daily, shop (11a), weekly, adsAsk, adsGet, sess); held until the ERP builds `shopSku` |
| `v2` (V2Nightly.gs `v2Tick`) | every 10 minutes; a round a day at the first tick at or after 05:00 once the MAIN nightly has started today's pass (or after `--reset`); never while the main nightly is in daily, shop, shopSku, weekly, adsAsk or adsGet | the orders again, now with an orders count; the main `weekly` cache (its check); per brand 3 × 31-day PPC reports WITH ad units (`ppcwu-…`) | caches `v2_weekly`, `v2_dailyAsin`, `v2_adsAsin`, `v2_adsAsinDay`; state `V2N_STATE`; scratch job `v2` | SHADOW |
| `match` (AmazonMatch.gs `matchTick`) | every 10 minutes; a pass a day at the first tick at or after 14:00 India time (the Pacific day has ended), or after `--reset` | per brand Seller Central's Business Report by date (SP-API Sales & Traffic, PARENT, by day) and the SP, SB and SD campaign reports per day; the last 62 days each pass, the first time two years / as far back as Amazon keeps | caches `matchBiz`, `matchAds` (days replaced, history kept); state `MATCH_STATE` | SHADOW. **Split 21 Dec 2026** (below): job `match` = the SP, SB, SD part → `matchAds`, `MATCH_STATE`; job `matchbiz` = the Business Reports part → `matchBiz`, `MATCH_BIZ_STATE` |
| `ent` (AdsEntities.gs `entTick`) | at 07:00 and 19:00 India time (by hand: `adsjobs ent` = `entRunNow`) | per brand eight Sponsored Products lists: keywords, targets, the four kinds of negative, campaigns, ad groups; and (UI 5, 17 Dec 2026, Sellora only) the portfolio names, `POST /portfolios/list`; since 26 Dec 2026 also each campaign's end date, from the campaigns list | cache `adEntities` (the Ads store), unchanged; and `adPortfolios` (main store: `{ v, at, err, d: { SP: { at, pf: { id: name }, cp: { campaignId: portfolioId }, end: { campaignId: 'YYYY-MM-DD' or '' } } } }`, side run: `side_adPortfolios`); no state | SHADOW |
| `dec` (AdsDecide.gs `decStart` + `decTick`) | every 10 minutes; a pass a day at the first tick at or after 15:00 India time, or after `--reset` | per brand three SUMMARY reports — search terms (`spSearchTerm`), targets (`spTargeting`), placements (`spCampaigns` by placement) — for two windows: settled (37 to 8 days ago) and recent (the last 7 days) | caches `stSettled`, `stRecent`, `tgtSettled`, `tgtRecent`, `plcSettled`, `plcRecent` (the Ads store, one brand replaced per report); state `DEC_STATE` | SHADOW |
| `windows` (new, 22 Dec 2026: no Apps Script twin) | every 10 minutes; a pass a day at the first tick at or after 17:00 India time, or after `--reset` | dec's three SUMMARY reports per brand, for the last 14 days and for the last 60 (two parts of 30 days), both ending yesterday (Pacific): 18 reports, at most 6 asked a tick | caches `stD14`, `stD60`, `tgtD14`, `tgtD60`, `plcD14`, `plcD60` (the main store, one brand replaced at a time); state `WINDOWS_STATE` | NEW: LIVE only when its six names are in `MIRROR_SKIP`; no parity (`docs/fill-listing.md`) |
| `periods` (new, 29 Dec 2026: no Apps Script twin) | every 10 minutes; a pass a day at the first tick at or after 16:00 India time, or after `--reset` | dec's three SUMMARY reports per brand, for the last full week (Sunday to Saturday) and for this month from its 1st to yesterday (Pacific): 12 reports, 6 on the 1st of the month, at most 6 asked a tick | caches `stLastWeek`, `tgtLastWeek`, `plcLastWeek`, `stMonth`, `tgtMonth`, `plcMonth` (the main store, one brand replaced at a time); state `PERIODS_STATE` | NEW: LIVE only when its six names are in `MIRROR_SKIP`; no parity (`docs/fill-listing.md`) |
| `budgets` (new, 23 Dec 2026: no Apps Script twin) | every 10 minutes; a pass a day at the first tick at or after 18:00 India time, or after `--reset` | per brand ONE DAILY report, `spCampaigns` by campaign, with the campaign's daily budget, spend, clicks, orders and sales: the last 9 days up to yesterday (Pacific), 31 days the first time or after missed nights; the first evening also the two 31-day reports before that | cache `adBudgets` (the main store, one brand laid over at a time, 62 days kept) and, from the same reports, `adCampDays` (120 days; not in `writes`, as `adPortfolios`); state `BUDGETS_STATE` | NEW: LIVE only when `adBudgets` is in `MIRROR_SKIP`; no parity (`docs/fill-listing.md`) |
| `changes` (new, 26 Dec 2026: no Apps Script twin) | every 10 minutes; a pass a day at the first tick at or after 20:00 India time, or after `--reset` | Amazon's change history, `POST /history` (read only), ten campaigns a request: 89 days for a campaign it never read, then the days since the last whole pass and two more. The campaigns come from `adEntities` and `adBudgets` | cache `adChanges` (the main store, one brand laid over at a time, a year kept); state `AD_CHANGES_STATE` | NEW: LIVE only when `adChanges` is in `MIRROR_SKIP` (`docs/fill-listing.md`) |
| `adids` (new, 26 Dec 2026: no Apps Script twin) | every 10 minutes; a pass a day at the first tick at or after 08:00 India time, or after `--reset` | per brand the list of its Sponsored Products product ads, enabled and paused, `POST /sp/productAds/list` (read only), 1,000 a page | cache `adIds` (the main store, one brand replaced at a time); state `AD_IDS_STATE` | NEW: LIVE only when `adIds` is in `MIRROR_SKIP` (`docs/fill-listing.md`) |
| `adproducts` (new, 30 Dec 2026: no Apps Script twin) | every 10 minutes; a pass a day at the first tick at or after 19:00 India time, or after `--reset` | per brand the advertised-products report (`spAdvertisedProduct`, SUMMARY, 7-day sales) of the last 7, 14 and 60 days (two parts of 30 days), ending yesterday (Pacific): 8 reports, at most 6 asked a tick | caches `agD7`, `agD14`, `agD60` (the main store, one brand replaced at a time); state `AD_PRODUCTS_STATE` | NEW: LIVE only when its three names are in `MIRROR_SKIP` (`docs/fill-listing.md`) |
| `today` (new, 24 Dec 2026: no Apps Script twin, no Amazon call) | a look every 10 minutes; a run when an ad report is newer than its last lists, none was saved in the last 30 minutes and the last lists are 2 hours old, or the page's code is another version, or after `--reset` | what Sellora keeps: ten ad reports, the stock, the listing cache, and the page's own documents (`core/db/page-docs.ts`) | caches `adTodayList`, `adReadyWords` (the main store); state `TODAY_LIST_STATE` | NEW: LIVE only when both names are in `MIRROR_SKIP` |
| `weeksave` (new, 25 Dec 2026: no Apps Script twin, no Amazon call) | a look every 10 minutes; a run when `weekly`, `adsAsin` or `sessions` is newer than at its last run and none was saved in the last 20 minutes, or after `--reset`; six tries, then the next report | those three reports and the weekly store (`core/db/page-docs.ts`) | the weekly store itself, `audit/weekly` + `weeklyrows/<n>` (`core/db/weekly-save.ts`), only when LIVE; cache `weekSaved` (a few words about it; side run: `side_weekSaved`); state `WEEK_SAVE_STATE` | NEW: LIVE only when `weekSaved` is in `MIRROR_SKIP` |

**The same ticks as Apps Script.** A tick works at most 4.5 minutes, saves where it got to after every step and stops; the
next tick carries on. Kept on purpose (not one long run that resumes): the state after every step is exactly Apps
Script's `NIGHTLY_STATE` (the page shows it through `?cacheState`, and it is copied on switch day); a tick that dies loses
at most one step; and Amazon sees the same pace of calls as today. What changed: the scratch tabs (`_weekly`, `_ads` …) are
rows in `sellora.job_scratch` (core's scratch store); the script lock is the runner's lease `job:nightly` (9 minutes);
failures mail through core's `jobAlert_` (only when `JOB_MAILS` or `MAIL_OUT` = 1, once in 6 hours per problem).

**The steps, in Apps Script's order:** daily → shop → shopSku → weekly → adsAsk → adsGet → sess → done.
`NIGHTLY_PHASES` (`timers/nightly.ts`) lists the steps that have code here: all but `shopSku` (`daily` and `shop` came in
batch 11a, 9 Dec, when batches 11 and 12 moved to Vishesh). `shopSku` stays with the ERP and is never added: it is skipped
(logged) to `weekly`. The weekly CHECK reads the `daily` cache the same pass has just written (in a side run `side_daily`).

**Live or side (core/jobs/live.ts).** The nightly runs on its own (`TIMERS` = 1, the real caches) only when every cache it
writes is in `MIRROR_SKIP` and nothing holds it back. Today the ERP hold does (`NIGHTLY_ERP_BUILDS_SHOPSKU = false`: the
ERP still needs Apps Script's `shopSku`), so it never does. By hand it is
a SIDE RUN: `side_<name>` copies, state `side_NIGHTLY_STATE`, scratch `side_nightly`, and it starts only after Apps
Script's own pass is done that day, one side run at a time. `tools/parity.ts --side batch-13a` compares each side copy with
Apps Script's real one of the same day.

**v2 (13b) follows the main nightly.** It reads where the main pass is (live: Sellora's `NIGHTLY_STATE`; in a side run:
Apps Script's `?cacheState`, because the main pass of that day ran there) and checks its orders against the main
`weekly`. So it goes live only together with the nightly (`status` shows it WAITING until then); its side run starts only
after Apps Script's own v2 round wrote `v2_adsAsin` today. `tools/parity.ts --side batch-13b` compares its four caches.

**match (13c) is ours** (owner settled 8 Dec: ads, Vishesh); sales reads its caches (sales-check.js, sales-charts.js). It
needs no other timer, so it can move on its own. Its caches ADD UP over time (a day is replaced only by a report that
arrived), so a side run starts from the mirror's copy; a side run that would be a first fill (two years of reports on
the same keys as Apps Script) is refused. On switch day `MATCH_STATE` is pasted in (`state:copy MATCH_STATE`).

**The split (21 Dec 2026, "Sales from Amazon", docs/fill-listing.md).** `matchBiz` is sales and `matchAds` is PPC, so
one pass now runs as two timers, each over its own report kinds, with its own state and lease: `matchbiz` (kind `biz` →
`matchBiz`, `MATCH_BIZ_STATE`) and `match` (kinds `sp`, `sb`, `sd` → `matchAds`, `MATCH_STATE`). The code of a pass is
the same translation (`matchTick(d, part)`; with no part it is AmazonMatch.gs as one). So `matchbiz` can go live on the
test server (`matchBiz` in `MIRROR_SKIP`) while `matchAds` is still copied from old Sellora. A pasted state that holds
the other part's reports (Apps Script's `MATCH_STATE` holds both) has them dropped at the next tick. New, not a
translation: the **first-fill hold** (`matchbiz` only). It runs next to Apps Script's own matchTick on the same keys,
so a scheduled pass that would be a first fill (two years of Business Reports) reads the 62-day refresh instead, keeps
the fill open (`held` in its state; `adsjobs status` says `first fill HELD`), and `sellora adsjobs matchbiz
--allow-first-fill` (`matchAllowFill`) does the whole fill once.

**ent and dec (13d) need no other timer**, so each can move on its own. ent keeps no state: every run reads everything,
so a side run is cheap (list calls, no reports) and there is nothing to copy on switch day. dec's reports have Apps
Script's names (`dec-…`), so a side run after Apps Script's pass is mostly answered with Apps Script's own reports (425
"duplicate"); when switching after that day's pass, `DEC_STATE` is pasted in so the pass is not run twice.
`tools/parity.ts --side batch-13d` compares the seven caches.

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
| Ads `POST /reporting/reports`, types `spAdvertisedProduct` (DAILY; and by ad group), `spSearchTerm`, `spTargeting`, `spCampaigns` | the nightly's adsAsk step (13a) | `ADS_KNOWN_READS`, `ADS_REPORT_TYPES_READ` |
| Ads `POST /sp/productAds/list`, `/sp/adGroups/list`, `/sp/campaigns/list` (a POST that only lists) | the nightly's ad on/off letters (13a); the first one also aidTick (26 Dec 2026: the Ad IDs) | `ADS_KNOWN_READS` (`listSponsoredProducts…`); `test/vishesh-ad-ids.test.ts` |
| SP `createReport` `GET_SALES_AND_TRAFFIC_REPORT`, `getReport`, `getReportDocument` | the nightly's sessions step (13a) | `SP_REPORT_TYPES_READ`, `SP_KNOWN_READS` |
| Ads `POST /reporting/reports` type `spAdvertisedProduct` (DAILY, with `unitsSoldClicks30d`), `GET /reporting/reports/{id}` | v2's adsAsk / adsGet (13b) | `ADS_KNOWN_READS`, `ADS_REPORT_TYPES_READ` |
| Ads `POST /reporting/reports` types `spCampaigns`, `sbCampaigns`, `sdCampaigns` (DAILY, by campaign), `GET /reporting/reports/{id}`; SP `createReport` `GET_SALES_AND_TRAFFIC_REPORT` (by date, PARENT), `getReport`, `getReportDocument` | matchTick (13c); the same three Ads report types: the live job's `liveAdsTick_`, `liveAdsBackTick_` (11b-2, `modules/sales/timers/`) | `ADS_KNOWN_READS`, `ADS_REPORT_TYPES_READ`, `SP_REPORT_TYPES_READ`, `SP_KNOWN_READS` |
| Shopify Admin API `GET /orders.json` (Ridhi's store; core's `shopifyGet_`, which can only GET) | the nightly's shop step (11a) | `test/shopify-readonly.test.ts` |
| Ads `POST /sp/keywords/list`, `/sp/targets/list`, `/sp/negativeKeywords/list`, `/sp/campaignNegativeKeywords/list`, `/sp/negativeTargets/list`, `/sp/campaignNegativeTargets/list`, `/sp/campaigns/list`, `/sp/adGroups/list` (POSTs that only list) | entTick (13d) | `ADS_KNOWN_READS` (`listSponsoredProducts…`; the first six named in 13d) |
| Ads `POST /reporting/reports` types `spSearchTerm`, `spTargeting`, `spCampaigns` (SUMMARY; placements = `spCampaigns` by `campaignPlacement`), `GET /reporting/reports/{id}` | decTick (13d); winTick (22 Dec 2026, the 14- and 60-day windows); perTick (29 Dec 2026, last week and this month); budTick (23 Dec 2026: `spCampaigns` DAILY by campaign, with `campaignBudgetAmount`) | `ADS_KNOWN_READS`, `ADS_REPORT_TYPES_READ` |
| Ads `POST /history` (the change history: the POST carries only the question) | chTick (26 Dec 2026) | `ADS_KNOWN_READS` (`getHistory`); `test/vishesh-changes.test.ts` |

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
    That 5th number per ASIN is **ahead of the live Apps Script on purpose** (parity 14 Dec, decided 15 Dec): the live one
    runs ridhi-apps `main`, which still gives 4; devA added it on 12 Nov and the new page reads it. `tools/parity.ts`
    (`AHEAD`) compares only the 4 numbers the live answer has, until main catches up.
14. **`imgs` / `parents`** drop anything that is not a 10-character ASIN (`N/A`…) before asking, keep at most 20, and
    answer `no valid ASINs in the request` when nothing is left.
15. **`weekly:keys`** goes by the Pacific day: Saturday evening in Pacific time is still the old week even though UTC has
    moved on.
16. **`ai:plan`: the monthly limit is checked before the kept plan.** Once this month's spend reaches `AI_MONTH_LIMIT_USD`,
    even a plan already kept for today is refused ("Monthly AI limit reached").
17. **`ai:plan` counts a call before making it**, so a call that fails (Claude busy, down, the key refused, no answer at all)
    still uses one of the brand's 6 a day. `ALL` has its own 6, apart from SP's and CPC's. "Today" is the script's day
    (Asia/Kolkata), but the kept plan goes by the `day` the page sends (the page's UTC date); a `day` that is not
    `yyyy-MM-dd` → today.
18. **`ai:plan` and keys every JavaScript object already has** (`constructor`, `toString` …): the old code uses plain objects
    as sets, so a row with such a key is skipped as "already seen", a rule's key `constructor` passes the "is one of the
    rows" check and is sent to Claude, and such a key in Claude's answer is always dropped.
19. **`ai:plan` answers `error`**, where `ai:ask` answers `reason`. Moves that are not a list give the engine's own words:
    `The AI plan failed: ((reply.json && reply.json.moves) || []).map is not a function`.
20. **`ai:plan`'s cost:** a call Claude answered with usage (declined, cut off, not JSON, no usable move) is paid; a call
    refused as busy / down / bad key costs nothing but still has an AI log row ($0). No answer at all: no AI log row, but the
    day's count still went up. The 7th call of a day and the refusals before Claude cost nothing and are not logged.
21. **Nightly: an orders scan that fails skips ahead.** A failed daily scan jumps to weekly (past shop and shopSku); a failed
    weekly scan jumps to adsAsk, so there is no new `weekly` / `dailyAsin` that night. Each failure mails (once in 6 hours).
22. **Nightly: `weekly` is published even when its check finds bad weeks** (over 2% off the `daily` cache). The verdict
    travels with the cache (`check.bad`) and is logged.
23. **Nightly ad reports:** a FAILED or CANCELLED report is dropped silently; a download error keeps it queued for the next
    tick (for ever, if it keeps failing: the pass waits). A wide report accepted with no report id is a `lastError`; a PPC
    window with no id is just left out. A report that turns not-ready between the status check and the download leaves an
    empty piece (nothing added).
24. **Nightly: the ad caches hold only tonight's reports.** If every ask fails they are written empty, and a brand whose
    report failed is missing from that cache until the next night. A brand's place in a cache follows the order its report
    was read in.
25. **Nightly sessions: one report per tick** (SP-API's quota), waiting up to 12 × 10 seconds for it; a 429 or a report
    still building is asked again next tick. FATAL = "no data that week" (held, never asked again). Weeks older than 26
    drop off the cache.
26. **Nightly ad on/off letters** are as fresh as that night's lists; a brand whose lists fail keeps its old letters (and its
    old `stAt`). An ad, group or campaign not in Amazon's lists is `?`.
27. **No shared script lock any more.** Apps Script's nightly held the one script lock, so `apmTick`, `kwsTick` and
    `returnsTick` waited for it. Here each job has its own lease: they no longer wait for the nightly.
28. **The alert mail's last line** says "The server's log and sellora.job_runs have the full story." (Apps Script: "Apps
    Script → Executions has the full log.").
29. **Not ported** (editor-only): `installNightly`, `removeNightly` (both: `MIRROR_SKIP`, docs/runbook.md), `nightlyStatus`
    (→ `adsjobs status`), `nightlyRunNow` (→ `--reset`), `adsRedo` (→ `--redo-ads`), `sessionsRecollect` (→
    `--recollect-sessions N`), `accCheck`, `cacheTrimAll`.
30. **v2 waits for the main nightly, even mid-round.** Any tick while the main pass is in a heavy step does nothing, also
    in the middle of v2's own round. A new round also waits until the main pass has started today (at 05:00 its state
    still says yesterday). A side run that cannot reach Apps Script's `?cacheState` waits the same way (new, side only).
31. **v2 orders: a failed read skips to the ads** (no new `v2_weekly` / `v2_dailyAsin` that day; yesterday's stay).
32. **v2 orders are NOT published when more than three finished weeks differ** from the main `weekly` (units, or sales by
    more than 1). With up to three they ARE published, the differences in `check.bad`. Only weeks that ended more than 8 days
    before the main cache was written are compared; a main `weekly` with no date compares nothing (`checked: 0`).
33. **An order counts once per ASIN**: a change of order id for that ASIN is a new order; a line with a blank id adds units
    and sales but no order. Across a 12,000-row edge it looks back at most 50 rows for the order in progress.
34. **v2 ads: a refused ask is asked again** on the next ticks (3 tries, then MISSING); a FAILED or CANCELLED report is
    asked once more as `ppcwur-…` (still failing: MISSING); after 6 hours whatever is still pending is MISSING. The caches
    are published with `missing` (the page shows "—" there). Slices collected but an empty merge → "ads NOT published".
35. **v2 never mails** (Apps Script's v2 did not). Its errors are in `V2N_STATE.lastError` and the `v2` rows of
    `sellora.job_runs`.
36. **Not ported** (editor-only): `v2RunNow` (→ `v2 --reset`), `v2Status` (→ `adsjobs status`), `v2CleanOldTabs` (no tabs
    here), `installV2Nightly` / `removeV2Nightly` (→ `MIRROR_SKIP`), the "old V2Merge.gs" guard (one version here).
37. **match: days are only ever REPLACED by a report that arrived**, never zeroed because one failed, and days older than
    Amazon keeps are never deleted (the ad history grows past Amazon's own). A day of a campaign report with no rows is a
    real zero. Each pass re-reads the last 62 days up to yesterday (Pacific).
38. **match Business Reports:** asked a day wider each side, the padding dropped; at most 3 asks a tick. A FATAL or empty
    answer for a window that starts in the last 3 days is "not published yet" (skipped, no try) — the windows start 62+
    days back, so in practice this never happens.
39. **match SB / SD:** "sales / orders" follow the console's rule (vCPM campaigns: every sale; CPC campaigns: sales from
    clicks only); all sales and clicks-only sales are kept too ([5]–[8]). SP keeps both `cost` [2] and `spend` [9].
40. **match retention:** when Amazon refuses a start date and names the date it keeps from, the ask moves to it (once);
    a window wholly older is skipped. A refusal about dates without a date falls back to 60 days back.
41. **match retries:** a failed report is asked again under the SAME name (v2 uses a new `ppcwur-` name), so Amazon may
    answer with the report it already has; after 3 tries it is given up (the old figures kept) and the pass mails one
    alert, "New Sellora: job failed: AmazonMatch" (only when `JOB_MAILS` or `MAIL_OUT` = 1). A 429 / quota / throttling answer is not a try: it
    waits for the next tick, and Business Report asks stop for that tick. A refresh that gives up does not undo a first
    fill; a first fill that gives up anything fills again next pass.
42. **match state:** done jobs leave the list; the last 8 errors are kept, and errors give way first if the state passes
    8,800 characters (Script Properties' 9 KB limit, kept so the state looks the same here as there).
43. **match writes at the end of every tick**, even one that fails part-way; if the write fails, the reports collected
    count as not collected and are downloaded again next tick.
44. **New, side runs only:** no Apps Script route shows `MATCH_STATE`, so the side gate reads "Apps Script's pass is
    over" off its caches: both written today after 14:00 and nothing new for 30 minutes. A side run that would be a first
    fill is refused. Since the split (21 Dec 2026) each part's gate looks at its own cache: `match` at `matchAds`,
    `matchbiz` at `matchBiz`.
45. **Not ported** (editor-only): `matchSetup` (→ `MIRROR_SKIP`; the first fill is the first pass), `matchStop` (→
    `MIRROR_SKIP`), `matchRunNow` (→ `match --reset`), `matchStatus` (→ `adsjobs status`), `matchDay` / `matchCheck` (→ read
    `?cache=matchBiz` / `?cache=matchAds`), `matchBizFresh` (asks Amazon live; not needed).
46. **ent: a brand that fails keeps its last good copy**, marked `stale: true`, its error in `err` (cut to 300
    characters); the other brand is written anyway. A brand that fails with no copy yet has only its error. An EMPTY
    answer (an account with nothing set up) is saved as empty: only a failure keeps the old copy.
47. **ent lists:** keywords, targets, campaigns and ad groups are read when ENABLED or PAUSED (archived ones cannot be
    changed, so they are not kept); the four kinds of negative only when ENABLED. 1,000 a page; more than 300 pages of one
    list is an error (that brand fails and keeps its old copy) rather than a list cut short silently.
48. **ent values:** a bid, budget or default bid of 0 or none is `null` (otherwise 2 decimals). A target is written the
    way the reports write it (`close-match`, `asin="B0…"`, `price<20` …; an unknown kind in small letters), from Amazon's
    resolved expression when there is one. When it was made: `extendedData.creationDateTime`, else a campaign's start
    date, else 0; a time with NO zone is read as India time (Apps Script's `Date.parse` runs in the script's zone).
49. **ent has no state** and no first fill: each run reads everything. The runner's lease `job:ent` (6 minutes) is
    `ENT_LEASE`. No mail.
50. **dec windows (Pacific dates):** recent = the last 7 days up to yesterday; settled = 37 to 8 days ago (30 days). A
    brand's part of a cache is replaced only by a report that arrived; the cache's `from` / `to` / `at` are those of the
    last brand written.
51. **dec search terms:** one row per ad group × term (spellings that differ only in capitals merged, the first spelling
    kept); `kw` = the keyword, else the target. Settled: a term with no order and fewer than 3 clicks is cut (`dropped`,
    `dropSpend`), and the cut terms that spent are rolled up into `grams`: every word (3+ letters, no digits, not a
    stop word) and two-word phrase, kept when it spans 5 terms and $5, biggest spend first, at most 3,000, each with its
    8 biggest campaigns. Recent: every term with a click or an order (`minClicks` 1), no grams.
52. **dec targets:** one row per ad group × target × match type, kept even at 0 clicks. **Placements:** one row per
    campaign × placement, Amazon's own placement names kept ("Unknown" when none; a row with no campaign skipped). Money
    is rounded to cents after adding up (0.105 + 0.1 → 0.21).
53. **dec optional columns** (`targeting`, `keywordId`, `attributedSalesSameSku7d`, `purchasesSameSku7d`): asked for until
    Amazon refuses one (a 400 naming a column); then asked again at once without them, and never again. The state's
    `noOpt` stays across passes, the report names get `-b`, and the caches say `cols: 'without …'`. `noOpt` names the
    optional columns of the report that was refused first (search terms, in practice).
54. **dec retries:** a failed report (Amazon's FAILED / CANCELLED, or an error) is asked again under a NEW name (`-r2`,
    `-r3`); after 3 tries it is given up: the brand keeps its last copy, marked `stale: true`, the reason in the cache's
    `err`. A 429 / quota / throttling answer is not a try, and **since 24 Dec 2026 it ends the tick** (as `windows` and
    `budgets`; Apps Script went on asking for the other reports): the rest waits for the next tick, 10 minutes later, and the
    reports and their names stay the same. A pass still not finished after 6 hours gives up
    what is left the same way. No mail (Apps Script's AdsDecide never mails).
55. **dec state:** done jobs stay in the list (twelve); the last 8 errors are kept (3 carried into the next pass);
    errors give way first if the state passes 8,800 characters.
56. **decStart is folded into decTick** (one job `dec`, every 10 minutes; no scheduler change). Apps Script's `decStart`
    fires once within the 15:00 hour and switches a 10-minute `decTick` on, which switches itself off when the pass is
    done. Here `dec` ticks every 10 minutes all day and does nothing (a short note) unless a pass is due — the first tick
    at or after 15:00 India time on a new day, or after `--reset` — or running. The same reports in the same order; the
    pass may start a few minutes earlier than Apps Script's trigger would.
57. **New, side runs only:** ent's side run starts only once Apps Script's latest 07:00 / 19:00 read is in (`adEntities`
    written at or after it). dec's, like match's, once Apps Script's six caches were all written today after 15:00 and
    nothing new came for 30 minutes (no route shows `DEC_STATE`); when those caches say `cols: 'without …'`, the side
    run asks without the optional columns too (the same `-b` names).
58. **Not ported** (editor-only): `entSetup`, `entStop` (→ `MIRROR_SKIP`), `entRunNow` / `entTest` (→ `adsjobs ent`),
    `entStatus` (→ `adsjobs status`); `decSetup`, `decStop` (→ `MIRROR_SKIP`), `decRunNow` (→ `dec --reset`), `decStatus`
    (→ `adsjobs status`), `decCheck` (→ read `?cache=tgtSettled`).
59. **daily (11a):** the orders, both books, 800 days, 12,000 rows a step (batch 6's `dailySalesChunk_`). If the scan
    fails, the pass jumps straight to `weekly`: no shop step and no `daily` cache that day, and one alert ("Pricing-API
    nightly orders scan (daily)", mailed only when `MAIL_OUT` = 1).
60. **shop (11a): Ridhi's store only** (CPC's store is SalesLive.gs's `shopCPC`), newest first, back 800 days. Each slice
    reads 61 Pacific days, and the day just before it is never read: `shopTo` is a Pacific date turned back into a time as
    midnight UTC, which is the day before in Pacific. So SHOP's history misses one day in every 62. Sales = line-item price
    × quantity (no shipping, no tax), voided orders out, the store's own date.
61. **shop when things go wrong:** a slice whose page walk runs out of time is asked again on the next step (the later read
    wins, so it counts once). A Shopify error ends the walk with `lastError` and no mail, and `daily` is written with the
    SHOP days read so far. No `SHOPIFY_STORE` / `SHOPIFY_TOKEN`: the note `shopNote` (Apps Script's own odd characters,
    "Shopify skipped â€” …") and `daily` without SHOP. An empty store: `SHOP: {}`.
62. **`daily` is written once, at the end of the shop step**, with SP and CPC from the orders scan; then `shopSku` (the
    ERP's) is skipped, logged, to `weekly`.
63. **New: the ERP hold.** With every step in, nothing would stop the nightly going live once its names are in
    `MIRROR_SKIP` — and turning Apps Script's nightly off would stop the ERP's `shopSku` / `shopSkuCPC`. So
    `NIGHTLY_ERP_BUILDS_SHOPSKU = false` (`timers/nightly.ts`) keeps it WAITING (`adsjobs status` says why); a commit sets
    it to true on the day the ERP builds them itself. v2 waits with it.

## NEW (16 Dec 2026): Dayparting's data in new Sellora's Supabase

`?route=daypart:get` and `POST ?route=daypart:hourly` / `?route=daypart:sched` (`{ brand, rec }`, a signed-in person) keep
Dayparting's uploaded hourly report and its schedule as cache documents `dpHourly_<B>` / `dpSched_<B>` in the `ads` store
(`sellora.cache_doc`, no new table). On the new backend the page saves and reads them here instead of the shared data store
(`adsHourly`, `adsDaypart`). No Amazon call: sending a schedule to Amazon is still the page's own Apply. No Apps Script twin,
so no parity. Code: `daypart.ts`; tests: `test/vishesh-stock-daypart.test.ts`.

### NEW (31 Dec 2026): what Amazon itself would bid, and the categories it suggests — `POST ads:bids`, `POST ads:cats`
`POST ?route=ads:bids` (`ask-amazon.ts`; `{ brand, asins, strat, list: [{ k, t }] }`, a signed-in person) asks Amazon for its three suggested bids per keyword or automatic group, for an
ad group that is being set up in the Campaign builder. The question goes out only when a person presses the button there: 100 targets a question, 500 a press, the answer kept 6 hours in this
server's memory. It is a POST that changes nothing, so it stands among the known reads in `core/amazon/writes.ts` and works while `AMAZON_WRITES` is off. **The form of Amazon's answer comes from
public descriptions and is not proven with a real call**: an answer in another form is refused in words, never guessed at.
`POST ?route=ads:cats` (`{ brand, asins }`) asks for the categories Amazon suggests for these products (its number, name, the names above it, how many products it has), in the same way.

### NEW (17 Dec 2026): when customers buy, by hour — `daypart:orders`
`?route=daypart:orders&brand=SP|CPC[&days=30]` adds up the orders already in new Sellora's Supabase (`sellora.orders`) by
US Pacific weekday × hour: `o` (orders), `u` (units), `s` (sales), each 7 × 24 with **0 = Sunday**. The same orders as every
sales figure (no MCF, only amazon.com, no Cancelled); whole Pacific days before today (1–90, default 30); an order counts
once. It is ALL Amazon orders, not only ad orders: Dayparting shows it, labelled so, until Amazon Marketing Stream brings
ad spend by hour. Read only, no Amazon call, no Apps Script function, so no parity. Code: `daypart-orders.ts`; tests:
`test/vishesh-daypart-orders.test.ts`.

### NEW (22 Dec 2026): 14 and 60 days on the Advertising pages — the timer `windows`
Search Term Analysis, N-Gram Analysis and Placement had chips for 14 and 60 days that waited for six caches nothing wrote
(`stD14`, `stD60`, `tgtD14`, `tgtD60`, `plcD14`, `plcD60`). `windows` writes them, in the shape of dec's settled caches, with
dec's own folds, optional columns, three tries and 6-hour limit. What is different, on purpose:
- **They end yesterday, not 8 days ago.** Amazon keeps about 65 days of search terms, so a settled 60 days would silently
  miss its first days. The page therefore suggests no negative, pause, Raise or Lower from them (30 days is for that).
- **60 days = two reports of 30 days added up** (Amazon allows 31 days in one). A part that fails is asked again alone; the
  brand is written only when both parts are in.
- **Search terms are cut as in the settled caches** (no order and fewer than 3 clicks: counted in `dropped`, `dropSpend`),
  after the two parts are added up.
- One tick asks for at most 6 reports and stops at Amazon's first 429, because old Sellora uses the same Ads keys.
Read only. No Apps Script function, so no parity. Code: `timers/windows.ts`; tests: `test/vishesh-windows.test.ts`, and the
page's side in `frontend/tests/sellora-ad-windows-test.js`. Switching it on: `docs/fill-listing.md`.

### NEW (29 Dec 2026): Last week and This month on the same pages — the timer `periods`
The same three pages showed "Last week" and "This month" greyed: no report was asked for those days. `periods` asks dec's three
reports for them and writes six more caches in the same shape (`stLastWeek`, `tgtLastWeek`, `plcLastWeek`, `stMonth`,
`tgtMonth`, `plcMonth`), with `windows`' own tick: the same folds, cut, optional columns, three tries, 6-hour limit, 6 asks a
tick and stop at Amazon's first 429. What is its own:
- **A timer of its own, in `windows.ts`.** A timer is LIVE only when every cache it writes is in `MIRROR_SKIP`; six more names
  on `windows` would have stopped the 14 and 60 days until the droplet's line was changed. Its pass begins at 16:00 India time,
  an hour before `windows`', so the two do not ask Amazon in the same ticks.
- **The days.** Last week: the last full Sunday to Saturday before Pacific today (the page's own rule, `pkRangeDays`). This
  month: its 1st to yesterday; on the 1st no day is over, so nothing is asked and the caches keep last month's days. The page
  reads each cache's own `from` and shows the button only when it is the range's first day.
- **One report each** (a week; a month to yesterday is 30 days at most): 12 a pass, 6 on the 1st.
- **Report names carry the day they are asked on** (`per-stLastWeek-SP-on-12-29-…`): the week's days are the same all week, and
  Amazon answers an identical request with the report it already has (425), which would keep Sunday's figures until Saturday.
- **Not to act on.** The week ended 1 to 7 days ago and the month ends yesterday: sales are still coming in, so the page
  suggests no negative, pause, Raise or Lower from them (30 days is for that).
Read only. No Apps Script function, so no parity. Code: `timers/windows.ts`; tests: `test/vishesh-periods.test.ts`, and the
page's side in `frontend/tests/sellora-ad-periods-test.js`. Switching it on: `docs/fill-listing.md`.

### NEW (23 Dec 2026): every campaign's budget and spend, every night — the timer `budgets`
The Budgets page and the Overview's Out of budget card compare a campaign's spend with its daily budget. Amazon tells a budget
only as it is now, so `budgets` writes it down every night. Cache `adBudgets`:
`{ v, at, err, d: { SP: { at, from, to, days: [day, …], cp: { campaignId: [name, state, budget now, [spend per day], [budget per day or null]] } }, CPC } }`.
- **The budget is written for the newest finished day alone, and never changed later.** Days before the first pass, and nights
  that were missed, stay `null` (not known); the page counts only the days whose budget was saved.
- **The spend is read again for 9 days** (Amazon takes back invalid clicks for some days, and an ad's orders come in for 7) and replaced, never added twice. A day
  Amazon has no row for yet is not written as $0.
- **An empty report is not believed**: it counts as a failed try, and the brand keeps its last copy (`stale`, the reason in `err`).
- Share used is not stored: it is spend ÷ budget of the same place in the two lists. Sponsored Products only.
- 3 tries, given up after 6 hours, a tick ends at Amazon's first 429, as `windows`.
- **The same report fills a second cache, `adCampDays`** (`timers/camp-days.ts`, 23 Dec 2026): each campaign's spend, clicks, 7-day
  orders and 7-day ad sales a day, for PPC History's results (14 days before a change against the 14 after):
  `{ v, at, d: { SP: { at, from, to, low, cp: { campaignId: [name, [[days after from, spend, clicks, orders, ad sales], …]] } }, CPC } }`,
  days with nothing left out, 120 days kept. Apart from `adBudgets`, because the Overview reads that one. The first evening asks for
  the 62 days before as well (Amazon keeps about 95), once, whatever comes of it (`low`): a failure there touches nothing else.
Read only, two reports a night (six the first evening). No Apps Script function, so no parity. Code: `timers/budgets.ts`; tests:
`test/vishesh-budgets.test.ts`, and the page's side in `frontend/tests/sellora-budgets-test.js`. Switching it on:
`docs/fill-listing.md`.

### NEW (26 Dec 2026): what was changed at Amazon, every night: the timer `changes`
PPC History held only what was done from Sellora. `changes` reads Amazon's own record of changes, so that what was done in Amazon's screens is there too.
Cache `adChanges`: `{ v, at, err, d: { SP: { at, till, low, cp: { campaignId: name }, ag: { adGroupId: name }, gone, due, e: [row, …] }, CPC } }`; what a row holds: the head of
`timers/changes.ts`.
- **Asked by campaign, ten at a time**, with Sellora's own campaign numbers. Asked for a whole brand, Amazon answers with another kind of number, which no list
  of Sellora's has. Sponsored Products only: `adEntities` holds no Sponsored Brands campaign.
- **The right to view campaigns is enough.** A login that may not read it (401, 403) is asked once a night and said (`REFUSED`); the other brand goes on.
- **Nothing twice, nothing missed**: a pass that did not finish leaves `till` where it was, so the next one reads from there; days read again are replaced.
- **An answer cut off** ("slow down", no time left, an error on its third page) is kept as far as it came, and the next question starts there: a long first night gets
  further with every tick. After a "slow down" the other brand is asked first.
- **One campaign never holds up the others**: a request that fails is asked again in halves until the campaign that fails is alone. After three tries it waits for the
  next night (`due`: up to when it was read), and the brand goes on. Three of those before anything was read, and the brand is given up for the night (`stale`, the
  reason in `err`).
- Left out: what nobody did (a budget that ran out and came back, budget rules) and what a new thing starts with. Things added together in one ad group are one row.
- **The two records on the page**: `ACH_WANT` in `frontend/src/app/ads/amz-changes-calc.js` says, for each kind of item of `adsActions`, what it looks like in Amazon's
  record. That is how a change sent from Sellora, or ticked as done, shows once. **A new kind of item needs a line there.**
Tests: `test/vishesh-changes.test.ts` (with a stand-in for Amazon, through to the page's own file), `frontend/tests/amz-changes-test.js` (the page). Switching it on: `docs/fill-listing.md`.

### NEW (26 Dec 2026): Amazon's Ad IDs, once a day: the timer `adids`
Amazon's bulk sheet pauses one product ad only by its **Ad ID**, and nothing in Sellora held it: `adGroup` has the ad on/off letters without the id, and `adEntities` lists no
product ads. Both are compared with Apps Script's, so their shape stays. `adids` keeps the ids in a cache of their own, `adIds`:
`{ v, at, err, d: { SP: { at, ad: [[adId, adGroupId, campaignId, sku, 'E' | 'P'], …], n: { on, off, left }, stale? }, CPC } }` (the head of `timers/ad-ids.ts`).
- **No new kind of Amazon call**: `POST /sp/productAds/list` was on the read-only list already, for the nightly's letters.
- **Never half a list**: a brand is read whole in one tick or not at all; an empty list, one that stops on its way, or one shorter than Amazon's own count, is not believed. The brand then keeps its last good copy
  (`stale`), the reason in `err`.
- **Never a guess**: an ad without a SKU, or with an id that is not a plain number, is left out and counted (`left`).
- **Who reads it**: the page's `ads/ad-ids.js`, for Today and Inventory Guard, and the timer `today` (it counts what is ready on Today with the page's own code).
Tests: `test/vishesh-ad-ids.test.ts`. Switching it on: `docs/fill-listing.md`.

### NEW (30 Dec 2026): which product an ad was for, the last 7, 14 and 60 days: the timer `adproducts`
Campaigns' Parents tab goes from a parent to its children to the campaigns each child runs in. Only the advertised-products report says which product a spend belongs to, and the nightly keeps it for one
window, the 30 days to yesterday (`adGroup`, compared with Apps Script's, so it stays as it is). `adproducts` keeps 7, 14 and 60 days in caches of their own (the head of `timers/ad-products.ts`), with
7-day sales, as the other pages' 7, 14 and 60 days. **The pass is `windows`' own code** (`timers/windows.ts`, a `WinSpec`), with its own hour, state, lease and switch: the timer `windows` runs as before
whether this one is on or not. Tests: `test/vishesh-ad-products.test.ts`. Switching it on: `docs/fill-listing.md`.

### NEW (24 Dec 2026): Today's list and the Campaign builder's ready words, every night: the timer `today`
Both pages worked their lists out in the browser each time they were opened. `today` makes them once the night's reports are in, so they
open at once and everybody sees the same. **There is no rule in it.** The page's own code makes both:
- `timers/page-run.ts` starts `frontend/scripts/night-run.js` as a **process of its own** and answers what it asks for, by name, one at a time. That
  file loads every file of `frontend/src/app/ORDER` in a sandbox without a screen and calls `niteMake()` (`frontend/src/app/ads/night-list.js`), which
  loads and builds exactly as the pages do. The process has an empty environment (no key, no address), may read the page's files and nothing
  else, writes and starts nothing (Node's `--permission`), has 400 MB of memory for its data and is ended after 4 minutes.
- `timers/today.ts` decides **when**, hands over the caches (`TL_CACHE_OK`), the stock (`stock:get`'s own answer) and the page's documents, looks the answer
  over and saves two caches, `adTodayList` and `adReadyWords`: `{ v, when, at, tg, b }`, `b` by brand (what is in it: `night-list.js`). `v` is the version
  of the page's code (a hash of every file, `frontend/scripts/night-version.js`), `tg` the targets it was judged by, `when` the moment **before** anything was read.
- **What people save is never written.** A suggestion postponed or removed while it runs is newer than `when`, so the page lays it over the list.
- **Half a list is never saved**: a read that fails, a source missing, or something new the page's code asks for (the error names it: add it to
  `night-run.js` and to `page-docs.ts` or `TL_CACHE_OK`) ends the run, and the last lists stay. A brand without figures that night is left out.
- **The page's files are in the backend's image** (`backend/Dockerfile`, `--build-context page=frontend`), so a change of the page's code builds the backend's
  image too. Without them the timer says it is WAITING.
Tests: `test/vishesh-today.test.ts` (when, what is handed over, what is saved), `frontend/tests/ads-night-test.js` (the lists against the page's own, line by line),
`frontend/tests/sellora-ads-night-chrome-test.js` (in a real browser). Switching it on: `docs/fill-listing.md`.

### NEW (25 Dec 2026): last night's figures saved before anybody opens a page: the timer `weeksave`
The first page of the day used to put the night's reports into the weekly store and save all of it. `weeksave` does it first, so every page, new or old,
finds nothing new to save. **There is no rule in it**: `frontend/scripts/night-weekly.js` runs the page's own `loadWeekly()`, `wNightly()` and `saveWeekly()`
in the process of its own that `today` uses too (`timers/page-run.ts`, one at a time), and hands back what the page would have saved.
- **Never over a store that is not whole**: a document that is missing, or fewer products than `audit/weekly` counts, ends the run. A report that is not
  newer than the one in the store is left out.
- **The look-over** (`weeklyWrong`): every product, week and figure must be as it was, unless a new report has that week. Else nothing is saved.
- **Somebody else is saving**: the store is read before and after the sums, 10 seconds apart or more; not the same, and it waits for the next look. `audit/weekly`
  is looked at once more before it is written.
- **Cut off half way**: `audit/weekly`, with the stamps, goes last, as the page has it. Until then the old stamps stand, and the next look or the next page
  saves the whole of the same night.
- Written like the page writes, one document a call through `core.rt_save`, then read back for a minute. A document that the database took and never filed:
  the old `audit/weekly` is put back, so the store is as after a save cut off half way, and all of it is saved again.
Tests: `test/vishesh-week-save.test.ts` (when, in which order, what never), `frontend/tests/ads-week-save-test.js` (the store against a page's own, a page and the
timer mixed, cut off, not whole). Switching it on: `docs/fill-listing.md`.
