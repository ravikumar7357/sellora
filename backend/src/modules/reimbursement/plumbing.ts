/* What the reimbursement builders use, from the services (batch 14, 8 Dec 2026). NEW code: nothing builds these caches in
 * Apps Script today (reimb-data.js:3-4 "once the backend team writes them").
 *
 *   sp        the SP-API client (reads only: reports, inbound shipments — every one on the read-only list, core/amazon/writes.ts)
 *   docs      cache_doc (the caches are written to the 'main' store, where ?cache=reimb* reads them)
 *   catalog   sellora.catalog through core's store (ASIN and title of an inbound SKU); null without a database
 *   props     job_cursor (only REIMB_UNAVAILABLE: a report type Amazon said is not available, so it is logged once)
 * Modules never talk to the database themselves (CLAUDE.md rule 6): every store comes from core. */
import type { SpApi } from '../../core/amazon/client.ts';
import type { Brand } from '../../core/amazon/types.ts';
import type { CatalogStore } from '../../core/db/catalog.ts';
import type { CacheDocStore } from '../../core/gas/cache-doc.ts';
import type { PropertyStore } from '../../core/gas/properties.ts';
import type { FetchLike } from '../../core/gas/url-fetch.ts';
import type { Services } from '../../core/services.ts';

/* Amazon's JSON, read loosely: any field may be missing. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type J = any;

export interface ReimbLog { info(o: object, msg: string): void; warn(o: object, msg: string): void }

export interface ReimbDeps {
  sp: Pick<SpApi, 'spRetry_' | 'marketplaceId_'>;
  docs: CacheDocStore;
  catalog: CatalogStore | null;
  props: PropertyStore | null;
  fetch: FetchLike;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  log: ReimbLog;
}

export const quiet: ReimbLog = { info: () => undefined, warn: () => undefined };

export function reimbDeps(s: Services, o: { log?: ReimbLog; now?: () => Date } = {}): ReimbDeps {
  if (!s.cacheDocs) throw new Error('The cache table (sellora.cache_doc) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).');
  return { sp: s.sp, docs: s.cacheDocs, catalog: s.catalog, props: s.props, fetch: s.fetch, now: o.now ?? (() => new Date()),
    sleep: s.sleep, log: o.log ?? quiet };
}

/** Both brands, always: the page reads a backend cache as EVERY brand's (reimb-data.js:43-58 sets no payoutBrands /
 *  ledgerBrands for it), so a cache is written only with both (cache.ts). */
export const BRANDS: Brand[] = ['SP', 'CPC'];

export type ReimbCache = 'reimbPaid' | 'reimbLedger' | 'reimbInbound';

/* ---- how far back, how often (one place; the first by-hand run on the droplet confirms Amazon's own limits) ---- */
const DAY = 86_400_000;
/** 18 months: what Amazon keeps of the ledger, and what is kept of every cache. */
export const HORIZON_DAYS = 548;
/** The payouts: the whole 18 months each night, in pieces of this many days (548 = one report per brand). */
export const PAID_PIECE_DAYS = 548;
/** The ledger: the first run reads 18 months in pieces of 92 days; each night after, the last 92 days again. */
export const LEDGER_PIECE_DAYS = 92;
export const LEDGER_RECENT_DAYS = 92;
/** The shipments: the first run lists those changed in 18 months; each night after, those changed in the last 30 days. */
export const INBOUND_RECENT_DAYS = 30;
/** A report's end time: a little before now (Amazon refuses an end in the future). */
export const END_LAG_MS = 10 * 60_000;
/** A cache bigger than this is logged as a warning: "tell the team" (no redesign yet). */
export const BIG_BYTES = 5 * 1024 * 1024;

export const daysBefore = (t: Date, days: number) => new Date(t.getTime() - days * DAY);
/** 'YYYY-MM-DD' of a time (UTC), as the page's rbIso. */
export const dayOf = (t: Date) => t.toISOString().slice(0, 10);
/** [start, end] cut into pieces of at most `days` days, oldest first. */
export function pieces(start: Date, end: Date, days: number): [Date, Date][] {
  const out: [Date, Date][] = [];
  for (let a = start.getTime(); a < end.getTime(); a += days * DAY) out.push([new Date(a), new Date(Math.min(a + days * DAY, end.getTime()))]);
  return out;
}

export const msgOf = (e: unknown) => String((e as Error)?.message || e);
/** An error text with every address's query cut off (a report's download link carries Amazon's signature). */
export const noQuery = (s: string) => s.replace(/(https?:\/\/[^\s?"']+)\?[^\s"']*/g, '$1?…');
