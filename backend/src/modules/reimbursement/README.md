# Module: reimbursement — owner Vishesh

**Batch 14 (8 Dec 2026): the three caches the Reimbursement screens read, built here. NEW code.** Nothing builds them
in Apps Script today ("once the backend team writes them", `reimb-data.js:3-4`), so there is nothing to compare with:
**NEW, not SHADOW**, and no parity.

## What the screens use (frontend/src/app/reimb, read only)

The screens make **one kind of backend call**: `?cache=reimbPaid`, `?cache=reimbLedger`, `?cache=reimbInbound`
(`reimb-data.js` `rbLoad`, through `baCall`). **No `?inv=` call** and no other route. Everything else is in the browser:
the reports a person uploads (Firestore `reimbData`, else IndexedDB), the case records (Firestore `reimbCases` +
localStorage), the evidence files (IndexedDB), the costs (Profit & Margin's own loader).

| Screen | Reads | Without the caches (today) |
|---|---|---|
| Overview (`reimb-overview.js`) | all three | no uploads either: the "Connect Amazon's data" card instead of the six boxes, and "No Amazon data yet"; with some: notes on what is missing, "Needs the Inventory Ledger.", "not connected" per report |
| To Claim (`reimb-claim.js`) | all three | "No Amazon data yet"; per type "Upload the shipment contents." / "Upload the Inventory Ledger." / "Upload the Reimbursements report." |
| Shipments (`reimb-ship.js`) | `reimbInbound` (+ the ledger's Receipts, the payouts) | its "connect" card instead of the table |

No screen shows an error: a cache not written yet answers "nothing cached…", and the page skips it.
**A backend cache REPLACES the uploads of that report for BOTH brands** (`reimb-data.js:43-58`, no `payoutBrands` /
`ledgerBrands` for it) — hence rule 1 below.

## The caches (cache_doc, store `main`)

```
{ at, d: { SP: { at, rows: [...] }, CPC: { at, rows: [...] } } }
```

- `rows`: exactly THE DATA CONTRACT rows of `reimb-core.js`, brand included. The page reads `d[brand]` as an array or as
  `{ rows }` (`rowsOf`, `reimb-data.js:41`); the `{ at, rows }` form keeps each brand's own time in the one document.
- `at`: the time of the **older** brand's good copy, so the page's "read 8 Dec, 06:12" is never fresher than the data.

| Cache | Amazon (reads only) | Rows | When · how far back |
|---|---|---|---|
| `reimbPaid` | report `GET_FBA_REIMBURSEMENTS_DATA` | `{ brand, date, reimbId, caseId, orderId, sku, asin, fnsku, title, reason, cashUnits, invUnits, amount, original }` | 06:00 India time · the whole 18 months each night (one report per brand) |
| `reimbLedger` | report `GET_LEDGER_DETAIL_VIEW_DATA` (Adjustments + Receipts rows only) | `{ brand, date, fnsku, sku, asin, title, kind, units, qty, txnId, event, reason, fc, unrec }` | 07:00 · first copy 18 months (92-day pieces); then the last 92 days, which replace those days |
| `reimbInbound` | FBA Inbound v0 `getShipments`, `getShipmentItemsByShipmentId`, `getShipmentItems` | `{ brand, shipmentId, name, status, createdAt, deliveredAt, closedAt, carrier, tracking, fc, items: [{ sku, fnsku, asin, title, shipped, received }] }` | 08:00 · first copy: shipments changed in 18 months; then those changed in the last 30 days, which replace theirs |

Payout and ledger rows come from **the page's own report reader, copied** (`parse.ts` = `rbParseReport` and its
helpers): a cache row is exactly what an upload of the same file gives the page. `test/reimb-14-parse.test.ts` runs the
page's real `reimb-core.js` (in a sandbox, no package) next to it on the SP-API files and Seller Central's downloads.

## The rules (cache.ts)

1. **Never a brand missing.** A brand that fails keeps its last good copy. A brand that has **never** had one → the
   cache is **not written** (the page keeps using the uploads) and the run fails, saying why.
2. **Never save empty.** An answer with no rows (CANCELLED, an empty file, a header-only file, no shipments) keeps the
   old copy and is never a first copy. A report **with lines that reads as 0 rows** (Amazon changed a column), or
   without a needed column, is a **failure**: its header line is logged.
3. **Logged each run:** per report its header line (first 400 characters), lines, rows kept, skipped, unreadable dates,
   duplicates, other reason codes, non-USD payouts; per cache the rows per brand and the bytes. **Over 5 MB: a warning —
   tell the team** (50,000 ledger rows ≈ 11.4 MB, `reimb-14-build.test.ts`).
4. **A report type Amazon says is not available for a marketplace** (createReport 400 naming the report type or
   marketplace): logged **once** (`job_cursor` `REIMB_UNAVAILABLE`); the timer does not ask again; `npm run reimb` does,
   and forgets it when Amazon accepts. That brand then has no copy, so rule 1 applies: the cache is not written.

## Jobs (jobs.ts)

`reimbPaid` 06:00, `reimbLedger` 07:00, `reimbInbound` 08:00 (India time), through the runner (one `job_runs` row, a
lease), **only when `TIMERS` = 1** — started with the core's jobs through `modules/index.ts` `moduleJobs` (agreed with
Vansh, 8 Dec). Each needs both brands' SP-API logins and the database; a job missing any is left out, naming them.
By hand on the droplet: `npm run reimb --prefix backend` (`-- paid|ledger|inbound`, `--full`, `--brand SP|CPC`).
**Since 19 Dec 2026 (Vansh, docs/fill-listing.md):** each job names the cache it writes (`writes: [name]`), so with
`TIMERS` = 1 it runs on its own only when that name is in `MIRROR_SKIP` (the live rule, core/jobs/live.ts). The test
server runs `TIMERS` = 1 for the listing timers; these three stay off there until someone adds `reimbPaid` /
`reimbLedger` / `reimbInbound` to `MIRROR_SKIP`. The mirror never copies them (Apps Script builds none), and a run by
hand is unchanged. The start-up log calls them WAITING with "a run by hand writes side_ copies": that line is the
scheduler's for every waiting job; `sellora reimb` still writes the real names.

## Choices made here (new code: nothing old to keep)

1. The rows are the page's own reader's, even where it is odd: two rows with the same key (`rbRowKey`) are one row, the
   later one kept (as an upload); only Adjustments and Receipts ledger rows are kept; a reason code the page does not
   know is kind `other`.
2. Inbound v0 gives **no dates**: `createdAt` is read from Amazon's default shipment name "… (MM/DD/YYYY HH:MM)…" (the
   ERP's own rule, `InvSync.gs invShipDateFromName_`), else null; `deliveredAt` and `closedAt` are null — the page then
   starts the clock at the first check-in in the ledger (its own rule). `carrier` is '' and `tracking` [] (people type
   them on the page). `received` is Amazon's `QuantityReceived` (null when left out); the page takes the larger of it and
   the ledger's Receipts.
3. ASIN and title of a shipment's SKU come from `sellora.catalog` through core's catalog store (no Amazon call); FNSKU
   from Amazon, else the catalog.
4. Every shipment status is kept (the page shows CANCELLED / DELETED / ERROR as "Cancelled shipment", never claimable).
5. A download marked Windows-1252 is read as such; everything else as UTF-8 (as the page reads an upload).

## To confirm on the first run by hand (on the droplet)

Amazon's real limits, which only a real run shows: the longest date range each report accepts in one request (the piece
sizes are one number each in `plumbing.ts`), how far back `getShipments` lists, the files' real header lines (logged),
and the cache sizes (logged; over 5 MB → tell the team).

## The `inv` route

Not needed here. Only Replenish-App (FabriCrush inventory) calls `?inv=` (`invRoute_`, InvSync.gs:854, the ERP's inventory
sync control). It stays an ERP route; Sellora does not port it. (The older docs listed the reimbursement screens as its
callers: a search hit on the invoice fields, the 'inv' proof key and an icon name.)

## Routes to port

None.
