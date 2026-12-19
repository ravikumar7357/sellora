/* EVERY SCHEDULED JOB OF THE CORE: the cache mirror, the ERP copy, the job_runs trim (job-runs-trim.ts). The server keeps
 * only what core/jobs/fill.ts planJobs allows (19 Dec: fill mode never plans the mirror; the kill switch only the trim). Module jobs (the
 * nightly, ListingMatch …) are added by their batches.
 * A job whose settings are missing is left out, with the names that are missing. */
import type { Services } from '../services.ts';
import type { JobDef } from './scheduler.ts';
import { mirrorCaches, MIRROR_JOB } from './cache-mirror.ts';
import { copyFromErp, ERP_COPY_JOB } from './erp-copy.ts';
import { erpSyncFrom, type ErpFetch } from '../erp/sync-docs.ts';
import { ERP_COPY_PART, missingFor } from '../config/env.ts';
import { jobAlert_ } from './alert.ts';
import { jobRunsTrimJob } from './job-runs-trim.ts';
import { SOURCE_RUNNERS } from './sources.ts';
import type { PartName, PartRunner } from './erp-copy.ts';

export function cacheMirrorJob(s: Services): JobDef | { skipped: string; missing: string[] } {
  const c = s.config;
  const missing = (['APPS_SCRIPT_URL', 'API_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] as const).filter(n => !c[n]);
  if (missing.length || !s.cacheDocs) return { skipped: MIRROR_JOB, missing: missing.length ? [...missing] : ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] };
  const store = s.cacheDocs;
  return {
    name: MIRROR_JOB,
    replaces: '(new) copies Apps Script\'s ?cache= answers into cache_doc while both backends run',
    schedule: { everyMinutes: 15 },
    leaseMs: 14 * 60_000,
    noAmazon: true,                 // it asks Apps Script only; and FILL_FROM_AMAZON leaves it out (core/jobs/fill.ts)
    run: () => mirrorCaches({
      appsScriptUrl: c.APPS_SCRIPT_URL!, apiKey: c.API_KEY!, store, fetch: s.fetch,
      skip: (c.MIRROR_SKIP ?? '').split(','),
    }),
  };
}

/** The orders, catalog + stock copy (through ERP_SYNC, or another source from sources.ts): every hour, only what changed.
 *  `full` copies everything. Left out — never fatal — when a name it needs is not set or not usable (ERP_SYNC_URL /
 *  ERP_SYNC_TOKEN only when a part reads ERP_SYNC), or a chosen source is not built yet: the names are listed. */
export function erpCopyJob(s: Services, opts: { full?: boolean } = {}): JobDef | { skipped: string; missing: string[] } {
  const c = s.config;
  if (c.ORDERS_SOURCE === 'none' && c.CATALOG_SOURCE === 'none' && c.STOCK_SOURCE === 'none') {
    return { skipped: ERP_COPY_JOB, missing: ['(ORDERS_SOURCE, CATALOG_SOURCE and STOCK_SOURCE are all none)'] };
  }
  const missing = missingFor(c, ERP_COPY_PART);
  const usesSync = [c.ORDERS_SOURCE, c.CATALOG_SOURCE, c.STOCK_SOURCE].includes('erp-sync');
  const others: Partial<Record<PartName, PartRunner>> = {};
  for (const [part, name, source] of [['orders', 'ORDERS_SOURCE', c.ORDERS_SOURCE], ['catalog', 'CATALOG_SOURCE', c.CATALOG_SOURCE], ['stock', 'STOCK_SOURCE', c.STOCK_SOURCE]] as const) {
    if (source === 'erp-sync' || source === 'none') continue;
    const make = SOURCE_RUNNERS[`${part}:${source}`];
    if (!make) { missing.push(`${name}=${source} (not built yet)`); continue; }
    const r = make(s);
    if ('missing' in r) missing.push(...r.missing.filter(n => !missing.includes(n))); else others[part] = r;
  }
  const orders = s.orders, catalog = s.catalog, stock = s.erpStock, props = s.props;
  if (missing.length || (usesSync && !erpSyncFrom(c)) || !orders || !catalog || !stock || !props) {
    return { skipped: ERP_COPY_JOB, missing: missing.length ? missing : ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] };
  }
  return {
    name: ERP_COPY_JOB,
    replaces: '(new) FriBooks.gs and SalesLive.gs read the ERP live; Sellora now keeps its own copy of the ERP orders, catalog and stock',
    schedule: { everyHours: 1 },
    leaseMs: 50 * 60_000,
    run: () => copyFromErp({
      ordersSource: c.ORDERS_SOURCE, catalogSource: c.CATALOG_SOURCE, stockSource: c.STOCK_SOURCE,
      // a connection per run: its one-at-a-time queue and its count of waits start fresh
      erp: usesSync ? erpSyncFrom(c, { fetch: s.fetch as unknown as ErpFetch, sleep: s.sleep })! : null,
      others,
      orders, catalog, stock, props, log: s.log,
      tableWritten: (table, brand) => s.live.tableWritten(table, brand),
      alert: (job, msg) => jobAlert_({ config: c, mail: s.mail, scriptCache: s.scriptCache, session: s.session, log: s.log }, job, msg),
      ...(opts.full ? { full: true } : {}),
    }),
  };
}

/** The core's jobs that can run, and the ones left out with the names they miss. */
export function coreJobs(s: Services, logger?: { warn(o: object, msg: string): void }): { jobs: JobDef[]; left: { job: string; missing: string[] }[] } {
  const jobs: JobDef[] = [], left: { job: string; missing: string[] }[] = [];
  for (const j of [cacheMirrorJob(s), erpCopyJob(s), jobRunsTrimJob(s, logger)]) {
    if ('skipped' in j) left.push({ job: j.skipped, missing: j.missing }); else jobs.push(j);
  }
  return { jobs, left };
}
