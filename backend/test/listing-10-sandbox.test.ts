/* Batch 10 — the listing writes, proved against THE OLD CODE ITSELF. ListingImages.gs, ListingFix.gs, ListingCreate.gs and
 * ListingFeed.gs (the read-only copies) run in a sandbox against the same stand-in Amazon as the new backend; for every
 * request below, both must give the same answer, send the same requests to Amazon (method, path, brand, body, in the same
 * order), upload the same feed, wait the same pauses and write the same log rows (LIMG_LOG, LFIX_LOG, the feed sheet).
 * The new backend runs with AMAZON_WRITES=1 here, against the stand-in only — no real Amazon call, ever. What only the new
 * backend has (the switch, the door, no database) is in listing-10-safety.test.ts. */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GS, MP, NOW, PAT, newSide, oldFnOf, oldSide, type J, type World } from './listing-10-standin.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(HERE, '..', 'src', 'modules', 'listing', 'writes.ts'), 'utf8');
const eq = (a: unknown, b: unknown, m: string) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);

/* ================================ the stand-in world ================================ */

const issue = (severity: string, code: string, message: string, attrs: string[] = [], extra: J = {}) =>
  ({ code, message, severity, attributeNames: attrs, ...extra });
const STR = { type: 'string' };
const MKT = { type: 'string' };
const SCHEMA = {
  required: ['item_name'],
  properties: {
    item_name: { items: { properties: { value: STR, language_tag: STR, marketplace_id: MKT } } },
    color: { items: { properties: { value: STR, marketplace_id: MKT } } },
    country_of_origin: { items: { properties: { value: { enum: ['IN', 'CN'], enumNames: ['India', 'China'] }, marketplace_id: MKT } } },
    is_fragile: { items: { properties: { value: { type: 'boolean' }, marketplace_id: MKT } } },
    number_of_items: { items: { properties: { value: { type: 'integer' }, marketplace_id: MKT } } },
    item_weight: { items: { properties: { value: { type: 'number' }, unit: { enum: ['pounds', 'grams'], enumNames: ['Pounds', 'Grams'] }, marketplace_id: MKT } } },
    batteries_required: { items: { properties: { value: { type: 'boolean' } } } },
    item_type_keyword: { items: { properties: { value: { anyOf: [{ type: 'string' }, { enum: ['tablecloths'], enumNames: ['Tablecloths'] }] }, marketplace_id: MKT } } },
    recommended_browse_nodes: { items: { properties: { value: { enum: ['1063916', '3734591'], enumNames: ['Tablecloths', 'Runners'] }, marketplace_id: MKT } } },
    parentage_level: { items: { properties: { value: { enum: ['parent', 'child'] }, marketplace_id: MKT } } },
    main_product_image_locator: { items: { properties: { media_location: STR, marketplace_id: MKT } } },
  },
};
const WORLD: World = {
  have: { SP: ['OLD-SP-1', 'OLD-SP-2'], CPC: ['OLD-CPC-1'] },
  schema: { TABLECLOTH: SCHEMA },
  readFails: { 'RF-1': 500 },
  check: {
    'BAD-1': { status: 'INVALID', issues: [issue('ERROR', '90220', "'item_name' is required but not supplied.", ['item_name'], { categories: ['MISSING_ATTRIBUTE'] })] },
    'WARN-1': { status: 'VALID', issues: [issue('WARNING', '18027', 'The image is smaller than 1000 px.', ['main_product_image_locator'],
      { categories: ['INVALID_ATTRIBUTE'], enforcements: { actions: [{ action: 'SEARCH_SUPPRESSED' }], exemption: { status: 'NOT_EXEMPT' } } })] },
    'INV-1': { status: 'INVALID', issues: [issue('WARNING', '5000', 'The listing is not valid for this marketplace.')] },
    'E403-1': { code: 403, body: { errors: [{ code: 'Unauthorized', message: 'Access to requested resource is denied.' }] } },
    'E500-1': { code: 500 },
  },
  send: {
    'NOTACC-1': { status: 'INVALID', issues: [issue('ERROR', '4000003', 'Try again later.')] },
    'SEND500-1': { code: 500 },
  },
};
const w = (extra: Partial<World> = {}): World => ({ ...WORLD, ...extra });

/* ================================ the old code and the new, side by side ================================ */

/** One request, both sides: the same answer, the same calls to Amazon, uploads, pauses and log rows. */
async function both(world: World, body: Record<string, unknown>, what: string, o: { who?: Writer; idToken?: string } = {}) {
  const old = oldSide(world);
  const oldAnswer = old.run(oldFnOf(body), { key: 'write-key', ...body }, o.who ?? PAT);
  mock.timers.enable({ apis: ['Date'], now: NOW });
  try {
    const s = await newSide(world, { env: { AMAZON_WRITES: '1' } });
    const answer = await s.post({ ...body, ...(o.idToken !== undefined ? { idToken: o.idToken } : {}) });
    eq(answer, oldAnswer, what + ': the answer');
    eq(s.calls, old.calls, what + ': the requests sent to Amazon');
    eq(s.uploads, old.uploads, what + ': the feed upload');
    eq(s.sleeps, old.sleeps, what + ': the pauses');
    eq(s.logRows('LIMG_LOG'), old.logRows('LIMG_LOG'), what + ': LIMG_LOG');
    eq(s.logRows('LFIX_LOG'), old.logRows('LFIX_LOG'), what + ': LFIX_LOG');
    eq(s.logRows('LFEED_SENT'), old.feedRows, what + ': the feed log sheet');
    await s.app.close();
    return { answer, calls: s.calls, s, old };
  } finally {
    mock.timers.reset();
  }
}

const IMG = 'https://img.example/';

test('limg:patch is limgPatch_: every refusal, Amazon\'s check only, ERROR stops it, sent for real (both brands), Amazon\'s errors, the log', async () => {
  const base = { limg: 'patch', brand: 'SP', sku: 'SKU-1', productType: 'PILLOW' };
  for (const [body, what] of [
    [{ ...base, sku: '  ', set: { PT01: IMG + 'a.jpg' } }, 'no SKU'],
    [{ ...base, productType: '', set: { PT01: IMG + 'a.jpg' } }, 'no product type'],
    [{ ...base, set: { PT09: IMG + 'a.jpg', PT01: 'http://insecure.example/a.jpg', PT02: 'ftp://x' } }, 'not a slot, not https'],
    [{ ...base, set: {} }, 'nothing changed'],
    [{ ...base }, 'no set at all'],
    [{ ...base, set: 'MAIN' }, 'set as text: its letters are "slots"'],
    [{ ...base, set: { MAIN: '' } }, 'MAIN removed'],
    [{ ...base, set: { PT01: IMG + 'a.jpg', MAIN: '' } }, 'MAIN removed with another change'],
  ] as [Record<string, unknown>, string][]) {
    const r = await both(w(), body, what);
    assert.equal(r.answer.ok, false, what);
    assert.equal(r.calls.length, 0, what + ': nothing asked of Amazon');
  }
  // Amazon's check only (apply false): an encoded SKU, a slot removed, spaces trimmed; the browser's `by` is not used
  let r = await both(w(), { ...base, sku: ' SKU 1/A ', set: { PT01: ' ' + IMG + 'a.jpg ', SWCH: '', PT03: null }, by: 'pat' }, 'check only');
  assert.equal(r.answer.previewOnly, true);
  assert.deepEqual(r.calls.map(c => c.method + ' ' + c.path), [`PATCH /listings/2021-08-01/items/SELLERSP/SKU%201%2FA?marketplaceIds=${MP}&includedData=issues&mode=VALIDATION_PREVIEW`]);
  // an ERROR stops it (apply true): the check only
  r = await both(w(), { ...base, sku: 'BAD-1', set: { PT01: IMG + 'a.jpg' }, apply: true }, 'ERROR');
  assert.equal(r.calls.length, 1);
  assert.match(r.answer.error, /^Amazon would reject this: 'item_name' is required/);
  // sent for real, CPC: the check, then the same PATCH without the mode; one LIMG_LOG row with the browser's `by`
  r = await both(w(), { ...base, brand: 'cpc', sku: 'WARN-1', set: { MAIN: IMG + 'm.jpg', SWCH: '' }, apply: true, by: 'pat@ridhi.test' }, 'sent (CPC)');
  assert.equal(r.answer.status, 'ACCEPTED');
  assert.deepEqual(r.calls.map(c => c.brand + ' ' + c.method + ' ' + c.path.split('?')[0] + (c.path.includes('mode=') ? ' (check)' : '')),
    ['CPC PATCH /listings/2021-08-01/items/SELLERCPC/WARN-1 (check)', 'CPC PATCH /listings/2021-08-01/items/SELLERCPC/WARN-1']);
  eq(r.calls[0]!.body, r.calls[1]!.body, 'the check and the send carry the same change');
  assert.equal(r.s.logRows('LIMG_LOG').length, 1);
  // odd, kept: limg checks only for an ERROR — INVALID with only a warning is still sent
  r = await both(w(), { ...base, sku: 'INV-1', set: { PT02: IMG + 'b.png' }, apply: true }, 'INVALID without ERROR (sent)');
  assert.equal(r.calls.length, 2);
  // not accepted: the error, and still a log row (status INVALID)
  r = await both(w(), { ...base, sku: 'NOTACC-1', set: { PT02: IMG + 'b.png' }, apply: true }, 'not accepted');
  assert.equal(r.answer.error, 'Amazon did not accept it (status INVALID).');
  // Amazon's errors: the check refused (403 names the role), the send failing (no log row)
  r = await both(w(), { ...base, sku: 'E403-1', set: { PT02: IMG + 'b.png' }, apply: true }, '403 on the check');
  assert.equal(r.answer.role, false);
  r = await both(w(), { ...base, sku: 'E500-1', set: { PT02: IMG + 'b.png' } }, '500 on the check');
  r = await both(w(), { ...base, sku: 'SEND500-1', set: { PT02: IMG + 'b.png' }, apply: true }, '500 on the send');
  assert.match(r.answer.error, /^Sending the change — Amazon answered 500: /);
  assert.equal(r.s.logRows('LIMG_LOG').length, 0);
  // the old object lookup: a "slot" named after a built-in (toString) is found on the prototype, as in Apps Script
  await both(w(), { ...base, set: { toString: IMG + 'x.jpg' } }, 'a built-in name as the slot');
});

test('lfix:patch is lfixPatch_: refusals, 30 at most, never pictures, marketplace filled in, INVALID stops it, sent (both brands), the log', async () => {
  const base = { lfix: 'patch', brand: 'SP', sku: 'SKU-1', productType: 'PILLOW' };
  const p = (path: string, value?: unknown, op = 'replace') => ({ op, path, ...(value === undefined ? {} : { value }) });
  for (const [body, what] of [
    [{ ...base, sku: '', patches: [p('/attributes/color', [{ value: 'red' }])] }, 'no SKU'],
    [{ ...base, patches: [] }, 'nothing changed'],
    [{ ...base }, 'no patches'],
    [{ ...base, patches: Array.from({ length: 31 }, () => p('/attributes/color', [{ value: 'red' }])) }, '31 changes'],
    [{ ...base, patches: [p('/attributes/main_product_image_locator', [{ media_location: IMG }])] }, 'a picture'],
    [{ ...base, patches: [p('/attributes/color', [{ value: 'red' }], 'move')] }, 'not add / replace / delete'],
    [{ ...base, patches: [p('/attributes/Color', [{ value: 'red' }])] }, 'not an attribute path'],
    [{ ...base, patches: [p('/attributes/color', { value: 'red' })] }, 'value not a list'],
    [{ ...base, patches: [null] }, 'a null change'],
    [{ ...base, patches: 'abc' }, 'patches as text: Code.gs\'s catch answers the TypeError'],
  ] as [Record<string, unknown>, string][]) {
    const r = await both(w(), body, what);
    assert.equal(r.answer.ok, false, what);
    assert.equal(r.calls.length, 0, what);
  }
  const good = [p('/attributes/item_name', [{ value: 'New name', language_tag: 'en_US' }]), p('/attributes/color', undefined, 'delete'),
    p('/attributes/size', [{ marketplace_id: 'A2EUQ1WTGCTBG2' }], 'delete'), p('/attributes/bullet_point', [{ value: 'b1' }, { value: 'b2', marketplace_id: MP }, null], 'add')];
  let r = await both(w(), { ...base, patches: good }, 'check only');
  assert.equal(r.answer.previewOnly, true);
  r = await both(w(), { ...base, brand: 'CPC', sku: 'WARN-1', patches: good, apply: true, by: 'someone' }, 'sent (CPC)');
  assert.equal(r.calls.length, 2);
  assert.deepEqual((r.s.logRows('LFIX_LOG')[0] as J).paths, ['replace /attributes/item_name', 'delete /attributes/color', 'delete /attributes/size', 'add /attributes/bullet_point']);
  r = await both(w(), { ...base, sku: 'INV-1', patches: good, apply: true }, 'INVALID with only a warning: not sent');
  assert.equal(r.calls.length, 1);
  assert.equal(r.answer.error, 'Amazon would reject this: The listing is not valid for this marketplace.');
  await both(w(), { ...base, sku: 'BAD-1', patches: good, apply: true }, 'ERROR');
  await both(w(), { ...base, sku: 'NOTACC-1', patches: good, apply: true }, 'not accepted');
  await both(w(), { ...base, sku: 'E403-1', patches: good, apply: true }, '403');
  await both(w(), { ...base, sku: 'SEND500-1', patches: good, apply: true }, '500 on the send');
});

test('lcreate:put is lcreatePut_: refusals, a NEW SKU only, Amazon\'s check (PUT), created (both brands), the log', async () => {
  const attrs = { item_name: [{ value: 'Linen tablecloth', language_tag: 'en_US' }], color: [{ value: 'Natural' }, { value: 'x', marketplace_id: 'OTHER' }] };
  const base = { lcreate: 'put', brand: 'SP', sku: 'NEW-1', productType: 'tablecloth', attributes: attrs };
  const many = Object.fromEntries(Array.from({ length: 151 }, (_, i) => ['a' + i, [{ value: i }]]));
  for (const [body, what] of [
    [{ ...base, sku: '' }, 'no SKU'],
    [{ ...base, sku: 'bad*sku' }, 'not a SKU'],
    [{ ...base, sku: 'x'.repeat(41) }, 'SKU too long'],
    [{ ...base, productType: 'x' }, 'product type too short'],
    [{ ...base, attributes: {} }, 'no attributes'],
    [{ ...base, attributes: 'text' }, 'attributes as text'],
    [{ ...base, attributes: many }, '151 attributes'],
    [{ ...base, attributes: { 'Item-Name': [] } }, 'not an attribute name'],
    [{ ...base, attributes: { item_name: 'x' } }, 'value not a list'],
    [{ ...base, attributes: { ...attrs, main_product_image_locator: [], merchant_suggested_asin: [] } }, 'pictures / suggested ASIN'],
  ] as [Record<string, unknown>, string][]) {
    const r = await both(w(), body, what);
    assert.equal(r.answer.ok, false, what);
    assert.equal(r.calls.length, 0, what);
  }
  let r = await both(w(), { ...base, sku: 'OLD-SP-1', apply: true }, 'the SKU exists');
  assert.equal(r.answer.exists, true);
  assert.deepEqual(r.calls.map(c => c.method), ['GET'], 'never checked or sent');
  await both(w(), { ...base, sku: 'RF-1' }, 'the "is it new?" read fails');
  r = await both(w(), { ...base, brand: 'CPC', sku: 'OLD-SP-1' }, 'an SP SKU is new for CPC');
  assert.equal(r.answer.previewOnly, true);
  assert.deepEqual(r.calls.map(c => c.brand + ' ' + c.method), ['CPC GET', 'CPC PUT']);
  await both(w(), { ...base, sku: 'BAD-1', apply: true }, 'ERROR');
  await both(w(), { ...base, sku: 'INV-1', apply: true }, 'INVALID with only a warning');
  await both(w(), { ...base, sku: 'E500-1' }, '500 on the check');
  r = await both(w(), { ...base, brand: 'CPC', sku: 'NEW-2', apply: true, by: 'pat' }, 'created (CPC)');
  assert.equal(r.answer.created, true);
  assert.deepEqual(r.calls.map(c => c.method + (c.path.includes('mode=') ? ' (check)' : '')), ['GET', 'PUT (check)', 'PUT']);
  assert.deepEqual((r.s.logRows('LFIX_LOG')[0] as J).paths, ['create TABLECLOTH (2 attributes)']);
  await both(w(), { ...base, sku: 'SEND500-1', apply: true }, '500 on the send');
  await both(w(), { ...base, sku: 'NOTACC-1', apply: true }, 'not accepted');
});

/* ================================ lfeed:send ================================ */

const row = (sku: string, op: string, attributes: J, extra: J = {}) => ({ sku, op, attributes, ...extra });
const NAME = (v: string) => ({ item_name: [{ value: v, language_tag: 'en_US' }] });

test('lfeed:send is lfeedSend_: signed-in only, every refusal, the schema read', async () => {
  const base = { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows: [row('NEW-1', 'put', NAME('a'))] };
  // no confirmed person (REQUIRE_SIGNIN is off, so the door lets the POST in): lfeedSend_'s own refusal, nothing asked
  let r = await both(w(), base, 'no signed-in person', { who: { why: 'no token sent' }, idToken: '' });
  assert.equal(r.answer.error, 'Sign in again — the backend could not confirm who you are (no token sent).');
  r = await both(w(), base, 'a token not accepted', { who: { why: 'token not accepted (400)' }, idToken: 'bad' });
  assert.equal(r.calls.length, 0);
  const img = (url?: string) => ({ main_product_image_locator: [url === undefined ? { marketplace_id: MP } : { media_location: url }] });
  for (const [body, what] of [
    [{ ...base, productType: '' }, 'no product type'],
    [{ ...base, rows: [] }, 'no rows'],
    [{ ...base, rows: 'x' }, 'rows not a list'],
    [{ ...base, rows: Array.from({ length: 151 }, (_, i) => row('S-' + i, 'patch', NAME('a'))) }, '151 rows'],
    [{ ...base, rows: [row('ok-1', 'put', NAME('a')), row('bad*', 'put', NAME('a'))] }, 'not a SKU (row 2)'],
    [{ ...base, rows: [null] }, 'a null row'],
    [{ ...base, rows: [row('A-1', 'put', NAME('a')), row(' A-1 ', 'patch', NAME('b'))] }, 'a SKU twice'],
    [{ ...base, rows: [row('A-1', 'delete', NAME('a'))] }, 'not patch / put'],
    [{ ...base, rows: [row('A-1', 'put', {})] }, 'nothing to send'],
    [{ ...base, rows: [row('A-1', 'put', { 'Bad-Name': [] })] }, 'not an attribute name'],
    [{ ...base, rows: [row('A-1', 'put', { item_name: {} })] }, 'value not a list'],
    [{ ...base, rows: [row('A-1', 'put', { ...NAME('a'), ...img('https://my-host.example/a.jpg') })] }, 'a new picture'],
    [{ ...base, rows: [row('A-1', 'put', { ...NAME('a'), ...img() })] }, 'a picture with no address'],
  ] as [Record<string, unknown>, string][]) {
    r = await both(w(), body, what);
    assert.equal(r.answer.ok, false, what);
    assert.equal(r.calls.length, 0, what);
  }
  r = await both(w(), { ...base, rows: [row('A-1', 'put', { ...NAME('a'), ...img('https://m.media-amazon.com/images/I/71x.jpg') })] }, 'Amazon\'s own picture is fine');
  assert.equal(r.answer.previewOnly, true);
  r = await both(w({ schemaCode: 404 }), base, 'the product type is unknown');
  assert.match(r.answer.error, /^Product type TABLECLOTH — Amazon answered 404: /);
  r = await both(w({ schema: {} }), base, 'the schema file cannot be read');
  assert.equal(r.answer.error, 'The schema for TABLECLOTH could not be read (404)');
});

test('lfeed:send: the values converted with the schema, parents first, "put" over an existing SKU, Amazon\'s check of every row', async () => {
  const rows = [
    row('CHILD-1', 'put', { item_name: [{ value: ' Child ', language_tag: 'en_US', audience: 'ALL' }], country_of_origin: [{ value: 'India' }], is_fragile: [{ value: 'Yes' }], number_of_items: [{ value: '1,200.6' }],
      item_weight: [{ value: '2.5', unit: 'Grams' }], batteries_required: [{ value: 'no' }], item_type_keyword: [{ value: 'Home > Kitchen > Tablecloths (tablecloths)' }],
      recommended_browse_nodes: [{ value: 'Runners' }], parentage_level: [{ value: 'child' }] }),
    row('PARENT-1', 'put', { ...NAME('Parent'), parentage_level: [{ value: 'Parent' }] }, { requirements: 'LISTING_PRODUCT_ONLY' }),
    row('OLD-SP-1', 'put', NAME('Over an existing SKU')),
    row('OLD-SP-2', 'put', NAME('Full update on purpose'), { replace: true }),
    row('PATCH-1', 'patch', { color: [{ value: 'Blue' }, { value: 'Red', marketplace_id: 'OTHER' }], item_weight: [{ value: 'heavy', unit: 'stone' }] }),
    row('BAD-2', 'patch', { country_of_origin: [{ value: 'Mars' }], is_fragile: [{ value: 'maybe' }], nope_attr: [{ value: 1 }], color: [{ value: 'x', shade: 'dark' }] }),
    row('RF-1', 'put', NAME('read fails')),
    row('BAD-1', 'patch', NAME('Amazon says ERROR')),
    row('INV-1', 'patch', NAME('Amazon says INVALID')),
    row('WARN-1', 'patch', NAME('only a warning')),
    row('E500-1', 'patch', NAME('the check fails')),
  ];
  const base = { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows, by: 'not-me@x' };
  let r = await both(w(), base, 'check only');
  assert.equal(r.answer.previewOnly, true);
  assert.equal(r.answer.rows[0].sku, 'PARENT-1', 'the parent first');
  assert.equal(r.answer.ok, false);
  r = await both(w(), { ...base, apply: true }, 'apply with bad rows: NOT SENT, one log row');
  assert.equal(r.s.logRows('LFEED_SENT').length, 1);
  assert.equal((r.s.logRows('LFEED_SENT')[0] as J)[1], PAT.email, 'the log names the confirmed person, not the browser\'s `by`');
  // CPC: the SKU list of the other brand does not count
  r = await both(w(), { ...base, brand: 'CPC', rows: rows.slice(0, 4) }, 'CPC check only');
  assert.ok(r.calls.every(c => c.brand === 'CPC'));
});

test('lfeed:send: ≤ 20 rows sent one by one through the Listings Items API (both brands), each logged; a row not accepted', async () => {
  const rows = [row('NEW-1', 'put', NAME('New')), row('PATCH-1', 'patch', { color: [{ value: 'Blue' }] }), row('OLD-SP-2', 'put', NAME('Full'), { replace: true })];
  let r = await both(w(), { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows, apply: true, from: 2 }, 'sent (SP; from is ignored)');
  assert.equal(r.answer.sent, true);
  assert.equal(r.answer.way, 'items');
  assert.equal(r.calls.filter(c => (c.method === 'PUT' || c.method === 'PATCH') && !c.path.includes('mode=')).length, 3, 'three real sends');
  assert.equal(r.s.logRows('LFIX_LOG').length, 3);
  assert.equal(r.s.logRows('LFEED_SENT').length, 1);
  r = await both(w(), { lfeed: 'send', brand: 'CPC', productType: 'TABLECLOTH', apply: true,
    rows: [row('OK-1', 'patch', NAME('a')), row('NOTACC-1', 'patch', NAME('b')), row('SEND500-1', 'put', NAME('c'))] }, 'CPC: one not accepted, one failing');
  assert.equal(r.answer.ok, false);
  assert.equal(r.answer.error, '2 row(s) not accepted — see each row.');
});

test('lfeed:send: > 20 rows as ONE JSON_LISTINGS_FEED (document, upload, createFeed) — both brands, each failure', async () => {
  const rows = Array.from({ length: 21 }, (_, i) => i % 2 ? row('P-' + i, 'patch', { color: [{ value: 'Blue' }] }) : row('N-' + i, 'put', NAME('n' + i)));
  let r = await both(w(), { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows, apply: true }, 'feed (SP)');
  assert.equal(r.answer.feedId, '5550001');
  assert.equal(r.s.uploads.length, 1);
  assert.equal(JSON.parse(r.s.uploads[0]!.body).messages.length, 21);
  r = await both(w(), { lfeed: 'send', brand: 'CPC', productType: 'TABLECLOTH', rows, apply: true }, 'feed (CPC)');
  assert.equal(r.answer.feedId, '5550002');
  r = await both(w({ feedDocCode: 403 }), { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows, apply: true }, 'the document refused');
  assert.equal(r.s.uploads.length, 0);
  r = await both(w({ uploadCode: 500 }), { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows, apply: true }, 'the upload fails');
  assert.equal(r.answer.error, 'Uploading the feed to Amazon failed (500) — nothing was sent.');
  r = await both(w({ feedCode: 400 }), { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows, apply: true }, 'createFeed refused');
  assert.match(r.answer.error, /^Submitting the feed — Amazon answered 400: /);
  await both(w(), { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows }, 'feed, check only');
});

test('lfeed:send: the 4.5-minute limit — a check stops and answers { resume }, asked again from there; a send that runs out sends nothing', async () => {
  const rows = Array.from({ length: 5 }, (_, i) => row('T-' + i, 'patch', NAME('t' + i)));
  const slow = w({ checkMs: 100000 });
  let r = await both(slow, { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows }, 'stops at row 4');
  assert.equal(r.answer.resume, 3);
  assert.equal(r.answer.rows.length, 3);
  r = await both(slow, { lfeed: 'send', brand: 'SP', productType: 'TABLECLOTH', rows, from: 3 }, 'asked again from row 4');
  assert.deepEqual(r.answer.rows.map((x: J) => x.sku), ['T-3', 'T-4']);
  r = await both(slow, { lfeed: 'send', brand: 'CPC', productType: 'TABLECLOTH', rows, apply: true }, 'a send that runs out');
  assert.equal(r.answer.timeUp, true);
  assert.ok(r.calls.every(c => c.method === 'GET' || c.path.includes('mode=VALIDATION_PREVIEW')), 'nothing sent for real');
});

/* ================================ limg:upload ================================ */

test('limg:upload is limgUpload_: the same refusals; the same picture saved (name, type, bytes), in OUR storage — its address, not Drive\'s', async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2, 250, 255]);
  const cases: [Record<string, unknown>, string][] = [
    [{ limg: 'upload', name: 'a.webp', mime: 'image/webp', b64: png.toString('base64') }, 'not a type Amazon takes'],
    [{ limg: 'upload', name: 'a.png', mime: 'image/png', b64: '' }, 'empty'],
    [{ limg: 'upload', name: 'big.jpg', mime: 'image/jpeg', b64: Buffer.alloc(10 * 1024 * 1024 + 1, 7).toString('base64') }, 'over 10 MB'],
    [{ limg: 'upload', name: 'SKU-1_MAIN_photo (1).PNG', mime: 'IMAGE/PNG', b64: png.toString('base64') }, 'a picture'],
    [{ limg: 'upload', name: 'no extension', mime: 'image/jpeg', b64: png.toString('base64') }, 'the extension added'],
    [{ limg: 'upload', mime: 'image/gif', b64: png.toString('base64') }, 'no name'],
    [{ limg: 'upload', name: 'é/../' + 'x'.repeat(100) + '.tif', mime: 'image/tiff', b64: png.toString('base64') }, 'odd characters, too long'],
  ];
  for (const [body, what] of cases) {
    const old = oldSide(w());
    const oldAnswer = old.run('limgUpload_', { key: 'write-key', ...body });
    const s = await newSide(w(), { env: { AMAZON_WRITES: '1' } });
    const answer = await s.post(body);
    assert.equal(s.calls.length, 0, what + ': Amazon is never asked');
    if (!oldAnswer.ok) { eq(answer, oldAnswer, what); assert.equal(s.files.files.size, 0); await s.app.close(); continue; }
    const [stored] = [...s.files.files.values()];
    const drive = old.drive[0]!;
    eq({ name: stored!.file.name, mime: stored!.file.contentType, bytes: stored!.bytes.toString('hex') }, { name: drive.name, mime: drive.mime, bytes: drive.bytes.toString('hex') }, what + ': the same file');
    assert.equal(drive.shared, true, 'Drive: shared with anyone with the link (here: the bucket is public)');
    eq(Object.keys(answer), Object.keys(oldAnswer), what + ': the same fields, in order');
    eq({ ...answer, id: 'X', url: 'X' }, { ...oldAnswer, id: 'X', url: 'X' }, what);
    assert.equal(answer.id, stored!.file.id);
    assert.equal(answer.url, 'memory://files/' + stored!.file.id, 'the storage address (Supabase: the public URL)');
    assert.match(oldAnswer.url, /^https:\/\/drive\.usercontent\.google\.com\/download\?id=DRIVE-FILE-1&export=view$/);
    await s.app.close();
  }
});

/* ================================ the texts ================================ */

test('every error text of the five old functions is in writes.ts word for word (and Code.gs routes them as index.ts does)', () => {
  const body = (file: string, from: string, to: string) => { const s = GS(file); return s.slice(s.indexOf(from), to ? s.indexOf(to) : undefined); };
  const parts = [
    body('ListingImages.gs', 'function limgPatch_', 'function limgHistory_'), body('ListingImages.gs', 'function limgUpload_', 'function authorizeDrive'),
    body('ListingFix.gs', 'function lfixPatch_', 'function lfixHistory_'), body('ListingCreate.gs', 'function lcreatePut_', 'function lcreateComp_'),
    body('ListingFeed.gs', 'function lfeedPath_', 'function lfeedStatus_'),
  ];
  // every string literal (comments taken out first: "Amazon's" in a comment is not a quote), the ones that read as words
  const code0 = (p: string) => p.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/ .*$/gm, '$1');
  const texts = new Set(parts.flatMap(p => [...code0(p).matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map(m => m[1]!))
    .filter(t => t.length >= 12 && /[a-z] [a-z]/i.test(t)));
  assert.ok(texts.size >= 40, String(texts.size));
  for (const t of texts) assert.ok(SRC.includes("'" + t + "'"), 'missing text: ' + t);
  const code = GS('Code.gs');
  for (const line of ["if (p.limg === 'patch') return json_(limgPatch_(p));", "if (p.lfix === 'patch') return json_(lfixPatch_(p));",
    "if (p.lcreate === 'put') return json_(lcreatePut_(p));", "if (p.lfeed === 'send') return json_(lfeedSend_(p, who));",
    "if (p.limg === 'upload') return json_(limgUpload_(p));"]) assert.ok(code.includes(line), line);
});
