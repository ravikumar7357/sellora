/* SEARCH TERMS FROM DATADIVE (NEW, 17 Dec 2026; PR 1 of 2: the backend and `sellora keywords`) — st-dd-terms.ts (the maths),
 * st-dd.ts (the st:* routes, finding the niche, the ASIN index, the quota) and st-dd-hand.ts (the by-hand command), through the
 * real door with a STAND-IN DataDive (test/search-terms-dd-standin.ts: GET only, every call counted). No real DataDive, Amazon or
 * Claude; the three switches stay 0. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { ddSing_, ddTokens_, type DdKeyword } from '../src/modules/listing/create-dd-score.ts';
import { ST_CHECK_DEF, stBytes_, stCheck_, stCheckParams_, stKeep_, stOurs_, stRanked_, stTerms_, type StOpts } from '../src/modules/listing/st-dd-terms.ts';
import { ST_LEGACY_NOTE, ST_NO_NICHE, stNicheRule_ } from '../src/modules/listing/st-dd.ts';
import { keywordsByHand } from '../src/modules/listing/st-dd-hand.ts';
import {
  CUSHION, DAY, KEYWORDS, N_CUS, N_NAP, N_NEW, N_OLD, N_RUN, N_TBL, NAPKIN, PLACEMAT, RUNNER_2, ST_NOW, TABLECLOTH, TABLECLOTH_3,
  readIndex, stServer, type StStand,
} from './search-terms-dd-standin.ts';

/** The niche rule as Vansh wrote it (17 Dec 2026), with the Dive tokens left. */
const RULE = (left: string) => 'Make a Niche Dive in DataDive: 15 competitors for big sellers (tablecloths, cushion covers), 10 for others; always include one of our own ASINs; one niche per product type; it uses Dive tokens (' + left + ').';

const kws = (id: string): DdKeyword[] => KEYWORDS[id]!.filter(k => k.origin !== 'outlier').map(k => ({ kw: k.keyword, sv: k.searchVolume, rel: Number(k.relevancy), origin: 'mkl' }));
const TBL_OPTS: StOpts = {
  title: TABLECLOTH.t, bullets: TABLECLOTH.bl, now: TABLECLOTH.kw, brands: ['Fennco Styles', 'Benson Mills', 'Ridhi'],
  ours: stOurs_({ brand: 'Ridhi', productType: 'TABLECLOTH', product: 'Tablecloth', colour: 'Blue', size: '60x90', material: 'Cotton', shape: 'Rectangle', text: [TABLECLOTH.t, ...TABLECLOTH.bl].join(' ') }),
};
const words = (s: string) => ddTokens_(s).map(ddSing_);
const titleWords = new Set(words([TABLECLOTH.t, ...TABLECLOTH.bl].join(' ')));
const dd = (s: StStand) => s.calls.filter(p => p !== '/v1/quota');
const of = (s: StStand, id: string) => s.calls.filter(p => p.startsWith('/v1/niches/' + id + '/'));

/* ============================== the maths ============================== */

test('stBytes_: the words\' UTF-8 bytes; spaces and ; , . do not count (Listing Rules\' lrKwBytes)', () => {
  assert.equal(stBytes_('table cloth'), 10);
  assert.equal(stBytes_('a; b, c. d'), 4);
  assert.equal(stBytes_('café ñ'), 7, 'é and ñ are 2 bytes each');
  assert.equal(stBytes_(null), 0);
  assert.equal(stBytes_(''), 0);
});

test('stKeep_: our brand and hand-block-print words in TODAY\'s search terms, once each, in their order', () => {
  assert.deepEqual(stKeep_('hand block print Ridhi tablecloth Ridhi hand'), ['hand', 'block', 'print', 'ridhi']);
  assert.deepEqual(stKeep_('cotton print club pillow case'), ['cotton', 'print', 'club']);
  assert.deepEqual(stKeep_('handmade whimsical corner'), ['handmade', 'whimsical', 'corner']);
  assert.deepEqual(stKeep_('tablecloth linen'), []);
  assert.deepEqual(stKeep_(undefined), []);
});

test('stRanked_: search volume × (0.5 + relevancy) as ddPlan_; one keyword per wording; the Spanish ones after the English', () => {
  const r = stRanked_([
    { kw: 'b low relevancy', sv: 1200, rel: 0, origin: 'mkl' },        // 600
    { kw: 'mantel de mesa', sv: 90000, rel: 1, origin: 'mkl' },        // Spanish: last however big
    { kw: 'a high relevancy', sv: 1000, rel: 1, origin: 'mkl' },       // 1500
    { kw: 'c middle', sv: 1100, rel: 0.5, origin: 'mkl' },             // 1100
    { kw: 'A High Relevancy', sv: 5, rel: 0, origin: 'mkl' },          // the same words: dropped
    { kw: 'over one', sv: 100, rel: 7, origin: 'mkl' },                // relevancy counted at most 1: 150
  ]);
  assert.deepEqual(r.map(k => k.kw), ['a high relevancy', 'c middle', 'b low relevancy', 'over one', 'mantel de mesa']);
});

test('stTerms_: ranked; true for our product; no title / bullet word; never a word twice; ≤ 249 bytes; everything left out says why', () => {
  const t = stTerms_(kws(N_TBL), TBL_OPTS);
  assert.ok(t.bytes <= 249 && t.bytes >= 240, 'fills the 249 bytes: ' + t.bytes);
  assert.equal(stBytes_(t.kw), t.bytes);
  assert.equal(t.kwMax, 249);
  // our protected words from today's search terms first (kept once even though the title has them)
  assert.deepEqual(t.kept, ['hand', 'block', 'print', 'ridhi']);
  assert.ok(t.kw.startsWith('hand block print ridhi '));
  const ws = t.kw.split(' ');
  assert.equal(new Set(ws.map(ddSing_)).size, ws.length, 'no word twice');
  for (const w of ws.slice(4)) assert.ok(!titleWords.has(ddSing_(w)), 'a title / bullet word in the search terms: ' + w);
  for (const w of ['fennco', 'styles', 'benson', 'mills', 'angry', 'orange', 'red', 'vinyl', 'linen', 'best', 'waterproof', 'outdoor', 'the', 'and', 'of']) {
    assert.ok(!words(t.kw).includes(ddSing_(w)), 'must not use "' + w + '": ' + t.kw);
  }
  // used in value order (the biggest first)
  assert.deepEqual(t.used.slice(0, 4).map(u => [u.kw, u.words.join(' ')]), [['table cloth', 'cloth'], ['farmhouse tablecloth', 'farmhouse'], ['christmas tablecloth', 'christmas'], ['wedding tablecloth', 'wedding']]);
  assert.ok(t.used.every((u, i) => i === 0 || u.value <= t.used[i - 1]!.value));
  const why = Object.fromEntries(t.left.map(l => [l.kw, l.why]));
  assert.equal(why['tablecloth'], 'already in the title or bullets');
  assert.equal(why['red tablecloth'], 'colour "red" is not ours');
  assert.equal(why['vinyl tablecloth'], 'material "vinyl" is not ours');
  assert.equal(why['boho table linens'], 'material "linen" is not ours');
  assert.equal(why['tablecloth 60x120'], 'number 120 is not our size or pack');
  assert.equal(why['best tablecloth'], 'restricted word "best"');
  assert.equal(why['fennco styles tablecloth'], 'another brand (Fennco Styles)', 'a competitor\'s brand from the niche');
  assert.equal(why['benson mills tablecloth'], 'another brand (Benson Mills)');
  assert.equal(why['angry orange tablecloth'], 'another brand (Angry Orange)', 'a brand the team watches');
  assert.equal(why['dining table cloth'], 'its words are already in the search terms or the title');
  assert.equal(why['machine washable tablecloth'], 'already in the title or bullets', 'a claim our bullets make is fine; its words are already there');
  assert.equal(why['60 x 90'], 'only a number');
  assert.match(why['housewarming tablecloth']!, /^no room: needs 12 bytes, \d+ left$/);
  assert.match(why['mantel de mesa']!, /^no room/, 'Spanish keywords come last');
  assert.equal(why['Table Cloth'], undefined, 'the same words twice are counted once');
  assert.deepEqual(t.held.map(h => [h.kw, h.claim]), [['waterproof tablecloth', 'waterproof'], ['outdoor tablecloth', 'outdoor']], 'claims our text does not make are held back');
  assert.equal(t.of, t.used.length + t.left.length + t.held.length);
});

test('stTerms_: a smaller limit; the page\'s own keep words first; "never use" words; no keywords at all', () => {
  const small = stTerms_(kws(N_TBL), { ...TBL_OPTS, kwMax: 60 });
  assert.ok(small.bytes <= 60 && small.kwMax === 60);
  const keep = stTerms_(kws(N_TBL), { ...TBL_OPTS, now: '', keep: ['Jaipur'], avoid: ['christmas'] });
  assert.deepEqual(keep.kept, ['jaipur']);
  assert.ok(keep.kw.startsWith('jaipur cloth farmhouse'));
  assert.equal(keep.left.find(l => l.kw === 'christmas tablecloth')!.why, 'never use "christmas"');
  const none = stTerms_([], TBL_OPTS);
  assert.deepEqual([none.kw, none.used, none.left, none.of], ['hand block print ridhi', [], [], 0]);
});

test('stCheck_ (Listing Health): missing top keywords and wasted bytes; fails at 3+ missing or 20+ wasted bytes; the limits can be changed', () => {
  const c = stCheck_(kws(N_TBL), TBL_OPTS);
  assert.equal(c.top.length, 15);
  assert.equal(c.top[0]!.kw, 'tablecloth');
  assert.ok(!c.top.some(k => /red|vinyl|best|fennco|waterproof|mantel/.test(k.kw)), 'only keywords true for us, English only');
  assert.equal(c.missing.length, 12);
  assert.deepEqual(c.missing[0], { kw: 'table cloth', sv: 80000, words: ['cloth'] });
  assert.deepEqual(c.wasted.words.map(w => [w.w, w.why, w.bytes]), [['tablecloth', 'in the title or bullets', 10], ['linens', 'said twice', 6], ['and', 'a joining word', 3],
    ['angry', 'another brand', 5], ['orange', 'another brand', 6]], 'hand block print Ridhi are ours: kept, not wasted');
  assert.equal(c.wasted.bytes, 30);
  assert.equal(c.bytes, stBytes_(TABLECLOTH.kw));
  assert.equal(c.fail, true);
  assert.equal(c.why, '12 of DataDive\'s top 15 keywords missing (table cloth, farmhouse tablecloth, christmas tablecloth …); 30 bytes wasted (10 on title / bullet words, 6 said twice, 11 on another brand, 3 on joining words)');
  assert.equal(stCheck_(kws(N_TBL), TBL_OPTS, { top: 15, missing: 13, waste: 20 }).fail, true, '30 wasted bytes still fail');
  assert.equal(stCheck_(kws(N_TBL), TBL_OPTS, { top: 15, missing: 13, waste: 31 }).fail, false);
  // the suggested search terms pass
  const fixed = stCheck_(kws(N_TBL), { ...TBL_OPTS, now: stTerms_(kws(N_TBL), TBL_OPTS).kw });
  assert.deepEqual([fixed.missing, fixed.wasted.bytes, fixed.fail, fixed.why], [[], 0, false, 'Covers DataDive\'s top 15 keywords; no bytes wasted.']);
  assert.deepEqual(stCheckParams_(), ST_CHECK_DEF);
  assert.deepEqual(ST_CHECK_DEF, { top: 15, missing: 3, waste: 20 });
  assert.deepEqual(stCheckParams_({ top: '5', missing: 'x', waste: 0 }), { top: 5, missing: 3, waste: 20 });
  assert.deepEqual(stCheckParams_({ top: 999, missing: 99, waste: 9999 }), { top: 50, missing: 50, waste: 500 });
});

/* ============================== the setting ============================== */

test('SEARCH_TERMS_SOURCE: legacy when not set (the default until checked); a wrong value stops the backend at start', () => {
  assert.equal(loadConfig({ LOG_LEVEL: 'silent' }).SEARCH_TERMS_SOURCE, 'legacy');
  assert.equal(loadConfig({ LOG_LEVEL: 'silent', SEARCH_TERMS_SOURCE: ' ' }).SEARCH_TERMS_SOURCE, 'legacy');
  assert.equal(loadConfig({ LOG_LEVEL: 'silent', SEARCH_TERMS_SOURCE: 'datadive' }).SEARCH_TERMS_SOURCE, 'datadive');
  assert.throws(() => loadConfig({ LOG_LEVEL: 'silent', SEARCH_TERMS_SOURCE: 'claude' }), /SEARCH_TERMS_SOURCE/);
});

test('legacy: every st:* route says so and DataDive is never asked (both brands)', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer({ env: { SEARCH_TERMS_SOURCE: '' } });
  const st = await s.get('route=st:status');
  assert.deepEqual(st, { ok: true, source: 'legacy', kwMax: 249, kept: 'memory', index: null, building: null, note: ST_LEGACY_NOTE });
  const legacy = { ok: true, source: 'legacy', note: ST_LEGACY_NOTE };
  assert.deepEqual(await s.get('route=st:index'), legacy);
  for (const brand of ['SP', 'CPC']) {
    assert.deepEqual(await s.post('st:terms', { brand, sku: brand === 'SP' ? TABLECLOTH.sku : CUSHION.sku }), legacy);
    assert.deepEqual(await s.post('st:check', { brand, items: [{ sku: 'X' }] }), legacy);
    assert.deepEqual(await s.post('st:pick', { brand, asin: TABLECLOTH.asin, niche: N_TBL }), legacy);
  }
  assert.deepEqual(s.calls, [], 'no DataDive call in legacy');
  assert.equal(s.store.rows.size, 0);
  await s.close();
});

/* ============================== st:status and the quota ============================== */

test('GET st:status: DataDive\'s quota (Dive tokens used / left), kept 10 minutes; an unknown shape is said, never guessed; no key', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer();
  const r = await s.get('route=st:status');
  assert.deepEqual(r, { ok: true, source: 'datadive', kwMax: 249, kept: 'memory', index: null, building: null, quota: { used: 412, capacity: 1000, left: 588, refresh: '2027-01-01T00:00:00Z' } });
  await s.get('route=st:status');
  assert.deepEqual(s.calls, ['/v1/quota'], 'the second ask is free');
  await s.close();
  const wrapped = await stServer({ quota: { data: { nextRefreshDate: '', features: { DIVED_ASINS: { used: '5', capacity: 10 } } } } });
  assert.deepEqual((await wrapped.get('route=st:status')).quota, { used: 5, capacity: 10, left: 5, refresh: '' });
  await wrapped.close();
  const odd = await stServer({ quota: { tokens: 7 } });
  const o = await odd.get('route=st:status');
  assert.equal(o.quota, null);
  assert.equal(o.quotaError, 'DataDive answered the quota in a shape Sellora does not know (no features.DIVED_ASINS)');
  await odd.close();
  const down = await stServer({ down: () => true });
  assert.match((await down.get('route=st:status')).quotaError, /^DataDive 503/);
  await down.close();
  const nokey = await stServer({ env: { DD_API_KEY: '' } });
  const n = await nokey.get('route=st:status');
  assert.deepEqual([n.quota, n.quotaError], [null, 'DD_API_KEY is not set on the backend (Script Properties).']);
  assert.deepEqual(nokey.calls, []);
  await nokey.close();
});

/* ============================== st:index ============================== */

test('GET st:index: our niches read 25 a step (pages of 50), our ASINs and product types added; kept 7 days; refresh=1 reads again', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer({ extra: 55 });        // 5 niches + 55 fillers = 60: two pages, three steps of competitors
  const first = await s.get('route=st:index');
  assert.deepEqual(first, { ok: true, done: false, read: 0, of: 60, source: 'datadive' });
  assert.deepEqual(s.calls, ['/v1/niches?pageSize=50&currentPage=1', '/v1/niches?pageSize=50&currentPage=2']);
  assert.ok(s.store.rows.has('index:build'));
  assert.deepEqual(await s.get('route=st:index'), { ok: true, done: false, read: 25, of: 60, source: 'datadive' });
  const busy = await s.get('route=st:status');
  assert.deepEqual([busy.index, busy.building], [null, { read: 25, of: 60 }], 'the index in use stays until a new one is finished');
  assert.deepEqual(await s.get('route=st:index'), { ok: true, done: false, read: 50, of: 60, source: 'datadive' });
  const done = await s.get('route=st:index');
  assert.deepEqual(done, { ok: true, done: true, read: 60, of: 60, builtAt: '2026-12-17T06:00:00.000Z', old: false, niches: 60, asins: 64, types: ['TABLECLOTH', 'TABLE_RUNNER'],
    withOurs: 3, failed: [], source: 'datadive' });
  assert.equal(s.calls.filter(p => p.endsWith('/competitors')).length, 60);
  assert.ok(s.store.rows.has('index:all') && !s.store.rows.has('index:build'));
  const n = s.calls.length;
  assert.equal((await s.get('route=st:index')).done, true);
  assert.equal(s.calls.length, n, 'a fresh index: no DataDive call');
  t.mock.timers.setTime(ST_NOW + 7 * DAY);
  assert.deepEqual(await s.get('route=st:index'), { ok: true, done: false, read: 0, of: 60, source: 'datadive' }, '7 days old: read again');
  await s.close();
  const r = await stServer();
  await readIndex(r);
  const k = r.calls.length;
  assert.equal((await readIndex(r, true)).done, true);
  assert.equal(r.calls.length - k, 6, 'refresh=1: the list and 5 niches\' competitors again');
  r.setDown(p => p.endsWith('/competitors') && p.includes(N_NAP));
  const f = await readIndex(r, true);
  assert.deepEqual(f.failed, [{ id: N_NAP, error: 'DataDive 503: {"message":"Service Unavailable"}' }], 'a niche that cannot be read is listed, the rest go on');
  r.setDown(p => p.startsWith('/v1/niches?'));
  assert.deepEqual(await r.get('route=st:index&refresh=1'), { ok: false, error: 'DataDive 503: {"message":"Service Unavailable"}', source: 'datadive' });
  await r.close();
  const nokey = await stServer({ env: { DD_API_KEY: '' } });
  assert.deepEqual(await nokey.get('route=st:index'), { ok: false, error: 'DD_API_KEY is not set on the backend (Script Properties).' });
  await nokey.close();
});

/* ============================== st:terms ============================== */

test('POST st:terms (Ridhi): the niche found by our ASIN, read once (4 reads) and kept: a second ask is free; 7 days old or Refresh → read again', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer();
  await readIndex(s);
  s.calls.length = 0;
  const r = await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.source, r.brand, r.sku, r.asin], ['datadive', 'SP', TABLECLOTH.sku, TABLECLOTH.asin]);
  assert.deepEqual(r.niche, { id: N_TBL, label: 'tablecloth', hero: 'tablecloth', researched: '2026-12-12T06:00:00Z', marketplace: 'US', via: 'asin', by: TABLECLOTH.asin,
    keywords: 65, outliers: 1, competitors: 3, readAt: '2026-12-17T06:00:00.000Z', cached: false,
    others: [{ id: N_OLD, label: 'tablecloth (old)', hero: 'tablecloth (old)', researched: '2026-06-01T06:00:00Z', marketplace: 'US' }] });
  const want = stTerms_(kws(N_TBL), TBL_OPTS);
  assert.equal(r.kw, want.kw, 'the same search terms as the maths with Sellora\'s copy of the listing');
  assert.equal(r.bytes, stBytes_(r.kw));
  assert.ok(r.bytes <= 249);
  assert.deepEqual(r.kept, ['hand', 'block', 'print', 'ridhi']);
  assert.equal(r.used[0].kw, 'table cloth');
  assert.equal(r.leftCount, want.left.length);
  assert.deepEqual(r.held.map((h: { kw: string }) => h.kw), ['waterproof tablecloth', 'outdoor tablecloth']);
  assert.deepEqual(r.quota, { used: 412, capacity: 1000, left: 588, refresh: '2027-01-01T00:00:00Z' });
  assert.deepEqual(r.tried, ['pick SP|B0OURTCP01: none', 'pick SP|B0OURTC001: none']);
  assert.deepEqual(of(s, N_TBL).sort(), ['/v1/niches/NicheTbl01/competitors', '/v1/niches/NicheTbl01/keywords', '/v1/niches/NicheTbl01/ranking-juices', '/v1/niches/NicheTbl01/roots']);
  assert.ok(!s.calls.some(p => p.includes('searchAsin')), 'the index found it: no DataDive search');
  assert.ok(s.store.rows.has('niche:' + N_TBL), 'kept in sellora.dd_cache');
  // a second ask: no DataDive call at all
  const n = s.calls.length;
  const again = await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku });
  assert.equal(s.calls.length, n, 'cache hit = no call');
  assert.deepEqual([again.niche.cached, again.kw], [true, r.kw]);
  // 6 days later: still kept; 7 days: read again
  t.mock.timers.setTime(ST_NOW + 6 * DAY);
  await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku });
  assert.equal(of(s, N_TBL).length, 4);
  t.mock.timers.setTime(ST_NOW + 7 * DAY);
  const old = await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku });
  assert.deepEqual([of(s, N_TBL).length, old.niche.cached, old.niche.readAt], [8, false, '2026-12-24T06:00:00.000Z']);
  await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku, refresh: true });
  assert.equal(of(s, N_TBL).length, 12, 'Refresh reads it again');
  await s.close();
});

test('POST st:terms (CPC): found by the PARENT ASIN; our CPC words kept once; a CPC competitor\'s brand left out', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer();
  await readIndex(s);
  const r = await s.post('st:terms', { brand: 'CPC', sku: CUSHION.sku });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.brand, r.niche.id, r.niche.via, r.niche.by], ['CPC', N_CUS, 'parent', 'B0CPCCCP01']);
  assert.equal(r.kw, 'cotton print club throw pillow cases decorative boho');
  assert.deepEqual(r.kept, ['cotton', 'print', 'club']);
  const why = Object.fromEntries(r.left.map((l: { kw: string; why: string }) => [l.kw, l.why]));
  assert.equal(why['miulee pillow covers'], 'another brand (MIULEE)');
  assert.equal(why['blue pillow covers'], 'colour "blue" is not ours');
  assert.equal(why['pillow covers 20x20'], 'number 20 is not our size or pack');
  assert.equal(why['cotton print club cushion'], 'already in the title or bullets', 'our own brand is never "another brand"');
  // the same SKU asked as Ridhi: not ours there
  const sp = await s.post('st:terms', { brand: 'SP', sku: CUSHION.sku });
  assert.equal(sp.niche, null);
  await s.close();
});

test('finding the niche: sibling, competitors (a NEW listing), DataDive\'s search by ASIN, our "one niche per product type" rule, the niche given', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer();
  await readIndex(s);
  const sib = await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH_3.sku });
  assert.deepEqual([sib.niche.id, sib.niche.via, sib.niche.by], [N_TBL, 'sibling', TABLECLOTH.asin]);
  // a new listing: no SKU yet, the competitors' ASINs and the text typed so far
  const fresh = await s.post('st:terms', { brand: 'SP', asins: ['b0compnp01', 'B0COMPNP02', 'nope'], title: 'Ridhi Blue Cotton Napkins Set of 4', bullets: ['Soft'] });
  assert.equal(fresh.ok, true, JSON.stringify(fresh));
  assert.deepEqual([fresh.niche.id, fresh.niche.via, fresh.niche.by, fresh.kw], [N_NAP, 'competitor', 'B0COMPNP01', 'cloth dinner']);
  assert.deepEqual(fresh.left, [{ kw: 'hiasan napkins', sv: 3000, why: 'another brand (Hiasan)' }]);
  // dived after the index was read: DataDive's ?searchAsin= finds it, kept 7 days
  const before = s.calls.length;
  const pm = await s.post('st:terms', { brand: 'SP', sku: PLACEMAT.sku });
  assert.deepEqual([pm.niche.id, pm.niche.via, pm.niche.by], [N_NEW, 'search', PLACEMAT.asin]);
  assert.ok(s.calls.slice(before).includes('/v1/niches?pageSize=50&currentPage=1&searchAsin=B0OURPM001'));
  assert.ok(s.store.rows.has('find:B0OURPM001'));
  const n = s.calls.length;
  await s.post('st:terms', { brand: 'SP', sku: PLACEMAT.sku });
  assert.equal(s.calls.length, n, 'the search answer and the niche are kept: no call');
  // in no niche, but a niche holds one of our ASINs of the same product type
  const run = await s.post('st:terms', { brand: 'SP', sku: RUNNER_2.sku });
  assert.deepEqual([run.niche.id, run.niche.via, run.niche.by, run.kw], [N_RUN, 'type', 'TABLE_RUNNER', 'christmas boho']);
  // the niche picked by hand on the screen (Create Listing)
  const given = await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku, niche: N_OLD });
  assert.deepEqual([given.niche.id, given.niche.via, given.niche.label], [N_OLD, 'given', 'tablecloth (old)']);
  const byNiche = await s.post('st:terms', { brand: 'CPC', niche: N_CUS, title: 'CPC Cushion Cover' });
  assert.deepEqual([byNiche.ok, byNiche.niche.id, byNiche.niche.via], [true, N_CUS, 'given']);
  await s.close();
});

test('no niche: today\'s search terms stay (fallback legacy) and the screen gets "No DataDive niche for this product." + our niche rule', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer();
  await readIndex(s);
  const r = await s.post('st:terms', { brand: 'SP', sku: NAPKIN.sku });
  assert.deepEqual(r, { ok: true, source: 'datadive', niche: null, fallback: 'legacy', note: ST_NO_NICHE, how: RULE('588 left'),
    tried: ['pick SP|B0OURNK001: none', 'index (5 niches, read 2026-12-17): none of 1 ASIN(s)', 'search B0OURNK001: none', 'product type TABLE_NAPKIN: no niche holds one of our ASINs of this type'],
    indexAt: '2026-12-17T06:00:00.000Z', quota: { used: 412, capacity: 1000, left: 588, refresh: '2027-01-01T00:00:00Z' } });
  assert.equal(ST_NO_NICHE, 'No DataDive niche for this product.');
  assert.equal(stNicheRule_(null), RULE('DataDive did not say how many are left'));
  assert.equal(stNicheRule_(1234), RULE('1,234 left'));
  // "none" is kept a day, then asked again
  const n = s.calls.length;
  await s.post('st:terms', { brand: 'SP', sku: NAPKIN.sku });
  assert.equal(s.calls.length, n);
  t.mock.timers.setTime(ST_NOW + DAY);
  await s.post('st:terms', { brand: 'SP', sku: NAPKIN.sku });
  assert.ok(s.calls.slice(n).includes('/v1/niches?pageSize=50&currentPage=1&searchAsin=B0OURNK001'));
  // never a dive: nothing but GETs (the stand-in fails any other method), no dive / re-dive path
  assert.ok(!s.calls.some(p => /dive|add-keywords/i.test(p)));
  // without the index (never read): the search still finds a niche
  const noIdx = await stServer();
  const pm = await noIdx.post('st:terms', { brand: 'SP', sku: PLACEMAT.sku });
  assert.deepEqual([pm.niche.via, pm.tried[1]], ['search', 'index: not read yet']);
  await noIdx.close();
  await s.close();
});

test('DataDive down: said, with fallback legacy (the screen keeps today\'s terms); a niche kept before is used, marked old', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer();
  await readIndex(s);
  const ok = await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku });
  t.mock.timers.setTime(ST_NOW + 8 * DAY);
  s.setDown(() => true);
  const stale = await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku });
  assert.equal(stale.ok, true, JSON.stringify(stale));
  assert.deepEqual([stale.niche.stale, stale.niche.cached, stale.kw], [true, true, ok.kw]);
  assert.deepEqual(stale.warnings, ['DataDive could not be read (DataDive 503: {"message":"Service Unavailable"}) — the copy kept on 2026-12-17 is used']);
  assert.equal(stale.quota, null);
  assert.match(stale.quotaError, /^DataDive 503/);
  // never read before: no copy → fallback legacy
  const cus = await s.post('st:terms', { brand: 'CPC', sku: CUSHION.sku });
  assert.deepEqual([cus.ok, cus.fallback, cus.error, cus.niche.id], [false, 'legacy', 'DataDive could not be read: DataDive 503: {"message":"Service Unavailable"}', N_CUS]);
  // the index does not know it and the search fails → fallback legacy
  const pm = await s.post('st:terms', { brand: 'SP', sku: PLACEMAT.sku });
  assert.deepEqual([pm.ok, pm.fallback, pm.error], [false, 'legacy', 'DataDive could not be read: DataDive 503: {"message":"Service Unavailable"}']);
  await s.close();
});

test('POST st:terms: what the request sends wins over Sellora\'s copy (hand edits); claims we make are used; wrong requests are said', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer();
  await readIndex(s);
  const edited = await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku, title: 'Ridhi Farmhouse Christmas Tablecloth 60x90 Blue Cotton', bullets: ['Wedding ready'],
    now: 'whimsical corner', ours: { features: ['waterproof'] }, kwMax: 120 });
  assert.equal(edited.ok, true, JSON.stringify(edited));
  assert.deepEqual(edited.kept, ['whimsical', 'corner'], 'the search terms sent, not the cached ones');
  for (const w of ['farmhouse', 'christmas', 'wedding', 'hand', 'block']) assert.ok(!edited.kw.split(' ').includes(w), w + ' must not be in ' + edited.kw);
  assert.ok(edited.used.some((u: { kw: string }) => u.kw === 'waterproof tablecloth'), 'a feature we make: no longer held back');
  assert.ok(edited.bytes <= 120 && edited.kwMax === 120);
  const claim = await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku, bullets: ['Outdoor ready, for the patio'] });
  assert.ok(!claim.held.some((h: { kw: string }) => h.kw === 'outdoor tablecloth'), 'a claim in the bullets sent is true of ours');
  assert.deepEqual(await s.post('st:terms', { brand: 'SP' }), { ok: false, error: 'Give a SKU, an ASIN, the competitors\' ASINs or a DataDive niche.' });
  assert.deepEqual(await s.post('st:terms', { brand: 'SP', asin: 'nope' }), { ok: false, error: 'Give a SKU, an ASIN, the competitors\' ASINs or a DataDive niche.' });
  assert.deepEqual(await s.post('st:terms', { brand: 'SP', sku: 'X', asin: 'nope' }), { ok: false, error: 'That is not an ASIN: "nope"' });
  const bad = await s.post('st:terms', { brand: 'SP', sku: 'X', niche: 'no spaces allowed' });
  assert.ok(bad.tried.includes('given: "no spaces allowed" is not a DataDive niche id'));
  await s.close();
  const nokey = await stServer({ env: { DD_API_KEY: '' } });
  assert.deepEqual(await nokey.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku }), { ok: false, source: 'datadive', fallback: 'legacy', error: 'DD_API_KEY is not set on the backend (Script Properties).' });
  assert.deepEqual(nokey.calls, []);
  await nokey.close();
});

/* ============================== st:pick ============================== */

test('POST st:pick: the niche a person picked wins (per brand + parent ASIN); forget with \'\'; only sellora.dd_cache is written', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer({ who: 'pat@example.com' });
  await readIndex(s);
  const n = s.calls.length;
  const p = await s.post('st:pick', { brand: 'SP', asin: 'b0ourtcp01', niche: N_OLD, label: 'old tablecloths' });
  assert.deepEqual(p, { ok: true, pick: { key: 'SP|B0OURTCP01', niche: N_OLD, label: 'old tablecloths', by: 'pat@example.com' }, kept: 'memory' });
  assert.equal(s.calls.length, n, 'a pick never asks DataDive');
  assert.equal(s.store.rows.get('pick:SP|B0OURTCP01')!.by, 'pat@example.com');
  for (const sku of [TABLECLOTH.sku, TABLECLOTH_3.sku]) {
    const r = await s.post('st:terms', { brand: 'SP', sku });
    assert.deepEqual([r.niche.id, r.niche.via, r.niche.by], [N_OLD, 'pick', 'SP|B0OURTCP01'], 'the whole family');
  }
  const cpc = await s.post('st:terms', { brand: 'CPC', sku: CUSHION.sku });
  assert.equal(cpc.niche.via, 'parent', 'a Ridhi pick is not a CPC pick');
  assert.deepEqual(await s.post('st:pick', { brand: 'SP', asin: 'B0OURTCP01', niche: '' }), { ok: true, pick: null, kept: 'memory' });
  assert.equal((await s.post('st:terms', { brand: 'SP', sku: TABLECLOTH.sku })).niche.via, 'asin');
  assert.deepEqual(await s.post('st:pick', { brand: 'SP', niche: N_TBL }), { ok: false, error: 'Give the product\'s ASIN (its parent ASIN for a family).' });
  assert.deepEqual(await s.post('st:pick', { brand: 'SP', asin: TABLECLOTH.asin, niche: 'no way!' }), { ok: false, error: 'That is not a DataDive niche id: "no way!"' });
  await s.close();
});

/* ============================== st:check (Listing Health) ============================== */

test('POST st:check: each listing checked against its niche (index and picks only, no search); each niche read once; a fix suggested', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer();
  assert.deepEqual(await s.post('st:check', { brand: 'SP', items: [{ sku: TABLECLOTH.sku }] }),
    { ok: false, source: 'datadive', needIndex: true, error: 'Read the DataDive niches first (st:index, 25 niches a step).' });
  await readIndex(s);
  s.calls.length = 0;
  const fixedKw = stTerms_(kws(N_TBL), TBL_OPTS).kw;
  const r = await s.post('st:check', { brand: 'SP', items: [{ sku: TABLECLOTH.sku }, { sku: TABLECLOTH_3.sku }, { sku: NAPKIN.sku }, { sku: PLACEMAT.sku },
    { sku: 'RT-TC-SENT', asin: TABLECLOTH.asin, title: TABLECLOTH.t, bullets: TABLECLOTH.bl, kw: fixedKw, colour: 'Blue', material: 'Cotton' }, {}] });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.params, r.indexAt, r.indexOld], [{ top: 15, missing: 3, waste: 20 }, '2026-12-17T06:00:00.000Z', false]);
  const [tc, tc3, nk, pm, sent, empty] = r.results;
  assert.deepEqual([tc.niche.id, tc.niche.via, tc.fail, tc.missing.length, tc.wasted.bytes, tc.top], [N_TBL, 'asin', true, 12, 30, 15]);
  assert.equal(tc.why, stCheck_(kws(N_TBL), TBL_OPTS).why);
  assert.deepEqual(tc.suggest, { kw: fixedKw, bytes: stBytes_(fixedKw), kwMax: 249 });
  assert.deepEqual([tc3.niche.via, tc3.fail], ['sibling', true]);
  assert.deepEqual(nk, { sku: NAPKIN.sku, asin: NAPKIN.asin, niche: null, note: ST_NO_NICHE });
  assert.deepEqual(pm, { sku: PLACEMAT.sku, asin: PLACEMAT.asin, niche: null, note: ST_NO_NICHE }, 'Listing Health never searches DataDive per listing');
  assert.deepEqual([sent.fail, sent.missing, sent.wasted.bytes], [false, [], 0], 'the page\'s own values (after a hand edit) are checked');
  assert.deepEqual(empty, { sku: '', asin: '', error: 'Give a SKU or an ASIN.' });
  assert.deepEqual(dd(s).filter(p => p.includes('searchAsin')), []);
  assert.equal(of(s, N_TBL).length, 4, 'one niche, read once for three listings');
  const tighter = await s.post('st:check', { brand: 'SP', items: [{ sku: TABLECLOTH.sku }], missing: 13, waste: 31 });
  assert.equal(tighter.results[0].fail, false, 'the limits come from Listing Rules');
  const cpc = await s.post('st:check', { brand: 'CPC', items: [{ sku: CUSHION.sku }] });
  assert.deepEqual([cpc.results[0].niche.id, cpc.results[0].niche.via], [N_CUS, 'parent']);
  assert.deepEqual(await s.post('st:check', { brand: 'SP', items: [] }), { ok: false, error: 'No listings to check.' });
  assert.deepEqual(await s.post('st:check', { brand: 'SP', items: Array.from({ length: 51 }, (_, i) => ({ sku: 'S' + i })) }), { ok: false, error: 'At most 50 listings in one check (got 51).' });
  s.setDown(() => true);
  t.mock.timers.setTime(ST_NOW + 8 * DAY);
  const down = await s.post('st:check', { brand: 'CPC', items: [{ sku: CUSHION.sku }] });
  assert.deepEqual([down.ok, down.indexOld], [true, true]);
  assert.equal(down.results[0].fail, false, 'the kept copy of the niche is used');
  await s.close();
});

/* ============================== sellora keywords (by hand) ============================== */

async function byHand(s: StStand, argv: string[]): Promise<{ code: number; lines: string[]; text: string }> {
  const lines: string[] = [];
  const code = await keywordsByHand(s.deps(), argv, l => lines.push(l));
  return { code, lines, text: lines.join('\n') };
}

test('sellora keywords <SKU>: the niche, the top 30 keywords and the search terms it would write; reads the index itself', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer({ env: { SEARCH_TERMS_SOURCE: 'legacy' } });
  const r = await byHand(s, [TABLECLOTH.sku]);
  assert.equal(r.code, 0, r.text);
  const has = (re: RegExp) => assert.ok(r.lines.some(l => re.test(l)), 'missing ' + re + ' in\n' + r.text);
  has(/^setting {7}SEARCH_TERMS_SOURCE=legacy \(the screens use today's rules; this shows what DataDive would give\)$/);
  has(/^kept in {7}memory only/);
  has(/^quota {9}Dive tokens: 412 used of 1,000 — 588 left · renews 2027-01-01$/);
  has(/^product {7}SP · SKU RT-TC-BLU-6090 · ASIN B0OURTC001 · parent B0OURTCP01 · 2 sibling\(s\) · TABLECLOTH \(from the listing cache\)$/);
  has(/^index {9}reading our DataDive niches \(25 a step\)…$/);
  has(/^index {9}read 2026-12-17 · 5 niche\(s\), 9 ASINs, 3 with one of our ASINs · product types: TABLECLOTH, TABLE_RUNNER$/);
  has(/^niche {9}NicheTbl01 "tablecloth" · researched 2026-12-12 · found by the index, this ASIN$/);
  has(/^ {14}also: NicheTbl00 "tablecloth \(old\)"$/);
  has(/^keywords {6}65 in the Master Keyword List \(1 outlier\/residue left out\) · 3 competitors · read 2026-12-17 \(just read\)$/);
  const top = r.lines.indexOf('TOP 30 KEYWORDS (value = searches a month × (0.5 + relevancy))');
  assert.ok(top > 0);
  assert.equal(r.lines[top + 2], '   1    174,000    120,000    0.95  tablecloth');
  assert.match(r.lines[top + 31]!, /^ {2}30 /);
  assert.equal(r.lines[top + 32], '');
  const want = stTerms_(kws(N_TBL), TBL_OPTS);
  has(new RegExp('^THE SEARCH TERMS IT WOULD WRITE \\(' + want.bytes + ' / 249 bytes; spaces and ; , \\. do not count\\)$'));
  assert.ok(r.lines.includes('  ' + want.kw));
  has(/^kept \(ours\) {3}hand block print ridhi/);
  has(/^ {2}\+ table cloth \(80,000 a month\) → cloth$/);
  has(/^ {2}\? waterproof tablecloth \(20,000\): "waterproof"$/);
  has(/^ {2}- fennco styles tablecloth \(9,200\): another brand \(Fennco Styles\)$/);
  assert.equal(r.lines.at(-1), 'Nothing was changed on Amazon or in DataDive.');
  assert.ok(!r.text.includes('dd-test-NEVER-SHOWN'), 'no key in the output');
  // a second run: everything kept — only the (10-minute) quota is not asked again either
  const n = s.calls.length;
  const again = await byHand(s, [TABLECLOTH.asin, '--raw']);
  assert.equal(again.code, 0);
  assert.ok(again.lines.some(l => l.includes('(kept; --refresh reads again)')));
  assert.ok(again.lines.includes('raw /v1/quota'));
  assert.ok(again.lines.some(l => l.startsWith('    fields: nextRefreshDate, features')));
  assert.ok(again.lines.includes('raw /v1/niches/NicheTbl01/keywords'));
  assert.deepEqual(s.calls.slice(n).filter(p => !p.startsWith('/v1/quota') && !p.startsWith('/v1/niches?pageSize=1') && !p.endsWith('/keywords') && !p.endsWith('/competitors')), [], 'only the --raw reads');
  await s.close();
});

test('sellora keywords: no niche → our niche rule and what to do (exit 0); CPC by ASIN; usage, unknown SKU, no key (exit 2); DataDive down (exit 1)', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: ST_NOW });
  const s = await stServer();
  const none = await byHand(s, [NAPKIN.sku]);
  assert.equal(none.code, 0, none.text);
  assert.ok(none.lines.includes('niche         none — No DataDive niche for this product.'), none.text);
  assert.ok(none.lines.includes('what to do    ' + RULE('588 left')), none.text);
  assert.ok(none.lines.includes('              Then: sellora keywords RT-NK-BLU-4 --refresh'));
  assert.ok(none.lines.some(l => l === 'tried         product type TABLE_NAPKIN: no niche holds one of our ASINs of this type'));
  const cpc = await byHand(s, [CUSHION.asin.toLowerCase()]);
  assert.equal(cpc.code, 0, cpc.text);
  assert.ok(cpc.lines.some(l => l.startsWith('product       CPC · SKU CPC-CC-RED-18 · ASIN B0CPCCC001 · parent B0CPCCCP01')), 'Ridhi first, then CPC');
  assert.ok(cpc.lines.some(l => l.startsWith('niche         NicheCus01 "cushion covers"') && l.endsWith('found by the index, the parent ASIN B0CPCCCP01')));
  const picked = await byHand(s, [TABLECLOTH.sku, '--niche', N_OLD, '--brand', 'sp']);
  assert.ok(picked.lines.some(l => l.startsWith('niche         NicheTbl00') && l.endsWith('found by the --niche given')), picked.text);
  assert.equal((await byHand(s, [])).code, 2);
  assert.equal((await byHand(s, ['--help'])).code, 0);
  const brand = await byHand(s, ['X', '--brand', 'AMZ']);
  assert.deepEqual([brand.code, brand.lines[0]], [2, '--brand is SP (Ridhi) or CPC']);
  assert.deepEqual((await byHand(s, ['A', 'B'])).lines[0], 'not understood: B');
  assert.equal((await byHand(s, ['X', '--niche', 'a b'])).code, 2);
  const unknown = await byHand(s, ['NOT-A-SKU']);
  assert.deepEqual([unknown.code, unknown.lines.at(-1)], [2, 'product       SKU NOT-A-SKU is not in the listing cache or the catalog copy of either brand.']);
  await s.close();
  const nokey = await stServer({ env: { DD_API_KEY: '' } });
  const k = await byHand(nokey, [TABLECLOTH.sku]);
  assert.deepEqual([k.code, k.lines], [2, ['not set: DD_API_KEY (a setting on the droplet; this command needs the real DataDive key)']]);
  await nokey.close();
  const down = await stServer({ down: () => true });
  const d = await byHand(down, [TABLECLOTH.sku]);
  assert.equal(d.code, 1, d.text);
  assert.ok(d.lines.some(l => l.startsWith('quota         not shown: DataDive 503')));
  assert.ok(d.lines.some(l => l.startsWith('index         could not be read: DataDive 503')));
  assert.ok(d.lines.some(l => l.startsWith('DataDive      DataDive could not be read: DataDive 503')));
  await down.close();
});
