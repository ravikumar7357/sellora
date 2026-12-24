/* EVERY CAMPAIGN'S BUDGET AND SPEND, SAVED EVERY NIGHT (23 Dec 2026, Vishesh: the Advertising plan's PR 8) — what the Budgets
 * page and the Overview's Out of budget card read to say how many days a campaign ran at 90% or more of its daily budget.
 * Read only at Amazon. New here: Apps Script never built it, so the mirror never copies it and there is no parity group.
 *
 * WHY IT MUST RUN EVERY NIGHT: Amazon tells a campaign's budget as it is NOW, never what it was last week. So the budget is
 * written down once a night, for the newest finished day, and never changed afterwards. A night that was missed stays unknown
 * (null): the page counts only the days whose budget was saved. The spend can always be read again, and is.
 *
 * One cache in the main store (it is not in ADS_TABS): adBudgets = { v, at, err, d: { SP: pack, CPC: pack } }, pack =
 *   { at, from, to, days: ['2026-12-01', …], cp: { campaignId: [name, state, budget now, [spend per day], [budget per day | null]] } }
 *   the two lists follow `days`, dollars; share used = spend ÷ budget of the same place, so it is not stored a third time.
 *   At most BUD_KEEP days are kept. Sponsored Products only.
 *
 * A pass a day, at the first tick at or after 18:00 India time (after dec's 15:00 and windows' 17:00; yesterday is over in the
 * US since 13:30), or after --reset: ONE report a brand, spCampaigns by campaign and day. The first pass reads BUD_FILL days (the
 * most one report holds), later ones the last BUD_REFRESH again, since Amazon takes back invalid clicks for some days and an ad's
 * orders come in for 7.
 * The same report also fills adCampDays (camp-days.ts): clicks, orders and ad sales a day, for PPC History's results. The first
 * evening asks for two older reports a brand for it, once.
 * As dec and windows: 3 tries (-r2, -r3), given up after 6 hours, the tick ends at Amazon's first "slow down"; a brand that fails
 * keeps its last good copy (stale), its error in err. State BUDGETS_STATE, lease job:budgets. No mail. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import { formatDate } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { adsAsk_, ppcStatus_ } from '../ppc.ts';
import { ORDERS_PT, msgOf, type J } from '../plumbing.ts';
import { CD_CACHE, cdFold_, cdOlder_ } from './camp-days.ts';
import { DEC_BRANDS, DEC_BUDGET_MS, DEC_PASS_MAX_H, DEC_TRIES, decErr_, decGaveUp_, decJobName_ } from './dec.ts';
import { cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps } from './deps.ts';
import { adsWideRows_ } from './wide.ts';

export const BUD_JOB = 'budgets';
export const BUD_KEY = 'BUDGETS_STATE';
export const BUD_CACHE = 'adBudgets';
export const BUD_START_HOUR = 18;        // script time zone (India): an hour after windows' pass begins
export const BUD_FILL = 31;              // days in the first report (Amazon allows 31 in one)
export const BUD_REFRESH = 9;            // days read again every night: a day's orders keep coming for 7, then a night to settle
export const BUD_KEEP = 62;              // days kept: this month and the one before it
export const BUD_COLUMNS = ['date', 'campaignId', 'campaignName', 'campaignStatus', 'campaignBudgetAmount', 'cost', 'clicks', 'purchases7d', 'sales7d'];

const open_ = (j: J) => j.st === 'new' || j.st === 'asked';
const back_ = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') - n * 86400000).toISOString().slice(0, 10);
const cents_ = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100;

/** One 10-minute tick. Nothing to do unless a pass is due or running. */
export async function budTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now();
  const left = () => DEC_BUDGET_MS - (d.now() - t0);
  let st: J = await budState_(d);
  const today = todayLocal(d);
  if (st.reset || (st.day !== today && hourLocal(d) >= BUD_START_HOUR)) {
    st = await budPlan_(d, st, today);
    await budSave_(d, st);
    d.log.info({ side: d.nm.side }, 'budTick: fresh pass, ' + st.jobs.length + ' report(s) to get.');
  }
  if (!st.day || st.phase === 'done') {
    return { rows: 0, details: { day: st.day || '', phase: st.phase || 'idle', note: 'budgets: nothing to do (' + (st.phase || 'idle') + ').' } };
  }
  const wrote: string[] = [];
  if (st.startedMs && d.now() - st.startedMs > DEC_PASS_MAX_H * 3600000) {
    for (const j of st.jobs.filter(open_)) {
      j.t = DEC_TRIES;
      await budRetry_(d, st, j, 'not ready after ' + DEC_PASS_MAX_H + ' h — this brand keeps its last good copy');
    }
  }
  try {
    for (const j of st.jobs.filter(open_)) {
      if (left() <= 60000) break;
      const brand = j.b as Brand;
      try {
        if (j.st === 'new') {
          j.id = await budAsk_(d, brand, j);
          j.st = 'asked';
          j.t = (j.t || 0) + 1;
          await budSave_(d, st);
          continue;                         // Amazon needs a few minutes; collected on a later tick
        }
        const s = await ppcStatus_(d, brand, j.id);
        if (/FAIL|CANCEL/i.test(s.status || '')) { await budRetry_(d, st, j, 'Amazon could not build it: ' + (s.error || s.status)); continue; }
        if (!s.ready) continue;
        const why = await budStore_(d, j, await adsWideRows_(d, brand, j.id));
        if (why) { await budRetry_(d, st, j, why); continue; }
        wrote.push(j.b);
        j.st = 'done';
        await budSave_(d, st);
      } catch (e) {
        const m = msgOf(e);
        if (/429|quota|throttl|too many/i.test(m)) { decErr_(d, st, decJobName_(j) + ': Amazon asked us to slow down — next tick'); break; }
        if (j.st === 'new') j.t = (j.t || 0) + 1;
        await budRetry_(d, st, j, m.slice(0, 200));
      }
    }
  } finally {
    if (!st.jobs.some(open_)) {
      st.phase = 'done';
      st.endedAt = nowStamp_(d);
    }
    await budSave_(d, st);
  }
  return { rows: wrote.length, details: { day: st.day, phase: st.phase, left: st.jobs.filter(open_).length, wrote }, ...decGaveUp_(st) };
}

/** Today's jobs, one a brand: up to yesterday (Pacific), from the last 9 days, or further back over nights that were missed. Then the
 *  older reports adCampDays still needs (the first evening alone), after both brands' own. */
export async function budPlan_(d: TimerDeps, old: J, todayLocalDay: string): Promise<J> {
  const end = back_(formatDate(new Date(d.now()), ORDERS_PT, 'yyyy-MM-dd'), 1);
  const c: J = (await cacheRead_(d, BUD_CACHE)) || {}, cd: J = (await cacheRead_(d, CD_CACHE)) || {};
  const jobs: J[] = DEC_BRANDS.map(b => {
    const held = [c, cd].map(x => ((x.d || {})[b] || {}).to as string | undefined);
    const have = held.every(Boolean) ? (held as string[]).sort()[0]! : '';               // one of the two not there yet: the full report
    const from = have ? [back_(end, BUD_REFRESH - 1), back_(have, -1)].sort()[0]! : '';
    const first = back_(end, BUD_FILL - 1);
    return { b, k: BUD_CACHE, s: from && from > first ? from : first, e: end, st: 'new', id: '' };
  });
  for (const b of DEC_BRANDS) {
    for (const w of cdOlder_((cd.d || {})[b], back_(end, BUD_FILL - 1), end)) jobs.push({ b, k: CD_CACHE, s: w.s, e: w.e, st: 'new', id: '' });
  }
  return { day: todayLocalDay, phase: 'running', jobs, startedAt: nowStamp_(d), startedMs: d.now(), errors: (old.errors || []).slice(-3) };
}

/** Ask Amazon to build one brand's report. A retry gets its own name (-r2, -r3): the same name again is a 425 duplicate. */
async function budAsk_(d: TimerDeps, brand: Brand, j: J): Promise<string> {
  const body = {
    name: 'bud-' + brand + '-' + j.s + '-to-' + j.e + (j.t ? '-r' + (j.t + 1) : ''),
    startDate: j.s, endDate: j.e,
    configuration: { adProduct: 'SPONSORED_PRODUCTS', groupBy: ['campaign'], columns: BUD_COLUMNS, reportTypeId: 'spCampaigns',
      timeUnit: 'DAILY', format: 'GZIP_JSON' },
  };
  const r = await adsAsk_(d, brand, body, { brand, kind: j.k || BUD_CACHE, start: j.s, end: j.e });
  if (!r.reportId) throw new Error('Amazon accepted the request but returned no reportId.');
  return r.reportId;
}

/** One brand's pack with a report's rows laid over it: every day the report covers is replaced (spend is restated for days), the
 *  budget is written for the newest day alone, and only when that day has none yet. Pure; exported for its test. */
export function budFold_(old: J | null | undefined, rows: J[], s: string, at: string): J | null {
  const seen = rows.map(r => String(r.date || '').slice(0, 10)).filter(x => x >= s).sort();
  const to = seen[seen.length - 1];
  if (!to) return null;                                                     // nothing in it: the caller keeps the last copy
  const was: J = old && old.days && old.cp ? old : { days: [], cp: {} };
  // a day after the last one Amazon has rows for is not "no spend": it is not in yet, so it is not written
  const fresh: string[] = [];
  for (let x = s; x <= to; x = back_(x, -1)) fresh.push(x);
  const days: string[] = [...new Set([...(was.days as string[]), ...fresh])].sort().slice(-BUD_KEEP);
  const at_ = new Map(days.map((x, i) => [x, i])), oldAt = (was.days as string[]).map(x => at_.get(x));
  const cp: Record<string, [string, string, number | null, number[], (number | null)[]]> = {};
  const blank = (): [string, string, number | null, number[], (number | null)[]] => ['', '', null, days.map(() => 0), days.map(() => null)];
  for (const [cid, c] of Object.entries(was.cp as Record<string, J>)) {
    const x = blank();
    x[0] = c[0]; x[1] = c[1]; x[2] = c[2];
    oldAt.forEach((i, k) => {
      if (i === undefined) return;
      x[3][i] = days[i]! >= s && days[i]! <= to ? 0 : c[3][k] || 0;       // the report says these days anew
      x[4][i] = c[4][k] ?? null;
    });
    cp[cid] = x;
  }
  const newest: Record<string, string> = {};
  for (const r of rows) {
    const cid = String(r.campaignId ?? ''), day = String(r.date || '').slice(0, 10), i = at_.get(day);
    if (!cid || i === undefined || day < s) continue;
    const x = cp[cid] || (cp[cid] = blank());
    x[3][i] = cents_(x[3][i]! + (Number(r.cost) || 0));
    if (day >= (newest[cid] || '')) {                                       // name, state and budget: as Amazon has them now
      newest[cid] = day;
      x[0] = String(r.campaignName || x[0] || '');
      x[1] = String(r.campaignStatus || x[1] || '').toUpperCase();
      x[2] = Number(r.campaignBudgetAmount) > 0 ? cents_(r.campaignBudgetAmount) : x[2];
    }
  }
  const last = days.length - 1;
  for (const cid of Object.keys(newest)) { const x = cp[cid]!; if (x[4][last] == null) x[4][last] = x[2]; }
  // a campaign with no spend and no budget left in the days kept is let go
  for (const [cid, x] of Object.entries(cp)) if (!x[3].some(v => v > 0) && !x[4].some(v => v != null)) delete cp[cid];
  return { at, from: days[0], to, days, cp };
}

/** Lay the report over the brand's pack. '' = stored; else why it was not (an empty report where there was spend is not believed). */
async function budStore_(d: TimerDeps, j: J, rows: J[]): Promise<string> {
  const older = j.k === CD_CACHE;
  const cd: J = (await cacheRead_(d, CD_CACHE)) || {}, days = cdFold_((cd.d || {})[j.b], rows, j.s, j.e, older, nowStamp_(d));
  if (older && !days) return 'Amazon\'s report held no campaign';
  if (days) await cacheWrite_(d, BUD_JOB, CD_CACHE, { v: 1, at: nowStamp_(d), d: { ...(cd.d || {}), [j.b]: days } });
  if (older) return '';
  const c: J = (await cacheRead_(d, BUD_CACHE)) || {};
  c.v = 1;
  c.d = c.d || {};
  c.err = c.err || {};
  const pack = budFold_(c.d[j.b], rows, j.s, nowStamp_(d));
  if (!pack) return 'Amazon\'s report held no campaign';
  c.d[j.b] = pack;
  delete c.err[j.b];
  c.at = nowStamp_(d);
  await cacheWrite_(d, BUD_JOB, BUD_CACHE, c);
  return '';
}

/** Another try on the next tick, or (after the third) given up: the brand keeps its last copy, marked stale, with the reason. */
async function budRetry_(d: TimerDeps, st: J, j: J, msg: string): Promise<void> {
  decErr_(d, st, decJobName_(j) + ': ' + msg);
  j.id = '';
  if ((j.t || 0) < DEC_TRIES) { j.st = 'new'; return; }
  j.st = 'gave';
  j.m = msg;
  try {
    if (j.k === CD_CACHE) {                                                 // older days: not asked for again, and nothing else is touched
      const cd: J = await cacheRead_(d, CD_CACHE), p: J | undefined = cd && cd.d && cd.d[j.b];
      if (p && p.low > j.s) { p.low = j.s; await cacheWrite_(d, BUD_JOB, CD_CACHE, cd); }
      return;
    }
    const c: J = await cacheRead_(d, BUD_CACHE);
    if (c && c.d) {
      c.err = c.err || {};
      c.err[j.b] = String(msg).slice(0, 200);
      if (c.d[j.b]) c.d[j.b].stale = true;
      await cacheWrite_(d, BUD_JOB, BUD_CACHE, c);
    }
  } catch { /* the state still says it */ }
}

export const budState_ = (d: TimerDeps) => stateGet(d, BUD_KEY);
const budSave_ = (d: TimerDeps, st: J): Promise<void> => stateSave(d, BUD_KEY, st);

/** --reset: a fresh pass on the next tick, whatever the hour. */
export async function budReset(d: TimerDeps): Promise<J> {
  const st = await budState_(d); st.reset = true; await budSave_(d, st);
  return budState_(d);
}

/** The state in one line (adsjobs status). */
export function budSummary(st: J): string {
  const jobs: J[] = st.jobs || [], gave = jobs.filter(j => j.st === 'gave'), done = jobs.filter(j => j.st === 'done');
  return 'pass of ' + (st.day || '—') + ': ' + (st.phase || 'not started') + (st.reset ? ' (fresh pass asked for)' : '')
    + (jobs.length ? ' · ' + done.length + ' report(s) in of ' + jobs.length + ' · ' + jobs.map(j => j.b + ' ' + j.s + ' – ' + j.e).join(', ') : '')
    + (st.endedAt ? ' · ended ' + st.endedAt : '')
    + (gave.length ? ' · GAVE UP ' + gave.map(decJobName_).join(', ') : '')
    + ((st.errors || []).length ? ' · last error ' + st.errors[st.errors.length - 1] : '');
}
