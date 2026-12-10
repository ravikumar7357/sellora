/* EVERY SCHEDULED JOB OF THE CORE: the cache mirror, the ERP copy, the job_runs trim (job-runs-trim.ts). Module jobs (the
 * nightly, ListingMatch …) are added by their batches.
 * A job whose settings are missing is left out, with the names that are missing. */
import type { Services } from '../services.ts';
import type { JobDef } from './scheduler.ts';
import { mirrorCaches, MIRROR_JOB } from './cache-mirror.ts';
import { copyFromErp, ERP_COPY_JOB } from './erp-copy.ts';
import { erpDocsFrom, type ErpFetch } from '../erp/fs-docs.ts';
import { NEEDS } from '../config/env.ts';
import { jobRunsTrimJob } from './job-runs-trim.ts';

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
    run: () => mirrorCaches({
      appsScriptUrl: c.APPS_SCRIPT_URL!, apiKey: c.API_KEY!, store, fetch: s.fetch,
      skip: (c.MIRROR_SKIP ?? '').split(','),
    }),
  };
}

/** The orders + catalog copy from the ERP (batch 2): every hour, only what changed. `full` copies everything. */
export function erpCopyJob(s: Services, opts: { full?: boolean } = {}): JobDef | { skipped: string; missing: string[] } {
  const c = s.config;
  if (c.ORDERS_SOURCE === 'none' && c.CATALOG_SOURCE === 'none') return { skipped: ERP_COPY_JOB, missing: ['(ORDERS_SOURCE and CATALOG_SOURCE are both none)'] };
  const missing = NEEDS['the orders + catalog copy (reads the ERP)']!(c).filter(n => !c[n]).map(String);
  const erp = erpDocsFrom(c, s.fetch as unknown as ErpFetch);
  if (missing.length || !erp || !s.orders || !s.catalog || !s.props) {
    return { skipped: ERP_COPY_JOB, missing: missing.length ? missing : ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'] };
  }
  const orders = s.orders, catalog = s.catalog, props = s.props;
  return {
    name: ERP_COPY_JOB,
    replaces: '(new) FriBooks.gs read the ERP live; Sellora now keeps its own copy of the ERP orders + catalog',
    schedule: { everyHours: 1 },
    leaseMs: 50 * 60_000,
    run: () => copyFromErp({
      ordersSource: c.ORDERS_SOURCE, catalogSource: c.CATALOG_SOURCE, erp, orders, catalog, props,
      tableWritten: (table, brand) => s.live.tableWritten(table, brand), ...(opts.full ? { full: true } : {}),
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
