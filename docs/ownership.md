# Sellora — who owns what

Built from the code by a read-only scan of the ridhi-apps repository on **4 Dec 2026** (branch devA, commit 3bde6360):
Pricing-App/src, Pricing-App/public, Pricing-API/*.gs (Code.gs doGet / doPost for the routes), Sellora-Backend/, the
GitHub workflows. Nothing was changed to make it. **Re-check the code before moving a row** — Pricing-App and Pricing-API
keep changing until Step 4 of [migration-plan.md](migration-plan.md).

**Status** — one per row:

| Status | Means |
|---|---|
| **AS** | still served / done by Apps Script or today's code (Pricing-App, Pricing-API, Sellora-Backend) |
| **SHADOW** | built in the new backend and compared with `tools/parity.ts`; the pages still use Apps Script |
| **NEW** | only in the new stack (or written by nobody yet) |
| **retire** | to be deleted, not moved |

**Owners** — Vansh: core (auth, access, rights, nav, settings, dashboard) + listing + sales + research + Sellora-Backend;
shared backend router, auth and SP-API gateway. Vishesh: ads + reimbursement + inventory + platform / infra; shared backend
Ads login, job runner, Supabase and settings. Nightly.gs is split by part (table 4b). "ERP (not Sellora)" = serves the
Replenish / FabriCrush apps; it stays in Pricing-API and is not part of this move.

`node tools/check-ownership.js` (in sellora-ci) fails when any row here has no Owner or an unknown Status.

**Tables:** 1 Frontend file groups · 2 Public pages · 3 Backend routes · 4 Pricing-API .gs files (4b Nightly.gs parts) ·
5 Sellora-Backend files · 6 Firestore collections and docs · 7 Browser stores · 8 Uploads · 9 Timers and schedules ·
10 Sheets cache tabs · 11 Platform items · 12 New backend core

## Scan notes (what the scan found)

- Counts (data rows): 1 Frontend file groups **22** (7 groups + 13 core files + index.html + styles.css; 126 .js files in all on 16 Dec 2026) · 2 Public pages **16** · 3 Backend routes **100** · 4 Pricing-API .gs files **53** (52 .gs + appsscript.json), plus Nightly.gs parts **12** · 5 Sellora-Backend files **27** · 6 Firestore / RTDB **49** rows · 7 Browser stores **49** rows (72 keys and databases) · 8 Uploads **14** · 9 Timers and schedules **38** · 10 Sheets cache tabs **39** rows (58 tab names or families) · 11 Platform **16** · 12 New backend core **8**.
- Routes Sellora's pages never send, found by searching the whole repository: `ping`, `cacheState`, `ba:check`, `agNow:ask`, `agNow:get`, `adState:build`, `listing:audit`, `listing:keywords`, `lh:aplus`, `shopSkuBuild`, `shopify:daily` have no caller anywhere (they may be run by hand or from the Apps Script editor — confirm before retiring); `ads:profiles` and `weekly:keys` are used only by R-one's `Backend/` port.
- **Firestore is not what the live page talks to.** `shared/erp-data/mode.json` is `{ "data": "supabase" }`, and `.github/workflows/sellora-hosting.yml:56-64` runs `shared/erp-data/build.js sellora` on every deploy. That step rewrites every getDoc / getDocs / onSnapshot / setDoc / addDoc / deleteDoc / updateDoc in the **deployed copy** so it goes to ERP data (Supabase). Only `config/*` (the API keys) stays in Firebase (`build.js:8,42,76,101`). Firebase is kept as a backup: the server copies saves back. The paths in table 5 are the logical documents. Status stays **AS** because today's code serves them.
- Sellora's Live vs Last Year screen and `public/live.html` read **Supabase `sellora.page_data`**, filled by R-one's backend since 9 Dec 2026 (section 5; sales every 5 min, ads every 30), through `public/live-data.js`, which `src/index.html:22` loads. It is not Firestore and not a ?cache= tab, so it is listed only here.
- Cache names the frontend reads that **no .gs file writes**: `stD14`, `stD60`, `tgtD14`, `tgtD60`, `plcD14`, `plcD60` (`ads/search-terms.js:154`, `listing/kw-win.js:391`) and `reimbPaid`, `reimbLedger`, `reimbInbound` (`reimb/reimb-data.js:42`). The code says the backend has not written them yet, so they are marked **NEW**. **Batch 14 (8 Dec 2026):** the three `reimb*` caches are now built by the reimbursement module's jobs (`backend/src/modules/reimbursement`), still NEW (nothing to compare with). **22 Dec 2026:** the stD*/tgtD*/plcD* six are now built by the ads job `windows` (`backend/src/modules/ads/timers/windows.ts`), still NEW; they are not in `ADS_TABS`, so they live in the main cache store, and answer "nothing cached" until the job's first pass. **23 Dec 2026:** `adBudgets` (ads/budgets.js), written by the ads job `budgets` in the same way: NEW, main cache store. **24 Dec 2026:** `adTodayList`, `adReadyWords`, written by the ads job `today` in the same way; read by `ads/night-list.js`, one file more in table 1's ads group (Vishesh's, NEW).
- `lmAiStyle` / `lmAiStyleWork` (ListingAI.gs) are written to the LM cache sheet. The `?cache=` regex in `Code.gs:224` (`^lm(Meta$|Listings_|Catalog_|Aplus_)`) does **not** route them there, so they are backend-only.
- Things the code itself marks as not running: FixStatus.gs "NOT DEPLOYED", Returns.gs "NOT DEPLOYED YET", ShopifyCache.gs "NOT installed". Their Status is still AS, with a note.
- No GitHub workflow has a schedule that touches Sellora. `sellora-hosting.yml` and `sellora-backend.yml` run on push only. The only cron is `replenish-hosting.yml`, which is ERP.
- The core files `rights-mirror.js`, `admin-access.js` and `access-design.js` are treated as "rights / access", so they go to Vansh. `stock-doc.js` writes `stock/{brand}` for the Replenish app.
- Could not settle with certainty (marked "unclear" in Notes): FriBooks.gs (an inventory adapter used by sales and research readers); CreatorProbe.gs (an Ads-key probe, maybe for Content Creators); the `soImpFile` Shopify-import markup in `src/index.html` with no handler in src/app; `prime-ads.json`, which nothing references now. **Settled 8 Dec (batch 13c):** AmazonMatch.gs (and its timer and caches) is ads, owner Vishesh; sales reads its caches (sales-check.js, sales-charts.js).
- **23 Dec 2026, the ads group (table 1):** three files more, all Vishesh's and NEW: `builder-goals`, `launched-calc` and `launched` (Advertising › Campaign builder: the other goals, the team's drafts and what became of a launch). 43 files in all.
- **23 Dec 2026, the ads group (table 1):** one file more, Vishesh's and NEW: `builder-links` (Advertising › Campaign builder opened from Search Term Analysis, Product Performance and Inventory Guard). 44 files in all.
- **31 Dec 2026, the ads group (table 1):** two files more, Vishesh's and NEW: `full` and `full-calc` (Advertising › Campaign builder, the Full way: a campaign set by hand). 46 files in all.
- No secret values, spreadsheet IDs, project IDs or keys are written here. Only Script Property **names** appear.


## 1. Frontend file groups (Pricing-App/src)

| Item | What it is (≤12 words) | Where | Owner | Status | Files | Notes |
|---|---|---|---|---|---|---|
| core (group) | Sign-in, rights, nav, settings, dashboard, theme, shared helpers | Pricing-App/src/app/core/ | Vansh | AS | 13: access-design, access, admin-access, auth, backend, dashboard, nav, rights-mirror, settings, setup, stock-doc, theme, version-check | one row per file below |
| core/setup.js | Firebase SDK imports, config, `app` + `auth` | core/setup.js | Vansh | AS | 1 | first file in ORDER |
| core/rights-mirror.js | Firestore handle `db`, $/money/pct, rights mirror to RTDB pt_perms | core/rights-mirror.js | Vansh | AS | 1 | writes RTDB pt_perms (table 5) |
| core/auth.js | Sign-in/out, email confirm, reads config/api | core/auth.js | Vansh | AS | 1 | 24 Dec 2026: also "Show", "Keep me signed in" and "Forgot password?" of the new sign-in screen; core/fx.js (the old screen's drifting dots) is gone |
| core/access.js | Who is signed in, which tabs/brands they see | core/access.js | Vansh | AS | 1 | reads perms/{email} |
| core/admin-access.js | Settings → Access: grant/revoke rights | core/admin-access.js | Vansh | AS | 1 | |
| core/access-design.js | "Access by role" page (roles, config/accessRoles) | core/access-design.js | Vansh | AS | 1 | |
| core/nav.js | Tab list, sidebar menu, switching screens | core/nav.js | Vansh | AS | 1 | |
| core/theme.js | Light/dark switch (localStorage selloraTheme) | core/theme.js | Vansh | AS | 1 | |
| core/settings.js | Settings screen, saving the Access form | core/settings.js | Vansh | AS | 1 | |
| core/backend.js | Message line plus one Amazon lookup via backend | core/backend.js | Vansh | AS | 1 | |
| core/stock-doc.js | Saves Amazon stock figures to stock/{brand} for Replenish | core/stock-doc.js | Vansh | AS | 1 | |
| core/dashboard.js | First screen: business in five seconds | core/dashboard.js | Vansh | AS | 1 | |
| core/version-check.js | "New version ready" bar, checks every 3 min | core/version-check.js | Vansh | AS | 1 | |
| listing (group) | Listing Health, rules, workspace, fixes, images, create listing | Pricing-App/src/app/listing/ | Vansh | AS | 48: aplus-audit, bought-together, bsr-audit, bsr-decide, category-check, create-listing, create-new, create-wizard, debug-90244, debug-round, debug-title-fix, family-check, family-format, fix-all, fix-status, flat-file, image-manager, image-quality, ip-guard, kw-fix, kw-win, launch, listing-ai, listing-audit, listing-bf, listing-content, listing-copy, listing-errors, listing-feed, listing-health-data, listing-health, listing-history, listing-kid, listing-match, listing-optimiser, listing-priority, listing-rules-tab, listing-rules, listing-saved, listing-send-check, listing-sync, listing-workspace, new-listings, parent-check, picture-check, season-planner, stock-import, title-fix | 3 debug-* files are console helpers |
| sales (group) | Sales dashboard, alerts, forecast, tasks, returns, analysis, live YoY, Variation Insights | Pricing-App/src/app/sales/ | Vansh | AS | 26: brand-analytics, forecast, hov, hov-calc, live-yoy, parent-listing-review, plr-calc, plr-chlog, plr-insights, plr-wbw, plr-wbw-calc, profit-margin, returns, sales-alerts, sale-events, sales-analysis-insights, sales-analysis, sales-charts, sales-check, sales-dashboard, sales-insight, tasks, variation-calc, variation-data, variation-insights, variation-motion | brand-analytics.js holds `baCall`, the GET every screen uses; sales-dashboard.js opens the TikTok Toolkit / Carousel iframes; variation-calc/-data/-insights/-motion are NEW here (16 Dec 2026, Sales → Variation Insights: reads only, no Pricing-App original; -motion is its Story-view motion, made from sales-charts.js's helpers); plr-calc is NEW here (21 Dec 2026, the redesigned Parent Performance's period maths on Variation Insights' model); plr-wbw-calc, plr-wbw, plr-chlog and sale-events are NEW here (21 Dec 2026, Parent Performance's Week by week view, Account summary, deal badges and change log: the rest of the manager's "Ridhi Dashboard" sheet); hov-calc and hov are NEW here (2 Jan 2027, Vishesh: Dashboard › Overview, every parent's month and new launches against old; reads only, one backend answer `hov:months`) |
| research (group) | Costing maths, fee tables, keywords, ASIN lookup, product research | Pricing-App/src/app/research/ | Vansh | AS | 6: by-amazon-link, costing-maths, fee-tables, keywords, new-product, product-research | |
| ads (group) | PPC screens: numbers, search terms, placement, daypart, deals | Pricing-App/src/app/ads/ | Vishesh | AS | 46: account-trends, ad-ids, amz-changes, amz-changes-calc, ads-cal, ads-cards, ads-charts, ads-dates, ads-health, ads-leave, ads-loading, ads-marks, ads-numbers, budgets, budgets-calc, builder, builder-calc, builder-links, camp-kinds, campaigns, campaigns-calc, campaigns-edit, campaigns-panel, campaigns-parents, cards-calc, completed-deals, daypart, daypart-cal, daypart-demo, deal-calendar, full, full-calc, hda, inv-guard, launch-file, ngram, placement, placement-decide, planner, ppc-history, ppc-new, ppc-organic, product-why, results, results-calc, search-terms, side-by-side, small-terms, today, today-calc | campaigns-calc/campaigns are NEW here (17 Dec 2026, Advertising › Campaigns: a read-only drill-down over Search Term Analysis's data and the `adPortfolios` cache; no Pricing-App original); ads-loading is NEW here too (22 Dec 2026: the one loading screen of the Advertising pages); ads-code is NEW here (24 Dec 2026: fetches the files of `src/app/LATER` when the first Advertising page opens, `frontend/README.md` "The files that come later"), and ads-leave (22 Dec 2026: an Advertising page is emptied when it is left), ads-dates (22 Dec 2026: every date range and the data dot's days), and today-calc/today/ads-marks (23 Dec 2026: Advertising › Today, and Snooze and Dismiss on it, Search Term Analysis and Inventory Guard); cards-calc, ads-cards, ads-cal, small-terms, results-calc and results are NEW here (23 Dec 2026, the plan's PR 9: Sales by day, Do first and Ad types on the Overview, the sales calendar for picking dates, small search terms by word, results of changes); amz-changes-calc and amz-changes are NEW here (26 Dec 2026: what was changed at Amazon, on PPC History); ad-ids is NEW here (26 Dec 2026: Amazon's Ad IDs, for one product ad in the bulk file); launch-file, builder-calc and builder are NEW here (23 Dec 2026, Advertising › Campaign builder: new exact campaigns for words that already sell, through the review list and the bulk file); campaigns-edit is NEW here (30 Dec 2026, Advertising › Campaigns: a campaign switched on or paused by its switch or by ticks, through the review list and the bulk file; Apply to Amazon locked), with campaigns-panel and camp-kinds (daily budget, bidding, placements, ad group and target bids and states, and the kinds of change they need) |
| reimb (group) | Reimbursement: data, overview, claims, shipments, sample | Pricing-App/src/app/reimb/ | Vishesh | AS | 6: reimb-claim, reimb-core, reimb-data, reimb-overview, reimb-sample, reimb-ship | |
| inventory (group) | FBA inventory age screen | Pricing-App/src/app/inventory/ | Vishesh | AS | 1: inventory-age | |
| src/index.html | Page shell: markup of every screen, script tags | Pricing-App/src/index.html (3,241 lines) | Vansh | AS | 1 | shell is core; each screen's markup goes with its module; holds the orphan `soImp*` Shopify-import dialog (table 7) |
| src/styles.css | One stylesheet for the whole app | Pricing-App/src/styles.css (7,893 lines) | Vansh | AS | 1 | core theme; module sections inside |

## 2. Public pages (Pricing-App/public)

| Item | What it is (≤12 words) | Where | Owner | Status | Module / Notes |
|---|---|---|---|---|---|
| apps.html | "Ridhi Apps" launcher: links ERP, Sellora, Creator, Flowmerce | Pricing-App/public/apps.html | Vishesh | AS | platform (cross-app hub); added 024fae8f |
| bfcm.html | BFCM Sale Tracker: pace strip, day/hour charts | Pricing-App/public/bfcm.html | Vansh | AS | sales; reads a published Google Sheet CSV (bfcm.html:282); byte-identical to prime.html |
| carousel.html | Carousel Builder (social video/photo slides), iframe tab | Pricing-App/public/carousel.html | Vansh | AS | sales: opened by `ensureCarousel` in sales/sales-dashboard.js:473; nav group "Inventory & social" |
| channels.html | Sales by Channel standalone page (Amazon vs Shopify) | Pricing-App/public/channels.html | Vansh | AS | sales; reads the live snapshot's published CSV (channels.html:158) written by SalesLive.gs liveSnapshotJob |
| guide/ (index.html, Sellora-Guide.pdf) | Sellora user guide, HTML and PDF | Pricing-App/public/guide/ | Vansh | AS | core (help) |
| index.html (generated) | The built single-file Sellora page | Pricing-App/public/index.html | Vishesh | AS | build output of src/ (Replenish-App/tests/assemble.js; firebase.json predeploy check); edit src/, not this |
| live-data.js | Turns Supabase sellora.page_data into live-page shapes | Pricing-App/public/live-data.js | Vansh | AS | sales; loaded by live.html and Sellora (src/index.html:22); reads Sellora-Backend's Supabase data |
| live.html | Live vs Last Year standalone page, no sign-in | Pricing-App/public/live.html | Vansh | AS | sales; Supabase via live-data.js, plus the published CSV fallback (live.html:330) |
| logo.png, logo-touch.png | The Sellora S: the browser tab's icon (see-through) and the phone home screen's (on white) | frontend/public/ (logo.png was Pricing-App's, changed 23 Dec 2026) | Vansh | AS | core asset; src/index.html |
| monthly-report.js | live.html month-by-month report card plus Excel download | Pricing-App/public/monthly-report.js | Vansh | AS | sales (live.html only) |
| msi.js | live.html MSI tab: traffic, inventory, age, SQP, basket | Pricing-App/public/msi.js | Vansh | AS | sales; data from SalesLive.gs liveAmzTick_ (amzPage) |
| prime-ads.json | One day's SP/CPC ad totals JSON (Prime Day) | Pricing-App/public/prime-ads.json | Vansh | AS | sales; **unclear**: nothing in public/ or src/ references it now (added 4684483f for prime.html); possible retire |
| prime.html | Same BFCM Sale Tracker page (old Prime Day name) | Pricing-App/public/prime.html | Vansh | AS | sales; identical to bfcm.html (cmp) |
| products.js | "By product" report, shared by live.html and Sellora | Pricing-App/public/products.js | Vansh | AS | sales; upload controls only in Sellora (products.js:12,261) |
| roadmap.html | R-one Backend Roadmap standalone page | Pricing-App/public/roadmap.html | Vishesh | AS | platform/infra |
| toolkit.html | TikTok / Seller Toolkit: title optimizer, captions, specs | Pricing-App/public/toolkit.html | Vansh | AS | sales: opened by `ensureTiktok` in sales/sales-dashboard.js:468 |

## 3. Backend routes

Every route in Pricing-API/Code.gs, in the order doGet / doPost test them, named as `backend/src/core/router/route-key.ts`
names them (`x:v` = `?x=v`, `x` = `?x` with any value, `POST x:v` = a POST body with `x: 'v'`). "Sellora files" = the
files under Pricing-App/src/app that send it. Routes Sellora never sends are listed too, with who does.
Per module: core 3 · listing 39 · sales 13 · research 4 · ads 17 · inventory 2 · reimbursement 0 (its screens read the
`reimb*` cache tabs, table 10, built by its jobs since batch 14) · not Sellora 22.

| Route | Method | Pricing-API function | .gs file | Sellora files that call it | Module | Owner | Status | Notes |
|---|---|---|---|---|---|---|---|---|
| `ping` | GET | getToken_ | SpApi.gs | — | core | Vansh | AS | no caller in Sellora; no caller found in the repo — confirm, then retire |
| `cache` | GET | cacheRead_ · adsCacheRead_ (ADS_TABS) · lmCacheRead_ (lm*) | Nightly.gs · AdsEntities.gs · ListingMatch.gs | many — see the cache tabs table | core | Vansh | AS | one row per tab, with its owner, in "Sheets cache tabs" |
| `cacheState` | GET | nState_ | Nightly.gs | — | core (jobs) | Vishesh | AS | no caller in Sellora; no caller found in the repo — confirm, then retire |
| `kwscout:run` | GET | kwsAsk_ | KeywordScout.gs | listing/kw-win.js | listing | Vansh | SHADOW | batch 12c-2 (11 Dec): `listing/timers/kws.ts`; the run 1 s later = `services.kick` (TIMERS=1 and kws live only). Parity: HELD (it starts a real scan) |
| `kwscout:status` | GET | kwsStatus_ | KeywordScout.gs | listing/kw-win.js | listing | Vansh | SHADOW | batch 12c-2 (11 Dec): `listing/timers/kws.ts`. Parity: the same only after `state:copy KWS_STATE` |
| `limg:get` | GET | limgGet_ | ListingImages.gs | listing/image-manager.js, listing/listing-bf.js, listing/listing-history.js, listing/listing-match.js, listing/listing-rules.js, listing/listing-send-check.js, listing/listing-sync.js, listing/listing-workspace.js | listing | Vansh | NEW |  |
| `lfix:get` | GET | lfixGet_ | ListingFix.gs | listing/aplus-audit.js, listing/create-listing.js, listing/debug-90244.js, listing/family-check.js, listing/family-format.js, listing/fix-all.js, listing/image-manager.js, listing/kw-fix.js, listing/listing-bf.js, listing/listing-errors.js, listing/listing-history.js, listing/listing-match.js, listing/listing-rules.js, listing/listing-send-check.js, listing/listing-sync.js, listing/listing-workspace.js, listing/season-planner.js, listing/title-fix.js | listing | Vansh | NEW |  |
| `lfix:schema` | GET | lfixSchema_ | ListingFix.gs | listing/create-listing.js, listing/create-new.js, listing/listing-errors.js, listing/listing-workspace.js, listing/season-planner.js | listing | Vansh | NEW |  |
| `lfix:history` | GET | lfixHistory_ | ListingFix.gs | listing/debug-90244.js | listing | Vansh | SHADOW |  |
| `lfix:content` | GET | lfixContent_ | ListingFix.gs | listing/fix-all.js, listing/listing-content.js, listing/listing-sync.js, listing/listing-workspace.js, listing/season-planner.js | listing | Vansh | NEW |  |
| `lfix:cat` | GET | limgSp_ (inline in Code.gs) | Code.gs → ListingImages.gs | listing/create-new.js, listing/family-check.js, listing/listing-match.js | listing | Vansh | NEW |  |
| `lfix:comp` | GET | lcreateComp_ | ListingCreate.gs | listing/create-new.js | listing | Vansh | NEW | parity differs until the live Apps Script has the 9 Dec paste (Parts 1 and 2) ; matched on 12 Dec (batch-7a), switched NEW |
| `lfeed:status` | GET | lfeedStatus_ | ListingFeed.gs | listing/listing-feed.js | listing | Vansh | SHADOW |  |
| `lfeed:log` | GET | lfeedLogRead_ | ListingFeed.gs | listing/listing-feed.js | listing | Vansh | SHADOW |  |
| `limg:history` | GET | limgHistory_ | ListingImages.gs | listing/image-manager.js | listing | Vansh | SHADOW |  |
| `limg:page` | GET | limgPage_ | ListingImages.gs | listing/image-manager.js, listing/listing-match.js | listing | Vansh | SHADOW |  |
| `listing:audit` | GET | listingAudit_ | ListingOptimiser.gs | — | listing | Vansh | retire | nothing calls it (searched the whole repo) — **not ported** in batch 7c (7 Dec 2026); delete it from Apps Script when Code.gs is cleaned up |
| `listing:keywords` | GET | listingKeywords_ | ListingOptimiser.gs | — | listing | Vansh | retire | nothing calls it (searched the whole repo) — **not ported** in batch 7c (7 Dec 2026); delete it from Apps Script when Code.gs is cleaned up |
| `listing:review` | GET | listingReview_ | ListingOptimiser.gs | listing/listing-errors.js, listing/listing-optimiser.js | listing | Vansh | SHADOW | GET form; the optimiser sends the POST form |
| `ai:ask` | GET | aiAsk_ | ListingAI.gs | listing/listing-ai.js | listing | Vansh | SHADOW | learn_style (batch 12d): answers "still runs on the old backend" until the timer `style` is live here, then starts the learning here (never in parity: it costs money); parity only with PARITY_AI=1 (it costs money); parity differs until the live Apps Script has the 9 Dec paste (Parts 1 and 2) |
| `listing:sqpAsk` | GET | baCreate_ | BrandAnalytics.gs | listing/listing-optimiser.js | listing | Vansh | SHADOW |  |
| `listing:periods` | GET | baPeriods_ | BrandAnalytics.gs | listing/bought-together.js, listing/listing-optimiser.js | listing | Vansh | SHADOW |  |
| `listing:sqpGet` | GET | sqpAllCollect_ | ListingOptimiser.gs | listing/listing-optimiser.js | listing | Vansh | SHADOW |  |
| `listing:basketAsk` | GET | basketAsk_ | MarketBasket.gs | listing/bought-together.js, listing/listing-optimiser.js | listing | Vansh | SHADOW |  |
| `listing:basketGet` | GET | basketGet_ | MarketBasket.gs | listing/listing-optimiser.js | listing | Vansh | SHADOW |  |
| `listing:basketAll` | GET | basketAll_ | MarketBasket.gs | listing/bought-together.js | listing | Vansh | SHADOW |  |
| `sales30:chunk` | GET | sales30Chunk_ | Research.gs | listing/launch.js | listing | Vansh | SHADOW | reads through bookOpen_ (batch 2); parity on |
| `sales30` | GET | sales30All_ | Research.gs | listing/launch.js | listing | Vansh | SHADOW | reads through bookOpen_ (batch 2); parity on |
| `lh:create` | GET | lhCreate_ | ListingHealth.gs | listing/listing-health-data.js | listing | Vansh | SHADOW |  |
| `lh:poll` | GET | lhPoll_ | ListingHealth.gs | listing/listing-health-data.js | listing | Vansh | SHADOW |  |
| `lh:content` | GET | lhContent_ | ListingHealth.gs | listing/listing-health-data.js | listing | Vansh | NEW |  |
| `lh:aplusasin` | GET | lhAplusAsins_ | ListingHealth.gs | listing/aplus-audit.js, listing/listing-health-data.js, listing/listing-rules.js, listing/listing-workspace.js | listing | Vansh | NEW |  |
| `lh:aplusdoc` | GET | lmAplusDoc_ | ListingMatch.gs | listing/aplus-audit.js | listing | Vansh | NEW |  |
| `lh:bsr` | GET | lhBsr_ | ListingHealth.gs | listing/bsr-audit.js | listing | Vansh | NEW |  |
| `notify:approval` | GET | notifyApproval_ | Notifications.gs | listing/launch.js | listing | Vansh | SHADOW |  |
| `lh:aplus` | GET | lhAplus_ | ListingHealth.gs | — | listing | Vansh | retire | nothing calls it (searched the whole repo) — **not ported** in Step C2 (7 Dec 2026); delete it from Apps Script when Code.gs is cleaned up |
| `POST limg:patch` | POST | limgPatch_ | ListingImages.gs | listing/image-manager.js, listing/listing-history.js, listing/listing-send-check.js | listing | Vansh | SHADOW | batch 10 (`listing/writes.ts`); behind `AMAZON_WRITES`; **HELD from parity** (changes real listings); switch only by the go-live rule below |
| `POST lfix:patch` | POST | lfixPatch_ | ListingFix.gs | listing/create-listing.js, listing/family-check.js, listing/fix-all.js, listing/kw-fix.js, listing/listing-ai.js, listing/listing-content.js, listing/listing-errors.js, listing/listing-history.js, listing/listing-send-check.js, listing/season-planner.js, listing/title-fix.js | listing | Vansh | SHADOW | batch 10; behind `AMAZON_WRITES`; **HELD from parity**; switch only by the go-live rule below |
| `POST lcreate:put` | POST | lcreatePut_ | ListingCreate.gs | listing/create-listing.js | listing | Vansh | SHADOW | batch 10; behind `AMAZON_WRITES`; **HELD from parity**; switch only by the go-live rule below |
| `POST lfeed:send` | POST | lfeedSend_ | ListingFeed.gs | listing/listing-feed.js | listing | Vansh | SHADOW | batch 10; behind `AMAZON_WRITES` (listing PATCH / PUT, createFeedDocument, the upload, createFeed); **HELD from parity**; switch only by the go-live rule below |
| `POST listing:review` | POST | listingReview_ | ListingOptimiser.gs | listing/listing-errors.js, listing/listing-optimiser.js | listing | Vansh | SHADOW |  |
| `POST limg:upload` | POST | limgUpload_ | ListingImages.gs | listing/image-manager.js | listing | Vansh | SHADOW | batch 10; Supabase Storage (`STORAGE_BUCKET`; test: `listing-images-test`, migration 0007) instead of Drive; nothing reaches Amazon; **HELD from parity**; switches with `limg:patch` |
| `daily:recent` | GET | dailyRecent_ | WeeklyPpc.gs | ads/account-trends.js, sales/sales-dashboard.js | sales | Vansh | SHADOW | batch 5; orders through bookOpen_; Ridhi's Shopify read-only |
| `live:yoy` | GET | liveYoy_ | SalesLive.gs | sales/live-yoy.js | sales | Vansh | SHADOW | batch 5; **SHADOW: switch only after batch 11** (`ads` stays null until liveAdsTick_ moves) |
| `live:range` | GET | liveRange_ | SalesLive.gs | sales/live-yoy.js | sales | Vansh | SHADOW | batch 5 |
| `live:hist` | GET | liveHist_ | SalesLive.gs | sales/live-yoy.js | sales | Vansh | SHADOW | batch 5; reads the mirrored cache tabs |
| `live:months` | GET | liveMonths_ | SalesLive.gs | sales/live-yoy.js | sales | Vansh | SHADOW | batch 5; reads the mirrored cache tabs |
| `ba:check` | GET | baCheck_ | BrandAnalytics.gs | — | sales | Vansh | retire | nothing calls it (searched the whole repo) — **not ported** in batch 5 (8 Dec 2026); delete it from Apps Script when Code.gs is cleaned up |
| `ba:create` | GET | baCreate_ | BrandAnalytics.gs | sales/brand-analytics.js | sales | Vansh | SHADOW | batch 5; always Ridhi's keys (as Code.gs) |
| `ba:poll` | GET | baPoll_ | BrandAnalytics.gs | sales/brand-analytics.js | sales | Vansh | SHADOW | batch 5; always Ridhi's keys (as Code.gs) |
| `sales:cat` | GET | saCatalog_ | SalesAnalysis.gs | listing/listing-rules.js, sales/sales-analysis.js | sales | Vansh | SHADOW | batch 5; catalog through bookOpen_ |
| `sales:chunk` | GET | saChunk_ | SalesAnalysis.gs | sales/sales-analysis.js | sales | Vansh | SHADOW | batch 5; orders through bookOpen_ |
| `POST lads:put` | POST | liveAdsPut_ | SalesLive.gs | sales/live-yoy.js | sales | Vansh | SHADOW | batch 9; **SHADOW: switch only together with `liveSnapshotJob`** (both write `adsDay`), then `MIRROR_SKIP=monthAds,adsDay` |
| `POST lads:drop` | POST | liveAdsDrop_ | SalesLive.gs | sales/live-yoy.js | sales | Vansh | SHADOW | batch 9; switches with `lads:put` |
| `POST ai:sales_insight` | POST | saiInsight_ | SalesAI.gs | sales/sales-insight.js | sales | Vansh | SHADOW | batch 9; kept answers in `ai_saved`; best switched after the one-time copy of `SAI_KEEP` (`sellora copy-once`, part `sai`) |
| `hov:months` | GET | — (NEW: hovMonths_, backend/src/modules/sales/overview.ts) | — | sales/hov.js | sales | Vishesh | NEW | 2 Jan 2027, no Apps Script original: Dashboard › Overview's one prepared answer (a brand's months by parent and child); reads cache tabs and the catalog only; never in parity; not counted in the Code.gs totals above |
| `POST ai:variation_insight` | POST | — (NEW: vaiInsight_, backend/src/modules/sales/variation-ai.ts) | — | sales/variation-insights.js | sales | Vansh | NEW | 16 Dec 2026, no Apps Script original: Claude's 3–6 points for Sales → Variation Insights, from the findings the page sends; signed-in only, monthly limit, one `ai_calls` row per call, 6-hour cache, no `ai_saved`; never in parity (nothing to compare with); not counted in the Code.gs totals above |
| `st:status` | GET | — (NEW: stStatus_, backend/src/modules/listing/st-dd.ts) | — | — (PR 2: listing/listing-health*.js, listing-optimiser, create-listing) | listing | Vansh | NEW | the setting and DataDive's quota (Dive tokens); 17 Dec 2026, no Apps Script original (search terms from DataDive, PR 1: backend only, the screens in PR 2); with `SEARCH_TERMS_SOURCE=legacy` (the default) it asks DataDive nothing; DataDive GET only, never a dive; never in parity (nothing to compare with); not counted in the Code.gs totals above |
| `st:index` | GET | — (NEW: stIndexRoute_, backend/src/modules/listing/st-dd.ts) | — | — (PR 2: listing/listing-health*.js, listing-optimiser, create-listing) | listing | Vansh | NEW | one step of reading our niches into the ASIN index (`dd_cache`); 17 Dec 2026, no Apps Script original (search terms from DataDive, PR 1: backend only, the screens in PR 2); with `SEARCH_TERMS_SOURCE=legacy` (the default) it asks DataDive nothing; DataDive GET only, never a dive; never in parity (nothing to compare with); not counted in the Code.gs totals above |
| `POST st:terms` | POST | — (NEW: stTermsRoute_, backend/src/modules/listing/st-dd.ts) | — | — (PR 2: listing/listing-health*.js, listing-optimiser, create-listing) | listing | Vansh | NEW | the search terms for one product from its niche; no niche → fallback legacy + our niche rule; 17 Dec 2026, no Apps Script original (search terms from DataDive, PR 1: backend only, the screens in PR 2); with `SEARCH_TERMS_SOURCE=legacy` (the default) it asks DataDive nothing; DataDive GET only, never a dive; never in parity (nothing to compare with); not counted in the Code.gs totals above |
| `POST st:check` | POST | — (NEW: stCheckRoute_, backend/src/modules/listing/st-dd.ts) | — | — (PR 2: listing/listing-health*.js, listing-optimiser, create-listing) | listing | Vansh | NEW | Listing Health's "Search terms vs DataDive", ≤ 50 listings; 17 Dec 2026, no Apps Script original (search terms from DataDive, PR 1: backend only, the screens in PR 2); with `SEARCH_TERMS_SOURCE=legacy` (the default) it asks DataDive nothing; DataDive GET only, never a dive; never in parity (nothing to compare with); not counted in the Code.gs totals above |
| `POST st:pick` | POST | — (NEW: stPickRoute_, backend/src/modules/listing/st-dd.ts) | — | — (PR 2: listing/listing-health*.js, listing-optimiser, create-listing) | listing | Vansh | NEW | the niche a person picked for a product (writes only `dd_cache`); 17 Dec 2026, no Apps Script original (search terms from DataDive, PR 1: backend only, the screens in PR 2); with `SEARCH_TERMS_SOURCE=legacy` (the default) it asks DataDive nothing; DataDive GET only, never a dive; never in parity (nothing to compare with); not counted in the Code.gs totals above |
| `chlog:list` | GET | — (NEW: chlogList_, backend/src/modules/changelog/index.ts) | — | sales/plr-chlog.js | changelog | Vansh | NEW | the changes, newest first (`brand` SP / CPC / ALL); 21 Dec 2026, no Apps Script original: Parent Performance's change log (the manager's sheet "Change Log" tab), stored in `sellora.change_log` (migration 0012) through the change log store (core/db/change-log.ts); until the table is made it answers "Change log not set up yet"; no Amazon call; never in parity (nothing to compare with); not counted in the Code.gs totals above |
| `POST chlog:add` | POST | — (NEW: chlogAdd_, backend/src/modules/changelog/index.ts) | — | sales/plr-chlog.js | changelog | Vansh | NEW | a new change (writes only `change_log`); 21 Dec 2026, no Apps Script original: Parent Performance's change log (the manager's sheet "Change Log" tab), stored in `sellora.change_log` (migration 0012) through the change log store (core/db/change-log.ts); until the table is made it answers "Change log not set up yet"; no Amazon call; never in parity (nothing to compare with); not counted in the Code.gs totals above |
| `POST chlog:edit` | POST | — (NEW: chlogEdit_, backend/src/modules/changelog/index.ts) | — | sales/plr-chlog.js | changelog | Vansh | NEW | the fields given, of one change (writes only `change_log`); 21 Dec 2026, no Apps Script original: Parent Performance's change log (the manager's sheet "Change Log" tab), stored in `sellora.change_log` (migration 0012) through the change log store (core/db/change-log.ts); until the table is made it answers "Change log not set up yet"; no Amazon call; never in parity (nothing to compare with); not counted in the Code.gs totals above |
| `POST chlog:delete` | POST | — (NEW: chlogDelete_, backend/src/modules/changelog/index.ts) | — | sales/plr-chlog.js | changelog | Vansh | NEW | one change (writes only `change_log`); 21 Dec 2026, no Apps Script original: Parent Performance's change log (the manager's sheet "Change Log" tab), stored in `sellora.change_log` (migration 0012) through the change log store (core/db/change-log.ts); until the table is made it answers "Change log not set up yet"; no Amazon call; never in parity (nothing to compare with); not counted in the Code.gs totals above |
| `children` | GET | exploreChildren_ | Research.gs | inventory/inventory-age.js, listing/bsr-audit.js, listing/create-listing.js, listing/family-check.js, listing/fix-all.js, listing/image-manager.js, listing/kw-win.js, listing/launch.js, listing/listing-health-data.js, listing/parent-check.js, listing/season-planner.js, research/by-amazon-link.js, sales/forecast.js, sales/sales-alerts.js | research | Vansh | SHADOW | batch 3; reads orders through bookOpen_ |
| `research` | GET | researchProducts_ | Research.gs | core/admin-access.js, core/nav.js, research/product-research.js | research | Vansh | NEW | batch 3; NEW 12 Dec (page switched after parity) |
| `dd` | GET | ddProxy_ | Research.gs | research/keywords.js | research | Vansh | NEW | batch 3; parity calls DataDive only with PARITY_DD=1; NEW 12 Dec (page switched after parity) |
| `asin` | GET | fetchCatalog_, fetchOffers_, fetchFees_ | Lookups.gs | core/backend.js | research | Vansh | NEW | batch 3; NEW 12 Dec (page switched after parity) |
| `ads:profiles` | GET | adsProfilesBoth_ | AdsApi.gs | — | ads | Vishesh | NEW | no caller in Sellora (a connection test; R-one Backend/ has a port): ported anyway — the quickest check that the droplet's Ads keys work. batch 6 (8 Dec): `backend/src/modules/ads/ppc.ts` |
| `ads:ppcCreate` | GET | ppcCreate_ | AdsApi.gs | listing/launch.js | ads | Vishesh | SHADOW | batch 6 (8 Dec): `backend/src/modules/ads/ppc.ts` |
| `ads:ppcRange` | GET | ppcCreateRange_ | AdsApi.gs | ads/placement.js, ads/ppc-organic.js | ads | Vishesh | NEW | batch 6 (8 Dec): `backend/src/modules/ads/ppc.ts` |
| `ads:ppcStatus` | GET | ppcStatus_ | AdsApi.gs | ads/placement.js, ads/ppc-organic.js, listing/launch.js | ads | Vishesh | NEW | batch 6 (8 Dec): `backend/src/modules/ads/ppc.ts` |
| `ads:ppcFetch` | GET | ppcFetch_ | AdsApi.gs | ads/placement.js, ads/ppc-organic.js, listing/launch.js | ads | Vishesh | NEW | batch 6 (8 Dec): `backend/src/modules/ads/ppc.ts` |
| `daily:sales` | GET | dailySalesChunk_ | WeeklyPpc.gs | ads/placement.js | ads | Vishesh | SHADOW | batch 6 (8 Dec): `backend/src/modules/ads/weekly.ts` |
| `imgs` | GET | lhImages_ | Research.gs | ads/deal-calendar.js, ads/planner.js, listing/flat-file.js, listing/stock-import.js | ads | Vishesh | SHADOW | batch 6 (8 Dec): `backend/src/modules/ads/catalog.ts` |
| `parents` | GET | catParents_ | Research.gs | ads/placement-decide.js, ads/ppc-new.js, ads/search-terms.js, listing/launch.js, listing/listing-content.js, listing/listing-workspace.js, listing/season-planner.js, listing/title-fix.js | ads | Vishesh | SHADOW | batch 6 (8 Dec): `backend/src/modules/ads/catalog.ts` |
| `weekly:sales` | GET | weeklySalesChunk_ | WeeklyPpc.gs | ads/ppc-organic.js, core/nav.js | ads | Vishesh | SHADOW | batch 6 (8 Dec): `backend/src/modules/ads/weekly.ts` |
| `weekly:keys` | GET | weeklyKeys_ | WeeklyPpc.gs | — | ads | Vishesh | SHADOW | no caller in Sellora (R-one Backend/ has a port): ported anyway — weekly:sales uses the same code. batch 6 (8 Dec): `backend/src/modules/ads/weekly.ts` |
| `traffic:create` | GET | trafficCreate_ | WeeklyPpc.gs | ads/ppc-organic.js | ads | Vishesh | NEW | batch 6 (8 Dec): `backend/src/modules/ads/weekly.ts` |
| `traffic:status` | GET | trafficStatus_ | WeeklyPpc.gs | ads/ppc-organic.js | ads | Vishesh | NEW | batch 6 (8 Dec): `backend/src/modules/ads/weekly.ts` |
| `traffic:fetch` | GET | trafficFetch_ | WeeklyPpc.gs | ads/ppc-organic.js | ads | Vishesh | NEW | batch 6 (8 Dec): `backend/src/modules/ads/weekly.ts` |
| `agNow:ask` | GET | agNowAsk_ | SearchTerms.gs | — | ads | Vishesh | retire | batch 6 (8 Dec): not ported — no caller in the page copy or in any ridhi-apps app (current commit, devA, main, devB); answers 501 here. Delete from Apps Script only with a yes from whoever has Apps Script access |
| `agNow:get` | GET | agNowGet_ | SearchTerms.gs | — | ads | Vishesh | retire | batch 6 (8 Dec): not ported — no caller in the page copy or in any ridhi-apps app (current commit, devA, main, devB); answers 501 here. Delete from Apps Script only with a yes from whoever has Apps Script access |
| `adState:build` | GET | adStateAll_ | SearchTerms.gs | — | ads | Vishesh | retire | batch 6 (8 Dec): not ported — no caller in the page copy or in any ridhi-apps app (current commit, devA, main, devB); answers 501 here. Delete from Apps Script only with a yes from whoever has Apps Script access |
| `POST ai:plan` | POST | aiPlan_ | ListingAI.gs | ads/search-terms.js | ads | Vishesh | SHADOW | batch 8 (8 Dec): backend/src/modules/ads/plan.ts — ONLY writes a plan (no Amazon call); the shared AI engine (listing/ai.ts); `ai_calls`; `AI_PLAN_DAY` in `job_cursor`; new setting `AI_MODEL_PLAN`; parity: 2 POST examples, only with PARITY_POST=1, both refused before Claude |
| `age:create` | GET | ageCreate_ | InventoryAge.gs | inventory/inventory-age.js, listing/listing-health-data.js, sales/forecast.js, sales/parent-listing-review.js | inventory | Vishesh | SHADOW | batch 4 (8 Dec): `backend/src/modules/inventory/age.ts` |
| `age:poll` | GET | agePoll_ | InventoryAge.gs | inventory/inventory-age.js, listing/listing-health-data.js, sales/forecast.js, sales/parent-listing-review.js | inventory | Vishesh | SHADOW | batch 4 (8 Dec): `backend/src/modules/inventory/age.ts` |
| `shoptest` | GET | shopTest_ | SearchTerms.gs | — | not Sellora | ERP (not Sellora) | AS | used by diagnostic, off |
| `propnames` | GET | (inline) | Code.gs | — | not Sellora | ERP (not Sellora) | AS | used by diagnostic, off |
| `mcfdiag` | GET | mcfDiag_ | SearchTerms.gs | — | not Sellora | ERP (not Sellora) | AS | used by diagnostic, off |
| `fuldiag` | GET | fulfilDiag_ | SearchTerms.gs | — | not Sellora | ERP (not Sellora) | AS | used by diagnostic, off |
| `inv` | GET | invRoute_ | InvSync.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App (FabriCrush inventory) only. **Checked 8 Dec (batch 14):** no Pricing-App file calls it; the reimbursement files listed here before were search hits (the `data-rbshinv` invoice fields, the 'inv' proof key, an icon name). Not ported |
| `shopify:skus` | GET | shopifySkuList_ | Shopify.gs / ShopifySkuSales.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App Shopify |
| `shopify:daily` | GET | shopifyDaily_ | Shopify.gs | — | not Sellora | ERP (not Sellora) | AS | used by ERP |
| `shopify:orders` | GET | shopifyOrders_ | Shopify.gs / ShopifySkuSales.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App Shopify |
| `shopify:photos` | GET | shopifyPhotos_ | Shopify.gs / ShopifySkuSales.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App Shopify |
| `shopify:cacheSync` | GET | shopCacheNow_ | ShopifyCache.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App Shopify copy |
| `shopify:orderIds` | GET | shopifyOrderIds_ | Shopify.gs / ShopifySkuSales.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App Shopify |
| `shopSkuBuild` | GET | shopSkuBuild_ | Nightly.gs | — | not Sellora | ERP (not Sellora) | AS | used by ERP |
| `imgsku` | GET | skuImages_ | SkuPictures.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App orders |
| `piclinks` | GET | pictureLinks_ | SkuPictures.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App orders |
| `POST ?creator=order` | POST | coOrderIn_ | CreatorOrders.gs | — | not Sellora | ERP (not Sellora) | AS | used by Creator Setu (outside) |
| `POST mail:po` | POST | mailPo_ | MailPo.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App greige PO |
| `POST mail:report` | POST | mailReport_ (after writerOf_) | MailPo.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App board report |
| `POST mcf:preview` | POST | mcfPreview_ | Mcf.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App MCF |
| `POST mcf:create` | POST | mcfCreate_ | Mcf.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App MCF |
| `POST mcf:status` | POST | mcfStatus_ | Mcf.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App MCF |
| `POST creator:report` | POST | coReport_ | CreatorOrders.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App creator orders |
| `POST shopify:fulfil` | POST | shopifyFulfil_ | Shopify.gs | — | not Sellora | ERP (not Sellora) | AS | used by Replenish-App India→USA |

### Batch 10 — the go-live rule for the five listing writes (agreed 8 Dec 2026)

`POST limg:patch`, `POST lfix:patch`, `POST lcreate:put`, `POST lfeed:send` and `POST limg:upload` change real listings
(the upload only stores a picture, but it goes with `limg:patch`). Parity never sends them. They switch **only on live,
with `AMAZON_WRITES=1` there, after ONE agreed test SKU has gone through each route once and been checked on Amazon.**
On every PC and on the test server `AMAZON_WRITES` stays `0`: there each route runs Amazon's check and answers "not
sent: Amazon writes are off".

On the day, on live, with the agreed test SKU (one brand), from the new backend:

1. `lcreate:put` — create the test SKU (it must be new: Create Listing never changes an existing SKU); check on Amazon
   (Seller Central → Inventory) that it exists.
2. `limg:upload` then `limg:patch` — give it a picture; check the picture on Amazon.
3. `lfix:patch` — change one attribute (e.g. a bullet); check it on Amazon.
4. `lfeed:send` — send the same SKU as one row (Partial update); check it on Amazon and in "Sent listings".
5. Only when all four were right on Amazon: switch the five routes in `frontend/config/backend.js`.

One SKU goes through `lfeed:send`'s ≤ 20-row way only; the > 20-row way (one JSON_LISTINGS_FEED) is proved by the tests
(`backend/test/listing-10-*.test.ts`) — watch the first big send after the switch with `lfeed:status`.

## 4. Pricing-API .gs files

| Item | What it is (≤12 words) | Where | Kind | Module | Owner | Status | Notes |
|---|---|---|---|---|---|---|---|
| AdsApi.gs | Amazon Ads API: token, profiles, PPC reports, editor checks | Pricing-API/AdsApi.gs | shared core (Ads login) | ads | Vishesh | SHADOW | the login is core (`core/ads/login.ts`, Step B); batch 6 (8 Dec): the 5 `ads:*` routes in `backend/src/modules/ads/ppc.ts`; the editor checks (adsCheck, adsAuthUrl, adsExchange, spCheck, promoProbe, dayCheck, dailyTest, ppcTest, adsTest) are not ported |
| AdsDecide.gs | Search terms/targets split settled vs recent days | Pricing-API/AdsDecide.gs | Sellora | ads | Vishesh | SHADOW | writes stSettled…plcRecent to the Ads cache; decStart/decTick timers; batch 13d: `backend/src/modules/ads/timers/dec.ts` (decStart folded into the job `dec`) |
| AdsEntities.gs | SP campaigns/ad groups/keywords IDs, bids; Ads cache book | Pricing-API/AdsEntities.gs | Sellora | ads | Vishesh | SHADOW | adsBook_/adsPut_/adsCacheRead_ (:81/:101/:114), ADS_TABS (:77) — the Ads store in core (`cache_doc`, store `ads`); batch 13d: entTick → `backend/src/modules/ads/timers/ent.ts` |
| AmazonMatch.gs | Amazon's own day totals (matchBiz/matchAds) | Pricing-API/AmazonMatch.gs | Sellora | ads | Vishesh | SHADOW | owner settled 8 Dec: ads (Vishesh); sales reads its caches (sales/sales-check.js, sales/sales-charts.js); batch 13c: `backend/src/modules/ads/timers/match.ts` |
| AplusModules.gs | Daily read of A+ document modules | Pricing-API/AplusModules.gs | Sellora | listing | Vansh | SHADOW | lmAplus_Mods_<b>; apmTick 15 min. Batch 12b (10 Dec): `backend/src/modules/listing/timers/apm.ts` |
| BrandAnalytics.gs | Brand Analytics reports (SQP, top terms) | Pricing-API/BrandAnalytics.gs | Sellora | sales | Vansh | AS | Analytics screen (hidden), also MSI |
| Code.gs | Router doGet/doPost, setBrand_, writerOf_ auth | Pricing-API/Code.gs (doGet :111, doPost :360, writerOf_ :428) | shared core | core | Vansh | AS | its routes: table 3 |
| CreatorOrders.gs | Creator Setu gift orders in/out (Content Creators) | Pricing-API/CreatorOrders.gs | ERP | Content creators | ERP (not Sellora) | AS | writes Firestore creatorOrders |
| CreatorProbe.gs | Editor probe: Ads key vs Creator Connections/Attribution | Pricing-API/CreatorProbe.gs | Sellora (editor-only) | ads | Vishesh | AS | **unclear**: may serve ERP Content Creators |
| FixStatus.gs | Optional daily "Still not fixed on Amazon" email | Pricing-API/FixStatus.gs | Sellora | listing | Vishesh | retire | **skip: not ported** — header says NOT DEPLOYED (checked again 9 Dec, batch 11); port only if someone turns it on; reads history/fixstatus |
| FriBooks.gs | Inventory workbooks answered from FabriCrush Inventory Firestore | Pricing-API/FriBooks.gs | shared (data adapter) | inventory data | Vansh | SHADOW | batch 2 (7 Dec): `bookOpen_` is `backend/src/core/data/books.ts`, reading Sellora's hourly copy of the ERP's orders + catalog (`core/jobs/erp-copy.ts`; since 10 Dec through the ERP team's endpoint ERP_SYNC, `core/erp/sync-docs.ts`, which also copies the stock into `erp_stock`); the Apps Script file stays for the ERP |
| InvSync.gs | FabriCrush Inventory app backend (Amazon → inventory Firestore) | Pricing-API/InvSync.gs | ERP | FabriCrush Inventory | ERP (not Sellora) | AS | invTick 10 min |
| InventoryAge.gs | FBA inventory age report | Pricing-API/InventoryAge.gs | Sellora | inventory | Vishesh | SHADOW | batch 4 (8 Dec): `backend/src/modules/inventory/age.ts` (ageCreate_, agePoll_ and the helpers catalogParents_, parseTsv_, pick_) |
| KeywordScout.gs | Weekly bestseller keyword scout (kwScout cache) | Pricing-API/KeywordScout.gs | Sellora | listing | Vansh | SHADOW | kwsTick hourly, runs weekly. Batch 12c-1 (11 Dec): `backend/src/modules/listing/timers/kws.ts`; the routes and kwsKick: 12c-2 (11 Dec), the same file |
| ListingAI.gs | ✨ AI writing ?ai=ask, style learning | Pricing-API/ListingAI.gs | Sellora | listing | Vansh | SHADOW | lmAiStyle tabs; batch 8 (Vishesh): aiPlan_ (Plan my moves) ported to ads/plan.ts, using the shared engine; batch 12d (11 Dec): the style learning (aiLearnStyle, aiLearnStyleTick) = `backend/src/modules/listing/timers/style.ts` |
| ListingCreate.gs | Create Listing: new SKU, validation preview first | Pricing-API/ListingCreate.gs | Sellora | listing | Vansh | AS | |
| ListingFeed.gs | Create Listing "Send to Amazon" JSON feed, status, log | Pricing-API/ListingFeed.gs | Sellora | listing | Vansh | AS | |
| ListingFix.gs | Listing Errors: issues, allowed values, attribute patches | Pricing-API/ListingFix.gs | Sellora | listing | Vansh | AS | |
| ListingHealth.gs | Listing Health: merchant listings report | Pricing-API/ListingHealth.gs | Sellora | listing | Vansh | AS | |
| ListingImages.gs | Image Manager: image stack read/patch, Drive uploads | Pricing-API/ListingImages.gs | Sellora | listing | Vansh | AS | Drive folder LIMG_FOLDER_ID (:388) |
| ListingMatch.gs | Amazon's own listing data → LM cache sheet | Pricing-API/ListingMatch.gs | Sellora | listing | Vansh | AS | lmTick 10 (5) min; LM_CACHE_ID |
| ListingOptimiser.gs | Listing Optimiser audit, keywords, SQP, suggestions | Pricing-API/ListingOptimiser.gs | Sellora | listing | Vansh | AS | reads srchTerm/adGroup caches |
| Lookups.gs | ?asin= lookup: catalogue, offers, fees | Pricing-API/Lookups.gs | Sellora | research | Vansh | SHADOW | batch 3 |
| MailPo.gs | Greige purchase orders mailed as PDF | Pricing-API/MailPo.gs | ERP | Replenishment | ERP (not Sellora) | AS | |
| MarketBasket.gs | Bought Together (Market Basket Analysis) | Pricing-API/MarketBasket.gs | Sellora | listing | Vansh | AS | listing/bought-together.js |
| Mcf.gs | MCF: ship a Shopify order from FBA | Pricing-API/Mcf.gs | ERP | Shopify/MCF | ERP (not Sellora) | AS | |
| McfTrack.gs | Nightly MCF order/parcel tracking to own sheet | Pricing-API/McfTrack.gs | ERP | Shopify/MCF | ERP (not Sellora) | AS | MCF_BOOK_ID; mcfStart 3h + mcfTick |
| Nightly.gs | Nightly pipeline, cache store, accumulators | Pricing-API/Nightly.gs | split | split | split (see sub-table) | AS | |
| Notifications.gs | Job-failure mail, approval mails, stock-column checks | Pricing-API/Notifications.gs | shared | core/runner + listing | Vishesh (jobAlert_ :14) + Vansh (notifyApproval_ :37, used by listing/launch.js) | AS | stockColsTest/Poll are editor checks; jobAlert_ is ported to core (core/jobs/alert.ts, batch 13a); notifyApproval_ is notify:approval (7b) |
| OrderAudits.gs | Editor audits of Orders data and nightly caches | Pricing-API/OrderAudits.gs | Sellora (editor-only) | sales data | Vansh | AS | also holds mcfCheck/shopifyCheck (ERP) and accCheck (nightly scratch) |
| ReplSnap.gs | Replenish snapshot built from FabriCrush Inventory | Pricing-API/ReplSnap.gs | ERP | Replenishment | ERP (not Sellora) | AS | writes repl*/ Firestore |
| Research.gs | DataDive proxy, pictures/parents, variation explorer, product research | Pricing-API/Research.gs | Sellora | research | Vansh | AS | batch 3: `dd`, `children`, `research` SHADOW (and `sales30*` in 7c); `?imgs=` / `?parents=` SHADOW in batch 6 (the ads module, `backend/src/modules/ads/catalog.ts`) |
| Returns.gs | FBA customer returns into cache "returns" | Pricing-API/Returns.gs | Sellora | sales | Vishesh | retire | **skip: not ported** — header says NOT DEPLOYED YET (checked again 9 Dec, batch 11); port only if someone turns it on |
| SalesAI.gs | "This week in plain English" Claude summary | Pricing-API/SalesAI.gs | Sellora | sales | Vansh | SHADOW (batch 9) | `saiTest` (editor only) not ported |
| SalesAnalysis.gs | Sales Analysis from Orders workbooks in chunks | Pricing-API/SalesAnalysis.gs | Sellora | sales | Vansh | AS | |
| SalesLive.gs | Live vs Last Year, snapshot sheet, month/ads caches | Pricing-API/SalesLive.gs | Sellora | sales | Vansh (routes, batches 5, 9) · Vishesh (liveSnapshotJob, batch 11) | SHADOW | liveSnapshotJob 15 min; LIVE_SHEET_ID; the routes SHADOW (batches 5, 9), liveSnapshotJob SHADOW (batch 11b, 10 Dec); the sheet itself stays Apps Script's until the page reads Sellora (decision 8a) |
| SbMirror.gs | Double write of Firestore batches to Supabase | Pricing-API/SbMirror.gs | ERP | R-one ERP data | ERP (not Sellora) | AS | for InvSync/ReplSnap/ShopifyCache commits |
| SearchTerms.gs | Search-term/targeting/ad-group/placement report plumbing | Pricing-API/SearchTerms.gs | Sellora | ads | Vishesh | AS | batch 6: `adsAsk_` ported (in `modules/ads/ppc.ts`); `agNow:ask`, `agNow:get`, `adState:build` retired; the wide-report plumbing is the nightly's (batch 13); also holds diagnostics fulfilDiag_/shopTest_/mcfDiag_ (ERP, DEBUG_ROUTES) |
| Setup.gs | One-time setup helper (API_KEY, checks) | Pricing-API/Setup.gs | shared core (settings) | platform | Vishesh | AS | |
| Shopify.gs | Shopify tokens, REST, orders, daily totals | Pricing-API/Shopify.gs | shared | sales channel + ERP orders | Vansh | AS | shopifyDaily_ feeds nightly shop phase and SalesLive; shopifyOrders_/photos also serve ERP Shopify Orders |
| ShopifyCache.gs | Shared Firestore copy of Shopify orders | Pricing-API/ShopifyCache.gs | ERP | Shopify Orders | ERP (not Sellora) | AS | header says NOT installed |
| ShopifySkuSales.gs | Shopify per-SKU sold/left | Pricing-API/ShopifySkuSales.gs | ERP | Replenishment | ERP (not Sellora) | AS | used by the nightly shopSku phase |
| SkuPictures.gs | ?imgsku= pictures for a SKU | Pricing-API/SkuPictures.gs | ERP | Orders/packing | ERP (not Sellora) | AS | caller: Replenish-App/src/app/orders/custom-order-skus.js |
| SpApi.gs | SP-API plumbing: props, marketplace, token, retry | Pricing-API/SpApi.gs | shared core (gateway) | core | Vansh | AS | |
| SupaJob.gs | Write to ERP data (Supabase) first, Firebase backup | Pricing-API/SupaJob.gs | shared (Supabase) | platform | Vishesh | AS | serves ReplSnap/ShopifyCache/CreatorOrders (ERP); off unless SB_JOB_ON |
| V2Ads.gs | ORDERS_V2: ad report with units column | Pricing-API/V2Ads.gs | Sellora | ads (PPC new) | Vishesh | SHADOW | batch 13b (8 Dec): `backend/src/modules/ads/timers/v2.ts` (`ppcCreateRangeV2_`, `ppcFetchV2_`) |
| V2Merge.gs | ORDERS_V2: merges keeping extra positions | Pricing-API/V2Merge.gs | Sellora | ads (PPC new) | Vishesh | SHADOW | batch 13b (8 Dec): `backend/src/modules/ads/timers/v2.ts` (the merges over already-read slices) |
| V2Nightly.gs | Second nightly worker: v2_* caches | Pricing-API/V2Nightly.gs | Sellora | ads (PPC new) | Vishesh | SHADOW | v2Tick 10 min; scratch V2N_SCRATCH_ID; batch 13b (8 Dec): `backend/src/modules/ads/timers/v2.ts`: scratch in `sellora.job_scratch` (job `v2`), V2N_RUNNING = the lease `job:v2`; v2RunNow / v2Status = `npm run adsjobs -- v2 --reset`, `status`; v2CleanOldTabs not ported (no tabs here) |
| V2Orders.gs | ORDERS_V2: orders per ASIN chunk reader | Pricing-API/V2Orders.gs | Sellora | ads (PPC new) | Vishesh | SHADOW | batch 13b (8 Dec): `backend/src/modules/ads/timers/v2.ts` (`weeklySalesChunkV2_`, `ordersSeedV2_`) |
| V2Test.gs | Editor checks for ORDERS_V2 (test_* caches) | Pricing-API/V2Test.gs | Sellora (editor-only) | ads | Vishesh | AS | |
| WeeklyPpc.gs | Weekly PPC & Organic: orders chunks, traffic reports | Pricing-API/WeeklyPpc.gs | Sellora | ads (+ sales) | Vishesh (weeklySalesChunk_, traffic*) + Vansh (dailySalesChunk_ :150, dailyRecent_ :227) | AS | dailyRecent_ serves ?daily=recent for sales-dashboard/account-trends; batch 6 (8 Dec): weeklyKeys_, weeklySalesChunk_, dailySalesChunk_ (the `daily:sales` route is ads') and traffic* SHADOW in `backend/src/modules/ads/weekly.ts`; dailyRecent_ stays with Vansh (batch 5) |
| WideTest.gs | Hand-run test of four 30-day ad reports | Pricing-API/WideTest.gs | Sellora (editor-only) | ads | Vishesh | AS | |
| appsscript.json | Apps Script manifest | Pricing-API/appsscript.json | platform | platform | Vishesh | AS | |

### 4b. Nightly.gs parts

Phase order (Nightly.gs:425-432): daily → shop → shopSku → weekly → adsAsk → adsGet → sess → done.

| Part | Functions | Where | Writes | Owner | Status | Notes |
|---|---|---|---|---|---|---|
| Settings + helpers | NIGHTLY_* vars, CACHE_CELL, nProp_, nSet_, nowStamp_ | Nightly.gs:20-35 | — | Vishesh | AS | runner |
| Cache store (main cache sheet) | cacheSheet_, cacheWrite_, cacheTrim_, cacheTrimAll, cacheRead_ | Nightly.gs:38-138 | every main-cache tab | Vishesh | AS | shared store; Code.gs ?cache= reads through cacheRead_; Script Property CACHE_SHEET_ID |
| Run state | nState_, nSaveState_ | Nightly.gs:139-140 | Script Property NIGHTLY_STATE | Vishesh | SHADOW | batch 13a: `NIGHTLY_STATE` in `job_cursor` (side runs: `side_NIGHTLY_STATE`), same shape |
| Accumulators (scratch tabs `_<name>`) | accStart_, accAppend_, accReadAll_, accReadRaw_, accClear_ | Nightly.gs:168-255 | `_daily`, `_weekly`, `_dayAsin`, `_ads`…`_sessions` | Vishesh | SHADOW | batch 13a: rows in `sellora.job_scratch` (core/gas/scratch.ts), job `nightly` / `side_nightly` |
| Scheduling + control | installNightly, removeNightly, nightlyStatus, nightlyRunNow, nightlyTick, nightlyTickLocked_, adsRedo | Nightly.gs:258-455 | trigger nightlyTick every 10 min | Vishesh | SHADOW | adsRedo resets the ad phases; batch 13a: the runner's lease `job:nightly` replaces the script lock; nightlyStatus / nightlyRunNow / adsRedo / sessionsRecollect = `npm run adsjobs -- status`, `nightly --reset`, `--redo-ads`, `--recollect-sessions N`; install/remove = MIRROR_SKIP (runbook) |
| Orders → daily | nPhaseOrders_(st,'daily'), nMergeDaily_ | Nightly.gs:458-486, 540 | (merged with the shop phase into `daily`) | Vishesh | SHADOW | sales; batch 11a (9 Dec): `backend/src/modules/ads/timers/nightly.ts` (the nightly's `daily` step; `dailySalesChunk_` from batch 6) |
| Shopify daily totals | nPhaseShop_ | Nightly.gs:753-796 | `daily` (:756) | Vishesh | SHADOW | sales: SHOP channel via shopifyDaily_ (core, GET only); batch 11a (9 Dec): `nightly.ts` `nPhaseShop_`; writes the `daily` cache |
| Shopify per-SKU | SHOP_SKU_STORES, shopSkuCacheName_, shopSkuBuild_, nPhaseShopSku_ | Nightly.gs:797-842 | `shopSku`, `shopSkuCPC` (:812) | ERP (not Sellora) | AS | read only by Replenish-App; **the nightly cannot move until the ERP builds these itself** (docs/runbook.md "Ads timers") |
| Orders → weekly + per-ASIN days | nPhaseOrders_(st,'weekly'), dayWindowFrom_, nMergeDayAsin_, nMergeWeekly_, nWeekVsDay_ | Nightly.gs:487-535, 674-752 | `weekly` (:504), `dailyAsin` (:505) | Vishesh | SHADOW | feeds PPC & Organic (ads/ppc-organic.js); dailyAsin also read by sales/sales-insight.js; batch 13a (8 Dec): `backend/src/modules/ads/timers/nightly.ts` |
| Ads ask | nPhaseAdsAsk_ | Nightly.gs:843-892 | — | Vishesh | SHADOW | ads; batch 13a (8 Dec): `backend/src/modules/ads/timers/nightly.ts`; the wide reports: `timers/wide.ts` |
| Ads get + merges | nPhaseAdsGet_, nMergeAds_, nMergeWide_, nMergeAdsAsin_, nMergeAdsAsinDay_ | Nightly.gs:558-633, 893-965 | `ads`, `adsAsin`, `adsAsinDay`, `srchTerm`, `targeting`, `adGroup`, `placement` (:898-904) | Vishesh | SHADOW | ads; batch 13a (8 Dec): `backend/src/modules/ads/timers/nightly.ts`; the ad on/off letters (adStateAll_): `timers/wide.ts` |
| Sessions (Sales & Traffic) | nPhaseSessions_, nMergeSessions_, sessionsRecollect | Nightly.gs:634-673, 966-1034 | `sessions` (:992, :1031) | Vishesh | SHADOW | read by ads/ads-charts.js and ads/ppc-organic.js; batch 13a (8 Dec): `backend/src/modules/ads/timers/nightly.ts` |

## 5. Sellora-Backend files

Status AS. **Moved on 9 Dec 2026:** this code now runs inside R-one's backend, the ERP's server (`ridhi-apps`, `R-one/backend/src/mis`, with the timers
`mis-live`, `mis-sales` and `mis-feeds`; settings in `/opt/rone/.env`). The files below are the older Firebase functions, paused and kept as the way back.

| Item | What it is (≤12 words) | Where | Owner | Status |
|---|---|---|---|---|
| .firebaserc | Firebase project alias | Sellora-Backend/.firebaserc | Vansh | AS |
| .gitignore | Git ignore list | Sellora-Backend/.gitignore | Vansh | AS |
| firebase.json | Functions codebase "sellora-live", nodejs24, predeploy build | Sellora-Backend/firebase.json | Vansh | AS |
| package.json | Package, build (tsc) and test scripts | Sellora-Backend/package.json | Vansh | AS |
| README.md | What the backend does, setup, secrets list | Sellora-Backend/README.md | Vansh | AS |
| tsconfig.json | TypeScript config | Sellora-Backend/tsconfig.json | Vansh | AS |
| sql/sellora_live.sql | Supabase schema `sellora`: tables plus page_data() | Sellora-Backend/sql/sellora_live.sql | Vansh | AS |
| src/index.ts | selloraLiveTick: onSchedule every 10 minutes | Sellora-Backend/src/index.ts | Vansh | AS |
| src/tick.ts | The 10-minute run: one step per source per brand | Sellora-Backend/src/tick.ts | Vansh | AS |
| src/amazon.ts | LWA token plus Sales API getOrderMetrics | Sellora-Backend/src/amazon.ts | Vansh | AS |
| src/ads.ts | Ads API daily SP/SB/SD campaign reports | Sellora-Backend/src/ads.ts | Vansh | AS |
| src/shopify.ts | Shopify orders folded by Pacific hour/day | Sellora-Backend/src/shopify.ts | Vansh | AS |
| src/shopbreakdown.ts | Shopify "Total sales breakdown" per store per day | Sellora-Backend/src/shopbreakdown.ts | Vansh | AS |
| src/meta.ts | Meta Marketing API insights by day | Sellora-Backend/src/meta.ts | Vansh | AS |
| src/fx.ts | Exchange rates to USD | Sellora-Backend/src/fx.ts | Vansh | AS |
| src/backfill.ts | One-time history copy from Apps Script's published sheet | Sellora-Backend/src/backfill.ts | Vansh | AS |
| src/config.ts | Secret names, brands, Supabase address | Sellora-Backend/src/config.ts | Vansh | AS |
| src/http.ts | Fetch with retries on 429/5xx | Sellora-Backend/src/http.ts | Vansh | AS |
| src/supabase.ts | Supabase REST client for schema sellora | Sellora-Backend/src/supabase.ts | Vansh | AS |
| src/time.ts | Pacific time helpers | Sellora-Backend/src/time.ts | Vansh | AS |
| test/breakdown.test.ts | Tests for Shopify breakdown fold | Sellora-Backend/test/breakdown.test.ts | Vansh | AS |
| test/fakes.ts | Fakes for Supabase and outside services | Sellora-Backend/test/fakes.ts | Vansh | AS |
| test/fx-login.test.ts | Tests for FX and LWA login | Sellora-Backend/test/fx-login.test.ts | Vansh | AS |
| test/real-sheet-check.ts | By-hand read of the real published sheet | Sellora-Backend/test/real-sheet-check.ts | Vansh | AS |
| test/supabase.test.ts | Tests for the Supabase client | Sellora-Backend/test/supabase.test.ts | Vansh | AS |
| test/tick.test.ts | Tests for the whole tick | Sellora-Backend/test/tick.test.ts | Vansh | AS |
| test/units.test.ts | Unit tests: time, metrics parsing | Sellora-Backend/test/units.test.ts | Vansh | AS |

## 6. Firestore collections and docs (plus Realtime Database)

In the deployed page these go to ERP data (Supabase), except `config/*`. See the scan notes. "Rules" = the line of the match block in Pricing-App/firestore.rules.

| Item | What it is (≤12 words) | Where (rules) | Reads | Writes | Which files | Owner | Status | Notes |
|---|---|---|---|---|---|---|---|---|
| perms/{email} | A person's rights and tabs | firestore.rules:101 | yes | yes | R core/access.js:69, core/admin-access.js:47 (collection), listing/launch.js:1025 (collection), sales/tasks.js:98 (collection), Pricing-API Code.gs writerOf_ (REST, :445); W core/access-design.js:1081,1092 (+delete :1098), core/settings.js:197, core/admin-access.js:29 (delete) | Vansh | AS | after the freeze the backend's save check reads sellora.perms (migration 0004, AUTH_PROVIDER=supabase). `adsApply` ("Apply at Amazon") is read here by the backend too, through core.fs_get (core/db/rights.ts, 24 Dec 2026) |
| config/api | Backend address and key for the browser | firestore.rules:110, :399 | yes | no (set by hand) | R core/auth.js:131 | Vansh | AS | stays in Firebase in supabase mode |
| config/accessRoles | Role definitions for Access by role | firestore.rules:115 | yes | yes | core/access-design.js:1107,1710 | Vansh | AS | |
| config/adsApply | Ads apply switch/settings | firestore.rules:110 (config/{doc}) | yes | no Sellora writer | R ads/search-terms.js:4083 | Vishesh | AS | |
| settings/default | Costing settings (rates, categories, tiers); edited in New Product → Defaults since 21 Dec 2026 (was Settings) | firestore.rules:121 | yes | yes | R core/settings.js:229; W research/fee-tables.js:140 | Vansh | AS | |
| stock/{brand} | Amazon stock figures (also for Replenish) | firestore.rules:167 | yes | yes | W core/stock-doc.js:23; R ads/ads-health.js:160, ads/search-terms.js:4913, listing/listing-health-data.js:334, listing/parent-check.js:289, sales/forecast.js:1173, sales/sales-insight.js:344 | Vansh | AS | |
| age/{brand} | FBA inventory age snapshot | firestore.rules:131 | yes | yes | inventory/inventory-age.js:75,98 | Vishesh | AS | |
| health/{brand} + healthrows/{brand}_{n} | Listing Health snapshot plus row chunks | firestore.rules:140, :157 | yes | yes | listing/listing-health-data.js:45,52,83,86; R listing/family-check.js:827 | Vansh | AS | |
| imgsnap/{brand} + imgrows/{brand}_{n} | Image Manager snapshot plus row chunks | firestore.rules:151, :154 | yes | yes | listing/image-manager.js:273,280,344,346; R listing/listing-rules.js:1700,1704, listing/family-check.js:827 | Vansh | AS | |
| imgsnap/piccheck | Picture Check marks | firestore.rules:151 | yes | yes | listing/picture-check.js:42,89 | Vansh | AS | |
| listingrules/config | Listing rules settings | firestore.rules:146 | yes | yes | listing/listing-rules-tab.js:490,496; R listing/listing-rules.js:2340 | Vansh | AS | |
| listingrules/catalog_{brand} | Kept catalogue reads per brand | firestore.rules:146 | yes | yes | listing/listing-rules.js:2369,2384 | Vansh | AS | |
| listingrules/fixlog | Fix all log | firestore.rules:146 | yes | yes | listing/fix-all.js:635,653 | Vansh | AS | |
| listingrules/seasonlog | Season planner log (keeps old titles) | firestore.rules:146 | yes | yes | listing/season-planner.js:163,178 | Vansh | AS | |
| listingrules/aistyle | Approved AI style guides per product type | firestore.rules:146 | yes | yes | listing/listing-ai.js:1126,1184 (lsGet/lsSave) | Vansh | AS | |
| listingrules/famok_, catok_, ipok_, aplusok_{brand}, aplusstd | "Correct on purpose" marks, A+ standard | firestore.rules:146 | yes | yes | listing/family-check.js:318,330; category-check.js:98,116; ip-guard.js:256,283; aplus-audit.js:321,339,399,417 | Vansh | AS | via lsGet/lsSave (listing-bf.js:68-90) |
| parentnames/{brand} | Hand-set parent names | firestore.rules:193 | yes | yes | listing/listing-rules-tab.js:579,587 | Vansh | AS | |
| audit/{brand} | Listing audit attachment index | firestore.rules:174 | yes | yes | listing/launch.js:123,159 | Vansh | AS | |
| auditmanual/{brand} + auditlaunch/{brand} | Manual parents, launch records | firestore.rules:179, :187 | yes | yes | listing/launch.js:165,173,179,198 | Vansh | AS | |
| audit/sales30 + audit/ppc30 | 30-day sales/PPC kept for launch audit | firestore.rules:174 (wildcard) | yes | yes | listing/launch.js:203,210,309,376 | Vansh | AS | |
| audit/weekly + audit/weeklylog + weeklyrows/{n} | PPC & Organic weekly store plus chunks | firestore.rules:202, :205, :209 | yes | yes | ads/ppc-organic.js:128,142,149,161,164,181; R core/dashboard.js:294,299 | Vishesh | AS | sales/listing screens read WEEKLY through ads code. From 25 Dec 2026 the backend's job `weeksave` saves audit/weekly and weeklyrows too, once the night's reports are in (`backend/src/core/db/weekly-save.ts`; LIVE only with `weekSaved` in `MIRROR_SKIP`) |
| audit/trends | Account Trends saved state | firestore.rules:214 | yes | yes | ads/account-trends.js:58,74 | Vishesh | AS | |
| audit/deals + dealrows/{n} | Deal calendar plus row chunks | firestore.rules:264, :267 | yes | yes | ads/deal-calendar.js:69,85,98,103 (hda.js import saves through saveDeals); R sales/sales-alerts.js:758 | Vishesh | AS | |
| audit/costs | Profit & Margin unit costs | firestore.rules:259 | yes | yes | sales/profit-margin.js:57,70 | Vansh | AS | |
| adsActions/{id} | Search-term change review queue, history | firestore.rules:221 | yes (query + onSnapshot) | yes (set + transaction) | ads/search-terms.js:3411-3491; R ads/ppc-history.js:235 | Vishesh | AS | |
| adsSettings/budget_SP, adsSettings/budget_CPC | The monthly ad budget plan typed on Advertising › Budgets: `{ v, months: { 'yyyy-MM': { plan, by, at } }, up, by }`. Documents of their own, because adsSettings/{brand} is saved whole. The same collection, so the same right and no new rule | firestore.rules:227 | yes | yes | ads/budgets.js | Vishesh | NEW | 23 Dec 2026 |
| adsSettings/brandLock | The switch "One-brand accounts" (Lists & settings): `{ on, up, by }`. Not there or `on` not true: off. The same collection, so the same right and no new rule; the page shows the switch to an admin only, the database does not check that | firestore.rules:227 | yes | yes | ads/search-terms.js | Vishesh | NEW | 24 Dec 2026; switched off |
| adsSettings/{brand} | Search Term Analysis settings | firestore.rules:227 | yes | yes | ads/search-terms.js:380,396; also core/ads-targets.js:31,58,63 (Settings → Brands & ad targets: fallbackTgt / fallbackBe only, every other field kept; Vansh, 21 Dec 2026); ads/targets-box.js (the Targets box, 26 Dec 2026: fallbackTgt / fallbackBe and the new fallbackTacos, the brand's target TACoS, through the same save as Lists & settings; the same right, no new rule) | Vishesh | AS | |
| adsDaypart/{brand} + adsHourly/{brand}_{n} | Dayparting schedule plus hourly report chunks | firestore.rules:235, :239 | yes | yes (+delete) | ads/daypart.js:194,238,241,254 | Vishesh | AS | |
| reimbData/{key}_{n} | Uploaded reimbursement report chunks | firestore.rules:253 | yes | yes (+delete) | reimb/reimb-data.js:116,149,152 | Vishesh | AS | |
| reimbCases/{id} | Reimbursement case records | firestore.rules:247 | yes | yes | reimb/reimb-overview.js:141,167 | Vishesh | AS | |
| bsr/{brand} + bsrweeks/{brand}__{week}, __D{day}, __days, __acts | BSR audit index, weekly/daily snapshots, actions | firestore.rules:375, :378 | yes | yes | listing/bsr-audit.js:56,64,79,219,224,600-669,709,735 | Vansh | AS | |
| salesanalysis/{brand} + sarows/{brand}_{n} | Sales Analysis snapshot plus chunks | firestore.rules:348, :351 | yes | yes | sales/sales-analysis.js:54,61,179,182 | Vansh | AS | |
| history/listing_{day}_{run}-{n} | Listing History log (every listing change) | firestore.rules:126 | yes (query by day) | yes | W listing/listing-send-check.js:473-506 (lhistAdd), listing/listing-history.js:240; R listing/listing-history.js:37, listing/new-listings.js:214 | Vansh | AS | |
| history/lcache_{brand}_{0..9} | Shared saved copy of live listing reads | firestore.rules:126 | yes | yes | listing/listing-saved.js:80,115 | Vansh | AS | |
| history/lsync_state + lsync_{brand}_{n} | Listing sync leader lock, state, shards | firestore.rules:126 | yes | yes | listing/listing-sync.js:109-514 | Vansh | AS | |
| history/bfwait_{brand} | B/F tag waiting list | firestore.rules:126 | yes | yes | listing/listing-bf.js:176,182 | Vansh | AS | |
| history/fixsc, fixwatch, fixstatus, fixseen_{hash} | Fix status watch, summary, per-user seen | firestore.rules:126 | yes | yes | listing/fix-status.js:296-671; R Pricing-API FixStatus.gs:23 (fixstatus) | Vansh | AS | |
| history/fyseats | Follow-the-family seating table | firestore.rules:126 | yes | yes | listing/family-format.js:579,687 | Vansh | AS | |
| history/fftpl_{pt}_{n}, fftpl_index, ffdraft_{me} | Flat-file templates (bytes), index, drafts | firestore.rules:126 | yes | yes | listing/flat-file.js:386-430,1915,1922 | Vansh | AS | |
| history/forecast + history/forecast_stock | Forecast settings plus fresh-stock lock | firestore.rules:126 | yes | yes | sales/forecast.js:50,506,513,1116,1166,1168 | Vansh | AS | |
| history/salesalerts | Sales Alerts dismiss/snooze/settings | firestore.rules:126 | yes | yes | sales/sales-alerts.js:59,716,727 | Vansh | AS | |
| history/adsmarks | Ads suggestions postponed or removed (who, when) | firestore.rules:126 | yes | yes (merge, +transaction) | ads/ads-marks.js; R ads/today.js, ads/search-terms.js, ads/inv-guard.js | Vishesh | AS | NEW here (23 Dec 2026) |
| history/adstoday | The Today page's list of the day (kinds, counts and money only) | firestore.rules:126 | yes | yes | ads/today.js | Vishesh | AS | NEW here (23 Dec 2026); written by whoever opens Today. The server makes its own every night, in the cache `adTodayList` (never this document); the page opens on the newer |
| history/tasknames, task_{day}_{rand}, taskseen_{hash} | Action Tracker names, tasks, seen | firestore.rules:126 | yes (query kind=task) | yes (+transaction) | sales/tasks.js:88-173,717,722 | Vansh | AS | |
| history/returns_{brand}_{n} | Uploaded returns report chunks | firestore.rules:126 | yes (query kind=returns) | yes (+delete) | sales/returns.js:99,122,124 | Vansh | AS | |
| creatorOrders/{ref} | Content-creator gift orders | firestore.rules:304 | — | yes (REST) | Pricing-API CreatorOrders.gs:116 | ERP (not Sellora) | AS | |
| repl/*, replrows, replslim(rows), replshop(rows) | Replenish snapshot plus chunks | firestore.rules:408-440 | — | yes (REST) | Pricing-API ReplSnap.gs:297-305, SupaJob.gs:133 | ERP (not Sellora) | AS | |
| shopify_cache/{doc} + shopify_cache_days/{doc} | Shared copy of Shopify orders | firestore.rules:290, :294 | — | yes (REST) | Pricing-API ShopifyCache.gs:123-257, SupaJob.gs:133 | ERP (not Sellora) | AS | ShopifyCache not installed |
| fabricrush-inventory project (inv/ship/cat/ord) | Separate Firebase project for inventory | (other project) | yes | yes (REST) | Pricing-API InvSync.gs:61 (W), FriBooks.gs/ReplSnap.gs (R) | ERP (not Sellora) | AS | FriBooks feeds Sellora's nightly/sales reads |
| All top-level collections (both projects) | Firestore → Supabase mirror read | — | yes | no | Pricing-API SbMirror.gs:102-113 | ERP (not Sellora) | AS | |
| Rules-only ERP blocks | audit/shoporders, prod/orders, prodorders, prod/notes, shop/imported, shopimp, audit/skumeta, audit/skuloc, config/replapi, repl/projoverride, repl_india, repl_inprod, po, packlist, b2bimg | firestore.rules:279, 332-369, 386, 415, 449-473 | — | — | not used by Pricing-App/src/app | ERP (not Sellora) | AS | the rules file is in Pricing-App but serves the ERP |
| RTDB pt_perms/{email with dots→commas} | Factory RTDB copy of each person's rights | core/rights-mirror.js:20,34-41 | no | yes (REST PUT/DELETE) | core/rights-mirror.js | Vansh | AS | only RTDB path Sellora touches; Pricing-App/database.rules.json governs it |

## 7. Browser stores

localStorage unless the Kind column says otherwise.

| Item (key / db) | Kind | What it is (≤12 words) | Where | Owner | Status |
|---|---|---|---|---|---|
| selloraTheme | localStorage | Light/dark choice | core/theme.js:11 | Vansh | AS |
| navShut | localStorage | Sidebar closed on wide screens | core/nav.js | Vansh | AS |
| selloraDashBrand, selloraDashFx, selloraDash.v4, selloraDashNlDays | localStorage | Dashboard brand, ✨ effects, cached figures, new-listing days | core/dashboard.js:34 | Vansh | AS |
| selloraDash.v3, .v2, selloraDashConfetti | localStorage (removed) | Old dashboard keys, deleted on load | core/dashboard.js:113 | Vansh | retire |
| staWin | localStorage | Search-term window (7/14/30/60) | ads/search-terms.js:155; ads/ngram.js | Vishesh | AS |
| staSettings | localStorage | Search Term Analysis settings (local copy) | ads/search-terms.js:373 | Vishesh | AS |
| staStatOpen | localStorage | Stats box open/closed | ads/search-terms.js:2356 | Vishesh | AS |
| adsMarks | localStorage | Postponed / removed ads suggestions the shared store refused | ads/ads-marks.js | Vishesh | AS |
| staReview | localStorage | Review queue kept locally if rule missing | ads/search-terms.js:3405; ads/ppc-history.js:243 | Vishesh | AS |
| cbFull | localStorage | Campaign builder: the campaign being set by hand, kept as typed | ads/full.js | Vishesh | NEW |
| staPlan | localStorage | Search-term plan | ads/search-terms.js:4217 | Vishesh | AS |
| stSize | localStorage | Search-terms page size | ads/search-terms.js | Vishesh | AS |
| ngCpFloor, ngSize | localStorage | N-gram floor and page size | ads/ngram.js | Vishesh | AS |
| ppchSize | localStorage | PPC history page size | ads/ppc-history.js:552 | Vishesh | AS |
| selloraDeviceId, selloraDeviceName, selloraPerson | localStorage | This device and who is making changes | ads/ppc-history.js:28 | Vishesh | AS |
| pxState2 | localStorage | PPC (new) remembered choices | ads/ppc-new.js:59 | Vishesh | AS |
| pxAmzParents | localStorage | PPC (new) Amazon parents copy, 7-day TTL | ads/ppc-new.js:861 | Vishesh | AS |
| pxCats | localStorage | Product Performance: Amazon product types (ASIN list per type) | ads/ppc-new.js pxCatFill | Vishesh | AS |
| pxMovedOpen | localStorage | Product Performance: What moved, open or shut | ads/ppc-new.js pxMovedSet | Vishesh | AS |
| rbPrefs | localStorage | Reimbursement overview prefs | reimb/reimb-overview.js:42 | Vishesh | AS |
| reimbCases, reimbCasesSample | localStorage | Case records kept in this browser (local/sample) | reimb/reimb-overview.js:48 | Vishesh | AS |
| rbClaimPrefs | localStorage | Claim screen prefs | reimb/reimb-claim.js:29 | Vishesh | AS |
| rbShipPrefs | localStorage | Shipment screen prefs | reimb/reimb-ship.js:39 | Vishesh | AS |
| sellora.aplusMods.v1 | localStorage | A+ module reads kept | listing/aplus-audit.js:92 | Vansh | AS |
| bsxBrand | localStorage | BSR decide brand choice | listing/bsr-decide.js:47 | Vansh | AS |
| sellora.cl.tab.{email} | localStorage | Create Listing last tab per person | listing/create-wizard.js:36 | Vansh | AS |
| fcCat1, fcReads1 | localStorage | Family check catalog reads plus reads | listing/family-check.js:38,41 | Vansh | AS |
| sellora.fixseen_{hash}, sellora.fsopen.fixseen_{hash} | localStorage | Fix status seen items, panel open | listing/fix-status.js:293 | Vansh | AS |
| sellora.ff.round, sellora.ff.bysize.{pt} | localStorage | Flat-file round-size choice, per-size memory | listing/flat-file.js:495,1453 | Vansh | AS |
| sellora.imgclip | localStorage | Image Manager clipboard | listing/image-manager.js:2277 | Vansh | AS |
| sellora.imgstock | localStorage | Image Manager "Stock > 0 only" switch | listing/image-manager.js:410 | Vansh | AS |
| sellora.imgdensity | localStorage | Image Manager density | listing/image-manager.js:1430 | Vansh | AS |
| sellora.imgdims2 | localStorage | Picture id → measured width/height | listing/image-quality.js:27 | Vansh | AS |
| auditShipLead | localStorage | Launch audit ship lead time | listing/launch.js | Vansh | AS |
| sellora_ai_ready | sessionStorage | AI status answer for the session | listing/listing-ai.js:48 | Vansh | AS |
| sellora.ls.{coll}/{id} | localStorage | Local copy of sync/saved docs (test site, refused) | listing/listing-bf.js:51 | Vansh | AS |
| selloraWsLive | localStorage | Workspace live reads, kept 1 day | listing/listing-workspace.js:32 | Vansh | AS |
| selloraPicCheck | localStorage | Picture Check marks if shared write refused | listing/picture-check.js:14 | Vansh | AS |
| selloraOptView, selloraSeasonHelp | localStorage | Optimiser pill; season "How it works" folded | listing/season-planner.js:24,25 | Vansh | AS |
| foBrand, foStock, forecast.v1 | localStorage | Forecast brand, stock, local settings copy | sales/forecast.js:51 | Vansh | AS |
| alBrand, salesAlerts.v1 | localStorage | Sales Alerts brand, local settings copy | sales/sales-alerts.js:60; sales/forecast.js | Vansh | AS |
| yoy.brand, yoy.chan, yoy.period, yoy.trend | localStorage | Live vs LY choices | sales/live-yoy.js | Vansh | AS |
| sdxMode, sdTablesOpen | localStorage | Sales charts mode, tables open | sales/sales-charts.js:40,43 | Vansh | AS |
| sd.daily.v1 | localStorage | Sales dashboard daily cache copy | sales/sales-dashboard.js:52 | Vansh | AS |
| viAi.v1, viOpen | localStorage | Claude weekly summaries kept, box open | sales/sales-insight.js:42,386 | Vansh | AS |
| tkBrand, tkWw, sellora.taskseen_{hash} | localStorage | Action Tracker brand, view, seen tasks | sales/tasks.js:716 | Vansh | AS |
| sellora-cache / store `c` | IndexedDB | baCache: browser copy of every ?cache= answer | sales/brand-analytics.js:66 | Vansh | AS |
| selloraListingMatch / store `copy` (key v1) | IndexedDB | ListingMatch cache copy | listing/listing-match.js:57 | Vansh | AS |
| sellora-create / store `draft` | IndexedDB | Create Listing draft | listing/create-listing.js:38 | Vansh | AS |
| selloraDaypart / stores `hourly`, `sched` | IndexedDB | Dayparting hourly data plus schedules (local) | ads/daypart.js:54 | Vishesh | AS |
| selloraReimb / store `uploads` | IndexedDB | Reimbursement uploads when local | reimb/reimb-data.js:27 | Vishesh | AS |
| selloraReimbFiles / store `files` | IndexedDB | Invoice / proof-of-delivery files | reimb/reimb-ship.js:822 | Vishesh | AS |

(A line that groups several keys counts as one row: 48 rows cover 71 keys and databases.)

## 8. Uploads

| Item | What is uploaded | Where (file:line) | Ends up in | Owner | Status | Notes |
|---|---|---|---|---|---|---|
| Image Manager picture | JPEG/PNG/TIFF/GIF (picker, drag-drop, Replace) | listing/image-manager.js:1951,1995,2013,2046,2057,2139-2144; src/index.html:2849 (#imFile2) | POST limg=upload → Drive folder "Sellora - Amazon listing images" (Script Property LIMG_FOLDER_ID, ListingImages.gs:388-427), public link, then limg=patch to Amazon | Vansh | AS | batch 10: the new backend stores it in Supabase Storage (`STORAGE_BUCKET`; test: `listing-images-test`, migration 0007) — SHADOW, switches with `limg:patch` |
| Listing Errors bulk file | .xlsx/.csv of filled-in attribute cells | listing/listing-errors.js:582; listing/listing-content.js:448-455 (lcUpload); src/index.html:2868 | Read in browser only; differences sent as lfix patches to Amazon | Vansh | AS | file not stored |
| Flat-file template | Amazon .xlsm/.xlsx template | listing/flat-file.js:315,2058,2225; listing/create-wizard.js:184,432 (drop) | Firestore history/fftpl_{pt}_{n} (deflated bytes) + history/fftpl_index | Vansh | AS | |
| Stock file | Manager's replenishment .xlsx | listing/stock-import.js:68,259,304 | Browser memory only (fills Create Listing step 3) | Vansh | AS | |
| Listing audit backup | JSON backup (kind listing-audit) | listing/launch.js:1276-1315; src/index.html:910 (#aFile) | Merged, then Firestore audit/{brand}, auditmanual/{brand}, auditlaunch/{brand} | Vansh | AS | |
| Returns report | FBA customer returns .txt/.csv/.tsv | sales/returns.js:446,559-566 | Firestore history/returns_{brand}_{n} | Vansh | AS | until Returns.gs writes cache "returns" |
| Profit & Margin costs | Unit costs CSV | sales/profit-margin.js:457-473; src/index.html:2616 (#pfImpFile) | Firestore audit/costs | Vansh | AS | |
| Live vs LY "By product" ad reports | SP/SD/SB monthly ad reports .csv/.xlsx/.txt | public/products.js:264,292-297; sales/live-yoy.js:686-687 | POST lads=put → SalesLive.gs liveAdsPut_ (:541) → cache tabs monthAds (+ adsDay) | Vansh | SHADOW (batch 9) | lads=drop removes; switches only together with liveSnapshotJob |
| Deal Calendar import | Deals CSV | ads/deal-calendar.js:218-227; src/index.html:2716 (#dFile) | Firestore audit/deals + dealrows/{n} | Vishesh | AS | |
| HDA import | Deal/discount history CSV | ads/hda.js:490-506,637-665; src/index.html:3013 (#hdaImpFile) | Added to deals, saveDeals → audit/deals + dealrows | Vishesh | AS | |
| Dayparting hourly report | SP campaign report, hourly, CSV/.xlsx | ads/daypart.js:151-152,712,735,938 | Firestore adsHourly/{brand}_{n} (dpSaveHourly :238); IndexedDB selloraDaypart locally | Vishesh | AS | |
| Reimbursement Amazon reports | .txt/.csv/.tsv (payouts, ledger, shipment contents) | reimb/reimb-overview.js:547,554,560-571,982 → reimb/reimb-data.js:149 | Firestore reimbData/{key}_{n}; IndexedDB selloraReimb when local | Vishesh | AS | until backend caches reimbPaid/Ledger/Inbound exist |
| Reimbursement invoice / POD | PDF/images, multiple | reimb/reimb-ship.js:699-700,849,1020 | IndexedDB selloraReimbFiles (this browser only) | Vishesh | AS | |
| Shopify orders import dialog | CSV (#soImpFile) | src/index.html:2409 | **unclear**: no handler in Pricing-App/src/app | ERP (not Sellora) | AS | looks like leftover ERP markup |

## 9. Timers and schedules

| Item | What it is (≤12 words) | Where | Schedule | Owner | Status | Notes |
|---|---|---|---|---|---|---|
| nightlyTick | Nightly pipeline worker | Pricing-API/Nightly.gs:279 (installNightly) | every 10 min; fresh pass after 5:00 script time | Vishesh | SHADOW (13a: weekly, adsAsk, adsGet, sess; 11a: daily, shop) | batch 13a (8 Dec): job `nightly` (`backend/src/modules/ads/timers`), every 10 min, only when LIVE; by hand `npm run adsjobs` (side runs, `side_` names); batch 11a (9 Dec): its daily + shop steps; not live until the ERP builds shopSku itself — the hold `NIGHTLY_ERP_BUILDS_SHOPSKU` in `nightly.ts` (docs/runbook.md "Ads timers") |
| v2Tick | Second nightly worker (v2_* caches) | Pricing-API/V2Nightly.gs:411 (installV2Nightly) | every 10 min | Vishesh | SHADOW (13b) | batch 13b (8 Dec): job `v2` (`backend/src/modules/ads/timers/v2.ts`), every 10 min, only when LIVE; a round a day after 05:00 once the main nightly has started today, never while it is in a heavy step; by hand `npm run adsjobs -- v2` (side runs, `side_` names, only after Apps Script's v2 round that day); goes live the same day as the nightly (docs/runbook.md "Ads timers") |
| nightlysales | The sales halves of nightlyTick and v2Tick (daily, weekly, dailyAsin, v2_weekly, v2_dailyAsin) | NEW here (Nightly.gs daily + weekly, V2Nightly.gs orders) | every 10 min; a pass after 5:00 script time and one after the US day | Vishesh | SHADOW (switch 2) | 2 Jan 2027: `backend/src/modules/ads/timers/nightly-sales.ts`, from Sellora's own orders, no Amazon call; LIVE once its five names are in `MIRROR_SKIP` (docs/fill-listing.md "Sales from Amazon") |
| matchTick | AmazonMatch day totals | Pricing-API/AmazonMatch.gs:81 (matchSetup) | every 10 min | Vishesh | SHADOW (13c) | split 21 Dec into job `matchbiz` (`matchBiz`, `MATCH_BIZ_STATE`) and job `match` (`matchAds`); batch 13c (8 Dec): job `match` (`backend/src/modules/ads/timers/match.ts`), every 10 min, a pass a day after 14:00, only when LIVE; by hand `npm run adsjobs -- match` (side runs, `side_` names, only once Apps Script's pass of the day has gone quiet, never a first fill); can move on its own; copy `MATCH_STATE` on switch day (docs/runbook.md "Ads timers") |
| entTick | Ads entities read | Pricing-API/AdsEntities.gs:146 (entSetup) | daily at 7 and 19 (ENT_HOURS) | Vishesh | SHADOW (13d) | batch 13d (8 Dec): job `ent` (`backend/src/modules/ads/timers/ent.ts`), at 07:00 and 19:00 India time, only when LIVE; by hand `npm run adsjobs -- ent` (side runs, `side_adEntities`, only once Apps Script's latest 07:00 / 19:00 read is in); can move on its own, no state to copy (docs/runbook.md "Ads timers") |
| decStart | Starts the AdsDecide pass | Pricing-API/AdsDecide.gs:95 (decSetup) | daily at 15 (DEC_START_HOUR) | Vishesh | SHADOW (13d) | batch 13d (8 Dec): folded into job `dec` — its first tick at or after 15:00 on a new day starts the pass (no scheduler change) |
| decTick | AdsDecide work, on only while a pass runs | Pricing-API/AdsDecide.gs:185 (decTimerOn_) | every 10 min | Vishesh | SHADOW (13d) | batch 13d (8 Dec): job `dec` (`backend/src/modules/ads/timers/dec.ts`), every 10 min all day, idle unless a pass is due or running, only when LIVE; by hand `npm run adsjobs -- dec` (side runs, `side_` names, only once Apps Script's pass of the day has gone quiet); can move on its own; copy `DEC_STATE` when switching after that day's pass (docs/runbook.md "Ads timers") |
| lmTick | ListingMatch reads | Pricing-API/ListingMatch.gs:243 (lmSetup), :1581 (lmTimer_) | every 10 min (5 during a full pass; LM_TIMER_MIN) | Vishesh | SHADOW (12a) | batch 12a (moved to Vishesh 9 Dec), in 5 parts. 12a-1 (10 Dec): the shell, `backend/src/modules/listing/timers/lm.ts` (job `lm`, scheduled every 5 min, a run only on `LM_TIMER_MIN`'s minutes; by hand `sellora adsjobs lm`, `--reset` = lmRunNow, `--aplus-now` = lmAplusNow; side runs write `side_` names only). 12a-2 (10 Dec): the reports and the SKU list (`lm-reports.ts`; `GET_MERCHANTS_LISTINGS_FYP_REPORT` on the read-only list). 12a-3 (10 Dec): Listings Items and Catalog (`lm-read.ts`; `searchListingsItems` on the read-only list). 12a-4 (10 Dec): writing the caches, the part tabs and `lmMeta`, and the end of a full pass (`lm-write.ts`; no Amazon call; a tab of an older layout is kept, not deleted: `sellora.cache_doc` has no delete). 12a-5 (11 Dec), **SHADOW**: the light pass (`lm-light.ts`) and the daily A+ read (`lm-aplus.ts`; `searchContentDocuments` on the read-only list); every part is built; a side run goes only once Apps Script's latest due full pass has finished (its `lmMeta`), `sellora adsjobs lm --reset --until-done`; `tools/parity.ts --side batch-12a`; switch day in docs/runbook.md ("lm"): on the same day as `apmTick` (12b) and `aiLearnStyleTick` (12d) or after them (they read `lmMeta`, the part tabs and `lmAplus_<b>` from Apps Script's spreadsheet); copy `LM_STATE`; `MIRROR_SKIP=lmMeta,lmAplus_SP,lmAplus_CPC`. README `listing/timers/lm-README.md` |
| apmTick | A+ modules daily read | Pricing-API/AplusModules.gs:33 (apmInstall) | every 15 min | Vansh | SHADOW | batch 12b (10 Dec): `backend/src/modules/listing/timers/apm.ts` (job `apm`, `sellora adsjobs apm`; lease `job:apm`; `APM_STATE`). Live only when `lmAplus_Mods_SP` and `lmAplus_Mods_CPC` are in `MIRROR_SKIP`; until then a run by hand writes `side_` copies, after Apps Script's module read of the day. Checked against the .gs, tick by tick. Parity `--side batch-12b` |
| kwsTick | Bestseller keyword scout | Pricing-API/KeywordScout.gs:305 (kwsInstall) | hourly; runs every 7 days | Vansh | SHADOW | batch 12c-1 (11 Dec): `backend/src/modules/listing/timers/kws.ts` (job `kws`, `sellora adsjobs kws`; lease `job:kws`; `KWS_STATE`, `KWS_EXTRA`; `--extra-paste`). Live only when `kwScout` is in `MIRROR_SKIP`; until then a run by hand writes `side_` copies, only while Apps Script's scout is not running (`?kwscout=status`). Checked against the .gs, tick by tick. Parity `--side batch-12c` |
| kwsKick | One-off "Run now" scout | Pricing-API/KeywordScout.gs:230 (kwsAsk_) | after 1 s, once | Vansh | SHADOW | batch 12c-2 (11 Dec): `services.kick('kws', 1000)` → `Scheduler.kick` (core/jobs/scheduler.ts): job `kws` once, through the runner and its lease; only with TIMERS=1 and kws live, else the hourly tick starts the run |
| aiLearnStyleTick | AI style learning chain | Pricing-API/ListingAI.gs:875 (aiStyleTrigger_) | after 60 s, chained | Vansh | SHADOW | batch 12d (11 Dec): `backend/src/modules/listing/timers/style.ts` (job `style`; `sellora adsjobs style --start --spend-ok`; lease `job:style`; `AI_STYLE_STATE`). The chain = `againInMs` → `Scheduler.kick` (TIMERS=1 and live only); Sellora only: an hourly check resumes a lost chain (last step > 10 min old). Live only when `lmAiStyle` and `lmAiStyleWork` are in `MIRROR_SKIP`. Checked against the .gs with a stand-in Claude, step by step. No parity (it costs money) |
| fixStatusDaily | "Still not fixed" daily mail | Pricing-API/FixStatus.gs:96 (fixStatusInstall) | daily at FIX_STATUS.hour | Vishesh | retire | **skip: not ported** — header: NOT DEPLOYED (checked again 9 Dec) |
| returnsTick | FBA returns into cache "returns" | Pricing-API/Returns.gs:87 (returnsInstall) | every 15 min, works after hour 6 | Vishesh | retire | **skip: not ported** — header: NOT DEPLOYED YET (checked again 9 Dec, batch 11) |
| liveSnapshotJob | Live snapshot sheet, months, MSI, publish | Pricing-API/SalesLive.gs:424 (liveSnapshotSetup) | every 15 min | Vishesh | SHADOW (11b) | batch 11b, in 5 parts. 11b-1 (10 Dec): the shell, `backend/src/modules/sales/timers/job.ts` (`sellora adsjobs live`; held by `LIVE_PAGE_READS_SELLORA`), and the store for `sellora.live_snapshot` (`core/db/live-snapshot.ts`). 11b-2 (10 Dec): the ad parts, `timers/ads.ts` (`LIVE_ADS_<b>`, `LIVE_ADSB_<b>`, `adsDay`); `state:copy LIVE_ADS_SP --side` …. 11b-3 (10 Dec): the snapshot's parts, `timers/snapshot.ts` (Vansh's `liveYoy_` / `liveRange_` / `liveHist_` reused; `liveShopCpcTick_` → `shopCPC`, `liveRecentTick_` → `recent`). 11b-4 (10 Dec): `timers/months.ts` (`liveMonthsTick_` → `monthWip`, `monthAsin`, read from `sellora.orders`; the months copy → row `months`, `LIVE_MONTHS_STAMP`) and `timers/amz.ts` (MSI → `amzPage`, `amzWip`). 11b-6 (11 Dec): `inv` from Sellora's copy of the ERP's stock (`sellora.erp_stock`, decision B done). Every part is built. 11b-5 (10 Dec): side runs only in Apps Script's quiet gap (`?cache=recent` written 4–8 minutes ago, before every run), `sellora adsjobs live --reset --until-done`; `tools/parity.ts --side batch-11`; switch day in docs/runbook.md (with the page, `live:*` and `lads:*`, after the freeze). 12-0 (10 Dec): the gap also needs Apps Script's `amzWip` and `monthWip` (written after `recent`) unchanged for 2 minutes |
| reimbPaid (job) | Amazon's Reimbursements report → cache reimbPaid | backend/src/modules/reimbursement/jobs.ts | daily at 06:00 IST, only when TIMERS = 1 and its name is in MIRROR_SKIP (19 Dec, docs/fill-listing.md) | Vishesh | NEW | batch 14; by hand: `npm run reimb` |
| reimbLedger (job) | Inventory Ledger (Adjustments, Receipts) → cache reimbLedger | backend/src/modules/reimbursement/jobs.ts | daily at 07:00 IST, only when TIMERS = 1 and its name is in MIRROR_SKIP (19 Dec, docs/fill-listing.md) | Vishesh | NEW | batch 14 |
| reimbInbound (job) | FBA inbound shipments → cache reimbInbound | backend/src/modules/reimbursement/jobs.ts | daily at 08:00 IST, only when TIMERS = 1 and its name is in MIRROR_SKIP (19 Dec, docs/fill-listing.md) | Vishesh | NEW | batch 14 |
| invTick | FabriCrush Inventory sync | Pricing-API/InvSync.gs:770 (invInstall) | every 10 min | ERP (not Sellora) | AS | |
| invKick | One-off inventory sync kick | Pricing-API/InvSync.gs:217 (invKickSoon_) | after N ms, once | ERP (not Sellora) | AS | |
| mcfStart | Starts MCF tracking pass | Pricing-API/McfTrack.gs:298 (mcfSetup) | daily at 3 (MCF_HOURS) | ERP (not Sellora) | AS | |
| mcfTick | MCF tracking work | Pricing-API/McfTrack.gs:334 (mcfStart) | every 10 min while running | ERP (not Sellora) | AS | |
| shopCacheTick | Shopify orders to Firestore copy | Pricing-API/ShopifyCache.gs:299 (shopCacheInstall) | every 5 min, 8 AM–10 PM IST | ERP (not Sellora) | AS | header: NOT installed |
| sbMirrorAll | Firestore → Supabase full mirror chain | Pricing-API/SbMirror.gs:126 | after 60 s, chained | ERP (not Sellora) | AS | |
| SupaJob pushBack | Supabase → Firebase copy-back | Pricing-API/SupaJob.gs (header) | "every minute" | Vishesh | AS | **unclear**: no Apps Script trigger in this repo; runs outside Pricing-API |
| selloraLiveTick | Amazon sales/ads, Shopify, Meta → Supabase | Sellora-Backend/src/index.ts:18-20 | every 10 minutes (onSchedule, PT) | Vansh | AS | |
| sellora-hosting.yml | Check + deploy Sellora pages | .github/workflows/sellora-hosting.yml:13-17 | on push (main, preview/**), manual; **no cron** | Vishesh | AS | |
| sellora-backend.yml | Test + deploy Sellora-Backend | .github/workflows/sellora-backend.yml:16-22 | on push / PR, manual; **no cron** | Vansh | AS | |
| replenish-hosting.yml cron | Replenish twice-daily release | .github/workflows/replenish-hosting.yml:23-25 | 07:47 and 13:17 UTC | ERP (not Sellora) | AS | does not touch Sellora |
| version check | Looks for a newer deployed Sellora | Pricing-App/src/app/core/version-check.js:43 | every 3 min plus on tab focus | Vansh | AS | |
| dashWatch | Recomputes dashboard sources whose inputs changed | core/dashboard.js:328 | every 2 s (in memory) | Vansh | AS | |
| bsrDaily starter | Daily BSR snapshot from the first BSR user's browser | listing/bsr-audit.js:640-650, 614 | polls until signed in, then once a day (lock in bsrweeks/__days) | Vansh | AS | |
| fcCheckNewer | Family check: newer snapshot saved? | listing/family-check.js:838 | every 5 min while pane on | Vansh | AS | |
| fsRefresh | Fix status refresh (fixwatch/fixstatus) | listing/fix-status.js:676 | every 30 s when visible | Vansh | AS | |
| lmRefresh | Newer ListingMatch pass? (lmMeta) | listing/listing-match.js:166 | every 15 min when visible (LM_CHECK_MS) | Vansh | AS | |
| lmMinute | Re-applies ListingMatch when ok-state changes | listing/listing-match.js:975 | every 60 s | Vansh | AS | |
| lyBeat / lyCycle | Listing sync leader heartbeat plus 2-hour cycle | listing/listing-sync.js:114, 32-37, 160 | beat 30 s; cycle every 2 h, 9 AM–7 PM | Vansh | AS | |
| kwScoutPoll | Polls scout status after Run now | listing/kw-win.js:195,218 | every 60 s, at most 20 times | Vansh | AS | |
| live YoY reload | Reloads today's live figures | sales/live-yoy.js:69 | every 5 min while tab open | Vansh | AS | |
| task bell | Re-reads tasks for the bell | sales/tasks.js:756 | every 5 min when visible | Vansh | AS | |
| forecast fresh stock | Auto stock pull if older than 24 h, lock plus poll | sales/forecast.js:1116 (FO_RS) | poll 20 s, beat 10 min, while pulling | Vansh | AS | |
| report polls (on demand) | Wait for Amazon reports | ads/ppc-organic.js:722 (W_POLL_MS 15 s); listing/launch.js:297 (PPC_POLL_MS 15 s) | every 15 s while waiting | Vishesh (ppc-organic) / Vansh (launch) | AS | |

## 10. Sheets cache tabs

Spreadsheets are named by their Script Property (no IDs): **CACHE_SHEET_ID** = main nightly cache (Nightly.gs cacheSheet_ :38). **ADS_CACHE_ID** = "Sellora Ads Cache" (AdsEntities.gs adsBook_ :81). **LM_CACHE_ID** = "Sellora Listing Cache" (ListingMatch.gs lmBook_ :125). Route: `Code.gs:217-226`. ADS_TABS names go to adsCacheRead_, `^lm(Meta$|Listings_|Catalog_|Aplus_)` goes to lmCacheRead_, and everything else goes to cacheRead_. The frontend reads through `baCall({cache})` (sales/brand-analytics.js:22-25, browser copy in IndexedDB sellora-cache) or `lmNet` (listing/listing-match.js:44, always from the network).

| Tab | What it is (≤12 words) | Spreadsheet | Written by | Read by (Sellora frontend) | Owner | Status | Notes |
|---|---|---|---|---|---|---|---|
| daily | Day totals per brand + SHOP, ~800 days | CACHE_SHEET_ID | Nightly.gs:756 (nPhaseShop_) | ads/account-trends.js:265, ads/ads-numbers.js:228, ads/ppc-new.js:346, sales/sales-alerts.js:735, sales/sales-check.js:662,673, sales/sales-dashboard.js:101,125 | Vishesh | SHADOW | also read by SalesLive, OrderAudits; batch 11a: also built here by the nightly's shop step as `side_daily` (by hand) until the nightly's switch day; `tools/parity.ts --side batch-11a` |
| weekly | Per-ASIN week units/revenue (Orders) | CACHE_SHEET_ID | Nightly.gs:504 | ads/ppc-organic.js:236 | Vishesh | SHADOW | batch 13a: also built here by the nightly as `side_weekly` (by hand) until its switch day; `tools/parity.ts --side` |
| dailyAsin | Per-ASIN per-day units, 45 days | CACHE_SHEET_ID | Nightly.gs:505 | ads/ppc-organic.js:347, sales/sales-insight.js:329 | Vishesh | SHADOW | batch 13a: also built here by the nightly as `side_dailyAsin` (by hand) until its switch day; `tools/parity.ts --side` |
| ads | Ad spend/sales per day per brand | CACHE_SHEET_ID | Nightly.gs:898 | ads/account-trends.js:265, ads/ads-numbers.js:228, sales/sales-check.js:672 | Vishesh | SHADOW | batch 13a: also built here by the nightly as `side_ads` (by hand) until its switch day; `tools/parity.ts --side` |
| adsAsin | SP ads per ASIN per week | CACHE_SHEET_ID | Nightly.gs:899 | ads/ppc-organic.js:285, sales/sales-check.js:675 | Vishesh | SHADOW | batch 13a: also built here by the nightly as `side_adsAsin` (by hand) until its switch day; `tools/parity.ts --side` |
| adsAsinDay | SP ads per ASIN per day | CACHE_SHEET_ID | Nightly.gs:900 | ads/ppc-organic.js:361, sales/sales-alerts.js:749 | Vishesh | SHADOW | batch 13a: also built here by the nightly as `side_adsAsinDay` (by hand) until its switch day; `tools/parity.ts --side` |
| srchTerm | 30-day search terms | CACHE_SHEET_ID | Nightly.gs:901 | ads/ads-health.js:135, ads/search-terms.js:429, listing/kw-win.js:391 | Vishesh | SHADOW | also ListingOptimiser.gs; batch 13a: also built here by the nightly as `side_srchTerm` (by hand) until its switch day; `tools/parity.ts --side` |
| targeting | 30-day targets | CACHE_SHEET_ID | Nightly.gs:902 | ads/ads-health.js:143, ads/search-terms.js:429 | Vishesh | SHADOW | batch 13a: also built here by the nightly as `side_targeting` (by hand) until its switch day; `tools/parity.ts --side` |
| adGroup | 30-day ad groups / advertised products | CACHE_SHEET_ID | Nightly.gs:903; SearchTerms.gs:263,288 (agNow) | ads/ads-charts.js:969, ads/search-terms.js:429, listing/kw-win.js:406 | Vishesh | SHADOW | also ListingOptimiser.gs; batch 13a: also built here by the nightly as `side_adGroup` (by hand) until its switch day; `tools/parity.ts --side` |
| placement | 30-day placement report | CACHE_SHEET_ID | Nightly.gs:904 | ads/placement.js:80 | Vishesh | SHADOW | batch 13a: also built here by the nightly as `side_placement` (by hand) until its switch day; `tools/parity.ts --side` |
| sessions | Sessions/page views per ASIN week | CACHE_SHEET_ID | Nightly.gs:992,1031 | ads/ads-charts.js:1076, ads/ppc-organic.js:314 | Vishesh | SHADOW | batch 13a: also built here by the nightly as `side_sessions` (by hand) until its switch day; `tools/parity.ts --side` |
| shopSku, shopSkuCPC | Shopify per-SKU sold/left | CACHE_SHEET_ID | Nightly.gs:812 (shopSkuBuild_) | none (Replenish-App reads) | ERP (not Sellora) | AS | |
| matchBiz | Seller Central day totals | CACHE_SHEET_ID | AmazonMatch.gs:294 | ads/account-trends.js:159 (also via tMatchEnsure in sales/sales-check.js) | Vishesh | SHADOW | owner settled 8 Dec (ads); batch 13c: also built here by `match` as `side_matchBiz` (by hand, starting from the mirror's copy) until its switch day; `tools/parity.ts --side batch-13c`. Since 21 Dec built by its own timer `matchbiz` (the split), `--side batch-13c-biz`; "Sales from Amazon" switch 1 puts it in `MIRROR_SKIP` on the test server (docs/fill-listing.md) |
| matchAds | Ads console day totals | CACHE_SHEET_ID | AmazonMatch.gs:295 | ads/account-trends.js:163, sales/sales-check.js (via tMatchEnsure) | Vishesh | SHADOW | owner settled 8 Dec (ads); batch 13c: also built here by `match` as `side_matchAds` (by hand, starting from the mirror's copy) until its switch day; `tools/parity.ts --side batch-13c` |
| kwScout | Bestseller keyword scout results | CACHE_SHEET_ID | KeywordScout.gs:292 | listing/kw-win.js:130 | Vansh | SHADOW | batch 12c-1: written by job `kws` once it is live (`cache_doc`, store `main`); the mirror's copy until then |
| returns | FBA customer returns | CACHE_SHEET_ID | Returns.gs:79 | sales/returns.js:190 | Vansh | AS | writer NOT DEPLOYED YET; uploads used meanwhile |
| recent | Last days live top-up per brand | CACHE_SHEET_ID | SalesLive.gs:356 | none (backend: SalesLive.gs:336,375) | Vishesh | SHADOW | batch 11b: also built here by the live job as `side_recent` (by hand, in Apps Script's quiet gaps) until its switch day; `tools/parity.ts --side batch-11` |
| shopCPC | CPC Shopify store days | CACHE_SHEET_ID | SalesLive.gs:323 | none (backend: SalesLive.gs:309,373) | Vishesh | retire (19 Dec 2026, Vansh: no Shopify — a deliberate change) | was batch 11b (`side_shopCPC`); new Sellora no longer builds it: the live job has no `shopCpc` part and `--side batch-11` no longer compares it |
| adsDay | Daily ad archive for live page | CACHE_SHEET_ID | SalesLive.gs:273,571,586 | none (backend) | Vishesh (the live job) · Vansh (`lads:*`) | SHADOW | batch 11b: also built here by the live job as `side_adsDay` (by hand) until its switch day, the same day as `lads:*`; `tools/parity.ts --side batch-11` |
| monthAsin, monthWip | Month-by-product report plus work in progress | CACHE_SHEET_ID | SalesLive.gs:525-529 | none (served by ?live=months) | Vishesh | SHADOW | batch 11b: also built here by the live job as `side_monthAsin` / `side_monthWip` (by hand: `--reset` for a pass of Sellora's own orders) until its switch day; `tools/parity.ts --side batch-11` |
| monthAds | Uploaded monthly ad reports | CACHE_SHEET_ID | SalesLive.gs:559,582 (liveAdsPut_/Drop_) | none (served by ?live=months) | Vansh | AS | written by the By-product upload (ported in batch 9, SHADOW: Apps Script stays the writer until `lads:*` switch with liveSnapshotJob; then MIRROR_SKIP=monthAds,adsDay) |
| amzPage, amzWip | MSI data for live.html | CACHE_SHEET_ID | SalesLive.gs:762-763 (liveAmzTick_) | none (live.html via months) | Vishesh | SHADOW | batch 11b: also built here by the live job as `side_amzPage` / `side_amzWip` (by hand) until its switch day; `inv` from Sellora's copy of the ERP's stock (`sellora.erp_stock`, 11b-6); `tools/parity.ts --side batch-11` |
| v2_weekly, v2_dailyAsin | Orders per ASIN, second worker | CACHE_SHEET_ID | V2Nightly.gs:181-182 | ads/ppc-new.js:327,331 | Vishesh | SHADOW | batch 13b: also built here by `v2` as `side_v2_weekly`, `side_v2_dailyAsin` (by hand) until its switch day; `tools/parity.ts --side batch-13b` |
| v2_adsAsin, v2_adsAsinDay | Ad units per ASIN, second worker | CACHE_SHEET_ID | V2Nightly.gs:315-316 | ads/ppc-new.js:336,342 | Vishesh | SHADOW | batch 13b: also built here by `v2` as `side_v2_adsAsin`, `side_v2_adsAsinDay` (by hand) until its switch day; `tools/parity.ts --side batch-13b` |
| test_weekly, test_dailyAsin, test_adsAsinDay | Editor test copies | CACHE_SHEET_ID | V2Test.gs:75-76,214,330-331 | none | Vishesh | AS | ordersTestClean removes them |
| _{name} scratch tabs | Nightly accumulators (`_daily`…`_sessions`) | CACHE_SHEET_ID | Nightly.gs:177 (accAppend_) | none | Vishesh | AS | |
| stD14, stD60, tgtD14, tgtD60, plcD14, plcD60 | 14/60-day search-term/target/placement windows | cache_doc (store main; no sheet: not in ADS_TABS) | the backend's job `windows` (`backend/src/modules/ads/timers/windows.ts`) | ads/search-terms.js (`STA_WIN_MORE`), ads/placement-decide.js; listing/kw-win.js:391 (stD60) | Vishesh | NEW | built 22 Dec 2026: 14 and 60 days to yesterday, in stSettled's shape, a pass a day from 17:00; LIVE only with its six names in `MIRROR_SKIP` (`docs/fill-listing.md`). Apps Script has no writer: no parity, and the mirror never copies them. Until the first pass the page says "coming soon" |
| stLastWeek, tgtLastWeek, plcLastWeek, stMonth, tgtMonth, plcMonth | Search terms, targets and placements of the last full week (Sunday to Saturday) and of this month to yesterday | cache_doc (store main; no sheet: not in ADS_TABS) | the backend's job `periods` (`backend/src/modules/ads/timers/windows.ts`) | ads/search-terms.js (`STA_WIN_MORE`), ads/placement-decide.js | Vishesh | NEW | built 29 Dec 2026: in stSettled's shape, a pass a day from 16:00, 12 reports (6 on the 1st); LIVE only with its six names in `MIRROR_SKIP` (`docs/fill-listing.md`). Apps Script has no writer: no parity |
| adBudgets | Every Sponsored Products campaign's spend a day and its daily budget as it stood each night, 62 days | cache_doc (store main; no sheet: not in ADS_TABS) | the backend's job `budgets` (`backend/src/modules/ads/timers/budgets.ts`) | ads/budgets.js, ads/placement-decide.js and the nightly `today` (through staPlcLoad) | Vishesh | NEW | built 23 Dec 2026: a pass a day from 18:00, 2 reports; LIVE only with `adBudgets` in `MIRROR_SKIP` (`docs/fill-listing.md`). Apps Script has no writer: no parity, and the mirror never copies it |
| adCampDays | Every Sponsored Products campaign's spend, clicks, 7-day orders and 7-day ad sales a day, 120 days | cache_doc (store main; no sheet) | the backend's job `budgets`, from the same report as `adBudgets` (`backend/src/modules/ads/timers/camp-days.ts`) | ads/results.js | Vishesh | NEW | built 23 Dec 2026, for PPC History's results; the first evening also reads the 62 days before, once; live with `adBudgets`, not in the timer's `writes` (as adPortfolios). Apps Script has no writer: no parity, and the mirror never copies it |
| adChanges | Amazon's own record of ad changes (Sponsored Products: bids, budgets, placements, states, negatives, new keywords and campaigns), 89 days at first, a year kept; never who made them | cache_doc (store main; no sheet: not in ADS_TABS) | the backend's job `changes` (`backend/src/modules/ads/timers/changes.ts`), ADS `POST /history` (read only) | ads/amz-changes.js (PPC History) | Vishesh | NEW | built 26 Dec 2026: a pass a day from 20:00; LIVE only with `adChanges` in `MIRROR_SKIP` (`docs/fill-listing.md`). Apps Script has no writer: no parity, and the mirror never copies it |
| adIds | Amazon's Ad ID of every Sponsored Products product ad that is on or paused, with its ad group, campaign, SKU and state | cache_doc (store main; no sheet: not in ADS_TABS) | the backend's job `adids` (`backend/src/modules/ads/timers/ad-ids.ts`), ADS `POST /sp/productAds/list` (read only) | ads/ad-ids.js (for ads/today.js, ads/inv-guard.js) | Vishesh | NEW | built 26 Dec 2026: a pass a day from 08:00; LIVE only with `adIds` in `MIRROR_SKIP` (`docs/fill-listing.md`). Apps Script has no writer: no parity, and the mirror never copies it |
| agD7, agD14, agD60 | the spend, clicks, orders and 7-day sales of every advertised product in each ad group, the last 7, 14 and 60 days to yesterday, both brands | cache_doc (store main; no sheet: not in ADS_TABS) | the backend's job `adproducts` (`backend/src/modules/ads/timers/ad-products.ts`), ADS report `spAdvertisedProduct` (read only) | ads/campaigns-parents.js | Vishesh | NEW | built 30 Dec 2026: a pass a day from 19:00; LIVE only with the three names in `MIRROR_SKIP` (`docs/fill-listing.md`). Apps Script has no writer: no parity, and the mirror never copies them |
| adTodayList, adReadyWords | Today's list (both brands, and each alone) and the Campaign builder's boxes and ready words, as the page's own code makes them once the night's reports are in; with the page's version and the targets they were made for | cache_doc (store main; no sheet: not in ADS_TABS) | the backend's job `today` (`backend/src/modules/ads/timers/today.ts`) | ads/night-list.js (for ads/today.js, ads/builder.js) | Vishesh | NEW | built 24 Dec 2026: 3 to 5 times a day, no Amazon call; LIVE only with both names in `MIRROR_SKIP` (`docs/fill-listing.md`). Apps Script has no writer: no parity, and the mirror never copies them. The job also READS adsSettings, adsActions, history/adsmarks, audit/weekly + weeklylog + costs and weeklyrows, through `core.fs_get` / `core.fs_list` (`backend/src/core/db/page-docs.ts`), and writes none of them |
| weekSaved | A few words about the last save of the weekly store by the server: when, from which reports, how many products and documents. No page reads it | cache_doc (store main; no sheet: not in ADS_TABS) | the backend's job `weeksave` (`backend/src/modules/ads/timers/week-save.ts`) | none | Vishesh | NEW | built 25 Dec 2026: the name is the job's switch in `MIRROR_SKIP` (`docs/fill-listing.md`); about three times a day, no Amazon call. What the job saves is audit/weekly and weeklyrows, above. Apps Script has no writer: no parity, and the mirror never copies it |
| adsAsinMonth | Sponsored Products per ASIN for every finished month (spend, ad sales, ad orders, clicks, impressions), added up from `adsAsinDay` while the month lies wholly inside its 45 days, and kept for good. Read by `hov:months` (Dashboard › Overview) | cache_doc (store main; no sheet: not in ADS_TABS) | the backend's job `admonths` (`backend/src/modules/ads/timers/ad-months.ts`) | `hov:months` | Vishesh | NEW | built 2 Jan 2027: the name is the job's switch in `MIRROR_SKIP` (`docs/fill-listing.md`); once a day, no Amazon call. Apps Script has no writer: no parity, and the mirror never copies it |
| figuresCheck | Sellora's figures against Amazon's over the last day, 7, 14 and 30 days, per brand, and the last good read of the live feed. No page reads it | cache_doc (store main; no sheet: not in ADS_TABS) | the backend's job `figures` (`backend/src/modules/ads/timers/figures-check.ts`) | none | Vishesh | NEW | built 2 Jan 2027: the name is the job's switch in `MIRROR_SKIP` (`docs/fill-listing.md`); once a day, no Amazon call. Apps Script has no writer: no parity, and the mirror never copies it |
| reimbPaid, reimbLedger, reimbInbound | Reimbursement payouts, ledger, inbound | cache_doc (store main; no sheet) | the backend's jobs reimbPaid / reimbLedger / reimbInbound (backend/src/modules/reimbursement, batch 14) | reimb/reimb-data.js:42 | Vishesh | NEW | built 8 Dec (batch 14): `{ at, d: { SP: { at, rows }, CPC: { at, rows } } }`, never with a brand missing; Apps Script has no writer, so the page sees them only after it switches to the new backend |
| adEntities | SP campaigns, ad groups, IDs, bids, negatives | ADS_CACHE_ID | AdsEntities.gs:229 | ads/daypart.js:222, ads/search-terms.js:464, ads/inv-guard.js (via staEnt), ads/placement-decide.js | Vishesh | SHADOW | batch 13d: also built here by `ent` as `side_adEntities` (by hand, a failing brand keeps the mirror's copy) until its switch day; `tools/parity.ts --side batch-13d` |
| adPortfolios | SP portfolio names, which campaign sits in which portfolio, and each campaign's end date | cache_doc (store main; no sheet) | the backend's job `ent` (`backend/src/modules/ads/timers/ent.ts`), in the same run as `adEntities`: ADS `POST /portfolios/list` (read only) | ads/campaigns.js, ads/search-terms.js (staCampRow: a campaign's own row in the bulk file) | Vishesh | NEW | built 17 Dec (UI 5, Advertising › Campaigns): `{ v, at, err, d: { SP: { at, pf: { portfolioId: name }, cp: { campaignId: portfolioId }, end: { campaignId: 'YYYY-MM-DD' or '' }, stale?, err? } } }` (`end` since 26 Dec: every campaign that is on or paused); a failed read keeps the brand's last copy (stale); a side run writes `side_adPortfolios`; never mirrored (Apps Script has no writer); not in ENT_TIMER.writes, so adEntities' switch is unchanged |
| stSettled, stRecent | Search terms, settled vs recent 7-day sales | ADS_CACHE_ID | AdsDecide.gs:314,429 | ads/search-terms.js:464 | Vishesh | SHADOW | batch 13d: also built here by `dec` as `side_stSettled`, `side_stRecent` (by hand) until its switch day; `tools/parity.ts --side batch-13d` |
| tgtSettled, tgtRecent | Targets, settled vs recent | ADS_CACHE_ID | AdsDecide.gs:314,429 | ads/search-terms.js:464 | Vishesh | SHADOW | batch 13d: also built here by `dec` as `side_tgtSettled`, `side_tgtRecent` (by hand) until its switch day; `tools/parity.ts --side batch-13d` |
| plcSettled, plcRecent | Placements, settled vs recent | ADS_CACHE_ID | AdsDecide.gs:314,429 | ads/search-terms.js:464, ads/placement-decide.js:395 | Vishesh | SHADOW | batch 13d: also built here by `dec` as `side_plcSettled`, `side_plcRecent` (by hand) until its switch day; `tools/parity.ts --side batch-13d` |
| lmMeta | ListingMatch index: parts, passes, A+ tabs | LM_CACHE_ID | ListingMatch.gs:782,879,932,1424,1438 | listing/listing-match.js:206 | Vansh | AS | |
| lmListings_{b}_{P}_{i} | Our listings (submitted, status, issues), hashed parts | LM_CACHE_ID | ListingMatch.gs:747 (lmWrite_), :978 (lmUpdateParts_) | listing/listing-match.js:192 | Vansh | AS | |
| lmCatalog_{b}_{P}_{i} | Catalog (what shoppers see), hashed parts | LM_CACHE_ID | ListingMatch.gs:767, :978 | listing/listing-match.js:192 | Vansh | AS | |
| lmAplus_{b} | A+ documents, status, ASINs | LM_CACHE_ID | ListingMatch.gs:1420 | listing/listing-match.js:351 | Vansh | AS | |
| lmAplus_Mods_{b} | A+ document modules | LM_CACHE_ID | AplusModules.gs:97 | listing/listing-match.js:384 | Vansh | SHADOW | batch 12b: written by job `apm` once it is live (`cache_doc`, store `lm`); the mirror's copy until then |
| lmAiStyle, lmAiStyleWork | Learned AI style guide plus work | LM_CACHE_ID | ListingAI.gs:892-958 | none (not routed by ?cache=) | Vansh | SHADOW | backend-only; batch 12d: written by job `style` once it is live (`cache_doc`, store `lm`); copy-once's copy until then |
| lmScr_{b}_{kind}_{n}, lmApScr_{b} | ListingMatch scratch | LM_CACHE_ID | ListingMatch.gs:474-662, 1327,1387 | none | Vansh | AS | |

Other spreadsheets the backend writes (not served by ?cache=): **LIVE_SHEET_ID** "Sellora Live vs Last Year (live.html data)". Its first sheet holds the snapshot and the `months` tab holds the month report (SalesLive.gs:395-420, :593). It is published as CSV for public/live.html, channels.html and Sellora-Backend's one-time backfill. Owner Vansh. **V2N_SCRATCH_ID** "v2 scratch" (V2Nightly.gs) belongs to Vishesh (here: rows in `sellora.job_scratch`, job `v2`, batch 13b; not copied). **MCF_BOOK_ID** (McfTrack.gs) is ERP. The Orders and main workbooks (ORDERS_DATA_IDS, RIDHI_/CPC_SHEET_ID in Code.gs) are now answered by FriBooks.gs from fabricrush-inventory.

## 11. Platform items

| Item | What it is | Where | Owner | Status | Notes |
|---|---|---|---|---|---|
| Docker images | Backend (Node 24, non-root) and frontend (nginx, non-root) images | backend/Dockerfile, frontend/Dockerfile | Vansh | NEW | built in CI (CI checks both have busybox `wget` for the health checks); pushed to ghcr.io by deploy-test/live. The backend image carries `tools/parity.ts` for `sellora parity` |
| Local stack | docker compose: frontend :8081, backend :3000 | infra/docker-compose.yml | Vansh | NEW | for a PC with Docker; the droplet uses infra/server/docker-compose.yml |
| CI | lint, typecheck, tests, frontend build, ownership check | .github/workflows/ci.yml | Vansh | NEW | every push and pull request; checks out ridhi-apps for the copied tests; also run by deploy-test before a deploy; the docker job checks the images, the server compose file and the front door (`nginx -t`) |
| CD — test | deploy `test-<commit>` to the shared Ridhi droplet | .github/workflows/deploy-test.yml | Vansh | NEW | by hand only (no push trigger yet); runs the CI checks first; logs in as `deploy-sellora` |
| CD — live | deploy `live-<commit>`, manual approval (environment `sellora-live`) | .github/workflows/deploy-live.yml | Vansh | NEW | by hand only; the same droplet and login; the switches stay 0 until go-live |
| Today's Sellora hosting deploy | Firebase Hosting from main | .github/workflows/sellora-hosting.yml | Vishesh | AS | untouched; still deploys Pricing-App |
| Today's Sellora-Backend deploy | Firebase Functions (codebase sellora-live) from main | .github/workflows/sellora-backend.yml | Vishesh | AS | untouched |
| Droplet | the shared Ridhi droplet, `/opt/sellora` (no new droplet) | infra/server/docker-compose.yml, infra/server/.env.example | Vansh | NEW | set up by an ERP teammate with sudo; see infra/server/README.md |
| Deploy on the droplet | pull, start, health check, roll back; the `deploy-sellora` login | infra/server/deploy-sellora.sh, infra/server/setup-deploy-sellora-user.sh | Vansh | NEW | the login's key can run only deploy-sellora.sh; optional `sellora-ops` login runs only the `sellora` command |
| `sellora` command | health, logs, erp-copy, mirror, reimb, adsjobs, parity on the droplet | infra/server/sellora | Vansh | NEW | checked arguments only; switches forced to 0 |
| nginx / HTTPS | the shared front door (edge nginx), under the ERP's address: page at `/sellora/`, backend at `/sellora/backend/`, 16 MB bodies (the two front-door files here are for an address of its own, not in use); static page in-container | infra/server/front-door-sellora.conf, infra/server/install-front-door.sh, frontend/nginx.conf | Vansh | NEW | no Caddy; the certificate comes from the ERP side's renew script; the subdomain is still a placeholder |
| Supabase | Postgres, schema `sellora` (shared with Sellora-Backend's tables) | supabase/migrations/, Sellora-Backend/sql/ | Vishesh | AS (schema) / NEW (job_runs) | 0001 adds only job_runs |
| Backups | Supabase backups + the nightly Drive backup of the database | Backup-Script/ (today), Supabase dashboard | Vishesh | AS | new backend adds nothing to back up in Step 1 |
| Monitoring | /health, job_runs, logs | backend /health; sellora.job_runs; `sellora health` | Vansh | NEW | no alerting yet |
| Secrets | API_KEY, WRITE_KEY, SP_*/CPC_*, *_ADS_*, SUPABASE_*, FIREBASE_WEB_KEY, deploy keys | /opt/sellora/.env on the droplet only (mode 600, root only; no .env on PCs); GitHub secrets for the deploy login | Vishesh | NEW | names only in .env.example; Apps Script Script Properties stay as they are (AS) |
| Firestore rules | who may read/write which document | Pricing-App/firestore.rules | Vishesh | AS | deployed by hand from the office PC, never from CI |
| Hosting / domain | price-research-48ff3.web.app today | Firebase Hosting | Vishesh | AS | a domain for the new stack is not chosen yet |
| CODEOWNERS | who reviews what | .github/CODEOWNERS | Vishesh | NEW | not added yet: needs the real GitHub usernames |

## 12. New backend core (backend/src/core)

| Part | What it is | Where | Owner | Status | Notes |
|---|---|---|---|---|---|
| router ("same door") | ?route= / ?cache= / POST bodies like Code.gs; 501 for unported | core/router/ | Vansh | NEW | route-key.ts must follow Code.gs's order (tested) |
| auth | whoIs(token) for AUTH_PROVIDER: firebase = Code.gs writerOf_ (today), supabase (after the freeze, table perms), none (PC: every POST refused); route-rights.ts: the routes that need a right of their own (ads:apply, ads:undo → adsApply) | core/auth/ | Vansh | NEW | docs/providers.md |
| data (providers) | builds every store for DATA_PROVIDER: supabase or memory; the one place that chooses | core/data/ | Vansh | NEW | docs/providers.md; one store test set for every provider (test/stores.contract.test.ts) |
| amazon (SP-API gateway) | client + gateway, rate limits, retries — stub, no real calls | core/amazon/ | Vansh | NEW | every SP-API call the client sends is noted in `sellora.amazon_calls` (`client.ts` `fetchRaw`; names in `operations.ts`; `try_no`: migration 0013) and passes the limiter (`gateway.ts`; `AMAZON_LIMITER` = off, measure or on; `wait_ms`: migration 0014) |
| ads (Ads login) | Amazon Ads login — stub | core/ads/ | Vishesh | NEW | |
| jobs | job runner, job_runs log, keepOldIfEmpty | core/jobs/ | Vishesh | NEW | no jobs scheduled in Step 1 |
| scratch store (job_scratch) | the timers' scratch tabs: append pieces, read them back keyed (a piece read twice counts once), clear | core/gas/scratch.ts, core/data/stores.ts | Vansh | NEW | batch 13a, agreed by Vansh 8 Dec (Vishesh wrote it); memory + Supabase, one contract test (test/stores.contract.test.ts) |
| job alert mail (jobAlert_) | Notifications.gs jobAlert_: "New Sellora: job failed: <job>" to ALERT_TO (else MAIL_FROM), once in 6 hours per problem, through MailApp (JOB_MAILS or MAIL_OUT) | core/jobs/alert.ts | Vansh | NEW | batch 13a, agreed by Vansh 8 Dec; the nightly and AmazonMatch use it, ListingMatch / FixStatus later |
| mails about jobs (JOB_MAILS) | a mail when a job the server runs fails, fails twice in a row, or gives up on a part, and when Amazon says "slow down" more than 10 times in an hour; the SMTP sender; `job-runs mail-test` | core/jobs/job-mails.ts, core/jobs/mail-text.ts, core/amazon/slow-down.ts, core/gas/smtp.ts | Vansh | NEW | 24 Dec 2026, written by Vishesh; off until JOB_MAILS=1; no Apps Script original; test/job-mails.test.ts |
| live or side (MIRROR_SKIP rule) | a job that writes mirrored caches is LIVE only when every name is in MIRROR_SKIP and nothing waits; otherwise only side runs by hand (`side_` names); the scheduler logs each at start-up | core/jobs/live.ts, core/jobs/scheduler.ts | Vansh | NEW | batch 13a, agreed by Vansh 8 Dec; for every timer that replaces Apps Script's (batches 11, 12, 13) |
| side-run gate | a side run by hand starts only when Apps Script's same pass is done today (asked read-only) and no other side run is going (lease `side-run`, 15 min); `--force` overrides | core/jobs/side-run.ts | Vansh | NEW | batch 13a, the team's rule of 8 Dec (docs/runbook.md "Ads timers") |
| module jobs hook | a module's scheduled jobs (`MODULE.jobs`), left out with the names they miss; started with the core's, only when TIMERS = 1 | modules/index.ts (moduleJobs), src/index.ts | Vansh | NEW | batch 14, agreed 8 Dec; first user: the reimbursement jobs |
| db | Supabase client (schema sellora) + the catalog, perms and listing_changes stores | core/db/ | Vishesh | NEW | modules never import the client (test/no-db-in-modules.test.ts) |
| config (settings) | env + zod; names only, never values | core/config/ | Vishesh | NEW | |
| change log store | `sellora.change_log` (migration 0012): list, add, edit, delete; memory + Supabase; a missing table → "not set up yet" | core/db/change-log.ts, core/data/stores.ts, core/services.ts | Vansh | NEW | 21 Dec 2026, for the chlog:* routes (modules/changelog); one contract test (test/stores.contract.test.ts) and test/changelog.test.ts |
| Amazon call record | `sellora.amazon_calls` (migration 0022): one row per call sent to Amazon, kept 30 days; memory + Supabase; a missing table or database never stops a call | core/amazon/calls.ts, core/db/amazon-calls.ts, core/data/stores.ts, core/services.ts | Vishesh | NEW | 24 Dec 2026: the Ads calls (`core/ads/login.ts` `adsCall_`); the job's or page's name comes from core/jobs/runner.ts and core/router/door.ts |
| lib | logger (no secrets), errors, timezones (Pacific day + IST), diff | core/lib/ | Vansh | NEW | shared; either owner may change it with the other's review |
