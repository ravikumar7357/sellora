/* apmTick — THE DAILY READ OF EVERY A+ DOCUMENT'S MODULES (batch 12b, Vansh; AplusModules.gs, translated line for line).
 *
 * After the Listing cache's daily A+ read (lmAplus_<brand>: every document, its status and its ASINs — lmTick's), it reads
 * each of those documents once with Amazon's getContentDocument (includedDataSet=CONTENTS) and keeps, per document, only
 *     { n: how many modules, ty: the module types, sub: Amazon's content sub-type, ct: content type, at: when it was read }
 * in lmAplus_Mods_<brand> (cache_doc, store lm — where ?cache= reads it). Sellora's A+ Content screen counts the modules
 * against the team's standard from it.
 * READ-ONLY: only GET getContentDocument (on the read-only list, core/amazon/writes.ts). Nothing on Amazon changes.
 * NEVER INVENTED: a document that cannot be read keeps what the last read had for it; a brand with no A+ read is skipped.
 *
 * WHEN, AS APPS SCRIPT: every 15 minutes. A tick does work only from APM_HOUR (14:00, script time zone — after the 13:00
 * A+ read), only when today's A+ read of the brand is there, and only until today's module read is done. A tick works at
 * most APM_BUDGET_MS (4.5 minutes) and goes on where it stopped at the next tick (APM_STATE).
 * CALLS: one getContentDocument per A+ document per day, APM_GAP_MS (150 ms) between two; a 429 (after limgSp_'s own three
 * tries) ends the tick; a 404 removes the document; any other failure is tried at the next tick, APM_TRIES (3) times, then
 * the document is given up for today and keeps the last read's answer.
 *
 * WHERE APPS SCRIPT KEPT IT → WHERE IT IS HERE (through the timer's naming, core/jobs/live.ts):
 *   Script Property APM_STATE                    sellora.job_cursor (side run: side_APM_STATE)
 *   tab lmAplus_Mods_<b> (Sellora Listing Cache) cache_doc, store lm (side run: side_lmAplus_Mods_<b>, main store)
 *   LockService.getScriptLock()                  the runner's lease job:apm (7 minutes)
 *   what it READS — lmMeta and lmAplus_<b> —     ALWAYS the real names (the mirror's copy of Apps Script's, or lmTick's own
 *                                                once it is live): never a side_ copy, so a side run reads the modules of
 *                                                the very A+ read Apps Script's apmTick used.
 * It runs through the ads timers' runner, live-or-side rule and by-hand command (modules/ads/timers/jobs.ts):
 * `sellora adsjobs apm [--until-done] [--reset]`; --reset = apmNow (read today's modules again, whatever the hour).
 * NOT PORTED: apmInstall (the trigger: the scheduler), apmStatus (its lines are the screen's summary). */
import type { Brand } from '../../../core/amazon/types.ts';
import type { Services } from '../../../core/services.ts';
import type { JobResult } from '../../../core/jobs/runner.ts';
import { NEEDS } from '../../../core/config/env.ts';
import { askAppsScript } from '../../../core/jobs/side-run.ts';
import type { AdsTimer } from '../../ads/timers/jobs.ts';
import { cacheRead_, cacheWrite_, hourLocal, nowStamp_, stateGet, stateSave, todayLocal, type TimerDeps } from '../../ads/timers/deps.ts';
import type { J } from '../plumbing.ts';

export const APM_JOB = 'apm';
export const APM_KEY = 'APM_STATE';
export const APM_HOUR = 14;
export const APM_GAP_MS = 150;
export const APM_BUDGET_MS = 4.5 * 60000;
export const APM_TRIES = 3;
/** ListingMatch.gs LM_BRANDS. */
export const APM_BRANDS: readonly Brand[] = ['SP', 'CPC'];
export const apmTab_ = (b: string): string => 'lmAplus_Mods_' + b;
/** The caches apmTick writes that the mirror copies from Apps Script: it is LIVE only when both are in MIRROR_SKIP. */
export const APM_WRITES: readonly string[] = APM_BRANDS.map(apmTab_);

const MIN = 60_000;

export const apmState_ = (d: TimerDeps): Promise<J> => stateGet(d, APM_KEY);
export const apmSave_ = (d: TimerDeps, st: J) => stateSave(d, APM_KEY, st);
/** ListingMatch.gs lmGet_ of a tab apmTick only READS (lmMeta, lmAplus_<b>): the real name, live or side. */
const lmRead_ = (d: TimerDeps, name: string): Promise<J> => d.docs.read('lm', name) as Promise<J>;

/** The path of one document's read: getContentDocument with its contents. */
export const apmPath_ = (d: Pick<TimerDeps, 'sp'>, b: Brand, key: string): string =>
  '/aplus/2020-11-01/contentDocuments/' + encodeURIComponent(key) + '?marketplaceId=' + d.sp.marketplaceId_(b) + '&includedDataSet=CONTENTS';

/** apmTick → apmTickLocked_ (the script lock is the runner's lease job:apm). */
export async function apmTick(d: TimerDeps): Promise<JobResult> {
  const t0 = d.now(), left = () => APM_BUDGET_MS - (d.now() - t0);
  const st = await apmState_(d), today = todayLocal(d);
  const hour = hourLocal(d);
  if (st.day === today && !st.ask) return { details: { note: 'today\'s read is done' } };                       // today's read is done
  if (!st.ask && hour < APM_HOUR) return { details: { note: 'before ' + APM_HOUR + ':00: the A+ read has its time first' } };   // before the A+ read has had its time
  if (!st.run || st.run.day !== today) st.run = { day: today, B: {} };
  const meta: J = (await lmRead_(d, 'lmMeta')) || {};
  let allDone = true;
  const wrote: string[] = [];
  for (const b of APM_BRANDS) {
    const x: J = st.run.B[b] || (st.run.B[b] = { i: 0, calls: 0, fail: 0, t: 0, done: false });
    if (x.done) continue;
    const ap = meta.aplus && meta.aplus[b];
    if (!ap || !ap.tab) { x.done = true; x.skip = 'no A+ read for this brand'; continue; }
    if (!st.ask && String(ap.at || '').slice(0, 10) !== today) { allDone = false; continue; }   // today's A+ read is not there yet
    if (left() < 30000) { allDone = false; continue; }
    const aTab: J = await lmRead_(d, String(ap.tab));
    const keys: string[] = aTab && aTab.docs ? Object.keys(aTab.docs) : [];
    const old: J = (await cacheRead_(d, apmTab_(b))) || {};
    let docs: J = old.docs || {};                                            // what the last read had: kept where a read fails
    let stop = '';
    while (x.i < keys.length && left() > 20000) {
      const k = keys[x.i]!;
      const r = await d.sp.limgSp_<J>(b, apmPath_(d, b, k), 'get');
      x.calls++;
      if (r.code === 429) { stop = 'Amazon asked us to slow down — next tick'; break; }
      if (r.code === 404) { delete docs[k]; x.i++; x.t = 0; continue; }     // deleted since the A+ read
      if (r.code >= 300) {
        x.t++;
        if (x.t < APM_TRIES) { stop = 'document ' + k + ' failed (' + r.code + ') — trying again next tick'; break; }
        x.fail++; x.t = 0; x.i++;                                          // given up for today: the last read's answer stays
        continue;
      }
      x.t = 0;
      const doc: J = ((r.body || {}).contentRecord || {}).contentDocument || {};
      const list: J[] = doc.contentModuleList || [];
      docs[k] = { n: list.length, ty: list.map(m => String((m && m.contentModuleType) || '')), sub: String(doc.contentSubType || ''),
        ct: String(doc.contentType || ''), at: d.now() };
      x.i++;
      await d.sleep(APM_GAP_MS);
    }
    const done = x.i >= keys.length;
    if (done) {                                                              // documents no longer in the A+ read go
      const keep: J = {};
      keys.forEach(k2 => { if (docs[k2]) keep[k2] = docs[k2]; });
      docs = keep;
    }
    await cacheWrite_(d, APM_JOB, apmTab_(b), { b: b, v: 1, at: done ? nowStamp_(d) : String(old.at || ''), atMs: done ? d.now() : Number(old.atMs) || 0, ok: true, partial: !done,
      calls: x.calls, failed: x.fail, nDocs: Object.keys(docs).length, docs: docs });
    wrote.push(apmTab_(b));
    if (stop) x.err = stop;
    if (done) x.done = true; else allDone = false;
  }
  const B = st.run.B;
  if (allDone) { st.day = today; st.ask = false; st.last = st.run; st.run = null; }
  await apmSave_(d, st);
  d.log.info({ side: d.nm.side, day: today, done: allDone, B }, 'apmTick: ' + (allDone ? 'today\'s A+ modules are read' : 'goes on at the next tick'));
  return { rows: wrote.length, details: { wrote, day: today, done: allDone, B } };
}

/** apmNow: read today's modules again now, whatever the hour (the by-hand --reset; the tick follows it). */
export async function apmNow(d: TimerDeps): Promise<J> {
  const st = await apmState_(d);
  st.ask = true; st.day = ''; st.run = null;
  await apmSave_(d, st);
  return { reset: true };
}

/** apmStatus's first line, from APM_STATE. */
export function apmSummary(st: J): string {
  st = st || {};
  return 'A+ modules: ' + (st.day ? 'last finished day ' + st.day : 'not finished yet') + (st.ask ? ' · asked to read again' : '')
    + (st.run ? ' · running: ' + JSON.stringify(st.run.B) : '') + (st.last ? ' · last run: ' + JSON.stringify(st.last.B) : '');
}

/** The setting names apmTick needs that are not set: both brands' SP-API logins and the database (no Ads login). */
export function apmNeeds(s: Services): string[] {
  const c = s.config;
  const need = [...NEEDS['Amazon SP-API, Ridhi (SP)']!(c), ...NEEDS['Amazon SP-API, CPC']!(c), ...NEEDS['the database (cache, state, job log)']!(c)];
  const missing = need.filter(n => !c[n]).map(String);
  if (!missing.length && (!s.cacheDocs || !s.props || !s.scratch)) missing.push('SUPABASE_URL', 'SUPABASE_SERVICE_KEY');
  return missing;
}

export const APM_TIMER: AdsTimer = {
  name: APM_JOB,
  replaces: 'apmTick (AplusModules.gs, every 15 min): the modules of every A+ document, once a day from 14:00 after the A+ read (lmAplus_Mods_<b>)',
  schedule: { everyMinutes: 15 },
  leaseMs: 7 * MIN,                                   // job:apm, in place of the script lock: a tick works 4.5 minutes at most
  stateKey: APM_KEY,
  writes: APM_WRITES,
  waiting: () => [],                                  // it reads the A+ read under its real name (the mirror's or lmTick's): it can move on its own
  needs: apmNeeds,
  tick: apmTick,
  /** A side run starts only after Apps Script's module read of today is done: for every brand that has an A+ read in its
   *  lmMeta, its lmAplus_Mods_<b> is from today and not partial (it stamps `at` only when a brand is finished). */
  async appsScriptDone(ask, d) {
    const today = todayLocal(d);
    const m = await askAppsScript(ask, { cache: 'lmMeta' });
    if (!m.ok) return { done: false, why: 'Apps Script\'s lmMeta could not be read (' + String(m.error || 'no answer').slice(0, 120) + '), so its A+ module read cannot be checked' };
    const aplus: J = ((m.data || {}) as J).aplus || {};
    const seen: string[] = [];
    let done = true;
    for (const b of APM_BRANDS) {
      if (!aplus[b] || !aplus[b].tab) { seen.push(b + ' has no A+ read (skipped there too)'); continue; }
      const a = await askAppsScript(ask, { cache: apmTab_(b) });
      const t: J = a.ok ? (a.data || {}) : {};
      const ok = String(t.at || '').slice(0, 10) === today && t.partial === false;
      if (!ok) done = false;
      seen.push(apmTab_(b) + (a.ok ? ' read ' + (t.at || '(never finished)') + (t.partial ? ', partial' : '') : ' not there yet'));
    }
    return done
      ? { done: true, why: 'Apps Script\'s A+ module read for ' + today + ' is done (' + seen.join('; ') + ')' }
      : { done: false, why: 'Apps Script\'s A+ module read for ' + today + ' is not done yet (' + seen.join('; ') + '): it reads from ' + APM_HOUR + ':00, after its A+ read' };
  },
  passDone: (st, today) => st.day === today && !st.ask,
  reset: apmNow,
  summary: apmSummary,
};
