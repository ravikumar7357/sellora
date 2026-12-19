/* The three cache spreadsheets (Nightly.gs cacheRead_ / cacheWrite_ / cacheTrim_, AdsEntities.gs adsPut_ / adsCacheRead_,
 * ListingMatch.gs lmPut_ / lmGet_ / lmCacheRead_), as ONE table: sellora.cache_doc, one row per cache name.
 *
 *   store   'main' = the nightly cache spreadsheet, 'ads' = "Sellora Ads Cache", 'lm' = "Sellora Listing Cache".
 *   name    the tab name, unchanged ("daily", "adEntities", "lmListings_SP_4_0" …).
 *   data    the same JSON. The column is `json`, not `jsonb`: json keeps the text as written (key order included), as the
 *           sheet did; jsonb would sort the keys.
 *
 * Same behaviour as the sheets:
 *   write(name, obj)  stores JSON.stringify(obj) and answers how many 40,000-character cells the sheet would have used
 *                     (cacheWrite_'s return value), at least 1.
 *   read(name)        the object, or null when the name was never written (or its JSON does not parse — cacheRead_).
 *   trim()            cacheTrim_ / cacheTrimAll only shrank the sheet grid: nothing to do in a table.
 *   stamp(name)       (new) when the name was last written and its size, without its data: a cheap check that lets a
 *                     cache read answer from memory, or with 304 Not Modified (core/http/fast.ts).
 * The routing of ?cache=<name> to a store is Code.gs's own (storeOf below). */
import type { Db } from '../db/supabase.ts';

export type CacheStoreName = 'main' | 'ads' | 'lm';

/** AdsEntities.gs ADS_TABS — the names Code.gs reads from "Sellora Ads Cache". */
export const ADS_TABS = ['adEntities', 'stSettled', 'stRecent', 'tgtSettled', 'tgtRecent', 'plcSettled', 'plcRecent'] as const;
/** Code.gs:224 — the names read from "Sellora Listing Cache". Every other name is read from the main cache. */
export const LM_ROUTED = /^lm(Meta$|Listings_|Catalog_|Aplus_)/;

/** Which store Code.gs's ?cache=<name> reads. */
export function storeOf(name: string): CacheStoreName {
  if ((ADS_TABS as readonly string[]).includes(name)) return 'ads';
  if (LM_ROUTED.test(name)) return 'lm';
  return 'main';
}

/** Nightly.gs CACHE_CELL. */
export const CACHE_CELL = 40000;
export const cellsFor = (text: string) => Math.max(1, Math.ceil(text.length / CACHE_CELL));

export interface CacheWriteMeta { job?: string; at?: Date }

/** Changes whenever the document is written. */
export interface CacheStamp { written_at: string; size_bytes: number; rev?: number }

export interface CacheDocStore {
  read(store: CacheStoreName, name: string): Promise<unknown>;
  write(store: CacheStoreName, name: string, obj: unknown, meta?: CacheWriteMeta): Promise<number>;
  /** When it was last written (and its size), or null when never written — without reading the data. */
  stamp(store: CacheStoreName, name: string): Promise<CacheStamp | null>;
  /** When each name was last written, for /health and the mirror. */
  list(store?: CacheStoreName): Promise<{ store: CacheStoreName; name: string; written_at: string; job: string | null; size_bytes: number }[]>;
  /** Delete one cache (19 Dec, additive: only `sellora fill start`, core/jobs/fill.ts). true = it was there. */
  remove?(store: CacheStoreName, name: string): Promise<boolean>;
}

function serialise(obj: unknown): string {
  const s = JSON.stringify(obj);
  if (s === undefined) throw new Error('cacheWrite_: nothing to write (undefined)');
  return s;
}

export class MemoryCacheDocStore implements CacheDocStore {
  readonly docs = new Map<string, { store: CacheStoreName; text: string; written_at: string; job: string | null; rev: number }>();
  private rev = 0;
  async read(store: CacheStoreName, name: string): Promise<unknown> {
    const d = this.docs.get(name);
    if (!d || d.store !== store) return null;
    try { return JSON.parse(d.text); } catch { return null; }
  }
  async write(store: CacheStoreName, name: string, obj: unknown, meta: CacheWriteMeta = {}): Promise<number> {
    const text = serialise(obj);
    this.docs.set(name, { store, text, written_at: (meta.at ?? new Date()).toISOString(), job: meta.job ?? null, rev: ++this.rev });
    return cellsFor(text);
  }
  async stamp(store: CacheStoreName, name: string): Promise<CacheStamp | null> {
    const d = this.docs.get(name);
    return d && d.store === store ? { written_at: d.written_at, size_bytes: Buffer.byteLength(d.text), rev: d.rev } : null;
  }
  async list(store?: CacheStoreName) {
    return [...this.docs.entries()].filter(([, d]) => !store || d.store === store)
      .map(([name, d]) => ({ store: d.store, name, written_at: d.written_at, job: d.job, size_bytes: Buffer.byteLength(d.text) }));
  }
  async remove(store: CacheStoreName, name: string): Promise<boolean> {
    const d = this.docs.get(name);
    if (!d || d.store !== store) return false;
    this.docs.delete(name);
    return true;
  }
}

export class SupabaseCacheDocStore implements CacheDocStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  async read(store: CacheStoreName, name: string): Promise<unknown> {
    const { data, error } = await this.db.from('cache_doc').select('data').eq('name', name).eq('store', store).maybeSingle();
    if (error) throw new Error('cache_doc read: ' + error.message);
    return (data as { data: unknown } | null)?.data ?? null;
  }

  async write(store: CacheStoreName, name: string, obj: unknown, meta: CacheWriteMeta = {}): Promise<number> {
    const text = serialise(obj);
    const { error } = await this.db.from('cache_doc').upsert({
      name, store, data: JSON.parse(text), written_at: (meta.at ?? new Date()).toISOString(), job: meta.job ?? null,
      size_bytes: Buffer.byteLength(text),
    }, { onConflict: 'name' });
    if (error) throw new Error('cache_doc write: ' + error.message);
    return cellsFor(text);
  }

  async stamp(store: CacheStoreName, name: string): Promise<CacheStamp | null> {
    const { data, error } = await this.db.from('cache_doc').select('written_at,size_bytes').eq('name', name).eq('store', store).maybeSingle();
    if (error) throw new Error('cache_doc read: ' + error.message);
    const r = data as { written_at: string; size_bytes: number | null } | null;
    return r ? { written_at: String(r.written_at), size_bytes: Number(r.size_bytes ?? -1) } : null;
  }

  async list(store?: CacheStoreName) {
    let q = this.db.from('cache_doc').select('store,name,written_at,job,size_bytes');
    if (store) q = q.eq('store', store);
    const { data, error } = await q.order('name');
    if (error) throw new Error('cache_doc list: ' + error.message);
    return (data ?? []) as { store: CacheStoreName; name: string; written_at: string; job: string | null; size_bytes: number }[];
  }

  async remove(store: CacheStoreName, name: string): Promise<boolean> {
    const { data, error } = await this.db.from('cache_doc').delete().eq('name', name).eq('store', store).select('name');
    if (error) throw new Error('cache_doc delete: ' + error.message);
    return Array.isArray(data) && data.length > 0;
  }
}

/** The Apps Script names, so a ported file reads the same: cacheRead_('daily'), adsPut_('adEntities', obj) … */
export function cacheFunctions(store: CacheDocStore, job?: string) {
  const w = (s: CacheStoreName) => (name: string, obj: unknown) => store.write(s, name, obj, job ? { job } : {});
  return {
    cacheRead_: (name: string) => store.read('main', name),
    cacheWrite_: w('main'),
    cacheTrim_: () => undefined,
    adsCacheRead_: (name: string) => ((ADS_TABS as readonly string[]).includes(String(name)) ? store.read('ads', name) : Promise.resolve(null)),
    adsPut_: w('ads'),
    lmGet_: (name: string) => store.read('lm', name),
    lmCacheRead_: (name: string) => store.read('lm', name),
    lmPut_: w('lm'),
  };
}
