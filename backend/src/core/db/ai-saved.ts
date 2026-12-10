/* KEPT AI ANSWERS — sellora.ai_saved (migration 0002): one row per kept thing, `kind` says which.
 *
 *   kind 'sales_insight'   SalesAI.gs's Script Property SAI_KEEP ({ "SP|2026-11-15": { h, text, model, at } }): here ONE
 *                          ROW PER BRAND-WEEK, key = "SP|2026-11-15", data = { h, text, model, at } (batch 9).
 *   kind 'style' / 'style_work'   allowed by the table (migration 0002) but NOT USED: the house style (lmAiStyle,
 *                          lmAiStyleWork) lives in sellora.cache_doc, store 'lm', where listing/ai.ts reads it with lmGet_
 *                          (decided 10 Dec 2026; the one-time copy writes it there). ai_saved keeps only sales_insight.
 *
 *   all(kind)          every row of that kind as { key: data } (in no promised order). A failure throws.
 *   put(kind, k, v)    writes one row (a new key, or replaces that key's data). A failure throws.
 *   drop(kind, keys)   deletes those keys of that kind (none → nothing). A failure throws. */
import type { Db } from './supabase.ts';

export type AiSavedKind = 'sales_insight' | 'style' | 'style_work';

export interface AiSavedStore {
  all(kind: AiSavedKind): Promise<Record<string, unknown>>;
  put(kind: AiSavedKind, key: string, data: unknown): Promise<void>;
  drop(kind: AiSavedKind, keys: string[]): Promise<void>;
}

export class MemoryAiSavedStore implements AiSavedStore {
  readonly rows = new Map<string, { kind: AiSavedKind; data: string }>();
  async all(kind: AiSavedKind) {
    const out: Record<string, unknown> = {};
    for (const [k, r] of this.rows) if (r.kind === kind) out[k] = JSON.parse(r.data);
    return out;
  }
  async put(kind: AiSavedKind, key: string, data: unknown) {
    this.rows.delete(key);                                   // a key is the primary key: a new write moves it to the end
    this.rows.set(key, { kind, data: JSON.stringify(data) });
  }
  async drop(kind: AiSavedKind, keys: string[]) {
    for (const k of keys) if (this.rows.get(k)?.kind === kind) this.rows.delete(k);
  }
}

export class SupabaseAiSavedStore implements AiSavedStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async all(kind: AiSavedKind) {
    const { data, error } = await this.db.from('ai_saved').select('key,data').eq('kind', kind).order('at');
    if (error) throw new Error('ai_saved read: ' + error.message);
    const out: Record<string, unknown> = {};
    for (const r of (data ?? []) as { key: string; data: unknown }[]) out[r.key] = r.data;
    return out;
  }
  async put(kind: AiSavedKind, key: string, data: unknown) {
    const { error } = await this.db.from('ai_saved').upsert({ key, kind, data, at: new Date().toISOString() }, { onConflict: 'key' });
    if (error) throw new Error('ai_saved write: ' + error.message);
  }
  async drop(kind: AiSavedKind, keys: string[]) {
    for (const key of keys) {                                 // one by one: normally one key (the 13th brand-week)
      const { error } = await this.db.from('ai_saved').delete().eq('kind', kind).eq('key', key);
      if (error) throw new Error('ai_saved write: ' + error.message);
    }
  }
}
