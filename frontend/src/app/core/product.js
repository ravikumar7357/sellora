/* ================= ONE RULE FOR A PRODUCT'S NAME AND PHOTO (2 Jan 2027) =================
 * Screens: none of its own. Product Performance (ads/ppc-new.js, where all of this stood until today), the Campaign builder, Campaigns' Parents, and
 * any page that names a product: each one shows the same photo, the same sub-category and the same category for it.
 * A product here is { key, asins, brand, parent, title, old }: key its ASIN or its parent's, asins the ASINs under it.
 * Main functions: pdCalled (what to call it), PD_AGAIN (a page to draw again when more is known), pxNameOf (sub-category), pxCatOf + pxCatFill (category), pxImages + pxPic + pxSize (photo, colour and size).
 * The px names and the key in the browser are Product Performance's own, kept, because the pages above call them. */

/** What a page calls a product: how 'sub' (the default) its sub-category, 'cat' its category; where the one asked for is not known, its category, then its title.
 *  Product Performance opens on its category (PX.nm) and has the switch; other pages start on the sub-category. */
const pdCalled = (e, how = 'sub') => (how === 'sub' && pxNameOf(e)) || pxCatOf(e) || String((e && (e.title || e.key)) || '').replace(/^~\s*/, '');

// Pages that draw again when photos or categories come in: each adds its own function here, which looks whether its page is on screen.
const PD_AGAIN = [];
const pdAgain = () => PD_AGAIN.forEach(f => f());

/* Pictures come from Image Manager's snapshot, which the rules open only to Image Manager and Listing
 * Errors. Anyone else gets a lettered tile — never an error, since a missing picture loses nothing. */
let PX_IMG = null;
// Load the pictures (asin → { u: url, c: colour, z: size }) from Image Manager's lists when allowed, then redraw.
async function pxImages() {
  if (PX_IMG) return;
  PX_IMG = {};
  if (!(ME.admin || ME.tabs.includes('img') || ME.tabs.includes('lerr'))) return;
  for (const b of adBrands()) {
    try {
      if (!(b in IML)) await imListLoad(b);
      (IML[b]?.items || []).forEach(x => {
        const a = String(x.asin || '').trim().toUpperCase();
        if (!a || PX_IMG[a]) return;
        PX_IMG[a] = { u: (x.live || {}).MAIN || (x.img || {}).MAIN || '', c: x.c || '', z: x.z || '' };
      });
    } catch (e) { /* no pictures for that brand — tiles instead */ }
  }
  pdAgain();
}
// The picture tile for a product: the first ASIN with a picture, else a lettered tile.
// tip: the words shown when the mouse is on it (the table: the long title, which the row no longer spells out).
function pxPic(asins, label, small, tip) {
  const hit = asins.map(a => PX_IMG && PX_IMG[a]).find(x => x && x.u);
  const cls = 'px-pic' + (small ? ' px-sm' : ''), t = String(tip || '').replace(/^~\s*/, '');
  const say = t ? ` role="img" aria-label="${pxEsc(t)}" title="${pxEsc(t)}"` : '';
  if (hit) return `<span class="${cls}"${say}><img src="${pxEsc(imThumb(hit.u))}" alt="" loading="lazy" decoding="async"></span>`;
  return `<span class="${cls} px-noimg"${say || ' aria-hidden="true"'}>${pxEsc((label || '?').replace(/^~\s*/, '').charAt(0).toUpperCase())}</span>`;
}
// "colour · size" of one ASIN from the pictures snapshot, or ''.
function pxSize(a) {
  const x = PX_IMG && PX_IMG[a];
  return x ? [x.c, x.z].filter(Boolean).join(' · ') : '';
}

/* ---------- category: Amazon's product type (22 Dec 2026, Palak ma'am: "picture, parent ASIN and category are enough") ----------
 * Amazon's own word for what a listing is (TABLECLOTH, PLACEMAT …), from the listing cache every Listing screen reads
 * (listing/listing-match.js LM: one record per SKU, its product type in `pt`). Read once the page has its own figures (pxCatFill), and
 * kept in this browser (PX_CAT_KEY), so the next visit has it from the first drawing. A product whose type is not known (yet) shows
 * its title, as before. PX_CAT: asin → product type. */
const PX_CAT_KEY = 'pxCats';
let PX_CAT = null, PX_CATM = new Map(), PX_CAT_BUSY = false;
function pxCats() {
  if (PX_CAT) return PX_CAT;
  PX_CAT = {};
  try {
    Object.entries((JSON.parse(localStorage.getItem(PX_CAT_KEY) || 'null') || {}).v || {}).forEach(([pt, as]) => String(as).split(' ').forEach(a => { PX_CAT[a] = pt; }));
  } catch (e) { /* nothing kept: read below */ }
  return PX_CAT;
}
// "TABLE_RUNNER" → "Table runner".
const pxCatName = pt => { const t = String(pt || '').replace(/_/g, ' ').trim().toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
// A row's category: the type most of its ASINs have ('' when none is known, and for the row that gathers old listings).
function pxCatOf(e) {
  if (!e || e.old) return '';
  const key = e.key + '|' + e.asins.length;
  if (PX_CATM.has(key)) return PX_CATM.get(key);
  const C = pxCats(), n = {};
  [e.key].concat(e.asins).forEach(a => { if (C[a]) n[C[a]] = (n[C[a]] || 0) + 1; });
  const v = pxCatName(Object.keys(n).sort((a, b) => n[b] - n[a])[0]);
  PX_CATM.set(key, v);
  return v;
}
/* ---------- sub-category: the product's own name (25 Dec 2026, Vishesh: "I need updated names here") ----------
 * Many families share one category ("Decorative pillow cover") while Sellora has a name of its own for them. In this order:
 *   1. the name typed by hand (PNAME, parentnames/{brand}: Listing Audit, or the pencil beside the name here);
 *   2. Amazon's own name for the parent (Listing Health's parentNames), without the brand, the size, the pack and the filler words;
 *   3. '' = none, so the row keeps its category: a listing with no parent, or a parent known only by a size's title.
 * Cotton Print Club's start with "CPC", as most of the typed ones do: both brands have a Round Tablecloth and a Ruffle Pillow Cover.
 * A size shows its parent's name. */
const PX_BRANDW = /^(?:ridhi|cpc|cotton print club|(?:(?:the|my) )?whims\w+ corner)\b[\s,:–-]*/i;
const PX_FILLW = /\b(?:hand )?block print(?:ed)?\b|\b100% (?:pure )?cotton\b|\b(?:set|pack) of \d+\b|\b\d+(?:\.\d+)?["”]?(?:\s*x\s*\d+(?:\.\d+)?["”]?)+(?:\s*(?:inches|inch|in)\b)?/gi;
function pxNameCut(t) {
  let x = String(t || '').trim(), was;
  do { was = x; x = x.replace(PX_BRANDW, ''); } while (x !== was);
  x = x.split(/\s*[|,]|\s+[-–]\s+|\s+(?:for|with)\s+/i)[0].replace(PX_FILLW, ' ').replace(/\s+/g, ' ').trim();
  if (x.length > 44) x = x.slice(0, 44).replace(/\s+\S*$/, '');
  return x.charAt(0).toUpperCase() + x.slice(1);
}
function pxNameOf(e) {
  if (!e || e.old) return '';
  const p = e.parent || e.key, n = PNAME[e.brand]?.[p]?.v || pxNameCut(HEALTH[e.brand]?.parentNames?.[p]);
  return n && e.brand === 'CPC' && !/^cpc\b/i.test(n) ? 'CPC ' + n : n;
}

// Take the product types from the listing cache: this browser's copy of it, then the backend's when that one has none. Redraws
// when they changed something. Never in the page's way: it starts when the page has its figures.
async function pxCatFill() {
  if (PX_CAT_BUSY || typeof lmEnsure !== 'function' || typeof LM === 'undefined') return;
  PX_CAT_BUSY = true;
  try {
    await adsSettled();
    await lmEnsure();
    if (!LM.list.SP && !LM.list.CPC) await lmSettled();
    const now = Object.assign({}, pxCats());
    let changed = false;
    ['SP', 'CPC'].forEach(b => { if (LM.list[b]) LM.list[b].forEach(r => {
      const a = String((r && r.asin) || '').toUpperCase(), pt = String((r && r.pt) || '').toUpperCase();
      if (a && pt && now[a] !== pt) { now[a] = pt; changed = true; }
    }); });
    if (!changed) return;
    PX_CAT = now;
    PX_CATM = new Map();
    const v = {};
    Object.keys(now).forEach(a => { v[now[a]] = (v[now[a]] ? v[now[a]] + ' ' : '') + a; });
    try { localStorage.setItem(PX_CAT_KEY, JSON.stringify({ at: Date.now(), v })); } catch (e) { /* this visit only */ }
    pdAgain();
  } catch (e) { /* the titles stay */ } finally { PX_CAT_BUSY = false; }
}
