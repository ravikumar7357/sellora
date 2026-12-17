/* DATADIVE, KEPT — sellora.dd_cache (migration 0011, 17 Dec 2026): what Sellora keeps of its DataDive READS, so asking again
 * is free, and the niche a person picked for a product. One row per kept thing; the row's key is '<kind>:<name>'.
 *
 *   kind 'niche'   name = the niche id: its keywords, roots, competitors, Ranking Juice   (the reader decides when it is old)
 *   kind 'index'   name 'all' (in use) or 'build' (being built): our niches and the ASINs in each one
 *   kind 'find'    name = an ASIN: DataDive's "niches whose competitors hold this ASIN" answer
 *   kind 'pick'    name = '<B>|<ASIN>': the niche a person chose (kept until changed)
 *
 *   get(kind, name)              { data, readAt (ms), by } or null (never kept). A failure throws.
 *   put(kind, name, data, o)     keeps it (replacing the old one); o.at = when DataDive was read (default now), o.by = who
 *   drop(kind, name)             forgets it (never kept: nothing happens)
 *   where                        'database' or 'memory' (no database settings: kept until the server restarts)
 * Nothing here talks to DataDive: the callers read it (GET only) and keep the answer here. */
import type { Db } from './supabase.ts';

export type DdKind = 'niche' | 'index' | 'find' | 'pick';
export const DD_KINDS: readonly DdKind[] = ['niche', 'index', 'find', 'pick'];

export interface DdKept { data: unknown; readAt: number; by: string | null }

export interface DdCacheStore {
  readonly where: 'database' | 'memory';
  get(kind: DdKind, name: string): Promise<DdKept | null>;
  put(kind: DdKind, name: string, data: unknown, o?: { at?: number; by?: string | null }): Promise<void>;
  drop(kind: DdKind, name: string): Promise<void>;
}

const keyOf = (kind: DdKind, name: string): string => {
  if (!DD_KINDS.includes(kind)) throw new Error('dd_cache: not a kind: ' + String(kind).slice(0, 20));
  const n = String(name || '');
  if (!n || n.length > 200) throw new Error('dd_cache: a name is 1–200 characters');
  return kind + ':' + n;
};

function textOf(data: unknown): string {
  const s = JSON.stringify(data);
  if (s === undefined) throw new Error('dd_cache: nothing to keep (undefined)');
  return s;
}

export class MemoryDdCacheStore implements DdCacheStore {
  readonly where = 'memory' as const;
  readonly rows = new Map<string, { text: string; at: number; by: string | null }>();
  /** how many get / put calls were made (tests) */
  reads = 0; writes = 0;
  async get(kind: DdKind, name: string) {
    this.reads++;
    const r = this.rows.get(keyOf(kind, name));
    return r ? { data: JSON.parse(r.text) as unknown, readAt: r.at, by: r.by } : null;
  }
  async put(kind: DdKind, name: string, data: unknown, o: { at?: number; by?: string | null } = {}) {
    this.writes++;
    this.rows.set(keyOf(kind, name), { text: textOf(data), at: o.at ?? Date.now(), by: o.by ?? null });
  }
  async drop(kind: DdKind, name: string) { this.rows.delete(keyOf(kind, name)); }
}

export class SupabaseDdCacheStore implements DdCacheStore {
  readonly where = 'database' as const;
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async get(kind: DdKind, name: string) {
    const { data, error } = await this.db.from('dd_cache').select('data,read_at,by').eq('key', keyOf(kind, name)).limit(1);
    if (error) throw new Error('dd_cache read: ' + error.message);
    const r = ((data ?? []) as { data: unknown; read_at: string; by: string | null }[])[0];
    if (!r) return null;
    return { data: typeof r.data === 'string' ? JSON.parse(r.data) as unknown : r.data, readAt: Date.parse(r.read_at), by: r.by ?? null };
  }
  async put(kind: DdKind, name: string, data: unknown, o: { at?: number; by?: string | null } = {}) {
    const text = textOf(data);
    const row = { key: keyOf(kind, name), kind, data: JSON.parse(text) as unknown, read_at: new Date(o.at ?? Date.now()).toISOString(), by: o.by ?? null,
      size_bytes: Buffer.byteLength(text, 'utf8') };
    const { error } = await this.db.from('dd_cache').upsert(row, { onConflict: 'key' });
    if (error) throw new Error('dd_cache write: ' + error.message);
  }
  async drop(kind: DdKind, name: string) {
    const { error } = await this.db.from('dd_cache').delete().eq('key', keyOf(kind, name));
    if (error) throw new Error('dd_cache write: ' + error.message);
  }
}
