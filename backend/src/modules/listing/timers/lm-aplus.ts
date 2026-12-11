/* lmTick's DAILY A+ READ (batch 12a-5, Vishesh): ListingMatch.gs lmAplusDue_, lmAplusPlan_, lmAplusStep_, lmAplusDocs_,
 * lmAplusAsins_, lmAplusWrite_, lmAplusGave_, translated line for line. Once a day, on the ticks after today's 13:00 full
 * pass (or when --aplus-now asked; never while a full pass runs): per brand every A+ document (searchContentDocuments,
 * page by page), then each document's ASINs (listContentDocumentAsinRelations), into lmAplus_<b>; lmMeta.aplus says when.
 * Vansh's lmAplusMeta_ / lmAplusReasons_ (listing/aplus.ts) shape a document. Its scratch is lmApScr_<b> (job_scratch,
 * job lm): a full pass drops every lmScr_ name when it starts, never this one. Amazon: reads only. */
import type { Brand } from '../../../core/amazon/types.ts';
import { msgOf } from '../../ads/plumbing.ts';
import { lmAplusMeta_ } from '../aplus.ts';
import { limgErr_, limgSp_, lmCut_, type J } from '../plumbing.ts';
import {
  LM_BRANDS, LM_JOB, LM_LABEL, LM_PART_MAX, lmAplusScr_, lmAplusTab_, lmDropScr_, lmErr_, lmGet_, lmNf_, lmNote_, lmNow_, lmPut_,
  lmScrGet_, lmScrPut_, type LmCtx,
} from './lm-core.ts';
import { lmIsAsin_, lmListingDeps } from './lm-read.ts';

export const LM_APLUS_HOUR = 13;                // the full pass the daily A+ read follows (script time zone)
export const LM_APLUS_GAP_MS = 150;
export const LM_APLUS_TRIES = 3;
export const LM_APLUS_PAGES_MAX = 500;          // a backstop against a page token that never ends
export const LM_APLUS_FAILS = 6;                // ticks an A+ read may fail before today's read is given up
export const LM_APLUS_MAX_MS = 3 * 3600000;     // …or this long after it started

/** Is today's A+ read due? After the 13:00 full pass of today has been run and finished — or when lmAplusNow asked. */
export async function lmAplusDue_(x: LmCtx, st: J, today: string, mins: number): Promise<boolean> {
  if (st.run || st.ap) return false;
  if (st.apAsk) return true;
  if (st.apDay === today) return false;
  if (mins < LM_APLUS_HOUR * 60) return false;
  if (!(st.slots || {})[today + '|' + LM_APLUS_HOUR]) return false;       // today's 13:00 pass has not been started
  const meta = await lmGet_(x, 'lmMeta');
  return !!(meta && meta.parts);                                         // nothing to attach A+ to before the first pass
}
export function lmAplusPlan_(x: LmCtx, today: string): J {
  const B: J = {};
  LM_BRANDS.forEach(b => { B[b] = { ph: 'docs', pg: 0, nd: 0, di: 0, calls: 0, t: 0, miss: 0 }; });
  return { day: today, startedAt: lmNow_(x), startMs: x.d.now(), B };
}

/** One tick of the A+ read: every brand as far as the time allows. */
export async function lmAplusStep_(x: LmCtx, st: J, left: () => number): Promise<void> {
  const ap = st.ap;
  try {
    for (let k = 0; k < LM_BRANDS.length && left() > 40000; k++) {
      const b = LM_BRANDS[k]!, xb = ap.B[b];
      if (xb.ph === 'done' || xb.ph === 'gave') continue;
      // setBrand_(b): here every call is handed its brand
      if (xb.ph === 'docs') await lmAplusDocs_(x, st, b, xb, left);
      if (xb.ph === 'asins' && left() > 40000) await lmAplusAsins_(x, st, b, xb, left);
      if (xb.ph === 'write' && left() > 30000) await lmAplusWrite_(x, st, b, xb);
      if (xb.ph === 'gave') await lmAplusGave_(x, st, b, xb);
    }
  } catch (e) {
    const m = msgOf(e);
    lmErr_(x, st, 'A+ read: ' + (/429|quota|throttl|too many/i.test(m) ? 'Amazon asked us to slow down — next tick' : m.slice(0, 180)));
    // A read that keeps failing must not hold the light passes back all day: after LM_APLUS_FAILS failed ticks (or
    // LM_APLUS_MAX_MS) today's read is given up — the last good data stays, tomorrow's read tries again.
    ap.fails = (ap.fails || 0) + 1;
  }
  if ((ap.fails || 0) >= LM_APLUS_FAILS || x.d.now() - ap.startMs > LM_APLUS_MAX_MS) {
    for (const b of LM_BRANDS) {
      const xb = ap.B[b];
      if (xb.ph === 'done' || xb.ph === 'gave') continue;
      xb.ph = 'gave'; xb.err = (ap.fails || 0) >= LM_APLUS_FAILS ? 'the read failed on ' + ap.fails + ' ticks' : 'not finished after ' + Math.round(LM_APLUS_MAX_MS / 3600000) + ' hours';
      try { await lmAplusGave_(x, st, b, xb); } catch { /* lmMeta keeps what it had */ }
    }
  }
  const busy = LM_BRANDS.some(b => ap.B[b].ph !== 'done' && ap.B[b].ph !== 'gave');
  if (busy) return;
  lmNote_(x, st, 'A+ read ' + LM_BRANDS.map(b => {
    const xb = ap.B[b];
    return LM_LABEL[b] + (xb.ph === 'done' ? ' ' + lmNf_(xb.nd) + ' documents, ' + lmNf_(xb.na || 0) + ' ASINs, ' + lmNf_(xb.calls) + ' calls' : ' NOT read (' + (xb.err || 'failed') + ') — last good data kept');
  }).join(' · '));
  st.apDay = ap.day; st.apAsk = false; st.ap = null;
  x.d.log.info({ job: x.d.nm.job(LM_JOB) }, 'lmTick: A+ read finished.');
}

/* ----- step 1: every document (searchContentDocuments), page by page ----- */
export async function lmAplusDocs_(x: LmCtx, st: J, b: Brand, xb: J, left: () => number): Promise<void> {
  const d = x.d, ld = lmListingDeps(d);
  let S: J = xb.pg ? await lmScrGet_(x, lmAplusScr_(b)) : null;
  if (xb.pg && (!S || !S.docs)) { xb.pg = 0; S = null; lmErr_(x, st, LM_LABEL[b] + ' A+: the scratch tab is gone — reading the documents again'); }
  S = S || { docs: [], tok: '' };
  const seen: Record<string, number> = {};
  let stop = '', pages = 0, done = false;
  S.docs.forEach((doc: J) => { seen[doc.k] = 1; });
  while (left() > 40000) {
    const r = await limgSp_(ld, b, '/aplus/2020-11-01/contentDocuments?marketplaceId=' + d.sp.marketplaceId_(b) + (S.tok ? '&pageToken=' + encodeURIComponent(S.tok) : ''), 'get');
    xb.calls++;
    if (r.code === 429) { stop = 'Amazon asked us to slow down (A+ documents) — next tick'; break; }
    if (r.code >= 300) {
      xb.t = (xb.t || 0) + 1;
      const why = limgErr_(r, 'A+ documents').error.slice(0, 160);
      if (r.code === 403 || xb.t >= LM_APLUS_TRIES) { xb.ph = 'gave'; xb.err = (r.code === 403 ? 'no access to the A+ Content API (403)' : 'the document list failed ' + LM_APLUS_TRIES + ' times') + ': ' + why; return; }
      stop = why + ' — trying again'; break;
    }
    xb.t = 0;
    (r.body.contentMetadataRecords || []).forEach((rec: J) => {
      const m = lmAplusMeta_(rec);
      if (m.k && !seen[m.k]) { seen[m.k] = 1; S.docs.push(m); }
    });
    pages++; xb.pg++;
    S.tok = r.body.nextPageToken || '';
    if (!S.tok || xb.pg >= LM_APLUS_PAGES_MAX) { done = true; break; }
    await d.sleep(LM_APLUS_GAP_MS);
  }
  if (stop) lmErr_(x, st, LM_LABEL[b] + ' A+: ' + stop);
  if (!pages && !done) return;
  try { await lmScrPut_(x, lmAplusScr_(b), S); }
  catch (we) { xb.pg -= pages; lmErr_(x, st, LM_LABEL[b] + ' A+: could not write the cache sheet — those pages are read again: ' + msgOf(we).slice(0, 120)); return; }
  xb.nd = S.docs.length;
  if (done) { xb.ph = 'asins'; xb.di = 0; xb.t = 0; }
}

/* ----- step 2: the ASINs of each document (listContentDocumentAsinRelations) ----- */
export async function lmAplusAsins_(x: LmCtx, st: J, b: Brand, xb: J, left: () => number): Promise<void> {
  const d = x.d, ld = lmListingDeps(d);
  const S: J = await lmScrGet_(x, lmAplusScr_(b));
  if (!S || !S.docs) { xb.ph = 'docs'; xb.pg = 0; xb.nd = 0; xb.di = 0; lmErr_(x, st, LM_LABEL[b] + ' A+: the scratch tab is gone — reading the documents again'); return; }
  let i = xb.di, stop = '', touched = 0;
  while (i < S.docs.length && left() > 40000) {
    const doc = S.docs[i], asins: string[] = [], have: Record<string, number> = {};
    let tok = '', pages = 0, bad: J = null;
    do {
      const r = await limgSp_(ld, b, '/aplus/2020-11-01/contentDocuments/' + encodeURIComponent(doc.k) + '/asins?marketplaceId=' + d.sp.marketplaceId_(b)
        + (tok ? '&pageToken=' + encodeURIComponent(tok) : ''), 'get');
      xb.calls++;
      if (r.code >= 300) { bad = r; break; }
      (r.body.asinMetadataSet || []).forEach((m: J) => { const a = String((m && m.asin) || '').toUpperCase(); if (lmIsAsin_(a) && !have[a]) { have[a] = 1; asins.push(a); } });
      tok = r.body.nextPageToken || '';
      pages++;
      await d.sleep(LM_APLUS_GAP_MS);
    } while (tok && pages < LM_APLUS_PAGES_MAX && left() > 20000);
    if (!bad && tok) { stop = 'out of time inside a long ASIN list — that document is read again next tick'; break; }
    if (bad && bad.code === 429) { stop = 'Amazon asked us to slow down (A+ ASIN lists) — next tick'; break; }
    if (bad && bad.code === 404) { doc.gone = 1; xb.t = 0; i++; touched++; continue; }                 // deleted since the search: it covers nothing
    if (bad) {
      xb.t = (xb.t || 0) + 1;
      if (xb.t < LM_APLUS_TRIES) { stop = 'ASIN list of "' + lmCut_(doc.n || doc.k, 40) + '": ' + limgErr_(bad, 'A+ ASIN list').error.slice(0, 120) + ' — trying again'; break; }
      doc.a = null; doc.af = 1; xb.miss = (xb.miss || 0) + 1; xb.t = 0; i++; touched++;
      lmErr_(x, st, LM_LABEL[b] + ' A+: gave up on the ASIN list of "' + lmCut_(doc.n || doc.k, 40) + '" — the last good list is kept');
      continue;
    }
    doc.a = asins; xb.t = 0; i++; touched++;
  }
  if (stop) lmErr_(x, st, LM_LABEL[b] + ' A+: ' + stop);
  if (touched) {
    try { await lmScrPut_(x, lmAplusScr_(b), S); }
    catch (we) { lmErr_(x, st, LM_LABEL[b] + ' A+: could not write the cache sheet — those ASIN lists are read again: ' + msgOf(we).slice(0, 120)); return; }
    xb.di = i;
  }
  if (xb.di >= S.docs.length) xb.ph = 'write';
}

/* ----- step 3: the tab — this read, and the last good list where one document's could not be read ----- */
/** (`_st`: the .gs passes LM_STATE too, and does not use it.) */
export async function lmAplusWrite_(x: LmCtx, _st: J, b: Brand, xb: J): Promise<void> {
  const S: J = await lmScrGet_(x, lmAplusScr_(b));
  if (!S || !S.docs) { xb.ph = 'docs'; xb.pg = 0; xb.nd = 0; xb.di = 0; return; }
  const old: J = await lmGet_(x, lmAplusTab_(b));
  const oldDocs: J = (old && old.ok && old.docs) || {};
  const docs: J = {}, byAsin: J = {};
  let nAsins = 0, partial = 0, approved = 0, attached = 0;
  S.docs.forEach((doc: J) => {
    if (doc.gone) return;
    const rec: J = { k: doc.k, n: doc.n, s: doc.s, t: doc.t, bd: doc.bd, u: doc.u, rr: doc.rr || [], a: doc.a === undefined ? null : doc.a };
    if (rec.a === null) {
      const was = oldDocs[doc.k];
      if (was && Array.isArray(was.a)) { rec.a = was.a.slice(); rec.as = 1; } else partial++;
    }
    docs[doc.k] = rec;
    if (rec.s === 'APPROVED') approved++;
    (rec.a || []).forEach((a: string) => { attached++; if (!byAsin[a]) { byAsin[a] = []; nAsins++; } byAsin[a].push(doc.k); });
  });
  const nDocs = Object.keys(docs).length;
  // An answer that cannot be right is a failed read, not "no A+": the last good tab stays.
  let bad = '';
  if (!nDocs && Object.keys(oldDocs).length) bad = 'Amazon listed no A+ documents, the last read had ' + Object.keys(oldDocs).length;
  else if (approved && !attached) bad = 'Amazon listed ' + nDocs + ' documents but no ASIN on any of them';
  if (bad) { xb.ph = 'gave'; xb.err = bad; return; }
  const out: J = { b, v: 1, at: lmNow_(x), atMs: x.d.now(), ok: true, calls: xb.calls, nDocs, nAsins, partial, docs, asins: byAsin };
  if (JSON.stringify(out).length > LM_PART_MAX) delete out.asins;          // Sellora works the ASIN map out from the documents
  await lmPut_(x, lmAplusTab_(b), out);
  const M: J = (await lmGet_(x, 'lmMeta')) || {};
  M.aplus = M.aplus || {};
  M.aplus[b] = { tab: lmAplusTab_(b), at: out.at, atMs: out.atMs, calls: xb.calls, docs: nDocs, asins: nAsins, partial, stale: 0, err: '' };
  await lmPut_(x, 'lmMeta', M);
  await lmDropScr_(x, lmAplusScr_(b));
  xb.na = nAsins; xb.ph = 'done';
}

/** The read failed: nothing is wiped. lmMeta says the tab (when there is one) is from an older read, and why. */
export async function lmAplusGave_(x: LmCtx, st: J, b: Brand, xb: J): Promise<void> {
  lmErr_(x, st, LM_LABEL[b] + ' A+ could not be read: ' + (xb.err || 'failed') + ' — the last good data is kept');
  try {
    const M: J = (await lmGet_(x, 'lmMeta')) || {};
    M.aplus = M.aplus || {};
    const was = M.aplus[b] || {};
    M.aplus[b] = { tab: was.tab || '', at: was.at || '', atMs: was.atMs || 0, calls: xb.calls, docs: was.docs || 0, asins: was.asins || 0, partial: was.partial || 0,
      stale: 1, err: lmCut_(xb.err || 'failed', 200), triedAt: lmNow_(x) };
    await lmPut_(x, 'lmMeta', M);
  } catch (e) { lmErr_(x, st, 'could not write lmMeta: ' + msgOf(e).slice(0, 120)); }
  await lmDropScr_(x, lmAplusScr_(b));
}
