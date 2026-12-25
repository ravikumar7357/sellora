/* Last night's figures saved into the weekly store before anybody opens a page (modules/ads/timers/week-save.ts, 25 Dec 2026, Vishesh): WHEN it runs, what
 * is handed over, what is written, in which order, and what never is. What the figures come to (the page's own code, held against a page) is
 * frontend/tests/ads-week-save-test.js; here a stand-in answers in its place. The stand-in services and clock of ads-13-standin.ts, unchanged. No real
 * Amazon, database, Apps Script or mail; no page is run. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MemoryPageDocsStore } from '../src/core/db/page-docs.ts';
import { MemoryWeeklySaveStore, SupabaseWeeklySaveStore, WEEKLY_DOC } from '../src/core/db/weekly-save.ts';
import type { Db } from '../src/core/db/supabase.ts';
import { storeOf } from '../src/core/gas/cache-doc.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ADS_TIMERS, WEEK_SAVE_TIMER, timerMissing } from '../src/modules/ads/timers/jobs.ts';
import { pageDir, type PageAnswer, type WeeklyRun } from '../src/modules/ads/timers/page-run.ts';
import { WEEK_SAVE_CACHES } from '../src/modules/ads/timers/ppc-from-amazon.ts';
import { WS_CACHES, WS_KEY, WS_READS, WS_TRIES, wsAnswer_, wsReset, wsSummary, wsTick } from '../src/modules/ads/timers/week-save.ts';
import { same } from './ads-standin.ts';
import { Amazon13, MIN, T0, timers13, type J } from './ads-13-standin.ts';

const H = 60 * MIN, DIR = pageDir()!;
const row = (u: number) => ({ brand: 'SP', weeks: { '2026-12-06': { u } } });
const OLD = { 'audit/weekly': { chunks: 2, n: 2, nAt: { weekly: '2026-12-07 05:12' }, saved: '2026-12-07T01:00:00.000Z' }, 'weeklyrows/0': { r: { A: row(1) } }, 'weeklyrows/1': { r: { B: row(1) } }, 'audit/weeklylog': { entries: ['x'] } };
/** What the page's own code would hand back: every product one more, a third one new. */
const made = (o: Partial<WeeklyRun> = {}): WeeklyRun => ({ v: 'v', from: { weekly: '2026-12-08 05:12' }, was: 2, n: 3, asked: [], ms: 1800, rss: 210, chars: 9_000_000,
  meta: { chunks: 3, n: 3, nAt: { weekly: '2026-12-08 05:12' }, by: 'server', saved: '2026-12-08T03:00:00.000Z' }, parts: [{ r: { A: row(2) } }, { r: { B: row(2) } }, { r: { C: row(2) } }], ...o });
const NEW = { ...OLD, 'audit/weekly': made().meta, 'weeklyrows/0': made().parts[0], 'weeklyrows/1': made().parts[1], 'weeklyrows/2': made().parts[2] };

function setup(o: { live?: boolean } = {}) {
  const amazon = new Amazon13(), t = timers13(amazon, o.live === false ? {} : { env: { MIRROR_SKIP: WS_CACHES.join(',') } });
  const docs = t.services.cacheDocs!, d = t.deps(o.live === false), pages = t.services.pageDocs as MemoryPageDocsStore, saves = t.services.weeklySave as MemoryWeeklySaveStore;
  for (const [p, v] of Object.entries(OLD)) pages.docs.set(p, structuredClone(v));
  const x = { amazon, t, d, pages, saves, runs: 0, next: null as null | ((a: PageAnswer) => WeeklyRun | Promise<WeeklyRun>),
    report: async (...names: string[]) => { for (const n of names) await docs.write(storeOf(n), n, { at: 'x' }, { at: new Date(t.clock.t) }); },
    tick: async () => (await wsTick(d, { dir: DIR, run: async r => { x.runs++; return x.next ? x.next(r.answer) : made(); } })).details as J,
    fail: async () => { try { await x.tick(); } catch (e) { return (e as Error).message; } return ''; },
    wait: (ms: number) => { t.clock.t += ms; }, store: () => Object.fromEntries([...pages.docs].sort()), names: async () => (await docs.list()).map(r => r.name).sort(),
    cache: async (n: string) => (await docs.read(storeOf(n), n)) as J, state: async () => JSON.parse((await t.services.props!.getProperty(d.nm.state(WS_KEY))) || '{}') as J };
  return x;
}
const sorted = (o: J) => Object.fromEntries(Object.entries(o).sort());

test('a night: waits until no report has come in for 20 minutes; the documents in order, audit/weekly last; then nothing until a newer report', async () => {
  const x = setup();
  assert.match((await x.tick()).note, /no nightly report yet/);
  await x.report('weekly', 'adsAsin'); x.wait(10 * MIN); await x.report('sessions');
  x.wait(19 * MIN); assert.match((await x.tick()).note, /waiting: a report came in less than 20 minutes ago/);
  same([x.runs, x.saves.log], [0, []]);
  x.wait(MIN); const r = await x.tick();
  same([r.phase, r.products, r.added, r.parts, r.docs, r.wrote], ['done', 3, 1, 3, 4, ['weekSaved']]);
  same(x.saves.log, ['weeklyrows/0', 'weeklyrows/1', 'weeklyrows/2', 'audit/weekly']);
  same(x.store(), sorted(NEW));                                                       // (the change log beside it: untouched)
  same(await x.cache('weekSaved'), { at: '2026-12-08 06:00', saved: true, from: { weekly: '2026-12-08 05:12' }, products: 3, added: 1, parts: 3, secs: 1.8, mb: 9, memory: 210 });
  same(wsSummary(await x.state()), 'saved 2026-12-08 06:00: 3 products (1 new) in 3 parts, from weekly 2026-12-08 05:12 (1.8 s, 9 MB; 210 MB of memory)');
  for (let i = 0; i < 40; i++) { x.wait(10 * MIN); assert.match((await x.tick()).note, /nothing to do \(the newest reports are in\)/); }
  await x.report('srchTerm', 'daily'); x.wait(H); assert.match((await x.tick()).note, /nothing to do/);   // (not reports of this store)
  await x.report('weekly'); x.wait(20 * MIN); same([(await x.tick()).phase, x.runs], ['done', 2]);
  same([x.amazon.calls.length, x.t.services.mail.sentCount], [0, { logged: 0, sent: 0 }]);                // no Amazon call, no Apps Script, no mail
});

test('a page was first: nothing is written', async () => {
  const x = setup();
  await x.report('weekly'); x.wait(20 * MIN); x.next = () => made({ meta: null, parts: [], from: {}, n: 2 });
  assert.match((await x.tick()).note, /nothing newer than what is in the store: a page had saved it/);
  same([x.saves.log, x.store(), await x.names(), (await x.state()).phase], [[], sorted(OLD), ['weekly'], 'done']);
});

test('somebody is saving at that moment: nothing is written, and it looks again; never over a newer audit/weekly', async () => {
  const x = setup();
  await x.report('weekly'); x.wait(20 * MIN);
  x.next = () => { x.pages.docs.set('weeklyrows/1', { r: { B: row(7) } }); return made(); };             // a page's save arrives while the sums are made
  assert.match((await x.tick()).note, /somebody is saving these figures at this moment/);
  same([x.saves.log, (await x.state()).phase], [[], 'waiting']);
  x.next = null; x.wait(10 * MIN); same([(await x.tick()).phase, x.saves.log.length], ['done', 4]);
  // a page's whole save lands between the timer's own documents: its audit/weekly stays (the reports it asked Amazon for are named there)
  const y = setup(), theirs = { ...OLD['audit/weekly'], pending: [{ id: 'r1' }], saved: '2026-12-08T02:59:00.000Z' };
  await y.report('weekly'); y.wait(20 * MIN);
  y.saves.fail = p => { if (p === 'weeklyrows/2') y.pages.docs.set('audit/weekly', theirs); return null; };
  assert.match(await y.fail(), /somebody else saved these figures meanwhile, so audit\/weekly was left as it is/);
  same(y.pages.docs.get('audit/weekly'), theirs);
  y.saves.fail = null; y.wait(10 * MIN); same((await y.tick()).phase, 'done');
});

test('a save cut off at any document leaves the old stamps, and the next look saves all of it; six tries, then the next report', async () => {
  for (const at of ['weeklyrows/0', 'weeklyrows/1', 'weeklyrows/2', 'audit/weekly']) {
    const x = setup();
    await x.report('weekly'); x.wait(20 * MIN);
    x.saves.fail = p => (p === at ? 'the database went away' : null);
    assert.match(await x.fail(), /went away/, at);
    same([x.pages.docs.get('audit/weekly'), (await x.state()).phase], [OLD['audit/weekly'], 'failed']);
    x.saves.fail = null; x.wait(10 * MIN); await x.tick();
    same([x.store(), (await x.state()).lastError], [sorted(NEW), undefined]);
  }
  const x = setup();
  await x.report('weekly'); x.wait(20 * MIN); x.pages.fail = 'database down';
  for (let i = 0; i < WS_TRIES; i++) { assert.match(await x.fail(), /database down/); x.wait(10 * MIN); }
  assert.match((await x.tick()).note, /given up until the next report/);
  assert.match(wsSummary(await x.state()), /^nothing saved yet · last error \[2026-12-08 06:\d\d\] database down$/);
  x.pages.fail = null; same(x.store(), sorted(OLD));
  await x.report('sessions'); x.wait(20 * MIN); same((await x.tick()).phase, 'done');
});

test('an answer that is not whole is not saved; a save that does not read back is said', async () => {
  for (const bad of [{ parts: [] }, { n: 1 }, { n: 4 }, { parts: made().parts.slice(0, 2) }] as Partial<WeeklyRun>[]) {
    const x = setup();
    await x.report('weekly'); x.wait(20 * MIN); x.next = () => made(bad);
    assert.match(await x.fail(), /did not come out as it should, so nothing was saved/, JSON.stringify(bad).slice(0, 60));
    same(x.saves.log, []);
  }
  // the database answers "saved" and files it later (a busy moment): waited for. It never does: said, and saved again at the next look
  for (const [late, says] of [[3, ''], [99, 'does not read back the same']] as const) {
    const x = setup(), get = x.pages.get.bind(x.pages); let n = 0;
    x.pages.get = async p => (x.saves.log.includes(p) && n++ < late ? OLD['audit/weekly'] : get(p));
    await x.report('weekly'); x.wait(20 * MIN);
    assert.ok((await x.fail()).includes(says) && (says !== '' || n > late), says);
  }
});

test('a document that the database took and never filed: the old audit/weekly goes back, and the next look saves the whole night again', async () => {
  const lose = (x: ReturnType<typeof setup>, at: string, times: number) => { const put = x.saves.save.bind(x.saves); let n = 0; x.saves.save = async (p, v) => { if (p === at && n++ < times) { x.saves.log.push(p + ' (lost)'); return; } await put(p, v); }; };
  for (const at of ['weeklyrows/0', 'weeklyrows/1', 'weeklyrows/2', 'audit/weekly']) {      // (weeklyrows/2: a new one, so there is none to read)
    const x = setup(); lose(x, at, 1);
    await x.report('weekly'); x.wait(20 * MIN);
    assert.match(await x.fail(), /does not read back the same, so the old audit\/weekly was put back; all of it is saved again at the next look/, at);
    same([x.pages.docs.get('audit/weekly'), (await x.state()).phase, x.saves.log.length], [OLD['audit/weekly'], 'failed', 5]);
    x.wait(10 * MIN); await x.tick();                                                       // no newer report: what the error promised
    same([x.store(), (await x.state()).phase, (await x.state()).lastError, x.saves.log.length], [sorted(NEW), 'done', undefined, 9]);
  }
  // one that is never filed, however often: six tries, and the old stamps are left for the first page of the day
  const x = setup(); lose(x, 'weeklyrows/1', 99);
  await x.report('weekly'); x.wait(20 * MIN);
  for (let i = 0; i < WS_TRIES; i++) { assert.match(await x.fail(), /does not read back/); x.wait(10 * MIN); }
  assert.match((await x.tick()).note, /given up until the next report/);
  same(x.pages.docs.get('audit/weekly'), OLD['audit/weekly']);
  // somebody else's save is never put back
  const y = setup(), theirs = { ...OLD['audit/weekly'], saved: '2026-12-08T02:59:00.000Z' }, get = y.pages.get.bind(y.pages); lose(y, 'weeklyrows/1', 1);
  y.pages.get = async p => { if (y.saves.log.includes('audit/weekly')) y.pages.docs.set('audit/weekly', theirs); return get(p); };
  await y.report('weekly'); y.wait(20 * MIN);
  assert.match(await y.fail(), /somebody else saved these figures meanwhile/);
  same([y.pages.docs.get('audit/weekly'), y.saves.log.length], [theirs, 4]);
});

test('what it hands over: the store as it was read and the three reports, nothing else', async () => {
  const x = setup(), ans = wsAnswer_(x.d, { meta: OLD['audit/weekly'], rows: [{ id: '0', data: 1 }] });
  await x.report(...WS_READS, 'daily');
  same([await ans('doc', 'audit/weekly'), await ans('list', 'weeklyrows'), await ans('cache', 'sessions')], [JSON.stringify(OLD['audit/weekly']), '[{"id":"0","data":1}]', '{"at":"x"}']);
  for (const [what, name] of [['cache', 'daily'], ['doc', 'audit/costs'], ['doc', 'weeklyrows/0'], ['doc', 'perms/a@b.c'], ['list', 'adsActions'], ['stock', 'SP']] as const) await assert.rejects(ans(what, name), /does not need/, name);
});

test('the save goes through the ERP\'s own function, as the page\'s does, one document a call; no other document, nothing deleted', async () => {
  const asked: J[] = []; let answer: J = { data: 1, error: null };
  const db = { schema: (s: string) => ({ rpc: async (fn: string, args: J) => { asked.push([s, fn, args]); return answer; } }) } as unknown as Db, s = new SupabaseWeeklySaveStore(db);
  await s.save('weeklyrows/12', { r: {} });
  const { t, ...change } = asked[0][2].p_changes[0];
  same([asked.length, asked[0][0], asked[0][1], asked[0][2].p_changes.length, change, asked[0][2].p_screen], [1, 'core', 'rt_save', 1, { k: 'put', p: 'fs/weeklyrows/12', v: { r: {} } }, 'sellora server weeksave']);
  assert.match(t, /^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
  answer = { data: null, error: { message: 'rt_save: not saved' } }; await assert.rejects(s.save('audit/weekly', { n: 1 }), /saving audit\/weekly: rt_save: not saved/);
  answer = { data: 0, error: null }; await assert.rejects(s.save('audit/weekly', { n: 1 }), /took 0 changes instead of 1/);
  asked.length = 0;
  const memory = new MemoryWeeklySaveStore(new MemoryPageDocsStore());
  for (const p of ['audit/weeklylog', 'audit/costs', 'weeklyrows', 'weeklyrows/', 'weeklyrows/01', 'weeklyrows/1/r', 'weeklyrows/x', 'fs/audit/weekly', 'perms/a@b.c', 'config/api', '']) for (const st of [s, memory]) await assert.rejects(st.save(p, { a: 1 }), /not one of its documents/, p);
  for (const v of [null, [], 'x', undefined]) for (const st of [s, memory]) await assert.rejects(st.save('audit/weekly', v as never), /nothing to save/);
  same([asked, memory.log, Object.getOwnPropertyNames(SupabaseWeeklySaveStore.prototype).sort(), WEEKLY_DOC.test('audit/weekly')], [[], [], ['constructor', 'save'], true]);
});

test('off until its name is in MIRROR_SKIP; a run by hand then does everything but the save; the docs and the files say so', async () => {
  same([[...WEEK_SAVE_CACHES], liveCheck(WEEK_SAVE_TIMER.writes, [], []).missing, WEEK_SAVE_TIMER.waiting([])], [['weekSaved'], ['weekSaved'], []]);
  same(ADS_TIMERS.filter(t => t !== WEEK_SAVE_TIMER && t.writes.includes('weekSaved')).map(t => t.name), []);
  const planned = (skip: string[]) => {
    const t = timers13(new Amazon13(), { env: { MIRROR_SKIP: skip.join(',') } });
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip, logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    return [...sch.planned.keys()].filter(k => ADS_TIMERS.some(a => a.name === k));
  };
  same([planned([]), planned(['adTodayList', 'adReadyWords']), planned(['weekSaved'])], [[], ['today'], ['weeksave']]);
  same(timerMissing(WEEK_SAVE_TIMER, timers13(new Amazon13(), { env: { SP_ADS_REFRESH_TOKEN: '', CPC_REFRESH_TOKEN: '' } }).services), []);   // the database alone
  const x = setup({ live: false });
  await x.report('weekly'); x.wait(20 * MIN); const r = await x.tick();
  same([r.phase, r.docs, r.products, x.saves.log, x.store(), await x.names(), await x.t.services.props!.getProperty(WS_KEY)], ['done', 0, 3, [], sorted(OLD), ['side_weekSaved', 'weekly'], null]);
  assert.match(wsSummary(await x.state()), /^looked \(nothing saved\) 2026-12-08 05:50: 3 products \(1 new\) in 3 parts/);
  await wsReset(x.d); x.runs = 0; await x.tick(); same([x.runs, (await x.state()).reset], [1, undefined]);
  const out: string[] = [];
  await adsByHand(x.t.services, ['status'], { out: l => { out.push(l); } }, { now: x.t.clock.now });
  assert.ok(out.some(l => /^weeksave: WAITING.*not in MIRROR_SKIP: weekSaved/.test(l)), out.join('\n'));
  const text = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.match(text('docs/fill-listing.md'), /MIRROR_SKIP=\.\*\/&,weekSaved\//);
  assert.ok(text('CLAUDE.md').includes('`weekSaved`'));
  assert.ok(WS_READS.every(n => new RegExp('\\b' + n + ': \\[').test(/^const REPORTS = .*$/m.exec(text('frontend/scripts/night-weekly.js'))![0])));   // the page's side names the same three
});
