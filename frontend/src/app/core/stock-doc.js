/* ================= CORE · STOCK DOC: the Amazon stock figures saved for the Replenish app =================
 * Screens: none of its own — Listing Health and Parent Performance call it from their refresh buttons.
 * Does: writes one brand's Amazon stock per SKU to Firestore stock/{brand}, and refuses an empty report.
 * Main functions: saveStockDoc(brand, map, inMap, askedAt) → the number of SKUs saved; stockInMap(rows) → the units on the way. */

/* ================= AMAZON STOCK, SAVED FOR THE REPLENISH APP =================
 * Listing Health's and Parent Performance's refresh save the Amazon stock per SKU to Firestore stock/{brand}; the
 * Replenish app's Shopify screen reads it. Kept here when the hidden Shopify Orders code left Sellora (2026-10-01). */
// Save { sku: quantity } for one brand as stock/{brand} = { m: the map, n: how many SKUs, at: when }. Throws when
// the map is empty, so a report that came back blank never wipes the quantities already saved.
// STOCK ON THE WAY (25 Nov 2026): `inMap` (from stockInMap below) is saved as one EXTRA field, in = { sku: [working,
// shipped, receiving] }. m, n and at are written exactly as before, and the Replenish app reads only those. With no
// inMap (a backend that does not send inbound yet) the field is left out, so the Forecast says "Inbound: unknown".
/* THE TIME IS THE REPORT'S (24 Dec 2026). People who ask within 30 minutes share one Amazon report (backend: modules/inventory/share.ts), so
 * "now" can be half an hour too new. The backend says when Amazon was asked (`at` of age:create): pollReport hands it on as askedAt,
 * and it is what is saved and shown. stockAskedAt(askedAt) → that Date, or null when the backend does not say (old Apps Script) or says
 * no time: then it is now, as before. */
function stockAskedAt(askedAt) {
  const t = askedAt ? new Date(askedAt) : null;
  return t && !isNaN(t.getTime()) ? t : null;
}
/* NEW SELLORA'S OWN STOCK (16 Dec 2026). On new Sellora's backend the stock comes from new Sellora's Supabase, kept fresh by
 * its copy (sellora erp-copy) (Amazon → Supabase → backend → page), through the read-only route stock:get — not from the shared saved copy
 * stock/{brand}, which the Replenish app reads and which the page must not write from here. stockSnap(b) answers exactly as
 * getDoc(doc(db, 'stock', b)) does (exists(), data() with m, in, n and at.toDate()), so every reader stays as it was. */
// Does this route go to new Sellora's backend (frontend/config/backend.js: the route, else the default, set to "new")? The
// routes made for new Sellora (stock:get, daypart:*) have no Apps Script twin: a page on Apps Script never asks them.
function onNewBackend(route) {
  try {
    const c = (typeof window !== 'undefined' && window.SELLORA_BACKEND) || null;
    return !!(c && c.newBackendUrl) && ((c.routes || {})[route] || c['default']) === 'new';
  } catch (e) { return false; }
}
const stockFromSellora = () => onNewBackend('stock:get');
// One brand's stock as a getDoc snapshot: from new Sellora's backend there, else the shared saved copy.
// FAST (17 Dec 2026): several tabs read the same brand's stock. One answer per brand is shared for 5 minutes (and one call in
// flight is shared too), so opening tab after tab asks the backend once; Refresh (stockSnapForget) reads it again.
const STOCK_SNAP_MS = 5 * 60 * 1000;
const STOCK_SNAP = {};
function stockSnapForget() { Object.keys(STOCK_SNAP).forEach(k => delete STOCK_SNAP[k]); }
async function stockSnap(brand) {
  if (!stockFromSellora()) return getDoc(doc(db, 'stock', brand));
  const hit = STOCK_SNAP[brand];
  if (!hit || Date.now() - hit.t > STOCK_SNAP_MS) STOCK_SNAP[brand] = { t: Date.now(), p: baCallNet({ route: 'stock:get', brand }) };
  const e = STOCK_SNAP[brand];
  let r;
  try { r = await e.p; } catch (x) { if (STOCK_SNAP[brand] === e) delete STOCK_SNAP[brand]; throw x; }
  if (!r || r.ok === false) { if (STOCK_SNAP[brand] === e) delete STOCK_SNAP[brand]; }
  const at = r && r.at ? new Date(r.at) : null;
  const d = r && !r.none ? { m: Object.assign({}, r.m), n: r.n || 0, at: at && !isNaN(at.getTime()) ? { toDate: () => at } : null } : null;
  if (d && r.in && typeof r.in === 'object') d.in = Object.assign({}, r.in);   // copies: a reader may change its own
  // a: Amazon's ASIN per SKU; rsv: FC transfer per SKU (null on the backend = unknown: left off, as the shared copy has none)
  if (d && r.a && typeof r.a === 'object') d.a = Object.assign({}, r.a);
  if (d && r.rsv && typeof r.rsv === 'object') d.rsv = Object.assign({}, r.rsv);
  return { exists: () => !!d, data: () => d, fromSellora: true };
}
// What the same copy knows of each SKU besides its stock (2 Jan 2027; backend modules/inventory/stock.ts, asked with more=1): its parent, colour, size and
// sub-category, its unsellable units, AWD and the months on the way. null on Apps Script, and from a backend that does not know the question yet.
async function stockMore(brand) {
  if (!stockFromSellora()) return null;
  const r = await baCallNet({ route: 'stock:get', brand, more: 1 });
  return r && r.ok !== false && r.more && r.more.v && typeof r.more.v === 'object' ? r.more : null;
}
async function saveStockDoc(brand, map, inMap, askedAt) {
  const n = Object.keys(map || {}).length;
  if (!n) {
    throw new Error(`Amazon's stock report for ${BRAND_NAME[brand] || brand} came back with no rows, `
      + 'so nothing was saved — the quantities you already had are untouched. '
      + 'Amazon is usually still building the report; try again in a few minutes.');
  }
  const at = stockAskedAt(askedAt);
  const data = { m: map, n, at: at || serverTimestamp() };
  if (inMap && typeof inMap === 'object') data.in = inMap;
  // On new Sellora's backend the stock is new Sellora's own (stockSnap): the shared copy the Replenish app reads is never
  // written from here. What was just read from Amazon is used on this page until the next visit.
  if (!stockFromSellora()) await setDoc(doc(db, 'stock', brand), data);
  stockDocInMemory(brand, map, inMap, at);
  return n;
}
// THE COPY THE PAGES READ (3 Dec 2026): the Forecast and Inventory Guard read the stock once per visit into VI.data.stock. A save
// here puts the new figures and time straight into that copy (the Forecast's own foRsPut, as its Refresh stock does), so a refresh
// in Listing Health or Parent Performance moves "Stock read …" on Inventory Guard at once — before, it stayed on the old
// time until a reload. The document as saved is what the copy says: m, in, and its time (it holds no reserved / on-hand).
function stockDocInMemory(brand, map, inMap, at) {
  try {
    if (typeof VI === 'undefined' || !VI.data || typeof foRsPut !== 'function') return;
    foRsPut(brand, { m: map, in: inMap && typeof inMap === 'object' ? inMap : null, at: (at || new Date()).toISOString(), rs: null, oh: null }, (VI.data.stock || {})[brand]);
  } catch (e) { /* the saved document is what counts; the copy is read again on the next visit */ }
}

// The report's rows → { sku: [working, shipped, receiving] } for the SKUs with units on the way (a SKU left out has
// none: that is how the Forecast reads it). null when the report carried no inbound at all — unknown, never 0.
function stockInMap(rows) {
  const list = rows || [];
  if (!list.some(row => Array.isArray(row.inb))) return null;
  const out = {};
  list.forEach(row => {
    if (!row.sku || !Array.isArray(row.inb)) return;
    const p = [0, 1, 2].map(j => Math.max(0, Number(row.inb[j]) || 0));
    if (p[0] + p[1] + p[2] > 0) out[row.sku] = p;
  });
  return out;
}
