# Providers — the database and the sign-in are chosen by settings

Two settings decide **where the data lives** and **who checks a sign-in**. Changing them changes no module: the
modules only use the stores and the sign-in check that `backend/src/core/services.ts` hands them. With neither set,
the backend behaves exactly as it did before providers existed.

## The two settings

| Setting | Values | What it does |
|---|---|---|
| `DATA_PROVIDER` | **`supabase`** (default), `memory` | Where every table lives. `supabase` uses Sellora's Supabase project (schema `sellora`). `memory` keeps everything in the server's memory. It starts empty and is lost at a restart, so it's for a PC with no keys, or for tests. The backend refuses to start with `memory` when `NODE_ENV=production`. |
| `AUTH_PROVIDER` | **`firebase`** (default), `supabase`, `none` | Who checks the signed-in person on a save (POST) and on `/events` / `/changes`. See below. |

A blank value means the default. A wrong value stops the start with a message naming the setting (never a value).
`/health` and the start-up log show which providers are in use.

### `AUTH_PROVIDER` in detail

The sign-in check is one function, `whoIs(token)`. It answers `{ email }` or `{ why }`.

| Value | How it checks | When |
|---|---|---|
| `firebase` | Today's check, unchanged (Code.gs `writerOf_`). Google says whose Firebase token it is; Firestore `perms/<email>` says whether they may save. Needs `FIREBASE_WEB_KEY`. | Now, and until the page moves to Supabase sign-in. |
| `supabase` | Supabase Auth says whose token it is (`/auth/v1/user`); the table `sellora.perms` (migration 0004) says whether they may save. Needs `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`. | After the freeze, together with the page's switch to Supabase sign-in. |
| `none` | Nobody is signed in. **Every POST is refused** with "Saving is switched off on this backend (AUTH_PROVIDER=none)." GETs work as usual (the key is still checked). | A PC only, to look at pages without any sign-in set up. |

The `supabase` check gives the same answers, in the same order, as the Firebase one:

- `no token sent`
- `SUPABASE_URL not set` (or `SUPABASE_SERVICE_KEY not set`)
- `token not accepted (401)`
- `pat@x.com has no rights on record (404)`
- `check failed: …`

It also uses the same `AUTH_ALWAYS_ALLOW` list, and remembers each answer for 10 minutes per token. It keeps only the
token's SHA-256, never the token itself.

## Which provider is used where

| Where | `DATA_PROVIDER` | `AUTH_PROVIDER` |
|---|---|---|
| A PC: build and test only. There's no `.env` on our PCs, so nothing is set. To click through backend routes with no keys, start it with `DATA_PROVIDER=memory AUTH_PROVIDER=none` in the shell, not in a file | defaults (`supabase` with no keys), or `memory` | defaults, or `none` |
| Tests (`npm test`) | stand-ins: memory stores, a stand-in Supabase (`backend/test/supabase-standin.ts`) | stand-ins |
| The test server | `supabase` | `firebase` until the freeze, then `supabase` |
| The live server | `supabase` | `firebase` until the freeze, then `supabase` |

## What sits behind a store

Every table the backend uses has a store with a Supabase version and a memory version. The stores are built in one
place, `backend/src/core/data/stores.ts`.

| Table | Store | Used for |
|---|---|---|
| `cache_doc` | CacheDocStore (`core/gas/cache-doc.ts`) | `?cache=`, the cache mirror, every cache job |
| `job_cursor` (stored values) | PropertyStore (`core/gas/properties.ts`) | NIGHTLY_STATE, the seller ids … |
| `job_cursor` (leases) | LeaseStore (`core/gas/lock.ts`) | a job never runs twice at once |
| Storage bucket | FileStore (`core/gas/drive.ts`) | uploaded listing pictures |
| `listing_changes` | ListingChangesStore (`core/db/listing-changes.ts`) | LIMG_LOG, LFIX_LOG, the feed log |
| `job_runs` | JobRunLog (`core/jobs/runner.ts`) | one row per job run; `trim` deletes the old ones (the daily `jobRunsTrim` job, `core/jobs/job-runs-trim.ts`; on Supabase one database function, `job_runs_trim`, migration 0009): never a `running` row, never a job's newest row |
| `live_changes` | ChangeStore (`core/live/changes.ts`) | live update signals |
| `catalog` | CatalogStore (`core/db/catalog.ts`) | the ERP's Catalog (13 columns, hand edits applied), copied every hour; read through `bookOpen_` (`core/data/books.ts`), SKU → parent ASIN, "any ASIN" for the seller id. Only the ERP copy job writes |
| `perms` | PermsStore (`core/db/perms.ts`) | who may save, with `AUTH_PROVIDER=supabase` |
| the ERP's `perms/<email>` document (`core.fs_get`), read only | RightsStore (`core/db/rights.ts`, `services.rights`) | one person's extra rights, from the record the Access page saves. Today one: `adsApply` ("Apply at Amazon"), which the door asks for before `ads:apply` and `ads:undo` (`core/auth/route-rights.ts`), with either `AUTH_PROVIDER`. No record, no database or a failed read = refused |
| `ai_calls` | AiCallStore (`core/db/ai-calls.ts`) | one row per Claude call (✨ `ai:ask`, `ai:sales_insight`); this month's spend is the sum of it |
| `ai_saved` | AiSavedStore (`core/db/ai-saved.ts`) | kept AI answers: `ai:sales_insight`'s kept weeks (Script Property `SAI_KEEP` before; one row per brand-week, kind `sales_insight`). Later the house style (batch 12) |
| `job_scratch` | ScratchStore (`core/gas/scratch.ts`) | the timers' scratch tabs (`_daily` … `_sessions`, v2's), one row per piece; a side run's pieces under job `side_<job>` (batch 13) |
| `live_snapshot` | LiveSnapshotStore (`core/db/live-snapshot.ts`) | the live page's two rows, `snapshot` and `months`, written by the live job (`liveSnapshotJob`, batch 11b) only when it runs LIVE; a side run writes the cache documents `side_liveSnapshot` / `side_liveMonths` instead. The JSON goes in as one jsonb string, so its text (key order too) comes back exactly |
| `orders` | OrdersStore (`core/db/orders.ts`) | the ERP's orders books, copied every hour in the ERP's row order (`seq`); read through `bookOpen_` (`core/data/books.ts`): `sales30`, `sales30:chunk`, and the sales / weekly / research readers when they are ported. Only the ERP copy job writes |

| `erp_stock` (0010) | ErpStockStore (`core/db/erp-stock.ts`, `services.erpStock`) | the ERP's stock, one row per brand: its index (`idx`, with the column names `cols`) and all its rows, copied every hour and replaced in one write. `get(brand)` → `{ idx, rows }`; readers look columns up by name in `idx.cols` (the month columns move). Read by the live job's MSI part. Only the ERP copy job writes |

| `dd_cache` (0011) | DdCacheStore (`core/db/dd-cache.ts`, `services.ddCache`) | what Sellora keeps of its DataDive READS (a niche's keywords, the ASIN index, an ASIN search; 7 days) and the niche a person picked; one row per `<kind>:<name>`. Without the database it is kept in memory (`where: 'memory'`), like the job log. Used by Create Listing · DataDive and the search terms from DataDive (`st:*`, `sellora keywords`) |

| `amazon_calls` (0022) | AmazonCallsStore (`core/db/amazon-calls.ts`; the recorder is `core/amazon/calls.ts`, `services.amazonCalls`) | one row per call sent to Amazon, kept 30 days: when, which API, whose account, which operation, the answer's status (429 = "slow down"), how long it took, which job or page asked. No key, no address, nothing of what was sent or answered. The Ads calls are recorded (`core/ads/login.ts` `adsCall_`), and the SP-API calls (`core/amazon/client.ts` `fetchRaw`), these with which try it was (`try_no`, migration 0013) and how long the limiter made it wait or would have (`wait_ms`, migration 0014; `AMAZON_LIMITER`, `core/amazon/gateway.ts`). Saved a few seconds later, many at once: a call never waits for it, and nothing stops when the table is missing or the database is away. Questions to ask it are at the end of the migration |

Every table in `0002_tables.sql` now has a store. A new table gets its store in both versions, plus its tests in the
shared store tests (`backend/test/stores.contract.test.ts`).

**The ERP is not a provider.** The orders, catalog + stock copy (`core/jobs/erp-copy.ts`) READS the FabriCrush Inventory
documents through the ERP team's endpoint ERP_SYNC (`docs/erp-sync-endpoint-2026-12-10.md`), with `core/erp/sync-docs.ts`,
which can only send GET requests to `ERP_SYNC_URL`, the token only in the Authorization header. Where each part reads
from is the setting `ORDERS_SOURCE` / `CATALOG_SOURCE` / `STOCK_SOURCE` (`erp-sync` or `none`). Sellora holds no login to
the ERP's database. `test/erp-readonly.test.ts` fails if anything writes to the ERP, or sends the token anywhere else.

**What Sellora's own pages save** (targets, snoozes, the weekly store) lies in the ERP's database too, in schema `core`. Two stores of ours go
through the functions the page itself uses: `core/db/page-docs.ts` reads the documents it names, and `core/db/weekly-save.ts` saves the weekly
store, `audit/weekly` and `weeklyrows/<n>`, and nothing else (25 Dec 2026, the job `weeksave`; off until switched on).

**The rule:** modules (`backend/src/modules/…`) never talk to the database. They don't import the Supabase client, and
they don't call `.from('<table>')`, `.rpc(` or `.storage`. They go through a store. Two checks enforce this:

- `backend/test/no-db-in-modules.test.ts` fails the tests;
- ESLint refuses the imports in the editor.

## How to add a provider later

For example, plain Postgres, or another sign-in service.

**A data provider:**

1. For each store above, write a class for the new provider that has the same methods (the interface in the same
   file). Put it next to the others, for example `PostgresCacheDocStore` in `core/gas/cache-doc.ts`.
2. In `backend/src/core/data/stores.ts`, add a function such as `postgresStores()` that builds them all, and a branch
   for it in `createStores()`.
3. In `backend/src/core/config/env.ts`, add the value to `DATA_PROVIDER`, and its settings (names only) to
   `.env.example` and to `NEEDS`, so `/health` lists them when they're missing.
4. In `backend/test/stores.contract.test.ts`, add the provider to `PROVIDERS`. Give it a stand-in of the database, not
   the real one. **It must pass every test the memory and Supabase providers pass.** Then no module needs a change.
5. Add a line for it to the tables in this file.

**A sign-in provider:**

1. In `backend/src/core/auth/who-is.ts`, write `createXWhoIs()`. It must answer `{ email }` or `{ why }` with the same
   texts as the others (`no token sent`, `<NAME> not set`, `token not accepted (<status>)`,
   `<email> has no rights on record (<status>)`, `check failed: …`). Also keep `AUTH_ALWAYS_ALLOW` and the 10-minute
   memory.
2. Add a branch for it in `createWhoIs()`, and the value to `AUTH_PROVIDER` in `env.ts`, `NEEDS` and `.env.example`.
3. Add its tests to `backend/test/providers.test.ts`, against a stand-in of the sign-in service.
