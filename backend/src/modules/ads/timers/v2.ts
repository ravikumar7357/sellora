/* V2Nightly.gs v2Tick — THE SECOND WORKER (orders per ASIN with an orders count; ad units), translated line for line with
 * V2Orders.gs, V2Ads.gs and V2Merge.gs (batch 13b, 8 Dec 2026).
 *
 * One TICK every 10 minutes, at most 4.5 minutes of work, its state saved after every step in V2N_STATE (sellora.job_cursor).
 * A ROUND a day: it starts at the first tick on a new day at or after 05:00 (script time zone) — but only once the MAIN
 * nightly has started today's pass, and never while the main nightly is in a heavy step (daily, shop, shopSku, weekly,
 * adsAsk, adsGet): then it does nothing that tick. So in practice it runs after the main pass's heavy steps.
 *   orders   the orders, 12,000 rows a step, both books, [units, sales, orders] per ASIN per week and per day → checked
 *            against the main `weekly` cache (finished weeks only) → `v2_weekly` {at, rows, check} and `v2_dailyAsin`
 *            {at, from, d} — NOT published when more than three finished weeks differ (yesterday's stay)
 *   adsAsk   per brand 3 × 31-day Sponsored Products reports WITH ad units ('ppcwu-…' names). Only ids come back.
 *   adsGet   collects what Amazon has finished; a refused ask is asked again (3 tries); a FAILED report is asked once more
 *            ('ppcwur-…'); after 6 hours it gives up. → `v2_adsAsin`, `v2_adsAsinDay`, with `missing` (windows Amazon did
 *            not deliver: the page shows "—" there)
 * Its scratch was a spreadsheet of its own ("v2 scratch"); here it is sellora.job_scratch, job `v2`. Its V2N_RUNNING marker
 * (6 minutes) is the runner's lease `job:v2`. The main nightly's state: live = Sellora's NIGHTLY_STATE; in a SIDE run the
 * main pass is Apps Script's, so it is asked from Apps Script's ?cacheState (read-only; jobs.ts V2_TIMER.seedSide). No mail
 * (v2 never mailed). */
import type { JobResult } from '../../../core/jobs/runner.ts';
import { ORDERS_DATA_IDS, toMs_, type Sheet } from '../../../core/data/books.ts';
import { urlFetch } from '../../../core/gas/url-fetch.ts';
import { formatDate, ungzip } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { adsAsk_, dayWindowFrom_, ppcStatus_, weekKeyOf_ } from '../ppc.ts';
import { atPt, ordersTab, weeklyKeys_ } from '../weekly.ts';
import { ASIN_DAY_WINDOW, ORDERS_PT, SALES30_CHUNK, chanOk_, msgOf, type J } from '../plumbing.ts';
import {
  accAppend_, accClear_, accReadAll_, cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps,
} from './deps.ts';
import { NIGHTLY_BUDGET_MS, NIGHTLY_ROWS, NIGHTLY_STATE } from './nightly.ts';
import { KEEP_WEEKS, keepOlderWeeks } from './keep-weeks.ts';

export const V2_JOB = 'v2';
export const V2N_START_HOUR = 5;
export const V2N_KEY = 'V2N_STATE';
export const V2N_WEEKS = KEEP_WEEKS;          // 53, not 26 (keep-weeks.ts, a change on purpose)
export const V2N_ADS_BACK = 93;              // same margin as nPhaseAdsAsk_: Amazon keeps ~95 days
export const V2N_ADS_GIVE_UP_MS = 6 * 3600000;
export const V2N_MAIN_HEAVY: Record<string, number> = { daily: 1, shop: 1, shopSku: 1, weekly: 1, adsAsk: 1, adsGet: 1 };
export const V2N_TABS = ['v2_weekly', 'v2_dayAsin', 'v2_adsAsin', 'v2_adsAsinDay'];

export const v2nState_ = (d: TimerDeps) => stateGet(d, V2N_KEY);
export const v2nSave_ = (d: TimerDeps, st: J) => stateSave(d, V2N_KEY, st);
const v2nAppend_ = (d: TimerDeps, name: string, obj: unknown) => accAppend_(d, V2_JOB, name, obj);
const v2nReadAll_ = (d: TimerDeps, name: string) => accReadAll_(d, V2_JOB, name);
const v2nClear_ = (d: TimerDeps, name: string) => accClear_(d, V2_JOB, name);

/** The MAIN nightly's state: Sellora's NIGHTLY_STATE (side run: its side copy), or — set for a side run — Apps Script's. */
export const mainNightlyState = (d: TimerDeps): Promise<J> => (d.mainNightly ? d.mainNightly() : stateGet(d, NIGHTLY_STATE));

/** The main nightly's phase when it is doing heavy work right now, else ''. */
export function v2nMainBusy_(m: J): string {
  return m.day && V2N_MAIN_HEAVY[m.phase] ? m.phase : '';
}

/** One wake-up of the second worker. Never two at once: the runner's lease (job:v2) is the V2N_RUNNING marker. */
export async function v2Tick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now();
  const left = () => NIGHTLY_BUDGET_MS - (d.now() - t0);
  const wrote: string[] = [];
  const log = (msg: string) => d.log.info({ side: d.nm.side }, msg);
  const idle = (note: string, st: J = {}) => { log(note); return { rows: 0, details: { day: st.day || '', phase: st.phase || 'idle', note } }; };
  let main: J;
  try { main = await mainNightlyState(d); }
  catch (e) { return idle('v2: could not read the main nightly\'s state (' + msgOf(e).slice(0, 160) + ') — waiting.'); }
  const busy = v2nMainBusy_(main);
  if (busy) return idle('v2: main nightly is in phase ' + busy + ' — waiting for it.');
  let st: J = await v2nState_(d);
  const today = todayLocal(d), hour = hourLocal(d);
  // A new daily round waits for the main pass to have STARTED today's run: at 05:00 its state still says
  // yesterday's light 'sess' phase for a few minutes, and starting then would collide with its heavy work.
  const mainToday = main.day === today;
  if (!st.reset && st.day !== today && hour >= V2N_START_HOUR && !mainToday) return idle('v2: waiting for the main nightly to start today\'s run.', st);
  if (st.reset || (st.day !== today && hour >= V2N_START_HOUR)) {
    log('v2: starting a fresh round' + (st.reset ? ' (asked for by v2RunNow)' : ''));
    st = { day: today, phase: 'orders', book: 0, row: 2, pending: [], started: nowStamp_(d) };
    await v2nSave_(d, st);
    for (const n of V2N_TABS) await v2nClear_(d, n);
  }
  if (!st.day || st.phase === 'done') return idle('v2: nothing to do (' + (st.phase || 'idle') + ').', st);
  const errBefore = st.lastErrorAt;
  try {
    while (left() > 20000) {
      if (st.phase === 'orders') { if (!(await v2nOrders_(d, st, wrote))) { await v2nSave_(d, st); break; } }
      else if (st.phase === 'adsAsk') { await v2nAdsAsk_(d, st); }
      else if (st.phase === 'adsGet') { if (!(await v2nAdsGet_(d, st, left, wrote))) { await v2nSave_(d, st); break; } }
      else break;
      await v2nSave_(d, st);
    }
  } catch (e) {
    st.lastErrorAt = nowStamp_(d); st.lastError = msgOf(e).slice(0, 300);
  }
  await v2nSave_(d, st);
  log('v2: phase ' + st.phase + (st.phase === 'orders' ? ' · book ' + st.book + ' row ' + st.row : '')
    + (st.lastError ? ' · last error [' + st.lastErrorAt + '] ' + st.lastError : ''));
  return { rows: wrote.length, details: { day: st.day, phase: st.phase, pending: (st.pending || []).length, wrote,
    ...(st.lastErrorAt !== errBefore ? { lastError: st.lastError } : {}) } };
}

/** One slice of the Orders workbooks into the scratch; publishes both caches after the last one. */
async function v2nOrders_(d: TimerDeps, st: J, wrote: string[]): Promise<boolean> {
  // Past the last workbook already means only the publish is left — e.g. it timed out last tick.
  if (st.book >= ORDERS_DATA_IDS.length) return v2nOrdersPublish_(d, st, wrote);
  const r = await weeklySalesChunkV2_(d, st.book, st.row, NIGHTLY_ROWS, V2N_WEEKS, true);
  if (!r.ok) {
    // Never publish part of the workbooks: half the orders would read as a real figure.
    st.lastErrorAt = nowStamp_(d); st.lastError = 'orders: ' + r.error;
    st.phase = 'adsAsk'; st.book = 0; st.row = 2;
    return true;
  }
  const brand = st.book === 0 ? 'SP' : 'CPC', k = 'v2w|' + st.book + '|' + st.row;
  await v2nAppend_(d, 'v2_weekly', { k, brand, d: r.asins || {} });
  if (r.asinDays && Object.keys(r.asinDays).length) await v2nAppend_(d, 'v2_dayAsin', { k, brand, d: r.asinDays });
  // (SpreadsheetApp.flush(): every write here has landed before the cursor moves.)
  if (!r.done && r.next) { st.row = r.next; return true; }
  st.book++; st.row = 2;
  if (st.book < (r.books || ORDERS_DATA_IDS.length)) return true;
  return v2nOrdersPublish_(d, st, wrote);
}

async function v2nOrdersPublish_(d: TimerDeps, st: J, wrote: string[]): Promise<boolean> {
  const rows = nMergeWeeklyV2_(await v2nReadAll_(d, 'v2_weekly'));
  st.check = await v2nCheck_(d, rows);
  // A FAILED CHECK IS NOT PUBLISHED. Yesterday's v2 caches stay; the page keeps showing them (or "—").
  // A few weeks can differ legitimately (a very late cancellation), so only more than three blocks it.
  if (st.check.bad.length > 3) {
    st.lastErrorAt = nowStamp_(d);
    st.lastError = 'orders NOT published: ' + st.check.bad.length + ' finished week(s) differ from the main weekly cache — see v2 check';
    await v2nClear_(d, 'v2_weekly'); await v2nClear_(d, 'v2_dayAsin');
    st.phase = 'adsAsk'; st.book = 0; st.row = 2;
    return true;
  }
  await cacheWrite_(d, V2_JOB, 'v2_weekly', { at: nowStamp_(d), rows, check: st.check }); wrote.push('v2_weekly');
  await cacheWrite_(d, V2_JOB, 'v2_dailyAsin', { at: nowStamp_(d), from: dayWindowFrom_(d), d: nMergeDayAsinV2_(await v2nReadAll_(d, 'v2_dayAsin')) });
  wrote.push('v2_dailyAsin');
  await v2nClear_(d, 'v2_weekly'); await v2nClear_(d, 'v2_dayAsin');
  st.ordersAt = nowStamp_(d);
  st.phase = 'adsAsk'; st.book = 0; st.row = 2;
  return true;
}

/**
 * The new weekly units & sales against the MAIN weekly cache, per brand per week, before publishing. Both come from the same
 * workbooks by the same rules, so FINISHED weeks must agree; a slice that went missing shows here as a week that is short.
 * Only weeks that ended at least 8 days before the main cache was written are compared: newer ones legitimately move.
 */
export async function v2nCheck_(d: TimerDeps, rows: J): Promise<J> {
  const c: J = await cacheRead_(d, 'weekly');
  const main = (c && c.rows) || {};
  const stamp = String((c && c.at) || '').slice(0, 10);
  const cut = /^\d{4}-\d{2}-\d{2}$/.test(stamp)
    ? formatDate(new Date(Date.parse(stamp + 'T00:00:00Z') - 8 * 86400000), 'UTC', 'yyyy-MM-dd') : '';
  const out: J = { at: nowStamp_(d), against: (c && c.at) || '', checked: 0, bad: [] };
  if (!cut) return out;
  const sum = (byAsin: J) => {
    const w: Record<string, number[]> = {};
    Object.keys(byAsin || {}).forEach(a => {
      Object.keys(byAsin[a] || {}).forEach(k => {
        const v = byAsin[a][k] || [], t = w[k] || (w[k] = [0, 0]);
        t[0]! += v[0] || 0; t[1]! += v[1] || 0;
      });
    });
    return w;
  };
  ['SP', 'CPC'].forEach(b => {
    const mine = sum(rows[b]), theirs = sum(main[b]);
    Object.keys(theirs).sort().forEach(k => {
      const end = formatDate(new Date(Date.parse(k + 'T00:00:00Z') + 6 * 86400000), 'UTC', 'yyyy-MM-dd');
      if (end >= cut) return;
      out.checked++;
      const m = mine[k] || [0, 0], t = theirs[k]!;
      if (m[0] !== t[0] || Math.abs(m[1]! - t[1]!) > 1) {
        out.bad.push({ brand: b, wk: k, units: m[0] + ' vs ' + t[0], sales: Math.round(m[1]!) + ' vs ' + Math.round(t[1]!) });
      }
    });
  });
  return out;
}

/** Ask for the ad reports WITH ad units, in the same 31-day windows the main pass uses. Instant. */
async function v2nAdsAsk_(d: TimerDeps, st: J): Promise<void> {
  const end0 = new Date(d.now() - 86400000);
  const iso = (t: Date) => formatDate(t, ORDERS_PT, 'yyyy-MM-dd');
  st.pending = [];
  for (const brand of ['SP', 'CPC'] as Brand[]) {
    const oldest = new Date(end0.getTime() - V2N_ADS_BACK * 86400000);
    st.adsFrom = iso(oldest);                              // keep-weeks.ts
    for (let off = 0; off < V2N_ADS_BACK; off += 31) {
      const e = new Date(end0.getTime() - off * 86400000);
      let s = new Date(e.getTime() - Math.min(30, V2N_ADS_BACK - off - 1) * 86400000);
      if (s.getTime() < oldest.getTime()) s = oldest;
      // An ask Amazon REFUSES (rate limit, a blip) is kept as a job without an id and asked again on the
      // next ticks (v2nAdsGet_). Dropping it, as before 2 Nov, left that window silently short on the page.
      const job: J = { brand, start: iso(s), end: iso(e), id: '', tries: 1 };
      try {
        const c = await ppcCreateRangeV2_(d, brand, iso(s), iso(e));
        if (c.ok && c.reportId) job.id = c.reportId;
        else { st.lastErrorAt = nowStamp_(d); st.lastError = 'ads ask ' + brand + ': ' + (c.error || 'no reportId'); }
      } catch (err) { st.lastErrorAt = nowStamp_(d); st.lastError = 'ads ask ' + brand + ': ' + msgOf(err).slice(0, 160); }
      st.pending.push(job);
    }
  }
  st.askedAt = d.now();
  st.phase = 'adsGet';
}

/** Collect whatever Amazon has finished; publish once nothing is left (or Amazon has had 6 hours). */
async function v2nAdsGet_(d: TimerDeps, st: J, left: () => number, wrote: string[]): Promise<boolean> {
  st.pending = st.pending || [];
  let still: J[] = [];
  for (let i = 0; i < st.pending.length; i++) {
    const job = st.pending[i];
    if (left() < 25000) { still = still.concat(st.pending.slice(i)); break; }
    const brand = job.brand as Brand;
    if (!job.id) {                                           // Amazon refused the ask earlier: ask again
      if ((job.tries || 0) >= 3) {
        (st.missing = st.missing || []).push({ brand: job.brand, start: job.start, end: job.end });
        st.lastErrorAt = nowStamp_(d); st.lastError = 'ads ' + job.brand + ' ' + job.start + '..' + job.end + ': Amazon refused the ask 3 times';
        continue;
      }
      job.tries = (job.tries || 0) + 1;
      try {
        const a = await ppcCreateRangeV2_(d, brand, job.start, job.end);
        if (a.ok && a.reportId) job.id = a.reportId;
      } catch { /* asked again next tick */ }
      still.push(job);
      continue;
    }
    try {
      const s = await ppcStatus_(d, brand, job.id);
      if (/fail|cancel/i.test(s.status || '')) {
        st.lastErrorAt = nowStamp_(d); st.lastError = 'ads ' + job.brand + ' ' + job.start + '..' + job.end + ' ' + s.status;
        // Amazon fails a report now and then (31 Oct: CPC 29 Aug–28 Sep). Ask ONCE more, under its own
        // name so the duplicate check cannot hand back the failed one. Still failing: that window is
        // recorded as MISSING, and the page shows "—" for that brand on those dates instead of a total
        // that is quietly short.
        if (!job.retried) {
          const c = await v2nAskRetry_(d, brand, job.start, job.end);
          if (c.ok && c.reportId) { still.push({ brand: job.brand, start: job.start, end: job.end, id: c.reportId, retried: true }); continue; }
        }
        (st.missing = st.missing || []).push({ brand: job.brand, start: job.start, end: job.end });
        continue;
      }
      if (!s.ready) { still.push(job); continue; }
      const r = await ppcFetchV2_(d, brand, job.id, 'both');
      await v2nAppend_(d, 'v2_adsAsin', { k: 'v2a|' + job.id, brand: job.brand, d: r.asins || {} });
      if (r.asinDays && Object.keys(r.asinDays).length) await v2nAppend_(d, 'v2_adsAsinDay', { k: 'v2a|' + job.id, brand: job.brand, d: r.asinDays });
    } catch { still.push(job); }                             // a blip — try again next wake-up
  }
  st.pending = still;
  if (st.pending.length && d.now() - (st.askedAt || 0) > V2N_ADS_GIVE_UP_MS) {
    st.lastErrorAt = nowStamp_(d); st.lastError = 'ads: gave up on ' + st.pending.length + ' report(s) after 6 hours';
    st.pending.forEach((j: J) => { (st.missing = st.missing || []).push({ brand: j.brand, start: j.start, end: j.end }); });
    st.pending = [];
  }
  if (st.pending.length) return false;
  const adParts = await v2nReadAll_(d, 'v2_adsAsin'), adRows = nMergeAdsAsinV2_(adParts);
  // Slices collected but nothing merged = the merge read the wrong place. Never publish that as "no ads".
  if (adParts.length && !Object.keys(adRows).length) {
    st.lastErrorAt = nowStamp_(d); st.lastError = 'ads NOT published: ' + adParts.length + ' report(s) collected but the merge came out empty';
    st.phase = 'done'; st.finishedAt = nowStamp_(d);
    return true;
  }
  // `missing`: windows Amazon would not deliver — the page shows "—" for that brand on those dates.
  // 53 weeks (keep-weeks.ts, a change on purpose): the weeks Amazon no longer gives stay from the cache already there
  const oldAsin = ((await cacheRead_(d, 'v2_adsAsin')) || {}).d || {};
  await cacheWrite_(d, V2_JOB, 'v2_adsAsin', { at: nowStamp_(d), d: keepOlderWeeks(adRows, oldAsin, weeklyKeys_(d, V2N_WEEKS), st.adsFrom), missing: st.missing || [] }); wrote.push('v2_adsAsin');
  await cacheWrite_(d, V2_JOB, 'v2_adsAsinDay', { at: nowStamp_(d), from: dayWindowFrom_(d), d: v2nMergeAdsAsinDay_(await v2nReadAll_(d, 'v2_adsAsinDay')),
    missing: st.missing || [] });
  wrote.push('v2_adsAsinDay');
  await v2nClear_(d, 'v2_adsAsin'); await v2nClear_(d, 'v2_adsAsinDay');
  st.phase = 'done'; st.finishedAt = nowStamp_(d);
  return true;
}

/* ---------------- V2Orders.gs ---------------- */

/** weeklySalesChunk_ plus orders per ASIN at [2]: { ASIN: { week: [units, revenue, orders] } }, the same per day in asinDays.
 *  An order counts once for each ASIN it holds (a CHANGE of order id for that ASIN is a new order). */
export async function weeklySalesChunkV2_(d: TimerDeps, bookIx: unknown, startRow: unknown, nRows: unknown, weeks: unknown, withDays?: unknown): Promise<J> {
  const ix = Number(bookIx) || 0;
  const t = await ordersTab(d, ix);
  if ('err' in t) return t.err;
  const sh = t.sh;
  if (!sh) return { ok: true, book: ix, lastRow: 0, read: 0, next: 0, done: true, asins: {} };

  const lastRow = sh.getLastRow();
  const start = Math.max(2, Number(startRow) || 2);
  if (lastRow < 2 || start > lastRow) {
    return { ok: true, book: ix, lastRow: lastRow, read: 0, next: 0, done: true, asins: {} };
  }
  const n = Math.min(Math.max(1, Math.min(Number(nRows) || SALES30_CHUNK, SALES30_CHUNK)), lastRow - start + 1);

  const keys = weeklyKeys_(d, weeks), first = keys[0]!;
  const want: Record<string, number> = {};
  keys.forEach(k => { want[k] = 1; });

  const wantDays = !!withDays && String(withDays) !== 'false' && String(withDays) !== '0';
  const dayFrom = wantDays ? formatDate(new Date(d.now() - ASIN_DAY_WINDOW * 86400000), ORDERS_PT, 'yyyy-MM-dd') : '';

  // An order counts once for each ASIN it holds. Its lines sit together in the sheet, so a CHANGE of
  // order id for that ASIN is a new order — the same test dailySalesChunk_ uses, kept per ASIN.
  const lastOid = await ordersSeedV2_(d, sh, start);

  const out: Record<string, Record<string, number[]>> = {}, outDays: Record<string, Record<string, number[]>> = {};
  const data = await sh.getRange(start, 1, n, 10).getValues();
  for (let i = 0; i < data.length; i++) {
    const r = data[i]!;
    const asin = String(r[4] || '').trim().toUpperCase(); if (!asin) continue;
    if (String(r[9] || '').toUpperCase() === 'MCF') continue;
    if (!chanOk_(r[8])) continue;                    // other marketplaces, other currencies
    if (String(r[7] || '').toLowerCase() === 'cancelled') continue;
    const dMs = toMs_(r[2], d.config.SCRIPT_TZ); if (!dMs) continue;
    const units = Number(r[5]) || 0, rev = Number(r[6]) || 0;
    const oid = r[0] ? String(r[0]) : '';
    const newOrd = !!oid && lastOid[asin] !== oid;
    if (newOrd) lastOid[asin] = oid;

    if (wantDays) {
      const day = formatDate(new Date(dMs), 'UTC', 'yyyy-MM-dd');
      if (day >= dayFrom) {
        const ad = outDays[asin] || (outDays[asin] = {});
        const bd = ad[day] || (ad[day] = [0, 0, 0]);
        bd[0]! += units; bd[1]! += rev;
        if (newOrd) bd[2]! += 1;
      }
    }

    const wk = weekKeyOf_(dMs);
    if (wk < first || !want[wk]) continue;          // outside the window
    const a = out[asin] || (out[asin] = {});
    const b = a[wk] || (a[wk] = [0, 0, 0]);
    b[0]! += units;
    b[1]! += rev;
    if (newOrd) b[2]! += 1;
  }

  const next = start + n;
  return {
    ok: true, book: ix, books: ORDERS_DATA_IDS.length, weeks: keys,
    lastRow: lastRow, read: n, next: next > lastRow ? 0 : next, done: next > lastRow,
    at: atPt(d),
    asins: out, asinDays: wantDays ? outDays : undefined, dayFrom: dayFrom,
  };
}

/** The order the slice before this one ended on, per ASIN, so an order whose lines straddle the 12,000-row edge is not
 *  counted twice. Looks back at most 50 rows and skips exactly the rows the scan itself skips. */
export async function ordersSeedV2_(d: TimerDeps, sh: Sheet, start: number): Promise<Record<string, string>> {
  const seed: Record<string, string> = {};
  if (start <= 2) return seed;
  const from = Math.max(2, start - 50);
  const prev = await sh.getRange(from, 1, start - from, 10).getValues();
  // A line with a blank order id neither starts nor ends an order in the scan, so it is stepped over
  // here too — otherwise a blank line sitting on the edge would hide the order it belongs to.
  let i = prev.length - 1;
  while (i >= 0 && !String(prev[i]![0] || '')) i--;
  if (i < 0) return seed;
  const oid = String(prev[i]![0]);
  for (; i >= 0; i--) {
    const id = String(prev[i]![0] || '');
    if (id && id !== oid) break;
    if (!id) continue;
    const r = prev[i]!, asin = String(r[4] || '').trim().toUpperCase(); if (!asin) continue;
    if (String(r[9] || '').toUpperCase() === 'MCF' || !chanOk_(r[8])) continue;
    if (String(r[7] || '').toLowerCase() === 'cancelled' || !toMs_(r[2], d.config.SCRIPT_TZ)) continue;
    seed[asin] = oid;
  }
  return seed;
}

/* ---------------- V2Ads.gs ---------------- */

const V2_COLUMNS = ['date', 'advertisedAsin', 'impressions', 'clicks', 'cost', 'purchases30d', 'sales30d', 'unitsSoldClicks30d'];

/** ppcCreateRange_ asking for one more column, unitsSoldClicks30d, LAST — under its own name ('ppcwu-'), so Amazon's
 *  "duplicate report" answer can never hand back a report without units. */
export async function ppcCreateRangeV2_(d: TimerDeps, brand: Brand, startDate: unknown, endDate: unknown): Promise<J> {
  const s = String(startDate || '').slice(0, 10), e = String(endDate || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) {
    return { ok: false, error: 'start and end must be yyyy-MM-dd.' };
  }
  const days = Math.round((new Date(e + 'T00:00:00Z').getTime() - new Date(s + 'T00:00:00Z').getTime()) / 86400000) + 1;
  if (days < 1) return { ok: false, error: 'end is before start.' };
  if (days > 31) return { ok: false, error: 'Range is ' + days + ' days; the Ads API allows at most 31 per report.' };
  const body = {
    name: 'ppcwu-' + brand + '-' + s + '-to-' + e,
    startDate: s, endDate: e,
    configuration: { adProduct: 'SPONSORED_PRODUCTS', groupBy: ['advertiser'], columns: V2_COLUMNS, reportTypeId: 'spAdvertisedProduct',
      timeUnit: 'DAILY', format: 'GZIP_JSON' },
  };
  return adsAsk_(d, brand, body, { brand, kind: 'ppc', start: s, end: e });
}

/** V2Nightly.gs v2nAskRetry_: the same report again under a retry name ('ppcwur-'); never throws. */
export async function v2nAskRetry_(d: TimerDeps, brand: Brand, startDate: string, endDate: string): Promise<J> {
  const body = {
    name: 'ppcwur-' + brand + '-' + startDate + '-to-' + endDate,
    startDate, endDate,
    configuration: { adProduct: 'SPONSORED_PRODUCTS', groupBy: ['advertiser'], columns: V2_COLUMNS, reportTypeId: 'spAdvertisedProduct',
      timeUnit: 'DAILY', format: 'GZIP_JSON' },
  };
  try { return await adsAsk_(d, brand, body, { brand, kind: 'ppc', start: startDate, end: endDate }); }
  catch (e) { return { ok: false, error: msgOf(e) }; }
}

/** ppcFetch_ with ad units at [5], after the five the old pages read by position: [impressions, clicks, spend, orders,
 *  adSales, adUnits]. A report without the column keeps five. */
export async function ppcFetchV2_(d: TimerDeps, brand: Brand, id: unknown, gran: unknown): Promise<J> {
  const s = await ppcStatus_(d, brand, id);
  if (!s.ok) return s;
  if (!s.ready || !s.url) return { ok: false, error: 'Report is not ready yet (' + (s.status || '?') + ').' + (s.error ? ' ' + s.error : '') };
  const resp = await urlFetch(s.url, { muteHttpExceptions: true }, d.fetch);
  if (resp.getResponseCode() >= 300) throw new Error('Report download failed (' + resp.getResponseCode() + ').');
  let text: string;
  try { text = ungzip(resp.getBlob().setContentType('application/x-gzip')).getDataAsString(); }
  catch { text = resp.getContentText(); }          // Amazon occasionally hands back plain JSON
  const rows: J = JSON.parse(text || '[]');
  if (!rows || !rows.length) return { ok: true, n: 0, weekly: false, asins: {} };

  const weekly = !!rows[0].date;
  const hasU = rows[0].unitsSoldClicks30d !== undefined;
  const zero = () => (hasU ? [0, 0, 0, 0, 0, 0] : [0, 0, 0, 0, 0]);

  const g = String(gran || '').toLowerCase();
  let byDate: Record<string, number[]> | null = null;
  if (weekly && (g === 'day' || g === 'both')) {
    byDate = {};
    for (let di = 0; di < rows.length; di++) {
      const y = rows[di], key = String(y.date || '').slice(0, 10); if (!key) continue;
      const t = byDate[key] || (byDate[key] = zero());
      t[0]! += Number(y.impressions) || 0;
      t[1]! += Number(y.clicks) || 0;
      t[2]! += Number(y.cost) || 0;
      t[3]! += Number(y.purchases30d) || 0;
      t[4]! += Number(y.sales30d) || 0;
      if (hasU) t[5]! += Number(y.unitsSoldClicks30d) || 0;
    }
    const bd = byDate;
    Object.keys(bd).forEach(k => { bd[k]![2] = Math.round(bd[k]![2]! * 100) / 100; bd[k]![4] = Math.round(bd[k]![4]! * 100) / 100; });
    if (g === 'day') return { ok: true, n: Object.keys(bd).length, gran: 'day', dates: bd };
  }

  const byAsinDay: Record<string, Record<string, number[]>> | null = (g === 'both' && weekly) ? {} : null;
  const dayFrom = byAsinDay ? dayWindowFrom_(d) : '';

  const out: J = {};
  for (let i = 0; i < rows.length; i++) {
    const x = rows[i];
    const a = String(x.advertisedAsin || '').trim().toUpperCase(); if (!a) continue;
    const impr = Number(x.impressions) || 0, clk = Number(x.clicks) || 0, cost = Number(x.cost) || 0;
    const pur = Number(x.purchases30d) || 0, sal = Number(x.sales30d) || 0;
    const au = hasU ? (Number(x.unitsSoldClicks30d) || 0) : 0;
    let b: number[];
    if (weekly) {
      const day = String(x.date).slice(0, 10);
      const ms = new Date(day + 'T12:00:00Z').getTime();
      if (isNaN(ms)) continue;
      const wk = weekKeyOf_(ms);
      const byWeek = out[a] || (out[a] = {});
      b = byWeek[wk] || (byWeek[wk] = zero());
      if (byAsinDay && day >= dayFrom) {
        const ad = byAsinDay[a] || (byAsinDay[a] = {});
        const bd = ad[day] || (ad[day] = zero());
        bd[0]! += impr; bd[1]! += clk; bd[2]! += cost; bd[3]! += pur; bd[4]! += sal;
        if (hasU) bd[5]! += au;
      }
    } else {
      b = out[a] || (out[a] = zero());
    }
    b[0]! += impr; b[1]! += clk; b[2]! += cost; b[3]! += pur; b[4]! += sal;
    if (hasU) b[5]! += au;
  }
  const round = (b: number[]) => { b[2] = Math.round(b[2]! * 100) / 100; b[4] = Math.round(b[4]! * 100) / 100; };
  Object.keys(out).forEach(a => {
    if (weekly) Object.keys(out[a]).forEach(w => { round(out[a][w]); });
    else round(out[a]);
  });
  if (byAsinDay) Object.keys(byAsinDay).forEach(a => { Object.keys(byAsinDay[a]!).forEach(dd => { round(byAsinDay[a]![dd]!); }); });
  const res: J = { ok: true, n: Object.keys(out).length, weekly, asins: out };
  if (byDate) { res.gran = 'both'; res.dates = byDate; res.asinDays = byAsinDay || {}; }
  return res;
}

/* ---------------- V2Merge.gs (over already-read slices) ---------------- */

/** Per ASIN per week [units, sales, orders…]: ADDS; every position after the first two is carried where a slice had it. */
export function nMergeWeeklyV2_(parts: J[]): J {
  const out: J = {};
  parts.forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(asin => {
      const byWeek = part.d[asin], row = into[asin] || (into[asin] = {});
      Object.keys(byWeek).forEach(wk => {
        const v = byWeek[wk], c = row[wk] || (row[wk] = [0, 0]);
        c[0] += v[0]; c[1] = Math.round((c[1] + v[1]) * 100) / 100;
        for (let p = 2; p < v.length; p++) c[p] = (c[p] || 0) + (v[p] || 0);   // orders
      });
    });
  });
  return out;
}

export function nMergeDayAsinV2_(parts: J[]): J {
  const out: J = {};
  parts.forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(asin => {
      const byDay = part.d[asin], row = into[asin] || (into[asin] = {});
      Object.keys(byDay).forEach(day => {
        const v = byDay[day], c = row[day] || (row[day] = [0, 0]);
        c[0] += v[0] || 0;
        c[1] = Math.round((c[1] + (v[1] || 0)) * 100) / 100;
        for (let p = 2; p < v.length; p++) c[p] = (c[p] || 0) + (v[p] || 0);   // orders
      });
    });
  });
  return out;
}

export function nMergeAdsAsinV2_(parts: J[]): J {
  const out: J = {};
  parts.forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(asin => {
      const byWeek = part.d[asin], row = into[asin] || (into[asin] = {});
      Object.keys(byWeek).forEach(wk => {
        const v = byWeek[wk], c = row[wk] || (row[wk] = [0, 0, 0, 0, 0]);
        c[0] += v[0] || 0; c[1] += v[1] || 0;
        c[2] = Math.round((c[2] + (v[2] || 0)) * 100) / 100;
        c[3] += v[3] || 0;
        c[4] = Math.round((c[4] + (v[4] || 0)) * 100) / 100;
        for (let p = 5; p < v.length; p++) c[p] = (c[p] || 0) + (v[p] || 0);   // ad units
      });
    });
  });
  return out;
}

/** nMergeAdsAsinDay_ over already-read slices: REPLACES per day (31-day slices never share a day). */
export function v2nMergeAdsAsinDay_(parts: J[]): J {
  const out: J = {};
  parts.forEach(part => {
    const into = out[part.brand] || (out[part.brand] = {});
    Object.keys(part.d || {}).forEach(asin => {
      const byDay = part.d[asin], row = into[asin] || (into[asin] = {});
      Object.keys(byDay).forEach(day => { row[day] = byDay[day]; });
    });
  });
  return out;
}

/* ---------------- what the editor functions did, by hand (npm run adsjobs) ---------------- */

/** v2RunNow: a fresh round on the next tick (the by-hand command then runs one). */
export async function v2Reset(d: TimerDeps): Promise<J> {
  const st = await v2nState_(d);
  await v2nSave_(d, { reset: true, day: st.day || '' });
  return v2nState_(d);
}
