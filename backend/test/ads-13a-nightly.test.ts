/* Batch 13a: the nightly (Nightly.gs nightlyTick: weekly → adsAsk → adsGet → sess), run as a SIDE RUN by hand and tick by
 * tick, with the stand-in Amazon and a fake clock (test/ads-13-standin.ts). No real Amazon, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storeOf } from '../src/core/gas/cache-doc.ts';
import { isAdsWrite, isSpWrite, knownAdsRead, ADS_REPORT_TYPES_READ, SP_REPORT_TYPES_READ } from '../src/core/amazon/writes.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { NIGHTLY_TIMER } from '../src/modules/ads/timers/jobs.ts';
import {
  NIGHTLY_PHASES, nightlyRedoAds, nightlyReset, nightlyTick, nightlyWaiting, nState_, nSaveState_, type NightlyPhase,
} from '../src/modules/ads/timers/nightly.ts';
import { adStateAll_, adStateLetter_ } from '../src/modules/ads/timers/wide.ts';
import { weeklyKeys_ } from '../src/modules/ads/weekly.ts';
import { order, ordersOf, same } from './ads-standin.ts';
import { Amazon13, asin, MIN, runsOf, sku, timers13, type J } from './ads-13-standin.ts';

const SIDE_WRITES = NIGHTLY_TIMER.writes.filter(n => n !== 'daily');
const TODAY = '2026-12-08';

/** Apps Script's sessHave: every finished week of the 26 held as "no data" (2), so a pass asks only the current week. */
function allWeeksHeld(weeks: string[], but: string[] = []): Record<string, number> {
  const have: Record<string, number> = {};
  for (const w of weeks.slice(0, -1)) for (const b of ['SP', 'CPC']) if (!but.includes(b + '|' + w)) have[b + '|' + w] = 2;
  return have;
}

const orders = () => ordersOf([
  order('SP', '2026-11-30', 'o1', asin('SP'), 2, 40), order('SP', '2026-12-02', 'o2', asin('SP'), 1, 20.5),
  order('CPC', '2026-12-01', 'o3', asin('CPC'), 3, 60),
]);

test('nightly, side run by hand: a whole pass, both brands — weekly → adsAsk → adsGet → sess → done; only side_ copies; reads only', async () => {
  const amazon = new Amazon13();
  const t = timers13(amazon, { orders: await orders(), catalog: [{ brand: 'SP', sku: sku('SP'), parent_asin: 'B0PARENTSP' }] });
  const weeks = weeklyKeys_(t.deps(true), 26);
  assert.equal(weeks[25], '2026-12-06');
  amazon.appsState = { ...amazon.appsState, sessHave: allWeeksHeld(weeks) };
  const out: string[] = [];
  const code = await adsByHand(t.services, ['nightly', '--until-done'], { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
  assert.equal(code, 0, out.join('\n'));
  assert.match(out[0]!, /^nightly: SIDE RUN — writes side_ copies only \(side_nightly, side_NIGHTLY_STATE\), never a real name\. Not live: not in MIRROR_SKIP: daily, weekly, .*, sessions; steps daily, shop are not in Sellora yet \(batch 11\)/);
  assert.equal(out[1], '  Apps Script\'s nightly pass for 2026-12-08 is done (finished 2026-12-08 05:20)');
  assert.equal(out[2], '  copied sessHave (50 brand-weeks) from Apps Script\'s ?cacheState, so the side run does not ask for those weeks again');
  assert.match(out[3]!, /^tick 1: ok · day 2026-12-08 · phase sess · .* · wrote side_weekly, side_dailyAsin, side_ads, side_adsAsin, side_adsAsinDay, side_srchTerm, side_targeting, side_adGroup, side_placement, side_sessions$/);
  assert.match(out[5]!, /^tick 3: ok · day 2026-12-08 · phase done · .* · finished 2026-12-08 05:50 · wrote side_sessions$/);
  assert.equal(out[6], 'The pass is done.');

  // the real names (the mirror's) are never written; the real state is never touched
  const docs = t.services.cacheDocs!;
  for (const n of NIGHTLY_TIMER.writes) assert.equal(await docs.read(storeOf(n), n), null, 'real ' + n);
  for (const n of SIDE_WRITES) assert.ok(await docs.read('main', 'side_' + n), 'side_' + n + ' (always in the main store, as ?cache=side_… reads it)');
  assert.equal(await t.services.props!.getProperty('NIGHTLY_STATE'), null);
  const st = JSON.parse((await t.services.props!.getProperty('side_NIGHTLY_STATE'))!);
  assert.equal(st.phase, 'done'); assert.equal(st.day, TODAY); same(st.sessCur, { SP: 1, CPC: 1 });
  assert.deepEqual(runsOf(t.jobLog).map(r => [r.job, r.status, r.rows]), [['side_nightly', 'ok', 10], ['side_nightly', 'ok', 1], ['side_nightly', 'ok', 1]]);
  for (const n of ['weekly', 'dayAsin', 'ads', 'adsAsin', 'adsAsinDay', 'srchTerm', 'targeting', 'adGroup', 'placement', 'sessions']) {
    assert.deepEqual(await t.services.scratch!.readRaw('side_nightly', n), [], 'scratch ' + n + ' emptied');
  }

  const side = async (n: string): Promise<J> => docs.read('main', 'side_' + n);
  same(await side('weekly'), { at: '2026-12-08 05:30', rows: { SP: { [asin('SP')]: { '2026-11-29': [3, 60.5] } }, CPC: { [asin('CPC')]: { '2026-11-29': [3, 60] } } },
    check: { checked: 0, bad: [], at: '2026-12-08 05:30' } });
  same(await side('dailyAsin'), { at: '2026-12-08 05:30', from: '2026-10-23', d: { SP: { [asin('SP')]: { '2026-11-30': [2, 40], '2026-12-02': [1, 20.5] } },
    CPC: { [asin('CPC')]: { '2026-12-01': [3, 60] } } } });
  const ads = await side('ads');
  assert.deepEqual(Object.keys(ads.d.SP).sort(), ['2026-09-05', '2026-10-05', '2026-10-06', '2026-11-05', '2026-11-06', '2026-12-06']);
  same(ads.d.SP['2026-12-06'], [100, 10, 5.25, 1, 20]); same(ads.d.CPC['2026-12-06'], [200, 20, 10.5, 2, 40]);
  same((await side('adsAsinDay')).d.SP[asin('SP')], { '2026-11-06': [100, 10, 5.25, 1, 20], '2026-12-06': [100, 10, 5.25, 1, 20], '2026-11-05': [100, 10, 5.25, 1, 20] });
  same((await side('srchTerm')).d.SP, { rows: [{ t: 'soft pillow', ag: 'SP-G1', cid: 'SP-C1', kw: 'pillow', mt: 'BROAD', i: 30, c: 4, sp: 3, o: 1, s: 20 }],
    names: { 'SP-G1': 'SP group 1', 'SP-C1': 'SP camp 1' }, dropped: 1, dropSpend: 0.75, minClicks: 3, from: '2026-11-07', to: '2026-12-06' });
  const ag = await side('adGroup');
  same(ag.d.SP.parent, { [asin('SP')]: 'B0PARENTSP' });
  assert.deepEqual(ag.d.SP.rows.map((r: J) => [r.ag, r.st]), [['SP-G1', 'E'], ['SP-G2', 'a']]);
  assert.equal(ag.d.SP.stAt, '2026-12-08 05:30'); assert.equal(ag.d.CPC.stAt, '2026-12-08 05:30');
  same((await side('placement')).d.CPC.byPlace, { 'Top of Search on-Amazon': [20, 4, 1.5, 0, 0] });
  same(await side('sessions'), { at: '2026-12-08 05:50', d: { SP: { [asin('SP')]: { '2026-12-06': [40, 50, 45] } }, CPC: { [asin('CPC')]: { '2026-12-06': [40, 50, 45] } } } });

  // Apps Script's own report names (so Amazon's 425 hands back the report Apps Script already asked for)
  assert.deepEqual(amazon.adsAsked.filter(a => a.brand === 'SP').map(a => a.name), ['ppcw-SP-2026-11-06-to-2026-12-06', 'ppcw-SP-2026-10-06-to-2026-11-05',
    'ppcw-SP-2026-09-05-to-2026-10-05', 'st-SP-2026-11-07-to-2026-12-06', 'tgt-SP-2026-11-07-to-2026-12-06', 'ag-SP-2026-11-07-to-2026-12-06', 'plc-SP-2026-11-07-to-2026-12-06']);
  assert.equal(amazon.adsAsked.length, 14);
  same(amazon.trafficAsked.map(a => [a.brand, a.start, a.end]), [['SP', '2026-12-06', '2026-12-12'], ['CPC', '2026-12-06', '2026-12-12']]);
  // every Amazon call is a READ, each on the read-only list (sent with AMAZON_WRITES = 0)
  assert.equal(t.config.AMAZON_WRITES, '0');
  for (const c of amazon.calls) {
    if (c.api === 'ads') assert.equal(isAdsWrite(c.method, c.path), false, c.method + ' ' + c.path);
    if (c.api === 'sp') assert.equal(isSpWrite(c.method, c.path), false, c.method + ' ' + c.path);
  }
  assert.deepEqual([...new Set(amazon.calls.filter(c => c.path.endsWith('/list')).map(c => knownAdsRead(c.method, c.path)))],
    ['listSponsoredProductsProductAds', 'listSponsoredProductsAdGroups', 'listSponsoredProductsCampaigns']);
  assert.deepEqual([...new Set(amazon.adsAsked.map(a => a.type))].filter(x => !ADS_REPORT_TYPES_READ.some(r => r.type === x)), []);
  assert.match(SP_REPORT_TYPES_READ.find(r => r.type === 'GET_SALES_AND_TRAFFIC_REPORT')!.by, /the nightly sessions step \(batch 13a\)/);
});

test('nightly: a fresh pass starts at the first tick on a new day at or after 05:00 India time, or after a reset; a done pass stays done', async () => {
  const amazon = new Amazon13();
  const t = timers13(amazon, { orders: await orders() });
  const d = t.deps(true);
  const held = allWeeksHeld(weeklyKeys_(d, 26));
  await nSaveState_(d, { day: '2026-12-07', phase: 'done', sessHave: held });
  t.clock.set('2026-12-07T23:29:00Z');                                   // 04:59 on 8 Dec in India
  same(await nightlyTick(d), { rows: 0, details: { day: '2026-12-07', phase: 'done', note: 'nothing to do' } });
  assert.equal(amazon.calls.length, 0);
  await t.services.scratch!.append('side_nightly', 'ads', { k: 'old', brand: 'SP', d: { '2000-01-01': [9, 9, 9, 9, 9] } });
  t.clock.set('2026-12-07T23:30:00Z');                                   // 05:00
  const r = await nightlyTick(d);
  assert.equal(r.details!.day, TODAY);
  assert.ok(t.logs.some(l => l.msg === 'nightly: starting a FRESH pass' && l.o.reset === false));
  assert.equal((await nState_(d)).sessHave['SP|2026-11-29'], 2, 'sessHave survives a fresh pass');
  assert.equal((await t.services.cacheDocs!.read('main', 'side_ads') as J).d.SP['2000-01-01'], undefined, 'the scratch was emptied first');
  while ((await nState_(d)).phase !== 'done') { t.clock.t += 10 * MIN; await nightlyTick(d); }
  t.clock.t += 10 * MIN;
  assert.equal((await nightlyTick(d)).details!.note, 'nothing to do');

  t.clock.set('2026-12-08T21:30:00Z');                                   // 03:00 on 9 Dec: too early …
  assert.equal((await nightlyTick(d)).details!.note, 'nothing to do');
  same(await nightlyReset(d), { day: '', reset: true, sessHave: held });  // … but a reset starts one whatever the hour
  const n = amazon.adsAsked.length;
  assert.equal((await nightlyTick(d)).details!.day, '2026-12-09');
  assert.ok(amazon.adsAsked.length > n);
  assert.ok(t.logs.some(l => l.msg === 'nightly: starting a FRESH pass' && l.o.reset === true));
});

test('nightly: daily, shop and shopSku have no code here — skipped to weekly (logged), so it waits; Vansh\'s two phases slot in by name', async () => {
  same(nightlyWaiting(), ['steps daily, shop are not in Sellora yet (batch 11): turning off Apps Script\'s nightly would stop them']);
  same(NIGHTLY_TIMER.waiting([]), nightlyWaiting());
  const all = [...NIGHTLY_TIMER.writes];
  assert.equal(liveCheck(all, all, NIGHTLY_TIMER.waiting(all)).live, false, 'never live while a step is missing, even with every name skipped');

  const amazon = new Amazon13();
  const t = timers13(amazon, { orders: await orders() });
  const d = t.deps(true);
  await nSaveState_(d, { sessHave: allWeeksHeld(weeklyKeys_(d, 26)) });
  await nightlyTick(d);
  // a fresh pass starts at daily, which jumps straight to the next step that HAS code (shop and shopSku have none): weekly
  same(t.logs.filter(l => l.msg === 'nightly: step skipped').map(l => l.o), [{ phase: 'daily', why: 'not in Sellora yet (batch 11, Vansh)', next: 'weekly' }]);
  assert.ok((await t.services.cacheDocs!.read('main', 'side_weekly')) !== null);

  // batch 11: Vansh adds daily and shop (two lines in NIGHTLY_PHASES); shopSku is never added
  const ran: string[] = [];
  const daily: NightlyPhase = async st => { ran.push('daily'); st.phase = 'shop'; return true; };
  const shop: NightlyPhase = async st => { ran.push('shop'); st.phase = 'shopSku'; return true; };
  NIGHTLY_PHASES.daily = daily; NIGHTLY_PHASES.shop = shop;
  try {
    same(nightlyWaiting(), []);
    assert.equal(liveCheck(all, all, nightlyWaiting()).live, true);
    assert.equal(liveCheck(all, all.slice(1), nightlyWaiting()).live, false);
    const t2 = timers13(new Amazon13(), { orders: await orders() });
    const d2 = t2.deps(true);
    await nSaveState_(d2, { sessHave: allWeeksHeld(weeklyKeys_(d2, 26)) });
    await nightlyTick(d2);
    same(ran, ['daily', 'shop']);
    same(t2.logs.filter(l => l.msg === 'nightly: step skipped').map(l => l.o), [{ phase: 'shopSku', why: 'stays with the ERP', next: 'weekly' }]);
    assert.ok((await t2.services.cacheDocs!.read('main', 'side_weekly')) !== null, 'then weekly ran');
  } finally {
    delete NIGHTLY_PHASES.daily; delete NIGHTLY_PHASES.shop;
  }
});

test('nightly weekly: checked against the daily cache (a bad week listed, published anyway); an orders error skips to adsAsk and mails once', async () => {
  const amazon = new Amazon13();
  const t = timers13(amazon, { orders: await orders() });
  const d = t.deps(true);
  const days: J = { '2026-11-29': [10], '2026-11-30': [10], '2026-12-01': [10], '2026-12-02': [10], '2026-12-03': [10], '2026-12-04': [10], '2026-12-05': [10] };
  await t.services.cacheDocs!.write('main', 'daily', { at: 'x', d: { SP: days } });           // the mirror's copy: read, never written
  await nSaveState_(d, { sessHave: allWeeksHeld(weeklyKeys_(d, 26)) });
  await nightlyTick(d);
  const wk = await t.services.cacheDocs!.read('main', 'side_weekly') as J;
  same(wk.check, { checked: 1, bad: [{ brand: 'SP', wk: '2026-11-29', weekly: 61, daily: 70, ratio: 0.87 }], at: '2026-12-08 05:30' });
  assert.ok(wk.rows.SP, 'published even with a bad week');
  assert.ok(t.logs.some(l => /^WEEKLY CACHE DISAGREES with the daily cache on 1 week\(s\)$/.test(l.msg)));
  same(await t.services.cacheDocs!.read('main', 'daily'), { at: 'x', d: { SP: days } });

  // no orders at all → the scan fails: lastError, one mail (MAIL_OUT = 0: logged, never sent), on to adsAsk
  const a2 = new Amazon13();
  const t2 = timers13(a2, { orders: null });
  const d2 = t2.deps(true);
  await nSaveState_(d2, { sessHave: allWeeksHeld(weeklyKeys_(d2, 26)) });
  await nightlyTick(d2);
  const st = await nState_(d2);
  assert.match(st.lastError, /^Could not open orders workbook #0: /);
  assert.equal(st.lastErrorAt, '2026-12-08 05:30');
  assert.equal(a2.adsAsked.length, 14, 'went on to adsAsk');
  assert.equal(await t2.services.cacheDocs!.read('main', 'side_weekly'), null, 'no weekly cache from a failed scan');
  same(t2.services.mail.sentCount, { logged: 1, sent: 0 });
  // the same failure again within 6 hours: no second mail
  await nightlyReset(d2); await nightlyTick(d2);
  same(t2.services.mail.sentCount, { logged: 1, sent: 0 });
});

test('nightly adsGet: still building waits; FAILED is dropped (the brand vanishes from that cache); an ask with no id is an error; a redo gets the 425 duplicates', async () => {
  const amazon = new Amazon13();
  const t = timers13(amazon, { orders: await orders() });
  const d = t.deps(true);
  amazon.adsStatus = (a, n) => (a.brand === 'SP' && a.name.startsWith('ppcw-SP-2026-11-06') && n < 1 ? 'PENDING'
    : a.brand === 'CPC' && a.type === 'spSearchTerm' ? 'FAILED' : 'COMPLETED');
  amazon.adsCreate = a => (a.brand === 'CPC' && a.type === 'spCampaigns' ? 'noId' : undefined);
  await nSaveState_(d, { day: TODAY, phase: 'adsAsk', pending: [], acc: {}, sessHave: allWeeksHeld(weeklyKeys_(d, 26)) });
  // tick 1: 13 asked (CPC placement came back with no id); all collected but SP's newest PPC window (still building)
  await nightlyTick(d);
  const st1 = await nState_(d);
  assert.equal(st1.lastError, 'ads ask CPC plc: accepted but returned no reportId (status PENDING)');
  assert.equal(amazon.adsAsked.length, 13);
  assert.equal(st1.phase, 'adsGet');
  assert.deepEqual(st1.pending.map((p: J) => p.brand + ' ' + p.kind), ['SP ppc']);
  assert.equal(await t.services.cacheDocs!.read('main', 'side_ads'), null, 'nothing written while a report is still queued');
  // tick 2: the last one is ready → every ad cache written; CPC has no search terms and no placement tonight
  t.clock.t += 10 * MIN;
  await nightlyTick(d);
  const st2 = await nState_(d);
  assert.equal(st2.phase, 'sess');
  const docs = t.services.cacheDocs!;
  assert.deepEqual(Object.keys((await docs.read('main', 'side_srchTerm') as J).d), ['SP']);
  assert.deepEqual(Object.keys((await docs.read('main', 'side_placement') as J).d), ['SP']);
  assert.deepEqual(Object.keys((await docs.read('main', 'side_ads') as J).d), ['SP', 'CPC']);

  // --redo-ads: the same windows asked again → Amazon's 425 "duplicate of" hands back the reports it already has
  same(await nightlyRedoAds(d), 'Ad steps reset: every ad scratch is cleared and the reports will be asked for again.');
  const before = amazon.adsAsked.length, posts = amazon.calls.filter(c => c.path === '/reporting/reports').length;
  t.clock.t += 10 * MIN;
  await nightlyTick(d);
  assert.equal(amazon.adsAsked.length, before, 'no new report: every ask was a 425 duplicate');
  assert.equal(amazon.calls.filter(c => c.path === '/reporting/reports').length, posts + 14);
  assert.equal((await nState_(d)).phase, 'sess');
});

test('nightly adsGet: a report whose download fails stays queued and is read on the next tick', async () => {
  const amazon = new Amazon13();
  const t = timers13(amazon, { orders: await orders() });
  const d = t.deps(true);
  await nSaveState_(d, { day: TODAY, phase: 'adsAsk', pending: [], acc: {}, sessHave: allWeeksHeld(weeklyKeys_(d, 26)) });
  let fail = true;
  amazon.downloadFails = a => fail && a.brand === 'SP' && a.type === 'spTargeting';
  await nightlyTick(d);
  const st = await nState_(d);
  assert.deepEqual(st.pending.map((p: J) => p.brand + ' ' + p.kind), ['SP tgt']);
  assert.equal(st.phase, 'adsGet');
  fail = false;
  t.clock.t += 10 * MIN;
  await nightlyTick(d);
  // read later, so after CPC: the cache's brands come in the order their reports were read (as in Apps Script)
  assert.deepEqual(Object.keys((await t.services.cacheDocs!.read('main', 'side_targeting') as J).d), ['CPC', 'SP']);
});

test('nightly sessions: one report a tick; in progress = asked again next tick; FATAL = no data that week; a 429 waits; merged onto the mirrored cache', async () => {
  const amazon = new Amazon13();
  const t = timers13(amazon, { orders: await orders() });
  const d = t.deps(true);
  const weeks = weeklyKeys_(d, 26), prev = weeks[24]!;
  // the mirror's copy of sessions (the real name): a week still in the 26 is kept, one older is dropped
  await t.services.cacheDocs!.write('main', 'sessions', { at: 'x', d: { SP: { [asin('SP')]: { [weeks[3]!]: [1, 2, 3], '2020-01-05': [9, 9, 9] } } } });
  await nSaveState_(d, { day: TODAY, phase: 'sess', pending: [], acc: {}, sessHave: allWeeksHeld(weeks, ['SP|' + prev]) });
  const seen: string[] = [];
  amazon.traffic = a => {
    const k = a.brand + ' ' + a.start;
    seen.push(k);
    const n = seen.filter(x => x === k).length;
    if (k === 'SP ' + weeks[25] && n === 1) return { status: 'IN_PROGRESS' };
    if (k === 'CPC ' + weeks[25] && n === 1) return { createStatus: 429 };
    if (k === 'SP ' + prev) return { status: 'FATAL' };
    return { rows: [{ childAsin: asin(a.brand), trafficByAsin: { sessions: 7, pageViews: 9, buyBoxPercentage: 50 } }] };
  };
  const tick = async () => { await nightlyTick(d); t.clock.t += 10 * MIN; return nState_(d); };
  let st = await tick();                                        // SP current: still in progress after 12 waits of 10 s
  same(st.sessCur, {}); assert.equal(st.phase, 'sess'); assert.equal(st.lastError, undefined);
  st = await tick();                                            // SP current: done
  same(st.sessCur, { SP: 1 });
  st = await tick();                                            // CPC current: 429 — come back later
  assert.match(st.lastError, /^sessions: SP-API 429 on \/reports\/2021-06-30\/reports :: /);
  st = await tick();                                            // CPC current: done
  same(st.sessCur, { SP: 1, CPC: 1 });
  st = await tick();                                            // SP last week: FATAL → held as "no data"
  assert.equal(st.sessHave['SP|' + prev], 2);
  st = await tick();                                            // nothing left → done
  assert.equal(st.phase, 'done');
  same(seen, ['SP ' + weeks[25], 'SP ' + weeks[25], 'CPC ' + weeks[25], 'CPC ' + weeks[25], 'SP ' + prev]);
  const s = await t.services.cacheDocs!.read('main', 'side_sessions') as J;
  same(s.d, { SP: { [asin('SP')]: { [weeks[3]!]: [1, 2, 3], [weeks[25]!]: [7, 9, 5] } }, CPC: { [asin('CPC')]: { [weeks[25]!]: [7, 9, 5] } } });
  same(await t.services.cacheDocs!.read('main', 'sessions'), { at: 'x', d: { SP: { [asin('SP')]: { [weeks[3]!]: [1, 2, 3], '2020-01-05': [9, 9, 9] } } } });
});

test('nightly: a tick that crashes keeps the error in the state and mails (once); the run itself is ok, as Apps Script\'s trigger was', async () => {
  const amazon = new Amazon13();
  const t = timers13(amazon, { orders: await orders() });
  const d = t.deps(true);
  t.services.scratch!.append = async () => { throw new Error('scratch table down'); };
  const r = await t.services.runner.runJob('side_nightly', () => nightlyTick(d));
  assert.equal(r.status, 'ok');
  assert.equal(r.details!.lastError, 'scratch table down');
  const st = await nState_(d);
  assert.equal(st.phase, 'weekly'); assert.equal(st.lastError, 'scratch table down');
  same(t.services.mail.sentCount, { logged: 1, sent: 0 });
});

test('ad on/off letters: E running · a ad paused · g group paused · c campaign paused · A archived · ? unknown; a brand whose lists fail keeps its letters', async () => {
  const s = { ad: { 'G|S': 'E', 'G|P': 'P', 'G|X': 'A', 'H|S': 'E', 'K|S': 'E' }, ag: { G: 'E', H: 'P', K: 'E' }, cp: { C: 'E', D: 'P' } };
  const L = (ag: string, skuv: string, cid: string) => adStateLetter_(s, { ag, sku: skuv, cid });
  same([L('G', 'S', 'C'), L('G', 'P', 'C'), L('H', 'S', 'C'), L('G', 'S', 'D'), L('G', 'X', 'C'), L('G', 'S', 'Z'), L('Q', 'S', 'C')],
    ['E', 'a', 'g', 'c', 'A', '?', '?']);

  const amazon = new Amazon13();
  const t = timers13(amazon);
  const d = t.deps(true);
  same(await adStateAll_(d, 'nightly'), { ok: false, error: 'no adGroup cache to mark', brands: {
    SP: { ads: 3, adGroups: 2, campaigns: 1 }, CPC: { ads: 3, adGroups: 2, campaigns: 1 } } });
  const row = (b: string, g: string, n: number, st?: string) => ({ ag: b + '-' + g, cid: b + '-C1', a: asin(b, n), sku: sku(b, n), ...(st ? { st } : {}) });
  await t.services.cacheDocs!.write('main', 'side_adGroup', { at: 'x', d: { SP: { rows: [row('SP', 'G1', 1), row('SP', 'G2', 2)] },
    CPC: { rows: [row('CPC', 'G1', 1, 'g')], stAt: '2026-12-07 05:40' } } });
  amazon.listFails.add('CPC');
  const r = await adStateAll_(d, 'nightly');
  assert.equal(r.ok, true);
  same(r.brands.SP.marked, { E: 1, a: 1, g: 0, c: 0, A: 0, '?': 0 });
  assert.match(r.brands.CPC.error, /^Ads API 500 on \/sp\/productAds\/list :: /);
  const c = await t.services.cacheDocs!.read('main', 'side_adGroup') as J;
  same(c.d.CPC, { rows: [row('CPC', 'G1', 1, 'g')], stAt: '2026-12-07 05:40' });
  assert.equal(c.d.SP.stAt, '2026-12-08 05:30');
  // two pages of product ads (the stand-in answers two a page): every page was read
  assert.equal(amazon.calls.filter(x => x.brand === 'SP' && x.path === '/sp/productAds/list').length, 4);
});
