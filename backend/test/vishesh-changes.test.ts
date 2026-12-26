/* Amazon's own record of ad changes, read every night for PPC History (modules/ads/timers/changes.ts, 26 Dec 2026, Vishesh): adChanges.
 * Side runs by hand and live ticks, with a stand-in for Amazon's POST /history laid over the stand-in Amazon and the fake clock of
 * test/ads-13-standin.ts (unchanged). No real Amazon, Apps Script, database or mail. Every name and figure is made up. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADS_KNOWN_READS, isAdsWrite, knownAdsRead } from '../src/core/amazon/writes.ts';
import { MemoryAmazonCallsStore } from '../src/core/db/amazon-calls.ts';
import { AmazonCalls } from '../src/core/amazon/calls.ts';
import { storeOf } from '../src/core/gas/cache-doc.ts';
import { liveCheck } from '../src/core/jobs/live.ts';
import { Scheduler } from '../src/core/jobs/scheduler.ts';
import { moduleJobs } from '../src/modules/index.ts';
import { adsByHand } from '../src/modules/ads/timers/by-hand.ts';
import { CH_ASK, CH_KEEP, chBody_, chFold_, chLabel_, chReset, chRows_, chState_, chTick, type Row } from '../src/modules/ads/timers/changes.ts';
import { ADS_TIMERS, CHANGES_TIMER } from '../src/modules/ads/timers/jobs.ts';
import { CHANGES_CACHES, PPC_FROM_AMAZON, ppcMirrorSkipLine } from '../src/modules/ads/timers/ppc-from-amazon.ts';
import { same } from './ads-standin.ts';
import { Amazon13, MIN, T0, timers13, type J } from './ads-13-standin.ts';

const AT = '2026-12-08T15:00:00Z';                                                  // 20:30 in India
const s = (iso: string) => Date.parse(iso) / 1000;
/** Ten-digit made-up campaign ids, a brand's own. */
const cid = (b: string, n: number) => (b === 'SP' ? '1' : '2') + String(n).padStart(9, '0');
const ev = (iso: string, entityType: string, entityId: string, changeType: string, previousValue: unknown, newValue: unknown, metadata: J = {}): J =>
  ({ timestamp: Date.parse(iso), entityType, entityId, changeType, previousValue, newValue, metadata });

/** POST /history: the changes of the campaigns asked for, inside the times asked for, `page` a page. */
class History extends Amazon13 {
  events: Record<string, J[]> = { SP: [], CPC: [] };
  asked: J[] = [];
  page = 200;
  /** An answer in place of the events. */
  special: (brand: string, body: J, n: number) => { status: number; json: J } | undefined = () => undefined;
  tookMs = 0;
  constructor(tick: (ms: number) => void) {
    super();
    const plain = this.fetch;
    this.fetch = async (url, init = {}) => {
      if (!/^https:\/\/advertising-api\.amazon\.com\/history$/.test(url)) return plain(url, init);
      const h = init.headers as Record<string, string>, brand = String(h.Authorization).replace('Bearer atok-', ''), body = JSON.parse(String(init.body)) as J;
      assert.equal(String(init.method).toUpperCase(), 'POST');
      assert.equal(h['Amazon-Advertising-API-Scope'], brand === 'SP' ? '111' : '222');
      this.calls.push({ api: 'ads', method: 'POST', path: '/history', brand, body });
      this.asked.push({ brand, ...body });
      tick(this.tookMs);
      const x = this.special(brand, body, this.asked.length);
      if (x) return new Response(JSON.stringify(x.json), { status: x.status });
      const ids: string[] = body.eventTypes.CAMPAIGN.eventTypeIds;
      assert.ok(ids.length && ids.length <= 10 && body.eventTypes.KEYWORD.parents.length <= 10, 'at most ten campaigns');
      const all = this.events[brand]!.filter(e => e.timestamp >= body.fromDate && e.timestamp <= body.toDate && ids.includes(e.entityType === 'CAMPAIGN' ? e.entityId : e.metadata.campaignId))
        .sort((a, b) => a.timestamp - b.timestamp),                                    // oldest first, as the question asks
        at = Number(body.nextToken || 0);
      return new Response(JSON.stringify({ events: all.slice(at, at + this.page), ...(at + this.page < all.length ? { nextToken: String(at + this.page) } : {}) }));
    };
  }
}

async function setup(o: { live?: boolean; at?: string; n?: number } = {}) {
  const amazon: History = new History(ms => { t.clock.t += ms; });
  const t = timers13(amazon, o.live ? { env: { MIRROR_SKIP: 'adChanges' } } : {});
  t.clock.set(o.at ?? AT);
  const cp = (b: string, n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [cid(b, i + 1), [b + ' campaign ' + (i + 1), 'ENABLED', 10, '', 0, 0, 0, 'MANUAL', 0]]));
  const ent = (n: number) => ({ v: 1, d: Object.fromEntries(['SP', 'CPC'].map(b => [b, { cp: cp(b, n), ag: { ['7' + cid(b, 1)]: [cid(b, 1), b + ' group', 0.5, 'ENABLED'] }, kw: [], tg: [], neg: [] }])) });
  const docs = t.services.cacheDocs!, write = (name: string, x: unknown) => docs.write(storeOf(name), name, x as never);
  await write('adEntities', ent(o.n ?? 2));
  const d = t.deps(!o.live);
  const ticks = async (max = 12) => {
    for (let n = 1; n <= max; n++) {
      await chTick(d);
      if ((await chState_(d)).phase === 'done') return n;
      t.clock.t += 10 * MIN;
    }
    return max;
  };
  const read = async (n = 'adChanges') => (await docs.read(storeOf(n), n)) as J;
  return { amazon, t, d, ticks, read, write, ent };
}
const C1 = cid('SP', 1), G1 = '7' + C1;

test('POST /history is a read, by name; nothing else under that word is', () => {
  same(ADS_KNOWN_READS.at(-1)!.name, 'getHistory');
  same([knownAdsRead('POST', '/history'), isAdsWrite('POST', '/history')], ['getHistory', false]);
  same([['PUT', '/history'], ['DELETE', '/history'], ['PATCH', '/history'], ['POST', '/history/undo'], ['POST', '/historyX'], ['POST', '/sp/history'], ['POST', '/sp/campaigns']].map(([m, p]) => isAdsWrite(m!, p!)), Array(7).fill(true));
  same([knownAdsRead('GET', '/history'), knownAdsRead('PUT', '/history')], [null, null]);
});

test('the question: ten campaigns by their own numbers, thousandths of a second, the largest page, every kind of thing in them', () => {
  const b = chBody_([C1], 100, 200, 'tok');
  same([b.fromDate, b.toDate, b.count, b.nextToken, 'nextToken' in chBody_([C1], 1, 2)], [100000, 200000, 200, 'tok', false]);
  same(Object.keys(b.eventTypes), ['CAMPAIGN', 'AD_GROUP', 'AD', 'KEYWORD', 'NEGATIVE_KEYWORD', 'PRODUCT_TARGETING']);
  same([b.eventTypes.CAMPAIGN.eventTypeIds, b.eventTypes.CAMPAIGN.filters.includes('IN_BUDGET'), b.eventTypes.AD.parents], [[C1], false, [{ campaignId: C1 }]]);
});

test('the first pass: every campaign, ten at a time, 89 days back, reads only; a budget cut in Amazon is there with its campaign\'s name', async () => {
  const x = await setup({ live: true, n: 23 });
  const cut = cid('SP', 21);
  x.amazon.events.SP = [ev('2026-12-04T10:00:00Z', 'CAMPAIGN', cut, 'BUDGET_AMOUNT', '20.0', '1.0'), ev('2026-08-01T10:00:00Z', 'CAMPAIGN', cut, 'BUDGET_AMOUNT', '5', '6')];
  same(await x.ticks(), 1);
  same(x.amazon.asked.map(a => a.brand + ' ' + a.eventTypes.CAMPAIGN.eventTypeIds.length), ['SP 10', 'SP 10', 'SP 3', 'CPC 10', 'CPC 10', 'CPC 3']);
  assert.ok(x.amazon.asked.every(a => a.toDate === Date.parse(AT) && a.toDate - a.fromDate >= 89 * 86400000 && a.toDate - a.fromDate < 90 * 86400000), 'inside Amazon\'s 90 days');
  assert.ok(x.amazon.calls.every(c => c.api === 'ads' && !isAdsWrite(c.method, c.path)));
  const c = await x.read(), p = c.d.SP;
  same([c.v, c.err, p.e, p.cp[cut], p.till, Object.keys(p.cp).length], [1, {}, [[s('2026-12-04T10:00:00Z'), 'cp', 'bud', cut, '', cut, '', 20, 1]], 'SP campaign 21', s(AT), 23]);
  same([c.d.CPC.e, x.t.services.jobMail.sentCount], [[], { logged: 0, sent: 0 }]);
});

test('Amazon\'s words → rows: bids, state, placement, strategy, names; "ran out of budget" and what a new thing starts with are no change', () => {
  const k = { campaignId: C1, adGroupId: G1, keyword: 'blue napkins', keywordType: 'KEYWORD_EXACT' }, at = '2026-12-04T10:00:00Z', T = s(at);
  const r = (e: J[]) => chRows_(e, [C1]).rows;
  same(r([ev(at, 'KEYWORD', '9', 'BID_AMOUNT', '1.005', '0.80', k)]), [[T, 'kw', 'bid', C1, G1, '9', 'blue napkins|E', 1, 0.8]]);
  same(r([ev(at, 'KEYWORD', '9', 'STATUS', 'ENABLED', 'PAUSED', k)]), [[T, 'kw', 'st', C1, G1, '9', 'blue napkins|E', 'ENABLED', 'PAUSED']]);
  same(r([ev(at, 'PRODUCT_TARGETING', '8', 'BID_AMOUNT', '1', '2', { campaignId: C1, adGroupId: G1, productTargetingType: 'PREDEFINED', predefinedTarget: 'LOOSE-MATCH' })]).map(y => [y[1], y[6]]), [['pt', 'loose-match']]);
  same(r([ev(at, 'CAMPAIGN', C1, 'PLACEMENT_GROUP', '50', '100', { placementGroupPosition: 'TOP_OF_SEARCH' }), ev(at, 'CAMPAIGN', C1, 'PLACEMENT_GROUP', '0', '10', { placementGroupPosition: 'DETAIL_PAGE' })]).map(y => y.slice(6)), [['top', 50, 100], ['pp', 0, 10]]);
  same(r([ev(at, 'CAMPAIGN', C1, 'SMART_BIDDING_STRATEGY', 'LEGACY', 'MANUAL'), ev(at, 'CAMPAIGN', C1, 'NAME', 'a', 'b'), ev(at, 'AD_GROUP', G1, 'DEFAULT_BID_AMOUNT', '0.5', '0.6', { campaignId: C1 })]).map(y => [y[1], y[2], y[4], y[7], y[8]]),
    [['cp', 'str', '', 'LEGACY', 'MANUAL'], ['cp', 'nm', '', 'a', 'b'], ['ag', 'bid', G1, 0.5, 0.6]]);
  same(r([ev(at, 'CAMPAIGN', C1, 'END_DATE', '', '1798761600000')]).map(y => [y[2], y[7], y[8]]), [['ed', '', 1798761600]]);
  same(r([ev(at, 'CAMPAIGN', C1, 'IN_BUDGET', 'true', 'false'), ev(at, 'CAMPAIGN', C1, 'RULE_BASED_BUDGET_VALUE', '1', '2'), ev(at, 'CAMPAIGN', C1, 'BUDGET_AMOUNT', '5.0', '5')]), []);
  same(['TOP_OF_SEARCH', 'DETAIL_PAGE', 'REST_OF_SEARCH', 'SOMEWHERE_NEW', ''].map(y => chLabel_('cp', { placementGroupPosition: y })), ['top', 'pp', 'ros', 'somewhere_new', '']);
  // no state before is new, whatever it starts as (a launch starts paused); told twice, it is one; a product that is blocked is a negative
  same(r([ev(at, 'CAMPAIGN', C1, 'STATUS', '', 'PAUSED'), ev(at, 'KEYWORD', '9', 'STATUS', '', 'CREATED', k), ev('2026-12-04T10:00:03Z', 'KEYWORD', '9', 'STATUS', '', 'ENABLED', k)]).map(y => [y[1], y[2], y[6]]),
    [['cp', 'new', ''], ['kw', 'new', ['blue napkins|E']]]);
  same(r([ev(at, 'PRODUCT_TARGETING', '7', 'STATUS', '', 'CREATED', { campaignId: C1, adGroupId: G1, negativeTargetingType: 'NEGATIVE_PRODUCT', targetingExpression: 'asin="B0ABCDEFGH"' })]).map(y => [y[1], y[2], y[6]]), [['nk', 'new', ['asin="B0ABCDEFGH"']]]);
  // a new keyword: its first bid and "created → enabled" are part of it; a bid a day later is a change
  same(r([ev(at, 'KEYWORD', '9', 'STATUS', '', 'CREATED', k), ev(at, 'KEYWORD', '9', 'BID_AMOUNT', null, '1.2', k), ev('2026-12-04T10:00:05Z', 'KEYWORD', '9', 'STATUS', 'CREATED', 'ENABLED', k),
    ev('2026-12-05T10:00:00Z', 'KEYWORD', '9', 'BID_AMOUNT', '1.2', '1.3', k)]).map(y => [y[2], y[6], y[8]]), [['new', ['blue napkins|E'], ''], ['bid', 'blue napkins|E', 1.3]]);
  // seconds are taken as well as thousandths; an ad group's own campaign when the change names only the ad group; another campaign is counted, not guessed
  same(chRows_([{ ...ev(at, 'AD', '5', 'STATUS', 'ENABLED', 'PAUSED', { adGroupId: G1 }), timestamp: T }], [C1], () => C1).rows, [[T, 'ad', 'st', C1, G1, '5', '', 'ENABLED', 'PAUSED']]);
  same(chRows_([ev(at, 'CAMPAIGN', 'A0ABC', 'BUDGET_AMOUNT', '1', '2')], [C1]), { rows: [], lost: 1, other: 1 });
  same(chRows_([ev(at, 'AD', '5', 'STATUS', 'ENABLED', 'PAUSED', { adGroupId: 'A9' })], [C1]), { rows: [], lost: 1, other: 0 });
  same([chLabel_('nk', { keyword: 'x|y', negativeTargetingType: 'NEGATIVE_KEYWORD_PHRASE' }), chLabel_('pt', { targetingExpression: 'ASIN="b0abcdefgh"' })], ['x y|P', 'asin="B0ABCDEFGH"']);
});

test('a hundred negatives put in together are one row with a hundred words; ten minutes later is another', () => {
  const neg = (i: number, iso: string) => ev(iso, 'NEGATIVE_KEYWORD', 'n' + i, 'STATUS', '', 'CREATED', { campaignId: C1, adGroupId: G1, keyword: 'w' + i, negativeTargetingType: 'NEGATIVE_KEYWORD_EXACT' });
  const { rows } = chRows_([...Array.from({ length: 100 }, (_, i) => neg(i, '2026-12-04T10:0' + (i % 9) + ':00Z')), neg(100, '2026-12-04T10:20:00Z')], [C1]);
  same(rows.map(r => [r[0], r[1], r[2], r[6].length]), [[s('2026-12-04T10:08:00Z'), 'nk', 'new', 100], [s('2026-12-04T10:20:00Z'), 'nk', 'new', 1]]);
});

test('the next nights read the days since the last whole pass and two more: nothing twice, nothing missed; a year is kept', async () => {
  const x = await setup({ live: true });
  const e = (iso: string, to: string) => ev(iso, 'CAMPAIGN', C1, 'BUDGET_AMOUNT', '9', to);
  x.amazon.events.SP = [e('2026-12-07T10:00:00Z', '1'), e('2026-12-01T10:00:00Z', '2')];
  await x.ticks();
  // the night of the 9th is missed; on the 10th a change of the 7th that Amazon had not shown before is there too
  x.amazon.events.SP.push(e('2026-12-07T11:00:00Z', '3'), e('2026-12-09T10:00:00Z', '4'));
  x.t.clock.set('2026-12-10T15:00:00Z');
  const n = x.amazon.asked.length;
  await x.ticks();
  same(x.amazon.asked.slice(n).map(a => a.brand + ' ' + new Date(a.fromDate).toISOString()), ['SP 2026-12-06T14:50:00.000Z', 'CPC 2026-12-06T14:50:00.000Z']);
  same((await x.read()).d.SP.e.map((r: Row) => r[8]), [4, 3, 1, 2]);
  // a keyword made a second before the moment the next night starts from, its first bid a second after: still one new keyword
  const y = await setup({ live: true }), k = { campaignId: C1, adGroupId: '7' + C1, keyword: 'blue', keywordType: 'KEYWORD_EXACT' };
  y.amazon.events.SP = [ev('2026-12-07T14:59:59Z', 'KEYWORD', '9', 'STATUS', '', 'CREATED', k), ev('2026-12-07T15:00:01Z', 'KEYWORD', '9', 'BID_AMOUNT', '', '0.5', k), ev('2026-12-07T15:00:02Z', 'KEYWORD', '9', 'STATUS', 'CREATED', 'ENABLED', k)];
  await y.ticks();
  y.t.clock.set('2026-12-09T15:00:00Z');
  await y.ticks();
  same((await y.read()).d.SP.e.map((z: Row) => [z[1], z[2]]), [['kw', 'new']]);
  const p: J = { e: [[1000, 'cp', 'bud', 'A', '', 'A', '', 1, 2], [9000, 'cp', 'bud', 'B', '', 'B', '', 1, 2]] };
  chFold_(p, ['A'], 500, 9999, [[1500, 'cp', 'bud', 'A', '', 'A', '', 2, 3]], 0);
  same(p.e.map((r: Row) => r[0]), [9000, 1500]);                                     // B was not asked about: it stays
  chFold_(p, ['B'], 500, 9000, [], 0);
  same(p.e.map((r: Row) => r[0]), [9000, 1500]);                                     // an answer cut off at 9000 says nothing about what is held from there on
  chFold_(p, [], 0, 0, [], 2000);
  same([p.e.length, CH_KEEP], [1, 400]);
});

test('a campaign that is new to Sellora is read from its first day; one that left the list is asked about once more, keeps its name, then rests', async () => {
  const x = await setup({ live: true });
  x.amazon.events.SP = [ev('2026-12-02T10:00:00Z', 'CAMPAIGN', cid('SP', 2), 'BUDGET_AMOUNT', '9', '8')];
  await x.ticks();
  const ent = x.ent(3) as J;
  delete ent.d.SP.cp[cid('SP', 2)];                                                  // archived on the 9th; the third is new
  await x.write('adEntities', ent);
  x.amazon.events.SP.push(ev('2026-12-09T09:00:00Z', 'CAMPAIGN', cid('SP', 2), 'STATUS', 'ENABLED', 'ARCHIVED'), ev('2026-11-20T09:00:00Z', 'CAMPAIGN', cid('SP', 3), 'BUDGET_AMOUNT', '3', '4'));
  x.t.clock.set('2026-12-09T15:00:00Z');
  let n = x.amazon.asked.length;
  await x.ticks();
  same(x.amazon.asked.slice(n).filter(a => a.brand === 'SP').map(a => [a.eventTypes.CAMPAIGN.eventTypeIds, Math.round((a.toDate - a.fromDate) / 86400000)]), [[[C1, cid('SP', 2)], 3], [[cid('SP', 3)], 89]]);
  const p = (await x.read()).d.SP;
  same([p.e.map((r: Row) => [r[3], r[2], r[8]]), p.cp[cid('SP', 2)], p.gone], [[[cid('SP', 2), 'st', 'ARCHIVED'], [cid('SP', 2), 'bud', 8], [cid('SP', 3), 'bud', 4]], 'SP campaign 2', { [cid('SP', 2)]: 1 }]);
  x.t.clock.set('2026-12-10T15:00:00Z');
  n = x.amazon.asked.length;
  await x.ticks();
  same(x.amazon.asked.slice(n).filter(a => a.brand === 'SP').map(a => a.eventTypes.CAMPAIGN.eventTypeIds), [[C1, cid('SP', 3)]]);
  same((await x.read()).d.SP.cp[cid('SP', 2)], 'SP campaign 2');
  // back on the list after some nights: what came between is asked for too
  await x.write('adEntities', x.ent(3));
  x.t.clock.set('2026-12-15T15:00:00Z');
  n = x.amazon.asked.length;
  await x.ticks();
  same(x.amazon.asked.slice(n).filter(a => a.brand === 'SP').map(a => [a.eventTypes.CAMPAIGN.eventTypeIds, Math.round((a.toDate - a.fromDate) / 86400000)]), [[[C1, cid('SP', 3)], 7], [[cid('SP', 2)], 89]]);
});

test('a campaign archived before the first pass still has its changes, named from the saved budgets', async () => {
  const x = await setup({ live: true });
  await x.write('adBudgets', { v: 1, d: { SP: { cp: { [cid('SP', 9)]: ['Old one', 'ARCHIVED', 5, [], []] } } } });
  x.amazon.events.SP = [ev('2026-12-02T10:00:00Z', 'CAMPAIGN', cid('SP', 9), 'STATUS', 'PAUSED', 'ARCHIVED')];
  await x.ticks();
  same((await x.read()).d.SP.cp[cid('SP', 9)], 'Old one');
});

test('when: nothing before 20:00 (and nothing is read), once a day, again the next day; --reset asks for a fresh one', async () => {
  const x = await setup({ live: true, at: '2026-12-08T14:20:00Z' });                 // 19:50 in India
  same([(await chTick(x.d)).details!.note, x.amazon.calls.length], ['changes: nothing to do (idle).', 0]);
  x.t.clock.set('2026-12-08T14:30:00Z');
  await x.ticks();
  same([x.amazon.asked.length, (await chTick(x.d)).details!.note], [2, 'changes: nothing to do (done).']);
  same((await chReset(x.d)).reset, true);
  await x.ticks();
  same(x.amazon.asked.length, 4);
  x.t.clock.set('2026-12-09T14:30:00Z');
  await x.ticks();
  same(x.amazon.asked.length, 6);
});

test('pages are followed to the end; an answer that never ends, or takes too long, is never cut short silently', async () => {
  const x = await setup({ live: true });
  x.amazon.page = 2;
  x.amazon.events.SP = Array.from({ length: 5 }, (_, i) => ev('2026-12-0' + (i + 1) + 'T10:00:00Z', 'CAMPAIGN', C1, 'BUDGET_AMOUNT', i, i + 1));
  await x.ticks();
  same([(await x.read()).d.SP.e.length, x.amazon.asked.filter(a => a.brand === 'SP').map(a => a.nextToken || '')], [5, ['', '2', '4']]);
  // a request that needs more than a whole tick is asked for again with half the campaigns
  const y = await setup({ live: true, n: 4 });
  y.amazon.page = 1;
  y.amazon.tookMs = 100_000;
  y.amazon.events.SP = [1, 2, 3, 4].map(n => ev('2026-12-01T10:00:00Z', 'CAMPAIGN', cid('SP', n), 'BUDGET_AMOUNT', 1, 2));
  await y.ticks(30);
  same([(await chState_(y.d)).phase, (await y.read()).d.SP.e.length, (await y.read()).err], ['done', 4, {}]);
});

test('"slow down" ends the tick and uses no try; the next tick goes on where it stopped', async () => {
  const x = await setup({ live: true, n: 25 });
  x.amazon.special = (_b, _x, n) => (n === 2 ? { status: 429, json: { code: '429', details: 'Too Many Requests' } } : undefined);
  await chTick(x.d);
  let st = await chState_(x.d);
  same([x.amazon.asked.length, st.phase, st.jobs.map((j: J) => [j.b, j.done, j.t])], [2, 'running', [['CPC', 0, 0], ['SP', 10, 0]]]);   // the other brand is next
  same(Object.keys((await x.read()).d.SP.cp).length, 10);                            // what was read is saved
  x.t.clock.t += 10 * MIN;
  await x.ticks();
  st = await chState_(x.d);
  same([st.phase, x.amazon.asked.length, st.jobs.map((j: J) => j.st)], ['done', 7, ['done', 'done']]);
});

test('a long answer that Amazon cuts off every time gets further each time, and nothing is lost or doubled; the other brand has its turn', async () => {
  const x = await setup({ live: true });
  x.amazon.page = 5;
  x.amazon.events.SP = Array.from({ length: 60 }, (_, i) => ev(new Date(Date.parse('2026-11-01T00:00:00Z') + i * 7 * 3600000).toISOString(), 'CAMPAIGN', i % 2 ? C1 : cid('SP', 2), 'BUDGET_AMOUNT', i, i + 1));
  let calls = 0;
  x.amazon.special = () => (++calls > 6 ? { status: 429, json: { code: '429', details: 'Too Many Requests' } } : undefined);
  let n = 0;
  for (; n < 20 && (await chState_(x.d)).phase !== 'done'; n++) { calls = 0; await chTick(x.d); x.t.clock.t += 10 * MIN; }
  const c = await x.read();
  same([n, c.err, c.d.SP.e.length, new Set(c.d.SP.e.map((y: Row) => y[0])).size, c.d.SP.due], [3, {}, 60, 60, {}]);
  assert.equal(x.amazon.asked[7]!.brand, 'CPC', 'after "slow down" the other brand is asked first');
  // the pass is cut off for good half way (six hours are over): the next night goes on, and still nothing is missing
  const y = await setup({ live: true });
  Object.assign(y.amazon, { page: 5, events: { SP: x.amazon.events.SP, CPC: [] }, special: () => (++calls > 6 ? { status: 429, json: {} } : undefined) });
  calls = 0; await chTick(y.d);
  const half = await y.read();
  same([half.d.SP.till, Object.values(half.d.SP.due), half.d.SP.e.length > 20 && half.d.SP.e.length < 40], [undefined, [0, 0], true]);
  y.t.clock.t += 7 * 3600000; calls = 0; await chTick(y.d);
  assert.match((await y.read()).err.SP, /not finished after 6 h/);
  y.amazon.special = () => undefined;
  y.t.clock.set('2026-12-09T15:00:00Z');
  await y.ticks();
  same([(await y.read()).err, (await y.read()).d.SP.e.length, (await y.read()).d.SP.due], [{}, 60, {}]);
});

test('a login that may not read it: told so once, no second request, the other brand goes on; what is held stays', async () => {
  const x = await setup({ live: true, n: 25 });
  x.amazon.events.SP = [ev('2026-12-01T10:00:00Z', 'CAMPAIGN', C1, 'BUDGET_AMOUNT', 1, 2)];
  await x.ticks();
  x.t.clock.set('2026-12-09T15:00:00Z');
  const n = x.amazon.asked.length;
  x.amazon.special = b => (b === 'SP' ? { status: 403, json: { code: '403', details: 'Forbidden' } } : undefined);
  const r = await chTick(x.d), c = await x.read();
  same(x.amazon.asked.slice(n).map(a => a.brand), ['SP', 'CPC', 'CPC', 'CPC']);
  assert.match(c.err.SP, /^REFUSED: Amazon does not let this login read the change history \(Ads API 403 on \/history/);
  same([c.d.SP.stale, c.d.SP.e.length, c.d.SP.till, c.err.CPC, c.d.CPC.till], [true, 1, s(AT), undefined, s('2026-12-09T15:00:00Z')]);
  assert.match(r.failedParts!.join(), /^SP: REFUSED/);
  // the next good night starts where the last whole pass ended, and clears it
  x.amazon.special = () => undefined;
  x.t.clock.set('2026-12-10T15:00:00Z');
  await x.ticks();
  const g = await x.read();
  same([g.err, g.d.SP.stale, x.amazon.asked.filter(a => a.brand === 'SP').at(-1)!.fromDate], [{}, undefined, Date.parse('2026-12-06T14:50:00Z')]);
});

test('a campaign that Amazon cannot answer for is found and left for the next night; every other one is read, and the brand goes on', async () => {
  const x = await setup({ live: true, n: 45 }), no = [cid('SP', 1), cid('SP', 11)];
  x.amazon.events.SP = [1, 2, 11, 12, 45].map(n => ev('2026-12-01T10:00:00Z', 'CAMPAIGN', cid('SP', n), 'BUDGET_AMOUNT', 1, 2));
  x.amazon.special = (b, body) => (b === 'SP' && body.eventTypes.CAMPAIGN.eventTypeIds.some((y: string) => no.includes(y)) ? { status: 400, json: { code: '400', details: 'bad' } } : undefined);
  await x.ticks(20);
  let c = await x.read(), st = await chState_(x.d);
  assert.match(c.err.SP, /^2 campaign\(s\) could not be read, they are asked for again: Ads API 400 on \/history/);
  same([Object.keys(c.d.SP.cp).length, c.d.SP.till, c.d.SP.stale, c.d.SP.due, c.d.SP.e.length, c.err.CPC], [43, s(AT), undefined, { [no[0]!]: 0, [no[1]!]: 0 }, 3, undefined]);
  assert.match(CHANGES_TIMER.summary(st), /SP 43 of 45 campaigns read, 3 changes since 2026-09-10, 2 left for the next pass: Ads API 400/);
  // the next night asks for all of their days, for the others only what is new; then it is whole
  x.amazon.special = () => undefined;
  x.t.clock.set('2026-12-09T15:00:00Z');
  const n = x.amazon.asked.length;
  await x.ticks();
  c = await x.read();
  same(x.amazon.asked.slice(n).filter(a => a.brand === 'SP').map(a => [a.eventTypes.CAMPAIGN.eventTypeIds.length, Math.round((a.toDate - a.fromDate) / 86400000)]), [[10, 3], [10, 3], [10, 3], [10, 3], [3, 3], [2, 89]]);
  same([c.err, c.d.SP.due, c.d.SP.e.length, Object.keys(c.d.SP.cp).length], [{}, {}, 5, 45]);
  // one that was read before goes on from where it stopped
  x.amazon.special = (b, body) => (b === 'SP' && body.eventTypes.CAMPAIGN.eventTypeIds.includes(no[0]) ? { status: 500, json: {} } : undefined);
  x.t.clock.set('2026-12-10T15:00:00Z');
  await x.ticks(20);
  same((await x.read()).d.SP.due, { [no[0]!]: s('2026-12-09T15:00:00Z') });
});

test('campaigns that never can be read hold up nobody, however many nights; one that has also left the list is let go after two weeks', async () => {
  const x = await setup({ live: true, n: 30 }), no = [1, 2, 3].map(n => cid('SP', n)), nights: string[] = [];
  x.amazon.special = (b, body) => (b === 'SP' && body.eventTypes.CAMPAIGN.eventTypeIds.some((y: string) => no.includes(y)) ? { status: 400, json: {} } : undefined);
  for (let i = 0; i < 18; i++) {
    const day = Date.parse(AT) + i * 86400000;
    x.t.clock.t = day;
    x.amazon.events.SP.push(ev(new Date(day - 3600000).toISOString(), 'CAMPAIGN', cid('SP', 30), 'BUDGET_AMOUNT', i, i + 1));
    if (i === 2) { const e = x.ent(30) as J, gone = cid('SP', 4); no.push(gone); delete e.d.SP.cp[gone]; await x.write('adEntities', e); }
    await x.ticks(30);
    const p = (await x.read()).d.SP;
    nights.push([p.till === Math.floor(day / 1000), p.stale, p.e.length === i + 1, Object.keys(p.due).length].join());
  }
  // the first night begins with the three, so it gives up; from the second on they come last. The fourth, read until then, leaves the list and fails
  same(nights.map(y => y.replace('true,,true,', '')).join(' '), 'false,true,false,3 3' + ' 4'.repeat(13) + ' 3 3 3');
});

test('the server stops between saving the changes and saving how far it got: nothing is lost', async () => {
  const x = await setup({ live: true });
  x.amazon.page = 5;
  x.amazon.events.SP = Array.from({ length: 40 }, (_, i) => ev(new Date(Date.parse('2026-11-01T00:00:00Z') + i * 11 * 3600000).toISOString(), 'CAMPAIGN', C1, 'BUDGET_AMOUNT', i, i + 1));
  const props = x.d.props, saves = { n: 0 };
  x.d.props = new Proxy(props, { get: (o, k) => (k === 'setProperty' ? (...a: [string, string]) => { if (++saves.n === 2) throw new Error('stopped'); return props.setProperty(...a); } : Reflect.get(o, k).bind?.(o) ?? Reflect.get(o, k)) });
  await assert.rejects(chTick(x.d), /stopped/);
  same((await x.read()).d.SP.e.length, 40);
  let pages = 0;                                                                     // done again, and now Amazon stops after one page, for good
  x.amazon.special = b => (b === 'SP' && ++pages > 1 ? { status: 500, json: {} } : undefined);
  await x.ticks(20);
  x.amazon.special = () => undefined;
  x.t.clock.set('2026-12-09T15:00:00Z');
  await x.ticks();
  same([(await x.read()).d.SP.e.length, (await x.read()).d.SP.due], [40, {}]);
});

test('Amazon fails for everything, or answers with ids Sellora does not know: the brand is given up for the night, soon', async () => {
  const x = await setup({ live: true, n: 25 });
  x.amazon.special = b => (b === 'SP' ? { status: 500, json: { code: '500', details: 'down' } } : undefined);
  await x.ticks(20);
  const asked = x.amazon.asked.filter(a => a.brand === 'SP').length;
  let c = await x.read(), st = await chState_(x.d);
  same([asked, st.phase, c.d.SP.e, c.d.CPC.till], [12, 'done', [], s(AT)]);
  assert.match(c.err.SP, /^Ads API 500 on \/history/);
  const y = await setup({ live: true, n: 45 });
  y.amazon.special = b => (b === 'SP' ? { status: 200, json: { events: [ev('2026-12-01T10:00:00Z', 'CAMPAIGN', 'A0XYZ', 'BUDGET_AMOUNT', 1, 2)] } } : undefined);
  same(await y.ticks(), 1);
  c = await y.read(); st = await chState_(y.d);
  same(y.amazon.asked.filter(a => a.brand === 'SP').length, 6);
  assert.match(c.err.SP, /ids that are not the ones asked for/);
  assert.match(CHANGES_TIMER.summary(st), /SP 0 of 45 campaigns read, 0 changes since 2026-09-10, 3 left for the next pass: .* · SP GAVE UP: .* · CPC 45 of 45 campaigns read/);
  // one change that names nothing Sellora knows is counted, and stops nothing
  const z = await setup({ live: true });
  z.amazon.special = b => (b === 'SP' ? { status: 200, json: { events: [ev('2026-12-01T10:00:00Z', 'AD', '5', 'STATUS', 'ENABLED', 'PAUSED', { adGroupId: 'A9' })] } } : undefined);
  await z.ticks();
  same([(await z.read()).err, (await z.read()).d.SP.till], [{}, s(AT)]);
  assert.match(CHANGES_TIMER.summary(await chState_(z.d)), /SP 2 of 2 campaigns read, 0 changes since 2026-09-10, 1 without a campaign Sellora knows/);
});

test('no list of campaigns yet: nothing is asked, and it says why', async () => {
  const x = await setup({ live: true });
  await x.write('adEntities', { v: 1, d: { CPC: (x.ent(1) as J).d.CPC } });
  const r = await chTick(x.d);
  same([x.amazon.asked.map(a => a.brand), r.failedParts], [['CPC'], ['SP: no campaign list yet (adEntities)']]);
  same((await x.read()).err, { SP: 'no campaign list yet (adEntities)' });
});

test('from Amazon\'s answer to the page: what Sellora sent is found in it and shows once, the rest gets a row of its own', async () => {
  // the page's own file, as it is (frontend/src/app/ads/amz-changes-calc.js): the shape written here is the shape read there
  const calc = readFileSync(new URL('../../frontend/src/app/ads/amz-changes-calc.js', import.meta.url), 'utf8');
  const { achJoin } = new Function(calc + '; return { achJoin };')() as { achJoin: (o: J) => { items: J[]; n: number } };
  const x = await setup({ live: true }), k = { campaignId: C1, adGroupId: G1 }, at = '2026-12-04T10:00:00Z', ms = Date.parse(at);
  x.amazon.events.SP = [
    ev(at, 'KEYWORD', '9', 'BID_AMOUNT', '0.50', '0.60', { ...k, keyword: 'blue napkins', keywordType: 'KEYWORD_EXACT' }),
    ev(at, 'PRODUCT_TARGETING', '8', 'BID_AMOUNT', '1.00', '0.40', { ...k, productTargetingType: 'PREDEFINED', predefinedTarget: 'CLOSE_MATCH' }),
    ev(at, 'CAMPAIGN', C1, 'PLACEMENT_GROUP', '0', '25', { placementGroupPosition: 'TOP_OF_SEARCH' }),
    ev(at, 'NEGATIVE_KEYWORD', '71', 'STATUS', '', 'CREATED', { ...k, keyword: 'paper', negativeTargetingType: 'NEGATIVE_KEYWORD_EXACT' }),
    ev(at, 'NEGATIVE_KEYWORD', '72', 'STATUS', '', 'CREATED', { ...k, keyword: 'plastic', negativeTargetingType: 'NEGATIVE_KEYWORD_EXACT' }),
    ev(at, 'CAMPAIGN', C1, 'BUDGET_AMOUNT', '20.0', '35.0'),
  ];
  await x.ticks();
  const own = [
    { id: 'a', kind: 'bid', kw: 'blue napkins', mt: 'EXACT', bid: { from: 0.5, to: 0.6 } }, { id: 'b', kind: 'bid', kw: 'close-match', mt: 'TARGETING_EXPRESSION_PREDEFINED', bid: { from: 1, to: 0.4 } },
    { id: 'c', kind: 'plc', plc: { pk: 'tos', from: 0, to: 25 } }, { id: 'd', kind: 'neg', term: 'paper', neg: { type: 'negativeExact', level: 'ag' } },
  ].map(y => ({ brand: 'SP', cid: C1, ag: G1, status: 'done', at: ms - 86400000, exportedAt: ms - 3600000, doneAt: ms + 3600000, trail: [], ...y }));
  const j = achJoin({ own, packs: (await x.read()).d, from: ms - 30 * 86400000, now: Date.parse(AT), trailOf: (y: J) => y.trail });
  same(j.items.map(y => [y.id.slice(0, 1), y.trail.map((z: J) => z.act + ' ' + (z.t - ms)).join(), y.amz ? y.amz.name + ': ' + y.target + ', ' + y.what : '']), [
    ...['a', 'b', 'c', 'd'].map(id => [id, 'in-amazon-history 0', '']),
    ['a', 'made-at-amazon 0', 'Add negative exact: plastic (exact), Negative exact · ad-group level'], ['a', 'made-at-amazon 0', 'Raise budget: SP campaign 1, $20.00 → $35.00 a day'],
  ]);
});

test('by hand before it is switched on: at any hour, side_ copies only; its line says what came, or that Amazon refused', async () => {
  const x = await setup({ at: '2026-12-08T05:00:00Z' });                            // 10:30 in India
  x.amazon.events.SP = [ev('2026-12-04T10:00:00Z', 'CAMPAIGN', C1, 'BUDGET_AMOUNT', '20', '1')];
  const out: string[] = [], run = (l: string[]) => adsByHand(x.t.services, ['changes', '--until-done', '--reset'], { out: y => l.push(y) }, { now: x.t.clock.now, log: x.t.log });
  same(await run(out), 0);
  assert.match(out[0]!, /^changes: SIDE RUN — writes side_ copies only .* Not live: not in MIRROR_SKIP: adChanges\.$/);
  assert.match(out.at(-2)!, /^tick 1: ok · pass of 2026-12-08: done · SP 2 of 2 campaigns read, 1 changes since 2026-09-10 · CPC 2 of 2 campaigns read, 0 changes since 2026-09-10 · ended 2026-12-08 10:30 · wrote side_adChanges$/);
  same(out.at(-1), 'The pass is done.');
  same([await x.read(), (await x.read('side_adChanges')).d.SP.e.length], [null, 1]);
  x.amazon.special = () => ({ status: 401, json: { code: '401', details: 'Not authorized' } });
  const no: string[] = [];
  await run(no);
  assert.match(no.at(-2)!, /^tick 1: ok · pass of 2026-12-08: done · SP 0 of 2 campaigns read, .* · SP GAVE UP: REFUSED: Amazon does not let this login read the change history \(Ads API 401 on \/history/);
});

test('its name in MIRROR_SKIP is the switch, and the PPC steps stay as they are; every call is noted as getHistory, asked by the job', async () => {
  same([[...CHANGES_CACHES], PPC_FROM_AMAZON.includes('adChanges'), ppcMirrorSkipLine(3).includes('adChanges')], [['adChanges'], false, false]);
  same([liveCheck(CHANGES_TIMER.writes, []).live, liveCheck(CHANGES_TIMER.writes, ['adChanges']).live, ADS_TIMERS.includes(CHANGES_TIMER), CH_ASK], [false, true, true, 10]);
  const planned = async (skip: string[]) => {
    const { t } = await setup();
    const sch = new Scheduler({ runner: t.services.runner, tz: 'Asia/Kolkata', timersOn: true, mirrorSkip: skip, logger: { info: () => undefined },
      now: () => new Date(T0), setTimer: () => 1, clearTimer: () => undefined });
    sch.start(moduleJobs(t.services).jobs);
    return sch.planned.has('changes');
  };
  same([await planned([]), await planned(['adBudgets']), await planned(['adChanges'])], [false, false, true]);
  const store = new MemoryAmazonCallsStore(), calls = new AmazonCalls({ store });
  await calls.watch({ api: 'Ads API', brand: 'SP', method: 'post', path: '/history', payload: chBody_([C1], 1, 2) }, async () => ({ getResponseCode: () => 200, getHeaders: () => ({}) }) as never);
  await calls.close();
  same((store as J).rows.map((r: J) => [r.operation, r.report_type]), [['getHistory', null]]);
});
