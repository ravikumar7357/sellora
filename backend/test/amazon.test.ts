/* Amazon: the SP-API client (SpApi.gs), the Ads login and call (AdsApi.gs), and the AMAZON_WRITES switch.
 * A fake fetch stands in for Amazon: no test ever reaches Amazon. The fake records every request, so a refused write can
 * be shown to have sent NOTHING (not even the login). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { SpApi, DEFAULT_MARKETPLACE } from '../src/core/amazon/client.ts';
import { AdsApi, ADS_HOSTS } from '../src/core/ads/login.ts';
import { isSpWrite, isAdsWrite, AmazonWritesOffError } from '../src/core/amazon/writes.ts';
import { LWA_URL, SP_HOSTS } from '../src/core/amazon/types.ts';

const SP_CREDS = { SP_CLIENT_ID: 'id-sp', SP_CLIENT_SECRET: 'sec-sp', SP_REFRESH_TOKEN: 'ref-sp' };
const ADS_CREDS = { SP_ADS_CLIENT_ID: 'ads-id', SP_ADS_CLIENT_SECRET: 'ads-sec', SP_ADS_REFRESH_TOKEN: 'ads-ref' };
const cfg = (extra: Record<string, string> = {}) => loadConfig({ LOG_LEVEL: 'silent', ...SP_CREDS, ...ADS_CREDS, ...extra });

interface Sent { url: string; method: string; headers: Record<string, string>; body: string }
/** A fake Amazon: LWA answers a token; every other request takes the next answer from `answers` (default 200 {}). */
function fakeAmazon(answers: { status: number; body: string }[] = [], lwa: { status: number; body: string } = { status: 200, body: '{"access_token":"tok-1"}' }) {
  const sent: Sent[] = [];
  const f = async (url: string, init: RequestInit) => {
    sent.push({ url, method: String(init.method), headers: (init.headers ?? {}) as Record<string, string>, body: String(init.body ?? '') });
    const a = url === LWA_URL ? lwa : answers.shift() ?? { status: 200, body: '{}' };
    return new Response(a.body, { status: a.status });
  };
  const api = (q = '') => sent.filter(s => s.url !== LWA_URL && s.url.includes(q));
  return { f, sent, api, lwaCalls: () => sent.filter(s => s.url === LWA_URL).length };
}
function warnLog() {
  const warns: object[] = [];
  return { warns, warn: (o: object) => { warns.push(o); } };
}

test('SP-API login: refresh token → access token, kept in the script cache; SpApi.gs\'s errors', async () => {
  const a = fakeAmazon();
  const sp = new SpApi({ config: cfg(), fetch: a.f });
  assert.equal(await sp.getToken_('SP'), 'tok-1');
  assert.equal(await sp.getToken_('SP'), 'tok-1');
  assert.equal(a.lwaCalls(), 1, 'the second one comes from the cache (3000 s)');
  assert.equal(a.sent[0]!.method, 'POST');
  assert.equal(a.sent[0]!.body, 'grant_type=refresh_token&refresh_token=ref-sp&client_id=id-sp&client_secret=sec-sp');

  await assert.rejects(sp.getToken_('CPC'), { message: 'CPC credentials missing in Script Properties.' });
  const no = fakeAmazon([], { status: 400, body: '{"error":"invalid_grant"}' });
  await assert.rejects(new SpApi({ config: cfg(), fetch: no.f }).getToken_('SP'), { message: 'LWA token failed: {"error":"invalid_grant"}' });
});

test('SP-API: marketplace and host per brand, as SpApi.gs', () => {
  const sp = new SpApi({ config: cfg({ CPC_REGION: 'eu', CPC_MARKETPLACE_ID: 'A1F83G8C2ARO7P', SP_REGION: 'FE' }) });
  assert.equal(new SpApi({ config: cfg() }).marketplaceId_('SP'), DEFAULT_MARKETPLACE);
  assert.equal(new SpApi({ config: cfg() }).spHost_('SP'), SP_HOSTS.na);
  assert.equal(sp.marketplaceId_('CPC'), 'A1F83G8C2ARO7P');
  assert.equal(sp.spHost_('CPC'), SP_HOSTS.eu);
  assert.equal(sp.spHost_('SP'), SP_HOSTS.fe);
});

test('SP-API sp_: the token header, JSON back, SpApi.gs\'s error text', async () => {
  const a = fakeAmazon([{ status: 200, body: '{"items":[1]}' }, { status: 404, body: 'nope' }]);
  const sp = new SpApi({ config: cfg(), fetch: a.f });
  assert.deepEqual(await sp.sp_('SP', '/catalog/2022-04-01/items/B0X'), { items: [1] });
  const call = a.api()[0]!;
  assert.equal(call.url, SP_HOSTS.na + '/catalog/2022-04-01/items/B0X');
  assert.equal(call.method, 'GET');
  assert.equal(call.headers['x-amz-access-token'], 'tok-1');
  await assert.rejects(sp.sp_('SP', '/x'), { message: 'SP-API 404 on /x :: nope' });
});

test('SP-API spRetry_: busy or 5xx is tried again, 4 tries in all; other errors at once (the rule itself: amazon-try-again.test.ts)', async () => {
  const run = async (answers: { status: number; body: string }[]) => {
    const waits: number[] = [];
    const a = fakeAmazon(answers);
    const sp = new SpApi({ config: cfg(), fetch: a.f, sleep: async ms => { waits.push(ms); }, random: () => 0.5 });
    let out: unknown;
    try { out = await sp.spRetry_('SP', '/r'); } catch (e) { out = (e as Error).message; }
    return { out, waits, calls: a.api().length };
  };
  const t429 = { status: 429, body: 'TooManyRequests' };
  assert.deepEqual(await run([t429, { status: 503, body: 'QuotaExceeded' }, { status: 200, body: '{"ok":1}' }]), { out: { ok: 1 }, waits: [2000, 4000], calls: 3 });
  assert.deepEqual(await run([{ status: 400, body: 'bad' }]), { out: 'SP-API 400 on /r :: bad', waits: [], calls: 1 });
  assert.deepEqual(await run([t429, t429, t429, t429, t429]), { out: 'SP-API 429 on /r :: TooManyRequests', waits: [2000, 4000, 8000], calls: 4 });
});

test('SP-API limgSp_: {code, body}, never throws on a status, 429 asked again, a non-JSON body as {raw}', async () => {
  const waits: number[] = [];
  const a = fakeAmazon([{ status: 429, body: '' }, { status: 400, body: '{"errors":[{"code":"InvalidInput"}]}' }, ...Array.from({ length: 4 }, () => ({ status: 502, body: '<html>bad gateway</html>' }))]);
  const sp = new SpApi({ config: cfg(), fetch: a.f, sleep: async ms => { waits.push(ms); }, random: () => 0.5 });
  assert.deepEqual(await sp.limgSp_('SP', '/listings/2021-08-01/items/S/x'), { code: 400, body: { errors: [{ code: 'InvalidInput' }] } });
  assert.deepEqual(waits, [2000]);
  assert.deepEqual(await sp.limgSp_('SP', '/x'), { code: 502, body: { raw: '<html>bad gateway</html>' } });
});

test('AMAZON_WRITES: which calls change Amazon (deny by default)', () => {
  const writes: [string, string][] = [
    ['PATCH', '/listings/2021-08-01/items/A1/SKU-1?marketplaceIds=ATVPDKIKX0DER'],
    ['PUT', '/listings/2021-08-01/items/A1/SKU-1?marketplaceIds=ATVPDKIKX0DER'],
    ['DELETE', '/listings/2021-08-01/items/A1/SKU-1'],
    ['POST', '/feeds/2021-06-30/documents'],
    ['POST', '/feeds/2021-06-30/feeds'],
    ['POST', '/something/new/nobody/thought/about'],
  ];
  const reads: [string, string][] = [
    ['GET', '/listings/2021-08-01/items/A1/SKU-1'],
    ['get', '/orders/v0/orders?CreatedAfter=x'],
    ['PATCH', '/listings/2021-08-01/items/A1/SKU-1?marketplaceIds=ATVPDKIKX0DER&mode=VALIDATION_PREVIEW'],
    ['PUT', '/listings/2021-08-01/items/A1/SKU-1?mode=VALIDATION_PREVIEW'],
    ['POST', '/reports/2021-06-30/reports'],
    ['POST', '/products/fees/v0/items/B0X/feesEstimate'],
    ['POST', '/products/fees/v0/listings/SKU-1/feesEstimate'],
    ['POST', '/batches/products/pricing/v0/itemOffers'],
    ['POST', '/aplus/2020-11-01/contentAsinValidations?marketplaceId=x'],
  ];
  for (const [m, p] of writes) assert.equal(isSpWrite(m, p), true, `${m} ${p}`);
  for (const [m, p] of reads) assert.equal(isSpWrite(m, p), false, `${m} ${p}`);
  assert.equal(isSpWrite('POST', '/reports/2021-06-30/reportsX'), true);
  // every Ads POST in the code (AdsEntities.gs, SearchTerms.gs, the report requests) only reads
  for (const p of ['/reporting/reports', '/sp/campaigns/list', '/sp/targets/list', '/sp/productAds/list', '/sp/campaignNegativeKeywords/list'])
    assert.equal(isAdsWrite('POST', p), false, p);
  // deny by default: a path the code does not use today (e.g. a versioned /sb/v4/…/list) counts as a write until added
  for (const [m, p] of [['PUT', '/sp/campaigns'], ['POST', '/sp/campaigns'], ['POST', '/sp/keywords/delete'], ['DELETE', '/v2/sp/keywords/1'], ['POST', '/sb/v4/campaigns/list']])
    assert.equal(isAdsWrite(m!, p!), true, `${m} ${p}`);
  assert.equal(isAdsWrite('GET', '/v2/profiles'), false);
});

test('AMAZON_WRITES off (the default): a write is refused, logged, and NOTHING is sent — not even the login', async () => {
  const a = fakeAmazon();
  const log = warnLog();
  const sp = new SpApi({ config: cfg(), fetch: a.f, log });
  const path = '/listings/2021-08-01/items/A1/SKU-1?marketplaceIds=ATVPDKIKX0DER';
  await assert.rejects(sp.sp_('SP', path, 'patch', { patches: [] }), (e: unknown) =>
    e instanceof AmazonWritesOffError
    && e.message === 'Amazon writes are off on this server (AMAZON_WRITES is not 1): SP-API PATCH /listings/2021-08-01/items/A1/SKU-1 was not sent.');
  assert.deepEqual(await sp.limgSp_('SP', path, 'put', {}).catch((e: Error) => e.name), 'AmazonWritesOffError');
  await assert.rejects(sp.spRetry_('SP', '/feeds/2021-06-30/documents', 'post', {}), AmazonWritesOffError);
  assert.equal(a.sent.length, 0);
  assert.equal(log.warns.length, 3);
  assert.deepEqual(log.warns[0], { api: 'SP-API', method: 'PATCH', path: '/listings/2021-08-01/items/A1/SKU-1' });

  await sp.sp_('SP', path + '&mode=VALIDATION_PREVIEW', 'patch', { patches: [] });
  await sp.sp_('SP', '/reports/2021-06-30/reports', 'post', { reportType: 'X' });
  assert.equal(a.api().length, 2, 'Amazon\'s own preview check and a report request are not writes');

  const on = fakeAmazon();
  await new SpApi({ config: cfg({ AMAZON_WRITES: '1' }), fetch: on.f }).sp_('SP', path, 'patch', { patches: [] });
  assert.equal(on.api()[0]!.method, 'PATCH', 'AMAZON_WRITES=1: sent');
  assert.equal(on.api()[0]!.body, '{"patches":[]}');
});

test('Ads login: AdsApi.gs\'s token, host, headers and errors', async () => {
  const a = fakeAmazon([{ status: 200, body: '[{"campaignId":1}]' }, { status: 401, body: 'Unauthorized' }]);
  const ads = new AdsApi({ config: cfg(), fetch: a.f });
  assert.equal(await ads.adsToken_('SP'), 'tok-1');
  assert.equal(a.sent[0]!.body, 'grant_type=refresh_token&refresh_token=ads-ref&client_id=ads-id&client_secret=ads-sec');
  assert.deepEqual(await ads.adsCall_('SP', '/v2/sp/campaigns', 'get', undefined, 123), [{ campaignId: 1 }]);
  const c = a.api()[0]!;
  assert.equal(c.url, ADS_HOSTS.na + '/v2/sp/campaigns');
  assert.equal(c.headers.Authorization, 'Bearer tok-1');
  assert.equal(c.headers['Amazon-Advertising-API-ClientId'], 'ads-id');
  assert.equal(c.headers['Amazon-Advertising-API-Scope'], '123');
  await assert.rejects(ads.adsCall_('SP', '/v2/profiles'), { message: 'Ads API 401 on /v2/profiles :: Unauthorized' });

  await assert.rejects(ads.adsToken_('CPC'), { message: 'Missing Script Properties: CPC_ADS_CLIENT_ID / CPC_ADS_CLIENT_SECRET / CPC_ADS_REFRESH_TOKEN' });
  const no = fakeAmazon([], { status: 400, body: 'bad' });
  await assert.rejects(new AdsApi({ config: cfg(), fetch: no.f }).adsToken_('SP'), { message: 'Ads LWA token failed (400): bad' });

  assert.equal(new AdsApi({ config: cfg({ SP_ADS_REGION: 'eu' }) }).adsHost_('SP'), ADS_HOSTS.eu);
  assert.equal(new AdsApi({ config: cfg({ SP_REGION: 'fe' }) }).adsHost_('SP'), ADS_HOSTS.fe, 'falls back to the SP-API region');
});

test('Ads profile: the setting, else the ONE seller profile of the country; AdsApi.gs\'s exact messages', async () => {
  assert.equal(await new AdsApi({ config: cfg({ SP_ADS_PROFILE_ID: '999' }) }).adsProfileId_('SP'), '999');
  const profiles = (list: unknown) => fakeAmazon([{ status: 200, body: JSON.stringify(list) }]);

  const one = profiles([{ profileId: 1, countryCode: 'CA', accountInfo: { type: 'seller' } }, { profileId: 2, countryCode: 'US', accountInfo: { type: 'seller' } }, { profileId: 3, countryCode: 'US', accountInfo: { type: 'vendor' } }]);
  const ads = new AdsApi({ config: cfg(), fetch: one.f });
  assert.equal(await ads.adsProfileId_('SP'), '2');
  assert.equal(await ads.adsProfileId_('SP'), '2');
  assert.equal(one.api('/v2/profiles').length, 1, 'kept 6 hours');

  const none = profiles([{ profileId: 1, countryCode: 'CA', accountInfo: { type: 'seller' } }]);
  await assert.rejects(new AdsApi({ config: cfg(), fetch: none.f }).adsProfileId_('SP'),
    { message: 'SP: no US seller profile is visible to these credentials (it can see 1 other profile(s) â€” run adsTest).' });
  const empty = profiles([]);
  await assert.rejects(new AdsApi({ config: cfg(), fetch: empty.f }).adsProfileId_('SP'),
    { message: 'SP: no US seller profile is visible to these credentials.' });
  const two = profiles([{ profileId: 5, countryCode: 'US', accountInfo: { type: 'seller', name: 'Ridhi' } }, { profileId: 6, countryCode: 'us', accountInfo: { type: 'Seller' } }]);
  await assert.rejects(new AdsApi({ config: cfg(), fetch: two.f }).adsProfileId_('SP'),
    { message: 'SP: 2 US seller profiles are visible (5 Ridhi, 6 ?). Set SP_ADS_PROFILE_ID so the right account is used.' });
});

test('Ads: a change is refused unless AMAZON_WRITES=1; report requests and lists go through', async () => {
  const a = fakeAmazon();
  const log = warnLog();
  const ads = new AdsApi({ config: cfg(), fetch: a.f, log });
  await assert.rejects(ads.adsCall_('SP', '/sp/campaigns', 'put', { campaigns: [] }, 1), (e: unknown) =>
    e instanceof AmazonWritesOffError && e.message === 'Amazon writes are off on this server (AMAZON_WRITES is not 1): Ads API PUT /sp/campaigns was not sent.');
  assert.equal(a.sent.length, 0);
  assert.equal(log.warns.length, 1);
  await ads.adsCall_('SP', '/reporting/reports', 'post', { name: 'r' }, 1);
  await ads.adsCall_('SP', '/sp/campaigns/list', 'post', {}, 1, 'application/vnd.spCampaign.v3+json');
  assert.equal(a.api().length, 2);
  assert.equal(a.api('/sp/campaigns/list')[0]!.headers['content-type'], 'application/vnd.spCampaign.v3+json');
});
