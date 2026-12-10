/* lmTick's REPORTS AND SKU LIST (batch 12a-2, Vishesh): ListingMatch.gs lmReports_, lmReportsIn_, lmSkuList_, lmRepRetry_,
 * lmAsk_, lmCollect_, lmDoc_, translated line for line. Step 1 of a full pass, per brand:
 *   L  GET_MERCHANT_LISTINGS_ALL_DATA     the All Listings report: every SKU, its ASIN, status, quantity, price, channel
 *   F  GET_MERCHANTS_LISTINGS_FYP_REPORT  the Suppressed listings report (a report with nothing in it ends CANCELLED:
 *                                         that is "none suppressed")
 *   S  GET_FBA_INVENTORY_PLANNING_DATA    the FBA stock report, through Inventory's own ageCreate_ / agePoll_ (batch 4)
 * Asking for a report is a READ (Amazon only builds a file): each type is on core/amazon/writes.ts SP_REPORT_TYPES_READ.
 * A report that fails is asked again, up to LM_TRIES (3) times; then it is given up ('gave'). Without the All Listings
 * report the brand is 'gave': nothing of it is touched and the cache keeps the last good data.
 * Where Apps Script kept the reports (its scratch tab lmScr_<b>_R) and the SKU list (lmScr_<b>_K): lm-core.ts. */
import { urlFetch } from '../../../core/gas/url-fetch.ts';
import { ungzip } from '../../../core/gas/utilities.ts';
import type { Brand } from '../../../core/amazon/types.ts';
import { cacheRead_ } from '../../ads/timers/deps.ts';
import { ageCreate_, agePoll_ } from '../../inventory/age.ts';
import { parseTsv_, pick_ } from '../health.ts';
import type { J } from '../plumbing.ts';
import {
  LM_LABEL, LM_REPORT_NAME, LM_REPORT_WAIT_MS, LM_REPORTS, LM_TRIES, lmDropScratch_, lmErr_, lmSave_, lmScr_, lmScrGet_, lmScrPut_,
  type LmCtx, type LmRep,
} from './lm-core.ts';

const KINDS = Object.keys(LM_REPORTS) as LmRep[];
const msgOf = (e: unknown) => String((e as Error)?.message || e);

/** Step 1: ask for each report not asked yet, collect each one Amazon has finished, keep them in scratch R. */
export async function lmReports_(x: LmCtx, st: J, b: Brand, xb: J, left: () => number): Promise<void> {
  for (const k of KINDS) {
    const j = xb.rep[k];
    if (j.st !== 'new' || left() < 20000) continue;
    try {
      j.id = await lmAsk_(x, b, k); j.st = 'asked'; j.t++; j.at = x.d.now();
    } catch (e) {
      j.t++;
      lmRepRetry_(x, st, b, k, j, msgOf(e));
    }
  }
  await lmSave_(x, st);
  let R: J = null;
  const loadR = async () => { if (!R) R = (await lmScrGet_(x, lmScr_(b, 'R'))) || { L: null, F: null, S: null }; return R; };
  let dirty = false;
  for (const k of KINDS) {
    const j = xb.rep[k];
    if (j.st !== 'asked' || left() < 45000) continue;
    try {
      const got = await lmCollect_(x, b, k, j.id);
      if (got.wait) {
        if (x.d.now() - j.at > LM_REPORT_WAIT_MS) lmRepRetry_(x, st, b, k, j, 'not ready after ' + Math.round(LM_REPORT_WAIT_MS / 60000) + ' minutes');
        continue;
      }
      if (got.err) { lmRepRetry_(x, st, b, k, j, got.err); continue; }
      (await loadR())[k] = got.data; dirty = true; j.st = 'got';
    } catch (e) { lmRepRetry_(x, st, b, k, j, msgOf(e)); }
  }
  if (dirty) {
    try { await lmScrPut_(x, lmScr_(b, 'R'), R); KINDS.forEach(k => { if (xb.rep[k].st === 'got') xb.rep[k].st = 'done'; }); }
    catch (we) {
      lmErr_(x, st, LM_LABEL[b] + ': could not write the cache sheet: ' + msgOf(we).slice(0, 160));
      KINDS.forEach(k => { if (xb.rep[k].st === 'got') xb.rep[k].st = 'new'; });
    }
  }
  const L = xb.rep.L;
  if (L.st === 'gave') {                     // no SKU list: nothing of this brand is touched
    xb.ph = 'gave'; xb.err = 'All Listings report could not be read — the cache keeps the last good data';
    await lmDropScratch_(x, b);
  }
}

/** Every report is in (or given up on after LM_TRIES — the All Listings report never is: then the brand is 'gave'). */
export function lmReportsIn_(xb: J): boolean {
  return !KINDS.some(k => { const s = xb.rep[k].st; return s === 'new' || s === 'asked' || s === 'got'; });
}

/** The SKUs to read: the All Listings report's when it is in, else the last pass's (so the reading need not wait for the
 *  report — lmItems_ adds the report's new SKUs later). The very first pass has no last pass: it waits. The last pass's
 *  SKUs come from lmMeta and its part tabs (a side run: its own side_ copies, else Apps Script's, mirrored). */
export async function lmSkuList_(x: LmCtx, st: J, b: Brand, xb: J): Promise<void> {
  let list: string[] | null = null, src = '';
  if (xb.rep.L.st === 'done') {
    const R = await lmScrGet_(x, lmScr_(b, 'R'));
    if (R && R.L) { list = Object.keys(R.L.m || R.L).sort(); src = 'report'; }
  }
  if (!list) {
    const meta = (await cacheRead_(x.d, 'lmMeta')) || {}, seen: Record<string, number> = {};
    for (const t of (((meta.parts || {}).listings || {})[b] || []) as string[]) {
      const p = await cacheRead_(x.d, t);
      Object.keys((p && p.items) || {}).forEach(s => { seen[s] = 1; });
    }
    if (Object.keys(seen).length) { list = Object.keys(seen).sort(); src = 'cache'; }
  }
  if (!list) return;
  try { await lmScrPut_(x, lmScr_(b, 'K'), { list }); }
  catch (we) { lmErr_(x, st, LM_LABEL[b] + ': could not write the SKU list — next tick: ' + msgOf(we).slice(0, 120)); return; }
  xb.kl = 1; xb.ks = src; xb.kx = src === 'report' ? 1 : 0; xb.n = list.length; xb.i = 0;
}

export function lmRepRetry_(x: LmCtx, st: J, b: Brand, k: LmRep, j: J, msg: unknown): void {
  lmErr_(x, st, LM_LABEL[b] + ' ' + LM_REPORT_NAME[k] + ': ' + String(msg).slice(0, 160));
  if (j.t >= LM_TRIES) { j.st = 'gave'; j.m = String(msg).slice(0, 160); }
  else { j.st = 'new'; j.id = ''; }
}

/** Ask Amazon for one report (a READ): its reportId. */
export async function lmAsk_(x: LmCtx, b: Brand, k: LmRep): Promise<string> {
  if (k === 'S') {                               // the stock report Listing Health already uses
    const a = await ageCreate_(inv(x), b);
    if (!a.ok || !a.reportId) throw new Error(a.error || 'no reportId');
    return a.reportId;
  }
  const r = await x.d.sp.sp_<J>(b, '/reports/2021-06-30/reports', 'post', { reportType: LM_REPORTS[k], marketplaceIds: [x.d.sp.marketplaceId_(b)] });
  if (!r.reportId) throw new Error('Amazon accepted the request but returned no reportId.');
  return r.reportId;
}

/** → { wait: true } | { err } | { data }. All Listings: { sku: [asin, status, qty|null, price|null, channel] };
 *  Suppressed: { sku: [reason, issue, changed] }; stock: { sku: available } plus how many rows the report had. */
export async function lmCollect_(x: LmCtx, b: Brand, k: LmRep, id: string): Promise<J> {
  if (k === 'S') {
    const p = await agePoll_(inv(x), b, id);
    if (!p.ok) return { err: p.error || 'stock report failed' };
    if (p.status !== 'done') return { wait: true };
    if (!(p.rows || []).length) return { err: 'the stock report came back with no rows' };
    const m: Record<string, number> = {};
    p.rows.forEach((r: J) => { if (r.sku) m[r.sku] = Number(r.available) || 0; });
    return { data: { m, col: p.availCol || '', total: p.total || p.rows.length, at: x.d.now() } };
  }
  const r = await x.d.sp.sp_<J>(b, '/reports/2021-06-30/reports/' + encodeURIComponent(id));
  const s = r.processingStatus || '';
  // A suppressed-listings report with nothing in it ends CANCELLED ("no data") — that is "none suppressed".
  if (s === 'CANCELLED' && k === 'F') return { data: { m: {}, at: x.d.now(), empty: 1 } };
  if (s === 'FATAL' || s === 'CANCELLED') return { err: 'Amazon could not build it (' + s + ')' };
  if (s !== 'DONE') return { wait: true };
  const text = await lmDoc_(x, b, r.reportDocumentId);
  const head = String(text || '').split(/\r?\n/)[0] || '';
  if (!/sku/i.test(head)) return { err: 'the report came back without its header row' };
  const rows = parseTsv_(text);
  const out: Record<string, J[]> = {};
  if (k === 'L') {
    const num = (v: unknown) => { if (v === undefined || v === null || String(v).trim() === '') return null; const f = parseFloat(String(v)); return isNaN(f) ? null : f; };
    rows.forEach(row => {
      const sku = String(pick_(row, ['seller-sku', 'sku', 'msku']) || '').trim();
      if (!sku) return;
      out[sku] = [String(pick_(row, ['asin1', 'asin', 'product-id']) || '').trim(), String(pick_(row, ['status', 'listing-status', 'item-status']) || '').trim(),
        num(pick_(row, ['quantity'])), num(pick_(row, ['price', 'item-price'])), String(pick_(row, ['fulfillment-channel', 'fulfilment-channel']) || '').trim()];
    });
    if (!Object.keys(out).length) return { err: 'the All Listings report came back with no listings' };   // never "no listings"
  } else {
    rows.forEach(row => {
      const sku = String(pick_(row, ['sku', 'seller-sku', 'msku']) || '').trim();
      if (!sku) return;
      out[sku] = [String(pick_(row, ['reason', 'status']) || '').trim().slice(0, 120), String(pick_(row, ['issue description', 'issue-description', 'description']) || '').trim().slice(0, 300),
        String(pick_(row, ['status change date', 'status-change-date']) || '').trim().slice(0, 30)];
    });
  }
  return { data: { m: out, at: x.d.now() } };
}

/** The report's text: its document, downloaded (a code of 300 or more fails), un-gzipped when Amazon says GZIP. */
export async function lmDoc_(x: LmCtx, b: Brand, docId: string): Promise<string> {
  const d = await x.d.sp.sp_<J>(b, '/reports/2021-06-30/documents/' + encodeURIComponent(docId));
  if (!d.url) throw new Error('Report document carries no download url.');
  const resp = await urlFetch(d.url, { muteHttpExceptions: true }, x.d.fetch);
  if (resp.getResponseCode() >= 300) throw new Error('Report download failed (' + resp.getResponseCode() + ').');
  return String(d.compressionAlgorithm || '').toUpperCase() === 'GZIP'
    ? ungzip(resp.getBlob().setContentType('application/x-gzip')).getDataAsString('UTF-8')
    : resp.getContentText('UTF-8');
}

/** Inventory's deps for ageCreate_ / agePoll_: no catalog (the Parent ASINs it adds are not used here: one read less). */
const inv = (x: LmCtx) => ({ sp: x.d.sp, catalog: null, fetch: x.d.fetch, log: x.d.log });
