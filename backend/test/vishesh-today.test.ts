/* Today's list and the Campaign builder's ready words, made every night (modules/ads/timers/today.ts, 24 Dec 2026, Vishesh): WHEN they are made, what is
 * handed over, what is saved and what never is. The lists themselves (the page's own code, line by line) are frontend/tests/ads-night-test.js, which
 * runs page-run.ts too; here a stand-in answers in its place. The stand-in services and clock of ads-13-standin.ts, unchanged. No real Amazon,
 * database, Apps Script or mail; no page is run. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MemoryPageDocsStore, PAGE_DOC, PAGE_LIST, SupabasePageDocsStore } from '../src/core/db/page-docs.ts';
import type { Db } from '../src/core/db/supabase.ts';
import { ADS_TABS, storeOf } from '../src/core/gas/cache-doc.ts';
import { liveCheck, naming } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ADS_TIMERS, TODAY_TIMER, timerMissing } from '../src/modules/ads/timers/jobs.ts';
import { pageDir, pageVersion, type PageRun } from '../src/modules/ads/timers/page-run.ts';
import { NIGHT_LIST_CACHES, PPC_FROM_AMAZON, ppcMirrorSkipLine } from '../src/modules/ads/timers/ppc-from-amazon.ts';
import { TL_CACHES, TL_CACHE_OK, TL_KEY, TL_READS, tlAnswer_, tlReset, tlSummary, tlTick, tlWrong_ } from '../src/modules/ads/timers/today.ts';
import { same } from './ads-standin.ts';
import { Amazon13, MIN, T0, timers13, type J } from './ads-13-standin.ts';

const H = 60 * MIN, DIR = pageDir()!, V = pageVersion(DIR);
const SRC = { v: 1, at: 'x', d: { SP: { rows: [1] }, CPC: { rows: [] } } };
const list = (n: number) => ({ day: '2026-12-08', data: 'x', from: '2026-10-31', to: '2026-11-29', na: 0, stake: 12, list: Array.from({ length: n }, () => ({ i: 'burn', n: 1, v: 1, b: 'SP', t: '' })) });
const box = { ready: { n: 1, s: 1 }, find: { n: 1, s: 1 }, test: { n: 0, s: 0 }, win: { n: 0, s: 0 }, own: { n: 0, s: 0 } };
/** What the page's own code would answer, as a stand-in. */
const made = (when: number, o: { v?: string; today?: J; words?: J } = {}): PageRun => {
  const head = { v: o.v ?? V, when, at: new Date(when).toISOString(), tg: '1|12-16|15-20' };
  return { v: o.v ?? V, today: { ...head, b: o.today ?? { ALL: list(9), SP: list(7), CPC: list(4) } }, words: { ...head, b: o.words ?? { SP: { n: 3, box, words: [[]] }, CPC: { n: 0, box, words: [] } } },
    asked: ['cache srchTerm', 'doc adsSettings/SP'], ms: 5100, rss: 390, chars: 13_000_000 };
};

function setup(o: { live?: boolean } = {}) {
  const amazon = new Amazon13(), t = timers13(amazon, o.live === false ? {} : { env: { MIRROR_SKIP: TL_CACHES.join(',') } });
  const docs = t.services.cacheDocs!, d = t.deps(o.live === false);
  const x = { amazon, t, d, runs: 0, next: null as null | (() => PageRun | Promise<PageRun>),
    /** a report saved now */
    save: async (...names: string[]) => { for (const n of names) await docs.write(storeOf(n), n, SRC, { at: new Date(t.clock.t) }); },
    tick: async () => { const r = await tlTick(d, { dir: DIR, run: async () => { x.runs++; return x.next ? x.next() : made(t.clock.t); } }); return r.details as J; },
    fail: async () => { try { await x.tick(); } catch (e) { return (e as Error).message; } return ''; },
    wait: (ms: number) => { t.clock.t += ms; },
    read: async (n: string) => (await docs.read(storeOf(n), n)) as J, names: async () => (await docs.list()).map(r => r.name).sort(), state: async () => JSON.parse((await t.services.props!.getProperty(d.nm.state(TL_KEY))) || '{}') as J };
  return x;
}

test('a night: nothing without reports; waits until they have been in for 30 minutes; makes both once; then nothing until a newer report', async () => {
  const x = setup();
  assert.match((await x.tick()).note, /no search terms yet/);
  await x.save('srchTerm', 'targeting');
  x.wait(10 * MIN); assert.match((await x.tick()).note, /waiting: a report came in less than 30 minutes ago/);
  await x.save('adGroup');                                                   // the next one of the night
  x.wait(29 * MIN); assert.match((await x.tick()).note, /waiting: a report/);
  same(x.runs, 0);
  x.wait(MIN); const r = await x.tick();
  same([r.phase, r.wrote, r.lists, r.words, r.reads, r.mb, r.secs, r.memory], ['done', ['adTodayList', 'adReadyWords'], { ALL: 9, SP: 7, CPC: 4 }, { SP: 1, CPC: 0 }, 2, 13, 5.1, 390]);
  for (let i = 0; i < 40; i++) { x.wait(10 * MIN); assert.match((await x.tick()).note, /nothing to do \(made from the newest reports\)/); }
  same(x.runs, 1);
  same(await x.names(), ['adGroup', 'adReadyWords', 'adTodayList', 'srchTerm', 'targeting']);   // its two caches and nothing else
  same([(await x.read('adTodayList')).v, (await x.read('adTodayList')).b.ALL.list.length, (await x.read('adReadyWords')).b.SP.n], [V, 9, 3]);
  same(x.amazon.calls.length, 0);                                            // no Amazon call, no Apps Script
  same(x.t.services.jobMail.sentCount, { logged: 0, sent: 0 });
});

test('the day: a newer report makes them again, but not within 2 hours of the last; another version of the page does at once', async () => {
  const x = setup();
  await x.save('srchTerm'); x.wait(30 * MIN); await x.tick();
  x.wait(20 * MIN); await x.save('adEntities'); x.wait(30 * MIN);
  assert.match((await x.tick()).note, /the last lists are less than 2 hours old/);
  x.wait(70 * MIN); same((await x.tick()).phase, 'done');
  same(x.runs, 2);
  await x.t.services.props!.setProperty(TL_KEY, JSON.stringify({ ...(await x.state()), v: 'another' }));   // a deploy with other page code
  x.wait(10 * MIN); same([(await x.tick()).phase, x.runs], ['done', 3]);
  // twice in one night by hand: the second one stands, nothing is added up
  await tlReset(x.d); same([(await x.tick()).phase, x.runs, (await x.state()).reset], ['done', 4, undefined]);
  same((await x.read('adTodayList')).b.ALL.list.length, 9);
});

test('a night without a new report, or without the job: nothing is written, the last lists stay as they were', async () => {
  const x = setup();
  await x.save('srchTerm'); x.wait(30 * MIN); await x.tick();
  const was = JSON.stringify([await x.read('adTodayList'), await x.read('adReadyWords')]);
  x.wait(30 * H); assert.match((await x.tick()).note, /nothing to do/);
  same(JSON.stringify([await x.read('adTodayList'), await x.read('adReadyWords')]), was);
});

test('a pass that fails keeps the last lists and says why; three tries, then the next report', async () => {
  const x = setup();
  await x.save('srchTerm'); x.wait(30 * MIN); await x.tick();
  const was = JSON.stringify(await x.read('adTodayList'));
  await x.save('stSettled'); x.wait(3 * H);
  x.next = () => { throw new Error('could not read cache srchTerm: database down'); };
  for (let i = 0; i < 3; i++) { assert.match(await x.fail(), /database down/); x.wait(10 * MIN); }
  assert.match((await x.tick()).note, /given up until the next report/);
  same([x.runs, (await x.state()).tries], [4, 3]);
  assert.match(tlSummary(await x.state()), /^made 2026-12-08 06:00 in 5\.1 s \(2 reads, 13 MB; 390 MB of memory\) · Today: both 9, SP 7, CPC 4 · ready words: SP 1, CPC 0 · last error \[2026-12-08 09:\d\d\] could not read cache srchTerm/);
  same(JSON.stringify(await x.read('adTodayList')), was);
  x.next = null;
  await x.save('stRecent'); x.wait(30 * MIN);
  same([(await x.tick()).phase, (await x.state()).lastError], ['done', undefined]);
});

test('an answer that is not whole is not saved', async () => {
  const at = T0 + 5, good = made(at), bad: [string, (r: J) => void][] = [
    ['another version', r => { r.today.v = 'old'; }], ['no words', r => { delete r.words; }], ['no list', r => { r.today.b.SP.list = null; }], ['no money', r => { r.today.b.ALL.stake = null; }], ['an unknown brand', r => { r.today.b.XX = list(1); }],
    ['no boxes', r => { delete r.words.b.SP.box; }], ['made long ago', r => { r.words.when -= 20 * MIN; }], ['no targets', r => { r.today.tg = ''; }], ['nothing at all', r => { r.today.b = {}; r.words.b = {}; }]];
  same(tlWrong_(good, V, at), '');
  for (const [name, f] of bad) { const r = structuredClone(good); f(r); assert.notEqual(tlWrong_(r, V, at), '', name); }
  const x = setup();
  await x.save('srchTerm'); x.wait(30 * MIN);
  x.next = () => made(x.t.clock.t, { today: { ALL: { ...list(1), list: 'x' } } });
  assert.match(await x.fail(), /did not come out as it should/);
  same(await x.names(), ['srchTerm']);
  // one brand's reports missing: that brand is not in it, the other is; words that no brand has leave the last ones
  x.next = () => made(x.t.clock.t, { today: { SP: list(3) }, words: {} });
  x.wait(10 * MIN); same((await x.tick()).wrote, ['adTodayList']);
  same(Object.keys((await x.read('adTodayList')).b), ['SP']);
});

test('what it hands over: its reports, the stock and the page\'s own few documents, and nothing else', async () => {
  const x = setup(), pages = x.t.services.pageDocs as MemoryPageDocsStore, ans = tlAnswer_(x.d);
  await x.save('srchTerm');
  await x.t.services.cacheDocs!.write('main', 'weekly', { secret: 1 });
  pages.docs.set('adsSettings/SP', { fallbackTgt: 16 }); pages.docs.set('adsActions/a1', { kind: 'bid' }); pages.docs.set('adsActions/a2', { kind: 'neg' });
  await x.t.services.erpStock!.replace('SP', { at: T0, cols: ['sku', 'fulfillable'] }, [['A', 5]]);
  same([await ans('cache', 'srchTerm'), await ans('cache', 'targeting')], [JSON.stringify(SRC), null]);
  same([await ans('doc', 'adsSettings/SP'), await ans('doc', 'adsSettings/CPC')], ['{"fallbackTgt":16}', null]);
  same(await ans('list', 'adsActions'), '[{"id":"a1","data":{"kind":"bid"}},{"id":"a2","data":{"kind":"neg"}}]');
  assert.equal(JSON.parse((await ans('stock', 'SP'))!).ok, true);
  for (const [what, name] of [['cache', 'weekly'], ['cache', 'adTodayList'], ['doc', 'perms/a@b.c'], ['doc', 'config/api'], ['doc', 'adsSettings/SP/x'], ['doc', 'history/adstoday'], ['list', 'perms'], ['list', 'reimbCases'], ['stock', 'XX'], ['mail', 'x']] as const) {
    await assert.rejects(ans(what as never, name), Error, what + ' ' + name);
  }
  pages.fail = 'down'; await assert.rejects(ans('doc', 'adsSettings/SP'), /down/);
});

test('the page\'s documents are read through the ERP\'s own two functions, by the same names as the page, and it has no way to write', async () => {
  const asked: J[] = [], answers: J = { fs_get: { data: { fallbackTgt: 16 }, error: null }, fs_list: { data: [{ id: 'a', data: { x: 1 } }], error: null } };
  const db = { schema: (s: string) => ({ rpc: async (fn: string, args: J) => { asked.push([s, fn, args]); return answers[fn]; } }) } as unknown as Db;
  const s = new SupabasePageDocsStore(db);
  same([await s.get('adsSettings/SP'), await s.list('adsActions')], [{ fallbackTgt: 16 }, [{ id: 'a', data: { x: 1 } }]]);
  same(asked, [['core', 'fs_get', { p_coll: 'adsSettings', p_id: 'SP' }], ['core', 'fs_list', { p_coll: 'adsActions' }]]);
  answers.fs_get = { data: null, error: null }; same(await s.get('history/adsmarks'), null);
  answers.fs_get = { data: null, error: { message: 'permission denied' } }; await assert.rejects(s.get('history/adsmarks'), /history\/adsmarks: permission denied/);
  answers.fs_list = { data: { a: 1 }, error: null }; await assert.rejects(s.list('adsActions'), /not a list/);
  for (const p of ['perms/x', 'config/api', 'adsSettings/XX', 'history/adstoday', 'health/SP', '../x', 'adsSettings/SP ']) await assert.rejects(s.get(p), /not one of the documents/);
  for (const p of ['perms', 'config', 'history', 'adsSettings']) await assert.rejects(s.list(p), /not one of the lists/);
  same([Object.getOwnPropertyNames(SupabasePageDocsStore.prototype).sort(), asked.filter(a => !/^fs_(get|list)$/.test(a[1])).length], [['constructor', 'get', 'list'], 0]);
});

test('off until both names are in MIRROR_SKIP; a run by hand then writes side copies; nobody else has those names; the docs and the files say so', async () => {
  same([[...NIGHT_LIST_CACHES], [...TODAY_TIMER.writes]], [['adTodayList', 'adReadyWords'], ['adTodayList', 'adReadyWords']]);
  same(ADS_TIMERS.filter(t => t !== TODAY_TIMER && t.writes.some(n => n in { adTodayList: 1, adReadyWords: 1 })).map(t => t.name), []);
  same([TL_CACHES.some(n => (ADS_TABS as readonly string[]).includes(n)), TL_CACHES.some(n => PPC_FROM_AMAZON.includes(n))], [false, false]);
  same([liveCheck(TODAY_TIMER.writes, [], []).missing, liveCheck(TODAY_TIMER.writes, ['adTodayList'], []).live, TODAY_TIMER.waiting([])], [['adTodayList', 'adReadyWords'], false, []]);
  const planned = (skip: string[]) => {
    const t = timers13(new Amazon13(), { env: { MIRROR_SKIP: skip.join(',') } });
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip, logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    return [...sch.planned.keys()].filter(k => ADS_TIMERS.some(a => a.name === k));
  };
  same([planned([]), planned(['adTodayList']), planned(ppcMirrorSkipLine(3).slice('MIRROR_SKIP='.length).split(',')).includes('today'), planned([...NIGHT_LIST_CACHES])], [[], [], false, ['today']]);
  // it needs the database alone: no Amazon or Ads login
  const bare = timers13(new Amazon13(), { env: { SP_ADS_REFRESH_TOKEN: '', CPC_REFRESH_TOKEN: '' } });
  same([timerMissing(TODAY_TIMER, bare.services), timerMissing(ADS_TIMERS.find(t => t.name === 'budgets')!, bare.services).length > 0], [[], true]);
  // by hand while it is off: a side copy, never a real name; its state is its own too
  const x = setup({ live: false });
  await x.save('srchTerm'); x.wait(30 * MIN); await x.tick();
  same([await x.names(), Object.keys(await x.state()).length > 5, await x.t.services.props!.getProperty(TL_KEY)], [['side_adReadyWords', 'side_adTodayList', 'srchTerm'], true, null]);
  same(x.d.nm.side, naming(true).side);
  const out: string[] = [];
  await adsByHand(x.t.services, ['status'], { out: l => { out.push(l); } }, { now: x.t.clock.now });
  assert.ok(out.some(l => /today/.test(l)) && out.some(l => /adTodayList, adReadyWords/.test(l)), out.join('\n'));
  const text = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.match(text('docs/fill-listing.md'), /MIRROR_SKIP=\.\*\/&,adTodayList,adReadyWords\//);
  assert.ok(text('CLAUDE.md').includes('`adTodayList`'));
  assert.ok(TL_READS.every(n => TL_CACHE_OK.test(n)));
  // the page's side and the server's side name the same things: one more on either side alone would end the run
  const its = (name: string) => new RegExp('^const ' + name + ' = (/.*?/);', 'm').exec(text('frontend/scripts/night-run.js'))![1];
  same([its('CACHES'), its('DOCS'), its('LISTS')], [String(TL_CACHE_OK), String(PAGE_DOC), String(PAGE_LIST)]);
});

test('a person saves while it runs: the two never write the same document', async () => {
  const x = setup(), pages = x.t.services.pageDocs as MemoryPageDocsStore, marks = { marks: { a: ['snooze', 1, 2] } };
  await x.save('srchTerm'); x.wait(30 * MIN);
  x.next = async () => { pages.docs.set('history/adsmarks', marks); pages.docs.set('history/adstoday', { when: 5 }); return made(x.t.clock.t); };
  await x.tick();
  same([pages.docs.get('history/adsmarks'), pages.docs.get('history/adstoday')], [marks, { when: 5 }]);
  assert.ok(!('set' in pages) && !('put' in pages) && !('write' in pages));
});
