/* THE AI LOG — sellora.ai_calls (migration 0002, + `who` and `cache_write_tokens` in 0005): one row per Claude call, as
 * ListingAI.gs aiLog_ wrote one row of the "AI log" tab (time, route, model, input / output tokens, cache read, cache
 * write, US$, who, result). The month's spend is the sum of `usd` over this month's rows — it replaces the Script Property
 * AI_USAGE_<yyyyMM> (aiMonth_ / aiSpend_). The key is never in a row.
 *
 *   add(row)            one call (a failed call too: what Claude used is paid). A failure throws (the caller decides).
 *   spentSince(from)    { usd, calls } of the rows at or after `from` (an ISO time). Read page by page: a month may hold
 *                       more rows than one database answer carries. */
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

export interface AiCallStore {
  add(row: AiCallRow): Promise<void>;
  spentSince(fromIso: string): Promise<{ usd: number; calls: number }>;
}

export class MemoryAiCallStore implements AiCallStore {
  readonly rows: AiCallRow[] = [];
  async add(row: AiCallRow) { this.rows.push({ ...row }); }
  async spentSince(fromIso: string) {
    const from = Date.parse(fromIso);
    const mine = this.rows.filter(r => Date.parse(r.at) >= from);
    return { usd: mine.reduce((s, r) => s + (Number(r.usd) || 0), 0), calls: mine.length };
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
}
