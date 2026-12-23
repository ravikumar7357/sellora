/* EVERY CAMPAIGN'S FIGURES, DAY BY DAY (23 Dec 2026, Vishesh: the Advertising plan's PR 9) — what PPC History compares: the 14 days
 * before a change with the 14 days after it. Read only at Amazon. New here: Apps Script never built it, so no parity group.
 *
 * It comes out of the report the timer `budgets` asks for anyway (budgets.ts, the same campaigns and days, three columns more), so a
 * night asks Amazon for nothing extra. It is saved apart from adBudgets because the Overview reads that one and must stay light.
 *
 * One cache in the main store: adCampDays = { v, at, d: { SP: pack, CPC: pack } }, pack =
 *   { at, from, to, low, cp: { campaignId: [name, [[n, spend, clicks, orders, ad sales], …]] } }
 *   n = days after `from`; only days with spend or a click are listed, every other day of from..to is a day with none.
 *   orders and sales: 7-day, as Campaign Manager. low: the earliest day ever asked for. CD_KEEP days are kept.
 *
 * It is not in the timer's `writes`, as adPortfolios (ent.ts): the cache mirror never copies it (Apps Script has none), so the
 * switch is adBudgets alone. The first evening also asks for the two months before (CD_OLDER reports a brand, once): Amazon keeps
 * about 95 days, and with them the changes of the last weeks have a result at once.
 * Main functions: cdFold_ (a report laid over the pack), cdOlder_ (the older reports still to ask for). */
import type { J } from '../plumbing.ts';

export const CD_CACHE = 'adCampDays';
export const CD_KEEP = 120;              // days kept
export const CD_REPORT = 31;             // days in one report (Amazon allows 31)
export const CD_OLDER = 2;               // reports of older days a brand, the first evening only

const move_ = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const between_ = (a: string, z: string) => Math.round((Date.parse(z) - Date.parse(a)) / 86400000);
const cents_ = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;
type Day = [number, number, number, number, number];

/** The older reports a brand still needs, newest first: [{ s, e }]. first: the first day of tonight's own report. None once `low` says
 *  they were asked for, whatever came of it. */
export function cdOlder_(pack: J | null | undefined, first: string, end: string): { s: string; e: string }[] {
  const want = move_(end, 1 - CD_REPORT * (1 + CD_OLDER)), out: { s: string; e: string }[] = [];
  for (let low = pack && pack.low ? String(pack.low) : first; low > want;) {
    const e = move_(low, -1), s = [move_(low, -CD_REPORT), want].sort()[1]!;
    out.push({ s, e });
    low = s;
  }
  return out;
}

/** One brand's pack with the report of s..e laid over it: every day it covers is replaced. The last days of tonight's report may not be
 *  in yet, so its days end at the newest one with a row; an older report (whole: true) covers all of its own. null: no row at all. Pure. */
export function cdFold_(old: J | null | undefined, rows: J[], s: string, e: string, whole: boolean, at: string): J | null {
  const seen = rows.map(r => String(r.date || '').slice(0, 10)).filter(x => x >= s && x <= e).sort();
  if (!seen.length) return null;
  const till = whole ? e : seen[seen.length - 1]!;
  // a stretch that does not touch the one held (weeks were missed) takes its place: a hole would read as days with no spend
  const was: J | null = old && old.cp && s <= move_(old.to, 1) && till >= move_(old.from, -1) ? old : null;
  const to = was && was.to > till ? String(was.to) : till;
  const from = [was && was.from < s ? String(was.from) : s, move_(to, 1 - CD_KEEP)].sort()[1]!;
  const cp: Record<string, [string, Day[]]> = {};
  const newest: Record<string, string> = {};
  if (was) for (const [cid, c] of Object.entries(was.cp as Record<string, [string, Day[]]>)) {
    const shift = between_(from, was.from);
    const kept = c[1].map(x => [x[0] + shift, x[1], x[2], x[3], x[4]] as Day)
      .filter(x => { const day = move_(from, x[0]); return x[0] >= 0 && (day < s || day > till); });
    cp[cid] = [c[0], kept];
  }
  const sum = new Map<string, Day>();
  for (const r of rows) {
    const cid = String(r.campaignId ?? ''), day = String(r.date || '').slice(0, 10);
    if (!cid || day < s || day > till || day < from) continue;
    const c = cp[cid] || (cp[cid] = ['', []]);
    if (day >= (newest[cid] || '')) {
      newest[cid] = day;
      if (!c[0] || !was || till >= was.to) c[0] = String(r.campaignName || c[0]);    // its name as the newest report has it
    }
    const k = cid + '|' + day, x = sum.get(k) || sum.set(k, [between_(from, day), 0, 0, 0, 0]).get(k)!;
    x[1] = cents_(x[1] + (Number(r.cost) || 0));
    x[2] += Number(r.clicks) || 0;
    x[3] += Number(r.purchases7d) || 0;
    x[4] = cents_(x[4] + (Number(r.sales7d) || 0));
  }
  sum.forEach((x, k) => { if (x[1] || x[2] || x[3] || x[4]) cp[k.slice(0, k.lastIndexOf('|'))]![1].push(x); });
  for (const [cid, c] of Object.entries(cp)) if (c[1].length) c[1].sort((a, b) => a[0] - b[0]); else delete cp[cid];
  const low = was && was.low && was.low < s ? String(was.low) : s;
  return { at, from, to, low, cp };
}
