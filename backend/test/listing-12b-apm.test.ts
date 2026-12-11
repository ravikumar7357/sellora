/* BATCH 12b (Vansh): apmTick — the daily read of every A+ document's modules (AplusModules.gs). Each case runs the OLD
 * .gs itself (a sandbox: listing-12v-standin.ts gsBox) and Sellora's port tick after tick on the same Amazon plan, clock
 * and tabs, and compares APM_STATE, both lmAplus_Mods_<b> tabs and the calls after every tick. Then what is Sellora's own:
 * live or side, the side-run gate, the by-hand command, the lease, the read-only list. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ADS_TIMERS, adsJobs } from '../src/modules/ads/timers/jobs.ts';
import { APM_BUDGET_MS, APM_GAP_MS, APM_HOUR, APM_KEY, APM_TIMER, APM_TRIES, APM_WRITES, apmNeeds, apmNow, apmPath_, apmSummary, apmTick } from '../src/modules/listing/timers/apm.ts';
import { SIDE_BATCHES, SIDE_IGNORE, SIDE_IGNORE_OF } from '../../tools/parity.ts';
import { Clock, MIN, runsOf, type J } from './ads-13-standin.ts';
import { Amazon12v, Aplus12v, IST, MARKET, aplusDoc, gsBox, tabOf, timers12v, type AplusPlan } from './listing-12v-standin.ts';

const DAY = '2026-12-08';
const same = (actual: unknown, expected: unknown, msg?: string) => assert.equal(JSON.stringify(actual), JSON.stringify(expected), msg);
const HEAD = 'STANDARD_HEADER_IMAGE_TEXT', TABLE = 'STANDARD_COMPARISON_TABLE', TEXT = 'STANDARD_TEXT';
/** lmMeta's A+ part: each brand's tab and when its A+ read was written. */
const metaOf = (at: Record<string, string>): J => ({ v: 3, aplus: Object.fromEntries(Object.entries(at).map(([b, t]) => [b, { tab: 'lmAplus_' + b, at: t, n: 1 }])) });
/** An A+ read's tab: its documents (apmTick only uses the keys). */
const aTab = (b: string, keys: string[]): J => ({ b, at: DAY + ' 13:20', docs: Object.fromEntries(keys.map(k => [k, { st: 'APPROVED', asins: ['B0' + b] }])) });
const path = (b: string, k: string) => b + ' GET /aplus/2020-11-01/contentDocuments/' + encodeURIComponent(k) + '?marketplaceId=' + MARKET + '&includedDataSet=CONTENTS';

interface Tick { at: number; reset?: boolean; set?: Record<string, J> }
interface Scn { lm: Record<string, J>; state?: J; plan: () => AplusPlan; latencyMs?: number; ticks: Tick[] }
interface Shot { st: J; SP: J; CPC: J; calls: string[]; now: number }

/** The .gs and the port, tick after tick: the same tabs, state, clock and Amazon plan. Each tick's APM_STATE, both tabs,
 *  the calls so far and the clock afterwards must be the same on both sides. → the port's shots and its services. */
async function both(s: Scn): Promise<{ shots: Shot[]; t: ReturnType<typeof timers12v> }> {
  // the old .gs
  const gClock = new Clock(0), gAmazon = new Aplus12v(s.plan());
  const box = gsBox({ files: ['AplusModules.gs'], clock: gClock, sp: (b, m, p) => gAmazon.answer(b, m, p), latencyMs: s.latencyMs ?? 0 });
  for (const [k, v] of Object.entries(s.lm)) box.lm.set(k, JSON.stringify(v));
  if (s.state) box.props.set(APM_KEY, JSON.stringify(s.state));
  const gs: Shot[] = [];
  for (const k of s.ticks) {
    gClock.t = k.at;
    for (const [n, v] of Object.entries(k.set ?? {})) box.lm.set(n, JSON.stringify(v));
    if (k.reset) box.ctx.apmNow(); else box.ctx.apmTick();                    // apmNow = the reset, then a tick
    gs.push({ st: JSON.parse(box.props.get(APM_KEY) ?? '{}'), SP: tabOf(box.lm, 'lmAplus_Mods_SP'), CPC: tabOf(box.lm, 'lmAplus_Mods_CPC'), calls: [...box.calls], now: gClock.t });
  }
  // Sellora's port
  const clock = new Clock(0), amazon = new Amazon12v();
  amazon.aplus = new Aplus12v(s.plan());
  amazon.latencyMs = s.latencyMs ?? 0;
  const t = timers12v({ clock, amazon });
  const docs = t.services.cacheDocs!, props = t.services.props!;
  for (const [k, v] of Object.entries(s.lm)) await docs.write('lm', k, v);
  if (s.state) await props.setProperty(APM_KEY, JSON.stringify(s.state));
  const ours: Shot[] = [];
  for (const k of s.ticks) {
    clock.t = k.at;
    for (const [n, v] of Object.entries(k.set ?? {})) await docs.write('lm', n, v);
    const d = t.deps(false);
    if (k.reset) await apmNow(d);
    await apmTick(d);
    ours.push({ st: JSON.parse((await props.getProperty(APM_KEY)) ?? '{}'), SP: await docs.read('lm', 'lmAplus_Mods_SP'), CPC: await docs.read('lm', 'lmAplus_Mods_CPC'),
      calls: amazon.spLines(), now: clock.t });
  }
  ours.forEach((o, i) => same(o, gs[i], 'tick ' + (i + 1) + ' (' + new Date(s.ticks[i]!.at).toISOString() + ') differs from the .gs'));
  return { shots: ours, t };
}

const NORMAL = (): Scn => ({
  lm: { lmMeta: metaOf({ SP: DAY + ' 13:20', CPC: DAY + ' 13:25' }), lmAplus_SP: aTab('SP', ['D1', 'D2', 'a b/c?d']), lmAplus_CPC: aTab('CPC', ['C1']) },
  plan: () => (b, k) => (b === 'SP' ? aplusDoc(k === 'D1' ? [HEAD, TABLE, TEXT] : [HEAD], k === 'D2' ? 'BRAND_STORY' : '', 'EBC') : aplusDoc([TEXT, TEXT], '', 'EMC')),
  ticks: [{ at: IST('13:45') }, { at: IST('14:00') }, { at: IST('14:15') }],
});

test('the constants are AplusModules.gs\'s: from 14:00, 150 ms between calls, 4.5 minutes a tick, 3 tries, APM_STATE', () => {
  const g = gsBox({ files: ['AplusModules.gs'], clock: new Clock(IST('14:00')) }).ctx;
  same([APM_HOUR, APM_GAP_MS, APM_BUDGET_MS, APM_TRIES, APM_KEY], [g.APM_HOUR, g.APM_GAP_MS, g.APM_BUDGET_MS, g.APM_TRIES, g.APM_STATE]);
  same(APM_WRITES, ['SP', 'CPC'].map(b => g.apmTab_(b)));
});

test('a normal day, both brands: nothing before 14:00; at 14:00 every document of both brands is read once; then nothing more today — the same as the .gs, tick by tick', async () => {
  const { shots } = await both(NORMAL());
  same(shots[0]!.calls, [], 'before 14:00: no call');
  same(shots[0]!.SP, null);
  same(shots[1]!.calls, [path('SP', 'D1'), path('SP', 'D2'), path('SP', 'a b/c?d'), path('CPC', 'C1')]);
  same(shots[2]!.calls, shots[1]!.calls, 'today\'s read is done: no call at 14:15');
  const sp = shots[1]!.SP, cpc = shots[1]!.CPC;
  same([sp.b, sp.v, sp.at, sp.ok, sp.partial, sp.calls, sp.failed, sp.nDocs], ['SP', 1, DAY + ' 14:00', true, false, 3, 0, 3]);
  same(Object.keys(sp), ['b', 'v', 'at', 'atMs', 'ok', 'partial', 'calls', 'failed', 'nDocs', 'docs'], 'the tab\'s fields, in the old order');
  same(Object.keys(sp.docs.D1), ['n', 'ty', 'sub', 'ct', 'at']);
  same([sp.docs.D1.n, sp.docs.D1.ty, sp.docs.D1.sub, sp.docs.D1.ct], [3, [HEAD, TABLE, TEXT], '', 'EBC']);
  same([sp.docs.D2.sub, cpc.docs.C1.ct, cpc.docs.C1.n, cpc.nDocs], ['BRAND_STORY', 'EMC', 2, 1]);
  const st = shots[1]!.st;
  same([st.day, st.ask, st.run], [DAY, false, null]);
  same(st.last.B.SP, { i: 3, calls: 3, fail: 0, t: 0, done: true });
});

test('empty: a brand whose A+ read has no document gets an empty tab; a brand with no A+ read is skipped (no tab); no lmMeta at all → the day is done with no call', async () => {
  const { shots } = await both({
    lm: { lmMeta: metaOf({ SP: DAY + ' 13:20' }), lmAplus_SP: aTab('SP', []) },
    plan: () => () => undefined,
    ticks: [{ at: IST('14:00') }],
  });
  same(shots[0]!.calls, []);
  same([shots[0]!.SP.nDocs, shots[0]!.SP.partial, shots[0]!.SP.docs, shots[0]!.CPC], [0, false, {}, null]);
  same(shots[0]!.st.last.B.CPC, { i: 0, calls: 0, fail: 0, t: 0, done: true, skip: 'no A+ read for this brand' });
  const none = await both({ lm: {}, plan: () => () => undefined, ticks: [{ at: IST('14:00') }, { at: IST('14:15') }] });
  same([none.shots[0]!.st.day, none.shots[0]!.SP, none.shots[0]!.calls], [DAY, null, []]);
  // an A+ read whose tab is not there (lmMeta names it): no document, an empty tab
  const gone = await both({ lm: { lmMeta: metaOf({ CPC: DAY + ' 13:20' }) }, plan: () => () => undefined, ticks: [{ at: IST('14:00') }] });
  same([gone.shots[0]!.CPC.nDocs, gone.shots[0]!.CPC.b], [0, 'CPC']);
});

test('today\'s A+ read is not there yet: the brand waits (no call, no tab) and is read on the tick after it arrives; the other brand does not wait for it', async () => {
  const s = NORMAL();
  s.lm.lmMeta = metaOf({ SP: DAY + ' 13:20', CPC: '2026-12-07 13:25' });
  s.ticks = [{ at: IST('14:00') }, { at: IST('14:15') }, { at: IST('14:30'), set: { lmMeta: metaOf({ SP: DAY + ' 13:20', CPC: DAY + ' 14:20' }) } }, { at: IST('14:45') }];
  const { shots } = await both(s);
  same([shots[0]!.calls.length, shots[0]!.CPC, shots[0]!.st.day, shots[0]!.st.run.B.SP.done], [3, null, undefined, true]);
  same(shots[1]!.calls.length, 3, 'SP is done, CPC still waits');
  same([shots[2]!.calls.length, shots[2]!.CPC.nDocs, shots[2]!.st.day], [4, 1, DAY]);
  same(shots[3]!.calls.length, 4);
});

test('errors, as the .gs: a 404 removes the document; a 500 is tried on 3 ticks, then given up and the LAST read\'s answer stays; a 429 ends the tick (after limgSp_\'s own 3 retries); documents no longer in the A+ read go', async () => {
  const old = (n: number) => ({ n, ty: Array(n).fill(TEXT), sub: '', ct: 'EBC', at: 111 });
  const { shots } = await both({
    lm: {
      lmMeta: metaOf({ SP: DAY + ' 13:20' }), lmAplus_SP: aTab('SP', ['GONE', 'BAD', 'BUSY', 'OK']),
      lmAplus_Mods_SP: { b: 'SP', v: 1, at: '2026-12-07 14:00', atMs: 5, ok: true, partial: false, calls: 9, failed: 0, nDocs: 4, docs: { GONE: old(1), BAD: old(2), OK: old(3), LEFT: old(4) } },
    },
    plan: () => (_b, k, n) => (k === 'GONE' ? 404 : k === 'BAD' ? 500 : k === 'BUSY' ? (n < 5 ? 429 : aplusDoc([HEAD])) : aplusDoc([HEAD, TABLE])),
    ticks: [0, 15, 30, 45, 60].map(m => ({ at: IST('14:00') + m * MIN })),
  });
  // tick 1: GONE is removed, BAD fails once and the tick stops there
  same([shots[0]!.st.run.B.SP, shots[0]!.SP.partial, shots[0]!.SP.at, shots[0]!.SP.atMs, Object.keys(shots[0]!.SP.docs)],
    [{ i: 1, calls: 2, fail: 0, t: 1, done: false, err: 'document BAD failed (500) — trying again next tick' }, true, '2026-12-07 14:00', 5, ['BAD', 'OK', 'LEFT']]);
  // tick 3: BAD given up (its old answer stays), then BUSY: 429 four times (limgSp_'s loop) ends the tick
  same([shots[2]!.st.run.B.SP.fail, shots[2]!.st.run.B.SP.i, shots[2]!.st.run.B.SP.err], [1, 2, 'Amazon asked us to slow down — next tick']);
  same(shots[2]!.calls.filter(c => c === path('SP', 'BUSY')).length, 4);
  // tick 4: BUSY answers (its 6th ask), OK is read; the day is done; LEFT (not in the A+ read any more) goes
  const end = shots[3]!.SP;
  same([Object.keys(end.docs), end.docs.BAD, end.docs.OK.n, end.failed, end.partial, end.at, end.nDocs], [['BAD', 'BUSY', 'OK'], old(2), 2, 1, false, DAY + ' 14:45', 3]);
  same([shots[3]!.st.day, shots[4]!.calls.length], [DAY, shots[3]!.calls.length]);
});

test('the 4.5-minute budget: a tick stops with 20 s left and writes a PARTIAL tab that keeps the old time; the next brand is not started with under 30 s; the next tick goes on where it stopped', async () => {
  const keys = Array.from({ length: 40 }, (_, i) => 'D' + i);
  const { shots } = await both({
    lm: { lmMeta: metaOf({ SP: DAY + ' 13:20', CPC: DAY + ' 13:20' }), lmAplus_SP: aTab('SP', keys), lmAplus_CPC: aTab('CPC', ['C1']) },
    plan: () => () => aplusDoc([HEAD]),
    latencyMs: 10_000,
    ticks: [{ at: IST('14:00') }, { at: IST('14:15') }],
  });
  const a = shots[0]!;
  assert.ok(a.now - IST('14:00') <= APM_BUDGET_MS, 'a tick never works past its budget');
  same([a.SP.partial, a.SP.at, a.SP.atMs, a.CPC, a.st.day], [true, '', 0, null, undefined]);
  assert.ok(a.st.run.B.SP.i > 20 && a.st.run.B.SP.i < 40);
  same([shots[1]!.SP.partial, shots[1]!.SP.nDocs, shots[1]!.CPC.nDocs, shots[1]!.st.day, shots[1]!.calls.length], [false, 40, 1, DAY, 41]);
});

test('--reset = apmNow: reads today\'s modules again whatever the hour and whatever the A+ read\'s day; odd answers (no module list, an empty module, no document) are read as the .gs reads them', async () => {
  const { shots } = await both({
    lm: { lmMeta: metaOf({ SP: '2026-12-06 13:20' }), lmAplus_SP: aTab('SP', ['A', 'B', 'C']) },
    state: { day: DAY, last: { day: DAY, B: {} } },
    plan: () => (_b, k) => (k === 'A' ? { contentType: 'EBC' } : k === 'B' ? aplusDoc([HEAD, null]) : {}),
    ticks: [{ at: IST('10:00') }, { at: IST('10:05'), reset: true }, { at: IST('10:20') }],
  });
  same(shots[0]!.calls, [], 'done for today: nothing');
  same(shots[1]!.calls.length, 3);
  same([shots[1]!.SP.docs.A, shots[1]!.SP.docs.B.ty, shots[1]!.SP.docs.C.n, shots[1]!.st.ask, shots[1]!.st.day], [{ n: 0, ty: [], sub: '', ct: 'EBC', at: IST('10:05') }, [HEAD, ''], 0, false, DAY]);
  same(shots[2]!.calls.length, 3);
});

test('Amazon cannot be reached: the tick fails (as the .gs throws) and APM_STATE is left as it was', async () => {
  const s = NORMAL();
  const t = timers12v({ clock: new Clock(IST('14:00')) });
  for (const [k, v] of Object.entries(s.lm)) await t.services.cacheDocs!.write('lm', k, v);
  t.amazon.down = true;
  const run = await t.services.runner.runJob('apm', () => apmTick(t.deps(false)), { leaseMs: APM_TIMER.leaseMs });
  same([run.status, await t.services.props!.getProperty(APM_KEY), await t.services.cacheDocs!.read('lm', 'lmAplus_Mods_SP')], ['failed', null, null]);
  const box = gsBox({ files: ['AplusModules.gs'], clock: new Clock(IST('14:00')), down: true });
  for (const [k, v] of Object.entries(s.lm)) box.lm.set(k, JSON.stringify(v));
  assert.throws(() => box.ctx.apmTick(), /Address unavailable/);
  same(box.props.get(APM_KEY), undefined);
});

/* ============================== Sellora's own: the timer, live or side ============================== */

const io = () => { const lines: string[] = []; return { lines, out: (l: string) => { lines.push(l); } }; };
/** Services with the normal day's tabs in the Listing cache (the mirror's copy) and its Amazon plan. */
async function ready(o: { env?: Record<string, string>; at?: string } = {}) {
  const s = NORMAL(), amazon = new Amazon12v();
  amazon.aplus = new Aplus12v(s.plan());
  const t = timers12v({ clock: new Clock(IST(o.at ?? '14:30')), amazon, ...(o.env ? { env: o.env } : {}) });
  for (const [k, v] of Object.entries(s.lm)) await t.services.cacheDocs!.write('lm', k, v);
  return t;
}
/** What Apps Script's ?cache= answers: its lmMeta and its module tabs. */
const appsDone = (t: Awaited<ReturnType<typeof ready>>, o: { partial?: boolean; at?: string } = {}) => {
  t.amazon.appsCaches.lmMeta = metaOf({ SP: DAY + ' 13:20', CPC: DAY + ' 13:25' });
  for (const b of ['SP', 'CPC']) t.amazon.appsCaches['lmAplus_Mods_' + b] = { b, v: 1, at: o.at ?? DAY + ' 14:05', partial: !!o.partial, docs: {} };
};

test('the timer: apm is in the timers\' list — every 15 minutes, lease job:apm of 7 minutes, APM_STATE, its two caches; live only when both are in MIRROR_SKIP; it needs no Ads login', async () => {
  assert.ok(ADS_TIMERS.includes(APM_TIMER));
  same([APM_TIMER.name, APM_TIMER.schedule, APM_TIMER.leaseMs, APM_TIMER.stateKey, APM_TIMER.writes], ['apm', { everyMinutes: 15 }, 7 * MIN, 'APM_STATE', ['lmAplus_Mods_SP', 'lmAplus_Mods_CPC']]);
  same(liveCheck(APM_TIMER.writes, ['lmAplus_Mods_SP'], APM_TIMER.waiting([])), { live: false, missing: ['lmAplus_Mods_CPC'], waiting: [] });
  same(liveCheck(APM_TIMER.writes, ['lmAplus_Mods_CPC', 'lmAplus_Mods_SP'], APM_TIMER.waiting([])).live, true);
  const t = await ready({ env: { SP_ADS_CLIENT_ID: '', CPC_ADS_REFRESH_TOKEN: '' } });
  same(apmNeeds(t.services), [], 'no Ads login needed');
  const job = adsJobs(t.services).find(j => ('name' in j ? j.name : j.skipped) === 'apm')!;
  assert.ok('name' in job && job.schedule && job.leaseMs === 7 * MIN);
  const noCpc = await ready({ env: { CPC_REFRESH_TOKEN: '' } });
  same(apmNeeds(noCpc.services), ['CPC_REFRESH_TOKEN']);
  same(adsJobs(noCpc.services).find(j => 'skipped' in j && j.skipped === 'apm'), { skipped: 'apm', missing: ['CPC_REFRESH_TOKEN'] });
  same(apmSummary({}), 'A+ modules: not finished yet');
  same(apmSummary({ day: DAY, last: { B: { SP: { i: 1 } } } }), 'A+ modules: last finished day ' + DAY + ' · last run: {"SP":{"i":1}}');
});

test('a SIDE run (not in MIRROR_SKIP): it writes side_ copies and side_APM_STATE only, never a real name; it READS the real lmMeta and A+ read (never a side_ copy); its first read starts from the mirror\'s module tab', async () => {
  const t = await ready();
  const docs = t.services.cacheDocs!, props = t.services.props!;
  // a side lmTick's own copies must never be what apm reads
  await docs.write('main', 'side_lmMeta', metaOf({ SP: DAY + ' 13:20' }));
  await docs.write('main', 'side_lmAplus_SP', aTab('SP', ['WRONG']));
  // the mirror's module tab: a document Amazon now fails on keeps the mirror's answer in the side copy
  const mirror = { b: 'SP', v: 1, at: '2026-12-07 14:00', atMs: 1, ok: true, partial: false, calls: 3, failed: 0, nDocs: 1, docs: { D2: { n: 7, ty: [], sub: '', ct: 'EBC', at: 1 } } };
  await docs.write('lm', 'lmAplus_Mods_SP', mirror);
  t.amazon.aplus = new Aplus12v((b, k) => (k === 'D2' ? 500 : aplusDoc([HEAD], '', b)));
  appsDone(t);
  const o = io();
  let code = 0;
  for (let i = 0; i < 3; i++) { code = await adsByHand(t.services, ['apm'], o, { now: t.clock.now }); t.clock.t += 15 * MIN; }
  same(code, 0);
  assert.match(o.lines[0]!, /^apm: SIDE RUN — writes side_ copies only \(side_apm, side_APM_STATE\), never a real name\. Not live: not in MIRROR_SKIP: lmAplus_Mods_SP, lmAplus_Mods_CPC\.$/);
  assert.ok(o.lines.some(l => l.includes('Apps Script\'s A+ module read for ' + DAY + ' is done')));
  assert.ok(o.lines.some(l => /^tick 1: ok .* wrote side_lmAplus_Mods_SP$/.test(l)), o.lines.join('\n'));
  const side = await docs.read('main', 'side_lmAplus_Mods_SP') as J;
  same([Object.keys(side.docs), side.docs.D2.n, side.failed, side.partial], [['D1', 'D2', 'a b/c?d'], 7, 1, false]);
  same((await docs.read('main', 'side_lmAplus_Mods_CPC') as J).nDocs, 1);
  same(await docs.read('lm', 'lmAplus_Mods_SP'), mirror, 'the real tab is the mirror\'s, untouched');
  same(await docs.read('lm', 'lmAplus_Mods_CPC'), null);
  same([await props.getProperty('APM_STATE'), JSON.parse((await props.getProperty('side_APM_STATE'))!).day], [null, DAY]);
  assert.ok(!t.amazon.spLines().some(l => l.includes('WRONG')), 'the side_ A+ read is never used');
  same([...new Set(runsOf(t.jobLog).map(r => r.job))], ['side_apm']);
});

test('the side-run gate: refused until Apps Script\'s module read of today is done — no tab yet, a partial tab, yesterday\'s tab, an unreadable lmMeta; a brand with no A+ read there is not waited for', async () => {
  const refused = async (set: (t: Awaited<ReturnType<typeof ready>>) => void, why: RegExp) => {
    const t = await ready(), o = io();
    set(t);
    same(await adsByHand(t.services, ['apm'], o, { now: t.clock.now }), 2);
    assert.match(o.lines.at(-1)!, why);
    same(t.amazon.spLines(), [], 'refused: no Amazon call');
  };
  await refused(t => { t.amazon.appsCaches.lmMeta = metaOf({ SP: DAY + ' 13:20' }); }, /^Refused: Apps Script's A\+ module read for 2026-12-08 is not done yet \(lmAplus_Mods_SP not there yet; CPC has no A\+ read/);
  await refused(t => appsDone(t, { partial: true }), /not done yet \(lmAplus_Mods_SP read 2026-12-08 14:05, partial;/);
  await refused(t => appsDone(t, { at: '2026-12-07 14:05' }), /not done yet \(lmAplus_Mods_SP read 2026-12-07 14:05;/);
  await refused(() => undefined, /^Refused: Apps Script's lmMeta could not be read \(nothing cached for "lmMeta" yet\)/);
  const t = await ready();
  t.amazon.appsCaches.lmMeta = metaOf({ CPC: DAY + ' 13:25' });
  t.amazon.appsCaches.lmAplus_Mods_CPC = { at: DAY + ' 14:02', partial: false };
  same(await APM_TIMER.appsScriptDone({ url: t.config.APPS_SCRIPT_URL!, apiKey: 'k', fetch: t.services.fetch }, t.deps(true)),
    { done: true, why: 'Apps Script\'s A+ module read for ' + DAY + ' is done (SP has no A+ read (skipped there too); lmAplus_Mods_CPC read ' + DAY + ' 14:02)' });
  same(t.amazon.calls.filter(c => c.api === 'apps').map(c => c.path), ['?key=…&cache=lmMeta', '?key=…&cache=lmAplus_Mods_CPC'], 'Apps Script is only READ (?cache=)');
});

test('LIVE (both names in MIRROR_SKIP): a run writes the REAL tabs in the Listing cache store and APM_STATE; --reset reads again; a held lease skips the tick', async () => {
  const t = await ready({ env: { MIRROR_SKIP: 'lmAplus_Mods_SP, lmAplus_Mods_CPC' } });
  const docs = t.services.cacheDocs!, o = io();
  same(await adsByHand(t.services, ['apm', '--until-done'], o, { now: t.clock.now }), 0);
  same(o.lines[0], 'apm: LIVE — every cache it writes is in MIRROR_SKIP; this writes the REAL caches.');
  assert.ok(o.lines.includes('The pass is done.'));
  same([(await docs.read('lm', 'lmAplus_Mods_SP') as J).nDocs, (await docs.read('lm', 'lmAplus_Mods_CPC') as J).nDocs, await docs.read('main', 'side_lmAplus_Mods_SP')], [3, 1, null]);
  same(JSON.parse((await t.services.props!.getProperty('APM_STATE'))!).day, DAY);
  same(t.amazon.calls.filter(c => c.api === 'apps'), [], 'a live run does not ask Apps Script');
  const before = t.amazon.spLines().length;
  const again = io();
  same(await adsByHand(t.services, ['apm'], again, { now: t.clock.now }), 0);
  same(t.amazon.spLines().length, before, 'done for today');
  same(await adsByHand(t.services, ['apm', '--reset'], again, { now: t.clock.now }), 0);
  assert.ok(again.lines.includes('Reset — the next tick starts a fresh pass.'));
  same(t.amazon.spLines().length, before + 4, '--reset reads every document again');
  // the scheduler's job: the real names, through the runner's lease job:apm
  const job = adsJobs(t.services, t.log, t.clock.now).find(j => 'name' in j && j.name === 'apm') as { run: () => Promise<J> };
  const lease = await t.leases.tryLock('job:apm', 60_000);
  const skipped = await t.services.runner.runJob('apm', job.run, { leaseMs: APM_TIMER.leaseMs });
  same(skipped.status, 'skipped');
  await t.leases.release(lease!);
  same((await t.services.runner.runJob('apm', job.run, { leaseMs: APM_TIMER.leaseMs })).status, 'ok');
});

test('READ-ONLY: every Amazon call apm makes is a GET of getContentDocument (on the read-only list), sent with AMAZON_WRITES = 0; parity compares both tabs through their side copies', async () => {
  const t = await ready();
  same(t.config.AMAZON_WRITES, '0');
  await apmTick(t.deps(false));
  const sp = t.amazon.calls.filter(c => c.api === 'sp');
  same(sp.length, 4);
  for (const c of sp) {
    same(c.method, 'GET');
    same(knownRead(c.method, c.path), 'getContentDocument (A+)', c.path);
    same(isSpWrite(c.method, c.path), false);
  }
  same(apmPath_(t.deps(false), 'SP', 'a b/c?d'), '/aplus/2020-11-01/contentDocuments/a%20b%2Fc%3Fd?marketplaceId=' + MARKET + '&includedDataSet=CONTENTS');
  same(knownRead('GET', apmPath_(t.deps(false), 'CPC', 'X')), 'getContentDocument (A+)');
  same(SIDE_BATCHES['batch-12b'], ['lmAplus_Mods_SP', 'lmAplus_Mods_CPC']);
  for (const n of SIDE_BATCHES['batch-12b']!) same(SIDE_IGNORE_OF[n], ['atMs', 'calls']);
  assert.ok(SIDE_IGNORE.includes('at'), 'each document\'s read time and the tab\'s time are ignored');
});
