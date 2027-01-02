/* Batch 4: FBA inventory age, age:create and age:poll (InventoryAge.gs), through the real door, against the stand-in
 * Amazon (test/inventory-standin.ts). Answers compared as JSON text (names, order, types). Both brands; normal, empty,
 * error, missing parameter, in progress, FATAL. Nothing here changes Amazon: the report request is a read. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { MemoryCatalogStore, type CatalogTable } from '../src/core/db/catalog.ts';
import { SP_REPORT_TYPES_READ, AmazonWritesOffError, guardAmazonWrite, isSpWrite, knownRead } from '../src/core/amazon/writes.ts';
import { ScriptCache } from '../src/core/gas/script-cache.ts';
import { AGE_SHARE_S, ageCreateShared, agePollShared } from '../src/modules/inventory/share.ts';
import type { InventoryDeps } from '../src/modules/inventory/age.ts';
import { MP, errorsBody, invServer, same, spErr } from './inventory-standin.ts';

const REPORTS = '/reports/2021-06-30/reports';
const DOCS = '/reports/2021-06-30/documents';

/* ================================ the read-only list (core/amazon/writes.ts) ================================ */

test('read-only list: GET_FBA_INVENTORY_PLANNING_DATA is listed for age:create; createReport passes with AMAZON_WRITES=0, a schedule is still refused', () => {
  assert.deepEqual(SP_REPORT_TYPES_READ.find(r => r.type === 'GET_FBA_INVENTORY_PLANNING_DATA'), { type: 'GET_FBA_INVENTORY_PLANNING_DATA', by: 'age:create (batch 4); liveSnapshotJob: liveAmzTick_ age (batch 11b-4); lmTick: the FBA stock report (batch 12a-2)' });
  assert.equal(knownRead('POST', REPORTS), 'createReport');
  assert.equal(isSpWrite('POST', REPORTS), false);
  assert.doesNotThrow(() => guardAmazonWrite('SP-API', false, 'POST', REPORTS));
  assert.equal(knownRead('GET', REPORTS + '/R-AGE-1'), 'getReport');
  assert.equal(knownRead('GET', DOCS + '/amzn1.doc.AGE'), 'getReportDocument');
  // the nearest call that DOES change something (a report schedule; cancelling a report) stays refused
  assert.throws(() => guardAmazonWrite('SP-API', false, 'POST', '/reports/2021-06-30/schedules'), AmazonWritesOffError);
  assert.throws(() => guardAmazonWrite('SP-API', false, 'DELETE', REPORTS + '/R-AGE-1'), AmazonWritesOffError);
});

/* ================================ age:create ================================ */

test('age:create: asks for GET_FBA_INVENTORY_PLANNING_DATA with AMAZON_WRITES=0 (a read); per brand; no brand = Ridhi', async () => {
  const s = await invServer(r => {
    if (r.method === 'POST' && r.path === REPORTS) {
      assert.deepEqual(r.body, { reportType: 'GET_FBA_INVENTORY_PLANNING_DATA', marketplaceIds: [MP] });
      if (r.brand === 'SP') return { status: 202, json: { reportId: 'R-AGE-SP' } };
      if (r.brand === 'CPC') return { status: 202, json: { reportId: 'R-AGE-CPC' } };
    }
  }, { env: { AMAZON_WRITES: '0' } });
  for (const b of ['SP', 'CPC']) {
    const r = await s.get('age=create&brand=' + b);
    same(r, { ok: true, reportId: 'R-AGE-' + b, brand: b, at: r.at });
    assert.equal(new Date(r.at).toISOString(), r.at);
  }
  assert.deepEqual(s.calls.map(c => [c.method, c.brand]), [['POST', 'SP'], ['POST', 'CPC']]);
  // any spelling of the brand is the same brand, so these are handed the two reports above (share.ts)
  for (const [q, b] of [['&brand=cpc', 'CPC'], ['', 'SP'], ['&brand=nope', 'SP']] as const) {
    const r = await s.get('age=create' + q);
    same([r.ok, r.reportId, r.brand, r.shared], [true, 'R-AGE-' + b, b, true]);
  }
  assert.equal(s.calls.length, 2);
  await s.app.close();
});

test('age:create: Amazon gives no reportId (field left out); Amazon errors (cut to 400 characters); missing login', async () => {
  const s = await invServer(() => ({ json: {} }));
  same(await s.get('age=create&brand=CPC'), { ok: true, brand: 'CPC' });
  await s.app.close();

  const long = errorsBody('InvalidInput', 'x'.repeat(500));
  const bad = await invServer(() => ({ status: 400, json: long }));
  same(await bad.get('age=create&brand=SP'), { ok: false, error: spErr(400, REPORTS, long).slice(0, 400) });
  await bad.app.close();

  const nocreds = await invServer(() => undefined, { env: { CPC_CLIENT_ID: '' } });
  same(await nocreds.get('age=create&brand=CPC'), { ok: false, error: 'CPC credentials missing in Script Properties.' });
  assert.equal(nocreds.calls.length, 0);
  await nocreds.app.close();
});

/* ================================ one report for everyone who asks within 30 minutes (share.ts) ================================ */

test('shared report: two people at the same moment and a third a little later → one request to Amazon a brand; the shared ones say when it was asked', async () => {
  let n = 0;
  const s = await invServer(r => (r.method === 'POST' ? { status: 202, json: { reportId: 'R' + (++n) } } : { json: { processingStatus: 'IN_PROGRESS' } }));
  const t0 = Date.now();
  const [a, b] = await Promise.all([s.get('age=create&brand=SP'), s.get('age=create&brand=SP')]);
  const c = await s.get('age=create&brand=SP');
  same([a.reportId, b.reportId, c.reportId], ['R1', 'R1', 'R1']);
  same([a, b].map(x => x.shared ?? false).sort(), [false, true]);
  same([a.at === b.at, c.shared, c.at, Object.keys(c)], [true, true, a.at, ['ok', 'reportId', 'brand', 'at', 'shared']]);
  assert.ok(Date.parse(c.at) >= t0 && Date.parse(c.at) <= Date.now(), c.at);
  same((await s.get('age=create&brand=CPC')).reportId, 'R2');                       // the other brand has its own
  same(s.calls.filter(x => x.method === 'POST').map(x => x.brand), ['SP', 'CPC']);
  await s.get('age=poll&brand=SP&id=R1');                                            // still being built: kept
  same((await s.get('age=create&brand=SP')).reportId, 'R1');
  await s.app.close();
});

test('shared report: for 30 minutes from the ask, then a new one', async () => {
  let clock = Date.parse('2026-12-24T06:00:00Z'), n = 0;
  const cache = new ScriptCache(() => clock);
  const d = { sp: { marketplaceId_: () => MP, sp_: async () => ({ reportId: 'R' + (++n) }) }, catalog: null, fetch, log: { info: () => undefined } } as unknown as InventoryDeps;
  const ask = () => ageCreateShared(d, cache, 'SP', () => clock);
  same(AGE_SHARE_S, 1800);
  same(await ask(), { ok: true, reportId: 'R1', brand: 'SP', at: '2026-12-24T06:00:00.000Z' });
  clock += 29 * 60_000;
  same(await ask(), { ok: true, reportId: 'R1', brand: 'SP', at: '2026-12-24T06:00:00.000Z', shared: true });
  clock += 60_000;                                                                    // being handed out does not make it last longer
  same(await ask(), { ok: true, reportId: 'R2', brand: 'SP', at: '2026-12-24T06:30:00.000Z' });
});

test('shared report: an ask that failed is not kept; a dead or unreadable report is forgotten; "slow down" and another report\'s end are not a reason to', async () => {
  let n = 0, fail = true, state: { status?: number; json: unknown } = { json: { processingStatus: 'FATAL' } };
  const s = await invServer(r => {
    if (r.method === 'POST') return fail ? { status: 429, json: errorsBody('QuotaExceeded', 'You exceeded your quota') } : { status: 202, json: { reportId: 'R429-' + (++n) } };
    return state;
  });
  const [x, y] = await Promise.all([s.get('age=create&brand=SP'), s.get('age=create&brand=SP')]);
  same([x.ok, y.ok, x.error === y.error, x.shared], [false, false, true, undefined]);
  assert.equal(s.calls.length, 1, 'two asks at once that Amazon refuses are one request');
  fail = false;
  const id = async () => (await s.get('age=create&brand=SP')).reportId as string;
  same(await id(), 'R429-1');
  state = { status: 429, json: errorsBody('QuotaExceeded', 'You exceeded your quota') };
  same((await s.get('age=poll&brand=SP&id=R429-1')).ok, false);
  same(await id(), 'R429-1');                                                        // busy: the report itself is fine
  state = { json: { processingStatus: 'FATAL' } };
  same((await s.get('age=poll&brand=SP&id=OLD')).status, 'FATAL');
  same(await id(), 'R429-1');                                                        // another report's end
  same((await s.get('age=poll&brand=SP&id=R429-1')).status, 'FATAL');
  same(await id(), 'R429-2');
  state = { status: 404, json: errorsBody('NotFound', 'no such report') };
  same((await s.get('age=poll&brand=SP&id=R429-2')).ok, false);                      // (the digits 429 in its id are not a "slow down")
  same(await id(), 'R429-3');
  await s.app.close();
});

test('shared report: one that came back with no rows is not handed out again; one with rows is', async () => {
  let n = 0;
  const s = await invServer(r => {
    if (r.method === 'POST') return { status: 202, json: { reportId: 'R' + (++n) } };
    const id = r.path.split('/').pop()!;
    if (r.path.startsWith(REPORTS + '/')) return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC-' + id } };
    return { json: { url: 'https://tortuga.example/' + id, compressionAlgorithm: 'GZIP' } };
  }, { files: {
    'https://tortuga.example/DOC-R1': { bytes: gzipSync('sku\tavailable\n') },
    'https://tortuga.example/DOC-R2': { bytes: gzipSync('sku\tavailable\nA-1\t5\n') },
  } });
  const id = async () => (await s.get('age=create&brand=SP')).reportId as string;
  const rows = async (r: string) => { const p = await s.get('age=poll&brand=SP&id=' + r); return [p.ok, p.status, p.rows.length]; };
  same([await id(), await id()], ['R1', 'R1']);
  same(await rows('R1'), [true, 'done', 0]);                                         // the page says: try again in a few minutes
  same(await id(), 'R2');                                                            // …and trying again asks Amazon for a new one
  same(await rows('R1'), [true, 'done', 0]);                                         // a late look at the empty one leaves the new one alone
  same(await rows('R2'), [true, 'done', 1]);
  same(await id(), 'R2');
  await s.app.close();
});

test('shared report: age:poll without an id answers as before and forgets nothing', async () => {
  const cache = new ScriptCache();
  cache.put('age_report_SP', JSON.stringify({ id: 'R1', at: '2026-12-24T06:00:00.000Z' }), AGE_SHARE_S);
  same(await agePollShared({} as InventoryDeps, cache, 'SP', undefined), { ok: false, error: 'no report id' });
  assert.ok(cache.get('age_report_SP'));
});

/* ================================ age:poll: states and errors ================================ */

test('age:poll: missing id, in progress, FATAL, CANCELLED, Amazon errors on the report and the document', async () => {
  const s = await invServer(r => {
    const id = r.path.split('/').pop();
    if (id === 'Q') return { json: { processingStatus: 'IN_QUEUE' } };
    if (id === 'P') return { json: { processingStatus: 'IN_PROGRESS' } };
    if (id === 'F') return { json: { processingStatus: 'FATAL', reportDocumentId: 'errdoc' } };
    if (id === 'C') return { json: { processingStatus: 'CANCELLED' } };
    if (id === 'GONE') return { status: 404, json: errorsBody('NotFound', 'no report ' + 'y'.repeat(400)) };
    if (id === 'D') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC-D' } };
    if (id === 'DOC-D') return { status: 403, json: errorsBody('Unauthorized', 'denied ' + 'z'.repeat(300)) };
  });
  same(await s.get('age=poll&brand=SP'), { ok: false, error: 'no report id' });
  same(await s.get('age=poll&brand=CPC&id='), { ok: false, error: 'no report id' });
  assert.equal(s.calls.length, 0, 'no id → Amazon is not asked');
  same(await s.get('age=poll&brand=SP&id=Q'), { ok: true, status: 'processing' });
  same(await s.get('age=poll&brand=CPC&id=P'), { ok: true, status: 'processing' });
  same(await s.get('age=poll&brand=SP&id=F'), { ok: false, status: 'FATAL', error: 'Report ended as FATAL' });
  same(await s.get('age=poll&brand=CPC&id=C'), { ok: false, status: 'CANCELLED', error: 'Report ended as CANCELLED' });
  same(await s.get('age=poll&brand=SP&id=GONE'), { ok: false, error: spErr(404, REPORTS + '/GONE', errorsBody('NotFound', 'no report ' + 'y'.repeat(400))).slice(0, 300) });
  same(await s.get('age=poll&brand=CPC&id=D'), { ok: false, error: 'document: ' + spErr(403, DOCS + '/DOC-D', errorsBody('Unauthorized', 'denied ' + 'z'.repeat(300))).slice(0, 200) });
  assert.deepEqual(s.calls.filter(c => /\/(P|C|D|DOC-D)$/.test(c.path)).map(c => c.brand), ['CPC', 'CPC', 'CPC', 'CPC']);
  await s.app.close();
});

/* ================================ age:poll: DONE ================================ */

const SP_HEAD = ['snapshot-date', 'sku', 'fnsku', 'asin', 'product-name', 'available', 'inv-age-0-to-90-days', 'inv-age-91-to-180-days',
  'inv-age-365-plus-days', 'estimated-long-term-storage-cost', 'estimated-storage-cost-next-month', 'inbound-working', 'inbound-shipped',
  'inbound-received', 'afn-fulfillable-quantity'];
const LONG_NAME = 'Velvet cushion cover, set of two, 18 by 18 inches, with hidden zip, in a deep emerald green, washable';
const SP_TSV = [
  SP_HEAD.join('\t'),
  ['2026-12-07', 'SKU-1', 'X001', 'B0AGE00001', 'Pillow one', '13', '10', '5', '0', '9.99', '1.25', '2', '3', '1', '7'].join('\t'),
  ['2026-12-07', ' SKU-2 ', ' X002 ', 'B0AGE00002', LONG_NAME, '40', '100', '0', '50', '', '', '', '', '', ''].join('\t'),
  ['2026-12-07', '', 'X009', 'B0AGE00009', 'No SKU', '1', '1', '1', '1', '', '', '', '', '', ''].join('\t'),
  '',
  ['2026-12-07', 'SKU-3', '', '', '', 'n/a', '', '', '', '', '0.5', '', '', '', '0'].join('\t'),
].join('\r\n');

const catalogOf = (rows: { brand: 'SP' | 'CPC'; sku: string; parent_asin: string | null }[]) => new MemoryCatalogStore(rows);

test('age:poll DONE (Ridhi): gzipped TSV → one row per SKU, worst ageing first; parent from the catalog; afn-fulfillable over "available"; storage cost not long-term; stock on the way', async () => {
  const catalog = catalogOf([
    { brand: 'SP', sku: 'SKU-1', parent_asin: 'B0PARENT01' },
    { brand: 'SP', sku: 'SKU-2', parent_asin: null },
    { brand: 'CPC', sku: 'SKU-3', parent_asin: 'B0OTHERBRAND' },   // another brand's catalog is not used
  ]);
  const s = await invServer(r => {
    if (r.path === REPORTS + '/R1') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC1' } };
    if (r.path === DOCS + '/DOC1') return { json: { url: 'https://tortuga.example/age1', compressionAlgorithm: 'GZIP' } };
  }, { catalog, files: { 'https://tortuga.example/age1': { bytes: gzipSync(SP_TSV) } } });
  const ages = ['inv-age-0-to-90-days', 'inv-age-91-to-180-days', 'inv-age-365-plus-days'];
  same(await s.get('age=poll&brand=SP&id=R1'), {
    ok: true, status: 'done',
    rows: [
      { sku: 'SKU-2', asin: 'B0AGE00002', parent: '', fnsku: 'X002', product: LONG_NAME.slice(0, 90), available: 0, storage: 0,
        age: { 'inv-age-0-to-90-days': 100, 'inv-age-91-to-180-days': 0, 'inv-age-365-plus-days': 50 }, total: 150, inb: [0, 0, 0] },
      { sku: 'SKU-1', asin: 'B0AGE00001', parent: 'B0PARENT01', fnsku: 'X001', product: 'Pillow one', available: 7, storage: 1.25,
        age: { 'inv-age-0-to-90-days': 10, 'inv-age-91-to-180-days': 5, 'inv-age-365-plus-days': 0 }, total: 15, inb: [2, 3, 1] },
      { sku: 'SKU-3', asin: '', parent: '', fnsku: '', product: '', available: 0, storage: 0.5,
        age: { 'inv-age-0-to-90-days': 0, 'inv-age-91-to-180-days': 0, 'inv-age-365-plus-days': 0 }, total: 0, inb: [0, 0, 0] },
    ],
    ageCols: ages, storageCol: 'estimated-storage-cost-next-month', availCol: 'afn-fulfillable-quantity',
    inbCols: ['inbound-working', 'inbound-shipped', 'inbound-received'], headers: SP_HEAD, total: 3,
  });
  assert.ok(s.calls.every(c => c.brand === 'SP'));
  await s.app.close();
});

test('age:poll DONE (CPC): "GZIP" but plain text is read as it is; msku / item-name / inventory_age spellings; "available" as the fallback; any storage column; no inbound → no inb', async () => {
  const head = ['msku', 'asin', 'fn-sku', 'item-name', 'Available', 'inventory_age_0_90', 'inventory age 91 180', 'storage-type'];
  const tsv = head.join('\t') + '\n'
    + ['C-1', 'B0CPC00001', 'XC1', 'Throw', '4', '3', '1', 'Standard'].join('\t') + '\n'
    + ['C-2', 'B0CPC00002', '', 'Quilt', '9', '0', '8', 'Oversize'].join('\t') + '\n';
  const catalog = catalogOf([{ brand: 'CPC', sku: 'C-2', parent_asin: 'B0CPCPAR01' }, { brand: 'CPC', sku: '  ', parent_asin: 'B0BLANK' }]);
  const s = await invServer(r => {
    if (r.path === REPORTS + '/R2') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC2' } };
    if (r.path === DOCS + '/DOC2') return { json: { url: 'https://tortuga.example/age2', compressionAlgorithm: 'GZIP' } };
  }, { catalog, files: { 'https://tortuga.example/age2': { text: tsv } } });
  const lower = head.map(h => h.toLowerCase());
  same(await s.get('age=poll&brand=CPC&id=R2'), {
    ok: true, status: 'done',
    rows: [
      { sku: 'C-2', asin: 'B0CPC00002', parent: 'B0CPCPAR01', fnsku: '', product: 'Quilt', available: 9, storage: 0,
        age: { 'inventory_age_0_90': 0, 'inventory age 91 180': 8 }, total: 8 },
      { sku: 'C-1', asin: 'B0CPC00001', parent: '', fnsku: 'XC1', product: 'Throw', available: 4, storage: 0,
        age: { 'inventory_age_0_90': 3, 'inventory age 91 180': 1 }, total: 4 },
    ],
    ageCols: ['inventory_age_0_90', 'inventory age 91 180'], storageCol: 'storage-type', availCol: 'available',
    inbCols: [], headers: lower, total: 2,
  });
  assert.ok(s.calls.every(c => c.brand === 'CPC'));
  await s.app.close();
});

test('age:poll DONE: only one inbound column → inb keeps 0 for the others; no available column → 0; equal totals keep the report order', async () => {
  const tsv = 'seller-sku\tinv-age-0-to-90-days\tinbound-receiving\n' + 'A\t5\t2\n' + 'B\t5\t\n' + 'C\t6\t1\n';
  const s = await invServer(r => {
    if (r.path === REPORTS + '/R4') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC4' } };
    if (r.path === DOCS + '/DOC4') return { json: { url: 'https://tortuga.example/age4' } };
  }, { catalog: null, files: { 'https://tortuga.example/age4': { text: tsv } } });
  const r = await s.get('age=poll&brand=SP&id=R4');
  same(r.rows.map((x: { sku: string; available: number; inb: number[] }) => [x.sku, x.available, x.inb]), [['C', 0, [0, 0, 1]], ['A', 0, [0, 0, 2]], ['B', 0, [0, 0, 0]]]);
  same([r.availCol, r.storageCol, r.inbCols], ['', '', ['', '', 'inbound-receiving']]);
  await s.app.close();
});

test('age:poll DONE: an empty report (headers only, or nothing); an error page from the download is read as a report with no SKUs', async () => {
  const s = await invServer(r => {
    if (r.path === REPORTS + '/R5') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC5' } };
    if (r.path === DOCS + '/DOC5') return { json: { url: 'https://tortuga.example/age5', compressionAlgorithm: 'GZIP' } };
    if (r.path === REPORTS + '/R6') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC6' } };
    if (r.path === DOCS + '/DOC6') return { json: { url: 'https://tortuga.example/age6' } };
    if (r.path === REPORTS + '/R7') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC7' } };
    if (r.path === DOCS + '/DOC7') return { json: { url: 'https://tortuga.example/age7' } };
  }, { files: {
    'https://tortuga.example/age5': { bytes: gzipSync('sku\tinv-age-0-to-90-days\n') },
    'https://tortuga.example/age6': { text: '' },
    'https://tortuga.example/age7': { status: 403, text: '<?xml version="1.0"?>\n<Error><Code>AccessDenied</Code></Error>' },
  } });
  const empty = { ok: true, status: 'done', rows: [], ageCols: [], total: 0 };
  same(await s.get('age=poll&brand=SP&id=R5'), empty);
  same(await s.get('age=poll&brand=CPC&id=R6'), empty);
  same(await s.get('age=poll&brand=SP&id=R7'), { ok: true, status: 'done', rows: [], ageCols: [], storageCol: '', availCol: '', inbCols: [],
    headers: ['<?xml version="1.0"?>'], total: 0 });
  await s.app.close();
});

test('age:poll DONE: every row, also past the 3,000 Apps Script sends (total counts them too); no catalog, or a catalog that fails → parents stay blank', async () => {
  const lines = ['sku\tinv-age-0-to-90-days'];
  for (let i = 0; i < 3005; i++) lines.push('S' + i + '\t' + i);
  const tsv = lines.join('\n');
  const failing = { skuParents: async () => { throw new Error('catalog down'); } } as unknown as CatalogTable;
  for (const catalog of [null, failing]) {
    const s = await invServer(r => {
      if (r.path === REPORTS + '/R8') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC8' } };
      if (r.path === DOCS + '/DOC8') return { json: { url: 'https://tortuga.example/age8' } };
    }, { catalog, files: { 'https://tortuga.example/age8': { text: tsv } } });
    const r = await s.get('age=poll&brand=CPC&id=R8');
    assert.equal(r.rows.length, 3005);
    assert.equal(r.total, 3005);
    assert.equal(r.rows[0].sku, 'S3004');
    assert.equal(r.rows[2999].sku, 'S5');
    assert.equal(r.rows[3004].sku, 'S0');
    assert.ok(r.rows.every((x: { parent: string }) => x.parent === ''));
    // a failing catalog is noted in the request's log (Logger.log in Apps Script) and the answer still comes back
    await s.app.close();
  }
});

/* ================================ parity (tools/parity.ts) ================================ */

test('parity, batch 4: both inventory routes have 2 examples (one per brand); the report id is ignored on age:create; poll ids from PARITY_*', async () => {
  const { EXAMPLES, BATCHES, PAID, fillExample, runnable } = await import('../../tools/parity.ts');
  const { routes: all } = await import('../src/modules/inventory/index.ts');
  const routes = all.filter(r => !r.replaces.startsWith('NEW'));   // new-only (stock:get, 16 Dec): no Apps Script answer to compare
  for (const r of routes) assert.equal(EXAMPLES[r.key]?.length, 2, r.key);
  assert.deepEqual([...BATCHES['batch-4']!].sort(), routes.map(r => r.key).sort());
  for (const r of routes) {
    assert.deepEqual(EXAMPLES[r.key]!.map(ex => ex.find(w => w.startsWith('brand='))), ['brand=SP', 'brand=CPC'], r.key);
    assert.equal(PAID[r.key], undefined, r.key + ' costs nothing');
    assert.equal(runnable(r.key, {}).length, 2, r.key);
  }
  assert.deepEqual(fillExample(EXAMPLES['age:poll']![1]!, {}).missing, ['PARITY_CPC_AGE_REPORT_ID']);
  assert.deepEqual(fillExample(EXAMPLES['age:poll']![0]!, { PARITY_SP_AGE_REPORT_ID: '123' }).words, ['brand=SP', 'id=123']);
  const { readFileSync } = await import('node:fs');
  const parity = readFileSync(new URL('../../tools/parity.ts', import.meta.url), 'utf8');
  assert.match(parity, /'age:create': \['reportId', 'at', 'shared'\]/);
  const names = readFileSync(new URL('../../.env.example', import.meta.url), 'utf8');
  assert.match(names, /^PARITY_SP_AGE_REPORT_ID=$/m);
  assert.match(names, /^PARITY_CPC_AGE_REPORT_ID=$/m);
});
