# Module: inventory — owner Vishesh

This module ports what Pricing-API (Apps Script) does for the Inventory screens: Inventory Age (FBA ageing), which Listing
Health, Forecast and Parent Listing Review also call. The pages keep calling Apps Script until a route is switched
(`frontend/config/backend.js`); a ported route is **SHADOW**: built here, compared with `tools/parity.ts`.

How a route moves: [docs/migration-plan.md](../../../../docs/migration-plan.md). Source of these lists:
[docs/ownership.md](../../../../docs/ownership.md).

## Routes (2)

| Route | Method | Apps Script function | .gs file | Called from (Pricing-App/src/app) | Status | Notes |
|---|---|---|---|---|---|---|
| `age:create` | GET | ageCreate_ | InventoryAge.gs | inventory/inventory-age.js, listing/listing-health-data.js, sales/forecast.js, sales/parent-listing-review.js | **SHADOW** (batch 4, 8 Dec) | `age.ts` |
| `age:poll` | GET | agePoll_ | InventoryAge.gs | same | **SHADOW** (batch 4, 8 Dec) | `age.ts` |

Both only read: asking Amazon for `GET_FBA_INVENTORY_PLANNING_DATA` builds a file and changes nothing. That report type is
on the read-only list (`core/amazon/writes.ts` `SP_REPORT_TYPES_READ`), tested in `test/inventory-4.test.ts`.

**Where things come from**

- The brand: `brand=CPC` (any case) is CPC, anything else is Ridhi (SP), as Code.gs `setBrand_`.
- The parent ASIN: the CatalogStore's `skuParents(brand)` (`sellora.catalog`, copied from the ERP every hour by batch 2).
  Apps Script read the same from the ERP's Catalog tab through `bookOpen_` (col A = SKU, col D = Parent).
- The helpers `catalogParents_`, `parseTsv_`, `pick_` (InventoryAge.gs) and `num_` (SpApi.gs) have their own copy here in
  `age.ts`. The listing module has its own copies for Listing Health. They move to one shared place after go-live.
- Ported from this repo's copy of InventoryAge.gs (it has the 25 Nov "stock on the way" `inb`). The live Apps Script was
  not compared (`apps-script-live` was not there on 8 Dec): compare before the switch.
- **Ahead of the live Apps Script on purpose (parity 14 Dec, decided 15 Dec):** the live Apps Script runs ridhi-apps
  `main`, which has no `inb` / `inbCols` yet (only devA did). They are Amazon's real inbound numbers and the new page reads
  them (sales/forecast.js, core/stock-doc.js), so they stay; `tools/parity.ts` ignores them for `age:poll` until main
  catches up.

## Odd behaviour kept (not fixed)

1. **`age:poll` with no `id`** answers `{ ok: false, error: 'no report id' }` with HTTP 200, as every Apps Script answer.
2. **Two shapes when DONE.** A report with no data lines gives `{ ok, status, rows: [], ageCols: [], total: 0 }`, without
   `storageCol`, `availCol`, `inbCols` or `headers`. A report with lines gives all of them.
3. **A failed download is read as a report.** The document URL is fetched with `muteHttpExceptions`, so an error page
   (say a 403 XML page) is parsed as TSV: no SKU column, so `rows: []`, `total: 0`, and its first line comes back as
   `headers`. No error is shown. Since 2 Jan 2027 Inventory Age's page refuses a report
   with no rows (2 and 3): the last good figures stay, and the page says so (`frontend/src/app/inventory/inventory-age.js`).
4. **"GZIP" that is not gzip** is read as plain text (the unzip error is swallowed).
5. **`available`** comes from `afn-fulfillable-quantity` first, then `sellable-quantity`, then `available`. When the
   preferred column exists but is blank for a row, the row's `available` is 0, even if the `available` column has a number.
6. **`storage`**: the first column with "storage" and cost/fee/charge that is not long-term; otherwise the first column
   with "storage" in its name at all, even if it is text (e.g. `storage-type` → 0 for every row).
7. **`asin` is not trimmed** (only `sku` and `fnsku` are); `product` is cut to 90 characters.
8. **`inb`** is on a row only when the report has at least one of `inbound-working`, `inbound-shipped`,
   `inbound-received`/`inbound-receiving`; a missing one of the three reads 0. `inbCols` holds `''` for a missing one.
9. **Rows** are sorted by `total` (the age columns added up), biggest first, ties in the report's order. Apps Script sends only the
   first 3,000, while `total` counts all of them; **since 2 Jan 2027 new Sellora sends every row** (`tools/parity.ts` compares the first 3,000).
10. **The catalog failing** (or no database) is not an error: every `parent` is `''`, and a note goes to the log.
11. **Error texts** are cut: `age:create` at 400 characters, the report at 300, the document at 200 (after `'document: '`).

## NEW (16 Dec 2026): `stock:get` — new Sellora's own stock for the page

`?route=stock:get&brand=SP|CPC` answers the stock new Sellora keeps in `sellora.erp_stock` (refreshed by each `sellora erp-copy` run: hourly once it runs on a timer, by hand until then) in
the page's `stock/{brand}` shape: `{ ok, brand, m: { sku: fulfillable }, in: { sku: [working, shipped, receiving] } | null, n,
at, copiedAt }`; nothing stored yet → `{ ok: true, none: true }`. Read only, no Amazon call. No Apps Script twin, so no
parity. On the new backend the page reads every `stock/{brand}` through it (`core/stock-doc.js` `stockSnap`), and the
Forecast's / Inventory Guard's "Refresh stock now" reads it again instead of pulling Amazon's report and writing the shared
copy (which the Replenish app reads). Code: `stock.ts`; tests: `test/vishesh-stock-daypart.test.ts`.

### 17 Dec 2026: `stock:get` also gives `a` and `rsv`
- `a` = `{ sku: ASIN }` from the stock set's own ASIN column (Amazon's pairing). Inventory Guard joins a stock SKU to its
  product with it when Listing Health's snapshot does not list the SKU. Only real ASINs (10 letters/digits).
- `rsv` = `{ sku: [fcTransfer, 0] }` = `reserved − reserved_orders`, only SKUs above 0; `null` when the set lacks either
  column. The Replenish snapshot (`STOCK_SOURCE=repl`) has no `reserved`, so FC transfer stays unknown until the stock comes
  from Amazon's FBA inventory (`STOCK_SOURCE=amazon`, Vansh) or the ERP's set. Nothing new is stored: both come from the
  same one row per brand.

### 2 Jan 2027: `stock:get` with `&more=1`
The same answer with `more`: what the stored set knows of each SKU besides its stock, so Inventory Age can name a product and say what is unsellable, in
AWD and on its way, month by month. `{ on, months, v: { sku: { p, c, z, s, u, w, r } } }`, as the header of `stock.ts` spells it out. Only what is there is
listed, and `on` says which columns the set has: no column (or AWD refused by Amazon) is unknown, never 0. Without `&more=1` the answer is what it was.
Product photos are not in it: who sees them is Image Manager's right. Tests: `test/inventory-stock-more.test.ts`.

### 24 Dec 2026: one report for everyone who asks within 30 minutes (`share.ts`)
Five screens ask for the same report. The first `age:create` of a brand goes to Amazon; whoever asks for that brand in the next 30
minutes, or at the same moment, gets the same `reportId`. The answer has one more field, `at` (when Amazon was asked, ISO time), and a
shared one also `shared: true`; `tools/parity.ts` leaves both out of the comparison. Inventory Age shows `at` as the brand's "updated" time
and says in its message line when a report was shared. The other four show and save the same time as their stock's time (`pollReport`
hands it on as `askedAt`; `core/stock-doc.js` `stockAskedAt`, `saveStockDoc`). A report that ended FATAL or CANCELLED, could
not be read, or came back with no rows is forgotten at once, so the next ask makes a new one; a "slow down" from Amazon does not forget it.
The timers ask for their own reports, as before. It is kept in the server's memory only. Tests: `test/inventory-4.test.ts`, `frontend/tests/sellora-stock-report-test.js`.
