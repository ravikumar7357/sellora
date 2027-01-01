/* 31 Dec 2026 (Vishesh): POST ads:bids, POST ads:cats — Amazon's suggested bids and categories for an ad group that is being set up (modules/ads/ask-amazon.ts). A stand-in Amazon; nothing is sent anywhere. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ScriptCache } from '../src/core/gas/script-cache.ts';
import { ADS_KNOWN_READS, guardAmazonWrite, isAdsWrite, knownAdsRead } from '../src/core/amazon/writes.ts';
import { adsBids, adsCats, askWhy, bidsOf, catsOf, BID_MIME, BID_PATH, CAT_ANSWER, CAT_MIME, CAT_PATH, type AskDeps } from '../src/modules/ads/ask-amazon.ts';

const ME = { email: 'a@example.com' } as Parameters<typeof adsBids>[2], NOBODY = { why: 'no token sent' } as Parameters<typeof adsBids>[2];
type Call = { brand: string; path: string; method: string; body: Record<string, unknown>; profile: string; mime: string; type?: string };
/** A stand-in Amazon: answer(the question) → what it says. */
function amazon(answer: (body: { targetingExpressions: { type: string; value?: string }[] }) => unknown) {
  const calls: Call[] = [], cache = new ScriptCache();
  const ads = {
    adsProfileId_: async (b: string) => 'profile-' + b,
    adsCall_: async (brand: string, path: string, method: string, body: unknown, profile: unknown, mime: unknown, type?: unknown) => {
      guardAmazonWrite('Ads API', false, method, path);          // (as the real one does before it sends)
      calls.push({ brand, path, method, body: body as Record<string, unknown>, profile: String(profile), mime: String(mime), ...(type ? { type: String(type) } : {}) });
      return answer(body as Parameters<typeof answer>[0]);
    },
  };
  return { calls, deps: { ads: ads as unknown as AskDeps['ads'], cache, now: () => 1000 } };
}
const say = (l: { type: string; value?: string }[], f: (x: { type: string; value?: string }, i: number) => number[] | null, theme = 'CONVERSION_OPPORTUNITIES') => ({ bidRecommendations: [
  { theme: 'SPECIAL_DAYS', bidRecommendationsForTargetingExpressions: l.map(x => ({ targetingExpression: x, bidValues: [{ suggestedBid: 9 }, { suggestedBid: 9 }, { suggestedBid: 9 }] })) },
  { theme, bidRecommendationsForTargetingExpressions: l.flatMap((x, i) => { const v = f(x, i); return v ? [{ targetingExpression: x, bidValues: v.map(suggestedBid => ({ suggestedBid })) }] : []; }) }] });
const Q = { brand: 'SP', asins: ['B0NAPKIN01', 'b0napkin02', 'nonsense', 'B0NAPKIN01'], strat: 'MANUAL' };

test('ads:bids — keywords: one question, the three figures of each, and how many got none', async () => {
  const A = amazon(b => say(b.targetingExpressions, x => (x.value === 'linen napkins' ? null : [0.5, 0.72, 0.96])));
  const r = await adsBids(A.deps, { ...Q, list: [{ k: 'exact', t: 'Cloth Napkins' }, { k: 'phrase', t: 'cloth napkins' }, { k: 'broad', t: 'linen napkins' }, { k: 'exact', t: 'cloth napkins' }, { k: 'odd', t: 'x' }, { k: 'exact', t: '' }] }, ME);
  assert.deepEqual(r, { ok: true, none: 1, at: 1000, bids: [{ k: 'exact', t: 'cloth napkins', lo: 0.5, mid: 0.72, hi: 0.96 }, { k: 'phrase', t: 'cloth napkins', lo: 0.5, mid: 0.72, hi: 0.96 }] });
  assert.deepEqual(A.calls, [{ brand: 'SP', path: BID_PATH, method: 'post', profile: 'profile-SP', mime: BID_MIME, body: { recommendationType: 'BIDS_FOR_NEW_AD_GROUP', asins: ['B0NAPKIN01', 'B0NAPKIN02'], bidding: { strategy: 'MANUAL' },
    targetingExpressions: [{ type: 'KEYWORD_EXACT_MATCH', value: 'cloth napkins' }, { type: 'KEYWORD_PHRASE_MATCH', value: 'cloth napkins' }, { type: 'KEYWORD_BROAD_MATCH', value: 'linen napkins' }] } }]);
});

test('ads:bids — the four automatic groups are a question of their own, and carry no text', async () => {
  const A = amazon(b => say(b.targetingExpressions, (_, i) => [0.3 + i / 10, 0.4 + i / 10, 0.5 + i / 10]));
  const r = await adsBids(A.deps, { ...Q, list: [{ k: 'close' }, { k: 'loose' }, { k: 'subs' }, { k: 'comp' }, { k: 'exact', t: 'a' }] }, ME);
  assert.equal(r.ok && r.bids.length, 5);
  assert.deepEqual(A.calls.map(c => (c.body.targetingExpressions as unknown[]).length), [4, 1]);
  assert.deepEqual((A.calls[0]!.body.targetingExpressions as unknown[])[0], { type: 'CLOSE_MATCH' });
});

test('ads:bids — 100 a question, 500 at most; an answer is kept, so the same is not asked again', async () => {
  const A = amazon(b => say(b.targetingExpressions, x => (x.value === 'w7' ? null : [1, 2, 3]))), list = Array.from({ length: 230 }, (_, i) => ({ k: 'exact', t: 'w' + i }));
  const r = await adsBids(A.deps, { ...Q, list }, ME);
  assert.deepEqual([r.ok && r.bids.length, r.ok && r.none, A.calls.length], [229, 1, 3]);
  await adsBids(A.deps, { ...Q, list: list.slice(0, 20).concat({ k: 'exact', t: 'new' }) }, ME);
  assert.deepEqual([A.calls.length, (A.calls[3]!.body.targetingExpressions as unknown[]).length], [4, 1]);
  const no = await adsBids(A.deps, { ...Q, list: Array.from({ length: 501 }, (_, i) => ({ k: 'exact', t: 'x' + i })) }, ME);
  assert.ok(!no.ok && /500 bids at a time, and these are 501/.test(no.error));
});

test('ads:bids — refused before Amazon is asked: nobody signed in, no brand, no product, nothing to ask', async () => {
  const A = amazon(() => ({})), list = [{ k: 'exact', t: 'a' }], why = async (p: Record<string, unknown>, who = ME) => { const r = await adsBids(A.deps, p, who); return r.ok ? '' : r.error; };
  assert.match(await why({ ...Q, list }, NOBODY), /Sign in again/);
  assert.match(await why({ ...Q, brand: 'ALL', list }), /brand must be SP or CPC/);
  assert.match(await why({ ...Q, asins: ['x'], list }), /Add a product first/);
  assert.match(await why({ ...Q, list: [] }), /nothing to ask/);
  assert.equal(A.calls.length, 0);
});

test('ads:bids — an answer in another form is never guessed at; Amazon\'s refusals in words', async () => {
  const A = amazon(() => ({ suggestions: [], total: 0 })), r = await adsBids(A.deps, { ...Q, list: [{ k: 'exact', t: 'a' }] }, ME);
  assert.ok(!r.ok && /a form Sellora does not know yet \(suggestions, total\)/.test(r.error));
  const B = amazon(() => { throw new Error('Ads API 403 on ' + BID_PATH + ' :: no'); }), b = await adsBids(B.deps, { ...Q, list: [{ k: 'exact', t: 'a' }] }, ME);
  assert.ok(!b.ok && /does not let Sellora's login ask this \(403\)/.test(b.error));
  assert.match(askWhy(new Error('Ads API 429 on /x :: slow')), /slow down/);
  assert.match(askWhy('odd'), /did not answer: odd/);
  assert.equal(askWhy(new Error('Ads API 422 on /x :: {"details":"Invalid Advertiser and ASINs combination"}')), 'Amazon has no answer for these products and words (422): {"details":"Invalid Advertiser and ASINs combination"}');
  assert.equal(bidsOf(null), null);
  assert.deepEqual([...bidsOf({ bidRecommendations: [{ theme: 'X', bidRecommendationsForTargetingExpressions: [{ targetingExpression: { type: 'CLOSE_MATCH' }, bidValues: [{ suggestedBid: 2 }, {}, { suggestedBid: 1 }] }, { bidValues: [] }, null] }] })!], [['CLOSE_MATCH|', [1, 1, 2]]]);
});

test('ads:cats — the categories Amazon suggests: only those that can be targeted, once each; kept, so the same is not asked again', async () => {
  const A = amazon(() => ({ categories: [{ id: '1063302', name: 'Cloth Napkins', path: 'Home & Kitchen > Kitchen & Table Linens > Cloth Napkins', asinCounts: 20000, canBeTargeted: true, parent: '1063298' },
    { id: 1063298, name: 'Kitchen & Table Linens', categoryPath: 'Home & Kitchen > Kitchen & Table Linens' }, { id: '5', name: 'Everything', canBeTargeted: false }, { id: '1063302', name: 'Cloth Napkins' }, { id: 'x1', name: 'Odd' }, { id: '7' }, null] }));
  const want = { ok: true, at: 1000, cats: [{ id: '1063302', t: 'Cloth Napkins', path: 'Home & Kitchen > Kitchen & Table Linens > Cloth Napkins', n: 20000 }, { id: '1063298', t: 'Kitchen & Table Linens', path: 'Home & Kitchen > Kitchen & Table Linens', n: 0 }] };
  assert.deepEqual(await adsCats(A.deps, Q, ME), want);
  assert.deepEqual(await adsCats(A.deps, Q, ME), want);
  assert.deepEqual(A.calls, [{ brand: 'SP', path: CAT_PATH, method: 'post', profile: 'profile-SP', mime: CAT_ANSWER, type: CAT_MIME, body: { asins: ['B0NAPKIN01', 'B0NAPKIN02'], includeAncestor: true } }]);
  const B = amazon(() => ({ code: '500' })), r = await adsCats(B.deps, Q, ME), no = await adsCats(B.deps, Q, NOBODY);
  assert.ok(!r.ok && /a form Sellora does not know yet \(code\)/.test(r.error));
  assert.ok(!no.ok && B.calls.length === 1);
  assert.deepEqual([catsOf(null), catsOf({ categories: [] })], [null, []]);
  assert.deepEqual([knownAdsRead('POST', CAT_PATH), isAdsWrite('POST', CAT_PATH), isAdsWrite('POST', '/sp/targets/categories')], ['getCategoryRecommendationsForASINs', false, true]);
});

test('ads:bids — a POST that only asks: let through while AMAZON_WRITES is off, and nothing beside it is', () => {
  assert.deepEqual([knownAdsRead('POST', BID_PATH), isAdsWrite('POST', BID_PATH)], ['getThemeBasedBidRecommendation', false]);
  for (const [m, p] of [['PUT', BID_PATH], ['POST', '/sp/targets'], ['POST', '/sp/targets/bid'], ['POST', BID_PATH + 'X'], ['DELETE', BID_PATH]] as const) assert.equal(isAdsWrite(m, p), true, m + ' ' + p);
  assert.equal(ADS_KNOWN_READS.filter(r => r.path.test(BID_PATH)).length, 1);
});
