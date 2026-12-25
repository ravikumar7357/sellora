/* THE DATA PROVIDER — every store the backend uses, built for the provider chosen in .env (DATA_PROVIDER; docs/providers.md).
 * core/services.ts calls this once; nothing else chooses. The modules only ever see the store interfaces.
 *
 *   supabase (default)   Sellora's Supabase project, schema "sellora". Without SUPABASE_URL + SUPABASE_SERVICE_KEY the
 *                        stores that need it are null (the parts using them say which names are missing) — as before
 *                        providers existed; the job log and the change signals then stay in memory.
 *   memory               everything in this process's memory, empty at start, gone at a restart: a PC with no keys, tests.
 *
 * A NEW PROVIDER: write each store's class for it (the interfaces below), add a branch here, add it to the provider list
 * of test/stores.contract.test.ts — it must pass the same tests as memory and Supabase. */
import type { Config } from '../config/env.ts';
import type { Db } from '../db/supabase.ts';
import { MemoryCacheDocStore, SupabaseCacheDocStore, type CacheDocStore } from '../gas/cache-doc.ts';
import { MemoryPropertyStore, SupabasePropertyStore, type PropertyStore } from '../gas/properties.ts';
import { MemoryLeaseStore, SupabaseLeaseStore, type LeaseStore } from '../gas/lock.ts';
import { MemoryFileStore, SupabaseFileStore, type FileStore } from '../gas/drive.ts';
import { MemoryListingChanges, SupabaseListingChanges, type ListingChangesStore } from '../db/listing-changes.ts';
import { MemoryJobRunLog, SupabaseJobRunLog, type JobRunLog } from '../jobs/runner.ts';
import { MemoryChangeStore, SupabaseChangeStore, type ChangeStore } from '../live/changes.ts';
import { MemoryCatalogStore, SupabaseCatalogStore, type CatalogTable } from '../db/catalog.ts';
import { MemoryPermsStore, SupabasePermsStore, type PermsStore } from '../db/perms.ts';
import { MemoryRightsStore, SupabaseRightsStore, type RightsStore } from '../db/rights.ts';
import { MemoryAiCallStore, SupabaseAiCallStore, type AiCallStore } from '../db/ai-calls.ts';
import { MemoryOrdersStore, SupabaseOrdersStore, type OrdersTable } from '../db/orders.ts';
import { MemoryAiSavedStore, SupabaseAiSavedStore, type AiSavedStore } from '../db/ai-saved.ts';
import { MemoryScratchStore, SupabaseScratchStore, type ScratchStore } from '../gas/scratch.ts';
import { MemoryLiveSnapshotStore, SupabaseLiveSnapshotStore, type LiveSnapshotStore } from '../db/live-snapshot.ts';
import { MemoryReimbCopyStore, SupabaseReimbCopyStore, type ReimbCopyStore } from '../db/reimb-copy.ts';
import { MemoryErpStockStore, SupabaseErpStockStore, type ErpStockStore } from '../db/erp-stock.ts';
import { MemoryReplDocsStore, SupabaseReplDocsStore, type ReplDocsStore } from '../db/repl-docs.ts';
import { MemoryPageDocsStore, SupabasePageDocsStore, type PageDocsStore } from '../db/page-docs.ts';
import { MemoryWeeklySaveStore, SupabaseWeeklySaveStore, type WeeklySaveStore } from '../db/weekly-save.ts';
import { MemoryDdCacheStore, SupabaseDdCacheStore, type DdCacheStore } from '../db/dd-cache.ts';
import { MemoryLiveFiguresStore, SupabaseLiveFiguresStore, type LiveFiguresStore } from '../db/live-figures.ts';
import { MemoryChangeLogStore, SupabaseChangeLogStore, type ChangeLogStore } from '../db/change-log.ts';
import { MemoryAmazonCallsStore, SupabaseAmazonCallsStore, type AmazonCallsStore } from '../db/amazon-calls.ts';

/** Every table the backend uses, as a store. null = not available (its settings are missing). */
export interface DataStores {
  cacheDocs: CacheDocStore | null;     // sellora.cache_doc
  props: PropertyStore | null;         // sellora.job_cursor (stored values)
  leases: LeaseStore | null;           // sellora.job_cursor (lease rows)
  files: FileStore | null;             // Storage bucket STORAGE_BUCKET
  listingChanges: ListingChangesStore | null; // sellora.listing_changes
  jobLog: JobRunLog;                   // sellora.job_runs (memory when no database)
  changes: ChangeStore;                // sellora.live_changes (memory when no database)
  catalog: CatalogTable | null;        // sellora.catalog (readers read; only the ERP copy job writes)
  perms: PermsStore | null;            // sellora.perms (Supabase sign-in)
  rights: RightsStore | null;          // core.fs_get: one person's access record, as the Access page saves it, read-only (db/rights.ts)
  aiCalls: AiCallStore | null;         // sellora.ai_calls (the AI log, the month's Claude spend)
  orders: OrdersTable | null;          // sellora.orders (readers read; only the ERP copy job writes)
  aiSaved: AiSavedStore | null;        // sellora.ai_saved (kept AI answers: SAI_KEEP)
  scratch: ScratchStore | null;        // sellora.job_scratch (the timers' scratch tabs: batch 13)
  liveSnapshot: LiveSnapshotStore | null; // sellora.live_snapshot (the live page's snapshot and months: batch 11b)
  reimbCopy: ReimbCopyStore | null;    // sellora.reimb_uploads + reimb_cases (the page's Firestore data, copied once: 0008)
  erpStock: ErpStockStore | null;      // sellora.erp_stock (the ERP's stock per brand; only the ERP copy job writes: 0010)
  replDocs: ReplDocsStore | null;      // sellora.repl_docs() (the Replenish snapshot in core.fs_docs, read-only: 0020; the repl bridge)
  pageDocs: PageDocsStore | null;      // core.fs_get / fs_list: the few saved documents the night's Advertising lists are made from, read-only (db/page-docs.ts)
  weeklySave?: WeeklySaveStore;        // core.rt_save: the weekly store's documents and no other, saved as the page saves them (db/weekly-save.ts); goes with pageDocs, not there without a database
  ddCache: DdCacheStore | null;        // sellora.dd_cache (what Sellora keeps of its DataDive reads, and hand-picked niches: 0011)
  liveFigures: LiveFiguresStore | null; // sellora.page_data() (Sellora-Backend's live figures, read only: Live vs Last Year)
  changeLog: ChangeLogStore | null;    // sellora.change_log (the listing change log people keep: 0012)
  amazonCalls: AmazonCallsStore | null; // sellora.amazon_calls (every call sent to Amazon, kept 30 days; only core/amazon/calls.ts writes: 0022)
}

export function memoryStores(): DataStores {
  return {
    cacheDocs: new MemoryCacheDocStore(), props: new MemoryPropertyStore(), leases: new MemoryLeaseStore(),
    files: new MemoryFileStore(), listingChanges: new MemoryListingChanges(), jobLog: new MemoryJobRunLog(),
    changes: new MemoryChangeStore(), catalog: new MemoryCatalogStore(), perms: new MemoryPermsStore(), rights: new MemoryRightsStore(),
    aiCalls: new MemoryAiCallStore(), orders: new MemoryOrdersStore(), aiSaved: new MemoryAiSavedStore(),
    scratch: new MemoryScratchStore(), liveSnapshot: new MemoryLiveSnapshotStore(), reimbCopy: new MemoryReimbCopyStore(),
    erpStock: new MemoryErpStockStore(), replDocs: new MemoryReplDocsStore(), pageDocs: new MemoryPageDocsStore(), ddCache: new MemoryDdCacheStore(),
    liveFigures: new MemoryLiveFiguresStore(), changeLog: new MemoryChangeLogStore(), amazonCalls: new MemoryAmazonCallsStore(),
  };
}

export function supabaseStores(db: Db | null, cfg: Pick<Config, 'STORAGE_BUCKET'>): DataStores {
  if (!db) {
    return {
      cacheDocs: null, props: null, leases: null, files: null, listingChanges: null,
      jobLog: new MemoryJobRunLog(), changes: new MemoryChangeStore(), catalog: null, perms: null, rights: null, aiCalls: null, orders: null, aiSaved: null,
      scratch: null, liveSnapshot: null, reimbCopy: null, erpStock: null, replDocs: null, pageDocs: null, ddCache: null, liveFigures: null, changeLog: null, amazonCalls: null,
    };
  }
  return {
    cacheDocs: new SupabaseCacheDocStore(db), props: new SupabasePropertyStore(db), leases: new SupabaseLeaseStore(db),
    files: new SupabaseFileStore(db, cfg.STORAGE_BUCKET), listingChanges: new SupabaseListingChanges(db),
    jobLog: new SupabaseJobRunLog(db), changes: new SupabaseChangeStore(db), catalog: new SupabaseCatalogStore(db),
    perms: new SupabasePermsStore(db), rights: new SupabaseRightsStore(db), aiCalls: new SupabaseAiCallStore(db), orders: new SupabaseOrdersStore(db),
    aiSaved: new SupabaseAiSavedStore(db), scratch: new SupabaseScratchStore(db), liveSnapshot: new SupabaseLiveSnapshotStore(db), reimbCopy: new SupabaseReimbCopyStore(db),
    erpStock: new SupabaseErpStockStore(db), replDocs: new SupabaseReplDocsStore(db), pageDocs: new SupabasePageDocsStore(db), ddCache: new SupabaseDdCacheStore(db),
    liveFigures: new SupabaseLiveFiguresStore(db), changeLog: new SupabaseChangeLogStore(db), amazonCalls: new SupabaseAmazonCallsStore(db),
  };
}

/** The stores for DATA_PROVIDER. `db` is the Supabase client (or null), used only by the supabase provider. */
export function createStores(cfg: Pick<Config, 'DATA_PROVIDER' | 'STORAGE_BUCKET'>, db: Db | null): DataStores {
  const s = cfg.DATA_PROVIDER === 'memory' ? memoryStores() : supabaseStores(db, cfg);
  if (s.pageDocs instanceof MemoryPageDocsStore) s.weeklySave = new MemoryWeeklySaveStore(s.pageDocs);   // (into the documents pageDocs reads)
  else if (db) s.weeklySave = new SupabaseWeeklySaveStore(db);
  return s;
}
