/* Amazon's Ad ID of every product ad, read once a day (modules/ads/timers/ad-ids.ts, 26 Dec 2026, Vishesh): adIds.
 * Side runs by hand and live ticks, with a stand-in for Amazon's POST /sp/productAds/list laid over the stand-in Amazon and the fake clock of
 * test/ads-13-standin.ts (unchanged). No real Amazon, Apps Script, database or mail. Every name and number is made up. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isAdsWrite, knownAdsRead } from '../src/core/amazon/writes.ts';
import { ADS_TABS, storeOf } from '../src/core/gas/cache-doc.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { AID_LIST, aidRows_, aidState_, aidSummary, aidTick } from '../src/modules/ads/timers/ad-ids.ts';
import { ADS_TIMERS, AD_IDS_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { AD_IDS_CACHES, PPC_FROM_AMAZON, ppcMirrorSkipLine } from '../src/modules/ads/timers/ppc-from-amazon.ts';
import { same } from './ads-standin.ts';
import { Amazon13, MIN, T0, timers13, type J } from './ads-13-standin.ts';

const AT = '2026-12-08T02:30:00Z';                                                  // 08:00 in India
const own = (b: string) => (b === 'SP' ? '1' : '2');
/** One made-up product ad of a brand. */
const ad = (b: string, n: number, state = 'ENABLED', o: J = {}): J =>
  ({ adId: own(b) + '9' + String(n).padStart(13, '0'), adGroupId: own(b) + '7' + Math.ceil(n / 2), campaignId: own(b) + '5' + Math.ceil(n / 4), sku: 'SKU-' + b + '-' + n, state, ...o });

/** POST /sp/productAds/list: the ads in the states asked for, `page` a page. */
class Ads extends Amazon13 {
  held: Record<string, J[]> = { SP: [ad('SP', 1), ad('SP', 2, 'PAUSED'), ad('SP', 3), ad('SP', 4, 'ARCHIVED')], CPC: [ad('CPC', 1)] };
  asked: J[] = [];
  page = 1000;
  special: (brand: string, body: J, n: number) => { status: number; json: J } | undefined = () => undefined;
  tookMs = 0;
  constructor(tick: (ms: number) => void) {
    super();
    const plain = this.fetch;
    this.fetch = async (url, init = {}) => {
      if (!/^https:\/\/advertising-api\.amazon\.com\/sp\/productAds\/list$/.test(url)) return plain(url, init);
      const h = init.headers as Record<string, string>, brand = String(h.Authorization).replace('Bearer atok-', ''), body = JSON.parse(String(init.body)) as J;
      assert.equal(String(init.method).toUpperCase(), 'POST');
      assert.equal(h['Amazon-Advertising-API-Scope'], brand === 'SP' ? '111' : '222');
      same([h.Accept, h['content-type']], [AID_LIST[1], AID_LIST[1]]);
      this.calls.push({ api: 'ads', method: 'POST', path: '/sp/productAds/list', brand, body });
      this.asked.push({ brand, ...body });
      tick(this.tookMs);
      const x = this.special(brand, body, this.asked.length);
      if (x) return new Response(JSON.stringify(x.json), { status: x.status });
      const all = this.held[brand]!.filter(y => body.stateFilter.include.includes(y.state)), at = Number(body.nextToken || 0);
      return new Response(JSON.stringify({ productAds: all.slice(at, at + this.page), totalResults: all.length, ...(at + this.page < all.length ? { nextToken: String(at + this.page) } : {}) }));
    };
  }
}

function setup(o: { live?: boolean; at?: string } = {}) {
  const amazon: Ads = new Ads(ms => { t.clock.t += ms; });
  const t = timers13(amazon, o.live ? { env: { MIRROR_SKIP: 'adIds' } } : {});
  t.clock.set(o.at ?? AT);
  const d = t.deps(!o.live), docs = t.services.cacheDocs!;
  const ticks = async (max = 6) => {
    for (let n = 1; n <= max; n++) { await aidTick(d); if ((await aidState_(d)).phase === 'done') return n; t.clock.t += 10 * MIN; }
    return max;
  };
  const read = async (n = 'adIds') => (await docs.read(storeOf(n), n)) as J;
  return { amazon, t, d, ticks, read };
}
const pages = (x: ReturnType<typeof setup>) => x.amazon.asked.map(a => a.brand + (a.nextToken ? ' ' + a.nextToken : ''));

test('the call is a read, by name, and only the list: changing an ad on the same path stays refused', () => {
  same([knownAdsRead('POST', AID_LIST[0]), isAdsWrite('POST', AID_LIST[0])], ['listSponsoredProductsProductAds', false]);
  same([['PUT', '/sp/productAds'], ['POST', '/sp/productAds'], ['DELETE', '/sp/productAds'], ['POST', '/sp/productAds/delete'], ['PUT', '/sp/productAds/list']].map(([m, p]) => isAdsWrite(m!, p!)), Array(5).fill(true));
});

test('a pass: both brands, every page, only what can be paused or switched on; each ad with its ad group, campaign, SKU and state', async () => {
  const x = setup({ live: true });
  x.amazon.page = 2;
  same(await x.ticks(), 1);
  same(pages(x), ['SP', 'SP 2', 'CPC']);
  assert.ok(x.amazon.asked.every(a => a.maxResults === 1000 && a.stateFilter.include.join() === 'ENABLED,PAUSED'));
  assert.ok(x.amazon.calls.every(c => c.api === 'ads' && !isAdsWrite(c.method, c.path)), 'reads only');
  assert.deepEqual(await x.read(), { v: 1, at: '2026-12-08 08:00', err: {}, d: {
    SP: { at: '2026-12-08 08:00', n: { on: 2, off: 1, left: 0 }, ad: [['190000000000001', '171', '151', 'SKU-SP-1', 'E'], ['190000000000002', '171', '151', 'SKU-SP-2', 'P'], ['190000000000003', '172', '151', 'SKU-SP-3', 'E']] },
    CPC: { at: '2026-12-08 08:00', n: { on: 1, off: 0, left: 0 }, ad: [['290000000000001', '271', '251', 'SKU-CPC-1', 'E']] },
  } });
  same(x.t.services.jobMail.sentCount, { logged: 0, sent: 0 });
});

test('switched on during the day it reads at its next tick; a server that stops between the ids and its own notes reads them again, and nothing is lost', async () => {
  const x = setup({ live: true, at: '2026-12-08T09:20:00Z' });
  same([await x.ticks(), pages(x)], [1, ['SP', 'CPC']]);
  // the state cannot be saved once the first brand's ids are in: that tick is lost, not the brand
  const y = setup({ live: true }), set = y.d.props.setProperty.bind(y.d.props);
  y.d.props.setProperty = async (k: string, v: string) => { if (/"st":"done"/.test(v)) throw new Error('the server stopped here'); return set(k, v); };
  await assert.rejects(aidTick(y.d), /the server stopped here/);
  same([(await y.read()).d.SP.ad.length, (await aidState_(y.d)).phase], [3, 'running']);
  y.d.props.setProperty = set;
  await y.ticks();
  same([pages(y), Object.keys((await y.read()).d), (await aidState_(y.d)).phase], [['SP', 'CPC', 'SP', 'CPC'], ['SP', 'CPC'], 'done']);
});

test('once a day: nothing before 08:00, nothing twice, again the next morning; a new state replaces the old one, an ad that is gone is gone', async () => {
  const x = setup({ live: true, at: '2026-12-08T02:20:00Z' });
  same([(await aidTick(x.d)).rows, x.amazon.asked.length], [0, 0]);
  x.t.clock.set(AT);
  await x.ticks();
  x.t.clock.t += 60 * MIN;
  same([(await aidTick(x.d)).rows, x.amazon.asked.length], [0, 2]);
  x.t.clock.set('2026-12-09T02:40:00Z');
  x.amazon.held.SP = [ad('SP', 1, 'PAUSED'), ad('SP', 4)];
  await x.ticks();
  const p = (await x.read()).d.SP;
  same([p.at, p.ad.map((r: string[]) => r[3] + r[4])], ['2026-12-09 08:10', ['SKU-SP-1P', 'SKU-SP-4E']]);
});

test('nothing is guessed: no SKU, an id that is no plain number, a number too long for JavaScript: left out and counted; an ad named twice is kept once', () => {
  const r = aidRows_([ad('SP', 1), ad('SP', 2, 'ENABLED', { sku: undefined, asin: 'B0MADEUP01' }), ad('SP', 3, 'ENABLED', { adId: 'A0123XYZ' }), ad('SP', 4, 'ENABLED', { adId: Number('12345678901234567890') }),
    ad('SP', 5, 'ENABLED', { adId: 555 }), ad('SP', 6, 'ENABLED', { adGroupId: null }), ad('SP', 6, 'ENABLED', { adGroupId: 'AG-X' }), ad('SP', 6, 'ENABLED', { campaignId: 'C01' }), ad('SP', 7, 'ARCHIVED'), ad('SP', 8, 'PROPOSED'), ad('SP', 1, 'PAUSED')]);
  same([r.left, r.ad.map(y => y[0] + ' ' + y[3] + ' ' + y[4])], [6, ['190000000000001 SKU-SP-1 P', '555 SKU-SP-5 E']]);
});

test('a brand that fails keeps its last good copy, whole; three tries, then the reason is said and the other brand is not held up', async () => {
  const x = setup({ live: true });
  await x.ticks();
  x.t.clock.set('2026-12-09T02:40:00Z');
  x.amazon.page = 1;
  // the second page fails, every time: the first page alone must never be written
  x.amazon.special = (b, body) => (b === 'SP' && body.nextToken ? { status: 500, json: { code: 'INTERNAL_ERROR' } } : undefined);
  x.amazon.held.SP = [ad('SP', 9), ad('SP', 10)];
  same(await x.ticks(), 3);
  const c = await x.read(), st = await aidState_(x.d);
  same([c.d.SP.ad.length, c.d.SP.at, c.d.SP.stale, c.d.CPC.at, c.d.CPC.stale], [3, '2026-12-08 08:00', true, '2026-12-09 08:10', undefined]);
  assert.match(c.err.SP, /^Ads API 500 on \/sp\/productAds\/list/);
  same(st.jobs.map((j: J) => [j.b, j.st]), [['SP', 'gave'], ['CPC', 'done']]);
  assert.match(aidSummary(st), /SP GAVE UP: Ads API 500 .* · CPC 1 product ads \(1 on, 0 paused\), for example SKU-CPC-1: /);
  // the next morning it is read again, and nothing of the trouble is left
  x.t.clock.set('2026-12-10T02:40:00Z');
  x.amazon.special = () => undefined;
  await x.ticks();
  const n = await x.read();
  same([n.err, n.d.SP.stale, n.d.SP.ad.length], [{}, undefined, 2]);
});

test('an empty list is not believed, nor one that stops early or goes round in a circle; a list that takes the whole tick is not kept in part', async () => {
  const x = setup({ live: true });
  await x.ticks();
  const again = async (set: () => void) => { x.t.clock.t += 24 * 60 * MIN; x.amazon.tookMs = 0; x.amazon.special = () => undefined; set(); await x.ticks(); const c = await x.read(); return [c.err.SP, c.d.SP.ad.length, c.d.SP.at]; };
  same(await again(() => { x.amazon.held.SP = []; }), ['Amazon listed no product ad', 3, '2026-12-08 08:00']);
  same(await again(() => { x.amazon.held.SP = [ad('SP', 1, 'ENABLED', { adId: 'A01' })]; }), ['Amazon named its 1 product ad(s) without a SKU or a number Sellora can use', 3, '2026-12-08 08:00']);
  // the second page comes back empty, as an answer without a list, or as the last one of a list Amazon counts longer
  const second = (json: J) => () => { x.amazon.page = 1; x.amazon.held.SP = [ad('SP', 1), ad('SP', 2)]; x.amazon.special = (b, body) => (b === 'SP' && body.nextToken ? { status: 200, json } : undefined); };
  same(await again(second({})), ['Amazon answered page 2 without a list', 3, '2026-12-08 08:00']);
  same(await again(second({ productAds: [], totalResults: 2 })), ['Amazon listed 1 product ads and counts 2', 3, '2026-12-08 08:00']);
  x.amazon.page = 1000;
  same((await again(() => { x.amazon.special = b => (b === 'SP' ? { status: 200, json: { productAds: [ad('SP', 1)], nextToken: 'x' } } : undefined); }))[0],
    '/sp/productAds/list gave the same page mark twice — stopped, so the list is not cut short silently.');
  same((await again(() => { x.amazon.page = 1; x.amazon.held.SP = Array.from({ length: 9 }, (_, i) => ad('SP', i + 1)); x.amazon.tookMs = 60000; }))[0], 'the list took a whole tick (5 pages)');
});

test('"slow down" ends the tick and costs no try, and the other brand goes first after it; a login that may not list the ads is asked once', async () => {
  const x = setup({ live: true });
  x.amazon.special = (b, _body, n) => (b === 'SP' && n < 6 ? { status: 429, json: { code: 'THROTTLED' } } : undefined);
  same(await x.ticks(9), 5);
  same([pages(x), (await x.read()).d.SP.ad.length, (await aidState_(x.d)).jobs.map((j: J) => j.t)], [['SP', 'CPC', 'SP', 'SP', 'SP', 'SP'], 3, [0, 0]]);
  const y = setup({ live: true });
  y.amazon.special = b => (b === 'CPC' ? { status: 403, json: { code: 'ACCESS_DENIED' } } : undefined);
  same([await y.ticks(), pages(y)], [1, ['SP', 'CPC']]);
  const c = await y.read();
  assert.match(c.err.CPC, /^REFUSED: Amazon does not let this login list the product ads \(Ads API 403 on /);
  same([Object.keys(c.d), c.d.SP.ad.length], [['SP'], 3]);
  // a pass that never gets an answer ends too
  const z = setup({ live: true });
  z.amazon.special = () => ({ status: 429, json: {} });
  await z.ticks(3);
  z.t.clock.t += 6 * 60 * MIN;
  const r = await aidTick(z.d);
  same([(await aidState_(z.d)).phase, r.failedParts], ['done', ['CPC: not finished after 6 h', 'SP: not finished after 6 h']]);
});

test('by hand before it is switched on: at any hour, side_ copies only; its line says what came, or that Amazon refused', async () => {
  const x = setup({ at: '2026-12-08T00:30:00Z' });                                  // 06:00 in India
  const out: string[] = [], run = (l: string[]) => adsByHand(x.t.services, ['adids', '--until-done', '--reset'], { out: y => l.push(y) }, { now: x.t.clock.now, log: x.t.log });
  same(await run(out), 0);
  assert.match(out[0]!, /^adids: SIDE RUN — writes side_ copies only .* Not live: not in MIRROR_SKIP: adIds\.$/);
  const line = 'tick 1: ok · pass of 2026-12-08: done · SP 3 product ads (2 on, 1 paused), for example SKU-SP-1: Ad ID 190000000000001, Ad Group ID 171, Campaign ID 151'
    + ' · CPC 1 product ads (1 on, 0 paused), for example SKU-CPC-1: Ad ID 290000000000001, Ad Group ID 271, Campaign ID 251 · ended 2026-12-08 06:00 · wrote side_adIds';
  same(out.at(-2), line);
  same(out.at(-1), 'The pass is done.');
  same([await x.read(), Object.keys((await x.read('side_adIds')).d)], [null, ['SP', 'CPC']]);
  x.amazon.special = () => ({ status: 401, json: { code: '401', details: 'Not authorized' } });
  const no: string[] = [];
  await run(no);
  assert.match(no.at(-2)!, /^tick 1: ok · pass of 2026-12-08: done · SP GAVE UP: REFUSED: Amazon does not let this login list the product ads \(Ads API 401 /);
  // once the login is mended, the good line says nothing of the old trouble
  x.amazon.special = () => undefined;
  const good: string[] = [];
  await run(good);
  same(good.at(-2), line);
});

test('its name in MIRROR_SKIP is the switch; no other timer, and no cache the mirror copies, has that name; the docs give it', () => {
  same([[...AD_IDS_CACHES], PPC_FROM_AMAZON.includes('adIds'), ppcMirrorSkipLine(3).includes('adIds'), (ADS_TABS as readonly string[]).includes('adIds')], [['adIds'], false, false, false]);
  same(ADS_TIMERS.filter(t => t.writes.includes('adIds')), [AD_IDS_TIMER]);
  same([liveCheck(AD_IDS_TIMER.writes, []).live, liveCheck(AD_IDS_TIMER.writes, ['adIds']).live], [false, true]);
  const planned = (skip: string[]) => {
    const t = timers13(new Amazon13());
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip, logger: { info: () => undefined },
      now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    return sch.planned.has('adids');
  };
  same([planned([]), planned(['adChanges']), planned(['adIds'])], [false, false, true]);
  const text = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
  assert.match(text('docs/fill-listing.md'), /MIRROR_SKIP=\.\*\/&,adIds\//);
  assert.ok(text('CLAUDE.md').includes('`adIds`') && text('docs/ownership.md').includes('| adIds |'));
});
