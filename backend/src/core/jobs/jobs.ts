/* EVERY SCHEDULED JOB OF THE CORE. Module jobs (the nightly, ListingMatch …) are added by their batches.
 * A job whose settings are missing is left out, with the names that are missing. */
import type { Services } from '../services.ts';
import type { JobDef } from './scheduler.ts';
import { mirrorCaches, MIRROR_JOB } from './cache-mirror.ts';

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

/** The core's jobs that can run, and the ones left out with the names they miss. */
export function coreJobs(s: Services): { jobs: JobDef[]; left: { job: string; missing: string[] }[] } {
  const jobs: JobDef[] = [], left: { job: string; missing: string[] }[] = [];
  for (const j of [cacheMirrorJob(s)]) {
    if ('skipped' in j) left.push({ job: j.skipped, missing: j.missing }); else jobs.push(j);
  }
  return { jobs, left };
}
