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
 * THE CAMPAIGNS of one product, all exact: a word with 10 or more orders gets its own, the others share one ("More good words"). That is the
 * goal "Best words"; what the other three goals make: ads/builder-goals.js (PR 21).
 * START BID: today's cost a click plus 20%, never more than the target ACoS allows (cost a click × target ÷ its ACoS).
 * BUDGET: what the words cost a day now plus 20%, whole dollars up, at least $5 a campaign. A total typed for all of them is shared out by
 * the same weights.
 * A SAVED DRAFT STAYS AS IT WAS SAVED, for every goal (cbKeep, cbKept): its words and pages are the picked ones, each in the campaign it was saved in,
 * and a campaign that holds what it held then keeps the budget it had then. The rules are looked at again every time, so a picked word that does not
 * pass today is left out with its reason; what passes today and was not there then is offered apart ("New since saved"), never taken in by itself. */
const CBC = {
  ORDERS: STA.EXACT_ORDERS, CLICKS: STA.MIN_CLICKS, OWN: STA.MAIN_ORDERS, STEP: STA.STEP, COVER: STA.RAISE_COVER,
  TGT: ATG.HIGH,      // the target ACoS while Lists & settings has none for the brand: the top of the range every page goes by then
  ROOM: 0.2, MIN_BUD: 5, SIZES: 4,
  STOCK_DAYS: 7,      // stock read longer ago than this says nothing about today
  OWN_TGT: STA.BRAND_TGT,   // your own brand's name is judged against Sellora's limit for brand words, not the product's target
  IDEAS: 10,          // words a new product's phrase campaign starts with
  PHRASE: [2, 4],     // … of this many words: one word alone finds too much; Amazon takes a negative phrase of 4 at most
  PAGES: 20,          // own product pages picked to begin with, half of them the product's own
};
// The reasons a word is not ready, in the order they are looked at: [key, short words, the whole sentence].
const CB_WHY = [
  ['own', 'Own brand', 'It has your brand name in it: that is a goal of its own.'],
  ['win', 'Runs already', 'It has its own exact keyword running in this brand.'],
  ['launch', 'In a launch', 'A draft, another launch, or a change in the review list has it already.'],
  ['product', 'Other product', 'Another product of the brand sells more with it.'],
  ['sister', 'Sister brand', 'It is your other brand\'s.'],
  ['none', 'No order', 'This product has no order from it in these days.'],
  ['orders', `Under ${CBC.ORDERS} orders`, 'Too few orders to be sure.'],
  ['clicks', `Under ${CBC.CLICKS} clicks`, 'Too few clicks to be sure.'],
  ['acos', 'ACoS too high', 'Its ACoS is over the target.'],
  ['season', 'Out of season', 'Its season is over, or has not started yet.'],
  ['long', 'Too long', `A keyword takes ${STA.KW.words} words and ${STA.KW.chars} characters at most.`],
  ['one', 'One word', 'One word alone brings searches for many other things.'],
  ['many', `Over ${CBC.PHRASE[1]} words`, 'So few searches hold all of it that it finds nothing new.'],
  ['inside', 'Covered', 'Another word of this campaign is in it, so the ads show for it too.'],
  ['mine', 'Your own', 'It is one of your own products: that is the goal Own brand.'],
  ['stale', 'Old figures', 'The brand\'s search terms are too old to judge.'],
  ['newer', 'New since saved', 'It passes now. It did not when this draft was saved, so it is not in it.'],
  ['you', 'Not picked', 'It passes, but it is not picked.'],
];
const cbWhyOf = k => CB_WHY.find(w => w[0] === k) || ['', '', ''];
// Reasons a person can overrule in the build: a word with one of the others can not be added by hand.
const CB_SOFT = ['orders', 'clicks', 'acos', 'season', 'product', 'one', 'many'];
// … and the reasons whose words and pages have an Add button in the build: those, and what passes and is only not picked.
const CB_ADD = CB_SOFT.concat('you', 'newer');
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
/** What the drafts, the open launches and the "Add as exact" changes of the review list take already: Map brand|key → the item (a word; a
 *  product page or a new product: lnfKeys). A removed or undone one gives its words back; a test file takes none. mine: the draft on
 *  screen, which does not stand in its own way. */
function cbTaken(items, mine) {
  const m = new Map();
  (items || []).forEach(x => {
    if (!x || (mine && x.id === mine) || ['removed', 'undone'].includes(x.status) || !(x.kind === 'launch' || (x.kind === 'exact' && x.status !== 'done'))) return;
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
 * campaigns), box, run (its own exact keyword is running), tgt, why ('' = ready) }.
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
    x.run = win;
    x.box = w.tags.has('brand') ? 'own' : win ? 'win' : kinds.includes('Phrase') ? 'test' : 'find';
    x.launch = o.taken.has(w.k);
    x.tgt = o.tgt(w.brand, x.pk);
    if (x.acos > x.tgt && atgR(x.acos) <= x.tgt) x.acos = x.tgt;      // shown as its target (to a tenth of a percent): it is on it, not over it
    x.lift = cbLift(x.acos, x.tgt, cbRoof(w.brand, x.tgt));
    x.stale = (o.stale || {})[w.brand] || '';
    x.why = x.stale ? 'stale' : cbWhy(x, x.tgt);
    out.push(x);
  });
  return out.sort(cbByOrders);
}
const cbByOrders = (p, q) => q.o - p.o || q.s - p.s || (p.t < q.t ? -1 : 1);
// A target looser than the brand's own (a product's, from its unit cost; the limit of your brand's words): the brand's own, else 0. No bid is raised over it
// (as atgOverOwn on the other pages): cbLift is the ACoS a bid may rise to, today's where that is over the brand's own already. A target typed in the
// build is the person's own choice: no roof there.
const cbRoof = (b, tgt) => { const own = atgOf(b); return own.set && own.high < tgt ? own.high : 0; };
const cbLift = (acos, tgt, roof) => (roof && acos > 0 ? Math.max(roof, Math.min(acos, tgt)) : tgt);
// Why a word is not ready against a target ACoS ('' when it is). pk: the product it is looked at for (none: its own). own: looked at for the
// goal Own brand, which is made of the words the others leave out.
function cbWhy(w, tgt, pk, own) {
  const t = lnfText(w.t);
  return w.box === 'own' && !own ? 'own' : w.box === 'win' || w.run ? 'win' : w.launch ? 'launch' : pk && pk !== w.pk ? 'product' : w.sister ? 'sister'
    : w.o < CBC.ORDERS ? 'orders' : w.c < CBC.CLICKS ? 'clicks' : !(atgR(w.acos) <= tgt) ? 'acos' : w.season && !w.season.inSeason ? 'season'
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
// The bid a word starts with; null while its target is not known (Infinity: the night's words, ads/night-list.js).
function cbBid(w, tgt) {
  if (tgt === Infinity) return null;
  const up = (w.cpc || 0) * (1 + CBC.STEP), cap = w.acos > 0 ? w.cpc * tgt / w.acos : up;
  return Math.max(STA.MIN_BID, cbCents(Math.min(up, cap)));
}
const cbBud = day => Math.max(CBC.MIN_BUD, Math.ceil(cbCents(day * (1 + CBC.ROOM))));
/** The words of a product: { in: ready ones, out: [{ w, why }] the others that sold 3 or more times for it }. force: words taken in whatever the
 *  softer rules say (Build pressed on it, or added by hand); drop: words taken out by hand; only: the words somebody picked for this build (key → word),
 *  or null: every ready word of the product. Picked ones stay the picked ones: what gets ready later, or in other days, is offered (why 'you'), not taken. */
function cbPick(words, brand, pk, tgt, force, drop, only) {
  const In = [], out = [], seen = new Set();
  words.forEach(w => {
    const f = w.brand === brand && w.fams.get(pk);
    if (!f) return;
    seen.add(w.k);
    const why = w.stale ? 'stale' : cbWhy(w, tgt, pk), can = !why || (force.has(w.k) && CB_SOFT.includes(why));
    if (can && !drop.has(w.k) && (!only || only.has(w.k) || force.has(w.k))) In.push(w);
    else if (f.o >= CBC.ORDERS || force.has(w.k) || drop.has(w.k) || (only && only.has(w.k))) out.push({ w, why: can ? 'you' : why });
  });
  if (only) only.forEach((t, k) => { if (!seen.has(k) && !drop.has(k)) out.push({ w: Object.assign(cbMade(brand, t), { k }), why: 'none' }); });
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
 * The campaigns of the goal "Best words". o: { words: the words in it, prod (its name in the campaigns), asin, tgt, roof (cbRoof), taken: the names in use at
 * Amazon (lower case), bids: { word → bid }, buds: { campaign key → budget }, total: a budget for all of them, or null, kept: a saved draft's campaigns
 * (cbKept), or null }. A word of a saved draft stays where it was saved: alone or with the others, whatever orders it has by now.
 */
function cbCamps(o) {
  const at = o.kept ? o.kept.where : null, solo = w => (at && at.has(w.k) ? at.get(w.k) !== 'rest' : w.o >= CBC.OWN);
  const list = o.words.slice().sort(cbByOrders), own = list.filter(solo), rest = list.filter(w => !solo(w)), name = w => lnfText(w.t).toLowerCase();
  return cbMake(o, own.map(w => ({ key: w.k, type: 'exact', name: name(w), words: [w], own: true }))
    .concat(rest.length ? [{ key: 'rest', type: 'exact', name: rest.length === 1 ? name(rest[0]) : 'More good words', words: rest, own: rest.length === 1 }] : []));
}
/**
 * Campaigns from their plans, for every goal: [{ key, type ('exact' | 'phrase' | 'auto' | 'product'), name (the last part of its name), title (on screen, when it
 * is another), own (one strong word), words, pages, neg: what it blocks [{ t, mt }], bud (its budget while its words cost nothing yet), first: they cost this
 * product nothing yet }].
 * → [{ key, type, own, label, n (its name at Amazon), words: [{ w, t, bid }], pages: [{ w, a, bid }], neg, day (what they cost a day now), bud,
 *      bid (an auto campaign's), lo, hi (its bids) }]. o.start: { type → the bid of a word or page that never had a click }.
 */
function cbMake(o, plans) {
  const used = new Set(o.taken || []), typed = k => (o.bids && o.bids[k] > 0 ? o.bids[k] : 0), first = t => (o.start || {})[t] || STA.MIN_BID;
  const C = plans.map(p => {
    const bid = w => typed(w.k) || (w.cpc > 0 ? cbBid(w, cbLift(w.acos, o.tgt, o.roof)) : first(p.type));
    const words = (p.words || []).map(w => ({ w, t: lnfText(w.t).toLowerCase(), bid: bid(w) })), pages = (p.pages || []).map(w => ({ w, a: w.a, bid: bid(w) }));
    const all = words.concat(pages), bids = p.type === 'auto' ? [typed(p.key) || first('auto')] : all.map(x => x.bid);
    return { key: p.key, type: p.type, own: !!p.own, n: lnfName(o.prod, o.asin, LNF_TYPES[p.type], p.name, used), label: p.title || p.name, words, pages, neg: p.neg || [], base: p.bud || 0,
      day: p.first ? 0 : all.reduce((t, x) => t + (x.w.day || 0), 0), bid: bids[0], lo: Math.min(...bids), hi: Math.max(...bids) };
  });
  const base = C.map(c => (c.day > 0 || !c.base ? cbBud(c.day) : Math.max(CBC.MIN_BUD, c.base))), share = o.total > 0 ? cbShare(o.total, base) : base;
  // a typed budget first; then, with no total typed, the one a saved draft's campaign had; else the rule
  C.forEach((c, i) => { c.bud = o.buds && o.buds[c.key] > 0 ? o.buds[c.key] : (!(o.total > 0) && cbKeptBud(o.kept, c)) || share[i]; });
  return C;
}

/* ---------- a saved draft: what it keeps ---------- */
/** What a draft keeps of the build it is saved from, beside the picked words and pages themselves: { camps: [{ k: a campaign's key, bud, ks: [the keys of its
 *  words and pages] }], seen: [the keys of what passed then and was not picked] }. X: { camps (cbMake), out: [{ w, why }] }. Lists only, so it can be stored. */
function cbKeep(X) {
  return { camps: X.camps.map(c => ({ k: c.key, bud: c.bud, ks: c.words.concat(c.pages).map(x => x.w.k) })), seen: X.out.filter(o => o.why === 'you' || o.why === 'newer').map(o => o.w.k) };
}
/** The same, ready to ask: { camps: Map campaign → { bud, ks: Set }, where: Map word or page → its campaign, seen: Set, or null when it was not kept (a draft
 *  of before 24 Dec 2026: nothing can be called new then), bud: the budget of all its campaigns }; null when d holds no campaign. d: what cbKeep made. */
function cbKept(d) {
  const l = (d && Array.isArray(d.camps) ? d.camps : []).filter(c => c && c.k), camps = new Map(), where = new Map();
  if (!l.length) return null;
  l.forEach(c => { const ks = (Array.isArray(c.ks) ? c.ks : []).map(String); camps.set(String(c.k), { bud: Number(c.bud) > 0 ? Number(c.bud) : 0, ks: new Set(ks) }); ks.forEach(k => where.set(k, String(c.k))); });
  return { camps, where, seen: Array.isArray(d.seen) ? new Set(d.seen.map(String)) : null, bud: staR2([...camps.values()].reduce((t, c) => t + c.bud, 0)) };
}
/** The budget a campaign keeps from its draft: the one it was saved with, as long as it holds the very words and pages it held then; else 0 (the rule's).
 *  K: cbKept, or null; c: a campaign of cbMake before its budget is set. */
function cbKeptBud(K, c) {
  const k = K ? K.camps.get(c.key) : null, now = c.words.concat(c.pages);
  return k && now.length === k.ks.size && now.every(x => k.ks.has(x.w.k)) ? k.bud : 0;
}
/** What is different from the draft as it was saved, for the line over the build: { gone: [{ w, why }] its words and pages that are left out now (not those a
 *  person took out since), fresh: [w] what passes now and did not then }. X: { words, pages, out }, K: cbKept, drop: what was taken out by hand. */
function cbSince(X, K, drop) {
  if (!K) return { gone: [], fresh: [] };
  return { gone: X.out.filter(o => K.where.has(o.w.k) && !drop.has(o.w.k) && o.why !== 'you'), fresh: X.out.filter(o => o.why === 'newer').map(o => o.w) };
}
/** What passes and is not picked (why 'you') is told apart in a saved draft: "New since saved" (why 'newer') when it did not pass, or was not there, when the
 *  draft was saved. out: [{ w, why }], changed in place. */
function cbNewer(out, K, drop) {
  if (K && K.seen) out.forEach(o => { if (o.why === 'you' && !K.seen.has(o.w.k) && !K.where.has(o.w.k) && !drop.has(o.w.k)) o.why = 'newer'; });
  return out;
}
// Days of stock now: what was in stock ÷ units a day, less the days since it was read; null when one of them is not known.
function cbCover(units, perDay, age) {
  if (units == null) return null;
  if (!(units > 0)) return 0;
  return perDay > 0 ? Math.max(0, Math.floor(units / perDay - (age || 0))) : null;
}
/**
 * The three checks before a download: [{ k, t, ok: true | false | null (not known yet), why }].
 * o: { goal, sizes: [{ name, days, units, shop: 'ok' | 'sup' | 'nobuy' | 'off' | 'unk', shopWhy }], stockAge (days; null: never read), reading (the listings
 * are being read), camps, running (Map, or null: Amazon's record is not read), taken (cbTaken), brand, pk, paged: the pages this product's ads
 * are on already (Set), quiet: { min: units a size needs that has sold nothing yet } — a new product has no days of stock to work out }.
 */
function cbChecks(o) {
  const S = o.sizes, n = l => `${l.length} of ${S.length} size${S.length === 1 ? '' : 's'}`, names = l => l.slice(0, 3).map(x => x.name).join(', ') + (l.length > 3 ? '…' : '');
  const still = x => !!o.quiet && x.days == null && x.units >= o.quiet.min;
  const low = S.filter(x => x.days != null && x.days < CBC.COVER), nd = S.filter(x => x.days == null && !still(x)), sold = S.filter(x => x.days != null);
  const old = o.stockAge == null || o.stockAge > CBC.STOCK_DAYS;
  const none = o.reading ? [null, 'Reading the listings…'] : [false, 'Pick at least one size.'];   // (a product without ads is not known before they are read)
  const stock = !S.length ? none : old ? [null, o.stockAge == null ? 'The stock could not be read.' : `The stock was read ${o.stockAge} days ago: open Listing Health to read it again.`]
    : low.length ? [false, `${n(low)} under ${CBC.COVER} days of stock: ${names(low)}.`] : nd.length ? [null, o.quiet && nd.every(x => x.units != null) ? `Nothing sold yet and under ${o.quiet.min} units: ${names(nd)}.` : `Days of stock not known for ${names(nd)}.`]
      : [true, sold.length ? `At least ${CBC.COVER} days of stock: the shortest has ${Math.min(...sold.map(x => x.days))}.` : `Nothing sold yet, and at least ${o.quiet.min} units of each size.`];
  const bad = S.filter(x => ['sup', 'nobuy', 'off'].includes(x.shop)), nk = S.filter(x => x.shop === 'unk' || !x.shop);
  const listing = !S.length ? none : bad.length ? [false, `${n(bad)} not for sale: ${names(bad)}.${bad[0].shopWhy ? ' ' + bad[0].shopWhy : ''}`]
    : nk.length ? [null, o.reading ? 'Reading the listings…' : `The listing status is not known for ${names(nk)}.`] : [true, 'Every size is for sale and in search.'];
  // a word: no exact keyword of it in the brand, nor twice here; a page: not twice for the same product
  const seen = new Set(), twice = [], runs = [], taken = [], look = (k, t, run) => {
    if (seen.has(k)) twice.push(t);
    seen.add(k);
    if (run) runs.push(t);
    if (o.taken.has(o.brand + '|' + k)) taken.push(t);
  };
  o.camps.forEach(c => { c.words.forEach(x => { const k = staWordKey(x.t); look(k, x.t, !!o.running && o.running.has(k)); }); (c.pages || []).forEach(x => look(lnfPageKey(o.pk, x.a), x.a, !!o.paged && o.paged.has(x.a))); });
  const pages = o.goal === 'rivals', dbl = [...new Set(twice.concat(runs, taken))], first = o.goal === 'new' && o.taken.has(o.brand + '|' + lnfNewKey(o.pk));
  const words = first ? [false, 'A draft or another launch already makes this product\'s first campaigns.'] : !seen.size ? [false, pages ? 'There is no page in it yet.' : 'There is no word in it yet.']
    : dbl.length ? [false, `${pages ? 'Your ads are there already, or another launch has it' : o.goal === 'own' ? 'Runs already, or is in another launch' : 'Already an exact keyword, or in another launch'}: ${dbl.slice(0, 3).join(', ')}${dbl.length > 3 ? '…' : ''}.`]
      : !o.running ? [null, 'Amazon\'s list of keywords could not be read.'] : [true, pages ? 'This product has no other ad on these pages.' : 'No word has another exact keyword running in this brand.'];
  return [['stock', 'In stock', stock], ['listing', 'Listing active', listing], ['words', pages ? 'No double pages' : 'No double words', words]].map(([k, t, [ok, why]]) => ({ k, t, ok, why }));
}
