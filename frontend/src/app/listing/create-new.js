/* ================= LISTING · CREATE LISTING — B · NEW, FROM COMPETITORS ("Flat File Pro", phase 1, 30 Nov 2026) =================
 * Create Listing's start has two cards: "A · From our SKU (existing)" (the clone, create-listing.js, unchanged) and "B · New — from
 * competitors" (this file). B is for a product we do not sell yet:
 *   1 PASTE up to 5 competitor ASINs or Amazon links (cnParse: the ASIN is taken out of any amazon.* link; anything else is said).
 *   2 FETCH — READ-ONLY, nothing is sent: ?lfix=comp (ListingCreate.gs lcreateComp_: Catalog Items attributes, summaries, sales ranks,
 *     product types, classifications + the buy-box price). Until that route is deployed, the live ?lfix=cat (Catalog Items attributes) —
 *     title, bullets and attributes, no rank / price / product type ("needs the backend update"). Five small cards side by side and the
 *     COMMON WORDS (words most of them use; never a brand name). Their A+ and Amazon's "Top highlights" are in no API — never read.
 *   3 OUR BASICS, typed: brand (the screen's brand), product type (the competitors' most common one, editable), product word, colour,
 *     size (kept exactly as typed), material, design / pattern name, print words, price.
 *   4 ✨ GENERATE (listing-ai.js aiAsk, page task new_listing — ListingAI.gs): 3 titles (pick 1), 7 bullets (tick up to the product
 *     type's maximum from Amazon's schema, ?lfix=schema bullet_point maxItems, default 5; drag or ↑ ↓ to reorder), Item Highlights,
 *     a description, search terms. Without the AI (not set up / failed): prepared by our rules from the typed facts only.
 *     EVERY option goes through the same house-style fixes and checks as the rest of Sellora (aiTitleAutoFix in OUR title order
 *     Brand · Colour · Hand Block Print · Shape · Product · Size Inch, aiTextSwap, aiKwClean, aiCheck) + the COPIED-PHRASE
 *     GUARD (cnCopied: any run of 8+ words that a competitor's title / bullets / description also has). Issues in plain words; picking is
 *     never blocked.
 *   5 USE SELECTED fills the normal Create Listing form (title, the ticked bullets in their order, description, search terms, Item
 *     Highlights = title_differentiation, product type, colour, size, price, material) and reads the product type's required fields
 *     (?lfix=schema). A new family: the parent SKU and theme are set (the parent is not on Amazon yet — the flat file's parent row,
 *     phase 2). From there Create Listing works as before: Check with Amazon → approve is still the ONLY way anything is sent.
 * State lives in CL.cn (create-listing.js CL — so the draft keeps it). Every name starts with cn / CN. */

const CN_MAX = 5;                       // competitor ASINs at most
const CN_COPY_RUN = 8;                  // a run of this many words a competitor also has = copied
const CN_BULLETS = 7, CN_TITLES = 3, CN_BMAX_DEF = 5, CN_HL_MAX = 125;
// (2 Dec 2026) the bullet maximum of a product type when Amazon's schema could not be read (it wins when it is read)
const CN_BMAX_PT = { TABLECLOTH: 7 };
const CN_HL_ATTR = 'title_differentiation';      // Item Highlights (season-planner.js SP_HL_ATTR)
const CN_PRINT_DEF = 'Hand Block Print';
// The competitor attributes shown on the cards (Catalog Items names, the first that holds a value)
const CN_ATTRS = [['material', 'Material', ['material', 'fabric_type']], ['size', 'Size', ['size', 'item_length_width']], ['shape', 'Shape', ['item_shape']],
  ['colour', 'Colour', ['color']], ['pattern', 'Pattern', ['pattern', 'pattern_name']], ['style', 'Style', ['style', 'style_name']], ['theme', 'Theme', ['theme']],
  ['care', 'Care', ['care_instructions']], ['weight', 'Weight', ['item_weight']], ['dims', 'Dimensions', ['item_dimensions', 'item_package_dimensions']]];
const CN_STOP = new Set(('a an and or the for with of to in on by at from as is are be this that these those it its your you our we us our all any more most very can will '
  + 'into onto than then so such each every other also just only not no nor but if when while about over under up out off per x inch inches cm '
  + 'set pack pcs pc piece pieces new one two three four five six eight ten').split(/\s+/));

function cnBlank() {
  return { input: '', asins: [], bad: [], comps: [], via: '', fetchedAt: 0, notFound: [],
    basics: { pt: '', product: '', colour: '', size: '', material: '', design: '', print: '', price: '', pack: '' },     // ALL empty: never a default fact
    gen: null, bmax: CN_BMAX_DEF, used: false };
}
// Mode B's state, the SAME objects every time (missing keys filled in place — a reference held across a read never goes stale).
const cnS = () => {
  if (!CL.cn) CL.cn = cnBlank();
  const b = cnBlank();
  Object.keys(b).forEach(k => { if (CL.cn[k] == null) CL.cn[k] = b[k]; });
  Object.keys(b.basics).forEach(k => { if (CL.cn.basics[k] == null) CL.cn.basics[k] = b.basics[k]; });
  return CL.cn;
};
const cnOn = () => CL.mode === 'new';
const cnEsc = s => (typeof clEsc === 'function' ? clEsc(s) : String(s == null ? '' : s).replace(/[<>&"]/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch])));
const cnCaps = s => (typeof lrCaps === 'function' ? lrCaps(s) : String(s || '').replace(/\s+/g, ' ').trim().replace(/\b[a-z]/g, ch => ch.toUpperCase()));
const cnLine = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
// A pattern / design name in title case: "MariGold" → "Marigold", "kashmiri saffron" → "Kashmiri Saffron"; a short all-capital word or one with a
// number stays as typed ("CPC", "B12")
const cnName = s => cnLine(s).split(' ').map(w => (/\d/.test(w) || (/^[A-Z]{2,4}$/.test(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join(' ');
/* ----- rules mode (no AI yet): the description and search words from the facts we have ----- */
// What each of our products is for — the category's own use, not a claim about this piece (search words and the description's use sentence)
const CN_USE = [
  [/table\s*cloth/i, { says: 'for the dining table, the kitchen table, everyday meals, dinner parties and holiday gatherings', words: ['table cover', 'dining table', 'kitchen', 'dinner party', 'holiday', 'farmhouse', 'tablecloths'] }],
  [/napkin/i, { says: 'for everyday meals, dinner parties and holiday tables', words: ['dinner napkins', 'cloth napkins', 'dining', 'party', 'holiday', 'table setting'] }],
  [/runner/i, { says: 'for the dining table, a sideboard or a console table', words: ['table runner', 'dining table', 'sideboard', 'party', 'holiday', 'farmhouse'] }],
  [/placemat|place mat/i, { says: 'for everyday meals and dinner parties', words: ['place mats', 'dining table', 'kitchen', 'party', 'table setting'] }],
  [/pillow|cushion/i, { says: 'for the sofa, a bed or an armchair', words: ['throw pillow cover', 'cushion cover', 'sofa', 'couch', 'bedroom', 'living room'] }],
];
const cnUseOf = prod => (CN_USE.find(([re]) => re.test(prod)) || [null, { says: '', words: [] }])[1];
// Words a search term never needs: care-label and filler words, a number alone, "100%"
const CN_KW_DROP = /^(bleach|care|dry|low|machine|wash|washable|washing|iron|ironing|tumble|hand|cold|warm|gentle|cycle|do|not|non|only|100%?|\d+(\.\d+)?%?|inch|inches|in|cm|size|pcs|piece|pieces|pack|of|and|or|for|with|the|a|an|by|to|on|is|are)$/i;
/** The search words, rules mode: use / occasion / style words first, then what most competitors write; never a care or filler word, never a
 *  word the title already has (Amazon indexes the title), our brand once, no other brand — and within Amazon's byte limit (cnFix → aiKwClean). */
// (2 Dec 2026) weak words: never in our search terms (enhances, charm); design / decor only inside a phrase ("home decor"), never alone
const CN_KW_WEAK = /^(enhances?|enhancing|charms?|charming)$/i, CN_KW_ALONE = /^(designs?|decor|décor|decorative)$/i;
function cnRulesKw(fx, prod, extra, titleText) {
  const inTitle = new Set(String(titleText || '').toLowerCase().split(/[^a-z0-9%]+/).filter(Boolean));
  const brandWords = new Set(String(fx.F.brand || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const seen = new Set(), out = [];
  const add = phrase => {
    const words = String(phrase || '').toLowerCase().split(/[^a-z0-9%&-]+/).filter(Boolean).filter(w => !CN_KW_DROP.test(w) && !CN_KW_WEAK.test(w) && !inTitle.has(w) && !brandWords.has(w) && !seen.has(w));
    if (!words.length || words.every(w => CN_KW_ALONE.test(w))) return;
    words.forEach(w => seen.add(w));
    out.push(words.join(' '));
  };
  cnUseOf(prod).words.forEach(add);
  (extra || []).forEach(add);
  cnCommon(cnS().comps).map(x => x.w).slice(0, 20).forEach(add);
  // our brand once (the title has it already: the search words do not repeat it — lrSuggestWords keeps our brands as its rules say)
  return out.join(' ');
}
// The facts' description, 200+ characters, nothing invented: colour, pattern, print, size, shape, material, care (only when known), the
// category's use, a brand line.
function cnRulesDesc(fx, o) {
  const parts = [];
  const lead = `${o.colour ? o.colour + ' ' : ''}${o.prod}${o.design ? ` in the ${o.design} pattern` : ''}${o.print ? `, ${o.print.toLowerCase()}` : ''}.`;
  parts.push(lead.charAt(0).toUpperCase() + lead.slice(1));
  if (o.size) parts.push(`Size ${o.size}${o.shape ? `, ${o.shape.toLowerCase()}` : ''}${o.mat ? `; made of ${o.mat.toLowerCase()}` : ''}.`);
  else if (o.mat) parts.push(`Made of ${o.mat.toLowerCase()}.`);
  if (/block/i.test(o.print || '')) parts.push('Each piece is printed by hand with carved wooden blocks, so small differences in the print are part of its character.');
  const use = cnUseOf(o.prod).says;
  if (use) parts.push(`A ${o.shape ? o.shape.toLowerCase() + ' ' : ''}${o.prod.toLowerCase()} ${use}.`);
  if (o.care) parts.push(`Care: ${o.care.replace(/\.$/, '')}.`);
  if (fx.F.brand) parts.push(`From ${cnBrandFull(fx.F.brand)}${/block/i.test(o.print || '') ? ', hand block printed home textiles' : ''}.`);
  let d = parts.join(' ');
  if (d.length < 200 && o.colour) d += ` Colours may look a little different on screens${/block/i.test(o.print || '') ? ', and hand printing makes every piece its own' : ''}.`;
  if (d.length < 200 && o.size) d += ' Check the measurements of your table or room before you order, so it fits the way you want.';
  return d;
}
// (2 Dec 2026) The brand as a sentence names it: CPC → Cotton Print Club (the title and the Brand column keep the brand's own value).
const cnBrandFull = b => (/^cpc$/i.test(String(b || '').trim()) ? 'Cotton Print Club' : String(b || '').trim());
// The care instructions we know (the family's own attribute on Amazon, or typed) — never guessed
const cnCareOf = () => { try { const a = typeof ffAttrPlain === 'function' ? ffAttrPlain() : {}; return cnLine((CL.fields || {}).care_instructions || a.care_instructions || cnS().basics.care || ''); } catch (e) { return ''; } };

/* ============================================================================================
 * 1. PASTE — ASINs or Amazon links
 * ============================================================================================ */
// An ASIN (B0 + 8) or a 10-character ISBN-style ASIN.
const CN_ASIN_RE = /^(?:B0[A-Z0-9]{8}|\d{9}[\dX])$/;
/** The ASINs in pasted text: links (amazon.com/…/dp/ASIN, /gp/product/ASIN, /gp/aw/d/ASIN, ?asin=…) or bare ASINs, each once, in order.
 *  → { asins (≤ CN_MAX), bad (what is not an ASIN or an Amazon link with one), over (how many beyond CN_MAX) }. */
function cnParse(text) {
  const asins = [], bad = [];
  String(text || '').split(/[\s,;|]+/).map(t => t.trim()).filter(Boolean).forEach(tok => {
    let a = '';
    if (/^(https?:\/\/|www\.|amazon\.|smile\.amazon|a\.co\/)/i.test(tok) || /amazon\.[a-z.]+\//i.test(tok)) {
      if (!/amazon\.[a-z.]+/i.test(tok)) { bad.push(tok); return; }
      const m = tok.match(/\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/ASIN|o\/ASIN|product)\/([A-Z0-9]{10})(?=[/?#&]|$)/i) || tok.match(/[?&]asin=([A-Z0-9]{10})(?=[&#]|$)/i);
      a = m ? m[1].toUpperCase() : '';
    } else a = tok.toUpperCase();
    if (!a || !CN_ASIN_RE.test(a)) { bad.push(tok); return; }
    if (!asins.includes(a)) asins.push(a);
  });
  return { asins: asins.slice(0, CN_MAX), bad, over: Math.max(0, asins.length - CN_MAX) };
}

/* ============================================================================================
 * 2. FETCH — read-only
 * ============================================================================================ */
// One attribute's value as text: "Cotton", "60 x 90 inches", "1.2 pounds".
function cnAttrText(v) {
  const e = Array.isArray(v) ? v[0] : v;
  if (e == null) return '';
  if (typeof e !== 'object') return String(e);
  if (e.value != null && typeof e.value !== 'object') return String(e.value) + (e.unit ? ' ' + String(e.unit).replace(/_/g, ' ') : '');
  const dims = ['length', 'width', 'height'].map(k => e[k]).filter(d => d && d.value != null);
  if (dims.length) return dims.map(d => d.value).join(' x ') + (dims[0].unit ? ' ' + String(dims[0].unit).replace(/_/g, ' ') : '');
  return '';
}
/** One competitor in Sellora's shape from a Catalog Items answer (?lfix=comp item, or a ?lfix=cat item). Missing data is said, never guessed. */
function cnCompOf(it, via) {
  const A = (it && it.attributes) || {};
  const one = k => cnAttrText(A[k]);
  const attrs = {};
  CN_ATTRS.forEach(([k, , names]) => { const v = names.map(one).find(Boolean); if (v) attrs[k] = cnLine(v).slice(0, 80); });
  const bullets = (A.bullet_point || []).map(x => cnLine(x && x.value)).filter(Boolean).slice(0, 10);
  const c = { asin: String(it.asin || '').toUpperCase(), title: cnLine(it.title || one('item_name')).slice(0, 300), brand: cnLine(it.brand || one('brand')).slice(0, 80),
    pt: String(it.pt || '').toUpperCase(), browse: cnLine(it.browse || ''), path: cnLine(it.path || ''), rank: it.rank && it.rank.r > 0 ? { r: Number(it.rank.r), c: String(it.rank.c || '') } : null,
    price: Number(it.price) > 0 ? Number(it.price) : 0, bullets, desc: cnLine(one('product_description')).slice(0, 1500), itk: one('item_type_keyword'), attrs, via };
  c.missing = [!c.title && 'title', !bullets.length && 'bullet points', !c.pt && 'product type', !c.rank && 'sales rank', !c.price && 'price', !(c.browse || c.path) && 'category']
    .filter(Boolean);
  return c;
}
/** Fetch (a click): the pasted ASINs, READ-ONLY. ?lfix=comp first; a backend without it (not deployed yet) → ?lfix=cat. */
async function cnFetch() {
  const s = cnS();
  const p = cnParse(s.input);
  Object.assign(s, { asins: p.asins, bad: p.bad });
  if (!p.asins.length) { CL.msg = 'Paste 1 to 5 competitor ASINs or Amazon links first.'; clDraw(); return null; }
  if (typeof baCall !== 'function') return null;
  CL.busy = 'cnfetch'; CL.msg = `Reading ${p.asins.length} competitor listing${p.asins.length === 1 ? '' : 's'} from Amazon (read-only)…`; clDraw();
  let r = null, via = 'comp';
  try { r = await baCall({ lfix: 'comp', brand: CL.brand, asins: p.asins.join(',') }); } catch (e) { r = null; }
  if (!r || !r.ok || !Array.isArray(r.items)) {
    via = 'cat';
    try { r = await baCall({ lfix: 'cat', brand: CL.brand, asins: p.asins.join(',') }); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
  }
  CL.busy = '';
  if (!r || !r.ok || !Array.isArray(r.items)) { CL.msg = 'Could not read them from Amazon: ' + String((r && (r.error || r.reason)) || 'no answer').slice(0, 200); clDraw(); return null; }
  const byAsin = new Map(r.items.map(it => [String(it.asin || '').toUpperCase(), it]));
  s.comps = p.asins.filter(a => byAsin.has(a)).map(a => cnCompOf(byAsin.get(a), via));
  s.notFound = p.asins.filter(a => !byAsin.has(a));
  s.via = via; s.fetchedAt = Date.now(); s.gen = null;
  // the product type: the competitors' most common one, when the box is still empty
  const g = cnPtGuess(s.comps);
  if (typeof cwDraw === 'function' && typeof CL_WIZARD !== 'undefined' && CL_WIZARD && CL.view !== 'single') {
    if (g && CL.pt && g !== String(CL.pt).toUpperCase()) s.ptNote = `Most of these competitors are ${g}; your template is ${CL.pt}. Choose the ${g} template in step 1 if that is the product.`;
    else s.ptNote = '';
  } else if (g && g !== s.basics.pt) {
    if (s.basics.pt && typeof cwPtChange === 'function') cwPtChange(g);       // another product: its old colour, size and text go
    s.basics.pt = g; if (!s.basics.product) s.basics.product = cnProductOf(g);
  }
  CL.msg = `Read ${s.comps.length} of ${p.asins.length}${s.notFound.length ? ` — not on Amazon: ${s.notFound.join(', ')}` : ''}${via === 'cat' ? '. Sales rank, price and product type need the backend update (not deployed yet) — title, bullets and attributes are read.' : '.'}`;
  if (typeof clDraftSoon === 'function') clDraftSoon();
  clDraw();
  return s.comps;
}
// The product types of our own listings with that item type keyword (the ListingMatch cache) — for a competitor read without its product type.
function cnPtOfItk(itk) {
  if (!itk || typeof lmGet !== 'function') return '';
  const n = {};
  ['SP', 'CPC'].forEach(b => ((typeof HEALTH !== 'undefined' && HEALTH[b] && HEALTH[b].rows) || []).forEach(r => {
    const m = lmGet(r.sku, b);
    if (m && m.pt && String(m.itk || '').toLowerCase() === String(itk).toLowerCase()) n[m.pt] = (n[m.pt] || 0) + 1;
  }));
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || '';
}
/** The competitors' most common product type (ties: the first one's); read without one → ours for their item type keyword. */
function cnPtGuess(comps) {
  const n = {};
  (comps || []).forEach(c => { const pt = c.pt || cnPtOfItk(c.itk); if (pt) n[pt] = (n[pt] || 0) + 1; });
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || '';
}
// TABLECLOTH → Tablecloth, TABLE_RUNNER → Table Runner (the word in our title; editable)
const cnProductOf = pt => cnCaps(String(pt || '').toLowerCase().replace(/_/g, ' '));
// Our product types (the ListingMatch cache), for the product type box's list.
function cnOurPts() {
  if (typeof lmGet !== 'function') return [];
  const set = new Set();
  ['SP', 'CPC'].forEach(b => ((typeof HEALTH !== 'undefined' && HEALTH[b] && HEALTH[b].rows) || []).forEach(r => { const m = lmGet(r.sku, b); if (m && m.pt) set.add(m.pt); }));
  return [...set].sort();
}
/** COMMON WORDS: the words at least half of the competitors use (at least 2 of them) in their titles and bullets — no brand names (theirs,
 *  the IP Guard's list, the data's other brands, ours), no small words, no numbers, no ASINs. → [{ w, n }] most used first. */
function cnCommon(comps) {
  comps = comps || [];
  if (comps.length < 2) return [];
  const brandKeys = new Set();
  const addBrand = s => String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1).forEach(w => brandKeys.add(w));
  comps.forEach(c => addBrand(c.brand));
  try { if (typeof lrAllow === 'function' && typeof lrWords === 'function') lrWords(lrAllow((typeof LR !== 'undefined' && LR) || LR_DEFAULT).otherBrands).forEach(addBrand); } catch (e) { /* the list alone */ }
  try { if (typeof kwOthers === 'function') kwOthers((typeof LR !== 'undefined' && LR) || LR_DEFAULT).forEach(addBrand); } catch (e) { /* none */ }
  ['ridhi', 'cpc', 'whimsical', 'corner', 'cotton print club'].forEach(addBrand);
  brandKeys.delete('cotton'); brandKeys.delete('print');           // "Cotton Print Club" is ours; cotton / print are product words
  const key = w => w.replace(/(?<=\w{3})(?:ies)$/, 'y').replace(/(?<=\w{3})(?:es|s)$/, '');
  const per = new Map(), form = new Map();
  comps.forEach(c => {
    const seen = new Set();
    [c.title].concat(c.bullets || []).join(' ').toLowerCase().split(/[^\p{L}\p{N}'-]+/u).forEach(w0 => {
      const w = w0.replace(/^['-]+|['-]+$/g, '');
      if (w.length < 3 || /\d/.test(w) || CN_STOP.has(w) || brandKeys.has(w) || CN_ASIN_RE.test(w.toUpperCase())) return;
      const k = key(w);
      if (seen.has(k)) return;
      seen.add(k);
      per.set(k, (per.get(k) || 0) + 1);
      const f = form.get(k) || {}; f[w] = (f[w] || 0) + 1; form.set(k, f);
    });
  });
  const need = Math.max(2, Math.ceil(comps.length / 2));
  return [...per.entries()].filter(([, n]) => n >= need).map(([k, n]) => { const f = form.get(k); return { w: Object.keys(f).sort((a, b) => f[b] - f[a])[0], n }; })
    .sort((a, b) => b.n - a.n || a.w.localeCompare(b.w)).slice(0, 30);
}

/* ============================================================================================
 * 3. OUR FACTS, AND THE RULES' VIEW OF THE NEW LISTING
 * ============================================================================================ */
/** The typed basics as Create Listing's own (colour, size, product type) while fn runs — the shared rules (clCtx, aiCheck) judge the new
 *  listing exactly as the clone's would be judged — then put back. */
function cnWith(fn) {
  const b = cnS().basics;
  const keys = ['colour', 'size', 'pt', 'title', 'sku', 'src', 'srcTitle', 'srcColour', 'srcSize', 'bullets', 'desc', 'kw'];
  const was = {};
  keys.forEach(k => { was[k] = CL[k]; });
  Object.assign(CL, { colour: cnLine(b.colour), size: cnSize(b.size), pt: String(b.pt || '').toUpperCase(), src: '', srcTitle: '', srcColour: '', srcSize: '', title: '', bullets: ['', '', '', '', ''], desc: '', kw: '' });
  try { return fn(); } finally { Object.assign(CL, was); }
}
// The typed size, exactly as typed (2 Dec 2026 — no size order / format rule: 60x90 stays 60x90, "×" stays "×").
const cnSize = s => cnLine(s);
/* ----- HOUSE STYLE ONLY WHERE IT FITS (30 Nov 2026) -----
 * "Hand Block Print", the shape from the size, "Inch" and pattern names are OUR TEXTILES' style (tablecloth, runner, napkin, placemat,
 * cushion / pillow cover, quilt, bedding, bag…). Any other product (a moisture absorber — DEHUMIDIFIER) gets only its own facts: what the
 * person typed, with the competitors' real facts offered (size in oz / ml, pack count, material) — never invented, never a textile word. */
// (5 Dec 2026) + our seasonal / home textiles: TREE_SKIRT (99 Ridhi listings fell to the facts-only writer), STOCKING, the tissue box cover,
// basket liners, tea cosies, pot holders, oven mitts, table mats, doilies
const CN_TEXTILE_RE = /(TABLECLOTH|TABLE_?RUNNER|RUNNER|NAPKIN|PLACE_?MAT|PILLOW|CUSHION|SHAM|QUILT|BEDDING|BEDSPREAD|COVERLET|BLANKET|THROW|COMFORTER|DUVET|BED_?SHEET|SHEET_SET|CURTAIN|TOWEL|APRON|TOTE|HANDBAG|BAG|POUCH|TEXTILE|TABLE_COVER|COASTER|TREE_?SKIRT|STOCKING|TISSUE|BASKET_?LINER|LINER|TEA_?CO[SZ]Y|POT_?HOLDER|OVEN_?MITT|TABLE_?MAT|DOILY|DOILIES|BUNTING|BANNER)/;
const cnTextile = pt => CN_TEXTILE_RE.test(String(pt || '').toUpperCase());
/* (5 Dec 2026) THE RICH WRITER (listing-copy.js) for every type we have listed (either account) or a Reference ASIN is set for — the plain
 * facts-only writer (cnRulesOther) only for a product that is not ours to style: never listed, not a home textile, no reference. */
const cnRich = pt => cnTextile(pt) || (typeof cpyRefOn === 'function' && cpyRefOn()) || (typeof cqOwnN === 'function' && cqOwnN(pt) > 0);
// "10" → "Pack of 10"; anything else as typed.
const cnPackText = p => { const t = cnLine(p); return /^\d+$/.test(t) ? `Pack of ${t}` : t; };
const CN_UNIT_RE = /(\d+(?:\.\d+)?)\s*(fl\.?\s?oz|oz|ounces?|ml|millilit(?:er|re)s?|lit(?:er|re)s?|l|lbs?|pounds?|kg|g|grams?|gallons?|gal)\b/i;
const CN_PACK_RE = /\bpack of (\d+)\b|\b(\d+)[\s-]?(?:pack|count|pcs|pieces|ct)\b/i;
/** The competitors' real facts, offered (never filled in by themselves): { size: { v, n: '2 of 3' }, pack, material } — the most common value. */
function cnSuggest(comps) {
  comps = comps || [];
  const top = vals => { const n = {}; vals.filter(Boolean).forEach(v => { n[v] = (n[v] || 0) + 1; }); const k = Object.keys(n).sort((a, b) => n[b] - n[a])[0]; return k ? { v: k, n: `${n[k]} of ${comps.length}` } : null; };
  const unit = m => { const u = m[2].toLowerCase().replace(/\s+/g, ' '); return `${m[1]} ${/^fl/.test(u) ? 'fl oz' : /^(oz|ounce)/.test(u) ? 'oz' : /^(ml|milli)/.test(u) ? 'ml' : /^(l|lit)/.test(u) ? 'L' : /^(lb|pound)/.test(u) ? 'lb' : /^kg/.test(u) ? 'kg' : /^(g|gram)/.test(u) ? 'g' : 'gallon'}`; };
  return {
    size: top(comps.map(c => { const m = String(c.attrs.size || '').match(CN_UNIT_RE) || String(c.title || '').match(CN_UNIT_RE); return m ? unit(m) : ''; })),
    pack: top(comps.map(c => { const m = String(c.title || '').match(CN_PACK_RE); return m ? `Pack of ${m[1] || m[2]}` : ''; })),
    material: top(comps.map(c => (c.attrs.material ? cnCaps(String(c.attrs.material).toLowerCase()) : ''))),
  };
}
/** The facts still unknown (said in red as "fill this" — never guessed). */
function cnMissing() {
  const b = cnS().basics, textile = cnTextile(b.pt || CL.pt);
  return [!cnLine(b.product) && 'product name', !cnLine(b.size) && 'size', !textile && !cnLine(b.material) && 'material', textile && !cnLine(b.colour) && 'colour'].filter(Boolean);
}
/** Words of OUR TEXTILE style in a text about another product (they are never facts of it): ['says “Hand Block Print”…']. */
function cnLeaks(text) {
  const b = cnS().basics;
  if (cnTextile(b.pt || CL.pt)) return [];
  const t = Array.isArray(text) ? text.join(' ') : String(text || '');
  const typed = [b.print, b.material, b.size, b.design, b.product, b.colour, b.pack].join(' ').toLowerCase();
  const out = [];
  const hit = (re, word, why) => { const m = t.match(re); if (m && !typed.includes(m[0].toLowerCase().replace(/[\s-]+/g, ' ').trim())) out.push(`says “${m[0]}” — ${why}`); };
  if (!/block/.test(typed)) hit(/hand[\s-]*block[\s-]*print(?:ed|ing)?|block[\s-]*print(?:ed|ing)?/i, '', 'not a fact of this product');
  if (!/\binch|"/.test(typed)) hit(/\binch(?:es)?\b/i, '', `the size is ${cnLine(b.size) || 'not given'}`);
  hit(/\b(?:cotton|linen|polyester|silk|wool|jute)\b/i, '', `the material is ${cnLine(b.material) || 'not given'}`);
  hit(/\b(?:square|rectangle|rectangular|oblong|oval)\b/i, '', 'no shape was given');
  return out;
}
/** The title facts of the new listing (listing-ai.js aiTitleFacts: the shape the size says, the size as typed) and OUR
 *  title in our order: Brand · Colour · Hand Block Print · Shape · Product · Size Inch. → { c, F, keep } (keep = its protected words). */
function cnFacts() {
  const b = cnS().basics;
  return cnWith(() => {
    const c = typeof clCtx === 'function' ? clCtx() : { brand: CL.brand, sku: 'NEW-SKU', cfg: (typeof LR !== 'undefined' && LR) || LR_DEFAULT, facts: {}, now: { title: '', bullets: [], desc: '', kw: '', hl: [] } };
    let F = null;
    try { F = typeof aiTitleFacts === 'function' ? aiTitleFacts(c, { colour: CL.colour, size: CL.size, srcTitle: '', srcColour: '', srcSize: '' }) : null; } catch (e) { F = null; }
    F = F || { brand: '', colour: CL.colour, size: CL.size, nums: [], shape: '', round: false, fmt: '', sep: 'x', order: '', old: { colour: '', size: '', shape: '' }, famShape: false };
    if (CL.brandName) F.brand = CL.brandName;     // the brand chosen in the basics (Ridhi / Whimsical Corner / CPC)
    if (!F.brand) { try { F.brand = typeof lrBrandName === 'function' ? lrBrandName({ brand: CL.brand }, c.cfg) : ''; } catch (e) { F.brand = ''; } }
    // (5 Dec 2026) the product as our listings of the type write it ("Christmas Tree Skirt", "Cloth Napkins"), create-quality.js
    const product = (typeof cqProductFor === 'function' ? cqProductFor(b.pt || CL.pt, cnLine(b.product)) : '') || cnLine(b.product) || cnProductOf(b.pt);
    F.textile = cnRich(b.pt || CL.pt);
    if (F.textile) {
      // "Hand Block Print" by itself only where it is ours: one of our textiles, or our listings of the type say it
      // (5 Dec 2026, print method) how it is made (Step 2), as our titles of the brand + type spell it — only when 30 %+ of them name a
      // method (or the reference's / our house title order has one); not answered: none (print-method.js)
      let fmPrint = false;
      try { const fw = typeof cpyFmtFor === 'function' ? cpyFmtFor({ pt: b.pt || CL.pt }).write : null; fmPrint = !!(fw && fw.title && (fw.title.order || []).includes('print')); } catch (e) { fmPrint = false; }
      F.print = typeof pmTitleWord === 'function' ? pmTitleWord(b.pt || CL.pt, { fmtPrint: fmPrint }) : cnLine(b.print) || (cnTextile(b.pt || CL.pt) || (typeof cqPrintOurs === 'function' && cqPrintOurs(b.pt || CL.pt)) ? CN_PRINT_DEF : '');
      // (5 Dec 2026) the colour as our listings / the reference write it: a name, the mix phrase ("Mix Random"), or none at all; a set "Set of 8"
      if (typeof cqTitleColour === 'function') F.colour = cqTitleColour(b.pt || CL.pt, F.colour);
      F.pack = typeof cqTitleSet === 'function' ? cqTitleSet(b.pt || CL.pt) : '';
      // (4 Dec 2026, format) a type whose listings / template use no shape (a tote bag): no shape word (listing-copy.js cpyFmtFor)
      try { if (typeof cpyFmtFor === 'function' && !cpyFmtFor({ pt: b.pt || CL.pt }).shapeOk) F.shape = ''; } catch (e) { /* as before */ }
      F.order = [F.brand, cnCaps(F.colour), F.print, F.shape, product, F.fmt || cnLine(CL.size), F.pack].filter(Boolean).join(' ').replace(/\s{2,}/g, ' ').trim();
      // …and only while the title stays within 75 (5 Dec 2026, print method)
      if (F.print && F.order.length > 75) { const o2 = [F.brand, cnCaps(F.colour), F.shape, product, F.fmt || cnLine(CL.size), F.pack].filter(Boolean).join(' ').replace(/\s{2,}/g, ' ').trim(); if (o2.length <= 75) { F.order = o2; F.print = ''; } }
      F.famShape = !!F.shape;                     // our format always writes the shape: a missing one is put back before the product
    } else {
      // any other product: Brand · key facts · Product · Size (its own unit), Pack — no shape, no Inch, no print unless typed
      const size = cnLine(b.size), pack = cnPackText(b.pack);
      Object.assign(F, { shape: '', fmt: '', nums: [], round: false, famShape: false, size, print: cnLine(b.print), old: { colour: '', size: '', shape: '' } });
      F.order = [F.brand, cnCaps(b.material), cnCaps(b.colour), F.print, cnName(b.design), product].filter(Boolean).join(' ') + (size ? ' ' + size : '') + (pack ? (size ? ', ' : ' ') + pack : '');
      F.order = F.order.replace(/\s{2,}/g, ' ').trim();
    }
    F.product = product;
    c.facts = Object.assign({}, c.facts || {}, { product: [product].concat((c.facts && c.facts.product) || []).filter(Boolean) });
    c.now = Object.assign({}, c.now, { title: '' });
    const keep = typeof aiProtected === 'function' ? aiProtected(F.order, 'title', c.facts) : [];
    return { c, F, keep };
  });
}

/* ----- COPIED-PHRASE GUARD: a run of CN_COPY_RUN+ words that a competitor's title, bullets or description also has ----- */
const cnToks = s => String(s || '').toLowerCase().replace(/[’']/g, '').split(/[^\p{L}\p{N}%]+/u).filter(Boolean);
/** → [{ phrase (as the competitor wrote it, words), asin, n (words) }] — the longest copied runs of the text, each once. */
function cnCopied(text, comps, run) {
  run = run || CN_COPY_RUN;
  const t = cnToks(Array.isArray(text) ? text.join(' \u0001 ') : text);
  if (t.length < run) return [];
  const grams = new Map();
  (comps || []).forEach(c => {
    [c.title].concat(c.bullets || [], [c.desc || '']).forEach(src => {
      const w = cnToks(src);
      for (let i = 0; i + run <= w.length; i++) { const g = w.slice(i, i + run).join(' '); if (!grams.has(g)) grams.set(g, c.asin); }
    });
  });
  const out = [];
  for (let i = 0; i + run <= t.length; i++) {
    const g = t.slice(i, i + run).join(' ');
    if (!grams.has(g)) continue;
    let j = i + run;
    while (j < t.length && grams.has(t.slice(j - run + 1, j + 1).join(' '))) j++;
    out.push({ phrase: t.slice(i, j).join(' '), asin: grams.get(g), n: j - i });
    i = j - 1;
  }
  return out;
}
const cnCopiedText = list => list.map(x => `copies ${x.n} words from ${x.asin}: “${x.phrase.length > 80 ? x.phrase.slice(0, 77) + '…' : x.phrase}”`);

/* ============================================================================================
 * 4. GENERATE — ✨ AI (page task new_listing), else our rules from the typed facts; every option fixed and judged
 * ============================================================================================ */
/** The product type's bullet maximum from Amazon's schema (?lfix=schema bullet_point maxItems — read-only; kept). Default 5. */
async function cnBulletMax(pt) {
  const s = cnS();
  const def = CN_BMAX_PT[String(pt || '').toUpperCase()] || CN_BMAX_DEF;
  if (!pt || typeof baCall !== 'function') return s.bmax || def;
  if (s.bmaxPt === pt && s.bmax) return s.bmax;
  try {
    const r = await baCall({ lfix: 'schema', brand: CL.brand, pt, attrs: 'bullet_point' });
    const bp = r && r.attrs && r.attrs.bullet_point;
    s.bmax = Math.max(1, Math.min(10, Number(bp && bp.maxItems) || def));
    s.bmaxSchema = Number(bp && bp.maxItems) || 0;           // (4 Dec 2026, format) Amazon's own maximum, when it was read
  } catch (e) { s.bmax = def; }
  s.bmaxPt = pt;
  return s.bmax;
}
// What the AI is told (&d=, ≤ 8,000 characters): our facts, our title order, the limits, the protected words, the competitors (trimmed).
function cnAiFacts(fx) {
  const s = cnS(), b = s.basics, F = fx.F;
  const avoid = typeof aiAvoid === 'function' ? (() => { try { return aiAvoid(fx.c); } catch (e) { return []; } })() : [];
  let win = [];
  try { win = typeof aiWinWords === 'function' ? aiWinWords(fx.c, '').slice(0, 20).map(e => e.w) : []; } catch (e) { win = []; }
  const d = { ours: { productType: String(b.pt || '').toUpperCase(), product: F.product, colour: cnCaps(b.colour), size: F.fmt || (F.textile ? cnSize(b.size) : cnLine(b.size)), shape: F.shape, material: cnLine(b.material), design: cnName(b.design),
    pack: cnPackText(b.pack), textile: !!F.textile, print: F.print || '', method: typeof pmNow === 'function' ? (pmNow() ? pmNow().label : 'not given — write no print or make words at all') : '' },
    order: F.order, max: 75, hlMax: CN_HL_MAX, kwMax: typeof lrKwMax === 'function' ? lrKwMax(fx.c.cfg) : 249, words: fx.keep.map(p => p.text).slice(0, 20), avoid: avoid.slice(0, 30),
    common: cnCommon(s.comps).map(x => x.w).slice(0, 30), win, competitors: [] };
  // (5 Dec 2026, print method) how it is made, and every other method's words / hand-only claims it must not write
  if (typeof pmNever === 'function') { const pm = pmNow(); d.method = { is: pm ? pm.label : 'not given — write no print or make words at all', write: pm ? pm.title || '' : '', never: pmNever(pm) }; d.avoid = d.avoid.concat(d.method.never.filter(w => !d.avoid.includes(w))).slice(0, 60); }
  const attrsOf = c => Object.entries(c.attrs || {}).map(([k, v]) => `${k}: ${v}`).join('; ');
  // (3 Dec 2026) the writing's sources (listing-copy.js): the facts it may state, our PPC winning words, the scout's words, the competitors' themes
  if (typeof cpyCtxNew === 'function') {
    try {
      const x = cpyCtxNew(fx), f = x.f;
      Object.assign(d, { facts: { care: f.care, seats: f.seats, handBlock: f.block, madeInIndia: f.india, pattern: f.kind, brandName: f.brandFull },
        ppc: x.W.ppc.slice(0, 15).map(e => e.w), scout: x.W.scout.slice(0, 15).map(e => e.w), themes: x.themes, heads: x.heads || Object.values(CPY_HOUSE_HEADS) });   // (4 Dec 2026) the brand + category heading style
      // (4 Dec 2026, format) the format the answer must follow: the bullet count, the headings, the title's order, the source
      // (4 Dec 2026, part B) the type's words: its own (from our listings of it), and the words of other types it must never use
      if (x.voc) d.vocab = { productType: x.voc.pt, own: [...x.voc.own].filter(k => !k.includes(' ')).slice(0, 30), never: (typeof pmNever === 'function' ? pmNever(pmNow()) : []).concat([...x.voc.never.values()].sort((p, q) => (p.sev === q.sev ? (q.share || 0) - (p.share || 0) : p.sev === 'err' ? -1 : 1)).map(v => v.w)).slice(0, 70) };   // (5 Dec 2026) the learned words too (warnings now): the AI avoids them
      if (x.fmt) { const w = x.fmt.write || {}; d.format = { from: x.fmt.from === 'ref' ? 'reference ' + x.fmt.label : x.fmt.from, productType: x.fmt.pt, bullets: x.fmt.count, heads: x.heads || [], noHeads: !!x.fmt.noHeads,
        bulletChars: w.bmax ? [w.bmin, w.bmax] : null, titleOrder: w.title ? w.title.order.map(k => CPY_TK_NAME[k]).join(' · ') : '', titleSeps: w.title ? w.title.seps : {}, shapeWord: !!x.fmt.shapeOk, descParas: w.paras || 0 }; }
    } catch (e) { /* asked without them */ }
  }
  for (const c of s.comps) {
    d.competitors.push({ t: c.title.slice(0, 160), b: (c.bullets || []).slice(0, 5).map(x => x.slice(0, 170)), a: attrsOf(c).slice(0, 240) });
    if (JSON.stringify(d).length > 7600) { d.competitors.pop(); break; }
  }
  return d;
}
/** Without the AI: three titles, the bullets the facts allow, a description, Item Highlights and search terms — from the typed facts only. */
function cnRulesDraft(fx) {
  const b = cnS().basics, F = fx.F;
  if (!F.textile) return cnRulesOther(fx);
  const colour = cnCaps(b.colour), print = F.print || cnLine(b.print), mat = cnCaps(b.material), design = cnName(b.design), prod = F.product, low = prod.toLowerCase();
  const size = F.fmt || cnSize(b.size);
  const at = (t, before, word) => (word && !new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(t) && t.includes(before) ? t.replace(before, word + ' ' + before) : '');
  const max = typeof ttLimits === 'function' ? (ttLimits(fx.c.cfg) || {}).max || 75 : 75;
  const titles = [...new Set([F.order].concat([at(F.order, prod, mat), design ? at(F.order, print || F.shape || prod, design) : ''].filter(t => t && t.length <= max)))];
  const inches = size.replace(/\s*Inch$/i, ' inches');
  // (2 Dec 2026) up to the category's maximum (7 for TABLECLOTH), each from a fact we have — never a claim we were not given ("printed in our
  // own studio"), never filler ("the material is the one named here and on the label")
  const hand = /block|hand/i.test(print), care = cnCareOf(), pack = cnPackText(b.pack), use = cnUseOf(prod).says;
  const bullets = [
    /block/i.test(print) && `Hand block printed: every ${colour} ${low} is printed by hand with carved wooden blocks, so each piece is a little different from the next.`,
    size && `Size: ${inches}${F.shape ? `, ${F.shape.toLowerCase()}` : ''} — check the measurements of your table or room before you order, so it fits the way you want.`,
    mat && `Material: made of ${mat.toLowerCase()}.`,
    design && `Design: the ${design} pattern in ${colour}${print && !/block/i.test(print) ? `, ${print.toLowerCase()}` : ''}.`,
    `Colour: ${colour}. Colours may look a little different on screens${hand ? ', and hand printing makes every piece its own' : ''}.`,
    use && `For your home: a ${F.shape ? F.shape.toLowerCase() + ' ' : ''}${low} ${use}.`,
    care && `Care: ${care.replace(/\.$/, '')}.`,
    pack && `In the box: ${pack.charAt(0).toLowerCase() + pack.slice(1)}.`,
  ].filter(Boolean);
  // (3 Dec 2026) the writing (listing-copy.js): Item Highlights, bullets, description and search keywords like a top copywriter — from the
  // facts, our PPC / scout words and the competitors' themes; the titles above unchanged. The old plain text only if that cannot run.
  if (typeof cpyWrite === 'function') {
    // (4 Dec 2026) Item Highlights never repeat a word of ANY of the title options (the one picked may add the material or the design)
    try {
      const cx = cpyCtxNew(fx), lim = typeof ttLimits === 'function' ? ttLimits(fx.c.cfg) || {} : {};
      const w = cpyWrite(Object.assign(cx, { hlTitle: cpyHlTitleOf(titles, cx.f, lim) }), { max: cnS().bmax || CN_BMAX_DEF });
      if (w.bullets.length) return { titles, bullets: w.bullets, hl: w.hl, desc: w.desc, kw: w.kw };
    } catch (e) { console.error('Create Listing: the writing could not run', e); }
  }
  const desc = cnRulesDesc(fx, { colour, prod, design, print, size: inches, shape: F.shape, mat, care });
  // the search words: use / occasion / style first, never a word the title has (the colour, print, shape, product, size are all in it)
  const kw = cnRulesKw(fx, prod, [mat, design], titles[0]);
  const hl = [colour, print, F.shape, prod, size].filter(Boolean).join(' ');
  return { titles, bullets, hl, desc, kw };
}
/** Any other product (not one of our textiles): only what the person typed — the title in its order, a bullet per fact, no textile word. */
function cnRulesOther(fx) {
  const b = cnS().basics, F = fx.F;
  const mat = cnCaps(b.material), colour = cnCaps(b.colour), prod = F.product, size = cnLine(b.size), pack = cnPackText(b.pack), design = cnName(b.design);
  const max = typeof ttLimits === 'function' ? (ttLimits(fx.c.cfg) || {}).max || 75 : 75;
  const short = [F.brand, mat, prod].filter(Boolean).join(' ') + (size ? ' ' + size : '') + (pack ? (size ? ', ' : ' ') + pack : '');
  const titles = [...new Set([F.order].concat([short.replace(/\s{2,}/g, ' ').trim()].filter(t => t && t.length <= max)))];
  const bullets = [
    size && `Size: ${size}${pack ? ` — ${pack.toLowerCase()}` : ''}.`,
    mat && `Material: ${mat.toLowerCase()}.`,
    colour && `Colour: ${colour}.`,
    !size && pack && `In the box: ${pack.toLowerCase()}.`,
  ].filter(Boolean);
  const desc = [`${F.brand ? F.brand + ' ' : ''}${prod}${design ? ` in the ${design} design` : ''}.`, size && `Size ${size}${pack ? ', ' + pack.toLowerCase() : ''}.`, mat && `Made of ${mat.toLowerCase()}.`, colour && `Colour: ${colour}.`, cnCareOf() && `Care: ${cnCareOf().replace(/\.$/, '')}.`].filter(Boolean).join(' ');
  const kw = cnRulesKw(fx, prod, [mat, colour], titles[0]);
  const hl = [mat, prod, size, pack].filter(Boolean).join(', ');
  return { titles, bullets, hl, desc, kw };
}
/** Our fixes on one option: title (aiTitleAutoFix in OUR order), bullets / description / highlights (aiTextSwap: sizes as typed,
 *  another size or shape flagged), search terms (aiKwClean: our word rules, 249 bytes). → { text, fixed, left }. */
function cnFix(field, text, fx) {
  const out = { text, fixed: [], left: [] };
  try {
    if (field === 'title') {
      if (typeof aiTitleAutoFix === 'function') { const a = aiTitleAutoFix(text, fx.F, fx.c); out.text = a.text; out.fixed = a.fixed; }
      // (4 Dec 2026) the shape word the size says (60x60 Square, 120x80 Rectangle, 90 Round; Oval only when typed) — one shape word only
      if (fx.F.textile && typeof cpyTitleShape === 'function') { const sh = cpyTitleShape(out.text, fx.F.fmt || cnS().basics.size, { shape: cnS().basics.shape }); out.text = sh.text; out.fixed = out.fixed.concat(sh.fixed); }
      // (4 Dec 2026, format) the order and separators of the Reference ASIN's title / of our listings of this type; no shape where none is used
      if (typeof cpyFmtFor === 'function') { const fm = cpyFmtFor({ pt: cnS().basics.pt || CL.pt }), tf = cpyTitleFmt(out.text, fm, fx.F); out.text = tf.text; out.fixed = out.fixed.concat(tf.fixed); }
    }
    else if (field === 'kw' && typeof aiKwClean === 'function') { const k = aiKwClean(fx.c, text, '', { F: fx.F }); out.text = k.text; out.fixed = k.fixed || []; out.removed = k.removed || []; }
    else if (typeof aiTextSwap === 'function') { const w = aiTextSwap(text, fx.F, field === 'hl' ? 'Item Highlights' : field === 'bullet' ? 'this bullet' : undefined); out.text = w.value; out.fixed = w.fixed; out.left = w.left; }
    // another product: "Hand Block Print" out of the title (unless typed) — any other textile word is flagged (cnLeaks), never guessed away
    if (field === 'title' && !fx.F.textile && !/block/i.test(fx.F.print || '')) out.text = String(out.text).replace(/\s*\bhand[\s-]*block[\s-]*print(?:ed)?\b/gi, m => { out.fixed.push(`Removed "${m.trim()}"`); return ''; }).replace(/\s{2,}/g, ' ').trim();
  } catch (e) { /* shown as written; the checks still run */ }
  out.fixed = [...new Set(out.fixed)];
  return out;
}
/** ✨ Generate (a click). The AI when it is set up (one question, every option), else our rules; each option fixed by our rules. */
async function cnGenerate() {
  const s = cnS(), b = s.basics;
  const miss = cnTextile(b.pt) ? [!b.pt && 'product type', !cnLine(b.colour) && 'colour', !cnLine(b.size) && 'size'].filter(Boolean) : [!b.pt && 'product type', !cnLine(b.product) && 'product name'].filter(Boolean);
  if (miss.length) { CL.msg = `Type the ${miss.join(', ')} first.`; clDraw(); return null; }
  CL.busy = 'cngen'; CL.msg = ''; clDraw();
  let bmax = await cnBulletMax(String(b.pt).toUpperCase()), bcount = bmax;
  // (4 Dec 2026, format) the format's own count is written and ticked: 7 for a table linen, the Reference ASIN's / our listings' count for
  // any other type ("N of M allowed" stays Amazon's maximum; when the schema was not read, at least the format's count)
  try { const fc = typeof cpyFmtFor === 'function' && cnRich(b.pt) ? cpyFmtFor({ pt: String(b.pt).toUpperCase(), max: s.bmaxSchema || 0 }).count : 0; if (fc) { bcount = fc; if (!s.bmaxSchema) bmax = Math.max(bmax, fc); } } catch (e) { /* the schema's */ }
  s.bmax = bmax; s.bcount = bcount;                                    // (3 Dec 2026) the rules write exactly the category maximum
  const fx = cnFacts();
  const ai = typeof aiAsk === 'function' && typeof aiOn === 'function' && aiOn();
  let raw = null, by = 'rules', why = '', cost = 0;
  // (2 Dec 2026) asked only when the backend lists new_listing; an answer later than 25 s is not waited for — our rules write it
  let note = '';
  if (ai && typeof aiHas === 'function' && !aiHas('new_listing')) note = 'AI comes after the backend update';
  else if (ai) {
    if (typeof kwLoad === 'function' && typeof KW !== 'undefined' && !KW.loaded) { try { await kwLoad(); } catch (e) { /* asked without the winning words */ } }
    const r = await aiAsk('new_listing', CL.brand, '', { d: cnAiFacts(fx), style: typeof aiStyleParam === 'function' ? aiStyleParam(String(b.pt).toUpperCase()) : '' });
    if (r && r.ok && r.result) { const v = r.result; raw = { titles: v.titles || [], bullets: v.bullets || [], hl: v.highlights || '', desc: v.descriptions || v.description || '', kw: v.kw || '' }; by = 'ai'; cost = r.costUsd || 0; }
    else if (r && r.timeout) note = "AI didn't answer";
    else why = (r && r.reason) || 'the AI gave no answer';
  }
  // (3 Dec 2026) the AI's options judged field by field (listing-copy.js cpyCheck): Item Highlights (3 options), each bullet (2 options),
  // the description (2), the keywords — a field that fails is written by our rules instead, and said so
  const picked = {};
  if (raw && typeof cpyPick === 'function') {
    try {
      const rules = cnRulesDraft(fx), ctx = cpyCtxNew(fx);
      ctx.hlTitle = cpyHlTitleOf((raw.titles || []).concat(rules.titles || []), ctx.f, typeof ttLimits === 'function' ? ttLimits(fx.c.cfg) || {} : {});
      const B = cpyPickBullets(raw.bullets, rules.bullets, ctx);
      const H = cpyPick('hl', raw.hl, rules.hl, ctx), D = cpyPick('desc', raw.desc, rules.desc, Object.assign({}, ctx, { bullets: B.text })), K = cpyPick('kw', raw.kw, rules.kw, ctx);
      raw = { titles: raw.titles, bullets: B.text, hl: H.text, desc: D.text, kw: K.text };
      Object.assign(picked, { bullets: B.ai === B.n ? 'ai' : B.ai ? 'mixed' : 'rules', hl: H.by, desc: D.by, kw: K.by });
    } catch (e) { /* the answer as it is; every option is still checked below */ }
  } else if (raw) raw = Object.assign({}, raw, { hl: Array.isArray(raw.hl) ? raw.hl[0] || '' : raw.hl, desc: Array.isArray(raw.desc) ? raw.desc[0] || '' : raw.desc, bullets: (raw.bullets || []).map(x => (Array.isArray(x) ? x[0] : x)) });
  if (!raw) raw = cnRulesDraft(fx);
  const lim = typeof ttLimits === 'function' ? ttLimits(fx.c.cfg) || {} : {}, tMin = lim.min || 60, tMax = lim.max || 75;
  let tctx = null;
  try { tctx = typeof cpyCtxNew === 'function' ? cpyCtxNew(fx) : null; } catch (e) { tctx = null; }
  const longer = o => {
    if (o.text.length >= tMin || !tctx || typeof cpyTitleLong !== 'function') return o;
    const t2 = cpyTitleLong(o.text, tctx.f, { min: tMin, max: tMax });
    if (t2 === o.text) return o;
    const o2 = cnFix('title', t2, fx);
    return Object.assign(o2, { was: o.was, fixed: [...new Set((o.fixed || []).concat(o2.fixed || [], [`made longer: ${o.text.length} → ${o2.text.length} characters (${tMin}–${tMax})`]))] });
  };
  const seenT = new Set();
  let titles = (raw.titles || []).slice(0, CN_TITLES).map(t => longer(Object.assign({ was: t }, cnFix('title', cnLine(t), fx)))).filter(o => { const k = o.text.toLowerCase(); if (seenT.has(k)) return false; seenT.add(k); return true; });
  const inRange = titles.filter(o => o.text.length >= tMin && o.text.length <= tMax);
  titles = inRange.length ? inRange : titles.sort((a, z) => z.text.length - a.text.length).slice(0, 1);
  const bullets = (raw.bullets || []).slice(0, CN_BULLETS).map(t => Object.assign({ was: t }, cnFix('bullet', cnLine(t), fx)));
  // the best passing title picked (the longest that passes every title rule), never a short one
  let pick = 0;
  try { const ok = titles.map((o, i) => [i, cnJudge('title', o.text).pass, o.text.length]); const best = ok.filter(x => x[1]).sort((a, z) => z[2] - a[2])[0] || ok.sort((a, z) => z[2] - a[2])[0]; pick = best ? best[0] : 0; } catch (e) { pick = 0; }
  s.gen = { by, why, cost, at: Date.now(), titles, pick, bullets, order: bullets.map((x, i) => i), on: bullets.map((x, i) => i < (by === 'rules' || picked.bullets ? bcount : Math.min(bcount, CN_BMAX_DEF))),
    hl: cnFix('hl', cnLine(raw.hl), fx), desc: cnFix('desc', String(raw.desc || '').trim(), fx), kw: cnFix('kw', cnLine(raw.kw), fx), picked };
  // (5 Dec 2026) THE QUALITY GATE (create-quality.js): what falls short made up from the next source, then "Quality 100/100" or what is missing
  try { if (typeof cqGate === 'function') cqGate(s.gen, { f: tctx && tctx.f, ctx: tctx && Object.assign(tctx, { add: true }), count: bcount, heads: !!(tctx && tctx.heads && tctx.heads.length) }); } catch (e) { /* shown as written */ }
  s.bmax = bmax;
  CN_MEMO.clear();
  CL.busy = '';
  CL.msg = by === 'ai' ? `✨ Written: ${titles.length} titles, ${bullets.length} bullets, Item Highlights, a description and search terms — each fixed and checked by our rules.`
    : note === "AI didn't answer" ? "AI didn't answer — using our rules: prepared from the facts you typed — add what only you know by hand."
      : note ? `Prepared by our rules (${note}) — add what only you know by hand.`
        : `Prepared by our rules from the facts you typed${why ? ` (the AI: ${why})` : ' (the AI is not set up)'} — add what only you know by hand.`;
  s.gen.why = s.gen.why || note;
  if (typeof clDraftSoon === 'function') clDraftSoon();
  clDraw();
  return s.gen;
}
/* ----- the checks of each option (the same aiCheck as every suggestion) + the copied-phrase guard; kept until the options change ----- */
const CN_MEMO = new Map();
function cnJudge(field, text) {
  const k = field + '\u0001' + JSON.stringify(text) + '\u0001' + JSON.stringify(cnS().basics) + '\u0001' + CL.brand;
  if (CN_MEMO.has(k)) return CN_MEMO.get(k);
  const fx = cnFacts();
  let r = { pass: true, fails: [], notes: [] };
  if (typeof aiCheck === 'function') {
    try {
      r = cnWith(() => (typeof clWithCat === 'function' ? clWithCat : f => f())(() => field === 'title' ? aiCheck(fx.c, 'title', text, { keep: fx.keep })
        : field === 'bullet' ? aiCheck(fx.c, 'bullets', [text]) : field === 'hl' ? aiCheck(fx.c, 'hl', text, { hlMax: CN_HL_MAX }) : field === 'kw' ? aiCheck(fx.c, 'kw', text, { ai: true }) : aiCheck(fx.c, 'desc', text)));
    } catch (e) { r = { pass: false, fails: ['the rules could not be run here'], notes: [] }; }
  }
  // per bullet: the count of the whole set is not this bullet's problem; another product: our textile keyword rules do not apply
  const textile = cnTextile(cnS().basics.pt || CL.pt);
  const fails = (r.fails || []).filter(f => !(field === 'bullet' && /bullets? — \d+ are asked for|bullet\(s\) — Listing Rules want \d+/.test(f)))
    .filter(f => textile || !/block print|hand block|title keyword missing/i.test(f)).map(f => String(f).replace(/^(still|would add): /, ''));
  cnCopiedText(cnCopied(text, cnS().comps)).forEach(f => fails.push(f));
  cnLeaks(text).forEach(f => fails.push(f));
  if (typeof pmRuleFail === 'function') { for (let i = fails.length - 1; i >= 0; i--) if (pmRuleFail(fails[i])) fails.splice(i, 1); }
  const out = { pass: !fails.length, fails, notes: r.notes || [] };
  CN_MEMO.set(k, out);
  return out;
}

/* ============================================================================================
 * 5. USE SELECTED — into the normal Create Listing form
 * ============================================================================================ */
// The ticked bullets in their order.
const cnPicked = g => (g ? g.order.filter(i => g.on[i] && g.bullets[i]).map(i => g.bullets[i].text) : []);
// The item type keyword: the one our own listings of this product type use most, else the competitors' most common one, else ''.
function cnItkOf(pt, comps) {
  const n = {};
  if (typeof lmGet === 'function') ['SP', 'CPC'].forEach(b => ((typeof HEALTH !== 'undefined' && HEALTH[b] && HEALTH[b].rows) || []).forEach(r => { const m = lmGet(r.sku, b); if (m && m.pt === pt && m.itk) n[m.itk] = (n[m.itk] || 0) + 1; }));
  if (!Object.keys(n).length) (comps || []).forEach(c => { if (c.itk && (!c.pt || c.pt === pt)) n[c.itk] = (n[c.itk] || 0) + 1; });
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || '';
}
// The theme our own listings of this product type use most (the ListingMatch cache), else SIZE/COLOR.
function cnThemeOf(pt) {
  const n = {};
  if (typeof lmGet === 'function') ['SP', 'CPC'].forEach(b => ((typeof HEALTH !== 'undefined' && HEALTH[b] && HEALTH[b].rows) || []).forEach(r => { const m = lmGet(r.sku, b); if (m && m.pt === pt && m.theme) n[m.theme] = (n[m.theme] || 0) + 1; }));
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || 'SIZE/COLOR';
}
async function cnUse() {
  const s = cnS(), g = s.gen, b = s.basics;
  if (!g) return null;
  const title = (g.titles[g.pick] || g.titles[0] || {}).text || '';
  const bl = cnPicked(g);
  const pt = String(b.pt || '').toUpperCase();
  Object.assign(CL, { mode: 'new', src: '', cloned: '', srcTitle: '', srcColour: '', srcSize: '', attrs: {}, readAll: false, pt, colour: cnCaps(b.colour), size: cnSize(b.size), price: b.price || CL.price,
    title, bullets: bl.concat(['', '', '', '', '']).slice(0, Math.max(5, bl.length)), desc: g.desc.text || '', kw: g.kw.text || '', ai: {}, amz: null, sent: null,
    schema: CL.schema && CL.schema.pt === pt ? CL.schema : null, newFamily: true, theme: CL.theme && CL.newFamily ? CL.theme : cnThemeOf(pt) });
  CL.fields = Object.assign({}, CL.fields || {});
  if (g.hl.text) CL.fields[CN_HL_ATTR] = g.hl.text;
  if (cnLine(b.material)) CL.fields.material = cnCaps(b.material);
  // the item type keyword our own listings of this product type use (else the competitors') — Amazon asks it of most product types
  const itk = cnItkOf(pt, s.comps);
  if (itk && !CL.fields.item_type_keyword) CL.fields.item_type_keyword = itk;
  if (!CL.parentSku) CL.parentSku = '';
  // the search terms judged against the title picked: the box's own rule ("Suggest search terms": a word the title has is not wasted twice)
  if (typeof clKwSuggest === 'function') { try { clKwSuggest(); } catch (e) { /* kept as written */ } }
  if (g.by === 'ai') CL.aiUsed = (CL.aiUsed || []).concat([title]);
  s.used = true;
  CL.msg = `Put in the form: the title, ${bl.length} bullet${bl.length === 1 ? '' : 's'}, Item Highlights, the description and search terms. Type the new SKU (and the new family's parent SKU), then the checks below.`;
  if (typeof clDraftSoon === 'function') clDraftSoon();
  clDraw();
  if (!CL.schema && CL.pt && typeof clSchemaRead === 'function') await clSchemaRead();
  return true;
}

/* ============================================================================================
 * 6. THE SCREEN (inside Create Listing's "1 · Start" card)
 * ============================================================================================ */
/** The two start cards. */
function cnModeHtml() {
  const on = cnOn();
  const b = (v, t, sub) => `<button type="button" class="cn-mode${(v === 'new') === on ? ' is-on' : ''}" data-cl="mode" data-cl-v="${v}" role="tab" aria-selected="${(v === 'new') === on}"><b>${t}</b><small>${sub}</small></button>`;
  return `<div class="cn-modes" role="tablist" aria-label="How to start">${b('clone', 'A · From our SKU (existing)', 'A new colour or size in one of our families — copies its product type, parent and attributes.')}`
    + `${b('new', 'B · New — from competitors', 'A product we do not sell yet — learn from up to 5 competitor listings, then write our own.')}</div>`;
}
const cnHelp = t => `<div class="cn-help muted">${t}</div>`;
function cnCompHtml(c) {
  const money = n => '$' + Number(n).toFixed(2);
  const attrs = CN_ATTRS.filter(([k]) => c.attrs[k]).map(([k, label]) => `<div><span class="muted">${label}</span> ${cnEsc(c.attrs[k])}</div>`).join('');
  return `<div class="cn-comp" data-cn-comp="${cnEsc(c.asin)}"><div class="cn-comp-h"><b class="ui-mono">${cnEsc(c.asin)}</b>${c.brand ? ` <span class="muted">· ${cnEsc(c.brand)}</span>` : ''}</div>`
    + `<div class="cn-comp-t" title="${cnEsc(c.title)}">${cnEsc(c.title || '— no title read')}</div>`
    + `<div class="cn-comp-k">${c.rank ? `<span>BSR <b>#${c.rank.r.toLocaleString('en-US')}</b>${c.rank.c ? ' in ' + cnEsc(c.rank.c) : ''}</span>` : ''}${c.price ? `<span><b>${money(c.price)}</b></span>` : ''}${c.pt ? `<span class="ui-mono">${cnEsc(c.pt)}</span>` : ''}</div>`
    + (c.path || c.browse ? `<div class="cn-comp-p muted" title="${cnEsc(c.path || c.browse)}">${cnEsc(c.path || c.browse)}</div>` : '')
    + `<div class="cn-comp-a">${attrs || '<span class="muted">No key attributes read</span>'}</div>`
    + (c.bullets.length ? `<details class="cn-comp-b"><summary>${c.bullets.length} bullet${c.bullets.length === 1 ? '' : 's'}</summary><ol>${c.bullets.map(x => `<li>${cnEsc(x)}</li>`).join('')}</ol></details>` : '')
    + (c.missing.length ? `<div class="cn-comp-m muted">Not read: ${cnEsc(c.missing.join(', '))}</div>` : '') + '</div>';
}
const cnChk = (r, field) => (!r ? '' : r.pass ? '<div class="tt-chk">✓ Passes every rule we check</div>' : `<div class="tt-chk is-bad">${typeof clPrio === 'function' ? clPrio(r.fails, field === 'bullet' ? 'bullets' : field) : ''} ✕ ${cnEsc(r.fails.join(' · '))}</div>`);
const cnFixed = o => (o && o.fixed && o.fixed.length ? `<p class="ai-clean ai-fixed" data-ai-fixed>Fixed: ${o.fixed.map(cnEsc).join(' · ')}</p>` : '')
  + (o && o.left && o.left.length ? `<div class="tt-chk is-bad">✕ ${cnEsc(o.left.join(' · '))}</div>` : '');
function cnGenHtml() {
  const s = cnS(), g = s.gen;
  if (!g) return '';
  const nOn = g.order.filter(i => g.on[i]).length;
  const titles = g.titles.map((t, i) => `<label class="cn-opt${g.pick === i ? ' is-on' : ''}"><input type="radio" name="cnTitle" data-cn-pick="${i}"${g.pick === i ? ' checked' : ''}>`
    + `<span class="cn-opt-b"><span class="cn-opt-t">${cnEsc(t.text)}</span> <span class="muted">${t.text.length} characters</span>${cnFixed(t)}${cnChk(cnJudge('title', t.text), 'title')}</span></label>`).join('');
  const bullets = g.order.map((i, pos) => { const x = g.bullets[i]; const off = !g.on[i] && nOn >= s.bmax;
    return `<div class="cn-bl${g.on[i] ? ' is-on' : ''}" draggable="true" data-cn-drag="${pos}"><span class="cn-grip" aria-hidden="true">⋮⋮</span>`
      + `<input type="checkbox" data-cn-tick="${i}" aria-label="Use bullet ${pos + 1}"${g.on[i] ? ' checked' : ''}${off ? ' disabled title="The maximum is ticked — untick one first"' : ''}>`
      + `<span class="cn-opt-b"><span>${cnEsc(x.text)}</span> <span class="muted">${x.text.length} characters</span>${cnFixed(x)}${cnChk(cnJudge('bullet', x.text), 'bullet')}</span>`
      + `<span class="cn-mv"><button type="button" class="ghost im-b" data-cn="up" data-cn-i="${pos}" aria-label="Move up"${pos ? '' : ' disabled'}>↑</button><button type="button" class="ghost im-b" data-cn="down" data-cn-i="${pos}" aria-label="Move down"${pos < g.order.length - 1 ? '' : ' disabled'}>↓</button></span></div>`; }).join('');
  // (3 Dec 2026) the quality score of each field and why it is better (listing-copy.js); a field the AI failed: written by our rules, said
  let cx = null;
  if (typeof cpyCtxNew === 'function') { try { cx = cpyCtxNew(cnFacts()); cx.bullets = cnPicked(g); } catch (e) { cx = null; } }
  const score = (key, v) => (cx && typeof cpyScoreHtml === 'function' ? cpyScoreHtml(key, v, cx) : '');
  const fell = key => (g.by === 'ai' && g.picked && /rules|mixed/.test(g.picked[key] || '') ? `<div class="muted cpy-fell" data-cpy-fell="${key}">${g.picked[key] === 'mixed' ? 'Some bullets' : 'This'} failed our checks in the AI's answer — written by our rules instead.</div>` : '');
  const one = (label, key, o, extra) => `<div class="cn-sec"><b>${label}</b> ${extra || ''}<div class="tt-new ai-txt">${cnEsc(o.text || '—')}</div>${cnFixed(o)}${cnChk(cnJudge(key, o.text || ''), key)}${score(key, o.text || '')}${fell(key)}</div>`;
  const kwBytes = typeof lrKwBytes === 'function' ? lrKwBytes(g.kw.text || '') : (g.kw.text || '').length;
  const kwMax = typeof lrKwMax === 'function' ? lrKwMax((typeof LR !== 'undefined' && LR) || {}) : 249;
  return `<div class="cn-gen" id="cnGen">${typeof cqQualityHtml === 'function' ? cqQualityHtml(g.quality) : ''}<div class="cn-sec"><b>Title</b> <span class="muted">pick one</span>${titles || '<div class="muted">No title written.</div>'}</div>`
    + `<div class="cn-sec"><b>Bullet points</b> <span class="cn-count${nOn > s.bmax ? ' err' : ''}" data-cn-count>${nOn} of ${s.bmax} allowed</span> <span class="muted">— tick which to use; drag or ↑ ↓ to reorder</span>${score('bullets', cnPicked(g))}${fell('bullets')}${bullets}</div>`
    + one('Item Highlights', 'hl', g.hl, `<span class="muted">${(g.hl.text || '').length} of ${CN_HL_MAX} characters</span>`)
    + one('Description', 'desc', g.desc, `<span class="muted">${(g.desc.text || '').length} characters</span>`)
    + one('Search keywords', 'kw', g.kw, `<span class="muted">${kwBytes} / ${kwMax} bytes</span>`)
    + `<div class="cn-use"><button type="button" class="sp-main" data-cn="use" style="width:auto;padding:6px 16px">Use selected</button> <span class="muted">Puts the picked title, the ticked bullets in this order, Item Highlights, the description and keywords in the listing. Nothing is sent.</span></div>`
    + `<div class="ai-foot muted">${g.by === 'ai' ? `✨ Written by the AI from our facts — the competitors only as inspiration${g.cost ? ` · $${Number(g.cost).toFixed(3)}` : ''}` : 'Prepared by our rules from the facts you typed'}</div></div>`;
}
/** Mode B's whole start (inside "1 · Start"). */
function cnHtml() {
  const s = cnS(), b = s.basics;
  const p = cnParse(s.input);
  const chips = p.asins.map(a => `<span class="cn-chip">${cnEsc(a)}</span>`).join('') + p.bad.map(t => `<span class="cn-chip is-bad" title="Not an ASIN or an Amazon link with one">✕ ${cnEsc(t.length > 30 ? t.slice(0, 27) + '…' : t)}</span>`).join('')
    + (p.over ? `<span class="cn-chip is-bad">+${p.over} over the 5 allowed</span>` : '');
  const busy = CL.busy === 'cnfetch';
  const step1 = `<div class="cn-step"><div class="cn-sh">Competitors</div>${cnHelp('Paste up to 5 competitor ASINs or Amazon links (one per line, or with spaces). Fetch only reads them — nothing is changed on Amazon.')}`
    + `<textarea data-cn-in="input" rows="3" style="width:100%" placeholder="B0ABCDEF12 or https://www.amazon.com/dp/B0ABCDEF12">${cnEsc(s.input)}</textarea>`
    + `<div class="cn-row">${chips}<button type="button" class="${p.asins.length ? 'sp-main' : 'ghost im-b'}" data-cn="fetch" style="width:auto;padding:4px 14px"${p.asins.length && !busy ? '' : ' disabled'}>${busy ? 'Reading…' : `Fetch ${p.asins.length || ''}`.trim()}</button>`
    + `${busy ? ' <span class="muted"><span class="spin"></span></span>' : ''}</div></div>`;
  const common = cnCommon(s.comps);
  const step2 = s.comps.length ? `<div class="cn-step"><div class="cn-sh">What competitors say</div>${cnHelp(`Read ${new Date(s.fetchedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${s.via === 'cat' ? ' — sales rank, price and product type need the backend update' : ''}. Their A+ and Amazon's "Top highlights" are not readable — we write our own.`)}`
    + `<div class="cn-comps">${s.comps.map(cnCompHtml).join('')}</div>`
    + `<div class="cn-common"><b>Common words</b> <span class="muted">${common.length ? 'used by most of them (no brand names)' : s.comps.length < 2 ? 'need 2 or more competitors' : 'none shared by most of them'}</span><div class="cn-row">${common.map(x => `<span class="cn-chip" title="${x.n} of ${s.comps.length}">${cnEsc(x.w)} <small>${x.n}</small></span>`).join('')}</div></div></div>` : '';
  const pts = cnOurPts();
  const inp = (k, ph, w, list) => `<input data-cn-in="${k}" value="${cnEsc(b[k])}" placeholder="${cnEsc(ph)}" style="width:${w}px"${list ? ` list="${list}"` : ''}>`;
  const so = '';                                // (2 Dec 2026) no size order suggestion: the size as typed
  const ptHint = s.comps.length && cnPtGuess(s.comps) ? `<div class="muted" style="font-size:11.5px">Most of them: ${cnEsc(cnPtGuess(s.comps))}</div>` : '';
  const step3 = `<div class="cn-step"><div class="cn-sh">Our basics</div>${cnHelp('Only what is true for OUR product — the writing uses these facts and nothing of the competitors\' (their size, colour or material is never copied).')}`
    + `<div class="cn-basics"><label>Brand<br><b>${CL.brand === 'CPC' ? 'CPC' : 'Ridhi'}</b> <span class="muted">(top right)</span></label>`
    + `<label>Product type<br>${inp('pt', 'e.g. TABLECLOTH', 150, 'cnPtList')}${ptHint}</label><label>Product word<br>${inp('product', cnProductOf(b.pt) || 'e.g. Tablecloth', 130)}</label>`
    + `<label>Colour<br>${inp('colour', 'e.g. Natural Spring', 150)}</label><label>Size<br>${inp('size', 'e.g. 120x80', 100)}${so}</label>`
    + `<label>Material<br>${inp('material', 'e.g. 100% Cotton', 130)}</label><label>Design / pattern<br>${inp('design', 'e.g. Marigold', 130)}</label>`
    + `<label>Print words<br>${inp('print', CN_PRINT_DEF, 140)}</label><label>Price (US $)<br>${inp('price', '0.00', 80)}</label></div>`
    + `<datalist id="cnPtList">${pts.map(x => `<option value="${cnEsc(x)}">`).join('')}</datalist></div>`;
  const ai = typeof aiOn === 'function' && aiOn();
  const gen = CL.busy === 'cngen';
  const ready = b.pt && cnLine(b.colour) && cnLine(b.size);
  const step4 = `<div class="cn-step"><div class="cn-sh">Write it</div>${cnHelp(`${ai ? 'The AI writes 3 titles, 7 bullets, Item Highlights, a description and keywords in our house style' : 'Our rules prepare the title options, bullets, Item Highlights, description and keywords from your facts (the AI is not set up)'} — every option is fixed and checked by the same rules as the rest of Sellora, and anything copied from a competitor (8+ words) is flagged.`)}`
    + `<button type="button" class="${ready ? 'sp-main' : 'ghost im-b'} ai-btn" data-cn="gen" style="width:auto;padding:5px 14px"${ready && !gen ? '' : ' disabled'}${ready ? '' : ' title="Type the product type, colour and size first"'}>${gen ? (ai ? '✨ Writing…' : 'Preparing…') : s.gen ? (ai ? '✨ Generate again' : 'Prepare again') : (ai ? '✨ Generate' : 'Prepare from our rules')}</button>`
    + cnGenHtml() + '</div>';
  const used = s.used ? `<div class="cn-used muted">✓ Used in the form below — change anything there; Generate again does not change the form until you Use selected again.</div>` : '';
  return `<div class="cn-wrap" id="cnWrap">${step1}${step2}${step3}${step4}${used}</div>`;
}

/* ----- typing, clicks, ticks, drag ----- */
function cnRedrawSoon() {
  clearTimeout(cnRedrawSoon.t);
  cnRedrawSoon.t = setTimeout(() => {
    const a = typeof document !== 'undefined' ? document.activeElement : null;
    const sel = a && a.dataset && a.dataset.cnIn ? `[data-cn-in="${a.dataset.cnIn}"]` : '';
    const pos = a && a.selectionStart;
    clDraw();
    if (sel && document.querySelector) { const n = document.querySelector(sel); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* not a text box */ } } }
  }, 450);
}
function cnInput(el) {
  const s = cnS(), k = el.dataset.cnIn;
  if (k === 'input') s.input = el.value;
  else if (k in s.basics) {
    const was = s.basics[k];
    s.basics[k] = el.value;
    if (k === 'pt' && (!s.basics.product || s.basics.product === cnProductOf(was))) s.basics.product = cnProductOf(el.value);
  }
  if (typeof clDraftSoon === 'function') clDraftSoon();
  cnRedrawSoon();
}
function cnMove(from, to) {
  const g = cnS().gen;
  if (!g || to < 0 || to >= g.order.length || from === to) return false;
  const [x] = g.order.splice(from, 1);
  g.order.splice(to, 0, x);
  if (typeof clDraftSoon === 'function') clDraftSoon();
  return true;
}
function cnTick(i, on) {
  const s = cnS(), g = s.gen;
  if (!g || !g.bullets[i]) return false;
  if (on && g.on.filter(Boolean).length >= s.bmax) return false;           // the product type's maximum
  g.on[i] = !!on;
  if (typeof clDraftSoon === 'function') clDraftSoon();
  return true;
}
function cnClick(el) {
  const act = el.dataset.cn, s = cnS();
  if (act === 'fetch') { const t = typeof document !== 'undefined' && document.querySelector ? document.querySelector('[data-cn-in="input"]') : null; if (t) s.input = t.value; return cnFetch(); }
  if (act === 'gen') return cnGenerate();
  if (act === 'use') return cnUse();
  if (act === 'sizeuse') { s.basics.size = cnSize(s.basics.size); if (typeof clDraftSoon === 'function') clDraftSoon(); return clDraw(); }
  if (act === 'up' || act === 'down') { const i = Number(el.dataset.cnI); if (cnMove(i, act === 'up' ? i - 1 : i + 1)) { clDraw(); const n = document.querySelector && document.querySelector(`[data-cn="${act}"][data-cn-i="${act === 'up' ? i - 1 : i + 1}"]`); if (n && !n.disabled) n.focus(); } return null; }
  return null;
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('click', e => { const el = e.target && e.target.closest ? e.target.closest('[data-cn]') : null; if (el && !el.disabled) cnClick(el); });
  document.addEventListener('input', e => { if (e.target && e.target.dataset && e.target.dataset.cnIn !== undefined) cnInput(e.target); });
  document.addEventListener('change', e => {
    const t = e.target;
    if (!t || !t.dataset) return;
    if (t.dataset.cnPick !== undefined) { const g = cnS().gen; if (g) { g.pick = Number(t.dataset.cnPick) || 0; if (typeof clDraftSoon === 'function') clDraftSoon(); clDraw(); } }
    if (t.dataset.cnTick !== undefined) { if (!cnTick(Number(t.dataset.cnTick), t.checked)) t.checked = false; clDraw(); }
  });
  let dragFrom = -1;
  document.addEventListener('dragstart', e => { const r = e.target && e.target.closest ? e.target.closest('[data-cn-drag]') : null; if (!r) return; dragFrom = Number(r.dataset.cnDrag); try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragFrom)); } catch (x) { /* old browser */ } });
  document.addEventListener('dragover', e => { const r = e.target && e.target.closest ? e.target.closest('[data-cn-drag]') : null; if (r && dragFrom >= 0) e.preventDefault(); });
  document.addEventListener('drop', e => { const r = e.target && e.target.closest ? e.target.closest('[data-cn-drag]') : null; if (!r || dragFrom < 0) return; e.preventDefault(); if (cnMove(dragFrom, Number(r.dataset.cnDrag))) clDraw(); dragFrom = -1; });
  document.addEventListener('dragend', () => { dragFrom = -1; });
}
