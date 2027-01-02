# Port map — today's Apps Script backend → Node.js + Supabase

**What this is.** Every piece of today's Sellora backend (the Apps Script files copied in
[`backend/apps-script/`](../backend/apps-script/), plus the ERP functions Sellora calls from
[`backend/apps-script/shared-with-erp/`](../backend/apps-script/shared-with-erp/)), and what each piece becomes in the new
backend: Node.js in `backend/`, data in Sellora's own Supabase (schema `sellora`), hosted on DigitalOcean.

**What does not change.** The frontend stays as it is. Old Sellora (ridhi-apps, Apps Script) keeps running unchanged
until each route is switched (see [migration-plan.md](migration-plan.md)). Who owns each row: [ownership.md](ownership.md).

**Read from** the copy in this repo on 7 Dec 2026. The live Apps Script project can differ from this copy (its README
says so for `Code.gs`): **re-read the live function before porting it.** No key values, spreadsheet IDs or project IDs
are written here — only names. **Live vs copy, 7 Dec:** the live project was not available to compare on 7 Dec (see
[the note under section 8](#live-vs-copy-7-dec)), so this map is still read from the copy.

**Who does what in Apps Script.** Where a step needs the live Apps Script project (a `clasp pull`, turning a trigger
off, exporting a Script Property, saying yes to retiring a piece), this map says **whoever has Apps Script access**.

**Short names used in the tables**

| Short | Means |
|---|---|
| SP | Amazon Selling Partner API (SP-API) |
| ADS | Amazon Ads API |
| INV | Orders / Catalog rows. The code asks for "the Orders Data workbooks" and "the main workbooks' Catalog tab", but `bookOpen_` (FriBooks.gs) answers them from the ERP's `fabricrush-inventory` Firestore, which the ERP's `invTick` fills |
| SHEET | one of the backend's own spreadsheets (the cache sheets, the live sheet, the feed log) |
| CACHE | Apps Script CacheService (short-lived, ≤ 6 hours) |
| PROPS | Script Properties used as stored values (not keys) |
| FS | Firestore (Sellora's Firebase project) |
| MAIL | MailApp |
| DRIVE | DriveApp |
| CLAUDE | Anthropic API (spends the AI budget) |
| DD / META / SHOP | DataDive API / Meta Marketing API / Shopify Admin API |
| R | reads only: changes nothing anywhere (asking Amazon to build a report counts as R) |
| W | writes our own data (a cache, a log, a state) |
| SEND | sends something outside: a mail, a Claude call that costs money, a public file |
| **AMZ** | **changes something on Amazon** (table 6) |

---

## 1. Routes

Every route in `Code.gs` `doGet` (line 111) and `doPost` (line 360), in the order Code.gs tests them. Names as
`backend/src/core/router/route-key.ts` writes them: `x:v` = `?x=v`, `x` = `?x` with any value, `POST x:v` = a POST body
with `x: 'v'`.

Every GET first checks `?key=` against `API_KEY` (PROPS). Every POST checks `key` against `WRITE_KEY` (or `API_KEY`),
then `writerOf_` (Code.gs:428) checks the signed-in person: Google Identity Toolkit, then FS `perms/{email}`, kept 10
minutes in CACHE. That part is the core "door" and is not repeated in each row.

**Count: 100 routes** — 82 GET + 18 POST. **78 are Sellora's** (core 3, listing 39, sales 13, research 4, ads 17,
inventory 2, reimbursement 0) and are ported. **22 serve the ERP** (table 1b) and are not ported.

### 1a. Sellora's routes (78)

**SHADOW** after the module = built in the new backend and ready for `tools/parity.ts`; the pages still call Apps
Script. Batch 7a (7 Dec): the 11 Listing Fix / Images / Feed reads. Batch 7b (7 Dec): the 7 Listing Health / A+ / BSR
reads and `notify:approval` (behind `MAIL_OUT`); `lh:aplus` is marked **retire** — nothing calls it, so it is not ported.
Batch 7c (7 Dec): `listing:review` (GET + POST form), `ai:ask`, the SQP and Market Basket reports, `listing:periods`,
`sales30`, `sales30:chunk`; `listing:audit` and `listing:keywords` are marked **retire** (nothing calls them).
Batch 4 (8 Dec): `age:create`, `age:poll` (FBA inventory age; the parent ASIN from the CatalogStore).
Batch 6 (8 Dec): the 13 ads reads (`ads:profiles`, `ads:ppcCreate/Range/Status/Fetch`, `daily:sales`, `imgs`, `parents`,
`weekly:sales`, `weekly:keys`, `traffic:create/status/fetch`); `agNow:ask`, `agNow:get`, `adState:build` are marked **retire**.
Batch 8 (8 Dec): `POST ai:plan` (Plan my moves) — it only writes a plan: Claude orders the page's own suggestions, no
Amazon call.

| Route | .gs function (file:line) | R / W | What it uses | Module | Code.gs line |
|---|---|---|---|---|---|
| `ping` | getToken_ (SpApi.gs:18) | R | SP (login only) | core | 139 |
| `children` | exploreChildren_ (Research.gs:348) | R | SP catalog, INV orders | research · **SHADOW** (3) | 146 |
| `ads:profiles` | adsProfilesBoth_ (AdsApi.gs:79) | R | ADS profiles, CACHE | ads · **NEW** (6, 12 Dec) | 156 |
| `ads:ppcCreate` | ppcCreate_ (AdsApi.gs:503) | R | ADS report (ask) | ads · **SHADOW** (6) | 159 |
| `ads:ppcRange` | ppcCreateRange_ (AdsApi.gs:533) | R | ADS report (ask) | ads · **NEW** (6, 12 Dec) | 160 |
| `ads:ppcStatus` | ppcStatus_ (AdsApi.gs:560) | R | ADS report (poll) | ads · **NEW** (6, 12 Dec) | 161 |
| `ads:ppcFetch` | ppcFetch_ (AdsApi.gs:575) | R | ADS report (download, gunzip) | ads · **NEW** (6, 12 Dec) | 162 |
| `daily:sales` | dailySalesChunk_ (WeeklyPpc.gs:150) | R | INV orders | ads · **SHADOW** (6) | 164 |
| `daily:recent` | dailyRecent_ (WeeklyPpc.gs:227) | R | INV orders (tail) | sales · **SHADOW** (5) | 166 |
| `live:yoy` | liveYoy_ (SalesLive.gs:48) | R | SP Sales API, CACHE, PROPS `LIVE_ADS_<b>` (the ads the 15-min job stored — no Ads call here), SHOP, META | sales · **SHADOW** (5): switch only after batch 11 | 168 |
| `live:range` | liveRange_ (SalesLive.gs:434) | R | SP Sales API, CACHE | sales · **SHADOW** (5) | 169 |
| `live:hist` | liveHist_ (SalesLive.gs:365) | R | SHEET main cache (`daily`, `ads`, `recent`, `adsDay`; `shopCPC` no longer read: no Shopify since 19 Dec 2026) | sales · **SHADOW** (5) | 171 |
| `live:months` | liveMonths_ (SalesLive.gs:532) | R | SHEET main cache (`monthAsin`, `monthWip`, `monthAds`, `amzPage`) | sales · **SHADOW** (5) | 173 |
| `imgs` | lhImages_ (Research.gs:39) | R | SP catalog | ads · **SHADOW** (6) | 175 |
| `parents` | catParents_ (Research.gs:105) | R | SP catalog | ads · **SHADOW** (6) | 177 |
| `kwscout:run` | kwsAsk_ (KeywordScout.gs:223) | W | PROPS `KWS_STATE`/`KWS_EXTRA`, starts a one-off trigger (here: `services.kick`). **SHADOW (12c-2)**, parity HELD | listing | 215 |
| `kwscout:status` | kwsStatus_ (KeywordScout.gs:235) | R | PROPS `KWS_STATE`. **SHADOW (12c-2)** | listing | 216 |
| `cache` (Ads tabs) | adsCacheRead_ (AdsEntities.gs:114) | R | SHEET Ads cache (the 7 `ADS_TABS`) | core | 218–221 |
| `cache` (other tabs) | cacheRead_ (Nightly.gs:129) · lmCacheRead_ (ListingMatch.gs:168) for `lm(Meta\|Listings_\|Catalog_\|Aplus_)` | R | SHEET main cache · SHEET Listing cache | core | 223–226 |
| `cacheState` | nState_ (Nightly.gs:139) | R | PROPS `NIGHTLY_STATE` | core | 227 |
| `limg:get` | limgGet_ (ListingImages.gs:148) | R (+W seller id) | SP listings + catalog, PROPS `<b>_SELLER_ID` | listing · **NEW** (7a, 12 Dec) | 236 |
| `lfix:get` | lfixGet_ (ListingFix.gs:20) | R | SP listings (issues, attributes) | listing · **NEW** (7a, 12 Dec) | 238 |
| `lfix:schema` | lfixSchema_ (ListingFix.gs:77) | R | SP product type definitions, CACHE | listing · **NEW** (7a, 12 Dec) | 239 |
| `lfix:history` | lfixHistory_ (ListingFix.gs:154) | R | PROPS `LFIX_LOG` | listing · **SHADOW** (7a) | 240 |
| `lfix:content` | lfixContent_ (ListingFix.gs:164) | R | SP listings | listing · **NEW** (7a, 12 Dec) | 241 |
| `lfix:cat` | inline → limgSp_ (ListingImages.gs:52) | R | SP catalog | listing · **NEW** (7a, 12 Dec) | 242 |
| `lfix:comp` | lcreateComp_ (ListingCreate.gs:74) | R | SP catalog (competitor ASINs) | listing · **NEW** (7a, 12 Dec) — parity differs until the live Apps Script has the 9 Dec paste (Parts 1 and 2) | 243 |
| `lfeed:status` | lfeedStatus_ (ListingFeed.gs:229) | R | SP feeds (result document) | listing · **SHADOW** (7a) | 244 |
| `lfeed:log` | lfeedLogRead_ (ListingFeed.gs:273) | R | SHEET feed log (`LFEED_LOG_ID`) | listing · **SHADOW** (7a) | 245 |
| `limg:history` | limgHistory_ (ListingImages.gs:377) | R | PROPS `LIMG_LOG` | listing · **SHADOW** (7a) | 246 |
| `limg:page` | limgPage_ (ListingImages.gs:203) | R | SP listings + catalog | listing · **SHADOW** (7a) | 247 |
| `listing:audit` | listingAudit_ (ListingOptimiser.gs:28) | R | SP catalog | listing · **retire** (not ported, 7c) | 248 |
| `listing:keywords` | listingKeywords_ (ListingOptimiser.gs:285) | R | SHEET `srchTerm`, `adGroup` | listing · **retire** (not ported, 7c) | 251 |
| `listing:review` | listingReview_ (ListingOptimiser.gs:1289) | R | SP, SHEET `srchTerm`, `adGroup` | listing · **SHADOW** (7c) | 253 |
| `ai:ask` | aiAsk_ (ListingAI.gs:354) | SEND + W | CLAUDE, CACHE (6 h answers), PROPS `AI_USAGE_<yyyyMM>`, SHEET Listing cache "AI log" | listing · **SHADOW** (7c) — parity differs until the live Apps Script has the 9 Dec paste (Parts 1 and 2) | 254 |
| `listing:sqpAsk` | baCreate_ (BrandAnalytics.gs:98) | R | SP report (ask) | listing · **SHADOW** (7c) | 256 |
| `listing:periods` | baPeriods_ (BrandAnalytics.gs:83) | R | nothing (date maths) | listing · **SHADOW** (7c) | 258 |
| `listing:sqpGet` | sqpAllCollect_ (ListingOptimiser.gs:617) | R | SP report (collect) | listing · **SHADOW** (7c) | 259 |
| `listing:basketAsk` | basketAsk_ (MarketBasket.gs:24) | R | SP report (ask) | listing · **SHADOW** (7c) | 261 |
| `listing:basketGet` | basketGet_ (MarketBasket.gs:46) | R | SP report (collect) | listing · **SHADOW** (7c) | 262 |
| `listing:basketAll` | basketAll_ (MarketBasket.gs:142) | R | SP report (collect) | listing · **SHADOW** (7c) | 263 |
| `weekly:sales` | weeklySalesChunk_ (WeeklyPpc.gs:67) | R | INV orders | ads · **SHADOW** (6) | 266 |
| `weekly:keys` | weeklyKeys_ (WeeklyPpc.gs:43) | R | nothing (date maths) | ads · **SHADOW** (6) | 267 |
| `traffic:create` | trafficCreate_ (WeeklyPpc.gs:318) | R | SP report (ask) | ads · **NEW** (6, 12 Dec) | 268 |
| `traffic:status` | trafficStatus_ (WeeklyPpc.gs:330) | R | SP report (poll) | ads · **NEW** (6, 12 Dec) | 269 |
| `traffic:fetch` | trafficFetch_ (WeeklyPpc.gs:345) | R | SP report (download) | ads · **NEW** (6, 12 Dec) | 270 |
| `sales30:chunk` | sales30Chunk_ (Research.gs:299) | R | INV orders | listing · **SHADOW** (7c) | 272 |
| `sales30` | sales30All_ (Research.gs:274) | R | INV orders (whole scan) | listing · **SHADOW** (7c) | 273 |
| `research` | researchProducts_ (Research.gs:383) | R | SP catalog search | research · **NEW** (3, 12 Dec) | 278 |
| `dd` | ddProxy_ (Research.gs:12) | R | DD | research · **NEW** (3, 12 Dec) | 283 |
| `ba:check` | baCheck_ (BrandAnalytics.gs:13) | R | SP report (asks one to test access) | sales · **retire** (not ported, batch 5) | 287 |
| `ba:create` | baCreate_ (BrandAnalytics.gs:98) | R | SP report (ask) | sales · **SHADOW** (5) | 290 |
| `ba:poll` | baPoll_ (BrandAnalytics.gs:118) | R | SP report (poll + download) | sales · **SHADOW** (5) | 291 |
| `sales:cat` | saCatalog_ (SalesAnalysis.gs:24) | R | INV catalog | sales · **SHADOW** (5) | 295 |
| `sales:chunk` | saChunk_ (SalesAnalysis.gs:54) | R | INV orders | sales · **SHADOW** (5) | 296 |
| `age:create` | ageCreate_ (InventoryAge.gs:8) | R | SP report (ask) | inventory · **SHADOW** (4) | 299 |
| `age:poll` | agePoll_ (InventoryAge.gs:23) | R | SP report, INV catalog (parent ASIN) | inventory · **SHADOW** (4) | 300 |
| `lh:create` | lhCreate_ (ListingHealth.gs:12) | R | SP report (ask) | listing · **SHADOW** (7b) | 305 |
| `lh:poll` | lhPoll_ (ListingHealth.gs:33) | R | SP report (poll + download) | listing · **SHADOW** (7b) | 306 |
| `lh:content` | lhContent_ (ListingHealth.gs:111) | R | SP catalog | listing · **NEW** (7b, 12 Dec) | 307 |
| `agNow:ask` | agNowAsk_ (SearchTerms.gs:276) | R | ADS report (ask) | ads · **retire** (not ported, 6) | 308 |
| `agNow:get` | agNowGet_ (SearchTerms.gs:281) | W | ADS report (collect), SHEET writes `adGroup` | ads · **retire** (not ported, 6) | 309 |
| `adState:build` | adStateAll_ (SearchTerms.gs:245) | W | ADS `/list` calls, SHEET reads and rewrites `adGroup` | ads · **retire** (not ported, 6) | 310 |
| `lh:aplusasin` | lhAplusAsins_ (ListingHealth.gs:221) | R | SP A+ Content | listing · **NEW** (7b, 12 Dec) | 313 |
| `lh:aplusdoc` | lmAplusDoc_ (ListingMatch.gs:1506) | R | SP A+ Content | listing · **NEW** (7b, 12 Dec) | 315 |
| `lh:bsr` | lhBsr_ (ListingHealth.gs:171) | R | SP catalog (sales ranks) | listing · **NEW** (7b, 12 Dec) | 317 |
| `notify:approval` | notifyApproval_ (Notifications.gs:37) | SEND | MAIL | listing · **SHADOW** (7b) | 320 |
| `lh:aplus` | lhAplus_ (ListingHealth.gs:239) | R | SP A+ Content | listing · **retire** (not ported, C2) | 321 |
| `asin` (the default) | fetchCatalog_, fetchOffers_, fetchFees_ (Lookups.gs:26, 51, 72) | R | SP catalog, pricing, fees | research · **NEW** (3, 12 Dec) | 323–342 |
| `POST lads:put` | liveAdsPut_ (SalesLive.gs:541) | W | SHEET `monthAds`, `adsDay` | sales · **SHADOW** (9): switch only together with `liveSnapshotJob` | 392 |
| `POST lads:drop` | liveAdsDrop_ (SalesLive.gs:576) | W | SHEET `monthAds`, `adsDay` | sales · **SHADOW** (9): switch only together with `liveSnapshotJob` | 393 |
| `POST limg:patch` | limgPatch_ (ListingImages.gs:311) | **AMZ** + W | SP listings PATCH, PROPS `LIMG_LOG` | listing · **SHADOW** (10): behind `AMAZON_WRITES`; HELD from parity; go-live rule in docs/ownership.md | 394 |
| `POST lfix:patch` | lfixPatch_ (ListingFix.gs:103) | **AMZ** + W | SP listings PATCH, PROPS `LFIX_LOG` | listing · **SHADOW** (10): behind `AMAZON_WRITES`; HELD from parity; go-live rule in docs/ownership.md | 395 |
| `POST lcreate:put` | lcreatePut_ (ListingCreate.gs:21) | **AMZ** | SP listings PUT (new SKU) | listing · **SHADOW** (10): behind `AMAZON_WRITES`; HELD from parity; go-live rule in docs/ownership.md | 396 |
| `POST lfeed:send` | lfeedSend_ (ListingFeed.gs:115) | **AMZ** + W | SP feeds (JSON_LISTINGS_FEED), SHEET feed log | listing · **SHADOW** (10): behind `AMAZON_WRITES` (the upload too); HELD from parity; go-live rule in docs/ownership.md | 397 |
| `POST listing:review` | listingReview_ (ListingOptimiser.gs:1289) | R | SP, SHEET (POST only because the text is long) | listing · **SHADOW** (7c) | 400 |
| `POST ai:plan` | aiPlan_ (ListingAI.gs:1161) | SEND + W | CLAUDE, PROPS `AI_PLAN_DAY`, `AI_USAGE_<yyyyMM>`, SHEET "AI log" | ads · **SHADOW** (8) | 403 |
| `POST ai:sales_insight` | saiInsight_ (SalesAI.gs:93) | SEND + W | CLAUDE, CACHE, PROPS `SAI_KEEP`, `AI_USAGE_<yyyyMM>`, SHEET "AI log" | sales · **SHADOW** (9) | 405 |
| `POST ai:variation_insight` | **NEW** (16 Dec 2026, no Apps Script original): vaiInsight_ (`backend/src/modules/sales/variation-ai.ts`) | SEND + W | CLAUDE (AI_MODEL_FAST), CACHE (6 h), `ai_calls` | sales · **NEW**: not in Code.gs, so not in the counts above; never in parity | — |
| `chlog:list` | **NEW** (21 Dec 2026, no Apps Script original): chlogList_ (`backend/src/modules/changelog/index.ts`) | R | `change_log` | changelog · **NEW**: Parent Performance's change log; not in Code.gs, so not in the counts above; never in parity | — |
| `POST chlog:add` · `POST chlog:edit` · `POST chlog:delete` | **NEW** (21 Dec 2026, no Apps Script original): chlogAdd_ · chlogEdit_ · chlogDelete_ (`backend/src/modules/changelog/index.ts`) | W | `change_log` | changelog · **NEW**: until migration 0012 is run every chlog route answers "Change log not set up yet"; not in Code.gs; never in parity | — |
| `st:status` | **NEW** (17 Dec 2026, no Apps Script original): stStatus_ (`backend/src/modules/listing/st-dd.ts`) | R | DD (`/v1/quota`), CACHE (10 min) | listing · **NEW**: search terms from DataDive (PR 1 of 2); `SEARCH_TERMS_SOURCE=legacy` → no DataDive call; not in Code.gs, so not in the counts above; never in parity | — |
| `st:index` | **NEW** (17 Dec 2026, no Apps Script original): stIndexRoute_ (`backend/src/modules/listing/st-dd.ts`) | R + W | DD (`/v1/niches`, `/competitors`), `dd_cache` | listing · **NEW**: search terms from DataDive (PR 1 of 2); `SEARCH_TERMS_SOURCE=legacy` → no DataDive call; not in Code.gs, so not in the counts above; never in parity | — |
| `POST st:terms` | **NEW** (17 Dec 2026, no Apps Script original): stTermsRoute_ (`backend/src/modules/listing/st-dd.ts`) | R + W | DD (GET only), `dd_cache`, the lm cache, `catalog` | listing · **NEW**: search terms from DataDive (PR 1 of 2); `SEARCH_TERMS_SOURCE=legacy` → no DataDive call; not in Code.gs, so not in the counts above; never in parity | — |
| `POST st:check` | **NEW** (17 Dec 2026, no Apps Script original): stCheckRoute_ (`backend/src/modules/listing/st-dd.ts`) | R + W | DD (GET only), `dd_cache`, the lm cache, `catalog` | listing · **NEW**: search terms from DataDive (PR 1 of 2); `SEARCH_TERMS_SOURCE=legacy` → no DataDive call; not in Code.gs, so not in the counts above; never in parity | — |
| `POST st:pick` | **NEW** (17 Dec 2026, no Apps Script original): stPickRoute_ (`backend/src/modules/listing/st-dd.ts`) | W | `dd_cache` only | listing · **NEW**: search terms from DataDive (PR 1 of 2); `SEARCH_TERMS_SOURCE=legacy` → no DataDive call; not in Code.gs, so not in the counts above; never in parity | — |
| `POST limg:upload` | limgUpload_ (ListingImages.gs:403) | SEND + W | DRIVE (a public file in the image folder), PROPS `LIMG_FOLDER_ID` | listing · **SHADOW** (10): Supabase Storage `STORAGE_BUCKET` (test: `listing-images-test`, migration 0007); HELD from parity | 406 |

Routes nothing in the frontend calls (from ownership.md): `ping`, `cacheState`, `ba:check`, `agNow:ask`, `agNow:get`,
`adState:build`, `listing:audit`, `listing:keywords`, `lh:aplus`. Confirm, then **retire** them instead of porting.
`lh:aplus`: decided in Step C2 (7 Dec 2026) — **retire**, not ported.
`listing:audit`, `listing:keywords`: decided in batch 7c (7 Dec 2026) — **retire**, not ported.
`ba:check`: decided in batch 5 (8 Dec 2026) — **retire**, not ported.
`agNow:ask`, `agNow:get`, `adState:build`: decided in batch 6 (8 Dec 2026) — **retire**, not ported (no caller in the page
copy or in any ridhi-apps app). The `adGroup` cache they rewrote is also written by the nightly ads pass (Nightly.gs:903),
which moves in batch 13; the nightly also calls `adStateAll_()` itself (Nightly.gs:906), so that FUNCTION is ported in
batch 13 with the nightly — only the routes are retired.

### 1b. ERP routes in the same Code.gs (22) — not ported

They stay in the shared Apps Script project. Several of their functions are not in this copy (`Mcf.gs`,
`CreatorOrders.gs`, and `shopifyFulfil_`).

| Route | Function | Code.gs line | Note |
|---|---|---|---|
| `shoptest`, `propnames`, `mcfdiag`, `fuldiag` | shopTest_, inline, mcfDiag_, fulfilDiag_ (SearchTerms.gs:472, 495, 454) | 128–134 | diagnostics, off unless `DEBUG_ROUTES` = 1 |
| `inv` | invRoute_ (InvSync.gs:854) | 137 | FabriCrush Inventory app (Replenish-App) only. **Checked 8 Dec (batch 14): no Sellora screen calls it** — the reimbursement files once listed were search hits (invoice fields, the 'inv' proof key, an icon name). Not ported (8a) |
| `shopify:skus`, `shopify:daily`, `shopify:orders`, `shopify:photos`, `shopify:cacheSync`, `shopify:orderIds` | ShopifySkuSales.gs / Shopify.gs / ShopifyCache.gs | 182–210 | ERP Shopify screens |
| `shopSkuBuild` | shopSkuBuild_ (Nightly.gs:801) | 212 | ERP per-SKU Shopify cache |
| `imgsku`, `piclinks` | skuImages_, pictureLinks_ (SkuPictures.gs:69, 150) | 231, 233 | ERP orders / packing |
| `POST ?creator=order` | coOrderIn_ (not copied) | 369 | Creator Setu, its own key |
| `POST mail:po`, `POST mail:report` | mailPo_, mailReport_ (MailPo.gs:13, 50) | 387, 389 | ERP mails |
| `POST mcf:preview`, `mcf:create`, `mcf:status` | Mcf.gs (not copied) | 407–409 | `mcf:create` changes Amazon (an MCF order); ERP only |
| `POST creator:report` | coReport_ (not copied) | 411 | ERP |
| `POST shopify:fulfil` | shopifyFulfil_ (not copied) | 412 | changes Shopify; ERP only |

---

## 2. Timers

Every `ScriptApp.newTrigger` in the copy. Hours are in the **script time zone, Asia/Kolkata (IST)**. Amazon's days are
**Pacific**.

**Count: 17 triggers in the copy — 14 Sellora (ported) + 3 ERP (not ported).** Not in the copy (ERP): `mcfStart` /
`mcfTick` (McfTrack.gs) and `sbMirrorAll` (SbMirror.gs). Outside Apps Script, Sellora-Backend's `selloraLiveTick`
(Firebase Functions, every 10 min) already writes Supabase.

| Timer | Installed at | How often | What it does | What it writes | Module |
|---|---|---|---|---|---|
| `nightlyTick` | Nightly.gs:279 (installNightly) | every 10 min; a fresh pass after 05:00 | The nightly state machine. Phases: daily → shop → shopSku → weekly → adsAsk → adsGet → sess → done. Reads INV orders, Shopify, ADS reports, SP Sales & Traffic | main cache: `daily`, `weekly`, `dailyAsin`, `ads`, `adsAsin`, `adsAsinDay`, `srchTerm`, `targeting`, `adGroup`, `placement`, `sessions`, `shopSku`/`shopSkuCPC` (ERP); scratch tabs `_<name>`; PROPS `NIGHTLY_STATE`; holds the script lock; mails `jobAlert_` on failure | ads (runner, weekly, ads, sessions) + sales (daily, shop) + ERP (shopSku). **SHADOW 8 Dec (13a)**: the runner + weekly, adsAsk, adsGet, sess (`modules/ads/timers`); side runs by hand only. **11a SHADOW 9 Dec**: the daily + shop steps (`nightly.ts`, owner Vishesh). Not live until the ERP builds `shopSku` itself: the hold `NIGHTLY_ERP_BUILDS_SHOPSKU` (risk 7) |
| `v2Tick` | V2Nightly.gs:411 | every 10 min; one round a day after 05:00, after the main pass's heavy phases | Second worker: orders per ASIN, ad units | main cache `v2_weekly`, `v2_dailyAsin`, `v2_adsAsin`, `v2_adsAsinDay`; its own scratch spreadsheet; PROPS `V2N_STATE`, `V2N_RUNNING` | ads. **SHADOW 8 Dec (13b)**: `modules/ads/timers/v2.ts`, job `v2`; side runs by hand only — goes live the same day as the nightly (it follows the main pass and checks against its `weekly`) |
| `matchTick` | AmazonMatch.gs:81 | every 10 min; a pass after 14:00 | Amazon's own day totals: SP Sales & Traffic by date, ADS SP/SB/SD campaign reports. First run = 2 years back | main cache `matchBiz`, `matchAds`; PROPS `MATCH_STATE`, `MATCH_LEASE` | ads (Vishesh; settled 8 Dec — sales reads its caches). **SHADOW 8 Dec (13c)**: `modules/ads/timers/match.ts`, job `match`; side runs by hand only; it can move on its own (no other timer first). **Split 21 Dec** ("Sales from Amazon" switch 1, docs/fill-listing.md): job `matchbiz` = `matchBiz` (`MATCH_BIZ_STATE`; may go live on the test server alone; a scheduled pass never starts a first fill), job `match` = `matchAds` (`MATCH_STATE`); `--side batch-13c-biz` |
| `entTick` | AdsEntities.gs:146 | daily at 07:00 and 19:00 | ADS `/sp/*/list`: campaigns, ad groups, keywords, targets, negatives, bids | Ads cache `adEntities`; PROPS `ENT_LEASE` | ads. **SHADOW 8 Dec (13d)**: `modules/ads/timers/ent.ts`, job `ent` (07:00 and 19:00); side runs by hand only; it can move on its own (no state) |
| `decStart` | AdsDecide.gs:95 | daily at 15:00 | Starts the settled / recent pass and turns `decTick` on | PROPS `DEC_STATE` | ads. **SHADOW 8 Dec (13d)**: folded into job `dec` (its first tick at or after 15:00 on a new day starts the pass) |
| `decTick` | AdsDecide.gs:185 | every 10 min, only while a pass runs (removes itself) | ADS search-term and target reports with 7-day sales, two windows | Ads cache `stSettled`, `stRecent`, `tgtSettled`, `tgtRecent`, `plcSettled`, `plcRecent`; PROPS `DEC_STATE`, `DEC_LEASE` | ads. **SHADOW 8 Dec (13d)**: `modules/ads/timers/dec.ts`, job `dec`, every 10 min, idle unless a pass is due or running; side runs by hand only; it can move on its own |
| `lmTick` | ListingMatch.gs:243 (and :1581 changes the rate) | every 10 min, every 5 during a full pass | Amazon's own listing data: All Listings + Suppressed reports, FBA stock, Listings Items, Catalog, A+ (daily) | Listing cache `lmMeta`, `lmListings_*`, `lmCatalog_*`, `lmAplus_<b>`, scratch `lmScr_*`, `lmApScr_<b>`; PROPS `LM_STATE`, `LM_LEASE`, `LM_CHECK`, `LM_USAGE`, `LM_TIMER_MIN` | listing (Vishesh). **SHADOW 11 Dec (12a)**: `modules/listing/timers/lm*.ts`, job `lm` in the ads timers' list; side runs by hand once Apps Script's latest due full pass has finished; moves with or after `apmTick` and `aiLearnStyleTick` (they read its tabs) |
| `apmTick` | AplusModules.gs:33 | every 15 min; works from 14:00 until today's read is done | Reads the modules of every A+ document. **SHADOW (12b, 10 Dec):** job `apm`, `backend/src/modules/listing/timers/apm.ts` | Listing cache `lmAplus_Mods_<b>`; PROPS `APM_STATE`; script lock (here: `cache_doc` store `lm`; `job_cursor`; the lease `job:apm`) | listing |
| `kwsTick` | KeywordScout.gs:305 | hourly; a run every 7 days | Bestseller keyword scout: SP catalog search per product type. **SHADOW (12c-1, 11 Dec):** job `kws`, `backend/src/modules/listing/timers/kws.ts` | main cache `kwScout`; PROPS `KWS_STATE`, `KWS_EXTRA`; script lock (here: `cache_doc` store `main`; `job_cursor`; the lease `job:kws`) | listing |
| `kwsKick` | KeywordScout.gs:230 | once, 1 s after `kwscout:run` | Same run, started by a person. **SHADOW (12c-2):** `services.kick('kws', 1000)` → `Scheduler.kick` (TIMERS=1 and kws live only) | same as `kwsTick` | listing |
| `aiLearnStyleTick` | ListingAI.gs:878 | once a minute, chained, while learning | Learns the house style from every listing (CLAUDE). Started by hand (`aiLearnStyle`). **SHADOW (12d, 11 Dec):** job `style`, `backend/src/modules/listing/timers/style.ts`; the chain = `againInMs` → `Scheduler.kick`; Sellora only: an hourly check resumes a lost chain | Listing cache `lmAiStyle`, `lmAiStyleWork`, "AI log"; PROPS `AI_STYLE_STATE`, `AI_USAGE_<yyyyMM>` | listing |
| `fixStatusDaily` | FixStatus.gs:96 | daily at 09:00 | Reads FS `history/fixstatus`, mails the "still not fixed" list. **NOT DEPLOYED** | nothing (MAIL only) | listing · **skip: not ported** (checked 9 Dec) |
| `returnsTick` | Returns.gs:87 | every 15 min; works after 06:00 | FBA customer returns report per brand. **NOT DEPLOYED YET** | main cache `returns`; PROPS `RETURNS_STATE`; script lock | sales · **skip: not ported** (checked 9 Dec, batch 11) |
| `liveSnapshotJob` | SalesLive.gs:424 | every 15 min | Live vs Last Year snapshot, ADS day archive, CPC Shopify days, recent days, month-by-product report, MSI data, publishes the live sheet | live spreadsheet (snapshot + `months` tab, published as CSV); main cache `adsDay`, `shopCPC` (not in Sellora: no Shopify since 19 Dec 2026), `recent`, `monthAsin`, `monthWip`, `amzPage`, `amzWip`; PROPS `LIVE_ADS_<b>`, `LIVE_ADSB_<b>`, `LIVE_MONTHS_GID`, `LIVE_MONTHS_STAMP` | sales. **SHADOW 10 Dec (11b)**: job `live` (`backend/src/modules/sales/timers/`), held by `LIVE_PAGE_READS_SELLORA` until the page reads Sellora; the snapshot and months copy go to `sellora.live_snapshot` (the sheet stays Apps Script's, decision 8a) |
| `invTick` (ERP) | InvSync.gs:770 | every 10 min | Amazon → `fabricrush-inventory` Firestore. **This is what fills INV** | the ERP's Firestore | ERP — stays |
| `invKick` (ERP) | InvSync.gs:217 | once, soon | an early inventory sync | same | ERP — stays |
| `shopCacheTick` (ERP) | ShopifyCache.gs:299 | every 5 min, 08:00–22:00 | Shopify orders → Firestore copy. **NOT installed** | Firestore `shopify_cache*` | ERP — stays |

**New jobs with no Apps Script twin** (nothing to switch off; they run only when `TIMERS` = 1, or by hand with
`npm run reimb`): `reimbPaid` 06:00, `reimbLedger` 07:00, `reimbInbound` 08:00 IST — batch 14, Amazon reads only, write
`cache_doc` `reimbPaid` / `reimbLedger` / `reimbInbound` (`backend/src/modules/reimbursement`). Started with the core's
jobs through the modules' jobs hook (`modules/index.ts` `moduleJobs`).

**`jobRunsTrim`, a core job with no Apps Script twin (10 Dec)**: every day at 03:00 IST, only when `TIMERS` = 1 (by hand:
`npm run job-runs -- trim`, on the droplet `sellora job-runs trim [--dry-run] [--days N]`). The timers write about 576
`job_runs` rows a day, so it deletes the rows older than `JOB_RUNS_KEEP_DAYS` days (not set = 30; never fewer than 7).
**Never deleted: a row still `running`, and the newest row of each job.** An old `running` row is a crashed run: it is
kept, counted, and named in the log (at most 20). It reads and writes `job_runs` only (never `job_cursor`), through the
store (`core/jobs/runner.ts` `trim`) and ONE database function, `sellora.job_runs_trim` (migration 0009; not live
Sellora's `prune_runs`). Code: `backend/src/core/jobs/job-runs-trim.ts`. No Amazon call, no mail.

---

## 3. Data — where it is kept today, and the Supabase table it becomes

**Count: 12 data stores** — 6 spreadsheets the backend owns, INV, 1 Drive folder, 2 Firestore documents it reads,
Script Properties (stored values), CacheService — plus row 13, the reimbursement screens' own Firestore and browser data
(the page's, not the backend's), which the page's switch must carry. Inside them: **49 cache names** (32 main, 7 Ads, 10 Listing names or
families) and **42 stored-value Script Properties**.

All new tables are in schema `sellora`, written only by the backend (service role; RLS on, no access for `anon`).
**Do not reuse the names Sellora-Backend already has in a `sellora` schema** (migration 0001 is written to sit next to them, in case it is the same project): `brands`, `sales_hourly`, `sales_daily`,
`shop_breakdown`, `ads_daily`, `events`, `job_state`, `fetch_runs`, `page_data` (and `job_runs` from migration 0001).

### 3a. The places

| # | Today | What it is, who fills it | Becomes (Supabase) | First copy of data comes from |
|---|---|---|---|---|
| 1 | Main cache spreadsheet (PROPS `CACHE_SHEET_ID`; Nightly.gs `cacheSheet_` :38, `cacheWrite_`, `cacheRead_` :129) | JSON per tab, filled by the timers in table 2 | `cache_doc` (one row per cache name) + `job_scratch` | a one-time copy through today's `?cache=<name>` route (read-only). While both run, a **cache mirror** job keeps copying until the writer timer moves (table 7, batch 1) |
| 2 | "Sellora Ads Cache" spreadsheet (PROPS `ADS_CACHE_ID`; AdsEntities.gs `adsBook_` :81, `adsPut_` :101) | `ADS_TABS`, filled by `entTick` and `decTick` | `cache_doc` (store = `ads`) | the same `?cache=` copy |
| 3 | "Sellora Listing Cache" spreadsheet (PROPS `LM_CACHE_ID`; ListingMatch.gs `lmBook_` :125, `lmPut_` :147) | `lm*` tabs, filled by `lmTick`, `apmTick`, `aiLearnStyleTick`; also the "AI log" tab | `cache_doc` (store = `lm`, the house style `lmAiStyle` / `lmAiStyleWork` too), `job_scratch`, `ai_calls` | the routed `lm*` tabs through `?cache=` (names from `lmMeta`). The rest by `sellora copy-once` (10 Dec, runbook "The one-time data copy"): `lmAiStyle` through `?ai=ask&task=style_get`; `lmAiStyleWork` and "AI log" exported by hand (CSV) |
| 4 | "Sellora Live vs Last Year" spreadsheet (PROPS `LIVE_SHEET_ID`; SalesLive.gs :395–420, :593) | snapshot JSON + `months` tab, filled by `liveSnapshotJob`, **published as CSV** and read by `public/live.html`, `channels.html` and Sellora-Backend's backfill | `live_snapshot` | none: rebuilt every 15 min. **The published CSV is a question** (table 8) |
| 5 | "v2 scratch" spreadsheet (PROPS `V2N_SCRATCH_ID`; V2Nightly.gs :41–47) | scratch for `v2Tick` | `job_scratch` | none: rebuilt |
| 6 | "listings sent to Amazon" spreadsheet, "Sent" sheet (PROPS `LFEED_LOG_ID`; ListingFeed.gs :252–257) | one row per feed check / send / report | `listing_changes` (kind = `feed`) | the `lfeed:log` route, once (`sellora copy-once`, part `feed`: its last 100 rows, all `lfeed:log` ever shows) |
| 7 | INV: Orders Data workbooks (`ORDERS_DATA_IDS`) and the main workbooks' Catalog tab (`RIDHI_SHEET_ID`, `CPC_SHEET_ID`) | `bookOpen_` (FriBooks.gs:19) answers them from the **ERP's** `fabricrush-inventory` Firestore (`invGet_`, `invReadSet_`), filled by the ERP's `invTick` | `orders`, `catalog`, `erp_stock` (0010) | **batch 2 (7 Dec; through ERP_SYNC since 10 Dec):** copied every hour, read-only, through the ERP team's endpoint ERP_SYNC (`core/erp/sync-docs.ts`, GET only; spec `docs/erp-sync-endpoint-2026-12-10.md`) by `erpCopy` (`core/jobs/erp-copy.ts`); the readers get the same rows through `bookOpen_` (`core/data/books.ts`). The same cycle copies the stock (`idx/inv_<B>` + `inv/<B>_<i>`) into `erp_stock` for the live job's MSI part (`liveAmzInv_`), which never calls the endpoint itself. The ERP's `invTick` keeps filling the ERP from Amazon. `ship` documents are not used |
| 8 | Drive folder "Sellora - Amazon listing images" (PROPS `LIMG_FOLDER_ID`; ListingImages.gs :390–413) | images a person uploads; shared "anyone with the link" so Amazon can fetch them | Supabase Storage bucket `listing-images` (public read) | none: old Drive links already on Amazon keep working; new uploads go to the bucket |
| 9 | FS `perms/{email}` (read by `writerOf_`, Code.gs:445) | rights, written by the frontend | **stays in Firebase** (the frontend stays). Read the same way, with the person's own token | — |
| 10 | FS `history/fixstatus` (read by FixStatus.gs:23) | written by the frontend | **stays in Firebase**; read only if `fixStatusDaily` is ever turned on | — |
| 11 | Script Properties used as stored values (42, table 3c) | state, leases, logs, AI spend, store IDs | `job_cursor`, `listing_changes`, `ai_calls`, `ai_saved` (`SAI_KEEP` only); the store IDs disappear | see table 3c |
| 12 | CacheService (`getScriptCache`, ≤ 6 h) | tokens, profile ids, `who_` checks, AI answers, last-year figures, alert dedupe | in-memory TTL cache in the Node process (one droplet) | none |
| 13 | **The reimbursement screens' own data (the page's, not the backend's)**: the reports a person uploads in FS `reimbData/{brand}_{report}_{n}` (**chunked**, 1,500 rows a document; chunk 0 also holds `of`, `uploadedAt`, `trail`), else in the browser's IndexedDB `selloraReimb`; the case records in FS `reimbCases/{id}` **and** localStorage `reimbCases` (`reimbCasesSample` for the sample); evidence files only in IndexedDB `selloraReimbFiles` | written by the page (reimb-data.js, reimb-overview.js, reimb-ship.js) | `reimb_uploads`, `reimb_cases` (migration 0008, 10 Dec; the page connection reads them after the freeze) | **`sellora copy-once` (parts `reimbdata`, `reimbcases`: Firestore read with a signed-in person's token) and the page connection + Supabase sign-in (after the freeze) must cover them:** every `reimbData` chunk (put back together by `of`) and every `reimbCases` record from Firestore; the localStorage / IndexedDB copies live in each person's browser, so the page must still read them, or offer to send them, after the switch. The backend's `reimb*` caches (batch 14) replace the uploads only once the page reads this backend |

**Firestore written by Sellora's own files: none.** Only ERP files write Firestore (`InvSync.gs` → `fabricrush-inventory`,
`ShopifyCache.gs` → `shopify_cache*`, and the ERP files not copied).

### 3b. Cache names (every `cacheWrite_` / `adsPut_` / `lmPut_` key)

All go to `cache_doc` first, with the **same JSON**, so `?cache=` answers byte for byte and parity is easy. Splitting a
hot one into real columns comes later, once it is switched.

| Store | Name | Written by (file:line) | Read by the frontend? |
|---|---|---|---|
| main | `daily` | Nightly.gs:756 | yes |
| main | `weekly`, `dailyAsin` | Nightly.gs:504, 505 | yes |
| main | `ads`, `adsAsin`, `adsAsinDay`, `srchTerm`, `targeting`, `adGroup`, `placement` | Nightly.gs:898–904; `adGroup` also SearchTerms.gs:263, 288 | yes |
| main | `sessions` | Nightly.gs:992, 1031 | yes |
| main | `shopSku`, `shopSkuCPC` | Nightly.gs:812 | ERP only (stays with the ERP) |
| main | `matchBiz`, `matchAds` | AmazonMatch.gs:294, 295 | yes |
| main | `kwScout` | KeywordScout.gs:292 | yes |
| main | `returns` | Returns.gs:79 (not deployed) | yes |
| main | `recent`, `shopCPC`, `adsDay` | SalesLive.gs:356, 323, 273/571/586 | backend only |
| main | `monthAsin`, `monthWip`, `monthAds` | SalesLive.gs:525–529, 559, 582 | via `live:months` |
| main | `amzPage`, `amzWip` | SalesLive.gs:762, 763 | via `live:months` |
| main | `v2_weekly`, `v2_dailyAsin`, `v2_adsAsin`, `v2_adsAsinDay` | V2Nightly.gs:181, 182, 315, 316 | yes |
| main | `test_weekly`, `test_dailyAsin`, `test_adsAsinDay` | V2Test.gs (editor tests) | no — **retire** |
| main | `_<name>` scratch (`_daily` … `_sessions`) | Nightly.gs:177 (`accAppend_`) | no → `job_scratch` |
| ads | `adEntities` | AdsEntities.gs:229 | yes |
| ads | `stSettled`, `stRecent`, `tgtSettled`, `tgtRecent`, `plcSettled`, `plcRecent` | AdsDecide.gs:314, 429 | yes |
| lm | `lmMeta` | ListingMatch.gs:782, 879, 932, 1424, 1438 | yes |
| lm | `lmListings_<b>_<P>_<i>`, `lmCatalog_<b>_<P>_<i>` | ListingMatch.gs:747, 767, 978 | yes |
| lm | `lmAplus_<b>` | ListingMatch.gs:1420 | yes |
| lm | `lmAplus_Mods_<b>` | AplusModules.gs:97 | yes |
| lm | `lmAiStyle`, `lmAiStyleWork` | ListingAI.gs:892–958 | no (backend only) → stays in `cache_doc` (store `lm`), where `ai.ts` reads it with `lmGet_` (decided 10 Dec; NOT `ai_saved`). Not routed, so the mirror never copies it: `sellora copy-once` does, once |
| lm | `lmScr_<b>_<kind>_<n>`, `lmApScr_<b>` | ListingMatch.gs:474–662, 1327, 1387 | no → `job_scratch` |
| lm | "AI log" tab | ListingAI.gs:1229 (`aiLog_`) | no → `ai_calls` (copied once by `sellora copy-once` from a CSV export) |

Names the frontend asks for that **nothing writes yet**: `stD14`, `stD60`, `tgtD14`, `tgtD60`, `plcD14`, `plcD60`
(ads) and `reimbPaid`, `reimbLedger`, `reimbInbound` (reimbursement). They are new work, built straight into
`cache_doc`. **Batch 14 (8 Dec): the three `reimb*` are built** by the reimbursement jobs (NEW; no Apps Script writer, so
the cache mirror never copies them). **22 Dec 2026: the six ads names are built** by the ads job `windows` (14 and 60 days to
yesterday; NEW in the same way; `backend/src/modules/ads/timers/windows.ts`, `docs/fill-listing.md`). **23 Dec 2026: `adBudgets`**, asked for by the Budgets page, is
written by the ads job `budgets` (NEW in the same way; `backend/src/modules/ads/timers/budgets.ts`). **24 Dec 2026: `adTodayList`, `adReadyWords`**, asked for by Today and the
Campaign builder, are written by the ads job `today` (NEW in the same way; `backend/src/modules/ads/timers/today.ts`). **25 Dec 2026: `weekSaved`**, which no page
asks for, by the ads job `weeksave`: it says what that job last saved into Sellora's own weekly store (`docs/fill-listing.md`).
**2 Jan 2027: `figuresCheck`**, which no page asks for either, by the ads job `figures`: how far Sellora's figures are from Amazon's (`docs/fill-listing.md`).
**2 Jan 2027: `adsAsinMonth`**, by the ads job `admonths`: every finished month's ad figures per product, kept for Dashboard › Overview's route `hov:months` (`docs/fill-listing.md`).
**26 Dec 2026: `adChanges`**, asked for by PPC History, by the ads job `changes` (NEW in the same way; `backend/src/modules/ads/timers/changes.ts`).
**26 Dec 2026: `adIds`**, Amazon's Ad ID of every product ad, by the ads job `adids` (NEW in the same way; `backend/src/modules/ads/timers/ad-ids.ts`).
**29 Dec 2026: `stLastWeek`, `tgtLastWeek`, `plcLastWeek`, `stMonth`, `tgtMonth`, `plcMonth`**, last week and this month on Search Term
Analysis, N-Gram Analysis and Placement, by the ads job `periods` (NEW in the same way; `backend/src/modules/ads/timers/windows.ts`, `docs/fill-listing.md`).
**30 Dec 2026: `agD7`, `agD14`, `agD60`**, which product an ad was for in the last 7, 14 and 60 days, by the ads job `adproducts` (NEW in the same way; `backend/src/modules/ads/timers/ad-products.ts`).

### 3c. Script Properties that are stored values (not keys)

| Properties | What they hold | Becomes |
|---|---|---|
| `NIGHTLY_STATE`, `V2N_STATE`, `V2N_RUNNING`, `MATCH_STATE`, `MATCH_LEASE`, `LM_STATE`, `LM_LEASE`, `LM_CHECK`, `LM_USAGE`, `LM_TIMER_MIN`, `DEC_STATE`, `DEC_LEASE`, `ENT_LEASE`, `APM_STATE`, `KWS_STATE`, `KWS_EXTRA`, `AI_STYLE_STATE`, `RETURNS_STATE`, `LIVE_ADS_<b>`, `LIVE_ADSB_<b>`, `LIVE_MONTHS_STAMP`, `LIVE_MONTHS_GID`, `SQP_ALL_PENDING`, `MB_PENDING` | where each timer got to, its lease, its pending report | `job_cursor` (one row per job; lease in `lease_until`). `LM_TIMER_MIN`, `LM_USAGE` and `LIVE_MONTHS_GID` are Apps Script limits / sheet ids and are not needed. First copy: none (a fresh pass), **except** jobs whose first pass is long (`MATCH_STATE`, `LM_STATE`): copy their value together with their cache on the day the timer moves (`MATCH_STATE`, 13c: pasted into `npm run adsjobs -- state:copy MATCH_STATE`; it carries the first-fill marks). `V2N_STATE` (13b): optional — without it v2 runs one extra round that day, its reports mostly Amazon's 425 "duplicate" of Apps Script's. **`NIGHTLY_STATE` too** (13a): its `sessHave` lists the weeks of sessions already held; without it the sessions step asks again for up to 50 brand-weeks, one a tick (`npm run adsjobs -- state:copy NIGHTLY_STATE --from-apps-script`) |
| `LIMG_LOG`, `LFIX_LOG` | the last 200 image / attribute changes sent | `listing_changes`. First copy: `sellora copy-once` (parts `limg`, `lfix`) through the existing read-only routes `?limg=history` / `?lfix=history` (the whole list); each old row keeps its own time as `sent_at`, and the readers sort by `sent_at`, then `id` |
| `AI_USAGE_<yyyyMM>`, `AI_PLAN_DAY` | this month's Claude spend; today's "Plan my moves" count | `AI_USAGE_<yyyyMM>`: sums over `ai_calls`. First copy (`sellora copy-once`, parts `ailog` + `usage`): every "AI log" row, plus ONE opening row = this month's value (`?ai=ask&task=status`) less this month's copied log rows, so the month is never counted twice. `AI_PLAN_DAY`: **decided in batch 8 (8 Dec)** — kept as the same stored value in `job_cursor`, counted before the call as the old code does (a call that fails still counts). First copy: none (a new day starts at 0) |
| `SAI_KEEP` | the kept "This week in plain English" answers | `ai_saved` (kind = `sales_insight`). First copy: `sellora copy-once` (part `sai`), from the value exported by hand (`SAI_KEEP.json`) |
| `<b>_SELLER_ID` | the seller id, asked of Amazon once and kept | `.env` setting `SP_SELLER_ID` / `CPC_SELLER_ID` (not secret) |
| `CACHE_SHEET_ID`, `ADS_CACHE_ID`, `LM_CACHE_ID`, `LIVE_SHEET_ID`, `V2N_SCRATCH_ID`, `LFEED_LOG_ID`, `LIMG_FOLDER_ID` | which spreadsheet / folder the code made | gone (the tables replace them) |
| `CACHE_SHEET_LOST`, `ST_TEST_IDS`, `ORDERS_TEST`, `ADS_UNITS_TEST`, `WIDE_TEST` | editor checks and warnings | **retire** |

### 3d. The new tables (name + columns)

| Table | Columns | Replaces |
|---|---|---|
| `cache_doc` | `name` text PK, `store` text (`main`/`ads`/`lm`), `data` **json** (not jsonb: json keeps the text as written, key order included, so `?cache=` answers the same bytes), `written_at` timestamptz, `job` text, `size_bytes` int | stores 1–3 (every routed cache name) |
| `job_scratch` | `job` text, `name` text, `seq` int, `rows` jsonb, `written_at` timestamptz — PK (`job`, `name`, `seq`) | `_<name>` tabs, `lmScr_*`, `lmApScr_*`, the v2 scratch spreadsheet |
| `job_cursor` | `job` text PK, `state` jsonb, `lease_until` timestamptz, `updated_at` timestamptz | the state / lease Script Properties (3c) |
| `listing_changes` | `id` bigint identity PK, `kind` text (`image`/`attr`/`create`/`feed`), `brand` text, `sku` text, `asin` text, `sent_at` timestamptz, `who_email` text, `request` jsonb, `preview_only` bool, `amazon_status` text, `submission_id` text, `feed_id` text, `issues` jsonb; `copy_key` text unique (0008: set only on rows the one-time copy brought over) | `LIMG_LOG`, `LFIX_LOG`, the feed log spreadsheet |
| `ai_calls` | `id` bigint identity PK, `at` timestamptz, `route` text, `model` text, `brand` text, `user_email` text, `in_tokens` int, `out_tokens` int, `cache_tokens` int, `usd` numeric, `ok` bool, `note` text; `who` text, `cache_write_tokens` int (0005); `copy_key` text unique (0008: the copied "AI log" rows and the opening row) | "AI log" tab, `AI_USAGE_<yyyyMM>` |
| `ai_saved` | `key` text PK, `kind` text (`sales_insight`/`style`/`style_work`), `data` jsonb, `at` timestamptz | `SAI_KEEP` only. (`style` / `style_work` are allowed by the table but unused: the house style lives in `cache_doc`, store `lm` — decided 10 Dec) |
| `reimb_uploads` (0008) | `id` text PK (the old doc id `<key>_<part>`), `key` text (`SP_payouts`), `part` int, `brand` text, `report` text, `parts` int (the old `of`), `uploaded_ms` bigint (the old `uploadedAt`), `rows` jsonb, `trail` jsonb, `meta` jsonb (part 0 only), `copied_at` timestamptz — unique (`key`, `part`) | FS `reimbData` (3a row 13): each report's newest whole upload, 1,500 rows a part |
| `reimb_cases` (0008) | `id` text PK (the old doc id), `brand` text, `type` text, `item_key` text, `status` text, `up_ms` bigint (the record's `up`), `data` jsonb (the whole record), `copied_at` timestamptz | FS `reimbCases` (3a row 13) |
| `live_snapshot` | `id` text PK (`snapshot`/`months`), `data` jsonb, `as_of` timestamptz | the live spreadsheet (store 4) |
| `orders` | `order_id` text, `brand` text, `purchased_at` timestamptz, `day_pt` date, `sku` text, `asin` text, `units` int, `revenue` numeric, `status` text, `channel` text, `mcf` bool, `seq` bigint (the ERP's row order) — PK (`brand`, `seq`) since migration 0006 | INV orders (the Orders Data columns FriBooks.gs gives) |
| `catalog` | `brand` text, `sku` text, `asin` text, `fnsku` text, `parent_asin` text, `title` text, `brand_name` text, `image_url` text, `color` text, `size` text, `sub_category` text, `listing_type` text, `parent_title` text, `updated_at` timestamptz — PK (`brand`, `sku`) | INV catalog |
| `dd_cache` (0011, 17 Dec) | `key` text PK (`<kind>:<name>`), `kind` text (`niche`/`index`/`find`/`pick`), `data` json, `read_at` timestamptz, `by` text, `size_bytes` int | nothing (NEW): what Sellora keeps of its DataDive reads — a niche's keywords, the ASIN index, an ASIN search (7 days) — and a person's niche pick. Before: a niche 6 hours in the script cache (Create Listing · DataDive) |
| `change_log` (0012, 21 Dec) | `id` uuid PK, `brand` text (`SP`/`CPC`), `asin` text, `parent_asin` text, `change_date` date, `change_type` text (A+ content / Title / Bullets / Keywords / Images / Price / Coupon-Deal / Other), `what` text, `why` text, `status` text (Planned / Done / Reverted), `notes` text, `created_by` text, `created_at` / `updated_at` timestamptz | nothing (NEW): the "Change Log" tab of the manager's Google Sheet, now kept by Sellora (Parent Performance → Change log) |
| `amazon_calls` (0022, 24 Dec) | `id` uuid PK, `at` timestamptz, `api` text (`Ads API`/`SP-API`), `brand` text (`SP`/`CPC`), `operation` text, `report_type` text, `status` int (429 = slow down; empty = no answer), `ms` int, `rate_limit` numeric, `asked_by` text (`job:<name>`/`route:<name>`), `try_no` int (0013; SP-API only: 1 = first try), `wait_ms` int (0014; SP-API only: the limiter's wait, or the wait it would have had) | nothing (NEW): every call sent to Amazon, kept 30 days (`core/amazon/calls.ts`) |
| Storage `listing-images` | public bucket (public read; only the backend writes) | the Drive folder |

Written as [`supabase/migrations/0002_tables.sql`](../supabase/migrations/0002_tables.sql) on 7 Dec: every table above, row-level
security on, rights for `service_role` only (as 0001), safe to run twice, and the bucket. None of the names is one of
Sellora-Backend's (`brands`, `sales_hourly`, `sales_daily`, `shop_breakdown`, `ads_daily`, `events`, `job_state`,
`fetch_runs`, `page_data`). Migration [`0008_copy_once.sql`](../supabase/migrations/0008_copy_once.sql) (10 Dec, the one-time data copy) adds the two
`copy_key` columns and `reimb_uploads` / `reimb_cases`, by the same rules.

---

## 4. Keys — Script Properties that are secrets → `.env` names

Names only. Same name as today wherever possible, so a value is copied one for one. They live only in the droplet's
environment on DigitalOcean (no `.env` on our PCs); `.env.example` lists the names. **Count: 20 secrets carried over + 2 new (Supabase).**

| Script Property (today) | `.env` name | Used by |
|---|---|---|
| `API_KEY` | `API_KEY` | every GET (the door) |
| `WRITE_KEY` | `WRITE_KEY` | every POST |
| `FIREBASE_WEB_KEY` | `FIREBASE_WEB_KEY` | `writerOf_` (a public web key, kept with the secrets anyway) |
| `SP_CLIENT_ID`, `SP_CLIENT_SECRET`, `SP_REFRESH_TOKEN` | same | SP-API, Ridhi |
| `CPC_CLIENT_ID`, `CPC_CLIENT_SECRET`, `CPC_REFRESH_TOKEN` | same | SP-API, CPC |
| `SP_ADS_CLIENT_ID`, `SP_ADS_CLIENT_SECRET`, `SP_ADS_REFRESH_TOKEN` | same | Ads API, Ridhi |
| `CPC_ADS_CLIENT_ID`, `CPC_ADS_CLIENT_SECRET`, `CPC_ADS_REFRESH_TOKEN` | same | Ads API, CPC |
| `CLAUDE_API_KEY` | `CLAUDE_API_KEY` | ListingAI.gs, SalesAI.gs |
| `DD_API_KEY` | `DD_API_KEY` | `dd` (DataDive); NEW: Create Listing · DataDive (`lcreate:dd*`), the search terms from DataDive (`st:*`, `sellora keywords`) — GET only |
| `META_TOKEN` | `META_TOKEN` | SalesLive.gs (Meta spend) |
| `SHOPIFY_TOKEN`, `CPC_SHOPIFY_TOKEN` | same | Shopify (live page, nightly shop phase) |
| — (new) | `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | the new backend only |
| `SP_ADS_AUTH_CODE`, `CPC_ADS_AUTH_CODE` | **not carried** | a one-time code, used only to get the refresh token |

**Settings, not secrets** (also `.env`, can be in plain config): `REQUIRE_SIGNIN`, `DEBUG_ROUTES`, `SP_REGION`,
`SP_MARKETPLACE_ID`, `CPC_REGION`, `CPC_MARKETPLACE_ID`, `SP_SELLER_ID`, `CPC_SELLER_ID`, `SP_ADS_REGION`,
`CPC_ADS_REGION`, `SP_ADS_COUNTRY`, `CPC_ADS_COUNTRY`, `SP_ADS_PROFILE_ID`, `CPC_ADS_PROFILE_ID`, `SP_ADS_REDIRECT_URI`,
`CPC_ADS_REDIRECT_URI`, `SHOPIFY_STORE`, `CPC_SHOPIFY_STORE`, `META_AD_ACCOUNT`, `CPC_META_AD_ACCOUNT`,
`META_API_VERSION`, `AI_MODEL`, `AI_MODEL_FAST`, `AI_MODEL_PLAN`, `AI_FALLBACK`, `AI_MONTH_LIMIT_USD`, `ALERT_TO`,
`FIX_EMAIL_TO`, `TEST_ASIN`, `AI_TEST_SKU`, `AUTH_ALWAYS_ALLOW` (replaces the one address `writerOf_` accepts in code).
New switches, **0 by default everywhere**: `AMAZON_WRITES` (table 6), `TIMERS` (scheduled jobs run on their own),
`MAIL_OUT` (mails really sent), `JOB_MAILS` (only the mails about failed jobs, 24 Dec); and `SCRIPT_TZ` (empty = Asia/Kolkata). New settings for the new backend only:
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (secret), `MAIL_FROM` (mail); `STORAGE_BUCKET` (empty =
`listing-images`); `APPS_SCRIPT_URL` + `MIRROR_SKIP` (the cache mirror); `SEARCH_TERMS_SOURCE` (`legacy` = today's rules, the default; `datadive` = the search terms from the product's DataDive niche, 17 Dec). All are listed by name in `.env.example`.

---

## 5. Google services → Node / Supabase

| Apps Script | Becomes |
|---|---|
| `doGet` / `doPost` | the Fastify door (`core/router/door.ts`), same key check and `{ ok, … }` answers |
| `UrlFetchApp` | `core/gas/url-fetch.ts` on Node's built-in `fetch`: the same options, `muteHttpExceptions`, and Apps Script's error texts. The code's own retries (`spRetry_`, `limgSp_` in `core/amazon/client.ts`) follow one rule, `core/amazon/try-again.ts`: at most 4 tries in all, on 429, 5xx or no answer, about 2 s, 4 s, 8 s apart, or as long as Amazon asks. Amazon only through `core/amazon`, Ads only through `core/ads` |
| `PropertiesService` | secrets and settings → `.env`, checked at start (`core/config/env.ts`); stored values → `job_cursor` (`core/gas/properties.ts`), and later `listing_changes`, `ai_calls`, `ai_saved` |
| `CacheService` | `core/gas/script-cache.ts`: in memory in the Node process, with expiry (default 600 s, at most 6 h) and Apps Script's size limits (one droplet, so one copy is enough). The cache sheets (`cacheRead_` / `cacheWrite_` / `cacheTrim_`, `adsPut_`, `lmPut_`) → `cache_doc` (`core/gas/cache-doc.ts`) |
| `LockService` | a lease in `job_cursor` (`core/gas/lock.ts`: row `lease:<name>`, `lease_until`; taken in one conditional update, so it holds across processes) |
| `MailApp` | `core/gas/mail.ts`, behind `MAIL_OUT`: off = written to the log only (subject + count). On = SMTP (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) through `nodemailer` (`core/gas/smtp.ts`, 24 Dec). The mails about jobs have a sender of their own (`services.jobMail`), on when `JOB_MAILS` or `MAIL_OUT` is 1 |
| `DriveApp` | `core/gas/drive.ts`: Supabase Storage, public bucket `listing-images` (`STORAGE_BUCKET`; the test server: `listing-images-test`, migration 0007) |
| `SpreadsheetApp` | Supabase tables (table 3d). The only sheet that may need to stay is the published live sheet (table 8) |
| `Utilities` | `core/gas/utilities.ts`: `formatDate` with Java's patterns and explicit zones (the same strings, tested against the patterns the code uses); `sleep` → `await` a timer; `computeDigest` / `base64*` → `node:crypto` / `Buffer`; `ungzip` → `node:zlib`; `newBlob` → `Buffer` |
| `Session` | `core/gas/session.ts`: `getScriptTimeZone()` → setting `SCRIPT_TZ` (Asia/Kolkata); `getEffectiveUser().getEmail()` → setting `MAIL_FROM` (job alerts go to `ALERT_TO`) |
| `ScriptApp` triggers | the job runner (`core/jobs/runner.ts`, a lease per job) on a scheduler inside the backend (`core/jobs/scheduler.ts`: Apps Script's trigger kinds, times in `SCRIPT_TZ`, only when `TIMERS` = 1), every run logged in `sellora.job_runs`; one-off `after()` triggers → "run this job now"; `getOAuthToken()` (FixStatus's Firestore read) → a Google service account, only if that mail is ever turned on |
| `Logger` / `console` | the backend logger (`core/lib/logger.ts`) + `job_runs` |

---

## 6. Amazon writes — must stay OFF on local and test

**Count: 4 routes. No timer changes anything on Amazon** (every timer only reads or asks for reports), and nothing
changes Ads campaigns today (Search Terms downloads a bulk file in the browser).

All four go through **one switch, `AMAZON_WRITES`**, checked in one place (`core/amazon/writes.ts`, before every SP-API and Ads request — **deny by default**: any
method but GET is refused when it is not `1`, except the POSTs that only read and Amazon's `mode=VALIDATION_PREVIEW`
check, named on the read-only list since batch 10: that exact listing path and exactly one `mode`, written exactly so).
The feed upload (a PUT to the address Amazon hands out, not SP-API) has its own guard, `guardAmazonUpload`. Nothing is
sent, not even the login; the refusal is logged. **Default 0. Set to 1 only on live, on the day we go live.** With the
switch off, a route still runs Amazon's own check (`mode=VALIDATION_PREVIEW`, which changes nothing) and answers clearly
"Amazon writes are off on this server (AMAZON_WRITES is not 1): … was not sent."

**Built 8 Dec 2026 (batch 10, SHADOW, `listing/writes.ts`). Go-live rule:** switch these routes only on live, with
`AMAZON_WRITES=1`, after ONE agreed test SKU has gone through each route once and been checked on Amazon — the steps are
in docs/ownership.md, "Batch 10 — the go-live rule".

| Route | What it changes on Amazon | Amazon's check first | The real call |
|---|---|---|---|
| `POST limg:patch` | a listing's pictures (PATCH image attributes) | ListingImages.gs:340 | ListingImages.gs:351 |
| `POST lfix:patch` | a listing's attributes (title, bullets, keywords, any allowed attribute) | ListingFix.gs:126 | ListingFix.gs:136 |
| `POST lcreate:put` | creates a new SKU / listing (PUT) | ListingCreate.gs:48 | ListingCreate.gs:58 |
| `POST lfeed:send` | many listings at once (JSON_LISTINGS_FEED, PATCH or UPDATE per SKU) | ListingFeed.gs:171 (per row) | ListingFeed.gs:218–220 (upload + create feed) |

**Other outward effects to keep off or redirected on local / test** (not Amazon, same idea): mails (`notify:approval`,
`jobAlert_`, `fixStatusDaily`) → `MAIL_OUT`; Claude spend (`ai:ask`, `ai:plan`, `ai:sales_insight`,
`ai:variation_insight` (NEW), `aiLearnStyleTick`) → its own monthly limit per environment; public image uploads (`limg:upload`) → a test bucket
(`STORAGE_BUCKET=listing-images-test` on the test server, migration 0007).
ERP-only Amazon / Shopify writes (`mcf:create`, `shopify:fulfil`) are not ported.

---

## 7. Order — the batches to convert

Core first, then module by module; reads before writes; timers after their module's routes. Size is the rough amount
of Apps Script to port: **S** under 300 lines, **M** 300–1,000, **L** 1,000–2,500, **XL** over 2,500.
**Count: 15 batches.**

| # | Batch | What is in it | Size | Owner |
|---|---|---|---|---|
| 0 | Server | droplet, secrets store, Supabase migrations for table 3d, scheduler, Storage bucket, mail account, monitoring, backups. Starts on day one, in parallel. **Built 9 Dec (`infra/server/`): no new droplet and no Caddy.** Sellora runs on the shared Ridhi droplet in `/opt/sellora`, the Flowmerce/Creator Setu way, behind the shared front door (nginx, its own subdomain; the page at `/`, the backend at `/backend/`). **The front door lets a request body of 16 MB through** (`limg:upload`, batch 10: a 10 MB picture is ≈ 13.4 MB of base64; the backend's own limit is 16 MB). The three switches are forced to 0 there. **The ERP's database keys are never used** (forced empty); ERP reads will go through `ERP_SYNC_URL` + `ERP_SYNC_TOKEN`. Setup guide and who does what: `infra/server/README.md` | M | Vansh |
| 1 | Core (**built 7 Dec**, Step B) | the door (keys, `writerOf_`, answers) and SP-API gateway with the `AMAZON_WRITES` switch (Vansh); Ads login, job runner + `job_cursor` + locks, Supabase client, settings (Vishesh); `cache_doc` + routes `cache`, `ping`, `cacheState`; the **cache mirror** job (copies Apps Script's `?cache=` into `cache_doc` every 15 min — no Amazon calls) | M | Vansh + Vishesh |
| 2 | Orders + catalog data (**built 7 Dec**: hourly copy from the ERP, read-only; `bookOpen_` in `core/data/books.ts`; migration 0006; `sales30` parity on again. **10 Dec: the copy reads through the ERP team's endpoint ERP_SYNC** (`core/erp/sync-docs.ts`, GET only, `ERP_SYNC_URL` + `ERP_SYNC_TOKEN`) and also copies the stock (table `erp_stock`, migration 0010); built against the spec with a stand-in, because the endpoint is not up yet. Sellora holds no login to the ERP's database. The first real copy runs on the droplet once the endpoint is up: `docs/runbook.md`, "The ERP copy") | tables `orders`, `catalog`; first copy from the ERP's data; a `bookOpen_`-shaped reader so the ported readers need no change | M | Vansh |
| 3 | Research reads (**SHADOW 7 Dec**: all four; always Ridhi's keys, as Apps Script; `dd` parity only with `PARITY_DD=1`) | `asin`, `children`, `research`, `dd` | M | Vansh |
| 4 | Inventory reads (**SHADOW 8 Dec**: both; `GET_FBA_INVENTORY_PLANNING_DATA` on the read-only list; parent ASIN from the CatalogStore) | `age:create`, `age:poll` | S | Vishesh |
| 5 | Sales reads (**SHADOW 8 Dec**: 9 routes — `live:yoy` switches only after batch 11; `ba:check` **retire**) | `daily:recent`, `live:yoy`, `live:range`, `live:hist`, `live:months`, `ba:check`, `ba:create`, `ba:poll`, `sales:cat`, `sales:chunk` (10) | M | Vansh |
| 6 | Ads reads (**SHADOW 8 Dec**: 13 routes; `agNow:ask/get`, `adState:build` **retire**; the Ads reads named on the read-only list: `ADS_KNOWN_READS`, `ADS_REPORT_TYPES_READ`; `GET_SALES_AND_TRAFFIC_REPORT` in `SP_REPORT_TYPES_READ`) | `ads:profiles`, `ads:ppcCreate/Range/Status/Fetch`, `daily:sales`, `imgs`, `parents`, `weekly:sales`, `weekly:keys`, `traffic:create/status/fetch`, `agNow:ask/get`, `adState:build` (16) | L | Vishesh |
| 7 | Listing reads (**7a SHADOW 7 Dec**: `lfix:get/schema/history/content/cat/comp`, `limg:get/history/page`, `lfeed:status/log`; **7b SHADOW 7 Dec**: `lh:create/poll/content/aplusasin/aplusdoc/bsr`, `notify:approval`; `lh:aplus` **retire**; **7c SHADOW 7 Dec**: `listing:review` (+ POST form), `ai:ask`, `listing:sqpAsk/periods/sqpGet`, `listing:basketAsk/Get/All`, `sales30`, `sales30:chunk`; `listing:audit/keywords` **retire** — batch 7 done) | `limg:get/history/page`, `lfix:get/schema/history/content/cat/comp`, `lfeed:status/log`, `listing:audit/keywords/review` (+ POST form), `ai:ask`, `listing:sqpAsk/periods/sqpGet`, `listing:basketAsk/Get/All`, `sales30`, `sales30:chunk`, `lh:create/poll/content/aplusasin/aplusdoc/bsr/aplus`, `notify:approval` (32) | XL | Vansh |
| 8 | Ads writes (ours) (**SHADOW 8 Dec**: it only writes a plan, no Amazon call; the shared AI engine; `AI_PLAN_DAY` in `job_cursor`; new setting `AI_MODEL_PLAN`) | `POST ai:plan` (Claude spend, `ai_calls`) | S | Vishesh |
| 9 | Sales writes (ours) (**SHADOW 8 Dec**: all three; `lads:*` switch only together with `liveSnapshotJob`; `SAI_KEEP` → `ai_saved`, no migration) | `POST lads:put`, `POST lads:drop`, `POST ai:sales_insight` | S | Vansh |
| 10 | Listing writes (Amazon) (**SHADOW 8 Dec**: all five; HELD from parity; go-live rule in docs/ownership.md; migration 0007 = the test picture bucket; request bodies up to 16 MB) | `POST limg:patch`, `POST lfix:patch`, `POST lcreate:put`, `POST lfeed:send`, `POST limg:upload` — behind `AMAZON_WRITES`, tested with test data, never with parity | M | Vansh |
| 11 | Sales timers (moved to Vishesh 9 Dec. **11a SHADOW 9 Dec**: the nightly's `daily` + `shop` steps (`nightly.ts`); the nightly stays WAITING on the hold `NIGHTLY_ERP_BUILDS_SHOPSKU` until the ERP builds `shopSku`; `--side batch-11a`. `returnsTick` **skip** (NOT DEPLOYED). 11b: `liveSnapshotJob`, held by `LIVE_PAGE_READS_SELLORA` until the page reads Sellora; `live:yoy` and `lads:*` switch with it. **11b-1 (10 Dec)**: the job's shell (`modules/sales/timers/job.ts`: the parts in Apps Script's order, lease `job:live` 7 min, `sellora adsjobs live`) and the `live_snapshot` store. **11b-2 (10 Dec)**: the ad parts `liveAdsTick_` (`LIVE_ADS_<b>`) and `liveAdsBackTick_` (`LIVE_ADSB_<b>`, `adsDay`) in `timers/ads.ts`; a side run starts from Apps Script's own `LIVE_ADS_*` / `LIVE_ADSB_*`, pasted with `state:copy … --side`, and is refused without them unless `--force`. **11b-3 (10 Dec)**: the snapshot's parts in `timers/snapshot.ts`: Vansh's `liveYoy_` / `liveRange_` / `liveHist_` called as they are, `liveShopCpcTick_` (`shopCPC`), `liveRecentTick_` (`recent`); every run now writes the snapshot (side: `side_liveSnapshot`). **11b-4 (10 Dec)**: `liveMonthsTick_` (`monthWip`, `monthAsin`, from `sellora.orders`) and the months copy `liveMonthsPublish_` (row `months`, `LIVE_MONTHS_STAMP`) in `timers/months.ts`; MSI `liveAmzTick_` (`amzPage`, `amzWip`) in `timers/amz.ts`, its traffic download in `modules/ads/timers/report-doc.ts`; `amzPage.inv` from Sellora's copy of the ERP's stock since **11b-6 (11 Dec)** (`sellora.erp_stock`, decision B done); every part is built. **11b-5 (10 Dec), 11b SHADOW**: side runs only in Apps Script's quiet gap (`?cache=recent` written 4–8 minutes ago, before every run), `sellora adsjobs live --reset --until-done`; `--side batch-11`; switch day in docs/runbook.md: with the page, `live:*` and `lads:*`, after the freeze. **12-0 (10 Dec)**: the gap also needs Apps Script's `amzWip` and `monthWip` unchanged for 2 minutes) | `liveSnapshotJob`; the nightly's `daily` and `shop` phases (written as functions the runner calls); `returnsTick` only if it is to be turned on | L | Vishesh |
| 12 | Listing timers (moved to Vishesh 9 Dec; `fixStatusDaily` **skip**: NOT DEPLOYED. Split agreed 10 Dec: Vishesh 12-0 (the live job's quiet-gap fix) and 12a-1…5 `lmTick`; Vansh 12b `apmTick`, 12c `kwsTick` + `kwsKick` + `kwscout:*`, 12d `aiLearnStyleTick`. **12-0 done (10 Dec)**; 12a-1 (10 Dec): `lmTick`'s shell, held; 12a-2: its reports and SKU list; 12a-3: Listings Items and Catalog; 12a-4: writing the caches; **12a-5 (11 Dec), `lmTick` SHADOW**: the light pass and the daily A+ read (`searchContentDocuments` on the read-only list), the side-run gate (Apps Script's latest due full pass finished), `--side batch-12a`, switch day in docs/runbook.md: with or after `apmTick` and `aiLearnStyleTick`. **12b SHADOW (10 Dec):** `apmTick` = job `apm`, `--side batch-12b`; **12c-1 SHADOW (11 Dec):** `kwsTick` = job `kws`, `--side batch-12c`; **12c-2 SHADOW (11 Dec):** `kwscout:run` / `kwscout:status`, `kwsKick` = `services.kick`; **12d SHADOW (11 Dec):** `aiLearnStyleTick` = job `style`, `learn_style` starts it here once live, no parity (it costs money)) | `lmTick`, `apmTick`, `kwsTick` + `kwsKick` with routes `kwscout:run/status`, `aiLearnStyleTick`; `fixStatusDaily` only if wanted | XL | Vishesh (12-0, 12a); Vansh (12b, 12c, 12d) |
| 13 | Ads timers (**13a SHADOW 8 Dec**: the nightly's runner + `weekly`, `adsAsk`, `adsGet`, `sess`, and `adStateAll_`; the same 10-minute ticks, state in `job_cursor`, scratch in `job_scratch`, the runner's lease for the script lock; LIVE only when every cache it writes is in `MIRROR_SKIP` and the ERP builds `shopSku` itself (11a's hold) — until then side runs by hand, `npm run adsjobs` (`side_` names; only after Apps Script's own pass that day, one at a time) and `tools/parity.ts --side batch-13a`; on the read-only list: the three Sponsored Products list reads, report types `spSearchTerm`, `spTargeting`, `spCampaigns`; core (agreed by Vansh): the scratch store, `jobAlert_`, the live-or-side rule, the side-run gate. **13b SHADOW 8 Dec**: `v2Tick` (`timers/v2.ts`), the same ticks and rules; in a side run it reads the main pass's step from Apps Script's `?cacheState`; live only with the nightly; `--side batch-13b`. **13c SHADOW 8 Dec**: `matchTick` (`timers/match.ts`, owner settled: ads), a pass a day after 14:00; its side run starts once Apps Script's pass has gone quiet and never as a first fill; it can move on its own; on the read-only list: report types `sbCampaigns`, `sdCampaigns`; `--side batch-13c`. **13d SHADOW 8 Dec**: `entTick` (`timers/ent.ts`, 07:00 and 19:00, no state) and `decStart` + `decTick` (`timers/dec.ts`, one job `dec` every 10 minutes, a pass a day after 15:00); both can move on their own; on the read-only list: the six newly named Sponsored Products list reads (keywords, targets, the four kinds of negative); `--side batch-13d`) | `nightlyTick` (the runner + `weekly`, `ads`, `sessions` phases), `v2Tick`, `matchTick`, `entTick`, `decStart` + `decTick` | XL | Vishesh |
| 14 | Reimbursement (**built 8 Dec, NEW**: the three caches by three nightly jobs, only with `TIMERS` = 1, + `npm run reimb`; Amazon reads only — `GET_FBA_REIMBURSEMENTS_DATA`, `GET_LEDGER_DETAIL_VIEW_DATA`, FBA inbound v0 shipments + items on the read-only list; never saved with a brand missing; the modules' jobs hook; `inv` not ported) | no routes today: build the missing `reimbPaid`, `reimbLedger`, `reimbInbound` caches; settle the `inv` route (table 8: not needed) | M (new) | Vishesh |

After 14: **retire** what nothing calls (the 9 routes listed under 1a, the `test_*` caches, V2Test.gs, WideTest.gs, the
editor checks), with a yes from whoever has Apps Script access first.

**A timer moves in one go:** stop the cache mirror for its names → turn its Apps Script trigger off (whoever has Apps
Script access, in the live project) → turn it on here, the same day. Never both at once (table 8, risk 1). Here, adding a
timer's names to `MIRROR_SKIP` IS the switch: a job that writes mirrored caches runs only when every one of them is in
`MIRROR_SKIP` (core/jobs/live.ts, batch 13a); the start-up log says LIVE or WAITING and the names missing. Steps per
timer: docs/runbook.md "Ads timers".

**LISTING FROM AMAZON (19 Dec 2026, docs/fill-listing.md):** on the test server `TIMERS=1` and `MIRROR_SKIP` = the six
listing caches (`modules/listing/timers/from-amazon.ts`), so lm, apm and kws already run there (reads only, the same
Amazon keys as Apps Script) while the mirror keeps copying every PPC / ads and sales cache; erpCopy and the trim run too.
The reimbursement jobs now name the cache they write, so they wait until it is in `MIRROR_SKIP`. Sales waits: nightly,
v2, match and live also write PPC caches, so their sales part cannot go live on its own yet (Vishesh splits them).

---

## 8. Risks and questions

| # | Risk / question | Why it matters | What to do |
|---|---|---|---|
| 1 | **Double Amazon calls while both systems run** | Both backends use the **same** SP-API and Ads credentials, so they share rate limits and report quotas. A Node timer running next to its Apps Script twin (`nightlyTick`, `lmTick`, `matchTick`, `decTick`…) doubles every report and every listings read, and Sellora-Backend's `selloraLiveTick` is a third caller already. 429s, slow reports, half-done nightly passes | `TIMERS` = 0 on local and test; the cache mirror feeds Supabase instead of a second timer; move each timer in one go (section 7). For "shadow" checks of a job, run it **once by hand**, not on a schedule |
| 2 | **Amazon writes from local or test** | Test uses the real seller account: a `lfix:patch` from a laptop changes the live listing | `AMAZON_WRITES` = 0 everywhere except live (section 6); a test that needs a write uses one agreed test SKU |
| 3 | **Orders and catalog come from the ERP** | Every sales, weekly, research and nightly reader gets its rows from the ERP's `fabricrush-inventory`, filled by the ERP's `invTick` (InvSync.gs). Sellora has no copy of its own | **Settled 7 Dec (8a):** (a) — copied read-only from the ERP's data; built in batch 2 as an hourly copy of what changed; no extra Amazon calls. Revisit after the switch |
| 4 | **The copy is not the live code; half-finished pieces** | The README says the live `Code.gs` differs from this copy. FixStatus.gs is "NOT DEPLOYED", Returns.gs is "NOT DEPLOYED YET", ShopifyCache.gs is "NOT installed". Nine routes have no caller | `clasp pull` of the live project (whoever has Apps Script access) before each batch; port a not-deployed piece only after whoever has Apps Script access says it is wanted |
| 5 | **The published live sheet** | `public/live.html`, `channels.html` and Sellora-Backend's backfill read the live spreadsheet's **published CSV**. The frontend stays as it is, so if `liveSnapshotJob` moves to Node, nothing writes that CSV any more | **Settled 7 Dec (8a):** Apps Script keeps writing the sheet until the page changes after the freeze; `liveSnapshotJob` moves last |
| 6 | **Time zones** | Schedules are in IST (`NIGHTLY_START_HOUR` 5, `MATCH_START_HOUR` 14, `DEC_START_HOUR` 15, `ENT_HOURS` 7/19, `APM_HOUR` 14, FixStatus 9); Amazon's days are Pacific; in the copy, `Session.getScriptTimeZone` appears 35 times and `Utilities.formatDate` 134 times. A droplet runs in UTC | **Settled 7 Dec (8a):** schedules in Asia/Kolkata (`SCRIPT_TZ`), Amazon days in Pacific, exactly as the code does; never the server's own zone; parity on a day near a DST change |
| 7 | **Shared with the ERP** | `json_` lives in MailPo.gs; Shopify helpers (Shopify.gs, ShopifySkuSales.gs) and `bookOpen_` (FriBooks.gs) are ERP files; the nightly's `shopSku` phase writes ERP caches; (the reimbursement screens were thought to call the ERP's `inv` route: they do not, 8a) | Port only the functions Sellora uses (README table); the `shopSku` phase stays in Apps Script for the ERP; **`inv`: settled 8 Dec (8a) — the reimbursement screens never call it; it stays an ERP route, not ported**. **The nightly cannot move here until the ERP has its own way to build `shopSku` / `shopSkuCPC`** (13a): turning Apps Script's nightly off would stop them (docs/runbook.md "Ads timers") |
| 8 | **Nightly jobs and first passes** | `matchTick`'s first run reads 2 years; `lmTick`'s full pass takes many ticks. Starting fresh on Node means a burst of Amazon calls | Copy the cache **and** its state (`MATCH_STATE`, `LM_STATE`) together on the day the timer moves. `match` (13c): `adsjobs state:copy MATCH_STATE`; a side run by hand that would be a first fill is refused. `dec` (13d) has no first fill (each pass reads two fixed windows): when switching after that day's pass, `adsjobs state:copy DEC_STATE`, or the pass runs again here. `ent` keeps no state |
| 9 | **Claude budget and mails can double** | Each system has its own `AI_MONTH_LIMIT_USD` count, so the two together can spend twice the cap; approval mails and job alerts can go out twice | **Settled 7 Dec (8a):** test has its own small `AI_MONTH_LIMIT_USD`; `MAIL_OUT` = 0 and `TIMERS` = 0 on local and test |
| 10 | **Which Supabase project, and names** | The README plans a new, empty Supabase project for Sellora, but Sellora-Backend already keeps tables in a `sellora` schema (`job_state`, `sales_daily`, `page_data`…) that `live-data.js` reads | **Settled 7 Dec (8a):** Sellora's own **new** project; only the names in 3d (none of Sellora-Backend's) |
| 11 | **Image links** | Amazon fetches the uploaded picture from its link; Drive links must keep working for history | New uploads to a public Storage bucket; leave the Drive folder in place |
| 12 | **Unclear owners** | FriBooks.gs, CreatorProbe.gs (ownership.md "open questions"). AmazonMatch.gs: settled 8 Dec (batch 13c) — ads, Vishesh; sales reads its caches | Settle before batches 2 and 13 |

### 8a. Decisions settled on 7 Dec 2026

| Question | Decision |
|---|---|
| Which Supabase (risk 10) | **Sellora's own new project** — not the ERP's, and not Sellora-Backend's tables. |
| Orders + catalog + stock (risk 3) | **Copied read-only from the ERP's data** — through the ERP team's endpoint ERP_SYNC (10 Dec; GET only, Sellora's own token); **every hour, only what changed** (changed 7 Dec, batch 2, from "nightly"). No extra Amazon calls; Sellora never writes ERP data (`test/erp-readonly.test.ts`); Sellora's own page documents, which lie in the ERP's database, are another matter: the server writes two kinds of them, the weekly store (25 Dec 2026, `core/db/weekly-save.ts`). The source is a setting (`ORDERS_SOURCE`, `CATALOG_SOURCE`, `STOCK_SOURCE`). Revisit after the switch. |
| The published live sheet (risk 5) | **Apps Script keeps writing it** until the page changes after the freeze; `liveSnapshotJob` moves last. |
| Time (risk 6) | Schedules in **Asia/Kolkata** as today; Amazon days in **Pacific**, exactly as the Apps Script code does. |
| Claude and mail (risk 9) | Test has its own small `AI_MONTH_LIMIT_USD`. `MAIL_OUT` = 0 and `TIMERS` = 0 on local and test. |
| Who does the Apps Script steps | Every step this map once gave to a named person is done by **whoever has Apps Script access**. |
| The `inv` route (risk 7) | **Not ported** (8 Dec, batch 14): no Sellora screen calls `?inv=` — only Replenish-App (FabriCrush inventory). The reimbursement screens need no inventory route: they read the `reimb*` caches, and ASIN / title come from `sellora.catalog`. |

### Live vs copy, 7 Dec

The live project's files were to be compared from `C:\Users\User\Desktop\apps-script-live` (a `clasp pull`). **That
folder was not there on 7 Dec**, so nothing was compared or copied, and this map is still read from the copy in
`backend/apps-script/`. Risk 4 stands: before each batch, whoever has Apps Script access pulls the live project into that
folder (never `clasp push`, never `.clasp.json` into this repo), the differing Sellora and shared-with-ERP files are copied
in, and their differences are listed here.
