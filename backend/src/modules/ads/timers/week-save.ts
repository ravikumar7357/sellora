/* LAST NIGHT'S FIGURES, SAVED BEFORE ANYBODY OPENS SELLORA (25 Dec 2026, Vishesh).
 *
 * The weekly store (Product Performance, PPC & Organic, Inventory Guard, Parent Listing Review: units, sales, ads and sessions of every product, a week
 * each) lives in audit/weekly and weeklyrows/0, 1, 2 …. Until now the first page of the day folded the night's three reports into it and saved the
 * whole of it. This timer does it first. The pages, new and old, then find the stamps of the reports in the store and save nothing.
 *
 * NO RULE IS WRITTEN HERE. The page's own code folds and says what to save, in a process of its own (page-run.ts → frontend/scripts/night-weekly.js, which also
 * holds the result against what was there: a product, week or figure that changed without a new report for it, and nothing is saved). This decides
 * when, and writes what comes back the way the page does: weeklyrows/0, 1, 2 …, one a call, and audit/weekly with the stamps LAST. Cut off half way, the old
 * stamps are still there, so the next look, or the next page, folds the same night in again and saves all of it.
 *
 * WHEN. Looked at every 10 minutes (one small read: when each report was last saved). It runs when one of WS_READS is newer than at its last run and no
 * report came in the last 20 minutes (they come one after the other, sessions last). On an ordinary day about three times, early in the morning.
 * SAVED AND NOT THERE. What was saved is read back for a minute. When the database took a document and never filed it, the old audit/weekly is put back: the store
 * is then as after a save cut off half way, and all of it is saved again.
 * SOMEBODY ELSE IS SAVING. The store is read twice, before the sums and after them, 10 seconds apart or more: when it is not the same any more, a person is
 * saving at that moment, and this waits for the next look. audit/weekly is looked at once more before it is written: never over a newer one.
 * A run that fails, or has to wait, is tried again at the next looks, six in all, then with the next report; the pages do then what they always did.
 *
 * ITS SWITCH is the name `weekSaved` in MIRROR_SKIP (no report: a few words about its last save; no page reads it). Without it a run by hand is a SIDE RUN: it
 * does everything but the save, and says what it would have saved. State WEEK_SAVE_STATE, lease job:weeksave. No Amazon call, no mail. */
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { JobResult } from '../../../core/jobs/runner.ts';
import { storeOf } from '../../../core/gas/cache-doc.ts';
import { msgOf, type J } from '../plumbing.ts';
import { cacheWrite_, nowStamp_, stateGet, stateSave, type TimerDeps } from './deps.ts';
import { pageDir, runWeekly, type PageAnswer, type WeeklyRun } from './page-run.ts';

export const WS_JOB = 'weeksave';
export const WS_KEY = 'WEEK_SAVE_STATE';
export const WS_CACHES = ['weekSaved'] as const;
/** The nightly reports the weekly store is made of (frontend/scripts/night-weekly.js REPORTS names the same). */
export const WS_READS = ['weekly', 'adsAsin', 'sessions'] as const;
export const WS_QUIET_MS = 20 * 60_000;
export const WS_TRIES = 6;
export const WS_STILL_MS = 10_000;
export const WS_WRITE_MS = 5 * 60_000;
const META = 'audit/weekly', ROWS = 'weeklyrows';

interface Stored { meta: J; rows: { id: string; data: unknown }[] }
/** The store as it lies in the database. audit/weekly first: a save ends with it, so rows read after it are never older than it says. */
async function wsRead_(d: Pick<TimerDeps, 'pageDocs'>): Promise<Stored> {
  if (!d.pageDocs) throw new Error('the page\'s documents are not set up on this backend');
  const meta = (await d.pageDocs.get(META)) as J;
  return { meta, rows: await d.pageDocs.list(ROWS) };
}
/** The store in one word: two that are equal hold the same (the database gives a document's fields in the same order each time). */
const mark_ = (s: Stored): string => { const h = createHash('sha256').update(JSON.stringify(s.meta) ?? 'none'); for (const r of s.rows) h.update('\0' + r.id + '\0' + JSON.stringify(r.data)); return h.digest('hex'); };

/** What its process is handed when it asks: the store as it was read, and the three reports. Nothing else. */
export function wsAnswer_(d: Pick<TimerDeps, 'docs'>, s: Stored): PageAnswer {
  const text = (x: unknown) => (x == null ? null : JSON.stringify(x));
  return async (what, name) => {
    if (what === 'cache' && (WS_READS as readonly string[]).includes(name)) return text(await d.docs.read(storeOf(name), name));
    if (what === 'doc' && name === META) return text(s.meta);
    if (what === 'list' && name === ROWS) return text(s.rows);
    throw new Error('it asked for something it does not need: ' + what + ' ' + String(name).slice(0, 60));
  };
}

/** One 10-minute look. run, dir: a test's own. */
export async function wsTick(d: TimerDeps, o: { run?: typeof runWeekly; dir?: string } = {}): Promise<JobResult> {
  const dir = o.dir ?? pageDir();
  if (!dir) throw new Error('the page\'s files are not in this image');
  const st = await stateGet(d, WS_KEY), idle = (note: string): JobResult => ({ rows: 0, details: { phase: st.phase || 'idle', note: 'weeksave: ' + note } });
  const held = (await d.docs.list()).filter(r => (WS_READS as readonly string[]).includes(r.name) && r.store === storeOf(r.name));
  if (!held.length) return idle('no nightly report yet');
  const sig = held.map(r => r.name + ' ' + r.written_at).sort().join('|'), newest = Math.max(...held.map(r => Date.parse(r.written_at) || 0));
  if (!st.reset) {
    if (st.sig === sig && (st.phase === 'done' || (st.tries || 0) >= WS_TRIES)) return idle('nothing to do (' + (st.phase === 'done' ? 'the newest reports are in' : 'given up until the next report') + ')');
    if (d.now() - newest < WS_QUIET_MS) return idle('waiting: a report came in less than 20 minutes ago');
  }
  const next: J = { ...st, sig, phase: 'failed', tries: st.sig === sig && !st.reset ? (st.tries || 0) + 1 : 1, startedAt: nowStamp_(d) };
  delete next.reset;
  await stateSave(d, WS_KEY, next);                     // written down before the work: a run that takes this backend down is counted too
  const done = async (x: J, note?: string): Promise<JobResult> => {
    Object.assign(next, { phase: 'done', ...x });
    delete next.lastError; delete next.lastErrorAt;
    await stateSave(d, WS_KEY, next);
    return { rows: x.docs ?? 0, details: { phase: 'done', ...x, ...(x.docs == null ? {} : { wrote: [...WS_CACHES] }), ...(note ? { note: 'weeksave: ' + note } : {}) } };
  };
  try {
    // --- the store, and what the page's code makes of it ---
    let was: Stored | null = await wsRead_(d);
    const before = mark_(was), at = d.now(), old = was.meta;
    const r = await (o.run ?? runWeekly)({ dir, answer: wsAnswer_(d, was), tz: d.tz });
    was = null;                                          // (some MB: not held while the next ones come in)
    if (!r.meta) return await done({ checkedAt: nowStamp_(d) }, 'nothing newer than what is in the store: a page had saved it');
    const parts = r.parts, meta = r.meta;
    if (!parts.length || meta.chunks !== parts.length || meta.n !== r.n || r.n < r.was) throw new Error('the store did not come out as it should, so nothing was saved');
    // --- is anybody saving at this moment? ---
    await d.sleep(Math.max(0, WS_STILL_MS - (d.now() - at)));
    if (mark_(await wsRead_(d)) !== before) {
      Object.assign(next, { phase: 'waiting', lastError: 'somebody was saving these figures at that moment', lastErrorAt: nowStamp_(d) });
      await stateSave(d, WS_KEY, next);
      return { rows: 0, details: { phase: 'waiting', note: 'weeksave: somebody is saving these figures at this moment; looked at again in 10 minutes' } };
    }
    const about = { from: r.from, products: r.n, added: r.n - r.was, parts: parts.length, secs: Math.round(r.ms / 100) / 10, mb: Math.round(r.chars / 1e5) / 10, memory: r.rss };
    // --- the save ---
    if (!d.nm.side) await wsSave_(d, parts, meta, old);
    await cacheWrite_(d, WS_JOB, WS_CACHES[0], { at: nowStamp_(d), saved: !d.nm.side, ...about });
    d.log.info({ side: d.nm.side, ...about }, d.nm.side ? 'weeksave: looked, nothing saved' : 'weeksave: last night is in the weekly store');
    return await done({ savedAt: nowStamp_(d), ...about, docs: d.nm.side ? 0 : parts.length + 1 });
  } catch (e) {
    Object.assign(next, { lastError: msgOf(e).slice(0, 300), lastErrorAt: nowStamp_(d) });
    await stateSave(d, WS_KEY, next);
    throw e;                                             // the runner's row says it failed, and why
  }
}

/** The documents one after the other, as the page saves them, audit/weekly last; then read back. old: audit/weekly as it was. */
async function wsSave_(d: TimerDeps, parts: WeeklyRun['parts'], meta: Record<string, unknown>, old: J): Promise<void> {
  const save = d.weeklySave, docs = d.pageDocs!, from = d.now(), saved = String(meta.saved), stamp = String(old?.saved ?? '');
  if (!save) throw new Error('the weekly store can not be saved on this backend');
  for (const [i, part] of parts.entries()) {
    if (d.now() - from > WS_WRITE_MS) throw new Error('the save took too long and was stopped after ' + i + ' of ' + parts.length + ' documents; all of it is saved again at the next look');
    await save.save(ROWS + '/' + i, part);
  }
  if (String(((await docs.get(META)) as J)?.saved ?? '') !== stamp) throw new Error('somebody else saved these figures meanwhile, so audit/weekly was left as it is; looked at again in 10 minutes');
  await save.save(META, meta);
  // the database may file a save some seconds after it answered (audit/weekly last, so with it all of them)
  for (let i = 0; i < 12; i++) {
    const now = String(((await docs.get(META)) as J)?.saved ?? '');
    if (now > saved) return;                             // a person saved after it
    if (now === saved) {
      const back = new Map((await docs.list(ROWS)).map(x => [x.id, x.data]));
      if (parts.every((p, n) => isDeepStrictEqual(back.get(String(n)), p))) return;
    }
    await d.sleep(5000);
  }
  // Taken and never filed. With the new stamps in the store nobody would save this night again, so the old audit/weekly goes back (never over somebody
  // else's): the next look, or a page before it, finds the night not in yet.
  if (![saved, stamp].includes(String(((await docs.get(META)) as J)?.saved ?? ''))) throw new Error('what was saved does not read back the same: somebody else saved these figures meanwhile');
  await save.save(META, old);
  throw new Error('what was saved does not read back the same, so the old audit/weekly was put back; all of it is saved again at the next look');
}

/** The next look runs, whatever the time and whatever it did before. */
export async function wsReset(d: TimerDeps): Promise<J> {
  const st = { ...(await stateGet(d, WS_KEY)), reset: true };
  await stateSave(d, WS_KEY, st);
  return st;
}
export const wsSummary = (st: J): string => (st.savedAt ? (st.docs ? 'saved ' : 'looked (nothing saved) ') + st.savedAt + ': ' + st.products + ' products' + (st.added ? ' (' + st.added + ' new)' : '') + ' in ' + st.parts + ' parts, from '
  + Object.entries(st.from || {}).map(([k, v]) => k + ' ' + v).join(', ') + ' (' + st.secs + ' s, ' + st.mb + ' MB; ' + st.memory + ' MB of memory)' : 'nothing saved yet')
  + (st.reset ? ' · runs at the next look' : '') + (st.lastError ? ' · last error [' + (st.lastErrorAt || '?') + '] ' + st.lastError : '');
