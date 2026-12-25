/* THE AMAZON CALLS — sellora.amazon_calls (migration 0022, 24 Dec 2026, Vishesh): one row per call the backend sent to Amazon.
 * Only core/amazon/calls.ts writes here (it makes the rows, waits a moment and saves many at once); nothing reads it back:
 * people look at it in Supabase.
 *
 *   add(rows)       saves them. A row whose id is there already is left alone, so saving the same rows again is safe
 *   trim(before)    deletes the rows older than `before`
 * A failure throws AmazonCallsError: `missing` = the table is not made yet (0022 not run); `refused` = the database will never
 * take these rows (a value it does not allow), so asking again is no use. */
import type { Db } from './supabase.ts';
import type { Brand } from '../amazon/types.ts';

export type AmazonApi = 'Ads API' | 'SP-API';

export interface AmazonCallRow {
  id: string;
  at: string;                  // ISO time the call was sent
  api: AmazonApi;
  brand: Brand;
  operation: string;
  report_type: string | null;
  status: number | null;       // null = no answer came
  ms: number;
  rate_limit: number | null;
  asked_by: string | null;     // 'job:<name>' | 'route:<name>'
  try_no?: number;             // SP-API only (migration 0013): 1 = the first try, 2 = asked again …; an Ads row has none
  wait_ms?: number;            // SP-API only (migration 0014): the limiter's wait before it was sent, or the wait it would have had
}

export class AmazonCallsError extends Error {
  readonly missing: boolean;
  readonly refused: boolean;
  constructor(what: string, e: { code?: string; message: string }) {
    super('amazon_calls ' + what + ': ' + e.message);
    this.name = 'AmazonCallsError';
    this.missing = e.code === 'PGRST205' || e.code === '42P01';
    this.refused = /^2[23]/.test(e.code ?? '');
  }
}

export interface AmazonCallsStore {
  add(rows: AmazonCallRow[]): Promise<void>;
  trim(before: Date): Promise<void>;
}

export class MemoryAmazonCallsStore implements AmazonCallsStore {
  rows: AmazonCallRow[] = [];
  async add(rows: AmazonCallRow[]) {
    const have = new Set(this.rows.map(r => r.id));
    for (const r of rows) if (!have.has(r.id)) { have.add(r.id); this.rows.push({ ...r }); }
  }
  async trim(before: Date) { this.rows = this.rows.filter(r => Date.parse(r.at) >= before.getTime()); }
}

/** The database gets this long to answer: a save that hangs must not hold the next ones back for ever. */
const WAIT_MS = 20_000;
/** "There is no such column": PostgREST's code, and Postgres's own. */
const NO_COLUMN = new Set(['PGRST204', '42703']);
/** The columns that came later, each with its own migration (0013, 0014). */
const LATER = ['try_no', 'wait_ms'] as const;

export class SupabaseAmazonCallsStore implements AmazonCallsStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  private save(rows: AmazonCallRow[]) {
    return this.db.from('amazon_calls').upsert(rows.map(r => ({ ...r })), { onConflict: 'id', ignoreDuplicates: true })
      .abortSignal(AbortSignal.timeout(WAIT_MS));
  }
  async add(rows: AmazonCallRow[]) {
    let { error } = await this.save(rows);
    /* 0022 is run but 0013 or 0014 is not: the same rows without the column the database names, so that nothing is held up */
    for (let left = LATER.filter(c => rows.some(r => r[c] !== undefined)); error && NO_COLUMN.has(error.code) && left.length;) {
      const said = error.message, named = left.filter(c => said.includes(c)), out = named.length ? named : left;
      left = left.filter(c => !out.includes(c));
      rows = rows.map(r => { const row = { ...r }; for (const c of out) delete row[c]; return row; });
      ({ error } = await this.save(rows));
    }
    if (error) throw new AmazonCallsError('write', error);
  }
  async trim(before: Date) {
    const { error } = await this.db.from('amazon_calls').delete().lt('at', before.toISOString()).abortSignal(AbortSignal.timeout(WAIT_MS));
    if (error) throw new AmazonCallsError('trim', error);
  }
}
