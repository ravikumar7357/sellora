/* TODAY'S LIST AND THE CAMPAIGN BUILDER'S READY WORDS, MADE EVERY NIGHT (24 Dec 2026, Vishesh: the Advertising plan's PR 13, its first piece), so both
 * pages open at once and everybody sees the same. No Amazon call: it reads what Sellora keeps. New here: Apps Script never built it, so the
 * mirror never copies it and there is no parity group.
 *
 * NO RULE IS WRITTEN HERE. The page's own code makes both, in a process of its own (page-run.ts → frontend/scripts/night-run.js →
 * frontend/src/app/ads/night-list.js niteMake, which says what is in them). This decides when, hands over what it asks for, looks the answer
 * over and saves it.
 *   adTodayList    Today's list for both brands together and for each alone
 *   adReadyWords   each brand's five boxes and its words that are ready to launch
 * Two caches of the main store. NOTHING ELSE IS WRITTEN: what people save (a snooze, a dismissal, the review list, the list Today keeps itself) is
 * read, never written, so a night's save and a person's save can not get in each other's way.
 *
 * WHEN. Looked at every 10 minutes (one small read: when each report was last saved). It is made when one of TL_READS is newer than the ones it was made
 * from, or the page's code is another version, and
 *   - no report was saved in the last 30 minutes (the night's reports come one after the other), and
 *   - the last one was made 2 hours ago or more (not for another version of the page: the old lists are not used by it).
 * On an ordinary day that is a few times: after the nightly pass and the 07:00 read of the campaigns, after the 15:00 search terms, after
 * the 19:00 read. A night without a new report makes nothing: the pages go by the last list until it is 36 hours old, then as before.
 * A pass that fails keeps the last lists and is tried again at the next two looks, then with the next report. State TODAY_LIST_STATE, lease
 * job:today. No mail. */
import type { JobResult } from '../../../core/jobs/runner.ts';
import { storeOf } from '../../../core/gas/cache-doc.ts';
import { stockGet } from '../../inventory/stock.ts';
import { msgOf, type J } from '../plumbing.ts';
import { cacheWrite_, nowStamp_, stateGet, stateSave, type TimerDeps } from './deps.ts';
import { pageDir, pageVersion, runPage, type PageAnswer, type PageList, type PageRun } from './page-run.ts';

export const TL_JOB = 'today';
export const TL_KEY = 'TODAY_LIST_STATE';
export const TL_CACHES = ['adTodayList', 'adReadyWords'] as const;
/** The reports a new one of which makes the lists again (they read a few more things: page-docs.ts, the stock, the listing cache). */
export const TL_READS = ['srchTerm', 'targeting', 'adGroup', 'adEntities', 'stSettled', 'stRecent', 'tgtSettled', 'tgtRecent', 'plcSettled', 'plcRecent'] as const;
export const TL_QUIET_MS = 30 * 60_000;
export const TL_GAP_MS = 2 * 3600_000;
export const TL_TRIES = 3;
/** The caches its process may be handed (frontend/scripts/night-run.js CACHES names the same). */
export const TL_CACHE_OK = /^(srchTerm|targeting|adGroup|adEntities|adPortfolios|side_adPortfolios|adBudgets|adIds|(st|tgt|plc)(Settled|Recent)|ads|daily|lmMeta|lmListings_(SP|CPC)_\d+_\d+)$/;

/** What holds it back besides its switch: the page's files are put into the image by the deploy (backend/Dockerfile). */
export const tlWaiting = (): string[] => (pageDir() ? [] : ['the page\'s files are not in this image (build it with --build-context page=frontend)']);

/** One 10-minute look. run, dir: a test's own. */
export async function tlTick(d: TimerDeps, o: { run?: typeof runPage; dir?: string } = {}): Promise<JobResult> {
  const dir = o.dir ?? pageDir();
  if (!dir) throw new Error(tlWaiting()[0]);
  const st = await stateGet(d, TL_KEY), v = pageVersion(dir), idle = (note: string): JobResult => ({ rows: 0, details: { phase: st.phase || 'idle', note: 'today: ' + note } });
  const held = (await d.docs.list()).filter(r => (TL_READS as readonly string[]).includes(r.name) && r.store === storeOf(r.name));
  if (!held.some(r => r.name === 'srchTerm')) return idle('no search terms yet, so there is nothing to make a list from');
  const sig = held.map(r => r.name + ' ' + r.written_at).sort().join('|'), newest = Math.max(...held.map(r => Date.parse(r.written_at) || 0));
  if (!st.reset) {
    const again = st.sig === sig && st.v === v;
    if (again && (st.phase === 'done' || (st.tries || 0) >= TL_TRIES)) return idle('nothing to do (' + (st.phase === 'done' ? 'made from the newest reports' : 'given up until the next report') + ')');
    if (d.now() - newest < TL_QUIET_MS) return idle('waiting: a report came in less than 30 minutes ago');
    if (st.v === v && st.phase === 'done' && d.now() - (st.startedMs || 0) < TL_GAP_MS) return idle('waiting: the last lists are less than 2 hours old');
  }
  const t0 = d.now(), next: J = { ...st, sig, v, phase: 'failed', tries: st.sig === sig && st.v === v && !st.reset ? (st.tries || 0) + 1 : 1, startedMs: t0, startedAt: nowStamp_(d) };
  delete next.reset;
  await stateSave(d, TL_KEY, next);                     // written down before the work: a pass that takes this backend down is counted too
  try {
    const r = await (o.run ?? runPage)({ dir, answer: tlAnswer_(d), tz: d.tz });
    const why = tlWrong_(r, v, t0);
    if (why) throw new Error(why);
    const wrote: string[] = [];
    for (const [name, x] of [[TL_CACHES[0], r.today], [TL_CACHES[1], r.words]] as const) {
      if (!Object.keys(x.b).length) continue;            // no brand had figures: the last one stays, and ages
      await cacheWrite_(d, TL_JOB, name, x);
      wrote.push(name);
    }
    const lists = Object.fromEntries(Object.entries(r.today.b).map(([k, x]) => [k, (x.list as unknown[]).length]));
    const words = Object.fromEntries(Object.entries(r.words.b).map(([k, x]) => [k, (x.words as unknown[]).length]));
    Object.assign(next, { phase: 'done', madeAt: nowStamp_(d), lists, words, reads: r.asked.length, mb: Math.round(r.chars / 1e5) / 10, secs: Math.round(r.ms / 100) / 10, memory: r.rss });
    delete next.lastError; delete next.lastErrorAt;
    await stateSave(d, TL_KEY, next);
    d.log.info({ side: d.nm.side, lists, words, reads: r.asked.length, ms: r.ms, memoryMb: r.rss }, 'today: both lists made');
    return { rows: wrote.length, details: { phase: 'done', wrote, lists, words, reads: r.asked.length, mb: next.mb, secs: next.secs, memory: r.rss } };
  } catch (e) {
    Object.assign(next, { lastError: msgOf(e).slice(0, 300), lastErrorAt: nowStamp_(d) });
    await stateSave(d, TL_KEY, next);
    throw e;                                             // the runner's row says it failed, and why
  }
}

/** What its process is handed when it asks: the real caches (a side run's too: they are read, not its own), the stock and the page's documents. */
export function tlAnswer_(d: Pick<TimerDeps, 'docs' | 'erpStock' | 'pageDocs'>): PageAnswer {
  const text = (x: unknown) => (x == null ? null : JSON.stringify(x));
  const docs = () => { if (!d.pageDocs) throw new Error('the page\'s documents are not set up on this backend'); return d.pageDocs; };
  return async (what, name) => {
    if (what === 'cache') { if (!TL_CACHE_OK.test(name)) throw new Error('not one of its caches: ' + name.slice(0, 60)); return text(await d.docs.read(storeOf(name), name)); }
    if (what === 'stock') { const r = await stockGet(d.erpStock, name); if (!r.ok) throw new Error(String(r.error)); return text(r); }
    if (what === 'doc') return text(await docs().get(name));
    if (what === 'list') return text(await docs().list(name));
    throw new Error('it asked for something unknown');
  };
}

/** What is wrong with an answer, '' when it can be saved. The page looks each list over again before it shows it (night-list.js niteToday, niteWords). */
export function tlWrong_(r: PageRun, v: string, from: number): string {
  const bad = (x: PageList | undefined, one: (p: Record<string, unknown>) => boolean, keys: string[]) => !x || x.v !== v || !(x.when > 0) || Math.abs(x.when - from) > 10 * 60_000 || !x.tg || !x.b || typeof x.b !== 'object'
    || Object.entries(x.b).some(([k, p]) => !keys.includes(k) || !p || !one(p));
  if (bad(r.today, p => Array.isArray(p.list) && Number.isFinite(p.stake) && typeof p.day === 'string', ['ALL', 'SP', 'CPC'])) return 'Today\'s list did not come out as it should, so it was not saved';
  if (bad(r.words, p => Array.isArray(p.words) && !!p.box && Number.isFinite(p.n), ['SP', 'CPC'])) return 'the ready words did not come out as they should, so nothing was saved';
  if (!Object.keys(r.today.b).length && !Object.keys(r.words.b).length) return 'no brand had ad figures';
  return '';
}

/** The next look makes both again, whatever the time. */
export async function tlReset(d: TimerDeps): Promise<J> {
  const st = { ...(await stateGet(d, TL_KEY)), reset: true };
  await stateSave(d, TL_KEY, st);
  return st;
}
export const tlSummary = (st: J): string => (st.madeAt ? 'made ' + st.madeAt + ' in ' + st.secs + ' s (' + st.reads + ' reads, ' + st.mb + ' MB; ' + st.memory + ' MB of memory)'
  + ' · Today: ' + Object.entries(st.lists || {}).map(([k, n]) => (k === 'ALL' ? 'both' : k) + ' ' + n).join(', ') + ' · ready words: ' + Object.entries(st.words || {}).map(([k, n]) => k + ' ' + n).join(', ') : 'not made yet')
  + (st.reset ? ' · made again at the next look' : '') + (st.lastError ? ' · last error [' + (st.lastErrorAt || '?') + '] ' + st.lastError : '');
