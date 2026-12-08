/* Batch 6: the Ads reads of AdsApi.gs: ads:profiles, ads:ppcCreate, ads:ppcRange (+ SearchTerms.gs adsAsk_), ads:ppcStatus,
 * ads:ppcFetch, through the real door, against the stand-in Amazon Ads (test/ads-standin.ts). Answers compared as JSON
 * text (names, order, types). Both brands; normal, empty, error, missing parameter, in progress, failed. Also: every Ads
 * call these routes make is on the read-only list (core/amazon/writes.ts) and goes out with AMAZON_WRITES=0. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { ADS_KNOWN_READS, ADS_REPORT_TYPES_READ, AmazonWritesOffError, guardAmazonWrite, isAdsWrite, knownAdsRead } from '../src/core/amazon/writes.ts';
import { ADS_MIME, adsErr, adsServer, same, type AdsReq } from './ads-standin.ts';

/* 8 Dec 2026 10:00 UTC = 8 Dec 02:00 Pacific (a Tuesday). Yesterday (PT) = 7 Dec. */
const NOW = Date.UTC(2026, 11, 8, 10, 0, 0);
const fixClock = () => mock.timers.enable({ apis: ['Date'], now: NOW });
const REPORTS = '/reporting/reports';
const toAds = (c: AdsReq[]) => c.filter(x => x.api === 'ads');

/* ================================ the read-only list ================================ */

/** Each Ads read these routes make, and the nearest call that DOES change something at Amazon (still refused). */
const ADS_KNOWN: Record<string, { read: [string, string]; write: [string, string] }> = {
  listProfiles: { read: ['GET', '/v2/profiles'], write: ['PUT', '/v2/profiles'] },                        // updateProfiles (daily budget)
  createAsyncReport: { read: ['POST', REPORTS], write: ['POST', '/sp/campaigns'] },                       // createSponsoredProductsCampaigns
  getAsyncReport: { read: ['GET', REPORTS + '/a1b2c3d4-0000-1111-2222-333344445555'], write: ['DELETE', REPORTS + '/a1b2c3d4-0000-1111-2222-333344445555'] },
};

test('read-only list: the 3 Ads calls of batch 6 are named; each goes out with AMAZON_WRITES=0; the nearest change is refused', () => {
  assert.deepEqual(ADS_KNOWN_READS.map(r => r.name).slice(0, 3), Object.keys(ADS_KNOWN), 'batch 6 first; later batches add theirs (the whole list: ads-13a-*.test.ts)');
  for (const [name, { read, write }] of Object.entries(ADS_KNOWN)) {
    assert.equal(knownAdsRead(read[0], read[1]), name, name);
    assert.equal(isAdsWrite(read[0], read[1]), false, name);
    assert.doesNotThrow(() => guardAmazonWrite('Ads API', false, read[0], read[1]), name);
    assert.equal(knownAdsRead(write[0], write[1]), null, name + ' write');
    assert.throws(() => guardAmazonWrite('Ads API', false, write[0], write[1]), AmazonWritesOffError, name + ' write');
    assert.doesNotThrow(() => guardAmazonWrite('Ads API', true, write[0], write[1]), name + ' write with AMAZON_WRITES=1');
  }
  assert.equal(knownAdsRead('GET', '/reporting/reports/'), null);
  assert.equal(knownAdsRead('POST', '/reporting/reportsX'), null);
  assert.equal(ADS_REPORT_TYPES_READ[0]!.type, 'spAdvertisedProduct');
});

/* ================================ ads:profiles ================================ */

test('ads:profiles: both brands, each with its own login and host; no profile scope on /v2/profiles; configured profile shown', async () => {
  const s = await adsServer(r => {
    if (r.method === 'GET' && r.path === '/v2/profiles' && r.brand === 'SP') return { json: [
      { profileId: 111, countryCode: 'US', currencyCode: 'USD', accountInfo: { type: 'seller', name: 'Ridhi', marketplaceStringId: 'ATVPDKIKX0DER', id: 'A1SELLER' } },
      { profileId: 9, countryCode: 'CA' },
    ] };
    if (r.method === 'GET' && r.path === '/v2/profiles' && r.brand === 'CPC') return { json: [] };
  }, { env: { CPC_ADS_PROFILE_ID: '', CPC_ADS_REGION: 'eu', AMAZON_WRITES: '0' } });
  same(await s.get('ads=profiles'), { ok: true, brands: {
    SP: { ok: true, host: 'https://advertising-api.amazon.com', configured: '111', profiles: [
      { profileId: '111', country: 'US', currency: 'USD', type: 'seller', name: 'Ridhi', marketplace: 'ATVPDKIKX0DER', sellerId: 'A1SELLER' },
      { profileId: '9', country: 'CA', currency: '', type: '', name: '', marketplace: '', sellerId: '' }] },
    CPC: { ok: true, host: 'https://advertising-api-eu.amazon.com', configured: '', profiles: [] },
  } });
  assert.deepEqual(s.calls.map(c => [c.brand, c.host, c.scope ?? null]), [['SP', 'https://advertising-api.amazon.com', null], ['CPC', 'https://advertising-api-eu.amazon.com', null]]);
  await s.app.close();
});

test('ads:profiles: one brand failing does not sink the other — Amazon error, missing login, an answer that is not a list', async () => {
  const body = { code: 'UNAUTHORIZED', details: 'Not authorized to access this advertiser' };
  const s = await adsServer(r => (r.brand === 'SP' ? { status: 401, json: body } : undefined), { env: { CPC_ADS_CLIENT_ID: '' } });
  same(await s.get('ads=profiles'), { ok: true, brands: {
    SP: { ok: false, error: adsErr(401, '/v2/profiles', body) },
    CPC: { ok: false, error: 'Missing Script Properties: CPC_ADS_CLIENT_ID / CPC_ADS_CLIENT_SECRET / CPC_ADS_REFRESH_TOKEN' },
  } });
  await s.app.close();
  // an empty answer reads as {} (adsCall_), and {}.map is not a function: Apps Script says the same
  const e = await adsServer(r => (r.brand === 'SP' ? { text: '' } : { json: [] }));
  same((await e.get('ads=profiles')).brands.SP, { ok: false, error: 'list.map is not a function' });
  await e.app.close();
});

/* ================================ ads:ppcCreate ================================ */

const ppcBody = (brand: string, start: string, end: string) => ({
  name: 'ppc-' + brand + '-' + start + '-to-' + end, startDate: start, endDate: end,
  configuration: { adProduct: 'SPONSORED_PRODUCTS', groupBy: ['advertiser'], columns: ['advertisedAsin', 'impressions', 'clicks', 'cost', 'purchases30d', 'sales30d'],
    reportTypeId: 'spAdvertisedProduct', timeUnit: 'SUMMARY', format: 'GZIP_JSON' },
});

test('ads:ppcCreate: the last `days` days to yesterday (PT), 30 by default, 1–90; per brand, its own profile; v3 media type; sent with AMAZON_WRITES=0', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const bodies: unknown[] = [];
  const s = await adsServer(r => {
    if (r.method === 'POST' && r.path === REPORTS) { bodies.push(r.body); return { json: { reportId: 'rep-' + r.brand, status: 'PENDING' } }; }
  }, { env: { AMAZON_WRITES: '0' } });
  same(await s.get('ads=ppcCreate&brand=SP'), { ok: true, brand: 'SP', reportId: 'rep-SP', status: 'PENDING', start: '2026-11-08', end: '2026-12-07' });
  same(await s.get('ads=ppcCreate&brand=CPC&days=7'), { ok: true, brand: 'CPC', reportId: 'rep-CPC', status: 'PENDING', start: '2026-12-01', end: '2026-12-07' });
  same(await s.get('ads=ppcCreate&brand=SP&days=500'), { ok: true, brand: 'SP', reportId: 'rep-SP', status: 'PENDING', start: '2026-09-09', end: '2026-12-07' });
  same(await s.get('ads=ppcCreate&brand=SP&days=0'), { ok: true, brand: 'SP', reportId: 'rep-SP', status: 'PENDING', start: '2026-11-08', end: '2026-12-07' });   // 0 → 30
  same(await s.get('ads=ppcCreate&brand=SP&days=-4'), { ok: true, brand: 'SP', reportId: 'rep-SP', status: 'PENDING', start: '2026-12-07', end: '2026-12-07' });  // → 1
  same(bodies[0], ppcBody('SP', '2026-11-08', '2026-12-07'));
  same(bodies[1], ppcBody('CPC', '2026-12-01', '2026-12-07'));
  assert.deepEqual(toAds(s.calls).map(c => [c.brand, c.scope, c.accept, c.type]).slice(0, 2),
    [['SP', '111', ADS_MIME, ADS_MIME], ['CPC', '222', ADS_MIME, ADS_MIME]]);
  await s.app.close();
});

test('ads:ppcCreate: no reportId / status in the answer → ""; Amazon errors (a 425 duplicate is an error HERE, cut to 300); the profile found or refused', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const dup = { code: '425', detail: 'The Request is a duplicate of : 0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0 ' + 'x'.repeat(300) };
  const s = await adsServer(r => {
    if (r.brand === 'SP') return { json: {} };
    if (r.brand === 'CPC') return { status: 425, json: dup };
  });
  same(await s.get('ads=ppcCreate&brand=SP&days=1'), { ok: true, brand: 'SP', reportId: '', status: '', start: '2026-12-07', end: '2026-12-07' });
  same(await s.get('ads=ppcCreate&brand=CPC'), { ok: false, error: adsErr(425, REPORTS, dup).slice(0, 300) });
  await s.app.close();

  // no <brand>_ADS_PROFILE_ID: the ONE US seller profile is found (and asked for once); two → refused, nothing asked
  const found = await adsServer(r => {
    if (r.path === '/v2/profiles') return { json: [{ profileId: 333, countryCode: 'US', accountInfo: { type: 'seller' } }, { profileId: 4, countryCode: 'US', accountInfo: { type: 'vendor' } }] };
    if (r.path === REPORTS) return { json: { reportId: 'R' } };
  }, { env: { SP_ADS_PROFILE_ID: '' } });
  await found.get('ads=ppcCreate&brand=SP');
  await found.get('ads=ppcCreate&brand=SP');
  assert.deepEqual(toAds(found.calls).map(c => [c.method, c.path, c.scope ?? null]),
    [['GET', '/v2/profiles', null], ['POST', REPORTS, '333'], ['POST', REPORTS, '333']]);
  await found.app.close();
  const two = await adsServer(r => (r.path === '/v2/profiles' ? { json: [
    { profileId: 5, countryCode: 'US', accountInfo: { type: 'seller', name: 'Ridhi' } }, { profileId: 6, countryCode: 'US', accountInfo: { type: 'seller' } }] } : undefined),
  { env: { CPC_ADS_PROFILE_ID: '' } });
  same(await two.get('ads=ppcCreate&brand=CPC'), { ok: false, error: 'CPC: 2 US seller profiles are visible (5 Ridhi, 6 ?). Set CPC_ADS_PROFILE_ID so the right account is used.' });
  assert.equal(toAds(two.calls).filter(c => c.path === REPORTS).length, 0);
  await two.app.close();
  const nologin = await adsServer(() => undefined, { env: { SP_ADS_REFRESH_TOKEN: '' } });
  same(await nologin.get('ads=ppcCreate&brand=SP'), { ok: false, error: 'Missing Script Properties: SP_ADS_CLIENT_ID / SP_ADS_CLIENT_SECRET / SP_ADS_REFRESH_TOKEN' });
  assert.equal(nologin.calls.length, 0);
  await nologin.app.close();
});

/* ================================ ads:ppcRange ================================ */

test('ads:ppcRange: DAILY over start..end; the date checks; ≤ 31 days; a 425 duplicate is the answer (its id); other errors', async () => {
  const dupId = '0b1c2d3e-4f50-6172-8394-a5b6c7d8e9f0';
  const bodies: unknown[] = [];
  const s = await adsServer(r => {
    if (r.method !== 'POST' || r.path !== REPORTS) return undefined;
    const b = r.body as { startDate: string };
    bodies.push(r.body);
    if (b.startDate === '2026-10-01') return { status: 425, json: { code: '425', detail: 'The Request is a duplicate of : ' + dupId } };
    if (b.startDate === '2026-13-01') return { status: 400, json: { code: 'BAD_REQUEST', detail: 'bad date' } };
    if (r.brand === 'CPC') return { json: { reportId: 'r-cpc' } };
    return { json: { reportId: 'r-sp', status: 'PENDING' } };
  });
  same(await s.get('ads=ppcRange&brand=SP&start=2026-11-01&end=2026-11-30'),
    { ok: true, brand: 'SP', kind: 'ppc', reportId: 'r-sp', status: 'PENDING', start: '2026-11-01', end: '2026-11-30' });
  same(bodies[0], { name: 'ppcw-SP-2026-11-01-to-2026-11-30', startDate: '2026-11-01', endDate: '2026-11-30', configuration: {
    adProduct: 'SPONSORED_PRODUCTS', groupBy: ['advertiser'], columns: ['date', 'advertisedAsin', 'impressions', 'clicks', 'cost', 'purchases30d', 'sales30d'],
    reportTypeId: 'spAdvertisedProduct', timeUnit: 'DAILY', format: 'GZIP_JSON' } });
  // a full ISO time is cut to the day; exactly 31 days is allowed; CPC has its own profile
  same(await s.get('ads=ppcRange&brand=CPC&start=2026-11-01T08:00:00Z&end=2026-12-01'),
    { ok: true, brand: 'CPC', kind: 'ppc', reportId: 'r-cpc', status: '', start: '2026-11-01', end: '2026-12-01' });
  same(await s.get('ads=ppcRange&brand=SP&start=2026-10-01&end=2026-10-07'),
    { ok: true, brand: 'SP', kind: 'ppc', reportId: dupId, status: 'DUPLICATE', start: '2026-10-01', end: '2026-10-07', dup: true });
  same(await s.get('ads=ppcRange&brand=SP&start=2026-11-01&end=2026-12-02'), { ok: false, error: 'Range is 32 days; the Ads API allows at most 31 per report.' });
  same(await s.get('ads=ppcRange&brand=SP&start=2026-11-02&end=2026-11-01'), { ok: false, error: 'end is before start.' });
  same(await s.get('ads=ppcRange&brand=SP&start=2026-11-01'), { ok: false, error: 'start and end must be yyyy-MM-dd.' });
  same(await s.get('ads=ppcRange&brand=SP&start=1/11/2026&end=2026-11-02'), { ok: false, error: 'start and end must be yyyy-MM-dd.' });
  // a date that is not a real day passes the format check, its day count is NaN, and Amazon is asked anyway (kept)
  same(await s.get('ads=ppcRange&brand=SP&start=2026-13-01&end=2026-13-02'),
    { ok: false, error: adsErr(400, REPORTS, { code: 'BAD_REQUEST', detail: 'bad date' }) });
  assert.deepEqual(toAds(s.calls).map(c => [c.brand, c.scope]), [['SP', '111'], ['CPC', '222'], ['SP', '111'], ['SP', '111']]);
  await s.app.close();
});

/* ================================ ads:ppcStatus ================================ */

test('ads:ppcStatus: missing id, pending, completed, failed (Amazon\'s reason); the id is encoded; Amazon errors', async () => {
  const s = await adsServer(r => {
    if (r.method !== 'GET') return undefined;
    if (r.path === REPORTS + '/P1') return { json: { reportId: 'P1', status: 'PENDING' } };
    if (r.path === REPORTS + '/C1') return { json: { status: 'COMPLETED', url: 'https://offline-report-storage.example/c1.gz', urlExpiresAt: 'x' } };
    if (r.path === REPORTS + '/F1') return { json: { status: 'FAILED', failureReason: 'Report generation failed' } };
    if (r.path === REPORTS + '/a%2Fb%20c') return { json: { status: 'PROCESSING' } };
    if (r.path === REPORTS + '/GONE') return { status: 404, json: { code: 'NOT_FOUND', detail: 'no such report' } };
  });
  same(await s.get('ads=ppcStatus&brand=SP'), { ok: false, error: 'No reportId given.' });
  same(await s.get('ads=ppcStatus&brand=CPC&id='), { ok: false, error: 'No reportId given.' });
  assert.equal(s.calls.length, 0);
  same(await s.get('ads=ppcStatus&brand=SP&id=P1'), { ok: true, status: 'PENDING', ready: false, url: '', error: '' });
  same(await s.get('ads=ppcStatus&brand=CPC&id=C1'), { ok: true, status: 'COMPLETED', ready: true, url: 'https://offline-report-storage.example/c1.gz', error: '' });
  same(await s.get('ads=ppcStatus&brand=SP&id=F1'), { ok: true, status: 'FAILED', ready: false, url: '', error: 'Report generation failed' });
  same(await s.get('ads=ppcStatus&brand=SP&id=a%2Fb%20c'), { ok: true, status: 'PROCESSING', ready: false, url: '', error: '' });
  same(await s.get('ads=ppcStatus&brand=SP&id=GONE'), { ok: false, error: adsErr(404, REPORTS + '/GONE', { code: 'NOT_FOUND', detail: 'no such report' }) });
  assert.deepEqual(toAds(s.calls).map(c => [c.brand, c.scope, c.accept]).slice(0, 2), [['SP', '111', ADS_MIME], ['CPC', '222', ADS_MIME]]);
  await s.app.close();
});

/* ================================ ads:ppcFetch ================================ */

const SUMMARY = [
  { advertisedAsin: 'b0ppc00001 ', impressions: 1000, clicks: 20, cost: 12.3, purchases30d: 2, sales30d: 59.981 },
  { advertisedAsin: 'B0PPC00001', impressions: 10, clicks: 1, cost: 0.5, purchases30d: 0, sales30d: 0 },
  { advertisedAsin: 'B0PPC00002', impressions: '7', clicks: null, cost: 'x', purchases30d: 1, sales30d: 20 },
  { advertisedAsin: '', impressions: 99, clicks: 9, cost: 9, purchases30d: 9, sales30d: 9 },
];
/* Days around the Sunday 29 Nov 2026 and 6 Dec 2026; 45 days back from 8 Dec (PT) = 24 Oct. */
const DAILY = [
  { date: '2026-11-28', advertisedAsin: 'B0PPC00001', impressions: 100, clicks: 2, cost: 1.111, purchases30d: 1, sales30d: 10.004 },   // Saturday → week of 22 Nov
  { date: '2026-11-29', advertisedAsin: 'B0PPC00001', impressions: 200, clicks: 4, cost: 2.222, purchases30d: 0, sales30d: 0 },        // Sunday → week of 29 Nov
  { date: '2026-12-05', advertisedAsin: 'B0PPC00001', impressions: 50, clicks: 1, cost: 0.338, purchases30d: 1, sales30d: 15.5 },      // Saturday → week of 29 Nov
  { date: '2026-12-06', advertisedAsin: 'B0PPC00002', impressions: 10, clicks: 0, cost: 0, purchases30d: 0, sales30d: 0 },             // Sunday → week of 6 Dec
  { date: '2026-10-20', advertisedAsin: 'B0PPC00002', impressions: 5, clicks: 1, cost: 0.5, purchases30d: 0, sales30d: 0 },            // before the 45-day window
  { date: 'not a date', advertisedAsin: 'B0PPC00003', impressions: 1, clicks: 1, cost: 1, purchases30d: 1, sales30d: 1 },              // a bad date: skipped per ASIN
];

function fetchServer(files: Record<string, { status?: number; bytes?: Buffer; text?: string }>) {
  return adsServer(r => {
    if (r.method !== 'GET' || !r.path.startsWith(REPORTS + '/')) return undefined;
    const id = decodeURIComponent(r.path.slice(REPORTS.length + 1));
    if (id === 'PEND') return { json: { status: 'PENDING' } };
    if (id === 'FAIL') return { json: { status: 'FAILED', failureReason: 'Internal error' } };
    if (id === 'NOURL') return { json: { status: 'COMPLETED' } };
    return { json: { status: 'COMPLETED', url: 'https://offline-report-storage.example/' + id } };
  }, { files: Object.fromEntries(Object.entries(files).map(([k, v]) => ['https://offline-report-storage.example/' + k, v])) });
}

test('ads:ppcFetch: not ready (pending, failed with the reason, completed without a url), missing id, the download failing', async () => {
  const s = await fetchServer({ DL403: { status: 403, text: '<Error>AccessDenied</Error>' } });
  same(await s.get('ads=ppcFetch&brand=SP'), { ok: false, error: 'No reportId given.' });
  same(await s.get('ads=ppcFetch&brand=SP&id=PEND'), { ok: false, error: 'Report is not ready yet (PENDING).' });
  same(await s.get('ads=ppcFetch&brand=CPC&id=FAIL'), { ok: false, error: 'Report is not ready yet (FAILED). Internal error' });
  same(await s.get('ads=ppcFetch&brand=SP&id=NOURL'), { ok: false, error: 'Report is not ready yet (COMPLETED).' });
  same(await s.get('ads=ppcFetch&brand=SP&id=DL403'), { ok: false, error: 'Report download failed (403).' });
  // the download link is Amazon's storage: fetched plain, with none of our headers
  assert.deepEqual(s.fetched, ['https://offline-report-storage.example/DL403']);
  await s.app.close();
});

test('ads:ppcFetch: a SUMMARY report → flat totals per ASIN (upper-cased, trimmed; spend and sales rounded); gzip or plain; empty', async () => {
  const s = await fetchServer({
    SUM: { bytes: gzipSync(JSON.stringify(SUMMARY)) },
    PLAIN: { text: JSON.stringify(SUMMARY) },
    EMPTY: { bytes: gzipSync('[]') },
    NOTHING: { text: '' },
    OBJ: { text: '{}' },
  });
  const asins = { B0PPC00001: [1010, 21, 12.8, 2, 59.98], B0PPC00002: [7, 0, 0, 1, 20] };
  same(await s.get('ads=ppcFetch&brand=SP&id=SUM'), { ok: true, n: 2, weekly: false, asins });
  same(await s.get('ads=ppcFetch&brand=CPC&id=PLAIN'), { ok: true, n: 2, weekly: false, asins });
  same(await s.get('ads=ppcFetch&brand=SP&id=SUM&gran=day'), { ok: true, n: 2, weekly: false, asins });   // 'day' needs a DAILY report
  for (const id of ['EMPTY', 'NOTHING', 'OBJ']) same(await s.get('ads=ppcFetch&brand=SP&id=' + id), { ok: true, n: 0, weekly: false, asins: {} });
  await s.app.close();
});

test('ads:ppcFetch: a DAILY report → per ASIN per week (Sunday→Saturday); gran=day → whole account per date; gran=both → both + per ASIN per day (45 days)', async t => {
  fixClock(); t.after(() => mock.timers.reset());
  const s = await fetchServer({ DAY: { bytes: gzipSync(JSON.stringify(DAILY)) } });
  const weeks = {
    B0PPC00001: { '2026-11-22': [100, 2, 1.11, 1, 10], '2026-11-29': [250, 5, 2.56, 1, 15.5] },
    B0PPC00002: { '2026-12-06': [10, 0, 0, 0, 0], '2026-10-18': [5, 1, 0.5, 0, 0] },
  };
  same(await s.get('ads=ppcFetch&brand=SP&id=DAY'), { ok: true, n: 2, weekly: true, asins: weeks });
  const dates = { '2026-11-28': [100, 2, 1.11, 1, 10], '2026-11-29': [200, 4, 2.22, 0, 0], '2026-12-05': [50, 1, 0.34, 1, 15.5],
    '2026-12-06': [10, 0, 0, 0, 0], '2026-10-20': [5, 1, 0.5, 0, 0], 'not a date': [1, 1, 1, 1, 1] };
  same(await s.get('ads=ppcFetch&brand=CPC&id=DAY&gran=DAY'), { ok: true, n: 6, gran: 'day', dates });
  same(await s.get('ads=ppcFetch&brand=SP&id=DAY&gran=both'), { ok: true, n: 2, weekly: true, asins: weeks, gran: 'both', dates,
    asinDays: {
      B0PPC00001: { '2026-11-28': [100, 2, 1.11, 1, 10], '2026-11-29': [200, 4, 2.22, 0, 0], '2026-12-05': [50, 1, 0.34, 1, 15.5] },
      B0PPC00002: { '2026-12-06': [10, 0, 0, 0, 0] },
    } });
  await s.app.close();
});

test('ads:ppcFetch: a download that is not JSON → {ok:false} with the JavaScript engine\'s own wording (Node\'s, not Apps Script\'s)', async () => {
  const s = await fetchServer({ BAD: { text: '<html>oops</html>' } });
  const r = await s.get('ads=ppcFetch&brand=SP&id=BAD');
  assert.equal(r.ok, false);
  assert.match(r.error, /JSON/);
  await s.app.close();
});
