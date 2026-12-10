/* THE LIVE JOB'S REPORT DOWNLOAD (batch 11b-4, Vishesh; SalesLive.gs liveAmzDoc_, translated as it is).
 * Its caller is modules/sales/timers/amz.ts (the Sales & Traffic reports, tr and trLy), but it lives here because no file
 * in modules/sales may send anything itself (Vansh's guard in test/shopify-meta-readonly.test.ts: the sales code reaches
 * Amazon only through others). The timers' other report downloads are in this folder too (match.ts ammBizFetch_).
 * READS ONLY: getReport, getReportDocument (both on the read-only list), the file's download (a GET of the address Amazon
 * gives). */
import type { Brand } from '../../../core/amazon/types.ts';
import { urlFetch } from '../../../core/gas/url-fetch.ts';
import { ungzip } from '../../../core/gas/utilities.ts';
import type { J } from '../plumbing.ts';
import type { TimerDeps } from './deps.ts';

/** Download a finished SP-API report document as text (gzip or plain): { dead } on FATAL / CANCELLED, { wait } before
 *  DONE, else { text }. As Apps Script: the download's HTTP code is not checked (an error page is read as the report). */
export async function liveAmzDoc_(d: TimerDeps, b: Brand, id: string): Promise<J> {
  const r: J = await d.sp.sp_(b, '/reports/2021-06-30/reports/' + encodeURIComponent(id));
  const st = r.processingStatus || '';
  if (st === 'FATAL' || st === 'CANCELLED') return { dead: st };
  if (st !== 'DONE') return { wait: st };
  const doc: J = await d.sp.sp_(b, '/reports/2021-06-30/documents/' + encodeURIComponent(r.reportDocumentId));
  const resp = await urlFetch(doc.url, { muteHttpExceptions: true }, d.fetch);
  const text = String(doc.compressionAlgorithm || '').toUpperCase() === 'GZIP'
    ? ungzip(resp.getBlob().setContentType('application/x-gzip')).getDataAsString() : resp.getContentText();
  return { text };
}
