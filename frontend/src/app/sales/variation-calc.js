/* ================= SALES · VARIATION INSIGHTS — THE MATHS (Sales → 1 · Overview → Variation Insights) =================
 * Sellora's own screen (16 Dec 2026, made in this repo, not copied from Pricing-App). This file only counts: no screen, no
 * network, no saving — sales/variation-data.js loads the figures, sales/variation-insights.js draws them, and
 * tests/sellora-variation-insights-test.js runs these functions on made-up figures.
 *
 * WHAT IT ANSWERS: which colours, sizes, categories and products sell, gain, lose, waste ad money or run out — and what to do
 * first (the action cards). Every number on the screen is worked out here, from what the backend's routes return:
 *   catalogue (sales:cat)            SKU → ASIN, colour, size, sub-category
 *   weekly (cache=weekly)            units and sales per ASIN per Sunday week (26 weeks)
 *   adsAsin (cache=adsAsin)          impressions, clicks, spend, ad orders, ad sales per ASIN per week (~13 weeks)
 *   sessions (cache=sessions)        sessions and page views per ASIN per week (26 weeks)
 *   dailyAsin (cache=dailyAsin)      units per ASIN per day (45 days): the last 30 days' pace, the last sale
 *   monthly orders (sales:chunk)     units and sales per SKU per month, all history (Month / Quarter only)
 *   monthly ads (ads:ppcRange …)     the same ad figures per month, the last ~3 months (Month / Quarter only)
 *   stock (Firestore stock/{brand})  available units per SKU, as Listing Health / Forecast last saved them
 * Total sales and units are NOT added up here: they are Sales Dashboard's own day figures (sdDays), so the two screens agree;
 * the per-product split is shown under them with the part that could not be split (vinsHeadline).
 *
 * ONE WINDOW FOR THE WHOLE SCREEN (vinsWindow, vinsCtx): the last COMPLETE week, month or quarter, the year to date or a custom range,
 * against the one before it, the same one a year earlier, the average of six, or nothing. Which days that is, whether the data can give it
 * and the sums per product are Parent Performance's own (sales/plr-calc.js plrSpan / plrCmp / plrSum): one shared helper, no copy here. */

/* ---------- thresholds: every rule's number, in one place ---------- */
const VINS_CFG = {
  restockMinL30: 30,       // Restock: sells at least one a day over the last 30 days…
  restockCoverDays: 30,    // …and has under 30 days of stock
  capCoverDays: 15,        // Cap ads: under 15 days of stock…
  capMinSpend4w: 150,      // …and at least $150 of ad spend in the last 4 complete ad weeks
  wasteRatio: 2,           // Ad money wasted: a colour's share of ad spend at least 2× its share of sales…
  wastePts: 0.05,          // …and at least 5 points higher…
  wasteMinSpend30: 200,    // …and at least $200 of ad spend per 30 days of the window
  movePct: 0.20,           // Growing / Shrinking: sales up or down 20% or more…
  moveMinSales30: 2000,    // …on at least $2,000 of sales per 30 days of the window (now or before)
  deadMinUnits: 100,       // Dead stock: at least 100 units…
  deadCoverDays: 365,      // …with no sale in 30 days, or over a year of stock at the last 30 days' pace
  sizeTopShare: 0.15,      // Add a size: a size with at least 15% of its category's sales…
  sizeColourShare: 0.05,   // …missing in a colour with at least 5% of the category's sales…
  sizeMinColours: 3,       // …while at least 3 other colours sell it
  sizeWeeks: 13,           // (over the last 13 complete weeks, so one quiet week does not decide it)
  gapOk: 0.01,             // the part of Sales Dashboard's sales not split by product: under 1% is ✓
  cardsMax: 6,             // action cards on screen at most (one per kind; "+N more" opens the rest)
};
const VINS_MET = ['u', 's', 'im', 'c', 'sp', 'ao', 'as', 'ss', 'pv'];
const VINS_BRAND = { SP: 'Ridhi', CPC: 'CPC' };
const VINS_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------- the words: one spelling per colour, its family and swatch, a size, a category (the prototype's tables) ---------- */
const VINS_SUBMAP = {"Ruffle Throw Pillow Cover":"Pillow Cover","Piping Throw Pillow Cover":"Pillow Cover","Embroidery Table Napkins":"Napkins","Ruffle Sham Pillow Cover":"Pillow Cover","Square Tablecloth":"Tablecloth","Kitchen Towel":"Kitchen Towel","Ruffle Tissue Box Cover":"Tissue Box Cover","Border Table Runner":"Table Runner","Quilt":"Quilt","Embroidery Placemat":"Placemat","Small Lamp Shade":"Lamp Shade","Print Plain Napkins":"Napkins","Big Lamp Shade":"Lamp Shade","Rectangle Tablecloth":"Tablecloth","Piping Tissue Box Cover":"Tissue Box Cover","White Tissue Box Cover":"Tissue Box Cover","Dish Cloth":"Dish Cloth","Curtain":"Curtain","Bath Towel":"Bath Towel","Coaster":"Coaster","Round Tablecloth":"Tablecloth","Print Border Napkins":"Napkins","TNT Pillow Cover":"Pillow Cover","White Embroidery Napkins":"Napkins","Tote Bag":"Tote Bag","Border Pillow Cover":"Pillow Cover","Stripe Rectangle Tablecloth":"Tablecloth","Dress":"Dress","Tree skirt":"Tree Skirt","Throw Blanket":"Throw Blanket","Apron":"Apron","Ruffle Rectangle Tablecloth":"Tablecloth","Ruffle Square Tablecloth":"Tablecloth","Stripe Square Tablecloth":"Tablecloth","Toiletry Bag":"Toiletry Bag","White Scalloped Pillow Cover":"Scalloped Pillow Cover","Photo Frame":"Photo Frame","Stockings":"Stockings","Stripe Pillow Cover":"Pillow Cover","Desk Organizer":"Desk Organizer","Sticky Note Holder Box":"Sticky Note Holder Box","Quilted Tote Bag":"Tote Bag","Pillow Inserts":"Pillow Inserts","Embroidered Table Runner":"Table Runner","Round Scalloped Placemat":"Placemat","Rectangle Scalloped Placemat":"Placemat","Cosmetic Bags":"Cosmetic Bags","Water Bottle Cover":"Water Bottle Cover","Seat Cushion":"Seat Cushion"};
const VINS_ALIASES = { "royal biege":"Royal Beige","rose pink foral vine":"Rose Pink Floral Vine","taupe jal":"Taupe Jaal","virdian green":"Viridian Green",
  "spruce caroline blue":"Spruce Carolina Blue","nature spring":"Natural Spring","red green buta":"Red And Green Buta","apricot rosette wine":"Apricot Rosette Vine",
  "choclate cosmos":"Chocolate Cosmos","coral turquiose green":"Coral Turquoise Green","pigeon blue and flamingo pink":"Pigeon Blue & Flamingo Pink",
  "sage and russian green":"Sage Russian Green","new york pink and olive green":"New York Pink Olive Green","pantone artichoke green":"Pantone Artichoke",
  "red garnet":"Garnet Red","punch pink":"Punch Pink" };
const VINS_FAMILY_KEYS = [
  ["Mix / Assorted", ["mix","assorted","all ","random"]], ["White", ["white"]],
  ["Green", ["green","sage","basil","asparagus","pistachio","olive","moss","mint","hunter","forest","evergreen","verdant","matcha","swamp","pear","peppermint","laurel","emerald","viridian","artichoke","fern"]],
  ["Blue", ["blue","indigo","denim","navy","lapis","cerulean","turquoise","aquamarine","teal","harbor","coastal","sky","morning dew"]],
  ["Pink", ["pink","salmon","rose","blush","mauve","cerise","blossom","raspberry"]],
  ["Yellow / Gold", ["yellow","gold","saffron","marigold","amber","latte","mustard","canary","jasmine","biscotti"]],
  ["Red", ["red","garnet","sangria","ruby","burgundy","prune","marmalade","pruce"]],
  ["Orange / Coral / Peach", ["orange","coral","peach","apricot","tangerine"]],
  ["Brown / Neutral", ["taupe","beige","biege","brown","oak","oatmeal","earth","chocolate","natural","grey","gray","black","stone","naturals"]] ];
const VINS_FAMILY_HEX = { "Blue":"#6b8fc9","Green":"#6fa06f","Pink":"#e799b3","Brown / Neutral":"#a88b6c","Yellow / Gold":"#d8b24a","White":"#f1eee6","Red":"#c25450",
  "Orange / Coral / Peach":"#ec9b6c","Mix / Assorted":"#a3a3b2","Pattern / Other":"#b6a6cf","Unknown":"#c4c8d0","Unattributed (SB/SBV)":"#c4c8d0" };
const VINS_SWATCH = { "asparagus green":"#87a96b","light steel blue":"#b0c4de","dark salmon pink":"#e9967a","basil green":"#5f8b4c","goldenrod yellow":"#daa520",
  "columbia blue":"#9bcbeb","peacock blue":"#1f6f8b","pigeon blue & flamingo pink":"#a6b3d6","bubblegum pink":"#f7b2c4","oak brown":"#8b6b4a",
  "sage green":"#a3b18a","strawberry pink":"#f37e9b","powder blue":"#b0e0e6","taupe":"#8b7d6b","queen blue":"#436b95","mughal buta blue":"#3e5f8a",
  "aquamarine blue":"#6fc3c9","mughal buta peach":"#f2b48a","baby blue eyes":"#a1caf1","green stripe":"#7fa06a","flamingo pink":"#f28fad",
  "indigo":"#3f4a8a","salmon blossom":"#f4a88c","sassy salmon pink":"#f08a78","baby blossom":"#f6c6d0","cornflower blue":"#6495ed","white":"#f4f3ef",
  "coral pink":"#f88379","indigo floral":"#4b5a9a","turquoise moss green":"#5fa38e","jasmine yellow":"#f8de7e","pistachio green":"#93c572",
  "coastal blue":"#5e8fb0","candy pink":"#e4717a","sangria red":"#92000a","blue stripe":"#6a8dbf","biscotti yellow":"#e3c99b","slate blue stripe":"#6a7fa8",
  "hunter green":"#355e3b","olive green":"#708238","garnet red":"#733635","royal blue":"#4169e1","navy blue":"#1f2a52","mint green":"#98d8a8",
  "emerald green":"#2e8b57","burgundy":"#800020","black":"#222222","beige":"#e8dcc4","yellow":"#f2d24b","red":"#c62828","sky blue":"#87ceeb",
  "royal beige":"#d8c3a0","taupe jaal":"#8b7d6b","natural":"#e9dfcc","tangerine orange":"#f28500","peach":"#f6b38f","mustard yellow":"#d8a31a" };
const VINS_CAT_ALIASES = {"Stocking":"Stockings","Tree skirt":"Tree Skirt"};
const VINS_CAT_GUESS = [["pillow insert","Pillow Inserts"],["scallop","Scalloped Pillow Cover"],["pillow","Pillow Cover"],["sham","Pillow Cover"],["cushion","Seat Cushion"],
  ["tablecloth","Tablecloth"],["table cloth","Tablecloth"],["runner","Table Runner"],["napkin","Napkins"],["placemat","Placemat"],["coaster","Coaster"],["tissue","Tissue Box Cover"],
  ["quilt","Quilt"],["lamp","Lamp Shade"],["kitchen towel","Kitchen Towel"],["dish","Dish Cloth"],["bath towel","Bath Towel"],["apron","Apron"],["curtain","Curtain"],["tote","Tote Bag"],
  ["toiletry","Toiletry Bag"],["cosmetic","Cosmetic Bags"],["tree skirt","Tree Skirt"],["stocking","Stockings"],["frame","Photo Frame"],["desk","Desk Organizer"],
  ["sticky","Sticky Note Holder Box"],["bottle","Water Bottle Cover"],["blanket","Throw Blanket"],["throw","Throw Blanket"],["dress","Dress"]];
const vinsClean = s => (s == null ? '' : String(s).replace(/\s+/g, ' ').trim());
function vinsColor(s) {
  s = vinsClean(s);
  if (!s) return 'Unknown';
  const k = s.toLowerCase();
  if (VINS_ALIASES[k]) return VINS_ALIASES[k];
  return s.split(' ').map(w => (w === '&' ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}
function vinsFamily(c) {
  const k = String(c || '').toLowerCase();
  if (!k || k === 'unknown') return 'Unknown';
  if (k.startsWith('white')) return 'White';
  let best = null;
  for (const [fam, keys] of VINS_FAMILY_KEYS) for (const key of keys) {
    const p = k.indexOf(key);
    if (p >= 0 && (best === null || p < best[0] || (fam === 'Mix / Assorted' && p === 0))) best = [p, fam];
  }
  return best ? best[1] : 'Pattern / Other';
}
const vinsSwatch = c => VINS_SWATCH[String(c || '').toLowerCase()] || VINS_FAMILY_HEX[vinsFamily(c)] || '#c4c8d0';
const vinsSize = s => { s = vinsClean(s); return s ? s.replace(/\s*x\s*/gi, ' x ') : 'Unknown'; };
function vinsCat(sub) {
  const s = vinsClean(sub);
  if (VINS_SUBMAP[s]) return VINS_CAT_ALIASES[VINS_SUBMAP[s]] || VINS_SUBMAP[s];
  const k = s.toLowerCase();
  for (const [w, c] of VINS_CAT_GUESS) if (k.includes(w)) return c;
  return 'Unknown';
}

/* ---------- numbers as text (the same text goes to the screen, the export and the AI's facts) ---------- */
const vinsOk = v => typeof v === 'number' && isFinite(v);
const vinsRatio = (x, y) => (vinsOk(x) && vinsOk(y) && y ? x / y : null);
const vinsInt = v => (vinsOk(v) ? Math.round(v).toLocaleString('en-US') : '—');
const vinsMoney = v => (vinsOk(v) ? (v < 0 ? '−' : '') + '$' + Math.round(Math.abs(v)).toLocaleString('en-US') : '—');
// a share or a rate: 22% (10% and over: whole), 6.1% (under 10%: one decimal)
const vinsPct = v => (!vinsOk(v) ? '—' : Math.abs(v) >= 0.1 ? Math.round(v * 100) + '%' : (v * 100).toFixed(1) + '%');
// a change: +38%, −24%, +6.1% (under 10%: one decimal)
const vinsChg = v => (!vinsOk(v) ? '—' : (v >= 0 ? '+' : '−') + (Math.abs(v) >= 0.1 ? Math.round(Math.abs(v) * 100) : (Math.abs(v) * 100).toFixed(1)) + '%');
const vinsPts = v => (!vinsOk(v) ? '—' : (v >= 0 ? '+' : '−') + (Math.abs(v) * 100).toFixed(1) + ' pts');
const vinsDaysTxt = c => (c === Infinity ? 'no sales' : !vinsOk(c) ? '—' : Math.round(c).toLocaleString('en-US') + (Math.round(c) === 1 ? ' day' : ' days'));
const vinsPerDay = l30 => { const d = l30 / 30; return d >= 10 ? String(Math.round(d)) : String(+d.toFixed(1)); };

/* ---------- days and periods: weeks are Sunday to Saturday (the backend's weekKeyOf_), all days US Pacific ---------- */
const vinsIso = ms => new Date(ms).toISOString().slice(0, 10);
const vinsAdd = (iso, n) => vinsIso(Date.parse(iso + 'T00:00:00Z') + n * 86400000);
const vinsSunday = iso => vinsAdd(iso, -new Date(iso + 'T00:00:00Z').getUTCDay());
const vinsQOf = ym => ym.slice(0, 4) + '-Q' + (Math.floor((+ym.slice(5, 7) - 1) / 3) + 1);
const vinsMonthShift = (ym, n) => { const t = +ym.slice(0, 4) * 12 + (+ym.slice(5, 7) - 1) + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); };
const vinsQShift = (q, n) => { const t = +q.slice(0, 4) * 4 + (+q.slice(6) - 1) + n; return Math.floor(t / 4) + '-Q' + (t % 4 + 1); };
const vinsShift = (gran, key, n) => (gran === 'week' ? vinsAdd(key, 7 * n) : gran === 'month' ? vinsMonthShift(key, n) : vinsQShift(key, n));
const vinsMonthEnd = ym => vinsIso(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0));
/** Days as a person writes them: "Nov 1–30, 2026", "Nov 28–Dec 4, 2026", "Dec 28, 2025–Jan 3, 2026", "Nov 5, 2026". */
function vinsDates(a, b) {
  const m = d => VINS_MON[+d.slice(5, 7) - 1] + ' ' + +d.slice(8), y = d => ', ' + d.slice(0, 4);
  return a === b ? m(a) + y(a) : a.slice(0, 7) === b.slice(0, 7) ? m(a) + '–' + +b.slice(8) + y(b) : m(a) + (y(a) === y(b) ? '' : y(a)) + '–' + m(b) + y(b);
}
/** The first and last day of a period: [from, to], both 'YYYY-MM-DD'. */
function vinsSpan(gran, key) {
  if (gran === 'week') return [key, vinsAdd(key, 6)];
  if (gran === 'month') return [key + '-01', vinsMonthEnd(key)];
  const y = key.slice(0, 4), q = +key.slice(6), m0 = y + '-' + String(q * 3 - 2).padStart(2, '0');
  return [m0 + '-01', vinsMonthEnd(vinsMonthShift(m0, 2))];
}
/** A period's name: "Nov 9–15", "Nov 30–Dec 6", "Nov 2026", "Q4 2026" (long: the week with its year). */
function vinsLabel(gran, key, long) {
  if (gran === 'month') return VINS_MON[+key.slice(5, 7) - 1] + ' ' + key.slice(0, 4);
  if (gran === 'quarter') return key.slice(5) + ' ' + key.slice(0, 4);
  const [a, b] = vinsSpan('week', key), ma = VINS_MON[+a.slice(5, 7) - 1], mb = VINS_MON[+b.slice(5, 7) - 1];
  return ma + ' ' + +a.slice(8) + '–' + (ma === mb ? '' : mb + ' ') + +b.slice(8) + (long ? ', ' + b.slice(0, 4) : '');
}
const vinsShort = (gran, key) => (gran === 'week' ? VINS_MON[+key.slice(5, 7) - 1] + ' ' + +key.slice(8)
  : gran === 'month' ? VINS_MON[+key.slice(5, 7) - 1] + ' ’' + key.slice(2, 4) : key.slice(5) + ' ’' + key.slice(2, 4));

/* ==================================================================================================================
 * THE MODEL: every figure per product (one brand's child ASIN) per period, packed into flat arrays so a redraw is fast.
 * raw = { brands, today (PT), cat: {b: {sku: {asin, color, size, subcat}}}, weekly: {b: {asin: {week: [u, s]}}},
 *         adsW: {b: {asin: {week: [im, c, sp, ao, as]}}}, sessW: {b: {asin: {week: [ss, pv, …]}}}, daily: {b: {asin: {day: [u, s]}}},
 *         months: {b: {sku: {ym: [u, s]}}} | null, adM: {b: {ym: {asin: [im, c, sp, ao, as]}}}, adMState: {b: {ym: 'full' | 'part'}},
 *         stock: {b: {sku: units}} | null, stockAt: {b: ms} }
 * ================================================================================================================== */
function vinsPacker() {
  const cells = new Map();
  return {
    put(i, p, k, v) { if (!v) return; const key = i * 4096 + p; let c = cells.get(key); if (!c) { c = new Float64Array(VINS_MET.length); cells.set(key, c); } c[k] += v; },
    pack() {
      const n = cells.size, f = { n, i: new Int32Array(n), p: new Int32Array(n) };
      VINS_MET.forEach(k => { f[k] = new Float64Array(n); });
      let r = 0;
      cells.forEach((c, key) => { f.i[r] = Math.floor(key / 4096); f.p[r] = key % 4096; VINS_MET.forEach((k, j) => { f[k][r] = c[j]; }); r++; });
      return f;
    },
  };
}

function vinsBuild(raw) {
  const brands = (raw.brands || []).filter(b => b === 'SP' || b === 'CPC');
  const today = raw.today, thisWeek = vinsSunday(today), thisMonth = today.slice(0, 7);
  const items = [], idx = new Map(), asinSku = {}, skuAsin = {}, has = new Set();
  brands.forEach(b => Object.entries((raw.cat || {})[b] || {}).forEach(([sku, c]) => {
    const a = String((c && c.asin) || '').trim().toUpperCase();
    if (a) { skuAsin[b + '|' + sku] = a; if (!asinSku[b + '|' + a]) asinSku[b + '|' + a] = sku; }
    const sub = vinsClean(c && c.subcat) || 'Unknown';
    has.add([b, vinsCat(sub), vinsColor(c && c.color), vinsSize(c && c.size)].join('|'));
  }));
  // one item per brand + child ASIN (a SKU the catalogue gives no ASIN: "SKU:<sku>", so its sales still count)
  const itemOf = (b, asin, sku) => {
    const k = b + '|' + asin;
    let i = idx.get(k);
    if (i !== undefined) return i;
    const s = sku || asinSku[k] || '', c = ((raw.cat || {})[b] || {})[s] || {};
    const sub = vinsClean(c.subcat) || 'Unknown', color = vinsColor(c.color);
    i = items.length;
    idx.set(k, i);
    items.push({ i, b, asin, sku: s, sub, cat: vinsCat(sub), color, fam: vinsFamily(color), size: vinsSize(c.size), noAsin: /^SKU:/.test(asin) });
    return i;
  };
  const ofSku = (b, sku) => itemOf(b, skuAsin[b + '|' + sku] || 'SKU:' + sku, sku);
  const up = a => String(a || '').trim().toUpperCase();

  /* ---- weeks ---- */
  const wkSet = new Set(), adWk = {}, ssWk = {};
  brands.forEach(b => {
    [((raw.weekly || {})[b]), ((raw.adsW || {})[b]), ((raw.sessW || {})[b])].forEach(src => Object.values(src || {}).forEach(byW => Object.keys(byW || {}).forEach(w => { if (w <= thisWeek) wkSet.add(w); })));
    const aw = new Set(); Object.values(((raw.adsW || {})[b]) || {}).forEach(byW => Object.keys(byW || {}).forEach(w => aw.add(w)));
    adWk[b] = new Set([...aw].sort().slice(1));          // the oldest ad week may be cut by Amazon's ~95-day window: not judged
    const sw = new Set(); Object.values(((raw.sessW || {})[b]) || {}).forEach(byW => Object.keys(byW || {}).forEach(w => sw.add(w)));
    ssWk[b] = sw;
  });
  const weeks = [...wkSet].sort(), wIdx = new Map(weeks.map((w, p) => [w, p])), W = vinsPacker();
  brands.forEach(b => {
    Object.entries(((raw.weekly || {})[b]) || {}).forEach(([a, byW]) => { const i = itemOf(b, up(a)); Object.entries(byW || {}).forEach(([w, v]) => { const p = wIdx.get(w); if (p === undefined) return; W.put(i, p, 0, +v[0] || 0); W.put(i, p, 1, +v[1] || 0); }); });
    Object.entries(((raw.adsW || {})[b]) || {}).forEach(([a, byW]) => { const i = itemOf(b, up(a)); Object.entries(byW || {}).forEach(([w, v]) => { const p = wIdx.get(w); if (p === undefined) return; for (let k = 0; k < 5; k++) W.put(i, p, 2 + k, +v[k] || 0); }); });
    Object.entries(((raw.sessW || {})[b]) || {}).forEach(([a, byW]) => { const i = itemOf(b, up(a)); Object.entries(byW || {}).forEach(([w, v]) => { const p = wIdx.get(w); if (p === undefined) return; W.put(i, p, 7, +v[0] || 0); W.put(i, p, 8, +v[1] || 0); }); });
  });
  const flags = (keys, test) => Uint8Array.from(keys.map(test));
  const week = weeks.length ? { gran: 'week', keys: weeks, f: W.pack(), lag: 52, thin: flags(weeks, w => w >= thisWeek),
    adBy: Object.fromEntries(brands.map(b => [b, flags(weeks, w => adWk[b].has(w))])), sessBy: Object.fromEntries(brands.map(b => [b, flags(weeks, w => ssWk[b].has(w))])) } : null;

  /* ---- months (Month and Quarter: only once the monthly orders are in) ---- */
  let month = null, quarter = null;
  if (raw.months) {
    const mSet = new Set();
    brands.forEach(b => Object.values(((raw.months || {})[b]) || {}).forEach(byM => Object.keys(byM || {}).forEach(m => { if (/^\d{4}-\d{2}$/.test(m) && m <= thisMonth) mSet.add(m); })));
    const months = [...mSet].sort(), mIdx = new Map(months.map((m, p) => [m, p])), MP = vinsPacker();
    brands.forEach(b => {
      Object.entries(((raw.months || {})[b]) || {}).forEach(([sku, byM]) => { const i = ofSku(b, sku); Object.entries(byM || {}).forEach(([m, v]) => { const p = mIdx.get(m); if (p === undefined) return; MP.put(i, p, 0, +v[0] || 0); MP.put(i, p, 1, +v[1] || 0); }); });
      Object.entries(((raw.adM || {})[b]) || {}).forEach(([m, byA]) => { const p = mIdx.get(m); if (p === undefined) return; Object.entries(byA || {}).forEach(([a, v]) => { const i = itemOf(b, up(a)); for (let k = 0; k < 5; k++) MP.put(i, p, 2 + k, +v[k] || 0); }); });
      // weekly sessions count in the month their Sunday falls in (the Ad Console's rule)
      Object.entries(((raw.sessW || {})[b]) || {}).forEach(([a, byW]) => { const i = itemOf(b, up(a)); Object.entries(byW || {}).forEach(([w, v]) => { const p = mIdx.get(w.slice(0, 7)); if (p === undefined) return; MP.put(i, p, 7, +v[0] || 0); MP.put(i, p, 8, +v[1] || 0); }); });
    });
    const sundaysIn = m => { const out = []; let d = m + '-01'; while (new Date(d + 'T00:00:00Z').getUTCDay()) d = vinsAdd(d, 1); while (d.slice(0, 7) === m) { out.push(d); d = vinsAdd(d, 7); } return out; };
    const adMB = Object.fromEntries(brands.map(b => [b, flags(months, m => (((raw.adMState || {})[b] || {})[m] === 'full' ? 1 : 0))]));
    const ssMB = Object.fromEntries(brands.map(b => [b, flags(months, m => { const s = sundaysIn(m); return s.length && s.every(w => ssWk[b].has(w)) ? 1 : 0; })]));
    month = { gran: 'month', keys: months, f: MP.pack(), lag: 12, thin: flags(months, m => m >= thisMonth), adBy: adMB, sessBy: ssMB };
    // quarters, added up from the months
    const qKeys = [...new Set(months.map(vinsQOf))], qIdx = new Map(qKeys.map((q, p) => [q, p])), m2q = months.map(m => qIdx.get(vinsQOf(m)));
    const qf = { n: month.f.n, i: month.f.i, p: Int32Array.from(month.f.p, p => m2q[p]) };
    VINS_MET.forEach(k => { qf[k] = month.f[k]; });
    const all3 = (q, arr) => { const ms = [0, 1, 2].map(j => vinsMonthShift(vinsSpan('quarter', q)[0].slice(0, 7), j)); return ms.every(m => mIdx.has(m) && arr[mIdx.get(m)]) ? 1 : 0; };
    quarter = { gran: 'quarter', keys: qKeys, f: qf, lag: 4, thin: flags(qKeys, q => (vinsSpan('quarter', q)[1].slice(0, 7) >= thisMonth ? 1 : 0)),
      adBy: Object.fromEntries(brands.map(b => [b, flags(qKeys, q => all3(q, adMB[b]))])), sessBy: Object.fromEntries(brands.map(b => [b, flags(qKeys, q => all3(q, ssMB[b]))])) };
  }

  /* ---- stock now: units per product, the last 30 complete days' units, days of stock, the last sale ---- */
  const stock = new Map(), d30 = vinsAdd(today, -30), dEnd = vinsAdd(today, -1), hasDaily = {};
  if (raw.stock) brands.forEach(b => Object.entries((raw.stock || {})[b] || {}).forEach(([sku, q]) => {
    const i = ofSku(b, sku), s = stock.get(i) || { q: 0, l30: null, last: '' };
    s.q += +q || 0;
    stock.set(i, s);
  }));
  brands.forEach(b => {
    const byA = ((raw.daily || {})[b]);
    hasDaily[b] = !!byA;
    Object.entries(byA || {}).forEach(([a, days]) => {
      const i = itemOf(b, up(a));
      let t = 0, last = '';
      Object.entries(days || {}).forEach(([d, v]) => { const u = +v[0] || 0; if (d >= d30 && d <= dEnd) t += u; if (u > 0 && d <= dEnd && d > last) last = d; });
      const s = stock.get(i);
      if (s) { s.l30 = t; s.last = last; }
      // a product that sells but is not in the stock record has no known stock (merchant-fulfilled, or not in the report):
      // left out, never counted as "out of stock" (that would raise a false Restock or Cap ads)
    });
  });
  stock.forEach((s, i) => {
    if (s.l30 == null && hasDaily[items[i].b]) s.l30 = 0;
    s.cover = s.l30 == null ? null : s.l30 > 0 ? s.q / (s.l30 / 30) : s.q > 0 ? Infinity : null;
  });
  return { items, brands, today, has, stock, hasStock: !!raw.stock, grans: { week, month, quarter }, stockAt: raw.stockAt || {} };
}

/* ---------- what is known in a period, for the brands on view (ad figures and sessions come per brand) ---------- */
function vinsKnown(G, brands) {
  const n = G.keys.length, ad = new Uint8Array(n), sess = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    ad[p] = brands.length && brands.every(b => G.adBy[b] && G.adBy[b][p]) ? 1 : 0;
    sess[p] = brands.length && brands.every(b => G.sessBy[b] && G.sessBy[b][p]) ? 1 : 0;
  }
  return { ad, sess };
}

/* ==================================================================================================================
 * THE WINDOW: the period chosen (S.gran: week · month · quarter · ytd · custom with S.from / S.to) and what it is compared with (S.cmp: prev ·
 * yoy · avg6 · none), from plr-calc.js. G is the grid the trend, the sparklines and the checks run on: weeks (Week, Custom), months (Month,
 * Year to date, a custom range of old whole months) or quarters; winP / cmpP: its periods inside the window and the comparison.
 * S.gran 'range' (this page's date range, 25 Dec 2026): S.from – S.to put together from days, weeks and months (vinsWindowRange).
 * X: what plr-calc.js takes beside the model (parent-listing-review.js plrExtras: the daily caches, what is still loading).
 * ================================================================================================================== */
const vinsX = (D, X) => X || { today: D.today, yest: vinsAdd(D.today, -1), monLoading: !D.grans.month };
/** The positions of a grid's periods that a span touches (an average: its own periods). */
function vinsPosIn(G, span) {
  if (!G || !span || !span.ok) return [];
  if (span.avg && span.src === G.gran) return span.pos.slice();
  const out = [];
  G.keys.forEach((k, p) => { const [a, b] = vinsSpan(G.gran, k); if (b >= span.from && a <= span.to) out.push(p); });
  return out;
}
// Any dates (the page's date range, 25 Dec 2026): S.from – S.to, S.pick (the quick pick it came from), S.rate (the change basis: daily rate or
// total). The figures are totals; at a daily rate the comparison is brought to the range's number of days (plr-calc.js plrCmpRange).
function vinsWindowRange(D, cmp, S) {
  const X = vinsX(D, S.X), span = plrRange(D, X, S.from, S.to, { snap: true });
  if (!span.ok) return { gran: 'range', cmp, span, cmpSpan: null, why: span.why, loading: !!span.loading, last: -1, prev: -1 };
  const c = plrCmpRange(D, X, span, { cmp, pick: S.pick, rate: S.rate }), G = D.grans.month || D.grans.week || VINS_NOGRID(D);
  const winP = vinsPosIn(G, span), cmpP = vinsPosIn(G, c), days = c.from ? c.asked || [c.from, c.to] : null;
  return { gran: 'range', rate: !!S.rate, cmp, G, span, cmpSpan: c, X, winP, cmpP, last: winP.length ? winP[winP.length - 1] : -1, prev: c.ok && cmpP.length ? cmpP[cmpP.length - 1] : -1,
    key: span.key, prevKey: c.key || '', label: span.label, prevLabel: c.ok ? c.label : '', short: plrShort(span.from, span.to), prevShort: days ? plrShort(days[0], days[1]) : '',
    days: [span.from, span.to], prevDays: days, nDays: span.nDays, cmpOk: !!c.ok, none: !!c.none, why: c.ok || c.none ? '' : c.why };
}
const VINS_NOGRID = D => ({ gran: 'week', keys: [], thin: [], lag: 52, f: Object.assign({ n: 0, i: [], p: [] }, Object.fromEntries(VINS_MET.map(k => [k, []]))),
  adBy: Object.fromEntries(D.brands.map(b => [b, []])), sessBy: Object.fromEntries(D.brands.map(b => [b, []])) });
function vinsWindow(D, gran, cmp, o) {
  if (gran === 'range') return vinsWindowRange(D, cmp, o || {});
  const S = o || {}, X = vinsX(D, S.X), span = plrSpan(D, X, gran, '', S.from, S.to);
  if (!span.ok) return { gran, cmp, span, cmpSpan: null, why: span.why, loading: !!span.loading, last: -1, prev: -1 };
  const c = plrCmp(D, X, span, cmp);
  const G = D.grans[gran === 'ytd' ? 'month' : gran !== 'custom' ? gran : span.src === 'month' || !D.grans.week ? 'month' : 'week'];
  const winP = vinsPosIn(G, span), cmpP = vinsPosIn(G, c);
  return { gran, cmp, G, span, cmpSpan: c, X, winP, cmpP, last: winP.length ? winP[winP.length - 1] : -1, prev: c.ok && !c.avg && cmpP.length ? cmpP[cmpP.length - 1] : -1,
    key: span.key, prevKey: c.key || '', label: span.label, prevLabel: c.ok ? c.label : '', days: [span.from, span.to], prevDays: c.from ? [c.from, c.to] : null,
    nDays: span.nDays, cmpOk: !!c.ok, none: !!c.none, why: c.ok || c.none ? '' : c.why };
}
const vinsChange = (now, was) => (vinsOk(now) && vinsOk(was) && was > 0 ? now / was - 1 : null);
// what a change is against, in words ("vs same month last year"); the same words everywhere on the screen
function vinsCmpWord(w) {
  if (w.cmp === 'none') return 'no comparison';
  if (w.gran === 'range') return 'vs ' + (w.prevShort || 'nothing');
  if (w.cmp === 'avg6') return 'vs the ' + ((w.cmpSpan && w.cmpSpan.keys) || { length: 6 }).length + '-' + w.gran + ' average';
  if (w.cmp === 'yoy') return 'vs same ' + ({ ytd: 'months', custom: 'dates' }[w.gran] || w.gran) + ' last year';
  return w.gran === 'custom' ? 'vs the ' + (w.nDays === 1 ? 'day' : w.nDays + ' days') + ' before' : 'vs the ' + w.gran + ' before';
}
/** The sums per product of a span (plr-calc.js plrSum), kept with the model: a redraw and every section read the same ones. */
function vinsSumOf(D, X, span) {
  const key = [span.src, span.from, span.to, span.avg ? 'avg' : '', span.pos ? span.pos.join() : '', span.scaleTo || '', X.adsDayFrom || '', X.adsDayTo || '', X.adsDayState || '', JSON.stringify(X.adWait || 0)].join('|');
  if (!D._sums || D._sums.size > 160) D._sums = new Map();
  if (!D._sums.has(key)) D._sums.set(key, plrSum(D, X, span));
  return D._sums.get(key);
}
// Which products have any row in a grid (a colour that sold in another week is still listed, with 0 for the window)
function vinsInGrid(D, G) {
  if (!D._inG) D._inG = {};
  if (!D._inG[G.gran]) { const m = D._inG[G.gran] = new Uint8Array(D.items.length); for (let r = 0; r < G.f.n; r++) m[G.f.i[r]] = 1; }
  return D._inG[G.gran];
}

/* ==================================================================================================================
 * ADDING UP: a mask of the products on view, then one group per key (colour, size, …) with every measure per period.
 * ================================================================================================================== */
function vinsMask(D, S) {
  const m = new Uint8Array(D.items.length), q = String(S.color || '').toLowerCase(), list = S.list ? new Set(S.list.ids) : null;
  const find = String(S.find || '').trim().toLowerCase();
  D.items.forEach((it, i) => {
    if (S.brand !== 'ALL' && it.b !== S.brand) return;
    if (S.cat && it.cat !== S.cat) return;
    if (S.sub && it.sub !== S.sub) return;
    if (S.par && it.par !== S.par) return;
    if (S.launch && it.launch !== S.launch) return;
    if (find && !it.color.toLowerCase().includes(find)) return;
    if (S.fam && it.fam !== S.fam) return;
    if (S.size && it.size !== S.size) return;
    if (q && it.color.toLowerCase() !== q) return;
    if (list && !list.has(i)) return;
    m[i] = 1;
  });
  return m;
}
const vinsBrandsOf = (D, S) => (S.brand === 'ALL' ? D.brands.slice() : [S.brand]);
function vinsGroup(D, G, mask, keyFn) {
  const map = new Map(), f = G.f, n = G.keys.length;
  for (let r = 0; r < f.n; r++) {
    const i = f.i[r];
    if (!mask[i]) continue;
    const key = keyFn(D.items[i]);
    if (key == null) continue;
    let g = map.get(key);
    if (!g) { g = { key, items: new Set() }; VINS_MET.forEach(k => { g[k] = new Float64Array(n); }); map.set(key, g); }
    const p = f.p[r];
    for (const k of VINS_MET) { const v = f[k][r]; if (v) g[k][p] += v; }
    g.items.add(i);
  }
  return map;
}
/** One measure of a group in period p; null when the period has no such figures (ads, sessions) or p is out of range. */
function vinsVal(g, k, p, K) {
  if (!g || p == null || p < 0) return null;
  const ad = K.ad[p], se = K.sess[p], v = x => g[x][p];
  switch (k) {
    case 's': case 'u': return v(k);
    case 'sp': case 'as': case 'ao': case 'c': case 'im': return ad ? v(k) : null;
    case 'ss': case 'pv': return se ? v(k) : null;
    case 'acos': return ad ? vinsRatio(v('sp'), v('as')) : null;
    case 'tacos': return ad ? vinsRatio(v('sp'), v('s')) : null;
    case 'roas': return ad ? vinsRatio(v('as'), v('sp')) : null;
    case 'cvr': return se ? vinsRatio(v('u'), v('ss')) : null;
    case 'aov': return vinsRatio(v('s'), v('u'));
    default: return null;
  }
}
/** One measure of a row's nine figures (Float64Array, plr-calc.js's order); null when its ads or sessions are not known. */
function vinsMetOf(c, k, adOk, ssOk) {
  if (!c) return null;
  const ad = v => (adOk ? v : null), ss = v => (ssOk ? v : null);
  switch (k) {
    case 's': return c[1];
    case 'u': return c[0];
    case 'sp': return ad(c[4]);
    case 'as': return ad(c[6]);
    case 'ao': return ad(c[5]);
    case 'ss': return ss(c[7]);
    case 'org': return ad(c[1] - c[6]);
    case 'acos': return ad(vinsRatio(c[4], c[6]));
    case 'tacos': return ad(vinsRatio(c[4], c[1]));
    case 'cvr': return ss(vinsRatio(c[0], c[7]));
    case 'aov': return vinsRatio(c[1], c[0]);
    default: return null;
  }
}
/** Units a day, for the days of stock: the period's own pace when it has at least 28 days, else the last 30 days' (a week is too short to
 *  judge stock by). → { own, txt, rate(i): units a day of product i, null = not known } */
function vinsPace(D, w, now) {
  if (w.nDays >= 28) return { own: true, txt: 'the pace of ' + w.label, rate: i => { const c = now.by.get(i); return (c ? c[0] : 0) / w.nDays; } };
  return { own: false, txt: 'the last 30 days\' pace', rate: i => { const s = D.stock.get(i); return s && s.l30 != null ? s.l30 / 30 : null; } };
}
const vinsCover = (q, rate) => (rate == null ? null : rate > 0 ? q / rate : q > 0 ? Infinity : null);
/** Stock per group (the products on view only): { q, l30, cover, n }. pace: vinsPace's (none: the last 30 days'). */
function vinsStockBy(D, mask, keyFn, pace) {
  const out = new Map();
  D.stock.forEach((s, i) => {
    if (!mask[i]) return;
    const k = keyFn(D.items[i]);
    if (k == null) return;
    const t = out.get(k) || { q: 0, l30: 0, n: 0, known: true, rate: 0 };
    t.q += s.q; t.n++;
    if (s.l30 == null) t.known = false; else t.l30 += s.l30;
    if (pace && pace.own) t.rate += pace.rate(i);
    out.set(k, t);
  });
  out.forEach(t => { t.cover = pace && pace.own ? vinsCover(t.q, t.rate) : !t.known ? null : t.l30 > 0 ? t.q / (t.l30 / 30) : t.q > 0 ? Infinity : null; });
  return out;
}
/** The rows of one grouping for the window: sales, units, their changes and shares, ads, sessions, stock — biggest sales first.
 *  c / k: the nine figures now and in the comparison (null: no comparison). */
function vinsRows(D, ctx, keyFn, o) {
  o = o || {};
  const { G, mask, now, was, adOk, ssOk, adPOk } = ctx, inG = vinsInGrid(D, G), map = new Map(), stk = vinsStockBy(D, mask, keyFn, ctx.pace);
  const of = key => { let g = map.get(key); if (!g) { g = { key, n: 0, c: new Float64Array(VINS_MET.length), k: was ? new Float64Array(VINS_MET.length) : null }; map.set(key, g); } return g; };
  const add = (into, c) => { if (c) for (let j = 0; j < into.length; j++) into[j] += c[j]; };
  D.items.forEach((it, i) => {
    if (!mask[i]) return;
    const a = now.by.get(i), b = was ? was.by.get(i) : null;
    if (!inG[i] && !a && !b) return;
    const key = keyFn(it);
    if (key == null) return;
    const g = of(key);
    g.n++; add(g.c, a); if (was) add(g.k, b);
  });
  if (o.withStock) stk.forEach((_, k) => of(k));
  let T = 0, U = 0, SP = 0;
  map.forEach(g => { T += g.c[1]; U += g.c[0]; SP += g.c[4]; });
  const rows = [...map.values()].map(({ key, n, c, k }) => {
    const s = c[1], u = c[0], sP = k ? k[1] : null, uP = k ? k[0] : null, st = stk.get(key) || null, m = x => vinsMetOf(c, x, adOk, ssOk);
    return {
      key, c, k, s, u, sP, uP, ch: vinsChange(s, sP), d: sP == null ? null : s - sP, uCh: vinsChange(u, uP), uD: uP == null ? null : u - uP,
      share: T ? s / T : null, uShare: U ? u / U : null, sp: m('sp'), spP: vinsMetOf(k, 'sp', adPOk, false), as: m('as'), ao: m('ao'),
      spshare: adOk && SP ? c[4] / SP : null, acos: m('acos'), tacos: m('tacos'), ss: m('ss'), cvr: m('cvr'), aov: m('aov'),
      st, q: st ? st.q : null, l30: st ? st.l30 : null, cover: st ? st.cover : null, n,
    };
  });
  rows.sort((a, b) => b.s - a.s || (b.q || 0) - (a.q || 0) || String(a.key).localeCompare(String(b.key)));
  rows.total = { s: T, u: U, sp: adOk ? SP : null };
  return rows;
}
/** The screen's context: the window, its sums and the comparison's, what is known, the mask, the pace the days of stock use. */
function vinsCtx(D, S) {
  const w = vinsWindow(D, S.gran, S.cmp, S);
  if (!w.G) return { w, D, S };
  const brands = vinsBrandsOf(D, S), now = vinsSumOf(D, w.X, w.span), was = w.cmpOk ? vinsSumOf(D, w.X, w.cmpSpan) : null;
  const all = by => brands.length > 0 && brands.every(b => by[b]);
  return { w, D, S, G: w.G, K: vinsKnown(w.G, brands), mask: vinsMask(D, S), brands, now, was, adOk: all(now.ad), ssOk: all(now.sess), adPOk: !!was && all(was.ad), ssPOk: !!was && all(was.sess),
    adWhy: now.adWhy, ssWhy: now.sessWhy, pace: vinsPace(D, w, now) };
}

/* ==================================================================================================================
 * THE HEADLINE: Sales Dashboard's total for the window (sdDays, both brands added for "Both"), the per-product split under it.
 * sdDays: { SP: {day: [sales, units, orders]}, CPC: {…} } — only the brands on view are read. split: the products' sum.
 * ================================================================================================================== */
function vinsSdSum(sdDays, brands, from, to) {
  let s = 0, u = 0, o = 0, n = 0;
  brands.forEach(b => Object.entries((sdDays || {})[b] || {}).forEach(([day, v]) => { if (day < from || day > to) return; s += +v[0] || 0; u += +v[1] || 0; o += +v[2] || 0; n++; }));
  return { s, u, o, days: n };
}
function vinsHeadline(ctx, sdDays) {
  const { w, brands } = ctx;
  const split = vinsRows(ctx.D, Object.assign({}, ctx, { mask: vinsMask(ctx.D, { brand: ctx.S.brand }) }), () => 'ALL')[0] || { s: 0, u: 0, sP: 0, uP: 0 };
  const want = brands.length * w.nDays, c = w.cmpSpan || {};
  const now = sdDays ? vinsSdSum(sdDays, brands, w.days[0], w.days[1]) : null;
  let was = null;
  if (sdDays && c.avg) {
    // an average: each of its periods' own total, only when every one is complete
    const each = c.keys.map(k => { const [a, b] = vinsSpan(c.kind, k), t = vinsSdSum(sdDays, brands, a, b); return t.days >= brands.length * plrDays(a, b) ? t : null; });
    if (each.every(Boolean)) was = { s: each.reduce((t, x) => t + x.s, 0) / each.length, u: each.reduce((t, x) => t + x.u, 0) / each.length, days: want };
  } else if (sdDays && w.prevDays && (w.cmpOk || w.gran === 'custom' || w.gran === 'range')) {
    // a custom range's comparison may be older than the per-product figures: Sales Dashboard still has its days, so the total is compared
    was = vinsSdSum(sdDays, brands, w.prevDays[0], w.prevDays[1]);
    // Week, Month and Quarter: the comparison needs as many days as the window (the page's own rule); the others: all of its own days
    if (w.gran === 'range') {
      // the same basis as the products: at a daily rate the comparison counts for as many days as the range
      const own = plrDays(w.prevDays[0], w.prevDays[1]), k = w.rate ? w.nDays / own : 1;
      was = was.days >= brands.length * own && (w.rate || own === w.nDays || w.cmpOk) ? { s: was.s * k, u: was.u * k, o: was.o * k, days: want } : null;
    } else if ((w.gran === 'ytd' || w.gran === 'custom') && was.days >= brands.length * plrDays(w.prevDays[0], w.prevDays[1])) was.days = Math.max(was.days, want);
  }
  const full = x => !!x && x.days >= want;
  const sales = full(now) ? now.s : null, units = full(now) ? now.u : null;
  const gap = sales == null ? null : sales - split.s;
  return {
    sales, units, orders: full(now) ? now.o : null, ordersP: full(was) ? was.o : null, salesP: full(was) ? was.s : null, unitsP: full(was) ? was.u : null, split: split.s, splitU: split.u,
    splitP: split.sP, gap, gapPct: sales ? gap / sales : null, ok: sales != null && Math.abs(gap / (sales || 1)) < VINS_CFG.gapOk,
    sd: !!sdDays, missing: sdDays && now && now.days < want ? want - now.days : 0,
  };
}

/* ==================================================================================================================
 * THE ACTION CARDS: one per kind, its top item on the card, the rest behind "+N more". Each with its number and a plain
 * sentence (the same sentence goes to the ✨ Insights box and, on a click, to the AI's facts).
 * kind · sev (crit / high / med / low) · label · head · num · text · items [{ name, text, i? }] · focus { tab, cat, color, size, list }
 * ================================================================================================================== */
const VINS_SEV = { crit: 0, high: 1, med: 2, low: 3 };
const VINS_KIND_ORDER = ['restock', 'cap', 'waste', 'shrink', 'dead', 'grow', 'size'];
const vinsName = it => [it.color, it.sub, it.size].filter(x => x && x !== 'Unknown').join(' ') || it.asin;
function vinsCards(D, S) {
  const ctxB = vinsCtx(D, { brand: S.brand, gran: S.gran, cmp: S.cmp, from: S.from, to: S.to, pick: S.pick, rate: S.rate, X: S.X });   // the brand only: a card never hides itself
  const out = [], bMask = vinsMask(D, { brand: S.brand }), both = S.brand === 'ALL' && D.brands.length > 1;
  const bn = it => (both ? ' (' + VINS_BRAND[it.b] + ')' : '');
  /* --- stock now (the same whatever the window) --- */
  if (D.hasStock) {
    const prods = [];
    D.stock.forEach((s, i) => { if (bMask[i]) prods.push({ it: D.items[i], s }); });
    const rs = prods.filter(x => x.s.l30 != null && x.s.l30 >= VINS_CFG.restockMinL30 && x.s.cover < VINS_CFG.restockCoverDays).sort((a, b) => a.s.cover - b.s.cover);
    if (rs.length) {
      const t = rs[0], left = t.s.q <= 0 ? 'out of stock' : vinsDaysTxt(t.s.cover) + ' left';
      out.push({ kind: 'restock', sev: rs.some(x => x.s.cover < 7) ? 'crit' : 'high', label: 'Restock', head: vinsName(t.it) + bn(t.it),
        num: left + ', sells ' + vinsPerDay(t.s.l30) + '/day',
        text: 'Restock ' + vinsName(t.it) + bn(t.it) + ': ' + left + ', sells ' + vinsPerDay(t.s.l30) + ' a day' + (rs.length > 1 ? ' (' + rs.length + ' products under ' + VINS_CFG.restockCoverDays + ' days of stock)' : ''),
        items: rs.map(x => ({ i: x.it.i, name: vinsName(x.it) + bn(x.it), text: vinsInt(x.s.q) + ' in stock · ' + vinsInt(x.s.l30) + ' sold in 30 days · ' + vinsDaysTxt(x.s.cover) })),
        focus: { tab: 'stock', list: 'restock' } });
    }
    const dd = prods.filter(x => x.s.q >= VINS_CFG.deadMinUnits && x.s.l30 != null && (x.s.l30 === 0 || x.s.cover > VINS_CFG.deadCoverDays)).sort((a, b) => b.s.q - a.s.q);
    if (dd.length) {
      const t = dd[0], why = t.s.l30 === 0 ? 'no sale in 30 days' : vinsDaysTxt(t.s.cover) + ' of stock';
      const units = dd.reduce((a, x) => a + x.s.q, 0);
      out.push({ kind: 'dead', sev: 'med', label: 'Dead stock', head: vinsName(t.it) + bn(t.it), num: vinsInt(t.s.q) + ' units, ' + why,
        text: 'Clear ' + vinsName(t.it) + bn(t.it) + ': ' + vinsInt(t.s.q) + ' units, ' + why + (dd.length > 1 ? ' (' + dd.length + ' products, ' + vinsInt(units) + ' units in all)' : ''),
        items: dd.map(x => ({ i: x.it.i, name: vinsName(x.it) + bn(x.it), text: vinsInt(x.s.q) + ' units · ' + (x.s.l30 === 0 ? 'no sale in 30 days' : vinsDaysTxt(x.s.cover) + ' of stock') })),
        focus: { tab: 'stock', list: 'dead' } });
    }
    // Cap ads: the last 4 complete ad weeks' spend, on a product about to run out
    const Gw = D.grans.week;
    if (Gw) {
      const K = vinsKnown(Gw, vinsBrandsOf(D, S)), wks = [];
      for (let p = Gw.keys.length - 1; p >= 0 && wks.length < 4; p--) if (!Gw.thin[p] && K.ad[p]) wks.push(p);
      if (wks.length === 4) {
        const spend = new Map(), f = Gw.f, inW = new Set(wks);
        for (let r = 0; r < f.n; r++) if (bMask[f.i[r]] && inW.has(f.p[r]) && f.sp[r]) spend.set(f.i[r], (spend.get(f.i[r]) || 0) + f.sp[r]);
        const cp = prods.filter(x => x.s.cover != null && x.s.cover < VINS_CFG.capCoverDays && (spend.get(x.it.i) || 0) >= VINS_CFG.capMinSpend4w)
          .map(x => Object.assign({ sp: spend.get(x.it.i) }, x)).sort((a, b) => b.sp - a.sp);
        if (cp.length) {
          const t = cp[0], left = t.s.q <= 0 ? 'out of stock' : vinsDaysTxt(t.s.cover) + ' of stock left';
          out.push({ kind: 'cap', sev: 'crit', label: 'Cap ads', head: vinsName(t.it) + bn(t.it), num: vinsMoney(t.sp) + ' ad spend in 4 weeks, ' + left,
            text: 'Cap the ads on ' + vinsName(t.it) + bn(t.it) + ' until stock lands: ' + vinsMoney(t.sp) + ' ad spend in the last 4 weeks, ' + left,
            items: cp.map(x => ({ i: x.it.i, name: vinsName(x.it) + bn(x.it), text: vinsMoney(x.sp) + ' in 4 weeks · ' + vinsDaysTxt(x.s.cover) + ' of stock' })),
            focus: { tab: 'products', list: 'cap' } });
        }
      }
    }
  }
  /* --- the window: colours (ad money, growing, shrinking) --- */
  const w = ctxB.w;
  if (ctxB.G) {
    const scale = w.nDays / 30, cs = vinsRows(D, ctxB, it => it.color).filter(r => r.key !== 'Unknown');
    if (ctxB.adOk) {
      const wa = cs.filter(r => vinsOk(r.spshare) && vinsOk(r.share) && r.spshare >= VINS_CFG.wasteRatio * r.share && r.spshare - r.share >= VINS_CFG.wastePts && (r.sp || 0) >= VINS_CFG.wasteMinSpend30 * scale)
        .sort((a, b) => (b.spshare - b.share) - (a.spshare - a.share));
      if (wa.length) {
        const t = wa[0];
        out.push({ kind: 'waste', sev: 'high', label: 'Ad money wasted', head: t.key, num: vinsPct(t.spshare) + ' of ad spend, ' + vinsPct(t.share) + ' of sales',
          text: t.key + ' gets ' + vinsPct(t.spshare) + ' of ad spend but brings ' + vinsPct(t.share) + ' of sales in ' + w.label + ' (' + vinsMoney(t.sp) + ' of ads)',
          items: wa.map(x => ({ name: x.key, text: vinsPct(x.spshare) + ' of ad spend · ' + vinsPct(x.share) + ' of sales · ' + vinsMoney(x.sp) + ' spent · ACoS ' + vinsPct(x.acos) })),
          focus: { tab: 'colours', color: t.key } });
      }
    }
    if (w.cmpOk) {
      const min = VINS_CFG.moveMinSales30 * scale, word = vinsCmpWord(w), at = w.gran === 'range' && w.rate ? ' at ' + w.prevShort + '\'s daily rate' : '';
      const up = cs.filter(r => vinsOk(r.ch) && r.ch >= VINS_CFG.movePct && r.s >= min && r.sP > 0).sort((a, b) => b.d - a.d);
      const dn = cs.filter(r => vinsOk(r.ch) && r.ch <= -VINS_CFG.movePct && r.sP >= min).sort((a, b) => a.d - b.d);
      if (dn.length) {
        const t = dn[0];
        out.push({ kind: 'shrink', sev: 'med', label: 'Shrinking', head: t.key, num: vinsChg(t.ch) + ' ' + word + ' (' + vinsMoney(-t.d) + ' less)',
          text: t.key + ' sales ' + vinsChg(t.ch) + ' ' + word + ': ' + vinsMoney(t.s) + ' in ' + w.label + ' against ' + vinsMoney(t.sP) + at,
          items: dn.map(x => ({ name: x.key, text: vinsChg(x.ch) + ' · ' + vinsMoney(x.s) + ' against ' + vinsMoney(x.sP) })), focus: { tab: 'colours', color: t.key } });
      }
      if (up.length) {
        const t = up[0];
        out.push({ kind: 'grow', sev: 'low', label: 'Growing', head: t.key, num: vinsChg(t.ch) + ' ' + word + ' (' + vinsMoney(t.d) + ' more)',
          text: t.key + ' sales ' + vinsChg(t.ch) + ' ' + word + ': ' + vinsMoney(t.s) + ' in ' + w.label + ' against ' + vinsMoney(t.sP) + at,
          items: up.map(x => ({ name: x.key, text: vinsChg(x.ch) + ' · ' + vinsMoney(x.s) + ' against ' + vinsMoney(x.sP) })), focus: { tab: 'colours', color: t.key } });
      }
    }
  }
  /* --- add a size: a category's best size, missing in one of its strong colours (the catalogue has no such SKU) --- */
  const gap = vinsSizeGaps(D, S);
  if (gap.length) {
    const t = gap[0];
    out.push({ kind: 'size', sev: 'low', label: 'Add a size', head: t.color + ' ' + t.size + bn({ b: t.b }), num: t.size + ' is ' + vinsPct(t.zShare) + ' of ' + t.cat + ' sales, in ' + t.nCol + ' colours',
      text: t.color + ' ' + t.cat + bn({ b: t.b }) + ' has no ' + t.size + ', but ' + t.size + ' is ' + vinsPct(t.zShare) + ' of ' + t.cat + ' sales and sells in ' + t.nCol + ' other colours',
      items: gap.map(x => ({ name: x.color + ' ' + x.cat + ' · ' + x.size + bn({ b: x.b }), text: x.size + ' ' + vinsPct(x.zShare) + ' of the category · ' + x.color + ' ' + vinsPct(x.cShare) + ' of it · sold in ' + x.nCol + ' colours' })),
      focus: { tab: 'sizes', cat: t.cat, color: t.color } });
  }
  out.sort((a, b) => VINS_SEV[a.sev] - VINS_SEV[b.sev] || VINS_KIND_ORDER.indexOf(a.kind) - VINS_KIND_ORDER.indexOf(b.kind));
  return out;
}
/** Size gaps over the last 13 complete weeks: [{ b, cat, color, size, zShare, cShare, nCol, score }], best first. */
function vinsSizeGaps(D, S) {
  const G = D.grans.week;
  if (!G) return [];
  const ps = [];
  for (let p = G.keys.length - 1; p >= 0 && ps.length < VINS_CFG.sizeWeeks; p--) if (!G.thin[p]) ps.push(p);
  const inP = new Uint8Array(G.keys.length);
  ps.forEach(p => { inP[p] = 1; });
  const cell = new Map(), f = G.f, brands = vinsBrandsOf(D, S);
  for (let r = 0; r < f.n; r++) {
    if (!inP[f.p[r]] || !f.s[r]) continue;
    const it = D.items[f.i[r]];
    if (!brands.includes(it.b) || it.cat === 'Unknown' || it.color === 'Unknown' || it.size === 'Unknown') continue;
    const k = [it.b, it.cat, it.color, it.size].join('|');
    cell.set(k, (cell.get(k) || 0) + f.s[r]);
  }
  const cats = new Map();     // b|cat → { t, sizes: Map(size → { s, cols: Set }), cols: Map(color → s) }
  cell.forEach((s, k) => {
    const [b, cat, color, size] = k.split('|'), ck = b + '|' + cat;
    const c = cats.get(ck) || { b, cat, t: 0, sizes: new Map(), cols: new Map() };
    c.t += s;
    const z = c.sizes.get(size) || { s: 0, cols: new Set() };
    z.s += s; z.cols.add(color);
    c.sizes.set(size, z);
    c.cols.set(color, (c.cols.get(color) || 0) + s);
    cats.set(ck, c);
  });
  const out = [];
  cats.forEach(c => {
    if (!c.t) return;
    c.sizes.forEach((z, size) => {
      const zShare = z.s / c.t;
      if (zShare < VINS_CFG.sizeTopShare || z.cols.size < VINS_CFG.sizeMinColours) return;
      c.cols.forEach((cs, color) => {
        const cShare = cs / c.t;
        if (cShare < VINS_CFG.sizeColourShare || z.cols.has(color) || D.has.has([c.b, c.cat, color, size].join('|'))) return;
        out.push({ b: c.b, cat: c.cat, color, size, zShare, cShare, nCol: z.cols.size, score: zShare * cs });
      });
    });
  });
  return out.sort((a, b) => b.score - a.score);
}

/* ==================================================================================================================
 * THE DATA CHECKS (the prototype's): is every sale tied to an ASIN, a colour, a size, a category; ad orders ≤ units; …
 * ================================================================================================================== */
function vinsChecks(D, ctx) {
  const out = [], G = ctx && ctx.G;
  if (!G) return out;
  const f = G.f;
  let s = 0, noA = 0, noC = 0, noS = 0, noK = 0, adRows = 0, adOver = 0;
  ctx.now.by.forEach((c, i) => {
    if (!ctx.mask[i]) return;
    const it = D.items[i], v = c[1];
    s += v; if (it.noAsin) noA += v; if (it.color === 'Unknown') noC += v; if (it.size === 'Unknown') noS += v; if (it.cat === 'Unknown') noK += v;
  });
  for (let r = 0; r < f.n; r++) {
    if (!ctx.mask[f.i[r]]) continue;
    if (f.ao[r] > 0) { adRows++; if (f.ao[r] > f.u[r]) adOver++; }
  }
  const sh = x => vinsPct(x / (s || 1));
  out.push({ ok: noA / (s || 1) < 0.005, t: 'Every SKU sold has an ASIN', d: noA ? sh(noA) + ' of sales are SKUs the catalogue gives no ASIN.' : 'Yes.' });
  out.push({ ok: noC / (s || 1) < 0.01, t: 'Every sale has a colour', d: noC ? sh(noC) + ' of sales have no colour in the catalogue.' : 'Yes.' });
  out.push({ ok: noS / (s || 1) < 0.01, t: 'Every sale has a size', d: noS ? sh(noS) + ' of sales have no size.' : 'Yes.' });
  out.push({ ok: noK / (s || 1) < 0.01, t: 'Every sale has a category', d: noK ? sh(noK) + ' of sales have no category (worked out from the sub-category; a new one goes in VINS_SUBMAP).' : 'Yes.' });
  out.push({ ok: adOver / (adRows || 1) < 0.05, t: 'Ad orders no higher than units', d: vinsInt(adOver) + ' of ' + vinsInt(adRows) + ' product-periods show more ad orders than units (partly expected: an ad is credited with other products bought after the click).' });
  const nAd = ctx.K.ad.reduce((a, x) => a + x, 0);
  out.push({ ok: ctx.adOk, t: 'Ad figures for the window', d: ctx.adOk ? 'Yes: ' + nAd + ' of ' + G.keys.length + ' ' + G.gran + 's have them (Sponsored Products only).' : ctx.adWhy });
  out.push({ ok: D.hasStock, t: 'Stock figures', d: D.hasStock ? vinsInt(D.stock.size) + ' products with stock figures.' : 'Not read: this account cannot read the saved stock, or none is saved yet.' });
  return out;
}

/* ==================================================================================================================
 * THE ✨ INSIGHTS BOX: Sellora's own points (always), and the facts the AI may use (only on a click).
 * ================================================================================================================== */
function vinsPoints(ctx, head, cards) {
  const w = ctx.w, pts = [];
  if (head && head.sales != null) {
    const ch = vinsChange(head.sales, head.salesP);
    pts.push('Sales ' + vinsMoney(head.sales) + ' in ' + w.label + (vinsOk(ch) ? ', ' + vinsChg(ch) + ' ' + vinsCmpWord(w) : '') + '.');
  }
  cards.slice(0, 5).forEach(c => pts.push(c.text + '.'));
  return pts;
}
function vinsFacts(ctx, head, cards, mix) {
  const w = ctx.w, S = ctx.S, t = {};
  if (head) {
    if (head.sales != null) t.sales = vinsMoney(head.sales);
    const ch = vinsChange(head.sales, head.salesP); if (vinsOk(ch)) t.salesChange = vinsChg(ch);
    if (head.units != null) t.units = vinsInt(head.units);
    const cu = vinsChange(head.units, head.unitsP); if (vinsOk(cu)) t.unitsChange = vinsChg(cu);
    if (head.gap != null && !head.ok) t.notSplit = vinsMoney(head.gap);
  }
  if (mix && mix.adSpend != null) { t.adSpend = vinsMoney(mix.adSpend); if (vinsOk(mix.tacos)) t.tacos = vinsPct(mix.tacos); if (vinsOk(mix.acos)) t.acos = vinsPct(mix.acos); }
  const findings = cards.map(c => c.text).concat((mix && mix.lines) || []).slice(0, 14);
  return {
    brand: S.brand === 'ALL' ? 'Ridhi + CPC' : VINS_BRAND[S.brand], period: { ytd: 'year to date', custom: 'custom range', range: 'custom range' }[S.gran] || S.gran,
    window: (w.label + (w.cmpOk ? ' vs ' + w.prevLabel : '')).slice(0, 80),
    compare: !w.cmpOk && !(head && head.salesP != null) ? 'no comparison' : { yoy: 'same period last year', avg6: '6-period average' }[S.cmp] || 'previous period', totals: t, findings,
  };
}
// The numbers in a text — "$9,400", "12.3%", "60x90" → 9400, 12.3, 60, 90 (the backend's saiNums_, the same rule)
const vinsNums = text => (String(text || '').match(/\d[\d,]*(?:\.\d+)?/g) || []).map(s => Number(s.replace(/,/g, ''))).filter(n => isFinite(n));
function vinsNumsOk(text, facts) {
  const allowed = new Set(vinsNums(JSON.stringify(facts)));
  return !!String(text || '').trim() && vinsNums(text).every(n => allowed.has(n));
}
/** What one ✨ click costs, about: the facts' size in tokens at the fast model's price (US $ per million: AI.price.fast). */
function vinsAiCost(facts, price) {
  const p = price && Array.isArray(price.fast) ? price.fast : null;
  if (!p) return null;
  const tin = Math.ceil((1400 + JSON.stringify(facts).length) / 3.5), tout = 450;
  return (tin * (+p[0] || 0) + tout * (+p[1] || 0)) / 1e6;
}
const vinsCostTxt = usd => (usd == null ? 'under a cent' : usd < 0.001 ? 'under $0.001' : 'about $' + (Math.ceil(usd * 1000) / 1000).toFixed(3));

/* ---------- how old the figures are: the page kit's data-line rule (core/page-kit.js pkDataLine, PK_OLD_H) ----------
 * A source is OUT OF DATE when it could not be read (bad), or when it is older than its limit: 24 hours, or its own (stock: 36).
 * A source never read, or not connected (none), is grey, not out of date. The screen shows only an orange dot on Refresh and
 * one short line (vinsStaleLine) when any source is out of date; the full list is under "Last refreshed". */
const VINS_OLD_H = 24;   // the page kit's PK_OLD_H
const vinsDayOf = ms => { const d = new Date(ms); return d.getDate() + ' ' + VINS_MON[d.getMonth()]; };
/** srcs: [{ name, at (ms, ISO or ''), bad, none, oldH, txt, fix }] → the same, each with h (its age in hours), lim, old and none. */
function vinsStale(srcs, now) {
  const t0 = now == null ? Date.now() : now;
  return (srcs || []).filter(Boolean).map(s => {
    const lim = s.oldH > 0 ? s.oldH : VINS_OLD_H;
    const t = typeof s.at === 'number' ? s.at : Date.parse(s.at || '');
    const h = isFinite(t) && t > 0 ? (t0 - t) / 3600000 : null;
    const old = !!s.bad || (!s.none && h != null && h > lim);
    return Object.assign({}, s, { t: h == null ? null : t, h, lim, old, none: !old && (!!s.none || (h == null && !s.txt)) });
  });
}
/** The one short line under Refresh: the worst source first (one that could not be read, else the oldest), "+N more" for the rest;
 *  '' when nothing is out of date. list: vinsStale's answer. */
function vinsStaleLine(list) {
  const old = (list || []).filter(x => x.old).sort((a, b) => (b.bad ? 1 : 0) - (a.bad ? 1 : 0) || (b.h || 0) - (a.h || 0));
  if (!old.length) return '';
  const x = old[0];
  const head = x.bad || x.t == null ? x.name + ' could not be read' : x.name + ' is from ' + vinsDayOf(x.t);
  return head + (x.fix ? ', ' + x.fix : '') + (old.length > 1 ? ' · ' + (old.length - 1) + ' more' : '');
}
