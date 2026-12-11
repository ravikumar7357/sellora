/* lmTick — THE LISTING CACHE TIMER (batch 12a, Vishesh; ListingMatch.gs lmTick: every 10 minutes, every 5 while a full pass
 * runs). Amazon's own listing data for every Sellora Listing screen: lmMeta, the part tabs lmListings_<b>_<P>_<i> and
 * lmCatalog_<b>_<P>_<i>, and the daily A+ read lmAplus_<b>. It runs through the ads timers' runner, live-or-side rule and
 * by-hand command (modules/ads/timers/jobs.ts: `sellora adsjobs lm`). Amazon: reads and reports only.
 *
 * THE ORDER, AS APPS SCRIPT (lmTick_):
 *   1. a FULL pass if one is due (13:00 and 18:00 India; its reports asked LM_EARLY_MIN = 30 minutes early, the reading
 *      waits for the hour) or asked for (--reset = lmRunNow); else the one under way carries on (lmFullStep_: per brand
 *      the reports, the SKU list, Listings Items, Catalog, then the write; lmFinishFull_ once no brand is busy);
 *   2. else the daily A+ read, if due (after today's 13:00 pass) or asked for (--aplus-now = lmAplusNow);
 *   3. else a LIGHT pass, 09:00–21:00, at least 15 minutes after the last one.
 * A tick works at most LM_BUDGET_MS (4.5 minutes); the lease job:lm (7 minutes) keeps two from overlapping.
 * THE RATE: Apps Script swaps its trigger (lmTimer_): every 5 minutes while a full pass runs, else every 10, and keeps
 * the rate in LM_TIMER_MIN. Here the job is scheduled every 5 minutes and a SCHEDULED run goes only on the minutes
 * LM_TIMER_MIN gives (10: :00, :10, :20 …), so the ticks fall as Apps Script's do. A run by hand always goes.
 * SCRIPT MINUTES: lmUsageAdd_ counts them in LM_USAGE after every tick, as Apps Script does; lmDailyLimit_ (the account's
 * daily trigger time in Apps Script) is shown on the screen only — Sellora has no such limit.
 *
 * BUILT IN 5 STEPS (12a-1 … 12a-5), all in: a part not built is null in LM_PARTS — skipped, named in the run's note, and
 * the timer WAITING (it never goes live half-made). It is LIVE once lmMeta, lmAplus_SP and lmAplus_CPC are in MIRROR_SKIP.
 * A side run by hand goes only after Apps Script's latest due full pass has finished (lmAppsScriptDone). NOT PORTED: the editor tools lmSetup, lmStop, lmStatus (its lines
 * are the screen's summary), lmSku, lmCheck, lmAplus, lmAplusCheck, lmQuota_, lmUsageLog_. */
import type { Brand } from '../../../core/amazon/types.ts';
import type { Services } from '../../../core/services.ts';
import type { JobResult } from '../../../core/jobs/runner.ts';
import { askAppsScript, type AppsScriptAsk, type SideCheck } from '../../../core/jobs/side-run.ts';
import { NEEDS } from '../../../core/config/env.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { AdsTimer } from '../../ads/timers/jobs.ts';
import { nowStamp_, stateGet, todayLocal, type TimerDeps } from '../../ads/timers/deps.ts';
import { msgOf } from '../../ads/plumbing.ts';
import type { J } from '../plumbing.ts';
import { lmCatalogStep_, lmItems_ } from './lm-read.ts';
import { lmFinishFull_, lmWrite_ } from './lm-write.ts';
import { lmLight_ } from './lm-light.ts';
import { lmAplusDue_, lmAplusPlan_, lmAplusStep_ } from './lm-aplus.ts';
import { lmReports_, lmReportsIn_, lmSkuList_ } from './lm-reports.ts';
import {
  LM_BRANDS, LM_BUDGET_MS, LM_EARLY_MIN, LM_FULL_HOURS, LM_JOB, LM_KEY, LM_LABEL, LM_LIGHT_EVERY_MIN, LM_LIGHT_FROM, LM_LIGHT_TO,
  LM_TICK_FULL_MIN, LM_TICK_GAP_MIN, LM_TICK_MIN, LM_TIMER_KEY, LM_USAGE_KEY, lmAddDays_, lmAplusScr_, lmCtx, lmDropScr_, lmDropScratch_,
  lmErr_, lmHH_, lmIso_, lmIsNote_, lmNextRun_, lmNote_, lmNow_, lmSave_, lmState_, type LmCtx,
} from './lm-core.ts';

const MIN = 60_000;

/** The caches lmTick writes that the mirror copies from Apps Script: it is LIVE only when all are in MIRROR_SKIP. The part
 *  tabs follow lmMeta (the mirror copies only the tabs lmMeta names: with lmMeta in MIRROR_SKIP it copies none). */
export const LM_WRITES = ['lmMeta', 'lmAplus_SP', 'lmAplus_CPC'] as const;

/* ============================== the parts ============================== */

/** One brand's step of a full pass: (the tick, LM_STATE, the brand, its progress run.B[b], the time left). */
export type LmBrandStep = (x: LmCtx, st: J, b: Brand, xb: J, left: () => number) => Promise<void>;
export interface LmParts {
  lmReports_: LmBrandStep | null;
  lmReportsIn_: ((xb: J) => boolean) | null;
  lmSkuList_: ((x: LmCtx, st: J, b: Brand, xb: J) => Promise<void>) | null;
  lmItems_: LmBrandStep | null;
  lmCatalogStep_: LmBrandStep | null;
  lmWrite_: LmBrandStep | null;
  lmFinishFull_: ((x: LmCtx, st: J) => Promise<void>) | null;
  lmLight_: ((x: LmCtx, st: J, left: () => number) => Promise<void>) | null;
  lmAplusDue_: ((x: LmCtx, st: J, today: string, mins: number) => Promise<boolean>) | null;
  lmAplusPlan_: ((x: LmCtx, today: string) => J) | null;
  lmAplusStep_: ((x: LmCtx, st: J, left: () => number) => Promise<void>) | null;
}
/** Which commit builds each part. */
export const LM_PART_STEP: Readonly<Record<keyof LmParts, string>> = {
  lmReports_: '12a-2', lmReportsIn_: '12a-2', lmSkuList_: '12a-2', lmItems_: '12a-3', lmCatalogStep_: '12a-3', lmWrite_: '12a-4',
  lmFinishFull_: '12a-4', lmLight_: '12a-5', lmAplusDue_: '12a-5', lmAplusPlan_: '12a-5', lmAplusStep_: '12a-5',
};
export const LM_PARTS: LmParts = {
  lmReports_, lmReportsIn_, lmSkuList_, lmItems_, lmCatalogStep_, lmWrite_, lmFinishFull_, lmLight_, lmAplusDue_, lmAplusPlan_, lmAplusStep_,
};

/** A part, or null (not built yet: named in the tick's note). */
function part<K extends keyof LmParts>(x: LmCtx, k: K): LmParts[K] {
  const p = LM_PARTS[k];
  if (!p && !x.missing.includes(k)) x.missing.push(k);
  return p;
}

/** What holds the timer back besides MIRROR_SKIP: the parts not built yet. */
export function lmWaiting(): string[] {
  const miss = (Object.keys(LM_PART_STEP) as (keyof LmParts)[]).filter(k => !LM_PARTS[k]);
  return miss.length ? ['parts not built yet: ' + miss.map(k => k + ' (' + LM_PART_STEP[k] + ')').join(', ')
    + ' — turning off Apps Script\'s lmTick would stop them'] : [];
}

/* ============================== the plan ============================== */

/** A brand's progress (kept in LM_STATE, so the names are short):
 *    ph   'go' (reports and reads together) → 'write' → 'done' | 'gave' (no All Listings report: nothing touched)
 *    kl   the SKU list is in scratch K (ks: 'report', or 'cache' = the last pass's SKUs while the report is not in)
 *    kx   the report's SKUs the list did not have are added      ki  every SKU of the list so far is read
 *    kf   listings finished (kx and ki)                          i / n   listings read / in the list
 *    ca   the ASIN list (scratch A) is started                   cx  it has every ASIN of kf's listings and the report
 *    cf   catalog finished (cx and every ASIN read)              ci / cn  ASINs read / in the list
 *    bt / cbt  tries of the current Listings / Catalog call     nL / nC  scratch pieces written    wp / wc  parts written
 *  readFrom 'yyyy-MM-dd HH:mm' (script time): the listings and the catalog are read from then on; '' = at once. */
export function lmPlanFull_(x: LmCtx, readFrom: string): J {
  const B: J = {};
  for (const b of LM_BRANDS) {
    B[b] = { ph: 'go', rep: { L: { st: 'new', t: 0 }, F: { st: 'new', t: 0 }, S: { st: 'new', t: 0 } }, kl: 0, ks: '', kx: 0, ki: 0, kf: 0, i: 0, n: 0,
      ca: 0, cx: 0, cf: 0, ci: 0, cn: 0, nL: 0, nC: 0, wp: 0, wc: 0, bt: 0, cbt: 0, miss: 0 };
  }
  return { v: 2, kind: 'full', startedAt: lmNow_(x), startMs: x.d.now(), readFrom: readFrom || '', B, errors: [], notes: [] };
}

/* ============================== the tick ============================== */

/** The job's tick: lmTick (its lease is the runner's job:lm). lmBook_ has no twin: the database is in the timer's needs. */
export async function lmTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now(), x = lmCtx(d);
  try {
    await lmTick_(x);
    await lmTimer_(x);
  } finally {
    await lmUsageAdd_(x, t0);
  }
  const note = x.missing.length ? 'not built yet: ' + x.missing.map(k => k + ' (' + LM_PART_STEP[k as keyof LmParts] + ')').join(', ') : '';
  return { details: { wrote: x.wrote, ...(note ? { note } : {}) } };
}

/** lmTick_: the order (see the top). */
export async function lmTick_(x: LmCtx): Promise<void> {
  const d = x.d, t0 = d.now();
  const left = () => LM_BUDGET_MS - (d.now() - t0);
  const st = await lmState_(x);
  const now = new Date(t0), tz = d.tz;
  const today = formatDate(now, tz, 'yyyy-MM-dd'), hour = Number(formatDate(now, tz, 'H'));
  const mins = hour * 60 + Number(formatDate(now, tz, 'mm'));
  st.slots = st.slots || {};
  if (st.run && st.run.v !== 2) {          // a pass begun by the version before this one: begin it again with these steps
    lmNote_(x, st, 'a full pass begun by the older ListingMatch was started again with the new steps');
    st.run = null; st.reset = true;
  }
  // a slot is due LM_EARLY_MIN minutes before its hour: the reports are asked then, the reading waits for the hour
  const due = LM_FULL_HOURS.filter(h => mins >= h * 60 - LM_EARLY_MIN && !st.slots[today + '|' + h]);
  if (!st.run && (st.reset || due.length)) {
    for (const h of due) st.slots[today + '|' + h] = 1;                // one pass covers every slot that is due
    for (const k of Object.keys(st.slots)) if (k.slice(0, 10) < lmAddDays_(today, -2)) delete st.slots[k];
    const last = due.length ? due[due.length - 1]! : null;
    const readFrom = !st.reset && last != null && mins < last * 60 ? today + ' ' + lmHH_(last) + ':00' : '';
    for (const b of LM_BRANDS) await lmDropScratch_(x, b);           // nothing left from a pass that was cut short
    st.run = lmPlanFull_(x, readFrom);
    st.reset = false;
    await lmSave_(x, st);
    d.log.info({ job: d.nm.job(LM_JOB) }, 'lmTick: full pass started' + (readFrom ? ' — reports asked now, listings read from ' + readFrom.slice(11) : '') + '.');
  }
  if (st.run) {
    try { await lmFullStep_(x, st, left); }
    finally { await lmSave_(x, st); }
    return;
  }
  // A+ content: once a day, on the ticks after today's 13:00 full pass has finished (or when lmAplusNow asked)
  const apDue = part(x, 'lmAplusDue_'), apPlan = part(x, 'lmAplusPlan_');
  if (apDue && apPlan && await apDue(x, st, today, mins)) {
    for (const b of LM_BRANDS) await lmDropScr_(x, lmAplusScr_(b));  // nothing left from a read that was cut short
    st.ap = apPlan(x, today);
    st.apAsk = false;
    await lmSave_(x, st);
    d.log.info({ job: d.nm.job(LM_JOB) }, 'lmTick: A+ read started.');
  }
  if (st.ap) {
    const step = part(x, 'lmAplusStep_');
    if (step) {
      try { await step(x, st, left); }
      finally { await lmSave_(x, st); }
    }
    return;                                    // this tick was the A+ read's; the light pass has the next one
  }
  const since = (d.now() - (st.lightAt || 0)) / 60000;
  if (hour >= LM_LIGHT_FROM && hour < LM_LIGHT_TO && since >= LM_LIGHT_EVERY_MIN) {
    const light = part(x, 'lmLight_');
    if (light) {
      try { await light(x, st, left); }
      finally { await lmSave_(x, st); }
    }
  }
}

/** One tick of a full pass: every brand moves as far as the time allows. The reports are polled first; the listings and
 *  the catalog are read in the same tick, whether or not the reports are in yet. The write waits for both. */
export async function lmFullStep_(x: LmCtx, st: J, left: () => number): Promise<void> {
  const run = st.run;
  const reading = !run.readFrom || lmNow_(x) >= run.readFrom;
  try {
    for (let k = 0; k < LM_BRANDS.length && left() > 30000; k++) {
      const b = LM_BRANDS[k]!, xb = run.B[b];
      if (xb.ph !== 'go' && xb.ph !== 'write') continue;
      // setBrand_(b): here every call is handed its brand
      if (xb.ph === 'go') {
        await part(x, 'lmReports_')?.(x, st, b, xb, left);
        if (xb.ph === 'go' && !xb.kl) await part(x, 'lmSkuList_')?.(x, st, b, xb);
        if (xb.ph === 'go' && reading && xb.kl && !xb.kf) await part(x, 'lmItems_')?.(x, st, b, xb, left);
        if (xb.ph === 'go' && reading && xb.ki && !xb.cf) await part(x, 'lmCatalogStep_')?.(x, st, b, xb, left);
        if (xb.ph === 'go' && xb.kf && xb.cf && part(x, 'lmReportsIn_')?.(xb)) { xb.ph = 'write'; xb.wp = 0; xb.wc = 0; }
      }
      if (xb.ph === 'write' && left() > 30000) await part(x, 'lmWrite_')?.(x, st, b, xb, left);
    }
  } catch (e) {
    const m = msgOf(e);
    lmErr_(x, st, /429|quota|throttl|too many/i.test(m) ? 'Amazon asked us to slow down — next tick' : m.slice(0, 200));
  }
  const busy = LM_BRANDS.some(b => run.B[b].ph !== 'done' && run.B[b].ph !== 'gave');
  if (!busy) await part(x, 'lmFinishFull_')?.(x, st);
}

/* ============================== the rate and the minutes ============================== */

/** lmTimer_: every LM_TICK_FULL_MIN minutes while a full pass runs, else every LM_TICK_MIN. Apps Script swaps its trigger
 *  and remembers the rate in LM_TIMER_MIN (none = the 10 minutes lmSetup made); here LM_TIMER_MIN is what the scheduled
 *  runs follow (lmRate). */
export async function lmTimer_(x: LmCtx): Promise<void> {
  const d = x.d, st = await lmState_(x), want = st.run ? LM_TICK_FULL_MIN : LM_TICK_MIN;
  if (Number((await d.props.getProperty(d.nm.state(LM_TIMER_KEY))) || LM_TICK_MIN) === want) return;
  await d.props.setProperty(d.nm.state(LM_TIMER_KEY), String(want));
  if (st.timerErr) { delete st.timerErr; await lmSave_(x, st); }
  d.log.info({ job: d.nm.job(LM_JOB) }, 'lmTick: the timer now runs every ' + want + ' minutes.');
}

/** A SCHEDULED run (every 5 minutes) goes only on LM_TIMER_MIN's minutes: null = go, else why not. */
export async function lmRate(d: TimerDeps): Promise<string | null> {
  const every = Number((await d.props.getProperty(d.nm.state(LM_TIMER_KEY))) || LM_TICK_MIN) || LM_TICK_MIN;
  const m = Number(formatDate(new Date(d.now()), d.tz, 'mm'));
  return m % every === 0 ? null
    : 'not this minute: lmTick runs every ' + every + ' minutes now (LM_TIMER_MIN; every ' + LM_TICK_FULL_MIN + ' while a full pass runs)';
}

/** lmUsageAdd_: after every tick, today's minutes, runs, the longest run, and any long gap between two ticks (Apps Script
 *  stops a project's timers for the day once its daily trigger time is used up). LM_USAGE. */
export async function lmUsageAdd_(x: LmCtx, t0: number): Promise<void> {
  try {
    const d = x.d, now = d.now(), k = d.nm.state(LM_USAGE_KEY);
    const day = formatDate(new Date(t0), d.tz, 'yyyy-MM-dd');
    let u: J = {};
    try { u = JSON.parse((await d.props.getProperty(k)) || '{}'); } catch { u = {}; }
    if (u.day !== day) u = { day, ms: 0, runs: 0, longest: 0, gaps: [] };
    if (u.last && t0 - u.last > LM_TICK_GAP_MIN * 60000) {
      u.gaps = (u.gaps || []).concat([lmIso_(d.tz, u.last).slice(11) + '–' + lmIso_(d.tz, t0).slice(11)]).slice(-6);
    }
    u.ms += now - t0; u.runs++; u.longest = Math.max(u.longest || 0, now - t0); u.last = now;
    await d.props.setProperty(k, JSON.stringify(u));
  } catch { /* counting must never fail a tick */ }
}

/** lmDailyLimit_: Apps Script's daily trigger time for the account the timers run as (here: MAIL_FROM, the account Sellora
 *  sends as): 90 minutes (Gmail) or 6 hours (Google Workspace). For the screen only. */
export function lmDailyLimit_(mail: string): { min: number; kind: string } {
  if (/@(gmail|googlemail)\.com$/i.test(mail)) return { min: 90, kind: 'a Gmail account' };
  if (mail) return { min: 360, kind: 'a Google Workspace account' };
  return { min: 90, kind: 'account not known — the stricter Gmail limit assumed' };
}

/* ============================== the timer ============================== */

/** lmRunNow: a full pass on the next tick instead of waiting for 13:00 / 18:00. */
export async function lmReset(d: TimerDeps): Promise<J> {
  const x = lmCtx(d), st = await lmState_(x);
  st.reset = true;
  await lmSave_(x, st);
  return st;
}

/** lmAplusNow: A+ read again on the next tick no full pass is using. */
export async function lmAplusNow(d: TimerDeps): Promise<string> {
  const x = lmCtx(d), st = await lmState_(x);
  st.apAsk = true;
  await lmSave_(x, st);
  return 'A+ is read on the next tick that no full pass is using.';
}

/** The setting names lmTick needs that are not set: both brands' SP-API logins and the database (no Ads login). */
export function lmNeeds(s: Services): string[] {
  const c = s.config;
  const need = [...NEEDS['Amazon SP-API, Ridhi (SP)']!(c), ...NEEDS['Amazon SP-API, CPC']!(c), ...NEEDS['the database (cache, state, job log)']!(c)];
  const missing = need.filter(n => !c[n]).map(String);
  if (!missing.length && (!s.cacheDocs || !s.props || !s.scratch)) missing.push('SUPABASE_URL', 'SUPABASE_SERVICE_KEY');
  return missing;
}

/** What the screen and --until-done look at: LM_STATE, today's LM_USAGE, what runs next. */
async function lmReadState(d: TimerDeps): Promise<J> {
  const st = await stateGet(d, LM_KEY), today = todayLocal(d);
  let u: J = {};
  try { u = JSON.parse((await d.props.getProperty(d.nm.state(LM_USAGE_KEY))) || '{}'); } catch { u = {}; }
  if (u.day !== today) u = { day: today, ms: 0, runs: 0, longest: 0, gaps: [] };
  const now = new Date(d.now()), mins = Number(formatDate(now, d.tz, 'H')) * 60 + Number(formatDate(now, d.tz, 'mm'));
  const apDue = !!LM_PARTS.lmAplusDue_ && await LM_PARTS.lmAplusDue_(lmCtx(d), st, today, mins);
  return { st, usage: u, now: nowStamp_(d), next: lmNextRun_(st, d.now(), d.tz), limit: lmDailyLimit_(String(d.config.MAIL_FROM || '')), apDue };
}

/** When the latest full pass that is due began ('yyyy-MM-dd HH:mm'): its reports are asked LM_EARLY_MIN minutes before its
 *  hour — today 17:30 or 12:30, else yesterday 17:30. */
export function lmLatestDue_(nowMs: number, tz: string): string {
  const now = new Date(nowMs), today = formatDate(now, tz, 'yyyy-MM-dd');
  const mins = Number(formatDate(now, tz, 'H')) * 60 + Number(formatDate(now, tz, 'mm'));
  const at = (day: string, h: number) => { const m = h * 60 - LM_EARLY_MIN; return day + ' ' + lmHH_(Math.floor(m / 60)) + ':' + lmHH_(m % 60); };
  const due = LM_FULL_HOURS.filter(h => mins >= h * 60 - LM_EARLY_MIN);
  return due.length ? at(today, due[due.length - 1]!) : at(lmAddDays_(today, -1), LM_FULL_HOURS[LM_FULL_HOURS.length - 1]!);
}

/** The side-run check: Apps Script's latest due full pass has finished — its lmMeta (?cache=lmMeta, read-only) has a
 *  lastFull that started at or after that pass was due, and finished. */
export async function lmAppsScriptDone(ask: AppsScriptAsk, d: TimerDeps): Promise<SideCheck> {
  const due = lmLatestDue_(d.now(), d.tz);
  const a = await askAppsScript(ask, { cache: 'lmMeta' });
  const lf: J = (((a && a.data) || {}) as J).lastFull || {};
  if (a.ok && lf.finishedAt && String(lf.startedAt || '') >= due) {
    return { done: true, why: 'Apps Script\'s latest full pass (due ' + due + ') has finished: started ' + lf.startedAt + ', finished ' + lf.finishedAt };
  }
  return { done: false, why: 'Apps Script\'s full pass due ' + due + ' has not finished yet (its lmMeta: '
    + (a.ok ? 'last full pass started ' + (lf.startedAt || '—') + ', finished ' + (lf.finishedAt || '—') : String(a.error || 'no answer')) + ')' };
}

/** One line, from what lmStatus printed. */
export function lmSummary(v: J): string {
  const st: J = v.st || {}, run = st.run, u: J = v.usage || {}, out: string[] = [];
  if (run) {
    out.push(run.kind + ' pass started ' + run.startedAt + (run.readFrom && String(v.now) < run.readFrom ? ' (reports asked early; listings read from ' + run.readFrom.slice(11) + ')' : ''));
    for (const b of LM_BRANDS) {
      const xb = run.B && run.B[b];
      if (!xb) continue;
      out.push(LM_LABEL[b] + ' ' + xb.ph + ': listings ' + (xb.i || 0) + '/' + (xb.n || '?') + ', catalog ' + (xb.ci || 0) + '/' + (xb.cn || '?')
        + (xb.miss ? ', ' + xb.miss + ' not read (old kept)' : '') + (xb.err ? ', ' + xb.err : ''));
    }
  } else out.push('no pass running' + (st.reset ? ' (a full pass is asked for)' : ''));
  out.push('next ' + v.next);
  if (st.ap) out.push('A+ read of ' + st.ap.day + ' under way');
  else if (st.apAsk) out.push('A+ read asked for');
  const lim = v.limit || lmDailyLimit_('');
  out.push('script time today ' + Math.round((u.ms || 0) / 6000) / 10 + ' min in ' + (u.runs || 0) + ' run(s)'
    + ((u.gaps || []).length ? ', no tick ' + u.gaps.join(', ') : '') + ' (Apps Script allows ' + lim.min + ' a day: ' + lim.kind + ')');
  const last = (st.errors || []).filter((e: string) => !lmIsNote_(e)).slice(-1)[0];
  if (last) out.push('last error ' + last);
  return out.join(' · ');
}

export const LM_TIMER: AdsTimer = {
  name: LM_JOB,
  replaces: 'lmTick (ListingMatch.gs, every 10 min, every 5 during a full pass): the Listing cache lmMeta, lmListings_<b>_<P>_<i>, '
    + 'lmCatalog_<b>_<P>_<i> (full passes for 13:00 and 18:00, light passes 09:00–21:00) and the daily A+ read lmAplus_<b>',
  schedule: { everyMinutes: LM_TICK_FULL_MIN },
  leaseMs: 7 * MIN,                                          // LM_LEASE: another run within 7 minutes is skipped
  stateKey: LM_KEY,
  readState: lmReadState,
  writes: LM_WRITES,
  waiting: () => lmWaiting(),
  needs: lmNeeds,
  rate: lmRate,
  tick: lmTick,
  appsScriptDone: lmAppsScriptDone,
  // --until-done: no pass under way, asked for, or due — the A+ read too, when it is due after a full pass (a part not
  // built: one tick, its note says which)
  passDone: v => lmWaiting().length > 0 || (!v.st?.run && !v.st?.reset && !v.st?.ap && !v.st?.apAsk && !v.apDue),
  reset: lmReset,
  actions: { '--aplus-now': lmAplusNow },
  tickGapMs: v => (v.st?.run ? LM_TICK_FULL_MIN : LM_TICK_MIN) * MIN,
  summary: lmSummary,
};

