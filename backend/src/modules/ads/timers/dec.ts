/* AdsDecide.gs decStart + decTick — SEARCH TERMS, TARGETS AND PLACEMENTS SPLIT INTO SETTLED AND RECENT DAYS, read only
 * (batch 13d, 8 Dec 2026), translated line for line.
 *
 * Six caches in the Ads store, each { v, at, from, to, cols, d: { SP: pack, CPC: pack }, err }:
 *   stSettled, stRecent     search-term rows (settled: cut like srchTerm, plus `grams`, the words of the terms too small to
 *                           keep); tgtSettled, tgtRecent: target rows; plcSettled, plcRecent: campaign × placement rows.
 *   settled = Pacific today −37 … −8 (7-day sales final), recent = −7 … −1. 7-DAY sales (what the Ads console shows).
 * A brand whose report fails keeps its last good copy (stale), its error in err.
 *
 * WHEN (agreed with Vansh, 8 Dec: no scheduler change): Apps Script's decStart (daily at 15:00) switched the 10-minute
 * decTick ON and took one tick; decTick switched itself OFF once the pass was done. Here `dec` runs every 10 minutes and
 * does nothing unless a pass is due (the first tick at or after 15:00 on a new day, or --reset) or running — the same
 * work at the same times, with no timer that turns another on. One sweep a tick (4.5 minutes at most), 3 tries a report
 * (a retry under its own name, -r2, -r3), and after 6 hours what is left gives up. State DEC_STATE; its lease DEC_LEASE
 * (7 minutes) is the runner's lease `job:dec`. No mail (decTick never mailed). Amazon: reads only.
 *
 * "SLOW DOWN" (24 Dec 2026): a tick ends at Amazon's first 429, as windows.ts and budgets.ts do; what is left waits for the
 * next tick. Apps Script went on to the next report. The same reports under the same names, only later. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { adsAsk_, ppcStatus_ } from '../ppc.ts';
import { ORDERS_PT, msgOf, type J } from '../plumbing.ts';
import { cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps } from './deps.ts';
import { ST_MIN_CLICKS, adsWideRows_, wMoney_, wNum_, wStr_ } from './wide.ts';

export const DEC_JOB = 'dec';
export const DEC_KEY = 'DEC_STATE';
export const DEC_START_HOUR = 15;        // script time zone (India): after midnight Pacific all year, and after AmazonMatch's start
export const DEC_BUDGET_MS = 4.5 * 60000;
export const DEC_TRIES = 3;
export const DEC_PASS_MAX_H = 6;         // a pass still not finished after this gives up what is left
export const DEC_BRANDS: Brand[] = ['SP', 'CPC'];
export const DEC_RECENT = 7;             // the last 7 days: Amazon's 7-day window is still open on them
export const DEC_SETTLED = 30;           // settled days: from 8 to 37 days ago
// The six caches: which report, which window.
export const DEC_JOBS: Record<string, { rep: 'st' | 'tgt' | 'plc'; win: 'settled' | 'recent' }> = {
  stSettled: { rep: 'st', win: 'settled' }, stRecent: { rep: 'st', win: 'recent' },
  tgtSettled: { rep: 'tgt', win: 'settled' }, tgtRecent: { rep: 'tgt', win: 'recent' },
  plcSettled: { rep: 'plc', win: 'settled' }, plcRecent: { rep: 'plc', win: 'recent' },
};
// The three reports. `optional` columns are asked for and dropped for good if Amazon refuses them.
export const DEC_CFG: Record<string, { reportTypeId: string; groupBy: string[]; columns: string[]; optional: string[] }> = {
  st: { reportTypeId: 'spSearchTerm', groupBy: ['searchTerm'],
    columns: ['searchTerm', 'keyword', 'matchType', 'campaignId', 'campaignName', 'adGroupId', 'adGroupName',
      'impressions', 'clicks', 'cost', 'purchases7d', 'sales7d'],
    optional: ['targeting', 'keywordId', 'attributedSalesSameSku7d', 'purchasesSameSku7d'] },
  tgt: { reportTypeId: 'spTargeting', groupBy: ['targeting'],
    columns: ['keyword', 'targeting', 'matchType', 'campaignId', 'campaignName', 'adGroupId', 'adGroupName',
      'impressions', 'clicks', 'cost', 'purchases7d', 'sales7d'],
    optional: ['keywordId', 'attributedSalesSameSku7d', 'purchasesSameSku7d'] },
  // Placement is the CAMPAIGN report with campaignPlacement in groupBy (there is no placement report type).
  plc: { reportTypeId: 'spCampaigns', groupBy: ['campaign', 'campaignPlacement'],
    columns: ['campaignId', 'campaignName', 'placementClassification', 'impressions', 'clicks', 'cost', 'purchases7d', 'sales7d'],
    optional: [] },
  // Which product an ad was for (the last 7, 14 and 60 days of ad-products.ts; dec itself does not ask for it).
  ag: { reportTypeId: 'spAdvertisedProduct', groupBy: ['advertiser'],
    columns: ['advertisedAsin', 'advertisedSku', 'campaignId', 'campaignName', 'adGroupId', 'adGroupName', 'impressions', 'clicks', 'cost', 'purchases7d', 'sales7d'],
    optional: [] },
};
// Words left out of the word roll-up, and its limits.
const DEC_STOP: Record<string, number> = { a: 1, an: 1, and: 1, the: 1, for: 1, of: 1, with: 1, in: 1, on: 1, to: 1, by: 1, x: 1, set: 1, inch: 1,
  inches: 1, pack: 1, pcs: 1, piece: 1, pieces: 1, size: 1, large: 1, small: 1, big: 1, my: 1, from: 1, or: 1, at: 1, is: 1, it: 1 };
export const DEC_GRAM_MIN_TERMS = 5, DEC_GRAM_MIN_SPEND = 5, DEC_GRAM_MAX = 3000;
const DEC_STATE_MAX = 8800;              // Script Properties held 9 KB a value: errors give way first (kept)

/* ============================== the timer ============================== */

/** One 10-minute tick (decTick → decTick_). Nothing to do unless a pass is due or running. */
export async function decTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now();
  const left = () => DEC_BUDGET_MS - (d.now() - t0);
  let st: J = await decState_(d);
  const today = todayLocal(d), hour = hourLocal(d);
  if (st.reset || (st.day !== today && hour >= DEC_START_HOUR)) {
    st = decPlan_(d, st, today);
    await decSave_(d, st);
    d.log.info({ side: d.nm.side }, 'decTick: fresh pass, ' + st.jobs.length + ' report(s) to get.');
  }
  if (!st.day || st.phase === 'done') {
    return { rows: 0, details: { day: st.day || '', phase: st.phase || 'idle', note: 'dec: nothing to do (' + (st.phase || 'idle') + ').' } };
  }
  const wrote: string[] = [];
  // A pass that has run too long (a report Amazon never finishes) gives up what is left.
  if (st.startedMs && d.now() - st.startedMs > DEC_PASS_MAX_H * 3600000) {
    for (const j of st.jobs) {
      if (j.st !== 'new' && j.st !== 'asked') continue;
      j.t = DEC_TRIES;
      await decRetry_(d, st, j, 'not ready after ' + DEC_PASS_MAX_H + ' h — this brand keeps its last good copy');
    }
  }
  try {
    for (let i = 0; i < st.jobs.length && left() > 30000; i++) {
      const j = st.jobs[i];
      if (j.st === 'done' || j.st === 'gave') continue;
      const brand = j.b as Brand;
      try {
        if (j.st === 'new') {
          j.id = await decAsk_(d, st, j);
          j.st = 'asked';
          j.t = (j.t || 0) + 1;
          await decSave_(d, st);
          continue;                         // Amazon needs a few minutes; collected on a later loop or tick
        }
        const s = await ppcStatus_(d, brand, j.id);
        if (/FAIL|CANCEL/i.test(s.status || '')) { await decRetry_(d, st, j, 'Amazon could not build it: ' + (s.error || s.status)); continue; }
        if (!s.ready) continue;
        if (left() < 60000) break;
        const rows = await adsWideRows_(d, brand, j.id);
        await decStore_(d, st, j, rows);
        wrote.push(j.k);
        j.st = 'done';
        st.doneN = (st.doneN || 0) + 1;
        await decSave_(d, st);
      } catch (e) {
        const m = msgOf(e);
        if (decSlow_(m)) { decErr_(d, st, decJobName_(j) + ': Amazon asked us to slow down — next tick'); break; }
        if (j.st === 'new') j.t = (j.t || 0) + 1;
        await decRetry_(d, st, j, m.slice(0, 200));
      }
    }
  } finally {
    // Done jobs stay in the list (there are only twelve) so the status can show the whole pass.
    if (!st.jobs.some((x: J) => x.st === 'new' || x.st === 'asked')) {
      st.phase = 'done';
      st.endedAt = nowStamp_(d);
    }
    await decSave_(d, st);
  }
  return { rows: wrote.length, details: { day: st.day, phase: st.phase, left: st.jobs.filter((x: J) => x.st === 'new' || x.st === 'asked').length,
    wrote: [...new Set(wrote)] }, ...decGaveUp_(st) };
}

/** What a pass that is over gave up on, for the mail (JobResult.failedParts); windows and budgets say it the same way. */
export function decGaveUp_(st: J): { failedParts?: string[] } {
  const gave = st.phase === 'done' ? (st.jobs || []).filter((j: J) => j.st === 'gave') : [];
  return gave.length ? { failedParts: gave.map((j: J) => decJobName_(j) + ': ' + (j.m || '?')) } : {};
}

/** Did Amazon say "slow down"? A report's id is left out first: it may hold the digits 429 by chance, and one report that keeps
 *  failing for another reason must not hold the others up. */
export const decSlow_ = (m: string): boolean => /429|quota|throttl|too many/i.test(m.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, ''));

/** Today's twelve reports: six caches × two brands, with today's two windows (Pacific dates). */
export function decPlan_(d: TimerDeps, old: J, todayLocalDay: string): J {
  const today = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
  const add = (iso: string, n: number) => formatDate(new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000), 'UTC', 'yyyy-MM-dd');
  const win: Record<string, string[]> = {
    recent: [add(today, -DEC_RECENT), add(today, -1)],
    settled: [add(today, -DEC_RECENT - DEC_SETTLED), add(today, -DEC_RECENT - 1)],
  };
  const jobs: J[] = [];
  DEC_BRANDS.forEach(b => {
    Object.keys(DEC_JOBS).forEach(name => {
      const w = win[DEC_JOBS[name]!.win]!;
      jobs.push({ b, k: name, s: w[0], e: w[1], st: 'new' });
    });
  });
  return { day: todayLocalDay, phase: 'running', jobs, windows: win, doneN: 0, startedAt: nowStamp_(d), startedMs: d.now(),
    errors: (old.errors || []).slice(-3), noOpt: old.noOpt || '' };
}

/** Ask for one report. The optional columns go with it until Amazon refuses one; then never again. */
export async function decAsk_(d: TimerDeps, st: J, j: J): Promise<string> {
  return decAskRep_(d, st, { b: j.b as Brand, rep: DEC_JOBS[j.k]!.rep, kind: j.k, s: j.s, e: j.e, t: j.t || 0, name: 'dec-' + j.k + '-' + j.b });
}

/** The ask itself, for any window (dec's own two, the 14 and 60 days of windows.ts, the days of ad-products.ts): `name` starts the report's name,
 *  `t` = the tries before this one. st.noOpt remembers a refusal of the optional columns. */
export async function decAskRep_(d: TimerDeps, st: J, a: { b: Brand; rep: 'st' | 'tgt' | 'plc' | 'ag'; kind: string; s: string; e: string; t: number; name: string }): Promise<string> {
  const cfg = DEC_CFG[a.rep]!;
  const cols = cfg.columns.concat(st.noOpt ? [] : cfg.optional);
  const body = (c: string[]) => ({
    // A retry gets its own name (-r2, -r3): the same name again is a 425 duplicate of the report that failed.
    name: a.name + '-' + a.s + '-to-' + a.e + (st.noOpt ? '-b' : '') + (a.t ? '-r' + (a.t + 1) : ''),
    startDate: a.s, endDate: a.e,
    configuration: { adProduct: 'SPONSORED_PRODUCTS', groupBy: cfg.groupBy, columns: c, reportTypeId: cfg.reportTypeId,
      timeUnit: 'SUMMARY', format: 'GZIP_JSON' },
  });
  const meta = { brand: a.b, kind: a.kind, start: a.s, end: a.e };
  try {
    return (await adsAsk_(d, a.b, body(cols), meta)).reportId;
  } catch (e) {
    const m = msgOf(e);
    if (!st.noOpt && cfg.optional.length && /^Ads API 400\b/.test(m) && /column|invalid|not supported|unknown/i.test(m)) {
      st.noOpt = cfg.optional.join(', ');
      decErr_(d, st, 'Amazon refused an optional column, asking without ' + st.noOpt + ': ' + m.slice(0, 160));
      return (await adsAsk_(d, a.b, body(cfg.columns), meta)).reportId;
    }
    throw e;
  }
}

/** Fold one finished report into its cache, replacing this brand only. */
async function decStore_(d: TimerDeps, st: J, j: J, rows: J[]): Promise<void> {
  const job = DEC_JOBS[j.k]!;
  const pack: J = job.rep === 'st' ? decFoldSt_(rows, job.win === 'settled') : job.rep === 'plc' ? decFoldPlc_(rows) : decFoldTgt_(rows);
  pack.from = j.s;
  pack.to = j.e;
  const c: J = (await cacheRead_(d, j.k)) || {};
  c.v = 1;
  c.d = c.d || {};
  c.err = c.err || {};
  c.d[j.b] = pack;
  delete c.err[j.b];
  c.at = nowStamp_(d);
  c.from = j.s;
  c.to = j.e;
  c.cols = st.noOpt ? 'without ' + st.noOpt : 'all';
  await cacheWrite_(d, DEC_JOB, j.k, c);
}

/** Search terms → one row per (ad group, term). Settled: cut like srchTerm, the cut counted. Recent: anything with a click. */
export function decFoldSt_(rows: J[], settled: boolean): J {
  const out: Record<string, J> = {}, names: Record<string, string> = {};
  rows.forEach(x => {
    const term = wStr_(x.searchTerm); if (!term) return;
    const ag = wStr_(x.adGroupId), cid = wStr_(x.campaignId);
    if (ag && !names[ag]) names[ag] = wStr_(x.adGroupName);
    if (cid && !names[cid]) names[cid] = wStr_(x.campaignName);
    const k = ag + '|' + term.toLowerCase();
    const b = out[k] || (out[k] = { t: term, ag, cid, kw: wStr_(x.keyword) || wStr_(x.targeting),
      mt: wStr_(x.matchType), i: 0, c: 0, sp: 0, o: 0, s: 0 });
    if (x.keywordId != null && !b.kid) b.kid = wStr_(x.keywordId);
    b.i += wNum_(x.impressions); b.c += wNum_(x.clicks); b.sp += wNum_(x.cost);
    b.o += wNum_(x.purchases7d); b.s += wNum_(x.sales7d);
    if (x.attributedSalesSameSku7d != null) { b.os = (b.os || 0) + wNum_(x.attributedSalesSameSku7d); b.oo = (b.oo || 0) + wNum_(x.purchasesSameSku7d); }
  });
  const list: J[] = [], min = settled ? ST_MIN_CLICKS : 1, tail: J[] = [];
  let dropped = 0, dropSpend = 0;
  Object.keys(out).forEach(k => {
    const b = out[k]!;
    if (!(b.o > 0) && b.c < min) { dropped++; dropSpend += b.sp; if (b.sp > 0) tail.push(b); return; }
    b.sp = wMoney_(b.sp); b.s = wMoney_(b.s);
    if (b.os != null) b.os = wMoney_(b.os);
    list.push(b);
  });
  const pack: J = { rows: list, names, dropped, dropSpend: wMoney_(dropSpend), minClicks: min };
  if (settled) pack.grams = decGrams_(tail);
  return pack;
}

/** The words of the terms too small to keep: every word and two-word phrase, summed over the terms holding it, with the
 *  campaigns it spent in. Kept when it spans DEC_GRAM_MIN_TERMS terms and DEC_GRAM_MIN_SPEND dollars; the biggest first. */
export function decGrams_(tail: J[]): J[] {
  const g: Record<string, J> = {};
  tail.forEach(b => {
    const w = String(b.t).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ');
    const seen: Record<string, number> = {};
    for (let n = 1; n <= 2; n++) {
      for (let i = 0; i + n <= w.length; i++) {
        const parts = w.slice(i, i + n);
        if (n === 1 && (DEC_STOP[parts[0]!] || parts[0]!.length < 3 || /\d/.test(parts[0]!))) continue;
        if (parts.every(p => DEC_STOP[p] || /^\d/.test(p))) continue;
        const k = parts.join(' ');
        if (seen[k]) continue;
        seen[k] = 1;
        const x = g[k] || (g[k] = { n: 0, c: 0, sp: 0, o: 0, s: 0, cp: {} });
        x.n++; x.c += b.c; x.sp += b.sp; x.o += b.o; x.s += b.s;
        x.cp[b.cid] = (x.cp[b.cid] || 0) + b.sp;
      }
    }
  });
  const out: J[] = [];
  Object.keys(g).forEach(k => {
    const x = g[k]!;
    if (x.n < DEC_GRAM_MIN_TERMS || x.sp < DEC_GRAM_MIN_SPEND) return;
    const cps = Object.keys(x.cp).map(c => [c, wMoney_(x.cp[c])] as [string, number]).sort((a, z) => z[1] - a[1]).slice(0, 8);
    out.push([k, x.n, x.c, wMoney_(x.sp), x.o, wMoney_(x.s), cps]);
  });
  out.sort((a, z) => z[3] - a[3]);
  return out.slice(0, DEC_GRAM_MAX);
}

/** Targets → one row per (ad group, target, match type), kept even at zero clicks (as the targeting cache). */
export function decFoldTgt_(rows: J[]): J {
  const out: Record<string, J> = {}, names: Record<string, string> = {};
  rows.forEach(x => {
    const t = wStr_(x.keyword) || wStr_(x.targeting); if (!t) return;
    const ag = wStr_(x.adGroupId), cid = wStr_(x.campaignId);
    if (ag && !names[ag]) names[ag] = wStr_(x.adGroupName);
    if (cid && !names[cid]) names[cid] = wStr_(x.campaignName);
    const k = ag + '|' + t.toLowerCase() + '|' + wStr_(x.matchType).toLowerCase();
    const b = out[k] || (out[k] = { t, ag, cid, mt: wStr_(x.matchType), i: 0, c: 0, sp: 0, o: 0, s: 0 });
    if (x.keywordId != null && !b.kid) b.kid = wStr_(x.keywordId);
    b.i += wNum_(x.impressions); b.c += wNum_(x.clicks); b.sp += wNum_(x.cost);
    b.o += wNum_(x.purchases7d); b.s += wNum_(x.sales7d);
    if (x.attributedSalesSameSku7d != null) { b.os = (b.os || 0) + wNum_(x.attributedSalesSameSku7d); b.oo = (b.oo || 0) + wNum_(x.purchasesSameSku7d); }
  });
  const list: J[] = [];
  Object.keys(out).forEach(k => { const b = out[k]!; b.sp = wMoney_(b.sp); b.s = wMoney_(b.s); list.push(b); });
  return { rows: list, names };
}

/** Placements → one row per (campaign, placement). Amazon's own placement names are kept; Sellora maps them. */
export function decFoldPlc_(rows: J[]): J {
  const out: Record<string, J> = {}, names: Record<string, string> = {};
  rows.forEach(x => {
    const cid = wStr_(x.campaignId), p = wStr_(x.placementClassification) || 'Unknown';
    if (!cid) return;
    if (!names[cid]) names[cid] = wStr_(x.campaignName);
    const k = cid + '|' + p;
    const b = out[k] || (out[k] = { cid, cn: wStr_(x.campaignName), p, i: 0, c: 0, sp: 0, o: 0, s: 0 });
    b.i += wNum_(x.impressions); b.c += wNum_(x.clicks); b.sp += wNum_(x.cost);
    b.o += wNum_(x.purchases7d); b.s += wNum_(x.sales7d);
  });
  const list: J[] = [];
  Object.keys(out).forEach(k => { const b = out[k]!; b.sp = wMoney_(b.sp); b.s = wMoney_(b.s); list.push(b); });
  return { rows: list, names };
}

/* ============================== state ============================== */

async function decRetry_(d: TimerDeps, st: J, j: J, msg: string): Promise<void> {
  decErr_(d, st, decJobName_(j) + ': ' + msg);
  if ((j.t || 0) >= DEC_TRIES) {
    j.st = 'gave';
    j.m = msg;
    // The brand keeps yesterday's copy; the cache says why today's is missing.
    try {
      const c: J = await cacheRead_(d, j.k);
      if (c && c.d) {
        c.err = c.err || {};
        c.err[j.b] = String(msg).slice(0, 200);
        if (c.d[j.b]) c.d[j.b].stale = true;
        await cacheWrite_(d, DEC_JOB, j.k, c);
      }
    } catch { /* the state still says it */ }
  } else {
    j.st = 'new';
    j.id = '';
  }
}
export const decState_ = (d: TimerDeps) => stateGet(d, DEC_KEY);
export async function decSave_(d: TimerDeps, st: J): Promise<void> {
  let s = JSON.stringify(st);
  while (s.length > DEC_STATE_MAX && st.errors && st.errors.length) { st.errors.shift(); s = JSON.stringify(st); }
  await stateSave(d, DEC_KEY, st);
}
export function decErr_(d: TimerDeps, st: J, msg: string): void {
  st.errors = st.errors || [];
  st.errors.push('[' + nowStamp_(d) + '] ' + String(msg).slice(0, 180));
  if (st.errors.length > 8) st.errors = st.errors.slice(-8);
}
export const decJobName_ = (j: J) => j.b + ' ' + j.k + ' ' + j.s + '…' + j.e + (j.t ? ' (try ' + j.t + ')' : '');

/* ---------------- what the editor functions did, by hand (npm run adsjobs) ---------------- */

/** decRunNow: a fresh pass on the next tick (the by-hand command then runs one). Keeps the rest of the state. */
export async function decReset(d: TimerDeps): Promise<J> {
  const st = await decState_(d); st.reset = true; await decSave_(d, st);
  return decState_(d);
}

/** decStatus, in one line. */
export function decSummary(st: J): string {
  const jobs: J[] = st.jobs || [];
  const gave = jobs.filter(j => j.st === 'gave');
  return 'pass of ' + (st.day || '—') + ': ' + (st.phase || 'not started') + (st.reset ? ' (fresh pass asked for)' : '') + ' · ' + (st.doneN || 0) + ' report(s) in'
    + (jobs.length ? ' of ' + jobs.length : '')
    + (st.windows ? ' · settled ' + st.windows.settled.join(' – ') + ' · recent ' + st.windows.recent.join(' – ') : '')
    + (st.endedAt ? ' · ended ' + st.endedAt : '')
    + (gave.length ? ' · GAVE UP ' + gave.map(decJobName_).join(', ') : '')
    + (st.noOpt ? ' · without the optional columns (' + st.noOpt + ')' : '')
    + ((st.errors || []).length ? ' · last error ' + st.errors[st.errors.length - 1] : '');
}
