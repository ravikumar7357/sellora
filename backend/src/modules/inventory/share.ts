/* ONE STOCK REPORT FOR EVERYONE WHO ASKS WITHIN 30 MINUTES (24 Dec 2026, Vishesh).
 *
 * Five screens ask for the same Amazon report (GET_FBA_INVENTORY_PLANNING_DATA) through age:create and age:poll: Inventory Age,
 * Listing Health, Forecast, Parent Performance and Variation Insights. Amazon takes about one such request a minute, so two
 * people pressing Refresh together used up the quota. Now the first ask of a brand goes to Amazon, and whoever asks for that brand
 * in the next 30 minutes (or at the same moment) is handed the same report:
 *
 *   first ask     { ok, reportId, brand, at }                  as before, and when Amazon was asked for it (ISO time)
 *   shared        { ok, reportId, brand, at, shared: true }    the same report, with the time of that first ask
 *
 * Forgotten before the 30 minutes are over, so the next ask makes a new one: a report that ended FATAL or CANCELLED, one that could
 * not be read, and one that came back with no rows (Amazon was still building it; the pages say "try again in a few minutes").
 * Not for a "slow down" (429, quota): the report is fine then. An ask that failed is never kept.
 * ONLY THE ROUTES share. The timers (listing/timers/lm-reports.ts, sales/timers/amz.ts) call ageCreate_ themselves, as before.
 * Kept in this server's memory (the script cache): a restart forgets it, and the next ask makes a new report. */
import type { Brand } from '../../core/amazon/types.ts';
import type { ScriptCache } from '../../core/gas/script-cache.ts';
import { ageCreate_, agePoll_, type InventoryDeps, type J } from './age.ts';

export const AGE_SHARE_S = 30 * 60;

type Cache = Pick<ScriptCache, 'get' | 'put' | 'remove'>;
const keyOf = (brand: Brand) => 'age_report_' + brand;
/** The asks on their way to Amazon now, per server (its cache) and brand. */
const asking = new WeakMap<Cache, Map<Brand, { at: string; answer: Promise<J> }>>();

function kept(cache: Cache, brand: Brand): { id: string; at: string } | null {
  try { return JSON.parse(cache.get(keyOf(brand)) ?? 'null') as { id: string; at: string } | null; } catch { return null; }
}

/** age:create: this brand's report of the last 30 minutes, else a new one. */
export async function ageCreateShared(d: InventoryDeps, cache: Cache, brand: Brand, now: () => number = Date.now): Promise<J> {
  const have = kept(cache, brand);
  if (have) return { ok: true, reportId: have.id, brand, at: have.at, shared: true };
  let mine = asking.get(cache);
  if (!mine) asking.set(cache, mine = new Map());
  const other = mine.get(brand);
  if (other) {
    const r = await other.answer;
    return r.ok && r.reportId ? { ...r, at: other.at, shared: true } : r;
  }
  const at = new Date(now()).toISOString(), answer = ageCreate_(d, brand);
  mine.set(brand, { at, answer });
  try {
    const r = await answer;
    if (!r.ok || !r.reportId) return r;                      // refused, or no report: answered as before, not kept
    cache.put(keyOf(brand), JSON.stringify({ id: String(r.reportId), at }), AGE_SHARE_S);
    return { ...r, at };
  } finally { mine.delete(brand); }
}

/** age:poll, as it was; a report that will never give its rows, or gave none, is not handed to the next person. */
export async function agePollShared(d: InventoryDeps, cache: Cache, brand: Brand, id: string | undefined): Promise<J> {
  const r = await agePoll_(d, brand, id);
  const useless = r.ok
    ? r.status === 'done' && !(r.rows as unknown[]).length
    : !/429|quota/i.test(String(r.error).replaceAll(id ?? '', ''));
  if (id && useless && kept(cache, brand)?.id === id) cache.remove(keyOf(brand));
  return r;
}
