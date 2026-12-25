/* Batch 13d: entTick (AdsEntities.gs — adEntities, the Sponsored Products set-up) and decStart + decTick (AdsDecide.gs —
 * stSettled … plcRecent, settled and recent days). Side runs by hand and live ticks, with the stand-in Amazon and a fake
 * clock (test/ads-13-standin.ts). No real Amazon, Apps Script, database or mail. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADS_KNOWN_READS, ADS_REPORT_TYPES_READ, isAdsWrite, knownAdsRead } from '../src/core/amazon/writes.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { DEC_TIMER, ENT_TIMER, entSlot } from '../src/modules/ads/timers/jobs.ts';
import { entExpr_, entTick, scriptTimeMs_ } from '../src/modules/ads/timers/ent.ts';
import { decFoldPlc_, decGrams_, decReset, decSlow_, decState_, decTick } from '../src/modules/ads/timers/dec.ts';
import { SIDE_BATCHES } from '../../tools/parity.ts';
import { same } from './ads-standin.ts';
import { Amazon13, MIN, T0, runsOf, timers13, type AdsAsk, type J, type Lists } from './ads-13-standin.ts';

const TODAY = '2026-12-08';
const DEC_NAMES = ['stSettled', 'stRecent', 'tgtSettled', 'tgtRecent', 'plcSettled', 'plcRecent'];
const ENT_MIME: Record<string, string> = {
  keywords: 'application/vnd.spKeyword.v3+json', targets: 'application/vnd.spTargetingClause.v3+json',
  negativeKeywords: 'application/vnd.spNegativeKeyword.v3+json', campaignNegativeKeywords: 'application/vnd.spCampaignNegativeKeyword.v3+json',
  negativeTargets: 'application/vnd.spNegativeTargetingClause.v3+json', campaignNegativeTargets: 'application/vnd.spCampaignNegativeTargetingClause.v3+json',
  campaigns: 'application/vnd.spCampaign.v3+json', adGroups: 'application/vnd.spAdGroup.v3+json',
};

/* ---------------- entTick ---------------- */

/** One brand's set-up, as Amazon's lists give it (the archived and paused negatives must be left out by the ask). */
function entLists(b: string): Lists {
  return {
    productAds: [],
    keywords: [
      { keywordId: b + 'K1', adGroupId: b + 'G1', campaignId: b + 'C1', keywordText: 'pillow', matchType: 'EXACT', bid: 1.234, state: 'ENABLED',
        extendedData: { creationDateTime: '2026-11-01T10:00:00Z' } },
      { keywordId: b + 'K2', adGroupId: b + 'G1', campaignId: b + 'C1', keywordText: 'soft pillow', matchType: 'PHRASE', bid: 0, state: 'PAUSED',
        extendedData: { creationDateTime: '2026-11-01T10:00:00' } },                      // no zone: India time, as Apps Script
      { keywordId: b + 'K3', adGroupId: b + 'G1', campaignId: b + 'C1', keywordText: 'old', matchType: 'BROAD', bid: 1, state: 'ARCHIVED' },
    ],
    targets: [
      { targetId: b + 'T1', adGroupId: b + 'G2', campaignId: b + 'C2', bid: '0.75', state: 'ENABLED',
        expression: [{ type: 'QUERY_HIGH_REL_MATCHES' }] },
      { targetId: b + 'T2', adGroupId: b + 'G2', campaignId: b + 'C2', state: 'ENABLED',
        expression: [{ type: 'ASIN_SAME_AS', value: 'xx' }], resolvedExpression: [{ type: 'ASIN_SAME_AS', value: 'b0abc12345' }] },
    ],
    negativeKeywords: [
      { keywordId: b + 'N1', adGroupId: b + 'G1', campaignId: b + 'C1', keywordText: 'cheap', matchType: 'NEGATIVE_EXACT', state: 'ENABLED' },
      { keywordId: b + 'N2', adGroupId: b + 'G1', campaignId: b + 'C1', keywordText: 'free', matchType: 'NEGATIVE_EXACT', state: 'PAUSED' },
    ],
    campaignNegativeKeywords: [{ keywordId: b + 'N3', campaignId: b + 'C1', keywordText: 'used', matchType: 'NEGATIVE_PHRASE', state: 'ENABLED' }],
    negativeTargets: [{ targetId: b + 'N4', adGroupId: b + 'G2', campaignId: b + 'C2', state: 'ENABLED', expression: [{ type: 'ASIN_SAME_AS', value: 'b0bad00001' }] }],
    campaignNegativeTargets: [{ targetId: b + 'N5', campaignId: b + 'C2', state: 'ENABLED', expression: [{ type: 'ASIN_BRAND_SAME_AS', value: 'Acme' }] }],
    campaigns: [
      { campaignId: b + 'C1', name: b + ' manual', state: 'ENABLED', budget: { budget: 25 }, targetingType: 'MANUAL', startDate: '20260101',
        dynamicBidding: { strategy: 'LEGACY_FOR_SALES', placementBidding: [{ placement: 'PLACEMENT_TOP', percentage: 50 }, { placement: 'PLACEMENT_PRODUCT_PAGE', percentage: 10 }] } },
      { campaignId: b + 'C2', name: b + ' auto', state: 'PAUSED', budget: {}, targetingType: 'AUTO', extendedData: { creationDateTime: '2026-10-01T00:00:00Z' } },
    ],
    adGroups: [{ adGroupId: b + 'G1', campaignId: b + 'C1', name: 'g1', defaultBid: 0.5, state: 'ENABLED' },
      { adGroupId: b + 'G2', campaignId: b + 'C2', name: 'g2', defaultBid: 0.456, state: 'PAUSED' }],
  };
}
const SP_ENT = {
  kw: [['SPK1', 'SPG1', 'SPC1', 'pillow', 'EXACT', 1.23, 'ENABLED', Date.parse('2026-11-01T10:00:00Z')],
    ['SPK2', 'SPG1', 'SPC1', 'soft pillow', 'PHRASE', null, 'PAUSED', Date.parse('2026-11-01T04:30:00Z')]],
  tg: [['SPT1', 'SPG2', 'SPC2', 'close-match', 0.75, 'ENABLED', 0], ['SPT2', 'SPG2', 'SPC2', 'asin="B0ABC12345"', null, 'ENABLED', 0]],
  neg: [['ag', 'SPN1', 'SPC1', 'SPG1', 'cheap', 'NEGATIVE_EXACT'], ['cp', 'SPN3', 'SPC1', '', 'used', 'NEGATIVE_PHRASE'],
    ['ag', 'SPN4', 'SPC2', 'SPG2', 'asin="B0BAD00001"', 'ASIN'], ['cp', 'SPN5', 'SPC2', '', 'brand="Acme"', 'ASIN']],
  cp: { SPC1: ['SP manual', 'ENABLED', 25, 'LEGACY_FOR_SALES', 50, 0, 10, 'MANUAL', Date.parse('2026-01-01T00:00:00Z')],
    SPC2: ['SP auto', 'PAUSED', null, '', 0, 0, 0, 'AUTO', Date.parse('2026-10-01T00:00:00Z')] },
  ag: { SPG1: ['SPC1', 'g1', 0.5, 'ENABLED'], SPG2: ['SPC2', 'g2', 0.46, 'PAUSED'] },
};
const OLD_ENT = () => ({ v: 1, at: '2026-12-07 19:04', err: {}, d: { SP: { at: '2026-12-07 19:04', kw: [['old']], tg: [], neg: [], cp: {}, ag: {}, n: { kw: 1 } },
  CPC: { at: '2026-12-07 19:05', kw: [['old cpc']], tg: [], neg: [], cp: {}, ag: {}, n: { kw: 1 } } } });

async function entSetup(o: { env?: Record<string, string>; at?: string } = {}) {
  const amazon = new Amazon13();
  amazon.lists = { SP: entLists('SP'), CPC: entLists('CPC') };
  amazon.appsCaches.adEntities = { ...OLD_ENT(), at: '2026-12-08 07:05' };
  const t = timers13(amazon, o.env ? { env: o.env } : {});
  t.clock.set(o.at ?? '2026-12-08T02:00:00Z');                                     // 07:30 in India
  await t.services.cacheDocs!.write('ads', 'adEntities', OLD_ENT());                // the mirror's copy
  const run = async (args: string[]) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
    return { code, out };
  };
  return { amazon, t, run, docs: t.services.cacheDocs! };
}

test('ent, side run by hand: both brands\' keywords, targets, negatives, campaigns, ad groups → side_adEntities only; every call a named list read', async () => {
  const { amazon, t, run, docs } = await entSetup();
  const r = await run(['ent', '--until-done', '--reset']);
  assert.equal(r.code, 0, r.out.join('\n'));
  same(r.out, [
    'ent: SIDE RUN — writes side_ copies only (side_ent, side_adEntities), never a real name. Not live: not in MIRROR_SKIP: adEntities.',
    '  Apps Script\'s 07:00 read of adEntities is done (written 2026-12-08 07:05)',
    'ent has no pass to reset: every run reads everything.',
    'tick 1: ok · adEntities written 2026-12-08 07:30 · SP {"kw":2,"tg":2,"neg":4,"cp":2,"ag":2} read 2026-12-08 07:30 · CPC {"kw":2,"tg":2,"neg":4,"cp":2,"ag":2} read 2026-12-08 07:30 · wrote side_adEntities, side_adPortfolios',
    'The pass is done.',
  ]);
  same(await docs.read('ads', 'adEntities'), OLD_ENT());                            // the real one is the mirror's
  const c = await docs.read('main', 'side_adEntities') as J;                         // a side copy: in the main store, as ?cache= reads it
  same([c.v, c.at, c.err, Object.keys(c.d)], [1, '2026-12-08 07:30', {}, ['SP', 'CPC']]);
  const { at, n, ...sp } = c.d.SP;
  same(sp, SP_ENT);
  same([at, n], ['2026-12-08 07:30', { kw: 2, tg: 2, neg: 4, cp: 2, ag: 2 }]);
  same(c.d.CPC.kw[0].slice(0, 4), ['CPCK1', 'CPCG1', 'CPCC1', 'pillow']);
  // eight lists a brand, each POST …/list with its own media type, 1,000 a page, the states asked for (the archived keyword never comes)
  // (UI 5: then one more read a brand, the portfolio names for adPortfolios — tested in ads-ui5-portfolios.test.ts)
  const ads = amazon.calls.filter(x => x.api === 'ads' && x.path !== '/portfolios/list');
  same(amazon.calls.filter(x => x.api === 'ads' && x.path === '/portfolios/list').map(x => x.brand), ['SP', 'CPC']);
  same(ads.filter(x => x.brand === 'SP').map(x => x.path.split('/')[2] + (x.body.nextToken ? '+' + x.body.nextToken : '')),
    ['keywords', 'targets','negativeKeywords', 'campaignNegativeKeywords', 'negativeTargets', 'campaignNegativeTargets', 'campaigns', 'adGroups']);
  for (const x of ads) {
    const list = x.path.split('/')[2]!;
    same([x.method, x.accept, x.body.maxResults, x.body.includeExtendedDataFields], ['POST', ENT_MIME[list], 1000, true]);
    same(x.body.stateFilter.include, /^(negative|campaignNegative)/.test(list) ? ['ENABLED'] : ['ENABLED', 'PAUSED']);
    assert.ok(knownAdsRead(x.method, x.path) && !isAdsWrite(x.method, x.path), x.path);
  }
  same(runsOf(t.jobLog).map(x => [x.job, x.status, x.rows]), [['side_ent', 'ok', 1]]);
  same(t.services.jobMail.sentCount, { logged: 0, sent: 0 });
});

test('ent: a brand that fails keeps its last good copy (stale) with its error; never written empty; an empty answer is saved; more than 300 pages stops', async () => {
  const { amazon, t, docs } = await entSetup({ env: { MIRROR_SKIP: 'adEntities' } });
  amazon.listFails.add('CPC');
  amazon.lists.SP = { productAds: [], campaigns: [], adGroups: [] };               // an account with nothing set up: saved as such
  const d = t.deps(false);
  const r = await entTick(d);
  same([r.details!.SP, String(r.details!.CPC).slice(0, 60)], [{ kw: 0, tg: 0, neg: 0, cp: 0, ag: 0 }, 'FAILED: Ads API 500 on /sp/keywords/list :: {"code":"INTERNA']);
  same(r.failedParts!.map(p => p.slice(0, 52)), ['CPC campaigns: Ads API 500 on /sp/keywords/list :: {']);   // told in a mail (core/jobs/job-mails.ts)
  let c = await docs.read('ads', 'adEntities') as J;                                 // live: the real name, in the Ads store
  same(c.d.SP, { at: '2026-12-08 07:30', kw: [], tg: [], neg: [], cp: {}, ag: {}, n: { kw: 0, tg: 0, neg: 0, cp: 0, ag: 0 } });
  same(c.d.CPC, { ...OLD_ENT().d.CPC, stale: true });
  assert.match(c.err.CPC, /^Ads API 500 on \/sp\/keywords\/list :: /);
  // a brand that fails with no copy yet: just its error
  await docs.write('ads', 'adEntities', { v: 1, at: 'x', err: {}, d: {} });
  await entTick(d);
  c = await docs.read('ads', 'adEntities') as J;
  same([Object.keys(c.d), Object.keys(c.err)], [['SP'], ['CPC']]);
  // 602 keywords = 301 pages of the stand-in's 2: stopped after 300, the brand failed (its old copy kept)
  amazon.listFails.clear();
  amazon.lists.CPC!.keywords = Array.from({ length: 602 }, (_, i) => ({ keywordId: 'k' + i, state: 'ENABLED' }));
  await entTick(d);
  c = await docs.read('ads', 'adEntities') as J;
  same(c.err, { CPC: '/sp/keywords/list had more than 300 pages — stopped, so the list is not cut short silently.' });
  same(amazon.calls.filter(x => x.brand === 'CPC' && x.path === '/sp/keywords/list').length, 1 + 1 + 300);
});

test('ent side gate: Apps Script\'s 07:00 / 19:00 read must be in (adEntities written at or after the slot); its schedule is 07:00 and 19:00', async () => {
  let x = await entSetup();
  x.amazon.appsCaches.adEntities.at = '2026-12-07 19:04';
  let r = await x.run(['ent']);
  same([r.code, r.out.at(-1)], [2, 'Refused: Apps Script\'s read of adEntities due at 2026-12-08 07:00 is not done yet (its adEntities: written 2026-12-07 19:04) — a side run now would share Amazon\'s limits with it. Try again once it is done, or add --force.']);
  same(x.amazon.calls.filter(c => c.api !== 'apps').length, 0);
  x = await entSetup({ at: '2026-12-08T00:30:00Z' });                               // 06:00: the slot due is yesterday's 19:00
  x.amazon.appsCaches.adEntities.at = '2026-12-07 19:04';
  r = await x.run(['ent']);
  same([r.code, r.out[1]], [0, '  Apps Script\'s 19:00 read of adEntities is done (written 2026-12-07 19:04)']);
  const slot = (iso: string) => { x.t.clock.set(iso); return entSlot(x.t.deps(true)); };
  same([slot('2026-12-08T01:29:00Z'), slot('2026-12-08T01:30:00Z'), slot('2026-12-08T13:29:00Z'), slot('2026-12-08T13:30:00Z')],
    ['2026-12-07 19:00', '2026-12-08 07:00', '2026-12-08 07:00', '2026-12-08 19:00']);
  // live once adEntities is in MIRROR_SKIP; the scheduler plans it for 07:00 / 19:00 India time
  same([ENT_TIMER.schedule, ENT_TIMER.leaseMs, ENT_TIMER.waiting([]), liveCheck(ENT_TIMER.writes, ['adEntities'], []).live], [{ atHours: [7, 19] }, 6 * MIN, [], true]);
  const sch = new Scheduler({ runner: x.t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: ['adEntities'],
    logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
  sch.start(moduleJobs(x.t.services).jobs);
  same([...sch.planned.keys()].filter(k => ['nightly', 'v2', 'match', 'ent', 'dec'].includes(k)), ['ent']);
  same(sch.planned.get('ent')!.toISOString(), '2026-12-08T01:30:00.000Z');
});

test('ent helpers: targets written as the reports write them; a time with no zone read as India time (Apps Script\'s Date.parse)', () => {
  same([
    entExpr_({ expression: [{ type: 'QUERY_BROAD_REL_MATCHES' }] }),
    entExpr_({ expression: [{ type: 'ASIN_CATEGORY_SAME_AS', value: '123' }, { type: 'ASIN_PRICE_LESS_THAN', value: '20' }, { type: 'ASIN_IS_PRIME_SHIPPING_ELIGIBLE' }] }),
    entExpr_({ expression: [{ type: 'ASIN_EXPANDED_FROM', value: 'b0x' }, { type: 'SOMETHING_NEW', value: 'v' }] }),
    entExpr_({}),
  ], ['loose-match', 'category="123" price<20 prime-shipping-eligible', 'asin-expanded="B0X" something_new="v"', '']);
  same([scriptTimeMs_('2026-11-01T10:00:00Z', 'Asia/Kolkata'), scriptTimeMs_('2026-11-01T10:00:00', 'Asia/Kolkata'),
    scriptTimeMs_('2026-11-01T10:00:00.250', 'Asia/Kolkata'), scriptTimeMs_('2026-11-01', 'Asia/Kolkata'), scriptTimeMs_('', 'Asia/Kolkata'), scriptTimeMs_('soon', 'Asia/Kolkata')],
  [Date.parse('2026-11-01T10:00:00Z'), Date.parse('2026-11-01T04:30:00Z'), Date.parse('2026-11-01T04:30:00.250Z'), Date.parse('2026-11-01T00:00:00Z'), 0, 0]);
});

/* ---------------- decStart + decTick ---------------- */

/** The three SUMMARY reports dec asks for. Search terms: one term twice (two spellings, one ad group), five small terms
 *  with the word "cooling pad" (cut when settled, rolled up into grams), one with a target and no keyword. */
function decRows(a: AdsAsk): J[] {
  const g = { campaignId: 'C1', campaignName: 'Camp 1', adGroupId: 'G1', adGroupName: 'Group 1' };
  if (a.type === 'spSearchTerm') {
    return [
      { ...g, searchTerm: 'Soft Pillow', keyword: 'pillow', matchType: 'BROAD', impressions: 100, clicks: 10, cost: 5.555, purchases7d: 2, sales7d: 40.004,
        keywordId: 'K1', attributedSalesSameSku7d: 30, purchasesSameSku7d: 1 },
      { ...g, searchTerm: 'soft pillow', keyword: 'pillow', matchType: 'BROAD', impressions: 20, clicks: 2, cost: 1, purchases7d: 0, sales7d: 0, keywordId: 'K1' },
      ...['blue', 'red', 'green', 'pink', 'gray'].map((c, i) => ({ ...g, ...(i > 2 ? { campaignId: 'C2', campaignName: 'Camp 2' } : {}),
        searchTerm: 'cooling pad ' + c, keyword: 'pad', matchType: 'PHRASE', impressions: 5, clicks: 1, cost: 1.5, purchases7d: 0, sales7d: 0 })),
      { ...g, searchTerm: 'b0zzz00001', keyword: '', targeting: 'close-match', matchType: '-', impressions: 3, clicks: 3, cost: 2, purchases7d: 0, sales7d: 0 },
    ];
  }
  if (a.type === 'spTargeting') {
    return [
      { ...g, keyword: 'pillow', targeting: 'pillow', matchType: 'BROAD', impressions: 100, clicks: 10, cost: 5.5, purchases7d: 2, sales7d: 40, keywordId: 'K1' },
      { ...g, keyword: '', targeting: 'close-match', matchType: 'TARGETING_EXPRESSION_PREDEFINED', impressions: 7, clicks: 0, cost: 0, purchases7d: 0, sales7d: 0 },
    ];
  }
  return [
    { campaignId: 'C1', campaignName: 'Camp 1', placementClassification: 'Top of Search on-Amazon', impressions: 50, clicks: 5, cost: 2.5, purchases7d: 1, sales7d: 20 },
    { campaignId: 'C1', campaignName: 'Camp 1', impressions: 1, clicks: 0, cost: 0, purchases7d: 0, sales7d: 0 },
  ];
}
const OLD_DEC = (name: string) => ({ v: 1, at: '2026-12-07 15:40', from: 'x', to: 'y', cols: 'all', err: {},
  d: { SP: { rows: [{ old: name }], names: {} }, CPC: { rows: [{ old: name }], names: {} } } });

async function decSetup(o: { env?: Record<string, string>; at?: string } = {}) {
  const amazon = new Amazon13();
  amazon.adsRows = decRows;
  for (const n of DEC_NAMES) amazon.appsCaches[n] = { ...OLD_DEC(n), at: '2026-12-08 15:20' };
  const t = timers13(amazon, o.env ? { env: o.env } : {});
  t.clock.set(o.at ?? '2026-12-08T10:30:00Z');                                      // 16:00 in India; 02:30 PT on 8 Dec
  for (const n of DEC_NAMES) await t.services.cacheDocs!.write('ads', n, OLD_DEC(n));
  const run = async (args: string[], io: { stdin?: string } = {}) => {
    const out: string[] = [];
    const code = await adsByHand(t.services, args, { out: l => out.push(l), ...(io.stdin !== undefined ? { stdin: async () => io.stdin! } : {}) },
      { now: t.clock.now, log: t.log });
    return { code, out };
  };
  /** Live ticks, 10 minutes apart, until the pass is done. */
  const ticks = async (max = 12) => {
    const d = t.deps(false);
    for (let n = 1; n <= max; n++) {
      await decTick(d);
      t.clock.t += 10 * MIN;
      if ((await decState_(d)).phase === 'done') return n;
    }
    return max;
  };
  return { amazon, t, run, ticks, docs: t.services.cacheDocs! };
}

test('dec, side run by hand: twelve SUMMARY reports (6 caches × 2 brands, settled −37…−8 and recent −7…−1 Pacific days) → side_ copies only; reads only', async () => {
  const { amazon, t, run, docs } = await decSetup();
  const r = await run(['dec', '--until-done']);
  assert.equal(r.code, 0, r.out.join('\n'));
  same(r.out.slice(0, 2), [
    'dec: SIDE RUN — writes side_ copies only (side_dec, side_DEC_STATE), never a real name. Not live: not in MIRROR_SKIP: ' + DEC_NAMES.join(', ') + '.',
    '  Apps Script\'s dec pass for 2026-12-08 looks done (stSettled written 2026-12-08 15:20, stRecent 2026-12-08 15:20, tgtSettled 2026-12-08 15:20, tgtRecent 2026-12-08 15:20, plcSettled 2026-12-08 15:20, plcRecent 2026-12-08 15:20; nothing new for 30 minutes)',
  ]);
  same(r.out.slice(2), [
    'tick 1: ok · pass of 2026-12-08: running · 0 report(s) in of 12 · settled 2026-11-01 – 2026-11-30 · recent 2026-12-01 – 2026-12-07',
    'tick 2: ok · pass of 2026-12-08: done · 12 report(s) in of 12 · settled 2026-11-01 – 2026-11-30 · recent 2026-12-01 – 2026-12-07 · ended 2026-12-08 16:10 · wrote '
      + DEC_NAMES.map(n => 'side_' + n).join(', '),
    'The pass is done.',
  ]);
  for (const n of DEC_NAMES) same(await docs.read('ads', n), OLD_DEC(n));          // the real ones are the mirror's
  const st = await docs.read('main', 'side_stSettled') as J;
  same([st.v, st.at, st.from, st.to, st.cols, st.err], [1, '2026-12-08 16:10', '2026-11-01', '2026-11-30', 'all', {}]);
  same(st.d.SP, {
    rows: [{ t: 'Soft Pillow', ag: 'G1', cid: 'C1', kw: 'pillow', mt: 'BROAD', i: 120, c: 12, sp: 6.56, o: 2, s: 40, kid: 'K1', os: 30, oo: 1 },
      { t: 'b0zzz00001', ag: 'G1', cid: 'C1', kw: 'close-match', mt: '-', i: 3, c: 3, sp: 2, o: 0, s: 0 }],
    names: { G1: 'Group 1', C1: 'Camp 1', C2: 'Camp 2' }, dropped: 5, dropSpend: 7.5, minClicks: 3,
    grams: [['cooling', 5, 5, 7.5, 0, 0, [['C1', 4.5], ['C2', 3]]], ['pad', 5, 5, 7.5, 0, 0, [['C1', 4.5], ['C2', 3]]],
      ['cooling pad', 5, 5, 7.5, 0, 0, [['C1', 4.5], ['C2', 3]]]],
    from: '2026-11-01', to: '2026-11-30' });
  const rc = await docs.read('main', 'side_stRecent') as J;
  same([rc.d.CPC.rows.length, rc.d.CPC.minClicks, rc.d.CPC.dropped, 'grams' in rc.d.CPC, rc.from, rc.to], [7, 1, 0, false, '2026-12-01', '2026-12-07']);
  same((await docs.read('main', 'side_tgtSettled') as J).d.SP.rows, [
    { t: 'pillow', ag: 'G1', cid: 'C1', mt: 'BROAD', i: 100, c: 10, sp: 5.5, o: 2, s: 40, kid: 'K1' },
    { t: 'close-match', ag: 'G1', cid: 'C1', mt: 'TARGETING_EXPRESSION_PREDEFINED', i: 7, c: 0, sp: 0, o: 0, s: 0 }]);
  same((await docs.read('main', 'side_plcRecent') as J).d.CPC.rows.map((x: J) => x.p), ['Top of Search on-Amazon', 'Unknown']);
  // Apps Script's own report names; SUMMARY; the optional columns asked for; placement = the campaign report by placement
  const asks = amazon.calls.filter(c => c.api === 'ads' && c.method === 'POST').map(c => c.body);
  same(asks.map(b => b.name).slice(0, 6), DEC_NAMES.map(n => 'dec-' + n + '-SP-' + (/Settled/.test(n) ? '2026-11-01-to-2026-11-30' : '2026-12-01-to-2026-12-07')));
  same(asks.map(b => b.configuration.groupBy.join('+')).slice(0, 6), ['searchTerm', 'searchTerm', 'targeting', 'targeting', 'campaign+campaignPlacement', 'campaign+campaignPlacement']);
  assert.ok(asks.every(b => b.configuration.timeUnit === 'SUMMARY' && b.configuration.adProduct === 'SPONSORED_PRODUCTS'));
  same(asks[0].configuration.columns.slice(-4), ['targeting', 'keywordId', 'attributedSalesSameSku7d', 'purchasesSameSku7d']);
  assert.ok(amazon.calls.filter(c => c.api === 'ads').every(c => !isAdsWrite(c.method, c.path)));
  same((await decState_(t.deps(true))).phase, 'done');
  assert.equal(await t.services.props!.getProperty('DEC_STATE'), null);
  same(t.services.jobMail.sentCount, { logged: 0, sent: 0 });
});

test('dec when: nothing before 15:00, a pass at the first tick after, nothing once done (decTick "off"); --reset (decRunNow) a fresh pass whose asks come back as 425 duplicates', async () => {
  const { amazon, t, ticks } = await decSetup({ env: { MIRROR_SKIP: DEC_NAMES.join(',') }, at: '2026-12-08T09:20:00Z' });   // 14:50
  const d = t.deps(false);
  same((await decTick(d)).details!.note, 'dec: nothing to do (idle).');
  t.clock.set('2026-12-08T09:30:00Z');                                              // 15:00
  same(await ticks(), 2);
  same((await decTick(d)).details!.note, 'dec: nothing to do (done).');
  same(amazon.adsAsked.length, 12);
  const r = await decReset(d);
  same([r.reset, r.phase], [true, 'done']);
  same(await ticks(), 2);
  same(amazon.adsAsked.length, 12);                                                 // the same names: Amazon's 425 hands back the same reports
  const st = await decState_(d);
  same([st.phase, st.doneN, 'reset' in st], ['done', 12, false]);
  t.clock.set('2026-12-09T09:20:00Z');
  same((await decTick(d)).details!.note, 'dec: nothing to do (done).');
  const c = await t.services.cacheDocs!.read('ads', 'plcSettled') as J;             // live: the real names, the Ads store
  same([c.at, c.from], ['2026-12-08 15:30', '2026-11-01']);
});

test('dec: Amazon refuses an optional column → asked without them for good (-b, sticky across passes); a FAILED report → -r2, -r3, then given up (stale + err); 429 is no try; 6 hours gives up the rest', async () => {
  let x = await decSetup();
  x.amazon.adsCreate = a => (a.columns.includes('keywordId') ? { status: 400, json: { code: '400', details: 'Invalid column: keywordId' } } : undefined);
  x.amazon.adsStatus = a => (a.name.startsWith('dec-stRecent-CPC') ? 'FAILED' : 'COMPLETED');
  same(await x.ticks(), 6);
  let st = await decState_(x.t.deps(false));
  same(st.noOpt, 'targeting, keywordId, attributedSalesSameSku7d, purchasesSameSku7d');
  same(x.amazon.adsAsked.map(a => a.name).filter(n => /CPC/.test(n) && /stRecent/.test(n)),
    ['dec-stRecent-CPC-2026-12-01-to-2026-12-07-b', 'dec-stRecent-CPC-2026-12-01-to-2026-12-07-b-r2', 'dec-stRecent-CPC-2026-12-01-to-2026-12-07-b-r3']);
  assert.ok(x.amazon.adsAsked.every(a => a.name.includes('-b') && !a.columns.includes('keywordId')));
  same(st.jobs.filter((j: J) => j.st !== 'done').map((j: J) => [j.b, j.k, j.st, j.t, j.m]), [['CPC', 'stRecent', 'gave', 3, 'Amazon could not build it: stand-in failure']]);
  const sr = await x.docs.read('ads', 'stRecent') as J;
  same([sr.d.CPC, sr.err, sr.d.SP.from, sr.cols], [{ ...OLD_DEC('stRecent').d.CPC, stale: true }, { CPC: 'Amazon could not build it: stand-in failure' }, '2026-12-01',
    'without targeting, keywordId, attributedSalesSameSku7d, purchasesSameSku7d']);
  assert.match(st.errors[0], /^\[2026-12-08 16:00\] Amazon refused an optional column, asking without targeting, keywordId, attributedSalesSameSku7d, purchasesSameSku7d: Ads API 400 /);
  // the next pass still asks without them
  x.t.clock.set('2026-12-09T10:30:00Z');
  await decTick(x.t.deps(false));
  st = await decState_(x.t.deps(false));
  same([st.day, st.noOpt.length > 0, st.errors.length <= 4], ['2026-12-09', true, true]);
  assert.ok(x.amazon.adsAsked.filter(a => a.name.includes('2026-12-08-to') || a.name.includes('-to-2026-12-08')).every(a => a.name.includes('-b')));

  // 429 on the ask: no try, the job stays new; a report Amazon never finishes: given up after 6 hours, the brand's copy stale
  x = await decSetup();
  let first = true;
  x.amazon.adsCreate = a => { if (a.name.startsWith('dec-stSettled-SP') && first) { first = false; return { status: 429, json: { code: '429', details: 'Too Many Requests' } }; } return undefined; };
  x.amazon.adsStatus = a => (a.name.startsWith('dec-plcRecent-SP') ? 'PENDING' : 'COMPLETED');
  const d = x.t.deps(false);
  await decTick(d);
  st = await decState_(d);
  same([st.jobs[0].st, st.jobs[0].t ?? 0, st.errors.at(-1)], ['new', 0, '[2026-12-08 16:00] SP stSettled 2026-11-01…2026-11-30: Amazon asked us to slow down — next tick']);
  x.t.clock.t += 10 * MIN; await decTick(d);
  x.t.clock.t += 10 * MIN; await decTick(d);
  same((await decState_(d)).jobs.filter((j: J) => j.st !== 'done').map((j: J) => j.b + ' ' + j.k + ' ' + j.st), ['SP plcRecent asked']);
  x.t.clock.t += 6 * 3600_000; await decTick(d);
  st = await decState_(d);
  same([st.phase, st.jobs.find((j: J) => j.k === 'plcRecent' && j.b === 'SP').m], ['done', 'not ready after 6 h — this brand keeps its last good copy']);
  same((await x.docs.read('ads', 'plcRecent') as J).d.SP, { ...OLD_DEC('plcRecent').d.SP, stale: true });
  same(x.t.services.jobMail.sentCount, { logged: 0, sent: 0 });                         // decTick never mails
});

test('dec: a tick ends at Amazon\'s first "slow down", on an ask or on a check; no try is used up; the next tick goes on and every report comes in', async () => {
  const x = await decSetup(), d = x.t.deps(false);
  const busy = { status: 429, json: { code: '429', details: 'Too Many Requests' } };
  const posts = () => x.amazon.calls.filter(c => c.api === 'ads' && c.method === 'POST').length;
  const slowErrs = (st: J) => st.errors.filter((e: string) => /slow down — next tick$/.test(e)).length;
  // on an ask: the third report is refused, the nine after it are not asked for in this tick
  let slow = true;
  x.amazon.adsCreate = a => (slow && a.name.startsWith('dec-tgtSettled-SP') ? busy : undefined);
  await decTick(d);
  let st = await decState_(d);
  same([posts(), x.amazon.adsAsked.map(a => a.name.split('-').slice(1, 3).join(' '))], [3, ['stSettled SP', 'stRecent SP']]);
  same([st.phase, st.jobs.map((j: J) => j.st), st.jobs[2].t ?? 0, slowErrs(st)], ['running', ['asked', 'asked', ...Array(10).fill('new')], 0, 1]);

  // on a check: the first report's state is refused, so nothing else is checked or asked for in this tick
  slow = false;
  const amazon = x.amazon as unknown as { adsAnswer(c: { method: string }): unknown };
  const answer = amazon.adsAnswer.bind(x.amazon);
  amazon.adsAnswer = c => (c.method === 'GET' ? busy : answer(c));
  const before = x.amazon.calls.length;
  x.t.clock.t += 10 * MIN;
  await decTick(d);
  st = await decState_(d);
  same([x.amazon.calls.slice(before).filter(c => c.api === 'ads').length, st.jobs[0].st, st.jobs[0].t, slowErrs(st)], [1, 'asked', 1, 2]);

  // Amazon answers again: the pass goes on where it stood; the same twelve names, none asked twice, no retry
  amazon.adsAnswer = answer;
  x.t.clock.t += 10 * MIN;
  await x.ticks();
  st = await decState_(d);
  same([st.phase, st.doneN, st.jobs.every((j: J) => j.st === 'done' && j.t === 1)], ['done', 12, true]);
  same([x.amazon.adsAsked.length, new Set(x.amazon.adsAsked.map(a => a.brand + a.name)).size, x.amazon.adsAsked.some(a => /-r\d$/.test(a.name))], [12, 12, false]);
});

test('dec: what counts as "slow down": 429, quota, throttling; never the digits of a report\'s id', () => {
  same(['Ads API 429 on /reporting/reports :: {}', 'Ads API 400 on /x :: QuotaExceeded', 'Request was throttled', 'Too many requests'].map(decSlow_), [true, true, true, true]);
  same(['Ads API 500 on /reporting/reports/4291a429-4290-4429-8429-429429429429 :: boom', 'Ads API 404 on /reporting/reports/x :: no report'].map(decSlow_), [false, false]);
  same(decSlow_('Ads API 429 on /reporting/reports/00000000-0000-4000-8000-000000000001 :: {}'), true);
});

test('dec side gate (Apps Script\'s six caches today after 15:00, quiet 30 minutes) and its optional columns copied; switch day: DEC_STATE pasted, no second pass', async () => {
  let x = await decSetup({ at: '2026-12-08T10:10:00Z' });                          // 15:40: the 15:20 writes are not 30 minutes old
  let r = await x.run(['dec']);
  assert.match(r.out.at(-1)!, /^Refused: Apps Script's dec pass for 2026-12-08 is not done yet \(stSettled written 2026-12-08 15:20, .*\): it counts as done once all are from today after 15:00 and nothing new came for 30 minutes — /);
  x = await decSetup();
  x.amazon.appsCaches.plcRecent.at = '2026-12-07 15:40';
  r = await x.run(['dec']);
  assert.match(r.out.at(-1)!, /plcRecent 2026-12-07 15:40\)/);
  same(x.amazon.calls.filter(c => c.api !== 'apps').length, 0);
  // Apps Script asks without the optional columns: the side run copies that (its caches say cols: 'without …')
  x = await decSetup();
  for (const n of DEC_NAMES) x.amazon.appsCaches[n].cols = 'without targeting, keywordId, attributedSalesSameSku7d, purchasesSameSku7d';
  r = await x.run(['dec']);
  same(r.out[2], '  Apps Script asks without the optional columns (targeting, keywordId, attributedSalesSameSku7d, purchasesSameSku7d): so does this side run (the same report names, -b)');
  assert.ok(x.amazon.adsAsked.length === 12 && x.amazon.adsAsked.every(a => a.name.endsWith('-b')));

  // switch day: the state pasted in before going live → that day's pass is not run again
  x = await decSetup({ env: { MIRROR_SKIP: DEC_NAMES.join(',') } });
  same([DEC_TIMER.waiting([]), DEC_TIMER.leaseMs, liveCheck(DEC_TIMER.writes, DEC_NAMES, []).live], [[], 7 * MIN, true]);
  const pasted = JSON.stringify({ day: TODAY, phase: 'done', jobs: [], doneN: 12, endedAt: '2026-12-08 15:20', errors: [], noOpt: '' });
  r = await x.run(['state:copy', 'DEC_STATE', '--force'], { stdin: pasted });
  same(r.out, ['Saved DEC_STATE (' + pasted.length + ' characters): pass of 2026-12-08: done · 12 report(s) in · ended 2026-12-08 15:20']);
  r = await x.run(['dec']);
  same(r.out.at(-1), 'tick 1: ok · pass of 2026-12-08: done · 12 report(s) in · ended 2026-12-08 15:20 · dec: nothing to do (done).');
  same(x.amazon.calls.length, 0);
  const sch = new Scheduler({ runner: x.t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: DEC_NAMES,
    logger: { info: () => undefined }, now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
  sch.start(moduleJobs(x.t.services).jobs);
  same([...sch.planned.keys()].filter(k => ['nightly', 'v2', 'match', 'ent', 'dec'].includes(k)), ['dec']);
});

test('dec folds: placements per campaign × placement (Unknown when none); grams kept only from 5 terms and $5, biggest first, at most 8 campaigns', () => {
  same(decFoldPlc_([{ campaignId: '', placementClassification: 'x' }, { campaignId: 'C', campaignName: 'n', clicks: 1, cost: 0.105 }, { campaignId: 'C', clicks: 2, cost: 0.1 }]),
    { rows: [{ cid: 'C', cn: 'n', p: 'Unknown', i: 0, c: 3, sp: 0.21, o: 0, s: 0 }], names: { C: 'n' } });
  const tail = (term: string, n: number, sp: number) => Array.from({ length: n }, (_, i) => ({ t: term + ' ' + i, c: 1, sp, o: 0, s: 0, cid: 'C' + (i % 10) }));
  const g = decGrams_([...tail('rose petal', 4, 9), ...tail('the 2 in', 6, 9), ...tail('velvet', 10, 0.4), ...tail('silk', 10, 1)]);
  same(g.map(x => [x[0], x[1], x[3], x[6].length]), [['silk', 10, 10, 8]]);
});

test('13d on the read-only list: the six newly named Sponsored Products list reads; dec\'s report types; a made-up write still refused; parity --side batch-13d', () => {
  const names = ['Keywords', 'TargetingClauses', 'NegativeKeywords', 'CampaignNegativeKeywords', 'NegativeTargetingClauses', 'CampaignNegativeTargetingClauses'].map(n => 'listSponsoredProducts' + n);
  same(ADS_KNOWN_READS.slice(6, 12).map(r => r.name), names);   // after batch 6's three and 13a's three (UI 5 adds listPortfolios after them)
  same(['keywords', 'targets', 'negativeKeywords', 'campaignNegativeKeywords', 'negativeTargets', 'campaignNegativeTargets', 'campaigns', 'adGroups']
    .map(l => knownAdsRead('POST', '/sp/' + l + '/list')), [...names, 'listSponsoredProductsCampaigns', 'listSponsoredProductsAdGroups']);
  same([isAdsWrite('PUT', '/sp/keywords'), isAdsWrite('POST', '/sp/keywords'), isAdsWrite('POST', '/sp/negativeKeywords/delete')], [true, true, true]);
  same(ADS_REPORT_TYPES_READ.filter(r => /decTick/.test(r.by)).map(r => r.type), ['spSearchTerm', 'spTargeting', 'spCampaigns']);
  same(SIDE_BATCHES['batch-13d'], ['adEntities', ...DEC_NAMES]);
});
