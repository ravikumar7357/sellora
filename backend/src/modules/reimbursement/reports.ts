/* reimbPaid and reimbLedger: Amazon's own reports, read with the page's own reader (batch 14, 8 Dec 2026).
 *
 *   reimbPaid     GET_FBA_REIMBURSEMENTS_DATA — every payout of the last 18 months, the whole window each night.
 *   reimbLedger   GET_LEDGER_DETAIL_VIEW_DATA — the Inventory Ledger, detailed view; only its Adjustments and Receipts rows
 *                 (rbParseReport keeps those). A brand's first copy reads 18 months in pieces of 92 days; each night after,
 *                 the last 92 days are read again and REPLACE those days (Amazon fills in late rows and the Unreconciled
 *                 Quantity); older days stay as stored; days past 18 months are dropped.
 * A report's rows are rbParseReport's (parse.ts): the same rows an upload of that file gives the page. Rows with the same
 * key (rbRowKey) are one row, the later one kept — as an upload.
 * EACH REPORT IS LOGGED: its header line (first 400 characters), its lines, rows kept, rows skipped (other events), dates
 * not read, duplicates, other reason codes, non-USD payouts. A report with lines that reads as 0 rows (a changed header)
 * or without a needed column is a FAILURE for that brand (cache.ts keeps its old copy). */
import type { Brand } from '../../core/amazon/types.ts';
import type { JobResult } from '../../core/jobs/runner.ts';
import { readReport } from './amazon-report.ts';
import { buildCache, type BrandRead } from './cache.ts';
import { rbParseReport, rbParseTable, rbRowKey, type LedgerRow, type PayoutRow, type ReportKind } from './parse.ts';
import {
  END_LAG_MS, HORIZON_DAYS, LEDGER_PIECE_DAYS, LEDGER_RECENT_DAYS, PAID_PIECE_DAYS, dayOf, daysBefore, pieces, type ReimbCache, type ReimbDeps,
} from './plumbing.ts';

export const REPORT_TYPE = { payouts: 'GET_FBA_REIMBURSEMENTS_DATA', ledger: 'GET_LEDGER_DETAIL_VIEW_DATA' } as const;

export interface BuildOptions { brands?: Brand[]; full?: boolean; askAgain?: boolean }

/** The first line of a file, as Amazon sent it (for the log). */
const headerOf = (text: string) => { const s = text.replace(/^\uFEFF/, ''); const i = s.search(/\r?\n/); return (i < 0 ? s : s.slice(0, i)).slice(0, 400); };

/** Every row of one report type for [start, end], read in pieces; the rows keyed by rbRowKey (the later one kept). */
async function readRows<T extends PayoutRow | LedgerRow>(d: ReimbDeps, cache: ReimbCache, kind: ReportKind, brand: Brand, start: Date, end: Date,
  pieceDays: number, o: BuildOptions): Promise<BrandRead<T>> {
  const type = REPORT_TYPE[kind];
  const rows = new Map<string, T>(), reports: Record<string, unknown>[] = [];
  const info: Record<string, unknown> = { type, from: dayOf(start), to: dayOf(end), reports };
  for (const [a, z] of pieces(start, end, pieceDays)) {
    const got = await readReport(d, brand, type, a, z, o);
    const piece: Record<string, unknown> = { from: dayOf(a), to: dayOf(z) };
    reports.push(piece);
    if (got.kind === 'failed' || got.kind === 'unavailable') { piece.answer = got.kind; return { ok: false, rows: [], why: got.why, info }; }
    if (got.kind === 'none') { piece.answer = 'no data (CANCELLED)'; continue; }
    const header = headerOf(got.text);
    if (!rbParseTable(got.text).head.length) {
      piece.answer = 'an empty file';
      d.log.info({ cache, brand, type, ...piece, bytes: got.bytes }, 'reimbursement report: an empty file');
      continue;
    }
    const p = kind === 'payouts' ? rbParseReport('payouts', got.text, brand) : rbParseReport('ledger', got.text, brand);
    if (!p.ok) {
      Object.assign(piece, { answer: 'not read', header });
      d.log.warn({ cache, brand, type, ...piece, error: p.err }, 'reimbursement report NOT read: a needed column is missing');
      return { ok: false, rows: [], why: p.err + ' Header: ' + header, info };
    }
    Object.assign(piece, { header, bytes: got.bytes, lines: p.read, kept: p.kept, skipped: p.skipped, badDate: p.badDate, dupes: p.dupes,
      other: p.other, ...(p.other ? { otherCodes: p.otherCodes } : {}), ...(p.notUsd ? { notUsd: p.notUsd } : {}), first: p.from, last: p.to });
    if (p.read > 0 && p.kept === 0) {
      piece.answer = 'lines but no rows';
      d.log.warn({ cache, brand, type, ...piece }, 'reimbursement report has lines but reads as 0 rows: has Amazon changed a column? NOT saved');
      return { ok: false, rows: [], why: `the report has ${p.read} lines but 0 rows were read (has Amazon changed a column?). Header: ${header}`, info };
    }
    d.log.info({ cache, brand, type, ...piece }, 'reimbursement report read');
    for (const x of p.rows) rows.set(rbRowKey(kind, x), x as T);
  }
  return { ok: true, rows: [...rows.values()], info };
}

/** reimbPaid: the last 18 months of payouts, both brands. */
export function buildPaid(d: ReimbDeps, o: BuildOptions = {}): Promise<JobResult> {
  return buildCache<PayoutRow>(d, 'reimbPaid', brand => {
    const end = new Date(d.now().getTime() - END_LAG_MS);
    return readRows<PayoutRow>(d, 'reimbPaid', 'payouts', brand, daysBefore(end, HORIZON_DAYS), end, PAID_PIECE_DAYS, o);
  }, o);
}

/** reimbLedger: 18 months the first time (or --full); after that the last 92 days, replacing those days. */
export function buildLedger(d: ReimbDeps, o: BuildOptions = {}): Promise<JobResult> {
  return buildCache<LedgerRow>(d, 'reimbLedger', async (brand, old) => {
    const end = new Date(d.now().getTime() - END_LAG_MS);
    const horizon = daysBefore(end, HORIZON_DAYS);
    const full = !!o.full || !old || !old.rows.length;
    const start = full ? horizon : daysBefore(end, LEDGER_RECENT_DAYS);
    const r = await readRows<LedgerRow>(d, 'reimbLedger', 'ledger', brand, start, end, LEDGER_PIECE_DAYS, o);
    r.info.window = full ? 'full (18 months)' : `the last ${LEDGER_RECENT_DAYS} days`;
    if (!r.ok || !r.rows.length) return r;
    const from = dayOf(start), keepFrom = dayOf(horizon);
    const merged = new Map<string, LedgerRow>();
    if (!full) for (const x of old!.rows) if (x.date < from && x.date >= keepFrom) merged.set(rbRowKey('ledger', x), x);
    for (const x of r.rows) if (x.date >= from) merged.set(rbRowKey('ledger', x), x);
    return { ...r, rows: [...merged.values()] };
  }, o);
}
