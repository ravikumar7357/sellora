/* One Amazon report, start to end (batch 14): createReport → getReport every 30 s (45 minutes at most) → getReportDocument →
 * the file (unzipped when Amazon zipped it). Every call is a READ on the read-only list (core/amazon/writes.ts: createReport,
 * getReport, getReportDocument; the two report types in SP_REPORT_TYPES_READ). Nothing on Amazon changes.
 *
 *   text          DONE: the file's text (its header line and row counts are logged by the caller)
 *   none          CANCELLED: Amazon's way of saying "no data for that time" — an empty answer, never a reason to save
 *   unavailable   createReport refused the report TYPE for this marketplace (a 400 naming the report type or marketplace as
 *                 not available / not supported). Logged ONCE (job_cursor REIMB_UNAVAILABLE); the timer does not ask again,
 *                 `npm run reimb` does (askAgain), and forgets it when Amazon accepts.
 *   failed        FATAL, any error, or still in progress after 45 minutes
 * The download link carries Amazon's signature: it is never logged nor kept in an error. */
import { urlFetch } from '../../core/gas/url-fetch.ts';
import { ungzip } from '../../core/gas/utilities.ts';
import { getJson, setJson } from '../../core/gas/properties.ts';
import type { Brand } from '../../core/amazon/types.ts';
import { msgOf, noQuery, type J, type ReimbDeps } from './plumbing.ts';

export const POLL_MS = 30_000;
export const POLL_TRIES = 90;
export const UNAVAILABLE_KEY = 'REIMB_UNAVAILABLE';

export type ReportGot =
  | { kind: 'text'; text: string; bytes: number; reportId: string }
  | { kind: 'none'; why: string }
  | { kind: 'unavailable'; why: string }
  | { kind: 'failed'; why: string };

/** Amazon refusing the report TYPE for the marketplace (not a wrong date, not a quota). */
export function isUnavailable(message: string): boolean {
  return /^SP-API 400\b/.test(message) && /not (?:available|supported|allowed)|unsupported|isn'?t (?:available|supported)/i.test(message)
    && /marketplace|report ?type/i.test(message) && !/date|time|range/i.test(message);
}

async function unavailableList(d: ReimbDeps): Promise<Record<string, string>> {
  if (!d.props) return {};
  try { return await getJson<Record<string, string>>(d.props, UNAVAILABLE_KEY, {}); } catch { return {}; }
}
async function setUnavailable(d: ReimbDeps, list: Record<string, string>): Promise<void> {
  if (!d.props) return;
  try { await setJson(d.props, UNAVAILABLE_KEY, list); } catch (e) { d.log.warn({ error: msgOf(e) }, 'REIMB_UNAVAILABLE could not be kept'); }
}

export async function readReport(d: ReimbDeps, brand: Brand, type: string, start: Date, end: Date, o: { askAgain?: boolean } = {}): Promise<ReportGot> {
  const mp = d.sp.marketplaceId_(brand), key = type + ' ' + brand + ' ' + mp;
  const known = await unavailableList(d);
  if (known[key] && !o.askAgain) {
    return { kind: 'unavailable', why: `Amazon said on ${known[key]} that ${type} is not available for marketplace ${mp}: not asked again (npm run reimb asks again)` };
  }
  let id = '';
  try {
    const r = await d.sp.spRetry_<J>(brand, '/reports/2021-06-30/reports', 'post', {
      reportType: type, marketplaceIds: [mp], dataStartTime: start.toISOString(), dataEndTime: end.toISOString(),
    });
    id = String(r?.reportId || '');
  } catch (e) {
    const m = msgOf(e);
    if (isUnavailable(m)) {
      if (!known[key]) {
        d.log.warn({ type, brand, marketplace: mp, answer: m.slice(0, 300) }, 'Amazon says this report is not available for this marketplace: skipped (logged once)');
        await setUnavailable(d, { ...known, [key]: d.now().toISOString().slice(0, 10) });
      }
      return { kind: 'unavailable', why: `Amazon says ${type} is not available for marketplace ${mp}: ${m.slice(0, 200)}` };
    }
    return { kind: 'failed', why: 'createReport: ' + m.slice(0, 300) };
  }
  if (!id) return { kind: 'failed', why: 'createReport answered no reportId' };
  if (known[key]) { const rest = { ...known }; delete rest[key]; await setUnavailable(d, rest); }

  let docId = '';
  for (let i = 0; !docId; i++) {
    if (i >= POLL_TRIES) return { kind: 'failed', why: `report ${id} still in progress after ${(POLL_TRIES * POLL_MS) / 60_000} minutes` };
    await d.sleep(POLL_MS);
    let r: J;
    try { r = await d.sp.spRetry_<J>(brand, '/reports/2021-06-30/reports/' + id, 'get'); }
    catch (e) { return { kind: 'failed', why: 'getReport: ' + msgOf(e).slice(0, 300) }; }
    const st = r?.processingStatus;
    if (st === 'CANCELLED') return { kind: 'none', why: 'Amazon cancelled report ' + id + ' (no data for that time)' };
    if (st === 'FATAL') return { kind: 'failed', why: 'Report ' + id + ' ended as FATAL' };
    if (st === 'DONE') {
      docId = String(r.reportDocumentId || '');
      if (!docId) return { kind: 'failed', why: 'Report ' + id + ' is DONE without a document' };
    }
  }

  let doc: J;
  try { doc = await d.sp.spRetry_<J>(brand, '/reports/2021-06-30/documents/' + docId, 'get'); }
  catch (e) { return { kind: 'failed', why: 'getReportDocument: ' + msgOf(e).slice(0, 300) }; }
  if (!doc?.url) return { kind: 'failed', why: 'getReportDocument answered no download link' };
  try {
    const resp = await urlFetch(String(doc.url), { muteHttpExceptions: true, timeoutMs: 300_000 }, d.fetch);
    if (resp.getResponseCode() >= 300) return { kind: 'failed', why: 'the report download answered ' + resp.getResponseCode() };
    let blob = resp.getBlob();
    // Amazon's flat files may be Windows-1252 (its Content-Type says so); everything else is read as UTF-8.
    const latin = /charset=(?:cp-?1252|windows-1252|iso-8859-1|latin-?1)/i.test(blob.getContentType());
    if (doc.compressionAlgorithm === 'GZIP') {
      try { blob = ungzip(blob); } catch { /* may already be plain */ }
    }
    return { kind: 'text', text: blob.getDataAsString(latin ? 'latin1' : 'UTF-8'), bytes: blob.getBytes().length, reportId: id };
  } catch (e) {
    return { kind: 'failed', why: 'the report download: ' + noQuery(msgOf(e)).slice(0, 200) };
  }
}
