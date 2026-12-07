# Module: inventory — owner Vishesh

**No code yet (Step 1).** This module will port, one route at a time, what Pricing-API (Apps Script) does today for the
Inventory screens: Inventory Age (FBA ageing); stock used by Listing Health, Forecast and Parent Listing Review. Until a route is ported, this backend answers it with 501 "not ported yet" and the
pages keep calling Apps Script (`frontend/config/backend.js`).

How a route moves: [docs/migration-plan.md](../../../../docs/migration-plan.md). Source of these lists:
[docs/ownership.md](../../../../docs/ownership.md) (built from Pricing-API/Code.gs doGet / doPost on 4 Dec 2026 — re-read
Code.gs before porting; it keeps changing until Step 4).

## Routes to port (2)

| Route | Method | Apps Script function | .gs file | Called from (Pricing-App/src/app) | Status | Notes |
|---|---|---|---|---|---|---|
| `age:create` | GET | ageCreate_ | InventoryAge.gs | inventory/inventory-age.js, listing/listing-health-data.js, sales/forecast.js, sales/parent-listing-review.js | AS |  |
| `age:poll` | GET | agePoll_ | InventoryAge.gs | inventory/inventory-age.js, listing/listing-health-data.js, sales/forecast.js, sales/parent-listing-review.js | AS |  |

## Pricing-API .gs files (2)

| File | What it is | Kind | Status | Notes |
|---|---|---|---|---|
| FriBooks.gs | Inventory workbooks answered from FabriCrush Inventory Firestore | shared (data adapter) | AS | **unclear**: bookOpen_ feeds the nightly/sales/research readers |
| InventoryAge.gs | FBA inventory age report | Sellora | AS |  |
