/* THE SCRATCH TABS (Nightly.gs accAppend_ / accReadAll_ / accReadRaw_ / accClear_, the "_<name>" tabs of the cache
 * spreadsheet; V2Nightly.gs v2nAppend_ / v2nReadAll_ / v2nClear_, the v2 scratch spreadsheet), as rows of ONE table:
 * sellora.job_scratch (supabase/migrations/0002_tables.sql: job, name, seq, rows jsonb — RLS on, service_role only).
 * Batch 13 (8 Dec 2026, agreed with Vansh): a timer's pieces of work must outlast one tick — Amazon builds a report over
 * minutes to hours — so they are kept here between ticks, exactly as the scratch tabs kept them.
 *
 *   append(job, name, obj)   adds one piece at the end (accAppend_: one "<<END>>"-terminated object per append)
 *   readRaw(job, name)       every piece, in the order appended, duplicates and all (accReadRaw_)
 *   clear(job, name)         forgets them all (accClear_ deletes the tab)
 *   readAll(store, …)        accReadAll_: the same, with REPEATED pieces dropped — a piece's `k` names the work it came from
 *                            (the rows it read, the report id, the week); the LAST copy of a `k` wins; a piece with no `k`
 *                            is always kept (Nightly.gs:196-221).
 * `job` keeps two timers (and a timer's side copy, core/jobs/live.ts) apart: 'nightly' / 'side_nightly' / 'v2' …
 * The piece is stored as its JSON TEXT (a jsonb string), not as a jsonb object: jsonb sorts keys, and the merges build the
 * caches in the order the pieces' keys come in, so the text must come back exactly as it was written (as cache_doc's
 * json column, gas/cache-doc.ts). */
import type { Db } from '../db/supabase.ts';

export interface ScratchStore {
  append(job: string, name: string, obj: unknown): Promise<void>;
  readRaw(job: string, name: string): Promise<unknown[]>;
  clear(job: string, name: string): Promise<void>;
}

function text(obj: unknown): string {
  const s = JSON.stringify(obj);
  if (s === undefined) throw new Error('accAppend_: nothing to append (undefined)');
  return s;
}

/** accReadAll_: every piece, an earlier copy of a keyed piece read again later dropped (the last copy wins). */
export async function readAll<T = Record<string, unknown>>(store: ScratchStore, job: string, name: string): Promise<T[]> {
  const raw = await store.readRaw(job, name) as (Record<string, unknown> | null)[];
  const lastAt: Record<string, number> = {}, out: T[] = [];
  raw.forEach((p, i) => { if (p && p.k) lastAt[String(p.k)] = i; });
  raw.forEach((p, i) => {
    if (!p) return;
    if (p.k && lastAt[String(p.k)] !== i) return;
    out.push(p as T);
  });
  return out;
}

export class MemoryScratchStore implements ScratchStore {
  readonly pieces = new Map<string, string[]>();
  private key = (job: string, name: string) => job + '\u0000' + name;
  async append(job: string, name: string, obj: unknown) {
    const k = this.key(job, name);
    this.pieces.set(k, [...(this.pieces.get(k) ?? []), text(obj)]);
  }
  async readRaw(job: string, name: string) { return (this.pieces.get(this.key(job, name)) ?? []).map(s => JSON.parse(s) as unknown); }
  async clear(job: string, name: string) { this.pieces.delete(this.key(job, name)); }
}

const PAGE = 100;

export class SupabaseScratchStore implements ScratchStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  private async lastSeq(job: string, name: string): Promise<number> {
    const { data, error } = await this.db.from('job_scratch').select('seq').eq('job', job).eq('name', name).order('seq', { ascending: false }).limit(1);
    if (error) throw new Error('job_scratch read: ' + error.message);
    const r = (data ?? [])[0] as { seq: number } | undefined;
    return r ? Number(r.seq) : 0;
  }

  async append(job: string, name: string, obj: unknown): Promise<void> {
    const rows = text(obj);
    // One writer per job at a time (the runner's lease); a clash on (job, name, seq) can only be a second writer that
    // slipped in, so take the next number once more.
    for (let attempt = 0; attempt < 2; attempt++) {
      const seq = (await this.lastSeq(job, name)) + 1;
      const { error } = await this.db.from('job_scratch').insert({ job, name, seq, rows, written_at: new Date().toISOString() });
      if (!error) return;
      if (attempt === 1 || !/duplicate|23505/i.test(error.message + ' ' + String(error.code ?? ''))) throw new Error('job_scratch write: ' + error.message);
    }
  }

  async readRaw(job: string, name: string): Promise<unknown[]> {
    const out: unknown[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.db.from('job_scratch').select('seq,rows').eq('job', job).eq('name', name).order('seq').range(from, from + PAGE - 1);
      if (error) throw new Error('job_scratch read: ' + error.message);
      const page = (data ?? []) as { rows: unknown }[];
      for (const r of page) {
        try { out.push(typeof r.rows === 'string' ? JSON.parse(r.rows) : r.rows); } catch { /* a piece that does not parse is dropped, as accReadRaw_ */ }
      }
      if (page.length < PAGE) return out;
    }
  }

  async clear(job: string, name: string): Promise<void> {
    const { error } = await this.db.from('job_scratch').delete().eq('job', job).eq('name', name);
    if (error) throw new Error('job_scratch clear: ' + error.message);
  }
}
