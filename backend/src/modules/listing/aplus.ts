/* ListingMatch.gs — ONE A+ document, when a person asks for it (?lh=aplusdoc), translated line for line: lmAplusDoc_
 * and what it calls (lmAplusMeta_, lmAplusReasons_, lmCut_). The rest of ListingMatch.gs (the lmTick timer, the A+
 * sweep) is batch 12.
 *
 *   GET ?lh=aplusdoc&brand=&doc=<contentReferenceKey>[&asins=1]
 *     → { ok, key, name, status, type, badges, updated, reasons, contentType, subType, locale, modules, readAt[, asins | asinsError] }
 *   Reads only: getContentDocument and listContentDocumentAsinRelations (A+ reads, core/amazon/writes.ts). */
import type { Brand } from '../../core/amazon/types.ts';
import { limgErr_, limgSp_, lmCut_, type J, type ListingDeps } from './plumbing.ts';

/** ListingMatch.gs LM_APLUS_REASON_MAX. */
export const LM_APLUS_REASON_MAX = 300;

/** Any rejection reason Amazon sends with a document (a field whose name says reject / reason / violation). */
export function lmAplusReasons_(rec: J): string[] {
  const out: string[] = [];
  const take = (v: J): void => {
    if (v == null) return;
    if (typeof v === 'string') { if (v.trim() && out.indexOf(v.trim()) < 0) out.push(lmCut_(v, LM_APLUS_REASON_MAX)); return; }
    if (Array.isArray(v)) { v.forEach(take); return; }
    if (typeof v === 'object') { take(v.message || v.description || v.reason || v.text || v.code || null); }
  };
  [rec || {}, (rec && rec.contentMetadata) || {}].forEach((o: J) => {
    Object.keys(o).forEach(key => { if (/reject|reason|violation/i.test(key)) take(o[key]); });
  });
  return out.slice(0, 5);
}

/** One document of the search answer, as kept. */
export function lmAplusMeta_(rec: J): J {
  const m = (rec && rec.contentMetadata) || {};
  const bd = (m.badgeSet || []).map((s: J) => String(s).toUpperCase());
  return { k: String((rec && rec.contentReferenceKey) || ''), n: lmCut_(m.name, 140), s: String(m.status || '').toUpperCase(), u: String(m.updateTime || ''),
    bd: bd, t: bd.indexOf('PREMIUM') >= 0 ? 'Premium' : bd.indexOf('STANDARD') >= 0 ? 'Basic' : '', rr: lmAplusReasons_(rec) };
}

export async function lmAplusDoc_(d: ListingDeps, brand: Brand, keyIn: string | undefined, withAsins: string | undefined): Promise<J> {
  const key = String(keyIn || '').trim();
  if (!key) return { ok: false, error: 'no document key' };
  const mk = d.sp.marketplaceId_(brand);
  const r = await limgSp_(d, brand, '/aplus/2020-11-01/contentDocuments/' + encodeURIComponent(key) + '?marketplaceId=' + mk + '&includedDataSet=CONTENTS,METADATA', 'get');
  if (r.code >= 300) return limgErr_(r, 'A+ document');
  const rec = r.body.contentRecord || {}, m = lmAplusMeta_({ contentReferenceKey: key, contentMetadata: rec.contentMetadata });
  const doc = rec.contentDocument || {};
  const modules = (doc.contentModuleList || []).slice(0, 12).map((mod: J) => {
    const texts: string[] = [], imgs: { id: string; alt: string }[] = [];
    const walk = (v: J, depth: number): void => {
      if (v == null || depth > 8) return;
      if (Array.isArray(v)) { v.forEach(y => { walk(y, depth + 1); }); return; }
      if (typeof v !== 'object') return;
      if (typeof v.uploadDestinationId === 'string' && imgs.length < 6) imgs.push({ id: v.uploadDestinationId, alt: lmCut_(v.altText || '', 80) });
      if (typeof v.value === 'string' && v.value.trim() && texts.length < 6) texts.push(lmCut_(v.value, 200));
      Object.keys(v).forEach(kk => { if (kk !== 'value' && kk !== 'decoratorSet') walk(v[kk], depth + 1); });
    };
    walk(mod, 0);
    return { type: String(mod.contentModuleType || ''), texts: texts, imgs: imgs };
  });
  const out: J = { ok: true, key: key, name: m.n || lmCut_(doc.name, 140), status: m.s, type: m.t, badges: m.bd, updated: m.u, reasons: m.rr.concat(lmAplusReasons_(rec)).slice(0, 5),
    contentType: String(doc.contentType || ''), subType: String(doc.contentSubType || ''), locale: String(doc.locale || ''), modules: modules, readAt: d.now() };
  if (withAsins) {
    let asins: string[] | null = [], tok = '', pages = 0;
    do {
      const a = await limgSp_(d, brand, '/aplus/2020-11-01/contentDocuments/' + encodeURIComponent(key) + '/asins?marketplaceId=' + mk + (tok ? '&pageToken=' + encodeURIComponent(tok) : ''), 'get');
      if (a.code >= 300) { out.asinsError = limgErr_(a, 'A+ ASIN list').error.slice(0, 200); asins = null; break; }
      (a.body.asinMetadataSet || []).forEach((x: J) => { if (x && x.asin) asins!.push(String(x.asin).toUpperCase()); });
      tok = a.body.nextPageToken || '';
      pages++;
    } while (tok && pages < 20);
    out.asins = asins;
  }
  return out;
}
