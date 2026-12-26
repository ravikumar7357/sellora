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
 * Pure: nothing here reads the page (an undo asks search-terms.js for each campaign's row: staCampRow). Main functions: lnfText, lnfName, lnfRows, lnfUndoRows, lnfItem, lnfSeen, lnfKeys, lnfMay. */

const LNF = {
  NAME: 120,            // Amazon takes 128 characters in a campaign's name; the last ones are kept free for " 2"
  MIN_BUD: 1,           // Amazon's lowest daily budget (USD); the builder's own rule is 5 (builder-calc.js)
  STRATEGY: 'Dynamic bids - down only',
};
// The kinds of campaign, as their names say them (the ad group's name too).
const LNF_TYPES = { exact: 'Exact', phrase: 'Phrase', auto: 'Auto', product: 'Product' };
const LNF_GOALS = { best: 'Best words', new: 'New product', own: 'Own brand', rivals: 'Rivals' };
const lnfType = c => (LNF_TYPES[c.type] ? c.type : 'exact');
// Text Amazon takes in a name or a keyword: plain letters, digits, spaces and - ' & . + / (an accent goes, its letter stays).
const lnfText = s => String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[‘’`´]/g, "'").replace(/[–—]/g, '-').replace(/×/g, 'x')
  .replace(/[^A-Za-z0-9 '&.+/-]+/g, ' ').replace(/\s+/g, ' ').trim();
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
/** One row of each kind: { Entity, and its own columns } on top of the campaign's and ad group's (at). A kind Amazon refuses is corrected here. */
const LNF_ROWS = {
  camp: (c, L) => ({ 'Entity': 'Campaign', 'Campaign Name': c.n, 'Start Date': lnfStart(L.start).replace(/-/g, ''), 'Targeting Type': lnfType(c) === 'auto' ? 'Auto' : 'Manual',
    'State': L.state === 'enabled' ? 'enabled' : 'paused', 'Daily Budget': staR2(c.bud), 'Bidding Strategy': LNF.STRATEGY }),
  // (a paused campaign stops all in it, so its ad group, ads and keywords are on: one switch at Amazon starts it)
  group: (c, bid) => ({ 'Entity': 'Ad Group', 'Ad Group Name': LNF_TYPES[lnfType(c)], 'State': 'enabled', 'Ad Group Default Bid': staR2(bid) }),
  ad: sku => ({ 'Entity': 'Product Ad', 'State': 'enabled', 'SKU': sku }),
  word: (w, type) => ({ 'Entity': 'Keyword', 'State': 'enabled', 'Bid': staR2(w.bid), 'Keyword Text': lnfText(w.t).toLowerCase(), 'Match Type': type }),
  page: p => ({ 'Entity': 'Product Targeting', 'State': 'enabled', 'Bid': staR2(p.bid), 'Product Targeting Expression': `asin="${String(p.a).toUpperCase()}"` }),
  neg: x => ({ 'Entity': 'Campaign Negative Keyword', 'State': 'enabled', 'Keyword Text': lnfText(x.t).toLowerCase(), 'Match Type': x.mt }),   // (of the whole campaign: no ad group)
};
/** The rows of a launch: { rows: [{ column → value }] }, or { skip: why there is no file }. */
function lnfRows(L) {
  const bad = lnfWrong(L);
  if (bad) return { skip: bad };
  const rows = [];
  L.camps.forEach(c => {
    const type = lnfType(c), base = { 'Product': 'Sponsored Products', 'Operation': 'Create', 'Campaign ID': c.n }, ag = { 'Ad Group ID': c.n + ' - ad group' }, bids = (c.words || []).concat(c.pages || []).map(x => x.bid);
    const put = (row, inAg) => rows.push(Object.assign({}, base, inAg ? ag : {}, row));
    put(LNF_ROWS.camp(c, L));
    put(LNF_ROWS.group(c, c.bid > 0 ? c.bid : Math.min(...bids)), true);
    c.skus.forEach(sku => put(LNF_ROWS.ad(sku), true));
    (c.words || []).forEach(w => put(LNF_ROWS.word(w, type), true));
    (c.pages || []).forEach(p => put(LNF_ROWS.page(p), true));
    (c.neg || []).forEach(x => put(LNF_ROWS.neg(x)));
  });
  return { rows };
}
// What a launch holds, in one line: "6 new campaigns · 18 words · $54.00 a day".
function lnfSum(L) {
  const cs = (L && L.camps) || [], n = k => cs.reduce((t, c) => t + (c[k] || []).length, 0);
  return { camps: cs.length, words: n('words'), pages: n('pages'), bud: staR2(cs.reduce((t, c) => t + (Number(c.bud) || 0), 0)) };
}
const lnfN = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
// "18 words", "12 pages", "4 words, 12 pages".
const lnfHolds = s => [s.words || !s.pages ? lnfN(s.words, 'word') : '', s.pages ? lnfN(s.pages, 'page') : ''].filter(Boolean).join(', ');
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
const lnfKeys = L => ((L && L.camps) || []).flatMap(c => (lnfType(c) === 'exact' ? (c.words || []).map(w => staWordKey(w.t)) : []).concat((c.pages || []).map(p => lnfPageKey(L.pk, p.a))))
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
// Is every campaign of a launch in Amazon's record? (Then the upload went through.)
function lnfSeen(x, E) {
  const cs = (x.launch && x.launch.camps) || [], m = lnfByName(E);
  return !!cs.length && cs.every(c => m.has(staLow(c.n)));
}
// Its campaigns' IDs, in the order of its campaigns ('' for one that is not there): kept once it is seen, so a campaign renamed at Amazon is still found.
const lnfIds = (x, E) => { const m = lnfByName(E); return ((x.launch && x.launch.camps) || []).map(c => String((m.get(staLow(c.n)) || [''])[0])); };
/** The reverse of a launch: its campaigns paused, by the IDs Amazon gave them. { rows } or { skip }. */
function lnfUndoRows(x, E) {
  const ids = lnfIds(x, E).map((id, i) => id || (x.cids || [])[i] || '').filter(id => id && E && E.cp[id]);
  if (!ids.length) return { skip: 'not in Amazon\'s record yet (its ID shows after the next read)' };
  // (each with its portfolio and end date: search-terms.js. One that has ended runs no more; one that can't be written: none of them, so no launch is half undone)
  const all = ids.map(id => Object.assign({ id }, staCampRow(x.brand, id, 'paused'))), rows = all.filter(r => !r.ended), no = rows.find(r => r.skip) || (rows.length ? null : all[0]);
  return no ? { skip: `${E.cp[no.id][0]}: ${no.skip}` } : { rows: rows.map(r => r.row) };
}
// Its campaigns, their words and pages, and what they block, for the review list's Details.
const lnfCampTxt = c => [(c.words || []).map(w => `${staEsc(w.t)} ${staMoney(w.bid)}`), (c.pages || []).map(p => `${staEsc(p.a)} ${staMoney(p.bid)}`), lnfType(c) === 'auto' ? [`bid ${staMoney(c.bid)}`] : [],
  (c.neg || []).length ? [`blocked: ${c.neg.map(x => staEsc(x.t)).join(', ')}`] : []].flat().join(' · ');
const lnfListHtml = L => `<ul class="pk-hist">${((L && L.camps) || []).map(c => `<li><b>${staEsc(c.n)}</b> · ${staMoney(c.bud)} a day<small>${lnfCampTxt(c)}</small></li>`).join('')}</ul>`;
// One row of a new campaign in the bulk file's preview (a launch's, and Inventory Guard's "Create auto campaign"): its campaign, ad
// group, what it adds, and its bid or budget.
function lnfPreview(x, row) {
  const cp = row['Entity'] === 'Campaign';
  const own = x.kind === 'launch' ? ((x.launch || {}).camps || []).find(c => c.n === row['Campaign ID']) : null;
  return { cn: row['Campaign Name'] || row['Campaign ID'], agn: cp || !row['Ad Group ID'] ? '— (whole campaign)' : row['Ad Group Name'] || (own ? LNF_TYPES[lnfType(own)] : ''),
    what: cp ? `new campaign · starts ${staShortDay(String(row['Start Date']).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'))}` : row['Entity'] === 'Ad Group' ? 'new ad group' : row['SKU'] || row['Keyword Text'] || row['Product Targeting Expression'] || '',
    bid: cp ? staMoney(row['Daily Budget']) + ' a day' : row['Ad Group Default Bid'] != null ? staMoney(row['Ad Group Default Bid']) : row['Bid'] != null ? staMoney(row['Bid']) : '' };
}
