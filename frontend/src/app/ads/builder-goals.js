/* ================= ADS · CAMPAIGN BUILDER, THE OTHER GOALS: New product, Own brand, Rivals (PR 21, 23 Dec 2026) =================
 * No screen: ads/builder.js draws it. Everything is worked out from what it is given, so it is checked by itself (tests/ads-builder-goals-test.js).
 * The goal "Best words", the bids, the budgets and the three checks: ads/builder-calc.js.
 *
 * NEW PRODUCT (no ads running): one auto campaign and one phrase campaign, to find words that sell.
 *   its words   what sells already in the brand's products of the same kind (3 orders, 10 clicks, ACoS at or under the target, in season), and what
 *               the product is called in its title. Two to four words each: one word alone finds too much, and a phrase keyword already covers
 *               every longer search it is in, so a word that holds another one is left out.
 *   blocked     each of these words is blocked in the auto campaign from day 1 (page 8 of the plan: there are no sales to lose), so every search
 *               has one place and the auto campaign looks for others. A word of two to four words as a negative phrase; one word alone, or
 *               more than four, as a negative exact: "napkins" as a negative phrase would leave a napkin's auto campaign nothing to find.
 * OWN BRAND: one exact campaign with the searches that hold your brand's name (and the name itself), and one on your own product pages: the best
 *   selling sizes of the product first, then the brand's other best sellers. Judged against Sellora's limit for brand words (CBC.OWN_TGT).
 * RIVALS: one campaign on the pages of the products you name (ASINs or Amazon links), and of those your ads were shown on and sold from.
 *
 * A PAGE is a product page: the search term "b0…" of Amazon's report, or an ASIN typed. { k: 'a:' + ASIN, a, who: 'own' | 'sister' | 'comp' | '' (typed),
 *   o, c, sp, s, acos, cpc, day }.
 * START BIDS: a word or page with clicks as in builder-calc.js; one without starts from what such ads cost the brand now on products of the same kind
 *   (cbStart0), else from Inventory Guard's bid for a new campaign. BUDGET: the same rule; a campaign whose words cost nothing yet, and both of a new
 *   product (what its words cost is other products' money), get Inventory Guard's budget for a new campaign.
 * Main functions: cbIdeas, cbOwnWords, cbPages, cbPageMap, cbPickPages, cbPlans, cbBlocks, cbStart0, cbAsins. */

const cbTokens = t => { const n = staNorm(t); return n ? n.split(' ') : []; };
// A phrase as Amazon compares it: singular words in their order, a space at both ends.
const cbPhrase = t => ' ' + cbTokens(t).map(staSing).join(' ') + ' ';
// A word nobody searched for yet: typed by hand, or the name of the brand or of the product.
const cbMade = (brand, t, run) => { const key = staWordKey(t); return Object.assign(cbZero(), { k: brand + '|' + key, key, brand, t: lnfText(t).toLowerCase(), acos: null, cpc: null, day: 0, kinds: [], box: '', made: true, run: !!run }); };
// How a phrase word is blocked in the auto campaign beside it.
const cbBlocks = words => words.map(w => { const t = lnfText(w.t).toLowerCase(), n = t.split(' ').length; return { t, mt: n >= CBC.PHRASE[0] && n <= STA.NEG.negativePhrase.words ? 'negativePhrase' : 'negativeExact' }; });

/** The words of a new product's phrase campaign: { in, out: [{ w, why }] }.
 *  o: { words (cbWords), brand, like(pk): a product of the same kind, types: what the product is called, tgt, running, taken, typed: [text], force, drop }. */
function cbIdeas(o) {
  const In = [], out = [], seen = new Set(), stop = (w, why) => out.push({ w, why }), have = t => !!o.running && o.running.has(staWordKey(t));
  const add = (w, why0) => {
    if (seen.has(w.k)) return;
    seen.add(w.k);
    const n = cbTokens(w.t).length, me = cbPhrase(w.t), forced = o.force.has(w.k);
    let why = why0 || (n < CBC.PHRASE[0] ? 'one' : n > CBC.PHRASE[1] ? 'many' : '');
    if (forced && CB_SOFT.includes(why)) why = '';
    if (!why && In.some(x => me.includes(cbPhrase(x.t)))) why = 'inside';
    if (!why && o.drop.has(w.k)) why = 'you';
    if (!why && !forced && In.length >= CBC.IDEAS) why = 'you';
    if (why) stop(w, why); else In.push(w);
  };
  const fresh = t => { const w = cbMade(o.brand, t, have(t)), x = o.words.find(y => y.k === w.k); return x || w; };
  // typed ones first: they are in whatever the softer rules say
  (o.typed || []).forEach(t => { const w = fresh(t); add(w, w.run ? 'win' : o.taken.has(w.k) ? 'launch' : ''); });
  o.words.forEach(w => { if (w.brand === o.brand && w.box !== 'own' && o.like(w.pk) && (w.o >= CBC.ORDERS || o.force.has(w.k))) add(w, w.stale ? 'stale' : cbWhy(w, o.tgt)); });
  (o.types || []).forEach(t => { const w = fresh(t); add(w, w.run ? 'win' : o.taken.has(w.k) ? 'launch' : ''); });
  // only what is worth a look: a name of the product that is one word, or covered, says nothing
  return { in: In, out: out.filter(x => !(x.w.made && ['one', 'inside'].includes(x.why) && !(o.typed || []).some(t => staWordKey(t) === x.w.key))) };
}
/** Own brand's words for a product: { in, out }. The brand's names themselves (o.names) are in whatever they sold. o: { words, brand, pk, names, tgt, running, taken, typed, force, drop }. */
function cbOwnWords(o) {
  const In = [], out = [], seen = new Set(), name = new Set((o.names || []).map(staWordKey));
  const put = (w, why0) => {
    if (seen.has(w.k)) return;
    seen.add(w.k);
    const over = o.force.has(w.k) || (name.has(w.key) && why0 !== 'product'), why = over && CB_SOFT.includes(why0) ? '' : why0;
    if (!why && !o.drop.has(w.k)) In.push(w); else out.push({ w, why: why || 'you' });
  };
  const fresh = t => { const w = cbMade(o.brand, t, !!o.running && o.running.has(staWordKey(t))); return o.words.find(y => y.k === w.k) || w; };
  (o.typed || []).forEach(t => { const w = fresh(t); put(w, w.run ? 'win' : o.taken.has(w.k) ? 'launch' : ''); });
  o.words.forEach(w => { if (w.brand === o.brand && w.box === 'own' && (w.fams.get(o.pk) || (name.has(w.key) && w.pk !== o.pk))) put(w, w.stale ? 'stale' : cbWhy(w, o.tgt, o.pk, true)); });
  (o.names || []).forEach(t => { const w = fresh(t); put(w, w.run ? 'win' : o.taken.has(w.k) ? 'launch' : ''); });
  return { in: In, out };
}

/** The product pages the ads were shown on: Map brand|product → Map ASIN → page. rows: the search-term rows of the model; days: brand → days of the window. */
function cbPages(rows, days) {
  const P = new Map();
  (rows || []).forEach(r => {
    if (!r.asin || r.bad) return;
    const k = r.brand + '|' + r.ai.pk, a = String(r.term || '').trim().toUpperCase(), m = P.get(k) || P.set(k, new Map()).get(k);
    const p = m.get(a) || m.set(a, Object.assign(cbZero(), { k: 'a:' + a, a, who: ((r.tags || []).find(t => ['own', 'sister', 'comp'].includes(t[0])) || ['comp'])[0] })).get(a);
    cbSum(p, r);
  });
  P.forEach((m, k) => m.forEach(p => { p.acos = p.s > 0 ? p.sp / p.s * 100 : null; p.cpc = p.c > 0 ? p.sp / p.c : null; p.day = p.sp / Math.max(1, days[k.slice(0, k.indexOf('|'))] || 30); }));
  return P;
}
const cbPageOf = a => Object.assign(cbZero(), { k: 'a:' + a, a, who: '', acos: null, cpc: null, day: 0 });
/** Where the brand's running product ads are: Map product → Set of ASINs. E: staEnt(brand); pkOf(ad group) → the product it advertises. */
function cbPageMap(E, pkOf) {
  const m = new Map();
  if (!E) return m;
  E.tg.forEach((t, key) => {
    const hit = /\|asin(?:-expanded)?="?([a-z0-9]{10})"?$/i.exec(key), c = E.cp[t.cid], g = E.ag[t.ag];
    if (!hit || !cbOn(t.st) || !c || !cbOn(c[1]) || !g || !cbOn(g[3])) return;
    const pk = pkOf(t.ag);
    (m.get(pk) || m.set(pk, new Set()).get(pk)).add(hit[1].toUpperCase());
  });
  return m;
}
/** The pages of a build: { in, out: [{ w: page, why }] }.
 *  o: { goal, brand, pk, seen: Map ASIN → page (cbPages), typed: [ASIN], mine: [own ASINs, the ones to start with first], isOwn(a), isSister(a), paged: Set, taken,
 *  tgt, force, drop }. Rivals: the typed ones, and the pages that sold by the rules of a word. Own brand: the first CBC.PAGES of mine. */
function cbPickPages(o) {
  const In = [], out = [], done = new Set(), rivals = o.goal === 'rivals';
  const put = (p, why0) => {
    if (done.has(p.a)) return;
    done.add(p.a);
    let why = o.paged && o.paged.has(p.a) ? 'win' : o.taken.has(o.brand + '|' + lnfPageKey(o.pk, p.a)) ? 'launch' : why0;
    if (why && o.force.has(p.k) && CB_SOFT.concat('you').includes(why)) why = '';
    if (!why && o.drop.has(p.k)) why = 'you';
    if (why) out.push({ w: p, why }); else In.push(p);
  };
  const of = a => o.seen.get(a) || cbPageOf(a), rule = p => (p.o < CBC.ORDERS ? 'orders' : p.c < CBC.CLICKS ? 'clicks' : !(atgR(p.acos) <= o.tgt) ? 'acos' : '');
  if (!rivals) { (o.mine || []).forEach((a, i) => put(of(a), i < CBC.PAGES ? '' : 'you')); return { in: In, out }; }
  (o.typed || []).forEach(a => put(of(a), o.isOwn(a) ? 'mine' : o.isSister(a) ? 'sister' : ''));
  [...o.seen.values()].filter(p => p.o > 0 && !o.isOwn(p.a)).sort((x, y) => y.o - x.o || y.s - x.s || (x.a < y.a ? -1 : 1)).forEach(p => put(p, o.isSister(p.a) ? 'sister' : rule(p)));
  return { in: In, out };
}
// The ASINs in what a person typed or pasted: plain ones, and Amazon links.
const cbAsins = s => [...new Set((String(s || '').toUpperCase().match(/\bB0[A-Z0-9]{8}\b/g) || []))];

/** The campaigns a goal makes, as cbMake wants them. X: { goal, words, pages }; bud: the budget of a new campaign with nothing to go by. */
function cbPlans(goal, words, pages, bud) {
  if (goal === 'new') return [{ key: 'auto', type: 'auto', name: 'find words', title: 'Auto campaign', neg: cbBlocks(words), bud }].concat(words.length ? [{ key: 'phrase', type: 'phrase', name: 'find words', title: 'Phrase campaign', words, bud, first: true }] : []);
  const W = words.length ? [{ key: 'brand', type: 'exact', name: 'own brand', title: 'Your brand words', words, bud }] : [];
  return W.concat(pages.length ? [{ key: 'pages', type: 'product', name: goal === 'rivals' ? 'rivals' : 'own pages', title: goal === 'rivals' ? 'Rivals\' pages' : 'Your product pages', pages, bud }] : []);
}
/** What a click costs such ads now, as the bid a word or page without clicks starts with: { auto, phrase, exact, product }. tgs: the keywords and targets of the
 *  model; like(pk): a product of the same kind; none of them: the whole brand; no clicks at all: bid (the setting of the brand). */
function cbStart0(tgs, brand, like, tgt, bid, roof) {
  const out = {}, T = tgs.filter(g => g.brand === brand && !g.bad && g.c > 0);
  [['auto', 'Auto'], ['phrase', 'Phrase'], ['exact', 'Exact'], ['product', 'Product']].forEach(([k, kind]) => {
    const l = T.filter(g => cbKind(g.mt) === kind), near = l.filter(g => g.ai && like(g.ai.pk)), sum = (near.length ? near : l).reduce((t, g) => cbSum(t, g), cbZero()), acos = sum.s > 0 ? sum.sp / sum.s * 100 : null;
    out[k] = sum.c >= CBC.CLICKS ? cbBid({ cpc: sum.sp / sum.c, acos }, cbLift(acos, tgt, roof)) : bid;
  });
  return out;
}
