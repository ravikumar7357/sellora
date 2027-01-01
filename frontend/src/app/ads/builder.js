/* ================= ADS · CAMPAIGN BUILDER: new campaigns for a goal, as one file for Amazon (PR 20 and 21, 23 Dec 2026) =================
 * Screen: Advertising › Optimise › Campaign builder (tab 'cbuild', pane paneCbuild, address #cbuild), right under Campaigns: that page shows
 * what is running, this one makes new campaigns. Whoever has Search Term Analysis sees it (TAB_INHERIT, below): it shows that page's data.
 *
 * THREE TABS. Words: five boxes (Ready to launch, Find, Test, Win, Own brand) and under them the words of the box pressed, 25 a page, most
 * orders first. Build: a goal (CB_GOALS), one product, its sizes, the target ACoS and the budget on one side, the campaigns they make on the
 * other; every word, page, bid and budget can be changed. The person picks a goal, not a kind of campaign: what each goal makes is in
 * builder-calc.js (Best words) and builder-goals.js (New product, Own brand, Rivals). Launched: the drafts, what was launched and where it
 * stands, and the words that can be blocked in the old campaigns (ads/launched.js).
 *
 * TWO WAYS TO BUILD (31 Dec 2026; CB.way): Quick is the goals, as above. Full is a campaign set by hand, with every choice of Amazon's own form (ads/full.js); the words here, the drafts, the review
 * list and Launched are the same for both.
 *
 * NOTHING GOES TO AMAZON FROM HERE. The launch is one item of the shared review list (ads/launch-file.js): "Save draft" keeps it for the whole
 * team, on no list but this page's (cbDraftSave); "Send to review" leaves it there
 * waiting; "Download bulk file" keeps it there as downloaded and gives the file, which a person uploads in the Ads console. New campaigns
 * start paused unless the person says otherwise.
 * BOTH STAY OFF until the three checks are green (builder-calc.js cbChecks): 30 days of stock for every size, every size for sale and in
 * search (listing-rules.js lrShopOf, the one rule), no word with another exact keyword running in the brand or in another launch. A
 * launch approved later is checked again when its file is made (cbHold; one set by hand: lnfHold). Who may download: lnfMay.
 *
 * WHERE THE FIGURES COME FROM: Search Term Analysis's own model and load (staModel, staLoadSure; nothing new is read for the Words tab):
 * its search terms of the days picked, Amazon's record of keywords and campaigns (adEntities), its seasons and brand names, its target
 * ACoS (the brand's in Lists & settings, else CBC.TGT), its stock. Only the Build tab reads more: the listing statuses, titles and
 * pictures the Listing pages keep.
 *
 * OPENED FROM ANOTHER PAGE (PR 22): Search Term Analysis, Product Performance and Inventory Guard link here with a product, its words or its size filled in
 * (the address: #cbuild?tab=build&goal=&p=&w=&s=). What such an address opens, and the question when a build is on screen already: ads/builder-links.js.
 *
 * The page adds itself to the menu's lists here (TABS, TAB_TITLE, TAB_INHERIT, PK_PAGES): core/ stays as it is.
 * Main functions: ensureBuilder, renderBuilder, cbModel, cbGoalList (a goal's products), cbStart (a build begins), cbBuild (what it makes), cbLaunch,
 * cbDraftSave, cbDo, cbHold. */

/* ---------- the page joins the app ---------- */
TABS.push('cbuild');
TAB_TITLE.cbuild = 'Campaign builder';
TAB_INHERIT.cbuild = 'st';
PK_PAGES.cbuild = { t: 'Campaign builder', q: 'Which words deserve a campaign of their own?', soon: [],
  how: 'A word is one search term of one brand with at least one order in the days picked, all its campaigns together. '
    + `Ready to launch: ${CBC.ORDERS} orders and ${CBC.CLICKS} clicks, ACoS at or under the target (${CBC.TGT}% until one is set in Lists & settings), in season, and no exact keyword running in that brand. These words are also inside Find or Test. `
    + 'Find: an auto, broad or product ad found it. Test: a phrase keyword found it. Win: its own exact keyword is running. Own brand: your brand name is in it. '
    + `Best words: a word with ${CBC.OWN} or more orders gets its own exact campaign and the others share one. `
    + 'New product, for one with no ads running: an auto campaign and a phrase campaign, to find words that sell. The phrase words are what sells for your products of the same kind; each is blocked in the auto campaign from day 1, so every search has one place. '
    + `Own brand: an exact campaign with the searches that hold your brand's name, and one on your own product pages. Its target ACoS is ${CBC.OWN_TGT}%, Sellora's limit for your brand words. `
    + 'Rivals: one campaign that shows your ad on the product pages you name. '
    + 'The start bid is today\'s cost a click plus 20%, never more than the target ACoS allows. The budget is what the words cost a day now plus 20%, at least $5 a campaign. '
    + `The file can be downloaded when every size has ${CBC.COVER} days of stock and is for sale, and no word has another exact keyword running. `
    + `The old campaigns keep running: nothing is blocked there on day 1. Once a new exact keyword has ${LND.ORDERS} orders, Launched suggests a negative for that word in the old campaigns of the same product. `
    + 'A saved draft opens as it was saved: the same words and pages in the same campaigns, with the same budgets. A word or page of it that does not pass today is left out, with the reason; what passes today and did not then is listed under "New since saved", to add by hand. Start bids follow today\'s cost a click unless you typed them. '
    + `Launched lists the drafts everyone shares and every campaign made here. A new campaign is not judged in its first ${STA.AGE_DAYS} days. Nothing changes at Amazon until someone uploads the file.` };
$('tabCbuild').onclick = e => { navClick(e, () => showTab('cbuild')); };

// The goals a build can have: its words, its picture, what stands over its products.
const CB_GOALS = [{ k: 'best', t: 'Best words', s: 'Already sell', ic: 'ready', pick: 'Pick a product', none: 'No product has a word that is ready in these days.' },
  { k: 'new', t: 'New product', s: 'Find words that sell', ic: 'find', pick: 'Pick a product with no ads running', none: 'Every product with stock has ads running.' },
  { k: 'own', t: 'Own brand', s: 'Protect your name', ic: 'own', pick: 'Pick the product to show', none: 'No product here yet.' },
  { k: 'rivals', t: 'Rivals', s: 'On their pages', ic: 'aim', pick: 'Pick the product to show', none: 'No product here yet.' }];
const cbGoalOf = k => CB_GOALS.find(g => g.k === k) || CB_GOALS[0];
const CB_BOXES = [
  ['ready', 'Ready to launch', B => `${staMoney0(B.s)} of sales`, 'Sells well and has no exact keyword running. These words are also inside Find or Test.'],
  ['find', 'Find', () => 'auto or broad', 'Found by an auto, broad or product ad.'],
  ['test', 'Test', () => 'phrase', 'Found by a phrase keyword.'],
  ['win', 'Win', () => 'own exact keyword', 'Has its own exact keyword running.'],
  ['own', 'Own brand', () => 'your brand names', 'Has your brand name in it.'],
];
const CB_ICON = {
  ready: '<path d="M5 19l3.5-1L19 7.5 16.5 5 6 15.5zM14 7.5 16.5 10"/>', find: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/>',
  test: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3M7.5 15h9"/>', win: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5H4.5a3.5 3.5 0 0 0 3.5 4M16 5h3.5A3.5 3.5 0 0 1 16 9M12 13v4M8.5 20h7M10 20l.5-3h3l.5 3"/>',
  own: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>', aim: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2.5V6M12 18v3.5M2.5 12H6M18 12h3.5"/>', ok: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', no: '<path d="M7 7l10 10M17 7 7 17"/>', ask: '<path d="M12 7v6M12 16.5v.5"/>',
};
const cbIc = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${CB_ICON[k]}</svg>`;
const cbEsc = s => staEsc(s);
const cbFullOn = () => CB.way === 'full';
const cbGoalNow = () => (CB.b ? CB.b.goal : CB.goal);
const cbS = (n, one, many) => `${staInt(n)} ${n === 1 ? one : many || one + 's'}`;

// The page's state. sel: the words ticked; b: the build (cbNew), null before one begins; more: the Filters row is open; lm: the Build
// tab's own reads ('' not asked, 'busy', 'done'); done: what the last send or download left on the screen. link: what the address asks for, until it
// is opened; ask: the same while a build on screen stands in its way; note: what did not come along to the Words tab (ads/builder-links.js).
const CB_SORT = { k: 'o', d: -1 };
const CB = { brand: 'ALL', win: '30', tab: 'words', goal: 'best', box: 'ready', pf: '', q: '', kind: '', min: '', more: false, sort: Object.assign({}, CB_SORT), sel: new Set(), b: null, m: null, mKey: '', lm: '', way: 'quick', f: null, nc: 0, hold: false, busy: '', done: null, ready: false, link: null, ask: null, note: '' };
const cbBrands = () => (CB.brand === 'ALL' ? adBrands() : [CB.brand]);
const cbOpen = () => !!$('paneCbuild') && !$('paneCbuild').classList.contains('hide');
// A build: key brand|product; prod, tgt, sizes: null while Sellora's own choice stands; force / drop: words put in or taken out by hand; only: the words
// and pages picked for its goal (key → word or ASIN; null: Sellora's own choice, which follows the figures): ticked or linked ones of Best words, and what a
// draft of any goal was saved with; kept: the campaigns a draft was saved with, their budgets, and what else passed then (cbKept; null: no draft); sets: the
// only and kept of its other goals, for when the person goes back to one; bids,
// buds: typed ones; total: a budget typed for all campaigns; typed: words or pages added by hand; open: campaigns whose words are listed (null:
// the goal's own); left: the reason whose words are listed; id, up: the draft it was opened from or saved as, and when that was last saved.
const cbNew = (key, goal) => ({ key, goal: goal || 'best', id: '', up: 0, typed: [], prod: null, tgt: null, sizes: null, only: null, kept: null, sets: null, force: new Set(), drop: new Set(), bids: {}, buds: {}, total: null, state: 'paused', open: null, left: '', sz: false });
// The campaigns that are open when a build begins: the ones whose words are worth a look first.
const cbOpened = B => B.open || (B.open = new Set(['phrase', 'brand'].concat(B.goal === 'rivals' ? ['pages'] : [])));

/* ---------- the days ---------- */
const cbWin = () => (staWinOn(CB.win) ? CB.win : '30');
const cbLate = k => (k === '14' || k === '60') && !staWinOn(k) && ST.more !== 'done';
function cbMoreIn() { if (CB.hold) return; if (CB.win === '14' || CB.win === '60') renderBuilder(); else cbWinDraw(); }
async function cbMoreWait() {
  staMoreFor();
  CB.hold = true;
  if (staHave()) { staLoadScreen('cbuild'); cbWinDraw(); }
  await STA_MORE_P;
  CB.hold = false;
}
// The row of dates, as on Campaigns: the windows Amazon's search-term reports cover, the days on screen in words beside them.
function cbWinDraw() {
  const wait = CB.hold && !staWinOn(CB.win), on = wait ? CB.win : cbWin(), late = k => k === '14' || k === '60';
  const daysOf = k => (staWinOn(k) ? ['SP', 'CPC'].map(b => staTermsOf(b, k)).find(x => x && x.from) : null);
  $('cbWin').innerHTML = STA_WINS.map(w => {
    const k = w.k, can = staWinOn(k), ask = cbLate(k) && ST.more !== 'busy' && staHave(), D = daysOf(k);
    const days = D ? adsKit(() => pkChipDates(k === '30' ? 'settled' : 'calendar', D.from, D.to)) || '' : '';
    const why = can || ask ? '' : late(k) && ST.more === 'busy' ? 'loading…' : late(k) ? 'coming soon' : 'not read yet';
    return `<button type="button" class="segbtn${on === k ? ' on' : ''}" data-cbwin="${k}"${w.more ? ` data-more="${w.more}"` : ''} aria-pressed="${on === k}"${why ? ' disabled' : ''}>${w.t}${days}${why ? `<small>${why}</small>` : ''}</button>`;
  }).join('');
  const D = wait ? null : daysOf(on);
  adsKit(() => adsWhen('cbWhen', D && D.from, D && D.to, { note: D && adsFinalTxt(D.from, D.to) }));
}

/* ---------- the model: every word, once per load, window or change of the review list ---------- */
// Search Term Analysis's model of a window, kept by the window: a change of the review list changes none of the figures read from it here, and
// on a phone it takes a second to make.
const CB_STM = {};
function cbSta(win) {
  const bs = adBrands(), wx = (ST.wx || {})[staWinDef(win).st] || {}, key = [bs.join(), STS.stamp || 0, ST.at, (ST.set || {}).at, (ST.ent || {}).at, wx.at].join('|');
  if (CB_STM[win] && CB_STM[win].key === key) return CB_STM[win].S;
  const keep = STM, S = staModel(bs.length === 1 ? bs[0] : 'ALL', win);
  if (keep && keep !== S) STM = keep;                   // that page's own model is put back
  Object.keys(CB_STM).forEach(k => { if (k !== '30') delete CB_STM[k]; });   // (they are big: the one on screen and the 30 days, no more)
  CB_STM[win] = { key, S };
  return S;
}
function cbModel() {
  const win = cbWin(), bs = adBrands(), S = cbSta(win), me = cbFullOn() ? CB.f : CB.b, mine = me && me.id && lndDraft(me.id) ? me.id : '', key = [mine, ST_RL.stamp].join('|');
  if (CB.m && CB.m.S === S && CB.mKey === key) return CB.m;
  const M = cbFacts(S, win, bs, mine);
  bs.forEach(b => { M.paged[b] = cbPageMap(staEnt(b), cbPkOf(b, S.agInfo[b])); });
  M.words = cbWords({ rows: S.rows.filter(r => bs.includes(r.brand)), running: M.run, taken: M.taken, days: M.days, tgt: M.tgt, stale: M.stale });
  M.byKey = new Map(M.words.map(w => [w.k, w]));
  M.prods = cbProducts(M.words);
  M.pages = cbPages(S.rows, M.days);
  CB.sel = new Set([...CB.sel].filter(k => { const w = M.byKey.get(k); return w && !w.why; }));
  CB.m = M;
  CB.mKey = key;
  return M;
}
// What the words are judged by, and the products of some brands: the days, the exact keywords running, what is taken, the names in use, the targets. The
// links on the other pages (ads/builder-links.js) judge by the same. S: Search Term Analysis's model, or null (Inventory Guard asks about products only).
function cbFacts(S, win, bs, mine) {
  // (mine: the draft on screen, while it is one: once somebody sent it, its words are taken like any other's)
  // ads: the products with an ad running; had: those with an ad of any kind, and what their ads of the last 30 days cost and sold ({ sp, s }); skus: brand|ASIN → its SKUs; paged: brand → product → the pages its ads are on; lists: each goal's products
  const M = { S, win, days: {}, run: {}, stale: {}, taken: cbTaken(ST_RL.items.filter(x => !lndGone(x, staEnt(x && x.brand))), mine), top: new Map(), names: {}, nm: new Map(), fam: new Map(), ads: new Set(), had: new Map(), skus: new Map(), paged: {}, lists: {}, kinds: new Map(), listed: false };
  bs.forEach(b => {
    const H = (S && S.have[b]) || {}, n = H.from && H.to ? Math.round((Date.parse(H.to) - Date.parse(H.from)) / 864e5) + 1 : staWinN(win);
    M.days[b] = n > 0 ? n : staWinN(win);
    M.stale[b] = ((S && S.info[b]) || {}).stale || '';
    const E = staEnt(b);
    M.run[b] = cbRunning(E);
    M.names[b] = new Set((E ? Object.values(E.cp).map(c => staLow(c[0])) : []).concat(ST_RL.items.filter(x => x && x.kind === 'launch' && x.brand === b && x.status !== 'removed' && x.id !== mine).flatMap(x => x.launch.camps.map(c => staLow(c.n)))));
    // the products: their ASINs, and the one with the most ad orders (its title and picture stand for the product)
    const A = ST.ag[b] || {}, pm = A.parent || {}, o = new Map();
    (A.rows || []).forEach(x => {
      const pk = pm[x.a] || x.a, k = b + '|' + pk;
      cbPut(M, b, pk, x.a, x.sku);
      if (x.st === 'E') M.ads.add(k);
      const h = M.had.get(k) || M.had.set(k, { sp: 0, s: 0 }).get(k);
      h.sp += Number(x.sp) || 0;
      h.s += Number(x.s) || 0;
      const q = o.get(k) || o.set(k, new Map()).get(k);
      q.set(x.a, (q.get(x.a) || 0) + (x.o || 0));
    });
    o.forEach((q, k) => M.top.set(k, [...q].sort((p, z) => z[1] - p[1] || (p[0] < z[0] ? -1 : 1))[0][0]));
  });
  // each brand's target ACoS, for all its products
  const T = {};
  bs.forEach(b => { const x = staTgtOf(b); T[b] = x ? Math.round(x.tgt * 10) / 10 : CBC.TGT; });
  M.tgt = b => T[b] || CBC.TGT;
  return M;
}
// The product an ad group advertises: as Search Term Analysis read it (ai: its agInfo), else its first ASIN's.
function cbPkOf(b, ai) {
  const A = ST.ag[b] || {}, pm = A.parent || {};
  return ag => { const i = ai && ai.get(ag), a = (((A.groups || {})[ag] || {}).a || [])[0]; return i ? i.pk : a ? pm[a] || a : ''; };
}
// One size of a product: its ASIN in the family, its SKU beside it.
function cbPut(M, b, pk, a, sku) {
  const k = b + '|' + pk, s = b + '|' + a;
  (M.fam.get(k) || M.fam.set(k, new Set()).get(k)).add(a);
  const l = M.skus.get(s) || M.skus.set(s, new Set()).get(s);
  if (sku) l.add(sku);
}
// Every listing Listing Health knows, advertised or not: the Build tab needs them (a new product has no ads), the words do not. Once they are in.
function cbListings(M) {
  if (M.listed || !staTitlesIn()) return M;
  M.listed = true;
  M.lists = {};
  adBrands().forEach(b => {
    const pm = (ST.ag[b] || {}).parent || {};
    ((typeof HEALTH !== 'undefined' && HEALTH[b] && HEALTH[b].rows) || []).forEach(r => { const a = String(r.asin || '').toUpperCase(); if (a) cbPut(M, b, pm[a] || String(r.parent || a).toUpperCase(), a, r.sku); });
  });
  return M;
}
// A product's short name: Amazon's word for what it is (pxCatOf: "Napkin"), else the start of its title without the brand's name, else its ASIN.
function cbName(M, b, pk) {
  const k = b + '|' + pk;
  if (M.nm.has(k)) return M.nm.get(k);
  const as = [...(M.fam.get(k) || [])], cat = adsKit(() => pxCatOf({ key: pk, asins: as })) || '';
  let t = cat;
  if (!t) {
    t = staTitle(M.top.get(k) || pk) || staTitle(pk);
    (staSet(b).brandTerms || []).forEach(w => { if (w && staLow(t).startsWith(staLow(w) + ' ')) t = t.slice(String(w).length).trim(); });
    t = t.split(/,|\||–|—| - |\(/)[0].trim();
    if (t.length > 40) t = t.slice(0, 41).replace(/\s+\S*$/, '');
  }
  t = t || pk;
  M.nm.set(k, t);
  return t;
}

/* ---------- opening the page ---------- */
const cbFullB = () => cbFullOn() && CB.tab === 'build';      // the Full way is on screen
const cbQuery = () => ({ brand: CB.brand !== 'ALL' ? CB.brand : '', win: CB.win !== '30' ? CB.win : '', tab: CB.tab === 'words' ? '' : CB.tab, way: cbFullB() ? 'full' : '', goal: CB.tab === 'build' && !cbFullB() && cbGoalNow() !== 'best' ? cbGoalNow() : '', d: cbFullB() ? (CB.f ? CB.f.id : '') : CB.tab === 'build' && CB.b ? CB.b.id : '', box: CB.tab === 'words' && CB.box !== 'ready' ? CB.box : '',
  p: CB.tab === 'build' ? (CB.b && !cbFullB() ? CB.b.key : '') : CB.tab === 'words' ? CB.pf : '', w: CB.tab === 'words' ? cblTicks() : CB.tab === 'build' && !cbFullB() && CB.b && CB.b.lw ? CB.b.lw.join('\n') : '', s: CB.tab === 'build' && !cbFullB() && CB.b && CB.b.ls ? CB.b.ls.join() : '', q: CB.tab === 'words' ? CB.q : '', in: CB.kind, min: CB.min, sort: CB.sort.k !== CB_SORT.k || CB.sort.d !== CB_SORT.d ? CB.sort.k + (CB.sort.d > 0 ? '.up' : '') : '' });
function cbFromHash(reset) {
  const h = adsKit(() => pkHashGet('cbuild')) || {};
  if (reset || Object.keys(h).length) {
    CB.brand = ['SP', 'CPC'].includes(h.brand) ? h.brand : 'ALL';
    CB.win = STA_WINS.some(w => w.k === h.win) ? h.win : '30';
    CB.tab = ['build', 'launched'].includes(h.tab) ? h.tab : 'words';
    CB.goal = cbGoalOf(h.goal).k;
    if (h.way === 'full' || h.p || h.goal || h.w || h.from) CB.way = h.way === 'full' ? 'full' : 'quick';
    CB.box = CB_BOXES.some(b => b[0] === h.box) ? h.box : 'ready';
    const p = /^(SP|CPC)\|[A-Z0-9:]+$/i.test(h.p || '') ? (/\|ag:/i.test(h.p) ? h.p : h.p.toUpperCase()) : '';
    CB.pf = CB.tab === 'words' ? p : '';
    CB.link = cblRead(h, p, CB.win);   // a build, a draft or words: opened once the figures and the review list are read (cblIn)
    CB.q = h.q || '';
    CB.kind = CB_KINDS.some(k => k[0] === h.in) ? h.in : '';
    CB.min = Number(h.min) > 0 ? String(Math.round(Number(h.min))) : '';
    const s = /^(t|o|s|acos|cps|bid)(\.up)?$/.exec(h.sort || '');
    CB.sort = s ? { k: s[1], d: s[2] ? 1 : -1 } : Object.assign({}, CB_SORT);
  }
  if (adBrands().length === 1) CB.brand = adBrands()[0];
  $('cbBrand').value = CB.brand;
  $('cbQ').value = CB.q;
  $('cbMin').value = CB.min;
}
window.addEventListener('hashchange', () => {
  if (TAB_NOW !== 'cbuild' || !cbOpen() || String(location.hash || '').slice(1).split('?')[0] !== 'cbuild') return;
  cbFromHash(true);
  if (!CB.ready) return;
  if (CB.link && cbLate(CB.win)) cbMoreWait().then(() => { cblIn(true); renderBuilder(); });   // a link to 14 or 60 days that are not read yet
  cblIn();
  renderBuilder();
});
async function ensureBuilder() {
  cbWire();
  cbMsgFree();
  adsKit(() => applyBrandPicker('cbBrand'));
  Object.assign(CB, { link: null, ask: null });   // (a link that was never opened, or a question never answered, is not asked for by the next visit)
  cbFromHash(false);
  if (!CB.ready && typeof niteLoad === 'function') {
    cbNight();
    if (!staHave() && !ST.loadErr) renderBuilder();
    await niteAhead();                   // the night's words first, then the reports
  }
  const load = staLoadSure();            // started first: the page then draws "loading", not the last failure's error
  if (!staHave()) renderBuilder();
  await load.catch(e => { ST.loadErr = String((e && e.message) || e); });
  if (cbLate(CB.win)) await cbMoreWait();   // a link to 14 or 60 days: the page opens on it
  CB.ready = true;
  cblIn(true);
  LNDS.asked = false;
  renderBuilder();
  // the names of the products: their titles, and Amazon's product types when this browser has none yet, once the page has its figures
  adsSettled().then(() => staTitlesLoad()).then(() => (Object.keys(adsKit(() => pxCats()) || {}).length ? 0 : pxCatFill())).then(cbNames, () => { /* the ASINs stand alone */ });
}
const cbNames = () => { if (CB.m) CB.m.nm = new Map(); if (CB.ready && cbOpen()) renderBuilder(); };
// What only the Build tab needs: the listings' statuses, their pictures and sizes.
function cbReadMore() {
  if (CB.lm) return;
  CB.lm = 'busy';
  Promise.all([lmSettled(), staTitlesLoad(), pxImages()].map(p => Promise.resolve(p).catch(() => { /* the check says what is not known */ }))).then(() => pxCatFill()).catch(() => { /* names only */ })
    .then(() => { CB.lm = 'done'; cbNames(); });
}
// Something it shows has changed (the review list closed, newer data): drawn again.
function cbAfterChange() { if (CB.ready && cbOpen()) renderBuilder(); }
// Somebody else saved, sent or removed something: drawn again too, but never under the hands of a person typing.
function cbLive() {
  const at = document.activeElement, pane = $('paneCbuild');
  if (at && /^(INPUT|SELECT|TEXTAREA)$/.test(at.tagName || '') && pane.contains(at)) return;
  cbAfterChange();
}
let CB_NEWER_T = 0;
window.addEventListener('sellora-cache', e => {
  const n = e.detail && e.detail.name;
  if (!n || !STA_CACHES.includes(n) || TAB_NOW !== 'cbuild') return;
  clearTimeout(CB_NEWER_T);
  CB_NEWER_T = setTimeout(async () => {
    await new Promise(r => setTimeout(r, 1200));
    await staLoadSure().catch(() => false);
    cbAfterChange();
  }, 900);
});

/* ---------- drawing: the page ---------- */
function renderBuilder() {
  if (!$('paneCbuild') || adsLeft('cbuild')) return;
  const y0 = CB_NIGHT_ON ? cbBodyTop() : null;   // where the night's words stand, before anything is drawn anew (cbNightOver)
  $('cbBrand').value = CB.brand;
  cbWinDraw();
  adsKit(() => adsAsOfPaint('cbAsOf', cbBrands(), CB.brand));
  staRlBadge();
  const tabs = n => { $('cbTabs').innerHTML = [['words', 'Words'], ['build', 'Build'], ['launched', 'Launched']].map(([k, t]) => `<button type="button" class="segbtn${CB.tab === k ? ' on' : ''}" data-cbtab="${k}" aria-pressed="${CB.tab === k}">${t}${k === 'launched' && n ? `<span class="sta-n" title="Words that can be blocked in the old campaigns">${staInt(n)}</span>` : ''}</button>`).join(''); };
  tabs(0);
  if (!CB.ready && (STA_SURE || STA_LOADING || !ST.loadErr) && cbNightDraw()) return;
  if (CB_NIGHT_ON) { CB_NIGHT_ON = false; niteHold($('paneCbuild')); cbNightOver(y0); }
  if (!staHave()) {
    const busy = STA_SURE || STA_LOADING || !ST.loadErr;
    ['cbBoxes', 'cbTablePg', 'cbMsg'].forEach(id => { $(id).innerHTML = ''; });
    if (busy) staLoadScreen('cbuild'); else adsKit(() => adsLoadOff('cbuild'));
    $('cbBody').innerHTML = busy ? pkLoading('Loading the search terms and keywords…') : pkError(ST.loadErr, 'data-cbretry="1"');
    return;
  }
  adsKit(() => adsLoadOff('cbuild'));
  const M = cbModel(), bs = cbBrands(), words = M.words.filter(w => bs.includes(w.brand));
  if (CB.b && !adBrands().includes(CB.b.key.split('|')[0])) CB.b = null;
  $('cbMsg').innerHTML = bs.filter(b => M.stale[b]).map(b => `<span class="sta-bad">${staBrandName(b)}: ${cbEsc(M.stale[b])}. No word of it can be launched now.</span>`)
    .concat(bs.some(b => !M.run[b]) ? ['<span class="sta-bad">Amazon\'s list of keywords could not be read, so Win may miss words and nothing can be downloaded.</span>'] : []).join(' ');
  $('cbBoxes').innerHTML = cbBoxesHtml(cbBoxes(words), words.length);
  tabs(lndBlocks(M).filter(x => bs.includes(x.brand)).length);
  $('cbBoxes').classList.toggle('hide', cbFullB());
  $('cbWay').classList.toggle('hide', CB.tab !== 'build');
  $('cbWay').innerHTML = [['quick', 'Quick', 'Pick a goal, and Sellora fills it in'], ['full', 'Full', 'Every choice of Amazon\'s form, by hand']].map(([k, t, s]) => `<button type="button" class="segbtn${CB.way === k ? ' on' : ''}" data-cbway="${k}" aria-pressed="${CB.way === k}" title="${s}">${t}</button>`).join('');
  $('cbTools').classList.toggle('hide', CB.tab !== 'words');
  $('cbMore').classList.toggle('hide', CB.tab !== 'words' || !CB.more);
  if (CB.tab === 'build') { cbReadMore(); cbBuildDraw(); } else if (CB.tab === 'launched') lndDraw(M); else cbWordsDraw(M, words);
  $('paneCbuild').classList.toggle('cb-isfull', cbFullB() && FU.on);
  $('cbToFull').classList.toggle('hide', !(CB.tab === 'build' && !cbFullOn() && CB.nc));
  $('cbToFull').textContent = CB.nc > 1 ? `Open these ${CB.nc} in Full` : 'Open it in Full';
  $('cbCopy').classList.toggle('hide', !(cbFullB() && FU.on));
  $('cbCopy').setAttribute('aria-expanded', String(!!FU.cop));
  $('cbAgain').classList.toggle('hide', !(CB.tab === 'build' && (CB.done || (cbFullOn() ? CB.f && fuHeld(CB.f) : CB.b))));
  $('cbAgain').textContent = cbFullB() && FU.sure ? 'Yes, start again' : 'Start again';
  if (CB.b && !CB.link && !CB.b.own) CB.b.win = CB.win;   // the days the build on screen counts (own: its own, while the Words tab shows a link's words in others)
  if (!CB.link && !(CB.ask && CB.tab === 'build')) adsKit(() => pkHashSet('cbuild', cbQuery()));   // (a link still to be opened stays in the address)
}
/* THE NIGHT'S WORDS (night-list.js), while the figures are read: the boxes and Ready to launch as the server made them last night, less the words a launch or the
 * review list has by now. To look at: ticks and Build come with the figures, a moment later. The other boxes list their words then too. */
let CB_NIGHT = false;      // the night's words and the review list are in
let CB_NIGHT_ON = false;   // … and stand on the screen
// The figures are in and the line "Reading last night's figures…" goes: the words under it stay where they stand, so nobody about to tap one taps another
// (they jumped up 57 px on a phone). cbNightOver keeps the line's place, then fits it: Advertising's layer draws after the page (the row under the bar loses
// its margin when it is empty; on a phone the line of the dates comes in), and each time something over the words has changed, the place is set so that the
// words are back where they stood (y0), before the screen is painted. It watches for a second and a half; the place itself stays until the page changes under
// the person's own hand anyway: other days, another brand, tab or box, or the next visit (cbMsgFree).
let CB_HELD = null;
const cbBodyTop = () => { const e = $('cbBody'); return e && e.getBoundingClientRect ? e.getBoundingClientRect().top + (typeof scrollY === 'number' ? scrollY : 0) : null; };
function cbNightOver(y0) {
  const el = $('cbMsg'), h = el.offsetHeight;
  if (!(h > 0) || y0 == null || typeof MutationObserver !== 'function') return;
  el.style.minHeight = h + 'px';
  const fit = () => { const d = y0 - cbBodyTop(); if (el.style.minHeight && Math.abs(d) >= 0.5) el.style.minHeight = Math.max(0, parseFloat(el.style.minHeight) + d) + 'px'; };
  cbHeldOff();
  const mo = new MutationObserver(fit);
  mo.observe($('paneCbuild').parentNode, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  CB_HELD = { mo, t: setTimeout(cbHeldOff, 1500) };
}
function cbHeldOff() { if (CB_HELD) { CB_HELD.mo.disconnect(); clearTimeout(CB_HELD.t); CB_HELD = null; } }
function cbMsgFree() { cbHeldOff(); const el = $('cbMsg'); if (el.style.minHeight) el.style.minHeight = ''; }
function cbNight() {
  const list = async () => { for (let i = 0; i < 60 && !ST_RL.stamp; i++) await new Promise(r => setTimeout(r, 200)); };   // (the load reads it, beside the reports)
  Promise.all([niteLoad('words'), atgLoad(), list()]).then(() => { CB_NIGHT = !!ST_RL.stamp; if (CB_NIGHT && !CB.ready && cbOpen()) renderBuilder(); });
}
function cbNightDraw() {
  const bs = cbBrands(), N = CB_NIGHT && atgReady() && CB.tab === 'words' && CB.win === '30' ? niteWords(bs, cbTaken(ST_RL.items)) : null;
  if (!N) return false;
  CB_NIGHT_ON = true;
  // the product picked in the address has no ready word: it stays picked, with none (whether there is such a product, the figures say)
  if (CB.pf && !N.M.prods.some(p => p.key === CB.pf)) N.M.prods.push({ key: CB.pf, brand: CB.pf.split('|')[0], pk: CB.pf.slice(CB.pf.indexOf('|') + 1), n: 0 });
  adsKit(() => adsLoadOff('cbuild'));
  $('cbMsg').textContent = `Reading last night's figures… These are the words of ${mkDay(N.when)}, ${new Date(N.when).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.`;
  $('cbBoxes').innerHTML = cbBoxesHtml(N.B, N.all);
  $('cbTools').classList.remove('hide');
  $('cbMore').classList.toggle('hide', !CB.more);
  ['cbAgain', 'cbToFull', 'cbCopy'].forEach(id => $(id).classList.add('hide'));
  if (CB.box === 'ready') {
    cbWordsDraw(N.M, N.words);
    $('cbBody').querySelectorAll('[data-cbgo], [data-cbtick], [data-cball]').forEach(x => { x.disabled = true; });
  } else { $('cbBody').innerHTML = pkLoading('Loading the search terms and keywords…'); $('cbTablePg').innerHTML = ''; }
  return true;
}
function cbBoxesHtml(B, all) {
  return `<div class="adx-boxes cb-boxes">${CB_BOXES.map(([k, t, sub, tip]) => {
    const on = CB.tab === 'words' && CB.box === k;
    return `<button type="button" class="adx-box cb-${k}${on ? ' on' : ''}" data-cbbox="${k}" aria-pressed="${on}"><span class="adx-l"><span class="adx-ic">${cbIc(k)}</span><span class="adx-lt">${t}</span><span class="adx-i" title="${cbEsc(tip)}">i</span></span>`
      + `<span class="adx-v"><b>${staInt(B[k].n)}</b></span><span class="adx-note">${sub(B[k])}</span>`
      + `<span class="bud-bar" role="img" aria-label="${cbEsc(`${staInt(B[k].n)} of ${staInt(all)} words with an order`)}"><i style="width:${all ? Math.max(1, B[k].n / all * 100).toFixed(1) : 0}%"></i></span></button>`;
  }).join('')}</div>`;
}

/* ---------- drawing: the Words tab ---------- */
const CB_KINDS = [['Auto', 'Auto'], ['Broad', 'Broad'], ['Phrase', 'Phrase'], ['Exact', 'Exact'], ['Product', 'Product ad']];
// What found a word: "Broad, auto"; "Exact, not running now" for one whose exact keyword stopped.
function cbKindTxt(w) {
  const l = w.kinds.map(k => (k === 'Exact' && w.offx ? 'exact, not running now' : k === 'Product' ? 'product ad' : k.toLowerCase())), t = l.join(', ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
function cbList(M, words) {
  const q = CB.q.toLowerCase().trim(), key = q ? staWordKey(q) : '', k = CB.sort.k, min = Number(CB.min) || 0;
  const val = w => (k === 'bid' ? (w.why ? null : cbBid(w, w.lift || w.tgt)) : w[k]);
  const hit = w => w.t.includes(q) || (key && w.key.includes(key)) || w.pk.toLowerCase().includes(q) || cbName(M, w.brand, w.pk).toLowerCase().includes(q)
    || (q.length > 5 && [...(M.fam.get(w.brand + '|' + w.pk) || [])].some(a => a.toLowerCase().includes(q)));
  return words.filter(w => (CB.box === 'ready' ? !w.why : w.box === CB.box) && (!CB.pf || w.brand + '|' + w.pk === CB.pf) && (!CB.kind || w.kinds.includes(CB.kind)) && w.o >= min && (!q || hit(w)))
    .sort((a, z) => pkSortCmp(val(a), val(z), CB.sort.d) || cbByOrders(a, z));
}
const CB_COLS = [['t', 'Word', 'Sort by word'], ['', 'Found in', 'The kinds of keyword or ad that brought it, most orders first'], ['o', 'Orders', ''], ['s', 'Sales', ''], ['acos', 'ACoS', 'Ad spend ÷ sales'],
  ['cps', 'Campaigns now', 'In how many campaigns it was found'], ['bid', 'Start bid', 'Today\'s cost a click plus 20%, never more than the target ACoS allows'], ['', 'Next step', '']];
// A phone has no headings to press: the same sorting as a list, in Filters.
const CB_SORTS = [['o', 'Most orders'], ['s', 'Most sales'], ['acos.up', 'Lowest ACoS'], ['bid', 'Highest start bid'], ['t.up', 'Word, A to Z']];
function cbWordsDraw(M, words) {
  const pf = $('cbPf'), P = M.prods.filter(p => cbBrands().includes(p.brand) && p.n);
  if (CB.pf && !P.some(p => p.key === CB.pf) && !M.prods.some(p => p.key === CB.pf)) CB.pf = '';
  const opt = p => `<option value="${cbEsc(p.key)}">${cbEsc(cbName(M, p.brand, p.pk))} · ${cbEsc(p.pk)} (${staInt(p.n)})</option>`;
  pf.innerHTML = '<option value="">Any product</option>' + (CB.pf && !P.some(p => p.key === CB.pf) ? [M.prods.find(p => p.key === CB.pf)] : []).concat(P).map(opt).join('');
  pf.value = CB.pf;
  const nf = (CB.kind ? 1 : 0) + (CB.min ? 1 : 0);
  $('cbFilt').innerHTML = `Filters${nf ? ` <span class="sta-n">${nf}</span>` : ''}`;
  $('cbFilt').setAttribute('aria-expanded', String(CB.more));
  $('cbSort').innerHTML = CB_SORTS.map(([k, t]) => `<option value="${k}">${t}</option>`).join('');
  $('cbSort').value = CB.sort.k + (CB.sort.d > 0 ? '.up' : '');
  $('cbKind').innerHTML = [['', 'All']].concat(CB_KINDS).map(([k, t]) => `<button type="button" class="segbtn${CB.kind === k ? ' on' : ''}" data-cbkind="${k}" aria-pressed="${CB.kind === k}">${t}</button>`).join('');
  const list = cbList(M, words), pg = adsPage('cbTable', list.length, [CB.brand, CB.win, CB.box, CB.pf, CB.q, CB.kind, CB.min, CB.sort]);
  const ready = CB.box === 'ready', shown = list.slice(pg.from, pg.to);
  const th = ([k, t, tip]) => {
    const on = k && CB.sort.k === k, num = !['t', ''].includes(k);
    return `<th class="${num ? 'num' : ''}${k ? ' camps-sort' : ''}${on ? ' on' : ''}"${k ? ` aria-sort="${on ? (CB.sort.d > 0 ? 'ascending' : 'descending') : 'none'}"` : ''}${tip ? ` title="${cbEsc(tip)}"` : ''}>`
      + (k ? `<button type="button" class="camps-sortbtn" data-cbsort="${k}">${t}${on ? (CB.sort.d > 0 ? ' ▲' : ' ▼') : ''}</button>` : t) + '</th>';
  };
  const row = w => {
    const on = CB.sel.has(w.k), y = cbWhyOf(w.why), can = !w.why || CB_SOFT.includes(w.why);
    return `<tr class="cb-row${on ? ' on' : ''}"><td class="cb-tick">${w.why ? '' : `<input type="checkbox" class="sta-cb" data-cbtick="${cbEsc(w.k)}"${on ? ' checked' : ''} aria-label="Pick ${cbEsc(w.t)}">`}</td>`
      + `<td class="cb-w"><b>${cbEsc(w.t)}</b><small>${cbEsc(cbName(M, w.brand, w.pk))} · ${staBrandName(w.brand)}</small></td><td class="cb-f" data-l="Found in">${cbKindTxt(w)}</td>`
      + `<td class="num" data-l="Orders"><b>${staInt(w.o)}</b></td><td class="num" data-l="Sales">${staMoney0(w.s)}</td><td class="num" data-l="ACoS"><span class="${w.acos == null ? '' : w.acos <= w.tgt ? 'cb-good' : 'cb-over'}">${staPct(w.acos)}</span></td>`
      + `<td class="num" data-l="Campaigns now">${staInt(w.cps)}</td><td class="num" data-l="Start bid">${w.why ? '—' : staMoney(cbBid(w, w.lift || w.tgt))}</td>`
      + `<td class="cb-next">${w.why ? `<span class="cb-why" title="${cbEsc(y[2])}">${y[1]}</span>` : ''}${can ? `<button type="button" class="sta-btn sm" data-cbgo="${cbEsc(w.k)}" aria-label="Build with ${cbEsc(w.t)}">Build</button>` : ''}</td></tr>`;
  };
  const all = shown.filter(w => !w.why), allOn = !!all.length && all.every(w => CB.sel.has(w.k)), off = CB.q || CB.pf || CB.kind || CB.min;
  const none = off ? pkEmpty('No word matches these filters.', '<button type="button" class="sta-btn sm" data-cbclear="1">Show all words</button>')
    : pkEmpty(ready ? 'No word is ready in these days.' : 'No word here in these days.');
  $('cbBody').innerHTML = cblNoteHtml(CB.note) + cbSelHtml(M) + `<div class="sta-wrap cb-wrap"><table id="cbTable" class="xl cb-words"><thead><tr><th class="cb-tick">${all.length ? `<input type="checkbox" class="sta-cb" data-cball="1"${allOn ? ' checked' : ''} aria-label="Pick every ready word on this page">` : ''}</th>${CB_COLS.map(th).join('')}</tr></thead>`
    + `<tbody>${shown.map(row).join('') || `<tr class="cb-none"><td colspan="9">${none}</td></tr>`}</tbody></table></div>`
    + `<p class="cb-rule">${cbRuleTxt(words)}</p>`;
  adsPager('cbTable', list.length, 'words', renderBuilder);
}
// What the box on screen holds, in one line under the table.
function cbRuleTxt(words) {
  if (CB.box !== 'ready') return cbEsc(CB_BOXES.find(b => b[0] === CB.box)[3]) + ' At least one order.';
  const t = [...new Set(words.filter(w => !w.why).map(w => w.tgt))];
  return `${CBC.ORDERS} orders, ${CBC.CLICKS} clicks, ACoS ${t.length === 1 ? `${t[0]}% or less` : t.length ? 'at or under each brand\'s target' : `${CBC.TGT}% or less`}, in season, no exact keyword running.`;
}
// The words ticked, by product: a build is always one product.
function cbSelHtml(M) {
  if (!CB.sel.size) return '';
  const by = new Map();
  CB.sel.forEach(k => { const w = M.byKey.get(k), p = w.brand + '|' + w.pk; by.set(p, (by.get(p) || 0) + 1); });
  const ps = [...by].sort((a, b) => b[1] - a[1]);
  return `<div class="cb-sel" role="status"><b>${cbS(CB.sel.size, 'word')} picked</b>${ps.slice(0, 4).map(([p, n]) => `<button type="button" class="sta-btn sm cb-lime" data-cbpick="${cbEsc(p)}">Build ${cbEsc(cbName(M, ...p.split('|')))}${ps.length > 1 ? ` (${n})` : ''}</button>`).join('')}`
    + `${ps.length > 4 ? `<span class="cb-dim">and ${cbS(ps.length - 4, 'more product')}</span>` : ''}<button type="button" class="sta-linkbtn" data-cbunpick="1">Clear</button></div>`;
}

/* ---------- a goal's products ---------- */
const cbPer = a => { try { return (ADSX.lines(a) || {}).perDay || 0; } catch (e) { return 0; } };
// Units of a SKU as Inventory Guard counts them: in stock, and on their way between Amazon's warehouses (FC transfer) where that is known; null: no record.
const cbUnits = (b, sku) => { const m = (CP.stock || {})[b], fc = ((CP.rsv || {})[b] || {})[sku]; return m && Object.prototype.hasOwnProperty.call(m, sku) ? (Number(m[sku]) || 0) + (Number((fc || [])[0]) || 0) : null; };
const cbFam = (M, b, pk) => [...(M.fam.get(b + '|' + pk) || [])];
const cbFamUnits = (M, b, pk) => cbFam(M, b, pk).reduce((t, a) => t + Math.max(0, ...[...(M.skus.get(b + '|' + a) || [])].map(k => cbUnits(b, k) || 0)), 0);
/** The products a goal can be built for, the best to begin with first: [{ key, brand, pk, n, s, note: 'what stands beside its name', sold }]. Best words: those with
 *  a word that sold 3 times. New product: no ad running, and stock. Own brand and Rivals: every product that sells or has ads. */
function cbGoalList(M, goal) {
  if (M.lists[goal]) return M.lists[goal];
  if (goal === 'best') return (M.lists.best = M.prods.filter(p => p.n || p.sold).map(p => Object.assign(p, { note: cbS(p.n, 'word'), sub: staMoney0(p.s) })));
  cbListings(M);
  cbPace();
  const own = new Map(), out = [];
  if (goal === 'own') M.words.forEach(w => { if (w.box === 'own' && !w.run) w.fams.forEach((f, pk) => { const k = w.brand + '|' + pk, x = own.get(k) || own.set(k, { n: 0, s: 0 }).get(k); x.n++; x.s += f.s; }); });
  if (goal === 'rivals') M.pages.forEach((m, k) => { const l = [...m.values()].filter(p => p.who === 'comp' && p.o > 0); if (l.length) own.set(k, { n: l.length, s: l.reduce((t, p) => t + p.s, 0) }); });
  M.fam.forEach((as, key) => {
    const [brand, pk] = key.split('|'), ads = M.ads.has(key), per = [...as].reduce((t, a) => t + cbPer(a), 0), x = own.get(key) || { n: 0, s: 0 };
    if (goal === 'new') {
      const u = ads ? 0 : cbFamUnits(M, brand, pk);
      if (u > 0) out.push({ key, brand, pk, n: u, s: 0, per, note: staInt(u), sub: M.had.has(key) ? 'in stock, its ads are off' : 'in stock' });
    } else if (ads || per > 0) out.push({ key, brand, pk, n: x.n, s: x.s, per, note: x.n ? cbS(x.n, goal === 'own' ? 'word' : 'page') : '', sub: x.n ? staMoney0(x.s) : '' });
  });
  return (M.lists[goal] = out.sort((p, q) => q.s - p.s || q.per - p.per || q.n - p.n || (p.key < q.key ? -1 : 1)));
}
// What kind of product it is: Amazon's word for it, and the product types Search Term Analysis knows that its titles name.
function cbKindOf(M, b, pk) {
  const k = b + '|' + pk;
  if (M.kinds.has(k)) return M.kinds.get(k);
  const as = cbFam(M, b, pk), text = staKey([M.top.get(k) || pk, pk].concat(as.slice(0, 5)).map(staTitle).join(' ')), types = STA_TYPES.filter(t => text.includes(staKey(t)));
  const v = { cat: adsKit(() => pxCatOf({ key: pk, asins: as })) || '', types };
  M.kinds.set(k, v);
  return v;
}
// Two products of the same kind: Amazon's word for both, or while one has none, a type both titles name.
function cbLike(M, b, pk) {
  const me = cbKindOf(M, b, pk);
  return other => { if (other === pk) return true; const x = cbKindOf(M, b, other); return me.cat && x.cat ? me.cat === x.cat : me.types.some(t => x.types.includes(t)); };
}
// Your own pages for a product's ad: its own best sellers, then the brand's other best sellers, then the rest of its own.
function cbOwnPages(M, b, pk) {
  const by = l => l.map(a => [a, cbPer(a)]).sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : 1)), mine = by(cbFam(M, b, pk)), sold = mine.filter(x => x[1] > 0), F = (sold.length ? sold : mine).map(x => x[0]);
  const other = [];
  M.fam.forEach((as, k) => { if (k.startsWith(b + '|') && k !== b + '|' + pk) other.push(...as); });
  const first = F.slice(0, CBC.PAGES / 2);
  return first.concat(by([...new Set(other)]).filter(x => x[1] > 0).slice(0, CBC.PAGES - first.length).map(x => x[0]), F.slice(first.length, CBC.PAGES));
}
const cbIsOwn = (M, b, a) => M.skus.has(b + '|' + a) || !!(M.S.protect[b] && M.S.protect[b].own.has(a.toLowerCase()));

/* ---------- a build ---------- */
// It begins on a product. force: a word to take in whatever the softer rules say; only: the words ticked (its other ready words stay out, now and later); goal: none, the goal Best words.
function cbStart(key, force, only, goal) {
  const B = CB.b = cbNew(key, goal), M = cbModel(), [b, pk] = key.split('|');
  if (force) B.force.add(force);
  if (only && only.length && B.goal === 'best') {
    B.only = new Map(only.map(k => [k, (M.byKey.get(k) || { t: k.slice(k.indexOf('|') + 1) }).t]));
    B.lw = [...B.only].map(([k, t]) => k.slice(0, k.indexOf('|') + 1) + t);      // (in the address too: a reload keeps to them)
  }
  Object.assign(CB, { goal: B.goal, done: null, tab: 'build', way: 'quick', ask: null, note: '' });
  renderBuilder();
  cbUpTop();
}
function cbUpTop() {
  const el = $('cbTabs');
  if (el && el.getBoundingClientRect && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
}
// Another goal: the same product when the goal can be built for it, its sizes and name kept; else the goal's products to pick from. The picked words and
// pages belong to the goal they were picked for: they wait there (sets), and are back when the person comes back to it.
function cbGoal(goal) {
  const B = CB.b, M = cbModel();
  if (cbGoalNow() === goal) return;
  CB.goal = goal;
  if (!B) return;
  const can = cbGoalList(M, goal).some(p => p.key === B.key), sets = Object.assign({}, B.sets, { [B.goal]: { only: B.only, kept: B.kept } }), mine = sets[goal] || {};
  CB.b = can ? Object.assign(cbNew(B.key, goal), { id: B.id, up: B.up, prod: B.prod, sizes: B.sizes, state: B.state, sz: B.sz, only: mine.only || null, kept: mine.kept || null, sets, lw: B.lw }) : null;
}
// Words or pages typed by hand: into the build, or why not.
function cbType(text) {
  const B = CB.b, M = cbModel(), b = B.key.split('|')[0], had = new Set(B.typed), say = [];
  const list = B.goal === 'rivals' ? cbAsins(text) : String(text || '').split(/[\n,;]+/).map(t => lnfText(t).toLowerCase()).filter(Boolean);
  if (!list.length) return B.goal === 'rivals' ? 'There is no ASIN in it. An ASIN looks like B0ABCDEFGH; a link to the product page works too.' : '';
  list.forEach(t => {
    if (B.goal === 'rivals') { B.drop.delete('a:' + t); if (!had.has(t)) B.typed.push(t); return; }
    if (t.split(' ').length > STA.KW.words || t.length > STA.KW.chars) { say.push(`"${t}" is too long for a keyword.`); return; }
    if (B.goal === 'own' && M.S.protect[b] && !M.S.protect[b].isBrand(t)) { say.push(`"${t}" does not hold your brand's name.`); return; }
    const k = b + '|' + staWordKey(t);
    B.drop.delete(k);
    B.force.add(k);
    if (!had.has(t)) B.typed.push(t);
  });
  // one that a hard rule keeps out says which
  const X = cbBuild(M), mine = new Set(list.map(t => (B.goal === 'rivals' ? 'a:' + t : b + '|' + staWordKey(t))));
  X.out.forEach(o => { if (mine.has(o.w.k)) say.push(`${o.w.a || `"${o.w.t}"`}: ${cbWhyOf(o.why)[2]}`); });
  return say.slice(0, 3).join(' ');
}
const cbStockAge = b => { const d = (CP.stockAt || {})[b]; return d instanceof Date && !isNaN(d) ? Math.max(0, Math.floor((Date.now() - d) / 864e5)) : null; };
// Units a day (ADSX.lines) from the weeks as they are now, not as they were when the page last asked.
const cbPace = () => { try { ADSX.paceFresh(); } catch (e) { /* not there: days of stock not known */ } };
// The SKU of an ASIN that holds the most stock ('' when none is known).
const cbSkuOf = (M, b, a) => { const u = s => { const n = cbUnits(b, s); return n == null ? -1 : n; }; return [...(M.skus.get(b + '|' + a) || [])].sort((p, q) => u(q) - u(p))[0] || ''; };
// One size: its name, its stock in units and days, whether shoppers can buy it. age: the days since the stock was read.
function cbSizeOf(b, a, sku, age) {
  const per = cbPer(a);
  let m = null;
  try { m = sku ? lmGet(sku, b) : null; } catch (e) { m = null; }
  const u = sku ? cbUnits(b, sku) : null, shop = m ? lrShopOf({ st: m.as, iss: m.iss, qty: u, brand: b, sku }) : { k: 'unk', why: '' };
  const va = (m && m.va) || {}, size = adsKit(() => pxSize(a)) || [va.color, va.size].map(v => { const x = Array.isArray(v) ? v[0] : v; return String((x && typeof x === 'object' ? x.value : x) || '').trim(); }).filter(Boolean).join(' · ');
  return { asin: a, sku, name: size || sku || a, per, units: u, days: cbCover(u, per, age), shop: shop.k, shopWhy: shop.why };
}
// The sizes of a product: every ASIN of the family that Sellora knows, the best sellers first, each with the SKU that holds the most stock, its days
// of stock and whether shoppers can buy it.
function cbSizes(M, b, pk) {
  cbPace();
  cbListings(M);
  const age = cbStockAge(b), adO = new Map();
  ((ST.ag[b] || {}).rows || []).forEach(x => adO.set(x.a, (adO.get(x.a) || 0) + (x.o || 0)));
  return cbFam(M, b, pk).map(a => Object.assign(cbSizeOf(b, a, cbSkuOf(M, b, a), age), { o: adO.get(a) || 0 })).filter(x => x.sku).sort((p, q) => q.per - p.per || q.o - p.o || (q.per || q.o ? 0 : (q.units || 0) - (p.units || 0)) || (p.asin < q.asin ? -1 : 1));
}
// Has a new product sold nothing yet, its days of stock are not known; then a size needs this many units: Inventory Guard's "Ready to advertise". Only while the weekly
// sales are read: without them "sold nothing" is not known either.
const cbQuiet = (goal, b) => (goal === 'new' && typeof WEEKLY !== 'undefined' && Object.keys(WEEKLY.rows || {}).length ? { min: igSet(b).ready } : null);
// Sellora's own pick: the best-selling sizes that pass both checks (a listing still being read is not held against a size).
function cbSizePick(sizes, quiet) {
  const ok = sizes.filter(x => (x.days != null ? x.days >= CBC.COVER : !!quiet && x.units >= quiet.min) && (x.shop === 'ok' || (x.shop === 'unk' && CB.lm !== 'done')));
  return new Set((ok.length ? ok : sizes).slice(0, CBC.SIZES).map(x => x.asin));
}
/** What the build on screen makes: { B, goal, brand, pk, tgt, src, prod, words, pages, out: [{ w (a word or a page), why }], sizes, on (the sizes in it), camps, checks, ok, day, bud }. */
function cbBuild(M) {
  const B = CB.b;
  if (!B) return null;
  const i = B.key.indexOf('|'), brand = B.key.slice(0, i), pk = B.key.slice(i + 1), goal = B.goal, tgt = B.tgt || (goal === 'own' ? CBC.OWN_TGT : M.tgt(brand));
  const quiet = cbQuiet(goal, brand), sizes = cbSizes(M, brand, pk), on = B.sizes || cbSizePick(sizes, quiet), S = sizes.filter(x => on.has(x.asin)), prod = B.prod != null ? B.prod : cbName(M, brand, pk);
  const base = { prod: lnfText(prod) || pk, asin: pk, tgt, roof: B.tgt ? 0 : cbRoof(brand, tgt), taken: M.names[brand], bids: B.bids, buds: B.buds, total: B.total, kept: B.kept }, paged = M.paged[brand].get(pk);
  let words = [], pages = [], out = [], camps;
  if (goal === 'best') {
    const pick = cbPick(M.words, brand, pk, tgt, B.force, B.drop, B.only);
    words = pick.in;
    out = pick.out;
    camps = cbCamps(Object.assign({ words }, base));
  } else {
    const like = cbLike(M, brand, pk), P = M.S.protect[brand] || null, set = igSet(brand), all = { goal, words: M.words, brand, pk, tgt, running: M.run[brand], taken: M.taken, typed: B.typed, force: B.force, drop: B.drop, only: B.only };
    const w = goal === 'new' ? cbIdeas(Object.assign({ like, types: cbKindOf(M, brand, pk).types.concat(staSet(brand).productWords || []).filter(t => cbTokens(t).length >= CBC.PHRASE[0]) }, all))
      : goal === 'own' ? cbOwnWords(Object.assign({ names: staSet(brand).brandTerms || [] }, all)) : { in: [], out: [] };
    const p = goal === 'new' ? { in: [], out: [] } : cbPickPages(Object.assign({}, all, { seen: M.pages.get(B.key) || new Map(), mine: goal === 'own' ? cbOwnPages(M, brand, pk) : [], paged,
      isOwn: a => cbIsOwn(M, brand, a), isSister: a => cbIsOwn(M, brand === 'SP' ? 'CPC' : 'SP', a) || !!(P && P.sister.has(a.toLowerCase())) }));
    words = w.in;
    pages = p.in;
    out = w.out.concat(p.out);
    camps = cbMake(Object.assign({ start: cbStart0(M.S.tgAll, brand, like, tgt, set.bid, base.roof) }, base), cbPlans(goal, words, pages, set.budget));
  }
  cbNewer(out, B.kept, B.drop);      // in a saved draft: what passes today and did not then stands apart
  const checks = cbChecks({ goal, pk, sizes: S, stockAge: cbStockAge(brand), reading: CB.lm !== 'done', camps, running: M.run[brand], taken: M.taken, brand, paged, quiet });
  return { B, goal, brand, pk, tgt, src: B.tgt ? 'you' : goal === 'own' ? 'own' : staTgtOf(brand) ? 'list' : '', prod, words, pages, out, sizes, on: S, camps, checks, ok: checks.every(c => c.ok === true),
    day: camps.reduce((t, c) => t + c.day, 0), bud: staR2(camps.reduce((t, c) => t + c.bud, 0)) };
}

/* ---------- drawing: the Build tab ---------- */
const cbStep = (n, t, html) => `<section class="cb-step"><h3 class="cb-h"><i>${n}</i>${t}</h3>${html}</section>`;
const cbGoalsHtml = goal => `<div class="cb-goals" role="radiogroup" aria-label="Goal">${CB_GOALS.map(g => `<button type="button" class="cb-goal${goal === g.k ? ' on' : ''}" role="radio" aria-checked="${goal === g.k}" data-cbgoal="${g.k}"><span class="adx-ic">${cbIc(g.ic)}</span><span><b>${g.t}</b><small>${g.s}</small></span></button>`).join('')}</div>`;
const cbOptTxt = (M, p) => `${cbName(M, p.brand, p.pk)} · ${p.pk} · ${staBrandName(p.brand)}${p.note ? ` (${p.note}${p.sub === 'in stock' ? ' in stock' : ''})` : ''}`;
function cbBuildDraw() {
  CB.nc = 0;
  if (cbFullOn()) { fuDraw(); return; }
  $('cbTablePg').innerHTML = '';
  cblFit();
  const M = cbModel();
  if (CB.done) { $('cbBody').innerHTML = cbDoneHtml(CB.done); return; }
  const G = cbGoalOf(cbGoalNow()), P = cbGoalList(M, G.k).filter(p => cbBrands().includes(p.brand));
  if (!CB.b) {
    // no product picked yet: the goal, and the first products to try
    const all = G.k === 'best' ? P.filter(p => p.n) : P, top = all.slice(0, 8), wait = G.k !== 'best' && !staTitlesIn();
    $('cbBody').innerHTML = `${cblNoteHtml(CB.note)}<div class="cb-pickp"><h3 class="cb-h">Goal</h3>${cbGoalsHtml(G.k)}<h3 class="cb-h">${G.pick}</h3>${top.length ? `<div class="cb-ps">${top.map(p => `<button type="button" class="cb-p" data-cbpick="${cbEsc(p.key)}">${cbPic(M, p.brand, p.pk)}<span><b>${cbEsc(cbName(M, p.brand, p.pk))}</b><small>${cbEsc(p.pk)} · ${staBrandName(p.brand)}</small></span>${p.note ? `<em>${p.note}<small>${p.sub}</small></em>` : ''}</button>`).join('')}</div>`
      + (all.length > top.length ? `<label class="cb-in cb-others"><span>${cbS(all.length - top.length, 'more product')}</span><select data-cbprod="1"><option value="">Pick another product</option>${all.slice(top.length).map(p => `<option value="${cbEsc(p.key)}">${cbEsc(cbOptTxt(M, p))}</option>`).join('')}</select></label>` : '')
      : wait ? pkLoading('Reading the listings…') : pkEmpty(G.none)}</div>`;
    return;
  }
  const X = cbBuild(M), typing = $('cbBody').querySelector('[data-cbtype]'), text = typing ? typing.value : '', at = cblAt();
  CB.nc = X.camps.length;
  $('cbBody').innerHTML = `${cblAskHtml(M)}${cblNoteHtml(CB.b.note)}${cbSinceHtml(X)}<div class="cb-build"><div class="cb-left">${cbStepsHtml(M, X, P)}</div><div class="cb-right">${cbCampsHtml(M, X)}</div></div>${cbFootHtml(X)}`;
  if (text) { const el = $('cbBody').querySelector('[data-cbtype]'); if (el) el.value = text; }   // (half a word stays when the page is drawn again)
  cblFocus(at);
}
/** Over a saved draft, only when something is not as it was saved: which of its words and pages the rules leave out today, and how many others pass now that
 *  did not then (those are offered under "New since saved", never taken in). '' for a build that is no draft, or is as it was saved. */
function cbSinceHtml(X) {
  const B = X.B, S = cbSince(X, B.kept, B.drop), n = l => { const p = l.filter(w => w.a).length, w = l.length - p; return [w ? cbS(w, 'word') : '', p ? cbS(p, 'page') : ''].filter(Boolean).join(' and '); };
  if (!S.gone.length && !S.fresh.length) return '';
  const why = [...new Set(S.gone.map(o => cbWhyOf(o.why)[1]))], g = S.gone.length, f = S.fresh.length;
  return '<div class="cbl-note cb-since" role="status">'
    + (g ? `<p><b>${n(S.gone.map(o => o.w))}</b> of this draft ${g === 1 ? 'is' : 'are'} left out today: ${cbEsc(why.join(', '))}.</p>` : '')
    + (f ? `<p><b>${n(S.fresh)}</b> ${f === 1 ? 'passes' : 'pass'} now that did not when this draft was saved. ${f === 1 ? 'It is' : 'They are'} not added: <button type="button" class="sta-linkbtn" data-cbleft="newer" data-cbsee="1">see New since saved</button>.</p>` : '') + '</div>';
}
const cbPic = (M, b, pk) => adsKit(() => pxPic([M.top.get(b + '|' + pk), pk].concat([...(M.fam.get(b + '|' + pk) || [])]).filter(Boolean), cbName(M, b, pk), true)) || '';
function cbStepsHtml(M, X, P) {
  const B = X.B, name = cbName(M, X.brand, X.pk);
  const goal = cbGoalsHtml(B.goal);
  const list = (P.some(p => p.key === B.key) ? [] : [{ key: B.key, brand: X.brand, pk: X.pk, note: '' }]).concat(P);
  const sizes = X.sizes, all = X.on.length === Math.min(CBC.SIZES, sizes.length) && !B.sizes;
  const szName = x => (x.shop === 'ok' || x.shop === 'unk' ? '' : `<span class="cb-over">${cbEsc(LR_SHOP_WORD[x.shop])}</span>`);
  const product = `<div class="cb-prod">${cbPic(M, X.brand, X.pk)}<span class="cb-pn"><b>${cbEsc(name)}</b><small>${cbEsc(X.pk)} · ${staBrandName(X.brand)}</small></span>`
    + `<label class="cb-change"><span>Change</span><select data-cbprod="1" aria-label="Product">${list.map(p => `<option value="${cbEsc(p.key)}"${p.key === B.key ? ' selected' : ''}>${cbEsc(cbOptTxt(M, p))}</option>`).join('')}</select></label></div>`
    + `<button type="button" class="cb-szbtn" data-cbsz="1" aria-expanded="${B.sz}">${all && X.on.length ? `${!X.on.some(x => x.per > 0 || x.o > 0) ? cbS(X.on.length, 'size') : X.on.length === 1 ? 'The best-selling size' : `${X.on.length} best-selling sizes`}` : `${cbS(X.on.length, 'size')} picked`} ${B.sz ? '▴' : '▾'}</button>`
    + (B.sz ? `<div class="cb-szs">${sizes.map(x => `<label class="cb-sz"><input type="checkbox" class="sta-cb" data-cbsize="${cbEsc(x.asin)}"${X.on.includes(x) ? ' checked' : ''}><span><b>${cbEsc(x.name)}</b><small>${cbEsc(x.sku)}</small></span>`
      + `<em class="${x.days != null && x.days < CBC.COVER ? 'cb-over' : ''}">${x.days == null ? (x.units == null ? 'stock not known' : cbS(x.units, 'unit')) : cbS(x.days, 'day') + ' of stock'}${szName(x) ? '<br>' + szName(x) : ''}</em></label>`).join('') || `<p class="cb-dim">${CB.lm === 'done' ? 'Sellora knows no size of this product.' : 'Reading the listings…'}</p>`}</div>` : '')
    + (X.goal === 'new' && M.ads.has(B.key) ? '<p class="cb-note">This product has ads running already. Best words may fit it better.</p>' : X.goal === 'new' && M.had.has(B.key) ? `<p class="cb-note">${cbEsc(cblOff(M, X.brand, X.pk))}</p>` : '')
    + `<label class="cb-in cb-inw"><span>Name in the campaigns</span><input type="text" maxlength="40" data-cbname="1" value="${cbEsc(X.prod)}" autocomplete="off"></label>`;
  const src = { list: 'From Lists & settings', own: 'Sellora\'s limit for your brand words', you: 'Your own for this build', '': `No target is set for ${staBrandName(X.brand)} yet, so ${CBC.TGT}%` }[X.src];
  const limits = `<div class="cb-lims"><label class="cb-in" title="${cbEsc(src)}"><span>Target ACoS</span><span class="cb-inb is-pct"><input type="text" inputmode="decimal" data-cbtgt="1" value="${X.tgt}" autocomplete="off"><i>%</i></span></label>`
    + `<label class="cb-in" title="Shared over the campaigns, at least $${CBC.MIN_BUD} each"><span>Budget a day</span><span class="cb-inb"><i>$</i><input type="text" inputmode="decimal" data-cbtotal="1" value="${cbNum(X.bud)}" autocomplete="off"></span></label></div>`
    + `<div class="cb-in"><span>At Amazon they start</span><div class="seg" role="group" aria-label="At Amazon they start">${[['paused', 'Paused'], ['enabled', 'Running']].map(([k, t]) => `<button type="button" class="segbtn${B.state === k ? ' on' : ''}" data-cbstate="${k}" aria-pressed="${B.state === k}">${t}</button>`).join('')}</div></div>`;
  return cbStep(1, 'Goal', goal) + cbStep(2, 'Product', product) + cbStep(3, 'Limits', limits);
}
const cbNum = v => String(Math.round(v * 100) / 100);
const cbMoneyIn = (attr, v, label) => `<span class="cb-inb"><i>$</i><input type="text" inputmode="decimal" ${attr} value="${label === 'bid' ? v.toFixed(2) : cbNum(v)}" autocomplete="off"`;
// What stands over the campaigns, and under a word or page: what it did in the days on screen.
const CB_ADDS = { new: ['Add a word', 'A word of your own', ''], own: ['Add a word with your brand\'s name', 'A word of your own', ''], rivals: ['Pages to show your ad on', 'ASINs or Amazon links, one or many', 'The products you want to beat.'] };
const cbFigs = w => (w.c > 0 || w.o > 0 ? `${cbS(w.o, 'order')} · ACoS ${staPct(w.acos)}` : 'No clicks yet');
const cbPageTxt = a => staTitle(a) || '';
const cbItemName = w => (w.a ? `<a href="https://www.amazon.com/dp/${cbEsc(w.a)}" target="_blank" rel="noopener">${cbEsc(w.a)}</a>` : cbEsc(w.t));
function cbCampsHtml(M, X) {
  const B = X.B, n = X.words.length, np = X.pages.length, open = cbOpened(B);
  const out = new Map();
  X.out.forEach(o => (out.get(o.why) || out.set(o.why, []).get(o.why)).push(o.w));
  const order = CB_WHY.map(w => w[0]).filter(k => out.has(k));
  if (B.left && !out.has(B.left)) B.left = '';
  const drop = (w, name) => `<button type="button" class="cb-x" data-cbdrop="${cbEsc(w.k)}" aria-label="Take out ${cbEsc(name)}" title="Take it out">${cbIc('no')}</button>`;
  const itemRow = x => { const name = x.a || x.t, t = x.a ? cbPageTxt(x.a) : ''; return `<tr class="cb-wrow"><td class="cb-w">${cbItemName(x.a ? x.w : { t: x.t })}<small>${t ? `<span class="cb-ptt">${cbEsc(t)}</span>` : ''}${cbFigs(x.w)}</small></td><td></td><td></td><td class="num" data-l="Start bid">${cbMoneyIn(`data-cbbid="${cbEsc(x.w.k)}" aria-label="Start bid for ${cbEsc(name)}"`, x.bid, 'bid')}></span></td><td></td><td class="cb-xc">${drop(x.w, name)}</td></tr>`; };
  const row = c => {
    const one = c.own, on = !one && open.has(c.key), w = c.words[0], auto = c.type === 'auto', all = c.words.concat(c.pages), can = !one && (!auto || c.neg.length);
    return `<tr class="cb-crow${on ? ' on' : ''}${one ? ' is-one' : ''}${auto ? ' is-auto' : ''}"><td class="cb-w">${can ? `<button type="button" class="cb-openb" data-cbopen="${cbEsc(c.key)}" aria-expanded="${on}"><b>${cbEsc(c.label)}</b> ${on ? '▴' : '▾'}</button>` : `<b>${cbEsc(c.label)}</b>`}<small title="The campaign's name at Amazon">${cbEsc(c.n)}</small></td>`
      + `<td data-l="Type">${LNF_TYPES[c.type]}</td><td class="num" data-l="${c.type === 'product' ? 'Pages' : 'Words'}">${auto ? '—' : staInt(all.length)}${X.goal === 'own' && c.pages.length ? '<span class="cb-unit"> pages</span>' : ''}</td>`
      + `<td class="num" data-l="Start bid">${one ? cbMoneyIn(`data-cbbid="${cbEsc(w.w.k)}" aria-label="Start bid for ${cbEsc(w.t)}"`, w.bid, 'bid') + '></span>' : auto ? cbMoneyIn(`data-cbbid="${cbEsc(c.key)}" aria-label="Start bid for ${cbEsc(c.label)}"`, c.bid, 'bid') + '></span>' : c.lo === c.hi ? staMoney(c.lo) : `${staMoney(c.lo)} to ${staMoney(c.hi)}`}</td>`
      + `<td class="num" data-l="Budget a day">${cbMoneyIn(`data-cbbud="${cbEsc(c.key)}" aria-label="Budget a day for ${cbEsc(c.label)}"`, c.bud)}></span></td>`
      + `<td class="cb-xc">${one ? drop(w.w, w.t) : ''}</td></tr>`
      + (on && auto ? `<tr class="cb-wrow cb-blocked"><td colspan="6">Blocked here from day 1, so each search has one place: ${c.neg.map(x => cbEsc(x.t)).join(', ')}.</td></tr>` : on ? all.map(itemRow).join('') : '');
  };
  const left = B.left ? `<ul class="cb-wl cb-outl">${out.get(B.left).map(w => { const can = CB_ADD.includes(B.left), t = w.a ? cbPageTxt(w.a) : ''; return `<li><span class="cb-wn"><b>${cbItemName(w)}</b><small>${t ? `<span class="cb-ptt">${cbEsc(t)}</span>` : ''}${w.c > 0 || w.o > 0 ? `${cbS(w.o, 'order')} · ${cbS(w.c, 'click')} · ACoS ${staPct(w.acos)}` : B.left === 'none' ? 'No order in these days' : 'No clicks yet'}${B.left === 'season' && w.season ? ' · ' + cbEsc(w.season.t) : ''}</small></span>${can ? `<button type="button" class="sta-btn sm" data-cbadd="${cbEsc(w.k)}" aria-label="Add ${cbEsc(w.a || w.t)}">Add</button>` : ''}</li>`; }).join('')}</ul>` : '';
  const A = CB_ADDS[X.goal], add = A ? `<div class="cb-addrow"><label class="cb-in"><span>${A[0]}</span><input type="text" data-cbtype="1" placeholder="${A[1]}" autocomplete="off" autocapitalize="none" spellcheck="false"></label><button type="button" class="ghost" data-cbtypeadd="1">Add</button>${A[2] ? `<small class="cb-dim">${A[2]}</small>` : ''}</div>` : '';
  const draft = B.id ? lndDraft(B.id) : null, holds = [n || !np ? cbS(n, 'word') : '', np ? cbS(np, 'page') : ''].filter(Boolean).join(' and '), any = n || np, now = staMoney0(X.day);
  return `<div class="cb-ch"><b>${cbS(X.camps.length, 'campaign')}</b> <span>${holds}${n + np > 1 ? ', each in one place' : ''}</span>${draft ? `<span class="cb-isdraft">Draft · ${lndWho(draft)}</span>` : ''}</div>${add}`
    + (any || X.goal === 'new' ? `<table class="xl cb-camps"><thead><tr><th>Campaign</th><th>Type</th><th class="num">${X.goal === 'rivals' ? 'Pages' : 'Words'}</th><th class="num">Start bid</th><th class="num">Budget a day</th><th></th></tr></thead><tbody>${X.camps.map(row).join('')}</tbody></table>`
      + (X.day >= 0.5 ? `<p class="cb-dim cb-now">${X.goal === 'rivals' ? 'These pages cost' : np ? 'These words and pages cost' : 'These words cost'} ${now} a day now.</p>` : '')
      : X.goal === 'best' ? pkEmpty(out.has('you') || out.has('newer') ? 'No word is picked.' : 'No word of this product is ready in these days.', order.length ? '' : '<button type="button" class="sta-btn sm" data-cbtab="words">See the ready words</button>') : X.goal === 'rivals' ? pkEmpty('Type the ASINs of the products you want to beat.') : pkEmpty('No word with your brand\'s name yet.'))
    + (order.length ? `<div class="cb-leftout"><span>Left out:</span>${order.map(k => `<button type="button" class="cb-chip${B.left === k ? ' on' : ''}" data-cbleft="${k}" aria-pressed="${B.left === k}" title="${cbEsc(cbWhyOf(k)[2])}">${cbWhyOf(k)[1]} <b>${out.get(k).length}</b></button>`).join('')}</div>${left}` : '');
}
// The three checks and the buttons.
function cbFootHtml(X) {
  const may = lnfMay(), ok = X.ok && !CB.busy, say = X.checks.filter(c => c.ok !== true);
  // the kinds of campaign Amazon has taken from a test file already
  const took = new Set(ST_RL.items.filter(x => x && x.kind === 'launch' && (x.launch || {}).test && x.status === 'done').flatMap(x => lnfKinds(x.launch))), tried = X.camps.every(c => took.has(c.type));
  return `<div class="cb-foot"><div class="cb-checks">${X.checks.map(c => `<span class="cb-check is-${c.ok ? 'ok' : c.ok === false ? 'no' : 'ask'}" title="${cbEsc(c.why)}"><i>${cbIc(c.ok ? 'ok' : c.ok === false ? 'no' : 'ask')}</i>${c.t}</span>`).join('')}</div>`
    + `<div class="cb-btns">${may && !tried ? `<button type="button" class="sta-linkbtn" data-cbdo="test"${ok ? '' : ' disabled'} title="One paused campaign of each kind here, with one size and one word or page: upload it first, to see that Amazon takes the file">Small test file</button>` : ''}`
    + `<button type="button" class="ghost" data-cbdraft="1"${CB.busy ? ' disabled' : ''} title="Kept for the whole team, under Launched">${CB.busy === 'draft' ? STA_SAVING : 'Save draft'}</button>`
    + `${adsKit(() => pkLockNew(pkLockBtn()))}<button type="button" class="ghost" data-cbdo="review"${ok ? '' : ' disabled'}>${CB.busy === 'review' ? STA_SAVING : 'Send to review'}</button><button type="button" class="cb-dl" data-cbdo="file"${ok && may ? '' : ' disabled'}>${CB.busy === 'file' ? 'Making the file…' : 'Download bulk file'}</button></div>`
    + (say.length || !may ? `<p class="cb-saywhy" role="status">${say.map(c => cbEsc(c.why)).concat(may ? [] : [LNF_NO]).join(' ')}</p>` : '') + adsKit(() => pkLockNew(pkLockNote(pkLockHere()))) + '</div>';
}
function cbDoneHtml(D) {
  const li = D.review ? ['Someone approves it in the review list.', 'Then the bulk file is downloaded there, and uploaded at Amazon.']
    : [`Open ${staBrandName(D.brand)}'s Amazon Ads console: Campaign manager, Bulk operations, Upload.`, 'Pick the file you just downloaded and look at Amazon\'s report on it.',
      D.test ? `If Amazon takes it, ${D.n === 1 ? 'one paused campaign is there. You can archive it.' : `${D.n} paused campaigns are there. You can archive them.`}` : D.paused ? 'The campaigns are there, paused. Switch them on when you are ready.' : 'The campaigns run from their first day.',
      ].concat(D.test ? [] : ['Launched shows where each one stands.']);
  return `<div class="cb-done"><span class="cb-check is-ok"><i>${cbIc('ok')}</i></span><h3>${cbEsc(D.t)}</h3><ol>${li.map(x => `<li>${cbEsc(x)}</li>`).join('')}</ol>`
    + `<div class="cb-btns">${D.undo ? staUndoBtn(D.undo) : ''}<button type="button" class="ghost" data-cbrl="1">Open the review list</button><button type="button" data-cbagain="1">${D.test ? 'Back to the build' : 'Build another'}</button></div></div>`;
}

/* ---------- a launch: to the review list, or as a file ---------- */
/** The build as a launch (ads/launch-file.js). test: one paused campaign of each kind in it, with its last word or page, one size, the lowest budget. */
function cbLaunch(X, M, test) {
  const S = test ? X.on.slice(0, 1) : X.on, fig = w => ({ o: w.o, c: w.c, sp: staR2(w.sp), s: staR2(w.s) });
  const camp = c => Object.assign({ n: c.n, type: c.type, bud: c.bud, bid: c.lo, skus: S.map(x => x.sku), asins: S.map(x => x.asin), words: c.words.map(x => Object.assign({ t: x.t, bid: x.bid }, fig(x.w))) },
    c.pages.length ? { pages: c.pages.map(x => Object.assign({ a: x.a, bid: x.bid }, fig(x.w))) } : {}, c.neg.length ? { neg: c.neg.map(x => ({ t: x.t, mt: x.mt })) } : {});
  const L = { v: 1, goal: X.goal, pk: X.pk, prod: lnfText(X.prod) || X.pk, state: test ? 'paused' : X.B.state, start: lnfStart(''), tgt: X.tgt, camps: X.camps.map(camp) };
  if (!test) return L;
  const last = new Map(X.camps.map(c => [c.type, c])), used = new Set(M.names[X.brand]);
  return Object.assign(L, { test: true, camps: [...last.values()].map(c => {
    const words = c.words.slice(-1), pages = c.pages.slice(-1), of = words[0] || pages[0];
    return camp({ type: c.type, bud: CBC.MIN_BUD, lo: of ? of.bid : c.bid, words, pages, neg: c.neg.slice(-1), n: lnfName(L.prod, X.pk, LNF_TYPES[c.type], (of ? of.t || of.a : c.label) + ' - test', used) });
  }) });
}
function cbItem(X, M, L) {
  const all = L.camps.flatMap(c => c.words.concat(c.pages || [])), nw = L.camps.reduce((t, c) => t + c.words.length, 0), np = all.length - nw, sum = all.reduce((t, w) => cbSum(t, w), cbZero());
  const acos = staPct(sum.s > 0 ? sum.sp / sum.s * 100 : null);
  const why = L.test ? 'A small test: does Amazon take a file with new campaigns?'
    : L.goal === 'new' ? `First campaigns of ${L.prod}: an auto one to find words, and ${cbS(nw, 'phrase word')} that sell for your products of the same kind or name it`
      : L.goal === 'own' ? `Keeps your name yours: ${cbS(nw, 'search', 'searches')} with your brand's name, and ${cbS(np, 'page')} of your own products`
        : L.goal === 'rivals' ? `Shows ${L.prod} on ${cbS(np, 'page')} of rival products${sum.o > 0 ? `. Your ads sold there already: ${cbS(sum.o, 'order')} at ACoS ${acos}` : ''}`
          : `${cbS(nw, 'word')} of ${L.prod} that already sell${nw === 1 ? 's' : ''}, at ACoS ${acos} against a target of ${L.tgt}%, with no exact keyword running`;
  return lnfItem(X.brand, L, why, { c: sum.c, sp: staR2(sum.sp), o: sum.o, s: staR2(sum.s), win: M.win === '30' ? 'settled' : M.days[X.brand] + 'd' });
}
// What a new item of the review list brings to a draft that is there already: its content, not its id, status or steps.
const cbPatch = (it, more) => JSON.parse(JSON.stringify(Object.assign({ cn: it.cn, term: it.term, target: it.target, what: it.what, why: it.why, ev: it.ev, launch: it.launch }, more)));
/** Keep the build as a draft for the whole team: a new one, or the one it was opened from. Nothing is checked: a draft may be half done. When somebody
 *  else changed it meanwhile, the first press says so and the second one puts this build over it.
 *  A DRAFT KEEPS WHAT IT IS SAVED WITH, whatever its goal: the words and pages in it are the picked ones from now on (only), in these campaigns and with these
 *  budgets (kept), so that it opens the same another day, with other figures (builder-calc.js, "A saved draft"). One that makes no campaign yet keeps nothing. */
async function cbDraftSave() {
  const B = CB.b;
  if (CB.busy || !B) return;
  const M = cbModel(), X = cbBuild(M), had = B.id ? lndDraft(B.id) : null;
  if (had && (had.up || 0) > (B.up || 0) && B.over !== had.up) {
    B.over = had.up;
    pkMsg(`This draft was changed meanwhile (${lndWhoTxt(had)}). Save again to put yours over it, or open theirs under Launched.`, true);
    return;
  }
  const keep = cbKeep(X), was = [B.only, B.kept];
  if (X.camps.length) Object.assign(B, { only: new Map([...(B.only || [])].concat(X.words.map(w => [w.k, w.t]), X.pages.map(p => [p.k, p.a]))), kept: cbKept(keep) });
  const kept = cblState(B);   // (what is changed while it is being saved is not in the draft)
  CB.busy = 'draft';
  renderBuilder();
  try {
    await ppchNeedPerson();
    const it = cbItem(X, M, cbLaunch(X, M, false)), draft = lndPack(B, M.win, keep);
    if (had) {
      const bad = await staRlMove(had, ['draft'], cbPatch(it, { draft }), { act: 'draft-changed' });
      if (bad) throw new Error(bad);
      B.up = had.up;
    } else {
      Object.assign(it, { status: 'draft', draft, trail: [ppchEvent('drafted')] });
      await staRlSave(it, true);
      Object.assign(B, { id: it.id, up: it.up });
    }
    B.born = kept;
    pkMsg('Draft saved. Everyone sees it under Launched.');
  } catch (e) { [B.only, B.kept] = was; pkMsg(`Draft not saved: ${saveErrWhy(e)}`, true); }      // (not saved: nothing is kept)
  CB.busy = '';
  cblIn();
  renderBuilder();
}
// A draft goes on: as it was saved, in the days it was made with.
function cbDraftOpen(x) {
  if (lnfHand(x.launch)) { fuDraftOpen(x); return; }
  const d = x.draft || {}, key = /^(SP|CPC)\|/.test(d.key || '') ? d.key : x.brand + '|' + x.launch.pk;
  const B = CB.b = lndUnpack(x, cbNew(key, cbGoalOf(d.goal).k));
  if (d.win && staWinOn(d.win)) CB.win = d.win;
  // a draft of before 24 Dec 2026 kept less (Best words its picked words, the other goals none): the words, pages and budgets of its saved campaigns are the ones
  if ((!B.only || !B.kept) && (x.launch.camps || []).length) {
    const of = new Map(cbModel().words.filter(w => w.brand === x.brand).map(w => [lnfText(w.t).toLowerCase(), w.k])), old = lndKeepOf(x.launch, t => of.get(lnfText(t).toLowerCase()) || x.brand + '|' + staWordKey(t));
    if (!B.only) B.only = old.only;
    if (!B.kept) B.kept = cbKept(old.keep);
  }
  cblBorn(B);
  Object.assign(CB, { goal: CB.b.goal, tab: 'build', way: 'quick', done: null, ask: null, note: '' });
}
// One step of an item in the review list; what went wrong is thrown.
async function cbStepOf(it, from, patch, extra) { const bad = await staRlMove(it, from, patch, extra); if (bad) throw new Error(bad); }
/** A launch as a file, at once: approved by this person, kept as downloaded with its rows, and saved on this device. R: lnfRows; listed: it waits in the review list already
 *  (else it is new there). The person was asked for before (ppchNeedPerson). */
async function cbFileOf(it, R, listed) {
  const me = String(ME.email || ''), now = Date.now(), ok = { status: 'approved', approvedBy: me, approvedAt: now }, batch = 'f' + now.toString(36);
  if (listed) await cbStepOf(it, ['review'], ok); else {
    Object.assign(it, ok);
    it.trail.push(ppchEvent('approved'));
    await staRlSave(it, true);
  }
  await cbStepOf(it, ['approved'], Object.assign({ status: 'exported', exportedAt: now, exportedBy: me, batch, batchAt: now, batchBy: me }, staBulkKeep(R)));
  await staBulkFiles(R.rows.map(row => ({ x: it, row })), it.launch.test ? 'test' : 'launch');
}
// what: 'review' (it waits there), 'file' (approved by this person, downloaded at once and kept as downloaded), 'test' (the same, the small one).
// A build that is a draft becomes that item (its steps go on); a test file leaves the draft as it is.
// What it sends: { brand, L (the launch), id (the draft it is), fresh (its item), clear() (sent: off the screen), back() (its Undo: on the screen again; false: another one is there) }. Full's: fuJob.
function cbJob(what) {
  const M = cbModel(), X = cbBuild(M), was = { b: CB.b, sel: CB.sel };      // (as they are now, for the Undo)
  if (!X || !X.ok) return null;
  const L = cbLaunch(X, M, what === 'test');
  return { brand: X.brand, L, id: X.B.id, fresh: cbItem(X, M, L), clear: () => { CB.b = null; CB.sel = new Set(); }, back: () => {
    if (CB.b) return false;                               // (another build was begun meanwhile: that one stays)
    const d = was.b.id ? lndDraft(was.b.id) : null;
    if (d) was.b.up = d.up;                               // (it was changed by this Undo, not by somebody else)
    Object.assign(CB, { b: was.b, sel: was.sel, way: 'quick' });
    return true;
  } };
}
async function cbDo(what) {
  if (CB.busy) return;
  const J = cbFullOn() ? fuJob() : cbJob(what);
  if (!J || (what !== 'review' && !lnfMay())) return;
  const L = J.L, R = lnfRows(L);
  if (R.skip) { pkMsg('Not made: ' + R.skip, true); return; }
  CB.busy = what;
  renderBuilder();
  try {
    await ppchNeedPerson();
    const now = Date.now(), n = `${cbS(L.camps.length, 'campaign')}${L.test ? '' : ', ' + lnfHolds(lnfSum(L))}`, fresh = J.fresh, draft = what !== 'test' && J.id ? lndDraft(J.id) : null, it = draft || fresh;
    const old = draft ? JSON.parse(JSON.stringify(draft)) : null;
    if (draft) await cbStepOf(it, ['draft'], cbPatch(fresh, { status: 'review', at: now, by: fresh.by, byEmail: fresh.byEmail, draft: null }), { act: 'added' });
    if (what === 'review') {
      if (!draft) await staRlSave(it, true);
      CB.done = { review: true, brand: J.brand, t: `Sent to the review list: ${n}.`, undo: staAdded([it], cbUndoOf(J, old)) };
    } else {
      await cbFileOf(it, R, !!draft);
      CB.done = { brand: J.brand, test: !!L.test, n: L.camps.length, paused: L.state === 'paused', t: `The ${L.test ? 'test ' : ''}file is on this device: ${n}.` };
    }
    if (what !== 'test') J.clear();
    if (CB.link && CB.done.undo) staSayAdded(cbEsc(CB.done.t), CB.done.undo); else if (CB.link) pkMsg(CB.done.t);
  } catch (e) { pkMsg(`Not ${what === 'review' ? 'sent' : 'downloaded'}: ${saveErrWhy(e)}`, true); }
  CB.busy = '';
  staRlBadge();
  cblIn();
  renderBuilder();
}
/* THE UNDO OF "SEND TO REVIEW" (26 Dec 2026): for 30 seconds, as on every page (search-terms.js staAdded). The launch leaves the review list, and the build is back
 * on screen as it was, to change and send again. One that was a draft is that draft again, with what it was saved with. J: what was sent (cbJob, fuJob); old: the draft, null for a
 * build that was none. */
function cbUndoOf(J, old) {
  return { view: 'cbuild',
    move: old ? x => staRlMove(x, ['review'], Object.assign(Object.fromEntries(['cn', 'term', 'target', 'what', 'why', 'ev', 'launch', 'draft', 'at', 'by', 'byEmail'].filter(k => k in old).map(k => [k, old[k]])), { status: 'draft' }), { act: 'taken-back' }) : null,
    back: () => {
      if ((!CB.done || CB.done.review) && J.back()) Object.assign(CB, { done: null, tab: 'build' });
    } };
}
/** A launch that waits in the review list, looked at again when its file is made: '' or why it is held. (What was green when it was sent may not
 *  be by now: a size sold out, somebody else gave a word its exact keyword or put the product on a page.) */
function cbHold(x) {
  const L = x.launch || {}, b = x.brand, E = staEnt(b), run = cbRunning(E), age = cbStockAge(b);
  if (!run) return 'Amazon\'s list of keywords is not read yet.';
  cbPace();
  const more = (l, one, many) => `${l[0]}${l.length > 1 ? ` and ${l.length - 1} more ${many}` : ' ' + one} by now: build it again.`;
  const dbl = L.test ? [] : (L.camps || []).flatMap(c => c.words.map(w => w.t)).filter(t => run.has(staWordKey(t)));
  if (dbl.length) return more([`"${dbl[0]}"`].concat(dbl.slice(1)), 'has an exact keyword running', 'have an exact keyword running');
  const on = !L.test && (L.camps || []).some(c => (c.pages || []).length) ? cbPageMap(E, cbPkOf(b)).get(L.pk) : null, twice = on ? L.camps.flatMap(c => (c.pages || []).map(p => p.a)).filter(a => on.has(a)) : [];
  if (twice.length) return more(twice, 'has this product\'s ad', 'have this product\'s ad');
  const low = [], off = [];
  (L.camps || []).forEach(c => c.skus.forEach((sku, i) => {
    let m = null;
    const per = cbPer(c.asins[i]), u = cbUnits(b, sku), d = cbCover(u, per, age);
    if (d != null && d < CBC.COVER && !low.includes(sku)) low.push(sku);
    try { m = lmGet(sku, b); } catch (e) { m = null; }
    if (m && ['sup', 'nobuy', 'off'].includes(lrShopOf({ st: m.as, iss: m.iss, qty: u, brand: b, sku }).k) && !off.includes(sku)) off.push(sku);
  }));
  return low.length ? `${low[0]} has under ${CBC.COVER} days of stock by now: build it again.` : off.length ? `${off[0]} is not for sale now: build it again.` : '';
}

/* ---------- the Excel file: the words on screen, and the build ---------- */
function cbXlSpec() {
  if (!CB.ready || !staHave()) return null;
  const M = cbModel(), bs = cbBrands(), words = M.words.filter(w => bs.includes(w.brand)), list = cbList(M, words), X = CB.b ? cbBuild(M) : null, r1 = v => (v == null ? null : Math.round(v * 10) / 10);
  const W = ['SP', 'CPC'].map(b => staTermsOf(b, M.win)).find(x => x && x.from) || {}, box = CB_BOXES.find(b => b[0] === CB.box);
  const sheets = [pkSheet('Words', [['Brand', 'text', w => staBrandName(w.brand)], ['Word', 'text', w => w.t], ['Product', 'text', w => cbName(M, w.brand, w.pk)], ['Product ASIN', 'text', w => w.pk], ['Found in', 'text', cbKindTxt], ['Orders', 'int', w => w.o],
    ['Clicks', 'int', w => w.c], ['Ad spend', 'money', w => w.sp], ['Sales', 'money', w => w.s], ['ACoS', 'pct', w => r1(w.acos)], ['Target ACoS', 'pct', w => w.tgt], ['Campaigns now', 'int', w => w.cps], ['Start bid', 'money', w => (w.why ? null : cbBid(w, w.lift || w.tgt))],
    ['Ready', 'text', w => (w.why ? 'No: ' + cbWhyOf(w.why)[1] : 'Yes')]], list)];
  // a campaign's words and pages, a row each; what an auto campaign blocks under it
  if (X) sheets.push(pkSheet('Build', [['Campaign', 'text', r => r.c.n], ['Type', 'text', r => LNF_TYPES[r.c.type]], ['Word or page', 'text', r => (r.x.neg ? 'Blocked: ' : '') + (r.x.a || r.x.t)], ['Start bid', 'money', r => (r.x.neg ? null : r.x.bid)], ['Budget a day', 'money', r => r.c.bud],
    ['Orders', 'int', r => (r.x.w ? r.x.w.o : null)], ['Sales', 'money', r => (r.x.w ? r.x.w.s : null)], ['ACoS', 'pct', r => (r.x.w ? r1(r.x.w.acos) : null)]],
  X.camps.flatMap(c => (c.type === 'auto' ? [{ t: 'Amazon\'s own search', bid: c.bid }] : c.words.concat(c.pages)).concat(c.neg.map(n => ({ t: n.t, neg: true }))).map(x => ({ c, x })))));
  sheets.push(...fuSheet(), ...lndSheets(M));
  const B = cbBoxes(words);
  return { page: 'Campaign builder', brand: CB.brand === 'ALL' ? 'Both brands' : staBrandName(CB.brand), from: W.from || '', to: W.to || '', winNote: M.win === '30' ? 'final figures' : '', sources: [['Search terms', ST.at || ''], ['Amazon\'s record (adEntities)', (ST.ent || {}).at || '']],
    filters: [['Words', box[1]], ['Product', CB.pf ? CB.pf.split('|')[1] : ''], ['Found in', CB.kind], ['At least this many orders', CB.min], ['Search', CB.q]], totals: CB_BOXES.map(([k, t]) => [t, B[k].n, 'int']),
    note: 'Ready to launch is also inside Find or Test.', sheets };
}
adsKit(() => pkExportReg('cbuild', cbXlSpec));

/* ---------- a press counts, also while the page fills in (24 Dec 2026) ----------
 * While the page opens, its reports, names and stock come in one after another and each draws it again. When that happened between the press and the
 * release of the mouse, the button pressed was gone by then, the browser gave no click, and nothing opened. Now the button that stands in its place is
 * clicked, when it is the same one (the same product, tab, box, goal or word) and the mouse is let go on it. Only the buttons that choose what is on
 * screen or in the build on screen: what saves, sends, deletes or makes a file waits for a press on what is shown now, as before. */
const CB_KEPT = ['cbway', 'cbpick', 'cbgo', 'cbtab', 'cbbox', 'cbgoal', 'cbleft', 'cbopen', 'cbadd', 'cbdrop'];
const cbKeptOf = el => { const b = el && el.closest ? el.closest('button') : null, k = b ? CB_KEPT.find(x => b.dataset[x] !== undefined) : ''; return k ? { b, id: k + '|' + b.dataset[k] } : null; };
function cbPressKept(pane) {
  let was = null;
  pane.addEventListener('mousedown', e => { was = e.button ? null : cbKeptOf(e.target); }, true);
  pane.addEventListener('mouseup', e => {
    const p = was, at = p && !p.b.isConnected ? cbKeptOf(e.target) : null;
    was = null;
    if (!at || at.id !== p.id) return;
    let own = false;                                   // (a browser that gives the click after all: once is enough)
    const seen = () => { own = true; };
    at.b.addEventListener('click', seen);
    setTimeout(() => { at.b.removeEventListener('click', seen); if (!own && at.b.isConnected) at.b.click(); }, 0);
  }, true);
}

/* ---------- the page's controls: once ---------- */
// The ticked words of a product (the goal Best words begins with them).
const cbSelOf = p => [...CB.sel].filter(k => { const y = cbModel().byKey.get(k); return y && y.brand + '|' + y.pk === p; });
function cbWire() {
  if (cbWire.on) return;
  cbWire.on = true;
  const pane = $('paneCbuild'), num = v => { const n = Number(String(v).replace(/[$,%\s]/g, '')); return isFinite(n) && n > 0 ? n : 0; };
  $('cbBrand').addEventListener('change', e => { cbMsgFree(); CB.brand = e.target.value; CB.pf = ''; if (CB.b && CB.brand !== 'ALL' && !CB.b.key.startsWith(CB.brand + '|')) CB.b = null; renderBuilder(); });
  $('cbRlBtn').addEventListener('click', () => staRlOpen('cbuild'));
  let qT = 0;
  $('cbQ').addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => { CB.q = e.target.value.trim(); renderBuilder(); }, 180); });
  $('cbPf').addEventListener('change', e => { CB.pf = e.target.value; renderBuilder(); });
  $('cbSort').addEventListener('change', e => { const [k, up] = e.target.value.split('.'); CB.sort = { k, d: up ? 1 : -1 }; renderBuilder(); });
  $('cbMin').addEventListener('change', e => { CB.min = num(e.target.value) ? String(Math.round(num(e.target.value))) : ''; e.target.value = CB.min; renderBuilder(); });
  // what is drawn anew keeps the focus on the control just used
  const again = sel => { renderBuilder(); try { const el = pane.querySelector(sel); if (el) el.focus({ preventScroll: true }); } catch (x) { /* it is gone */ } };
  // what stands in the "Add a word" box goes into the build
  const typeIn = () => {
    const el = pane.querySelector('[data-cbtype]'), text = el ? el.value.trim() : '';
    if (!text) { if (el) el.focus(); return; }
    const say = cbType(text);
    if (!say || CB.b.typed.length) el.value = '';
    again('[data-cbtype]');
    if (say) pkMsg(say, true);
  };
  cbPressKept(pane);
  fuPress(pane);
  pane.addEventListener('click', async e => {
    const at = s => (e.target && e.target.closest ? e.target.closest(s) : null);
    let b;
    if ((b = at('[data-cbwin]'))) {
      if (b.disabled || CB.win === b.dataset.cbwin) return;
      cbMsgFree();
      CB.win = b.dataset.cbwin;
      if (CB.b) CB.b.own = '';
      if (cbLate(CB.win)) await cbMoreWait();
      renderBuilder();
    } else if ((b = at('[data-cbtab]'))) {
      cbMsgFree();
      CB.tab = b.dataset.cbtab;
      CB.note = '';
      if (CB.tab === 'build' && CB.b && CB.b.own) { CB.win = CB.b.own; CB.b.own = ''; }
      again(`#cbTabs [data-cbtab="${CB.tab}"]`);
    }
    else if (await fuClick(at, again)) return;
    else if ((b = at('[data-cbbox]'))) { cbMsgFree(); CB.box = b.dataset.cbbox; CB.tab = 'words'; again(`[data-cbbox="${CB.box}"]`); }
    else if ((b = at('[data-cbsort]'))) { const k = b.dataset.cbsort; CB.sort = CB.sort.k === k ? { k, d: -CB.sort.d } : { k, d: k === 't' ? 1 : -1 }; again(`[data-cbsort="${k}"]`); }
    else if ((b = at('[data-cbkind]'))) { CB.kind = b.dataset.cbkind; again(`[data-cbkind="${CB.kind}"]`); }
    else if (at('#cbFilt')) { CB.more = !CB.more; renderBuilder(); }
    else if (at('[data-cbclear]')) { Object.assign(CB, { q: '', pf: '', kind: '', min: '' }); $('cbQ').value = ''; $('cbMin').value = ''; renderBuilder(); }
    else if (at('[data-cbunpick]')) { CB.sel = new Set(); CB.note = ''; CB.tw = false; renderBuilder(); }
    else if (at('[data-cbretry]')) { ST.loadErr = ''; ensureBuilder(); }
    else if ((b = at('[data-cbgo]'))) {
      // the ticked words of the same product come along; with none ticked, every ready word of it
      const w = cbModel().byKey.get(b.dataset.cbgo), p = w.brand + '|' + w.pk, on = cbSelOf(p);
      cbStart(p, w.k, on.length ? on.concat(w.k) : null);
    } else if ((b = at('[data-cbpick]'))) {
      cbStart(b.dataset.cbpick, '', cbSelOf(b.dataset.cbpick), CB.tab === 'build' ? cbGoalNow() : 'best');
    } else if ((b = at('[data-cbdo]'))) { if (!b.disabled) await cbDo(b.dataset.cbdo); }
    else if (at('[data-cbrl]')) staRlOpen('cbuild');
    else if (at('#cbAgain') || at('[data-cbagain]')) { if (!(CB.done && CB.done.test) || at('#cbAgain')) CB.b = at('#cbAgain') && CB.b ? cbNew(CB.b.key, CB.b.goal) : null; CB.done = null; renderBuilder(); }
    else if ((b = at('[data-cbgoal]'))) { cbGoal(b.dataset.cbgoal); again(`[data-cbgoal="${b.dataset.cbgoal}"]`); }
    else if ((b = at('[data-cblask]'))) await cblAnswer(b.dataset.cblask);
    else if (await lndClick(at, again)) return;
    else if (CB.b) {
      const B = CB.b;
      if ((b = at('[data-cbsz]'))) { B.sz = !B.sz; again('[data-cbsz]'); }
      else if ((b = at('[data-cbopen]'))) { const k = b.dataset.cbopen, o = cbOpened(B); if (o.has(k)) o.delete(k); else o.add(k); again(`[data-cbopen="${k}"]`); }
      else if ((b = at('[data-cbleft]'))) {
        const k = b.dataset.cbleft, see = !!b.dataset.cbsee;
        B.left = see || B.left !== k ? k : '';
        again(`.cb-leftout [data-cbleft="${k}"]`);
        if (see) { const el = pane.querySelector('.cb-leftout'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
      }
      else if ((b = at('[data-cbdrop]'))) { B.drop.add(b.dataset.cbdrop); B.force.delete(b.dataset.cbdrop); renderBuilder(); }
      else if ((b = at('[data-cbadd]'))) { B.drop.delete(b.dataset.cbadd); B.force.add(b.dataset.cbadd); renderBuilder(); }
      else if ((b = at('[data-cbstate]'))) { B.state = b.dataset.cbstate; again(`[data-cbstate="${B.state}"]`); }
      else if (at('[data-cbtypeadd]')) typeIn();
      else if (at('[data-cbdraft]')) await cbDraftSave();
    }
  });
  pane.addEventListener('input', e => fuInput(e.target));
  pane.addEventListener('paste', e => fuPaste(e, again));
  pane.addEventListener('keydown', e => { fuKey(e, again); if (e.key === 'Enter' && CB.b && e.target.dataset && e.target.dataset.cbtype) { e.preventDefault(); typeIn(); } });
  pane.addEventListener('change', e => {
    const t = e.target, B = CB.b, d = t.dataset || {};
    if (fuChange(t)) return;
    if (d.cbtick) { if (t.checked) CB.sel.add(d.cbtick); else CB.sel.delete(d.cbtick); renderBuilder(); return; }
    if (d.cball) { const M = cbModel(); pane.querySelectorAll('[data-cbtick]').forEach(i => { if (t.checked && M.byKey.has(i.dataset.cbtick)) CB.sel.add(i.dataset.cbtick); else CB.sel.delete(i.dataset.cbtick); }); renderBuilder(); return; }
    if (d.cbprod) { if (t.value) cbStart(t.value, '', cbSelOf(t.value), cbGoalNow()); return; }
    if (!B) return;
    // a value that is not one is put back
    if (d.cbsize) { const X = cbBuild(cbModel()), on = new Set(X.on.map(x => x.asin)); if (t.checked) on.add(d.cbsize); else on.delete(d.cbsize); B.sizes = on; renderBuilder(); }
    else if (d.cbname) { B.prod = lnfText(t.value) || null; renderBuilder(); }
    else if (d.cbtgt) { const v = num(t.value); if (v >= 1 && v <= 100) { B.tgt = Math.round(v * 10) / 10; B.bids = {}; } renderBuilder(); }
    else if (d.cbtotal) { const v = num(t.value); if (v) { B.total = staR2(v); B.buds = {}; } renderBuilder(); }
    else if (d.cbbid) { const v = num(t.value); if (v >= STA.MIN_BID && v <= 100) B.bids[d.cbbid] = staR2(v); renderBuilder(); }
    else if (d.cbbud) { const v = num(t.value); if (v >= LNF.MIN_BUD && v <= 10000) B.buds[d.cbbud] = staR2(v); renderBuilder(); }
  });
}
adsKit(() => pkLayoutPaint($('paneCbuild')));   // its header and footer: the page kit filled the others' before this page had joined
