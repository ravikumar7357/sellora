/* ================= ADS · CAMPAIGN BUILDER, THE MATHS: which words are ready, their bids, campaigns and budgets (PR 20, 23 Dec 2026) =================
 * No screen: ads/builder.js draws it. Everything here is worked out from what it is given (nothing is read), so it is checked by
 * itself (tests/ads-builder-test.js).
 *
 * A WORD is one search term of one brand, all its campaigns together: "table cloths" and "tablecloth" are one word (staKey, as Search
 * Term Analysis compares them), written the way that brought the most orders. ASINs are not words.
 * FIVE BOXES, a word in one of Find, Test, Win or Own brand:
 *   own    your brand name is in it
 *   win    its own exact keyword is running (keyword, ad group and campaign enabled in Amazon's record)
 *   test   a phrase keyword found it
 *   find   an auto, broad or product ad found it
 *   ready  (also inside Find or Test) passes every rule below
 * THE RULES (page 7 of the plan; the numbers are Search Term Analysis's own, STA): 3 orders and 10 clicks, ACoS at or under the target,
 * in season, no exact keyword running in the brand, not in another launch, short enough for a keyword, no name of the sister brand.
 * THE CAMPAIGNS of one product, all exact: a word with 10 or more orders gets its own, the others share one ("More good words").
 * START BID: today's cost a click plus 20%, never more than the target ACoS allows (cost a click × target ÷ its ACoS).
 * BUDGET: what the words cost a day now plus 20%, whole dollars up, at least $5 a campaign. A total typed for all of them is shared out by
 * the same weights. */
const CBC = {
  ORDERS: STA.EXACT_ORDERS, CLICKS: STA.MIN_CLICKS, OWN: STA.MAIN_ORDERS, STEP: STA.STEP, COVER: STA.RAISE_COVER,
  TGT: 35,            // the target ACoS while Lists & settings has none for the brand
  ROOM: 0.2, MIN_BUD: 5, SIZES: 4,
  STOCK_DAYS: 7,      // stock read longer ago than this says nothing about today
};
// The reasons a word is not ready, in the order they are looked at: [key, short words, the whole sentence].
const CB_WHY = [
  ['own', 'Own brand', 'It has your brand name in it: that is a goal of its own.'],
  ['win', 'Runs already', 'It has its own exact keyword running in this brand.'],
  ['launch', 'In a launch', 'Another launch, or a change in the review list, gives it an exact keyword.'],
  ['product', 'Other product', 'Another product of the brand sells more with it.'],
  ['sister', 'Sister brand', 'It has the other brand\'s name in it.'],
  ['orders', `Under ${CBC.ORDERS} orders`, 'Too few orders to be sure.'],
  ['clicks', `Under ${CBC.CLICKS} clicks`, 'Too few clicks to be sure.'],
  ['acos', 'ACoS too high', 'Its ACoS is over the target.'],
  ['season', 'Out of season', 'Its season is over, or has not started yet.'],
  ['long', 'Too long', `A keyword takes ${STA.KW.words} words and ${STA.KW.chars} characters at most.`],
  ['stale', 'Old figures', 'The brand\'s search terms are too old to judge.'],
  ['you', 'Not picked', 'It passes, but it is not picked.'],
];
const cbWhyOf = k => CB_WHY.find(w => w[0] === k) || ['', '', ''];
// Reasons a person can overrule in the build: a word with one of the others can not be added by hand.
const CB_SOFT = ['orders', 'clicks', 'acos', 'season', 'product'];
const cbCents = v => Math.floor(v * 100 + 1e-6) / 100;
const cbOn = s => /^ENABLED$/i.test(String(s || ''));

/** The words with an exact keyword running in a brand: Map word → { cn, bid }; null when Amazon's record is not read. E: staEnt(brand). */
function cbRunning(E) {
  if (!E) return null;
  if (E.running) return E.running;
  const m = E.running = new Map();
  E.kw.forEach((k, key) => {
    if (!cbOn(k.st) || !key.endsWith('|exact')) return;
    const c = E.cp[k.cid], g = E.ag[k.ag];
    if (!c || !cbOn(c[1]) || !g || !cbOn(g[3])) return;
    const w = staWordKey(key.slice(key.indexOf('|') + 1, -6));
    if (!m.has(w)) m.set(w, { cn: c[0] || '', bid: k.bid });
  });
  return m;
}
/** The words the open launches and "Add as exact" changes of the review list take already: Map brand|word → the item. A removed or undone
 *  one gives its words back; a test file takes none. */
function cbTaken(items) {
  const m = new Map();
  (items || []).forEach(x => {
    if (!x || ['removed', 'undone'].includes(x.status) || !(x.kind === 'launch' || (x.kind === 'exact' && x.status !== 'done'))) return;
    staRlWords(x).forEach(k => { if (!m.has(k)) m.set(k, x); });
  });
  return m;
}
const CB_KIND = [['Auto', /PREDEFINED/i], ['Broad', /^BROAD$/i], ['Phrase', /^PHRASE$/i], ['Exact', /^EXACT$/i]];
const cbKind = mt => (CB_KIND.find(k => k[1].test(mt || '')) || ['Product'])[0];
const cbSum = (a, r) => { a.o += r.o || 0; a.c += r.c || 0; a.sp += r.sp || 0; a.s += r.s || 0; return a; };
const cbZero = () => ({ o: 0, c: 0, sp: 0, s: 0 });
const cbTop = m => [...m].sort((p, q) => q[1].o - p[1].o || q[1].s - p[1].s || q[1].c - p[1].c || (p[0] < q[0] ? -1 : 1));
/**
 * Every word with an order. o: { rows: the search-term rows of Search Term Analysis's model (one per term and ad group), running: brand →
 * cbRunning, taken: cbTaken, days: brand → the days of the window, tgt: (brand, product) → target ACoS, stale: brand → '' or why its terms
 * are too old to judge }.
 * A word: { k (brand|key), brand, t, o, c, sp, s, acos, cpc, day (cost a day), pk (the product that sells most with it), asin, fams (every
 * product: Map pk → { o, c, sp, s, asins }), kinds (what found it, most orders first), offx (it has an exact keyword, not running), cps (its
 * campaigns), box, tgt, why ('' = ready) }.
 */
function cbWords(o) {
  const W = new Map(), sold = new Set(), use = r => !r.asin && !r.bad && !!(r.tk || r.tl);
  (o.rows || []).forEach(r => { if (r.o > 0 && use(r)) sold.add(r.brand + '|' + (r.tk || r.tl)); });   // (most terms never sold: left out first)
  (o.rows || []).forEach(r => {
    const key = r.tk || r.tl, k = r.brand + '|' + key;
    if (!sold.has(k) || !use(r)) return;
    let w = W.get(k);
    if (!w) W.set(k, w = Object.assign(cbZero(), { k, key, brand: r.brand, vars: new Map(), kind: new Map(), fams: new Map(), cps: new Map(), tags: new Set(), season: null }));
    cbSum(w, r);
    [[w.vars, r.term], [w.kind, cbKind(r.mt)], [w.cps, r.cid], [w.fams, r.ai.pk]].forEach(([m, x]) => cbSum(m.get(x) || m.set(x, cbZero()).get(x), r));
    const f = w.fams.get(r.ai.pk);
    (r.asins || r.ai.asins || []).forEach(a => cbSum((f.asins = f.asins || new Map()).get(a) || f.asins.set(a, cbZero()).get(a), r));
    if (r.season) w.season = r.season;
    (r.tags || []).forEach(t => w.tags.add(t[0]));
  });
  const out = [];
  W.forEach(w => {
    const run = o.running[w.brand], fam = cbTop(w.fams)[0], kinds = cbTop(w.kind).map(x => x[0]), exact = kinds.includes('Exact');
    const x = { k: w.k, key: w.key, brand: w.brand, t: cbTop(w.vars)[0][0], o: w.o, c: w.c, sp: w.sp, s: w.s, acos: w.s > 0 ? w.sp / w.s * 100 : null, cpc: w.c > 0 ? w.sp / w.c : null,
      day: w.sp / Math.max(1, o.days[w.brand] || 30), pk: fam[0], asin: fam[1].asins ? cbTop(fam[1].asins)[0][0] : '', fams: w.fams, kinds, cps: w.cps.size, season: w.season,
      sister: w.tags.has('sister') };
    // running: Amazon's record says so; without the record, an exact keyword that had clicks counts as running
    const win = run ? run.has(w.key) : exact;
    x.offx = exact && !win;
    x.box = w.tags.has('brand') ? 'own' : win ? 'win' : kinds.includes('Phrase') ? 'test' : 'find';
    x.launch = o.taken.has(w.k);
    x.tgt = o.tgt(w.brand, x.pk);
    x.stale = (o.stale || {})[w.brand] || '';
    x.why = x.stale ? 'stale' : cbWhy(x, x.tgt);
    out.push(x);
  });
  return out.sort(cbByOrders);
}
const cbByOrders = (p, q) => q.o - p.o || q.s - p.s || (p.t < q.t ? -1 : 1);
// Why a word is not ready against a target ACoS ('' when it is). pk: the product it is looked at for (none: its own).
function cbWhy(w, tgt, pk) {
  const t = lnfText(w.t);
  return w.box === 'own' ? 'own' : w.box === 'win' ? 'win' : w.launch ? 'launch' : pk && pk !== w.pk ? 'product' : w.sister ? 'sister'
    : w.o < CBC.ORDERS ? 'orders' : w.c < CBC.CLICKS ? 'clicks' : !(w.acos <= tgt) ? 'acos' : w.season && !w.season.inSeason ? 'season'
      : !t || t.split(' ').length > STA.KW.words || t.length > STA.KW.chars ? 'long' : '';
}
// The five boxes: { ready, find, test, win, own } → { n, s (sales) }.
function cbBoxes(words) {
  const B = {};
  ['ready', 'find', 'test', 'win', 'own'].forEach(k => { B[k] = { n: 0, s: 0 }; });
  words.forEach(w => { [w.box].concat(w.why ? [] : ['ready']).forEach(k => { B[k].n++; B[k].s += w.s; }); });
  return B;
}
/** The products with a word: [{ key (brand|pk), brand, pk, n (words ready), s (their sales), o, sold (words with 3+ orders for it) }], most
 *  ready sales first. */
function cbProducts(words) {
  const P = new Map(), of = (b, pk) => { const k = b + '|' + pk; return P.get(k) || P.set(k, { key: k, brand: b, pk, n: 0, s: 0, o: 0, sold: 0 }).get(k); };
  words.forEach(w => {
    w.fams.forEach((f, pk) => { if (f.o >= CBC.ORDERS) of(w.brand, pk).sold++; });
    const p = of(w.brand, w.pk);
    if (!w.why) { p.n++; p.s += w.s; p.o += w.o; }
  });
  return [...P.values()].sort((a, b) => b.s - a.s || b.sold - a.sold || (a.key < b.key ? -1 : 1));
}

/* ---------- a build: one product's campaigns ---------- */
// The bid a word starts with.
function cbBid(w, tgt) {
  const up = (w.cpc || 0) * (1 + CBC.STEP), cap = w.acos > 0 ? w.cpc * tgt / w.acos : up;
  return Math.max(STA.MIN_BID, cbCents(Math.min(up, cap)));
}
const cbBud = day => Math.max(CBC.MIN_BUD, Math.ceil(cbCents(day * (1 + CBC.ROOM))));
/** The words of a product: { in: ready ones, out: [{ w, why }] the others that sold 3 or more times for it }. force: words taken in whatever the
 *  softer rules say (Build pressed on it, or added by hand); drop: words taken out by hand. */
function cbPick(words, brand, pk, tgt, force, drop) {
  const In = [], out = [];
  words.forEach(w => {
    const f = w.brand === brand && w.fams.get(pk);
    if (!f) return;
    const why = w.stale ? 'stale' : cbWhy(w, tgt, pk), can = !why || (force.has(w.k) && CB_SOFT.includes(why));
    if (can && !drop.has(w.k)) In.push(w);
    else if (f.o >= CBC.ORDERS || force.has(w.k) || drop.has(w.k)) out.push({ w, why: can ? 'you' : why });
  });
  return { in: In, out };
}
/** A total a day shared over campaigns by their weights: whole cents, none under the lowest ($5) while the total allows it. */
function cbShare(total, base) {
  const n = base.length, sum = base.reduce((t, v) => t + v, 0);
  if (!n) return [];
  if (total <= n * CBC.MIN_BUD) return base.map(() => CBC.MIN_BUD);
  const free = total - n * CBC.MIN_BUD, room = base.map(v => Math.max(0, v - CBC.MIN_BUD)), all = room.reduce((t, v) => t + v, 0);
  const out = base.map((v, i) => CBC.MIN_BUD + cbCents(free * (all > 0 ? room[i] / all : v / sum)));
  const top = out.indexOf(Math.max(...out));
  out[top] = staR2(out[top] + total - out.reduce((t, v) => t + v, 0));
  return out;
}
/**
 * The campaigns. o: { words: the words in it, prod (its name in the campaigns), asin, tgt, taken: the names in use at Amazon (lower case),
 * bids: { word → bid }, buds: { campaign key → budget }, total: a budget for all of them, or null }.
 * → [{ key, own (one strong word), n, words: [{ w, t, bid }], day (what they cost a day now), bud, lo, hi (its bids) }].
 */
function cbCamps(o) {
  const list = o.words.slice().sort(cbByOrders), own = list.filter(w => w.o >= CBC.OWN), rest = list.filter(w => w.o < CBC.OWN), used = new Set(o.taken || []);
  const make = (key, ws, name) => {
    const words = ws.map(w => ({ w, t: lnfText(w.t).toLowerCase(), bid: o.bids && o.bids[w.k] > 0 ? o.bids[w.k] : cbBid(w, o.tgt) })), bids = words.map(x => x.bid);
    return { key, own: ws.length === 1, n: lnfName(o.prod, o.asin, 'Exact', name, used), label: name, words, day: ws.reduce((t, w) => t + w.day, 0), lo: Math.min(...bids), hi: Math.max(...bids) };
  };
  const C = own.map(w => make(w.k, [w], lnfText(w.t).toLowerCase()));
  if (rest.length) C.push(make('rest', rest, rest.length === 1 ? lnfText(rest[0].t).toLowerCase() : 'More good words'));
  const base = C.map(c => cbBud(c.day)), share = o.total > 0 ? cbShare(o.total, base) : base;
  C.forEach((c, i) => { c.bud = o.buds && o.buds[c.key] > 0 ? o.buds[c.key] : share[i]; });
  return C;
}
// Days of stock now: what was in stock ÷ units a day, less the days since it was read; null when one of them is not known.
function cbCover(units, perDay, age) {
  if (units == null) return null;
  if (!(units > 0)) return 0;
  return perDay > 0 ? Math.max(0, Math.floor(units / perDay - (age || 0))) : null;
}
/**
 * The three checks before a download: [{ k, t, ok: true | false | null (not known yet), why }].
 * o: { sizes: [{ name, days, shop: 'ok' | 'sup' | 'nobuy' | 'off' | 'unk', shopWhy }], stockAge (days; null: never read), reading (the listings are being read),
 * camps, running (Map, or null: Amazon's record is not read), taken (cbTaken), brand }.
 */
function cbChecks(o) {
  const S = o.sizes, n = l => `${l.length} of ${S.length} size${S.length === 1 ? '' : 's'}`, names = l => l.slice(0, 3).map(x => x.name).join(', ') + (l.length > 3 ? '…' : '');
  const low = S.filter(x => x.days != null && x.days < CBC.COVER), nd = S.filter(x => x.days == null);
  const old = o.stockAge == null || o.stockAge > CBC.STOCK_DAYS;
  const stock = !S.length ? [false, 'Pick at least one size.'] : old ? [null, o.stockAge == null ? 'The stock could not be read.' : `The stock was read ${o.stockAge} days ago: open Listing Health to read it again.`]
    : low.length ? [false, `${n(low)} under ${CBC.COVER} days of stock: ${names(low)}.`] : nd.length ? [null, `Days of stock not known for ${names(nd)}.`]
      : [true, `At least ${CBC.COVER} days of stock: the shortest has ${Math.min(...S.map(x => x.days))}.`];
  const bad = S.filter(x => ['sup', 'nobuy', 'off'].includes(x.shop)), nk = S.filter(x => x.shop === 'unk' || !x.shop);
  const listing = !S.length ? [false, 'Pick at least one size.'] : bad.length ? [false, `${n(bad)} not for sale: ${names(bad)}.${bad[0].shopWhy ? ' ' + bad[0].shopWhy : ''}`]
    : nk.length ? [null, o.reading ? 'Reading the listings…' : `The listing status is not known for ${names(nk)}.`] : [true, 'Every size is for sale and in search.'];
  const seen = new Set(), twice = [], runs = [], taken = [];
  o.camps.forEach(c => c.words.forEach(x => {
    const k = staWordKey(x.t);
    if (seen.has(k)) twice.push(x.t);
    seen.add(k);
    if (o.running && o.running.has(k)) runs.push(x.t);
    if (o.taken.has(o.brand + '|' + k)) taken.push(x.t);
  }));
  const dbl = [...new Set(twice.concat(runs, taken))];
  const words = !seen.size ? [false, 'There is no word in it yet.'] : dbl.length ? [false, `Already an exact keyword, or in another launch: ${dbl.slice(0, 3).join(', ')}${dbl.length > 3 ? '…' : ''}.`]
    : !o.running ? [null, 'Amazon\'s list of keywords could not be read.'] : [true, 'No word has another exact keyword running in this brand.'];
  return [['stock', 'In stock', stock], ['listing', 'Listing active', listing], ['words', 'No double words', words]].map(([k, t, [ok, why]]) => ({ k, t, ok, why }));
}
