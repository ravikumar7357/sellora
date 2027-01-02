/* EVERY FINISHED MONTH'S AD FIGURES PER PRODUCT, KEPT FOR GOOD (2 Jan 2027, Vishesh: Dashboard › Overview).
 *
 * The nightly run keeps Sponsored Products per ASIN and day for 45 days (cache adsAsinDay). Dashboard › Overview shows calendar months, so a month's ad
 * figures would be gone two weeks after it ends. Once a day this adds up every FINISHED month that lies wholly inside those 45 days and keeps it in the
 * cache adsAsinMonth, where it stays after its days have left adsAsinDay. It makes NO Amazon call: it reads what Sellora has saved.
 *
 *   adsAsinMonth = { v, at, d: { SP | CPC: { 'yyyy-MM': { from, to, at, rows: [[asin, spend, ad sales, ad orders, clicks, impressions]] } } } }
 *
 * WHICH MONTHS: a month whose first day is on or after adsAsinDay's first day, whose last day is over in Amazon's (Pacific) time and not after the last
 * day adsAsinDay holds. While such a month is still inside the 45 days it is added up again every day: its ad sales count the 30 days after a click, so
 * they still grow. A month only partly inside is never written: half a month would look like a whole one.
 * A KEPT MONTH IS NOT MADE SMALLER: spend does not shrink once a day is over, so when the new sum of a month is under AM_KEEP of the kept one (a night
 * whose report came in short), the kept month stays and the state says so.
 * Its name in MIRROR_SKIP is only the switch that starts it (Apps Script never wrote it). State AD_MONTHS_STATE, lease job:admonths. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import { ORDERS_PT, type J } from '../plumbing.ts';
import { cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps } from './deps.ts';

export const AM_JOB = 'admonths';
export const AM_KEY = 'AD_MONTHS_STATE';
export const AM_CACHE = 'adsAsinMonth';
/** The nightly's ad reports are in by late morning (script time zone). */
export const AM_START_HOUR = 12;
/** A new sum under this share of the kept month's spend does not replace it. */
export const AM_KEEP = 0.98;
const BRANDS = ['SP', 'CPC'] as const;
const r2 = (v: number) => Math.round(v * 100) / 100;
const n0 = (v: unknown) => Number(v) || 0;

export interface AmMonth { from: string; to: string; rows: unknown[][]; spend: number }

/** The last day of a yyyy-MM. */
export const amLastDay = (ym: string): string => ym + '-' + String(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0');
function ymNext(ym: string): string {
  const t = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));
  return String(Math.floor(t / 12)).padStart(4, '0') + '-' + String((t % 12) + 1).padStart(2, '0');
}

/** The finished months one brand's days hold whole. days = { asin: { 'yyyy-MM-dd': [impressions, clicks, spend, orders, sales] } }; from = the first day
 *  the store holds; today = Amazon's day now. Answers { 'yyyy-MM': { from, to, rows, spend } }. */
export function amMonths_(days: J | null, from: string, today: string): Record<string, AmMonth> {
  const out: Record<string, AmMonth> = {};
  if (!days || !/^\d{4}-\d{2}-\d{2}$/.test(from)) return out;
  let last = '';
  for (const a of Object.keys(days)) for (const day of Object.keys(days[a] || {})) if (day > last) last = day;
  if (!last) return out;
  const whole = new Set<string>();
  for (let ym = from.slice(0, 7); ym <= last.slice(0, 7); ym = ymNext(ym)) {
    if (from <= ym + '-01' && amLastDay(ym) <= last && amLastDay(ym) < today) whole.add(ym);
  }
  if (!whole.size) return out;
  const sums: Record<string, Map<string, number[]>> = {};
  for (const asin of Object.keys(days)) {
    const a = asin.trim().toUpperCase();
    for (const day of Object.keys(days[asin] || {})) {
      const ym = day.slice(0, 7);
      if (!whole.has(ym)) continue;
      const r = days[asin][day], m = (sums[ym] ??= new Map()), v = m.get(a) || [0, 0, 0, 0, 0];
      v[0]! += n0(r[2]); v[1]! += n0(r[4]); v[2]! += n0(r[3]); v[3]! += n0(r[1]); v[4]! += n0(r[0]);
      m.set(a, v);
    }
  }
  for (const ym of whole) {
    const list = [...(sums[ym] || new Map<string, number[]>())].sort((x, y) => (x[0] < y[0] ? -1 : 1));
    const rows = list.map(([a, v]) => [a, r2(v[0]!), r2(v[1]!), v[2], v[3], v[4]]);
    out[ym] = { from: ym + '-01', to: amLastDay(ym), rows, spend: r2(rows.reduce((s, r) => s + (r[1] as number), 0)) };
  }
  return out;
}
const spendOf = (m: J | undefined): number => r2(((m && m.rows) || []).reduce((s: number, r: unknown[]) => s + n0(r[1]), 0));

/** One look. Once a day, from AM_START_HOUR: the finished months added up and kept. */
export async function adMonthsTick(d: TimerDeps): Promise<JobResult> {
  const today = todayLocal(d), st: J = await stateGet(d, AM_KEY);
  if (!st.reset && (st.day === today || hourLocal(d) < AM_START_HOUR)) {
    return { rows: 0, details: { note: st.day === today ? 'done for today' : 'waits for ' + AM_START_HOUR + ':00' } };
  }
  const src: J = (await cacheRead_(d, 'adsAsinDay')) || {}, kept: J = (await cacheRead_(d, AM_CACHE)) || {};
  const out: J = { v: 1, at: nowStamp_(d), d: { ...(kept.d || {}) } }, pt = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
  const wrote: string[] = [], held: string[] = [];
  let rows = 0;
  for (const b of BRANDS) {
    const have: J = { ...((kept.d || {})[b] || {}) }, now = amMonths_((src.d || {})[b] || null, String(src.from || ''), pt);
    for (const ym of Object.keys(now).sort()) {
      const m = now[ym]!, was = spendOf(have[ym]);
      if (was > 0 && m.spend < was * AM_KEEP) { held.push(b + ' ' + ym + ': the new sum ' + m.spend + ' is under the kept ' + was); continue; }
      have[ym] = { from: m.from, to: m.to, at: out.at, rows: m.rows };
      wrote.push(b + ' ' + ym); rows += m.rows.length;
    }
    out.d[b] = have;
  }
  if (wrote.length) await cacheWrite_(d, AM_JOB, AM_CACHE, out);
  st.day = today; st.at = out.at; st.src = String(src.at || ''); st.wrote = wrote; st.held = held; delete st.reset;
  st.months = Object.fromEntries(BRANDS.map(b => [b, Object.keys(out.d[b] || {}).sort()]));
  await stateSave(d, AM_KEY, st);
  return { rows, details: { wrote, ...(held.length ? { held } : {}), source: st.src || 'adsAsinDay is not written yet' } };
}

/** `sellora adsjobs admonths --reset`: the months are added up at the next look, whatever the hour. */
export async function adMonthsReset(d: TimerDeps): Promise<J> {
  const st = await stateGet(d, AM_KEY);
  st.reset = true;
  await stateSave(d, AM_KEY, st);
  return st;
}
export function adMonthsSummary(st: J): string {
  if (!st.at) return 'not run yet';
  return 'last added up ' + st.at + (st.wrote?.length ? ': ' + st.wrote.join(', ') : ': no finished month inside the 45 days')
    + (st.held?.length ? ' · kept as they were: ' + st.held.join(' | ') : '')
    + ' · months kept: ' + BRANDS.map(b => b + ' ' + (st.months?.[b] || []).length).join(', ');
}
