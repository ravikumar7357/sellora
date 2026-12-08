/* THE PAGE'S OWN REPORT READER, copied (batch 14, 8 Dec 2026): frontend/src/app/reimb/reimb-core.js rbHead, rbParseTable,
 * rbParseDate, rbNum, rbRowKey, RB.REASON_MAP, RB.REPORTS (the columns) and rbParseReport. Read only from there, never
 * changed. A backend cache row is EXACTLY what an upload of the same file gives the page (test/reimb-14-parse.test.ts runs
 * the page's code and this on the same files). The page's names are kept, so the two read side by side.
 *
 * Left out of rbParseReport: `known` and otherBrand (the upload dialog's warning that a file looks like the other brand's):
 * the backend asks Amazon with each brand's own login, so a report is always its brand's. */
import type { Brand } from '../../core/amazon/types.ts';

/** reimb-core.js RB_DAY, rbDay, rbIso. */
const RB_DAY = 86400000;
function rbDay(v: unknown): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? Math.floor(v / RB_DAY) * RB_DAY : null;
  const t = Date.parse(String(v).slice(0, 10) + 'T00:00:00Z');
  return isFinite(t) ? t : null;
}
export const rbIso = (ms: number | null) => (ms == null ? '' : new Date(ms).toISOString().slice(0, 10));

/** RB.REASON_MAP: the ledger's reason code → the kind of loss. */
export const REASON_MAP: Record<string, string> = { M: 'lost', 5: 'lost', F: 'found', 6: 'damaged', 7: 'damaged', E: 'damaged', H: 'damaged', K: 'damaged', U: 'damaged', D: 'destroyed' };

/** RB.REPORTS: the columns each report must have (need) and may have (opt). */
export const REPORTS = {
  payouts: { t: 'Reimbursements report',
    need: ['approval-date', 'reimbursement-id', 'case-id', 'reason', 'sku', 'fnsku', 'asin', 'amount-total', 'quantity-reimbursed-cash',
      'quantity-reimbursed-inventory', 'original-reimbursement-id'],
    opt: ['amazon-order-id', 'product-name', 'condition', 'currency-unit', 'amount-per-unit', 'quantity-reimbursed-total', 'original-reimbursement-type'] },
  ledger: { t: 'Inventory Ledger, Detailed view',
    need: ['date', 'fnsku', 'asin', 'msku', 'title', 'event-type', 'reference-id', 'quantity', 'reason'],
    opt: ['fulfillment-center', 'disposition', 'reconciled-quantity', 'unreconciled-quantity'] },
} as const;
export type ReportKind = keyof typeof REPORTS;

/** THE DATA CONTRACT (reimb-core.js): one payout. */
export interface PayoutRow {
  brand: Brand; date: string; reimbId: string; caseId: string | null; orderId: string | null; sku: string; asin: string;
  fnsku: string; title: string; reason: string; cashUnits: number; invUnits: number; amount: number; original: { reimbId: string } | null;
}
/** THE DATA CONTRACT: one ledger row (Adjustments and Receipts only). */
export interface LedgerRow {
  brand: Brand; date: string; fnsku: string; sku: string; asin: string; title: string; kind: string; units: number; qty: number;
  txnId: string; event: string; reason: string; fc: string; unrec: number | null;
}
/** THE DATA CONTRACT: one inbound shipment (rbInboundShipments' shape). */
export interface InboundShipment {
  brand: Brand; shipmentId: string; name: string; status: string; createdAt: string | null; deliveredAt: string | null;
  closedAt: string | null; carrier: string; tracking: string[]; fc: string;
  items: { sku: string; fnsku: string; asin: string; title: string; shipped: number; received: number | null }[];
}

/** rbHead: a header as compared — no case, no spaces, underscores or hyphens ("Event Type" = "event-type"). */
export const rbHead = (h: unknown) => String(h || '').toLowerCase().replace(/[\s_-]+/g, '');

/** rbParseTable: a tab- or comma-separated file → { sep, head, rows }; quotes, both line endings, blank lines, a BOM. */
export function rbParseTable(text: unknown): { sep: string; head: string[]; rows: string[][] } {
  const s = String(text || '').replace(/^\uFEFF/, '');
  const nl = s.search(/\r?\n/), first = nl < 0 ? s : s.slice(0, nl);
  const sep = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  const endRow = () => { row.push(cell); cell = ''; if (row.some(c => c.trim() !== '')) rows.push(row); row = []; };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch !== '"') cell += ch;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else q = false;
    } else if (ch === '"' && cell.trim() === '') { cell = ''; q = true; }
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; endRow(); }
    else cell += ch;
  }
  if (cell !== '' || row.length) endRow();
  return { sep, head: rows.length ? rows[0]!.map(h => h.trim()) : [], rows: rows.slice(1) };
}

/** rbParseDate: a report's date → 'YYYY-MM-DD' (ISO, US "11/04/2026", or anything Date.parse reads); '' if none. */
export function rbParseDate(v: unknown): string {
  const s = String(v || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return `${m[3]}-${('0' + m[1]).slice(-2)}-${('0' + m[2]).slice(-2)}`;
  const t = s ? Date.parse(s) : NaN;
  return isFinite(t) ? rbIso(rbDay(t)) : '';
}

/** rbNum: "$1,234.50", "(12.30)", " 7 " → a number (0 when blank or unreadable). */
export const rbNum = (v: unknown) => { const n = Number(String(v == null ? '' : v).replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1')); return isFinite(n) ? n : 0; };

/** rbRowKey: a payout by reimbursement ID and SKU; a shipment line by shipment and FNSKU (else SKU); a ledger row by date,
 *  FNSKU, event, reference ID, quantity and reason. Two rows with the same key are one row (the later one kept). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const rbRowKey = (kind: ReportKind | 'inbound', x: any): string => (kind === 'payouts' ? x.reimbId + '|' + x.sku
  : kind === 'inbound' ? x.shipmentId + '|' + (x.fnsku || x.sku)
    : [x.date, x.fnsku, x.event, x.txnId, x.qty, x.reason].join('|'));

export type Parsed<T> =
  | { ok: true; kind: ReportKind; brand: Brand; rows: T[]; kept: number; read: number; skipped: number; dupes: number; from: string;
    to: string; other: number; otherCodes: Record<string, number>; notUsd: number; badDate: number }
  | { ok: false; err: string; missing?: string[] };

/** rbParseReport (without `known`): one report's text → the contract's rows, or the reason it is not that report. */
export function rbParseReport(kind: 'payouts', text: unknown, brand: Brand): Parsed<PayoutRow>;
export function rbParseReport(kind: 'ledger', text: unknown, brand: Brand): Parsed<LedgerRow>;
export function rbParseReport(kind: ReportKind, text: unknown, brand: Brand): Parsed<PayoutRow | LedgerRow> {
  const R = REPORTS[kind];
  if (!R) return { ok: false, err: 'Not a report Sellora reads' };
  if (brand !== 'SP' && brand !== 'CPC') return { ok: false, err: 'Pick the brand first' };
  const T = rbParseTable(text);
  if (!T.head.length) return { ok: false, err: 'The file is empty' };
  const col: Record<string, number> = {};
  [...R.need, ...R.opt].forEach(n => { const i = T.head.findIndex(h => rbHead(h) === rbHead(n)); if (i >= 0) col[n] = i; });
  const missing = R.need.filter(n => !(n in col));
  if (missing.length) {
    return { ok: false, missing, err: `Not read: this file has no ${missing.map(n => `"${n}"`).join(', ')} column${missing.length === 1 ? '' : 's'}, so it is not the ${R.t}.` };
  }
  const g = (r: string[], n: string) => (n in col ? String(r[col[n]!] == null ? '' : r[col[n]!]).trim() : '');
  const out = new Map<string, PayoutRow | LedgerRow>(), codes = new Map<string, number>();
  let skipped = 0, other = 0, notUsd = 0, badDate = 0;
  T.rows.forEach(r => {
    const date = rbParseDate(g(r, kind === 'payouts' ? 'approval-date' : 'date'));
    if (!date) { badDate++; return; }
    let x: PayoutRow | LedgerRow;
    if (kind === 'payouts') {
      const id = g(r, 'reimbursement-id');
      if (!id) { skipped++; return; }
      const cur = g(r, 'currency-unit');
      if (cur && cur.toUpperCase() !== 'USD') notUsd++;
      const orig = g(r, 'original-reimbursement-id');
      x = { brand, date, reimbId: id, caseId: g(r, 'case-id') || null, orderId: g(r, 'amazon-order-id') || null, sku: g(r, 'sku'), asin: g(r, 'asin'),
        fnsku: g(r, 'fnsku'), title: g(r, 'product-name'), reason: g(r, 'reason'), cashUnits: rbNum(g(r, 'quantity-reimbursed-cash')),
        invUnits: rbNum(g(r, 'quantity-reimbursed-inventory')), amount: rbNum(g(r, 'amount-total')), original: orig ? { reimbId: orig } : null };
    } else {
      const ev = g(r, 'event-type');
      if (!/^(adjustments?|receipts?)$/i.test(ev)) { skipped++; return; }
      const qty = rbNum(g(r, 'quantity')), code = g(r, 'reason').toUpperCase();
      const k = /^receipt/i.test(ev) ? 'receipt' : REASON_MAP[code] || 'other';
      if (k === 'other') { other++; codes.set(code || '(blank)', (codes.get(code || '(blank)') || 0) + 1); }
      x = { brand, date, fnsku: g(r, 'fnsku'), sku: g(r, 'msku'), asin: g(r, 'asin'), title: g(r, 'title'), kind: k, units: Math.abs(qty), qty,
        txnId: g(r, 'reference-id'), event: ev, reason: code, fc: g(r, 'fulfillment-center'),
        unrec: g(r, 'unreconciled-quantity') === '' ? null : rbNum(g(r, 'unreconciled-quantity')) };
    }
    out.set(rbRowKey(kind, x), x);
  });
  const rows = [...out.values()], dates = rows.map(x => x.date).sort();
  return { ok: true, kind, brand, rows, kept: rows.length, read: T.rows.length, skipped, dupes: T.rows.length - skipped - badDate - rows.length,
    from: dates[0] || '', to: dates[dates.length - 1] || '', other, otherCodes: Object.fromEntries(codes), notUsd, badDate };
}
