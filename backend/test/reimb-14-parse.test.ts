/* Batch 14 (Vishesh): the backend reads Amazon's reports EXACTLY as the page reads an upload of the same file.
 * The page's own reimb-core.js runs in a sandbox (reimb-standin.ts pageCode, no package) next to parse.ts, on:
 *   - the SP-API files: GET_FBA_REIMBURSEMENTS_DATA (tab-separated, dashed names, ISO times) and GET_LEDGER_DETAIL_VIEW_DATA
 *     (tab-separated, EVERY cell quoted, "Event Type" / "Reference ID" / "MSKU" …, US dates)
 *   - Seller Central's downloads of the same reports (comma-separated, Windows line ends, a BOM)
 * both brands, other events, other reason codes, duplicates, money as "$1,234.50" and "(12.30)", a blank Unreconciled
 * Quantity, a date that cannot be read. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rbParseReport, rbParseTable, rbRowKey } from '../src/modules/reimbursement/parse.ts';
import { LEDGER_HEAD, PAID_HEAD, ledgerRow, pageCode, paidRow, plain, tsv } from './reimb-standin.ts';

const page = pageCode();
/** The page's answer without the upload dialog's other-brand warning (the backend never has `known`). */
const pageRead = (kind: string, text: string, brand: string) => { const r = plain(page.rbParseReport(kind, text, brand)); delete r.otherBrand; return r; };

const PAID_API = tsv(PAID_HEAD, [
  paidRow('2026-11-20T08:12:33+00:00', '9001', 'SKU1', '12.50'),
  paidRow('2026-11-21T09:00:00+00:00', '9002', 'SKU2', '$1,234.50', { 'case-id': '1234567890', 'amazon-order-id': '111-2222222-3333333', reason: 'CustomerReturn' }),
  paidRow('2026-11-22T09:00:00+00:00', '9003', 'SKU1', '(12.30)', { 'original-reimbursement-id': '9001', 'original-reimbursement-type': 'Lost_Warehouse', 'quantity-reimbursed-cash': -1 }),
  paidRow('2026-11-22T09:00:00+00:00', '9003', 'SKU1', '-12.30'),            // the same key: the later row is kept
  paidRow('2026-11-23T09:00:00+00:00', '9004', 'SKU3', '7', { 'currency-unit': 'CAD', 'quantity-reimbursed-inventory': 2, 'quantity-reimbursed-cash': 0 }),
  paidRow('not a date', '9005', 'SKU4', '1'),
  paidRow('2026-11-24T09:00:00+00:00', '', 'SKU5', '1'),                       // no reimbursement ID: skipped
]);

const LEDGER_API = tsv(LEDGER_HEAD, [
  ledgerRow('2026-11-02', 'SKU1', 'Adjustments', '700001', -2, 'M', -2),
  ledgerRow('2026-11-03', 'SKU1', 'Adjustments', '700002', 1, 'F', ''),
  ledgerRow('2026-11-04', 'SKU2', 'Adjustments', '700003', -1, 'E', 0),
  ledgerRow('2026-11-04', 'SKU2', 'Adjustments', '700003', -1, 'E', 0),        // a duplicate: one row
  ledgerRow('2026-11-05', 'SKU2', 'Adjustments', '700004', -1, 'Q', ''),        // a code the page does not know: kind 'other'
  ledgerRow('2026-11-06', 'SKU3', 'Receipts', 'FBA15ABCDE', 24, '', ''),
  ledgerRow('2026-11-07', 'SKU3', 'Shipments', '113-1', -1, '', ''),            // not an adjustment nor a receipt: skipped
  ledgerRow('2026-11-08', 'SKU4', 'CustomerReturns', '113-2', 1, '', ''),
  ledgerRow('2026-11-09', 'SKU5', 'Adjustments', '700005', -3, 'D', ''),
], { quoted: true });

/** Seller Central's CSV download of the ledger: a BOM, Windows line ends, quoted cells with commas inside. */
const LEDGER_CSV = '\uFEFF' + tsv(LEDGER_HEAD, [
  ledgerRow('2026-11-02', 'SKU1', 'Adjustments', '700001', -2, 'M', -2),
  ['11/06/2026', 'X00SKU3', 'B0SKU3', 'SKU3', 'Pillow cover, 18" x 18"', 'Receipts', 'FBA15ABCDE', 24, 'ABE8', 'SELLABLE', '', 'US', '', '', ''],
  ledgerRow('2026-11-09', 'SKU5', 'Adjustment', '700005', -3, 'D', ''),
], { quoted: true, sep: ',', crlf: true });

const PAID_CSV = tsv(PAID_HEAD.map(h => h.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())), [
  paidRow('11/20/2026', '9001', 'SKU1', '12.50'),
], { sep: ',', crlf: true });

for (const brand of ['SP', 'CPC'] as const) {
  test(`[${brand}] the SP-API Reimbursements file: our rows = the page's rows (dates, money, duplicates, skips, non-USD)`, () => {
    const ours = rbParseReport('payouts', PAID_API, brand), theirs = pageRead('payouts', PAID_API, brand);
    assert.deepEqual(plain(ours), theirs);
    assert.ok(ours.ok);
    assert.equal(ours.rows.length, 4);
    assert.deepEqual(ours.rows[1], { brand, date: '2026-11-21', reimbId: '9002', caseId: '1234567890', orderId: '111-2222222-3333333', sku: 'SKU2',
      asin: 'B0SKU2', fnsku: 'X00SKU2', title: 'Title SKU2', reason: 'CustomerReturn', cashUnits: 1, invUnits: 0, amount: 1234.5, original: null });
    // 9003|SKU1 twice: the later row is kept, in the first one's place (as an upload)
    assert.deepEqual([ours.rows[2]!.original, ours.rows[2]!.amount, ours.rows[2]!.cashUnits], [null, -12.3, 1]);
    assert.deepEqual([ours.badDate, ours.skipped, ours.dupes, ours.notUsd], [1, 1, 1, 1]);
  });

  test(`[${brand}] the SP-API Inventory Ledger file (every cell quoted): our rows = the page's rows (Adjustments + Receipts only, kinds, unrec)`, () => {
    const ours = rbParseReport('ledger', LEDGER_API, brand), theirs = pageRead('ledger', LEDGER_API, brand);
    assert.deepEqual(plain(ours), theirs);
    assert.ok(ours.ok);
    assert.deepEqual(ours.rows.map(r => r.kind), ['lost', 'found', 'damaged', 'other', 'receipt', 'destroyed']);
    assert.deepEqual(ours.rows[0], { brand, date: '2026-11-02', fnsku: 'X00SKU1', sku: 'SKU1', asin: 'B0SKU1', title: 'Title SKU1', kind: 'lost', units: 2,
      qty: -2, txnId: '700001', event: 'Adjustments', reason: 'M', fc: 'ABE8', unrec: -2 });
    assert.equal(ours.rows[1]!.unrec, null);
    assert.deepEqual([ours.read, ours.kept, ours.skipped, ours.dupes, ours.other], [9, 6, 2, 1, 1]);
    assert.deepEqual(ours.otherCodes, { Q: 1 });
  });

  test(`[${brand}] Seller Central's downloads (CSV, BOM, Windows line ends, Title Case names): our rows = the page's rows`, () => {
    for (const [kind, text] of [['ledger', LEDGER_CSV], ['payouts', PAID_CSV]] as const) {
      const ours = kind === 'ledger' ? rbParseReport('ledger', text, brand) : rbParseReport('payouts', text, brand);
      assert.deepEqual(plain(ours), pageRead(kind, text, brand), kind);
      assert.ok(ours.ok, kind);
    }
    const l = rbParseReport('ledger', LEDGER_CSV, brand);
    assert.ok(l.ok);
    assert.equal(l.rows[1]!.title, 'Pillow cover, 18" x 18"');
    assert.equal(l.rows[2]!.kind, 'destroyed');
  });
}

test('a changed or missing column: both refuse, naming the same columns; an empty file; the same keys as the page', () => {
  const renamed = PAID_API.replace('reimbursement-id', 'reimbursement-ref');
  const ours = rbParseReport('payouts', renamed, 'SP');
  assert.equal(ours.ok, false);
  assert.deepEqual(plain(ours), { ...pageRead('payouts', renamed, 'SP'), err: (ours as { err: string }).err });
  assert.deepEqual((ours as { missing: string[] }).missing, ['reimbursement-id']);
  assert.match((ours as { err: string }).err, /^Not read: this file has no "reimbursement-id" column, so it is not the Reimbursements report\./);
  assert.deepEqual(plain(rbParseReport('ledger', '', 'CPC')), pageRead('ledger', '', 'CPC'));
  assert.deepEqual(rbParseTable('\uFEFFa\tb\n\n1\t2\r\n'), { sep: '\t', head: ['a', 'b'], rows: [['1', '2']] });
  const x = { reimbId: '1', sku: 'S', shipmentId: 'F', fnsku: '', date: 'd', event: 'e', txnId: 't', qty: -1, reason: 'M' };
  for (const k of ['payouts', 'ledger', 'inbound'] as const) assert.equal(rbRowKey(k, x), page.rbRowKey(k, x), k);
});
