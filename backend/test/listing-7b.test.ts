/* Batch 7b — Listing Health, A+ and BSR: lh:create, lh:poll, lh:content, lh:aplusasin, lh:aplusdoc, lh:bsr,
 * notify:approval — through the real door, against the stand-in Amazon (test/listing-standin.ts). Answers compared as
 * JSON text (names, order, types). No mail leaves: MAIL_OUT=0, or a fake transport. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { createDb } from '../src/core/db/supabase.ts';
import type { MailMessage } from '../src/core/gas/mail.ts';
import { MP, ROLE, errorsBody, same, server } from './listing-standin.ts';
import { SP_KNOWN_READS, guardAmazonWrite, isSpWrite, knownRead, AmazonWritesOffError } from '../src/core/amazon/writes.ts';

const sp = (code: number, path: string, json: unknown) => `SP-API ${code} on ${path} :: ${JSON.stringify(json)}`;

/** A stand-in Supabase answering sellora.catalog for catalogParents_. */
function catalogDb(rows: Record<string, { sku: string; parent_asin: string | null }[]>) {
  const asked: string[] = [];
  const f = (async (input: string | URL | Request) => {
    const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
    asked.push(url);
    const brand = /brand=eq\.([A-Z]+)/.exec(url)?.[1] ?? '';
    return new Response(JSON.stringify(rows[brand] ?? []), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { db: createDb({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_KEY: 'k' }, { fetch: f })!, asked };
}

/* ================================ lh:create + lh:poll ================================ */

test('lh:create: asks for GET_MERCHANT_LISTINGS_ALL_DATA (a report = a read, sent with AMAZON_WRITES=0); per brand; errors', async () => {
  const s = await server(r => {
    if (r.method === 'POST' && r.path === '/reports/2021-06-30/reports') {
      assert.deepEqual(r.body, { reportType: 'GET_MERCHANT_LISTINGS_ALL_DATA', marketplaceIds: [MP] });
      if (r.brand === 'SP') return { status: 202, json: { reportId: 'R-SP-1' } };
      return { json: {} };
    }
  });
  same(await s.get('lh=create&brand=SP'), { ok: true, reportId: 'R-SP-1', brand: 'SP' });
  same(await s.get('lh=create'), { ok: true, reportId: 'R-SP-1', brand: 'SP' }, );
  same(await s.get('lh=create&brand=CPC'), { ok: true, brand: 'CPC' });   // no reportId in Amazon's answer → the field is left out
  assert.deepEqual(s.calls.map(c => [c.method, c.brand]), [['POST', 'SP'], ['POST', 'SP'], ['POST', 'CPC']]);
  await s.app.close();

  const bad = await server(() => ({ status: 400, json: errorsBody('InvalidInput', 'bad marketplace') }));
  same(await bad.get('lh=create&brand=SP'), { ok: false, error: sp(400, '/reports/2021-06-30/reports', errorsBody('InvalidInput', 'bad marketplace')) });
  await bad.app.close();
  const nocreds = await server(() => undefined, { env: { CPC_CLIENT_ID: '' } });
  same(await nocreds.get('lh=create&brand=CPC'), { ok: false, error: 'CPC credentials missing in Script Properties.' });
  await nocreds.app.close();
});

const TSV = [
  'item-name\titem-description\tlisting-id\tseller-sku\tprice\tquantity\topen-date\tasin1\tfulfillment-channel\tstatus',
  'Cushion A\tdesc\tL1\tSKU-1\t24.99\t5\t2024-03-01 10:00:00 PST\tB0POLL0001\tDEFAULT\tActive',
  'Cushion B\t\tL2\tSKU-2\t\t\t2024-04-02 PDT\tB0POLL0002\tAMAZON_NA\tInactive',
  '\t\t\t\t\t\t\t\t\t',
  '',
  'Cushion C\t\tL3\t SKU-3 \t0\t0\t2024-05\tB0POLL0003\tDEFAULT\tIncomplete',
].join('\r\n');

test('lh:poll: in progress, FATAL, CANCELLED, missing id, Amazon errors', async () => {
  const s = await server(r => {
    const id = r.path.split('/').pop();
    if (id === 'Q') return { json: { processingStatus: 'IN_QUEUE' } };
    if (id === 'P') return { json: { processingStatus: 'IN_PROGRESS' } };
    if (id === 'F') return { json: { processingStatus: 'FATAL', reportDocumentId: 'errdoc' } };
    if (id === 'C') return { json: { processingStatus: 'CANCELLED' } };
    if (id === 'GONE') return { status: 404, json: errorsBody('NotFound', 'no report') };
    if (id === 'D') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC-D' } };
    if (id === 'DOC-D') return { status: 403, json: errorsBody('Unauthorized', 'denied') };
  });
  same(await s.get('lh=poll&brand=SP'), { ok: false, error: 'no report id' });
  same(await s.get('lh=poll&brand=SP&id=Q'), { ok: true, status: 'processing' });
  same(await s.get('lh=poll&brand=CPC&id=P'), { ok: true, status: 'processing' });
  same(await s.get('lh=poll&brand=SP&id=F'), { ok: false, status: 'FATAL', error: 'Report ended as FATAL' });
  same(await s.get('lh=poll&brand=CPC&id=C'), { ok: false, status: 'CANCELLED', error: 'Report ended as CANCELLED' });
  same(await s.get('lh=poll&brand=SP&id=GONE'), { ok: false, error: sp(404, '/reports/2021-06-30/reports/GONE', errorsBody('NotFound', 'no report')).slice(0, 300) });
  same(await s.get('lh=poll&brand=SP&id=D'), { ok: false, error: 'document: ' + sp(403, '/reports/2021-06-30/documents/DOC-D', errorsBody('Unauthorized', 'denied')).slice(0, 200) });
  assert.deepEqual(s.calls.filter(c => c.path.endsWith('/P') || c.path.endsWith('/C')).map(c => c.brand), ['CPC', 'CPC']);
  await s.app.close();
});

test('lh:poll DONE (SP): the gzipped TSV → one row per SKU, blank ≠ zero, the parent from the catalog, headers + sample', async () => {
  const cat = catalogDb({ SP: [{ sku: 'SKU-1', parent_asin: 'B0PARENT01' }, { sku: ' ', parent_asin: 'X' }] });
  const s = await server(r => {
    if (r.path === '/reports/2021-06-30/reports/R1') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC1' } };
    if (r.path === '/reports/2021-06-30/documents/DOC1') return { json: { url: 'https://tortuga.example/doc1', compressionAlgorithm: 'GZIP' } };
  }, { db: cat.db, files: { 'https://tortuga.example/doc1': { bytes: gzipSync(TSV) } } });
  const headers = ['item-name', 'item-description', 'listing-id', 'seller-sku', 'price', 'quantity', 'open-date', 'asin1', 'fulfillment-channel', 'status'];
  same(await s.get('lh=poll&brand=SP&id=R1'), {
    ok: true, status: 'done',
    rows: [
      { sku: 'SKU-1', asin: 'B0POLL0001', parent: 'B0PARENT01', title: 'Cushion A', price: 24.99, qty: 5, status: 'Active', channel: 'DEFAULT', opened: '2024-03-01' },
      { sku: 'SKU-2', asin: 'B0POLL0002', parent: '', title: 'Cushion B', price: null, qty: null, status: 'Inactive', channel: 'AMAZON_NA', opened: '2024-04-02' },
      { sku: 'SKU-3', asin: 'B0POLL0003', parent: '', title: 'Cushion C', price: 0, qty: 0, status: 'Incomplete', channel: 'DEFAULT', opened: '2024-05' },
    ],
    total: 3, headers,
    sample: { 'item-name': 'Cushion A', 'item-description': 'desc', 'listing-id': 'L1', 'seller-sku': 'SKU-1', price: '24.99', quantity: '5',
      'open-date': '2024-03-01 10:00:00 PST', asin1: 'B0POLL0001', 'fulfillment-channel': 'DEFAULT', status: 'Active' },
    withPrice: 2, withQty: 2,
  });
  assert.match(cat.asked[0]!, /\/rest\/v1\/catalog\?select=sku,parent_asin&brand=eq\.SP/);
  await s.app.close();
});

test('lh:poll DONE (CPC): "GZIP" but plain text is read as it is; an empty report; other column spellings', async () => {
  const tsv2 = 'sku\tasin\tproduct-name\titem-price\tafn-fulfillable-quantity\tlisting-status\topen_date\n'
    + 'C-1\tB0CPC00001\tThrow\t9.5\t12\tActive\t2025-01-01\n';
  const s = await server(r => {
    if (r.path === '/reports/2021-06-30/reports/R2') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC2' } };
    if (r.path === '/reports/2021-06-30/documents/DOC2') return { json: { url: 'https://tortuga.example/doc2', compressionAlgorithm: 'GZIP' } };
    if (r.path === '/reports/2021-06-30/reports/R3') return { json: { processingStatus: 'DONE', reportDocumentId: 'DOC3' } };
    if (r.path === '/reports/2021-06-30/documents/DOC3') return { json: { url: 'https://tortuga.example/doc3' } };
  }, { files: { 'https://tortuga.example/doc2': { text: tsv2 }, 'https://tortuga.example/doc3': { text: 'seller-sku\tprice\n' } } });
  const r = await s.get('lh=poll&brand=CPC&id=R2');
  same(r.rows, [{ sku: 'C-1', asin: 'B0CPC00001', parent: '', title: 'Throw', price: 9.5, qty: 12, status: 'Active', channel: '', opened: '2025-01-01' }]);
  same([r.total, r.withPrice, r.withQty], [1, 1, 1]);
  same(await s.get('lh=poll&brand=SP&id=R3'), { ok: true, status: 'done', rows: [], total: 0 });
  assert.ok(s.calls.filter(c => c.path.includes('R2') || c.path.includes('DOC2')).every(c => c.brand === 'CPC'));
  await s.app.close();
});

/* ================================ lh:content ================================ */

test('lh:content: title, distinct image variants, bullets, description length, brand; missing ASINs; 429 retried; errors', async () => {
  let tries = 0;
  const s = await server(r => {
    if (r.path === `/catalog/2022-04-01/items?marketplaceIds=${MP}&identifiers=B0C1,B0C2,B0C3&identifiersType=ASIN&pageSize=20&includedData=summaries,attributes,images`) {
      if (tries++ === 0) return { status: 429, json: errorsBody('QuotaExceeded', 'slow down') };
      return { json: { items: [
        { asin: 'B0C1', summaries: [{ itemName: 'Title one', brandName: 'Ridhi' }],
          attributes: { bullet_point: [{ value: 'a' }, { value: '  ' }, { value: 'b' }, null], product_description: [{ value: 'desc12' }] },
          images: [{ images: [{ variant: 'MAIN' }, { variant: 'MAIN' }, { variant: 'PT01' }, {}] }] },
        { asin: 'B0C2', attributes: { item_name: [{ value: 'From attr' }], brand: [{ language_tag: 'en_US' }], product_description: [{}] } },
      ] } };
    }
    if (r.brand === 'CPC' && r.path.includes('identifiers=B0X')) return { json: {} };
    if (r.path.includes('identifiers=BAD')) return { status: 400, json: errorsBody('InvalidInput', 'bad asin') };
  });
  same(await s.get('lh=content&brand=SP&asins=B0C1,%20B0C2,,B0C3'), {
    ok: true,
    content: {
      B0C1: { title: 'Title one', titleLen: 9, images: 2, bullets: 2, descLen: 6, brand: 'Ridhi' },
      // attrVal_ hands back the ENTRY when it has no value: the description counts "[object Object]" (15) and the brand is the entry
      B0C2: { title: 'From attr', titleLen: 9, images: 0, bullets: 0, descLen: 15, brand: { language_tag: 'en_US' } },
    },
    missing: ['B0C3'],
  });
  same(await s.get('lh=content&brand=CPC&asins=B0X'), { ok: true, content: {}, missing: ['B0X'] });
  same(await s.get('lh=content&brand=SP&asins=,'), { ok: false, error: 'no asins' });
  const path = `/catalog/2022-04-01/items?marketplaceIds=${MP}&identifiers=BAD&identifiersType=ASIN&pageSize=20&includedData=summaries,attributes,images`;
  same(await s.get('lh=content&brand=SP&asins=BAD'), { ok: false, error: sp(400, path, errorsBody('InvalidInput', 'bad asin')).slice(0, 300) });
  assert.equal(s.calls.find(c => c.path.includes('B0X'))!.brand, 'CPC');
  await s.app.close();
});

/* ================================ lh:bsr ================================ */

test('lh:bsr: main (department) and sub (browse node) ranks kept apart, the smallest of each; no rank → left out; errors', async () => {
  const s = await server(r => {
    if (r.path === `/catalog/2022-04-01/items?marketplaceIds=${MP}&identifiers=B0R1,B0R2,B0R3&identifiersType=ASIN&pageSize=20&includedData=salesRanks,summaries`) return { json: { items: [
      { asin: 'B0R1', salesRanks: [{ displayGroupRanks: [{ rank: 13206, title: 'Home & Kitchen' }],
        classificationRanks: [{ rank: '109', title: 'Throw Pillow Covers' }, { rank: 500, title: 'Pillows' }, { rank: 0, title: 'zero' }] }] },
      { asin: 'B0R2', salesRanks: [{}] },
      { asin: 'B0R3', salesRanks: [{ classificationRanks: [{ rank: 7, classificationId: '1234' }] }] },
    ] } };
    if (r.brand === 'CPC') return { json: { items: [] } };
    if (r.path.includes('identifiers=BAD')) return { status: 500, text: 'oops' };
  });
  same(await s.get('lh=bsr&brand=SP&asins=B0R1,B0R2,B0R3'), { ok: true, map: {
    B0R1: { rank: 13206, cat: 'Home & Kitchen', sub: 109, subCat: 'Throw Pillow Covers' },
    B0R3: { rank: 0, cat: '', sub: 7, subCat: '1234' },
  } });
  same(await s.get('lh=bsr&brand=CPC&asins=B0R1'), { ok: true, map: {} });
  same(await s.get('lh=bsr&brand=SP'), { ok: false, error: 'no asins' });
  same(await s.get('lh=bsr&brand=SP&asins=BAD'), { ok: false, error: `SP-API 500 on /catalog/2022-04-01/items?marketplaceIds=${MP}&identifiers=BAD&identifiersType=ASIN&pageSize=20&includedData=salesRanks,summaries :: oops` });
  await s.app.close();
});

/* ================================ lh:aplusasin ================================ */

test('lh:aplusasin: live A+ per ASIN (publish records), at most 10; a failed lookup is left out; 403 = role missing; 3 errors kept', async () => {
  const s = await server(r => {
    const asin = /asin=([^&]+)/.exec(r.path)?.[1] ?? '';
    assert.ok(r.path.startsWith(`/aplus/2020-11-01/contentPublishRecords?marketplaceId=${MP}&asin=`));
    if (asin === 'A1') return { json: { publishRecordList: [{ contentReferenceKey: 'k' }] } };
    if (asin === 'A2') return { json: { publishRecordList: [] } };
    if (asin === 'A3') return { json: {} };
    if (/^E/.test(asin)) return { status: 403, json: errorsBody('Unauthorized', 'Access to requested resource is denied.') };
    if (asin === 'S5') return { status: 500, text: 'down' };
    return { json: { publishRecordList: [] } };
  });
  const many = ['A1', 'A2', 'A3', 'E1', 'E2', 'E3', 'E4', 'X8', 'X9', 'X10', 'X11'].join(',');
  const err = (a: string) => (a + ': ' + `SP-API 403 on /aplus/2020-11-01/contentPublishRecords?marketplaceId=${MP}&asin=${a} :: ` + JSON.stringify(errorsBody('Unauthorized', 'Access to requested resource is denied.'))).slice(0, a.length + 2 + 120);
  same(await s.get('lh=aplusasin&brand=SP&asins=' + many), {
    ok: true, map: { A1: true, A2: false, A3: false, X8: false, X9: false, X10: false }, errors: [err('E1'), err('E2'), err('E3')], roleMissing: true,
  });
  assert.equal(s.calls.length, 10, 'only the first 10 are asked');
  same(await s.get('lh=aplusasin&brand=CPC&asins=S5,A1'), {
    ok: true, map: { A1: true }, errors: [`S5: SP-API 500 on /aplus/2020-11-01/contentPublishRecords?marketplaceId=${MP}&asin=S5 :: down`], roleMissing: false,
  });
  same(await s.get('lh=aplusasin&brand=SP&asins='), { ok: false, error: 'no asins' });
  assert.deepEqual([...new Set(s.calls.slice(10).map(c => c.brand))], ['CPC']);
  await s.app.close();
});

/* ================================ lh:aplusdoc ================================ */

const RECORD = {
  contentReferenceKey: 'doc/1',
  contentMetadata: { name: '  My   A+ page ', status: 'approved', badgeSet: ['standard'], updateTime: '2026-11-01T00:00:00Z', rejectionReasons: [{ message: 'Image text too small' }] },
  contentDocument: {
    name: 'Doc name', contentType: 'EBC', contentSubType: '', locale: 'en-US',
    contentModuleList: [{
      contentModuleType: 'STANDARD_HEADER_IMAGE_TEXT',
      standardHeaderImageText: {
        headline: { value: 'Headline', decoratorSet: [{ type: 'BOLD', value: 'not a text' }] },
        block: { image: { uploadDestinationId: 'up-1', altText: 'Alt   text' }, body: { textList: [{ value: 'Para 1' }, { value: '  ' }] } },
      },
    }],
  },
};
const DOC_ANSWER = {
  ok: true, key: 'doc/1', name: ' My A+ page ', status: 'APPROVED', type: 'Basic', badges: ['STANDARD'], updated: '2026-11-01T00:00:00Z',
  reasons: ['Image text too small', 'Image text too small'],     // read from the metadata, then from the whole record again
  contentType: 'EBC', subType: '', locale: 'en-US',
  modules: [{ type: 'STANDARD_HEADER_IMAGE_TEXT', texts: ['Headline', 'Para 1'], imgs: [{ id: 'up-1', alt: 'Alt text' }] }],
};
const noReadAt = (o: Record<string, unknown>) => { assert.equal(typeof o.readAt, 'number'); const rest = { ...o }; delete rest.readAt; return rest; };

test('lh:aplusdoc: one A+ document — name, status, badges, reasons, modules\' texts and pictures; with its ASINs, paged', async () => {
  const s = await server(r => {
    if (r.path === `/aplus/2020-11-01/contentDocuments/doc%2F1?marketplaceId=${MP}&includedDataSet=CONTENTS,METADATA`) return { json: { contentRecord: RECORD } };
    if (r.path === `/aplus/2020-11-01/contentDocuments/doc%2F1/asins?marketplaceId=${MP}`) return { json: { asinMetadataSet: [{ asin: 'b0aplus001' }, {}], nextPageToken: 'P/2' } };
    if (r.path === `/aplus/2020-11-01/contentDocuments/doc%2F1/asins?marketplaceId=${MP}&pageToken=P%2F2`) return { json: { asinMetadataSet: [{ asin: 'B0APLUS002' }] } };
  });
  const a = await s.get('lh=aplusdoc&brand=SP&doc=%20doc/1%20');
  same(noReadAt(a), DOC_ANSWER);
  assert.equal(Object.keys(a).at(-1), 'readAt');
  same(noReadAt(await s.get('lh=aplusdoc&brand=SP&doc=doc/1&asins=1')), { ...DOC_ANSWER, asins: ['B0APLUS001', 'B0APLUS002'] });
  assert.deepEqual(s.calls.map(c => [c.method, c.brand]), [['GET', 'SP'], ['GET', 'SP'], ['GET', 'SP'], ['GET', 'SP']]);
  await s.app.close();
});

test('lh:aplusdoc: empty record, missing key, Amazon error, an ASIN-list error (CPC), at most 20 pages', async () => {
  let pages = 0;
  const s = await server(r => {
    if (r.path.startsWith('/aplus/2020-11-01/contentDocuments/EMPTY?')) return { json: {} };
    if (r.path.startsWith('/aplus/2020-11-01/contentDocuments/GONE?')) return { status: 404, json: errorsBody('NotFound', 'no doc') };
    if (r.path.startsWith('/aplus/2020-11-01/contentDocuments/K?')) return { json: { contentRecord: {} } };
    if (r.path.startsWith('/aplus/2020-11-01/contentDocuments/K/asins')) return r.brand === 'CPC' ? { status: 403, json: errorsBody('Unauthorized', 'denied') } : (pages++, { json: { asinMetadataSet: [], nextPageToken: 'more' } });
  });
  const empty = { ok: true, key: 'EMPTY', name: '', status: '', type: '', badges: [], updated: '', reasons: [], contentType: '', subType: '', locale: '', modules: [] };
  same(noReadAt(await s.get('lh=aplusdoc&brand=SP&doc=EMPTY')), empty);
  same(await s.get('lh=aplusdoc&brand=SP'), { ok: false, error: 'no document key' });
  same(await s.get('lh=aplusdoc&brand=SP&doc=GONE'), { ok: false, status: 404, error: 'A+ document — Amazon answered 404: NotFound: no doc' });
  same(noReadAt(await s.get('lh=aplusdoc&brand=CPC&doc=K&asins=1')), { ...empty, key: 'K',
    asinsError: ('A+ ASIN list — Amazon answered 403: Unauthorized: denied' + ROLE).slice(0, 200), asins: null });
  same(noReadAt(await s.get('lh=aplusdoc&brand=SP&doc=K&asins=yes')), { ...empty, key: 'K', asins: [] });
  assert.equal(pages, 20, 'stops after 20 pages');
  await s.app.close();
});

/* ================================ notify:approval ================================ */

test('notify:approval, MAIL_OUT=0: nothing leaves, the answer is Apps Script\'s after a send, the log has the count only', async () => {
  const sent: MailMessage[] = [];
  const s = await server(() => undefined, { mailTransport: async m => { sent.push(m); } });
  same(await s.get('notify=approval&to=' + encodeURIComponent('a@x.com, bad, b@y.co,  c d@e.f') + '&subj=Approve%20me&body=please'),
    { ok: true, sent: ['a@x.com', 'b@y.co'], failed: [], quotaLeft: null });
  assert.equal(sent.length, 0, 'MAIL_OUT=0: the sender is never called');
  const lines = s.logs.filter(l => l.msg === 'mail not sent (MAIL_OUT=0)');
  assert.deepEqual(lines.map(l => l.o), [{ recipients: 1 }, { recipients: 1 }]);
  assert.ok(!JSON.stringify(s.logs).includes('a@x.com') && !JSON.stringify(s.logs).includes('Approve me'), 'no address or subject in any log');
  same(await s.get('notify=approval&to=nobody,a@b'), { ok: false, error: 'no valid recipients' });
  same(await s.get('notify=approval&brand=CPC'), { ok: false, error: 'no valid recipients' });
  const many = Array.from({ length: 25 }, (_, i) => `p${i}@x.com`).join(',');
  assert.equal((await s.get('notify=approval&to=' + many)).sent.length, 20, 'at most 20');
  assert.equal(s.calls.length, 0, 'no Amazon call');
  await s.app.close();
});

test('notify:approval, MAIL_OUT=1: the defaults and cuts; a failing address is listed; without SMTP every address fails', async () => {
  const smtp = { MAIL_OUT: '1', SMTP_HOST: 'smtp.example', SMTP_USER: 'u', SMTP_PASS: 'p', MAIL_FROM: 'from@x.com' };
  const sent: MailMessage[] = [];
  const s = await server(() => undefined, { env: smtp, mailTransport: async m => { if (m.to === 'fail@x.com') throw new Error('mailbox full'); sent.push(m); } });
  same(await s.get('notify=approval&to=a@x.com,fail@x.com&body=' + 'x'.repeat(5000)),
    { ok: true, sent: ['a@x.com'], failed: ['fail@x.com: mailbox full'], quotaLeft: null });
  same(sent.map(m => [m.to, m.subject, m.body!.length, (m as { from?: string }).from]), [['a@x.com', 'Approval pending', 4000, 'from@x.com']]);
  same(await s.get('notify=approval&to=fail@x.com'), { ok: false, error: 'fail@x.com: mailbox full' });
  await s.app.close();

  const nosmtp = await server(() => undefined, { env: { MAIL_OUT: '1' } });
  same(await nosmtp.get('notify=approval&to=a@x.com,b@x.com'), { ok: false,
    error: 'a@x.com: Mail cannot be sent: not set: SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM. | b@x.com: Mail cannot be sent: not set: SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM.' });
  await nosmtp.app.close();
});

/* ================================ lh:aplus is not ported ================================ */

test('lh:aplus is not ported (to retire): 501 "not ported yet"', async () => {
  const s = await server(() => undefined);
  const r = await s.app.inject({ method: 'GET', url: '/exec?key=k&lh=aplus&brand=SP' });
  assert.equal(r.statusCode, 501);
  same(r.json(), { ok: false, error: 'not ported yet' });
  assert.equal(s.calls.length, 0);
  await s.app.close();
});

/* ================================ the known reads (core/amazon/writes.ts) ================================ */

/** Each known read: a real call of the code, and the nearest call that DOES change Amazon (still refused). */
const KNOWN: Record<string, { read: [string, string]; write: [string, string] }> = {
  'createReport': { read: ['POST', '/reports/2021-06-30/reports'], write: ['POST', '/reports/2021-06-30/schedules'] },          // createReportSchedule
  'getReport': { read: ['GET', '/reports/2021-06-30/reports/R-123'], write: ['DELETE', '/reports/2021-06-30/reports/R-123'] },   // cancelReport
  'getReportDocument': { read: ['GET', '/reports/2021-06-30/documents/amzn1.doc.X'], write: ['DELETE', '/reports/2021-06-30/schedules/S1'] },
  'searchContentPublishRecords (A+)': { read: ['GET', `/aplus/2020-11-01/contentPublishRecords?marketplaceId=${MP}&asin=B0X`],
    write: ['POST', `/aplus/2020-11-01/contentDocuments?marketplaceId=${MP}`] },                                                    // createContentDocument
  'getContentDocument (A+)': { read: ['GET', `/aplus/2020-11-01/contentDocuments/doc%2F1?marketplaceId=${MP}&includedDataSet=CONTENTS,METADATA`],
    write: ['POST', `/aplus/2020-11-01/contentDocuments/doc%2F1?marketplaceId=${MP}`] },                                            // updateContentDocument
  'listContentDocumentAsinRelations (A+)': { read: ['GET', `/aplus/2020-11-01/contentDocuments/doc%2F1/asins?marketplaceId=${MP}&pageToken=P`],
    write: ['POST', `/aplus/2020-11-01/contentDocuments/doc%2F1/asins?marketplaceId=${MP}`] },                                      // postContentDocumentAsinRelations
  // batch 7c: listing:review reads the catalog item (the Catalog API has no write; the nearest change is a listing PATCH)
  'getCatalogItem': { read: ['GET', `/catalog/2022-04-01/items/B0REVIEW01?marketplaceIds=${MP}&includedData=summaries,attributes,images,salesRanks`],
    write: ['PATCH', `/listings/2021-08-01/items/SELLERSP/SKU-1?marketplaceIds=${MP}`] },
  // batch 3: the research reads (?asin=, ?children=, ?research=). Neither API can change anything; the nearest changes are a
  // listing PUT (a new listing), a price PATCH, and a feed.
  'searchCatalogItems': { read: ['GET', `/catalog/2022-04-01/items?marketplaceIds=${MP}&keywords=pillow%20cover&pageSize=20&includedData=summaries`],
    write: ['PUT', `/listings/2021-08-01/items/SELLERSP/SKU-1?marketplaceIds=${MP}`] },
  'getItemOffers': { read: ['GET', `/products/pricing/v0/items/B0X0000001/offers?MarketplaceId=${MP}&ItemCondition=New`],
    write: ['PATCH', `/listings/2021-08-01/items/SELLERSP/SKU-1?marketplaceIds=${MP}`] },
  'getMyFeesEstimateForASIN': { read: ['POST', '/products/fees/v0/items/B0X0000001/feesEstimate'],
    write: ['POST', '/feeds/2021-06-30/feeds'] },
  'getItemOffersBatch': { read: ['POST', '/batches/products/pricing/v0/itemOffers'],
    write: ['POST', '/feeds/2021-06-30/documents'] },
  // batch 5 (live:yoy, live:range)
  'getOrderMetrics': { read: ['GET', `/sales/v1/orderMetrics?marketplaceIds=${MP}&interval=a--b&granularity=Hour&granularityTimeZone=US%2FPacific`],
    write: ['PUT', `/listings/2021-08-01/items/SELLERSP/SKU-1?marketplaceIds=${MP}`] },
  // batch 10: the "is this SKU new?" read (its write twin: deleteListingsItem), and Amazon's CHECK of a change — the write is
  // THE SAME CALL without mode=VALIDATION_PREVIEW
  'getListingsItem': { read: ['GET', `/listings/2021-08-01/items/SELLERSP/NEW-1?marketplaceIds=${MP}&includedData=summaries`],
    write: ['DELETE', `/listings/2021-08-01/items/SELLERSP/NEW-1?marketplaceIds=${MP}`] },
  'patchListingsItem (mode=VALIDATION_PREVIEW)': { read: ['PATCH', `/listings/2021-08-01/items/SELLERSP/SKU%2F1?marketplaceIds=${MP}&includedData=issues&mode=VALIDATION_PREVIEW`],
    write: ['PATCH', `/listings/2021-08-01/items/SELLERSP/SKU%2F1?marketplaceIds=${MP}&includedData=issues`] },
  'putListingsItem (mode=VALIDATION_PREVIEW)': { read: ['PUT', `/listings/2021-08-01/items/SELLERCPC/NEW-1?marketplaceIds=${MP}&includedData=issues&mode=VALIDATION_PREVIEW`],
    write: ['PUT', `/listings/2021-08-01/items/SELLERCPC/NEW-1?marketplaceIds=${MP}&includedData=issues`] },
  // batch 14 (Vishesh, the reimbursement caches; tested again in reimb-14-jobs.test.ts): FBA inbound v0 shipments and items.
  // Their write twins: updateInboundShipment (PUT), createInboundShipment (POST), putTransportDetails (PUT)
  'getShipments': { read: ['GET', `/fba/inbound/v0/shipments?MarketplaceId=${MP}&QueryType=DATE_RANGE&ShipmentStatusList=CLOSED&LastUpdatedAfter=2026-01-01T00%3A00%3A00.000Z`],
    write: ['PUT', `/fba/inbound/v0/shipments/FBA15ABC?MarketplaceId=${MP}`] },
  'getShipmentItemsByShipmentId': { read: ['GET', `/fba/inbound/v0/shipments/FBA15ABC/items?MarketplaceId=${MP}`],
    write: ['POST', '/fba/inbound/v0/shipments/FBA15ABC'] },
  'getShipmentItems': { read: ['GET', `/fba/inbound/v0/shipmentItems?MarketplaceId=${MP}&QueryType=NEXT_TOKEN&NextToken=abc`],
    write: ['PUT', '/fba/inbound/v0/shipments/FBA15ABC/transport'] },
  // batch 12a-3 (Vishesh, lmTick; tested again in listing-12a-3.test.ts): up to 20 of a seller's listings by SKU. A listing
  // changes one at a time (…/items/{sellerId}/{sku}): its nearest write is a listing PATCH
  'searchListingsItems': { read: ['GET', `/listings/2021-08-01/items/SELLERSP?marketplaceIds=${MP}&identifiers=SKU-1,SKU-2&identifiersType=SKU&pageSize=20&includedData=summaries,attributes,issues`],
    write: ['PATCH', `/listings/2021-08-01/items/SELLERSP/SKU-1?marketplaceIds=${MP}`] },
  // batch 12a-5 (Vishesh, lmTick's A+ read; tested again in listing-12a-5.test.ts): every A+ document, paged. The same path
  // with POST makes a new document (createContentDocument)
  'searchContentDocuments (A+)': { read: ['GET', `/aplus/2020-11-01/contentDocuments?marketplaceId=${MP}&pageToken=t%2F2`],
    write: ['POST', `/aplus/2020-11-01/contentDocuments?marketplaceId=${MP}`] },
  // the hourly copy, STOCK_SOURCE=amazon (core/erp/stock-amazon.ts): FBA stock with details, AWD stock and inbound shipments
  'getInventorySummaries': { read: ['GET', `/fba/inventory/v1/summaries?details=true&granularityType=Marketplace&granularityId=${MP}&marketplaceIds=${MP}&nextToken=a%2Fb`],
    write: ['POST', `/fba/inventory/v1/summaries?marketplaceIds=${MP}`] },
  'listInventory (AWD)': { read: ['GET', '/awd/2024-05-09/inventory?details=SHOW&maxResults=200&nextToken=t1'],
    write: ['PUT', '/awd/2024-05-09/inventory'] },
  'listInboundShipments (AWD)': { read: ['GET', '/awd/2024-05-09/inboundShipments?maxResults=200&sortBy=UPDATED_AT&sortOrder=DESCENDING'],
    write: ['POST', '/awd/2024-05-09/inboundShipments'] },
  'getInboundShipment (AWD)': { read: ['GET', '/awd/2024-05-09/inboundShipments/STAR-ABC123?skuQuantities=SHOW'],
    write: ['PUT', '/awd/2024-05-09/inboundShipments/STAR-ABC123'] },
};

test('known reads: exactly the report / A+ calls of batch 7b, the catalog item of batch 7c, the research reads of batch 3, the order totals of batch 5, the listing read + the Amazon check of batch 10, the inbound shipments of batch 14, the listings search of batch 12a-3 and the A+ document search of batch 12a-5 are listed', () => {
  assert.deepEqual(SP_KNOWN_READS.map(r => r.name), Object.keys(KNOWN));
});

for (const [name, { read, write }] of Object.entries(KNOWN)) {
  test(`known read "${name}": not a write, passes with AMAZON_WRITES=0; ${write[0]} ${write[1].split('?')[0]} is still refused`, () => {
    const warned: string[] = [];
    const log = { warn: (_o: object, msg: string) => { warned.push(msg); } };
    assert.equal(knownRead(...read), name);
    assert.equal(isSpWrite(...read), false);
    assert.doesNotThrow(() => guardAmazonWrite('SP-API', false, read[0], read[1], log));
    assert.equal(knownRead(...write), null);
    assert.equal(isSpWrite(...write), true);
    assert.throws(() => guardAmazonWrite('SP-API', false, write[0], write[1], log), AmazonWritesOffError);
    assert.deepEqual(warned, ['Amazon write refused: AMAZON_WRITES is not 1']);
  });
}
