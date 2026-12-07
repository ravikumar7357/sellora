/* Apps Script's LockService (and the code's own leases: MATCH_LEASE, LM_LEASE, DEC_LEASE, ENT_LEASE), as a LEASE in
 * sellora.job_cursor — one row per lock, job = "lease:<name>", lease_until = when it frees itself.
 *
 *   tryLock(name, ms)   true = this caller holds it for `ms` (LockService.tryLock / the code's lease check); false = someone
 *                       else holds it and it has not run out. Never waits.
 *   release(lease)      frees it, only if it is still ours (a lease that ran out and was taken by another is left alone).
 * A lease that is not released (a crash) frees itself when lease_until passes, as the code's leases do. Because it is in
 * the database, it holds across processes: the server's timer and an `npm run mirror` by hand never run the same job at once.
 *
 * In Postgres the "take it if free" is ONE update with the condition in its WHERE, which the database checks under the row
 * lock, so two takers can never both win. */
import type { Db } from '../db/supabase.ts';

export interface Lease { name: string; until: string }

export interface LeaseStore {
  tryLock(name: string, ms: number): Promise<Lease | null>;
  release(lease: Lease): Promise<void>;
}

export const leaseRow = (name: string) => 'lease:' + name;

export class MemoryLeaseStore implements LeaseStore {
  readonly held = new Map<string, number>();
  private readonly now: () => number;
  constructor(now: () => number = Date.now) { this.now = now; }
  async tryLock(name: string, ms: number): Promise<Lease | null> {
    const t = this.now(), cur = this.held.get(name);
    if (cur !== undefined && cur > t) return null;
    this.held.set(name, t + ms);
    return { name, until: new Date(t + ms).toISOString() };
  }
  async release(lease: Lease): Promise<void> {
    if (this.held.get(lease.name) === Date.parse(lease.until)) this.held.delete(lease.name);
  }
}

export class SupabaseLeaseStore implements LeaseStore {
  private readonly db: Db;
  private readonly now: () => number;
  constructor(db: Db, now: () => number = Date.now) { this.db = db; this.now = now; }

  async tryLock(name: string, ms: number): Promise<Lease | null> {
    const t = this.now(), until = new Date(t + ms).toISOString(), nowIso = new Date(t).toISOString(), job = leaseRow(name);
    // 1. take it if the row is there and free (no lease, or it ran out)
    const upd = await this.db.from('job_cursor').update({ lease_until: until, updated_at: nowIso })
      .eq('job', job).or(`lease_until.is.null,lease_until.lt."${nowIso}"`).select('job');
    if (upd.error) throw new Error('job_cursor lease: ' + upd.error.message);
    if ((upd.data ?? []).length) return { name, until };
    // 2. no row yet: make it, already held. If another taker made it first, the insert is skipped and we did not win.
    const ins = await this.db.from('job_cursor')
      .upsert({ job, state: null, lease_until: until, updated_at: nowIso }, { onConflict: 'job', ignoreDuplicates: true }).select('job');
    if (ins.error) throw new Error('job_cursor lease: ' + ins.error.message);
    return (ins.data ?? []).length ? { name, until } : null;
  }

  async release(lease: Lease): Promise<void> {
    const { error } = await this.db.from('job_cursor').update({ lease_until: null, updated_at: new Date(this.now()).toISOString() })
      .eq('job', leaseRow(lease.name)).eq('lease_until', lease.until);
    if (error) throw new Error('job_cursor release: ' + error.message);
  }
}
