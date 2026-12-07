/* ListingImages.gs — the READ routes, translated line for line (sections 3, 4 and limgHistory_ of section 5).
 *
 *   GET ?limg=get&brand=SP|CPC&sku=…  or  &asin=…        limgGet_: both views of the image stack (the catalogue = what
 *                                                         shoppers see, our listing = what this seller submitted), the
 *                                                         product type, status and open issues
 *   GET ?limg=page&brand=&token=&pages=N[&after=&before=][&count=1]   limgPage_: the whole catalogue, 20 a page
 *   GET ?limg=history[&sku=]                              limgHistory_: every image change sent (LIMG_LOG)
 * The writes of this file (POST limg=patch, limg=upload) are batch 10. */
import type { Brand } from '../../core/amazon/types.ts';
import type { Query } from '../../core/router/route-key.ts';
import { LIMG_ATTR, LIMG_SLOTS, limgErr_, limgSp_, sellerOrError, setBrand_, type J, type ListingDeps } from './plumbing.ts';
import { readPropertyLog } from './logs.ts';

/* ---- 3. READ ONE LISTING ---- */

/** Which of OUR SKUs sit on an ASIN. One ASIN can carry several (FBA + MFN, old + new). */
async function limgSkusForAsin_(d: ListingDeps, brand: Brand, seller: string, asin: string): Promise<J> {
  const r = await limgSp_(d, brand, '/listings/2021-08-01/items/' + seller + '?marketplaceIds=' + d.sp.marketplaceId_(brand) +
    '&identifiers=' + asin + '&identifiersType=ASIN&includedData=summaries&pageSize=20', 'get');
  if (r.code >= 300) return limgErr_(r, 'Finding the SKU for ' + asin);
  return {
    ok: true, skus: (r.body.items || []).map((it: J) => {
      const s = (it.summaries && it.summaries[0]) || {};
      return { sku: it.sku, status: (s.status || []).join(','), fnsku: s.fnSku || '' };
    }),
  };
}

/** What shoppers see: the catalogue's images by slot, largest size of each. */
async function limgCatalog_(d: ListingDeps, brand: Brand, asin: string): Promise<J> {
  const r = await limgSp_(d, brand, '/catalog/2022-04-01/items/' + asin + '?marketplaceIds=' + d.sp.marketplaceId_(brand) +
    '&includedData=images,summaries,relationships', 'get');
  if (r.code >= 300) return { ok: false, error: limgErr_(r, 'Catalogue').error };
  const slots: J = {};
  const imgs: J[] = (r.body.images && r.body.images[0] && r.body.images[0].images) || [];
  imgs.forEach(im => {
    if (!im || !im.variant || !im.link) return;
    const w = Number(im.width) || 0;
    if (!slots[im.variant] || w > slots[im.variant].w) slots[im.variant] = { w: w, h: Number(im.height) || 0, link: im.link };
  });
  const s = (r.body.summaries && r.body.summaries[0]) || {};
  let parent = '';
  ((r.body.relationships && r.body.relationships[0] && r.body.relationships[0].relationships) || []).forEach((rel: J) => {
    if (rel.parentAsins && rel.parentAsins.length) parent = rel.parentAsins[0];
  });
  return { ok: true, slots: slots, title: s.itemName || '', color: s.color || '', size: s.size || '', parent: parent };
}

/** GET ?limg=get&brand=SP|CPC&sku=…   or   &asin=… */
export async function limgGet_(d: ListingDeps, p: Query): Promise<J> {
  const brand = setBrand_(p.brand);
  let sku = String(p.sku || '').trim(), asin = String(p.asin || '').trim().toUpperCase();
  const so = await sellerOrError(d, brand, /^[A-Z0-9]{10}$/.test(asin) ? asin : '');
  if ('err' in so) return so.err;
  const seller = so.seller;

  let choices: J = null;
  if (!sku) {
    if (!/^[A-Z0-9]{10}$/.test(asin)) return { ok: false, error: 'Give a SKU or an ASIN.' };
    const f = await limgSkusForAsin_(d, brand, seller, asin);
    if (!f.ok) return f;
    if (!f.skus.length) return { ok: false, error: 'This brand has no listing on ' + asin + '. Is it the other brand?' };
    choices = f.skus;
    sku = f.skus[0].sku;
  }

  const r = await limgSp_(d, brand, '/listings/2021-08-01/items/' + seller + '/' + encodeURIComponent(sku) +
    '?marketplaceIds=' + d.sp.marketplaceId_(brand) + '&includedData=summaries,attributes,issues', 'get');
  if (r.code >= 300) {
    const bad = limgErr_(r, 'Reading listing ' + sku);
    bad.seller = seller;
    return bad;
  }
  const b = r.body, s = (b.summaries && b.summaries[0]) || {};
  const at = b.attributes || {};
  const listing: J = {};
  LIMG_SLOTS.forEach(slot => {
    const v = at[LIMG_ATTR[slot]!];
    if (v && v.length && v[0].media_location) listing[slot] = v[0].media_location;
  });
  asin = s.asin || asin;
  const cat = asin ? await limgCatalog_(d, brand, asin) : { ok: false, error: 'no ASIN on this listing yet' };
  return {
    ok: true, brand: brand, seller: seller, sku: b.sku || sku, asin: asin,
    productType: s.productType || '', status: s.status || [], title: s.itemName || cat.title || '',
    mainImage: s.mainImage ? s.mainImage.link : '',
    listing: listing, catalog: cat.ok ? cat.slots : {}, catalogError: cat.ok ? '' : cat.error,
    parent: cat.parent || '', color: cat.color || '', size: cat.size || '',
    issues: (b.issues || []).map((i: J) => ({ severity: i.severity, code: i.code, message: i.message, attrs: i.attributeNames || [] })),
    skuChoices: choices,
  };
}

/* ---- 4. WHOLE CATALOGUE ---- */

/** GET ?limg=page&brand=&token=&pages=N — 20 listings a page, up to `pages` pages per call (40 s at most). */
export async function limgPage_(d: ListingDeps, p: Query): Promise<J> {
  const brand = setBrand_(p.brand);
  const so = await sellerOrError(d, brand, '');
  if ('err' in so) return so.err;
  const seller = so.seller, mk = d.sp.marketplaceId_(brand);
  let token = String(p.token || '');
  const maxPages = Math.min(Number(p.pages) || 10, 40);
  /* AMAZON STOPS A SEARCH AT 1,000 RESULTS: the caller walks CREATED-DATE WINDOWS; `count=1` asks only how many a window
   * holds. Sorted by SKU so a listing edited mid-walk cannot move between pages. */
  const win = (p.after ? '&createdAfter=' + encodeURIComponent(p.after) : '') +
    (p.before ? '&createdBefore=' + encodeURIComponent(p.before) : '');
  if (p.count) {
    const c = await limgSp_(d, brand, '/listings/2021-08-01/items/' + seller + '?marketplaceIds=' + mk +
      '&includedData=summaries&pageSize=1' + win, 'get');
    if (c.code >= 300) return limgErr_(c, 'Counting listings');
    return { ok: true, total: c.body.numberOfResults };
  }
  const t0 = d.now();
  let items: J[] = [], pages = 0, total: J = null;
  while (pages < maxPages && d.now() - t0 < 40000) {
    const path = '/listings/2021-08-01/items/' + seller + '?marketplaceIds=' + mk +
      '&includedData=summaries,attributes,issues&pageSize=20&sortBy=sku&sortOrder=ASC' + win +
      (token ? '&pageToken=' + encodeURIComponent(token) : '');
    const r = await limgSp_(d, brand, path, 'get');
    if (r.code >= 300) { const bad = limgErr_(r, 'Listing page'); bad.items = items; bad.next = token; return bad; }
    if (total == null) total = r.body.numberOfResults;
    const got = (r.body.items || []).map(limgShape_);
    await limgLiveAdd_(d, brand, got);
    items = items.concat(got);
    pages++;
    token = (r.body.pagination && r.body.pagination.nextToken) || '';
    if (!token) break;
  }
  return { ok: true, items: items, next: token, total: total, pages: pages };
}

/** One listing, short: ie / iw = ERRORs / WARNINGs, im = the first error in Amazon's words, iss = up to 8 issues. */
export function limgShape_(it: J): J {
  const s = (it.summaries && it.summaries[0]) || {}, at = it.attributes || {};
  const iss: J[] = it.issues || [];
  let ie = 0, iw = 0, im = '';
  iss.forEach(i => {
    if (i.severity === 'ERROR') { ie++; if (!im) im = String(i.message || '').slice(0, 140); }
    else if (i.severity === 'WARNING') iw++;
  });
  const one = (k: string, f?: string) => { const v = at[k]; return v && v[0] ? (f ? v[0][f] : v[0].value) : ''; };
  const img: J = {};
  LIMG_SLOTS.forEach(slot => {
    const v = at[LIMG_ATTR[slot]!];
    if (v && v[0] && v[0].media_location) img[slot] = v[0].media_location;
  });
  const rel = at.child_parent_sku_relationship && at.child_parent_sku_relationship[0];
  return {
    sku: it.sku, asin: s.asin || '', st: (s.status || []).join(','), pt: s.productType || '',
    t: String(s.itemName || '').slice(0, 160), main: s.mainImage ? s.mainImage.link : '',
    lvl: one('parentage_level'), psku: rel ? (rel.parent_sku || '') : '',
    c: one('color'), z: one('size'), img: img,
    ie: ie, iw: iw, im: im,
    iss: iss.slice(0, 8).map(i => {
      const o: J = { s: String(i.severity || '').charAt(0), c: String(i.code || ''), m: String(i.message || '').slice(0, 220), a: (i.attributeNames || []).slice(0, 4) };
      const e = ((i.enforcements && i.enforcements.actions) || []).map((x: J) => String((x && x.action) || '')).filter(Boolean);
      if (e.length) o.e = e;
      return o;
    }),
  };
}

/** What shoppers actually see, added to each shaped listing as `live` (slot → url) and `pa` (parent ASIN). */
async function limgLiveAdd_(d: ListingDeps, brand: Brand, list: J[]): Promise<void> {
  const asins: string[] = [];
  list.forEach(x => { if (/^[A-Z0-9]{10}$/.test(x.asin) && asins.indexOf(x.asin) < 0) asins.push(x.asin); });
  if (!asins.length) return;
  const r = await limgSp_(d, brand, '/catalog/2022-04-01/items?marketplaceIds=' + d.sp.marketplaceId_(brand) + '&identifiers=' + asins.join(',') +
    '&identifiersType=ASIN&pageSize=20&includedData=images,relationships', 'get');
  if (r.code >= 300) { list.forEach(x => { x.liveErr = 'catalogue ' + r.code; }); return; }
  const by: J = {};
  (r.body.items || []).forEach((it: J) => {
    const slots: J = {}, best: J = {};
    ((it.images && it.images[0] && it.images[0].images) || []).forEach((im: J) => {
      if (!im || !im.variant || !im.link) return;
      const w = Number(im.width) || 0;
      if (!best[im.variant] || w > best[im.variant]) { best[im.variant] = w; slots[im.variant] = im.link; }
    });
    let pa = '';
    ((it.relationships && it.relationships[0] && it.relationships[0].relationships) || []).forEach((rel: J) => {
      if (rel.parentAsins && rel.parentAsins.length) pa = rel.parentAsins[0];
    });
    by[it.asin] = { live: slots, pa: pa };
  });
  list.forEach(x => {
    const b = by[x.asin];
    if (b) { x.live = b.live; x.pa = b.pa; } else if (x.asin) x.liveErr = 'not in catalogue';
  });
}

/* ---- 5. THE LOG (read) ---- */

/** GET ?limg=history[&sku=] */
export async function limgHistory_(d: ListingDeps, sku: string | undefined): Promise<J> {
  let list = await readPropertyLog(d, 'LIMG_LOG');
  if (sku) list = list.filter(r => r.sku === sku);
  return { ok: true, rows: list };
}
