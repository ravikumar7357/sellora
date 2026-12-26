/* BATCH 12a-4: lmTick's write — the part tabs and lmMeta (ListingMatch.gs lmWrite_, lmMerge_, lmOldPart_, lmDropNew_, lmJoin_,
 * lmStale_, lmSup_, lmCounts_, lmFinishFull_). Each case runs the .gs itself and Sellora's port side by side
 * (listing-12-standin.ts LmBoth): LM_STATE, the scratch, the caches (lmMeta and every part tab), the calls to Amazon, the
 * alerts and the waits must come out the same. Both brands. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Brand } from '../src/core/amazon/types.ts';
import { storeOf } from '../src/core/gas/cache-doc.ts';
import { adsJobs } from '../src/modules/ads/timers/jobs.ts';
import { lmHash_ } from '../src/modules/listing/ai.ts';
import { LM_PARTS, lmWaiting } from '../src/modules/listing/timers/lm.ts';
import { LM_PART_MAX, LM_PART_SKUS } from '../src/modules/listing/timers/lm-core.ts';
import { LM_SUPPRESS_ACTS, lmJoin_, lmMerge_, lmStale_, lmSup_ } from '../src/modules/listing/timers/lm-write.ts';
import { same } from './ads-standin.ts';
import { Clock, type J } from './ads-13-standin.ts';
import { IST, LmBoth, LmReads, gsLm, lmCatalog, lmListText, lmListing, lmStockText, lmSupText, timers12, type LmReports } from './listing-12-standin.ts';

const BRANDS: Brand[] = ['SP', 'CPC'];
const S = (b: string, i: number) => b + '-' + String(i).padStart(3, '0');
const A = (b: string, i: number) => 'B0' + b.charAt(0) + String(i).padStart(7, '0');
const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);
const tabs = (base: string, b: string, P: number) => range(P, 0).map(i => base + '_' + b + '_' + P + '_' + i);

/** Amazon's listings and catalog for SKUs `ids` of each brand (`big`: a listing as long as Amazon allows; `kids`: a catalog
 *  entry with that many variation children, so it is long too). */
const shop = (ids: number[], o: { big?: (s: string) => boolean; kids?: number } = {}) => (r: LmReads) => {
  for (const b of BRANDS) {
    for (const i of ids) {
      r.items[b]![S(b, i)] = lmListing(S(b, i), A(b, i), o.big?.(S(b, i)) ? { big: true } : {});
      r.cat[b]![A(b, i)] = lmCatalog(A(b, i), o.kids ? { kids: range(o.kids).map(k => 'B0K' + String(k).padStart(7, '0')) } : {});
    }
  }
};
/** The three reports: All Listings names SKUs `ids`; Suppressed lists `sup` (default SKU 2); FBA stock has every SKU (4 × i). */
const reports = (ids: number[], o: { sup?: number[] } = {}): LmReports['plan'] => Object.fromEntries(BRANDS.map(b => [b, {
  L: { text: lmListText(ids.map((i): [string, string] => [S(b, i), A(b, i)])) },
  F: { text: lmSupText((o.sup ?? [2]).map((i): [string, string, string] => [S(b, i), 'Search suppressed', 'Missing main image'])) },
  S: { text: lmStockText(ids.map((i): [string, string, number] => [S(b, i), A(b, i), 4 * i])) },
}]));

/** Ticks of the full pass on both sides until it is done (at most `max`), compared after each. */
async function through(t: LmBoth, max = 6): Promise<number> {
  for (let n = 1; n <= max; n++) {
    await t.tick();
    await t.same();
    if (!t.ost.run) return n;
  }
  return max;
}
/** A SKU's record in the .gs's part tabs (lmMeta names them). */
const rec = (t: LmBoth, b: Brand, s: string): J => {
  const meta = t.gsTab('lmMeta'), P = meta.parts.listings[b].length;
  return t.gsTab(meta.parts.listings[b][lmHash_(s) % P]).items[s];
};
const asinsIn = (t: LmBoth, b: Brand): string[] => t.gsTab('lmMeta').parts.catalog[b].flatMap((n: string) => Object.keys(t.gsTab(n).items)).sort();

test('the constants and the small pieces, against the .gs: LM_PART_SKUS, LM_PART_MAX, LM_SUPPRESS_ACTS; lmJoin_ (this pass\'s read, else the last good one marked stale, else noRead; the reports\' facts), lmSup_, lmStale_, lmMerge_', () => {
  const now = IST('13:10'), g = gsLm({ now: () => now });
  same([LM_PART_SKUS, LM_PART_MAX, LM_SUPPRESS_ACTS], [g.LM_PART_SKUS, g.LM_PART_MAX, g.LM_SUPPRESS_ACTS]);
  const fresh = { 'SP-001': { sku: 'SP-001', asin: 'B0S0000001', as: 'BUYABLE,DISCOVERABLE', iss: [] }, 'SP-002': { sku: 'SP-002', asin: '', as: 'BUYABLE', iss: [] },
    'SP-003': { sku: 'SP-003', asin: 'B0S0000003', as: 'DISCOVERABLE', iss: [{ c: '1', s: 'ERROR', m: 'x', a: [], e: ['LISTING_SUPPRESSED'] }] } };
  const L = { 'SP-001': ['B0S0000001', 'Active', 5, 9.99, 'DEFAULT'], 'SP-002': ['B0S0000002', 'Inactive', null, null, 'AMAZON_NA'], 'SP-004': ['B0S0000004', 'Active', 0, 1, ''] };
  const F = { m: { 'SP-001': ['Search suppressed', 'Missing image', '2026-12-07'] }, at: now }, Sx = { m: { 'SP-001': 7, 'SP-003': 0 }, at: now };
  const olds: J[] = [undefined, { sku: 'SP-004', asin: 'B0S0000004', fyp: { r: 'Old', d: '', at: '' }, fba: 3, readAt: 5 }, { sku: 'SP-004', fyp: null }];
  let n = 0;
  for (const withF of [F, undefined]) for (const withS of [Sx, undefined]) for (const old of olds) for (const sku of ['SP-001', 'SP-002', 'SP-003', 'SP-004', 'SP-005']) {
    const ctx = () => ({ b: 'SP', L, F: withF, S: withS, rAt: now, fresh: JSON.parse(JSON.stringify(fresh)) });
    same(lmJoin_(ctx(), sku, old), g.lmJoin_(ctx(), sku, old));
    n++;
  }
  same(n, 60);
  // a few by eye: read this pass; not read but known (stale, the report's facts kept); never read (noRead)
  const ctx = { b: 'SP', L, F, S: Sx, rAt: now, fresh: JSON.parse(JSON.stringify(fresh)) };
  same(lmJoin_(ctx, 'SP-001', undefined), { sku: 'SP-001', asin: 'B0S0000001', as: 'BUYABLE,DISCOVERABLE', iss: [], b: 'SP', rs: 'Active', qty: 5, price: 9.99,
    ch: 'DEFAULT', rAt: now, fyp: { r: 'Search suppressed', d: 'Missing image', at: '2026-12-07' }, inSupReport: true, fba: 7,
    sup: { src: 'report', why: 'Search suppressed — Missing image' } });
  same(lmJoin_({ ...ctx, F: undefined, S: undefined }, 'SP-004', olds[1]), { sku: 'SP-004', asin: 'B0S0000004', fyp: { r: 'Old', d: '', at: '' }, fba: 3, readAt: 5,
    stale: 1, b: 'SP', rs: 'Active', qty: 0, price: 1, ch: '', rAt: now, fypStale: 1, inSupReport: true, fbaStale: 1, sup: { src: 'report', why: 'Old' } });
  same(lmJoin_(ctx, 'SP-005', undefined), { sku: 'SP-005', asin: '', readAt: 0, noRead: 1, b: 'SP', rs: '', qty: null, price: null, ch: '', rAt: now,
    fyp: null, inSupReport: false, fba: null, sup: null });
  for (const r of [{ as: 'BUYABLE' }, { as: 'BUYABLE,DISCOVERABLE', iss: [{ c: '9', m: 'm'.repeat(200), e: ['SEARCH_SUPPRESSED'] }] }, { fyp: { r: 'Gone', d: '' } },
    { iss: [{ e: ['OTHER'] }] }, { as: 'BUYABLE', iss: [{ c: '1', e: ['LISTING_SUPPRESSED'] }], fyp: { r: 'x', d: 'y' } }, {}]) same(lmSup_(r), g.lmSup_(r));
  same(lmSup_({ as: 'BUYABLE' }), { src: 'status', why: 'Buyable but not discoverable (Amazon status BUYABLE)' });
  same(lmStale_({ a: 1, b: { c: 2 } }), { a: 1, b: { c: 2 }, stale: 1 });
  const into = { a: 1 };
  lmMerge_(into, { b: 2, a: 3 });
  lmMerge_(into, null);
  same(into, { a: 3, b: 2 });
});

test('a first full pass, no lmMeta yet (600 SKUs a brand): parts of 250 → 3 part tabs a brand, a SKU / ASIN in part lmHash_ % 3; lmMeta names them with the counts and when each was read; the scratch dropped; lmFinishFull_: lastFull, the light pass from now on', async () => {
  const t = new LmBoth(IST('13:10'), reports(range(600), { sup: [2, 5] }), { reads: shop(range(600)) });
  same(await through(t), 1);
  const meta = t.gsTab('lmMeta');
  for (const b of BRANDS) {
    same([meta.parts.listings[b], meta.parts.catalog[b]], [tabs('lmListings', b, 3), tabs('lmCatalog', b, 3)]);
    for (const i of [0, 1, 2]) {
      assert.ok(Object.keys(t.gsTab('lmListings_' + b + '_3_' + i).items).every(s => lmHash_(s) % 3 === i));
      assert.ok(Object.keys(t.gsTab('lmCatalog_' + b + '_3_' + i).items).every(a => lmHash_(a) % 3 === i));
    }
    same(meta.counts[b], { skus: 600, status: { Active: 600 }, supReport: 2, supStatus: 0, fba: 600, stale: 0, noRead: 0, asins: 600, missing: 0, supEnforced: 600 });
    same(meta.readAt[b], { listings: '2026-12-08 13:10', reports: { L: '2026-12-08 13:10', F: '2026-12-08 13:10', S: '2026-12-08 13:10' } });
    const r = rec(t, b, S(b, 5));
    same([r.b, r.asin, r.rs, r.qty, r.price, r.ch, r.fyp, r.inSupReport, r.fba, r.sup.src, r.stale, r.noRead],
      [b, A(b, 5), 'Active', 5, 19.99, 'DEFAULT', { r: 'Search suppressed', d: 'Missing main image', at: '2026-12-07' }, true, 20, 'enforcement', undefined, undefined]);
  }
  same([meta.v, meta.hash, meta.kind, meta.startedAt, meta.upTo, meta.lastFull.brands, meta.lastFull.gaveUp, meta.errors, meta.notes],
    [1, 'h31', 'full', '2026-12-08 13:10', '2026-12-08 13:10', ['SP', 'CPC'], [], [], []]);
  same(meta.nextRun, 'full pass at 18:00 (its reports asked at 17:30) · light pass from 2026-12-08 13:25');
  same([t.ost.run, t.ost.lightFrom], [null, { SP: IST('13:10'), CPC: IST('13:10') }]);
  same(await t.ourScratch(), {});
  same(t.x.wrote, [...tabs('lmListings', 'SP', 3), ...tabs('lmCatalog', 'SP', 3), 'lmMeta', ...tabs('lmListings', 'CPC', 3), ...tabs('lmCatalog', 'CPC', 3)]);
  same([t.ourAlerts, t.dropped], [[], []]);
});

test('the next pass keeps the layout and the last good data: a SKU not read this time keeps its last record (stale); one never read is noRead; a SKU gone from the report takes its catalog entry with it, a parent ASIN stays; a report given up keeps the last pass\'s facts (fypStale)', async () => {
  const PA = (b: string) => 'B0' + b.charAt(0) + 'PARENT1';
  const t = new LmBoth(IST('13:10'), reports(range(300)), { reads: r => {
    shop(range(300))(r);
    for (const b of BRANDS) { r.cat[b]![A(b, 7)] = lmCatalog(A(b, 7), { parents: [PA(b)] }); r.cat[b]![PA(b)] = lmCatalog(PA(b), { kids: [A(b, 7)] }); }
  } });
  same(await through(t), 1);
  for (const b of BRANDS) same([t.gsTab('lmMeta').parts.listings[b], asinsIn(t, b).length, asinsIn(t, b).includes(PA(b))], [tabs('lmListings', b, 2), 301, true]);
  const old21 = Object.fromEntries(BRANDS.map(b => [b, rec(t, b, S(b, 21))]));
  // 18:10: SKU 300 is gone from the report, SKU 301 is new (Amazon has no listing for it yet); SKUs 21–40 cannot be read
  // (500, three times); the Suppressed listings and FBA stock reports cannot be asked for (400, three ticks: given up)
  t.clock.t = IST('18:10');
  const plan = reports([...range(299), 301], { sup: [3] });
  for (const b of BRANDS) { plan[b]!.F = { create: 400 }; plan[b]!.S = { create: 400 }; }
  await t.again(plan);
  t.reads(r => { r.fail = (kind, brand, first) => (kind === 'L' && first === S(brand, 21) ? 500 : undefined); });
  same(await through(t), 3);
  const meta = t.gsTab('lmMeta');
  for (const b of BRANDS) {
    same([meta.parts.listings[b], meta.parts.catalog[b]], [tabs('lmListings', b, 2), tabs('lmCatalog', b, 2)]);   // the layout kept
    same(meta.counts[b], { skus: 300, status: { Active: 300 }, supReport: 1, supStatus: 0, fba: 299, stale: 20, noRead: 1, asins: 300, missing: 20, supEnforced: 299 });
    // SKU 21 (its page, SKUs 21–40, not read): the last record, stale, the reports given up on kept from it; SKU 41: read now
    const r21 = rec(t, b, S(b, 21)), r41 = rec(t, b, S(b, 41)), r2 = rec(t, b, S(b, 2)), r301 = rec(t, b, S(b, 301));
    same([r21.stale, r21.readAt, r21.fyp, r21.fypStale, r21.fba, r21.fbaStale, r21.rAt], [1, old21[b].readAt, null, 1, 84, 1, r41.rAt]);
    assert.ok(r41.readAt > old21[b].readAt && r41.rAt > old21[b].rAt);
    same([r41.stale, r2.fyp && r2.fyp.r, r2.fypStale, r2.inSupReport], [undefined, 'Search suppressed', 1, true]);
    same([r301.noRead, r301.asin, r301.fyp, r301.inSupReport, r301.fba, r301.sup], [1, A(b, 301), undefined, null, undefined, null]);
    assert.equal(rec(t, b, S(b, 300)), undefined);
    same([asinsIn(t, b).includes(A(b, 300)), asinsIn(t, b).includes(PA(b)), asinsIn(t, b).includes(A(b, 301))], [false, true, false]);
    same([meta.readAt[b].reports.F, meta.readAt[b].reports.S], ['', '']);
  }
  same(meta.errors.length, 8);                                             // the last 8 of the pass
  same(meta.errors.at(-1), '[2026-12-08 18:11] CPC: gave up on 20 listings from CPC-021 after 3 tries — their last good data is kept');
  assert.ok(meta.errors.some((e: string) => /^\[2026-12-08 18:1\d\] CPC Suppressed listings report: SP-API 400 on \/reports\/2021-06-30\/reports :: /.test(e)));
  same(t.dropped, []);
  // the next day: both reports are back, SKUs 21–40 still cannot be read — their records (stale again) take this pass's
  // report facts and stock, no longer marked fypStale / fbaStale
  t.clock.t = IST('13:10', '2026-12-09');
  await t.again(reports([...range(299), 301], { sup: [3, 21] }));
  same(await through(t), 3);
  for (const b of BRANDS) {
    const r21 = rec(t, b, S(b, 21)), r3 = rec(t, b, S(b, 3));
    same([r21.stale, r21.readAt, r21.fypStale, r21.fyp && r21.fyp.r, r21.inSupReport, r21.fbaStale, r21.fba, r3.fypStale, r3.inSupReport],
      [1, old21[b].readAt, undefined, 'Search suppressed', true, undefined, 84, undefined, true]);
    same(t.gsTab('lmMeta').counts[b].supReport, 2);
  }
});

test('too big: a part past 1,000,000 characters lays the brand out again in twice the parts, under new names (a note); the parts of the too-small layout already written go, and the last pass\'s tabs once lmMeta names the new ones — Apps Script deletes them, Sellora keeps them (sellora.cache_doc has no delete) and nothing names them', async () => {
  const t = new LmBoth(IST('13:10'), reports(range(200)), { reads: shop(range(200)) });
  same(await through(t), 1);
  t.clock.t = IST('18:10');
  await t.again(reports(range(600)));
  t.reads(shop(range(600), { big: s => lmHash_(s) % 3 === 2, kids: 400 }));
  same(await through(t), 1);
  const meta = t.gsTab('lmMeta');
  for (const b of BRANDS) {
    same([meta.parts.listings[b], meta.parts.catalog[b]], [tabs('lmListings', b, 6), tabs('lmCatalog', b, 6)]);
    for (const n of [...meta.parts.listings[b], ...meta.parts.catalog[b]]) assert.ok(t.tabs.get(n)!.length <= LM_PART_MAX, n);
    same([meta.counts[b].skus, meta.counts[b].asins], [600, 600]);
  }
  same(meta.notes, ['[2026-12-08 18:10] Ridhi: listings laid out in 6 parts', '[2026-12-08 18:10] Ridhi: catalog laid out in 6 parts',
    '[2026-12-08 18:10] CPC: listings laid out in 6 parts', '[2026-12-08 18:10] CPC: catalog laid out in 6 parts']);
  same(t.dropped, ['lmListings_SP_3_0', 'lmListings_SP_3_1', 'lmListings_SP_1_0', 'lmCatalog_SP_1_0',
    'lmListings_CPC_3_0', 'lmListings_CPC_3_1', 'lmListings_CPC_1_0', 'lmCatalog_CPC_1_0']);
  // Sellora: still there, named by no lmMeta (each was logged as kept)
  for (const n of t.dropped) assert.notEqual(await t.t.services.cacheDocs!.read(storeOf(n), n), null, n);
  same(t.t.logs.filter(l => /an older layout's tab is kept/.test(l.msg)).map(l => l.o.tab), t.dropped);
});

test('the layout kept, then too big in the middle of the pass: a part lmMeta still names is never dropped then, only once lmMeta names the new layout', async () => {
  const t = new LmBoth(IST('13:10'), reports(range(400)), { reads: shop(range(400)) });
  same(await through(t), 1);
  t.clock.t = IST('18:10');
  await t.again(reports(range(400)));
  t.reads(shop(range(400), { big: s => lmHash_(s) % 2 === 1 }));       // part 1 of 2 grows past 1,000,000 characters
  same(await through(t), 1);
  for (const b of BRANDS) same([t.gsTab('lmMeta').parts.listings[b], t.gsTab('lmMeta').parts.catalog[b]], [tabs('lmListings', b, 4), tabs('lmCatalog', b, 2)]);
  same(t.dropped, ['lmListings_SP_2_0', 'lmListings_SP_2_1', 'lmListings_CPC_2_0', 'lmListings_CPC_2_1']);   // after lmMeta, not when part 1 grew
  same(t.t.logs.filter(l => /an older layout's tab is kept/.test(l.msg)).map(l => l.o.tab), t.dropped);
});

test('the time: the write goes on only while more than 30 seconds are left (here each cache write takes a minute); the next tick goes on from the part it reached', async () => {
  const t = new LmBoth(IST('13:10'), reports(range(600)), { reads: shop(range(600)) });
  t.slow = 60_000;
  const seen: string[] = [];
  for (let n = 1; n <= 6 && t.ost.run; n++) {
    await t.tick();
    await t.same();
    if (t.ost.run) seen.push(BRANDS.map(b => b + ' ' + t.xb(b).ph + ' ' + t.xb(b).wp + '/' + (t.xb(b).P ?? '-') + ' ' + t.xb(b).wc + '/' + (t.xb(b).PC ?? '-')).join(', '));
  }
  same(seen, ['SP write 3/3 1/3, CPC go 0/- 0/-', 'SP done 3/3 3/3, CPC write 1/3 0/3', 'SP done 3/3 3/3, CPC write 3/3 2/3']);
  same([t.ost.run, t.gsTab('lmMeta').lastFull.brands], [null, ['SP', 'CPC']]);
  // exactly 30 seconds left is not enough: a budget that leaves 90 s after Ridhi's reading (30 Listings pages × 250 ms,
  // 30 Catalog batches × 600 ms) writes one part, then stops
  const u = new LmBoth(IST('13:10'), reports(range(600)), { reads: shop(range(600)) });
  u.slow = 60_000;
  await u.tick(30 * 250 + 30 * 600 + 90_000);
  await u.same();
  same([u.xb('SP').ph, u.xb('SP').wp, u.xb('SP').wc, u.xb('CPC').ph], ['write', 1, 0, 'go']);
});

test('a write that fails: the error in LM_STATE as the .gs, the brand stays at its part, the next tick writes it again; lmMeta that cannot be written at the end: "could not write lmMeta", the pass still over', async () => {
  const t = new LmBoth(IST('13:10'), reports(range(300)), { reads: shop(range(300)) });
  t.failTab = n => n === 'lmCatalog_SP_2_1';
  await t.tick();
  await t.same();
  same([t.xb('SP').ph, t.xb('SP').wp, t.xb('SP').wc, t.xb('CPC').ph, t.ost.errors], ['write', 2, 1, 'go', ['[2026-12-08 13:10] stand-in: could not write lmCatalog_SP_2_1']]);
  t.failTab = () => false;
  same(await through(t), 1);
  same(t.gsTab('lmMeta').lastFull.brands, ['SP', 'CPC']);
  // the next pass: the third write of lmMeta (after each brand's) is lmFinishFull_'s — it fails
  t.clock.t = IST('18:10');
  await t.again();
  const n = { gs: 0, ours: 0 };
  t.failTab = (name, side) => name === 'lmMeta' && ++n[side] === 3;
  same(await through(t), 1);
  same([t.ost.run, t.ost.errors.at(-1), t.gsTab('lmMeta').lastFull.startedAt], [null, '[2026-12-08 18:10] could not write lmMeta: stand-in: could not write lmMeta', '2026-12-08 13:10']);
});

test('a brand that gave up (its All Listings report failed 3 times): lastFull names the other only, its parts and counts stay the last good ones; the alert as the .gs — with MAIL_OUT = 0 only logged, never mailed', async () => {
  const t = new LmBoth(IST('13:10'), reports(range(30)), { reads: shop(range(30)) });
  same(await through(t), 1);
  const before = t.gsTab('lmMeta');
  t.clock.t = IST('18:10');
  const plan = reports(range(30));
  plan.CPC!.L = { create: 400 };
  await t.again(plan);
  same(await through(t), 3);
  const meta = t.gsTab('lmMeta');
  same([meta.lastFull.brands, meta.lastFull.gaveUp, meta.parts.listings.CPC, meta.counts.CPC, meta.readAt.CPC], [['SP'], ['CPC'], before.parts.listings.CPC, before.counts.CPC, before.readAt.CPC]);
  same(t.ourAlerts, ['ListingMatch: The full listing pass could not read CPC (All Listings report failed 3 times). The cache keeps the last good data.']);
  same(t.t.services.jobMail.sentCount.sent, 0);
});

test('a side run writes side_ names only, never Apps Script\'s; with no lmMeta of its own it reads the last pass\'s records from Apps Script\'s (mirrored) copies, as the .gs reads its own', async () => {
  const live = new LmBoth(IST('13:10'), reports(range(30)), { reads: shop(range(30)) });
  same(await through(live), 1);
  const t = new LmBoth(IST('18:10'), reports(range(30)), { side: true, reads: shop(range(30)) });
  const docs = t.t.services.cacheDocs!;
  for (const [n, v] of live.tabs) { t.tabs.set(n, v); await docs.write(storeOf(n), n, JSON.parse(v)); }   // Apps Script's, mirrored
  t.reads(r => { r.fail = (kind, brand, first) => (kind === 'L' && first === S(brand, 1) ? 500 : undefined); });
  same(await through(t), 3);                                    // the page that fails is tried once a tick, 3 times
  for (const b of BRANDS) {
    same([rec(t, b, S(b, 1)).stale, rec(t, b, S(b, 1)).readAt, rec(t, b, S(b, 21)).stale], [1, rec(live, b, S(b, 1)).readAt, undefined]);
    same(t.gsTab('lmMeta').counts[b].stale, 20);
  }
  const names = (await docs.list()).map(r => r.name);
  same(names.filter(n => !n.startsWith('side_')).sort(), [...live.tabs.keys()].sort());
  for (const [n, v] of live.tabs) same(await docs.read(storeOf(n), n), JSON.parse(v));                   // Apps Script's untouched
  same(names.filter(n => n.startsWith('side_')).sort(), ['side_lmMeta', ...BRANDS.flatMap(b => ['side_lmCatalog_' + b + '_1_0', 'side_lmListings_' + b + '_1_0'])].sort());
});

test('the timer: lmTick at 13:10 does the whole pass in one tick (wrote: the part tabs and lmMeta; LM_TIMER_MIN stays 10); at 13:30 the A+ read (12a-5: the 13:00 pass is done), at 13:40 a light pass', async () => {
  const t = timers12({ clock: new Clock(IST('13:10')) });
  shop(range(5))(t.amazon.reads);
  t.amazon.lm.plan = reports(range(5));
  const job = adsJobs(t.services, t.log, t.clock.now).find(j => 'name' in j && j.name === 'lm');
  assert.ok(job && 'run' in job);
  let r = await job.run();
  same(r, { details: { wrote: ['lmListings_SP_1_0', 'lmCatalog_SP_1_0', 'lmMeta', 'lmListings_CPC_1_0', 'lmCatalog_CPC_1_0'] } });
  same([JSON.parse((await t.services.props!.getProperty('LM_STATE'))!).run, await t.services.props!.getProperty('LM_TIMER_MIN')], [null, null]);
  t.clock.t = IST('13:30');
  r = await job.run();
  same(r, { details: { wrote: ['lmAplus_SP', 'lmMeta', 'lmAplus_CPC'] } });          // the stand-in Amazon has no A+ documents
  t.clock.t = IST('13:40');
  r = await job.run();
  same(r, { details: { wrote: ['lmMeta'] } });                                      // nothing changed since 13:10: lmMeta says so
  same((await t.services.cacheDocs!.read('lm', 'lmMeta') as J).kind, 'light');
  same([lmWaiting(), Object.values(LM_PARTS).filter(Boolean).length], [[], 11]);
  assert.ok(t.amazon.calls.every(c => c.method === 'GET' || c.path === '/reports/2021-06-30/reports'), 'reads only');
});
