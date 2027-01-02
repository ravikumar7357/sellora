/* SELLORA AGAINST AMAZON, EVERY DAY, AND THE LIVE FEED, EVERY TEN MINUTES (2 Jan 2027, Vishesh: "data matches Amazon always").
 *
 * The Numbers checked chip on the Dashboard (frontend sales/sales-check.js, ncDayRun) looks when somebody opens the page. On 31 December Amazon refused
 * one brand's sign-in for a day and nobody had the page open. This looks by itself, and tells a person (jobAlert_: a mail only with JOB_MAILS or
 * MAIL_OUT, at most once in 6 hours for the same words). It makes NO Amazon call: it reads what Sellora and the live feed have saved.
 *
 *   THE LIVE FEED   at every look. R-one's backend reads Amazon's sales every 5 minutes and collects its ad report every 30, and page_data hands over how
 *                   each last read went (runs['amazon_sales:SP'] = { at, ok, error }). Told: no good read of the sales for FC_SALES_MIN minutes; none of
 *                   the ads for FC_ADS_MIN when the last one failed, FC_ADS_QUIET_MIN when none came at all (73 minutes was the longest gap of
 *                   December). So a failure is told within the hour. While it lasts it is told again every 6 hours, and once it reads again the state says so.
 *   THE COMPARISON  once a day, at the first look at or after 16:00 (script time zone): the US day is over, the Business Reports and the product sales have
 *                   had their second pass. Per brand, over the last finished day, 7, 14 and 30 days:
 *                     the days' sales and units (cache `daily`)             against Amazon's
 *                     what the product rows add up to (cache `dailyAsin`)   against Amazon's
 *                     the products' ad spend (cache `adsAsinDay`)           against Amazon's Sponsored Products spend (matchAds)
 *                   Amazon's sales: its Business Report (matchBiz), and its Sales API (page_data) for the days the report does not hold yet: what the pages
 *                   show. Each cache is judged up to the last day that was over in the US when it was made. Told: 7, 14 or 30 days more than FC_OFF %
 *                   apart, one day more than FC_DAY_OFF % (an ordinary day is up to 1.7% apart: Amazon's own screens count a few orders on
 *                   another day), a day that is missing. The ad SALES of the product rows are left out on purpose: they count 30 days after
 *                   a click and Campaign Manager 7, so the two never agree.
 *
 * One small cache, figuresCheck = { v, at, feed: { key: { good, bad } }, rows: [[what, brand, days, to, ours, Amazon's, % or null, why]], flags }. Its name in
 * MIRROR_SKIP is only the switch that starts it. State FIGURES_STATE, lease job:figures. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import { ORDERS_PT, msgOf, type J } from '../plumbing.ts';
import { cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps } from './deps.ts';

export const FC_JOB = 'figures';
export const FC_KEY = 'FIGURES_STATE';
export const FC_CACHE = 'figuresCheck';
export const FC_START_HOUR = 16;
export const FC_WINDOWS = [1, 7, 14, 30] as const;
export const FC_OFF = 1;
export const FC_DAY_OFF = 3;
export const FC_SALES_MIN = 30;
export const FC_ADS_MIN = 50;
export const FC_ADS_QUIET_MIN = 90;
const AGAIN_MS = 6 * 3600_000, MIN = 60_000;
/** An empty Business Report day this new is "not yet", not a day without sales (match.ts MATCH_FRESH_DAYS). */
const FRESH_DAYS = 3;
const BRANDS = ['SP', 'CPC'] as const;
const NAME: Record<string, string> = { SP: 'Ridhi', CPC: 'CPC' };

const n0 = (v: unknown) => Number(v) || 0;
const r2 = (v: number) => Math.round(v * 100) / 100;
const shift = (day: string, n: number) => formatDate(new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000), 'UTC', 'yyyy-MM-dd');
const clock = (d: Pick<TimerDeps, 'tz'>, ms: number) => formatDate(new Date(ms), d.tz, 'd MMM HH:mm');

/* ---------- THE LIVE FEED ---------- */
export interface FeedTrouble { key: string; text: string }
/** What is wrong with the live feed now. `seen`: per key the last good read and, before there was one, when this first looked (kept in the state). */
export function feedTroubles_(runs: J, seen: J, now: number, when: (ms: number) => string): FeedTrouble[] {
  const out: FeedTrouble[] = [];
  for (const b of BRANDS) for (const kind of ['amazon_sales', 'amazon_ads'] as const) {
    const key = kind + ':' + b, run = runs[key] as J | undefined, s: J = seen[key] ??= { first: now };
    const at = run ? Date.parse(run.at) : NaN, failed = !!run && run.ok === false;
    if (run && run.ok === true && at > 0) s.good = Math.max(n0(s.good), at);
    const since = n0(s.good) || n0(s.first), min = (now - since) / MIN;
    const most = kind === 'amazon_sales' ? FC_SALES_MIN : failed ? FC_ADS_MIN : FC_ADS_QUIET_MIN;
    if (min <= most) { delete s.bad; continue; }
    s.bad = since;
    out.push({ key, text: NAME[b] + ': Amazon\'s ' + (kind === 'amazon_sales' ? 'sales' : 'ad figures') + ' have not been read since ' + when(since)
      + (failed ? '. Amazon\'s answer: ' + String(run.error || 'none').replace(/\s+/g, ' ').slice(0, 160) : ', and no read was tried') });
  }
  return out;
}

/* ---------- THE COMPARISON ---------- */
export interface FigureRow { what: string; brand: string; days: number; to: string; ours: number; amazon: number; pct: number | null; why: string }
type Days = Record<string, number[]>;

/** The last US day that was over when a cache was made (its `at`: script time zone). '' when it is not there. */
export function lastWhole_(d: Pick<TimerDeps, 'now'>, at: unknown): string {
  const m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d)/.exec(String(at || ''));
  if (!m) return '';
  return shift(formatDate(new Date(Math.min(Date.parse(m[1] + 'T' + m[2] + ':00+05:30'), d.now())), ORDERS_PT, 'yyyy-MM-dd'), -1);
}
/** Amazon's own [sales, units] a day: the Business Report's, else the Sales API's. */
export function amazonDays_(biz: J, live: J, b: string, today: string): Days {
  const out: Days = {};
  for (const [day, v] of Object.entries(((live.daily || {})[b] || {}).amazon || {}) as [string, number[]][]) if (day < today) out[day] = [n0(v[0]), n0(v[1])];
  for (const [day, v] of Object.entries((biz.d || {})[b] || {}) as [string, number[]][]) if (v && !(day >= shift(today, -FRESH_DAYS) && !v[0] && !v[1])) out[day] = [n0(v[0]), n0(v[1])];
  return out;
}
/** { product: { day: [a, b, …] } } added up into { day: [a, b] } of the two places asked for. */
function sumDays_(m: J, i: number, j: number): Days {
  const out: Days = {};
  for (const ds of Object.values(m || {}) as J[]) for (const [day, v] of Object.entries(ds) as [string, number[]][]) { const t = out[day] ??= [0, 0]; t[0]! += n0(v[i]); t[1]! += n0(v[j]); }
  return out;
}
/** One kind of figure over the windows that end on `to`. `i`: which of the two numbers. */
function rows_(what: string, brand: string, ours: Days, amazon: Days, i: number, to: string): FigureRow[] {
  return FC_WINDOWS.map(days => {
    const ds = Array.from({ length: days }, (_, k) => shift(to, k - days + 1));
    const a = r2(ds.reduce((t, x) => t + n0(amazon[x]?.[i]), 0)), o = r2(ds.reduce((t, x) => t + n0(ours[x]?.[i]), 0));
    const noA = ds.filter(x => !amazon[x]), noO = ds.filter(x => !ours[x] && n0(amazon[x]?.[i]) > 0);
    const pct = noA.length || !a ? null : Math.round((o / a - 1) * 10000) / 100;
    const why = noA.length ? 'Amazon\'s own figure is missing for ' + few_(noA)
      : noO.length ? 'nothing for ' + few_(noO) : pct !== null && Math.abs(pct) > (days === 1 ? FC_DAY_OFF : FC_OFF) ? 'too far apart' : '';
    return { what, brand, days, to, ours: o, amazon: a, pct, why };
  });
}
const few_ = (ds: string[]) => ds.slice(-3).join(', ') + (ds.length > 3 ? ` and ${ds.length - 3} more days` : '');

/** Every comparison, and what could not be made at all. Reads only. */
export async function compare_(d: TimerDeps, live: J): Promise<{ rows: FigureRow[]; missing: string[] }> {
  const [daily, asin, ads, biz, match] = await Promise.all(['daily', 'dailyAsin', 'adsAsinDay', 'matchBiz', 'matchAds'].map(async n => ((await cacheRead_(d, n)) || {}) as J)) as [J, J, J, J, J];
  const today = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd'), rows: FigureRow[] = [], missing: string[] = [];
  const end = (...at: unknown[]) => { const e = at.map(x => lastWhole_(d, x)); return e.some(x => !x) ? '' : e.sort()[0]!; };
  for (const b of BRANDS) {
    const amz = amazonDays_(biz, live, b, today), at = (to: string, name: string, put: (to: string) => void) => (to ? put(to) : missing.push(NAME[b] + ': no ' + name));
    at(end(daily.at), 'day totals', to => { const own = (daily.d || {})[b] || {}; rows.push(...rows_('sales', b, own, amz, 0, to), ...rows_('units', b, own, amz, 1, to)); });
    at(end(asin.at), 'product sales', to => rows.push(...rows_('product sales', b, sumDays_((asin.d || {})[b], 1, 0), amz, 0, to)));       // dailyAsin: [units, sales]
    at(end(ads.at, match.at), 'ad figures', to => {
      const sp: Days = Object.fromEntries(Object.entries((match.d || {})[b] || {}).filter(([, v]) => (v as J).sp).map(([x, v]) => [x, [n0((v as J).sp[2])]]));
      rows.push(...rows_('product ad spend', b, sumDays_((ads.d || {})[b], 2, 2), sp, 0, to));                                            // [impressions, clicks, spend, …]
    });
  }
  return { rows, missing };
}
const pctTxt = (p: number | null) => (p === null ? '?' : (p > 0 ? '+' : '') + p + '%');
const rowTxt = (r: FigureRow) => `${NAME[r.brand]} ${r.what}, ${r.days === 1 ? r.to : r.days + ' days to ' + r.to}: ${r.why === 'too far apart' ? pctTxt(r.pct) : r.why + (r.pct !== null ? ' (' + pctTxt(r.pct) + ')' : '')}`;

/* ---------- THE JOB ---------- */
/** One look. Never throws: what fails is kept in the state and told. */
export async function figuresTick(d: TimerDeps): Promise<JobResult> {
  const now = d.now(), today = todayLocal(d), st: J = await stateGet(d, FC_KEY), due = !!st.reset || (st.day !== today && hourLocal(d) >= FC_START_HOUR);
  const tell = (key: string, job: string, text: string) => {
    const told: J = st.told ??= {};
    if (now - n0(told[key]) < AGAIN_MS) return;
    told[key] = now; d.alert(job, text);
  };
  let live: J = {};
  try {
    if (!d.liveFigures) throw new Error('Sellora\'s database is not connected here');
    live = ((await d.liveFigures.pageData(null, due ? 35 : 1)) || {}) as J;
    if (!live.runs) throw new Error(String(live.error || 'page_data does not say how the reads went').slice(0, 200));
    delete st.blind;
  } catch (e) {
    st.blind = { since: st.blind?.since || now, n: n0(st.blind?.n) + 1, why: msgOf(e).slice(0, 200) };
    if (st.blind.n >= 3) tell('blind', 'Live figures', 'The live figures could not be read from Sellora\'s database since ' + clock(d, st.blind.since) + '. ' + st.blind.why);
  }
  if (live.runs) {
    const bad = feedTroubles_(live.runs as J, st.feed ??= {}, now, ms => clock(d, ms));
    for (const t of bad) tell(t.key, 'Live figures', t.text);
    for (const k of Object.keys(st.told || {})) if (k.includes(':') && !bad.some(t => t.key === k)) delete st.told[k];       // it reads again: the next failure is told at once
    st.bad = bad.map(t => t.text);
  }
  let rows: FigureRow[] = [];
  if (due && live.runs) {
    const c = await compare_(d, live), off = c.rows.filter(r => r.why);
    rows = c.rows;
    st.day = today; st.at = nowStamp_(d); delete st.reset;
    st.off = [...c.missing, ...off.map(rowTxt)].slice(0, 24);
    st.good = c.rows.length - off.length; st.flags = off.length + c.missing.length;
    if (st.flags) tell('day|' + today, 'Figures against Amazon', `${st.flags} of ${c.rows.length + c.missing.length} comparisons with Amazon are off.\n` + st.off.join('\n'));
    else if (st.told) delete st.told['day|' + today];
    for (const k of Object.keys(st.told || {})) if (k.startsWith('day|') && k !== 'day|' + today) delete st.told[k];
    await cacheWrite_(d, FC_JOB, FC_CACHE, { v: 1, at: st.at, feed: st.feed, flags: st.flags, missing: c.missing, rows: c.rows.map(r => [r.what, r.brand, r.days, r.to, r.ours, r.amazon, r.pct, r.why]) });
  }
  st.look = nowStamp_(d);
  await stateSave(d, FC_KEY, st);
  return { rows: rows.length, details: { look: st.look, compared: st.at || '', ...(rows.length ? { flags: st.flags, off: st.off } : {}), ...(st.bad?.length ? { feed: st.bad } : {}), ...(st.blind ? { blind: st.blind.why } : {}) } };
}

/** `sellora adsjobs figures --reset`: the comparison at the next look, whatever the hour. */
export async function figuresReset(d: TimerDeps): Promise<J> {
  const st = await stateGet(d, FC_KEY); st.reset = true; await stateSave(d, FC_KEY, st);
  return st;
}
export const figuresSummary = (st: J): string => 'last look ' + (st.look || 'never')
  + ' · live feed: ' + (st.blind ? 'could not be read (' + st.blind.why + ')' : (st.bad || []).join(' | ') || (st.look ? 'in order' : 'not looked at yet'))
  + ' · compared with Amazon ' + (st.at ? st.at + ': ' + (st.flags ? st.flags + ' off: ' + (st.off || []).join(' | ') : 'all ' + st.good + ' within the limits') : 'not yet');
