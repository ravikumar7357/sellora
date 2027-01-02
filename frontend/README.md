# frontend — the Sellora page

| Folder / file | What it is | Edit here? |
|---|---|---|
| `src/` | The page's source (page, styles, `src/app/<group>/*.js`, `ORDER`). Started as a copy of `Pricing-App/src`; ours since 16 Dec 2026 | Yes, by PR |
| `public/` | Static files (started as Pricing-App's). `public/index.html` is built here and is not in git | Yes, by PR (not index.html) |
| `tests/` | The page's tests (started as Pricing-App's). Files named `sellora-*-test.js` were ours from the start | Yes, by PR |
| `config/backend.js` | Which backend answers each route. All on Apps Script in Step 1 | Yes, one route at a time (Step 3) |
| `runtime/backend-switch.js` | Sends a route set to `"new"` to the new backend. Everything else goes to the browser's fetch untouched | Yes |
| `runtime/ppc-layout.js`, `.css` | Sellora's layout for the Advertising pages: slim filter bar, drawers, freshness dot, account menu (below) | Yes |
| `scripts/sync-from-pricing-app.js` | Switched off 16 Dec 2026: a plain run refuses. `--check` lists what Pricing-App changed since the last copy (for copying a fix by hand); `--copy` (only if both agreed) never overwrites our work (below) | Yes |
| `SYNCED-FROM.txt`, `SYNCED-FILES.json` | The ridhi-apps commit last copied, and a fingerprint of each file as copied then | Only through the sync |
| `scripts/assemble.js` | This page's own build. A port of the current join, with no dependency on Replenish-App | Yes |
| `scripts/later.js`, `src/app/LATER` | The files that are not in the page when it opens: one file beside it, fetched when the first Advertising page opens (below) | Yes |
| `scripts/run-tests.js` | Runs every suite and summarises | Yes |
| `scripts/serve.js` | Serves `public/` on :8081 without Docker | Yes |
| `nginx.conf`, `Dockerfile` | Serves `public/` the way Firebase Hosting does today, as a non-root user | Yes |

## The sync and our page work (from 16 Dec 2026)

New Sellora owns its page: it is edited here, by PR. The sync is **switched off**: a plain run refuses and writes
nothing, and a fix made later in ridhi-apps is copied over by hand. `--check` only reads. Only if Vansh and Vishesh agreed,
`--copy` runs it, and even then it never overwrites or deletes our work. (The old `--overwrite-page` full copy, which
wiped the page edits, is gone: it refuses too.) `SYNCED-FILES.json` keeps a fingerprint of each file as it was last
copied (the base). For each file the sync compares ours, Pricing-App's and the base:

| What changed since the last copy | What the sync does |
|---|---|
| Only Pricing-App's file | Copies it (or removes ours, if Pricing-App removed it) |
| Only ours (changed, made or removed here) | Keeps ours. Never overwritten, never deleted |
| Both | A **clash**: copies NOTHING at all, puts Pricing-App's version in `.sync-incoming/` (not in git), exits 1 |

After a clash: open both files, put Pricing-App's change into ours by hand, then
`node scripts/sync-from-pricing-app.js --copy --merged src/app/core/nav.js` (one `--merged` per file). That file then counts
as ours with their change in it, and the rest is copied. `--check` says what would be copied and lists our own files;
it fails only when something would be copied or clashes. Files named `sellora-*` are never touched. `--init` records
the copy as the base, only when it is in step (used once, on 16 Dec 2026, right after the last sync from dev d7bcd89b).
`tests/sellora-sync-test.js` tests every case on a made-up copy.

## Our own screens

| Screen | Files | Tests |
|---|---|---|
| Dashboard → **Overview** (2 Jan 2027; tab `hov`, NOT Advertising's Overview `trends`). Every parent's calendar month with its children, for Ridhi, CPC and My Whimsical Corner, and new launches (first sale in the last 6 months) against old products. Reads only: one backend answer (`hov:months`). A month with no ad figures shows a dash, never 0. New and old go by the first sale, or by a kept list when the backend's answer carries one (`launch`: the cache tab `hovLaunch`, a row added by hand). Dashboard is a menu module of two screens since then | `src/app/sales/hov-calc.js` (the sums, no page), `src/app/sales/hov.js` (the page); `#paneHov`, `#grpDash` / `#secDash` in `index.html`; the `DASHBOARD › OVERVIEW` block in `styles.css`; `secDash` in `runtime/ppc-layout.js` MENU | `tests/sellora-hov-test.js` (the sums and the wiring); the menu: `tests/sellora-sidebar-chrome-test.js`, `tests/sellora-page-fixes-test.js`; backend: `backend/test/vishesh-overview-calc.test.ts`, `vishesh-overview.test.ts` |
| Sales → 1 · Overview → **Variation Insights** (16 Dec 2026; the command centre, one section at a time, 25 Dec 2026: see below). Reads only, saves nothing: the backend's caches, the catalogue, the stock record and Sales Dashboard's own figures; the only POST is the ✨ Ask AI click (`ai:variation_insight`) | `src/app/sales/variation-calc.js` and `variation-range.js` (the maths, no page), `variation-data.js` (the reads), `variation-sections.js` (the nine sections), `variation-insights.js` (the bar, the menu, every click), `variation-motion.js` (its motion); `#paneVins` in `index.html`; the `VARIATION INSIGHTS` block in `styles.css` (before the page kit's block), and Sales Dashboard's own `sdx` block, which it shares | `tests/sellora-variation-insights-test.js` and `sellora-vins-range-test.js` (the maths), `tests/sellora-variation-chrome-test.js`, `sellora-variation-sections-chrome-test.js` and `sellora-variation-states-chrome-test.js` (real clicks), with their helpers `tests/sellora-variation-harness.js` and `sellora-variation-fixture.js` |
| Advertising › Optimise → **Campaigns** (17 Dec 2026). Looking saves nothing: Search Term Analysis's shared load (no second read) and the `adPortfolios` cache; a drill-down Portfolio → Campaign → Ad group → Target → Search term, the level in the address (`#camp?brand=&win=&pf=&cp=&ag=&tg=`), each level's total = the row above, the next step read from Search Term Analysis with a link to it. **The campaign level's edits** (30 Dec 2026, vishesh: "give more flexibility to edit and take action in campaigns via Sellora"): a campaign's State is a switch, On or Paused as Amazon's record has it; a tick on each campaign and one bar for the ticked ones (Pause or Turn on, then Send to review or Add to bulk file; Apply to Amazon stands there, locked); chips over the campaigns (All · On · Paused · Above target ACoS · Changes waiting, `show=` in the address). A change is the review item every page uses for a campaign's state (`pkStateItem`, pause-cp / enable-cp, reason `camp`), so the review list (its own Campaigns view), Undo, Done by hand, the bulk file's row and PPC History treat it like Today's and Inventory Guard's; nothing here reaches Amazon. **Its values** (step 2): a campaign's daily budget, an ad group's default bid and a target's bid are buttons that open a small box; an ad group and a target have a switch too; Edit under a campaign's name opens a panel with its state, budget, bidding and placement %, sent together; the bar of ticked campaigns also moves their budgets by a percent. Four new kinds of review item for it, in one file (`CMK` in `ads/camp-kinds.js`: `budget`, `strat`, `agbid`, `agstate`), which `ads/search-terms.js` asks through `staMoreKind`; they have no call to Amazon. A file has ONE row for a campaign, whatever of it changes (`staFoldRows`), always with its portfolio and end date (`staCampRow`). A campaign's name, end date and portfolio are not changed here. **The Parents tab** (step 3, `#camp?tab=par&brand=&q=&show=&sort=&p=&k=&view=`): a second big tab. A shelf of parents as cards; the picked one's children as a **map of every colour and size** (31 Dec 2026, in place of a table that opened row by row), each square a child with its spend and ACoS, tinted by either; or the same children as a list; and beside it the picked child's figures with a card for each campaign and ad group its ad is in (from below, in a window under 1100 px). A child's colour and size are Amazon's own (the listing store), else the seller's, the pictures list's or the title's (`cparVar`); a parent where most children have none opens as the list. From the advertised-products report Search Term Analysis already loads (the `adGroup` cache, 30 days to yesterday, the only report that says which product a spend is for); its 7, 14 and 60 days are the caches `agD7`, `agD14`, `agD60` of the backend's timer `adproducts`, and shut until that is switched on (`docs/fill-listing.md`); this product's own ad has a switch, the campaign's budget and the ad group's default bid are the same buttons as on the Campaigns tab, and "Shared by n products" says whom they are for. A pause of one product's ad made here stays out of the bulk file (Today and Inventory Guard know the stock) | `src/app/ads/campaigns-calc.js` (the maths, no page), `src/app/ads/campaigns.js` (the screen), `src/app/ads/campaigns-edit.js` (the switch, the ticks, the chips, the bar), `src/app/ads/campaigns-panel.js` (the values and the panel), `src/app/ads/campaigns-parents.js` (the Parents tab: its index and days), `src/app/ads/campaigns-parents-map.js` (its screen), `src/app/ads/camp-kinds.js`; `#paneCamp` in `index.html`; the `CAMPAIGNS (UI 5…)` block at the end of `styles.css`; `PAGES.camp` in `runtime/ppc-layout.js` | `tests/sellora-campaigns-test.js` (maths and page), `tests/sellora-campaigns-edit-test.js` (the switch, the ticks, the bar, the chips, the bulk file's row), `tests/sellora-campaigns-panel-test.js` (the values, the panel, the four kinds), `tests/sellora-campaigns-parents-test.js` (the Parents tab), `tests/sellora-campaigns-chrome-test.js` (real clicks: four levels down and back, then a switch, Undo, ticks, the bar, the review list, the Parents tab, a phone), with its helper `tests/sellora-campaigns-harness.js` |
| Advertising › Optimise → **Budgets** (23 Dec 2026), and the Overview's **Out of budget** card. Ad spend of the month against a monthly plan typed on the page (one figure a brand; saved in `adsSettings/budget_SP` and `budget_CPC`, the only thing it saves), what the month will come to, and the running Sponsored Products campaigns with their daily budget, spend a day and share used. Out of budget (since 26 Dec 2026): 90% (`PLX.BUDGET_USE`) or more of that day's own saved budget on both of the last two days; a budget cut in the last 14 days is listed apart, a day whose budget was not saved is "not known yet". Placement and Today go by the same answer (`budCamps`). Reads the Overview's store, `adEntities`, and `adBudgets` (the backend's nightly save) or, until that runs, `tgtRecent`, which the Overview has read already (then no campaign can be called out of budget). Address: `#budgets?brand=&show=out|cut&q=&sort=` | `src/app/ads/budgets-calc.js` (the maths, no page), `src/app/ads/budgets.js` (the page and the card); `#paneBudgets` and `#tOob` in `index.html`; section 14 of `runtime/ppc-layout.css`; `PAGES.budgets` in `runtime/ppc-layout.js` | `tests/sellora-budgets-test.js` (the maths), `tests/sellora-budgets-chrome-test.js` (real clicks, the plan saved and refused, light, dark and narrow), over `tests/sellora-ads-harness.js` |
| Advertising › Optimise → **Campaign builder** (23 Dec 2026, PR 20: the plan's "First: launch best words"). **Words**: every search term with an order in one of Find, Test, Win or Own brand, and the ones **Ready to launch** (3 orders, 10 clicks, ACoS at or under the target, in season, no exact keyword running in the brand). **Build**: one product, its sizes, the target ACoS and the budget; it makes exact campaigns, a word with 10 or more orders in one of its own, the others in one together. Three checks before anything leaves: 30 days of stock, every size for sale, no word in two places. **Send to review** saves one item (kind `launch`) in the shared list, `adsActions`; **Download bulk file** (admins and the Apply right) writes new campaigns for the Ads console, paused unless the person says otherwise. Nothing goes to Amazon from the page. Reads Search Term Analysis's shared load; the Build tab also the listing cache, the titles and the stock. Address: `#cbuild?brand=&win=&tab=build&p=&box=&q=&in=&min=&sort=` | `src/app/ads/builder-calc.js` (the maths, no page), `src/app/ads/launch-file.js` (the rows of a launch and its place in the review list, no page), `src/app/ads/builder.js` (the page); the review list's own code in `src/app/ads/search-terms.js`; `#paneCbuild` in `index.html`; section 17 of `runtime/ppc-layout.css`; `PAGES.cbuild` in `runtime/ppc-layout.js` | `tests/ads-builder-test.js` (the rules, the file, the review list), `tests/sellora-ads-builder-chrome-test.js` (real clicks, light, dark and narrow), over `tests/sellora-ads-harness.js` |
| **The sign-in screen**, "Ribbon ride" (24 Dec 2026: the first of ten designs, picked by vishesh). Parcels ride a giant S made of ribbon; the card stands on the right, or under the drawing on a phone (up to 820 px). **One look, in light and dark**: the design has one. The sign-in itself is as before (Firebase, the same messages, the confirm-your-email box, "Loading Sellora…"). New are Enter in either box, "Show", and two that really work: **Keep me signed in** (ticked: this browser remembers, as it always did; not ticked: only this tab, until it is closed) and **Forgot password?** (Firebase mails a link, as on the ERP's sign-in screen; the accounts are the same, so the new password is for both). The drawing is in the page, about 3 KB compressed; "Inter Tight", for the words "Sign in", is fetched only when the screen shows. The old screen's drifting dots (`core/fx.js`) are gone | `#loginView` in `src/index.html` (the drawing and the form); the top of `src/styles.css` (every rule under `#loginView`, its own colours `--si-*`); `src/app/core/auth.js`; the names it needs of Firebase in `core/setup.js` | `tests/sellora-login-test.js` (the markup, and what the form does), `tests/sellora-login-chrome-test.js` (real clicks, layouts, the parcels) |
| **One ACoS standard** on every Advertising page (23 Dec 2026, step 12 of the plan). An ACoS is good from three quarters of the brand's own target up to the target; above it is too high; under three quarters there is room to grow. The target is the brand's in Lists & settings: a change there reaches every page of the tab it was made in at once, and a tab that stays open elsewhere within about ten minutes, when a page of Advertising is opened or the tab is looked at again (`atgTouch`); a read that failed is tried again the same way, with a growing pause, and once by itself after some seconds. Each page says which target it went by, with Change beside it. No target saved: 25 to 35%, and the page says so. Both brands on screen: every campaign and product by its own brand's; a total by the two targets weighted by ad sales. A bid is told to go up only under three quarters of the target, and never over the brand's own (`atgRoom`, `atgOverOwn`); your own brand name's searches keep their looser limit on Search Term Analysis. **No Advertising page reads or uses a unit cost, saved or not** (24 Dec 2026, vishesh: there will be none): one target for a brand and all its products (`staTgtOf`), its break-even the one typed beside it, else the target + 20 points (`STA_BE_GAP`). Profit & Margin alone works with costs. Out of stock leaves out SKUs with units in FC transfer, as Inventory Guard does, and days of stock count those units everywhere (`adsStockDays`: FBA and FC transfer together, on the Overview, Today, Search Term Analysis and Product Performance). That is for "is it running out?" (out of stock, low stock, ease its bids, the days left). Advice to spend more (a raise, Scale up, room to grow, turn back on) counts only what is in FBA now (`adsRaiseDays`), on every page the same: units in transfer earn no raise until they are there. The shared targets not read: said, 25 to 35%, and never an old copy in this browser. Lists & settings (24 Dec 2026): read again when it opens, with new nightly figures and inside the save, which writes only what was changed there (`staSetFresh`, `staSetSaveOver`), so nobody's save undoes another's; what was typed for one brand is kept when the other is pressed, and Save saves both; Tab stays inside the window. Reads and saves `adsSettings/{brand}`, nothing new in it | `src/app/ads/ads-numbers.js` (`ATG`, `atgOf`, `atgBand`, `atgLine`: the rule and its words, the only place they are written); section 20 of `runtime/ppc-layout.css` | `tests/ads-target-acos-test.js` (every figure judged again), `tests/ads-target-safe-test.js` (two people saving at once, a failed read, the edges, raises, FC transfer), `tests/sellora-ads-target-chrome-test.js` (real clicks, light, dark, a phone); the small things the night checks of 24 Dec left: `tests/ads-small-fixes-test.js`, `tests/sellora-ads-small-fixes-chrome-test.js` |
| **Targets** and the **target TACoS** (26 Dec 2026, step 1 of the final plan). **Change** beside the target a page goes by, and every "Set a target ACoS", open one small window with both brands side by side: target ACoS, break-even ACoS, target TACoS (ad spend ÷ all sales). It takes the place of the 20% that stood in the code: the Overview's TACoS box, its ACoS & TACoS chart and the older boxes, the weekly table and card of PPC & Organic, and Product Performance (the box, the TACoS column and the quick filter by each product's own brand, the side panel) go by each brand's own; a figure over both brands by the two, weighted by their sales in it. **A brand with none typed in keeps the old figures and colours exactly** (`TTG_OLD`, 20%; Product Performance green at 15% or less, red at 30% or more, its filter at 30%), and nothing is filled in: an empty box says "Not set" and what is used meanwhile. For totals and products only: keywords, search terms and bids stay with the target ACoS. The window saves as Lists & settings does (only what was changed, on top of what is saved by then) and keeps to One-brand accounts. Lists & settings, and Settings → Brands & ad targets, still show and save the target ACoS and the break-even, the same saved figures, and leave the target TACoS as it is. Reads and saves `adsSettings/{brand}`, new in it only `fallbackTacos`; no new rule, no SQL | `src/app/ads/targets-box.js` (the window), `src/app/ads/ads-numbers.js` (`ttgOf`, `ttgBand`, `ttgPer`, `ttgHigh`: the rule, the only place it is written); section 20 of `runtime/ppc-layout.css` | `tests/ads-target-tacos-test.js` (the rule, the pages with and without one, the saves), `tests/sellora-ads-targets-box-chrome-test.js` (real clicks, light, dark, a phone) |
| **"Saving…" on every save** of the Advertising pages (26 Dec 2026). The button that was pressed says so, is off, and keeps its place until the save is over (`staSaving`); a second press does nothing. The review list: one save at a time, and no bulk file or Apply from a list that is half approved. Lists & settings and the Targets box say it on their line, and cannot be shut or typed over meanwhile. A save that fails says why where the button is, and what was typed or ticked is still there | `src/app/ads/search-terms.js` (`staSaving`, the review list, Lists & settings), `targets-box.js`, `ngram.js`, `placement-decide.js`, `daypart.js` (`dpSay`), `inv-guard.js`, `builder.js`, `launched.js`, `hda.js`, `planner.js`, `src/app/core/page-kit.js` (`pkRun`), `runtime/ppc-layout.css` | `tests/ads-saving-test.js`, `sellora-ads-saving-chrome-test.js` |
| **Undo after every "Send to review"** (26 Dec 2026), as Search Term Analysis and N-Gram Analysis had it: "Undo · Open the list" beside what was sent, for 30 seconds, on Placement, Inventory Guard, Dayparting, the Campaign builder, its "Block in the old campaigns" and every details panel. It takes back what that press sent, each change only while it still waits. A build goes back on screen as it was; one that came from a draft is that draft again. A change that could not be taken back is said with the reason and "Try again" (it read "already approved" before) | `src/app/ads/search-terms.js` (`staAdded`, `staUndoAdd`, `staSayAdded`, `staRlAdd`), `src/app/core/page-kit.js` (`pkSaySent`), and each page | `tests/ads-undo-test.js`, `sellora-ads-undo-chrome-test.js` |
| **"Try again"** (26 Dec 2026) on the Advertising pages that lacked it: Overview, Product Performance, Live vs Last Year, Placement, Dayparting, PPC History, Deal Calendar, Inventory Guard. What could not be read is named once, with the reason in plain words; what was read stays. A cache the backend has not written yet, and an account without the right to a part, are no failure: their words are as before. Placement no longer calls every failure "not collected yet", nor Dayparting and PPC History a lost connection a missing database rule | `src/app/core/page-kit.js` (`pkRetry`, `pkUnread`, `pkUnreadWhy`), `src/app/ads/account-trends.js`, `placement.js`, `placement-decide.js`, `ads-charts.js`, `ppc-new.js`, `ppc-organic.js`, `daypart.js`, `ppc-history.js`, `deal-calendar.js`, `inv-guard.js`, `src/app/sales/live-yoy.js`, `sales-insight.js` | `tests/ads-retry-test.js`, `sellora-ads-retry-chrome-test.js` |
| Advertising's **new cards** (23 Dec 2026, step 9 of the plan). Overview: **Sales by day** (14 days, sales through ads and without, ad spend over them), **Do first** (the first four of Today's actions), **Ad types** (Sponsored Products, Brands and Display apart); the older charts are in a fold, More charts. **ACoS against 25 to 35%** on the Overview's box, Campaigns and Product Performance; a **sales bar** under each product's sales; a **sales calendar** to pick own dates (Overview, Product Performance, Live vs Last Year): click a day or drag over several; **small search terms** by word on Word patterns; **results of changes** on PPC History (14 days before a change against the 14 after); **Amazon's clock** beside the title; **one brand switch**, "Both, Ridhi, CPC", on every page. Reads only, saves nothing. From the pages' own stores; new is only `adCampDays` (the backend's `budgets` timer), read by PPC History | `src/app/ads/cards-calc.js` and `results-calc.js` (the maths, no page), `ads-cards.js`, `ads-cal.js`, `small-terms.js`, `results.js`; `#tDaysRow`, `#tTypes`, `#tMore`, `#ngSmall`, `#ppchRes` in `index.html`; section 16 of `runtime/ppc-layout.css`, the pill and the clock in `runtime/ppc-layout.js` (10.) | `tests/ads-cards-test.js` (every figure), `tests/sellora-ads-cards-chrome-test.js` (real clicks, light and dark, 1440 to 390 px); the days saved: `backend/test/vishesh-budgets.test.ts` |
| Advertising › Optimise → **PPC History**: **what was changed at Amazon** (26 Dec 2026) beside what was changed from Sellora: bids, budgets, placements, negatives, new keywords and campaigns, what was paused or switched on, each with a "Made at Amazon" badge, its result, and in every filter and export. A change that is in both records shows once, as Sellora's, with Amazon's moment as one of its steps. Amazon does not say who made a change; Sponsored Products only. Reads one cache, `adChanges` (the backend's `changes` timer); until that is switched on the page is as before, to the letter | `src/app/ads/amz-changes-calc.js` (the words and the matching, no page; `ACH_WANT`: one line for each kind of item), `amz-changes.js`; joined to the list in `ppchAll` (`ppc-history.js`) | `tests/amz-changes-test.js`, `tests/sellora-ads-amz-changes-chrome-test.js` (a real browser); from Amazon's answer to the page: `backend/test/vishesh-changes.test.ts` |
| **The left menu**, the same on every page (23 Dec 2026): light sky blue, deep blue in dark, folded to icons and in the phone's drawer too; the page on view royal blue with three lime arrows. **Every module's groups are drop-downs**, one open at a time: the one of the page on view, else the first with a page the account may open; a shut group wears its pages' count. The pages beside the menu keep their own colours. Sales, Listing and Advertising have their groups in `src/index.html`; the names of the others (Research, Inventory, Reimbursement, Social), and Analytics' place in Sales, are one list, `MENU`. **Inventory Guard stands under Inventory** (moved from Advertising › Plan, 2 Jan 2027; same address, title and right): it still runs on Advertising's code and wears its look, because the Inventory heading names it in `data-ads` (`src/index.html`), which `src/app/ads/ads-code.js` and `runtime/ppc-layout.js` both read. **Inventory Age wears the look too** (2 Jan 2027), with a code of its own: `data-look` on the same heading, its place in `PAGES` (`runtime/ppc-layout.js`), its look in section 21 of `runtime/ppc-layout.css`, `tests/sellora-inventory-look-chrome-test.js`. Off, like the rest of the layer, with `sellora.layout` = `classic` | `runtime/ppc-layout.css` section 18, "THE MENU" (its own colours, `--sm-*`), `runtime/ppc-layout.js` section 18 (`MENU`, `groupsBuild`, `groupsMark`). Nothing in `core/` | `tests/sellora-sidebar-chrome-test.js`, `tests/sellora-theme-tokens-test.js` |
| **The night's lists** (24 Dec 2026, the first piece of the plan's PR 13; **off** until the backend's timer `today` is switched on, `docs/fill-listing.md`). Today and the Campaign builder open on the list the server made when the night's reports came in, the same for everybody, while their own figures are read: to look at, the buttons come with the figures. Only a list of the last 36 hours, made by this very version of the page and for the targets and break-evens saved now; anything else, and the pages open as before. One made with the FBA stock (the server's always is) opens only for who may read the stock. What was postponed, removed or launched since is laid over it, and a newer list of a person's visit goes first. **The server runs this page's own code**, so there is no second set of rules: a new file, cache or document that the two lists read must be on the lists at the top of `scripts/night-run.js` (its error names what is missing) | `src/app/ads/night-list.js` (what is made, and how the pages read it), `tdyKept` in `src/app/ads/today.js`, `cbNight` and `cbNightDraw` in `src/app/ads/builder.js`; `scripts/night-run.js` (the page's code without a screen), `scripts/night-version.js` (the version, put into the page by `scripts/assemble.js`) | `tests/ads-night-test.js`, `tests/sellora-ads-night-chrome-test.js` |
| Advertising's **new look** (23 Dec 2026, step 10 of the plan), light, dark and on a phone; while one of its pages is open, never on another (but the menu, above). The brand and the dates in one row; softer cards; **tables of five to seven columns, 54 px rows**, nothing to scroll sideways (the rest in the Columns picker; Campaigns has Money, Traffic and Settings); one lime button a page. **On a phone**: one date button with every range in it, and each table row a card. No figure and no sum changes | `runtime/ppc-layout.css` sections 18 (the look) and 18b (the phone), `runtime/ppc-layout.js` (`COLS0` the columns hidden the first time, `stakeFit`, `phoneCards`); `core/grid.js` `o.fit` (the rows and the columns' widths, only for the tables that ask); `ads/campaigns.js` (`CAMPS_SETS`), `ads/ads-health.js` (Review) | `tests/sellora-ads-newlook-chrome-test.js` |
| Sales → 3 · Analyse → **Parent Performance**, redesigned (21 and 23 Dec 2026, see below; address `#parents`). Reads only (Refresh stock & ranks saves the stock, as before): Variation Insights' loader and model, the period maths on top | `src/app/sales/plr-calc.js` (the maths, no page), `parent-listing-review.js` (Snapshot), `plr-insights.js` (side panel), `plr-wbw-calc.js` (Week by week, Account summary, Account by week, deals, change effects: the maths), `plr-wbw.js` (Week by week, the Account summary, Account by week), `plr-chlog.js` (the change log), `sale-events.js` (the sale events list); `#panePlaudit` in `index.html`; the `PARENT PERFORMANCE` block near the end of `styles.css` | `tests/plr-calc-test.js`, `tests/plr-test.js`, `tests/plr-wbw-test.js`, `tests/sellora-plr-chrome-test.js` with `tests/sellora-plr-fixture.js` |
| **One-brand accounts** (24 Dec 2026), a setting for later, **switched off**. At the foot of Advertising's Lists & settings, for an admin only. On: an account with one brand ticked on the Access page sees the other brand's lists there and cannot change them (target, break-even, words, Inventory Guard's limits); its own brand, an account with both or none ticked, and an admin: as before. Off: nothing is different for anybody. Kept in `adsSettings/brandLock` `{ on, up, by }`, the lists' own collection, so no new rule; the save reads it again. **It stops mistakes, it is not a lock**: the database's rule for `adsSettings` asks for Search Term Analysis or Listing Audit, not for the brand. A real lock is a change of that rule (`firestore.rules` and `core.fs_can` of the ERP's database, both kept in ridhi-apps): with the switch on, `adsSettings/SP` and `CPC` only for an account whose `perms.brands` is empty or has the brand, and `brandLock` written by an admin only. Settings → Brands & ad targets shows an account its own brands only, on or off. What an account may see is not changed: Campaigns shows both brands to everybody | `ads/search-terms.js` (`STA_LOCK`, before Lists & settings, and `staSetSaveOver`) | `tests/ads-brand-lock-test.js` (every kind of account, off and on), `tests/sellora-ads-brand-lock-chrome-test.js` (real clicks, light, dark, a phone) |

`sellora-variation-chrome-test.js` opens the page as the build makes it (the PPC layout on, as people see it) minus the
backend switch, in **headless Chrome** (or Edge), with a stand-in backend and an in-memory Firebase: nothing real is
reached (it stops if the switch is still in the page). Without Chrome it says SKIP; in CI (`CI` set) a missing Chrome fails it.
`CHROME` (or `CHROME_BIN`) names a browser that is not in the usual place; `VINS_SHOTS` names a folder for its
screenshots (else a temp folder). Both are for test runs only, not droplet settings.

**Variation Insights, the command centre (25 Dec 2026).** It wears Sales Dashboard's own look: the `sdx` rules in `styles.css` are written
`:is(#paneSales, #paneVins, #panePlaudit)`, and `variation-motion.js` uses the same background helpers (`sdcLinePaths`, `sdcDotsRun`, `sdcEdgesOf`)
and `core/reveal.js` (`rvCount`, `rvAnim`). No library is loaded for it.

- **The page:** a header (Last refreshed, with every source and the data checks · row height · Refresh · Download Excel), a sticky bar of two rows
  (brand, dates, compared with, change basis, metric; then the filters with their counts), a menu on the left (sticky, on the page itself with no box, its counts under it; a row of pills on a phone)
  and ONE section beside it. A switch draws from what is already read, no request.
- **The address:** `#vins/<section>?b=&p=&from=&to=&c=&r=&m=&cat=&sub=…` (`pkHashPart`, `pkHref` in `core/page-kit.js`). The section, brand, dates,
  comparison, basis, metric and row height are kept per person in the browser; the filters are in the address only.
- **The dates:** `plrPick`, `plrRange` and `plrCmpRange` in `plr-calc.js`: any range put together from whole months, whole weeks and days. A month,
  quarter or year still running is compared with the whole one before; anything else with as many days just before, or the same days last year.
  The figures shown are totals; the **change** is at a daily rate (the default) or of the totals, and every table names it.
- **What is read when:** opening the page reads the nightly caches, the catalogue, the stock and the ads per day. The monthly orders are read only when a section or
  the dates need them (Sellora's own orders). Amazon's monthly ad reports are asked for only on a click ("Read monthly ads").
- **"—" and why:** orders are known per brand, not per product; ads per product go back 45 days per day, about 13 whole weeks, and whole months for
  about 95 days; sessions exist for whole weeks (26). Each "—" says its reason on hover.
- **Colour and Size by month** show as many months as fit the card, 8 at most: `vinsFit` measures how wide this computer draws the letters
  (`vinsLetters`). "Show all months" shows every one and scrolls sideways.
- **Out of date:** a source older than 24 h (stock 36 h) puts an orange dot on Refresh and one short line in the header; a click lists every source.

## No Shopify (19 Dec 2026, decided by Vansh — a deliberate change, not "translated")

We sell only on Amazon: Ridhi (SP) and CPC. Every Shopify line, card, column, channel, chart series and filter is gone from
the page, on purpose:

- **Sales Dashboard**: the channel toggle is Ridhi / CPC / All, and All = Ridhi + CPC (`SD_CHANS` in
  `sales/sales-dashboard.js`; a `SHOP` part still in a cache is never read). The "where sales come from" chart has two
  slices. Numbers Check: the Dashboard's Both and the Sales Dashboard's All are now the same figure, checked exact.
- **Live vs Last Year** (`sales/live-yoy.js` and the stand-alone `public/live.html`): Amazon only. The Total (Amazon +
  Shopify) section, the Shopify section (with its Meta cards) and the channel toggle are gone; the period, trend and events
  views count Amazon only. **Sales by Channel** (`public/channels.html`): Amazon's section only.
- **Menu and access**: Sellora's hidden Shopify Orders and Adjustments tabs (`shop`, `adj`) and their dead screens are gone
  from `TABS`, the menu and `index.html`. A person's record may still hold the two keys (the Replenishment app has its own
  Shopify screens): the Access form keeps them on saving (`ACCESS_KEEP_TABS`), so nobody loses a right in the other app. The
  Shopify card on the Access screen now says "Replenishment app": its boxes are that app's, not Sellora's.
- **PPC layout** (`runtime/ppc-layout.js`): Live vs Last Year has no filters drawer any more (the channel toggle was the
  only thing in it).
- **Smaller places**: forecast, alerts, insights, dayparting, inventory guard, ads health (the stock read no longer counts the
  Shopify grant), the rule book (`docs/sales-metrics.md`), the guide and the styles.

Left for after Vishesh's open PRs (his files are not edited): `public/live-data.js` still builds the `shop` / `SHOP` /
`SHOP_CPC` fields from the database (nothing on the page reads them now), and `src/app/ads/account-trends.js` keeps its
comment (it already skips Shopify). The route-order lists (`runtime/backend-switch.js`, and `core/router/route-key.ts` in
the backend) keep the old `shoptest` / `shopify:*` names: they only match a request to a route, call nothing, and must stay
equal to the backend's copy, which `test/door.test.ts` (in Vishesh's PR #37) still uses.

## Home → Dashboard: "Briefing + Pulse" (19 Dec 2026, Vansh — new Sellora's own page, not "translated")

The first screen after sign-in (`src/app/core/dashboard.js` loads and draws; `src/app/core/dashboard-brief.js` turns the figures into
words, with no screen or network code, so `tests/dashboard-test.js` runs it on stand-in data). It replaces the old layout (KPI row,
chart, small cards). The top bar: the Sellora logo "· your end-to-end seller partner", today's date and time, "Updated HH:MM", and
Ridhi / CPC / All (every figure follows it). The left side, the **Briefing**: "Good morning, <first name>. Here is your business in two
minutes.", a big Fraunces headline and a story written from the numbers, then five numbered points. The right side, the **Pulse**:
"Are we OK today?", a ring, three small cards and "Open the full Sales story" (the Sales Dashboard). A phone puts the Pulse under the
Briefing.

Every figure is Sellora's own, read live, never typed in:

| Figure | Where it comes from |
|---|---|
| Month sales, % vs last year, "on track for" | the Sales Dashboard's own loader and sums (`ensureSales`, `sdSum`), its projection = complete days + the last 7 complete days' pace |
| Yesterday (vs the same weekday last year), Year to date (vs last year) | the same |
| The ring | month sales ÷ that projection |
| 1 · Inventory: the top seller with the fewest days of stock | Variation Insights' own load and model (`vinsLoad` → `vinsBuild`: available units per product, the last 30 complete days' units, days of stock) + the reserved units of the same stock read (`stockSnap` → `rsv`) |
| 2 · Inventory: products under 30 days of stock | Variation Insights' restock rule (`VINS_CFG`: 30+ a month, under 30 days) |
| 3 · Advertising, and the TACoS card | PPC & Organic's latest week (the store the old "Ad spend this week" tile read): spend, TACoS, the change in pts vs the week before |
| 4 · Sales: the fastest-growing and fastest-falling colour | Sales Analysis' saved summary (`salesanalysis/{brand}`) through its own `saiModel` (colour view, % share): Rising / Falling in pts |
| 5 · Listing: listings per brand, last refresh | the listing cache every Listing screen reads (`LM`, `lmBrandTimes`) |
| Headline, story | written by `brfHeadline` from the numbers above; "The one thing to watch" = the most urgent point (a stock under 7 days first, then the first warning); a month behind last year turns the words and the ring red |

Cached figures paint first (this browser's copy, `selloraDash.v5`, amber "saved"), then the fresh ones. A figure not loaded yet is a
skeleton. A figure that cannot be had is "—" with the reason on hover: not in the account's access, a load that failed, no stock saved
yet, no per-day sales, Sales Analysis not built for that brand, a listing cache with no listings, no last-year figures, no projection
(no sales in the last 7 days). The reserved units show "—" when the stock comes from the shared saved copy (Apps Script backend):
that copy has no reserved column; new Sellora's `stock:get` has it. `DASH_CALC.sales / ads / age` stay as they were for Numbers Check.
Tests: `tests/dashboard-test.js` (the builders and the page on stand-ins: normal, empty, month down, both brands) and
`tests/sellora-dashboard-chrome-test.js` (the page in headless Chrome, on the Variation Insights harness's stand-ins).

## Sales → Analyse → Parent Performance, redesigned (21 and 23 Dec 2026, Vansh — a deliberate change, not "translated")

**Names and look (23 Dec 2026).** The page was called "Parent Listing Review". Only names, look and layout changed: every
column, figure and calculation is as it was. It uses Sales Dashboard's and Variation Insights' own classes and helpers.

- **Address:** `#parents`; the old `#plaudit` still opens it (`TAB_ADDR` in `core/nav.js`; inside the code the tab is still
  `plaudit`). Every screen's name is now on the browser tab too ("Parent Performance · Sellora").
- **The control bar** (sticky, two rows): Snapshot / Week by week · brand · period and its picker · comparison; then listings,
  category, search, and only in Week by week the Metric list (12, in Sales / Advertising), periods shown, colour threshold;
  Change log, Export, Refresh stock & ranks at the right.
  On a small laptop (a bar under 1036 px) the comparison says "previous" for "vs previous", and the three buttons are icons.
- **Headline** "How each parent is doing." and one line that says the choices. The dates are written only there.
- **Account summary:** six big figures with a change chip and a sparkline; "More figures" opens the other 11; "Account by week"
  opens the weekly table in a panel on the right.
- **Jump to:** Needs attention · Restock · Fix the page · Traffic drop · Overstocked · Healthy. A click filters the table (both
  views), a second click shows all. It replaced the Action list. A search sets it aside.
- **Row height** Comfortable / Compact, kept per person. Each view keeps its own comparison: Week by week starts with "vs
  previous", Snapshot's Week with the 6-week average.
- **Week by week:** soft tints, stronger from twice the threshold; a cell's tip gives the value, the one before, the change %,
  the deals and the changes.
- Shared pieces added once: `rvCount` (`core/reveal.js`), `sdcEdgesOf` (`sales-charts.js`), `vinsTipPut` (`variation-insights.js`), `pkCsvSave` (`core/page-kit.js`, a CSV from a sheet's columns).

New Sellora owns this page, so this is a redesign on purpose, not a copy of Pricing-App. It reads only. The one thing it saves
is the same as before: "Refresh stock & ranks" saves the fresh stock (`saveStockDoc`).

**Snapshot (the table).** The columns are in four groups, with a group header row above them:

- **Product**: photo, parent name, "N sizes ▸" (opens each size with every column), the parent ASIN (links to Amazon).
- **Sales**: Sales · Share of sales · Change · Units · Sessions · Conversion.
- **Advertising**: Ad spend · Share of total ad spend · Share of parent's ad spend (size rows only) · Ad spend change · Ad sales ·
  Ad share of sales · ACoS · TACoS · ROAS · Impressions · Clicks · CTR · CPC · Ad orders · Ad conversion.
- **Stock**: Stock · Days of stock.

Other table features:

- TOTAL row at the top (its ratios are worked out from the sums).
- Sort by any column (Sales ↓ first; "—" always sorts last).
- The Product column stays put when the table scrolls sideways.
- Share bars in both share columns, and a red dot when a parent's share of ad spend is at least twice its share of sales and
  5 points higher (`VINS_CFG.wasteRatio` / `wastePts`, Variation Insights' own rule).
- Column picker: one list per person, kept in this browser (`sellora.plr.cols.<email>`).
- Export (Excel): every column and every size, whatever the picker hides.

Gone: BSR, 52-week run rate, LW page views and budget share %. Ranks are still read, for "Ranking worse".

**Where each figure comes from.** The figures come from Variation Insights' own loader and model (`vinsLoad`, `vinsLoadMonths`,
`vinsBuild`), so there is one copy of that code. The period maths sit on top of it in `src/app/sales/plr-calc.js` (no screen).

| Figure | Week | Month · Quarter · Year to date | Custom range |
|---|---|---|---|
| Sales, Units | `weekly` cache | the monthly orders (`sales:chunk`) | `dailyAsin` (last 45 days), else whole weeks, else whole months |
| Sessions (page views too) | `sessions` cache (26 weeks) | the same, when every week of the month is held | whole weeks only |
| Ad spend, ad sales, impressions, clicks, ad orders | `adsAsin` (about 13 weeks) | Amazon's monthly ad reports, which Variation Insights already requests (`ads:ppcRange` → `ppcStatus` → `ppcFetch`; about 95 days back) | `adsAsinDay` (45 days) |
| Stock | the saved stock record (`stock/{brand}`), as Variation Insights reads it | same | same |

- Parents, names and photos come from Listing Health (`health/{brand}`), the parent names and the Deal Calendar's photos.
- "Ranking worse" comes from the BSR snapshots.
- Each ratio is worked out from its two sums: ACoS, TACoS, ROAS, CTR, CPC, Conversion, Ad conversion, Ad share of sales.
- Days of stock = stock ÷ the period's units per day.

**Period and comparison.** The period is Week · Month · Quarter · Year to date · Custom. A picker chooses which one
(the latest complete one by default). Compare with:

| Compare with | Week | Month | Quarter | Year to date | Custom range |
|---|---|---|---|---|---|
| Previous period | ✓ | ✓ | ✓ | — | ✓ (the same number of days before) |
| Same period last year | — | ✓ | ✓ | ✓ | ✓ (within the 45 daily days) |
| 6-week average | ✓ | — | — | — | — |

The 6-week average is the old page's baseline. It leaves out the `PL_EXCLUDE` weeks, as before.

A choice a period cannot have is greyed out, with the reason on hover. The choice is kept in the address
(`#parents?b=&p=&k=&c=&from=&to=`), so links and Back / Forward work. Each person's last choice is also remembered
(`sellora.plr.view.<email>`). The exact week or month is not remembered: a week later, the latest one is the one wanted.

**"—" means "no figure", never 0.** Hovering it gives the reason:

- ad figures older than the window above;
- Amazon still building a monthly ad report;
- sessions for a range that is not whole weeks, or older than 26 weeks;
- no saved stock for a size;
- a comparison that the data cannot give.

**Speed.** These timings use the stand-ins, with 600 parents × 4 sizes.

| | First open | Reopen | New visit |
|---|---|---|---|
| Before | 1.5 s | 0.09 s | 0.8 s |
| After | 0.6 s | 0.05 s | 0.25 s |

How it is fast:

- A new visit first paints this browser's copy of the last first page (`sellora.plr.snap.<email>`, at most 7 days old), then
  the fresh figures.
- 25 rows are drawn first, the next two pages in the background, and the rest when scrolled to (as for #38).
- Size rows are built only when a parent is opened.
- A toggle or the column picker recalculates from what is already loaded. Only Month, Quarter and Year to date read the
  monthly orders, once.

**The rest of the manager's sheet "Ridhi Dashboard" (21 Dec 2026).**

- **The Account summary** replaces the old sentence, the 4 figure cards and the 5 action cards (their code and CSS are gone; the
  per-row action labels stay). It is the sheet's "WOW Summary" for the brand choice and the period
  chosen: Sessions, Clicks, Ad spend, Ad orders, Ad sales, CPC, CVR, ACoS, ROAS, Cost per ad order, AOV ads, Total orders,
  Total sales, TACoS, AOV, Organic orders, Organic sales, each with its change against Compare with (green / red, costs
  reversed). Orders and AOV come from Sales Dashboard's own days (`vinsSdOf`). "Account by week" opens the WOW table:
  one row per period, newest at the bottom, an Avg row on top, Growth % of ad sales, total sales and organic sales;
  Export (Excel).
- **Week by week** (the view switch "Snapshot · Week by week"; `#parents?v=wbw&m=&n=&t=`, kept per person): one row per parent
  (photo, name, brand, category, parent ASIN, "N sizes ▸", the clock), then Avg (pinned) and one column per period, oldest on
  the left, newest on the right (scrolled to on open). 6 / 12 / 24 / 52 Weeks (Sun–Sat), Months or Quarters. "↳ TACoS" under
  each parent. Each cell is green / red against the period before (or Compare with) at ±5 / 10 / 15 / 20 %; Ad spend, ACoS,
  TACoS, CPC and the ads' share are costs (up = red). The head has a light band per month (per year for months and quarters).
  A sale event (`src/app/sales/sale-events.js`, both years) gets a narrow column after its week, worked from the per-day
  figures. The metric list: Sales $, Units, Ad spend $, Sessions, CVR %, TACoS %, ACoS %, Organic vs Paid ("Ad 57% / Org
  43%"), Ad sales $, Organic sales $, Share of total ad spend %, Share of parent's ad spend % (size rows only). Every period's
  figures are built once in memory (`wbwCube`): switching metric, periods, threshold or comparison asks the backend nothing.
  Search, brand, Listings and Category and Jump to are shared with Snapshot; the column picker is Snapshot's.
- **Deal badges**, read only from the Deal Calendar (`D_PLAN` planner cells, `D_HDA` list; no new call, no write): "LD"
  Lightning Deal, "BD" Best Deal, "7D" the planner's "DEAL" (a 7-day deal), "Coupon", and also "PED" and "Disc" (price
  discount); names and dates on hover. Snapshot shows 🏷 next to a parent with a deal in the period.
- **The change log** (the clock on each parent, "Change log" in the bar): add / edit / delete a change (date, parent or
  child ASIN, type, what, why, status, result / notes) kept in Supabase `sellora.change_log` through the backend
  (`chlog:*` routes, migration 0012). Sellora fills in Sales (per day), Sessions and CVR (whole weeks: Amazon gives sessions
  per week) for the 7 days before against the 7 after (14 against 14 as the second choice), with Δ% green / red, "waiting (n
  days left)" until the days after are over, "—" with the reason. A ● in the Week by week grid in the period of a change.
  Until the table exists the panel says "Change log not set up yet".

**Odd behaviour kept.**

- The suggested action uses the old rules, in the old order. The per-week limits (300 sessions, $5 spend) are multiplied
  by the number of weeks in the period.
- Week by week's "6-week average" colours a week against the 6 weeks BEFORE it (Snapshot's average includes the week itself).
- Week by week colours the sizes against their own week before; a cell whose comparison is "—" (older than the figures kept)
  stays plain.

**No longer done here.**

- It does not read PPC & Organic's weekly store (`audit/weekly` + `weeklyrows`).
- It does not run that store's nightly merge (`wNightly`, a write).

**Files**

- `src/app/sales/plr-calc.js` (the maths), `parent-listing-review.js` (Snapshot, the bar, Jump to), `plr-insights.js` (the side
  panel), `plr-wbw-calc.js` · `plr-wbw.js` · `plr-chlog.js` · `sale-events.js` (Week by week, the Account summary, Account by week, deals,
  the change log).
- `vinsTell` in `variation-data.js` now also sends a `sellora-vins` window event, so this page redraws when the monthly
  figures arrive.
- `#panePlaudit` in `index.html`.
- The `PARENT PERFORMANCE` block near the end of `styles.css`; the shared look is the `.sdx-…` and `.vins-…` blocks.

**Tests**

- `tests/plr-calc-test.js`: the maths. Normal, empty, no ads data, no last-year data, sizes adding up to 100% of the parent's
  ad spend, both brands.
- `tests/plr-test.js`: actions, the view (Week by week's settings too), columns, "—" reasons, sorting; the old cards' code is gone.
- `tests/plr-wbw-test.js`: Week by week, the colour rule, events, the strip, the WOW table, deal badges, a change's before /
  after ("waiting"), 600 parents under a second.
- `tests/sellora-plr-chrome-test.js`: real clicks in headless Chrome, with `tests/sellora-plr-fixture.js` on the Variation
  Insights harness. `PLR_SHOTS` names a folder for its screenshots.

## Same page as today (until our first page change)

`node scripts/assemble.js --plain` builds the page without the switch. `tests/sellora-assemble-test.js` checks that it is
byte for byte `Pricing-App/public/index.html` whenever the copy is in step and no page file has been changed here (skipped,
with the reason, once the page is edited here, which is expected since 16 Dec 2026). The real build adds one classic `<script>`
before `</head>` (config + switch). With every route on `"apps-script"`, that script hands every request to the
browser's own fetch with the same arguments, so the page behaves exactly as today. It also adds the PPC layout (below):
how the Advertising pages look, not what they do.

## The files that come later (24 Dec 2026)

All of Sellora is one page, and every screen's code used to come with it. Now the files named in `src/app/LATER` (24 of
Advertising's files, about 1 MB of the page's 9) are left out of the page. The build joins them into one file beside it,
`public/sellora-later-<fingerprint>.js` (not in git, like `public/index.html`), and the page fetches and runs it the first
time a page of the Advertising menu is opened. Somebody who only works in Sales, Listing or Reimbursement never fetches it.

| Piece | What it does |
|---|---|
| `src/app/LATER` | The list. A file may be on it when nothing outside the Advertising pages needs it, no file that stays uses its names while the page is being set up, and what its own top-level lines do can wait until the first Advertising page opens (the file's header says it in full). **To put every file back in the page: empty the list.** Nothing else changes |
| `scripts/later.js` | Makes the later file. The app stays **one scope**: the page declares every top-level name of the later files, empty (`var a, b;`), and runs the later file's text inside its own module (`sxLaterRun`, a direct `eval`: the only way in, since a module's names cannot be seen from outside it, and the server's build, `vendor/erp-data/build.js`, swaps the Firestore functions inside the module). A later file's top-level `const` / `let` / `var` lose their keyword, so each name is one variable, on the same line and column as in the source. The parser is Node's own (`node --expose-internals`, as `tests/global-names-test.js`): nothing to install |
| `src/app/ads/ads-code.js` | Fetches it once and runs it once. `showTab` (`core/nav.js`, one line) asks `adsCodeWait` before it calls a page's loader. **Until the file is in, the page is not open:** its pane is hidden again and the loading card with the page's own words stands in its place, so nothing on the page can be pressed and no file that stays draws into it (they all ask the pane's `hide` class). Then `showTab` runs again for the page on screen. No answer from the server: "Try again". Another version's file, or none (a newer Sellora went live while the tab was open; the file's first line is its fingerprint): "A new version of Sellora is ready", "Update now". It is never run twice |
| `tests/sellora-later-test.js` | The build (the page and the later file together are the whole app, line for line), **the border** (no file outside `src/app/ads/` uses a later name; none is used while the page is set up; what the other modules can reach uses none: the few listed exceptions carry their reason), one scope (a made-up app, whole and split, answers the same), and the loader with made-up answers. When it fails after a change it names the file, the name and the place: put the use behind the page's opening, or take the file out of `LATER` |
| `tests/sellora-later-chrome-test.js` | In a real browser: nothing fetched outside Advertising; fetched once by the first Advertising page; on a slow connection the page stays closed under its loading card, also with another page picked meanwhile; the two failure cards, light and dark, on a computer and a phone |

What stays in the page on purpose: the Advertising files that Sales, Listing, Reimbursement or the page kit use
(`search-terms.js`, `ppc-new.js`, `ppc-organic.js`, `ppc-history.js`, `account-trends.js`, the deal files, `ads-numbers.js`,
`ads-dates.js`), the two that add their own tab (`today.js`, `builder.js`) with what they need at page start, and the three
that show and load the rest. Moving the shared pieces of the first group into files of their own would let those big files
wait too (about 0.8 MB more).

Whoever serves the page serves the later file from the same folder: nginx and `scripts/serve.js` serve everything in
`public/`, the Docker build makes both, and `assemble()` itself puts the file in `public/` when a test server asks for the
page. `node scripts/assemble.js --check` checks both and fails on a later file left over from another build.

## The PPC layout (the Advertising pages)

The build lays Sellora's own layout over the finished page, like the switch. Since 16 Dec 2026 `src/` may be edited
here too, but the layout is kept as its own layer on purpose: the page's code and its tests stay exactly as they were (so
every number on screen is still worked out by the page's own code), and one browser can switch the layout off.
`runtime/ppc-layout.css` and `runtime/ppc-layout.js` go in just before the switch, and a small read-only hook
(`window.__sxApp`: the page on screen, last night's data dates, whether a page is loading) goes at the end of the app's
module. `--plain` leaves all three out. The layout changes how the pages look, never what they work out. It moves the
page's own controls (same ids, same handlers, saved views included) and hides clutter with CSS:

- one slim bar per page (about 56 px, pinned): brand, search, Filters, the page's main actions, and a ⋯ menu (Saved views,
  Review list, Export, Excel, settings; Data notes for an admin), with the dates as a row of buttons under them. Every other filter is in a side drawer; the active filters stay under the bar as chips.
- only the page scrolls: tables lose their inner scroll box, and their column headers stay pinned under the bar.
- the developer setting is a row of the page's own profile menu, above Sign out (since UI 6, below; the layout once built an
  account menu of its own for Guide, Settings and Sign out).
- one dot beside the title of every page for data freshness, with its words and the last day of the sales and of the ads
  (green, orange, red, grey: "The data dot" below; the details in its pop-up) in place of the "Data as of" strips, the "Up to date" line, the "Also read" row and the date notes on cards.
- one "Set target ACoS for N brands · N term rows not judged [Set]" line in place of the no-target banners, and a
  "Not judged" chip in table rows (the full sentence in its tip).
- one ⓘ per page: a help drawer with How Sellora decides, the report notes and the colour legends ("Cleaner pages", below).
- test leftovers (Demo data, "Coming", greyed "coming soon" dates, test-site notes, the TEST LINK pill) only with the
  **developer setting** (profile menu; off by default; kept in this browser as `sellora.dev`).
- skeletons in place of "—" and "$0" while a page loads.

Off switch, for one browser: in the console, `localStorage.setItem('sellora.layout', 'classic')`, then reload (the page
exactly as before; `localStorage.removeItem('sellora.layout')` brings the layout back). `tests/sellora-ppc-layout-test.js`
checks that every id, class and sentence the layout finds the page by is still in `src/`: an edit to `src/` (or a fix
copied over from Pricing-App) that renames one fails there.

**The calmer look (UI 1, 17 Dec 2026):** the 10 Advertising pages read calmer, look only (every figure, verdict, filter
and next step is still the page's own). Sizes, colours, spacing and borders are in `runtime/ppc-layout.css` ("10. THE
CALMER LOOK", under `html.sx-on body.sx-ads`, so `'classic'` still shows the old page): nothing under 12 px, text from
`--ink` or `--muted` only (`--faint` reads as `--muted` there), tabular numbers, plain cards (no glow, no pastel
gradient), one tile style (12 px label, ~28 px number, one short caption; sparklines in `--brand`; each tile keeps its
coloured icon), Overview's boxes in one row (six since 23 Dec 2026, see "now, before and the change"), an 8 px grid. How a figure is written goes through ONE helper
each in `core/page-kit.js` (tested in `tests/page-kit-test.js`):

- `pkDiff(now, was, { pts, good, cls, tip })` / `pkMove(d, …)`: every ▲/▼ change, coloured GOOD or BAD (not up or down):
  higher is good for sales, orders, ROAS, CVR, clicks, sessions, organic share; lower for ACoS, TACoS, CPC; spend is grey.
  (`pkChange` was already the kit's change-event handler, so the badge is `pkDiff`.)
- `pkShort(v)`: $3.69M / $412k on tiles, chips and summary lines, the exact figure in the tip; under $100,000 the whole
  dollars. Tables and Excel keep the exact figure.
- `pkStake(v, prov, nj)` / `pkStakeChips(prov, nj)`: Money at stake as one big number and the chips "+ $X provisional" and
  "+ $Y not judged", the same on the Overview and Search Term Analysis.
- `pkEmpty({ title, why, acts })`, `pkError({ title, why, retry })`, `pkLoading(text, rows)`: one look for empty, error and
  loading (like Dayparting's "Connect hourly data"), a button that offers something with data; skeletons while loading.

Keyboard on these pages (`ppc-layout.js`, 9): `/` the page's search, `f` the Filters drawer, `?` the list of shortcuts, Esc
closes what is open; never while typing in a field.

`tests/sellora-ads-look-chrome-test.js` opens each of the 10 pages in headless Chrome and fails on visible text under 12 px
or under 4.5:1 contrast, a glow or pastel gradient on a card, Overview not showing six boxes in one row, and checks the badges,
Money at stake and the shortcuts. Its stand-ins are in **`tests/sellora-ads-harness.js`** (made-up ads caches for Ridhi and
CPC, outside addresses blocked; `ADS_SHOTS` names a folder for screenshots): the next Advertising checks reuse it.

**One clock (23 Dec 2026):** every run of these checks starts at six in the morning in California, on the date it is there, for the
suite and for the page alike (`tests/sellora-test-clock.js`). Before, a run over midnight in California (1:30 PM in India in
winter) turned red with nothing wrong. A new check without a browser that counts days back from today starts with
`require('./sellora-test-clock.js')`; one that uses the stand-ins above has it already.

**One loading screen (22 Dec 2026):** until its figures are in, each of the Advertising pages shows one card (what is
being read, how much of it is in, a moving picture) over a grey outline of the page to come: `src/app/ads/ads-loading.js`,
its looks in `src/styles.css` "ADS · LOADING". Before, N-Gram Analysis said in red "The search terms could not be read. No
answer from the backend" during every first load (it was drawn before the reading had started), the others an empty table,
cards full of "—" or one grey line. The count is real (a read that is in, never a guess); a page that makes one read has a bar
with no count. A read that fails keeps the loading screen while it is tried again ("trying again (2 of 5)"), then the page's
own error with "Try again" takes over. ✨ off: the same card, still. A page asks for it with `adsLoadOn(tab, { steps })` and
takes it away with `adsLoadOff(tab)` just before it draws; no page outside Advertising uses it.
`tests/sellora-ads-loading-chrome-test.js` opens all the pages with slow reads and with failing reads.

**Speed (22 Dec 2026):** three rules for the Advertising pages, checked by `tests/sellora-ads-speed-test.js` and, in headless
Chrome, `tests/sellora-ads-speed-chrome-test.js` (it prints the numbers on the CI run: requests, rows, what stays behind).

- *25 rows at a time* (`ADS_ROWS`, `src/app/ads/ads-numbers.js`): a table draws 25 rows and has its pager under it (`adsPage` /
  `adsPager` for one without a footer of its own; a size picked on Search Term Analysis, N-Gram or PPC History is kept). Totals,
  counts and downloads are those of every row. Before: 100 to 500 rows, and the rest of some tables could not be reached.
- *Product Performance asks for everything it reads as it opens* (24 Dec 2026; `pxAhead`, `src/app/ads/ppc-new.js`): its twelve nightly reports and
  the weekly store used to be asked for one after the other. They are still used in the same order, so the figures are the same whatever comes in
  first; a report that fails is asked for again where it is used. `tests/ads-products-ahead-test.js` answers the reads in 40 orders.
- *A page is emptied when it is left* (`src/app/ads/ads-leave.js`, called by `showTab`): its tables, charts and grids go, what was
  read stays in memory, so coming back draws it again and reads nothing. A new Advertising page, or a new big block on one, is
  added to `ADS_PARTS` there; a drawing function that an old load can still call asks `adsLeft(page)` first.
- *The Overview works out what day it is once for a chart* (24 Dec 2026; `tSeries`, `src/app/ads/placement.js`): "Yesterday" and "Last full week"
  asked for the date in California again for every day the page holds, over 400 times a chart, and that was most of the wait after a button.
- *A search term is compared with the blocked phrases of its own place only* (25 Dec 2026; `staEnt`, `staNegAtAmazon`, `src/app/ads/search-terms.js`):
  a phrase blocked at Amazon counts in one campaign or ad group, so they are kept by campaign and ad group. Before, every term went through every
  blocked phrase of the brand, and with a big account the Overview stood still for seconds. `tests/ads-blocked-words-test.js` compares the answers with
  the slow way; `tests/sellora-ads-big-account-chrome-test.js` opens the pages with a big made-up account and fails on a long freeze.
- *Inventory Guard's lists are closed until one is opened* (`igListOpen`, `src/app/ads/inv-guard.js`): each card shows its heading and
  count; "Show list" draws its first 10 products (then 10 more) and closes the list that was open. A box or a Show chip opens its own.
- *No `:has()` for what the script knows already* (25 Dec 2026; `runtime/ppc-layout.css`): one rule, `.px-toolbar:has(>.sx-dates)>.px-tb>*`, made Chrome check
  the whole page again for each cell a table drew, on every page. The script that puts the dates on Product Performance's bar now says so with a class
  (`has-dates`). Measured one by one, the other `:has()` rules of that file cost nothing that can be seen.
- *Inventory Guard and the Deal Calendar read together what does not hang together* (24 Dec 2026; `ensureInvGuard`, `ensureDeals`): their stores were
  read one after the other. They are still taken in the same order, so the page, its messages and its loading steps are the same; Inventory Guard
  reads the review list and the lists once, not twice. `tests/ads-guard-ahead-test.js` answers the reads in 60 and 40 orders.
- *The Overview asks for what it shows*: not the listing names (read when a page that shows them opens, or by the Overview's
  details drawer and Excel file), the weekly store in one request, the review list once, and not Placement's two reports. What
  the person is not waiting for comes after the page has its figures (`adsSettled`, `src/app/ads/ads-loading.js`): what
  every sign-in reads for the other screens when the app opens on an Advertising page (the listing sync, the Dashboard's figures,
  the bell's fixes and tasks: one `await adsSettled()` each, in Vansh's files), and the newest listing statuses for the
  suggestion about listings out of search (the ones kept from the last visit, at most a day old, show meanwhile).
- *The first opening of the day does not wait for the save* (24 Dec 2026; `wKeep` and `saveWeekly`, `src/app/ads/ppc-organic.js`): last night's
  figures are folded into the weekly store in memory, the page is drawn from there, and the whole store is saved behind it, one document per 60
  products and `audit/weekly` last. Saves go one after the other, each with the store as it stood when it was asked for. A save cut off half way
  leaves last night's stamps out of `audit/weekly`, so the next opening does it again. The browser asks before the tab is closed meanwhile.
  `tests/ads-weekly-save-test.js`, and in headless Chrome `tests/sellora-ads-save-after-chrome-test.js` (it prints how long both openings took).
  A store that did not load, or came back half, is never saved over: the page shows last night's figures, says that the older ones are missing,
  and the next opening that reads it saves (`loadWeekly`; `tests/ads-weekly-read-test.js`).
  From 25 Dec 2026 the server can do this save before anybody is there (its timer `weeksave`, **off** until switched on, `docs/fill-listing.md`):
  the same functions, run by `scripts/night-weekly.js`. A new document or cache that `loadWeekly`, `wNightly` or `saveWeekly` needs must be on the
  list at its top (its error names what is missing). `tests/ads-week-save-test.js`.

**Figures that said the wrong thing (22 Dec 2026):** four Advertising pages, each checked by
`tests/sellora-ads-figures-chrome-test.js` in headless Chrome:

- Dayparting: "When customers buy" follows the period button (it always read 30 days, whatever the button said).
- Product Performance: the loading screen stays until the figures day by day are in too (before, "$0" and "no data" showed
  meanwhile), and the totals are at the top, above the table.
- Search Term Analysis: the summary cards, the brand split and the Excel totals add up the terms the search box and the
  filters leave, not the whole account.
- Inventory Guard: no more "FC transfer is still coming" at the foot of the page; it has come with the stock since 17 Dec.

**The Overview opens on Yesterday, never on old figures (22 Dec 2026):** before, it opened on 26 weeks drawn from an old saved
copy (`audit/trends`, which new Sellora reads but no longer saves), and changed 6 to 12 seconds later. Now:

- Every new visit (the page loaded again, or Amazon's day changed) opens on **Yesterday**, with its date on the button at every
  window width. A range picked on the Overview stays for the visit and follows you to the other Ads pages; one picked on
  another Ads page no longer moves the Overview.
- The loading screen stays until last night's figures are in, unless the figures held were read today and reach yesterday
  (`tFresh` in `src/app/ads/account-trends.js`). The first visit of the day waits; the next ones are drawn at once from this
  browser's own copy, `sellora.adsOverview.days.<email>` in localStorage (`tCopySave`, `tCopyLoad`). It has a name of its own on
  purpose: Numbers Check in Sales reads `audit/trends`, which is left as it was.
- Yesterday is compared with the **same day last week** ("vs Mon 14 Dec"); longer ranges with the days before them (next
  section). No box, line or card marks the newest days as "still coming in" or "not final" (29 Dec 2026, below). The charts show
  the 14 days up to yesterday.
- Yesterday's sales not in yet: the last day that has them, called by its date ("latest: Sun 20 Dec"), never "yesterday".

`tests/sellora-ads-overview-chrome-test.js` keeps everything the page draws and looks for old figures in it.

**The dates on the Advertising pages (22 Dec 2026):**

- **Every range ends yesterday**, the last finished day (US Pacific). Today is in no range; it has its own button on Product
  Performance and Live vs Last Year. Only Last week (the last full one) ends on its own Saturday. The shared list is `PK_RANGES` and
  `pkRangeDays` in `src/app/core/page-kit.js`.
- **The change % is the whole range's.** Overview: `tVersus` / `tBefore` in `src/app/ads/placement.js`; 30 days against the 30
  before, 13 weeks against the same days 13 weeks before, Yesterday against the same day last week. Each box names the days it
  is compared with. Product Performance: `pxPrevPlan` / `pxPrevOf`. Ad figures or sessions that come a day late are compared
  over the days they have, on both sides. Days before the range not all held: no change, and the page says so.
- **This month** (Overview, Product Performance): the 1st to yesterday against the same days of last month. On the 1st it waits.
- **30 days is the one exception** on Campaigns, Search Term Analysis, N-Gram Analysis and Placement: it stops 8 days back (days
  8–37 ago), so that all its sales are in, and the words beside it say "final figures". It is the default there and the only
  window that suggests negatives and pauses. **30 days to yesterday** (Amazon's nightly report, with 30-day sales) is under More.
  Campaigns has 14 and 60 days too, read only when one of them is picked.
- **The dates are buttons** in a row under the filters (`runtime/ppc-layout.js`, 10.): Yesterday, 7, 14 and 30 days and This month,
  as far as the page has them; the one picked is solid blue. **More** holds the others: Last week, Last month, 60 days, 13
  weeks and your own dates. The page marks a button for More with `data-more` (its number is the order; Product Performance:
  `PX_MORE` in the layout); it stays the page's own button, and More's list presses it. The row wraps, so nothing is cut off in a
  narrow or zoomed-in window. The drop-downs of ranges (PPC History, Deal Calendar) are buttons too: `selChips` presses the page's
  own drop-down.
- **The days on screen stand beside the buttons in words**, and what they are compared with: "1 to 21 Dec compared with 1 to 21
  Nov"; "14 Nov to 13 Dec, final figures" (`adsWhen` in `src/app/ads/ads-dates.js`, in each page's own place for them:
  `tWhen`, `stWhen` … in `index.html`; Product Performance writes its own over its boxes). Days before the range that are not all held are not named.
- **Last month** is the Overview's and Product Performance's own. Product Performance keeps its figures day by day for 45 days
  only (`ASIN_DAY_WINDOW` in `backend/src/modules/ads/plumbing.ts`): Last month, and the change of 30 days, need days it no
  longer has, and the page says so. A longer nightly store is PR 14 of the 22 Dec 2026 plan.
- **Nothing marks the Overview's newest days** (Vishesh, 29 Dec 2026: "no need to say not final, we just have to show the best
  possible data"). Amazon adds a sale to the day of its click for about a week, so the newest ad sales still grow, and ACoS and
  organic share still come down. Until 29 Dec the Overview said so: "still coming in" on Ad sales, and from 25 Dec "not final",
  grey figures and changes, and dotted ends on the small lines. All of that is gone: every range shows the best figures there
  are, in its own colours (`tests/ads-not-final-test.js`). The pages that decide from a window (Search Term Analysis, N-Gram,
  Placement, Campaigns, the Campaign builder) still say it and still pause, negate, raise or lower nothing from such days
  (`adsFinalTxt` in `src/app/ads/ads-dates.js`).
- Product Performance's row of dates used to open together with What moved's header, which lay over it. Each now stays in its
  own place: the date buttons in the bar, the dates in words over the six boxes, Split into columns over the table, What moved in its card.

**The Overview: now, before and the change in one row (23 Dec 2026, step 4 of the Advertising plan):**

- **The table** (`tSideDraw` in `src/app/ads/side-by-side.js`, `#tSide`, look in `runtime/ppc-layout.css` 13a.) has nine measures, one line each:
  now, before, the change. Sales: All sales, Order items, Ad sales, Organic sales, Organic share. Ads: Ad spend, ACoS, TACoS, Cost per click.
  Order items stand under Sales, because they count every order and not only the ones from ads. The day-by-day table of 16 measures that
  stood at the foot of the page is gone; **all 16 are in the Excel file** (`T_ROWS`), whose first sheet, "Side by side", is this table (`tSideSheet`).
- **One comparison for the page** (`tCompare` in `src/app/ads/placement.js`): a box, its line in the table and the Excel sheet read the same sum, so
  they cannot disagree. Shares and costs of sale change in points ("pp"), the rest in %.
- **Compare with** (`tCmpList`, `T_CMP`) offers what fits the range: the same days 4 weeks ago, or for Yesterday also the day before. It changes the boxes,
  the words beside the dates and the table together. Another range starts at its own comparison again. Ranges with one comparison say it in words.
- **Six boxes in one row**: Ad spend, Ad sales, All sales, **Organic share** (new), ACoS, TACoS. ROAS, Order items, Sessions and Clicks are under
  More (`MORE` in `src/app/ads/ads-charts.js`). A press on a box brings its line in the table into view and lights it.

`tests/sellora-ads-side-test.js` checks each line against sums written out by hand; `tests/sellora-ads-overview-chrome-test.js` (1b.) opens the page at
six widths, light and dark, and fails when a figure is cut off or the page scrolls sideways.

**Product Performance fits its window (22 Dec 2026, Palak ma'am's comments; `src/app/ads/ppc-new.js`, look in `runtime/ppc-layout.css` 13.):**

- **Six boxes** right under the date buttons (`pxBoxes`: All sales, Units, Organic share, Ad spend, ACoS, TACoS), each with its change, a
  short line and its trend. The second set of the same totals at the end of the page is gone; the end holds the trend chart.
- **No "By brand" or "Periods" cards** between the boxes and the table (taken out on 23 Dec 2026, with the Summary that held them). The
  bar's Brand switch and date buttons show one brand or one period. How many products sold in the dates is in the All products row's tip
  (`pxSold`); on a day still running the order items stand beside the units of the same read, in the Units box (`pxOrderPair`).
- **The table opens on six figures** (`PX_MAIN`: Sales, Change, Ad spend, Share of ad spend, ACoS, Organic share). The other columns are in
  "Show" and "Columns". A browser that still had the 17 columns of before opens on the six once; columns somebody picked stay.
- **Share of ad spend** (`pxShare`) is the product's Sponsored Products spend ÷ all of it for the brand(s) in view. A search does not change it.
- **The product column is about 250 px** (it was 781): picture, category (or sub-category, below), ASIN. The category is Amazon's product type from the listing
  cache (`pxCatFill`, kept in this browser as `pxCats`); the long title shows with the mouse on the picture.
- **Category | Sub-category** (25 Dec 2026, Vishesh): a switch beside the table's title, right over the names, in the range report and in
  Columns by date (`PX.nm`, kept in the browser). The page opens on Category, as before. Sub-category is the product's own name
  (`pxNameOf`): the one typed by hand (`parentnames/{brand}`), else Amazon's own name for the parent without the brand, the size, the pack
  and the filler words, else the category. Cotton Print Club's start with "CPC". The pencil beside one (not on a phone) opens Listing
  Audit's own editor, so there is one list of names; a correction shows on every page that uses that list. "What moved" and a sort by
  Product go by the words shown; the search and the Excel file have both. It is not the catalogue's Sub Category (Variation Insights,
  Sales Analysis), which is the same for several parents.
- **No sideways scrolling** (`pxFit`): columns the window has no room for wait behind ‹ › over the table. The downloads hold every column.
- **One count**, active parents and active children, in the All products row. What else is in the totals is in the row's tip.
- **What moved** is a folded card under the table (`pxMovedOpen`), and the dates are written again under the table.

`tests/sellora-ads-products-test.js` checks the sums, the count and the columns; `tests/sellora-ads-products-chrome-test.js` opens the page at six
widths with every set of columns and fails when anything scrolls sideways or a figure is cut off.

`tests/sellora-ads-dates-test.js` checks every range against dates written out by hand; `tests/sellora-ads-controls-chrome-test.js`
opens every page at seven widths and fails when a date button is cut off or covered, and presses More's list.

**The data dot (22 Dec 2026)**, beside the title of every Advertising page: green "Data is fresh" (sales reach yesterday, ads at most
2 days old), orange "Data is getting old" (sales one day late), red "Data is old" (over 2 days, or missing; also a page's own source:
"Stock data is old" on Inventory Guard), grey "Checking". Never green over old figures: a page opens from the copy this browser kept
while the backend is asked again, so the dot stays grey until those answers are in and drawn (`adsFresh` / `adsAsking` in
`src/app/ads/ads-dates.js`; the words and colours: `dotState` in the layout). `tests/sellora-ads-dot-test.js`.

**Cleaner pages (22 Dec 2026, step 6 of the Advertising plan):** all in the layout (`runtime/ppc-layout.js` 11., `ppc-layout.css`
12b.), so `src/` and every figure are as they were:

- **A page opens on its title, its bar and its figures.** The notes (how a figure is worked out, data dates, why two reports
  differ, source tags) are behind the ⓘ, each under the name of its card: the lists `notes`, `msgs`, `now` and `brief` of each page
  in `PAGES`. A new note on a page goes in one of them. `now` is what changes how the figures read right now ("sales still
  coming in", figures missing from last night's run): first in the drawer, with a small dot on the ⓘ and, for the window, a chip
  under the bar. `brief` is a long line under a figure, cut to a few words. **What went wrong never leaves the page**: an error
  (`.err`, `.sta-bad`), a status line that stops suggestions, and any message while a page loads. The drawer follows the page
  while it is open: a note drawn anew is drawn anew in it.
- **One row of filters** on every page down to a 1,100 px window: Saved views, Review list and Data notes are in the ⋯ menu, which
  wears the number of changes waiting in the review list. On Product Performance the view (Range report / Columns by date) and the
  parent are in Filters. The chip of the date window is gone when it is the only one: the row of dates shows it.
- **A locked "Apply to Amazon" shows wherever a page offers a change, shut, with its lock** (since 26 Dec 2026: "you can lock it, but dont hide
  it", then "apply to amazon should appear everywhere"; from 22 Dec until then it was hidden). One button and one wording everywhere, from
  `core/page-kit.js`: `pkLockBtn`, and `pkLockWhy` beside it in a few plain words (Sellora can't change ads at Amazon yet, or only this account may
  not; and what to press until then). Over a long list it stands once, not on each line. What it waits for, step by step, is behind the ⓘ and in the
  line's tip. A new place that offers a change gets it too: `pkActions` has it built in, any other bar takes `pkLockSet(…)`.
- **What the lock waits for** is in one place, `staApplySteps` in `ads/search-terms.js`: the Editor role, the backend's route, the safety checks on
  the server, the switch (`config/adsApply`) and the person's own Apply right. **The switch alone opens nothing**: the five safety checks are marks
  in the code (`STA_SAFE`), no setting can stand for one, and each is set to true only by the change that builds that check. Nothing else has to
  be undone on that day, but a place with no Apply of its own yet (`pkLockSet`: the bars of ticked rows, Campaigns' among them, Today, the Campaign builder, Dayparting's
  proposal) stays shut and says so until one is written for it; its changes go through the review list. `tests/ads-apply-lock-test.js`,
  `tests/sellora-ads-apply-everywhere-chrome-test.js`.

- **A pinned table header stays under the bar** when what stands above the table changes height with no scroll (a message goes, a
  box gets a second line, the top bar gets compact): the layout asks the grid to place it again (`gridPins`; `pin` in the build's
  hook, core/grid.js `pkGridPin`). The lines of `brief` are marked at once when the page draws them (`changed`), not with the next
  pass, so nothing above a table changes its height twice (the boxes keep the room of their longest line, `--sx-q`).

`tests/sellora-ads-clean-chrome-test.js` opens every page and checks all three.

**The details panel (26 Dec 2026)** (`#pkDrawer`, core/page-kit.js) stands over the page's top bar on the Advertising pages, so its name, its line
and its Close button are always in view; on a computer it ends where the left menu begins. A phone's left menu, the box that confirms an Apply and
the message line still open over it (the z-index numbers: `runtime/ppc-layout.css` 1.). `tests/sellora-ads-details-panel-chrome-test.js` looks up what
lies over each of them at four window sizes, and checks that Apply shows shut wherever a page has it.

**Everyday names (23 Dec 2026, PR 11 of the Advertising plan):** the pages use the names of the photo Vishesh gave, and plain date words.

| On screen | Was | In the code and the files it is still |
|---|---|---|
| **Burning Money**, **Worth Scaling** (N-Gram Analysis) | Waste patterns, Winner patterns | the classes `waste` and `winner`; "Waste" and "Winner" in the CSV and in the Excel table |
| **Reduce / Pause**, **Scale Up**, **Consolidate Overlaps** (the boxes' links) | Negatives and lower bids, Raise bids, Keep the lead path… | |
| **Actions at a Glance** | Where to act, Do first | |
| **Potential Budget Recovery** | Money at stake | `staStake`; the Excel column "Money at stake". Product Performance's Money at stake is another figure (sales lost too) and keeps its name |
| **Spend by Opportunity**, **Top Recommendation** | Named below, Top suggestion | |
| **final figures**, **to confirm** | settled, provisional | `settled` and `provisional` in the data and in what was saved |
| **Last week**, **Day before**, **Last month** (4 weeks back, same weekday) in "Compare with", each with its days | Same day last week, The day before, Same day 4 weeks ago | the keys `''`, `before`, `w4` |

Saved views, links, settings, file names, sheet names, column heads and the CSV's words did not change. The page kit (`core/`) did not
either: the Advertising files change its words for their own pages (`adsWinTxt` and `adsStakeChips` in `ads-numbers.js`, `PK_RANGES` in
`ads-dates.js`). `tests/sellora-ads-names-test.js` fails when an old name comes back.

**First screens (23 Dec 2026, PR 18 of the Advertising plan):** seven more pages open on their answer, and the rest of each page is one step
in, in a **fold** (`<details class="af-fold" data-fold="name">`, or `afFold()` for a page that draws itself; `src/app/ads/first-screens.js`). A
fold a person opened stays open for them in that browser (`localStorage` `sellora.folds`). No figure is worked out differently and nothing left
its page:

| Page | Opens on | Moved, and where |
|---|---|---|
| N-Gram Analysis | Burning Money (Worth Scaling when there is none); a box is a tab, "All" shows every pattern | Small search terms: under the table |
| Placement | tabs Needs a change, Lower, Raise, Wait, All: the ones that need a change | the five boxes, the chart and the two nightly tables: folds under the table; Keep, Not enough data and the like: chips under Wait and All |
| Dayparting | best hour, slowest hour and the 24 hours, "Orders only" until ad spend by hour is connected | the week by the hour and the sales calendar: folds; with an hourly upload also the proposal, the schedule, Apply to Amazon and the ad boxes |
| Inventory Guard | three tabs (out of stock, low cover, back in stock) and one open list | the other boxes, Campaign safety, the watch list and "Every list": "More stock lists"; next 14 days and every product: folds |
| Deal Calendar | the next 6 weeks (it was 26), products with a deal first | the counts: a fold under the grid. Its Excel and CSV hold the weeks on screen, as before |
| Live vs Last Year | "Today: 17% ahead of last year", the same boxes, long money short with the exact figure in its tip | the table beside the hours, the running total and the trend: folds |
| PPC History | the list of changes | results of changes and the counts: under the list |

CSV and Excel hold what is on screen, as they always did, so press All first for every pattern or every placement. A search on Inventory Guard
looks through every list and every product.

On a phone Deal Calendar's grid is a card a product with its weeks in it, and the charts of Live vs Last Year are drawn for the narrow window.
`tests/first-screens-test.js`, `tests/sellora-ads-first-chrome-test.js`.

**Today, and Postpone and Remove (23 Dec 2026, step 7 of the Advertising plan):** the first page of the Advertising menu, "9 things to
do · $981 at stake", with its count beside its name.

- **No new rule and no new figure.** `src/app/ads/today-calc.js` (pure) turns the suggestions other pages already make into up to 15
  actions: the Overview's Recommendation (`ADSH.read`), Search Term Analysis's Competing paths and Worth scaling, N-Gram's Waste
  words, Placement's changes. Money being lost comes first, the most on top, then what can grow, by the ad sales it has now. The
  money at stake is the Overview's own "Spend by Opportunity": each campaign once.
- **Add to bulk file** first shows the changes (each made by the page whose suggestion it is: `staQuick`, `ngQuick`, `plxItem`), to
  tick; they go to the shared review list, approved, and "Download bulk file" is that list's own preview. Nothing goes to Amazon. For
  products out of stock a whole campaign goes in where every ad in it is out of stock. In a campaign with other products too, only the ads of the
  product without stock (26 Dec 2026), each by its **Ad ID**, which is the only way Amazon's file takes one ad: next point.
- **One product ad in the bulk file** (26 Dec 2026, `src/app/ads/ad-ids.js`; **off** until the backend's timer `adids` is switched on, `docs/fill-listing.md`): the single ads of Today's
  "Ads on out-of-stock SKUs", and every pause or turning on of a product ad on Inventory Guard's cards (from its details through "Send to review"), can go in the file, and "Undo this
  file" puts the very same ad back. While the list of Ad IDs is not there, lacks the brand or is over 72 hours old, both pages are what they were. An ad is found by brand, campaign, ad group
  and SKU, and only when exactly one is; anything else stays out and says why. The id is written into the change when it is made (`stock.adId`), never later. A pause of a SKU whose own stock is not known
  from a read of the last 24 hours, or in a launch or ranking campaign, never gets one. On Today a SKU with units in FC transfer (or not known) stays out too; Inventory Guard's cards go by their own rules there, as
  before. A paused ad stops its ad group for other changes only when no other product's ad runs in it. Tests: `tests/ads-ad-ids-test.js`, `tests/sellora-ads-ad-ids-chrome-test.js`.
- **A whole campaign in the bulk file** (26 Dec 2026, `search-terms.js`, A CAMPAIGN'S OWN ROW): its row holds its Portfolio ID and End Date, because by Amazon's help it leaves its portfolio, or loses its
  end date, without them. Both come from `adPortfolios` (the backend's `ent`), read in the last 26 hours; not known, the campaign stays out of the file and the page says why (`docs/fill-listing.md`). One
  function, `staCampRow`, writes every such row: pause, turn on, undo, a launch's undo, and "Download again", also of a file from before. Tests: `tests/ads-camp-row-test.js`.
- **Done** (26 Dec 2026) is for what somebody changed in Amazon without the file: tick it and pick the day (for a bid, on a day
  the record was read: before or after that reading, because the record shows an earlier change already). It is saved in the same shared
  review list (`adsActions`, no new table or rule) as a downloaded change is, with `hand: 1`, the person and the day, so no page suggests it
  again. Amazon's record (`adEntities`, for a product ad `adGroup`, read once or twice a day) then shows it, with the value that was really set
  there, and PPC History compares the 14 days before with the 14 after. Not in the record 7 days later: it is off again by itself and
  suggested again. Product ads that the file cannot take (to turn on, or to pause without an Ad ID) are listed there too. The review list has the same for
  changes that wait there ("Done by hand"). `search-terms.js`, DONE BY HAND; tests: `tests/ads-done-by-hand-test.js`.
- **Biggest keywords, one by one** (26 Dec 2026, `src/app/ads/today-jobs.js`) stands under the actions: the bids to lower and the pauses that the
  cards already hold, one line for each keyword or target, by its spend above the target ACoS. No new rule: the lines are made of what
  `tdyChanges` gives while it counts. Beside ACoS and orders each says how much went to small searches (the spend of its ad group less that of the
  ad group's listed search terms; the report has one row for each ad group and term, not for each keyword), what a click cost in the last 7 days beside the bid, and the highest bid on Top of Search. Tests: `tests/ads-today-jobs-test.js`.
- **Postpone** (7 days, or until the day picked) and **Remove** (until there is something new) are one file, `src/app/ads/ads-marks.js`, for Today, Search Term
  Analysis and Inventory Guard. Both ask first in a small window (26 Dec 2026): until which day, and why, which can stay empty.
  Kept in `history/adsmarks`, so everybody sees the same and no new permission was needed. They take
  a suggestion off a list, never out of a figure. A suggestion put away on one of those pages leaves its action on Today too.
  Until 24 Dec 2026 the buttons said Snooze and Dismiss (Sales Alerts' still do). Only the words changed: the marks are still saved as
  `snooze` and `dismiss`, so everything put away before stays away. Remove says on hover and to a screen reader that only the
  suggestion leaves its list, because it stands beside keywords, products and campaigns.
- **The day's list** is kept in `history/adstoday` (kinds, counts and money, no names): the page opens on it while the figures are
  read, and the menu can count without reading anything else. Whoever opens Today writes it; making it at night is for the new server.
  An action put away since for one of its two brands stands with the other's count and money, and the headline then leaves the money at
  stake out until the figures are in. A list judged by unit costs (`u` not 0: this page made such until 24 Dec 2026) is not opened on.
- **A file made at once** (26 Dec 2026: "Add to bulk file" in the details of a row, "Download bulk file" on Inventory Guard) is a record too:
  its changes are first saved in the same shared review list (`adsActions`, no new table or rule) as downloaded, with the person and the time,
  and then the file comes. So they stand under Downloaded and done with "Download again" and "Undo this file", in PPC History, and are
  marked done when Amazon's data shows them, like every other bulk file. Not saved: no file, and the page says why. A change that is on the
  list already is moved on, never written twice. The rows of the file are what they were; with both brands on screen, Inventory Guard now gives
  a file for each brand (it was one file with both in it, and each brand's ads are in an account of its own). `search-terms.js`, A FILE MADE
  AT ONCE; tests: `tests/ads-file-record-test.js`, `tests/sellora-ads-file-record-chrome-test.js`.
- The page adds itself to `TABS`, `TAB_TITLE`, `TAB_INHERIT` (it comes with Search Term Analysis) and `PK_PAGES` from its own file.

`tests/ads-today-test.js` (the sums, the marks, the file), `tests/sellora-ads-today-chrome-test.js` (the page, with real clicks).

**Search terms and Targeting, two cards (23 Dec 2026):** Search Term Analysis opens on two cards side by side: **Search terms** (what
shoppers typed) and **Targeting** (the keywords, product targets and auto targets we bid on). Before, one strip took its spend, sales,
orders and clicks from the targeting report and its rows, suggestions and Money at stake from the search-term report, and targets
had one hidden view ("By target").

- **Each card has its own figures, line, boxes, tabs and table** (`src/app/ads/search-terms.js` `staParts`, `staPartFigs`). Search
  terms: Burning Money (by search term, by word), Worth Scaling, Competing Paths, All Terms. Targeting: Burning Money (was "By
  target"), Worth Scaling and All Targets (both new: these targets were judged before, but never listed), New. Campaign × Product is
  about products, so it stands under both and is part of neither.
- **The view says which card is open** (`staPart`), so nothing new is kept: old links (`view=burn&sub=target`) open Targeting. The
  new views are `tall` and `tscale`.
- **The two totals are close, not equal, and are never added up:** two reports of Amazon over the same clicks, one split by what was
  typed, one by the target that caught it. The ⓘ says how far apart they are. Search terms with fewer than 3 clicks and no order are
  kept as a total per brand only: they are in that card's ad spend and not in its table, and their clicks are not kept, so the
  card has no Clicks. Under a search or a filter both cards are the rows that pass.
- **No new rule:** a target's badge and next step are `staTgtVerdict`'s. Verdict and Tag now work on targets too, and the Excel
  file's Summary has each card's totals under its own name.

`tests/sellora-ads-two-cards-test.js` (the sums and the rules), `tests/sellora-ads-two-cards-chrome-test.js` (with real clicks).

**The Campaign builder's other goals, drafts and Launched (23 Dec 2026, PR 21 of the Advertising plan):** the page of the table above
(Advertising › Optimise → Campaign builder), its second part.

- **Four goals.** Best words is PR 20's. **New product** (stock, no ads running): an auto and a phrase campaign, each phrase word blocked
  in the auto one from day 1. **Own brand**: the searches with your brand's name, and your own product pages, judged against Sellora's
  50% for brand words. **Rivals**: the pages of the ASINs or Amazon links typed. The rules are in `src/app/ads/builder-goals.js`
  (no page), the kinds of row Amazon gets in `LNF_ROWS` of `launch-file.js`: one place to correct a kind Amazon refuses.
- **Save draft** keeps a build for the whole team: a launch in `adsActions` with the status `draft` and what was typed (`draft`, lists of
  pairs, never a word as a field's name). Its words count as taken. It is on no tab of the review list and not in PPC History until it is
  sent; then the same item goes on. A deleted one is `removed`, with its content.
- **A saved draft stays as it was saved** (24 Dec 2026, every goal; until then only Best words kept its picked words, and a draft of the other goals picked
  again with each day's figures: 2 pages became 40 in one check). Saving makes the words and pages in the build the picked ones (`B.only`, in `draft.only`), and
  keeps the campaigns they are in with their budgets and what else passed then (`draft.camps`, `draft.seen`; `cbKeep`, `cbKept` in `builder-calc.js`). Opened
  another day: only the picked ones, each in the campaign it was saved in (a word of Best words gets no campaign of its own for reaching 10 orders later), and a
  campaign that holds exactly what it held then has the budget it had then (`cbKeptBud`); a typed budget or total goes first, as before. **The rules are looked at
  every day all the same**: a picked word or page that does not pass today is left out with its reason (no order any more: "No order"), and is back when it
  passes. What passes today and did not then is listed apart under "Left out: **New since saved**" (`cbNewer`), with Add, and a line over the build says how many
  and which of the draft's own are left out today (`cbSince`). Start bids are not kept: they follow today's cost a click and the target, unless typed. A build
  that is **not** saved follows the days and the figures as before. A draft saved before this change opens with the words, pages and budgets of its saved
  campaigns (`lndKeepOf`); nothing can be called new there. The picked ones belong to their goal: another goal picks its own, and they are back with the first.
  Tests: `tests/ads-builder-drafts-test.js`, and with real clicks `tests/sellora-ads-builder-drafts-chrome-test.js`.
- **The words stay where they stand when the night's line goes** (24 Dec 2026): "Reading last night's figures…" went and every word jumped up, 57 px on a
  phone. `cbNightOver` keeps the line's place and fits it after Advertising's layer has drawn (the row under the bar loses its margin, on a phone the line of the
  dates comes in), so the words are back where they stood before the screen is painted; `cbMsgFree` gives the place back with the next press of days, brand, tab
  or box. And a link button of the builder is no longer filled blue under the mouse (`ppc-layout.css`): its blue words were lost in it.
- **A press counts while the page fills in** (24 Dec 2026). Reports, names and stock come in one after another, and each draws the page again. When that
  happened between the press and the release of the mouse, the button was gone and nothing opened (4 of 318 openings in a real browser). `cbPressKept` now
  clicks the button in its place, when it is the same product, tab, box, goal, Build or word. Buttons that save, send, delete or make a file are left out: they wait
  for a press on what is shown now.
- **Launched** (`src/app/ads/launched-calc.js`, no page, and `launched.js`): the drafts; every campaign made here, found by its name and
  later by its ID (`cids`), with where it stands, its figures (`adCampDays` from its first day; until that is saved, the 30-day targets)
  and no verdict in its first 30 days; and, once a new exact keyword has 3 orders, a negative for its word in the old campaigns of the
  same product. That is an ordinary item of the review list (`lid`: the launch it came from), 60 a day a brand as everywhere.
- **Address**: `#cbuild?tab=build&goal=new|own|rivals&p=&d=` (d: a draft) and `tab=launched`.
- **Tests**: `tests/ads-builder-goals-test.js` (its made-up account is also `ads-builder-drafts-test.js`'s), and the real clicks in `tests/sellora-ads-builder-chrome-test.js`.

**The Campaign builder's Full way (from 31 Dec 2026):** everything set by hand, as in Amazon's own form, beside the four goals. It comes in parts.

- **Part 1, the file** (`src/app/ads/launch-file.js`): a launch with `v: 2` holds campaigns with their own state, dates, portfolio, bidding and placements, each with several ad groups,
  and an ad group its keywords (three match types) or products (alone or expanded), an automatic campaign's four groups, and its negatives. `lnfForm` reads a launch of the four goals and
  one set by hand as one form, so one function writes the rows (`lnfRows`; each kind in `LNF_ROWS`); the four goals write the very rows they wrote. `lnfFaults` lists all that Amazon
  would refuse, each with its place. A launch set by hand is held in the review list only by a name that is taken (`lnfHold`): what runs beside what is the person's choice there.
- **The test file of every kind** (`lnfTestAll`, its button under Launched: `lndTestHtml`): two paused campaigns with one row of each kind, from what the page knows (the brand's best-selling
  advertised size, a word that sold for it, four other ASINs). Whoever may download sees it until Amazon has taken it once. **Not proven with a real upload yet**; two kinds are the least
  sure: a negative product for a whole manual campaign, and the four automatic groups with bids of their own. A kind Amazon refuses is corrected in `LNF_ROWS`.
- **Part 2, the page** (`src/app/ads/full.js`, its maths in `full-calc.js`): on the Build tab, Quick (the four goals) or Full (`CB.way`; the address says `way=full`). Full is one form with
  Amazon's names in Amazon's order: settings; ad group and products; keywords, a square for each match type with its bid; bidding strategy and placements; beside it the checks, the most a click
  can cost, the rows of the file and the buttons. The order of the parts is one list, `FU_PARTS`.
- **What stops and what warns** (`fuPoints`): only what Amazon would refuse, or what is not filled in, stops the file. Low stock, not for sale, a word that runs already, few clicks a day, Enabled:
  yellow, the person's own choice, and written into the launch's `why` for whoever approves it. A launch set by hand never holds back another one's words (`staRlFree`).
- **What is typed is kept**: in this browser as it is typed (`localStorage` `cbFull`), and by "Save draft" for the team, on the shared review list like Quick's. A bid stays what it was given: no
  figure of a later day changes it.
- **Drawing while somebody types**: a field that is left draws the page a moment later (`fuLater`), once the focus is on the next field and no mouse button is down, so Tab and a press right after
  typing work; a date being typed redraws the checks alone (`fuSide`).
- `cbDo` (send, download) takes what it needs from `cbJob` (Quick) or `fuJob` (Full), so both ways write, send and undo through the same lines.
- **Part 3**: several ad groups (a tab each over the two parts that belong to one, `fuTabsHtml`); a list pasted from Excel, whose cells may hold the match type and the bid (`fuTable`; the box
  "Paste a list" says what would go in before it does, `fuPvHtml`); negative keywords and products of the campaign or of one ad group (`fuNegHtml`). A negative that stops a keyword of one's own
  (`fuStops`) and one keyword in two ad groups are yellow points.
- **Part 4**: an ad group targets keywords or products (`pt`; what the other holds waits and is not in the file): products by ASIN or link, alone or expanded (`fuPagesHtml`). An automatic campaign has a
  switch and a bid for each of Amazon's four groups (`fuAutoHtml`), beside what a click costs there now (`fuCostAuto`). One editor for every bid (`fuEdGet`, `fuEdSet`, `fuEdOut`).
- **Part 5, where a build can start**: "Copy a campaign" (`fuCopyHtml`, `fuCopyIn`) reads a campaign of Amazon's record (`adEntities`; its products from `adIds`, else from the 30 days' report) and makes a
  new one of what is on in it (`fuCopy`): paused, with a number behind its name (`fuFree`); what stays behind (paused things, category targets) is named. "Copy" beside a launched campaign does the
  same from the launch (`fuAgainIn`), and "Open these in Full" takes over Quick's build and leaves Quick as it is (`fuQuickIn`). A form holds several campaigns now (`fuCampsHtml`), which go out in
  one file. Whatever would take the place of an unsaved form asks first (`fuOffer`, `fuAskHtml`).
- **Part 6, what Amazon took** (`lndTook` in `launched-calc.js`, `lndTookHtml` in `launched.js`): once a campaign made here is in Amazon's record, Launched holds the rows of its file against it, by kind, names
  those that are missing and makes a file with only them, for the campaign and ad group as they are at Amazon (`lndMissFile`; a step `missing-rows` in the launch's history). For 14 days
  (`LND.TOOK`), as people change a campaign later on; a test file's always. Product ads are known to be missing only while `adIds` is read. A campaign that is not there while the others of
  its file are was refused, and has a file of its own.
- **Part 7, what Amazon would bid** (`fuAskBids`, `fuAmzHtml`): a press asks Amazon, through new Sellora's backend (`?route=ads:bids`, `ask-amazon.ts`), for the products and the bidding of the ad group on
  screen. Its middle figure stands under each bid, the range in the open bid; nothing changes until "Use" is pressed, and then the person's own bids can be put back. Another product or another bidding
  and the answer is gone. **Not proven with a real answer of Amazon's yet.**
- **Categories to target** (`fuCatsHtml`, `fuAskCats`; an ad group's `cats`): under Product targeting, "Categories" asks Amazon which ones suit the products of the ad group (`?route=ads:cats`): the file needs
  Amazon's number of a category, which nobody knows by heart. One added can be narrowed by a price (under or over) and by stars, as the bulk file's `category="…" price<… rating>…` (`lnfCat`). A brand or a
  price from–to is not offered: how the file writes it is not known for sure. Amazon's record names a category where the file has its number, so "what Amazon took" finds it by its name, and a copy of a
  campaign leaves its categories behind and says so.
- Tests: `tests/ads-builder-full-test.js` (the file), `ads-builder-full-page-test.js` (the form), `sellora-ads-builder-full-chrome-test.js` (in a real browser).

**The Campaign builder from the other pages (23 Dec 2026, PR 22 of the Advertising plan):** `src/app/ads/builder-links.js`, called by the pages below and by
`builder.js`.

- **Search Term Analysis**: a search term that is ready for its own campaign has "Campaign builder →" under its next step (that word, in the days on screen);
  several ticked: "Build with N words →" in the bar of the ticked rows (one product: its build; several: the Words tab with them ticked, kept in the address;
  an open build keeps its own days).
- **Product Performance**: a product opened by its name says how many of its words are ready and opens the builder with them; with no ads running, the goal New
  product. The search terms are read then, not when the page opens.
- **Inventory Guard**, Ready to advertise: a size in no campaign opens the goal New product with that size.
- **What is offered is what the builder would take**: the same functions decide (`cbWords`, `cbChecks`). Under 30 days of stock or not for sale: the reason instead of
  a link; ads over the target ACoS: it says so. No start bid is raised over the
  brand's own target (`cbLift`, as `atgOverOwn` on the other pages) unless the target was typed in the build. An ACoS is judged to a
  tenth of a percent, as it is shown (`atgR`). Stock counts the units in FC transfer, as Inventory Guard does (`cbUnits`). An account that may not open the
  builder sees none of it.
- **A build that is open already is never replaced without asking**: one begun or changed by a person, or a draft. Add to it, save it as a draft first, open the
  other one, or keep it. Only a build another link opened and nobody touched makes room. Words that are not ready any more stay out, and the page says why.
- **Picked words stay the picked words** (`B.only`, 24 Dec): a build made for some words (a link, or ticks on the Words tab) holds those, also in other days, after
  newer figures and as a draft; what gets ready later is offered under "Left out: Not picked". A draft of a whole product keeps the words it was saved with. A
  draft saved before has no `only`: the words of its campaigns count.
- **A product whose ads are all off** is no new product (`cblOff`): Product Performance, Inventory Guard and the goal New product say what those ads did in the last
  30 days, and the two pages give no link.
- **Address**: `#cbuild?tab=build&goal=&p=SP|<ASIN>&w=<SP|word, a line each>&s=<sizes>&win=&from=st|ppcn|invguard`; `from` goes once it is opened.
- **Tests**: `tests/ads-builder-links-test.js`, and the real clicks in `tests/sellora-ads-builder-links-chrome-test.js` and `tests/sellora-ads-builder-open-chrome-test.js`.

## The sidebar and the top bar (UI 6, 17–18 Dec 2026)

The menu is a column down the left on every page (`src/index.html` `#sideNav`; the looks in `src/styles.css` "THE
SIDEBAR (UI 6"; when things open, fold and glide in `src/app/core/sidebar.js`; every move itself in `core/reveal.js`;
what opens is still decided by `core/nav.js`):

- the logo (the Sellora S, 23 Dec 2026: drawn once in `src/index.html` as `#selloraS`, its colours `--logo-*` in `styles.css`; the sign-in
  screen and the Dashboard show the same one; a click opens the Dashboard), then the modules with their icons: Dashboard, Research, Sales, Listing, Advertising, Inventory, Reimbursement,
  Social. A module's screens slide open under it, one module at a time; the module of the screen on view opens by itself.
  The module and the screen on view are dark pills (the screen with a ›); a module opened only to look in has the soft
  tint. Rights hide modules and screens as before (`applyPerms` puts `.hide` on them; `#sideNav .hide` always wins).
- in a module with groups (Sales, Listing, Advertising) each group's small grey label ("1 · Fix & improve") stays at the
  left edge as a heading, and its screens sit one step (14 px) in, with a thin guide line down their left — the same
  folded and in the phone drawer. A module without groups keeps one line down its screens.
- « / » folds it to icons (76 px): the name in a tooltip on hover, a module's screens in a floating panel beside its icon
  (closed by a pick, a click elsewhere or Escape). The choice is kept in this browser (`localStorage selloraNav` =
  `mini` / `open`); with no choice yet, folded on a window under 1280 px wide.
- count badges on Sales Alerts (the products to watch: `alFor('ALL')`, the Dashboard's number) and Action Tracker (new on
  your tasks: the bell's `tkBellUnseen()`); a shut module shows the sum (a red dot when folded). Nothing is loaded for them.
- at the foot, the Light / Dark pill: the same switch as the sun / moon in the top bar (a press presses `#themeBtn`; the
  pill follows its `aria-pressed`).
- on a phone (860 px and under) it is the ☰ drawer, shut after a pick.

The top bar is pinned on every page (`.main > .topbar`, 64 px): the trail (module › group) over the page title; on the
right the TEST LINK pill (the ERP data preview's, moved in from the corner), 🌙 / ☀️, ✨, 🔔 and the profile avatar ▾
(who is signed in, Settings, Access for admins and Access viewers, Guide, the layout's Developer setting, Sign out). Every
button keeps its id and its handler (`theme.js`, `dashboard.js`, `fix-status.js`, `settings.js`, `nav.js`, `auth.js`).
The bottom-right corner stays free for the test site's ⏱ Speed button (not in this repo).

**A page's own sticky bar** starts under the top bar: ask `navTopH()` (`core/nav.js`), never measure `.side` (the
sidebar takes no height). The PPC layout measures the same bar.

**A page is never wider than the window.** Beside the sidebar the page column is 256 px (folded 76 px) narrower than the
window, so a rule that keeps a row on one line "above an N px window" can push the page past the window. Product
Performance's bar did (18 Dec 2026): one line above 1100 px, it needed about 1150 px and had 1184 px at a 1440 px window,
fine on Windows' fonts and 32 px too wide on Linux's (DejaVu Sans is about 15 % wider than Segoe UI). Now the PPC layout's
`ppcnFit` wraps it (`.sx-pxwrap`, the same look as on a narrow window) only when even its shrunk row does not fit, and
back to one row once there is room. Every screen is checked with names at 1280 px, the narrowest window that shows them by
default; a failure names the element that sticks out.

**Motion** — all in one shared helper, `core/reveal.js` — has ONE switch, ✨ in the top bar (`localStorage
selloraDashFx`). ✨ on: it always plays, on every PC; the computer's own reduced-motion setting (Windows: "Animation
effects") is not read (decided 18 Dec 2026). ✨ off: nothing moves, `html.sb-still` turns every transition and animation
of the menu, the top bar and the cards off and everything is there at once. Fast and snappy, the times in one table
(`RV_MS`, written on `<html>` as `--mv-*` for the CSS): hover and the dark pill gliding to the screen picked 120 ms, a
chevron 150 ms, the fold 190 ms, a module opening 200 ms with its group labels fading in first and its screens following
28 ms apart. The moves: the slide, the glide, the floating panel, the Light / Dark pill, the sun and the bell on hover,
cards rising into view as you scroll (every page but the Dashboard, the Sales Dashboard and Variation Insights, which move
by their own code and still follow the computer's setting). It is only ever a look: nothing waits for it, a click works
while it moves, and if the code fails everything is simply there (the rising cards move only, never fade, so their text
keeps full contrast; every move only says where it comes FROM and has a time limit).

Tests: `tests/sellora-sidebar-test.js` (the markup, the order, `navTopH`, the remembered fold, the badges, ✨ as the one
switch, the times, the labels-first slide, the groups' CSS) and `tests/sellora-sidebar-chrome-test.js` (real clicks in
headless Chrome on every screen, with names at 1280 px and folded; no page wider than the window; Product Performance's
bar wrapping only when it must; the groups with names, folded and on a phone; the times; clicks while things move; the
rights, the 4 controls, the pill; motion still on with the computer's reduced-motion setting and off with ✨ off; the
animation code failing; a stand-in ⏱ Speed button; the phone; screenshots in `SIDEBAR_SHOTS` or the OS temp folder). It
waits for the thing itself (the menu still, a screen done drawing), not for fixed times. A check that measures time (a
frame's length, an animation's duration, a timer, a click landing mid-move) is strict on a PC but only a WARN on CI
(`CI` set): GitHub's small shared runner cannot time frames reliably. What is on screen stays strict everywhere. On GitHub, `scripts/run-tests.js`
also writes each failed check as an annotation on the run, readable without the log (which needs admin rights).

## The tables (Tabulator)

The Advertising tables are drawn with **Tabulator 6.7.1** (MIT), a copied file served from our own site:
`public/vendor/tabulator-6.7.1/` (where it came from, sizes and sha256: `FROM.txt`; never npm, never a CDN). It loads
only when a page with a table opens. `src/app/core/grid.js` (`pkGrid`) is the one wrapper; `pkTableKit` hands it every
table it frames, so a page needs no change to get it. (One exception: **Campaigns** keeps its own drill-down table from UI 5, `PKG_OWN` in `grid.js`.) **The page still makes every row and every figure:** it draws its
own `<table>` as before (its tests read that), the grid draws the same rows in its place, and the page's table stays in
the page, hidden, as the one that works. A click, tick or choice in the grid is passed to the same element of the page's
table, so the page's own handlers run; a redraw of the page's table is followed on the next frame.

- rows 36 px (compact) or 40 px (comfortable): a switch in the ⋯ menu and the Columns menu, kept as `sellora.grid.rows`;
- the first column frozen; a long campaign name keeps its end ("…" in the middle), the whole text on hover;
- the column order: name, verdict, next step, Spend, Sales, ACoS, Orders, CPC, CVR, Impressions, then the rest;
- a totals row pinned at the bottom, in view while the table runs past the screen: the page passes its rows' figures
  after filters as `pkTableKit(id, { totals: { sp, s, o, c, i, n, what } })` (ACoS, CPC and CVR from the sums), and a
  `tr.tot` row the page draws is pinned too. Only where rows add up (not N-Gram or By word: a term holds several words);
- the Columns picker is pkTableKit's (same key, `sellora.cols.<page>`); the header sort is the page's own, written to the
  address as `sort=<column>~asc|desc` (`pkHashSet` keeps it) and read back when a link opens the page;
- only the page scrolls: the header sticks under the bar, no scroll box inside the table, 500 rows a page as before.

If the library does not load or throws, the page's own table shows as today: nothing is ever blank. Off switch for one
browser: `localStorage.setItem('sellora.grid', 'off')` (the layout's `classic` switch turns it off too). Our look for
it is `public/pk-grid.css` (tokens only, so dark mode follows). Tests: `tests/sellora-grid-test.js` and
`tests/sellora-grid-chrome-test.js` (headless Chrome, served and blocked).

### Paging: the first page at once, the next two in the background, the rest when reached (17 Dec 2026)

Tabulator measures every row it draws. Handed a whole page of the table at once (100 rows on Search Term Analysis, up to
500 elsewhere) it took seconds to appear, and again on every page (in headless Chrome with 1,200 made-up search terms:
18 s for 100 rows, 87 s for 250). Two causes, two fixes:

- **The look had `:has()` rules**, and Chrome checked the whole page again for every row it measured. `pk-grid.css` has none
  now: `grid.js` marks the same cells with classes as it reads them (`pkg-sorts` a sortable heading, `pkg-ctlbox` /
  `pkg-ctl` a part holding a button, a choice or a tick box, `pkg-two` a name with a small line under it). The marks go on a
  copy of the cell, never on the page's table. Screenshots of every Advertising page are the same as before.
- **The grid draws a page of 25 rows at a time** (`PKG_PAGE`, about one screen): the first page as the table opens (or the
  rows down to the bottom of the screen, when redrawn while scrolled down), the next two pages (`PKG_AHEAD`) right after,
  in the background, one page per idle moment, and any later page only when the person scrolls to within two pages of
  the last row drawn. Rows drawn stay drawn: a tick or an opened row never shortens the table, and while Tabulator empties
  and refills it the table's place is held, so the screen no longer jumps to the top after a tick far down (it did since
  UI 3).

Same test data after: the first rows show in about 2 s (100 or 250 a page), the next page in under 2 s. Nothing is read
again for it: every row is already in the page, made by the page's own code from the data it read once (each cache is
read once per visit, shared by every screen that needs it, kept in this browser, and the backend only asks Supabase
whether it changed). The totals row is still the page's own figure for every row after its filters, never the rows
drawn so far. The page's own pager (100 or 500 a page) is unchanged; each of its pages opens the same way. Tests:
`tests/sellora-grid-paging-test.js` (no `:has()`, how many rows, the plan in the code) and
`tests/sellora-grid-paging-chrome-test.js` (headless Chrome, 1,218 terms: 25 → 75 → 100 rows, totals, a tick far down,
Next, 250 a page).

## Save errors in plain words

A failed save never shows the database's code or its English ("Not saved: permission-denied."). `core/save-errors.js`
puts it in words; use it for every new message about a failed save or read:

- `saveErrWords(e)`: the whole sentence, one full stop: "You don't have permission to save this." or "Not saved: …."
- `saveErrWhy(e)`: the reason alone, to go inside a sentence: `'Could not save the mark (' + saveErrWhy(e) + ').'`
- `readErrWhy(e)`: the same for a failed read ("you don't have permission to see this").

Our own messages are shown as they are, without their last full stop (so "… not saved.." cannot happen). A code is never
shown. `tests/sellora-save-errors-test.js` fails when a screen shows a failed save's `e.message` or `e.code` as it is.

## Colours and dark mode

Every colour comes from a token. The tokens are at the top of `src/styles.css` in **three lists**: light (`:root`), dark
(`:root[data-theme="dark"]`, the sun / moon button in the top bar, `core/theme.js`), and the same dark list again for a
computer set to dark when nobody has chosen (`@media (prefers-color-scheme:dark)`). Keep the two dark lists identical.
A screen with its own palette (Sales Dashboard's `--sx-*`, Sales Alerts' `--al-*`, Forecast's `--fo-*`, …) has the same
three lists for its own names.

- **A new colour is a token**, added to all three lists under one name, never a `#hex` or `rgb()` in a rule, in the
  markup or in a screen's code. Code that draws (an SVG chart, an ECharts option) writes `var(--name)` into the SVG, or
  reads the token when it draws and draws again when `data-theme` changes on `<html>` (sales-charts.js, the Sales
  Analysis charts and the Parent Performance / BSR panels do this).
- Text is `--ink`, `--muted` or `--faint` (each at least 4.5:1 on the cards, in both themes), or a status `-ink`
  (`--accent-ink`, `--bad-ink`, `--act-ink`, `--rev-ink`) on its own `-bg` tint. Text on a filled colour: `--on-brand`
  on `--brand`, `--on-bad` on `--bad-ink`.
- A shadow or a scrim mixes down `--shade`: `color-mix(in srgb,var(--shade) 18%,transparent)`. A product photo sits on
  `--pic-bg` (white in both themes: photos are shot on white).
- The theme switch is instant (`.theme-swap` turns transitions off while it flips): Chrome otherwise left some elements
  in the old theme's colour until a reload.

`tests/sellora-theme-tokens-test.js` checks the lists (the two dark lists identical, every light colour with a dark
value) and that the fixed colours in `styles.css`, `runtime/ppc-layout.css` and `src/app/ads/*.js` never go up (today:
0). `tests/sellora-dark-chrome-test.js` opens every screen in the menu in headless Chrome (the Advertising pages on
`tests/sellora-ads-harness.js`'s made-up ads data, the others on the sales stand-ins), switches the theme with the real button, and fails on text under 4.5:1 (3:1 for large text), a white card or table in dark, or a chart left in the
old colours; screenshots go to `DARK_SHOTS` (or the OS temp folder).

## The copied tests

They pass on the copy exactly as they do on Pricing-App. On 4 Dec 2026 (devA `3bde6360`): 91 suites pass, and
`core-hash-test` and `tasks-test` fail on **both** Pricing-App and the copy, with the same assertions. `run-tests.js`
lists those two as KNOWN_FAILING. The run still fails if any other assertion fails, and it fails if one of them starts to
pass, so the list is kept up to date.

**The old files they compare with** (25 Dec 2026). Some suites check the page against files that are not part of it: the Apps
Script code (`Pricing-API/*.gs`), `firestore.rules`, `database.rules.next.json`, and older versions of page files. Those 114
files are kept in `tests/sellora-old-code.json.br`, unchanged, each under its ridhi-apps commit and with git's own id, and the
suites read them through `tests/sellora-old-code.js` (`node tests/sellora-old-code.js` lists them, `… show HEAD
Pricing-API/Code.gs` prints one, `… check <folder of ridhi-apps>` compares them all with a real checkout). So neither a PC nor
CI needs ridhi-apps to run the tests. They are a record of the past: never edit them. If a test is ever copied over again with
the sync, its paths point at ridhi-apps (`REWRITES` in the sync script): change them to `sellora-old-code.js`.
`tests/sellora-old-code-test.js` fails until that is done, and when a kept file is missing or changed.
