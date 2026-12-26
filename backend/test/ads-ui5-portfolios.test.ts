/* UI 5 (the Campaigns page, 17 Dec 2026): entTick also writes adPortfolios — each brand's portfolio names and which portfolio
 * each campaign sits in — beside adEntities, whose shape stays exactly Apps Script's. Stand-in Amazon and a fake clock
 * (test/ads-13-standin.ts). No real Amazon, Apps Script, database or mail.
 * Covers: both brands; no portfolios; a campaign without a portfolio; every campaign's end date, or none (26 Dec 2026); pages; a failed call (the last good copy kept, stale,
 * with its error; adEntities untouched); campaigns that fail (no names over an old campaign list); the read-only list
 * (POST /portfolios/list is a read, creating or changing a portfolio is not); live and side names. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAdsWrite, knownAdsRead } from '../src/core/amazon/writes.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { ENT_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { PF_CACHE, PF_LIST, entTick } from '../src/modules/ads/timers/ent.ts';
import { same } from './ads-standin.ts';
import { Amazon13, timers13, type J, type Lists } from './ads-13-standin.ts';

/** One brand's campaigns: C1 and C2 in portfolios, C3 in none. */
function lists(b: string): Lists {
  return {
    productAds: [], adGroups: [],
    campaigns: [
      { campaignId: b + 'C1', name: b + ' one', state: 'ENABLED', portfolioId: b + 'P1', budget: { budget: 10 }, endDate: '2027-01-31' },
      { campaignId: b + 'C2', name: b + ' two', state: 'PAUSED', portfolioId: b + 'P2', budget: {} },
      { campaignId: b + 'C3', name: b + ' three', state: 'ENABLED', budget: {}, endDate: null },
    ],
  };
}
const PF = (b: string) => [{ portfolioId: b + 'P1', name: b + ' Tablecloths', state: 'ENABLED' }, { portfolioId: b + 'P2', name: b + ' Pillows', state: 'ENABLED' },
  { portfolioId: b + 'P3', name: b + ' Empty', state: 'ENABLED' }];

async function setup(o: { live?: boolean } = {}) {
  const amazon = new Amazon13();
  amazon.lists = { SP: lists('SP'), CPC: lists('CPC') };
  amazon.portfolios = { SP: PF('SP'), CPC: PF('CPC') };
  amazon.appsCaches.adEntities = { v: 1, at: '2026-12-08 07:05', err: {}, d: {} };
  const t = timers13(amazon, o.live ? { env: { MIRROR_SKIP: 'adEntities' } } : {});
  t.clock.set('2026-12-08T02:00:00Z');                                              // 07:30 in India
  return { amazon, t, docs: t.services.cacheDocs! };
}

test('adPortfolios: both brands\' names and each campaign\'s portfolio (a campaign in none left out); one list call a brand, read only', async () => {
  const { amazon, t, docs } = await setup({ live: true });
  const r = await entTick(t.deps(false));
  same(r.details!.wrote, ['adEntities', 'adPortfolios']);
  same(r.details!.portfolios, { SP: { pf: 3, cp: 2, end: 1 }, CPC: { pf: 3, cp: 2, end: 1 } });
  const c = await docs.read('main', PF_CACHE) as J;                                  // live: the real name, in the main store (?cache= reads it there)
  same([c.v, c.at, c.err, Object.keys(c.d)], [1, '2026-12-08 07:30', {}, ['SP', 'CPC']]);
  same(c.d.SP, { at: '2026-12-08 07:30', pf: { SPP1: 'SP Tablecloths', SPP2: 'SP Pillows', SPP3: 'SP Empty' }, cp: { SPC1: 'SPP1', SPC2: 'SPP2' }, end: { SPC1: '2027-01-31', SPC2: '', SPC3: '' } });
  same([c.d.CPC.cp, c.d.CPC.end], [{ CPCC1: 'CPCP1', CPCC2: 'CPCP2' }, { CPCC1: '2027-01-31', CPCC2: '', CPCC3: '' }]);      // (every campaign has an end date or '': one that is not here was not on the list)
  // adEntities keeps Apps Script's shape: no portfolio anywhere in it
  const e = await docs.read('ads', 'adEntities') as J;
  same(Object.keys(e.d.SP), ['at', 'kw', 'tg', 'neg', 'cp', 'ag', 'n']);
  same(e.d.SP.cp.SPC1, ['SP one', 'ENABLED', 10, '', 0, 0, 0, '', 0]);
  assert.ok(!JSON.stringify(e).includes('SPP1'));
  // the calls: POST /portfolios/list with its own media type, paged (3 portfolios = 2 pages of the stand-in's 2), named reads
  const pf = amazon.calls.filter(x => x.path === PF_LIST[0]);
  same(pf.map(x => [x.brand, x.method, x.accept, x.body]), [
    ['SP', 'POST', 'application/vnd.spPortfolio.v3+json', {}], ['SP', 'POST', 'application/vnd.spPortfolio.v3+json', { nextToken: '2' }],
    ['CPC', 'POST', 'application/vnd.spPortfolio.v3+json', {}], ['CPC', 'POST', 'application/vnd.spPortfolio.v3+json', { nextToken: '2' }]]);
  for (const x of amazon.calls.filter(y => y.api === 'ads')) assert.ok(knownAdsRead(x.method, x.path) && !isAdsWrite(x.method, x.path), x.path);
  same(t.services.jobMail.sentCount, { logged: 0, sent: 0 });
});

test('adPortfolios: an account with no portfolios is saved as such; a brand\'s campaigns all outside portfolios → cp empty', async () => {
  const { amazon, t, docs } = await setup({ live: true });
  amazon.portfolios = {};
  amazon.lists.CPC!.campaigns = amazon.lists.CPC!.campaigns.map(x => ({ ...x, portfolioId: undefined }));
  await entTick(t.deps(false));
  const c = await docs.read('main', PF_CACHE) as J;
  same([c.d.SP.pf, c.d.SP.cp, c.d.CPC.pf, c.d.CPC.cp, c.err], [{}, { SPC1: 'SPP1', SPC2: 'SPP2' }, {}, {}, {}]);
});

test('adPortfolios: a failed portfolio call keeps the last good copy (stale) with its error; adEntities is written as usual', async () => {
  const { amazon, t, docs } = await setup({ live: true });
  const d = t.deps(false);
  await entTick(d);
  const good = (await docs.read('main', PF_CACHE) as J).d.CPC;
  amazon.pfFails.add('CPC');
  amazon.lists.CPC!.campaigns = [];                                                  // changed at Amazon: not taken without the names
  const r = await entTick(d);
  const pfs = (r.details as J).portfolios as J;
  same([pfs.SP, String(pfs.CPC).slice(0, 47)], [{ pf: 3, cp: 2, end: 1 }, 'FAILED: Ads API 500 on /portfolios/list :: {"co']);
  const c = await docs.read('main', PF_CACHE) as J;
  same(c.d.CPC, { ...good, stale: true });
  assert.match(c.err.CPC, /^Ads API 500 on \/portfolios\/list :: /);
  same([c.d.SP.stale, c.err.SP], [undefined, undefined]);
  const e = await docs.read('ads', 'adEntities') as J;                               // adEntities: this run's, no error
  same([e.err, e.d.CPC.n.cp], [{}, 0]);
  // a brand that fails with no copy yet: just its error
  await docs.write('main', PF_CACHE, { v: 1, at: 'x', err: {}, d: {} });
  await entTick(d);
  const c2 = await docs.read('main', PF_CACHE) as J;
  same([Object.keys(c2.d), Object.keys(c2.err)], [['SP'], ['CPC']]);
});

test('adPortfolios: campaigns that fail → no names over an old campaign list (last copy kept, stale)', async () => {
  const { amazon, t, docs } = await setup({ live: true });
  const d = t.deps(false);
  await entTick(d);
  amazon.listFails.add('SP');
  await entTick(d);
  const c = await docs.read('main', PF_CACHE) as J;
  same([c.d.SP.stale, c.d.SP.cp, /^campaigns not read: Ads API 500/.test(c.err.SP)], [true, { SPC1: 'SPP1', SPC2: 'SPP2' }, true]);
  same(amazon.calls.filter(x => x.brand === 'SP' && x.path === PF_LIST[0]).length, 2);                // no portfolio call for SP on the failed run
});

test('adPortfolios side run by hand: side_adPortfolios only, never the real name; the timer\'s mirrored names unchanged', async () => {
  const { t, docs } = await setup();
  const out: string[] = [];
  const code = await adsByHand(t.services, ['ent'], { out: l => out.push(l) }, { now: t.clock.now, log: t.log });
  assert.equal(code, 0, out.join('\n'));
  assert.match(out.at(-1)!, / · wrote side_adEntities, side_adPortfolios$/);
  same(await docs.read('main', PF_CACHE), null);
  same(Object.keys((await docs.read('main', 'side_' + PF_CACHE) as J).d), ['SP', 'CPC']);
  same(ENT_TIMER.writes, ['adEntities']);                                            // live once adEntities is in MIRROR_SKIP, as before
});

test('read-only list: POST /portfolios/list is a named read; creating, changing or deleting a portfolio is still a write', () => {
  same([knownAdsRead('POST', '/portfolios/list'), isAdsWrite('POST', '/portfolios/list')], ['listPortfolios', false]);
  same([knownAdsRead('GET', '/portfolios/list'), isAdsWrite('POST', '/portfolios'), isAdsWrite('PUT', '/portfolios'), isAdsWrite('POST', '/portfolios/delete'),
    isAdsWrite('POST', '/portfolios/listX')], [null, true, true, true, true]);
});
