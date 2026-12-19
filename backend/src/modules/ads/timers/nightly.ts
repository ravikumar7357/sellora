/* Nightly.gs nightlyTick — THE NIGHTLY PASS, translated line for line (batch 13a, 8 Dec 2026).
 *
 * One TICK every 10 minutes (Apps Script's trigger; here the scheduler, only when the job is live: core/jobs/live.ts). A tick
 * works for at most 4.5 minutes (NIGHTLY_BUDGET_MS), saves where it got to after EVERY step, and stops; the next tick carries
 * on from that state (NIGHTLY_STATE in sellora.job_cursor — ?cacheState shows it, so its shape is kept). A FRESH PASS starts
 * at the first tick on a new day at or after 05:00 on the script's clock (Asia/Kolkata), or when a reset was asked for.
 *
 * THE STEPS, in this order (kept): daily → shop → shopSku → weekly → adsAsk → adsGet → sess → done.
 *   NIGHTLY_ORDER is that order; NIGHTLY_PHASES is the code for each step that is in Sellora: weekly, adsAsk, adsGet, sess
 *   (batch 13a), daily and shop (batch 11a). shopSku stays with the ERP and is never added. A step with no code is skipped
 *   (logged) to the next step that has code — as the daily scan's own error path skips to weekly — with the orders cursor
 *   back at book 0, row 2.
 *   daily    the orders, 12,000 rows a step, both books, 800 days → scratch `daily` (per brand, per day)
 *   shop     Ridhi's Shopify store, 60 days a step walking back 800 days → scratch `daily` (brand SHOP); then the cache
 *            `daily` {at, d: {SP, CPC, SHOP}}
 *   weekly   the orders, 12,000 rows a step, both books → caches `weekly` {at, rows, check} and `dailyAsin`
 *   adsAsk   per brand: 3 × 31-day Sponsored Products reports (93 days) + one 30-day search-term, targeting, ad-group and
 *            placement report. Only ids come back.
 *   adsGet   each tick collects what Amazon has finished; with none left → `ads`, `adsAsin`, `adsAsinDay`, `srchTerm`,
 *            `targeting`, `adGroup`, `placement`, then the ad on/off letters onto `adGroup` (wide.ts adStateAll_)
 *   sess     ONE Sales & Traffic report per tick (SP-API's report quota) → `sessions`, written after every week
 * The pieces of work wait between ticks in the scratch table (core/gas/scratch.ts), keyed so a piece read twice counts once.
 * NEVER TWO TICKS AT ONCE: the runner's lease (job:nightly) replaces Apps Script's script lock. Errors: lastError /
 * lastErrorAt in the state, and jobAlert_ (core/jobs/alert.ts) for a failed tick or orders scan. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import { ORDERS_DATA_IDS } from '../../../core/data/books.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { dayWindowFrom_, ppcCreateRange_, ppcFetch_, ppcStatus_, weekKeyOf_ } from '../ppc.ts';
import { dailySalesChunk_, trafficCreate_, trafficFetch_, trafficStatus_, weeklyKeys_, weeklySalesChunk_ } from '../weekly.ts';
import { ORDERS_PT, msgOf, type J } from '../plumbing.ts';
import { hasShopSetting, shopifyDaily_ } from '../../../core/shopify/shopify.ts';
import { KEEP_WEEKS, keepOlderWeeks } from './keep-weeks.ts';
import {
  accAppend_, accClear_, accReadAll_, accReadRaw_, accStart_, cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal,
  type TimerDeps,
} from './deps.ts';
import { adStateAll_, adsWideCreate_, adsWideFoldAg_, adsWideFoldPlc_, adsWideFoldSt_, adsWideFoldTgt_, adsWideRows_ } from './wide.ts';

export const NIGHTLY_JOB = 'nightly';
export const NIGHTLY_STATE = 'NIGHTLY_STATE';
export const NIGHTLY_START_HOUR = 5;           // script-timezone hour a fresh daily pass begins
export const NIGHTLY_BUDGET_MS = 4.5 * 60000;  // work per wake-up
export const NIGHTLY_ROWS = 12000;             // Orders rows per step
export const NIGHTLY_DAILY_DAYS = 800;
export const NIGHTLY_SHOP_STEP = 60;           // days of Shopify orders per step

/** The caches a fresh pass empties the scratch of (Nightly.gs:419-420). */
const ALL_ACC = ['daily', 'weekly', 'dayAsin', 'ads', 'adsAsin', 'adsAsinDay', 'srchTerm', 'targeting', 'adGroup', 'placement', 'shopSku', 'sessions'];

export const NIGHTLY_ORDER = ['daily', 'shop', 'shopSku', 'weekly', 'adsAsk', 'adsGet', 'sess'] as const;
export type NightlyStep = (typeof NIGHTLY_ORDER)[number];

/** What a step gets: the timer's tools and the time left in this tick. A step answers true = go on, false = stop this tick. */
export interface StepCtx { d: TimerDeps; left: () => number; wrote: string[] }
export type NightlyPhase = (st: J, x: StepCtx) => Promise<boolean>;

/* THE STEPS THAT HAVE CODE IN SELLORA. shopSku is never added (it stays with the ERP). */
export const NIGHTLY_PHASES: Partial<Record<NightlyStep, NightlyPhase>> = {
  daily: (st, x) => nPhaseOrders_(st, 'daily', x),
  shop: (st, x) => nPhaseShop_(st, x),
  weekly: (st, x) => nPhaseOrders_(st, 'weekly', x),
  adsAsk: async (st, x) => { await nPhaseAdsAsk_(st, x); return true; },
  adsGet: (st, x) => nPhaseAdsGet_(st, x),
  sess: (st, x) => nPhaseSessions_(st, x),
};
/** Why a step has no code here (for the log). */
export const NIGHTLY_NOT_HERE: Partial<Record<NightlyStep, string>> = { shopSku: 'stays with the ERP' };

/* THE HOLD (agreed 9 Dec): Apps Script's nightly also builds shopSku / shopSkuCPC for the ERP (Replenish-App reads them), and
 * Sellora never will. So the nightly may not move here until the ERP builds them itself, whatever MIRROR_SKIP says. Set this
 * to true, in a commit of its own, on the day the ERP does (docs/runbook.md "Ads timers", the blocker). */
export const NIGHTLY_HOLDS = { NIGHTLY_ERP_BUILDS_SHOPSKU: false };

/** What keeps the nightly from going live: a step that must run here (all but shopSku) with no code yet, and the ERP hold. */
export function nightlyWaiting(): string[] {
  const out: string[] = [];
  const miss = NIGHTLY_ORDER.filter(p => p !== 'shopSku' && !NIGHTLY_PHASES[p]);
  if (miss.length) out.push('steps ' + miss.join(', ') + ' are not in Sellora yet: turning off Apps Script\'s nightly would stop them');
  if (!NIGHTLY_HOLDS.NIGHTLY_ERP_BUILDS_SHOPSKU) {
    out.push('the ERP does not build shopSku / shopSkuCPC itself yet: turning off Apps Script\'s nightly would stop them (NIGHTLY_ERP_BUILDS_SHOPSKU = false; docs/runbook.md, the blocker)');
  }
  return out;
}

const write = async (x: StepCtx, name: string, obj: unknown) => { await cacheWrite_(x.d, NIGHTLY_JOB, name, obj); x.wrote.push(name); };
const acc = {
  start: (x: StepCtx, st: J, name: string) => accStart_(x.d, NIGHTLY_JOB, st, name),
  append: (x: StepCtx, name: string, obj: unknown) => accAppend_(x.d, NIGHTLY_JOB, name, obj),
  all: (x: StepCtx, name: string) => accReadAll_(x.d, NIGHTLY_JOB, name),
  raw: (x: StepCtx, name: string) => accReadRaw_(x.d, NIGHTLY_JOB, name),
  clear: (x: StepCtx, name: string) => accClear_(x.d, NIGHTLY_JOB, name),
};
export const nState_ = (d: TimerDeps) => stateGet(d, NIGHTLY_STATE);
export const nSaveState_ = (d: TimerDeps, st: J) => stateSave(d, NIGHTLY_STATE, st);

/** One wake-up. Advances whatever step the pass is in, for a few minutes, then stops. Never throws: a failure is kept in the
 *  state (lastError) and mailed. */
export async function nightlyTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now();
  const left = () => NIGHTLY_BUDGET_MS - (d.now() - t0);
  let st: J = await nState_(d);
  const today = todayLocal(d), hour = hourLocal(d);
  d.log.info({ day: st.day || '(none)', today, hour, phase: st.phase || '(none)', reset: st.reset ? 'yes' : 'no', side: d.nm.side }, 'nightly tick');

  if (st.reset || (st.day !== today && hour >= NIGHTLY_START_HOUR)) {
    d.log.info({ reset: !!st.reset }, 'nightly: starting a FRESH pass');
    st = { day: today, phase: 'daily', book: 0, row: 2, daily: {}, weekly: {}, pending: [], acc: {}, sessHave: (st.sessHave || {}) };
    for (const n of ALL_ACC) await accClear_(d, NIGHTLY_JOB, n);
    await nSaveState_(d, st);
  }
  if (!st.day || st.phase === 'done') return { rows: 0, details: { day: st.day || '', phase: st.phase || 'idle', note: 'nothing to do' } };

  const x: StepCtx = { d, left, wrote: [] };
  const errBefore = st.lastErrorAt;
  try {
    while (left() > 20000) {
      const phase = st.phase as NightlyStep;
      const fn = NIGHTLY_PHASES[phase];
      if (!fn) {
        const i = NIGHTLY_ORDER.indexOf(phase);
        if (i < 0) break;                                        // 'done' (or a phase name this code does not know)
        const next = NIGHTLY_ORDER.slice(i + 1).find(p => NIGHTLY_PHASES[p]);
        d.log.info({ phase, why: NIGHTLY_NOT_HERE[phase] ?? 'no code', next: next ?? 'done' }, 'nightly: step skipped');
        st.phase = next ?? 'done'; st.book = 0; st.row = 2;
        await nSaveState_(d, st);
        continue;
      }
      if (!(await fn(st, x))) { await nSaveState_(d, st); break; }
      await nSaveState_(d, st);
    }
  } catch (e) {
    st.lastErrorAt = nowStamp_(d); st.lastError = msgOf(e).slice(0, 300);
    await d.alert('Pricing-API nightly (' + (st.phase || '?') + ')', st.lastError);
  }
  await nSaveState_(d, st);
  return { rows: x.wrote.length, details: { day: st.day, phase: st.phase, pending: (st.pending || []).length, wrote: x.wrote,
    ...(st.lastErrorAt !== errBefore ? { lastError: st.lastError } : {}) } };
}

/** Orders scan, one bounded slice per call, moving through books then on to the next step. */
export async function nPhaseOrders_(st: J, kind: 'daily' | 'weekly', x: StepCtx): Promise<boolean> {
  const d = x.d;
  const r: J = kind === 'daily'
    ? await dailySalesChunk_(d, st.book, st.row, NIGHTLY_ROWS, NIGHTLY_DAILY_DAYS)
    : await weeklySalesChunk_(d, st.book, st.row, NIGHTLY_ROWS, KEEP_WEEKS, true);   // true: also bucket by day
  if (!r.ok) {
    st.lastErrorAt = nowStamp_(d); st.lastError = r.error;
    await d.alert('Pricing-API nightly orders scan (' + kind + ')', r.error);
    st.phase = (kind === 'daily') ? 'weekly' : 'adsAsk'; st.book = 0; st.row = 2;
    return true;
  }
  const brand = st.book === 0 ? 'SP' : 'CPC';
  // Keyed by exactly which rows this is: the same book and start row can only mean the same orders.
  const sliceKey = kind + '|' + st.book + '|' + st.row;
  await acc.start(x, st, kind);
  await acc.append(x, kind, { k: sliceKey, brand: brand, d: (kind === 'daily' ? (r.dates || {}) : (r.asins || {})) });
  if (kind === 'weekly' && r.asinDays && Object.keys(r.asinDays).length) {
    await acc.start(x, st, 'dayAsin');
    await acc.append(x, 'dayAsin', { k: sliceKey, brand: brand, d: r.asinDays });
  }

  if (!r.done && r.next) { st.row = r.next; return true; }
  st.book++; st.row = 2;
  if (st.book < (r.books || ORDERS_DATA_IDS.length)) return true;
  st.book = 0;
  if (kind === 'daily') { st.phase = 'shop'; st.shopTo = ''; }
  else {
    const wkRows = await nMergeWeekly_(x);
    // Checked BEFORE it is published, against the daily cache. Published either way; the verdict travels with the cache.
    st.weeklyCheck = await nWeekVsDay_(d, wkRows);
    st.weeklyCheck.at = nowStamp_(d);
    if (st.weeklyCheck.bad.length) {
      d.log.info({ bad: st.weeklyCheck.bad }, 'WEEKLY CACHE DISAGREES with the daily cache on ' + st.weeklyCheck.bad.length + ' week(s)');
    }
    await write(x, 'weekly', { at: nowStamp_(d), rows: wkRows, check: st.weeklyCheck });
    await write(x, 'dailyAsin', { at: nowStamp_(d), from: dayWindowFrom_(d), d: await nMergeDayAsin_(x) });
    await acc.clear(x, 'weekly'); await acc.clear(x, 'dayAsin');
    st.phase = 'adsAsk';
  }
  return true;
}

/** Fold every appended per-ASIN daily slice into { brand: { asin: { day: [units, revenue] } } }. ADDS. */
export async function nMergeDayAsin_(x: StepCtx): Promise<J> {
  const out: J = {};
  (await acc.all(x, 'dayAsin')).forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(asin => {
      const byDay = part.d[asin], row = into[asin] || (into[asin] = {});
      Object.keys(byDay).forEach(day => {
        const v = byDay[day], c = row[day] || (row[day] = [0, 0]);
        c[0] += v[0] || 0;
        c[1] = Math.round((c[1] + (v[1] || 0)) * 100) / 100;
      });
    });
  });
  return out;
}

/** Fold every appended daily slice into { brand: { date: [sales, units, orders] } }. ADDS (one day's orders arrive spread
 *  over the slices they fell in; the Shopify slices are disjoint runs of days). */
export async function nMergeDaily_(x: StepCtx): Promise<J> {
  const out: J = {};
  // Logged, so a cache that comes out wrong can be traced to what went into it.
  const raw = await acc.raw(x, 'daily'), kept = await acc.all(x, 'daily');
  x.d.log.info({ written: raw.length, counted: kept.length, dropped: raw.length - kept.length }, 'merge daily: '
    + raw.length + ' slice(s) written, ' + kept.length + ' counted, ' + (raw.length - kept.length) + ' dropped as repeats');
  kept.forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(day => {
      const v = part.d[day], b = into[day] || (into[day] = [0, 0, 0]);
      b[0] = Math.round((b[0] + v[0]) * 100) / 100; b[1] += v[1]; b[2] += v[2];
    });
  });
  return out;
}

/* Nightly.gs nPhaseShop_ — RIDHI'S SHOPIFY STORE AS ONE MORE CHANNEL of the daily cache (brand SHOP, the same
 * [sales, units, orders] shape). 60 days a step, newest first, back 800 days; then the `daily` cache is written (the orders
 * scan's SP and CPC with it) and the pass goes on to shopSku (the ERP's: skipped here) → weekly. Reads only (core's
 * shopifyGet_ can only GET). CPC's store is not walked here (SalesLive.gs keeps it in shopCPC).
 * Kept as Apps Script does it:
 *   - `to` is a Pacific date turned back into a time as midnight UTC, which is the day BEFORE in Pacific: the day just
 *     before each slice (shopTo) is never read — one day missing every 60 in SHOP's history;
 *   - a slice the page walk did not finish (`more`) is asked again on the next step;
 *   - a Shopify error ends the walk: lastError, no mail, and `daily` is written with the SHOP days read so far;
 *   - no SHOPIFY_STORE / SHOPIFY_TOKEN: a note in the state, `daily` written without SHOP. */
export async function nPhaseShop_(st: J, x: StepCtx): Promise<boolean> {
  const d = x.d;
  const iso = (ms: number) => formatDate(new Date(ms), ORDERS_PT, 'yyyy-MM-dd');
  const finish = async () => {
    await write(x, 'daily', { at: nowStamp_(d), d: await nMergeDaily_(x) });
    await acc.clear(x, 'daily');
    st.phase = 'shopSku';
    return true;
  };
  if (!hasShopSetting(d.config, 'SHOPIFY_STORE') || !hasShopSetting(d.config, 'SHOPIFY_TOKEN')) {
    st.shopNote = 'Shopify skipped \u00e2\u20ac\u201d SHOPIFY_STORE / SHOPIFY_TOKEN not set.';   // Nightly.gs's own characters
    return finish();
  }
  const oldest = d.now() - NIGHTLY_DAILY_DAYS * 86400000;
  const to = st.shopTo ? Date.parse(st.shopTo + 'T00:00:00Z') : d.now();
  if (to < oldest) return finish();                                  // walked the whole window
  const from = Math.max(oldest, to - NIGHTLY_SHOP_STEP * 86400000);
  try {
    const r = await shopifyDaily_(d, '', iso(from), iso(to), d.now() + Math.max(20000, x.left() - 20000));
    // Keyed by the slice of dates it covers: the same slice appended twice counts once.
    await acc.start(x, st, 'daily');
    await acc.append(x, 'daily', { k: 'shop|' + iso(from) + '|' + iso(to), brand: 'SHOP', d: r.dates || {} });
    if (!r.more) st.shopTo = iso(from - 86400000);
  } catch (e) {
    st.lastErrorAt = nowStamp_(d); st.lastError = 'shopify: ' + msgOf(e).slice(0, 200);
    return finish();
  }
  return x.left() > 30000;
}

/** Fold every appended ad slice into { brand: { date: [impr, clicks, spend, orders, sales] } }. A later slice for the same
 *  day REPLACES an earlier one (each report is a full statement of its days). */
export async function nMergeAds_(x: StepCtx): Promise<J> {
  const out: J = {};
  (await acc.all(x, 'ads')).forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(day => { into[day] = part.d[day]; });
  });
  return out;
}

/** The wide reports, per brand: a second slice for the same brand is the same report read again — it REPLACES. */
export async function nMergeWide_(x: StepCtx, name: string): Promise<J> {
  const out: J = {};
  (await acc.all(x, name)).forEach(part => { if (part && part.brand) out[part.brand] = part.d; });
  return out;
}

/** Per ASIN per week: ADDS (a 31-day slice cuts through a week), money rounded to cents. */
export async function nMergeAdsAsin_(x: StepCtx): Promise<J> {
  const out: J = {};
  (await acc.all(x, 'adsAsin')).forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(asin => {
      const byWeek = part.d[asin], row = into[asin] || (into[asin] = {});
      Object.keys(byWeek).forEach(wk => {
        const v = byWeek[wk], c = row[wk] || (row[wk] = [0, 0, 0, 0, 0]);
        c[0] += v[0] || 0; c[1] += v[1] || 0;
        c[2] = Math.round((c[2] + (v[2] || 0)) * 100) / 100;
        c[3] += v[3] || 0;
        c[4] = Math.round((c[4] + (v[4] || 0)) * 100) / 100;
      });
    });
  });
  return out;
}

/** Per ASIN per day: REPLACES per day (a day only ever comes from one slice). */
export async function nMergeAdsAsinDay_(x: StepCtx): Promise<J> {
  const out: J = {};
  (await acc.all(x, 'adsAsinDay')).forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(asin => {
      const byDay = part.d[asin], row = into[asin] || (into[asin] = {});
      Object.keys(byDay).forEach(day => { row[day] = byDay[day]; });
    });
  });
  return out;
}

/** Fold every appended session slice ON TOP OF WHAT THE CACHE ALREADY HOLDS: { brand: { asin: { week: [sessions, pageViews,
 *  buyBoxPageViews] } } }; weeks older than the KEEP_WEEKS (53) window drop off. */
export async function nMergeSessions_(x: StepCtx): Promise<J> {
  const d = x.d;
  const keep: Record<string, number> = {}; weeklyKeys_(d, KEEP_WEEKS).forEach(w => { keep[w] = 1; });
  const out: J = {}, old = ((await cacheRead_(d, 'sessions')) || {}).d || {};
  Object.keys(old).forEach(brand => {
    Object.keys(old[brand] || {}).forEach(asin => {
      Object.keys(old[brand][asin] || {}).forEach(week => {
        if (!keep[week]) return;
        const into = out[brand] || (out[brand] = {});
        (into[asin] || (into[asin] = {}))[week] = old[brand][asin][week];
      });
    });
  });
  (await acc.all(x, 'sessions')).forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(asin => {
      (into[asin] || (into[asin] = {}))[part.week] = part.d[asin];
    });
  });
  return out;
}

/** Fold every appended weekly slice into { brand: { asin: { week: [units, sales] } } }. ADDS. */
export async function nMergeWeekly_(x: StepCtx): Promise<J> {
  const out: J = {};
  (await acc.all(x, 'weekly')).forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(asin => {
      const byWeek = part.d[asin], row = into[asin] || (into[asin] = {});
      Object.keys(byWeek).forEach(wk => {
        const v = byWeek[wk], c = row[wk] || (row[wk] = [0, 0]);
        c[0] += v[0]; c[1] = Math.round((c[1] + v[1]) * 100) / 100;
      });
    });
  });
  return out;
}

/**
 * The per-ASIN weekly totals against the account DAILY totals, week by week (the daily cache is the reference). Only WHOLE
 * weeks the daily window covers are compared, never the week in progress; a week is bad when the two differ by over 2%.
 */
export async function nWeekVsDay_(d: TimerDeps, rows: J): Promise<J> {
  const c = await cacheRead_(d, 'daily');
  const daily = (c && c.d) || {};
  const todayPt = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
  const thisWeek = weekKeyOf_(Date.parse(todayPt + 'T00:00:00Z'));
  const out: J = { checked: 0, bad: [] };

  Object.keys(rows || {}).forEach(brand => {
    const byDay = daily[brand];
    if (!byDay) return;                                   // nothing to compare against yet
    const days = Object.keys(byDay).sort();
    if (!days.length) return;
    const lo = days[0]!, hi = days[days.length - 1]!;

    const wk: Record<string, number> = {}, byAsin = rows[brand] || {};
    Object.keys(byAsin).forEach(a => {
      const byWeek = byAsin[a] || {};
      Object.keys(byWeek).forEach(w => { wk[w] = (wk[w] || 0) + ((byWeek[w] && byWeek[w][1]) || 0); });
    });

    const dw: Record<string, number> = {};
    days.forEach(day => {
      const w = weekKeyOf_(Date.parse(day + 'T00:00:00Z'));
      dw[w] = (dw[w] || 0) + ((byDay[day] && byDay[day][0]) || 0);
    });

    Object.keys(wk).sort().forEach(w => {
      if (w >= thisWeek) return;
      const end = formatDate(new Date(Date.parse(w + 'T00:00:00Z') + 6 * 86400000), 'UTC', 'yyyy-MM-dd');
      if (w < lo || end > hi) return;
      out.checked++;
      const a = Math.round(wk[w]!), b = Math.round(dw[w] || 0);
      const ratio = b ? a / b : 0;
      if (Math.abs(ratio - 1) > 0.02) {
        out.bad.push({ brand: brand, wk: w, weekly: a, daily: b, ratio: Math.round(ratio * 100) / 100 });
      }
    });
  });
  return out;
}

/** Ask for every ad report the pass needs. Instant — only ids come back. */
export async function nPhaseAdsAsk_(st: J, x: StepCtx): Promise<void> {
  const d = x.d;
  const end0 = new Date(d.now() - 86400000);
  const iso = (t: Date) => formatDate(t, ORDERS_PT, 'yyyy-MM-dd');
  st.pending = [];
  for (const brand of ['SP', 'CPC'] as Brand[]) {
    // ADS_BACK is 93, not 95: Amazon refuses a report that starts even a day before its retention start (two days' margin).
    const ADS_BACK = 93;
    const oldest = new Date(end0.getTime() - ADS_BACK * 86400000);
    st.adsFrom = iso(oldest);                              // keep-weeks.ts: weeks before this one's first full week keep the cached figure
    for (let off = 0; off < ADS_BACK; off += 31) {
      const e = new Date(end0.getTime() - off * 86400000);
      let s = new Date(e.getTime() - Math.min(30, ADS_BACK - off - 1) * 86400000);
      if (s.getTime() < oldest.getTime()) s = oldest;      // never ask past what Amazon still holds
      try {
        const c = await ppcCreateRange_(d, brand, iso(s), iso(e));
        if (c.ok && c.reportId) st.pending.push({ brand: brand, kind: 'ppc', start: iso(s), end: iso(e), id: c.reportId });
      } catch (err) { st.lastErrorAt = nowStamp_(d); st.lastError = 'ads ask ' + brand + ': ' + msgOf(err).slice(0, 160); }
    }
    // Search terms, targeting, the ad-group → ASIN map and placement: ONE 30-day window each.
    const we = end0, ws = new Date(end0.getTime() - 29 * 86400000);
    for (const kind of ['st', 'tgt', 'ag', 'plc']) {
      try {
        const w = await adsWideCreate_(d, brand, kind, iso(ws), iso(we));
        if (w.ok && w.reportId) st.pending.push({ brand: brand, kind: kind, start: iso(ws), end: iso(we), id: w.reportId });
        else {
          // An ask can come back ok:true with an EMPTY reportId, which is a different failure from a rejected one.
          st.lastErrorAt = nowStamp_(d);
          st.lastError = 'ads ask ' + brand + ' ' + kind + ': '
            + (w.error || (w.ok ? 'accepted but returned no reportId (status ' + (w.status || '?') + ')' : 'unknown'));
        }
      } catch (err) { st.lastErrorAt = nowStamp_(d); st.lastError = 'ads ask ' + brand + ' ' + kind + ': ' + msgOf(err).slice(0, 160); }
    }
  }
  st.phase = 'adsGet';
}

/** Collect whatever Amazon has finished; anything still building waits for the next wake-up. */
export async function nPhaseAdsGet_(st: J, x: StepCtx): Promise<boolean> {
  const d = x.d;
  st.pending = st.pending || [];
  // One download, two shapes, two caches (whole account per day; per ASIN per week), written together.
  const finish = async () => {
    await write(x, 'ads', { at: nowStamp_(d), d: await nMergeAds_(x) });
    // 53 weeks (keep-weeks.ts, a change on purpose): the weeks Amazon no longer gives stay from the cache already there
    const oldAsin = ((await cacheRead_(d, 'adsAsin')) || {}).d || {};
    await write(x, 'adsAsin', { at: nowStamp_(d), d: keepOlderWeeks(await nMergeAdsAsin_(x), oldAsin, weeklyKeys_(d, KEEP_WEEKS), st.adsFrom) });
    await write(x, 'adsAsinDay', { at: nowStamp_(d), from: dayWindowFrom_(d), d: await nMergeAdsAsinDay_(x) });
    await write(x, 'srchTerm', { at: nowStamp_(d), d: await nMergeWide_(x, 'srchTerm') });
    await write(x, 'targeting', { at: nowStamp_(d), d: await nMergeWide_(x, 'targeting') });
    await write(x, 'adGroup', { at: nowStamp_(d), d: await nMergeWide_(x, 'adGroup') });
    await write(x, 'placement', { at: nowStamp_(d), d: await nMergeWide_(x, 'placement') });
    // Whether each product ad is running today — read, never written.
    try { await adStateAll_(d, NIGHTLY_JOB); } catch (err) { st.lastErrorAt = nowStamp_(d); st.lastError = 'ad state: ' + msgOf(err).slice(0, 160); }
    for (const n of ['ads', 'adsAsin', 'adsAsinDay', 'srchTerm', 'targeting', 'adGroup', 'placement']) await acc.clear(x, n);
    st.phase = 'sess';
    return true;
  };
  if (!st.pending.length) return finish();
  let still: J[] = [];
  for (let i = 0; i < st.pending.length; i++) {
    const job = st.pending[i];
    const kind = job.kind || 'ppc';
    // A search-term report is far bigger to download and fold, so it needs more of the tick left before it is started.
    if (x.left() < (kind === 'ppc' ? 25000 : 60000)) { still = still.concat(st.pending.slice(i)); break; }
    const brand = job.brand as Brand;
    try {
      const s = await ppcStatus_(d, brand, job.id);
      if (/fail|cancel/i.test(s.status || '')) continue;      // dropped: it will never arrive
      if (!s.ready) { still.push(job); continue; }
      if (kind === 'ppc') {
        const r = await ppcFetch_(d, brand, job.id, 'both');
        await acc.start(x, st, 'ads');
        await acc.append(x, 'ads', { k: 'ads|' + job.id, brand: job.brand, d: r.dates || {} });
        await acc.start(x, st, 'adsAsin');
        await acc.append(x, 'adsAsin', { k: 'ads|' + job.id, brand: job.brand, d: r.asins || {} });
        if (r.asinDays && Object.keys(r.asinDays).length) {
          await acc.start(x, st, 'adsAsinDay');
          await acc.append(x, 'adsAsinDay', { k: 'ads|' + job.id, brand: job.brand, d: r.asinDays });
        }
      } else if (kind === 'st') {
        const f = adsWideFoldSt_(await adsWideRows_(d, brand, job.id));
        await acc.start(x, st, 'srchTerm');
        await acc.append(x, 'srchTerm', { k: 'st|' + job.id, brand: job.brand,
          d: { rows: f.rows, names: f.names, dropped: f.dropped, dropSpend: f.dropSpend,
            minClicks: f.minClicks, from: job.start, to: job.end } });
      } else if (kind === 'tgt') {
        const f = adsWideFoldTgt_(await adsWideRows_(d, brand, job.id));
        await acc.start(x, st, 'targeting');
        await acc.append(x, 'targeting', { k: 'tgt|' + job.id, brand: job.brand, d: { rows: f.rows, names: f.names, from: job.start, to: job.end } });
      } else if (kind === 'ag') {
        const f = await adsWideFoldAg_(d, brand, await adsWideRows_(d, brand, job.id));
        await acc.start(x, st, 'adGroup');
        await acc.append(x, 'adGroup', { k: 'ag|' + job.id, brand: job.brand, d: f });
      } else if (kind === 'plc') {
        const f = adsWideFoldPlc_(await adsWideRows_(d, brand, job.id));
        await acc.start(x, st, 'placement');
        await acc.append(x, 'placement', { k: 'plc|' + job.id, brand: job.brand, d: f });
      }
    } catch { still.push(job); }                              // a blip — try again next wake-up
  }
  st.pending = still;
  if (!st.pending.length) return finish();
  return false;
}

/**
 * Sessions: one SP-API report per brand per week, ONE per wake-up (SP-API's report quota). Each brand's CURRENT week once
 * per pass (st.sessCur, emptied by a fresh pass); then every week of the last KEEP_WEEKS (53) the cache does not hold yet, brands
 * alternating; then done. A finished week is "held" (st.sessHave) once collected whole; 2 = Amazon had no data for it.
 */
export async function nPhaseSessions_(st: J, x: StepCtx): Promise<boolean> {
  const d = x.d;
  st.sessHave = st.sessHave || {}; st.sessCur = st.sessCur || {};
  const weeks = weeklyKeys_(d, KEEP_WEEKS);
  const current = weeks[weeks.length - 1]!;
  // what the cache really holds, so a lost or replaced cache is refilled rather than trusted
  const held: Record<string, number> = {}, c0 = ((await cacheRead_(d, 'sessions')) || {}).d || {};
  Object.keys(c0).forEach(brand => { Object.keys(c0[brand] || {}).forEach(asin => { Object.keys(c0[brand][asin] || {}).forEach(w => { held[brand + '|' + w] = 1; }); }); });
  const jobs: { brand: Brand; week: string }[] = [];
  (['SP', 'CPC'] as Brand[]).forEach(brand => { if (!st.sessCur[brand]) jobs.push({ brand: brand, week: current }); });
  for (let i = weeks.length - 2; i >= 0; i--) {
    (['SP', 'CPC'] as Brand[]).forEach(brand => {
      const k = brand + '|' + weeks[i];
      if (st.sessHave[k] === 2 || (st.sessHave[k] && held[k])) return;
      jobs.push({ brand: brand, week: weeks[i]! });
    });
  }
  if (!jobs.length) {
    await write(x, 'sessions', { at: nowStamp_(d), d: await nMergeSessions_(x) });
    await acc.clear(x, 'sessions');
    st.phase = 'done'; st.finishedAt = nowStamp_(d);
    return true;
  }
  const job = jobs[0]!;
  if (x.left() < 45000) return false;
  const end = formatDate(new Date(new Date(job.week + 'T00:00:00Z').getTime() + 6 * 86400000), 'UTC', 'yyyy-MM-dd');
  try {
    const c = await trafficCreate_(d, job.brand, job.week, end);
    if (!c.reportId) return false;
    // Waited on here rather than across wake-ups: these are small and usually quick.
    let got: J = null, none = false;
    for (let k = 0; k < 12 && x.left() > 25000; k++) {
      await d.sleep(10000);
      const s = await trafficStatus_(d, job.brand, c.reportId);
      if (s.dead) { got = {}; none = true; break; }            // no data that week — a real answer
      if (s.ready) { got = ((await trafficFetch_(d, job.brand, s.doc)).asins || {}); break; }
    }
    if (got == null) return false;
    const slice: J = {};
    // [sessions, page views, page views with the Buy Box]
    Object.keys(got).forEach(a => { slice[a] = [got[a][0], got[a][1], got[a][4] || 0]; });
    await acc.start(x, st, 'sessions');
    await acc.append(x, 'sessions', { k: 'sess|' + job.brand + '|' + job.week, brand: job.brand, week: job.week, d: slice });
    if (job.week === current) st.sessCur[job.brand] = 1;
    else st.sessHave[job.brand + '|' + job.week] = (none || !Object.keys(slice).length) ? 2 : 1;
    await nSaveState_(d, st);
  } catch (e) {
    // A quota refusal is a request to come back later, not a failure to retry harder at.
    st.lastErrorAt = nowStamp_(d); st.lastError = 'sessions: ' + msgOf(e).slice(0, 160);
    return false;
  }
  // Written out after every week collected, so a run that stops half way still leaves what it gathered usable.
  await write(x, 'sessions', { at: nowStamp_(d), d: await nMergeSessions_(x) });
  return false;
}

/* ---------------- what the editor functions did, by hand (npm run adsjobs) ---------------- */

/** nightlyRunNow: forget the pass (keeping sessHave), so the next tick starts a fresh one whatever the hour. */
export async function nightlyReset(d: TimerDeps): Promise<J> {
  const st = await nState_(d);
  await nSaveState_(d, { day: '', reset: true, sessHave: st.sessHave || {} });
  return nState_(d);
}

/** adsRedo: clear the ad scratch and ask for the ad reports again; nothing else in the pass is touched. */
export async function nightlyRedoAds(d: TimerDeps): Promise<string> {
  const st = await nState_(d);
  if (!st.day) return 'No pass in progress — run it with --reset instead.';
  for (const n of ['ads', 'adsAsin', 'adsAsinDay', 'srchTerm', 'targeting', 'adGroup', 'placement']) {
    await accClear_(d, NIGHTLY_JOB, n);
    if (st.acc) delete st.acc[n];
  }
  st.phase = 'adsAsk';
  st.pending = [];
  await nSaveState_(d, st);
  return 'Ad steps reset: every ad scratch is cleared and the reports will be asked for again.';
}

/** sessionsRecollect(weeks): forget the last `weeks` finished weeks of sessions so they are asked for again. */
export async function nightlyRecollectSessions(d: TimerDeps, weeks: unknown): Promise<string> {
  const n = Math.max(1, Math.min(KEEP_WEEKS, Number(weeks) || 8));
  const st = await nState_(d), keys = weeklyKeys_(d, KEEP_WEEKS);
  let dropped = 0;
  st.sessHave = st.sessHave || {};
  keys.slice(-(n + 1), -1).forEach(w => {
    ['SP', 'CPC'].forEach(b => {
      if (st.sessHave[b + '|' + w]) { delete st.sessHave[b + '|' + w]; dropped++; }
    });
  });
  if (st.phase === 'done') st.phase = 'sess';
  await nSaveState_(d, st);
  return 'Sessions: ' + dropped + ' brand-week(s) will be asked for again, newest first, keeping Buy Box.';
}
