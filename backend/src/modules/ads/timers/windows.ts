/* THE 14- AND 60-DAY WINDOWS (22 Dec 2026, Vishesh) — the search terms, targets and placements behind the "14 days" and
 * "60 days" chips of Search Term Analysis, N-Gram Analysis and Placement (greyed "coming soon" until these caches exist),
 * and Keyword win's 60 days of proven terms. Read only at Amazon. New here: Apps Script never built them, so the mirror
 * never copies them and there is nothing to compare them with (no parity group).
 *
 * Six caches in the main store (they are not in ADS_TABS), each in stSettled's shape { v, at, from, to, cols, d: { SP, CPC }, err }:
 *   stD14, stD60     search-term rows, cut like stSettled, with `grams`;  tgtD14, tgtD60: target rows;  plcD14, plcD60: campaign ×
 *                    placement rows. The folds, the columns and the 7-day sales are dec's own (dec.ts).
 *   14 days = Pacific today −14 … −1, 60 days = −60 … −1: they end YESTERDAY, so the last 7 days' sales are still coming in.
 *   Why not settled days (ending 8 days ago), as stSettled: Amazon keeps about 65 days of search terms, so a settled 60 days
 *   (back to day −67) would silently miss its first days. The page says so and suggests no negative or pause from them.
 *   A report holds 31 days at most, so 60 days is asked in two parts of 30 and added up.
 *
 * A pass a day, at the first tick at or after 17:00 India time (dec's pass, Apps Script's and ours, starts at 15:00), or after
 * --reset: 12 jobs (6 caches × 2 brands), 18 reports, at most WIN_ASKS new ones a tick, and the tick ends at Amazon's first
 * "slow down" (old Sellora uses the same keys). As dec: 3 tries a job (-r2, -r3), given up after 6 hours; a brand that fails
 * keeps its last good copy (stale), its error in err. State WINDOWS_STATE, lease job:windows. No mail.
 * THE SAME PASS for other windows (30 Dec 2026): a WinSpec names the job, its state, its hour, its caches and their fold (ad-products.ts, and `periods` below).
 *
 * LAST WEEK AND THIS MONTH (29 Dec 2026, Vishesh) — the same three pages' "Last week" and "This month" chips, by a SECOND timer
 * of this file, `periods`: the same three reports, folds, tries and limits for two calendar ranges (PER_JOBS), six more caches
 * in the same shape:
 *   stLastWeek, tgtLastWeek, plcLastWeek   the last full Sunday to Saturday week before Pacific today
 *   stMonth, tgtMonth, plcMonth            this month from its 1st to yesterday (Pacific). On the 1st no day of the month is
 *                                          over: nothing is asked, and the caches keep last month's days until the 2nd — the
 *                                          page reads a cache's own `from` and shows the chip only when it is this month's.
 *   Each is one report (a week; a month to yesterday is 30 days at most): 12 reports a pass, 6 on the 1st. Both ranges hold
 *   days whose sales are still coming in (the week ended 1 to 7 days ago), so the page suggests no negative or pause from them.
 *   A timer of its own, not six more caches of `windows`: a timer is LIVE only when EVERY cache it writes is in MIRROR_SKIP
 *   (core/jobs/live.ts), so adding names to `windows` would stop the 14 and 60 days until the droplet's line was changed.
 *   A pass a day from 16:00 India time, an hour after dec's begins and an hour before windows': its 12 reports are asked for
 *   in two ticks, so the timers do not ask Amazon in the same ticks (unless Amazon slowed one of them down). The week's days
 *   are the same all week, and Amazon answers an identical request with the report it already built (425): each day's names
 *   carry the Pacific day they are asked on ("-on-12-29"), so every pass gets that day's figures.
 *   State PERIODS_STATE, lease job:periods. No mail. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { ppcStatus_ } from '../ppc.ts';
import { ORDERS_PT, msgOf, type J } from '../plumbing.ts';
import { DEC_BRANDS, DEC_BUDGET_MS, DEC_PASS_MAX_H, DEC_TRIES, decAskRep_, decErr_, decFoldPlc_, decFoldSt_, decFoldTgt_, decGaveUp_, decJobName_ } from './dec.ts';
import { cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps } from './deps.ts';
import { adsWideRows_ } from './wide.ts';

export const WIN_JOB = 'windows';
export const WIN_KEY = 'WINDOWS_STATE';
export const WIN_START_HOUR = 17;        // script time zone (India): two hours after dec's pass begins
export const WIN_ASKS = 6;               // new reports asked for in one tick
export const WIN_PART = 30;              // days in one report (Amazon allows 31)
// The six caches: which report, how many days. per: a calendar range in place of days (`periods`, below).
export type WinJobs = Record<string, { rep: 'st' | 'tgt' | 'plc' | 'ag'; days: number; per?: 'week' | 'month' }>;
export const WIN_JOBS: WinJobs = {
  stD14: { rep: 'st', days: 14 }, stD60: { rep: 'st', days: 60 },
  tgtD14: { rep: 'tgt', days: 14 }, tgtD60: { rep: 'tgt', days: 60 },
  plcD14: { rep: 'plc', days: 14 }, plcD60: { rep: 'plc', days: 60 },
};

/** One kind of pass: this file's own, or another job's (ad-products.ts). fold: the rows of a window's reports, together → { rows, names, … }.
 *  tag: the first part of its report names ('win' where none is named). byDay: those names also carry the day they are asked on. */
export interface WinSpec { job: string; key: string; hour: number; jobs: WinJobs; fold: (rep: string, rows: J[]) => J; tag?: string; byDay?: boolean }
export const WIN: WinSpec = { job: WIN_JOB, key: WIN_KEY, hour: WIN_START_HOUR, jobs: WIN_JOBS,
  fold: (rep, rows) => (rep === 'st' ? decFoldSt_(rows, true) : rep === 'plc' ? decFoldPlc_(rows) : decFoldTgt_(rows)) };

// The second timer (29 Dec 2026): last week and this month, with the same folds.
export const PER_JOB = 'periods';
export const PER_KEY = 'PERIODS_STATE';
export const PER_START_HOUR = 16;        // script time zone (India): an hour after dec's pass begins, an hour before windows'
export const PER_JOBS: WinJobs = {
  stLastWeek: { rep: 'st', days: 0, per: 'week' }, tgtLastWeek: { rep: 'tgt', days: 0, per: 'week' }, plcLastWeek: { rep: 'plc', days: 0, per: 'week' },
  stMonth: { rep: 'st', days: 0, per: 'month' }, tgtMonth: { rep: 'tgt', days: 0, per: 'month' }, plcMonth: { rep: 'plc', days: 0, per: 'month' },
};
export const PER: WinSpec = { job: PER_JOB, key: PER_KEY, hour: PER_START_HOUR, jobs: PER_JOBS, fold: WIN.fold, tag: 'per', byDay: true };
export const perTick = (d: TimerDeps) => winTick(d, PER);
export const perState_ = (d: TimerDeps) => winState_(d, PER);
export const perReset = (d: TimerDeps) => winReset(d, PER);
export const perSummary = (st: J) => winSummary(st, PER_JOBS);

const open_ = (j: J) => j.st === 'new' || j.st === 'asked';

/** One 10-minute tick. Nothing to do unless a pass is due or running. */
export async function winTick(d: TimerDeps, w: WinSpec = WIN): Promise<JobResult> {
  const t0 = d.now();
  const left = () => DEC_BUDGET_MS - (d.now() - t0);
  let st: J = await winState_(d, w);
  const today = todayLocal(d);
  if (st.reset || (st.day !== today && hourLocal(d) >= w.hour)) {
    st = winPlan_(d, st, today, w.jobs);
    if (w.byDay) st.asked = formatDate(new Date(d.now()), ORDERS_PT, 'MM-dd');
    await winSave_(d, st, w);
    d.log.info({ side: d.nm.side }, w.job + ': fresh pass, ' + st.jobs.length + ' window(s) to build.');
  }
  if (!st.day || st.phase === 'done') {
    return { rows: 0, details: { day: st.day || '', phase: st.phase || 'idle', note: w.job + ': nothing to do (' + (st.phase || 'idle') + ').' } };
  }
  const wrote: string[] = [];
  let asks = 0;
  if (st.startedMs && d.now() - st.startedMs > DEC_PASS_MAX_H * 3600000) {
    for (const j of st.jobs.filter(open_)) {
      j.t = DEC_TRIES;
      await winRetry_(d, w, st, j, 'not ready after ' + DEC_PASS_MAX_H + ' h — this brand keeps its last good copy');
    }
  }
  try {
    for (const j of st.jobs.filter(open_)) {
      if (left() <= 30000) break;
      const brand = j.b as Brand;
      try {
        if (j.st === 'new') {
          for (const p of j.parts) {
            if (p.id || asks >= WIN_ASKS) continue;
            p.id = await decAskRep_(d, st, { b: brand, rep: w.jobs[j.k]!.rep, kind: j.k, s: p.s, e: p.e, t: j.t || 0,
              name: (w.tag || 'win') + '-' + j.k + '-' + j.b + (w.byDay && st.asked ? '-on-' + st.asked : '') });
            asks++;
            await winSave_(d, st, w);
          }
          if (j.parts.every((p: J) => p.id)) { j.st = 'asked'; j.t = (j.t || 0) + 1; await winSave_(d, st, w); }
          continue;                         // Amazon needs a few minutes; collected on a later tick
        }
        let ready = true, failed = '';
        for (const p of j.parts) {
          const s = await ppcStatus_(d, brand, p.id);
          if (/FAIL|CANCEL/i.test(s.status || '')) { p.id = ''; failed = s.error || s.status; } else if (!s.ready) ready = false;
        }
        if (failed) { await winRetry_(d, w, st, j, 'Amazon could not build it: ' + failed); continue; }   // only the failed part is asked again
        if (!ready) continue;
        if (left() < 60000) break;
        const rows: J[] = [];
        for (const p of j.parts) for (const x of await adsWideRows_(d, brand, p.id)) rows.push(x);
        await winStore_(d, w, st, j, rows);
        wrote.push(j.k);
        j.st = 'done';
        st.doneN = (st.doneN || 0) + 1;
        await winSave_(d, st, w);
      } catch (e) {
        const m = msgOf(e);
        if (/429|quota|throttl|too many/i.test(m)) { decErr_(d, st, decJobName_(j) + ': Amazon asked us to slow down — next tick'); break; }
        if (j.st === 'new') j.t = (j.t || 0) + 1;
        await winRetry_(d, w, st, j, m.slice(0, 200));
      }
    }
  } finally {
    if (!st.jobs.some(open_)) {
      st.phase = 'done';
      st.endedAt = nowStamp_(d);
    }
    await winSave_(d, st, w);
  }
  return { rows: wrote.length, details: { day: st.day, phase: st.phase, left: st.jobs.filter(open_).length, wrote: [...new Set(wrote)] }, ...decGaveUp_(st) };
}

/** A window's first and last day as days before Pacific today, [far, near]; null when it has no finished day.
 *  n days: n … 1. The last full week: its Sunday … its Saturday (the page's own rule, core/page-kit.js pkRangeDays).
 *  This month: the 1st … yesterday, none on the 1st itself. */
function span_(w: WinJobs[string], today: string): [number, number] | null {
  if (w.per === 'week') { const wd = new Date(today + 'T12:00:00Z').getUTCDay(); return [wd + 7, wd + 1]; }
  if (w.per === 'month') { const dom = Number(today.slice(8, 10)); return dom > 1 ? [dom - 1, 1] : null; }
  return [w.days, 1];
}

/** Today's jobs (twelve, for this file's own; `periods`: twelve of one report each, six on the 1st of a month), each window cut into parts of at most 30 days (Pacific dates, up to yesterday); the 14 days first.
 *  A window's newest part comes first, so a renamed campaign shows its latest name. */
export function winPlan_(d: TimerDeps, old: J, todayLocalDay: string, all: WinJobs = WIN_JOBS): J {
  const today = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
  const back = (n: number) => formatDate(new Date(Date.parse(today + 'T12:00:00Z') - n * 86400000), 'UTC', 'yyyy-MM-dd');
  const jobs: J[] = [];
  const names = Object.keys(all).sort((a, z) => all[a]!.days - all[z]!.days);
  for (const k of names) {
    const sp = span_(all[k]!, today);
    if (!sp) continue;
    const [far, near] = sp;
    for (const b of DEC_BRANDS) {
      const parts: J[] = [];
      for (let to = near; to <= far; to += WIN_PART) parts.push({ s: back(Math.min(to + WIN_PART - 1, far)), e: back(to), id: '' });
      jobs.push({ b, k, s: back(far), e: back(near), st: 'new', parts });
    }
  }
  return { day: todayLocalDay, phase: 'running', jobs, doneN: 0, startedAt: nowStamp_(d), startedMs: d.now(),
    errors: (old.errors || []).slice(-3), noOpt: old.noOpt || '' };
}

/** Fold the parts' rows, together, into the window's cache, replacing this brand only. */
async function winStore_(d: TimerDeps, w: WinSpec, st: J, j: J, rows: J[]): Promise<void> {
  const pack: J = w.fold(w.jobs[j.k]!.rep, rows);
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
  await cacheWrite_(d, w.job, j.k, c);
}

/** Another try on the next tick, or (after the third) given up: the brand keeps its last copy, marked stale, with the reason. */
async function winRetry_(d: TimerDeps, w: WinSpec, st: J, j: J, msg: string): Promise<void> {
  decErr_(d, st, decJobName_(j) + ': ' + msg);
  if ((j.t || 0) < DEC_TRIES) { j.st = 'new'; return; }
  j.st = 'gave';
  j.m = msg;
  try {
    const c: J = await cacheRead_(d, j.k);
    if (c && c.d) {
      c.err = c.err || {};
      c.err[j.b] = String(msg).slice(0, 200);
      if (c.d[j.b]) c.d[j.b].stale = true;
      await cacheWrite_(d, w.job, j.k, c);
    }
  } catch { /* the state still says it */ }
}

export const winState_ = (d: TimerDeps, w: WinSpec = WIN) => stateGet(d, w.key);
const winSave_ = (d: TimerDeps, st: J, w: WinSpec): Promise<void> => stateSave(d, w.key, st);

/** --reset: a fresh pass on the next tick, whatever the hour. */
export async function winReset(d: TimerDeps, w: WinSpec = WIN): Promise<J> {
  const st = await winState_(d, w); st.reset = true; await winSave_(d, st, w);
  return winState_(d, w);
}

/** The state in one line (adsjobs status). */
export function winSummary(st: J, all: WinJobs = WIN_JOBS): string {
  const jobs: J[] = st.jobs || [], gave = jobs.filter(j => j.st === 'gave'), spans = [7, 14, 60].map(n => [n, jobs.find(j => all[j.k]?.days === n)] as const);
  const per = (p: string) => jobs.find(j => all[j.k]?.per === p), week = per('week'), month = per('month');
  return 'pass of ' + (st.day || '—') + ': ' + (st.phase || 'not started') + (st.reset ? ' (fresh pass asked for)' : '') + ' · ' + (st.doneN || 0)
    + ' window(s) in' + (jobs.length ? ' of ' + jobs.length : '')
    + spans.map(([n, j]) => (j ? ' · ' + n + ' days ' + j.s + ' – ' + j.e : '')).join('')
    + (week ? ' · last week ' + week.s + ' – ' + week.e + (month ? ' · this month ' + month.s + ' – ' + month.e : ' · this month: no finished day yet') : '')
    + (st.endedAt ? ' · ended ' + st.endedAt : '')
    + (gave.length ? ' · GAVE UP ' + gave.map(decJobName_).join(', ') : '')
    + (st.noOpt ? ' · without the optional columns (' + st.noOpt + ')' : '')
    + ((st.errors || []).length ? ' · last error ' + st.errors[st.errors.length - 1] : '');
}
