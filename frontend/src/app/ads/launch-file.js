/* ================= ADS · LAUNCH FILE: new campaigns as rows of Amazon's bulk file, and as ONE item of the review list (PR 20 and 21, 23 Dec 2026) =================
 * No screen of its own. The Campaign builder (ads/builder.js) makes a launch: a few new campaigns for one product, each with its
 * sizes (SKUs) and its keywords. Until now a bulk file held changes to what is at Amazon already, one row an item; the only new
 * campaign it could write was Inventory Guard's auto one. This file adds:
 *   - the rows of a launch (lnfRows): for each campaign one Campaign row, one Ad Group row, one Product Ad row a SKU, then one Keyword
 *     row a word (exact, phrase), one Product Targeting row a page (product) and one Campaign Negative Keyword row a word it blocks, in
 *     the columns every other row uses (search-terms.js STA_BULK_COLS). LNF_ROWS makes each kind: the one place to correct a kind Amazon refuses;
 *   - the launch as one item of the shared review list, kind 'launch' (lnfItem): approved, downloaded, downloaded again, undone and seen
 *     at Amazon as a whole, by Search Term Analysis's own code, which asks here for what it needs to know.
 *
 * WHAT AMAZON WANTS OF A NEW CAMPAIGN'S ROWS (its Sponsored Products bulk sheets):
 *   - it has no ID yet, so a text of our own stands in the Campaign ID and Ad Group ID columns, the same on every row of that
 *     campaign (its name is used); Amazon puts its own number there;
 *   - a name used once in the account, a start date that is not in the past (Amazon counts days in US Pacific time: a file made in
 *     India in the morning is uploaded "yesterday", so the start is tomorrow, US Pacific, or later), a daily budget, a bidding strategy;
 *   - a keyword of 10 words and 80 characters at most (STA.KW), in letters, digits and a few signs; a negative phrase of 4 words at most;
 *   - one type a campaign: an auto one ("Targeting Type" Auto) takes no keyword and no page, only negatives; Amazon makes its four auto
 *     targets itself, at the ad group's bid.
 * NOT PROVEN YET with a real upload: that is what the builder's test file is for (one small paused campaign of each kind).
 *
 * A LAUNCH, as the item keeps it (x.launch):
 *   { v: 1, goal: 'best' | 'new' | 'own' | 'rivals', pk (the product: parent ASIN), prod (its name in the campaigns), state: 'paused' | 'enabled',
 *     start: 'YYYY-MM-DD', tgt (target ACoS %), test: true for the test file, camps: [{ n (name), type: 'exact' (also when it is not there: the
 *     launches of PR 20) | 'phrase' | 'auto' | 'product', bud (a day), bid (the ad group's default), skus: [SKU], asins: [ASIN],
 *     words: [{ t (keyword), bid, o, c, sp, s (what it did in the days it was judged on) }], pages: [{ a (ASIN), bid, o, c, sp, s }],
 *     neg: [{ t, mt: 'negativePhrase' | 'negativeExact' }] }] }
 *
 * A LAUNCH SET BY HAND (v: 2, 31 Dec 2026; the builder's Full way: what Amazon's own form lets a person choose, so a campaign holds several ad groups):
 *   { v: 2, goal: 'full', pk, prod, state ('enabled' when a campaign of it runs from the upload), tgt, test, camps: [{ n, state, start, end ('' = none), pf (Portfolio ID, '' = none),
 *     bud, auto: true | false, strat: a key of STA_STRATEGY_BULK, plc: { top, rest, page } (percent on top of the bid, 0 to 900), neg: [{ t, mt }] and negA: [ASIN]: blocked in the
 *     whole campaign, words: [], skus: [] (always empty: a page of before v 2 that is still open reads these two and refuses the launch, as it should),
 *     groups: [{ n, bid (its default), skus, asins, words: [{ t, mt: 'exact' | 'phrase' | 'broad', bid }], pages: [{ a, x: true (expanded), bid }],
 *       cats: [{ id (Amazon's number of a category), t (its name), pr: '' | '<' | '>' (only products under, over the price p, in dollars), p, r: 0 or over how many stars (1 to 4), bid }],
 *       auto: [{ k: a key of LNF_AUTO, on, bid }], neg: [{ t, mt }], negA: [ASIN] }] }] }
 *   An ad group has keywords or products (and categories of them), never both; in an automatic campaign neither. Both forms are read as one (lnfForm), so there is one writer of rows.
 *   What Amazon would refuse: lnfFaults, each with its place. What a row of these kinds must hold is from guides to the bulk sheets, NOT PROVEN YET with a real upload:
 *   that is what the test file of every kind is for (lnfTestAll; Launched has its button).
 * Pure: nothing here reads the page (an undo asks search-terms.js for each campaign's row: staCampRow). Main functions: lnfText, lnfName, lnfFaults, lnfRows, lnfTestAll, lnfUndoRows,
 * lnfItem, lnfHold, lnfSeen, lnfKeys, lnfMay. */

const LNF = {
  NAME: 120,            // Amazon takes 128 characters in a campaign's name; the last ones are kept free for " 2"
  MIN_BUD: 1,           // Amazon's lowest daily budget (USD); the builder's own rule is 5 (builder-calc.js)
  STRATEGY: 'LEGACY_FOR_SALES',   // the bidding of a launch of the four goals: down only
  NAME_MAX: 128, GROUP_MAX: 255,  // a name typed by hand: a campaign's, an ad group's
  PLC_MAX: 900,         // the most Amazon adds to a bid for a placement, percent
};
// The kinds of campaign, as their names say them (the ad group's name too).
const LNF_TYPES = { exact: 'Exact', phrase: 'Phrase', auto: 'Auto', product: 'Product' };
const LNF_GOALS = { best: 'Best words', new: 'New product', own: 'Own brand', rivals: 'Rivals', full: 'Full' };
// By hand, in Amazon's own names: the placements (key, the bulk file's name, the name on screen), an automatic campaign's four groups (key, the bulk file's expression,
// name), the bidding, the match types.
const LNF_PLC = [['top', 'Placement Top', 'Top of search'], ['rest', 'Placement Rest Of Search', 'Rest of search'], ['page', 'Placement Product Page', 'Product pages']];
const LNF_AUTO = [['close', 'close-match', 'Close match'], ['loose', 'loose-match', 'Loose match'], ['subs', 'substitutes', 'Substitutes'], ['comp', 'complements', 'Complements']];
const LNF_STRAT = { LEGACY_FOR_SALES: 'Dynamic bids - down only', AUTO_FOR_SALES: 'Dynamic bids - up and down', MANUAL: 'Fixed bids' };
const LNF_MATCH = { broad: 'Broad', phrase: 'Phrase', exact: 'Exact' };
// A category to target, as the bulk file wants it (category="474763" price<50 rating>3: from a guide to the bulk sheets), and in words.
const lnfCat = x => `category="${x.id}"${x.pr ? ` price${x.pr}${staR2(x.p)}` : ''}${x.r ? ` rating>${x.r}` : ''}`;
const lnfCatTxt = x => [x.t || `category ${x.id}`, x.pr ? `${x.pr === '<' ? 'under' : 'over'} ${staMoney(x.p)}` : '', x.r ? `over ${x.r} star${x.r === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
const lnfHand = L => !!L && L.v >= 2;
// The kinds of campaign of the four goals a launch holds a row of: what a test file tells about them.
const lnfKinds = L => (!lnfHand(L) ? ((L && L.camps) || []).map(lnfType) : L.camps.flatMap(c => (c.auto ? ['auto'] : (c.groups || []).flatMap(g => (g.words || []).map(w => w.mt).concat((g.pages || []).length || (g.cats || []).length ? ['product'] : [])))));
/** One campaign in the form that all is read from, whichever launch it is of: a campaign with its ad groups. (The four goals: one ad group, called as its type.) */
function lnfForm(c, L) {
  if (Array.isArray(c.groups)) return c;
  const type = lnfType(c), words = c.words || [], pages = c.pages || [];
  return { n: c.n, state: (L || {}).state, start: (L || {}).start, bud: c.bud, auto: type === 'auto', strat: LNF.STRATEGY, neg: c.neg, groups: [{ n: LNF_TYPES[type], id: c.n + ' - ad group',
    bid: c.bid > 0 ? c.bid : Math.min(...words.concat(pages).map(x => x.bid)), skus: c.skus || [], asins: c.asins || [], words: words.map(w => Object.assign({}, w, { mt: type })), pages }] };
}
const lnfForms = L => ((L && L.camps) || []).map(c => lnfForm(c, L));
const lnfGroupsOf = L => lnfForms(L).flatMap(c => c.groups);
const lnfType = c => (LNF_TYPES[c.type] ? c.type : 'exact');
// Text Amazon takes in a name or a keyword: plain letters, digits, spaces and - ' & . + / (an accent goes, its letter stays).
const lnfText = s => String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[‘’`´]/g, "'").replace(/[–—]/g, '-').replace(/×/g, 'x')
  .replace(/[^A-Za-z0-9 '&.+/-]+/g, ' ').replace(/\s+/g, ' ').trim();
// A name typed by hand stays as it was typed; only what a file can not hold goes.
const lnfTyped = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
const lnfLow = s => staLow(lnfTyped(s));      // (names are the same at Amazon however they are written)
// A campaign's name: product - ASIN - type - words ("Napkins - B0DRYGRTF5 - Exact - cloth napkins"). taken: the names in use, lower
// case; one that is there gets a number behind it.
function lnfName(prod, asin, type, words, taken) {
  const base = [prod, asin, type, words].map(lnfText).filter(Boolean).join(' - ').slice(0, LNF.NAME).trim();
  let n = base;
  for (let i = 2; taken && taken.has(n.toLowerCase()); i++) n = base + ' ' + i;
  if (taken) taken.add(n.toLowerCase());
  return n;
}
const lnfDay = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? String(s) : '');
// The first day a campaign can start: tomorrow, US Pacific; the day asked for when it is later.
function lnfStart(day) {
  const min = sdShift(sdToday(), 1), d = lnfDay(day);
  return d > min ? d : min;
}
// What is wrong with a launch, in a few words; '' when a file can be written.
function lnfWrong(L) {
  if (!L || !Array.isArray(L.camps) || !L.camps.length) return 'It holds no campaign.';
  if (lnfHand(L)) return (lnfFaults(L)[0] || { t: '' }).t;
  const names = new Set(), words = new Set(), long = (t, W) => t.split(' ').length > W.words || t.length > W.chars;
  for (const c of L.camps) {
    const type = lnfType(c), ws = c.words || [], ps = c.pages || [];
    if (!c.n) return 'A campaign has no name.';
    if (names.has(c.n.toLowerCase())) return `Two campaigns are called "${c.n}".`;
    names.add(c.n.toLowerCase());
    if (!(c.skus || []).length) return `"${c.n}" has no SKU to advertise.`;
    if (type === 'auto' ? ws.length || ps.length : type === 'product' ? ws.length : ps.length) return `"${c.n}" mixes two kinds of targeting.`;
    if (type === 'product' ? !ps.length : type !== 'auto' && !ws.length) return `"${c.n}" has no ${type === 'product' ? 'page' : 'word'}.`;
    if (type === 'auto' && !(c.bid >= STA.MIN_BID)) return `"${c.n}" has no bid.`;
    if (!(c.bud >= LNF.MIN_BUD)) return `"${c.n}" has no daily budget.`;
    for (const w of ws) {
      const t = lnfText(w.t);
      if (!t) return 'A word has no letters.';
      if (long(t, STA.KW)) return `"${t}" is too long for a keyword.`;
      if (!(w.bid >= STA.MIN_BID)) return `"${t}" has no bid.`;
      if (words.has(t.toLowerCase())) return `"${t}" is in it twice.`;
      words.add(t.toLowerCase());
    }
    for (const p of ps) {
      if (!staIsAsin(p.a)) return `"${p.a}" is not an ASIN.`;
      if (!(p.bid >= STA.MIN_BID)) return `${p.a} has no bid.`;
      if (words.has('asin ' + p.a)) return `${p.a} is in it twice.`;
      words.add('asin ' + p.a);
    }
    for (const x of c.neg || []) if (!STA.NEG[x.mt] || !lnfText(x.t) || long(lnfText(x.t), STA.NEG[x.mt])) return `"${x.t}" can not be blocked: it is too long.`;
  }
  return '';
}
/** A launch set by hand: everything Amazon would refuse, each with its place: [{ c (which campaign), g (which ad group; null: the campaign itself), f (the field: 'n', 'bud', 'end',
 *  'pf', 'strat', 'plc', 'groups', 'bid', 'skus', 'target', 'words', 'pages', 'cats', 'auto', 'neg', 'negA'), i (which line of that field), t (what is wrong, in words), todo: true when
 *  nothing is wrong yet, only not filled in, dup: true when the name is in use }].
 *  taken: the names in use at Amazon, lower case (none: not looked at). */
function lnfFaults(L, taken) {
  const out = [], names = new Set();
  ((L && L.camps) || []).forEach((c, ci) => {
    const no = (g, f, t, i, todo) => out.push(Object.assign({ c: ci, g, f, i: i == null ? null : i, t }, todo ? { todo: true } : {})), n = lnfTyped(c.n), low = n.toLowerCase(), me = n ? `"${n}"` : 'The campaign';
    if (!n) no(null, 'n', 'The campaign has no name.', null, true);
    else if (n.length > LNF.NAME_MAX) no(null, 'n', `The campaign's name is ${n.length} characters long. Amazon takes ${LNF.NAME_MAX}.`);
    else if (names.has(low) || (taken && taken.has(low))) { no(null, 'n', names.has(low) ? `Two campaigns are called ${me}.` : `${me} is the name of a campaign you have already.`); out[out.length - 1].dup = true; }
    names.add(low);
    if (!(c.bud >= LNF.MIN_BUD)) no(null, 'bud', `${me} needs a daily budget of at least $${LNF.MIN_BUD}.`);
    if (c.end && !lnfDay(c.end)) no(null, 'end', `${me} has an end date that is no date.`);
    else if (c.end && c.end < lnfStart(c.start)) no(null, 'end', `${me} ends before it starts.`);
    if (c.pf && !/^\d+$/.test(String(c.pf))) no(null, 'pf', `${me} has a portfolio without its number.`);
    if (!LNF_STRAT[c.strat]) no(null, 'strat', `${me} has no campaign bidding strategy.`);
    LNF_PLC.forEach(([k, , t]) => { const v = (c.plc || {})[k]; if (v && !(Number.isInteger(v) && v >= 0 && v <= LNF.PLC_MAX)) no(null, 'plc', `${t} takes a whole percentage from 0 to ${LNF.PLC_MAX}.`, k); });
    lnfFaultsNeg(c, (f, t, i) => no(null, f, t, i));
    const G = c.groups || [], used = new Set();
    if (!G.length) no(null, 'groups', `${me} has no ad group.`);
    G.forEach((g, gi) => {
      const gn = lnfTyped(g.n), it = gn ? `Ad group "${gn}"` : 'The ad group', at = (f, t, i, todo) => no(gi, f, t, i, todo), ws = g.words || [], ps = g.pages || [], cs = g.cats || [], tg = ps.length + cs.length, as = (g.auto || []).filter(a => a.on);
      if (!gn) at('n', 'The ad group has no name.', null, true);
      else if (gn.length > LNF.GROUP_MAX) at('n', `${it} has a name over ${LNF.GROUP_MAX} characters.`);
      else if (used.has(gn.toLowerCase())) at('n', `Two ad groups of ${me} are called "${gn}".`);
      used.add(gn.toLowerCase());
      if (!(g.bid >= STA.MIN_BID)) at('bid', `${it} needs a default bid of at least $${STA.MIN_BID}.`);
      if (!(g.skus || []).length) at('skus', `${it} has no product to advertise.`, null, true);
      if (c.auto) {
        if (ws.length || tg) at('target', `${it} is in an automatic campaign, which takes no keyword and no product target.`);
        if ((g.auto || []).length && !as.length) at('auto', `${it} has all four automatic groups switched off.`);
        as.forEach(a => { const A = LNF_AUTO.find(y => y[0] === a.k); if (!A) at('auto', `${it} has an automatic group Amazon does not know.`, a.k); else if (!(a.bid >= STA.MIN_BID)) at('auto', `${A[2]} needs a bid of at least $${STA.MIN_BID}.`, a.k); });
      } else if (ws.length && tg) at('target', `${it} mixes keywords and products. Amazon takes one of them in an ad group.`);
      else if (!ws.length && !tg) at('target', `${it} has no keyword and no product to target.`, null, true);
      const seen = new Set(), twice = k => { const had = seen.has(k); seen.add(k); return had; };
      ws.forEach((w, i) => {
        const t = lnfText(w.t).toLowerCase(), long = t.split(' ').length > STA.KW.words || t.length > STA.KW.chars;
        if (!t) at('words', 'A keyword has no letters.', i);
        else if (long) at('words', `"${t}" is too long: a keyword takes ${STA.KW.words} words and ${STA.KW.chars} characters.`, i);
        else if (!LNF_MATCH[w.mt]) at('words', `"${t}" has no match type.`, i);
        else if (twice(t + '|' + w.mt)) at('words', `"${t}" is in ${gn ? `"${gn}"` : 'the ad group'} twice as ${w.mt}.`, i);
        if (t && !(w.bid >= STA.MIN_BID)) at('words', `"${t}" needs a bid of at least $${STA.MIN_BID}.`, i);
      });
      ps.forEach((p, i) => {
        const a = String(p.a || '').toUpperCase();
        if (!staIsAsin(a)) at('pages', `"${p.a}" is not an ASIN.`, i);
        else if (twice(a + (p.x ? '|x' : ''))) at('pages', `${a} is in ${gn ? `"${gn}"` : 'the ad group'} twice.`, i);
        else if (!(p.bid >= STA.MIN_BID)) at('pages', `${a} needs a bid of at least $${STA.MIN_BID}.`, i);
      });
      cs.forEach((x, i) => {
        const t = lnfCatTxt(Object.assign({}, x, x.p > 0 ? {} : { pr: '' }));
        if (!/^\d+$/.test(String(x.id || ''))) at('cats', `The category "${x.t || ''}" has no number.`, i);
        else if (!['', '<', '>'].includes(x.pr || '') || ![0, 1, 2, 3, 4].includes(x.r || 0)) at('cats', `${t} is narrowed in a way the file does not know.`, i);
        else if (x.pr && !(x.p > 0)) at('cats', `${t} needs the price its products are ${x.pr === '<' ? 'under' : 'over'}.`, i, true);
        else if (twice(lnfCat(x))) at('cats', `${t} is in ${gn ? `"${gn}"` : 'the ad group'} twice.`, i);
        else if (!(x.bid >= STA.MIN_BID)) at('cats', `${t} needs a bid of at least $${STA.MIN_BID}.`, i);
      });
      lnfFaultsNeg(g, at);
    });
  });
  return out;
}
// What is wrong with the negatives of a campaign or an ad group (o). no(field, words, which line).
function lnfFaultsNeg(o, no) {
  const seen = new Set();
  (o.neg || []).forEach((x, i) => {
    const t = lnfText(x.t).toLowerCase(), W = STA.NEG[x.mt];
    if (!t) no('neg', 'A negative keyword has no letters.', i);
    else if (!W) no('neg', `The negative keyword "${t}" has no match type.`, i);
    else if (t.split(' ').length > W.words || t.length > W.chars) no('neg', `The negative keyword "${t}" is too long: ${W.t.toLowerCase()} takes ${W.words} words.`, i);
    else if (seen.has(t + '|' + x.mt)) no('neg', `The negative keyword "${t}" is there twice.`, i);
    seen.add(t + '|' + x.mt);
  });
  (o.negA || []).forEach((a, i) => { const u = String(a).toUpperCase(); if (!staIsAsin(u)) no('negA', `"${a}" is not an ASIN.`, i); else if (seen.has('a:' + u)) no('negA', `The negative product ${u} is there twice.`, i); seen.add('a:' + u); });
}
/** One row of each kind: { Entity, and its own columns } on top of the campaign's and ad group's (at). A kind Amazon refuses is corrected here. */
const LNF_ROWS = {
  camp: c => Object.assign({ 'Entity': 'Campaign', 'Campaign Name': c.n, 'Start Date': lnfStart(c.start).replace(/-/g, ''), 'Targeting Type': c.auto ? 'Auto' : 'Manual',
    'State': c.state === 'enabled' ? 'enabled' : 'paused', 'Daily Budget': staR2(c.bud), 'Bidding Strategy': STA_STRATEGY_BULK[c.strat] }, c.end ? { 'End Date': c.end.replace(/-/g, '') } : {}, c.pf ? { 'Portfolio ID': String(c.pf) } : {}),
  plc: (name, v, c) => ({ 'Entity': 'Bidding Adjustment', 'Bidding Strategy': STA_STRATEGY_BULK[c.strat], 'Placement': name, 'Percentage': v }),   // (it has no state)
  // (a paused campaign stops all in it, so its ad group, ads and keywords are on: one switch at Amazon starts it)
  group: g => ({ 'Entity': 'Ad Group', 'Ad Group Name': g.n, 'State': 'enabled', 'Ad Group Default Bid': staR2(g.bid) }),
  ad: sku => ({ 'Entity': 'Product Ad', 'State': 'enabled', 'SKU': sku }),
  word: w => ({ 'Entity': 'Keyword', 'State': 'enabled', 'Bid': staR2(w.bid), 'Keyword Text': lnfText(w.t).toLowerCase(), 'Match Type': w.mt }),
  page: p => ({ 'Entity': 'Product Targeting', 'State': 'enabled', 'Bid': staR2(p.bid), 'Product Targeting Expression': `${p.x ? 'asin-expanded' : 'asin'}="${String(p.a).toUpperCase()}"` }),
  cat: x => ({ 'Entity': 'Product Targeting', 'State': 'enabled', 'Bid': staR2(x.bid), 'Product Targeting Expression': lnfCat(x) }),
  auto: (a, g) => ({ 'Entity': 'Product Targeting', 'State': a.on ? 'enabled' : 'paused', 'Bid': staR2(a.bid >= STA.MIN_BID ? a.bid : g.bid), 'Product Targeting Expression': LNF_AUTO.find(y => y[0] === a.k)[1] }),
  neg: (x, inAg) => ({ 'Entity': inAg ? 'Negative Keyword' : 'Campaign Negative Keyword', 'State': 'enabled', 'Keyword Text': lnfText(x.t).toLowerCase(), 'Match Type': x.mt }),   // (of the whole campaign: no ad group)
  negA: (a, inAg) => ({ 'Entity': inAg ? 'Negative Product Targeting' : 'Campaign Negative Product Targeting', 'State': 'enabled', 'Product Targeting Expression': `asin="${String(a).toUpperCase()}"` }),
};
// The text that stands for a new campaign's or ad group's ID on all its rows. One of digits alone would be read as a number Amazon gave.
const lnfIdTxt = n => (/\D/.test(n) ? n : 'new ' + n);
// An automatic campaign's four groups come by themselves, at the ad group's bid. They are written, all four, only when one has a bid of its own or is off.
const lnfAutoOwn = g => { const l = g.auto || []; return l.some(a => !a.on || (a.bid > 0 && staR2(a.bid) !== staR2(g.bid))) ? l : []; };
/** The rows of a launch: { rows: [{ column → value }] }, or { skip: why there is no file }. */
function lnfRows(L) {
  const bad = lnfWrong(L);
  if (bad) return { skip: bad };
  const rows = [], hand = lnfHand(L);
  lnfForms(L).forEach(f => {
    const c = hand ? Object.assign({}, f, { n: lnfTyped(f.n) }) : f, base = { 'Product': 'Sponsored Products', 'Operation': 'Create', 'Campaign ID': lnfIdTxt(c.n) };
    const put = (row, ag) => rows.push(Object.assign({}, base, ag || {}, row));
    put(LNF_ROWS.camp(c));
    LNF_PLC.forEach(([k, name]) => { if ((c.plc || {})[k] > 0) put(LNF_ROWS.plc(name, c.plc[k], c)); });
    c.groups.forEach(g0 => {
      const g = hand ? Object.assign({}, g0, { n: lnfTyped(g0.n) }) : g0, ag = { 'Ad Group ID': g.id || `${c.n} - ${g.n}` };
      put(LNF_ROWS.group(g), ag);
      g.skus.forEach(sku => put(LNF_ROWS.ad(sku), ag));
      (g.words || []).forEach(w => put(LNF_ROWS.word(w), ag));
      (g.pages || []).forEach(p => put(LNF_ROWS.page(p), ag));
      (g.cats || []).forEach(x => put(LNF_ROWS.cat(x), ag));
      if (c.auto) lnfAutoOwn(g).forEach(a => put(LNF_ROWS.auto(a, g), ag));
      (g.neg || []).forEach(x => put(LNF_ROWS.neg(x, true), ag));
      (g.negA || []).forEach(a => put(LNF_ROWS.negA(a, true), ag));
    });
    (c.neg || []).forEach(x => put(LNF_ROWS.neg(x)));
    (c.negA || []).forEach(a => put(LNF_ROWS.negA(a)));
  });
  return { rows };
}
/** THE TEST FILE OF EVERY KIND (31 Dec 2026): two small paused campaigns that hold one row of each kind above, so that Amazon's report on one upload says which kinds it takes.
 *  o: { pk, prod, sku, asin: one size that is for sale, word: a search it is found by, asins: four other products' ASINs (to target, to target with those like it, to block twice),
 *  taken: the names in use, lower case }. → the launch, or null when something of it is not known.
 *  By hand: up and down bidding, the three placements, an end date; one ad group with a keyword in the three match types and its negatives, one with two products.
 *  Automatic: fixed bids, a bid for each of the four groups, one of them off. The portfolio is not in it: which one is a person's choice. */
function lnfTestAll(o) {
  const w = lnfText(o.word).toLowerCase(), A = o.asins || [];
  if (!o.sku || !w || A.length < 4) return null;
  const start = lnfStart(''), used = new Set(o.taken || []), name = t => lnfName(o.prod, o.pk, 'Full test', t, used), S = { skus: [o.sku], asins: [o.asin] }, neg = (t, mt) => ({ t: lnfText(t).toLowerCase(), mt });
  const camp = x => Object.assign({ state: 'paused', start, end: '', pf: '', bud: LNF_TEST.BUD, words: [], skus: [] }, x), B = LNF_TEST.BID;
  return { v: 2, goal: 'full', pk: o.pk, prod: lnfText(o.prod) || o.pk, state: 'paused', start, tgt: 0, test: true, camps: [
    camp({ n: name('by hand'), end: sdShift(start, 30), auto: false, strat: 'AUTO_FOR_SALES', plc: { top: 10, rest: 5, page: 5 }, neg: [neg('sellora test one', 'negativePhrase')], negA: [A[3]], groups: [
      Object.assign({ n: 'Keywords', bid: B, words: ['exact', 'phrase', 'broad'].map((mt, i) => ({ t: w, mt, bid: staR2(B - i * 0.05) })), pages: [], auto: [], neg: [neg('sellora test two', 'negativePhrase'), neg('sellora test three', 'negativeExact')], negA: [A[2]] }, S),
      Object.assign({ n: 'Products', bid: B, words: [], pages: [{ a: A[0], x: false, bid: B }, { a: A[1], x: true, bid: B }], auto: [], neg: [], negA: [] }, S)] }),
    camp({ n: name('automatic'), auto: true, strat: 'MANUAL', plc: {}, neg: [neg('sellora test four', 'negativeExact')], negA: [], groups: [
      Object.assign({ n: 'Automatic', bid: B, words: [], pages: [], auto: LNF_AUTO.map(([k], i) => ({ k, on: k !== 'comp', bid: staR2(B - i * 0.05) })), neg: [], negA: [A[2]] }, S)] })] };
}
const LNF_TEST = { BUD: 5, BID: 0.3 };   // paused: neither is ever spent
// Has a test file of every kind been downloaded (its newest one that was not taken back), and did Amazon take it? items: the review list.
const lnfTested = items => items.filter(x => x && x.kind === 'launch' && lnfHand(x.launch) && x.launch.test && ['exported', 'done'].includes(x.status)).sort((p, q) => (q.status === 'done') - (p.status === 'done') || (q.at || 0) - (p.at || 0))[0] || null;
// What a launch holds, in one line: "6 new campaigns · 18 words · $54.00 a day"; set by hand, in Amazon's names: "2 new campaigns · 3 keywords, 2 products, automatic targeting · $10.00 a day".
function lnfSum(L) {
  const cs = lnfForms(L), n = k => cs.reduce((t, c) => t + c.groups.reduce((s, g) => s + (g[k] || []).length, 0), 0);
  return Object.assign({ camps: cs.length, words: n('words'), pages: n('pages'), bud: staR2(cs.reduce((t, c) => t + (Number(c.bud) || 0), 0)) }, lnfHand(L) ? { hand: true, auto: cs.filter(c => c.auto).length } : {});
}
const lnfN = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
// "18 words", "12 pages", "4 words, 12 pages".
const lnfHolds = s => (s.hand ? [s.words ? lnfN(s.words, 'keyword') : '', s.pages ? lnfN(s.pages, 'product') : '', s.auto ? 'automatic targeting' : ''] : [s.words || !s.pages ? lnfN(s.words, 'word') : '', s.pages ? lnfN(s.pages, 'page') : '']).filter(Boolean).join(', ');
function lnfTxt(L) {
  const s = lnfSum(L);
  return `${lnfN(s.camps, 'new campaign')} · ${lnfHolds(s)} · ${staMoney(s.bud)} a day`;
}
/** A launch as one new item of the review list. why: the figures it was made from, in words; ev: their sum { c, sp, o, s, win }. */
function lnfItem(brand, L, why, ev) {
  const all = L.camps.map(c => c.n);
  return staItem({ brand, type: 'launch', cn: all[0] || '', c: 0, sp: 0, o: 0, s: 0 }, 'launch',
    Object.assign({ term: L.prod || L.pk, target: L.pk, what: lnfTxt(L), why: why || '', launch: L }, ev ? { ev } : {}));
}
// What a launch takes in its brand, so that nothing is made twice: the words it gives an exact keyword (as Search Term Analysis compares words:
// staWordKey), the pages its product's ads go on, and a new product itself. A phrase keyword takes no word: its exact campaign may come later.
const lnfPageKey = (pk, a) => 'page:' + pk + ':' + String(a).toUpperCase(), lnfNewKey = pk => 'new:' + pk;
const lnfKeys = L => lnfGroupsOf(L).flatMap(g => (g.words || []).filter(w => w.mt === 'exact').map(w => staWordKey(w.t)).concat((g.pages || []).map(p => lnfPageKey(L.pk, p.a))))
  .concat(L && L.goal === 'new' ? [lnfNewKey(L.pk)] : []);
// Why two launches fight over a key of theirs.
const lnfClash = k => (k.includes('|page:') ? 'both put this product on the same page' : k.includes('|new:') ? 'both make the first campaigns of this product' : 'the same word would get two exact keywords');
// Who may download a launch: an admin, or whoever may change ads at Amazon from Sellora (the Apply right: core/access.js), the
// narrowest right Sellora has for the ads. Everybody with the page may build one and send it to review. Change it here.
const lnfMay = () => ME.admin === true || ME.adsApply === true;
const LNF_NO = 'Only an admin, or a person who may change ads at Amazon, can download new campaigns.';
// Amazon's campaigns by name, lower case: [ID, its record]. E: staEnt(brand).
function lnfByName(E) {
  if (!E) return new Map();
  if (!E.byName) E.byName = new Map(Object.keys(E.cp || {}).map(id => [staLow(E.cp[id][0]), [id, E.cp[id]]]));
  return E.byName;
}
/** A launch that waits in the review list, looked at again when its file is made: '' or why it is held. One of the four goals: builder.js cbHold. One set by hand: the person
 *  chose what runs beside what, so only a name that is taken by now holds it (Amazon refuses that). */
function lnfHold(x) {
  if (!lnfHand(x.launch)) return cbHold(x);
  const E = staEnt(x.brand), had = E ? (x.launch.camps || []).find(c => lnfByName(E).has(lnfLow(c.n))) : null;
  return !E ? 'Amazon\'s list of campaigns is not read yet.' : had ? `You have a campaign called "${had.n}" by now: give this one another name.` : '';
}
// Is every campaign of a launch in Amazon's record? (Then the upload went through.)
function lnfSeen(x, E) {
  const cs = (x.launch && x.launch.camps) || [], m = lnfByName(E);
  return !!cs.length && cs.every(c => m.has(lnfLow(c.n)));
}
// Its campaigns' IDs, in the order of its campaigns ('' for one that is not there): kept once it is seen, so a campaign renamed at Amazon is still found.
const lnfIds = (x, E) => { const m = lnfByName(E); return ((x.launch && x.launch.camps) || []).map(c => String((m.get(lnfLow(c.n)) || [''])[0])); };
/** The reverse of a launch: its campaigns paused, by the IDs Amazon gave them. { rows } or { skip }. */
function lnfUndoRows(x, E) {
  const ids = lnfIds(x, E).map((id, i) => id || (x.cids || [])[i] || '').filter(id => id && E && E.cp[id]);
  if (!ids.length) return { skip: 'not in Amazon\'s record yet (its ID shows after the next read)' };
  // (each with its portfolio and end date: search-terms.js. One that has ended runs no more; one that can't be written: none of them, so no launch is half undone)
  const all = ids.map(id => Object.assign({ id }, staCampRow(x.brand, id, 'paused'))), rows = all.filter(r => !r.ended), no = rows.find(r => r.skip) || (rows.length ? null : all[0]);
  return no ? { skip: `${E.cp[no.id][0]}: ${no.skip}` } : { rows: rows.map(r => r.row) };
}
// Its campaigns, their words and pages, and what they block, for the review list's Details.
const lnfNegTxt = (o, where) => { const l = (o.neg || []).map(x => staEsc(x.t)).concat((o.negA || []).map(staEsc)); return l.length ? `blocked${where || ''}: ${l.join(', ')}` : ''; };
const lnfCampTxt = c => [(c.words || []).map(w => `${staEsc(w.t)} ${staMoney(w.bid)}`), (c.pages || []).map(p => `${staEsc(p.a)} ${staMoney(p.bid)}`), lnfType(c) === 'auto' ? [`bid ${staMoney(c.bid)}`] : [], [lnfNegTxt(c)].filter(Boolean)].flat().join(' · ');
// … of one set by hand: its settings in one line, then a line an ad group, in Amazon's names.
function lnfHandTxt(c) {
  const day = d => staShortDay(d), plc = LNF_PLC.filter(([k]) => (c.plc || {})[k] > 0).map(([k, , t]) => `${t} +${c.plc[k]}%`);
  const one = g => [`<b>${staEsc(g.n)}</b>`, `default bid ${staMoney(g.bid)}`, lnfN((g.skus || []).length, 'product') + ' advertised', (g.words || []).map(w => `${staEsc(w.t)} (${w.mt}) ${staMoney(w.bid)}`), (g.pages || []).map(p => `${staEsc(p.a)}${p.x ? ' and products like it' : ''} ${staMoney(p.bid)}`), (g.cats || []).map(x => `${staEsc(lnfCatTxt(x))} (category) ${staMoney(x.bid)}`),
    c.auto ? lnfAutoOwn(g).map(a => `${LNF_AUTO.find(y => y[0] === a.k)[2]} ${a.on ? staMoney(a.bid) : 'off'}`) : [], lnfNegTxt(g)].flat().filter(Boolean).join(' · ');
  return [c.auto ? 'Automatic targeting' : 'Manual targeting', c.state === 'enabled' ? 'enabled' : 'paused', c.end ? `ends ${day(c.end)}` : '', c.pf ? 'in a portfolio' : '', LNF_STRAT[c.strat] || '', plc.join(', '), lnfNegTxt(c, ' in the whole campaign')].filter(Boolean).join(' · ')
    + (c.groups || []).map(g => '<br>' + one(g)).join('');
}
const lnfListHtml = L => `<ul class="pk-hist">${((L && L.camps) || []).map(c => `<li><b>${staEsc(c.n)}</b> · ${staMoney(c.bud)} a day<small>${lnfHand(L) ? lnfHandTxt(c) : lnfCampTxt(c)}</small></li>`).join('')}</ul>`;
// What the review list's search looks through: names, SKUs, ASINs, words, pages.
const lnfFind = L => lnfForms(L).flatMap(c => [c.n].concat(c.groups.flatMap(g => (g.id ? [] : [g.n]).concat(g.asins || [], g.skus || [], (g.words || []).map(w => w.t), (g.pages || []).map(p => p.a), (g.cats || []).map(x => x.t || x.id)))));
// One row of a new campaign in the bulk file's preview (a launch's, and Inventory Guard's "Create auto campaign"): its campaign, ad
// group, what it adds, and its bid, budget or percentage.
function lnfPreview(x, row) {
  const cp = row['Entity'] === 'Campaign', id = row['Ad Group ID'], day = d => staShortDay(String(d).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'));
  const own = x.kind === 'launch' && id ? lnfForms(x.launch).filter(c => lnfIdTxt(lnfTyped(c.n)) === row['Campaign ID']).flatMap(c => c.groups.filter(g => (g.id || `${lnfTyped(c.n)} - ${lnfTyped(g.n)}`) === id))[0] : null;
  return { cn: row['Campaign Name'] || row['Campaign ID'], agn: cp || !id ? '— (whole campaign)' : row['Ad Group Name'] || (own ? own.n : ''),
    what: cp ? `new campaign · starts ${day(row['Start Date'])}${row['End Date'] ? `, ends ${day(row['End Date'])}` : ''}` : row['Entity'] === 'Ad Group' ? 'new ad group' : row['SKU'] || row['Keyword Text'] || row['Product Targeting Expression'] || row['Placement'] || '',
    bid: cp ? staMoney(row['Daily Budget']) + ' a day' : row['Ad Group Default Bid'] != null ? staMoney(row['Ad Group Default Bid']) : row['Bid'] != null ? staMoney(row['Bid']) : row['Percentage'] != null ? `+${row['Percentage']}%` : '' };
}
