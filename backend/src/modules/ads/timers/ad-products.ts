/* WHICH PRODUCT AN AD WAS FOR: THE LAST 7, 14 AND 60 DAYS (30 Dec 2026, vishesh) — the other windows of Campaigns' Parents tab (parent → child → the campaigns that child runs in). The
 * nightly's `adGroup` has that split for the 30 days to yesterday only, with 30-day sales, and it is compared with Apps Script's, so its shape and its days stay as they are. Read only at
 * Amazon. New here: Apps Script never built these caches, so the mirror never copies them and there is nothing to compare them with (no parity group).
 *
 * Three caches in the main store (they are not in ADS_TABS): agD7, agD14, agD60 = { v, at, from, to, cols, d: { SP: pack, CPC: pack }, err }, pack = { from, to, rows: [{ ag, cid, a, sku, i, c, sp, o,
 * s }], names }: one row per (ad group, ASIN, SKU), as adGroup's rows, but with 7-DAY sales, as the 7, 14 and 60 days of the other Advertising pages (dec.ts, windows.ts). A row that
 * was never shown and spent nothing is left out. On or paused is not in them: the page takes that from adGroup's letters. They end YESTERDAY (Pacific): the last days' sales are still coming in.
 *
 * The pass is windows.ts's own (the plan, the parts of 30 days, 3 tries, given up after 6 hours, the last good copy kept), a pass a day at the first tick at or after 19:00 India time, after `windows`
 * (17:00) and `budgets` (18:00): 6 windows, 8 reports. State AD_PRODUCTS_STATE, lease job:adproducts. No mail of its own. */
import { wMoney_, wNum_, wStr_ } from './wide.ts';
import { winReset, winState_, winSummary, winTick, type WinJobs, type WinSpec } from './windows.ts';
import type { TimerDeps } from './deps.ts';
import type { J } from '../plumbing.ts';

export const APR_JOB = 'adproducts';
export const APR_KEY = 'AD_PRODUCTS_STATE';
export const APR_START_HOUR = 19;        // script time zone (India)
export const APR_JOBS: WinJobs = { agD7: { rep: 'ag', days: 7 }, agD14: { rep: 'ag', days: 14 }, agD60: { rep: 'ag', days: 60 } };

/** One row per (ad group, ASIN, SKU): the parts of a window added up, the newest part's names first. */
export function aprFold_(rows: J[]): J {
  const out: Record<string, J> = {}, names: Record<string, string> = {};
  rows.forEach(x => {
    const ag = wStr_(x.adGroupId), cid = wStr_(x.campaignId), a = wStr_(x.advertisedAsin).toUpperCase(), sku = wStr_(x.advertisedSku);
    if (!ag || !a) return;
    if (!names[ag]) names[ag] = wStr_(x.adGroupName);
    if (cid && !names[cid]) names[cid] = wStr_(x.campaignName);
    const k = ag + '|' + a + '|' + sku;
    const b = out[k] || (out[k] = { ag, cid, a, sku, i: 0, c: 0, sp: 0, o: 0, s: 0 });
    b.i += wNum_(x.impressions); b.c += wNum_(x.clicks); b.sp += wNum_(x.cost);
    b.o += wNum_(x.purchases7d); b.s += wNum_(x.sales7d);
  });
  const list: J[] = [];
  Object.keys(out).forEach(k => {
    const b = out[k]!;
    if (!(b.i > 0) && !(b.sp > 0)) return;
    b.sp = wMoney_(b.sp); b.s = wMoney_(b.s); list.push(b);
  });
  return { rows: list, names };
}

export const APR: WinSpec = { job: APR_JOB, key: APR_KEY, hour: APR_START_HOUR, jobs: APR_JOBS, fold: (_rep, rows) => aprFold_(rows) };
export const aprTick = (d: TimerDeps) => winTick(d, APR);
export const aprState_ = (d: TimerDeps) => winState_(d, APR);
export const aprReset = (d: TimerDeps) => winReset(d, APR);
export const aprSummary = (st: J) => winSummary(st, APR_JOBS);
