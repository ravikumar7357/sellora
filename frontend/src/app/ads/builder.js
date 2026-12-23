/* ================= ADS · CAMPAIGN BUILDER: words that already sell get exact campaigns of their own (PR 20, 23 Dec 2026) =================
 * Screen: Advertising › Optimise › Campaign builder (tab 'cbuild', pane paneCbuild, address #cbuild), right under Campaigns: that page shows
 * what is running, this one makes new campaigns. Whoever has Search Term Analysis sees it (TAB_INHERIT, below): it shows that page's data.
 *
 * TWO TABS. Words: five boxes (Ready to launch, Find, Test, Win, Own brand) and under them the words of the box pressed, 25 a page, most
 * orders first. Build: one product, its sizes, the target ACoS and the budget on one side, the campaigns they make on the other; every
 * word, bid and budget can be changed. The goal is "Best words" (CB_GOALS): the other goals of the plan, and its tab Launched, come next.
 *
 * NOTHING GOES TO AMAZON FROM HERE. The launch is one item of the shared review list (ads/launch-file.js): "Send to review" leaves it there
 * waiting; "Download bulk file" keeps it there as downloaded and gives the file, which a person uploads in the Ads console. New campaigns
 * start paused unless the person says otherwise.
 * BOTH STAY OFF until the three checks are green (builder-calc.js cbChecks): 30 days of stock for every size, every size for sale and in
 * search (listing-rules.js lrShopOf, the one rule), no word with another exact keyword running in the brand or in another launch. A
 * launch approved later is checked again when its file is made (cbHold). Who may download: lnfMay.
 *
 * WHERE THE FIGURES COME FROM: Search Term Analysis's own model and load (staModel, staLoadSure; nothing new is read for the Words tab):
 * its search terms of the days picked, Amazon's record of keywords and campaigns (adEntities), its seasons and brand names, its target
 * ACoS (unit costs, else Lists & settings, else CBC.TGT), its stock. Only the Build tab reads more: the listing statuses, titles and
 * pictures the Listing pages keep.
 *
 * The page adds itself to the menu's lists here (TABS, TAB_TITLE, TAB_INHERIT, PK_PAGES): core/ stays as it is.
 * Main functions: ensureBuilder, renderBuilder, cbModel, cbStart (a build begins), cbBuild (what it makes), cbLaunch, cbSend, cbDownload, cbHold. */

/* ---------- the page joins the app ---------- */
TABS.push('cbuild');
TAB_TITLE.cbuild = 'Campaign builder';
TAB_INHERIT.cbuild = 'st';
PK_PAGES.cbuild = { t: 'Campaign builder', q: 'Which words deserve a campaign of their own?', soon: ['The goals New product, Own brand and Rivals, and the list of what was launched'],
  how: 'A word is one search term of one brand with at least one order in the days picked, all its campaigns together. '
    + `Ready to launch: ${CBC.ORDERS} orders and ${CBC.CLICKS} clicks, ACoS at or under the target (${CBC.TGT}% until one is set in Lists & settings), in season, and no exact keyword running in that brand. These words are also inside Find or Test. `
    + 'Find: an auto, broad or product ad found it. Test: a phrase keyword found it. Win: its own exact keyword is running. Own brand: your brand name is in it. '
    + `In a build, a word with ${CBC.OWN} or more orders gets its own campaign and the others share one. `
    + 'The start bid is today\'s cost a click plus 20%, never more than the target ACoS allows. The budget is what the words cost a day now plus 20%, at least $5 a campaign. '
    + `The file can be downloaded when every size has ${CBC.COVER} days of stock and is for sale, and no word has another exact keyword running. `
    + 'The old campaigns keep running: nothing is blocked there. A new campaign needs 30 days before it can be judged. Nothing changes at Amazon until someone uploads the file.' };
$('tabCbuild').onclick = e => { navClick(e, () => showTab('cbuild')); };

// The goals a build can have; PR 21 adds the others.
const CB_GOALS = [{ k: 'best', t: 'Best words', s: 'Already sell' }];
const CB_BOXES = [
  ['ready', 'Ready to launch', B => `${staMoney0(B.s)} of sales`, 'Sells well and has no exact keyword running. These words are also inside Find or Test.'],
  ['find', 'Find', () => 'auto, broad or product ad', 'Found by an auto, broad or product ad.'],
  ['test', 'Test', () => 'phrase', 'Found by a phrase keyword.'],
  ['win', 'Win', () => 'own exact keyword', 'Has its own exact keyword running.'],
  ['own', 'Own brand', () => 'your brand names', 'Has your brand name in it.'],
];
const CB_ICON = {
  ready: '<path d="M5 19l3.5-1L19 7.5 16.5 5 6 15.5zM14 7.5 16.5 10"/>', find: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/>',
  test: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3M7.5 15h9"/>', win: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5H4.5a3.5 3.5 0 0 0 3.5 4M16 5h3.5A3.5 3.5 0 0 1 16 9M12 13v4M8.5 20h7M10 20l.5-3h3l.5 3"/>',
  own: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>', ok: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', no: '<path d="M7 7l10 10M17 7 7 17"/>', ask: '<path d="M12 7v6M12 16.5v.5"/>',
};
const cbIc = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${CB_ICON[k]}</svg>`;
const cbEsc = s => staEsc(s);
const cbS = (n, one, many) => `${staInt(n)} ${n === 1 ? one : many || one + 's'}`;

// The page's state. sel: the words ticked; b: the build (cbNew), null before one begins; more: the Filters row is open; lm: the Build
// tab's own reads ('' not asked, 'busy', 'done'); done: what the last send or download left on the screen.
const CB_SORT = { k: 'o', d: -1 };
const CB = { brand: 'ALL', win: '30', tab: 'words', box: 'ready', pf: '', q: '', kind: '', min: '', more: false, sort: Object.assign({}, CB_SORT), sel: new Set(), b: null, m: null, mKey: '', lm: '', hold: false, busy: '', done: null, ready: false };
const cbBrands = () => (CB.brand === 'ALL' ? adBrands() : [CB.brand]);
const cbOpen = () => !!$('paneCbuild') && !$('paneCbuild').classList.contains('hide');
// A build: key brand|product; prod, tgt, sizes: null while Sellora's own choice stands; force / drop: words put in or taken out by hand; bids,
// buds: typed ones; total: a budget typed for all campaigns; open: campaigns whose words are listed; left: the reason whose words are listed.
const cbNew = key => ({ key, goal: 'best', prod: null, tgt: null, sizes: null, force: new Set(), drop: new Set(), bids: {}, buds: {}, total: null, state: 'paused', open: new Set(), left: '', sz: false });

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
function cbModel() {
  const win = cbWin(), bs = adBrands(), wx = (ST.wx || {})[staWinDef(win).st] || {};
  const key = [win, bs.join(), ST_RL.stamp, STS.stamp || 0, ST.at, (ST.set || {}).at, (ST.ent || {}).at, wx.at, ST.costs].join('|');
  if (CB.m && CB.mKey === key) return CB.m;
  const keep = STM, S = staModel(bs.length === 1 ? bs[0] : 'ALL', win);
  if (keep && keep !== S) STM = keep;                   // Search Term Analysis's own model is put back
  const M = { win, days: {}, run: {}, stale: {}, taken: cbTaken(ST_RL.items), top: new Map(), names: {}, nm: new Map(), fam: new Map() };
  bs.forEach(b => {
    const H = S.have[b] || {}, n = H.from && H.to ? Math.round((Date.parse(H.to) - Date.parse(H.from)) / 864e5) + 1 : staWinN(win);
    M.days[b] = n > 0 ? n : staWinN(win);
    M.stale[b] = (S.info[b] || {}).stale || '';
    const E = staEnt(b);
    M.run[b] = cbRunning(E);
    M.names[b] = new Set((E ? Object.values(E.cp).map(c => staLow(c[0])) : []).concat(ST_RL.items.filter(x => x && x.kind === 'launch' && x.brand === b && x.status !== 'removed').flatMap(x => x.launch.camps.map(c => staLow(c.n)))));
    // the products: their ASINs, and the one with the most ad orders (its unit cost, when known, sets the product's target)
    const A = ST.ag[b] || {}, pm = A.parent || {}, o = new Map();
    (A.rows || []).forEach(x => {
      const k = b + '|' + (pm[x.a] || x.a), f = M.fam.get(k) || M.fam.set(k, new Set()).get(k);
      f.add(x.a);
      const q = o.get(k) || o.set(k, new Map()).get(k);
      q.set(x.a, (q.get(x.a) || 0) + (x.o || 0));
    });
    o.forEach((q, k) => M.top.set(k, [...q].sort((p, z) => z[1] - p[1] || (p[0] < z[0] ? -1 : 1))[0][0]));
  });
  const T = new Map();
  M.tgtOf = (b, pk) => {
    const k = b + '|' + pk;
    if (!T.has(k)) T.set(k, staTgtOf(b, M.top.get(k) || pk));
    return T.get(k);
  };
  M.tgt = (b, pk) => { const x = M.tgtOf(b, pk); return x && x.tgt > 0 ? Math.round(x.tgt * 10) / 10 : CBC.TGT; };
  M.words = cbWords({ rows: S.rows.filter(r => bs.includes(r.brand)), running: M.run, taken: M.taken, days: M.days, tgt: M.tgt, stale: M.stale });
  M.byKey = new Map(M.words.map(w => [w.k, w]));
  M.prods = cbProducts(M.words);
  CB.sel = new Set([...CB.sel].filter(k => { const w = M.byKey.get(k); return w && !w.why; }));
  CB.m = M;
  CB.mKey = key;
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
const cbQuery = () => ({ brand: CB.brand !== 'ALL' ? CB.brand : '', win: CB.win !== '30' ? CB.win : '', tab: CB.tab === 'build' ? 'build' : '', box: CB.tab === 'words' && CB.box !== 'ready' ? CB.box : '',
  p: CB.tab === 'build' && CB.b ? CB.b.key : CB.pf, q: CB.tab === 'words' ? CB.q : '', in: CB.kind, min: CB.min, sort: CB.sort.k !== CB_SORT.k || CB.sort.d !== CB_SORT.d ? CB.sort.k + (CB.sort.d > 0 ? '.up' : '') : '' });
function cbFromHash(reset) {
  const h = adsKit(() => pkHashGet('cbuild')) || {};
  if (reset || Object.keys(h).length) {
    CB.brand = ['SP', 'CPC'].includes(h.brand) ? h.brand : 'ALL';
    CB.win = STA_WINS.some(w => w.k === h.win) ? h.win : '30';
    CB.tab = h.tab === 'build' ? 'build' : 'words';
    CB.box = CB_BOXES.some(b => b[0] === h.box) ? h.box : 'ready';
    const p = /^(SP|CPC)\|[A-Z0-9:]+$/i.test(h.p || '') ? h.p : '';
    CB.pf = CB.tab === 'words' ? p : '';
    if (CB.tab === 'build' && p && !(CB.b && CB.b.key === p)) CB.b = cbNew(p);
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
  if (CB.ready) renderBuilder();
});
async function ensureBuilder() {
  cbWire();
  adsKit(() => applyBrandPicker('cbBrand'));
  cbFromHash(false);
  const load = staLoadSure();            // started first: the page then draws "loading", not the last failure's error
  if (!staHave()) renderBuilder();
  await load.catch(e => { ST.loadErr = String((e && e.message) || e); });
  if (cbLate(CB.win)) await cbMoreWait();   // a link to 14 or 60 days: the page opens on it
  CB.ready = true;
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
  $('cbBrand').value = CB.brand;
  cbWinDraw();
  adsKit(() => adsAsOfPaint('cbAsOf', cbBrands(), CB.brand));
  staRlBadge();
  const tabs = [['words', 'Words'], ['build', 'Build']];
  $('cbTabs').innerHTML = tabs.map(([k, t]) => `<button type="button" class="segbtn${CB.tab === k ? ' on' : ''}" data-cbtab="${k}" aria-pressed="${CB.tab === k}">${t}</button>`).join('');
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
  $('cbTools').classList.toggle('hide', CB.tab !== 'words');
  $('cbMore').classList.toggle('hide', CB.tab !== 'words' || !CB.more);
  $('cbAgain').classList.toggle('hide', !(CB.tab === 'build' && (CB.b || CB.done)));
  if (CB.tab === 'build') { cbReadMore(); cbBuildDraw(M); } else cbWordsDraw(M, words);
  adsKit(() => pkHashSet('cbuild', cbQuery()));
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
  const val = w => (k === 'bid' ? (w.why ? null : cbBid(w, w.tgt)) : w[k]);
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
      + `<td class="num" data-l="Campaigns now">${staInt(w.cps)}</td><td class="num" data-l="Start bid">${w.why ? '—' : staMoney(cbBid(w, w.tgt))}</td>`
      + `<td class="cb-next">${w.why ? `<span class="cb-why" title="${cbEsc(y[2])}">${y[1]}</span>` : ''}${can ? `<button type="button" class="sta-btn sm" data-cbgo="${cbEsc(w.k)}" aria-label="Build with ${cbEsc(w.t)}">Build</button>` : ''}</td></tr>`;
  };
  const all = shown.filter(w => !w.why), allOn = !!all.length && all.every(w => CB.sel.has(w.k)), off = CB.q || CB.pf || CB.kind || CB.min;
  const none = off ? pkEmpty('No word matches these filters.', '<button type="button" class="sta-btn sm" data-cbclear="1">Show all words</button>')
    : pkEmpty(ready ? 'No word is ready in these days.' : 'No word here in these days.');
  $('cbBody').innerHTML = cbSelHtml(M) + `<div class="sta-wrap cb-wrap"><table id="cbTable" class="xl cb-words"><thead><tr><th class="cb-tick">${all.length ? `<input type="checkbox" class="sta-cb" data-cball="1"${allOn ? ' checked' : ''} aria-label="Pick every ready word on this page">` : ''}</th>${CB_COLS.map(th).join('')}</tr></thead>`
    + `<tbody>${shown.map(row).join('') || `<tr class="cb-none"><td colspan="9">${none}</td></tr>`}</tbody></table></div>`
    + `<p class="cb-rule">${cbRuleTxt(words)}</p>`;
  adsPager('cbTable', list.length, 'words', renderBuilder);
}
// What the box on screen holds, in one line under the table.
function cbRuleTxt(words) {
  if (CB.box !== 'ready') return cbEsc(CB_BOXES.find(b => b[0] === CB.box)[3]) + ' At least one order.';
  const t = [...new Set(words.filter(w => !w.why).map(w => w.tgt))];
  return `${CBC.ORDERS} orders, ${CBC.CLICKS} clicks, ACoS ${t.length === 1 ? `${t[0]}% or less` : t.length ? 'at or under each product\'s target' : `${CBC.TGT}% or less`}, in season, no exact keyword running.`;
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

/* ---------- a build ---------- */
// It begins on a product. force: a word to take in whatever the softer rules say; only: the words ticked (its other ready words are left out).
function cbStart(key, force, only) {
  const B = CB.b = cbNew(key), M = cbModel(), [b, pk] = key.split('|');
  if (force) B.force.add(force);
  if (only && only.length) {
    const on = new Set(only);
    M.words.forEach(w => { if (w.brand === b && w.pk === pk && !w.why && !on.has(w.k)) B.drop.add(w.k); });
  }
  CB.done = null;
  CB.tab = 'build';
  renderBuilder();
  const el = $('cbTabs');
  if (el && el.getBoundingClientRect && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
}
const cbStockAge = b => { const d = (CP.stockAt || {})[b]; return d instanceof Date && !isNaN(d) ? Math.max(0, Math.floor((Date.now() - d) / 864e5)) : null; };
// Units a day (ADSX.lines) from the weeks and costs as they are now, not as they were when the page last asked.
const cbPace = () => { try { ADSX.paceFresh(); } catch (e) { /* not there: days of stock not known */ } };
// The sizes of a product: every ASIN of the family that Sellora knows, the best sellers first, each with the SKU that holds the most stock, its days
// of stock and whether shoppers can buy it.
function cbSizes(M, b, pk) {
  cbPace();
  const S = new Map(), put = (a, sku) => { if (!a) return; const x = S.get(a) || S.set(a, new Set()).get(a); if (sku) x.add(sku); };
  const A = ST.ag[b] || {}, pm = A.parent || {}, stock = (CP.stock || {})[b] || null, age = cbStockAge(b), adO = new Map();
  (A.rows || []).forEach(x => { if ((pm[x.a] || x.a) === pk) { put(x.a, x.sku); adO.set(x.a, (adO.get(x.a) || 0) + (x.o || 0)); } });
  ((typeof HEALTH !== 'undefined' && HEALTH[b] && HEALTH[b].rows) || []).forEach(r => { const a = String(r.asin || '').toUpperCase(); if (a && String(r.parent || a).toUpperCase() === pk) put(a, r.sku); });
  return [...S].map(([a, skus]) => {
    const units = s => (stock && Object.prototype.hasOwnProperty.call(stock, s) ? Number(stock[s]) || 0 : null);
    const sku = [...skus].sort((p, q) => (units(q) == null ? -1 : units(q)) - (units(p) == null ? -1 : units(p)))[0] || '';
    let per = 0, m = null;
    try { per = (ADSX.lines(a) || {}).perDay || 0; } catch (e) { per = 0; }
    try { m = sku ? lmGet(sku, b) : null; } catch (e) { m = null; }
    const u = sku ? units(sku) : null, shop = m ? lrShopOf({ st: m.as, iss: m.iss, qty: u, brand: b, sku }) : { k: 'unk', why: '' };
    const va = (m && m.va) || {}, size = adsKit(() => pxSize(a)) || [va.color, va.size].map(v => { const x = Array.isArray(v) ? v[0] : v; return String((x && typeof x === 'object' ? x.value : x) || '').trim(); }).filter(Boolean).join(' · ');
    return { asin: a, sku, name: size || sku || a, per, o: adO.get(a) || 0, units: u, days: cbCover(u, per, age), shop: shop.k, shopWhy: shop.why };
  }).filter(x => x.sku).sort((p, q) => q.per - p.per || q.o - p.o || (p.asin < q.asin ? -1 : 1));
}
// Sellora's own pick: the best-selling sizes that pass both checks (a listing still being read is not held against a size).
function cbSizePick(sizes) {
  const ok = sizes.filter(x => x.days != null && x.days >= CBC.COVER && (x.shop === 'ok' || (x.shop === 'unk' && CB.lm !== 'done')));
  return new Set((ok.length ? ok : sizes).slice(0, CBC.SIZES).map(x => x.asin));
}
/** What the build on screen makes: { B, brand, pk, tgt, src, prod, words, out, sizes, on (the sizes in it), camps, checks, ok, day, bud }. */
function cbBuild(M) {
  const B = CB.b;
  if (!B) return null;
  const i = B.key.indexOf('|'), brand = B.key.slice(0, i), pk = B.key.slice(i + 1), own = M.tgtOf(brand, pk), tgt = B.tgt || M.tgt(brand, pk);
  const pick = cbPick(M.words, brand, pk, tgt, B.force, B.drop), sizes = cbSizes(M, brand, pk), on = B.sizes || cbSizePick(sizes), S = sizes.filter(x => on.has(x.asin));
  const prod = B.prod != null ? B.prod : cbName(M, brand, pk);
  const camps = cbCamps({ words: pick.in, prod: lnfText(prod) || pk, asin: pk, tgt, taken: M.names[brand], bids: B.bids, buds: B.buds, total: B.total });
  const checks = cbChecks({ sizes: S, stockAge: cbStockAge(brand), reading: CB.lm !== 'done', camps, running: M.run[brand], taken: M.taken, brand });
  return { B, brand, pk, tgt, src: B.tgt ? 'you' : own ? own.src : '', prod, words: pick.in, out: pick.out, sizes, on: S, camps, checks, ok: checks.every(c => c.ok === true),
    day: camps.reduce((t, c) => t + c.day, 0), bud: staR2(camps.reduce((t, c) => t + c.bud, 0)) };
}

/* ---------- drawing: the Build tab ---------- */
const cbStep = (n, t, html) => `<section class="cb-step"><h3 class="cb-h"><i>${n}</i>${t}</h3>${html}</section>`;
function cbBuildDraw(M) {
  $('cbTablePg').innerHTML = '';
  const D = CB.done, P = M.prods.filter(p => cbBrands().includes(p.brand) && (p.n || p.sold));
  if (D) { $('cbBody').innerHTML = cbDoneHtml(D); return; }
  if (!CB.b) {
    // no product picked yet: the first ones to try, most ready sales first
    const top = P.filter(p => p.n).slice(0, 8);
    $('cbBody').innerHTML = `<div class="cb-pickp"><h3 class="cb-h">Pick a product</h3>${top.length ? `<div class="cb-ps">${top.map(p => `<button type="button" class="cb-p" data-cbpick="${cbEsc(p.key)}">${cbPic(M, p.brand, p.pk)}<span><b>${cbEsc(cbName(M, p.brand, p.pk))}</b><small>${cbEsc(p.pk)} · ${staBrandName(p.brand)}</small></span><em>${cbS(p.n, 'word')}<small>${staMoney0(p.s)}</small></em></button>`).join('')}</div>`
      : pkEmpty('No product has a word that is ready in these days.')}</div>`;
    return;
  }
  const X = cbBuild(M);
  $('cbBody').innerHTML = `<div class="cb-build"><div class="cb-left">${cbStepsHtml(M, X, P)}</div><div class="cb-right">${cbCampsHtml(X)}</div></div>${cbFootHtml(X)}`;
}
const cbPic = (M, b, pk) => adsKit(() => pxPic([M.top.get(b + '|' + pk), pk].concat([...(M.fam.get(b + '|' + pk) || [])]).filter(Boolean), cbName(M, b, pk), true)) || '';
function cbStepsHtml(M, X, P) {
  const B = X.B, name = cbName(M, X.brand, X.pk);
  const goal = `<div class="cb-goals" role="radiogroup" aria-label="Goal">${CB_GOALS.map(g => `<button type="button" class="cb-goal${B.goal === g.k ? ' on' : ''}" role="radio" aria-checked="${B.goal === g.k}" data-cbgoal="${g.k}"><span class="adx-ic">${cbIc('ready')}</span><span><b>${g.t}</b><small>${g.s}</small></span></button>`).join('')}</div>`;
  const list = (P.some(p => p.key === B.key) ? [] : [{ key: B.key, brand: X.brand, pk: X.pk, n: 0 }]).concat(P);
  const sizes = X.sizes, all = X.on.length === Math.min(CBC.SIZES, sizes.length) && !B.sizes;
  const szName = x => (x.shop === 'ok' || x.shop === 'unk' ? '' : `<span class="cb-over">${cbEsc(LR_SHOP_WORD[x.shop])}</span>`);
  const product = `<div class="cb-prod">${cbPic(M, X.brand, X.pk)}<span class="cb-pn"><b>${cbEsc(name)}</b><small>${cbEsc(X.pk)} · ${staBrandName(X.brand)}</small></span>`
    + `<label class="cb-change"><span>Change</span><select data-cbprod="1" aria-label="Product">${list.map(p => `<option value="${cbEsc(p.key)}"${p.key === B.key ? ' selected' : ''}>${cbEsc(cbName(M, p.brand, p.pk))} · ${cbEsc(p.pk)} · ${staBrandName(p.brand)} (${cbS(p.n, 'word')})</option>`).join('')}</select></label></div>`
    + `<button type="button" class="cb-szbtn" data-cbsz="1" aria-expanded="${B.sz}">${all && X.on.length ? `${X.on.length === 1 ? 'The best-selling size' : `${X.on.length} best-selling sizes`}` : `${cbS(X.on.length, 'size')} picked`} ${B.sz ? '▴' : '▾'}</button>`
    + (B.sz ? `<div class="cb-szs">${sizes.map(x => `<label class="cb-sz"><input type="checkbox" class="sta-cb" data-cbsize="${cbEsc(x.asin)}"${X.on.includes(x) ? ' checked' : ''}><span><b>${cbEsc(x.name)}</b><small>${cbEsc(x.sku)}</small></span>`
      + `<em class="${x.days != null && x.days < CBC.COVER ? 'cb-over' : ''}">${x.days == null ? 'stock not known' : cbS(x.days, 'day') + ' of stock'}${szName(x) ? '<br>' + szName(x) : ''}</em></label>`).join('') || '<p class="cb-dim">Sellora knows no size of this product.</p>'}</div>` : '')
    + `<label class="cb-in cb-inw"><span>Name in the campaigns</span><input type="text" maxlength="40" data-cbname="1" value="${cbEsc(X.prod)}" autocomplete="off"></label>`;
  const src = { cost: 'From the product\'s unit cost', list: 'From Lists & settings', you: 'Your own for this build', '': `No target is set for ${staBrandName(X.brand)} yet, so ${CBC.TGT}%` }[X.src];
  const limits = `<div class="cb-lims"><label class="cb-in" title="${cbEsc(src)}"><span>Target ACoS</span><span class="cb-inb is-pct"><input type="text" inputmode="decimal" data-cbtgt="1" value="${X.tgt}" autocomplete="off"><i>%</i></span></label>`
    + `<label class="cb-in" title="Shared over the campaigns, at least $${CBC.MIN_BUD} each"><span>Budget a day</span><span class="cb-inb"><i>$</i><input type="text" inputmode="decimal" data-cbtotal="1" value="${cbNum(X.bud)}" autocomplete="off"></span></label></div>`
    + `<div class="cb-in"><span>At Amazon they start</span><div class="seg" role="group" aria-label="At Amazon they start">${[['paused', 'Paused'], ['enabled', 'Running']].map(([k, t]) => `<button type="button" class="segbtn${B.state === k ? ' on' : ''}" data-cbstate="${k}" aria-pressed="${B.state === k}">${t}</button>`).join('')}</div></div>`;
  return cbStep(1, 'Goal', goal) + cbStep(2, 'Product', product) + cbStep(3, 'Limits', limits);
}
const cbNum = v => String(Math.round(v * 100) / 100);
const cbMoneyIn = (attr, v, label) => `<span class="cb-inb"><i>$</i><input type="text" inputmode="decimal" ${attr} value="${label === 'bid' ? v.toFixed(2) : cbNum(v)}" autocomplete="off"`;
function cbCampsHtml(X) {
  const B = X.B, n = X.words.length;
  const out = new Map();
  X.out.forEach(o => (out.get(o.why) || out.set(o.why, []).get(o.why)).push(o.w));
  const order = CB_WHY.map(w => w[0]).filter(k => out.has(k));
  if (B.left && !out.has(B.left)) B.left = '';
  const wordRow = x => `<tr class="cb-wrow"><td class="cb-w">${cbEsc(x.t)}<small>${cbS(x.w.o, 'order')} · ACoS ${staPct(x.w.acos)}</small></td><td></td><td></td><td class="num" data-l="Start bid">${cbMoneyIn(`data-cbbid="${cbEsc(x.w.k)}" aria-label="Start bid for ${cbEsc(x.t)}"`, x.bid, 'bid')}></span></td><td></td>`
    + `<td class="cb-xc"><button type="button" class="cb-x" data-cbdrop="${cbEsc(x.w.k)}" aria-label="Take out ${cbEsc(x.t)}" title="Take it out">${cbIc('no')}</button></td></tr>`;
  const row = c => {
    const one = c.own, open = !one && B.open.has(c.key), w = c.words[0];
    return `<tr class="cb-crow${open ? ' on' : ''}${one ? ' is-one' : ''}"><td class="cb-w">${one ? `<b>${cbEsc(c.label)}</b>` : `<button type="button" class="cb-openb" data-cbopen="${cbEsc(c.key)}" aria-expanded="${open}"><b>${cbEsc(c.label)}</b> ${open ? '▴' : '▾'}</button>`}<small title="The campaign's name at Amazon">${cbEsc(c.n)}</small></td>`
      + `<td data-l="Type">Exact</td><td class="num" data-l="Words">${staInt(c.words.length)}</td>`
      + `<td class="num" data-l="Start bid">${one ? cbMoneyIn(`data-cbbid="${cbEsc(w.w.k)}" aria-label="Start bid for ${cbEsc(w.t)}"`, w.bid, 'bid') + '></span>' : c.lo === c.hi ? staMoney(c.lo) : `${staMoney(c.lo)} to ${staMoney(c.hi)}`}</td>`
      + `<td class="num" data-l="Budget a day">${cbMoneyIn(`data-cbbud="${cbEsc(c.key)}" aria-label="Budget a day for ${cbEsc(c.label)}"`, c.bud)}></span></td>`
      + `<td class="cb-xc">${one ? `<button type="button" class="cb-x" data-cbdrop="${cbEsc(w.w.k)}" aria-label="Take out ${cbEsc(w.t)}" title="Take it out">${cbIc('no')}</button>` : ''}</td></tr>`
      + (open ? c.words.map(wordRow).join('') : '');
  };
  const left = B.left ? `<ul class="cb-wl cb-outl">${out.get(B.left).map(w => { const can = B.left === 'you' || CB_SOFT.includes(B.left); return `<li><span class="cb-wn"><b>${cbEsc(w.t)}</b><small>${cbS(w.o, 'order')} · ${cbS(w.c, 'click')} · ACoS ${staPct(w.acos)}${B.left === 'season' && w.season ? ' · ' + cbEsc(w.season.t) : ''}</small></span>${can ? `<button type="button" class="sta-btn sm" data-cbadd="${cbEsc(w.k)}" aria-label="Add ${cbEsc(w.t)}">Add</button>` : ''}</li>`; }).join('')}</ul>` : '';
  return `<div class="cb-ch"><b>${cbS(X.camps.length, 'campaign')}</b> <span>${cbS(n, 'word')}, each in one place</span></div>`
    + (n ? `<table class="xl cb-camps"><thead><tr><th>Campaign</th><th>Type</th><th class="num">Words</th><th class="num">Start bid</th><th class="num">Budget a day</th><th></th></tr></thead><tbody>${X.camps.map(row).join('')}</tbody></table>`
      + `<p class="cb-dim cb-now">These words cost ${staMoney0(X.day)} a day now.</p>` : pkEmpty('No word of this product is ready in these days.', order.length ? '' : '<button type="button" class="sta-btn sm" data-cbtab="words">See the ready words</button>'))
    + (order.length ? `<div class="cb-leftout"><span>Left out:</span>${order.map(k => `<button type="button" class="cb-chip${B.left === k ? ' on' : ''}" data-cbleft="${k}" aria-pressed="${B.left === k}" title="${cbEsc(cbWhyOf(k)[2])}">${cbWhyOf(k)[1]} <b>${out.get(k).length}</b></button>`).join('')}</div>${left}` : '');
}
// The three checks and the buttons.
function cbFootHtml(X) {
  const may = lnfMay(), ok = X.ok && !CB.busy, say = X.checks.filter(c => c.ok !== true);
  const tried = ST_RL.items.some(x => x && x.kind === 'launch' && (x.launch || {}).test && x.status === 'done');
  return `<div class="cb-foot"><div class="cb-checks">${X.checks.map(c => `<span class="cb-check is-${c.ok ? 'ok' : c.ok === false ? 'no' : 'ask'}" title="${cbEsc(c.why)}"><i>${cbIc(c.ok ? 'ok' : c.ok === false ? 'no' : 'ask')}</i>${c.t}</span>`).join('')}</div>`
    + `<div class="cb-btns">${may && !tried ? `<button type="button" class="sta-linkbtn" data-cbdo="test"${ok ? '' : ' disabled'} title="One paused campaign with one word and one size: upload it first, to see that Amazon takes the file">Small test file</button>` : ''}`
    + `<button type="button" class="ghost" data-cbdo="review"${ok ? '' : ' disabled'}>Send to review</button><button type="button" class="cb-dl" data-cbdo="file"${ok && may ? '' : ' disabled'}>${CB.busy === 'file' ? 'Making the file…' : 'Download bulk file'}</button></div>`
    + (say.length || !may ? `<p class="cb-saywhy" role="status">${say.map(c => cbEsc(c.why)).concat(may ? [] : [LNF_NO]).join(' ')}</p>` : '') + '</div>';
}
function cbDoneHtml(D) {
  const li = D.review ? ['Someone approves it in the review list.', 'Then the bulk file is downloaded there, and uploaded at Amazon.']
    : [`Open ${staBrandName(D.brand)}'s Amazon Ads console: Campaign manager, Bulk operations, Upload.`, 'Pick the file you just downloaded and look at Amazon\'s report on it.',
      D.test ? 'If Amazon takes it, one paused campaign is there. You can archive it.' : D.paused ? 'The campaigns are there, paused. Switch them on when you are ready.' : 'The campaigns run from their first day.'];
  return `<div class="cb-done"><span class="cb-check is-ok"><i>${cbIc('ok')}</i></span><h3>${cbEsc(D.t)}</h3><ol>${li.map(x => `<li>${cbEsc(x)}</li>`).join('')}</ol>`
    + `<div class="cb-btns"><button type="button" class="ghost" data-cbrl="1">Open the review list</button><button type="button" data-cbagain="1">${D.test ? 'Back to the build' : 'Build another'}</button></div></div>`;
}

/* ---------- a launch: to the review list, or as a file ---------- */
/** The build as a launch (ads/launch-file.js). test: one paused campaign with its last word, one size, the lowest budget. */
function cbLaunch(X, M, test) {
  const S = test ? X.on.slice(0, 1) : X.on, camp = c => ({ n: c.n, bud: c.bud, bid: c.lo, skus: S.map(x => x.sku), asins: S.map(x => x.asin),
    words: c.words.map(x => ({ t: x.t, bid: x.bid, o: x.w.o, c: x.w.c, sp: staR2(x.w.sp), s: staR2(x.w.s) })) });
  const L = { v: 1, goal: X.B.goal, pk: X.pk, prod: lnfText(X.prod) || X.pk, state: test ? 'paused' : X.B.state, start: lnfStart(''), tgt: X.tgt, camps: X.camps.map(camp) };
  if (!test) return L;
  const c = X.camps[X.camps.length - 1], w = c.words[c.words.length - 1];
  return Object.assign(L, { test: true, camps: [Object.assign(camp({ n: '', bud: CBC.MIN_BUD, lo: w.bid, words: [w] }), { n: lnfName(L.prod, X.pk, 'Exact', w.t + ' - test', new Set(M.names[X.brand])) })] });
}
function cbItem(X, M, L) {
  const ws = L.camps.flatMap(c => c.words), sum = ws.reduce((t, w) => cbSum(t, w), cbZero());
  const why = L.test ? 'A small test: does Amazon take a file with new campaigns?' : `${cbS(ws.length, 'word')} of ${L.prod} that already sell${ws.length === 1 ? 's' : ''}, at ACoS ${staPct(sum.s > 0 ? sum.sp / sum.s * 100 : null)} against a target of ${L.tgt}%, with no exact keyword running`;
  return lnfItem(X.brand, L, why, { c: sum.c, sp: staR2(sum.sp), o: sum.o, s: staR2(sum.s), win: M.win === '30' ? 'settled' : M.days[X.brand] + 'd' });
}
// what: 'review' (it waits there), 'file' (approved by this person, downloaded at once and kept as downloaded), 'test' (the same, the small one).
async function cbDo(what) {
  if (CB.busy) return;
  const M = cbModel(), X = cbBuild(M);
  if (!X || !X.ok || (what !== 'review' && !lnfMay())) return;
  const L = cbLaunch(X, M, what === 'test'), R = lnfRows(L);
  if (R.skip) { pkMsg('Not made: ' + R.skip, true); return; }
  CB.busy = what;
  renderBuilder();
  try {
    await ppchNeedPerson();
    const it = cbItem(X, M, L), me = String(ME.email || ''), now = Date.now(), n = `${cbS(L.camps.length, 'campaign')}, ${cbS(L.camps.reduce((t, c) => t + c.words.length, 0), 'word')}`;
    if (what === 'review') {
      await staRlSave(it, true);
      CB.done = { review: true, brand: X.brand, t: `Sent to the review list: ${n}.` };
    } else {
      Object.assign(it, { status: 'approved', approvedBy: me, approvedAt: now });
      it.trail.push(ppchEvent('approved'));
      await staRlSave(it, true);
      const batch = 'f' + now.toString(36), bad = await staRlMove(it, ['approved'], Object.assign({ status: 'exported', exportedAt: now, exportedBy: me, batch, batchAt: now, batchBy: me }, staBulkKeep(R)));
      if (bad) throw new Error(bad);
      await staBulkFiles(R.rows.map(row => ({ x: it, row })), L.test ? 'test' : 'launch');
      CB.done = { brand: X.brand, test: !!L.test, paused: L.state === 'paused', t: `The ${L.test ? 'test ' : ''}file is on this device: ${n}.` };
    }
    if (what !== 'test') { CB.b = null; CB.sel = new Set(); }
  } catch (e) { pkMsg(`Not ${what === 'review' ? 'sent' : 'downloaded'}: ${saveErrWhy(e)}`, true); }
  CB.busy = '';
  staRlBadge();
  renderBuilder();
}
/** A launch that waits in the review list, looked at again when its file is made: '' or why it is held. (What was green when it was sent may not
 *  be by now: a size sold out, somebody else gave a word its exact keyword.) */
function cbHold(x) {
  const L = x.launch || {}, b = x.brand, run = cbRunning(staEnt(b)), stock = (CP.stock || {})[b] || {}, age = cbStockAge(b);
  if (!run) return 'Amazon\'s list of keywords is not read yet.';
  cbPace();
  const dbl = L.test ? [] : (L.camps || []).flatMap(c => c.words.map(w => w.t)).filter(t => run.has(staWordKey(t)));
  if (dbl.length) return `"${dbl[0]}"${dbl.length > 1 ? ` and ${dbl.length - 1} more have` : ' has'} an exact keyword running by now: build it again.`;
  const low = [], off = [];
  (L.camps || []).forEach(c => c.skus.forEach((sku, i) => {
    let per = 0, m = null;
    try { per = (ADSX.lines(c.asins[i]) || {}).perDay || 0; } catch (e) { per = 0; }
    const u = Object.prototype.hasOwnProperty.call(stock, sku) ? Number(stock[sku]) || 0 : null, d = cbCover(u, per, age);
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
    ['Clicks', 'int', w => w.c], ['Ad spend', 'money', w => w.sp], ['Sales', 'money', w => w.s], ['ACoS', 'pct', w => r1(w.acos)], ['Target ACoS', 'pct', w => w.tgt], ['Campaigns now', 'int', w => w.cps], ['Start bid', 'money', w => (w.why ? null : cbBid(w, w.tgt))],
    ['Ready', 'text', w => (w.why ? 'No: ' + cbWhyOf(w.why)[1] : 'Yes')]], list)];
  if (X) sheets.push(pkSheet('Build', [['Campaign', 'text', r => r.c.n], ['Word', 'text', r => r.x.t], ['Match type', 'text', () => 'Exact'], ['Start bid', 'money', r => r.x.bid], ['Budget a day', 'money', r => r.c.bud], ['Orders', 'int', r => r.x.w.o],
    ['Sales', 'money', r => r.x.w.s], ['ACoS', 'pct', r => r1(r.x.w.acos)]], X.camps.flatMap(c => c.words.map(x => ({ c, x })))));
  const B = cbBoxes(words);
  return { page: 'Campaign builder', brand: CB.brand === 'ALL' ? 'Both brands' : staBrandName(CB.brand), from: W.from || '', to: W.to || '', winNote: M.win === '30' ? 'final figures' : '', sources: [['Search terms', ST.at || ''], ['Amazon\'s record (adEntities)', (ST.ent || {}).at || '']],
    filters: [['Words', box[1]], ['Product', CB.pf ? CB.pf.split('|')[1] : ''], ['Found in', CB.kind], ['At least this many orders', CB.min], ['Search', CB.q]], totals: CB_BOXES.map(([k, t]) => [t, B[k].n, 'int']),
    note: 'Ready to launch is also inside Find or Test.', sheets };
}
adsKit(() => pkExportReg('cbuild', cbXlSpec));

/* ---------- the page's controls: once ---------- */
function cbWire() {
  if (cbWire.on) return;
  cbWire.on = true;
  const pane = $('paneCbuild'), num = v => { const n = Number(String(v).replace(/[$,%\s]/g, '')); return isFinite(n) && n > 0 ? n : 0; };
  $('cbBrand').addEventListener('change', e => { CB.brand = e.target.value; CB.pf = ''; if (CB.b && CB.brand !== 'ALL' && !CB.b.key.startsWith(CB.brand + '|')) CB.b = null; renderBuilder(); });
  $('cbRlBtn').addEventListener('click', () => staRlOpen('cbuild'));
  let qT = 0;
  $('cbQ').addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => { CB.q = e.target.value.trim(); renderBuilder(); }, 180); });
  $('cbPf').addEventListener('change', e => { CB.pf = e.target.value; renderBuilder(); });
  $('cbSort').addEventListener('change', e => { const [k, up] = e.target.value.split('.'); CB.sort = { k, d: up ? 1 : -1 }; renderBuilder(); });
  $('cbMin').addEventListener('change', e => { CB.min = num(e.target.value) ? String(Math.round(num(e.target.value))) : ''; e.target.value = CB.min; renderBuilder(); });
  // what is drawn anew keeps the focus on the control just used
  const again = sel => { renderBuilder(); try { const el = pane.querySelector(sel); if (el) el.focus({ preventScroll: true }); } catch (x) { /* it is gone */ } };
  pane.addEventListener('click', async e => {
    const at = s => (e.target && e.target.closest ? e.target.closest(s) : null);
    let b;
    if ((b = at('[data-cbwin]'))) {
      if (b.disabled || CB.win === b.dataset.cbwin) return;
      CB.win = b.dataset.cbwin;
      if (cbLate(CB.win)) await cbMoreWait();
      renderBuilder();
    } else if ((b = at('[data-cbtab]'))) { CB.tab = b.dataset.cbtab; again(`#cbTabs [data-cbtab="${CB.tab}"]`); }
    else if ((b = at('[data-cbbox]'))) { CB.box = b.dataset.cbbox; CB.tab = 'words'; again(`[data-cbbox="${CB.box}"]`); }
    else if ((b = at('[data-cbsort]'))) { const k = b.dataset.cbsort; CB.sort = CB.sort.k === k ? { k, d: -CB.sort.d } : { k, d: k === 't' ? 1 : -1 }; again(`[data-cbsort="${k}"]`); }
    else if ((b = at('[data-cbkind]'))) { CB.kind = b.dataset.cbkind; again(`[data-cbkind="${CB.kind}"]`); }
    else if (at('#cbFilt')) { CB.more = !CB.more; renderBuilder(); }
    else if (at('[data-cbclear]')) { Object.assign(CB, { q: '', pf: '', kind: '', min: '' }); $('cbQ').value = ''; $('cbMin').value = ''; renderBuilder(); }
    else if (at('[data-cbunpick]')) { CB.sel = new Set(); renderBuilder(); }
    else if (at('[data-cbretry]')) { ST.loadErr = ''; ensureBuilder(); }
    else if ((b = at('[data-cbgo]'))) {
      // the ticked words of the same product come along; with none ticked, every ready word of it
      const w = cbModel().byKey.get(b.dataset.cbgo), p = w.brand + '|' + w.pk, on = [...CB.sel].filter(k => { const y = cbModel().byKey.get(k); return y.brand + '|' + y.pk === p; });
      cbStart(p, w.k, on.length ? on.concat(w.k) : null);
    } else if ((b = at('[data-cbpick]'))) {
      const p = b.dataset.cbpick, on = [...CB.sel].filter(k => { const y = cbModel().byKey.get(k); return y && y.brand + '|' + y.pk === p; });
      cbStart(p, '', on);
    } else if ((b = at('[data-cbdo]'))) { if (!b.disabled) await cbDo(b.dataset.cbdo); }
    else if (at('[data-cbrl]')) staRlOpen('cbuild');
    else if (at('#cbAgain') || at('[data-cbagain]')) { if (!(CB.done && CB.done.test) || at('#cbAgain')) CB.b = at('#cbAgain') && CB.b ? cbNew(CB.b.key) : null; CB.done = null; renderBuilder(); }
    else if (CB.b) {
      const B = CB.b;
      if ((b = at('[data-cbsz]'))) { B.sz = !B.sz; again('[data-cbsz]'); }
      else if ((b = at('[data-cbopen]'))) { const k = b.dataset.cbopen; if (B.open.has(k)) B.open.delete(k); else B.open.add(k); again(`[data-cbopen="${k}"]`); }
      else if ((b = at('[data-cbleft]'))) { B.left = B.left === b.dataset.cbleft ? '' : b.dataset.cbleft; again(`[data-cbleft="${b.dataset.cbleft}"]`); }
      else if ((b = at('[data-cbdrop]'))) { B.drop.add(b.dataset.cbdrop); B.force.delete(b.dataset.cbdrop); renderBuilder(); }
      else if ((b = at('[data-cbadd]'))) { B.drop.delete(b.dataset.cbadd); B.force.add(b.dataset.cbadd); renderBuilder(); }
      else if ((b = at('[data-cbstate]'))) { B.state = b.dataset.cbstate; again(`[data-cbstate="${B.state}"]`); }
      else if ((b = at('[data-cbgoal]'))) B.goal = b.dataset.cbgoal;
    }
  });
  pane.addEventListener('change', e => {
    const t = e.target, B = CB.b, d = t.dataset || {};
    if (d.cbtick) { if (t.checked) CB.sel.add(d.cbtick); else CB.sel.delete(d.cbtick); renderBuilder(); return; }
    if (d.cball) { const M = cbModel(); pane.querySelectorAll('[data-cbtick]').forEach(i => { if (t.checked && M.byKey.has(i.dataset.cbtick)) CB.sel.add(i.dataset.cbtick); else CB.sel.delete(i.dataset.cbtick); }); renderBuilder(); return; }
    if (!B) return;
    // a value that is not one is put back
    if (d.cbprod) cbStart(t.value, '', [...CB.sel].filter(k => { const y = cbModel().byKey.get(k); return y && y.brand + '|' + y.pk === t.value; }));
    else if (d.cbsize) { const X = cbBuild(cbModel()), on = new Set(X.on.map(x => x.asin)); if (t.checked) on.add(d.cbsize); else on.delete(d.cbsize); B.sizes = on; renderBuilder(); }
    else if (d.cbname) { B.prod = lnfText(t.value) || null; renderBuilder(); }
    else if (d.cbtgt) { const v = num(t.value); if (v >= 1 && v <= 100) { B.tgt = Math.round(v * 10) / 10; B.bids = {}; } renderBuilder(); }
    else if (d.cbtotal) { const v = num(t.value); if (v) { B.total = staR2(v); B.buds = {}; } renderBuilder(); }
    else if (d.cbbid) { const v = num(t.value); if (v >= STA.MIN_BID && v <= 100) B.bids[d.cbbid] = staR2(v); renderBuilder(); }
    else if (d.cbbud) { const v = num(t.value); if (v >= LNF.MIN_BUD && v <= 10000) B.buds[d.cbbud] = staR2(v); renderBuilder(); }
  });
}
adsKit(() => pkLayoutPaint($('paneCbuild')));   // its header and footer: the page kit filled the others' before this page had joined
