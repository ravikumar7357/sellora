# Module: research — owner Vansh

**No code yet (Step 1).** This module will port, one route at a time, what Pricing-API (Apps Script) does today for the
Research screens: By Amazon Link, New Product, Product Research, Keywords (DataDive). Until a route is ported, this backend answers it with 501 "not ported yet" and the
pages keep calling Apps Script (`frontend/config/backend.js`).

How a route moves: [docs/migration-plan.md](../../../../docs/migration-plan.md). Source of these lists:
[docs/ownership.md](../../../../docs/ownership.md) (built from Pricing-API/Code.gs doGet / doPost on 4 Dec 2026 — re-read
Code.gs before porting; it keeps changing until Step 4).

## Routes to port (4)

| Route | Method | Apps Script function | .gs file | Called from (Pricing-App/src/app) | Status | Notes |
|---|---|---|---|---|---|---|
| `children` | GET | exploreChildren_ | Research.gs | inventory/inventory-age.js, listing/bsr-audit.js, listing/create-listing.js, listing/family-check.js, listing/fix-all.js, listing/image-manager.js, listing/kw-win.js, listing/launch.js, listing/listing-health-data.js, listing/parent-check.js, listing/season-planner.js, research/by-amazon-link.js, sales/forecast.js, sales/sales-alerts.js | AS |  |
| `research` | GET | researchProducts_ | Research.gs | core/admin-access.js, core/nav.js, research/product-research.js | AS |  |
| `dd` | GET | ddProxy_ | Research.gs | research/keywords.js | AS |  |
| `asin` | GET | fetchCatalog_, fetchOffers_, fetchFees_ | Lookups.gs | core/backend.js | AS |  |

## Pricing-API .gs files (2)

| File | What it is | Kind | Status | Notes |
|---|---|---|---|---|
| Lookups.gs | ?asin= lookup: catalogue, offers, fees | Sellora | AS |  |
| Research.gs | DataDive proxy, pictures/parents, variation explorer, product research | Sellora | AS |  |
