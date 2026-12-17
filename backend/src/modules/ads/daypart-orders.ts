/* WHEN CUSTOMERS BUY, BY HOUR (17 Dec 2026) — a NEW route (no Apps Script one), for the Dayparting tab.
 *
 *   GET ?route=daypart:orders&brand=SP|CPC[&days=30]
 *     → { ok, brand, days, from, to, tz, o: [7][24], u: [7][24], s: [7][24], orders, units, sales, at }
 *       o / u / s = orders, units and sales for each weekday (0 = Sunday … 6 = Saturday) × hour (0 … 23), US Pacific time.
 *
 * WHY: Dayparting needs hourly data. Ad spend and clicks by hour can only come from Amazon Marketing Stream (not set up yet);
 * nobody downloads files from the Ads console. The orders are already in new Sellora's Supabase (sellora.orders, copied
 * from Amazon by erp-copy) WITH their purchase time, so "when do customers buy" can be shown now. It is ALL Amazon orders,
 * not only the ones from ads: the page says so.
 *
 * WHICH ORDERS: the same as every sales figure (Research.gs sales30): MCF rows, other marketplaces (chanOk_) and Cancelled
 * rows are left out; padding rows (no Order ID) and rows with no purchase time are skipped. The window is whole Pacific days:
 * the `days` days before today (today is not finished, so it is left out). An order counts once per weekday-hour even when it
 * has several lines (its first line's time; all its lines share it). Read only: nothing is written, nothing calls Amazon.
 * LIGHT ON SUPABASE (Vishesh, 17 Dec): nothing is stored — the heatmap is added up from the orders already there, reading only
 * the months the window touches, by the (brand, seq) primary key. The answer (a few KB) is kept in this server's memory for an
 * hour per brand, window and day (DPO_CACHE_S), so opening the tab again does not read the orders again. */
import type { OrdersStore } from '../../core/db/orders.ts';
import type { Brand } from '../../core/amazon/types.ts';
import { chanOk_ } from '../listing/sales30.ts';
import type { ScriptCache } from '../../core/gas/script-cache.ts';

/** How long an answer is kept in memory: the orders change only when erp-copy runs. */
export const DPO_CACHE_S = 3600;

type J = Record<string, unknown>;
export const DPO_TZ = 'America/Los_Angeles';
const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const FMT = new Intl.DateTimeFormat('en-US', { timeZone: DPO_TZ, weekday: 'short', hour: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' });

/** An ISO time → its Pacific day (yyyy-MM-dd), weekday (0 = Sunday) and hour; null when it is not a time. */
export function ptOf(iso: string | null): { day: string; dow: number; hour: number } | null {
  const ms = iso == null ? NaN : Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const p: Record<string, string> = {};
  for (const x of FMT.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { day: p.year + '-' + p.month + '-' + p.day, dow: DOW[p.weekday!] ?? 0, hour: Number(p.hour) % 24 };
}

const grid = () => Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const add = (g: number[][], t: { dow: number; hour: number }, v: number) => { const row = g[t.dow]!; row[t.hour] = (row[t.hour] ?? 0) + v; };
const round2 = (n: number) => Math.round(n * 100) / 100;

export async function daypartOrders(store: OrdersStore | null, brand: unknown, days: unknown, now: () => number = Date.now,
  cache?: Pick<ScriptCache, 'get' | 'put'>): Promise<J> {
  const b = String(brand ?? '').trim().toUpperCase();
  if (b !== 'SP' && b !== 'CPC') return { ok: false, error: 'Missing or unknown brand: use brand=SP or brand=CPC.' };
  if (!store) return { ok: false, error: 'Sellora\'s database is not connected on this server, so the orders cannot be read.' };
  const n = Math.min(Math.max(Math.floor(Number(days)) || 30, 1), 90);
  const today = ptOf(new Date(now()).toISOString())!.day;
  const from = addDays(today, -n), to = addDays(today, -1);
  const ck = 'dpo:' + b + ':' + n + ':' + today, kept = cache?.get(ck);
  if (kept) return JSON.parse(kept) as J;

  const counts = await store.monthCounts(b as Brand);
  const months = Object.keys(counts).filter(ym => ym >= from.slice(0, 7) && ym <= to.slice(0, 7) && (counts[ym] ?? 0) > 0).sort();
  const o = grid(), u = grid(), s = grid();
  const seen = new Set<string>();
  let orders = 0, units = 0, sales = 0;
  for (const ym of months) {
    for (const r of await store.monthRows(b as Brand, ym, 0, counts[ym]!)) {
      if (!r.order_id || r.mcf === true || !chanOk_(r.channel) || String(r.status ?? '').toLowerCase() === 'cancelled') continue;
      const t = ptOf(r.purchased_at);
      if (!t || t.day < from || t.day > to) continue;
      const q = Number(r.units) || 0, v = Number(r.revenue) || 0;
      add(u, t, q); add(s, t, v); units += q; sales += v;
      if (!seen.has(r.order_id)) { seen.add(r.order_id); add(o, t, 1); orders++; }
    }
  }
  const out = { ok: true, brand: b, days: n, from, to, tz: DPO_TZ, o, u, s: s.map(row => row.map(round2)),
    orders, units, sales: round2(sales), at: new Date(now()).toISOString() };
  try { cache?.put(ck, JSON.stringify(out), DPO_CACHE_S); } catch { /* too large for the cache: answered anyway */ }
  return out;
}
