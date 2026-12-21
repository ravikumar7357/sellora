/* AmazonMatch.gs matchTick — AMAZON'S OWN DAY TOTALS, so Sellora can match Seller Central and the Ads console (batch 13c,
 * 8 Dec 2026), translated line for line. Owner settled 8 Dec: ads (Vishesh); sales reads its caches too (sales-check.js,
 * sales-charts.js via tMatchEnsure).
 *
 *   matchBiz  Seller Central → Business Reports → By Date: SP-API GET_SALES_AND_TRAFFIC_REPORT, salesAndTrafficByDate (one row
 *             per day, whole account). { at, v: 1, upTo: { brand: last day }, cur: { brand: 'USD' }, d: { brand: { day:
 *             [Ordered Product Sales, Units Ordered, Total Order Items, Sessions, Page Views, the same three B2B] } } }
 *   matchAds  Ads console → Campaign manager per type per day (Ads API v3 spCampaigns, sbCampaigns, sdCampaigns, summed).
 *             { at, v: 1, d: { brand: { day: { sp: [10 numbers], sb: [9], sd: [9] } } } }
 *
 * One TICK every 10 minutes, at most 4.5 minutes of work. A PASS a day at the first tick at or after 14:00 (script time zone:
 * after midnight Pacific all year): per brand the last 62 days of Business Reports (FIRST time: 728 days, in 182-day
 * slices) and of SP, SB and SD campaign reports (first time: 95 days, in 31-day slices; Amazon's refusal message moves the
 * start to what it really keeps). A report that fails is asked again up to 3 times. A day is only ever REPLACED by a report
 * that arrived, never zeroed because one failed; history Amazon no longer keeps is never deleted.
 * Its state is MATCH_STATE (sellora.job_cursor). Its own lease MATCH_LEASE (7 minutes) is the runner's lease `job:match`; it
 * never took the nightly's script lock, and here no job shares one. Given-up reports mail through core's jobAlert_
 * ('AmazonMatch'; only when MAIL_OUT = 1). Amazon: reads only. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import { urlFetch } from '../../../core/gas/url-fetch.ts';
import { formatDate, ungzip } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { ADS_REPORT_MIME, ORDERS_PT, msgOf, type J } from '../plumbing.ts';
import { cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps } from './deps.ts';

export const MATCH_JOB = 'match';
export const MATCH_KEY = 'MATCH_STATE';
export const MATCH_START_HOUR = 14;      // script time zone (Asia/Kolkata): 14:00 IST is after midnight Pacific all year
export const MATCH_BUDGET_MS = 4.5 * 60000;
export const MATCH_BIZ_REFRESH = 62;     // days re-read every night (Amazon restates recent days)
export const MATCH_ADS_REFRESH = 62;     // conversions are restated for up to ~60 days
export const MATCH_BIZ_BACK = 728;       // Amazon: start must be no more than two years before the request
export const MATCH_BIZ_SLICE = 182;      // days per Business Reports request during the first fill
export const MATCH_ADS_BACK = 95;        // first ask; Amazon's refusal message moves the start to what it really keeps
export const MATCH_ADS_SLICE = 31;       // Ads API v3 maximum per report
export const MATCH_TRIES = 3;
export const MATCH_FRESH_DAYS = 3;       // Business Reports arrive a day or two late: an empty answer this recent is "not yet"
export const MATCH_BIZ_ASKS_PER_TICK = 3;   // SP-API createReport allows about one a minute after a burst; nightly needs some too
export const MATCH_BRANDS: Brand[] = ['SP', 'CPC'];
export const MATCH_BRAND_LABEL: Record<string, string> = { SP: 'Ridhi', CPC: 'CPC' };
export const MATCH_KINDS = ['biz', 'sp', 'sb', 'sd'];
const MATCH_STATE_MAX = 8800;            // Script Properties held 9 KB a value: errors give way first (kept)

/* THE SPLIT (21 Dec 2026, Vishesh; docs/fill-listing.md "Sales from Amazon, step by step", CLAUDE.md rules 4 and 12).
 * matchBiz is sales, matchAds is PPC: so the sales part can be built from Amazon on the test server while the PPC part is
 * still copied from old Sellora, one pass is run as two timers, each over its own kinds, with its own state and lease:
 *   matchbiz   kind biz          → matchBiz    state MATCH_BIZ_STATE   (jobs.ts MATCH_BIZ_TIMER)
 *   match      kinds sp, sb, sd  → matchAds    state MATCH_STATE       (jobs.ts MATCH_TIMER)
 * The code of a pass is the same line-for-line translation; a part only narrows which kinds it plans, runs, marks filled
 * and writes. MATCH_WHOLE (every kind, both caches) is AmazonMatch.gs as one, as it was translated (batch 13c).
 * A job of another part found in the state (Apps Script's MATCH_STATE pasted in on switch day holds biz jobs too) is
 * dropped from it, so `match` never writes matchBiz and `matchbiz` never writes matchAds.
 * NEW, NOT A TRANSLATION — the first-fill hold (holdFirstFill, the sales part only): matchbiz runs while Apps Script's own
 * matchTick still runs, on the same Amazon keys. So a pass that would be a FIRST FILL for a brand (2 years of Business
 * Reports, 4 reports of 182 days) plans the 62-day refresh instead, keeps that brand's first fill open and names it in
 * the state (`held`) and in `sellora adsjobs status`. `sellora adsjobs matchbiz --allow-first-fill` (matchAllowFill)
 * starts a fresh pass that does the whole fill, once. */
export interface MatchPart {
  /** The runner's job name (its lease job:<name>, job_runs) and the writer named on the cache rows. */
  job: string;
  /** Its stored state in sellora.job_cursor. */
  key: string;
  kinds: readonly string[];
  /** The cache each kind is written to, for the messages: matchBiz and / or matchAds. */
  caches: readonly string[];
  holdFirstFill?: boolean;
}
export const MATCH_WHOLE: MatchPart = { job: MATCH_JOB, key: MATCH_KEY, kinds: MATCH_KINDS, caches: ['matchBiz', 'matchAds'] };
export const MATCH_ADS_PART: MatchPart = { job: MATCH_JOB, key: MATCH_KEY, kinds: ['sp', 'sb', 'sd'], caches: ['matchAds'] };
export const MATCH_BIZ_JOB = 'matchbiz';
export const MATCH_BIZ_KEY = 'MATCH_BIZ_STATE';
export const MATCH_BIZ_PART: MatchPart = { job: MATCH_BIZ_JOB, key: MATCH_BIZ_KEY, kinds: ['biz'], caches: ['matchBiz'], holdFirstFill: true };

/* ============================== the timer ============================== */

/** One wake-up. Never two at once: the runner's lease (job:match, job:matchbiz) is MATCH_LEASE. `part`: which kinds this
 *  timer owns (THE SPLIT, above); not given = every kind, as AmazonMatch.gs. */
export async function matchTick(d: TimerDeps, part: MatchPart = MATCH_WHOLE): Promise<JobResult> {
  const t0 = d.now();
  const left = () => MATCH_BUDGET_MS - (d.now() - t0);
  const log = (msg: string) => d.log.info({ side: d.nm.side }, msg);
  let st: J = await ammState_(d, part);
  const today = todayLocal(d), hour = hourLocal(d);

  if (st.reset || (st.day !== today && hour >= MATCH_START_HOUR)) {
    st = await ammPlan_(d, st, today, part);
    await ammSave_(d, st, part);
    log(part.job + 'Tick: fresh pass, ' + st.jobs.length + ' report(s) to get.'
      + ((st.held || []).length ? ' First fill HELD for ' + st.held.join(', ') + ' (--allow-first-fill).' : ''));
  }
  const other = (st.jobs || []).filter((x: J) => !part.kinds.includes(x.k));
  if (other.length) {
    st.jobs = st.jobs.filter((x: J) => part.kinds.includes(x.k));
    log(part.job + ': dropped ' + other.length + ' report(s) of another timer from its state (' + [...new Set(other.map((x: J) => x.k))].join(', ') + ').');
    await ammSave_(d, st, part);
  }
  if (!st.day || st.phase === 'done') {
    return { rows: 0, details: { day: st.day || '', phase: st.phase || 'idle', note: 'match: nothing to do (' + (st.phase || 'idle') + ').' } };
  }

  let biz: J = null, ads: J = null, dirtyBiz = false, dirtyAds = false;
  const loadBiz = async () => { if (!biz) biz = (await cacheRead_(d, 'matchBiz')) || { d: {}, cur: {} }; biz.d = biz.d || {}; biz.cur = biz.cur || {}; return biz; };
  const loadAds = async () => { if (!ads) ads = (await cacheRead_(d, 'matchAds')) || { d: {} }; ads.d = ads.d || {}; return ads; };
  let bizAsks = 0;
  const got: J[] = [], wrote: string[] = [];

  try {
    for (let i = 0; i < st.jobs.length && left() > 30000; i++) {
      const j = st.jobs[i];
      if (j.st === 'done' || j.st === 'gave' || j.st === 'skip' || j.st === 'got') continue;
      const brand = j.b as Brand;
      try {
        if (j.st === 'new') {
          if (j.k === 'biz') {
            if (bizAsks >= MATCH_BIZ_ASKS_PER_TICK) continue;
            bizAsks++;
            j.id = await ammBizAsk_(d, brand, ammAdd_(j.s, -1), ammMin_(ammAdd_(j.e, 1), ammToday_(d)));
          } else {
            const a = await ammAdsAsk_(d, brand, j.k, j.s, j.e);
            if (a.skip) { j.st = 'skip'; j.m = a.skip; await ammSave_(d, st, part); continue; }
            j.s = a.s; j.id = a.id;
          }
          j.st = 'asked'; j.t = (j.t || 0) + 1;
          await ammSave_(d, st, part);
          continue;                       // Amazon needs a few minutes; collect on a later loop or tick
        }
        // asked: see whether it is ready
        if (j.k === 'biz') {
          const s = await ammBizStatus_(d, brand, j.id);
          if (s.dead) {
            if (ammRecent_(d, j.s)) { j.st = 'skip'; j.m = 'not published by Amazon yet'; await ammSave_(d, st, part); continue; }
            await ammRetry_(d, st, j, 'Amazon could not build it (' + s.status + ')', part); continue;
          }
          if (!s.ready) continue;
          if (left() < 45000) break;
          const fetched = await ammBizFetch_(d, brand, s.doc);
          const B = await loadBiz(), into = B.d[j.b] || (B.d[j.b] = {});
          let n = 0;
          Object.keys(fetched.days).forEach(day => {
            if (day < j.s || day > j.e) return;             // the padding day each side may be partial
            into[day] = fetched.days[day]; n++;
          });
          if (fetched.cur) B.cur[j.b] = fetched.cur;
          if (!n) {
            if (ammRecent_(d, j.s)) { j.st = 'skip'; j.m = 'not published by Amazon yet'; await ammSave_(d, st, part); continue; }
            await ammRetry_(d, st, j, 'report came back without the days asked for', part); continue;
          }
          dirtyBiz = true;
        } else {
          const r = await ammAdsStatus_(d, brand, j.id);
          if (r.failed) { await ammRetry_(d, st, j, 'Amazon could not build it: ' + (r.error || r.status), part); continue; }
          if (!r.ready) continue;
          if (left() < 45000) break;
          const days = await ammAdsFetch_(d, j.k, r.url);
          const A = await loadAds(), intoA = A.d[j.b] || (A.d[j.b] = {});
          // Every day the report covered is REPLACED — including days with no rows, which had no ad activity
          // and are a real zero, not a gap. Only a report that arrived can change a day.
          for (let day = j.s; day <= j.e; day = ammAdd_(day, 1)) {
            const cell = intoA[day] || (intoA[day] = {});
            cell[j.k] = days[day] || ammZero_(j.k);
          }
          dirtyAds = true;
        }
        got.push(j); j.st = 'got';      // becomes 'done' only once the cache write below has succeeded
      } catch (e) {
        const m = msgOf(e);
        if (/429|quota|throttl|too many/i.test(m)) {
          ammErr_(d, st, ammJobName_(j) + ': Amazon asked us to slow down — next tick');
          if (j.k === 'biz') bizAsks = MATCH_BIZ_ASKS_PER_TICK;
          continue;
        }
        if (j.st === 'new') j.t = (j.t || 0) + 1;      // a refused ask counts as a try too, or it would repeat forever
        await ammRetry_(d, st, j, m.slice(0, 200), part);
      }
    }
  } finally {
    // Written even if the tick dies part-way, so what was collected is never thrown away. A report counts as collected
    // only once its days are in the cache: if the write fails, the report is downloaded again next tick.
    let ok = true;
    try {
      if (dirtyBiz) { biz.at = ammNow_(d); biz.v = 1; biz.upTo = ammUpTo_(biz.d); await cacheWrite_(d, part.job, 'matchBiz', biz); wrote.push('matchBiz'); }
      if (dirtyAds) { ads.at = ammNow_(d); ads.v = 1; await cacheWrite_(d, part.job, 'matchAds', ads); wrote.push('matchAds'); }
    } catch (we) { ok = false; ammErr_(d, st, 'could not write the cache sheet: ' + msgOf(we).slice(0, 160)); }
    got.forEach(x => {
      if (ok) { x.st = 'done'; st.doneN = (st.doneN || 0) + 1; } else x.st = 'asked';
    });
    // Done jobs leave the list (the state stayed under the 9 KB property limit); the count stays.
    st.jobs = st.jobs.filter((x: J) => x.st !== 'done');
    if (!st.jobs.some((x: J) => x.st === 'new' || x.st === 'asked')) await ammFinish_(d, st, part);
    await ammSave_(d, st, part);
  }
  return { rows: wrote.length, details: { day: st.day, phase: st.phase, left: st.jobs.filter((x: J) => x.st === 'new' || x.st === 'asked').length,
    got: got.length, wrote } };
}

/** Build tonight's list of reports (the part's kinds only). A part with holdFirstFill plans the refresh where a first
 *  fill is due, unless matchAllowFill asked for the fill (old.allowFill, used once). */
export async function ammPlan_(d: TimerDeps, old: J, todayLocalDay: string, part: MatchPart = MATCH_WHOLE): Promise<J> {
  const today = ammToday_(d), yest = ammAdd_(today, -1);
  const filled = await ammFilledFromCache_(d, old.filled || {}, yest);
  const hold = !!part.holdFirstFill && !old.allowFill;
  const jobs: J[] = [], held: string[] = [];
  /** Filled, or held: plan the refresh. */
  const short = (b: string, k: string) => {
    if (filled[b + '|' + k]) return true;
    if (hold) { held.push(b + '|' + k); return true; }
    return false;
  };
  MATCH_BRANDS.forEach(b => {
    // Business Reports: up to yesterday (Pacific). Today is never published yet; the last 2-3 days arrive over the next
    // nights, because every pass re-reads the last MATCH_BIZ_REFRESH days.
    if (part.kinds.includes('biz')) {
      const refresh = short(b, 'biz');
      const bizBack = refresh ? MATCH_BIZ_REFRESH : MATCH_BIZ_BACK;
      const bizSlice = refresh ? MATCH_BIZ_REFRESH : MATCH_BIZ_SLICE;
      ammSlices_(ammAdd_(yest, -(bizBack - 1)), yest, bizSlice).forEach(r => {
        jobs.push({ k: 'biz', b, s: r[0], e: r[1], st: 'new', fill: refresh ? 0 : 1 });
      });
    }
    // Ads: up to yesterday.
    ['sp', 'sb', 'sd'].filter(k => part.kinds.includes(k)).forEach(k => {
      const refresh = short(b, k);
      const back = refresh ? MATCH_ADS_REFRESH : MATCH_ADS_BACK;
      ammSlices_(ammAdd_(yest, -(back - 1)), yest, MATCH_ADS_SLICE).forEach(r => {
        jobs.push({ k, b, s: r[0], e: r[1], st: 'new', fill: refresh ? 0 : 1 });
      });
    });
  });
  return { day: todayLocalDay, phase: 'run', startedAt: ammNow_(d), jobs, doneN: 0,
    filled, errors: [], plannedFill: jobs.some(j => j.fill), ...(held.length ? { held } : {}) };
}

/** A first fill whose days are already in the cache counts as done, even if the state lost track of it. */
export async function ammFilledFromCache_(d: TimerDeps, filled: J, yest: string): Promise<J> {
  const out: J = {}; Object.keys(filled).forEach(k => { out[k] = filled[k]; });
  let biz: J = null, ads: J = null;
  try { biz = await cacheRead_(d, 'matchBiz'); ads = await cacheRead_(d, 'matchAds'); } catch { return out; }
  MATCH_BRANDS.forEach(b => {
    const bd = Object.keys((biz && biz.d && biz.d[b]) || {}).sort();
    if (!out[b + '|biz'] && bd.length && bd[0]! <= ammAdd_(yest, -(MATCH_BIZ_BACK - 45))) out[b + '|biz'] = 1;
    const ad = (ads && ads.d && ads.d[b]) || {};
    ['sp', 'sb', 'sd'].forEach(k => {
      if (out[b + '|' + k]) return;
      const days = Object.keys(ad).filter(x => ad[x] && ad[x][k]).sort();
      if (days.length && days[0]! <= ammAdd_(yest, -50)) out[b + '|' + k] = 1;
    });
  });
  return out;
}

async function ammFinish_(d: TimerDeps, st: J, part: MatchPart = MATCH_WHOLE): Promise<void> {
  // A type is "filled" once a first-fill pass for it ends with nothing given up. Until then the next pass fills again.
  // Only the part's own kinds; a held first fill (holdFirstFill) stays open: that pass read only the refresh.
  const gaveBy: Record<string, number> = {};
  (st.jobs || []).forEach((j: J) => { if (j.st === 'gave') gaveBy[j.b + '|' + j.k] = 1; });
  (st.held || []).forEach((bk: string) => { gaveBy[bk] = 1; });
  st.filled = st.filled || {};
  MATCH_BRANDS.forEach(b => {
    part.kinds.forEach(k => { if (!gaveBy[b + '|' + k]) st.filled[b + '|' + k] = 1; });
  });
  if (st.phase !== 'done') {
    st.phase = 'done'; st.doneAt = ammNow_(d); st.reset = false;
    const gave = (st.jobs || []).filter((j: J) => j.st === 'gave');
    if (gave.length) {
      await d.alert('AmazonMatch', gave.length + ' report(s) could not be collected after ' + MATCH_TRIES + ' tries; the old figures were kept.\n'
        + gave.map((j: J) => ammJobName_(j) + ' :: ' + (j.m || '?')).join('\n'));
    }
  }
}

async function ammRetry_(d: TimerDeps, st: J, j: J, msg: string, part: MatchPart = MATCH_WHOLE): Promise<void> {
  ammErr_(d, st, ammJobName_(j) + ': ' + msg);
  if ((j.t || 0) >= MATCH_TRIES) { j.st = 'gave'; j.m = String(msg).slice(0, 160); }
  else { j.st = 'new'; j.id = ''; }
  await ammSave_(d, st, part);
}

/* ============================== Seller Central: Business Reports by date ============================== */

export async function ammBizAsk_(d: TimerDeps, brand: Brand, s: string, e: string): Promise<string> {
  const body = {
    reportType: 'GET_SALES_AND_TRAFFIC_REPORT',
    marketplaceIds: [d.sp.marketplaceId_(brand)],
    // The range is padded by a day each side by the caller and the padding is thrown away, so the result is the same
    // whether Amazon reads these times in UTC or ignores them and uses the marketplace's own days.
    dataStartTime: s + 'T00:00:00Z',
    dataEndTime: e + 'T23:59:59Z',
    reportOptions: { dateGranularity: 'DAY', asinGranularity: 'PARENT' },
  };
  const r = await d.sp.sp_<J>(brand, '/reports/2021-06-30/reports', 'post', body);
  if (!r.reportId) throw new Error('Amazon accepted the request but returned no reportId.');
  return r.reportId;
}

export async function ammBizStatus_(d: TimerDeps, brand: Brand, id: string): Promise<J> {
  const r = await d.sp.sp_<J>(brand, '/reports/2021-06-30/reports/' + encodeURIComponent(id));
  const s = r.processingStatus || '';
  return { status: s, ready: s === 'DONE', doc: r.reportDocumentId || '', dead: s === 'FATAL' || s === 'CANCELLED' };
}

/** → { cur: 'USD', days: { 'yyyy-MM-dd': [ops, units, orderItems, sessions, pageViews, opsB2B, unitsB2B, itemsB2B] } } */
export async function ammBizFetch_(d: TimerDeps, brand: Brand, docId: string): Promise<J> {
  const doc = await d.sp.sp_<J>(brand, '/reports/2021-06-30/documents/' + encodeURIComponent(docId));
  if (!doc.url) throw new Error('Report document carries no download url.');
  const resp = await urlFetch(doc.url, { muteHttpExceptions: true }, d.fetch);
  if (resp.getResponseCode() >= 300) throw new Error('Report download failed (' + resp.getResponseCode() + ').');
  const text = String(doc.compressionAlgorithm || '').toUpperCase() === 'GZIP'
    ? ungzip(resp.getBlob().setContentType('application/x-gzip')).getDataAsString()
    : resp.getContentText();
  const j: J = JSON.parse(text || '{}');
  const rows: J[] = j.salesAndTrafficByDate || [];
  const out: Record<string, number[]> = {};
  let cur = '';
  const money = (o: J) => ammR2_(Number((o || {}).amount) || 0);
  rows.forEach(x => {
    const day = String(x.date || '').slice(0, 10); if (!day) return;
    const s = x.salesByDate || {}, t = x.trafficByDate || {};
    if (!cur && s.orderedProductSales && s.orderedProductSales.currencyCode) cur = s.orderedProductSales.currencyCode;
    out[day] = [
      money(s.orderedProductSales), Number(s.unitsOrdered) || 0, Number(s.totalOrderItems) || 0,
      Number(t.sessions) || 0, Number(t.pageViews) || 0,
      money(s.orderedProductSalesB2B), Number(s.unitsOrderedB2B) || 0, Number(s.totalOrderItemsB2B) || 0,
    ];
  });
  return { cur, days: out };
}

/* ============================== Ads console: SP, SB, SD campaign reports ============================== */

export const AMM_ADS_CFG: Record<string, { adProduct: string; reportTypeId: string; columns: string[] }> = {
  sp: { adProduct: 'SPONSORED_PRODUCTS', reportTypeId: 'spCampaigns',
    columns: ['date', 'campaignId', 'impressions', 'clicks', 'cost', 'spend',
      'sales7d', 'purchases7d', 'sales14d', 'purchases14d', 'sales30d', 'purchases30d'] },
  sb: { adProduct: 'SPONSORED_BRANDS', reportTypeId: 'sbCampaigns',
    columns: ['date', 'campaignId', 'costType', 'impressions', 'clicks', 'cost',
      'sales', 'purchases', 'salesClicks', 'purchasesClicks'] },
  sd: { adProduct: 'SPONSORED_DISPLAY', reportTypeId: 'sdCampaigns',
    columns: ['date', 'campaignId', 'costType', 'impressions', 'clicks', 'cost',
      'sales', 'purchases', 'salesClicks', 'purchasesClicks'] },
};

/** Ask for one report. Moves the start forward if Amazon says it no longer keeps that far back. */
export async function ammAdsAsk_(d: TimerDeps, brand: Brand, kind: string, s: string, e: string): Promise<J> {
  const cfg = AMM_ADS_CFG[kind]!;
  for (let attempt = 0; attempt < 2; attempt++) {
    const body = {
      name: 'amm-' + kind + '-' + brand + '-' + s + '-to-' + e,
      startDate: s, endDate: e,
      configuration: {
        adProduct: cfg.adProduct, groupBy: ['campaign'], columns: cfg.columns,
        reportTypeId: cfg.reportTypeId, timeUnit: 'DAILY', format: 'GZIP_JSON',
      },
    };
    try {
      const r = await d.ads.adsCall_<J>(brand, '/reporting/reports', 'post', body, await d.ads.adsProfileId_(brand), ADS_REPORT_MIME);
      if (!r.reportId) throw new Error('Amazon accepted the request but returned no reportId.');
      return { id: r.reportId, s };
    } catch (err) {
      const m = msgOf(err);
      // The same report already asked for (a restarted pass): Amazon names the one it already has.
      const dup = m.match(/duplicate of\s*:?\s*([0-9a-fA-F-]{16,})/);
      if (dup) return { id: dup[1], s };
      // "startDate (…) must be equal to or after report type data retention start date (2026-05-16)"
      const ret = m.match(/retention start date\s*\(?\s*(\d{4}-\d{2}-\d{2})/i);
      if (ret && attempt === 0) {
        if (ret[1]! > e) return { skip: 'older than Amazon keeps (' + ret[1] + ')' };
        s = ret[1]!;
        continue;
      }
      // Refused over the dates but without naming one: fall back to 60 days, what Brands and Display are known to keep.
      const floor = ammAdd_(ammToday_(d), -59);
      if (attempt === 0 && s < floor && /retention|start ?date|date range|too (old|far)/i.test(m)) {
        if (floor > e) return { skip: 'older than Amazon keeps (about 60 days)' };
        s = floor;
        continue;
      }
      throw err;
    }
  }
  throw new Error('Amazon refused the date range twice.');
}

export async function ammAdsStatus_(d: TimerDeps, brand: Brand, id: string): Promise<J> {
  const r = await d.ads.adsCall_<J>(brand, '/reporting/reports/' + encodeURIComponent(id), 'get', null, await d.ads.adsProfileId_(brand), ADS_REPORT_MIME);
  const s = String(r.status || '');
  return { status: s, ready: s === 'COMPLETED' && !!r.url, url: r.url || '', failed: /FAIL|CANCEL/i.test(s), error: r.failureReason || '' };
}

/** → { day: [...] } summed over campaigns. Shapes are described at the top of the file. */
export async function ammAdsFetch_(d: TimerDeps, kind: string, url: string): Promise<Record<string, number[]>> {
  // A presigned S3 link, not an Ads API endpoint: fetched plain, with no auth headers.
  const resp = await urlFetch(url, { muteHttpExceptions: true }, d.fetch);
  if (resp.getResponseCode() >= 300) throw new Error('Report download failed (' + resp.getResponseCode() + ').');
  let text: string;
  try { text = ungzip(resp.getBlob().setContentType('application/x-gzip')).getDataAsString(); }
  catch { text = resp.getContentText(); }
  const rows: J[] = JSON.parse(text || '[]') || [];
  const out: Record<string, number[]> = {}, N = (v: unknown) => Number(v) || 0;
  rows.forEach(x => {
    const day = String(x.date || '').slice(0, 10); if (!day) return;
    const c = out[day] || (out[day] = ammZero_(kind));
    c[0]! += N(x.impressions); c[1]! += N(x.clicks); c[2]! += N(x.cost);
    if (kind === 'sp') {
      c[3]! += N(x.sales7d); c[4]! += N(x.purchases7d); c[5]! += N(x.sales14d); c[6]! += N(x.purchases14d);
      c[7]! += N(x.sales30d); c[8]! += N(x.purchases30d); c[9]! += N(x.spend);
    } else {
      const vcpm = /vcpm/i.test(String(x.costType || ''));
      const sAll = N(x.sales), oAll = N(x.purchases), sClk = N(x.salesClicks), oClk = N(x.purchasesClicks);
      c[3]! += vcpm ? sAll : sClk; c[4]! += vcpm ? oAll : oClk;      // the console's rule
      c[5]! += sAll; c[6]! += oAll; c[7]! += sClk; c[8]! += oClk;
    }
  });
  Object.keys(out).forEach(day => {
    out[day] = out[day]!.map((v, i) => (ammMoneyIx_(kind, i) ? ammR2_(v) : v));
  });
  return out;
}

export function ammZero_(kind: string): number[] { return kind === 'sp' ? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] : [0, 0, 0, 0, 0, 0, 0, 0, 0]; }
function ammMoneyIx_(kind: string, i: number): boolean { return kind === 'sp' ? (i === 2 || i === 3 || i === 5 || i === 7 || i === 9) : (i === 2 || i === 3 || i === 5 || i === 7); }

/* ============================== small helpers ============================== */

export const ammState_ = (d: TimerDeps, part: MatchPart = MATCH_WHOLE) => stateGet(d, part.key);
export async function ammSave_(d: TimerDeps, st: J, part: MatchPart = MATCH_WHOLE): Promise<void> {
  let s = JSON.stringify(st);
  // Script Properties held 9 KB per value. Errors are the only part that can grow, so they give way first. (Kept: the
  // state looks the same here as there, and is copied across on switch day.)
  while (s.length > MATCH_STATE_MAX && st.errors && st.errors.length) { st.errors.shift(); s = JSON.stringify(st); }
  await stateSave(d, part.key, st);
}
function ammErr_(d: TimerDeps, st: J, msg: string): void {
  st.errors = st.errors || [];
  st.errors.push('[' + ammNow_(d) + '] ' + String(msg).slice(0, 180));
  if (st.errors.length > 8) st.errors = st.errors.slice(-8);
}
const ammNow_ = (d: TimerDeps) => nowStamp_(d);
/** Today as Amazon US reckons it: the Pacific date. */
export const ammToday_ = (d: Pick<TimerDeps, 'now'>) => formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
/** Date arithmetic on plain yyyy-MM-dd strings, at UTC noon so no time zone can move the day. */
export const ammAdd_ = (iso: string, n: number) => formatDate(new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000), 'UTC', 'yyyy-MM-dd');
const ammMin_ = (a: string, b: string) => (a < b ? a : b);
/** [from, to] inclusive, cut into slices of at most `size` days, NEWEST first. Cut from the newest day back, so a short
 *  leftover piece is always the oldest one — never a lone recent day Amazon has not published yet. */
export function ammSlices_(from: string, to: string, size: number): [string, string][] {
  const out: [string, string][] = [];
  for (let e = to; e >= from; e = ammAdd_(e, -size)) {
    const s = ammAdd_(e, -(size - 1));
    out.push([s < from ? from : s, e]);
  }
  return out;
}
const ammRecent_ = (d: TimerDeps, iso: string) => iso >= ammAdd_(ammToday_(d), -MATCH_FRESH_DAYS);
const ammR2_ = (v: number) => Math.round(v * 100) / 100;
const ammKindName_ = (k: string) => ({ biz: 'Seller Central', sp: 'Sponsored Products', sb: 'Sponsored Brands', sd: 'Sponsored Display' } as Record<string, string>)[k] || k;
export const ammJobName_ = (j: J) => MATCH_BRAND_LABEL[j.b] + ' ' + ammKindName_(j.k) + ' ' + j.s + '…' + j.e + (j.t ? ' (try ' + j.t + ')' : '');
function ammUpTo_(dd: J): J {
  const out: J = {};
  Object.keys(dd || {}).forEach(b => { const k = Object.keys(dd[b] || {}).sort(); out[b] = k.length ? k[k.length - 1] : ''; });
  return out;
}

/* ---------------- what the editor functions did, by hand (npm run adsjobs) ---------------- */

/** matchRunNow: a fresh pass on the next tick (the by-hand command then runs one). Keeps the rest of the state. */
export async function matchReset(d: TimerDeps, part: MatchPart = MATCH_WHOLE): Promise<J> {
  const st = await ammState_(d, part); st.reset = true; await ammSave_(d, st, part);
  return ammState_(d, part);
}

/** `sellora adsjobs matchbiz --allow-first-fill` (new, the first-fill hold): a fresh pass on the next tick that does the
 *  first fill the hold kept open (up to 2 years of Business Reports per brand, on the same keys as Apps Script), once. */
export async function matchAllowFill(d: TimerDeps, part: MatchPart = MATCH_BIZ_PART): Promise<string> {
  const st = await ammState_(d, part);
  const fill = await matchWouldFill(d, part);
  if (!fill.length) return 'Nothing to fill: ' + part.caches.join(' / ') + ' already reaches back far enough for ' + MATCH_BRANDS.map(b => MATCH_BRAND_LABEL[b]).join(' and ') + '.';
  st.reset = true; st.allowFill = true;
  await ammSave_(d, st, part);
  return 'First fill allowed once for ' + fill.join(', ') + ': the next tick starts a fresh pass that asks Amazon for it (up to 2 years of reports, in slices).';
}

/** The first fill a pass planned NOW would make (brand|kind list); [] = only the nightly refresh. For the side-run gate:
 *  a side run must never be a 2-year first fill on the same keys as Apps Script. */
export async function matchWouldFill(d: TimerDeps, part: MatchPart = MATCH_WHOLE): Promise<string[]> {
  const st = await ammState_(d, part);
  const filled = await ammFilledFromCache_(d, st.filled || {}, ammAdd_(ammToday_(d), -1));
  return MATCH_BRANDS.flatMap(b => part.kinds.filter(k => !filled[b + '|' + k]).map(k => b + '|' + k));
}

/** matchStatus, in one line (`kinds`: the timer's own; not given = every kind). */
export function matchSummary(st: J, kinds: readonly string[] = MATCH_KINDS): string {
  const jobs: J[] = st.jobs || [];
  const waiting = jobs.filter(j => j.st === 'new' || j.st === 'asked'), gave = jobs.filter(j => j.st === 'gave');
  const filled = st.filled || {};
  return 'pass day ' + (st.day || '(none yet)') + (st.reset ? ' (fresh pass asked for)' : '') + ' · phase ' + (st.phase || 'idle')
    + (st.doneAt ? ' · finished ' + st.doneAt : '')
    + ' · to get ' + waiting.length + ' · collected ' + (st.doneN || 0)
    + (gave.length ? ' · GAVE UP on ' + gave.length + ': ' + gave.map(ammJobName_).join(', ') : '')
    + ' · first fill ' + MATCH_BRANDS.map(b => MATCH_BRAND_LABEL[b] + ' ' + kinds.map(k => k + (filled[b + '|' + k] ? ' ✓' : ' …')).join(' ')).join(' | ')
    + ((st.held || []).length ? ' · first fill HELD for ' + st.held.join(', ') + ' (only the 62-day refresh was read; --allow-first-fill to fill)' : '')
    + (st.allowFill ? ' · first fill allowed for the next pass' : '')
    + ((st.errors || []).length ? ' · last error ' + st.errors[st.errors.length - 1] : '');
}
