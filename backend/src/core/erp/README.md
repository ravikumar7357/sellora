# The ERP's orders, catalog + stock (batch 2, 7 Dec 2026; through ERP_SYNC since 10 Dec 2026) — owner Vansh

Sellora's sales, weekly, research and nightly readers read the ERP's **orders** and **catalog**, and the live job's MSI
part reads its **stock**. In Apps Script, `bookOpen_` (FriBooks.gs) and `liveAmzInv_` (SalesLive.gs) read them live from
the FabriCrush Inventory Firestore. The ERP's `invTick` (InvSync.gs) fills that Firestore from Amazon, using Sellora's
keys. The new backend keeps **its own copy** instead, and reads the ERP only through the ERP team's endpoint **ERP_SYNC**
(the spec, unchanged: `docs/erp-sync-endpoint-2026-12-10.md`). Sellora holds no login to the ERP's database.

| Piece | File | What it does |
|---|---|---|
| ERP connection | `sync-docs.ts` | Two calls, nothing else: `GET <ERP_SYNC_URL>/docs?ids=…[&since=…]` and `GET <ERP_SYNC_URL>/list?set=…&brand=…`. **Read-only:** GET only, only under `ERP_SYNC_URL`, https, no redirect followed. One request at a time, at least 1.2 s apart, at most 10 ids a call. |
| ERP layout | `inventory.ts` | InvSync.gs's documents: `idx/ord_<B>`, `idx/ord_<B>_<yyyy-MM>`, `ord/<B>_<yyyy-MM>_<i>`, `idx/cat_<B>`, `cat/<B>_<i>`, `catedit/<B>`, `idx/inv_<B>`, `inv/<B>_<i>`. Reads them with FriBooks.gs's rules; the index first, then the chunks. |
| The copy | `../jobs/erp-copy.ts` (job `erpCopy`) | Every hour, copies only the months, catalogs and stock that changed into `sellora.orders` / `sellora.catalog` / `sellora.erp_stock`. Keeps the old copy if the ERP answers empty, a set is incomplete or a part fails. Writes a `job_runs` row and sends the signals `table:orders` / `table:catalog` / `table:erp_stock`. |
| The stock table | `../db/erp-stock.ts` (`services.erpStock`) | One row per brand: the ERP's index (`idx`, with `cols`) and all its rows, replaced in one write. `get(brand)` gives `{ idx, rows }`; readers look columns up **by name** in `idx.cols`, because the month columns move. |
| The reader | `../data/books.ts` (`bookOpen_`) | Gives the readers the same tabs, columns, row numbers and order as FriBooks.gs, from Sellora's tables. Only change: `getValues()` must be awaited. Not changed by ERP_SYNC. |
| By hand | `npm run erp-copy` (`-- --full` copies everything) | Runs **on the droplet** (`sellora erp-copy`). Runs by itself every hour only with `TIMERS=1`. |

**Settings** (names only): `ERP_SYNC_URL` (the endpoint's base, ending in `/erp-sync`: the TEST address on the test
server, the LIVE one on live), `ERP_SYNC_TOKEN` (secret; TEST and LIVE each have their own); `ORDERS_SOURCE`,
`CATALOG_SOURCE`, `STOCK_SOURCE` (`erp-sync`, the default, or `none` = that part is not copied). A new source later is a
new branch in `erp-copy.ts`; no reader changes.

**A missing or unusable setting stops only the ERP copy.** The backend starts, every other route works, `/health` lists
the name under "missing" (with why, when it is set but not usable: not https, not ending in `/erp-sync`, a token with a
space). `npm run erp-copy` then prints the names and does nothing.

**Safety.** `test/erp-readonly.test.ts` fails if:
- any code path sends anything but a GET to `<ERP_SYNC_URL>/docs` or `<ERP_SYNC_URL>/list`;
- the token shows up anywhere but the `Authorization: Bearer` header (an address, a log line, an error, a `job_runs` row);
- `sync-docs.ts` grows a write, or `Accept-Encoding: gzip` is dropped;
- any file other than `sync-docs.ts` (and the settings list) uses the two ERP settings;
- the old way (the ERP's database keys and its reader) comes back anywhere in the repo.

**Migrations** (Vishesh runs them): **0006** (`orders.seq`, the key `(brand, seq)`, `catalog.pos`, the functions
`orders_months`, `orders_replace_month`, `catalog_replace`) and **0010** (`sellora.erp_stock`).

## How one cycle goes

1. `/list` once per set (`ord`, `cat`, `inv`) per brand: every chunk's update time, no rows.
2. Each set's **change key** (the index's update time + each chunk's id and update time; for an orders month its chunks
   only) is compared with the key kept from the last copy (`job_cursor`, `ERP_COPY_STATE`). Same key → nothing is fetched.
3. A set that moved is read whole: the index first, then its chunks, 10 ids a call. Ids the endpoint could not fit
   (`notDone`) are asked again, exactly those.
4. The hand edits (`catedit/<B>`) are in no list yet, so they are asked with `since=` their last update time: an
   unchanged one costs one small call. (Asked of the ERP team: put `catedit` in `/list`.)
5. A quiet hour is **8 requests** (3 lists × 2 brands + 2 `catedit` calls). `--full` is the same cycle with the comparison
   off.

**What can go wrong, and what Sellora does** — in every case the old copy stays:

| What | In the run's details | Then |
|---|---|---|
| The endpoint is down, times out (75 s), or answers another status | that part's `error` | the other parts go on; next hour again |
| 200 with `ok:false` | that part's `error`, with their sentence | same |
| `401` / `403` | the run fails: "the ERP endpoint refused the token … check ERP_SYNC_TOKEN" (never its value) | fix the token; nothing else would have worked |
| `429` | waits `Retry-After` (60 s if absent, at most 120 s), 3 tries a request, 6 waits a run; then that part's `error` | next hour again |
| A broken answer (an id in two lists, in none, one never asked for, `json` not text or not JSON) | that part's `error` | same |
| A set is **incomplete** (below) | `incomplete`, and a log line with the set and both times | next hour again; after more than 12 hours in a row `jobAlert_` once |

**Incomplete.** The ERP writes a set's chunks first, then its index. A set is incomplete when a chunk the index named is
missing, or a chunk is **strictly newer** than its index (a rebuild is half way: the index in hand — its count, its
`cols` — belongs to the old rows). The index is read **once** more and the set started again; still wrong → the set is
not copied this hour. Equal times are fine. If the same set stays incomplete for more than 12 hours in a row, core's
`jobAlert_` is called once for it (a mail only with `MAIL_OUT=1`; always a log line).

**Stock size.** Every stock copy logs the brand's rows and bytes (`erp copy: stock copied`) and puts them in the run's
details (`stock<B>`). A brand over 5 MB also gets `big: 'over 5 MB …: tell the team'` and a warning line: the row still
copies, but it is time to split it.

**`ship` documents are not used by Sellora.** Nothing is built for them, and `sync-docs.ts` cannot ask for them.

## Where the copy differs from FriBooks.gs

1. **A half-written month, catalog or stock set is kept, not read as blanks.** See "Incomplete" above. FriBooks would
   show the missing rows as blank rows.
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
   - Stock is kept exactly as the ERP holds it (the index and the rows, as JSON).
5. **Sellora's copy can be up to an hour behind the ERP**, and the ERP itself refreshes orders every 6 hours. Run
   `npm run erp-copy` before parity. Apps Script's `liveAmzInv_` reads the stock live once an hour; Sellora's reads the
   hourly copy, so MSI's stock can be up to an hour older than Apps Script's.

## To check on the first real run (the endpoint was not built when this was written)

Everything here was built and tested against the spec with a stand-in endpoint (`test/erp-sync-standin.ts`).

1. **The call goes from the `sellora-backend` container to the public https address on the same droplet.** If it cannot
   connect from inside the box, stop and ask the ERP team. Never switch to http.
2. **What `/list` answers for a set that does not exist** (a brand with no stock yet). The code takes `index: null` and
   an empty `docs` as "nothing there" (kept old if Sellora has rows).
3. **`/list?set=ord`** is taken to name the summary `idx/ord_<B>` as its index and the month chunks `ord/<B>_<yyyy-MM>_<i>`
   as its docs. Any other id in the list is a broken answer.
4. **The stock's real size** per brand: read it in the first run's details (`stock<B>.bytes`).

## Other sources (12 Dec, the hybrid plan)
`ORDERS_SOURCE` / `CATALOG_SOURCE` / `STOCK_SOURCE` can also be `amazon` (Sellora asks Amazon itself) or, for catalog and
stock only, `repl` (the Replenish snapshot in `core.fs_docs`, a bridge). These are not read through ERP_SYNC: each is a
**PartRunner** in its own file, registered with ONE line in `core/jobs/sources.ts` (`'orders:amazon'`, `'stock:repl'`, …).
`core/jobs/erp-copy.ts` hands the part to it and does the counting, the live signal and the log. ERP_SYNC_URL /
ERP_SYNC_TOKEN are needed only while some part is still `erp-sync`. A source with no line yet leaves the copy out, naming
`<PART>_SOURCE=<source> (not built yet)`.

**One deadline per run** (`RUN_WORK_MS`, 45 minutes; `FULL_WORK_MS`, 12 hours with `--full`): every part and brand of a run
gets the same `deadline` and stops starting new work by then (each runner also keeps its own smaller budget), so an
hourly run always ends inside the job's 50-minute lease and two runs never overlap.

## Source amazon: orders (`ORDERS_SOURCE=amazon`, `core/erp/orders-amazon.ts`)
Sellora's own pull of `GET_FLAT_FILE_ALL_ORDERS_DATA_BY_ORDER_DATE_GENERAL`, translated from InvSync.gs's `ord` + `hist`
steps: Pacific-day windows; the 10 ERP columns (MCF = 1 for a Non-Amazon sales channel); history from 2025-01-01 in
30-day windows, oldest first, before any rolling pull; then the last 20 Pacific days every 6 hours (and, while the product
sales are built here, `nightlysales`, once more at the first hourly run after Pacific midnight); per month the rows
outside the window stay, Order ID + SKU de-duplicated (new wins), sorted by purchase time; a report not ready is asked
again next run (its id kept in job_cursor `ORDERS_AMAZON_STATE`), CANCELLED = no orders, FATAL or 45 minutes = that part
fails. The report type is on the read-only list (`SP_REPORT_TYPES_READ`).

**Different from InvSync.gs, on purpose:**
- **keep old:** a report with no rows for a window where Sellora has rows leaves them (InvSync.gs would empty the window);
- a row whose Date is not `yyyy-MM-dd` is left out and counted in the details (`badDate`) — InvSync.gs made a month `""`;
- the hourly run works at most 20 minutes per brand; `--full` goes on until the history is done and pulls the last 20
  days now.

## Source repl (bridge): catalog + stock (`CATALOG_SOURCE=repl`, `STOCK_SOURCE=repl`, `core/erp/repl.ts`)
**A bridge**, until Sellora's own Amazon catalog and stock (`amazon`) are built. It reads the Replenish app's snapshot
that **old Sellora's Apps Script** writes: ReplSnap.gs (ridhi-apps `Pricing-API/ReplSnap.gs`, step `repl` of InvSync.gs's
job, after every inventory refresh) works one row per SKU out of InvSync.gs's stock set, writes it to Firestore
(`price-research-48ff3`), and SbMirror.gs copies it into `core.fs_docs`. Sellora reads it through the read-only function
`sellora.repl_docs(brand)` (migration **0020**, store `core/db/repl-docs.ts`, `services.replDocs`). No ERP_SYNC, no Amazon
call. **It stops being fresh when old Sellora's Apps Script stops** (or its inventory refresh or its Supabase mirror
stops): the copy then keeps the last snapshot, and `details.<part><B>.replAt` shows how old it is.

**Use it for the stock only, not the catalog (parity 14 Dec, decided 15 Dec).** The snapshot's SKUs are InvSync.gs's
stock set, i.e. every SKU in Amazon's **FBA inventory list**, including dead ones (a test SKU `ABC123`, SKUs named after
their ASIN such as `B0BL9Q36WM`). Old Sellora's Catalog is the **listings report** (InvSync.gs `cat`, read through
FriBooks.gs), so with `CATALOG_SOURCE=repl` Market Basket counted 5,035 of our ASINs against old's 4,293, and the
"first SKU of an ASIN" (sorted by SKU) became `ABC123` or the ASIN-named SKU instead of the real one (`CPC003-08`).
`CATALOG_SOURCE=amazon` builds the catalog from the same listings report as old Sellora, keeping the values the bridge
already wrote (parents, pictures), so the catalog part moves to `amazon` while the stock stays on `repl`.

**Amazon's own resale SKUs stay in the catalog (16 Dec, second fix).** The listings report also lists Amazon's Grade &
Resell SKUs (`amzn.gr.<our SKU>-…-VG`) on our ASINs. InvSync.gs keeps them in the catalog (only its stock set drops
`amzn`), and Inventory Age shows their parent ASIN from it. A first fix (PR 15) left them out, because Market Basket
named them as the ASIN's SKU; that emptied 9 parents in `age:poll`. The real cause was the sort: the database orders text
ignoring case, so `amzn.gr.RTC177…` came before `RTC177…`, while the sheet (character-code order) puts capitals first.
`SupabaseCatalogStore.skuAsins` now sorts in character-code order, and the amzn rows are back.

| Document | What it holds |
|---|---|
| `repl/<B>` (the header, written after the rows) | `{ chunks, n, at, recCols, catalogSkus, source, histDiag }` |
| `replrows/<B>_<i>`, i = 0 … chunks-1 | `{ r: [rows] }`, 700 rows a chunk |

**Complete** only when every chunk 0 … `chunks`-1 is there and they hold `n` rows in all. Otherwise nothing is written,
the old rows stay (kept_old) and the run's details say why (`incomplete`); a log line too. A chunk numbered past `chunks`
(left over) is not read, only counted (`extraChunks`). **Change key** = `at` + `n`, kept per part and brand in job_cursor
`REPL_COPY_STATE`: the same key while Sellora has rows → nothing written. `--full` writes again. No header, or a header
with no rows, while Sellora has rows → kept old. The function failing fails only that part (the other parts go on).

**Field map** (a snapshot row → Sellora):

| Snapshot field | Catalog (`sellora.catalog`) | Stock column (`idx.cols`, the ERP's own name) |
|---|---|---|
| `sku` | `sku` | `SKU` |
| `image` | `image_url` | `Image` |
| `asin` | `asin` | `ASIN` |
| `parent` | `parent_asin` | `Parent ASIN` |
| `color`, `size` | `color`, `size` | `Color`, `Size` |
| `subcat` | `sub_category` | `Sub-Category` |
| `totalStock`, `warehouse`, `fulfillable`, `unsellable` | | `Total Stock`, `warehouse`, `fulfillable`, `Unsellable` |
| `rec["<Mon> '<yy> Rec."]` (the header's `recCols`) | | the same `… Rec.` columns |
| `inbReceiving`, `resOrders` | | `inbound_receiving`, `reserved_orders` |
| `awdAvail`, `awdTransit` | | `AWD Available`, `AWD Transit` |
| `last7`, `last14`, `last30`, `last90`, `l90amt` | | `Last 7 Days`, `Last 14 Days`, `Last 30 Days`, `Last 90 Days`, `Last 90 Days $` |
| `airDos`, `airQty`, `seaDos`, `seaQty` | | `Air DoS`, `Air Qty`, `Sea DoS`, `Sea Qty` |
| `status`, `category`, `monthlyAmt`, `lym`, `oosDays`, … (the Replenish app's own figures) | | not used |

The other catalog columns (`fnsku`, `title`, `brand_name`, `updated_at`, `listing_type`, `parent_title`) are null. The
catalog then goes through `catalogForTable` (no empty SKU, each SKU once: the last), as the ERP copy does. The stock's
`idx` is `{ n, count, at (ms), cols, brand, months, source: 'repl', replAt }`; `erp_stock.erp_at` is the snapshot's `at`.

**Odd behaviour kept (listed, not "fixed"):**
- **Columns the snapshot does not have are LEFT OUT of `cols`, never filled with 0:** `reserved` (Amazon's total
  reserved — the snapshot only has `reserved_orders`), `inbound_working`, `inbound_shipped`, `Yesterday`, `Today`,
  `This Month`. A reader looking one up finds no column; the live page's MSI part (`liveAmzInv_`) then reads it as 0, so
  its "reserved" total is 0 and its "inbound" is only `inbound_receiving`. A field no row carries (an older snapshot) is
  left out the same way; a row missing a field that others carry gets a blank cell. Every stock copy lists the columns
  left out in its details (`leftOut`).
- **The snapshot's rows are the stock set's rows less ReplSnap.gs's own filter:** no `TOTAL` row, no SKU starting with
  `amzn` (InvSync.gs drops `amzn` too).
- The catalog holds only SKUs that are in the stock set (ReplSnap.gs works from it), with the hand edits already applied
  (InvSync.gs's `invCatalogMap_`).
- Up to an hour behind the snapshot, which is itself as old as old Sellora's last inventory refresh.

## Source amazon: catalog + stock (`CATALOG_SOURCE=amazon`, `STOCK_SOURCE=amazon`; `core/erp/catalog-amazon.ts`, `stock-amazon.ts`)
Sellora's own build of each brand's catalog and stock set from Amazon, translated from InvSync.gs's `cat`, `ship` and `inv`
steps (read-only; every call is on the read-only list). It replaces the replrows bridge once its numbers match (the
runbook: `sellora erp-copy --compare 5`, then the switch). Each is a PartRunner (`'catalog:amazon'`, `'stock:amazon'` in
`core/jobs/sources.ts`), keeps its place in job_cursor (`AMAZON_CATALOG_STATE`, `AMAZON_STOCK_STATE`) and writes through
the same stores (`catalog.replaceAll`, `erpStock.replace`). No ERP_SYNC name is needed.

**Catalog** (once a day from 06:00 Asia/Kolkata, `INV.catSlot`): `GET_MERCHANT_LISTINGS_ALL_DATA` (SKU, ASIN, item-name,
open-date) + `GET_FBA_MYI_UNSUPPRESSED_INVENTORY_DATA` (FNSKU); the listings Sellora knows nothing useful about (no row, or
no ImageURL, or no ParentASIN) are looked up in `/catalog/2022-04-01/items`, 8 ASINs a call. One row per listing, by SKU,
the 13 `INV_CAT_COLS`; **a value already held always wins over Amazon's**; FNSKU from the report, else the old one (the
whole report failing keeps every old FNSKU: `fnErr`); Listing Type New (≤ 90 days since the open-date) / Old / ''; Parent
Title only ever the old one; UpdatedAt = the build's time. A listing no longer in the report is gone from the catalog.
- **The ERP's hand edits (`catedit`) are NOT part of this.** "The old row" is `sellora.catalog` as the ERP / repl copy left
  it, with the hand edits held on switch day already on top, so those stay (an old value always wins). Hand edits made in
  the ERP app AFTER the switch do not reach Sellora: that is step 5, after switch day.
- **Guard:** a brand with no catalog rows yet is not built (InvSync.gs: "copy Catalog + Settings from the sheets first"):
  copy it once with `CATALOG_SOURCE=erp-sync` or `repl`.

**Stock** (every 3 hours, 0, 3 … 21 o'clock Asia/Kolkata, `INV.invSlots`), in one run per brand: FBA inbound v0 shipments
changed in the last 150 days (kept: Working, Ready to Ship, Shipped, In Transit, Checked In) + their items, AWD inbound
shipments; FBA inventory summaries with details (every page in one go); AWD inventory; the catalog columns from
`sellora.catalog`; the sales figures from `sellora.orders` (through the store; filled by `ORDERS_SOURCE=amazon` or the
ERP copy). The set's columns, names and order are InvSync.gs's exactly (`test/stock-amazon.test.ts` reads them from the
script): `SKU … reserved`, then one `Mon 'yy Rec.` per selling month, then `inbound_working … Sea Qty`. The index is
`{ n, count, at, cols, brand, months, fbaSkus, pages, awdErr, ordersAt, checkedInTrimmed }`. The ERP's `meta/settings`
(Air / Sea / AWD transit days, cutoff day) is the setting `AMAZON_STOCK_SETTINGS` (`air=15,sea=80,awd=7,cutoff=20` when
empty: the ERP's own defaults).

**Reports:** asked once, the id kept in job_cursor; still being made at the end of the run's time → asked again next
hour, the same report; not ready after 45 minutes, FATAL or CANCELLED → that part fails with Amazon's reason (the report
document's text when Amazon gives one), the old rows stay, and it starts again next hour. A brand whose Amazon login is
not set fails only its own part, naming the settings (`SP_CLIENT_ID`, … never a value).

**Odd behaviour of InvSync.gs, kept:**
- `Last 7 / 14 / 30 / 90 Days` count from today − N **inclusive**, so they span N + 1 Pacific days; `Last 90 Days $` is
  rounded to cents; `ads` (the daily rate of the plan) is `Last 30 Days / 30` when the 90-day figure equals the 30-day one,
  else `Last 90 Days / 90`.
- A shipment's date in its name ("(MM/DD/YYYY HH:MM)") is read in **India** time (the script's time zone); a name with no
  date takes the day Sellora first saw it, kept for good (`AMAZON_STOCK_STATE.<B>.seen`, the ERP's `meta/shipseen_<B>`).
- Mode from the name: "ocean" or the word "sea" → Sea, the word "air" → Air, **anything else → AWD** (7 days).
- An AWD inbound shipment is treated as "my warehouse → AWD" (only the AWD Transit timing) only when its id or name starts
  with `STAR-`; any other AWD id is counted as a normal shipment in the `Rec.` months.
- Listing Type counts days from the open-date's **UTC** midnight to now; the FNSKU of a SKU missing from a report that did
  arrive is '' unless the old row had one.
- A failed catalogue look-up call, a failed shipment-items call or a failed AWD call counts as "nothing" (no error); only
  the FBA list, the shipments list and the listings report fail the part.
- Rows are sorted best seller first (`Last 30 Days`); ties keep JavaScript's object order (FBA's order, then the catalog's,
  then the shipments'), so an all-digit SKU comes first among ties, as in Apps Script.

**Different from InvSync.gs, on purpose:**
- **keep old:** a listings report with no listings, or FBA with no SKU, for a brand that has rows changes nothing (kept_old);
- **change keys:** a build equal to the last one written is not written again (for the catalog UpdatedAt is left out of
  the comparison, so UpdatedAt is the time the catalog last changed, not the last build);
- the shipments are read in the same run as the stock and not kept as a set: a failed shipments list fails the stock part
  (InvSync.gs would build from its last shipments set); a SKU that only has a hand edit (no catalog row) adds no stock row;
- both catalog reports are asked at once; `idx.ordersAt` is Sellora's last orders pull (`ORDERS_AMAZON_STATE`), else the
  ERP copy's orders time, else 0;
- `--full` builds both now, whatever the clock says.

**The compare:** `sellora erp-copy --compare 5` (`npm run erp-copy -- --compare 5`) builds both from Amazon without
writing anything and prints them next to what the tables hold now (repl or erp-sync): see `docs/runbook.md`.
