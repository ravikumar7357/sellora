/* Batch 10 — THE SAFETY of the listing writes, on the new backend only (the old code side by side is listing-10-sandbox).
 *
 *   1. AMAZON_WRITES = 0 (the PCs and the test server): EACH call that changes Amazon is refused, with the clear error and a
 *      warning in the log, AFTER Amazon's check ran — the listing PATCH (limg, lfix, lfeed), the listing PUT (lcreate,
 *      lfeed), createFeedDocument, the feed upload, createFeed. Nothing is written to the change log.
 *   2. Amazon's check (PATCH / PUT with mode=VALIDATION_PREVIEW) passes with the switch off — only that exact mode; the SAME
 *      call without it, or with any other spelling, is refused.
 *   3. AMAZON_WRITES = 1 (stand-in Amazon only): the real send goes.
 *   4. The door: wrong WRITE_KEY, no signed-in person with REQUIRE_SIGNIN=1, AUTH_PROVIDER=none; lfeed:send needs a person.
 *   5. No database / no picture storage, the log failing after a send, limg:upload (ours: allowed), the 16 MB body limit.
 *   6. Parity: HELD, no examples. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AmazonWritesOffError, guardAmazonUpload, guardAmazonWrite, isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { listingDeps } from '../src/modules/listing/plumbing.ts';
import { lfeedUpload_ } from '../src/modules/listing/writes.ts';
import { SAVING_OFF } from '../src/core/auth/who-is.ts';
import { MP, PAT, UPLOAD_URL, newSide, type J, type World } from './listing-10-standin.ts';

const SCHEMA = { properties: { item_name: { items: { properties: { value: { type: 'string' }, marketplace_id: { type: 'string' } } } } } };
const WORLD: World = { have: { SP: ['OLD-SP-1'], CPC: [] }, schema: { TABLECLOTH: SCHEMA } };
const NAME = { item_name: [{ value: 'Linen tablecloth' }] };
const row = (sku: string, op: string) => ({ sku, op, attributes: NAME });
const rows21 = Array.from({ length: 21 }, (_, i) => row('F-' + i, i % 2 ? 'patch' : 'put'));

/** The five routes, one body each (brand, SKU), asking for the REAL send. */
const SENDS: { name: string; body: Record<string, unknown>; method: string; path: string }[] = [
  { name: 'limg:patch (SP)', body: { limg: 'patch', brand: 'SP', sku: 'SKU-1', productType: 'PILLOW', set: { PT01: 'https://img.example/a.jpg' } },
    method: 'PATCH', path: '/listings/2021-08-01/items/SELLERSP/SKU-1' },
  { name: 'lfix:patch (CPC)', body: { lfix: 'patch', brand: 'CPC', sku: 'SKU-2', productType: 'PILLOW', patches: [{ op: 'replace', path: '/attributes/color', value: [{ value: 'red' }] }] },
    method: 'PATCH', path: '/listings/2021-08-01/items/SELLERCPC/SKU-2' },
  { name: 'lcreate:put (SP)', body: { lcreate: 'put', brand: 'SP', sku: 'NEW-1', productType: 'TABLECLOTH', attributes: NAME },
    method: 'PUT', path: '/listings/2021-08-01/items/SELLERSP/NEW-1' },
  { name: 'lfeed:send, a patch row (CPC)', body: { lfeed: 'send', brand: 'CPC', productType: 'TABLECLOTH', rows: [row('P-1', 'patch')] },
    method: 'PATCH', path: '/listings/2021-08-01/items/SELLERCPC/P-1' },
  { name: 'lfeed:send, a put row (SP)', body: { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows: [row('N-1', 'put')] },
    method: 'PUT', path: '/listings/2021-08-01/items/SELLERSP/N-1' },
  { name: 'lfeed:send, 21 rows → createFeedDocument (SP)', body: { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows: rows21 },
    method: 'POST', path: '/feeds/2021-06-30/documents' },
];
const offText = (api: string, method: string, path: string) => `Amazon writes are off on this server (AMAZON_WRITES is not 1): ${api} ${method} ${path} was not sent.`;
const isCheck = (c: { method: string; path: string }) => c.method === 'GET' || /[?&]mode=VALIDATION_PREVIEW(&|$)/.test(c.path);
const REFUSED = 'Amazon write refused: AMAZON_WRITES is not 1';

/* ================================ 1. AMAZON_WRITES = 0: every write refused, after the check ================================ */

for (const c of SENDS) {
  test(`AMAZON_WRITES=0: ${c.name} — Amazon's check runs, the real ${c.method} is refused with the clear error and a log line; nothing logged as sent`, async () => {
    const s = await newSide(WORLD);                      // AMAZON_WRITES is not set: '0'
    const answer = await s.post({ ...c.body, apply: true, by: 'pat' });
    assert.deepEqual(answer, { ok: false, error: offText('SP-API', c.method, c.path) });
    assert.ok(s.calls.length >= 1 && s.calls.every(isCheck), 'only reads and Amazon\'s check were sent: ' + s.calls.map(x => x.method + ' ' + x.path).join(' | '));
    assert.ok(s.calls.some(x => x.path.includes('mode=VALIDATION_PREVIEW')), 'Amazon\'s check came first');
    const warned = s.logs.filter(l => l.level === 'warn');
    assert.deepEqual(warned.map(l => [l.msg, l.o]), [[REFUSED, { api: 'SP-API', method: c.method, path: c.path }]]);
    assert.equal(s.changes.entries.length, 0, 'no LIMG_LOG / LFIX_LOG / feed row: nothing was sent');
    assert.deepEqual(s.uploads, []);
    await s.app.close();
  });
}

test('AMAZON_WRITES=0: createFeed, createFeedDocument and a listing DELETE are refused in the SP-API client (before the login: nothing sent)', async () => {
  const s = await newSide(WORLD);
  for (const [method, path] of [['post', '/feeds/2021-06-30/feeds'], ['post', '/feeds/2021-06-30/documents'], ['delete', '/listings/2021-08-01/items/SELLERSP/SKU-1?marketplaceIds=' + MP]]) {
    await assert.rejects(s.services.sp.limgSp_('SP', path!, method, { feedType: 'JSON_LISTINGS_FEED', marketplaceIds: [MP], inputFeedDocumentId: 'd' }),
      (e: unknown) => e instanceof AmazonWritesOffError && e.message === offText('SP-API', method!.toUpperCase(), path!.split('?')[0]!));
  }
  assert.equal(s.calls.length, 0);
  assert.equal(s.logs.filter(l => l.msg === REFUSED).length, 3);
  await s.app.close();
});

test('AMAZON_WRITES=0: the feed upload (not SP-API) is refused before anything is sent; the address\'s signature is never shown or logged', async () => {
  const s = await newSide(WORLD);
  const warned: { o: object; msg: string }[] = [];
  const d = listingDeps(s.services, { info: () => undefined, warn: (o, msg) => { warned.push({ o, msg }); } });
  await assert.rejects(lfeedUpload_(d, UPLOAD_URL, '{"header":{}}'), (e: unknown) =>
    e instanceof AmazonWritesOffError && e.message === offText('Feed upload', 'PUT', 'https://tortuga-test.s3.amazonaws.com/feed-doc-1'));
  assert.deepEqual(warned, [{ o: { api: 'Feed upload', method: 'PUT', path: 'https://tortuga-test.s3.amazonaws.com/feed-doc-1' }, msg: REFUSED }]);
  assert.ok(!JSON.stringify(warned).includes('SECRET'));
  assert.deepEqual(s.uploads, []);
  // the guard on its own: off → refused; on → nothing to say
  assert.throws(() => guardAmazonUpload(false, UPLOAD_URL), AmazonWritesOffError);
  assert.doesNotThrow(() => guardAmazonUpload(true, UPLOAD_URL));
  await s.app.close();
  // AMAZON_WRITES=1 (the stand-in only): the upload goes, as UrlFetchApp sent it
  const on = await newSide(WORLD, { env: { AMAZON_WRITES: '1' } });
  const r = await lfeedUpload_(listingDeps(on.services), UPLOAD_URL, '{"header":{}}');
  assert.equal(r.getResponseCode(), 200);
  assert.deepEqual(on.uploads, [{ method: 'PUT', url: UPLOAD_URL, contentType: 'application/json; charset=UTF-8', body: '{"header":{}}' }]);
  await on.app.close();
});

/* ================================ 2. Amazon's check passes; only the exact mode ================================ */

test('AMAZON_WRITES=0: Amazon\'s check alone (apply false) works on every route, both brands — no refusal, no warning', async () => {
  for (const c of SENDS) {
    const s = await newSide(WORLD);
    const answer = await s.post({ ...c.body });
    assert.equal(answer.previewOnly, true, c.name + ': ' + JSON.stringify(answer).slice(0, 200));
    assert.equal(answer.ok, true, c.name);
    assert.ok(s.calls.every(isCheck), c.name);
    assert.equal(s.logs.filter(l => l.level === 'warn').length, 0, c.name);
    await s.app.close();
  }
});

test('the read-only list takes Amazon\'s check by its EXACT mode only: the same call without it, or spelled any other way, is a write', () => {
  const item = `/listings/2021-08-01/items/SELLERSP/SKU%2F1?marketplaceIds=${MP}&includedData=issues`;
  const reads: [string, string, string][] = [
    ['PATCH', item + '&mode=VALIDATION_PREVIEW', 'patchListingsItem (mode=VALIDATION_PREVIEW)'],
    ['patch', `/listings/2021-08-01/items/S/K?mode=VALIDATION_PREVIEW&marketplaceIds=${MP}`, 'patchListingsItem (mode=VALIDATION_PREVIEW)'],
    ['PUT', item + '&mode=VALIDATION_PREVIEW', 'putListingsItem (mode=VALIDATION_PREVIEW)'],
    ['GET', `/listings/2021-08-01/items/SELLERCPC/NEW-1?marketplaceIds=${MP}&includedData=summaries`, 'getListingsItem'],
  ];
  for (const [m, p, name] of reads) {
    assert.equal(knownRead(m, p), name, p);
    assert.equal(isSpWrite(m, p), false, p);
    assert.doesNotThrow(() => guardAmazonWrite('SP-API', false, m, p));
  }
  const writes: [string, string][] = [
    ['PATCH', item],                                                              // the real send
    ['PUT', item],
    ['PATCH', item + '&mode=validation_preview'],                                 // spelled differently
    ['PATCH', item + '&mode=VALIDATION%5FPREVIEW'],                               // encoded
    ['PATCH', item + '&mode=VALIDATION_PREVIEW&mode=VALIDATION_PREVIEW'],         // two modes
    ['PATCH', item + '&mode=VALIDATION_PREVIEW&%6Dode=X'],                        // a second, encoded name
    ['PATCH', item + '&mode=VALIDATION_PREVIEWX'],
    ['PATCH', item + '&mode=VALIDATION_PREVIEW%20'],
    ['PATCH', item + '&xmode=VALIDATION_PREVIEW'],
    ['PATCH', item + '&mode'],
    ['PATCH', item + '#&mode=VALIDATION_PREVIEW'],                                // after # never reaches Amazon
    ['PATCH', item + '&mode=VALIDATION_PREVIEW#x'],
    ['PATCH', item + '&%E0%A4%A=1&mode=VALIDATION_PREVIEW'],                      // a name that cannot be decoded
    ['PATCH', `/listings/2021-08-01/items/SELLERSP?marketplaceIds=${MP}&mode=VALIDATION_PREVIEW`],         // not one listing
    ['PATCH', `/listings/2021-08-01/items/SELLERSP/SKU/x?marketplaceIds=${MP}&mode=VALIDATION_PREVIEW`],
    ['PATCH', `/listings/2020-09-01/items/SELLERSP/SKU?marketplaceIds=${MP}&mode=VALIDATION_PREVIEW`],     // another version
    ['DELETE', item + '&mode=VALIDATION_PREVIEW'],
    ['POST', item + '&mode=VALIDATION_PREVIEW'],
    ['PATCH', `/listings/2021-08-01/items/SELLERSP/SKU-1/mode=VALIDATION_PREVIEW`],
  ];
  for (const [m, p] of writes) {
    assert.equal(knownRead(m, p), null, m + ' ' + p);
    assert.equal(isSpWrite(m, p), true, m + ' ' + p);
    assert.throws(() => guardAmazonWrite('SP-API', false, m, p), AmazonWritesOffError, m + ' ' + p);
    assert.doesNotThrow(() => guardAmazonWrite('SP-API', true, m, p), 'AMAZON_WRITES=1 lets it through');
  }
});

/* ================================ 3. AMAZON_WRITES = 1, the stand-in only ================================ */

test('AMAZON_WRITES=1 (stand-in Amazon): each real send goes after the check, and is logged', async () => {
  for (const c of SENDS) {
    const s = await newSide(WORLD, { env: { AMAZON_WRITES: '1' } });
    const answer = await s.post({ ...c.body, apply: true });
    assert.equal(answer.ok, true, c.name + ': ' + JSON.stringify(answer).slice(0, 300));
    assert.equal(answer.sent ?? answer.status === 'ACCEPTED', true, c.name);
    const real = s.calls.filter(x => !isCheck(x));
    assert.ok(real.length >= 1 && real.every(x => x.path.split('?')[0] === c.path || c.method === 'POST'), c.name);
    assert.ok(s.calls.findIndex(x => x.path.includes('mode=VALIDATION_PREVIEW')) < s.calls.findIndex(x => !isCheck(x)), c.name + ': the check first');
    assert.ok(s.changes.entries.length >= 1, c.name + ': logged');
    if (c.method === 'POST') {
      assert.deepEqual(real.map(x => x.method + ' ' + x.path), ['POST /feeds/2021-06-30/documents', 'POST /feeds/2021-06-30/feeds']);
      assert.equal(s.uploads.length, 1);
    }
    await s.app.close();
  }
});

/* ================================ 4. the door ================================ */

test('the door: a wrong WRITE_KEY (or the read key) is refused before anything; AUTH_PROVIDER=none refuses every save', async () => {
  const s = await newSide(WORLD, { env: { AMAZON_WRITES: '1' } });
  for (const c of SENDS) {
    assert.deepEqual(await s.post({ ...c.body, apply: true, key: 'wrong' }), { ok: false, error: 'Unauthorized.' });
    assert.deepEqual(await s.post({ ...c.body, apply: true, key: 'k' }), { ok: false, error: 'Unauthorized.' }, 'the read key does not open a POST');
  }
  assert.deepEqual(await s.post({ limg: 'upload', name: 'a.png', mime: 'image/png', b64: 'AAAA', key: 'wrong' }), { ok: false, error: 'Unauthorized.' });
  assert.equal(s.calls.length, 0);
  assert.equal(s.files.files.size, 0);
  await s.app.close();
  const off = await newSide(WORLD, { env: { AMAZON_WRITES: '1', AUTH_PROVIDER: 'none' } });
  for (const c of SENDS) assert.deepEqual(await off.post({ ...c.body, apply: true }), { ok: false, error: SAVING_OFF });
  assert.equal(off.calls.length, 0);
  await off.app.close();
});

test('the door: REQUIRE_SIGNIN=1 refuses a save with no confirmed person (nothing asked of Amazon); without it, only lfeed:send needs one', async () => {
  const s = await newSide(WORLD, { env: { AMAZON_WRITES: '1', REQUIRE_SIGNIN: '1' } });
  for (const c of [...SENDS.map(x => x.body), { limg: 'upload', name: 'a.png', mime: 'image/png', b64: 'AAAA' }]) {
    assert.deepEqual(await s.post({ ...c, apply: true, idToken: 'bad' }),
      { ok: false, error: 'Sign in again before saving — the backend could not confirm who you are (token not accepted (400)).' });
    assert.deepEqual(await s.post({ ...c, apply: true, idToken: '' }),
      { ok: false, error: 'Sign in again before saving — the backend could not confirm who you are (no token sent).' });
  }
  assert.equal(s.calls.length, 0);
  await s.app.close();
  // REQUIRE_SIGNIN off: as Code.gs, the key alone opens limg / lfix / lcreate / upload (the browser's `by` is logged) …
  const o = await newSide(WORLD, { env: { AMAZON_WRITES: '1' } });
  const r = await o.post({ ...SENDS[0]!.body, apply: true, by: 'typed-by-the-page', idToken: '' });
  assert.equal(r.ok, true);
  assert.equal((o.logRows('LIMG_LOG')[0] as J).by, 'typed-by-the-page');
  // … but lfeed:send only runs for a person the backend confirmed, and logs THAT person
  const before = o.calls.length;
  assert.deepEqual(await o.post({ ...SENDS[3]!.body, apply: true, idToken: '' }), { ok: false, error: 'Sign in again — the backend could not confirm who you are (no token sent).' });
  assert.equal(o.calls.length, before, 'nothing checked or sent');
  assert.equal((await o.post({ ...SENDS[3]!.body, apply: true, by: 'someone-else' })).ok, true);
  assert.equal((o.logRows('LFIX_LOG')[0] as J).by, PAT.email);
  await o.app.close();
});

test('missing parameters: each route refuses before asking Amazon anything (both brands)', async () => {
  const s = await newSide(WORLD, { env: { AMAZON_WRITES: '1' } });
  for (const brand of ['SP', 'CPC']) {
    assert.deepEqual(await s.post({ limg: 'patch', brand, apply: true }), { ok: false, error: 'SKU and product type are both needed.' });
    assert.deepEqual(await s.post({ lfix: 'patch', brand, sku: 'S', apply: true }), { ok: false, error: 'SKU and product type are both needed.' });
    assert.deepEqual(await s.post({ lcreate: 'put', brand, productType: 'X1', apply: true }), { ok: false, error: 'Give a new SKU (letters, numbers, . _ - /, at most 40).' });
    assert.deepEqual(await s.post({ lfeed: 'send', brand, apply: true }), { ok: false, error: 'Give the product type.' });
    assert.deepEqual(await s.post({ limg: 'upload', brand }), { ok: false, error: 'Amazon takes JPEG, PNG, TIFF or GIF.' });
  }
  assert.equal(s.calls.length, 0);
  await s.app.close();
});

/* ================================ 5. no database, the log failing, uploads, the body limit ================================ */

test('no database: a real send is refused BEFORE anything reaches Amazon (a change Amazon took is always logged); Amazon\'s check alone still works', async () => {
  const s = await newSide(WORLD, { env: { AMAZON_WRITES: '1' }, noDb: true });
  for (const c of SENDS) {
    const r = await s.post({ ...c.body, apply: true });
    assert.equal(r.ok, false);
    assert.match(r.error, /^The listing change log is not set up on this backend \(not set: SUPABASE_URL, SUPABASE_SERVICE_KEY\)\.$/, c.name);
  }
  assert.equal(s.calls.length, 0, 'not even the check');
  for (const c of SENDS) assert.equal((await s.post({ ...c.body })).previewOnly, true, c.name);
  assert.ok(s.calls.every(isCheck));
  await s.app.close();
});

test('odd, kept: the log failing AFTER Amazon took the change answers the error (as Apps Script\'s setProperty failing would); the feed sheet failing does not', async () => {
  const s = await newSide(WORLD, { env: { AMAZON_WRITES: '1' } });
  s.changes.append = async () => { throw new Error('listing_changes write: the database is down'); };
  assert.deepEqual(await s.post({ ...SENDS[0]!.body, apply: true }), { ok: false, error: 'listing_changes write: the database is down' });
  assert.equal(s.calls.filter(x => !isCheck(x)).length, 1, 'the change WAS sent');
  // the feed: the per-row LFIX_LOG fails the same way …
  assert.deepEqual(await s.post({ ...SENDS[5]!.body, apply: true }), { ok: false, error: 'listing_changes write: the database is down' });
  await s.app.close();
  // … but the "Sent" sheet row failing alone is only logged (lfeedLogRow_'s try / catch): the answer stands
  const f = await newSide(WORLD, { env: { AMAZON_WRITES: '1' } });
  const append = f.changes.append.bind(f.changes);
  f.changes.append = async e => { if (e.log === 'LFEED_SENT') throw new Error('listing_changes write: the sheet is down'); return append(e); };
  const r = await f.post({ ...SENDS[3]!.body, apply: true });
  assert.equal(r.ok, true);
  assert.equal(f.logRows('LFIX_LOG').length, 1);
  assert.equal(f.logRows('LFEED_SENT').length, 0);
  await f.app.close();
});

test('limg:upload is ours (Supabase Storage): allowed with AMAZON_WRITES=0, Amazon never asked; no storage → the settings named; a 10 MB picture fits the 16 MB body limit', async () => {
  const s = await newSide(WORLD);                                  // AMAZON_WRITES = 0
  const pic = Buffer.alloc(10 * 1024 * 1024, 0xab);
  const r = await s.post({ limg: 'upload', name: 'SKU-1_MAIN_big.jpg', mime: 'image/jpeg', b64: pic.toString('base64') });
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  assert.equal(r.bytes, 10 * 1024 * 1024);
  assert.equal(s.calls.length, 0);
  assert.equal(s.logs.filter(l => l.level === 'warn').length, 0);
  const [f] = [...s.files.files.values()];
  assert.equal(f!.file.name, 'SKU-1_MAIN_big.jpg');
  assert.equal(f!.file.contentType, 'image/jpeg');
  assert.ok(f!.bytes.equals(pic));
  // a body over 16 MB never reaches the route
  const big = await s.app.inject({ method: 'POST', url: '/exec', headers: { 'content-type': 'text/plain' },
    payload: JSON.stringify({ key: 'write-key', limg: 'upload', mime: 'image/png', b64: 'A'.repeat(16 * 1024 * 1024) }) });
  assert.equal(big.statusCode, 413);
  assert.equal(s.files.files.size, 1);
  await s.app.close();
  const none = await newSide(WORLD, { noFiles: true });
  assert.deepEqual(await none.post({ limg: 'upload', name: 'a.png', mime: 'image/png', b64: 'iVBORw0K' }),
    { ok: false, error: 'The picture storage (Supabase Storage) is not set up on this backend (not set: SUPABASE_URL, SUPABASE_SERVICE_KEY).' });
  await none.app.close();
});

/* ================================ 6. parity ================================ */

test('parity: the five routes are HELD with the reason — no examples, never run (not with PARITY_POST=1 either)', async () => {
  const { EXAMPLES, HELD, BATCHES, runnable } = await import('../../tools/parity.ts');
  const five = ['POST limg:patch', 'POST lfix:patch', 'POST lcreate:put', 'POST lfeed:send', 'POST limg:upload'];
  assert.deepEqual(BATCHES['batch-10'], five);
  for (const r of five) {
    assert.match(HELD[r] ?? '', /listing-10-\*\.test\.ts/, r);
    assert.equal(EXAMPLES[r], undefined, r);
    assert.deepEqual(runnable(r, { PARITY_POST: '1', PARITY_AI: '1' }), [], r);
  }
  for (const r of five.slice(0, 4)) assert.match(HELD[r]!, /changes a real listing on Amazon/);
});
