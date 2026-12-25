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
 * keeps its last good copy (stale), its error in err. State WINDOWS_STATE, lease job:windows. No mail. */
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
// The six caches: which report, how many days.
export const WIN_JOBS: Record<string, { rep: 'st' | 'tgt' | 'plc'; days: number }> = {
  stD14: { rep: 'st', days: 14 }, stD60: { rep: 'st', days: 60 },
  tgtD14: { rep: 'tgt', days: 14 }, tgtD60: { rep: 'tgt', days: 60 },
  plcD14: { rep: 'plc', days: 14 }, plcD60: { rep: 'plc', days: 60 },
};

const open_ = (j: J) => j.st === 'new' || j.st === 'asked';

/** One 10-minute tick. Nothing to do unless a pass is due or running. */
export async function winTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now();
  const left = () => DEC_BUDGET_MS - (d.now() - t0);
  let st: J = await winState_(d);
  const today = todayLocal(d);
  if (st.reset || (st.day !== today && hourLocal(d) >= WIN_START_HOUR)) {
    st = winPlan_(d, st, today);
    await winSave_(d, st);
    d.log.info({ side: d.nm.side }, 'winTick: fresh pass, ' + st.jobs.length + ' window(s) to build.');
  }
  if (!st.day || st.phase === 'done') {
    return { rows: 0, details: { day: st.day || '', phase: st.phase || 'idle', note: 'windows: nothing to do (' + (st.phase || 'idle') + ').' } };
  }
  const wrote: string[] = [];
  let asks = 0;
  if (st.startedMs && d.now() - st.startedMs > DEC_PASS_MAX_H * 3600000) {
    for (const j of st.jobs.filter(open_)) {
      j.t = DEC_TRIES;
      await winRetry_(d, st, j, 'not ready after ' + DEC_PASS_MAX_H + ' h — this brand keeps its last good copy');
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
            p.id = await decAskRep_(d, st, { b: brand, rep: WIN_JOBS[j.k]!.rep, kind: j.k, s: p.s, e: p.e, t: j.t || 0, name: 'win-' + j.k + '-' + j.b });
            asks++;
            await winSave_(d, st);
          }
          if (j.parts.every((p: J) => p.id)) { j.st = 'asked'; j.t = (j.t || 0) + 1; await winSave_(d, st); }
          continue;                         // Amazon needs a few minutes; collected on a later tick
        }
        let ready = true, failed = '';
        for (const p of j.parts) {
          const s = await ppcStatus_(d, brand, p.id);
          if (/FAIL|CANCEL/i.test(s.status || '')) { p.id = ''; failed = s.error || s.status; } else if (!s.ready) ready = false;
        }
        if (failed) { await winRetry_(d, st, j, 'Amazon could not build it: ' + failed); continue; }   // only the failed part is asked again
        if (!ready) continue;
        if (left() < 60000) break;
        const rows: J[] = [];
        for (const p of j.parts) for (const x of await adsWideRows_(d, brand, p.id)) rows.push(x);
        await winStore_(d, st, j, rows);
        wrote.push(j.k);
        j.st = 'done';
        st.doneN = (st.doneN || 0) + 1;
        await winSave_(d, st);
      } catch (e) {
        const m = msgOf(e);
        if (/429|quota|throttl|too many/i.test(m)) { decErr_(d, st, decJobName_(j) + ': Amazon asked us to slow down — next tick'); break; }
        if (j.st === 'new') j.t = (j.t || 0) + 1;
        await winRetry_(d, st, j, m.slice(0, 200));
      }
    }
  } finally {
    if (!st.jobs.some(open_)) {
      st.phase = 'done';
      st.endedAt = nowStamp_(d);
    }
    await winSave_(d, st);
  }
  return { rows: wrote.length, details: { day: st.day, phase: st.phase, left: st.jobs.filter(open_).length, wrote: [...new Set(wrote)] }, ...decGaveUp_(st) };
}

/** Today's twelve jobs, each window cut into parts of at most 30 days (Pacific dates, up to yesterday); the 14 days first.
 *  A window's newest part comes first, so a renamed campaign shows its latest name. */
export function winPlan_(d: TimerDeps, old: J, todayLocalDay: string): J {
  const today = formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd');
  const back = (n: number) => formatDate(new Date(Date.parse(today + 'T12:00:00Z') - n * 86400000), 'UTC', 'yyyy-MM-dd');
  const jobs: J[] = [];
  const names = Object.keys(WIN_JOBS).sort((a, z) => WIN_JOBS[a]!.days - WIN_JOBS[z]!.days);
  for (const k of names) {
    const n = WIN_JOBS[k]!.days;
    for (const b of DEC_BRANDS) {
      const parts: J[] = [];
      for (let to = 1; to <= n; to += WIN_PART) parts.push({ s: back(Math.min(to + WIN_PART - 1, n)), e: back(to), id: '' });
      jobs.push({ b, k, s: back(n), e: back(1), st: 'new', parts });
    }
  }
  return { day: todayLocalDay, phase: 'running', jobs, doneN: 0, startedAt: nowStamp_(d), startedMs: d.now(),
    errors: (old.errors || []).slice(-3), noOpt: old.noOpt || '' };
}

/** Fold the parts' rows, together, into the window's cache, replacing this brand only. */
async function winStore_(d: TimerDeps, st: J, j: J, rows: J[]): Promise<void> {
  const rep = WIN_JOBS[j.k]!.rep;
  const pack: J = rep === 'st' ? decFoldSt_(rows, true) : rep === 'plc' ? decFoldPlc_(rows) : decFoldTgt_(rows);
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
  await cacheWrite_(d, WIN_JOB, j.k, c);
}

/** Another try on the next tick, or (after the third) given up: the brand keeps its last copy, marked stale, with the reason. */
async function winRetry_(d: TimerDeps, st: J, j: J, msg: string): Promise<void> {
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
      await cacheWrite_(d, WIN_JOB, j.k, c);
    }
  } catch { /* the state still says it */ }
}

export const winState_ = (d: TimerDeps) => stateGet(d, WIN_KEY);
const winSave_ = (d: TimerDeps, st: J): Promise<void> => stateSave(d, WIN_KEY, st);

/** --reset: a fresh pass on the next tick, whatever the hour. */
export async function winReset(d: TimerDeps): Promise<J> {
  const st = await winState_(d); st.reset = true; await winSave_(d, st);
  return winState_(d);
}

/** The state in one line (adsjobs status). */
export function winSummary(st: J): string {
  const jobs: J[] = st.jobs || [], gave = jobs.filter(j => j.st === 'gave'), long = jobs.find(j => WIN_JOBS[j.k]?.days === 60), short = jobs.find(j => WIN_JOBS[j.k]?.days === 14);
  return 'pass of ' + (st.day || '—') + ': ' + (st.phase || 'not started') + (st.reset ? ' (fresh pass asked for)' : '') + ' · ' + (st.doneN || 0)
    + ' window(s) in' + (jobs.length ? ' of ' + jobs.length : '')
    + (short ? ' · 14 days ' + short.s + ' – ' + short.e : '') + (long ? ' · 60 days ' + long.s + ' – ' + long.e : '')
    + (st.endedAt ? ' · ended ' + st.endedAt : '')
    + (gave.length ? ' · GAVE UP ' + gave.map(decJobName_).join(', ') : '')
    + (st.noOpt ? ' · without the optional columns (' + st.noOpt + ')' : '')
    + ((st.errors || []).length ? ' · last error ' + st.errors[st.errors.length - 1] : '');
}
