/* BATCH 12a-3: lmTick's reading — Listings Items and Catalog (ListingMatch.gs lmItems_, lmCatalogStep_, lmAsinsRead_,
 * lmCatRead_, lmItem_, lmCat_, lmPathOf_, lmIsAsin_). Each case runs the .gs itself and Sellora's port side by side
 * (listing-12-standin.ts LmBoth) on the same LM_STATE, the same time and the same stand-in Amazon: LM_STATE, the
 * scratch, every call to Amazon and the waits must come out the same. Both brands. Stand-ins only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SP_HOSTS, type Brand } from '../src/core/amazon/types.ts';
import { AmazonWritesOffError, guardAmazonWrite, isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { adsJobs } from '../src/modules/ads/timers/jobs.ts';
import { limgSeller_ } from '../src/modules/listing/plumbing.ts';
import { LM_PARTS } from '../src/modules/listing/timers/lm.ts';
import { lmCat_, lmIsAsin_, lmItem_, lmListingDeps, lmPathOf_ } from '../src/modules/listing/timers/lm-read.ts';
import { lmScr_, lmScrAll_, lmScrGet_ } from '../src/modules/listing/timers/lm-core.ts';
import { same } from './ads-standin.ts';
import { Clock, MIN, type J } from './ads-13-standin.ts';
import { IST, LmBoth, LmReads, LmReports, gsLm, gsLmAmazon, lmCatalog, lmListText, lmListing, timers12 } from './listing-12-standin.ts';

const BRANDS: Brand[] = ['SP', 'CPC'];
const LABEL = { SP: 'Ridhi', CPC: 'CPC' };
/** Brand b's i-th SKU and ASIN (a real-looking 10-character ASIN). */
const S = (b: string, i: number) => b + '-' + String(i).padStart(3, '0');
const A = (b: string, i: number) => 'B0' + b.charAt(0) + String(i).padStart(7, '0');
const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);
/** An LM_STATE error line of brand b (every case runs at 13:10). */
const ERR = (b: Brand, what: string) => '[2026-12-08 13:10] ' + LABEL[b] + ': ' + what;

/** n listings a brand on Amazon, each in the catalog (`big`: as long as Amazon allows; `parent`: every catalog entry names
 *  this parent ASIN, which Amazon also has). */
const shop = (n: number, o: { big?: boolean; parent?: (b: string) => string } = {}) => (r: LmReads) => {
  for (const b of BRANDS) {
    for (const i of range(n)) {
      r.items[b]![S(b, i)] = lmListing(S(b, i), A(b, i), o.big ? { big: true } : {});
      r.cat[b]![A(b, i)] = lmCatalog(A(b, i), o.parent ? { parents: [o.parent(b)] } : {});
    }
    if (o.parent) r.cat[b]![o.parent(b)] = lmCatalog(o.parent(b), { kids: range(n).map(i => A(b, i)) });
  }
};
/** Amazon's All Listings report naming n listings a brand (the other two reports as the stand-in has them); `late`: that
 *  brand's is still being made at the first check. */
const report = (n: number, late?: Brand): LmReports['plan'] => Object.fromEntries(BRANDS.map(b => [b, {
  L: { text: lmListText(range(n).map((i): [string, string] => [S(b, i), A(b, i)])), ...(b === late ? { status: ['IN_PROGRESS', 'DONE'] } : {}) },
}]));

/** The last pass's listings of brand b (lmMeta and its one part tab), on both sides. */
async function lastPass(t: LmBoth, b: Brand, skus: string[]): Promise<void> {
  const part = 'lmListings_' + b + '_1_0';
  for (const [n, v] of [['lmMeta', { parts: { listings: { [b]: [part] } } }], [part, { items: Object.fromEntries(skus.map(s => [s, {}])) }]] as [string, J][]) {
    t.tabs.set(n, JSON.stringify(v));
    await t.t.services.cacheDocs!.write('lm', n, v);
  }
}
/** Up to the reading: brand b's reports asked (and in, when Amazon has them) and its SKU list made. */
async function ready(t: LmBoth, b: Brand): Promise<void> { await t.reports(b); await t.skuList(b); await t.same(); }
/** A scratch tab gone, on both sides. */
async function gone(t: LmBoth, b: Brand, kind: string): Promise<void> {
  t.tabs.delete(lmScr_(b, kind));
  await t.t.services.scratch!.clear('lm', lmScr_(b, kind));
}

test('lmItem_, lmCat_, lmPathOf_, lmIsAsin_ as the .gs: a listing (what the seller set) and a catalog entry (what shoppers see)', () => {
  const now = IST('13:10'), g = gsLm({ now: () => now });
  gsLmAmazon(g, new LmReports(), new Map(), { reads: new LmReads() });          // ListingImages.gs's LIMG_ATTR, Research.gs's attrVal_
  const items: J[] = [
    lmListing('SP-001', 'B0S0000001'), lmListing('SP-002', 'B0S0000002', { parent: 'SP-P', big: true }),
    lmListing('SP-003', 'B0S0000003', { issues: [{ code: '1', severity: 'WARNING', message: 'x'.repeat(400), attributeNames: ['a', 'b', 'c', 'd', 'e'] }] }),
    { sku: 'BARE' }, { sku: 'NO-SUMMARY', attributes: { item_name: [{ value: 'From the attribute' }], color: [{ value: 'c'.repeat(200) }], material: [{ value: '' }] } },
  ];
  for (const it of items) same(lmItem_(it, now), g.lmItem_(it, now));
  same(lmItem_(items[0], now).sp, ['color', 'size', 'care_instructions']);       // material has only its tags: not filled
  const big = lmItem_(items[1], now);
  same([big.lvl, big.psku, big.theme, big.bl.length, big.bl[0].length, big.d.length, Object.keys(big.img), big.iss[0].e],
    ['child', 'SP-P', 'COLOR', 5, 500, 2000, ['MAIN', 'PT01'], ['SEARCH_SUPPRESSED']]);
  same(lmItem_(items[2], now).iss, [{ c: '1', s: 'WARNING', m: 'x'.repeat(300), a: ['a', 'b', 'c', 'd'] }]);
  const cats: J[] = [
    lmCatalog('B0S0000001'), lmCatalog('B0S0000002', { parents: ['B0SPARENT1', 'B0SPARENT1'], theme: 'COLOR' }), lmCatalog('B0SPARENT1', { kids: ['B0S0000001', 'B0S0000002'] }),
    { asin: 'B0S0000009' }, { asin: 'B0S0000008', summaries: [{ browseClassification: { displayName: 'Pillows', classificationId: '77' } }] },
    { asin: 'B0S0000007', salesRanks: [{ classificationRanks: [{ title: 'A', rank: 9, classificationId: '1' }, { title: 'B', rank: 3 }], displayGroupRanks: [{ title: 'D', rank: 0 }] }] },
  ];
  for (const it of cats) { same(lmCat_(it, now), g.lmCat_(it, now)); same(lmPathOf_(it), g.lmPathOf_(it)); }
  const c = lmCat_(cats[0], now);
  same([c.img.MAIN, c.vals, c.bc, c.bcIds], [{ u: 'https://m.media-amazon.com/images/I/B0S0000001-l.jpg', w: 1500, h: 1500 },
    { color: 'Blue', size: '18 x 18', pattern: '[object Object]' },                // an attribute with only its tags: attrVal_ hands back the entry (kept)
    'Home & Kitchen › Bedding › Bed Pillows', ['1055398', '1063252', '3732341']]);
  same([lmCat_(cats[1], now).pa, lmCat_(cats[5], now).rk, lmCat_(cats[5], now).rks], [['B0SPARENT1'], { main: null, sub: { r: 3, c: 'B' } },
    [{ id: '1', c: 'A', r: 9 }, { id: '', c: 'B', r: 3 }]]);
  for (const a of ['B0S0000001', 'b0s0000001', 'B0S000001', '', null, undefined, 'B0S00000011', 'B0S-000001']) same(lmIsAsin_(a), g.lmIsAsin_(a));
});

test('lmItems_ as the .gs: every SKU read, 20 a call, 250 ms apart, into scratch L; a listing Amazon does not return is left out (it keeps its last good data at the write); both brands', async () => {
  for (const b of BRANDS) {
    const t = new LmBoth(IST('13:10'), report(45), { reads: r => { shop(45)(r); delete r.items[b]![S(b, 7)]; } });
    await ready(t, b);
    const t0 = t.clock.t;
    await t.items(b);
    await t.same();
    same([t.clock.t - t0, t.xb(b).i, t.xb(b).n, t.xb(b).ki, t.xb(b).kx, t.xb(b).kf, t.xb(b).nL], [3 * 250, 45, 45, 1, 1, 1, 1]);
    same(t.amazon.reads.calls.map(c => c.split(' | ').length), [20, 20, 5]);
    const L = (await lmScrAll_(t.x, lmScr_(b, 'L'))).get(0);
    same([Object.keys(L.items).length, S(b, 7) in L.items, L.items[S(b, 1)].asin, L.items[S(b, 1)].readAt, L.items[S(b, 45)].readAt],
      [44, false, A(b, 1), t0, t0 + 500]);
  }
});

test('lmItems_ as the .gs: the last pass\'s SKUs are read first; once the report is in, its new SKUs are added (kx) and read, and the listings are finished (kf)', async () => {
  for (const b of BRANDS) {
    const t = new LmBoth(IST('13:10'), report(45, b), { reads: shop(45) });
    await lastPass(t, b, range(40).map(i => S(b, i)));
    await ready(t, b);
    same([t.xb(b).rep.L.st, t.xb(b).ks, t.xb(b).n], ['asked', 'cache', 40]);
    await t.items(b);
    await t.same();
    same([t.xb(b).i, t.xb(b).ki, t.xb(b).kx, t.xb(b).kf], [40, 1, 0, 0]);                  // read; the report is not in yet
    t.clock.t += 5 * MIN;
    await t.reports(b);                                                                     // in now: 5 SKUs the last pass did not have
    await t.items(b);
    await t.same();
    same([t.xb(b).i, t.xb(b).n, t.xb(b).kx, t.xb(b).kf, t.xb(b).nL], [45, 45, 1, 1, 2]);
    same((await lmScrGet_(t.x, lmScr_(b, 'K'))).list.slice(38), range(7, 39).map(i => S(b, i)));
  }
});

test('lmItems_ as the .gs: a full scratch piece (1,200,000 characters) is written and the reading goes on in the same tick; both brands', async () => {
  for (const b of BRANDS) {
    const t = new LmBoth(IST('13:10'), report(300), { reads: shop(300, { big: true }) });
    await ready(t, b);
    await t.items(b);
    await t.same();
    const L = await lmScrAll_(t.x, lmScr_(b, 'L'));
    same([t.xb(b).i, t.xb(b).ki, t.xb(b).nL, L.size], [300, 1, 2, 2]);
    same([...L.values()].reduce((n, p) => n + Object.keys(p.items).length, 0), 300);
    assert.ok(JSON.stringify(L.get(0).items).length >= 1_200_000, 'the first piece is full');
  }
});

test('lmItems_ as the .gs: 429 (after limgSp_\'s own three waits) → next tick; another failure → tried on the next ticks, then skipped after 3 (its last good data kept); no answer → next tick', async () => {
  for (const b of BRANDS) {
    // 429 on the second page, four times: this tick stops there; the next goes on from there
    let t = new LmBoth(IST('13:10'), report(45), { reads: r => { shop(45)(r); r.fail = (k, _b, first, n) => (k === 'L' && first === S(b, 21) && n < 4 ? 429 : undefined); } });
    await ready(t, b);
    const t0 = t.clock.t;
    await t.items(b);
    await t.same();
    same([t.clock.t - t0, t.xb(b).i, t.xb(b).nL, t.xb(b).ki, t.ost.errors], [250 + 1500 + 3000 + 4500, 20, 1, 0, [ERR(b, 'Amazon asked us to slow down (Listings) — next tick')]]);
    await t.items(b);
    await t.same();
    same([t.xb(b).i, t.xb(b).ki], [45, 1]);

    // 500 on the second page: tried again on the next two ticks, then skipped
    t = new LmBoth(IST('13:10'), report(45), { reads: r => { shop(45)(r); r.fail = (k, _b, first) => (k === 'L' && first === S(b, 21) ? 500 : undefined); } });
    await ready(t, b);
    for (const n of [1, 2]) {
      await t.items(b);
      await t.same();
      same([t.xb(b).i, t.xb(b).bt, t.ost.errors.at(-1)], [20, n, ERR(b, 'Listings page at ' + S(b, 21) + ': Listings — Amazon answered 500: InternalFailure: stand-in 500 — trying again')]);
    }
    await t.items(b);
    await t.same();
    same([t.xb(b).i, t.xb(b).bt, t.xb(b).miss, t.xb(b).ki, t.xb(b).kf, t.ost.errors.at(-1)],
      [45, 0, 20, 1, 1, ERR(b, 'gave up on 20 listings from ' + S(b, 21) + ' after 3 tries — their last good data is kept')]);

    // no answer at all (the network): next tick; what was read is written
    t = new LmBoth(IST('13:10'), report(45), { reads: r => { shop(45)(r); r.down = (k, _b, first) => k === 'L' && first === S(b, 41); } });
    await ready(t, b);
    await t.items(b);
    await t.same();
    same([t.xb(b).i, t.xb(b).nL, t.xb(b).ki], [40, 1, 0]);
    const url = SP_HOSTS.na + '/listings/2021-08-01/items/SELLER' + b + '?marketplaceIds=ATVPDKIKX0DER&identifiers=' + range(5, 41).map(i => S(b, i)).join(',')
      + '&identifiersType=SKU&pageSize=20&includedData=summaries,attributes,issues';
    // lmErr_ keeps 180 characters of a line: this one loses its end
    same(t.ost.errors.at(-1), '[2026-12-08 13:10] ' + (LABEL[b] + ': Listings page at ' + S(b, 41) + ': ' + ('Address unavailable: ' + url).slice(0, 140) + ' — next tick').slice(0, 180));
  }
});

test('lmItems_ as the .gs: its SKU list gone → read again; the report\'s scratch gone → asked again; no call with 40 seconds or less left; a scratch write that fails', async () => {
  for (const b of BRANDS) {
    let t = new LmBoth(IST('13:10'), report(45), { reads: shop(45) });
    await ready(t, b);
    await gone(t, b, 'K');
    await t.items(b);
    await t.same();
    same([t.xb(b).kl, t.xb(b).i, t.ost.errors], [0, 0, [ERR(b, 'the SKU list scratch tab is gone — reading the listings again')]]);

    // the report's scratch gone while its new SKUs are still to add (the list came from the last pass)
    t = new LmBoth(IST('13:10'), report(45, b), { reads: shop(45) });
    await lastPass(t, b, [S(b, 1)]);
    await ready(t, b);
    await t.reports(b);
    same(t.xb(b).rep.L.st, 'done');
    await gone(t, b, 'R');
    await t.items(b);
    await t.same();
    same([t.xb(b).rep.L, t.xb(b).kx, t.ost.errors], [{ st: 'new', t: 0 }, 0, [ERR(b, 'the report scratch tab is gone — asking again')]]);

    // the time: no call with 40 seconds or less left; the reading stops there and goes on next tick
    t = new LmBoth(IST('13:10'), report(45), { reads: shop(45) });
    await ready(t, b);
    await t.items(b, 40_000);
    await t.same();
    same([t.xb(b).i, t.amazon.reads.calls.length], [0, 0]);
    await t.items(b, 40_400);                                                // a page (then 40,150 left), a second (39,900): stop
    await t.same();
    same([t.xb(b).i, t.xb(b).ki, t.amazon.reads.calls.length], [40, 0, 2]);

    // the piece cannot be written: those listings are read again
    t = new LmBoth(IST('13:10'), report(45), { reads: shop(45) });
    await ready(t, b);
    t.full = true;
    await t.items(b);
    await t.same();
    same([t.xb(b).i, t.xb(b).nL, t.xb(b).ki, t.ost.errors], [0, 0, 0, [ERR(b, 'could not write the cache sheet — those listings are read again: stand-in: the sheet is full')]]);
  }
});

test('lmCatalogStep_ as the .gs: every ASIN of the listings read and of the report, 20 a call, 600 ms apart, into scratch C; a parent Amazon names joins the list and is read too', async () => {
  for (const b of BRANDS) {
    const parent = (x: string) => 'B0' + x.charAt(0) + 'PARENT1';
    const t = new LmBoth(IST('13:10'), report(45), { reads: shop(45, { parent }) });
    await ready(t, b);
    await t.items(b);
    const t0 = t.clock.t;
    await t.catalog(b);
    await t.same();
    same([t.clock.t - t0, t.xb(b).ca, t.xb(b).cx, t.xb(b).ci, t.xb(b).cn, t.xb(b).cf, t.xb(b).nC], [3 * 600, 1, 1, 46, 46, 1, 1]);
    // the first batch names the parent: it joins the end of the list, so the last batch is the last 5 and the parent
    same(t.amazon.reads.calls.filter(c => c.startsWith(b + ' C ')).map(c => c.split(' | ').length), [20, 20, 6]);
    const list = (await lmScrGet_(t.x, lmScr_(b, 'A'))).list;
    same([list.length, list.at(-1)], [46, parent(b)]);
    const C = (await lmScrAll_(t.x, lmScr_(b, 'C'))).get(0);
    same([C.items[parent(b)].kids.length, C.items[A(b, 1)].pa, C.items[A(b, 1)].bc, C.items[A(b, 1)].rk], [45, [parent(b)], 'Home & Kitchen › Bedding › Bed Pillows',
      { main: { r: 1234, c: 'Home & Kitchen' }, sub: { r: 42, c: 'Bed Pillows', id: '3732341' } }]);
  }
});

test('lmCatalogStep_ as the .gs: started before the listings are finished (the last pass\'s SKUs), it finishes only once they are and the report\'s ASINs are in', async () => {
  for (const b of BRANDS) {
    const t = new LmBoth(IST('13:10'), report(25, b), { reads: shop(25) });
    await lastPass(t, b, range(20).map(i => S(b, i)));
    await ready(t, b);
    await t.items(b);
    await t.catalog(b);
    await t.same();
    same([t.xb(b).kf, t.xb(b).ca, t.xb(b).cx, t.xb(b).ci, t.xb(b).cf], [0, 1, 0, 20, 0]);
    t.clock.t += 5 * MIN;
    await t.reports(b);
    await t.items(b);
    await t.catalog(b);
    await t.same();
    same([t.xb(b).kf, t.xb(b).cx, t.xb(b).ci, t.xb(b).cn, t.xb(b).cf, t.xb(b).nC], [1, 1, 25, 25, 1, 2]);
  }
});

test('lmCatalogStep_ as the .gs: 429 → next tick; another failure 3 times → skipped; its ASIN list gone → read again; a write that fails', async () => {
  for (const b of BRANDS) {
    let t = new LmBoth(IST('13:10'), report(45), { reads: r => { shop(45)(r); r.fail = (k, _b, first, n) => (k === 'C' && first === A(b, 21) && n < 4 ? 429 : undefined); } });
    await ready(t, b);
    await t.items(b);
    await t.catalog(b);
    await t.same();
    same([t.xb(b).ci, t.xb(b).cf, t.ost.errors], [20, 0, [ERR(b, 'Amazon asked us to slow down (Catalog) — next tick')]]);
    await t.catalog(b);
    await t.same();
    same([t.xb(b).ci, t.xb(b).cf], [45, 1]);

    t = new LmBoth(IST('13:10'), report(45), { reads: r => { shop(45)(r); r.fail = (k, _b, first) => (k === 'C' && first === A(b, 21) ? 503 : undefined); } });
    await ready(t, b);
    await t.items(b);
    for (const n of [1, 2]) {
      await t.catalog(b);
      await t.same();
      same([t.xb(b).ci, t.xb(b).cbt, t.ost.errors.at(-1)], [20, n, ERR(b, 'Catalog batch at ' + A(b, 21) + ': answered 503 — trying again')]);
    }
    await t.catalog(b);
    await t.same();
    same([t.xb(b).ci, t.xb(b).cbt, t.xb(b).cf, t.xb(b).nC, t.ost.errors.at(-1)], [45, 0, 1, 2, ERR(b, 'gave up on 20 catalog entries from ' + A(b, 21) + ' — their last good data is kept')]);

    // the ASIN list gone (Amazon answers again): read from the start
    t.amazon.reads.fail = () => undefined;
    t.gr.fail = () => undefined;
    await gone(t, b, 'A');
    t.xb(b).cf = 0;
    t.gst.run.B[b].cf = 0;
    await t.catalog(b);
    await t.same();
    same([t.xb(b).ca, t.xb(b).ci, t.xb(b).cf, t.xb(b).nC, t.ost.errors.at(-1)], [1, 45, 1, 1, ERR(b, 'the ASIN list is gone — reading the catalog again')]);

    t = new LmBoth(IST('13:10'), report(45), { reads: shop(45) });
    await ready(t, b);
    await t.items(b);
    t.full = true;
    await t.catalog(b);
    await t.same();
    same([t.xb(b).ca, t.xb(b).ci, t.ost.errors], [0, 0, [ERR(b, 'could not write the ASIN list — next tick')]]);
  }
});

test('reads only: searchListingsItems is on the read-only list (a GET, sent with AMAZON_WRITES=0); any other method on that path is still a write', () => {
  const search = '/listings/2021-08-01/items/SELLERSP?marketplaceIds=ATVPDKIKX0DER&identifiers=SP-001,SP%20002&identifiersType=SKU&pageSize=20&includedData=summaries,attributes,issues';
  same([knownRead('GET', search), isSpWrite('GET', search)], ['searchListingsItems', false]);
  assert.doesNotThrow(() => guardAmazonWrite('SP-API', false, 'GET', search));
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    same([knownRead(m, search), isSpWrite(m, search)], [null, true]);
    assert.throws(() => guardAmazonWrite('SP-API', false, m, search), AmazonWritesOffError);
  }
  same(knownRead('GET', '/listings/2021-08-01/items/SELLERSP/SP-001?marketplaceIds=ATVPDKIKX0DER&includedData=summaries'), 'getListingsItem');
  same(knownRead('GET', '/catalog/2022-04-01/items?marketplaceIds=ATVPDKIKX0DER&identifiers=B0S0000001&identifiersType=ASIN&pageSize=20'), 'searchCatalogItems');
});

test('the seller id: Sellora\'s setting first, else the stored one; a side run reads the real stored one and keeps what it learns under side_ only', async () => {
  const t = timers12({ env: { SP_SELLER_ID: '', CPC_SELLER_ID: '' } });
  const props = t.services.props!;
  await props.setProperty('SP_SELLER_ID', 'STORED');
  const side = lmListingDeps(t.deps(true));
  same(await limgSeller_(side, 'SP', ''), 'STORED');
  await side.props!.setProperty('CPC_SELLER_ID', 'LEARNT');
  same([await props.getProperty('CPC_SELLER_ID'), await props.getProperty('side_CPC_SELLER_ID'), await limgSeller_(side, 'CPC', '')], [null, 'LEARNT', 'LEARNT']);
  assert.equal(lmListingDeps(t.deps(false)).props, props);
  same(await limgSeller_(lmListingDeps(timers12().deps(false)), 'CPC', ''), 'SELLERCPC');       // the setting
});

test('the timer: at 13:10 a full pass goes straight through in one tick (reports, SKU lists, listings, catalog, then the write of 12a-4)', async () => {
  const t = timers12({ clock: new Clock(IST('13:10')) });
  shop(5)(t.amazon.reads);
  t.amazon.lm.plan = report(5);
  const job = adsJobs(t.services, t.log, t.clock.now).find(j => 'name' in j && j.name === 'lm');
  assert.ok(job && 'run' in job);
  const r = await job.run();
  same(r, { details: { wrote: ['lmListings_SP_1_0', 'lmCatalog_SP_1_0', 'lmMeta', 'lmListings_CPC_1_0', 'lmCatalog_CPC_1_0'] } });
  same(JSON.parse((await t.services.props!.getProperty('LM_STATE'))!).run, null);
  const meta = (await t.services.cacheDocs!.read('lm', 'lmMeta')) as J;
  for (const b of BRANDS) same([meta.counts[b].skus, meta.counts[b].asins, meta.counts[b].noRead], [5, 5, 0]);
  same(t.amazon.reads.calls, ['SP L ' + range(5).map(i => S('SP', i)).join(' | '), 'SP C ' + range(5).map(i => A('SP', i)).join(' | '),
    'CPC L ' + range(5).map(i => S('CPC', i)).join(' | '), 'CPC C ' + range(5).map(i => A('CPC', i)).join(' | ')]);
  same(Object.values(LM_PARTS).filter(Boolean).length, 11);
  assert.ok(t.amazon.calls.every(c => c.method === 'GET' || c.path === '/reports/2021-06-30/reports'), 'reads only');
});
