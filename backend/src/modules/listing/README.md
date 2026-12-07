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

How a route moves: [docs/migration-plan.md](../../../../docs/migration-plan.md). Source of these lists:
[docs/ownership.md](../../../../docs/ownership.md) (built from Pricing-API/Code.gs doGet / doPost on 4 Dec 2026 — re-read
Code.gs before porting; it keeps changing until Step 4).

## Routes to port (39)

| Route | Method | Apps Script function | .gs file | Called from (Pricing-App/src/app) | Status | Notes |
|---|---|---|---|---|---|---|
| `kwscout:run` | GET | kwsAsk_ | KeywordScout.gs | listing/kw-win.js | AS |  |
| `kwscout:status` | GET | kwsStatus_ | KeywordScout.gs | listing/kw-win.js | AS |  |
| `limg:get` | GET | limgGet_ | ListingImages.gs | listing/image-manager.js, listing/listing-bf.js, listing/listing-history.js, listing/listing-match.js, listing/listing-rules.js, listing/listing-send-check.js, listing/listing-sync.js, listing/listing-workspace.js | SHADOW |  |
| `lfix:get` | GET | lfixGet_ | ListingFix.gs | listing/aplus-audit.js, listing/create-listing.js, listing/debug-90244.js, listing/family-check.js, listing/family-format.js, listing/fix-all.js, listing/image-manager.js, listing/kw-fix.js, listing/listing-bf.js, listing/listing-errors.js, listing/listing-history.js, listing/listing-match.js, listing/listing-rules.js, listing/listing-send-check.js, listing/listing-sync.js, listing/listing-workspace.js, listing/season-planner.js, listing/title-fix.js | SHADOW |  |
| `lfix:schema` | GET | lfixSchema_ | ListingFix.gs | listing/create-listing.js, listing/create-new.js, listing/listing-errors.js, listing/listing-workspace.js, listing/season-planner.js | SHADOW |  |
| `lfix:history` | GET | lfixHistory_ | ListingFix.gs | listing/debug-90244.js | SHADOW |  |
| `lfix:content` | GET | lfixContent_ | ListingFix.gs | listing/fix-all.js, listing/listing-content.js, listing/listing-sync.js, listing/listing-workspace.js, listing/season-planner.js | SHADOW |  |
| `lfix:cat` | GET | limgSp_ (inline in Code.gs) | Code.gs → ListingImages.gs | listing/create-new.js, listing/family-check.js, listing/listing-match.js | SHADOW |  |
| `lfix:comp` | GET | lcreateComp_ | ListingCreate.gs | listing/create-new.js | SHADOW |  |
| `lfeed:status` | GET | lfeedStatus_ | ListingFeed.gs | listing/listing-feed.js | SHADOW |  |
| `lfeed:log` | GET | lfeedLogRead_ | ListingFeed.gs | listing/listing-feed.js | SHADOW |  |
| `limg:history` | GET | limgHistory_ | ListingImages.gs | listing/image-manager.js | SHADOW |  |
| `limg:page` | GET | limgPage_ | ListingImages.gs | listing/image-manager.js, listing/listing-match.js | SHADOW |  |
| `listing:audit` | GET | listingAudit_ | ListingOptimiser.gs | — | AS | no caller in Sellora; no caller found in the repo — confirm, then retire |
| `listing:keywords` | GET | listingKeywords_ | ListingOptimiser.gs | — | AS | no caller in Sellora; no caller found in the repo — confirm, then retire |
| `listing:review` | GET | listingReview_ | ListingOptimiser.gs | listing/listing-errors.js, listing/listing-optimiser.js | AS | GET form; the optimiser sends the POST form |
| `ai:ask` | GET | aiAsk_ | ListingAI.gs | listing/listing-ai.js | AS |  |
| `listing:sqpAsk` | GET | baCreate_ | BrandAnalytics.gs | listing/listing-optimiser.js | AS |  |
| `listing:periods` | GET | baPeriods_ | BrandAnalytics.gs | listing/bought-together.js, listing/listing-optimiser.js | AS |  |
| `listing:sqpGet` | GET | sqpAllCollect_ | ListingOptimiser.gs | listing/listing-optimiser.js | AS |  |
| `listing:basketAsk` | GET | basketAsk_ | MarketBasket.gs | listing/bought-together.js, listing/listing-optimiser.js | AS |  |
| `listing:basketGet` | GET | basketGet_ | MarketBasket.gs | listing/listing-optimiser.js | AS |  |
| `listing:basketAll` | GET | basketAll_ | MarketBasket.gs | listing/bought-together.js | AS |  |
| `sales30:chunk` | GET | sales30Chunk_ | Research.gs | listing/launch.js | AS |  |
| `sales30` | GET | sales30All_ | Research.gs | listing/launch.js | AS |  |
| `lh:create` | GET | lhCreate_ | ListingHealth.gs | listing/listing-health-data.js | AS |  |
| `lh:poll` | GET | lhPoll_ | ListingHealth.gs | listing/listing-health-data.js | AS |  |
| `lh:content` | GET | lhContent_ | ListingHealth.gs | listing/listing-health-data.js | AS |  |
| `lh:aplusasin` | GET | lhAplusAsins_ | ListingHealth.gs | listing/aplus-audit.js, listing/listing-health-data.js, listing/listing-rules.js, listing/listing-workspace.js | AS |  |
| `lh:aplusdoc` | GET | lmAplusDoc_ | ListingMatch.gs | listing/aplus-audit.js | AS |  |
| `lh:bsr` | GET | lhBsr_ | ListingHealth.gs | listing/bsr-audit.js | AS |  |
| `notify:approval` | GET | notifyApproval_ | Notifications.gs | listing/launch.js | AS |  |
| `lh:aplus` | GET | lhAplus_ | ListingHealth.gs | — | AS | no caller in Sellora; no caller found in the repo — confirm, then retire |
| `POST limg:patch` | POST | limgPatch_ | ListingImages.gs | listing/image-manager.js, listing/listing-history.js, listing/listing-send-check.js | AS |  |
| `POST lfix:patch` | POST | lfixPatch_ | ListingFix.gs | listing/create-listing.js, listing/family-check.js, listing/fix-all.js, listing/kw-fix.js, listing/listing-ai.js, listing/listing-content.js, listing/listing-errors.js, listing/listing-history.js, listing/listing-send-check.js, listing/season-planner.js, listing/title-fix.js | AS |  |
| `POST lcreate:put` | POST | lcreatePut_ | ListingCreate.gs | listing/create-listing.js | AS |  |
| `POST lfeed:send` | POST | lfeedSend_ | ListingFeed.gs | listing/listing-feed.js | AS |  |
| `POST listing:review` | POST | listingReview_ | ListingOptimiser.gs | listing/listing-errors.js, listing/listing-optimiser.js | AS |  |
| `POST limg:upload` | POST | limgUpload_ | ListingImages.gs | listing/image-manager.js | AS |  |

## Pricing-API .gs files (12)

| File | What it is | Kind | Status | Notes |
|---|---|---|---|---|
| AplusModules.gs | Daily read of A+ document modules | Sellora | AS | lmAplus_Mods_<b>; apmTick 15 min |
| FixStatus.gs | Optional daily "Still not fixed on Amazon" email | Sellora | AS | header says NOT DEPLOYED; reads history/fixstatus |
| KeywordScout.gs | Weekly bestseller keyword scout (kwScout cache) | Sellora | AS | kwsTick hourly, runs weekly |
| ListingAI.gs | ✨ AI writing ?ai=ask, style learning | Sellora | AS | lmAiStyle tabs |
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
| kwScout | Bestseller keyword scout results | KeywordScout.gs:292 | AS |
| lmMeta | ListingMatch index: parts, passes, A+ tabs | ListingMatch.gs:782,879,932,1424,1438 | AS |
| lmListings_{b}_{P}_{i} | Our listings (submitted, status, issues), hashed parts | ListingMatch.gs:747 (lmWrite_), :978 (lmUpdateParts_) | AS |
| lmCatalog_{b}_{P}_{i} | Catalog (what shoppers see), hashed parts | ListingMatch.gs:767, :978 | AS |
| lmAplus_{b} | A+ documents, status, ASINs | ListingMatch.gs:1420 | AS |
| lmAplus_Mods_{b} | A+ document modules | AplusModules.gs:97 | AS |
| lmAiStyle, lmAiStyleWork | Learned AI style guide plus work | ListingAI.gs:831-897 | AS |
| lmScr_{b}_{kind}_{n}, lmApScr_{b} | ListingMatch scratch | ListingMatch.gs:474-662, 1327,1387 | AS |

## Timers (9)

| Timer | What it does | Where | Status |
|---|---|---|---|
| lmTick | ListingMatch reads | Pricing-API/ListingMatch.gs:243 (lmSetup), :1581 (lmTimer_) | AS |
| aiLearnStyleTick | AI style learning chain | Pricing-API/ListingAI.gs:817 (aiStyleTrigger_) | AS |
| bsrDaily starter | Daily BSR snapshot from the first BSR user's browser | listing/bsr-audit.js:640-650, 614 | AS |
| fcCheckNewer | Family check: newer snapshot saved? | listing/family-check.js:838 | AS |
| fsRefresh | Fix status refresh (fixwatch/fixstatus) | listing/fix-status.js:676 | AS |
| lmRefresh | Newer ListingMatch pass? (lmMeta) | listing/listing-match.js:166 | AS |
| lmMinute | Re-applies ListingMatch when ok-state changes | listing/listing-match.js:975 | AS |
| lyBeat / lyCycle | Listing sync leader heartbeat plus 2-hour cycle | listing/listing-sync.js:114, 32-37, 160 | AS |
| kwScoutPoll | Polls scout status after Run now | listing/kw-win.js:195,218 | AS |
