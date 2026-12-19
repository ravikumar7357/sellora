/* THE THREE REIMBURSEMENT JOBS (batch 14, 8 Dec 2026). NEW: no Apps Script timer builds these caches today, so nothing
 * moves and nothing runs twice (port-map risk 1). They run:
 *   on their own   only when TIMERS = 1 (core/jobs/scheduler.ts), once a night, India time (SCRIPT_TZ):
 *                    reimbPaid 06:00 · reimbLedger 07:00 · reimbInbound 08:00 (after the 05:00 nightly; one at a time)
 *   by hand        npm run reimb (src/cli/reimb.ts), on the droplet
 * Through the runner: one job_runs row per run, a lease so the timer and a run by hand never overlap.
 * ON THEIR OWN ONLY WHEN NAMED (19 Dec 2026, Vansh: "listing from Amazon", docs/fill-listing.md): each job names the cache it
 * writes (`writes`), so the scheduler plans it only when that name is in MIRROR_SKIP (core/jobs/live.ts). The test server
 * runs TIMERS = 1 for the listing timers; these three stay off there until someone adds reimbPaid / reimbLedger /
 * reimbInbound to MIRROR_SKIP. The cache mirror never copies these names (Apps Script builds none of them), so naming them
 * changes nothing for it. A run by hand (npm run reimb) is not affected: it always writes the real names.
 * Both brands' Amazon logins and the database are needed: a cache is only ever written with both brands (cache.ts), so a
 * job missing any of them is LEFT OUT, with the names that are missing (as coreJobs). */
import type { Brand } from '../../core/amazon/types.ts';
import { NEEDS } from '../../core/config/env.ts';
import type { JobDef } from '../../core/jobs/scheduler.ts';
import type { Services } from '../../core/services.ts';
import { buildInbound } from './inbound.ts';
import { reimbDeps, type ReimbCache, type ReimbLog } from './plumbing.ts';
import { buildLedger, buildPaid, type BuildOptions } from './reports.ts';

export type JobOrSkip = JobDef | { skipped: string; missing: string[] };

const MIN = 60_000;
export const REIMB_JOBS: Record<ReimbCache, { atHour: number; leaseMs: number; build: typeof buildPaid; replaces: string }> = {
  reimbPaid: { atHour: 6, leaseMs: 60 * MIN, build: buildPaid, replaces: '(new) reimbPaid: Amazon\'s Reimbursements report → ?cache=reimbPaid' },
  reimbLedger: { atHour: 7, leaseMs: 240 * MIN, build: buildLedger, replaces: '(new) reimbLedger: the Inventory Ledger (Adjustments, Receipts) → ?cache=reimbLedger' },
  reimbInbound: { atHour: 8, leaseMs: 120 * MIN, build: buildInbound, replaces: '(new) reimbInbound: FBA inbound shipments → ?cache=reimbInbound' },
};

/** The names a reimbursement job needs that are not set (names only). */
export function reimbMissing(s: Services): string[] {
  const c = s.config;
  const need = [...NEEDS['Amazon SP-API, Ridhi (SP)']!(c), ...NEEDS['Amazon SP-API, CPC']!(c), ...NEEDS['the database (cache, state, job log)']!(c)];
  const missing = need.filter(n => !c[n]).map(String);
  if (!missing.length && !s.cacheDocs) missing.push('SUPABASE_URL', 'SUPABASE_SERVICE_KEY');
  return missing;
}

/** The three jobs, or each one left out with the names it misses. by hand: --full, --brand, and asking again for a report
 *  Amazon once said is not available. */
export function reimbJobs(s: Services, log?: ReimbLog, o: BuildOptions & { only?: ReimbCache[] } = {}): JobOrSkip[] {
  const missing = reimbMissing(s);
  return (Object.keys(REIMB_JOBS) as ReimbCache[]).filter(n => !o.only || o.only.includes(n)).map((name): JobOrSkip => {
    if (missing.length) return { skipped: name, missing };
    const j = REIMB_JOBS[name];
    const opts: BuildOptions = { ...(o.full ? { full: true } : {}), ...(o.brands ? { brands: o.brands as Brand[] } : {}), ...(o.askAgain ? { askAgain: true } : {}) };
    return { name, replaces: j.replaces, schedule: { atHours: [j.atHour] }, leaseMs: j.leaseMs, writes: [name],
      run: () => j.build(reimbDeps(s, log ? { log } : {}), opts) };
  });
}
