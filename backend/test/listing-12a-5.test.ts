/* BATCH 12a-5: lmTick's light pass and daily A+ read (ListingMatch.gs lmLight_, lmChanged_, lmUpdateParts_, lmAplusDue_,
 * lmAplusPlan_, lmAplusStep_, lmAplusDocs_, lmAplusAsins_, lmAplusWrite_, lmAplusGave_), the side-run gate (Apps Script's
 * latest due full pass has finished), the timer's "pass done" with the A+ read, the parity group --side batch-12a, and
 * searchContentDocuments on the read-only list. Each case runs the .gs itself and Sellora's port side by side
 * (listing-12-standin.ts LmBoth): LM_STATE, the scratch (lmApScr_<b> too), the caches, the calls to Amazon and the waits
 * must come out the same. Both brands. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Brand } from '../src/core/amazon/types.ts';
import { AmazonWritesOffError, guardAmazonWrite, isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { diffJson } from '../src/core/lib/diff.ts';
import { lmHash_ } from '../src/modules/listing/ai.ts';
import { LM_TIMER, lmAppsScriptDone, lmLatestDue_ } from '../src/modules/listing/timers/lm.ts';
import { LM_LIGHT_MAX, LM_LIGHT_OVERLAP_MS, lmNf_ } from '../src/modules/listing/timers/lm-core.ts';
import {
  LM_APLUS_FAILS, LM_APLUS_GAP_MS, LM_APLUS_HOUR, LM_APLUS_MAX_MS, LM_APLUS_PAGES_MAX, LM_APLUS_TRIES, lmAplusDue_,
} from '../src/modules/listing/timers/lm-aplus.ts';
import { SIDE_BATCHES, SIDE_IGNORE_LM, lmSideNames, sideDay, sideIgnore } from '../../tools/parity.ts';
import { same } from './ads-standin.ts';
import { APPS, type J } from './ads-13-standin.ts';
import { Amazon12, IST, LmBoth, LmReads, gsLm, lmCatalog, lmListText, lmListing, lmStockText, lmSupText, timers12, type LmReports } from './listing-12-standin.ts';

const BRANDS: Brand[] = ['SP', 'CPC'];
const DAY = '2026-12-08';
const S = (b: string, i: number) => b + '-' + String(i).padStart(3, '0');
const A = (b: string, i: number) => 'B0' + b.charAt(0) + String(i).padStart(7, '0');
const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);

const shop = (ids: number[]) => (r: LmReads) => {
  for (const b of BRANDS) {
    for (const i of ids) { r.items[b]![S(b, i)] = lmListing(S(b, i), A(b, i)); r.cat[b]![A(b, i)] = lmCatalog(A(b, i)); }
  }
};
const reports = (ids: number[]): LmReports['plan'] => Object.fromEntries(BRANDS.map(b => [b, {
  L: { text: lmListText(ids.map((i): [string, string] => [S(b, i), A(b, i)])) },
  F: { text: lmSupText([[S(b, 2), 'Search suppressed', 'Missing main image']]) },
  S: { text: lmStockText(ids.map((i): [string, string, number] => [S(b, i), A(b, i), 4 * i])) },
}]));
/** A first full pass of `n` SKUs a brand, done on both sides (13:10, one tick). */
async function afterFull(n: number, at = IST('13:10')): Promise<LmBoth> {
  const t = new LmBoth(at, reports(range(n)), { reads: shop(range(n)) });
  for (let k = 0; k < 6 && (k === 0 || t.ost.run); k++) { await t.tick(); await t.same(); }
  assert.equal(t.ost.run, null);
  return t;
}
/** Listings `ids` of each brand changed at `upd` (+ i seconds each, so Amazon's order is fixed), with no issue left. */
const changed = (ids: number[], upd: string, o: { brands?: Brand[] } = {}) => (r: LmReads) => {
  for (const b of o.brands ?? BRANDS) {
    for (const i of ids) r.items[b]![S(b, i)] = lmListing(S(b, i), A(b, i), { issues: [], upd: new Date(Date.parse(upd) + i * 1000).toISOString() });
  }
};
const rec = (t: LmBoth, b: Brand, s: string): J => {
  const meta = t.gsTab('lmMeta'), P = meta.parts.listings[b].length;
  return t.gsTab(meta.parts.listings[b][lmHash_(s) % P]).items[s];
};

/* ================================ the constants ================================ */

test('the constants, against the .gs: LM_LIGHT_MAX, LM_LIGHT_OVERLAP_MS, LM_APLUS_HOUR / GAP_MS / TRIES / PAGES_MAX / FAILS / MAX_MS; lmNf_ (thousands with commas)', () => {
  const g = gsLm({ now: () => IST('13:10') });
  same([LM_LIGHT_MAX, LM_LIGHT_OVERLAP_MS, LM_APLUS_HOUR, LM_APLUS_GAP_MS, LM_APLUS_TRIES, LM_APLUS_PAGES_MAX, LM_APLUS_FAILS, LM_APLUS_MAX_MS],
    [g.LM_LIGHT_MAX, g.LM_LIGHT_OVERLAP_MS, g.LM_APLUS_HOUR, g.LM_APLUS_GAP_MS, g.LM_APLUS_TRIES, g.LM_APLUS_PAGES_MAX, g.LM_APLUS_FAILS, g.LM_APLUS_MAX_MS]);
  for (const v of [0, 7, 999, 1000, 1234567, -4321, 12.5, '3000', null, undefined, 'x']) same(lmNf_(v as never), g.lmNf_(v));
  same(lmNf_(1234567), '1,234,567');
});

/* ================================ the light pass ================================ */

test('a light pass: the listings Amazon says changed since the last pass (5 minutes overlap, oldest change first) and their catalog entries, written into the parts that hold them; the report facts and the stock are kept; lmMeta says light, with what each brand read', async () => {
  const t = await afterFull(30);
  const before = Object.fromEntries(BRANDS.map(b => [b, rec(t, b, S(b, 7))]));
  t.reads(changed([5, 7, 9], '2026-12-08T08:00:00Z'));
  t.clock.t = IST('13:40');
  const calls0 = t.gr.calls.length;
  await t.light();
  await t.same();
  const since = new Date(IST('13:10') - LM_LIGHT_OVERLAP_MS).toISOString();
  same(t.gr.calls.slice(calls0).filter(c => / L changed /.test(c)), ['SP L changed since ' + since, 'CPC L changed since ' + since]);
  same(t.gr.calls.slice(calls0).filter(c => / C /.test(c)).length, 2);   // one catalog call a brand, for the 3 changed ASINs
  for (const b of BRANDS) {
    const r = rec(t, b, S(b, 7));
    same([r.iss, r.sup, r.qty, r.rs, r.fba, r.rAt, r.fyp], [[], null, 7, 'Active', 28, before[b]!.rAt, before[b]!.fyp]);
    assert.ok(r.readAt > before[b]!.readAt, 'read again');
    same(rec(t, b, S(b, 8)).iss.length, 1);   // a listing that did not change is not touched
  }
  const meta = t.gsTab('lmMeta');
  same([meta.kind, meta.lastLight.brands, meta.lastLight.startedAt, meta.upTo, meta.lastFull.finishedAt],
    ['light', { SP: { changed: 3, how: 'changed since ' + since }, CPC: { changed: 3, how: 'changed since ' + since } }, '2026-12-08 13:40', '2026-12-08 13:40', '2026-12-08 13:10']);
  same(t.ost.lightFrom, { SP: IST('13:40'), CPC: IST('13:40') });
  same(t.ost.errors ?? [], []);
  // nothing changed since: still a light pass, nothing read but the question
  t.clock.t = IST('14:00');
  await t.light();
  await t.same();
  same(t.gsTab('lmMeta').lastLight.brands.SP.changed, 0);
});

test('a light pass with more than 200 changed: 200 read (10 pages of 20), the next one carries on from the last listing read; a pass with no lmMeta yet does nothing', async () => {
  const none = new LmBoth(IST('13:40'));
  await none.light();
  await none.same();
  same([none.gr.calls, none.gsTab('lmMeta'), none.ost.lightAt], [[], null, undefined]);

  const t = await afterFull(260);
  t.reads(changed(range(250), '2026-12-08T08:00:00Z'));
  t.clock.t = IST('13:40');
  await t.light();
  await t.same();
  same(t.gsTab('lmMeta').lastLight.brands.SP.changed, LM_LIGHT_MAX);
  const last = Date.parse('2026-12-08T08:00:00Z') + 200 * 1000;
  same(t.ost.lightFrom, { SP: last + LM_LIGHT_OVERLAP_MS, CPC: last + LM_LIGHT_OVERLAP_MS });
  same(rec(t, 'SP', S('SP', 200)).iss, []);
  same(rec(t, 'SP', S('SP', 201)).iss.length, 1);   // past the 200th: the next light pass
  t.clock.t = IST('14:00');
  await t.light();
  await t.same();
  same(t.gsTab('lmMeta').lastLight.brands.CPC, { changed: 50, how: 'changed since ' + new Date(last).toISOString() });
  same(rec(t, 'CPC', S('CPC', 250)).iss, []);
});

test('a light pass Amazon will not take (400 on its first page): the 200 listings read longest ago instead, by SKU; any other failure: the error, the brand asks again from the same time next pass; a catalog read that fails keeps the last entries', async () => {
  const t = await afterFull(260);
  t.reads(r => { r.changedFail = (b, page) => (b === 'SP' && page === 0 ? 400 : b === 'CPC' && page === 1 ? 500 : undefined); });
  t.reads(changed(range(30), '2026-12-08T08:00:00Z'));
  t.clock.t = IST('13:40');
  await t.light();
  await t.same();
  const meta = t.gsTab('lmMeta');
  same(meta.lastLight.brands, { SP: { changed: 200, how: 'oldest 200' } });
  same(t.ost.lightFrom, { SP: IST('13:40'), CPC: IST('13:10') });
  same(t.ost.errors.length, 1);
  assert.match(t.ost.errors[0], /^\[2026-12-08 13:\d\d\] CPC light pass: Changed listings/);
  // the catalog fails for SP: the listings are written, the entries keep their last read
  t.reads(r => { r.changedFail = () => undefined; r.fail = (kind, b) => (kind === 'C' && b === 'SP' ? 500 : undefined); });
  t.reads(changed([40, 41], '2026-12-08T08:20:00Z'));
  t.clock.t = IST('14:00');
  await t.light();
  await t.same();
  assert.ok(t.ost.errors.some((e: string) => / Ridhi light pass: catalog answered 500 — those entries keep their last read$/.test(e)));
});

/* ================================ the A+ read ================================ */

/** A+ documents: k, ASINs, and anything else ({ status, gone, badges }). */
const doc = (k: string, asins: string[], o: J = {}): J => ({ k, name: 'Doc ' + k, asins, ...o });
const AP = (i: number) => 'B0AP' + String(i).padStart(6, '0');

test('lmAplusDue_, against the .gs: never while a full pass or an A+ read runs; at once when asked (--aplus-now); else once a day after today\'s 13:00 pass was started, from 13:00, once lmMeta exists', async () => {
  const empty = new LmBoth(IST('14:00')), t = await afterFull(5);
  const due = async (b: LmBoth, st: J, mins: number) => {
    const ours = await lmAplusDue_(b.x, JSON.parse(JSON.stringify(st)), DAY, mins), gs = b.g.lmAplusDue_(JSON.parse(JSON.stringify(st)), DAY, mins);
    same(ours, gs);
    return ours;
  };
  const slot = { slots: { [DAY + '|13']: 1 } };
  same(await due(t, slot, 13 * 60), true);
  same(await due(t, slot, 13 * 60 - 1), false);
  same(await due(t, { ...slot, apDay: DAY }, 14 * 60), false);
  same(await due(t, { ...slot, apDay: '2026-12-07' }, 14 * 60), true);
  same(await due(t, { slots: { [DAY + '|18']: 1 } }, 19 * 60), false);
  same(await due(t, { ...slot, run: { kind: 'full' } }, 14 * 60), false);
  same(await due(t, { ...slot, ap: { day: DAY } }, 14 * 60), false);
  same(await due(t, { apAsk: true }, 60), true);
  same(await due(t, { apAsk: true, run: {} }, 60), false);
  same(await due(empty, slot, 14 * 60), false);   // no lmMeta: nothing to attach A+ to
});

test('the A+ read, side by side: every document page by page, each document\'s ASINs page by page (a deleted one left out), into lmAplus_<b> — by document and by ASIN; lmMeta.aplus says when; the scratch lmApScr_<b> dropped; one note', async () => {
  const t = await afterFull(5);
  t.reads(r => {
    r.aplus.SP = [doc('d1', range(7).map(AP)), doc('d2', [AP(20), AP(1)]), doc('d3', [], { status: 'DRAFT' }), doc('d4', [AP(30)], { gone: true }), doc('d5', [AP(40)])];
    r.aplus.CPC = [doc('c1', [AP(50)])];
  });
  t.clock.t = IST('13:30');
  await t.aplusStart(DAY);
  await t.same();
  await t.aplus();
  await t.same();
  same(t.ost.ap, null);
  const sp = t.gsTab('lmAplus_SP');
  same([sp.b, sp.ok, sp.nDocs, sp.nAsins, sp.partial, Object.keys(sp.docs)], ['SP', true, 4, 9, 0, ['d1', 'd2', 'd3', 'd5']]);
  same([sp.docs.d1.a, sp.docs.d3.s, sp.asins[AP(1)], sp.asins[AP(40)]], [range(7).map(AP), 'DRAFT', ['d1', 'd2'], ['d5']]);
  same(t.gr.calls.filter(c => c.startsWith('SP D')), ['SP D 0', 'SP D 2', 'SP D 4']);
  same(t.gr.calls.filter(c => c.startsWith('SP A d1')), ['SP A d1 0', 'SP A d1 3', 'SP A d1 6']);
  same(sp.calls, 3 + 3 + 4);
  const meta = t.gsTab('lmMeta');
  same(meta.aplus.SP, { tab: 'lmAplus_SP', at: '2026-12-08 13:30', atMs: sp.atMs, calls: 10, docs: 4, asins: 9, partial: 0, stale: 0, err: '' });
  same(meta.aplus.CPC.asins, 1);
  // the note counts every document Amazon listed (the deleted d4 too: 5); the tab leaves d4 out (4) — as the .gs
  same(t.ost.notes.at(-1), '[2026-12-08 13:30] A+ read Ridhi 5 documents, 9 ASINs, 10 calls · CPC 1 documents, 1 ASINs, 2 calls');
  same([t.ost.apDay, t.ost.apAsk, await t.ourScratch()], [DAY, false, {}]);
});

test('A+ failures: 403 = no access (given up at once), another code 3 times in a row = given up, 429 = next tick; the last good tab and lmMeta\'s entry are kept, marked stale', async () => {
  // 403: given up at once; CPC is read
  let t = await afterFull(5);
  t.reads(r => { r.aplus.SP = [doc('d1', [AP(1)])]; r.aplus.CPC = [doc('c1', [AP(2)])]; r.aplusFail = (k, b) => (k === 'D' && b === 'SP' ? 403 : undefined); });
  await t.aplusStart(DAY);
  await t.aplus();
  await t.same();
  same(t.ost.ap, null);
  same(t.gsTab('lmAplus_SP'), null);
  same(t.gsTab('lmMeta').aplus.SP.stale, 1);
  assert.match(t.gsTab('lmMeta').aplus.SP.err, /^no access to the A\+ Content API \(403\): /);
  assert.match(t.ost.notes.at(-1), /^\[2026-12-08 13:10\] A\+ read Ridhi NOT read \(no access to the A\+ Content API \(403\): A\+ documents — Amazon answered 403/);

  // 500 three times: one try a tick, given up on the third
  t = await afterFull(5);
  t.reads(r => { r.aplus.SP = [doc('d1', [AP(1)])]; r.aplus.CPC = [doc('c1', [AP(2)])]; r.aplusFail = (k, b) => (k === 'D' && b === 'SP' ? 500 : undefined); });
  await t.aplusStart(DAY);
  for (let n = 1; n <= 3; n++) {
    await t.aplus();
    await t.same();
    same([!!t.ost.ap, t.ost.ap?.B.SP.t ?? null], n < 3 ? [true, n] : [false, null]);
  }
  assert.match(t.gsTab('lmMeta').aplus.SP.err, /^the document list failed 3 times: /);

  // 429 past limgSp_'s own waits (the first 4 calls): the next tick goes on, no try counted
  t = await afterFull(5);
  t.reads(r => { r.aplus.SP = [doc('d1', [AP(1)])]; r.aplusFail = (k, b, _w, n) => (k === 'D' && b === 'SP' && n < 4 ? 429 : undefined); });
  await t.aplusStart(DAY);
  await t.aplus();
  await t.same();
  assert.ok(t.ost.errors.some((e: string) => / Ridhi A\+: Amazon asked us to slow down \(A\+ documents\) — next tick$/.test(e)));
  same(t.ost.ap.B.SP.t, 0);
  await t.aplus();
  await t.same();
  same([t.ost.ap, t.gsTab('lmAplus_SP').nDocs], [null, 1]);
});

test('A+: an ASIN list that fails 3 times keeps the document\'s last good list (as: 1), else counts as partial; Amazon listing no documents (the last read had some), or approved documents with no ASIN on any: a failed read, the last good tab stays', async () => {
  const t = await afterFull(5);
  t.reads(r => { r.aplus.SP = [doc('d1', [AP(1), AP(2)]), doc('d2', [AP(3)])]; r.aplus.CPC = [doc('c1', [AP(4)])]; });
  await t.aplusStart(DAY);
  await t.aplus();
  await t.same();
  const good = t.gsTab('lmAplus_SP');
  // the next day: d1's and the new d3's ASIN lists fail every time
  t.reads(r => { r.aplus.SP = [doc('d1', [AP(1), AP(2)]), doc('d2', [AP(3)]), doc('d3', [AP(5)])]; r.aplusFail = (k, _b, w) => (k === 'A' && /^d[13] /.test(w) ? 500 : undefined); });
  t.clock.t = IST('13:30', '2026-12-09');
  await t.aplusStart('2026-12-09');
  for (let n = 0; n < 8 && t.ost.ap; n++) { await t.aplus(); await t.same(); }
  same(t.ost.ap, null);
  const sp = t.gsTab('lmAplus_SP');
  same([sp.docs.d1.a, sp.docs.d1.as, sp.docs.d3.a, sp.partial, sp.nAsins], [[AP(1), AP(2)], 1, null, 1, 3]);
  assert.ok(t.ost.errors.some((e: string) => / Ridhi A\+: gave up on the ASIN list of "Doc d1" — the last good list is kept$/.test(e)));

  // no documents at all now: given up, the last tab stays
  t.reads(r => { r.aplus.SP = []; r.aplusFail = () => undefined; });
  t.clock.t = IST('13:30', '2026-12-10');
  await t.aplusStart('2026-12-10');
  await t.aplus();
  await t.same();
  same(t.gsTab('lmAplus_SP'), sp);
  same(t.gsTab('lmMeta').aplus.SP.err, 'Amazon listed no A+ documents, the last read had 3');
  // approved documents, none with an ASIN
  t.reads(r => { r.aplus.SP = [doc('d1', []), doc('d2', [])]; });
  t.clock.t = IST('13:30', '2026-12-11');
  await t.aplusStart('2026-12-11');
  await t.aplus();
  await t.same();
  same(t.gsTab('lmMeta').aplus.SP.err, 'Amazon listed 2 documents but no ASIN on any of them');
  same(t.gsTab('lmAplus_SP'), sp);
  assert.notDeepEqual(good, sp);
});

test(`A+: a read that keeps failing is given up after ${LM_APLUS_FAILS} failed ticks (here the tab cannot be written), or ${LM_APLUS_MAX_MS / 3600000} hours after it started (here Amazon keeps saying 429); the light passes are not held back all day`, async () => {
  let t = await afterFull(5);
  t.reads(r => { r.aplus.SP = [doc('d1', [AP(1)])]; r.aplus.CPC = [doc('c1', [AP(2)])]; });
  t.failTab = n => n === 'lmAplus_SP';
  await t.aplusStart(DAY);
  for (let n = 1; n <= LM_APLUS_FAILS; n++) {
    await t.aplus();
    await t.same();
    same(t.ost.ap?.fails ?? null, n < LM_APLUS_FAILS ? n : null);
  }
  const meta = t.gsTab('lmMeta');
  same([meta.aplus.SP.err, meta.aplus.CPC.err], ['the read failed on 6 ticks', 'the read failed on 6 ticks']);
  same(t.ost.apDay, DAY);

  t = await afterFull(5);
  t.reads(r => { r.aplus.SP = [doc('d1', [AP(1)])]; r.aplusFail = (k, b) => (k === 'D' && b === 'SP' ? 429 : undefined); });
  await t.aplusStart(DAY);
  await t.aplus();
  await t.same();
  assert.ok(t.ost.ap);
  t.clock.t += LM_APLUS_MAX_MS;
  await t.aplus();
  await t.same();
  same([t.ost.ap, t.gsTab('lmMeta').aplus.SP.err], [null, 'not finished after 3 hours']);
});

/* ================================ the side run's gate, the pass ================================ */

test('the side run\'s gate: Apps Script\'s latest due full pass (12:30 for 13:00, 17:30 for 18:00, before 12:30 yesterday\'s 17:30) has finished — read from its lmMeta (?cache=lmMeta, read-only)', async () => {
  const tz = 'Asia/Kolkata';
  same([IST('09:00'), IST('12:29'), IST('12:30'), IST('17:29'), IST('17:30'), IST('23:59')].map(ms => lmLatestDue_(ms, tz)),
    ['2026-12-07 17:30', '2026-12-07 17:30', '2026-12-08 12:30', '2026-12-08 12:30', '2026-12-08 17:30', '2026-12-08 17:30']);
  const am = new Amazon12(), t = timers12({ amazon: am });
  t.clock.t = IST('14:00');
  const ask = { url: APPS, apiKey: 'k', fetch: am.fetch };
  const gate = () => lmAppsScriptDone(ask, t.deps(true));
  same(await gate(), { done: false, why: 'Apps Script\'s full pass due 2026-12-08 12:30 has not finished yet (its lmMeta: nothing cached for "lmMeta" yet)' });
  am.appsCaches.lmMeta = { lastFull: { startedAt: '2026-12-07 17:30', finishedAt: '2026-12-07 17:42' } };
  same(await gate(), { done: false, why: 'Apps Script\'s full pass due 2026-12-08 12:30 has not finished yet (its lmMeta: last full pass started 2026-12-07 17:30, finished 2026-12-07 17:42)' });
  am.appsCaches.lmMeta = { lastFull: { startedAt: '2026-12-08 12:30' }, run: {} };
  same((await gate()).done, false);
  am.appsCaches.lmMeta = { lastFull: { startedAt: '2026-12-08 12:30', finishedAt: '2026-12-08 13:12' } };
  same(await gate(), { done: true, why: 'Apps Script\'s latest full pass (due 2026-12-08 12:30) has finished: started 2026-12-08 12:30, finished 2026-12-08 13:12' });
  same(am.calls.filter(c => c.api === 'apps').map(c => c.method), ['GET', 'GET', 'GET', 'GET']);
  same(LM_TIMER.appsScriptDone, lmAppsScriptDone);
});

test('--until-done: a pass is done only once no full pass, no reset, no A+ read and no A+ read due is left', () => {
  const done = (v: J) => LM_TIMER.passDone!(v as never, DAY);
  same([done({ st: {}, apDue: false }), done({ st: {}, apDue: true }), done({ st: { ap: {} } }), done({ st: { apAsk: true } }), done({ st: { run: {} } }), done({ st: { reset: true } })],
    [true, false, false, false, false, false]);
});

/* ================================ parity, reads only ================================ */

test('parity --side batch-12a: lmMeta, every part tab Apps Script\'s lmMeta names, lmAplus_SP, lmAplus_CPC; lmMeta\'s day is its last full pass\'s; lmTick\'s times, calls, errors and notes ignored', async () => {
  const t = await afterFull(600);
  await t.aplusStart(DAY);
  await t.aplus();
  const meta = t.gsTab('lmMeta');
  same(SIDE_BATCHES['batch-12a'], ['lmMeta', 'lmAplus_SP', 'lmAplus_CPC']);
  same(lmSideNames(meta), ['lmMeta', ...meta.parts.listings.SP, ...meta.parts.listings.CPC, ...meta.parts.catalog.SP, ...meta.parts.catalog.CPC, 'lmAplus_SP', 'lmAplus_CPC']);
  same(lmSideNames(meta).length, 3 + 4 * 3);
  same([lmSideNames(null), lmSideNames({ parts: { listings: { SP: 'x', CPC: [1, 'lmListings_CPC_1_0', 'other'] } } })],
    [['lmMeta', 'lmAplus_SP', 'lmAplus_CPC'], ['lmMeta', 'lmListings_CPC_1_0', 'lmAplus_SP', 'lmAplus_CPC']]);
  // the day: lmMeta's last FULL pass (a light pass moves finishedAt on, not lastFull); a part tab's / an A+ tab's `at`
  same([sideDay('lmMeta', { data: { ...meta, finishedAt: '2026-12-09 09:15' } }), sideDay('lmMeta', { data: {} }),
    sideDay('lmListings_SP_3_0', { data: t.gsTab('lmListings_SP_3_0') }), sideDay('lmAplus_SP', { data: t.gsTab('lmAplus_SP') })], [DAY, null, DAY, DAY]);
  // the same pass read at other times, with other call counts, errors and notes: no difference
  const later = JSON.parse(JSON.stringify(meta));
  Object.assign(later, { kind: 'light', startedAt: 'x', finishedAt: 'y', upTo: 'z', nextRun: 'n', errors: ['e'], notes: ['n'], lastLight: {} });
  later.lastFull.startedAt = later.lastFull.finishedAt = 'w';
  later.readAt.SP.listings = 'v';
  later.aplus.SP.calls = 99; later.aplus.SP.at = 'u'; later.aplus.SP.atMs = 1;
  same(diffJson({ ok: true, data: meta }, { ok: true, data: later }, { ignore: sideIgnore('lmMeta'), tolerance: 0.005 }), []);
  later.counts.SP.skus = 500;
  same(diffJson({ ok: true, data: meta }, { ok: true, data: later }, { ignore: sideIgnore('lmMeta'), tolerance: 0.005 }).length, 1);   // a real difference still shows
  const part = t.gsTab('lmListings_SP_3_0'), part2 = JSON.parse(JSON.stringify(part));
  for (const s of Object.keys(part2.items)) { part2.items[s].readAt = 1; part2.items[s].rAt = 2; }
  same(diffJson({ data: part }, { data: part2 }, { ignore: sideIgnore('lmListings_SP_3_0'), tolerance: 0.005 }), []);
  assert.ok(SIDE_IGNORE_LM.every(k => sideIgnore('lmAplus_CPC').includes(k)));
  assert.ok(!sideIgnore('weekly').includes('readAt') && !sideIgnore('lmScr_SP_R').includes('readAt'), 'only lmTick\'s caches');
});

test('reads only: searchContentDocuments (A+) is on the read-only list (a GET, sent with AMAZON_WRITES=0); a POST there makes a document (createContentDocument): still a write; the light pass\'s question is searchListingsItems', () => {
  const docs = '/aplus/2020-11-01/contentDocuments?marketplaceId=ATVPDKIKX0DER&pageToken=t2';
  same([knownRead('GET', docs), isSpWrite('GET', docs)], ['searchContentDocuments (A+)', false]);
  assert.doesNotThrow(() => guardAmazonWrite('SP-API', false, 'GET', docs));
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    same([knownRead(m, docs), isSpWrite(m, docs)], [null, true]);
    assert.throws(() => guardAmazonWrite('SP-API', false, m, docs), AmazonWritesOffError);
  }
  same(knownRead('GET', '/aplus/2020-11-01/contentDocuments/d%2F1/asins?marketplaceId=ATVPDKIKX0DER&pageToken=t3'), 'listContentDocumentAsinRelations (A+)');
  same(knownRead('GET', '/aplus/2020-11-01/contentDocuments/d1?marketplaceId=ATVPDKIKX0DER&includedDataSet=CONTENTS,METADATA'), 'getContentDocument (A+)');
  same(knownRead('GET', '/listings/2021-08-01/items/SELLERSP?marketplaceIds=ATVPDKIKX0DER&lastUpdatedAfter=2026-12-08T07%3A35%3A00.000Z&sortBy=lastUpdatedDate&sortOrder=ASC&pageSize=20&includedData=summaries,attributes,issues'),
    'searchListingsItems');
});
