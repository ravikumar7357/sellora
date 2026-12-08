/* Batch 14 (Vishesh): the three reimbursement caches, built from a stand-in Amazon, read back through ?cache= and through
 * THE PAGE'S OWN rbLoad (reimb-data.js, in a sandbox). NEW: nothing exists today to compare with (no parity).
 * The rules under test (modules/reimbursement/cache.ts):
 *   1 never a brand missing   2 never save empty; lines that read as 0 rows = a failure   3 at = the older brand's copy
 *   4 rows and bytes logged each run; a 50,000-row cache round-trips through the store and ?cache=. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildLedger, buildPaid } from '../src/modules/reimbursement/reports.ts';
import { buildInbound, createdFromName } from '../src/modules/reimbursement/inbound.ts';
import { buildCache } from '../src/modules/reimbursement/cache.ts';
import { isUnavailable, POLL_MS, POLL_TRIES, UNAVAILABLE_KEY } from '../src/modules/reimbursement/amazon-report.ts';
import type { LedgerRow } from '../src/modules/reimbursement/parse.ts';
import { SupabaseCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { supabaseStandIn } from './supabase-standin.ts';
import {
  LEDGER_HEAD, MP, NOW, PAID_HEAD, SIGNATURE, StandInAmazon, ledgerRow, pageCode, paidRow, plain, reimbServer, tsv, type Shipment,
} from './reimb-standin.ts';

const DAY = 86_400_000;
const at = (t: Date, days = 0) => new Date(t.getTime() + days * DAY);
const iso = (t: Date) => t.toISOString();
const page = pageCode();

const PAID_SP = tsv(PAID_HEAD, [paidRow('2026-11-20T08:12:33+00:00', '9001', 'SKU1', '12.50'), paidRow('2026-11-21T09:00:00+00:00', '9002', 'SKU2', '3.00')]);
const PAID_CPC = tsv(PAID_HEAD, [paidRow('2026-10-01T00:00:00+00:00', '8001', 'CSKU1', '5.00')]);
const PAID_CPC2 = tsv(PAID_HEAD, [paidRow('2026-10-01T00:00:00+00:00', '8001', 'CSKU1', '5.00'), paidRow('2026-12-01T00:00:00+00:00', '8002', 'CSKU2', '6.00')]);
const pageRows = (kind: string, text: string, brand: string) => plain(page.rbParseReport(kind, text, brand).rows);
const paid = (sp: string, cpc: string) => (a: { brand: string }) => ({ text: a.brand === 'SP' ? sp : cpc });

/** Builds through the runner (one job_runs row, the lease), as the timer and npm run reimb do. */
const run = (t: Awaited<ReturnType<typeof reimbServer>>, name: string, work: () => Promise<unknown>) =>
  t.services.runner.runJob(name, work as never);

test('reimbPaid: both brands → { at, d: { SP: { at, rows }, CPC: { at, rows } } }, rows = the page\'s own; one 18-month report per brand; the header, counts, rows and bytes logged; the page reads it', async () => {
  const amazon = new StandInAmazon();
  amazon.reports = paid(PAID_SP, PAID_CPC);
  const t = await reimbServer(amazon);
  const r = await run(t, 'reimbPaid', () => buildPaid(t.deps()));
  assert.equal(r.status, 'ok', r.error);
  assert.equal(r.rows, 3);
  const end = NOW.getTime() - 10 * 60_000;
  assert.deepEqual(amazon.asked.map(a => [a.brand, a.type, a.start, a.end]), ['SP', 'CPC'].map(b =>
    [b, 'GET_FBA_REIMBURSEMENTS_DATA', iso(new Date(end - 548 * DAY)), iso(new Date(end))]));
  const c = await t.get('cache=reimbPaid');
  const want = { at: iso(NOW), d: { SP: { at: iso(NOW), rows: pageRows('payouts', PAID_SP, 'SP') }, CPC: { at: iso(NOW), rows: pageRows('payouts', PAID_CPC, 'CPC') } } };
  assert.equal(JSON.stringify(c), JSON.stringify({ ok: true, name: 'reimbPaid', data: want }));   // names, order, types

  const read = t.logs.filter(l => l.msg === 'reimbursement report read');
  assert.deepEqual(read.map(l => [l.o.brand, l.o.header, l.o.lines, l.o.kept, l.o.skipped, l.o.badDate]),
    [['SP', PAID_HEAD.join('\t'), 2, 2, 0, 0], ['CPC', PAID_HEAD.join('\t'), 1, 1, 0, 0]]);
  const saved = t.logs.find(l => l.msg === 'reimbursement cache saved')!;
  assert.deepEqual(saved.o.rows, { SP: 2, CPC: 1 });
  assert.equal(saved.o.bytes, Buffer.byteLength(JSON.stringify(want)));
  assert.equal(JSON.stringify(t.logs).includes('standin-secret') || JSON.stringify(r).includes('standin-secret'), false, 'the download link\'s signature is never logged');
  assert.ok(t.fetched.every(u => u.includes(SIGNATURE)));

  // the page: backend data for both brands, every row with its brand, "read <at>"
  const pg = pageCode(p => t.get('cache=' + p.cache));
  const out = plain(await pg.rbLoad());
  assert.equal(out.source, 'backend');
  assert.deepEqual(out.have, { inbound: false, payouts: true, ledger: false });   // no payoutBrands: every brand is in it
  assert.equal(out.from.payouts, 'backend ' + iso(NOW));
  assert.deepEqual(out.payouts, [...want.d.SP.rows, ...want.d.CPC.rows]);
  assert.equal(out.asOf, '2026-11-21');
});

test('NEVER A BRAND MISSING: CPC failing with no good copy → nothing saved (the page keeps the uploads), the run fails naming CPC; later CPC keeps its last copy (kept_old) and `at` is the OLDER brand\'s', async () => {
  const amazon = new StandInAmazon();
  amazon.reports = a => (a.brand === 'SP' ? { text: PAID_SP } : { status: 'FATAL' });
  const t = await reimbServer(amazon);
  const r1 = await run(t, 'reimbPaid', () => buildPaid(t.deps()));
  assert.equal(r1.status, 'failed');
  assert.match(r1.error!, /^reimbPaid not saved — CPC: Report R2 ended as FATAL\. A cache must hold every brand/);
  assert.deepEqual(await t.get('cache=reimbPaid'), { ok: false, error: 'nothing cached for "reimbPaid" yet' });
  const pg = pageCode(p => t.get('cache=' + p.cache));
  assert.equal(plain(await pg.rbLoad()).source, 'none');   // → "Connect Amazon's data" / the uploads, as today

  const t2 = new Date(NOW.getTime() + 3600_000), t3 = new Date(NOW.getTime() + 7200_000), t4 = new Date(NOW.getTime() + 10800_000);
  t.setNow(t2);
  amazon.reports = paid(PAID_SP, PAID_CPC);
  assert.equal((await run(t, 'reimbPaid', () => buildPaid(t.deps()))).status, 'ok');
  t.setNow(t3);
  amazon.reports = a => (a.brand === 'SP' ? { text: PAID_SP } : { status: 'FATAL' });
  const r3 = await run(t, 'reimbPaid', () => buildPaid(t.deps()));
  assert.equal(r3.status, 'kept_old');
  let d = (await t.get('cache=reimbPaid')).data;
  assert.deepEqual([d.at, d.d.SP.at, d.d.CPC.at], [iso(t2), iso(t3), iso(t2)]);
  assert.deepEqual(d.d.CPC.rows, pageRows('payouts', PAID_CPC, 'CPC'));
  assert.ok(t.logs.some(l => l.level === 'warn' && l.msg === 'reimbursement cache: this brand keeps its last good copy' && l.o.brand === 'CPC' && l.o.keptFrom === iso(t2)));
  t.setNow(t4);
  amazon.reports = a => (a.brand === 'CPC' ? { text: PAID_CPC2 } : { status: 'FATAL' });
  assert.equal((await run(t, 'reimbPaid', () => buildPaid(t.deps()))).status, 'kept_old');
  d = (await t.get('cache=reimbPaid')).data;
  assert.deepEqual([d.at, d.d.SP.at, d.d.CPC.at, d.d.CPC.rows.length], [iso(t3), iso(t3), iso(t4), 2]);
});

test('--brand SP: CPC is not asked and keeps its copy (`at` = CPC\'s); with no CPC copy yet, nothing is saved', async () => {
  const amazon = new StandInAmazon();
  amazon.reports = paid(PAID_SP, PAID_CPC);
  const t = await reimbServer(amazon);
  await assert.rejects(buildPaid(t.deps(), { brands: ['SP'] }), /^Error: reimbPaid not saved — CPC: not asked this run and no good copy yet\./);
  assert.equal(await t.services.cacheDocs!.read('main', 'reimbPaid'), null);
  await buildPaid(t.deps());
  const later = at(NOW, 1);
  t.setNow(later);
  amazon.asked.length = 0;
  const r = await buildPaid(t.deps(), { brands: ['SP'] });
  assert.equal(r.keptOld, true);
  assert.deepEqual(amazon.asked.map(a => a.brand), ['SP']);
  const d = (await t.get('cache=reimbPaid')).data;
  assert.deepEqual([d.at, d.d.SP.at, d.d.CPC.at], [iso(NOW), iso(later), iso(NOW)]);
});

test('NEVER SAVE EMPTY: CANCELLED, an empty file and a header-only file are never a first copy, and never replace rows', async () => {
  for (const empty of [{ status: 'CANCELLED' as const }, { text: '' }, { text: PAID_HEAD.join('\t') + '\n' }]) {
    const amazon = new StandInAmazon();
    amazon.reports = a => (a.brand === 'SP' ? { text: PAID_SP } : empty);
    const t = await reimbServer(amazon);
    await assert.rejects(buildPaid(t.deps()), /reimbPaid not saved — CPC: no rows in Amazon's answer\./, JSON.stringify(empty));
    assert.equal(await t.services.cacheDocs!.read('main', 'reimbPaid'), null);
    amazon.reports = paid(PAID_SP, PAID_CPC);
    await buildPaid(t.deps());
    amazon.reports = a => (a.brand === 'SP' ? { text: PAID_SP } : empty);
    const r = await buildPaid(t.deps());
    assert.equal(r.keptOld, true);
    assert.deepEqual((await t.get('cache=reimbPaid')).data.d.CPC.rows, pageRows('payouts', PAID_CPC, 'CPC'));
  }
});

test('a report WITH LINES that reads as 0 rows (Amazon changed a column) is a FAILURE: its header line logged, the old copy kept, never a first copy; a missing column too', async () => {
  const badDates = tsv(PAID_HEAD, [paidRow('20.11.2026', '9001', 'SKU1', '1')]);                     // the date column changed form
  const renamed = PAID_CPC.replace('reimbursement-id', 'reimbursement-number');                   // a needed column renamed
  const onlyShipments = tsv(LEDGER_HEAD, [ledgerRow('2026-11-07', 'SKU3', 'Shipments', '113-1', -1, '')], { quoted: true });
  for (const [kind, bad, why] of [['paid', badDates, /CPC: the report has 1 lines but 0 rows were read \(has Amazon changed a column\?\)\. Header: approval-date\treimbursement-id/],
    ['paid', renamed, /CPC: Not read: this file has no "reimbursement-id" column, so it is not the Reimbursements report\. Header: approval-date\treimbursement-number/],
    ['ledger', onlyShipments, /CPC: the report has 1 lines but 0 rows were read .* Header: "Date"\t"FNSKU"/]] as const) {
    const amazon = new StandInAmazon();
    amazon.reports = a => (a.brand === 'SP' ? { text: kind === 'paid' ? PAID_SP : tsv(LEDGER_HEAD, [ledgerRow('2026-11-02', 'SKU1', 'Adjustments', '1', -1, 'M')], { quoted: true }) }
      : { text: bad });
    const t = await reimbServer(amazon);
    const build = kind === 'paid' ? buildPaid : buildLedger;
    await assert.rejects(build(t.deps()), why);
    const warn = t.logs.find(l => l.level === 'warn' && /NOT (saved|read)/.test(l.msg) && l.o.brand === 'CPC')!;
    assert.ok(warn, kind);
    assert.equal(warn.o.header, bad.split('\n')[0]);
    amazon.reports = a => ({ text: a.brand === 'SP' ? (kind === 'paid' ? PAID_SP : tsv(LEDGER_HEAD, [ledgerRow('2026-11-02', 'SKU1', 'Adjustments', '1', -1, 'M')], { quoted: true }))
      : kind === 'paid' ? PAID_CPC : tsv(LEDGER_HEAD, [ledgerRow('2026-11-03', 'CSKU1', 'Receipts', 'FBA9', 4, '')], { quoted: true }) });
    await build(t.deps());
    amazon.reports = a => (a.brand === 'SP' ? { text: kind === 'paid' ? PAID_SP : tsv(LEDGER_HEAD, [ledgerRow('2026-11-02', 'SKU1', 'Adjustments', '1', -1, 'M')], { quoted: true }) } : { text: bad });
    const r = await build(t.deps(), { full: true });
    assert.equal(r.keptOld, true);
    assert.equal(((await t.get('cache=' + (kind === 'paid' ? 'reimbPaid' : 'reimbLedger'))).data.d.CPC.rows as unknown[]).length, 1);
  }
});

test('still in progress after 45 minutes (90 checks, 30 s apart) → that brand fails and keeps its old copy', async () => {
  const amazon = new StandInAmazon();
  amazon.reports = paid(PAID_SP, PAID_CPC);
  const t = await reimbServer(amazon);
  await buildPaid(t.deps());
  amazon.reports = a => (a.brand === 'SP' ? { text: PAID_SP } : { status: 'IN_PROGRESS' });
  t.sleeps.length = 0;
  amazon.calls.length = 0;
  const r = await run(t, 'reimbPaid', () => buildPaid(t.deps()));
  assert.equal(r.status, 'kept_old');
  assert.equal(r.details && (r.details.CPC as { why: string }).why, 'report R4 still in progress after 45 minutes');
  assert.equal(amazon.calls.filter(c => c.brand === 'CPC' && c.method === 'GET').length, POLL_TRIES);
  assert.deepEqual(t.sleeps, Array(1 + POLL_TRIES).fill(POLL_MS));   // SP: one check; CPC: 90
});

test('a report type Amazon says is NOT AVAILABLE for the marketplace: logged once, the timer does not ask again, a run by hand does; never saved without that brand', async () => {
  const amazon = new StandInAmazon();
  let available = false;
  amazon.reports = a => (a.brand === 'SP' ? { text: PAID_SP } : available ? { text: PAID_CPC }
    : { createError: { status: 400, json: { errors: [{ code: 'InvalidInput', message: 'Report type GET_FBA_REIMBURSEMENTS_DATA is not supported for marketplace ' + MP + '.' }] } } });
  const t = await reimbServer(amazon);
  await assert.rejects(buildPaid(t.deps()), /CPC: Amazon says GET_FBA_REIMBURSEMENTS_DATA is not available for marketplace ATVPDKIKX0DER/);
  await assert.rejects(buildPaid(t.deps()), /CPC: Amazon said on 2026-12-08 that GET_FBA_REIMBURSEMENTS_DATA is not available for marketplace ATVPDKIKX0DER: not asked again/);
  assert.equal(t.logs.filter(l => /not available for this marketplace/.test(l.msg)).length, 1, 'logged once');
  assert.deepEqual(amazon.asked.map(a => a.brand), ['SP', 'CPC', 'SP']);   // the second run did not ask Amazon for CPC
  assert.deepEqual(JSON.parse((await t.services.props!.getProperty(UNAVAILABLE_KEY))!), { ['GET_FBA_REIMBURSEMENTS_DATA CPC ' + MP]: '2026-12-08' });
  assert.equal(await t.services.cacheDocs!.read('main', 'reimbPaid'), null);
  available = true;
  const r = await buildPaid(t.deps(), { askAgain: true });                  // npm run reimb
  assert.equal(r.keptOld, false);
  assert.deepEqual(JSON.parse((await t.services.props!.getProperty(UNAVAILABLE_KEY))!), {});
  assert.equal(isUnavailable('SP-API 400 on /reports/2021-06-30/reports :: {"errors":[{"message":"dataStartTime is not allowed for report type X: date range too long"}]}'), false);
  assert.equal(isUnavailable('SP-API 429 on /reports/2021-06-30/reports :: report type not available'), false);
  assert.equal(isUnavailable('SP-API 400 on /reports/2021-06-30/reports :: {"errors":[{"message":"Report type X is not available in marketplace A21TJRUUN4KGV"}]}'), true);
});

test('the download: zipped (GZIP) and Windows-1252 files are read as the page would read the plain UTF-8 text', async () => {
  const amazon = new StandInAmazon();
  const cafe = tsv(PAID_HEAD, [paidRow('2026-11-20T08:12:33+00:00', '9001', 'SKU1', '12.50', { 'product-name': 'Café throw' })]);
  amazon.reports = a => (a.brand === 'SP' ? { text: cafe, gzip: true } : { bytes: Buffer.from(cafe, 'latin1'), charset: 'Cp1252', gzip: true });
  const t = await reimbServer(amazon);
  await buildPaid(t.deps());
  const d = (await t.get('cache=reimbPaid')).data;
  assert.deepEqual(d.d.SP.rows, pageRows('payouts', cafe, 'SP'));
  assert.deepEqual(d.d.CPC.rows, pageRows('payouts', cafe, 'CPC'));
  assert.equal(d.d.CPC.rows[0].title, 'Café throw');
});

test('reimbLedger: the first copy reads 18 months in 92-day pieces; each night after, the last 92 days REPLACE those days, older days stay, days past 18 months go', async () => {
  const amazon = new StandInAmazon();
  const plus = (s: string, days: number) => new Date(Date.parse(s) + days * DAY).toISOString().slice(0, 10);
  const E1 = new Date(NOW.getTime() - 10 * 60_000);
  const day = (t: Date, d: number) => at(t, d).toISOString().slice(0, 10);
  let phase = 1;
  amazon.reports = a => {
    const sku = a.brand === 'SP' ? 'S' : 'C';
    if (phase === 1) {
      const rows = [ledgerRow(plus(a.start, 1), sku + a.n, 'Adjustments', 'r' + a.n, -1, 'M')];
      if (Date.parse(a.end) === E1.getTime()) rows.push(ledgerRow(day(E1, -20), sku + 'DROP', 'Adjustments', 'rd', -1, 'E', ''),
        ledgerRow(day(E1, -10), sku + 'FIX', 'Adjustments', 'rf', -2, 'M', -2), ledgerRow(day(E1, -9), sku + 'IN', 'Receipts', 'FBA1', 6, ''));
      return { text: tsv(LEDGER_HEAD, rows, { quoted: true }) };
    }
    return { text: tsv(LEDGER_HEAD, [ledgerRow(day(E1, -10), sku + 'FIX', 'Adjustments', 'rf', -2, 'M', 0), ledgerRow(day(E1, 25), sku + 'NEW', 'Adjustments', 'rn', -1, '6')], { quoted: true }) };
  };
  const t = await reimbServer(amazon);
  const r1 = await run(t, 'reimbLedger', () => buildLedger(t.deps()));
  assert.equal(r1.status, 'ok', r1.error);
  const sp1 = amazon.asked.filter(a => a.brand === 'SP');
  assert.equal(sp1.length, 6);
  assert.equal(sp1[0]!.start, iso(at(E1, -548)));
  for (let i = 1; i < 6; i++) assert.equal(sp1[i]!.start, sp1[i - 1]!.end);
  assert.equal(sp1[5]!.end, iso(E1));
  assert.ok(sp1.every(a => a.type === 'GET_LEDGER_DETAIL_VIEW_DATA'));
  let d = (await t.get('cache=reimbLedger')).data;
  assert.equal(d.d.SP.rows.length, 9);
  assert.equal(JSON.stringify(d.d.SP.rows[0]), JSON.stringify(plain(page.rbParseReport('ledger', tsv(LEDGER_HEAD, [ledgerRow(plus(sp1[0]!.start, 1), 'S0', 'Adjustments', 'r0', -1, 'M')], { quoted: true }), 'SP').rows[0])));
  assert.equal(t.logs.filter(l => l.msg === 'reimbursement report read').length, 12);
  assert.equal(r1.details!.SP && (r1.details!.SP as { window: string }).window, 'full (18 months)');

  phase = 2;
  const NOW2 = at(NOW, 30), E2 = new Date(NOW2.getTime() - 10 * 60_000);
  t.setNow(NOW2);
  amazon.asked.length = 0;
  const r2 = await run(t, 'reimbLedger', () => buildLedger(t.deps()));
  assert.equal(r2.status, 'ok', r2.error);
  assert.deepEqual(amazon.asked.map(a => [a.brand, a.start, a.end]), ['SP', 'CPC'].map(b => [b, iso(at(E2, -92)), iso(E2)]));
  d = (await t.get('cache=reimbLedger')).data;
  const skus = (b: string) => (d.d[b].rows as LedgerRow[]).map(x => x.sku);
  // S0 (past 18 months now) gone; S1…S5 (before the window) kept; SDROP (in the window, not in Amazon's new answer) gone;
  // SFIX replaced by Amazon's corrected row (unrec 0); SIN — in the window but not re-sent — gone; SNEW added
  assert.deepEqual(skus('SP'), ['S1', 'S2', 'S3', 'S4', 'S5', 'SFIX', 'SNEW']);
  assert.deepEqual(skus('CPC'), ['C7', 'C8', 'C9', 'C10', 'C11', 'CFIX', 'CNEW']);
  assert.equal((d.d.SP.rows as LedgerRow[]).find(x => x.sku === 'SFIX')!.unrec, 0);
  assert.equal((d.d.SP.rows as LedgerRow[]).find(x => x.sku === 'SNEW')!.kind, 'damaged');
  assert.equal(r2.details!.SP && (r2.details!.SP as { window: string }).window, 'the last 92 days');
});

/* ---------------- reimbInbound ---------------- */

const SHIP_SP: Shipment[] = [
  { ShipmentId: 'FBA1', ShipmentName: 'FBA STA (11/20/2026 10:15)-ABE8', ShipmentStatus: 'CLOSED', DestinationFulfillmentCenterId: 'ABE8', items: [
    { ShipmentId: 'FBA1', SellerSKU: 'SKU1', FulfillmentNetworkSKU: 'X001', QuantityShipped: 10, QuantityReceived: 8, QuantityInCase: 0 },
    { ShipmentId: 'FBA1', SellerSKU: 'SKU2', FulfillmentNetworkSKU: 'X002', QuantityShipped: 5, QuantityReceived: 5, QuantityInCase: 0 },
    { ShipmentId: 'FBA1', SellerSKU: 'SKU9', QuantityShipped: 2, QuantityInCase: 0 }] },
  { ShipmentId: 'FBA2', ShipmentName: 'Spring restock', ShipmentStatus: 'receiving', DestinationFulfillmentCenterId: 'MDW2', items: [
    { ShipmentId: 'FBA2', SellerSKU: 'SKU1', FulfillmentNetworkSKU: 'X001', QuantityShipped: 4, QuantityReceived: 1 }] },
  { ShipmentId: 'FBA3', ShipmentStatus: 'CANCELLED', items: [] },
];
const SHIP_CPC: Shipment[] = [{ ShipmentId: 'FBAC1', ShipmentName: 'FBA (12/01/2026 09:00)', ShipmentStatus: 'WORKING', DestinationFulfillmentCenterId: 'LGB8', items: [
  { ShipmentId: 'FBAC1', SellerSKU: 'CSKU1', FulfillmentNetworkSKU: 'XC1', QuantityShipped: 3, QuantityReceived: 0 }] }];
const CATALOG = [
  { brand: 'SP' as const, sku: 'SKU1', asin: 'B0SKU1', title: 'Pillow 1', fnsku: 'X001' },
  { brand: 'SP' as const, sku: 'SKU9', asin: 'B0SKU9', title: 'Throw 9', fnsku: 'X009' },
  { brand: 'CPC' as const, sku: 'CSKU1', asin: 'B0CSKU1', title: 'Curtain 1', fnsku: 'XC1' },
];

test('reimbInbound: pages of shipments and of items, the page\'s own shape, ASIN and title from the catalog store, createdAt from Amazon\'s default name, every status kept', async () => {
  const amazon = new StandInAmazon();
  amazon.shipments = { SP: SHIP_SP, CPC: SHIP_CPC };
  const t = await reimbServer(amazon, { catalog: CATALOG });
  const r = await run(t, 'reimbInbound', () => buildInbound(t.deps()));
  assert.equal(r.status, 'ok', r.error);
  const sp = amazon.calls.filter(c => c.brand === 'SP').map(c => c.path);
  const after = encodeURIComponent(iso(at(NOW, -548))), before = encodeURIComponent(iso(NOW));
  assert.deepEqual(sp, [
    `/fba/inbound/v0/shipments?MarketplaceId=${MP}&QueryType=DATE_RANGE&ShipmentStatusList=WORKING,READY_TO_SHIP,SHIPPED,RECEIVING,IN_TRANSIT,DELIVERED,CHECKED_IN,CANCELLED,DELETED,CLOSED,ERROR&LastUpdatedAfter=${after}&LastUpdatedBefore=${before}`,
    `/fba/inbound/v0/shipments?MarketplaceId=${MP}&QueryType=NEXT_TOKEN&NextToken=S%3A2`,
    `/fba/inbound/v0/shipments/FBA1/items?MarketplaceId=${MP}`,
    `/fba/inbound/v0/shipmentItems?MarketplaceId=${MP}&QueryType=NEXT_TOKEN&NextToken=IFBA1%3A2`,
    `/fba/inbound/v0/shipments/FBA2/items?MarketplaceId=${MP}`,
    `/fba/inbound/v0/shipments/FBA3/items?MarketplaceId=${MP}`,
  ]);
  assert.deepEqual(t.sleeps, [600, 300, 300, 300, 300, 300]);   // as the ERP paces them
  const d = (await t.get('cache=reimbInbound')).data;
  // the page's rbInboundShipments, from upload rows with the same facts: the SAME JSON (names, order, types)
  const up = (s: string, name: string, status: string, createdAt: string, fc: string, sku: string, fnsku: string, asin: string, title: string, shipped: number, received: number | null) =>
    ({ brand: 'SP', shipmentId: s, name, status, createdAt, closedAt: '', deliveredAt: '', date: '', sku, fnsku, asin, title, shipped, received, carrier: '', tracking: [], fc });
  const want = plain(page.rbInboundShipments([
    up('FBA1', 'FBA STA (11/20/2026 10:15)-ABE8', 'CLOSED', '2026-11-20', 'ABE8', 'SKU1', 'X001', 'B0SKU1', 'Pillow 1', 10, 8),
    up('FBA1', 'FBA STA (11/20/2026 10:15)-ABE8', 'CLOSED', '2026-11-20', 'ABE8', 'SKU2', 'X002', '', '', 5, 5),
    up('FBA1', 'FBA STA (11/20/2026 10:15)-ABE8', 'CLOSED', '2026-11-20', 'ABE8', 'SKU9', 'X009', 'B0SKU9', 'Throw 9', 2, null),
    up('FBA2', 'Spring restock', 'RECEIVING', '', 'MDW2', 'SKU1', 'X001', 'B0SKU1', 'Pillow 1', 4, 1),
  ]));
  assert.equal(JSON.stringify(d.d.SP.rows.slice(0, 2)), JSON.stringify(want));
  assert.deepEqual(d.d.SP.rows[2], { brand: 'SP', shipmentId: 'FBA3', name: 'FBA3', status: 'CANCELLED', createdAt: null, deliveredAt: null, closedAt: null,
    carrier: '', tracking: [], fc: '', items: [] });
  assert.deepEqual(d.d.CPC.rows[0].items, [{ sku: 'CSKU1', fnsku: 'XC1', asin: 'B0CSKU1', title: 'Curtain 1', shipped: 3, received: 0 }]);
  assert.equal(d.d.CPC.rows[0].createdAt, '2026-12-01');
  assert.deepEqual([createdFromName('FBA STA (11/20/2026 10:15)-X'), createdFromName('FBA (1/2/2026)'), createdFromName('Spring')], ['2026-11-20', '2026-01-02', null]);

  // the page: shipments with the ledger's Receipts folded in (rbInboundRecv), Shipments no longer shows "connect"
  const pg = pageCode(p => t.get('cache=' + p.cache));
  const out = plain(await pg.rbLoad());
  assert.equal(out.have.inbound, true);
  assert.equal(out.inbound.length, 4);
  assert.deepEqual(out.inbound[0].items[0], { sku: 'SKU1', fnsku: 'X001', asin: 'B0SKU1', title: 'Pillow 1', shipped: 10, received: 8, recvExport: 8, recvLedger: null, foundLater: 0 });
});

test('reimbInbound each night: shipments changed in the last 30 days replace theirs, the rest stay, over 18 months go; a failing shipment keeps the brand\'s old copy; no shipments at all is never a first copy', async () => {
  const amazon = new StandInAmazon();
  amazon.shipments = { SP: SHIP_SP, CPC: SHIP_CPC };
  const t = await reimbServer(amazon, { catalog: CATALOG });
  await buildInbound(t.deps());
  const N2 = at(NOW, 1);
  t.setNow(N2);
  amazon.calls.length = 0;
  amazon.shipments = { SP: [
    { ...SHIP_SP[1]!, ShipmentStatus: 'CLOSED', items: [{ SellerSKU: 'SKU1', FulfillmentNetworkSKU: 'X001', QuantityShipped: 4, QuantityReceived: 3 }] },
    { ShipmentId: 'FBA4', ShipmentName: 'FBA STA (12/05/2026 08:00)-X', ShipmentStatus: 'SHIPPED', items: [{ SellerSKU: 'SKU2', QuantityShipped: 7 }] },
    { ShipmentId: 'FBA5', ShipmentName: 'FBA (01/02/2025 09:00)', ShipmentStatus: 'CLOSED', items: [{ SellerSKU: 'SKU2', QuantityShipped: 1 }] },
  ], CPC: [] };
  const r = await run(t, 'reimbInbound', () => buildInbound(t.deps()));
  assert.equal(r.status, 'ok', r.error);
  assert.match(amazon.calls[0]!.path, new RegExp('LastUpdatedAfter=' + encodeURIComponent(iso(at(N2, -30))).replace(/[.]/g, '\\.') + '&'));
  let d = (await t.get('cache=reimbInbound')).data;
  assert.deepEqual(d.d.SP.rows.map((s: { shipmentId: string; status: string }) => s.shipmentId + ' ' + s.status), ['FBA1 CLOSED', 'FBA2 CLOSED', 'FBA3 CANCELLED', 'FBA4 SHIPPED']);
  assert.equal(d.d.SP.rows[1].items[0].received, 3);
  assert.deepEqual([d.at, d.d.CPC.at, d.d.CPC.rows.length], [iso(N2), iso(N2), 1]);   // CPC: nothing changed, its shipments stay

  t.setNow(at(NOW, 2));
  amazon.failItems.add('FBA4');
  const r3 = await run(t, 'reimbInbound', () => buildInbound(t.deps()));
  assert.equal(r3.status, 'kept_old');
  assert.match((r3.details!.SP as { why: string }).why, /^the items of FBA4: SP-API 500 on \/fba\/inbound\/v0\/shipments\/FBA4\/items/);
  d = (await t.get('cache=reimbInbound')).data;
  assert.deepEqual([d.at, d.d.SP.at, d.d.CPC.at], [iso(N2), iso(N2), iso(at(NOW, 2))]);

  const empty = new StandInAmazon();
  empty.shipments = { SP: SHIP_SP, CPC: [] };
  const t2 = await reimbServer(empty, { catalog: CATALOG });
  await assert.rejects(buildInbound(t2.deps()), /reimbInbound not saved — CPC: no rows in Amazon's answer\./);
  assert.equal(await t2.services.cacheDocs!.read('main', 'reimbInbound'), null);
});

test('A BIG CACHE: 50,000 ledger rows round-trip through the Supabase store and ?cache=, rows and bytes logged, over 5 MB warned; the page reads all of them', async () => {
  const sb = supabaseStandIn();
  const amazon = new StandInAmazon();
  const t = await reimbServer(amazon, { overrides: { cacheDocs: new SupabaseCacheDocStore(sb.db) } });
  const rows = (brand: 'SP' | 'CPC'): LedgerRow[] => Array.from({ length: 25_000 }, (_, i) => ({ brand, date: '2026-' + String(1 + (i % 11)).padStart(2, '0') + '-' + String(1 + (i % 28)).padStart(2, '0'),
    fnsku: 'X00' + i, sku: brand + '-SKU-' + i, asin: 'B0' + String(i).padStart(8, '0'), title: 'Cotton pillow cover ' + i, kind: i % 3 ? 'lost' : 'receipt',
    units: 1 + (i % 4), qty: -(1 + (i % 4)), txnId: '7' + i, event: i % 3 ? 'Adjustments' : 'Receipts', reason: i % 3 ? 'M' : '', fc: 'ABE8', unrec: i % 5 ? null : 1 }));
  const r = await buildCache<LedgerRow>(t.deps(), 'reimbLedger', async b => ({ ok: true, rows: rows(b), info: {} }));
  assert.equal(r.rows, 50_000);
  const saved = t.logs.find(l => l.msg === 'reimbursement cache saved')!;
  const bytes = saved.o.bytes as number;
  assert.deepEqual(saved.o.rows, { SP: 25_000, CPC: 25_000 });
  assert.ok(bytes > 5 * 1024 * 1024, String(bytes));
  assert.ok(t.logs.some(l => l.level === 'warn' && l.msg === 'reimbursement cache is over 5 MB: tell the team (no redesign yet)' && l.o.bytes === bytes));
  assert.equal(sb.tables.cache_doc![0]!.size_bytes, bytes);
  const c = await t.app.inject({ method: 'GET', url: '/exec?key=k&cache=reimbLedger' });
  assert.equal(c.statusCode, 200);
  const got = c.json();
  assert.equal(JSON.stringify(got.data), JSON.stringify({ at: iso(NOW), d: { SP: { at: iso(NOW), rows: rows('SP') }, CPC: { at: iso(NOW), rows: rows('CPC') } } }));
  const pg = pageCode(async () => got);
  const out = await pg.rbLoad();
  assert.equal(out.ledger.length, 50_000);
  assert.equal(out.have.ledger, true);
  console.log(`  50,000 ledger rows = ${(bytes / 1024 / 1024).toFixed(1)} MB in cache_doc`);
});
