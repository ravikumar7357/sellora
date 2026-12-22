/* THE CHANGE LOG — sellora.change_log (migration 0012, 21 Dec 2026, Vansh): what the team changed on a listing, when, why,
 * and what came of it (the "Change Log" tab of the manager's sheet). One row per change; people write them through the page
 * (the chlog:* routes, backend/src/modules/changelog/). Nothing here talks to Amazon.
 *
 *   list(f)             the changes, newest change date first; f.brand 'SP' | 'CPC' keeps one brand
 *   add(c, by)          a new change (id made here) → the row as kept
 *   edit(id, c, by)     replaces the fields given → the row, or null (no such id)
 *   drop(id)            true when a row went, false when there was none
 *   where               'database' or 'memory'
 * A store whose table is not made yet (0012 not run) throws ChangeLogMissing: the routes say "not set up yet", not an error. */
import { randomUUID } from 'node:crypto';
import type { Db } from './supabase.ts';

export const CHANGE_TYPES = ['A+ content', 'Title', 'Bullets', 'Keywords', 'Images', 'Price', 'Coupon-Deal', 'Other'] as const;
export const CHANGE_STATUSES = ['Planned', 'Done', 'Reverted'] as const;
export type ChangeType = typeof CHANGE_TYPES[number];
export type ChangeStatus = typeof CHANGE_STATUSES[number];

/** The fields a person sets. */
export interface ChangeIn {
  brand: 'SP' | 'CPC';
  asin: string;
  parent_asin: string | null;
  change_date: string;          // yyyy-MM-dd
  change_type: ChangeType;
  what: string;
  why: string | null;
  status: ChangeStatus;
  notes: string | null;
}
export interface ChangeRow extends ChangeIn {
  id: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export class ChangeLogMissing extends Error {
  constructor(why: string) { super('change_log is not set up yet: ' + why); this.name = 'ChangeLogMissing'; }
}

export interface ChangeLogStore {
  readonly where: 'database' | 'memory';
  list(f?: { brand?: 'SP' | 'CPC' }): Promise<ChangeRow[]>;
  add(c: ChangeIn, by: string | null): Promise<ChangeRow>;
  edit(id: string, c: Partial<ChangeIn>, by: string | null): Promise<ChangeRow | null>;
  drop(id: string): Promise<boolean>;
}

const COLS = 'id,brand,asin,parent_asin,change_date,change_type,what,why,status,notes,created_by,created_at,updated_at';
const FIELDS: (keyof ChangeIn)[] = ['brand', 'asin', 'parent_asin', 'change_date', 'change_type', 'what', 'why', 'status', 'notes'];
const pickIn = (c: Partial<ChangeIn>): Partial<ChangeIn> => Object.fromEntries(FIELDS.filter(k => c[k] !== undefined).map(k => [k, c[k]])) as Partial<ChangeIn>;
/** Newest change date first; the same day: the newest written first. */
const newestFirst = (a: ChangeRow, b: ChangeRow) => (a.change_date === b.change_date ? (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0) : a.change_date < b.change_date ? 1 : -1);
const dateOnly = (v: unknown) => String(v ?? '').slice(0, 10);

export class MemoryChangeLogStore implements ChangeLogStore {
  readonly where = 'memory' as const;
  readonly rows: ChangeRow[] = [];
  /** tests: make every call fail as a table that is not there (0012 not run) */
  missing = false;
  private check() { if (this.missing) throw new ChangeLogMissing('the table sellora.change_log does not exist'); }
  async list(f: { brand?: 'SP' | 'CPC' } = {}) {
    this.check();
    return this.rows.filter(r => !f.brand || r.brand === f.brand).map(r => ({ ...r })).sort(newestFirst);
  }
  async add(c: ChangeIn, by: string | null) {
    this.check();
    const now = new Date().toISOString();
    const row: ChangeRow = { id: randomUUID(), ...(pickIn(c) as ChangeIn), created_by: by, created_at: now, updated_at: now };
    this.rows.push(row);
    return { ...row };
  }
  async edit(id: string, c: Partial<ChangeIn>, _by: string | null) {
    this.check();
    const r = this.rows.find(x => x.id === id);
    if (!r) return null;
    Object.assign(r, pickIn(c), { updated_at: new Date().toISOString() });
    return { ...r };
  }
  async drop(id: string) {
    this.check();
    const i = this.rows.findIndex(x => x.id === id);
    if (i < 0) return false;
    this.rows.splice(i, 1);
    return true;
  }
}

/** PostgREST's "no such table" (PGRST205, or Postgres 42P01 undefined_table) → ChangeLogMissing; anything else as it is. */
function fail(what: string, e: { code?: string; message: string }): never {
  if (e.code === 'PGRST205' || e.code === '42P01' || /does not exist|could not find the table/i.test(e.message)) throw new ChangeLogMissing(e.message);
  throw new Error('change_log ' + what + ': ' + e.message);
}
const rowOf = (r: Record<string, unknown>): ChangeRow => ({
  id: String(r.id), brand: r.brand as 'SP' | 'CPC', asin: String(r.asin ?? ''), parent_asin: (r.parent_asin as string | null) ?? null,
  change_date: dateOnly(r.change_date), change_type: r.change_type as ChangeType, what: String(r.what ?? ''), why: (r.why as string | null) ?? null,
  status: r.status as ChangeStatus, notes: (r.notes as string | null) ?? null, created_by: (r.created_by as string | null) ?? null,
  created_at: String(r.created_at ?? ''), updated_at: String(r.updated_at ?? ''),
});

export class SupabaseChangeLogStore implements ChangeLogStore {
  readonly where = 'database' as const;
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async list(f: { brand?: 'SP' | 'CPC' } = {}) {
    let q = this.db.from('change_log').select(COLS);
    if (f.brand) q = q.eq('brand', f.brand);
    const { data, error } = await q.order('change_date', { ascending: false }).order('created_at', { ascending: false });
    if (error) fail('read', error);
    return ((data ?? []) as Record<string, unknown>[]).map(rowOf);
  }
  async add(c: ChangeIn, by: string | null) {
    const now = new Date().toISOString();
    const row = { id: randomUUID(), ...pickIn(c), created_by: by, created_at: now, updated_at: now };
    const { data, error } = await this.db.from('change_log').insert(row).select(COLS);
    if (error) fail('write', error);
    return rowOf(((data ?? []) as Record<string, unknown>[])[0] ?? row);
  }
  async edit(id: string, c: Partial<ChangeIn>, _by: string | null) {
    const { data, error } = await this.db.from('change_log').update({ ...pickIn(c), updated_at: new Date().toISOString() }).eq('id', id).select(COLS);
    if (error) fail('write', error);
    const r = ((data ?? []) as Record<string, unknown>[])[0];
    return r ? rowOf(r) : null;
  }
  async drop(id: string) {
    const { data, error } = await this.db.from('change_log').delete().eq('id', id).select('id');
    if (error) fail('write', error);
    return ((data ?? []) as unknown[]).length > 0;
  }
}
