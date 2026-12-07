# The ERP's orders + catalog (batch 2, 7 Dec 2026) — owner Vansh

Sellora's sales, weekly, research and nightly readers read the ERP's **orders** and **catalog**. In Apps Script,
`bookOpen_` (FriBooks.gs) reads them live from the FabriCrush Inventory Firestore. The ERP's `invTick` (InvSync.gs)
fills that Firestore from Amazon, using Sellora's keys. The new backend keeps **its own copy** instead:

| Piece | File | What it does |
|---|---|---|
| ERP connection | `fs-docs.ts` | Reads the ERP's Supabase mirror `core.fs_docs` (project `fabricrush-inventory`, rows with no `gone_at`). **Read-only:** GET requests only; no write method exists. |
| ERP layout | `inventory.ts` | InvSync.gs's documents: `idx/ord_<B>`, `idx/ord_<B>_<yyyy-MM>`, `ord/<B>_<yyyy-MM>_<i>`, `idx/cat_<B>`, `cat/<B>_<i>`, `catedit/<B>`. Reads them with FriBooks.gs's rules. |
| The copy | `../jobs/erp-copy.ts` (job `erpCopy`) | Every hour, copies only the months and catalogs that changed into `sellora.orders` / `sellora.catalog`. Keeps old rows if the ERP answers empty. Writes a `job_runs` row and sends the signals `table:orders` / `table:catalog`. |
| The reader | `../data/books.ts` (`bookOpen_`) | Gives the readers the same tabs, columns, row numbers and order as FriBooks.gs, from Sellora's tables. Only change: `getValues()` must be awaited. |
| By hand | `npm run erp-copy` (`-- --full` copies everything) | Runs **on the droplet**. Runs by itself every hour only with `TIMERS=1`. |

**Settings** (names only): `ERP_SUPABASE_URL`, `ERP_SUPABASE_KEY`; `ORDERS_SOURCE`, `CATALOG_SOURCE` (`erp-supabase`, the
default, or `none`). A new source later is a new branch in `erp-copy.ts`; no reader changes.

**Safety:** `ERP_SUPABASE_KEY` could also write. `test/erp-readonly.test.ts` fails if:
- any code path sends anything but a GET of `core.fs_docs`;
- `fs-docs.ts` grows a write;
- any file other than `fs-docs.ts` (and the settings list) uses the ERP settings.

**Migration 0006** (Vishesh runs it) adds:
- `orders.seq`, which keeps the ERP's row order;
- a new primary key on orders, `(brand, seq)`;
- `catalog.pos`, which keeps the ERP's catalog order;
- the functions `orders_months`, `orders_replace_month` and `catalog_replace`.

## Where the copy differs from FriBooks.gs

1. **A half-written month or catalog is kept, not read as blanks.** If a chunk document is missing or gone (the ERP was
   in the middle of writing it), the copy keeps the old rows and tries again next hour. FriBooks would show the missing
   rows as blank rows.
2. **A month the ERP no longer lists is kept.** If a month disappears from the ERP's summary (or its count drops to 0),
   Sellora's rows for it stay. The run's details list it as `notInErp`. FriBooks would leave that month out, which shifts
   the row numbers after it.
3. **The catalog table holds each SKU once.** It keeps the last row of a repeated SKU, as SalesAnalysis and InventoryAge
   read it; SkuPictures used the first. Rows with an empty SKU are dropped, and the readers skipped those anyway.
   Since the ERP's catalogue step builds the list from Amazon's listings report, repeats should not happen. Each run
   counts what was dropped in `details.catalog<B>.dropped`.
4. **Stored formats:**
   - `Purchase Date/Time` is a time, or `''` when the ERP's text was not a time. No reader uses this column.
   - Units are whole numbers.
   - Revenue keeps 2 decimals (`numeric(14,2)`), as Amazon gives it.
5. **Sellora's copy can be up to an hour behind the ERP**, and the ERP itself refreshes orders every 6 hours. Run
   `npm run erp-copy` before parity.

## Assumption to check on the first real run

The mirror's `value` column is taken to hold the Firestore document (`{ json: '<text>', at }`). The code also accepts
Firestore's typed form (`{ json: { stringValue } }`) and a `{ fields: … }` wrapper. If the first run on the droplet
says `"json" is neither text nor a Firestore string`, the mirror stores something else, and `docJson()` in
`fs-docs.ts` needs one more case.
