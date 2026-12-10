/* THE AI LOG — sellora.ai_calls (migration 0002, + `who` and `cache_write_tokens` in 0005): one row per Claude call, as
 * ListingAI.gs aiLog_ wrote one row of the "AI log" tab (time, route, model, input / output tokens, cache read, cache
 * write, US$, who, result). The month's spend is the sum of `usd` over this month's rows — it replaces the Script Property
 * AI_USAGE_<yyyyMM> (aiMonth_ / aiSpend_). The key is never in a row.
 *
 *   add(row)            one call (a failed call too: what Claude used is paid). A failure throws (the caller decides).
 *   spentSince(from)    { usd, calls } of the rows at or after `from` (an ISO time). Read page by page: a month may hold
 *                       more rows than one database answer carries.
 *   copyKeys()          the copy_key of every row the one-time copy wrote (migration 0008; live rows have none).
 *   copyIn(rows, how)   the one-time copy (core/jobs/copy-once.ts): the old "AI log" rows and this month's opening row,
 *                       each with its copy_key. how 'keep': a key already there is left alone (never two rows);
 *                       'replace': its row is replaced (the opening row, worked out again on each run). Answers how many
 *                       rows were added or replaced. */
import type { Db } from './supabase.ts';

export interface AiCallRow {
  at: string;                 // ISO time
  route: string;              // "ask title" … (aiLog_'s route)
  model: string;
  brand: string | null;
  user_email: string | null;  // a signed-in person, when there is one
  who: string | null;         // aiLog_'s "who": "page (SP SKU-1)"
  in_tokens: number;
  out_tokens: number;
  cache_tokens: number;       // cache read
  cache_write_tokens: number; // cache write
  usd: number;
  ok: boolean;
  note: string;               // aiLog_'s "result": "ok" or the reason
}

/** A row of the one-time copy, with its key. */
export type CopiedAiCall = AiCallRow & { copy_key: string };

export interface AiCallStore {
  add(row: AiCallRow): Promise<void>;
  spentSince(fromIso: string): Promise<{ usd: number; calls: number }>;
  copyKeys(): Promise<Set<string>>;
  copyIn(rows: CopiedAiCall[], how: 'keep' | 'replace'): Promise<number>;
}

export class MemoryAiCallStore implements AiCallStore {
  readonly rows: (AiCallRow & { copy_key?: string })[] = [];
  async add(row: AiCallRow) { this.rows.push({ ...row }); }
  async spentSince(fromIso: string) {
    const from = Date.parse(fromIso);
    const mine = this.rows.filter(r => Date.parse(r.at) >= from);
    return { usd: mine.reduce((s, r) => s + (Number(r.usd) || 0), 0), calls: mine.length };
  }
  async copyKeys() { return new Set(this.rows.map(r => r.copy_key).filter((k): k is string => !!k)); }
  async copyIn(rows: CopiedAiCall[], how: 'keep' | 'replace') {
    let n = 0;
    for (const r of rows) {
      const i = this.rows.findIndex(x => x.copy_key === r.copy_key);
      if (i >= 0 && how === 'keep') continue;
      if (i >= 0) this.rows[i] = { ...r }; else this.rows.push({ ...r });
      n++;
    }
    return n;
  }
}

const PAGE = 1000;

export class SupabaseAiCallStore implements AiCallStore {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }
  async add(row: AiCallRow) {
    const { error } = await this.db.from('ai_calls').insert({ ...row });
    if (error) throw new Error('ai_calls write: ' + error.message);
  }
  async spentSince(fromIso: string) {
    let usd = 0, calls = 0;
    for (let i = 0; ; i += PAGE) {
      const { data, error } = await this.db.from('ai_calls').select('id,usd').gte('at', fromIso).order('id').range(i, i + PAGE - 1);
      if (error) throw new Error('ai_calls read: ' + error.message);
      const rows = (data ?? []) as { usd: number | string | null }[];
      for (const r of rows) usd += Number(r.usd) || 0;
      calls += rows.length;
      if (rows.length < PAGE) break;
    }
    return { usd, calls };
  }
  async copyKeys() {
    const out = new Set<string>();
    for (let i = 0; ; i += PAGE) {
      const { data, error } = await this.db.from('ai_calls').select('id,copy_key').not('copy_key', 'is', null).order('id').range(i, i + PAGE - 1);
      if (error) throw new Error('ai_calls read: ' + error.message);
      const rows = (data ?? []) as { copy_key: string }[];
      for (const r of rows) out.add(r.copy_key);
      if (rows.length < PAGE) return out;
    }
  }
  async copyIn(rows: CopiedAiCall[], how: 'keep' | 'replace') {
    let n = 0;
    for (let i = 0; i < rows.length; i += 500) {
      const { data, error } = await this.db.from('ai_calls')
        .upsert(rows.slice(i, i + 500).map(r => ({ ...r })), { onConflict: 'copy_key', ignoreDuplicates: how === 'keep' }).select('id');
      if (error) throw new Error('ai_calls write: ' + error.message);
      n += (data ?? []).length;
    }
    return n;
  }
}
