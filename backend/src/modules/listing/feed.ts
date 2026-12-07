/* ListingFeed.gs — the READ routes, translated line for line.
 *
 *   GET ?lfeed=status&brand=&feedId=   lfeedStatus_: the feed's processing report once Amazon is done; when the report is
 *                                      read, one "feed report" row is added to the log (as Apps Script does)
 *   GET ?lfeed=log&brand=              lfeedLogRead_: the last 100 rows of the log, newest first
 * THE LOG was the "Sent" sheet of the spreadsheet in Script Property LFEED_LOG_ID; here it is sellora.listing_changes,
 * log 'LFEED_SENT', each row keeping the sheet row's 12 cells (LFEED_LOG_COLS) exactly.
 * POST lfeed=send is batch 10 (it writes the same log with lfeedLog_). */
import type { Query } from '../../core/router/route-key.ts';
import { urlFetch } from '../../core/gas/url-fetch.ts';
import { ungzip } from '../../core/gas/utilities.ts';
import type { Brand } from '../../core/amazon/types.ts';
import { limgErr_, limgSp_, setBrand_, type J, type ListingDeps } from './plumbing.ts';

export const LFEED_LOG_COLS = ['When', 'Who', 'Brand', 'Product type', 'Way', 'Rows', 'Partial', 'Full or new', 'Result', 'Feed id', 'SKUs', 'Each row'];

/* ---- the feed's processing report ---- */
export async function lfeedStatus_(d: ListingDeps, p: Query): Promise<J> {
  const brand = setBrand_(p.brand);
  const id = String(p.feedId || '').trim();
  if (!/^[0-9]{1,30}$/.test(id)) return { ok: false, error: 'Give the feed id.' };
  const f = await limgSp_(d, brand, '/feeds/2021-06-30/feeds/' + id, 'get');
  if (f.code >= 300) return limgErr_(f, 'Reading the feed');
  const st = f.body.processingStatus || '';
  const out: J = { ok: true, feedId: id, status: st, done: st === 'DONE' || st === 'FATAL' || st === 'CANCELLED' };
  if (!out.done || !f.body.resultFeedDocumentId) return out;
  const dd = await limgSp_(d, brand, '/feeds/2021-06-30/documents/' + encodeURIComponent(f.body.resultFeedDocumentId), 'get');
  if (dd.code >= 300) return Object.assign(out, { report: false, error: limgErr_(dd, 'Reading the feed report').error });
  const resp = await urlFetch(dd.body.url, { muteHttpExceptions: true }, d.fetch);
  const text = dd.body.compressionAlgorithm === 'GZIP' ? ungzip(resp.getBlob().setContentType('application/x-gzip')).getDataAsString() : resp.getContentText();
  let rep: J;
  try { rep = JSON.parse(text); } catch { return Object.assign(out, { report: false, error: 'Amazon\'s report is not JSON: ' + String(text).slice(0, 200) }); }
  out.summary = rep.summary || {};
  out.issues = (rep.issues || []).slice(0, 500).map((x: J) => ({ messageId: x.messageId, severity: x.severity, code: x.code, message: x.message, attrs: x.attributeNames || [] }));
  /* `if (p.log !== false)`: on a GET p.log is text or missing, never false — so the row is always written. */
  if ((p.log as unknown) !== false) await lfeedLogRow_(d, brand, [new Date(d.now()).toISOString(), String(p.by || ''), brand, '', 'feed report', '', '', '', st + ' — ' + JSON.stringify(out.summary).slice(0, 300), id, '', JSON.stringify(out.issues.slice(0, 60)).slice(0, 45000)]);
  return out;
}

/* ---- the log ---- */

/** lfeedLogRow_: append one row; a failure is logged and never undoes the answer. */
export async function lfeedLogRow_(d: ListingDeps, brand: Brand, row: unknown[]): Promise<void> {
  try {
    await d.changes().append({ log: 'LFEED_SENT', kind: 'feed', row, brand, sku: String(row[10] ?? '').split(', ')[0] || undefined,
      who: String(row[1] ?? ''), status: String(row[8] ?? '').slice(0, 200), feedId: String(row[9] ?? '') });
  } catch (e) { d.log.info({ error: String((e as Error)?.message || e) }, 'ListingFeed log: ' + String((e as Error)?.message || e)); }
}

/** GET ?lfeed=log&brand= → { ok, rows: [{ at, by, brand, pt, way, n, partial, full, result, feedId, skus, each }] } — the last 100, newest first. */
export async function lfeedLogRead_(d: ListingDeps, p: Query): Promise<J> {
  const newestFirst = (await d.changes().recent('LFEED_SENT', 100)) as unknown[][];
  if (!newestFirst.length) return { ok: true, rows: [] };
  const vals = newestFirst.slice().reverse();            // the sheet's last rows, oldest → newest
  const brand = String(p.brand || '').toUpperCase();
  const rows = vals.map(v => {
    let each: J = [];
    try { each = JSON.parse(String(v[11] || '[]')); } catch { each = []; }
    return { at: String(v[0]), by: String(v[1]), brand: String(v[2]), pt: String(v[3]), way: String(v[4]), n: Number(v[5]) || 0, partial: Number(v[6]) || 0, full: Number(v[7]) || 0, result: String(v[8]), feedId: String(v[9]), skus: String(v[10]), each: each };
  }).filter(r => !brand || r.brand === brand).reverse();
  return { ok: true, rows: rows };
}
