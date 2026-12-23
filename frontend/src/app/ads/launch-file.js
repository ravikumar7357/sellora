/* ================= ADS · LAUNCH FILE: new campaigns as rows of Amazon's bulk file, and as ONE item of the review list (PR 20, 23 Dec 2026) =================
 * No screen of its own. The Campaign builder (ads/builder.js) makes a launch: a few new campaigns for one product, each with its
 * sizes (SKUs) and its keywords. Until now a bulk file held changes to what is at Amazon already, one row an item; the only new
 * campaign it could write was Inventory Guard's auto one. This file adds:
 *   - the rows of a launch (lnfRows): for each campaign one Campaign row, one Ad Group row, one Product Ad row a SKU and one Keyword
 *     row a word, in the columns every other row uses (search-terms.js STA_BULK_COLS);
 *   - the launch as one item of the shared review list, kind 'launch' (lnfItem): approved, downloaded, downloaded again, undone and seen
 *     at Amazon as a whole, by Search Term Analysis's own code, which asks here for what it needs to know.
 *
 * WHAT AMAZON WANTS OF A NEW CAMPAIGN'S ROWS (its Sponsored Products bulk sheets):
 *   - it has no ID yet, so a text of our own stands in the Campaign ID and Ad Group ID columns, the same on every row of that
 *     campaign (its name is used); Amazon puts its own number there;
 *   - a name used once in the account, a start date that is not in the past (Amazon counts days in US Pacific time: a file made in
 *     India in the morning is uploaded "yesterday", so the start is tomorrow, US Pacific, or later), a daily budget, a bidding strategy;
 *   - a keyword of 10 words and 80 characters at most (STA.KW), in letters, digits and a few signs.
 * NOT PROVEN YET with a real upload: that is what the builder's test file is for (one small paused campaign).
 *
 * A LAUNCH, as the item keeps it (x.launch):
 *   { v: 1, goal: 'best', pk (the product: parent ASIN), prod (its name in the campaigns), state: 'paused' | 'enabled', start: 'YYYY-MM-DD',
 *     tgt (target ACoS %), test: true for the test file, camps: [{ n (name), bud (a day), bid (the ad group's default), skus: [SKU],
 *     asins: [ASIN], words: [{ t (keyword), bid, o, c, sp, s (what it did in the days it was judged on) }] }] }
 * Pure: nothing here reads the page. Main functions: lnfText, lnfName, lnfRows, lnfUndoRows, lnfItem, lnfSeen, lnfWordKeys, lnfMay. */

const LNF = {
  NAME: 120,            // Amazon takes 128 characters in a campaign's name; the last ones are kept free for " 2"
  MIN_BUD: 1,           // Amazon's lowest daily budget (USD); the builder's own rule is 5 (builder-calc.js)
  STRATEGY: 'Dynamic bids - down only',
  AG: 'Exact',          // the ad group's name
};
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
  const names = new Set(), words = new Set();
  for (const c of L.camps) {
    if (!c.n) return 'A campaign has no name.';
    if (names.has(c.n.toLowerCase())) return `Two campaigns are called "${c.n}".`;
    names.add(c.n.toLowerCase());
    if (!(c.skus || []).length) return `"${c.n}" has no SKU to advertise.`;
    if (!(c.words || []).length) return `"${c.n}" has no word.`;
    if (!(c.bud >= LNF.MIN_BUD)) return `"${c.n}" has no daily budget.`;
    for (const w of c.words) {
      const t = lnfText(w.t);
      if (!t) return 'A word has no letters.';
      if (t.split(' ').length > STA.KW.words || t.length > STA.KW.chars) return `"${t}" is too long for a keyword.`;
      if (!(w.bid >= STA.MIN_BID)) return `"${t}" has no bid.`;
      if (words.has(t.toLowerCase())) return `"${t}" is in it twice.`;
      words.add(t.toLowerCase());
    }
  }
  return '';
}
/** The rows of a launch: { rows: [{ column → value }] }, or { skip: why there is no file }. */
function lnfRows(L) {
  const bad = lnfWrong(L);
  if (bad) return { skip: bad };
  const P = 'Sponsored Products', start = lnfStart(L.start).replace(/-/g, ''), rows = [];
  L.camps.forEach(c => {
    const id = c.n, ag = c.n + ' - ad group', bids = c.words.map(w => w.bid);
    rows.push({ 'Product': P, 'Entity': 'Campaign', 'Operation': 'Create', 'Campaign ID': id, 'Campaign Name': c.n, 'Start Date': start, 'Targeting Type': 'Manual',
      'State': L.state === 'enabled' ? 'enabled' : 'paused', 'Daily Budget': staR2(c.bud), 'Bidding Strategy': LNF.STRATEGY });
    // (a paused campaign stops all in it, so its ad group, ads and keywords are on: one switch at Amazon starts it)
    rows.push({ 'Product': P, 'Entity': 'Ad Group', 'Operation': 'Create', 'Campaign ID': id, 'Ad Group ID': ag, 'Ad Group Name': LNF.AG, 'State': 'enabled',
      'Ad Group Default Bid': staR2(c.bid > 0 ? c.bid : Math.min(...bids)) });
    c.skus.forEach(sku => rows.push({ 'Product': P, 'Entity': 'Product Ad', 'Operation': 'Create', 'Campaign ID': id, 'Ad Group ID': ag, 'State': 'enabled', 'SKU': sku }));
    c.words.forEach(w => rows.push({ 'Product': P, 'Entity': 'Keyword', 'Operation': 'Create', 'Campaign ID': id, 'Ad Group ID': ag, 'State': 'enabled', 'Bid': staR2(w.bid),
      'Keyword Text': lnfText(w.t).toLowerCase(), 'Match Type': 'exact' }));
  });
  return { rows };
}
// What a launch holds, in one line: "6 new campaigns · 18 words · $54.00 a day".
function lnfSum(L) {
  const cs = (L && L.camps) || [], w = cs.reduce((t, c) => t + (c.words || []).length, 0);
  return { camps: cs.length, words: w, bud: staR2(cs.reduce((t, c) => t + (Number(c.bud) || 0), 0)) };
}
function lnfTxt(L) {
  const s = lnfSum(L);
  return `${s.camps} new campaign${s.camps === 1 ? '' : 's'} · ${s.words} word${s.words === 1 ? '' : 's'} · ${staMoney(s.bud)} a day`;
}
/** A launch as one new item of the review list. why: the figures it was made from, in words; ev: their sum { c, sp, o, s, win }. */
function lnfItem(brand, L, why, ev) {
  const all = L.camps.map(c => c.n);
  return staItem({ brand, type: 'launch', cn: all[0] || '', c: 0, sp: 0, o: 0, s: 0 }, 'launch',
    Object.assign({ term: L.prod || L.pk, target: L.pk, what: lnfTxt(L), why: why || '', launch: L }, ev ? { ev } : {}));
}
// The words a launch puts at Amazon, as Search Term Analysis compares words (staWordKey).
const lnfWordKeys = L => ((L && L.camps) || []).flatMap(c => (c.words || []).map(w => staWordKey(w.t)));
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
/** The reverse of a launch: its campaigns paused, by the IDs Amazon gave them. { rows } or { skip }. */
function lnfUndoRows(x, E) {
  const m = lnfByName(E), ids = ((x.launch && x.launch.camps) || []).map(c => m.get(staLow(c.n))).filter(Boolean).map(h => h[0]);
  if (!ids.length) return { skip: 'not in Amazon\'s record yet (its ID shows after the next read)' };
  return { rows: ids.map(id => ({ 'Product': 'Sponsored Products', 'Entity': 'Campaign', 'Operation': 'Update', 'Campaign ID': id, 'State': 'paused' })) };
}
// Its campaigns and words, for the review list's Details.
const lnfListHtml = L => `<ul class="pk-hist">${((L && L.camps) || []).map(c => `<li><b>${staEsc(c.n)}</b> · ${staMoney(c.bud)} a day<small>${(c.words || []).map(w => `${staEsc(w.t)} ${staMoney(w.bid)}`).join(' · ')}</small></li>`).join('')}</ul>`;
// One row of a new campaign in the bulk file's preview (a launch's, and Inventory Guard's "Create auto campaign"): its campaign, ad
// group, what it adds, and its bid or budget.
function lnfPreview(x, row) {
  const cp = row['Entity'] === 'Campaign';
  return { cn: row['Campaign Name'] || row['Campaign ID'], agn: cp ? '— (whole campaign)' : row['Ad Group Name'] || (x.kind === 'launch' ? LNF.AG : ''),
    what: cp ? `new campaign · starts ${staShortDay(String(row['Start Date']).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'))}` : row['Entity'] === 'Ad Group' ? 'new ad group' : row['SKU'] || row['Keyword Text'] || '',
    bid: cp ? staMoney(row['Daily Budget']) + ' a day' : row['Ad Group Default Bid'] != null ? staMoney(row['Ad Group Default Bid']) : row['Bid'] != null ? staMoney(row['Bid']) : '' };
}
