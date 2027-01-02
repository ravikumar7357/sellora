/* ================= ADS · CAMPAIGNS: Portfolio → Campaign → Ad group → Target → Search term (UI 5, 17 Dec 2026; the first edits 30 Dec 2026) =================
 * Screen: Advertising › Optimise › Campaigns (tab 'camp', pane paneCamp, address #camp; core/nav.js calls ensureCamps). It comes
 * with Search Term Analysis's right (TAB_INHERIT camp: 'st'), like N-Gram Analysis and PPC History.
 *
 * WHAT CAN BE CHANGED HERE (30 Dec 2026, vishesh: "give more flexibility to edit and take action in campaigns via Sellora"): at the CAMPAIGN level a
 * campaign is switched on or paused, one by its switch or several by their ticks (ads/campaigns-edit.js). A change goes where every Advertising page's
 * changes go: the review list, and from there the bulk file. Apply to Amazon stands in the bar of ticked rows, locked. A campaign's daily budget, an ad group's
 * default bid and state, and a target's bid and state are changed in the table, and a campaign's bidding and placement % in its edit panel (ads/campaigns-panel.js).
 * Portfolios and search terms are read only here.
 *
 * Data: NOTHING NEW is read where the page already has it. Search Term Analysis's one load (staLoadSure: the target, search-
 * term and ad-group reports, the settled and recent windows, adEntities) is shared — opened once, never fetched twice — and the
 * figures are added up by ads/campaigns-calc.js. The one extra read is adPortfolios (the backend's ent run writes it beside
 * adEntities: each brand's portfolio names and which portfolio each campaign is in), once per visit; while it is not written,
 * the page starts at the campaign level and says so in one line. A side run of ent writes side_adPortfolios (the test server):
 * read when adPortfolios is not there.
 * THE WINDOW (22 Dec 2026): Search Term Analysis's own (STA_WINS): 7, 14 and 30 days; under More, 60 days and 30 days to yesterday.
 * 30 DAYS ENDS 8 DAYS BACK, so that all its sales are in ("final figures", said beside the dates); the others end yesterday. The
 * 14- and 60-day reports are read only when one of them is picked (campsLate). The next step of a search term is judged on the
 * 30 days whatever window is picked to yesterday, as Search Term Analysis judges it.
 *
 * Levels: a breadcrumb at the top (All portfolios › Portfolio › Campaign › Ad group › Target); a row's name is a real link one
 * level down (a click anywhere on the row follows it), the breadcrumb goes back up, and the level is in the address
 * (#camp?brand=SP&win=30&cp=SP:123&ag=SP:456&tg=table runner|broad), so Back works and a link opens the same view. One table a
 * level: the name, (search terms: the next step), Spend, Sales, ACoS, Orders, CPC, CVR, Impressions, then the level's own
 * columns; a totals row that equals the row above; the column picker (core/page-kit.js pkTableKit); 25 rows a page.
 * At the search-term level the next step is Search Term Analysis's own verdict (staModel, read — never worked out again here),
 * with "Open in Search Term Analysis" as a real link (#st?brand=…&win=…&q=…). Download Excel: the level on screen (pkExport).
 * The chips over the campaigns (All · On · Paused · Above target ACoS · Changes waiting) only pick which rows show; the one picked is in the address (show=).
 * Main functions: ensureCamps, renderCamps, campsXlSpec. */

// The page's state: tab ('' the campaigns | 'par' the parents: ads/campaigns-parents.js), brand ('ALL' | 'SP' | 'CPC'), window (a key of STA_WINS), the search, the chip picked over the campaigns (show), the sort, the page of rows, the level's keys
// (address keys, see campsLevel), and adPortfolios as read (pf: the cache or null; pfFrom: which name answered; pfErr).
const CAMPS = { tab: '', brand: 'ALL', win: '30', q: '', show: 'all', sort: { k: 'sp', d: -1 }, pg: 0, path: {}, pf: null, pfFrom: '', pfErr: '', pfRead: false,
  ix: null, ixKey: '', model: null, last: null, hold: false };
const CAMPS_PF_NAMES = ['adPortfolios', 'side_adPortfolios'];
// The figure columns, in the agreed order (after the name and the next step): [key, heading, tip].
const CAMPS_FIGS = [['sp', 'Spend', 'Ad spend over the window'], ['s', 'Sales', 'Sales Amazon credits to the ads within 7 days of the click, as the Ads console shows them (30 days to yesterday: within 30 days of it, so it reads a little higher)'],
  ['acos', 'ACoS', 'Spend ÷ sales, from the sums (never averaged)'], ['o', 'Orders', 'Orders Amazon credits to the ads'],
  ['cpc', 'CPC', 'Spend ÷ clicks'], ['cvr', 'CVR', 'Orders ÷ clicks'], ['i', 'Impressions', 'Times the ads were shown'], ['c', 'Clicks', 'Clicks on the ads']];

// The page kit's header and footer for this page (core/page-kit.js PK_PAGES; this file is joined after the kit, so it adds its own).
if (typeof PK_PAGES !== 'undefined') {
  PK_PAGES.camp = { t: 'Campaigns', q: 'Where does the ad money go, from portfolio down to the search term?',
    how: 'Every figure from portfolio down to target is the keyword-and-target report of the window picked: a target is its own row, an ad group, a campaign and a portfolio add up their targets, so each level\'s total is the row above. Under a target, its search terms come from the search-term report; the two reports never match to the cent, and terms under 3 clicks with no order are kept only as a total per brand, so what the listed terms do not cover is one row of its own, "Small terms and report difference". A search term\'s next step is Search Term Analysis\'s, as that page judges it: on 30 days, over the days with final figures (8–37 ago). Names, states, budgets and bids are Amazon\'s record, as last read. A campaign can be switched on or paused here, one by its switch or several by their ticks; its daily budget, an ad group\'s default bid and a target\'s bid are changed in the table, and Edit under a campaign\'s name opens all of its settings, its bidding and placements too. A change goes to the review list, and from there into the bulk file. Nothing is sent to Amazon from this page: Apply to Amazon is locked.',
    soon: ['A campaign\'s name, end date and portfolio'] };
}

/* ---------- three sets of columns (the new look, 23 Dec 2026) ----------
 * The table shows five to seven columns, so nothing is pushed off to the side: the money, the traffic, or the settings at Amazon. A set
 * only picks what the page kit's Columns menu shows and hides (sellora.cols.camp; the search terms, which have no settings, keep their own
 * choice: camp-st), so any column can still be added there. The Excel file always holds every column. With the layout off: every column. */
const CAMPS_SETS = {
  money: ['Money', ['Spend', 'Sales', 'ACoS', 'Orders', 'State', 'Daily budget', 'Campaigns', 'Default bid', 'Bid']],
  traffic: ['Traffic', ['Spend', 'Impressions', 'Clicks', 'CPC', 'CVR']],
  settings: ['Settings', ['State', 'Daily budget', 'Bidding', 'Targeting', 'Top of search', 'Product pages', 'Campaigns', 'Default bid', 'Targets', 'Match', 'Bid', 'Search terms']],
};
const CAMPS_COLS_ALL = ['Spend', 'Sales', 'ACoS', 'Orders', 'CPC', 'CVR', 'Impressions', 'Clicks', 'Brand', 'State', 'Daily budget', 'Bidding', 'Top of search', 'Rest of search', 'Product pages',
  'Targeting', 'Ad groups', 'Campaigns', 'Default bid', 'Targets', 'Match', 'Bid', 'Search terms'];
const campsSetHides = k => CAMPS_COLS_ALL.filter(c => !CAMPS_SETS[k][1].includes(c));
// Who has the Money columns as they were until 30 Dec 2026 gets the new ones among them (the budget and the bids that can be changed) once; any other choice of columns stays as it is.
const CAMPS_MONEY_NEW = ['Daily budget', 'Default bid', 'Bid'];
function campsMoneyMore(page) {
  try {
    if (localStorage.getItem('sellora.camps.money2')) return;
    localStorage.setItem('sellora.camps.money2', '1');
    const hid = pkColsOf(page), old = campsSetHides('money').concat(CAMPS_MONEY_NEW);
    if (hid.length === old.length && old.every(c => hid.includes(c))) pkColsSet(page, campsSetHides('money'));
  } catch (e) { /* no storage: the columns stay */ }
}
const campsNewLook = () => { try { return document.documentElement.classList.contains('sx-on'); } catch (e) { return false; } };
const campsColsPage = lvl => (lvl === 'st' ? 'camp-st' : 'camp');
// The buttons over the table: the set the columns on view are, or none once a column was added or taken away.
function campsSetsHtml(lvl) {
  const hid = pkColsOf(campsColsPage(lvl)), is = k => { const h = campsSetHides(k); return h.length === hid.length && h.every(c => hid.includes(c)); };
  return `<span class="seg camps-sets" role="group" aria-label="Which columns">${Object.keys(CAMPS_SETS).filter(k => k !== 'settings' || lvl !== 'st')
    .map(k => `<button type="button" class="segbtn${is(k) ? ' on' : ''}" data-campsset="${k}" aria-pressed="${is(k)}">${CAMPS_SETS[k][0]}</button>`).join('')}</span>`;
}
const campsSetsSoon = () => { if (campsNewLook() && CAMPS.last && !cparOn()) setTimeout(() => { $('campsSets').innerHTML = campsSetsHtml(CAMPS.last.level); }, 0); };

/* ---------- the data ---------- */
// Can this window be shown? 30 days always; the others once both their reports (search terms and targets) are in.
const campsWinOn = k => k === '30' || (staWinOn(k) && !!(staWinCache(staWinDef(k).tg) || {}).d);
// The window in use: the one picked, or 30 days while its reports are not there.
const campsWin = () => (campsWinOn(CAMPS.win) ? CAMPS.win : '30');
// 14 and 60 days are read when they are picked, not before (six big reports no other window needs: staMoreFor).
const campsLate = k => (k === '14' || k === '60') && !campsWinOn(k) && ST.more !== 'done';
// The reports came in, or failed (search-terms.js staWinBars): the page draws the window it waits for.
function campsMoreIn() { if (CAMPS.hold || cparOn()) return; if (CAMPS.win === '14' || CAMPS.win === '60') renderCamps(); else campsWinDraw(); }
async function campsMoreWait() {
  staMoreFor();
  CAMPS.hold = true;                                  // the loading screen, with the button picked already on
  if (staHave()) { staLoadScreen('camp'); campsWinDraw(); }
  await STA_MORE_P;
  CAMPS.hold = false;
}
// The brands on view: only those this account may see (adBrands, core/access.js: the brand set for the person in Settings → Access).
const campsBrands = () => (CAMPS.brand === 'ALL' ? staMyBrands() : [CAMPS.brand]);
// adPortfolios, once per visit (adPortfolios, else side_adPortfolios). A cache not written yet is not an error.
let CAMPS_PF_LOADING = null;
function campsPfLoad(again) {
  if (CAMPS.pfRead && !again) return Promise.resolve();
  if (!CAMPS_PF_LOADING) {
    CAMPS_PF_LOADING = (async () => {
      let err = '';
      for (const name of CAMPS_PF_NAMES) {
        try {
          const r = await baCall({ cache: name });
          const d = (r && r.data) || null;
          if (d && d.d) { CAMPS.pf = d; CAMPS.pfFrom = name; CAMPS.pfErr = ''; CAMPS.pfRead = true; return; }
        } catch (e) {
          const m = String((e && e.message) || e);
          if (!/nothing cached/i.test(m)) err = m;
        }
      }
      CAMPS.pf = null; CAMPS.pfFrom = ''; CAMPS.pfErr = err; CAMPS.pfRead = !err;
    })().finally(() => { CAMPS_PF_LOADING = null; });
  }
  return CAMPS_PF_LOADING;
}
// One brand's adPortfolios, or null.
const campsPfOf = b => (CAMPS.pf && CAMPS.pf.d && CAMPS.pf.d[b] && CAMPS.pf.d[b].pf ? CAMPS.pf.d[b] : null);
// The index of the brands and window on screen (campaigns-calc.js), built again only when a store under it changes.
function campsIx() {
  const win = campsWin(), brands = campsBrands();
  const key = [brands.join(','), win, ST.at, (ST.set || {}).at, (ST.tset || {}).at, (ST.rec || {}).at, (ST.trec || {}).at, (ST.ent || {}).at,
    ((ST.wx || {})[staWinDef(win).st] || {}).at, ((ST.wx || {})[staWinDef(win).tg] || {}).at,
    (CAMPS.pf || {}).at, CAMPS.pfFrom].join('|');
  if (CAMPS.ix && CAMPS.ixKey === key) return CAMPS.ix;
  const by = {};
  brands.forEach(b => {
    const st = staTermsOf(b, win), tg = staTgtsOf(b, win);
    by[b] = { tg: tg.rows || [], st: st.rows || [], pf: campsPfOf(b), small: { n: st.dropped || 0, sp: st.dropSpend || 0 }, from: tg.from || st.from || '', to: tg.to || st.to || '' };
  });
  CAMPS.ix = campsIndex({ brands, by, name: staName });
  CAMPS.ix.win = { from: (by[brands.find(b => by[b].from)] || {}).from || '', to: (by[brands.find(b => by[b].from)] || {}).to || '' };
  CAMPS.ixKey = key;
  CAMPS.model = null;
  return CAMPS.ix;
}
// Search Term Analysis's model for the brand and window on screen (the next step of each search term), kept until the index
// changes. On 30 days to yesterday it is the 30 days' ('30'): no negative is suggested on days whose sales are still coming in.
// Its own model (STM) is put back, so that page is not made to build its model again.
const campsNextWin = () => (campsWin() === '30y' ? '30' : campsWin());
function campsModel() {
  const lists = typeof STS !== 'undefined' ? STS.stamp || 0 : 0;      // Lists & settings changed (a target, a brand term): the next steps too
  if (CAMPS.model && CAMPS.modelAt === lists) return CAMPS.model;
  CAMPS.modelAt = lists;
  const keep = typeof STM !== 'undefined' ? STM : null;
  try { CAMPS.model = staModel(CAMPS.brand, campsNextWin()); } catch (e) { CAMPS.model = { byKey: new Map(), err: String((e && e.message) || e) }; }
  if (keep && keep !== CAMPS.model) STM = keep;
  return CAMPS.model;
}

/* ---------- the address ---------- */
// The page's state as the address holds it (only what is not the default).
function campsQuery(path) {
  if (cparOn()) return Object.fromEntries(Object.entries({ tab: 'par', brand: CAMPS.brand !== 'ALL' ? CAMPS.brand : '', win: CPAR.win !== '30' ? CPAR.win : '', q: CAMPS.q || '', show: CPAR.show !== 'all' ? CPAR.show : '',
    p: CPAR.par, k: CPAR.par ? CPAR.kid : '', view: CPAR.view,
    sort: CAMPS.sort.k !== 'sp' || CAMPS.sort.d !== -1 ? CAMPS.sort.k + (CAMPS.sort.d > 0 ? '.up' : '') : '' }).filter(([, v]) => v));
  const P = path || CAMPS.path;
  const o = { brand: CAMPS.brand !== 'ALL' ? CAMPS.brand : '', win: CAMPS.win !== '30' ? CAMPS.win : '', pf: P.pf || '', cp: P.cp || '', ag: P.ag || '', tg: P.tg || '',
    q: CAMPS.q || '', show: CAMPS.show !== 'all' ? CAMPS.show : '', sort: CAMPS.sort.k !== 'sp' || CAMPS.sort.d !== -1 ? CAMPS.sort.k + (CAMPS.sort.d > 0 ? '.up' : '') : '' };
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v));
}
const campsHref = path => { const q = new URLSearchParams(campsQuery(path)).toString(); return '#camp' + (q ? '?' + q : ''); };
// Read the address (o from pkHashGet): reset = every key not in it goes back to its default (Back / Forward inside the page).
function campsFromHash(reset) {
  const h = adsKit(() => pkHashGet('camp')) || {};
  if (!reset && !Object.keys(h).length) return;
  CAMPS.tab = h.tab === 'par' ? 'par' : '';
  if (cparOn()) Object.assign(CPAR, { show: CPAR_SHOWS.some(x => x[0] === h.show) ? h.show : 'all', win: CPAR_WINS.some(x => x[0] === h.win) ? h.win : '30', par: h.p || '', kid: h.k || '', view: h.view === 'list' || h.view === 'map' ? h.view : '', all: false, up: false });
  CAMPS.brand = ['SP', 'CPC'].includes(h.brand) ? h.brand : 'ALL';
  if (!cparOn()) CAMPS.win = STA_WINS.some(w => w.k === h.win) ? h.win : '30';
  CAMPS.q = h.q || '';
  CAMPS.show = CAMPS_SHOWS.some(x => x[0] === h.show) ? h.show : 'all';
  const s = /^(\w+)(\.up)?$/.exec(h.sort || '');
  CAMPS.sort = s && (['name'].concat(CAMPS_FIGS.map(f => f[0]))).includes(s[1]) ? { k: s[1], d: s[2] ? 1 : -1 } : { k: 'sp', d: -1 };
  CAMPS.path = { pf: h.pf || '', cp: h.cp || '', ag: h.ag || '', tg: h.tg || '' };
  CAMPS.pg = 0;
  if ($('campsBrand')) $('campsBrand').value = CAMPS.brand;
  if ($('campsFilter')) $('campsFilter').value = CAMPS.q;
}
// Back / Forward between levels (and a link to #camp?… while the page is open): the address says where.
window.addEventListener('hashchange', () => {
  if (typeof TAB_NOW === 'undefined' || TAB_NOW !== 'camp' || $('paneCamp').classList.contains('hide')) return;
  if (String(location.hash || '').slice(1).split('?')[0] !== 'camp') return;
  campsPopClose();
  campsFromHash(true);
  renderCamps();
});

/* ---------- opening the page ---------- */
async function ensureCamps() {
  campsFromHash(false);
  campsWinDraw();
  const load = staLoadSure();   // started first: the page then draws "loading", not the last failure's error
  if (!staHave()) renderCamps();
  await Promise.all([load.catch(e => { ST.loadErr = String((e && e.message) || e); }), campsPfLoad()]);
  staRlHave().then(read => { if (read) { staRlBadge(); if (!$('paneCamp').classList.contains('hide')) renderCamps(); } });   // (not waited for: the figures show first)
  staTitlesLater();
  if (campsLate(CAMPS.win)) await campsMoreWait();   // a link to 14 or 60 days: the page opens on it
  renderCamps();
}
// Newer data behind the page (the backend's live updates): read again and redraw while it is open.
let CAMPS_NEWER_T = 0;
window.addEventListener('sellora-cache', e => {
  const n = e.detail && e.detail.name;
  if (!n || !(CAMPS_PF_NAMES.includes(n) || (typeof STA_CACHES !== 'undefined' && STA_CACHES.includes(n)))) return;
  clearTimeout(CAMPS_NEWER_T);
  CAMPS_NEWER_T = setTimeout(async () => {
    if (CAMPS_PF_NAMES.includes(n)) await campsPfLoad(true); else { await new Promise(r => setTimeout(r, 1200)); await staLoadSure().catch(() => false); }
    if (!$('paneCamp').classList.contains('hide')) renderCamps();
  }, 900);
});

/* ---------- drawing ---------- */
const campsEsc = s => staEsc(s);
const campsMoney = v => (v == null || !isFinite(v) ? '—' : (v < 0 ? '−' : '') + staMoney(Math.abs(v)));
const campsMoney0 = v => (v == null || !isFinite(v) ? '—' : (v < 0 ? '−' : '') + staMoney0(Math.abs(v)));
const campsInt = v => (v < 0 ? '−' : '') + staInt(Math.abs(Math.round(v)));
// One figure of a row, as a cell's text (null: no value, "—").
function campsFigTxt(k, f) {
  const R = campsRates(f);
  if (k === 'sp' || k === 's') return campsMoney0(f[k]);
  if (k === 'acos') return R.acos == null ? '—' : staPct(R.acos);
  if (k === 'cpc') return R.cpc == null ? '—' : campsMoney(R.cpc);
  if (k === 'cvr') return R.cvr == null ? '—' : staPct(R.cvr);
  return campsInt(f[k] || 0);
}
// A figure's value for sorting and the Excel file (null = none: sorts last both ways).
function campsFigVal(k, f) {
  const R = campsRates(f);
  if (k in R) return R[k];
  return f[k] || 0;
}
// ACoS against the brand's own target and break-even (Lists & settings, else none): good at or under target, over break-even bad.
function campsAcosTone(b, f) {
  const a = campsRates(f).acos;
  if (a == null) return f.sp > 0 ? 'bad' : '';
  let fb = null;
  try { fb = staFb(b); } catch (e) { fb = null; }
  if (!fb) return '';
  return a <= fb.tgt ? 'good' : a > fb.be ? 'bad' : 'warn';
}
// The window as words: "Last 7 days · 15 – 21 Dec · sales still coming in", "30 days · 14 Nov – 13 Dec · final figures".
function campsWinTxt(IX) {
  const w = campsWin(), W = IX.win || {};
  const days = W.from ? staRange(W.from, W.to) : '';
  const note = w === '7' ? 'sales still coming in' : W.from ? adsKit(() => adsFinalTxt(W.from, W.to)) : '';
  return (w === '30' || w === '30y' ? staWinDef(w).t : 'Last ' + staWinDef(w).t) + (days ? ' · ' + days : '') + (note ? ' · ' + note : '');
}
// The date window's buttons, each with its days, and the days on screen in words beside them (ads/ads-dates.js). 7 days only once its
// report is in; 14 and 60 days can be picked before they are read (campsLate).
function campsWinDraw() {
  const el = $('campsWin');
  if (!el) return;
  if (cparOn()) { cparWinDraw(el); return; }      // (the parents have reports of their own)
  const wait = !!CAMPS.hold && !campsWinOn(CAMPS.win), on = wait ? CAMPS.win : campsWin(), late = k => k === '14' || k === '60';
  const daysOf = k => (campsWinOn(k) ? ['SP', 'CPC'].map(b => staTgtsOf(b, k)).find(x => x && x.from) : null);
  el.innerHTML = STA_WINS.map(w => {
    const k = w.k, can = campsWinOn(k), ask = campsLate(k) && ST.more !== 'busy' && staHave(), D = daysOf(k);
    const days = D ? adsKit(() => pkChipDates(k === '30' ? 'settled' : 'calendar', D.from, D.to)) || '' : '';
    const why = can || ask ? '' : late(k) && ST.more === 'busy' ? 'loading…' : late(k) ? 'coming soon' : 'not read yet';
    return `<button type="button" class="segbtn${on === k ? ' on' : ''}" data-campswin="${k}"${w.more ? ` data-more="${w.more}"` : ''} aria-pressed="${on === k}"${why ? ` disabled title="${w.t}: ${why === 'coming soon' ? 'the backend has not written this report yet' : why}"` : ''}>${w.t}${days}${why ? `<small>${why}</small>` : ''}</button>`;
  }).join('');
  const D = wait ? null : daysOf(on);
  adsKit(() => adsWhen('campsWhen', D && D.from, D && D.to, { note: D && adsFinalTxt(D.from, D.to) }));
}
// The level's own columns, after the figures: [heading, cell(row) → html, value(row) for Excel, type].
function campsCols(level) {
  const E = b => { try { return staEnt(b); } catch (e) { return null; } };
  const cpE = r => { const x = E(r.b); return (x && x.cp && x.cp[r.id]) || null; };
  const agE = r => { const x = E(r.b); return (x && x.ag && x.ag[r.id]) || null; };
  const tgE = r => { try { return staEntOf(r.b, r.agId, r.name, r.mt); } catch (e) { return null; } };
  const txt = v => (v == null || v === '' ? '<span class="sta-dash">—</span>' : campsEsc(v));
  const state = s => (s ? `<span class="camps-state is-${campsEsc(String(s).toLowerCase())}">${campsEsc(String(s).charAt(0) + String(s).slice(1).toLowerCase())}</span>` : '<span class="sta-dash">—</span>');
  const pct = v => (v == null ? '<span class="sta-dash">—</span>' : Number(v) + '%');
  const brand = ['Brand', r => staBadge(staBrandName(r.b), 'brand-' + r.b), r => staBrandName(r.b), 'text'];
  const strat = { LEGACY_FOR_SALES: 'Down only', AUTO_FOR_SALES: 'Up and down', MANUAL: 'Fixed' };
  if (level === 'pf') return [brand, ['Campaigns', r => staInt(r.kids.size), r => r.kids.size, 'int']];
  if (level === 'cp') {
    return [brand,
      ['State', r => campsSwitchHtml(r) || state((cpE(r) || [])[1]), r => (cpE(r) || [])[1] || null, 'text'],
      ['Daily budget', r => campsValueHtml('budget', r) || (() => { const v = (cpE(r) || [])[2]; return v > 0 ? staMoney(v) : txt(''); })(), r => (cpE(r) || [])[2] || null, 'money'],
      ['Bidding', r => txt(strat[(cpE(r) || [])[3]] || (cpE(r) || [])[3]), r => strat[(cpE(r) || [])[3]] || (cpE(r) || [])[3] || null, 'text'],
      ['Top of search', r => pct(cpE(r) ? cpE(r)[4] : null), r => (cpE(r) ? cpE(r)[4] : null), 'pct'],
      ['Rest of search', r => pct(cpE(r) ? cpE(r)[5] : null), r => (cpE(r) ? cpE(r)[5] : null), 'pct'],
      ['Product pages', r => pct(cpE(r) ? cpE(r)[6] : null), r => (cpE(r) ? cpE(r)[6] : null), 'pct'],
      ['Targeting', r => txt(((cpE(r) || [])[7] || '').toLowerCase()), r => ((cpE(r) || [])[7] || '').toLowerCase() || null, 'text'],
      ['Ad groups', r => staInt(r.kids.size), r => r.kids.size, 'int']];
  }
  if (level === 'ag') {
    return [['State', r => campsSmallSwitch(r) || state((agE(r) || [])[3]), r => (agE(r) || [])[3] || null, 'text'],
      ['Default bid', r => campsValueHtml('agbid', r) || txt(''), r => (agE(r) || [])[2] || null, 'money'],
      ['Targets', r => staInt(r.kids.size), r => r.kids.size, 'int']];
  }
  if (level === 'tg') {
    const match = r => (/^(broad|phrase|exact)$/i.test(r.mt || '') ? String(r.mt).toLowerCase() : r.mt ? 'auto / product' : '');
    return [['Match', r => txt(match(r)), r => match(r) || null, 'text'],
      ['State', r => campsSmallSwitch(r) || state((tgE(r) || {}).st), r => (tgE(r) || {}).st || null, 'text'],
      ['Bid', r => campsValueHtml('bid', r) || txt(''), r => (tgE(r) || {}).bid || null, 'money'],
      ['Search terms', r => staInt(r.terms.length), r => r.terms.length, 'int']];
  }
  return [];
}
// A search term's next step: Search Term Analysis's verdict and action, read from its model (null when it has none for it).
function campsNext(r) {
  const M = campsModel(), m = M.byKey && M.byKey.get('t:' + r.b + '|' + r.agId + '|' + staLow(r.name));
  const link = `<a class="camps-stlink" href="#st?${campsEsc(new URLSearchParams({ brand: r.b, win: campsNextWin(), q: r.name }).toString())}" title="Open this search term in Search Term Analysis${campsNextWin() === '30' ? ', on the 30 days (final figures) the next step is judged on' : ''}">Open in Search Term Analysis →</a>`;
  if (!m) return { html: `<span class="sta-dash">Not judged</span>${link}`, txt: '' };
  const main = (m.badges || [])[0], act = (STA_ACTS.find(a => a[0] === staActOf(m)) || ['', 'No change'])[1];
  const why = String(m.hold || m.ev || '').replace(/<[^>]+>/g, '').trim();
  const words = act === 'Watch / hold' ? (m.hold ? 'Hold' : 'No change') : act;
  return { html: `<div class="camps-next">${main ? staBadge(main[0], main[1], main[2]) : ''}<span class="camps-act is-${campsEsc(staActOf(m))}"${why ? ` title="${campsEsc(why)}"` : ''}>${campsEsc(words)}</span></div>${link}`,
    txt: [main ? main[0] : '', words].filter(Boolean).join(' · ') };
}
// The sorted, searched rows of the level (the remainder row is never sorted or searched away: it is drawn last on its own).
function campsRows(L) {
  const q = staLow(CAMPS.q), k = CAMPS.sort.k, d = CAMPS.sort.d;
  let rows = L.rows.slice();
  if (q) rows = rows.filter(r => staLow(r.name).includes(q) || (L.level === 'cp' && staLow(staBrandName(r.b)).includes(q)));
  if (L.level === 'cp' && CAMPS.show !== 'all') rows = rows.filter(r => campsShows(r, CAMPS.show));
  const val = r => (k === 'name' ? r.name : campsFigVal(k, r.f));
  return rows.sort((a, z) => {
    const x = val(a), y = val(z), ea = x == null, ez = y == null;
    if (ea || ez) return ea === ez ? 0 : ea ? 1 : -1;
    const c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true, sensitivity: 'base' });
    return (d > 0 ? c : -c) || String(a.name).localeCompare(String(z.name));
  });
}
const CAMPS_DOWN = { pf: 'cp', cp: 'ag', ag: 'tg', tg: 'st' };
// The keys one level down from a row.
function campsPathOf(L, r) {
  const P = Object.assign({}, L.path);
  if (r.kind === 'pf') return { pf: r.key };
  if (r.kind === 'cp') return Object.assign({ pf: P.pf || '' }, { cp: r.key });
  if (r.kind === 'ag') return { pf: P.pf || '', cp: P.cp, ag: r.key };
  if (r.kind === 'tg') return { pf: P.pf || '', cp: P.cp, ag: P.ag, tg: r.tg };
  return null;
}
/* THE ACoS AGAINST ITS RANGE (23 Dec 2026, step 9 of the plan): the good range of the row's own brand (atgOf, ads/ads-numbers.js: its target in Lists & settings, 25 to 35% without one), marked on a
 * line from 0 to 60%, with its word: In range, Low (room to grow) or High. box: under a tile's figure, else in a row, the figure between them.
 * The figure's own colour stays what it was: against the brand's target, where one is set. '' without the drawing (ads/ads-cards.js). */
function campsRange(v, band, box) {
  return adsKit(() => {
    const x = crdAcos(v, band), w = `<small class="ac-w${x ? ' is-' + x.k : ''}">${x ? x.t : 'No sales'}</small>`;
    return box ? `<span class="camps-tr">${adsRange(v, { band, box: true })}${w}</span>`
      : `<span class="ac-cell">${adsRange(v, { band })}<span class="ac-n"><b>${v == null ? '—' : staPct(v)}</b>${w}</span></span>`;
  }) || '';
}
// The range of a level's own figure: its brand's, or both brands' weighted by their sales on the level.
const campsBandOf = L => (L.parent.b ? atgOf(L.parent.b) : atgBand(campsBrands(), b => L.rows.reduce((t, r) => t + (r.b === b ? r.f.s || 0 : 0), 0)));
// The tiles above the table: the row the level opens (or the brands' total), its figures.
function campsSumHtml(L) {
  const f = L.parent.f, R = campsRates(f), kind = L.parent.kind === 'all' ? '' : CAMPS_KIND[L.parent.kind];
  const tone = L.parent.b ? campsAcosTone(L.parent.b, f) : '';
  const tile = (k, l, v, cls, tip, foot) => `<div class="camps-tile is-${k}${cls ? ' ' + cls : ''}"${tip ? ` title="${campsEsc(tip)}"` : ''}><small>${campsEsc(l)}</small><b>${v}</b>${foot || ''}</div>`;
  return tile('sp', 'Spend', campsMoney0(f.sp)) + tile('s', 'Sales', campsMoney0(f.s))
    + tile('acos', 'ACoS', R.acos == null ? '—' : staPct(R.acos), tone ? 'tone-' + tone : '', 'Spend ÷ sales of ' + (kind ? 'this ' + kind.toLowerCase() : 'the brands in view'), campsRange(R.acos, campsBandOf(L), true))
    + tile('o', 'Orders', staInt(f.o)) + tile('cpc', 'CPC', R.cpc == null ? '—' : staMoney(R.cpc)) + tile('cvr', 'CVR', R.cvr == null ? '—' : staPct(R.cvr))
    + tile('i', 'Impressions', staInt(f.i)) + tile('c', 'Clicks', staInt(f.c));
}
// The breadcrumb: each level a real link up; the one on screen marked.
function campsCrumbsHtml(L) {
  const parts = L.crumbs.map((c, i) => {
    const last = i === L.crumbs.length - 1;
    const path = { pf: '', cp: '', ag: '', tg: '' };
    L.crumbs.slice(1, i + 1).forEach(x => { path[x.level] = x.key; });
    const lvl = i === 0 ? '' : `<i class="camps-lvl is-${c.level}">${campsEsc(CAMPS_KIND[c.level])}</i>`;
    return last ? `<span class="camps-crumb is-on" aria-current="page">${lvl}${campsEsc(c.name)}</span>`
      : `<a class="camps-crumb" href="${campsEsc(campsHref(path))}">${lvl}${campsEsc(c.name)}</a>`;
  });
  return parts.join('<span class="camps-sep" aria-hidden="true">›</span>');
}
// The status line: the window, what the data is, and the one-line notes.
function campsMsgHtml(IX) {
  const bits = [`<span>${campsEsc(campsWinTxt(IX))}</span>`];
  if (!IX.hasPf) {
    const why = CAMPS.pfErr ? `Portfolios could not be read (${campsEsc(CAMPS.pfErr)}): starting at the campaign level.`
      : 'Portfolios are not read yet (the backend\'s adPortfolios): starting at the campaign level.';
    bits.push(`<span class="camps-note">${why}</span>`);
  } else if (CAMPS.pfFrom === 'side_adPortfolios') bits.push('<span class="sta-dash" title="Written by a side run of the backend\'s ent job (the test server)">portfolios from a side run</span>');
  if (CAMPS.pf && CAMPS.pf.at) bits.push(`<span class="sta-dash">portfolios read ${campsEsc(CAMPS.pf.at)}</span>`);
  if (ST.extraErr) bits.push(`<span class="sta-bad">Some optional data could not be read: ${campsEsc(ST.extraErr)}</span>`);
  if (/^(pf|st)$/.test((CAMPS.last || {}).level)) bits.push('<span class="camps-ro" title="Campaigns, ad groups and targets can be changed at their own levels. A search term is acted on in Search Term Analysis.">Read only at this level</span>');
  return bits.join('');
}
// The line under the table: where the brands' ad spend sits (top level), or how much of a target the listed terms cover.
function campsFootHtml(L, IX, shown, total) {
  const more = pkPager(total, CAMPS.pg, 'rows', ADS_ROWS);
  const count = `<span>${pkShowing(shown, total, total === 1 ? 'row' : 'rows')}</span>`;
  if (L.parent.kind === 'all') {
    const S = campsSplit(IX).all;
    const sign = v => (v < 0 ? '−' : '') + staMoney0(Math.abs(v));
    return count + `<div class="camps-split" title="Every keyword and target's ad spend, split as Search Term Analysis's summary splits it">`
      + `<b>Where the ${staMoney0(S.ad)} ad spend sits:</b> <span class="camps-sp is-list">${staMoney0(S.listed)} in listed search terms</span>`
      + `<span class="camps-sp is-small" title="Fewer than 3 clicks and no order: kept only as a total per brand">${staMoney0(S.small)} small terms, not listed${S.smallN ? ` (${staInt(S.smallN)} terms)` : ''}</span>`
      + `<span class="camps-sp is-diff" title="Amazon's keyword-and-target report and its search-term report never match to the cent: the difference">${sign(S.diff)} report difference</span></div>` + more;
  }
  if (L.level === 'st') {
    const listed = L.rows.reduce((t, r) => t + r.f.sp, 0);
    return count + `<div class="camps-split"><b>This target's ${staMoney0(L.parent.f.sp)}:</b> <span class="camps-sp is-list">${staMoney0(listed)} in the search terms listed</span>`
      + (L.rest ? `<span class="camps-sp is-diff">${(L.rest.f.sp < 0 ? '−' : '') + staMoney0(Math.abs(L.rest.f.sp))} not split by term (small terms and report difference)</span>` : '') + '</div>' + more;
  }
  return count + more;
}
// Under the ACoS heading: the range its bars mark.
const campsGood = L => { const W = atgWords(L.parent.b ? [L.parent.b] : campsBrands()); return `<br><small class="camps-rng">good: ${W.one ? W.range : 'up to its target'}</small>`; };
// The whole level as a table.
function campsTableHtml(L) {
  const lvl = L.level, cols = campsCols(lvl), rows = campsRows(L), pg = pkPage(rows.length, CAMPS.pg, ADS_ROWS);
  CAMPS.pg = pg.page;
  const page = rows.slice(pg.from, pg.to), max = Math.max(0.01, ...L.rows.map(r => r.f.sp || 0));
  const sortTh = (k, label, tip, cls) => {
    const on = CAMPS.sort.k === k, arrow = on ? (CAMPS.sort.d > 0 ? ' ▲' : ' ▼') : '';
    return `<th class="${cls || 'num'} camps-sort${on ? ' on' : ''}" data-pkcol="${campsEsc(label)}" aria-sort="${on ? (CAMPS.sort.d > 0 ? 'ascending' : 'descending') : 'none'}"`
      + `${tip ? ` title="${campsEsc(tip)}"` : ''}><button type="button" class="camps-sortbtn" data-campssort="${k}">${campsEsc(label)}${arrow}</button>${k === 'acos' ? campsGood(L) : ''}</th>`;
  };
  const next = lvl === 'st', ticks = lvl === 'cp';
  // (the campaign level: one tick over the column for every campaign on this page of rows, drawn into the heading that sorts by name)
  let head = '<thead><tr>' + (ticks ? sortTh('name', CAMPS_KIND[lvl], 'Sort by name', 'sta-stick camps-name').replace('<button ', campsTickAllHtml(page) + '<button ') : sortTh('name', CAMPS_KIND[lvl], 'Sort by name', 'sta-stick camps-name')) + (next ? '<th data-pkcol="Next step" title="Search Term Analysis\'s verdict for this search term">Next step</th>' : '')
    + CAMPS_FIGS.map(([k, l, t]) => sortTh(k, l, t)).join('') + cols.map(c => `<th data-pkcol="${campsEsc(c[0])}">${campsEsc(c[0])}</th>`).join('') + '</tr></thead>';
  const down = CAMPS_DOWN[lvl];
  const figs = (r, b) => CAMPS_FIGS.map(([k, l]) => {
    const tone = k === 'acos' ? campsAcosTone(b, r.f) : '', bar = k === 'acos' && r.f.sp > 0 ? campsRange(campsRates(r.f).acos, atgOf(b)) : '';
    return `<td data-l="${campsEsc(l)}" class="num${tone ? ' camps-' + tone : ''}${bar ? ' camps-acosc' : ''}">${bar || campsFigTxt(k, r.f)}</td>`;
  }).join('');
  const nameCell = r => {
    const p = down ? campsPathOf(L, r) : null;
    const share = Math.max(0, Math.min(100, (r.f.sp || 0) / max * 100));
    const sub = lvl === 'pf' || lvl === 'cp' ? `<small class="camps-sub">${campsEsc(staBrandName(r.b))}${ticks && campsStateOf(r) ? ` · <button type="button" class="sta-linkbtn camps-edit" data-campsedit="${campsEsc(r.key)}" aria-label="Edit ${campsEsc(r.name)}">Edit</button>` : ''}</small>` : '';
    const label = campsEsc(r.name || '(no name)');
    return `<td class="sta-stick camps-name${ticks ? ' camps-ticked' : ''}">${ticks ? campsTickHtml(r) : ''}<div class="camps-nm">${p ? `<a class="camps-down is-${lvl}" href="${campsEsc(campsHref(p))}" title="Open ${campsEsc(r.name)}: its ${campsEsc(CAMPS_KIND[down].toLowerCase())}s">${label}</a>` : `<span class="camps-leaf">${label}</span>`}${sub}</div>`
      + `<span class="camps-bar is-${lvl}" style="width:${share.toFixed(1)}%" aria-hidden="true"></span></td>`;
  };
  let body = page.map(r => `<tr class="camps-row${down ? ' camps-go' : ''}${ticks && campsTicked(r) ? ' is-sel' : ''}" data-campskey="${campsEsc(r.key)}">${nameCell(r)}${next ? `<td class="camps-nextc">${campsNext(r).html}</td>` : ''}`
    + figs(r, r.b) + cols.map(c => `<td data-l="${campsEsc(c[0])}">${c[1](r)}</td>`).join('') + '</tr>').join('');
  const lastPage = !pg.on || pg.page === pg.pages - 1;
  if (L.rest && lastPage && !CAMPS.q) {
    body += `<tr class="camps-rest" title="What the listed search terms do not cover: the terms under 3 clicks with no order (kept only as a total per brand) and the gap between Amazon's two reports, which never match to the cent. Never spread over the terms.">`
      + `<td class="sta-stick camps-name"><div class="camps-nm"><span class="camps-leaf">${CAMPS_REST}</span><small class="camps-sub">not one search term</small></div></td>`
      + (next ? '<td><span class="sta-dash">—</span></td>' : '') + CAMPS_FIGS.map(([k, l]) => `<td data-l="${campsEsc(l)}" class="num">${campsFigTxt(k, L.rest.f)}</td>`).join('') + cols.map(() => '<td></td>').join('') + '</tr>';
  }
  const some = ticks && CAMPS.show !== 'all';      // (a chip picked: only some of the level's rows)
  if (!body) body = `<tr><td colspan="${1 + (next ? 1 : 0) + CAMPS_FIGS.length + cols.length}">${pkEmpty(CAMPS.q ? `Nothing at this level matches "${CAMPS.q}".` : some ? `No campaign here is "${campsShowName(CAMPS.show)}".` : 'Nothing at this level.',
    CAMPS.q ? '<button type="button" class="sta-btn sm" data-campsclear="1">Clear the search</button>' : some ? '<button type="button" class="sta-btn sm" data-campsshow="all">Show all campaigns</button>' : '')}</td></tr>`;
  // the totals row: every row on screen after the search (with the remainder): with no search, exactly the row above
  const shown = rows.reduce((f, r) => campsAdd(f, r.f), campsZero());
  if (L.rest && !CAMPS.q) campsAdd(shown, L.rest.f);
  const tie = !CAMPS.q && !some;
  const foot = `<tfoot><tr class="camps-total"><td class="sta-stick camps-name"><b>${tie ? 'Total' : 'Total of the rows found'}</b> <small class="camps-sub">${tie ? (L.parent.kind === 'all' ? '= ' + campsEsc(L.parent.name.toLowerCase()) : '= this ' + campsEsc(CAMPS_KIND[L.parent.kind].toLowerCase())) : staInt(rows.length) + ' of ' + staInt(L.rows.length)}</small></td>`
    + (next ? '<td></td>' : '') + CAMPS_FIGS.map(([k, l]) => `<td data-l="${campsEsc(l)}" class="num">${campsFigTxt(k, shown)}</td>`).join('') + cols.map(() => '<td></td>').join('') + '</tr></tfoot>';
  return { html: head + '<tbody>' + body + '</tbody>' + foot, rows, shown: page.length };
}

// The two tabs of the page, and what the search looks through.
function campsTabsDraw() {
  const el = $('campsTabs'), q = $('campsFilter'), say = cparOn() ? 'Parent, colour, size, ASIN, SKU or campaign' : 'Search this level by name';
  if (el) el.innerHTML = [['', 'Campaigns', 'Portfolio, campaign, ad group, target'], ['par', 'Parents', 'Every colour and size, and its campaigns']].map(([k, t, s]) => `<button type="button" class="camps-tab${CAMPS.tab === k ? ' on' : ''}" role="tab" aria-selected="${CAMPS.tab === k}" data-campstab="${k}"><b>${t}</b><small>${s}</small></button>`).join('');
  if (q) { q.placeholder = say; if (q.setAttribute) q.setAttribute('aria-label', say); }
}
// Draw the page: loading, an error, empty, or the level.
function renderCamps() {
  if (!$('paneCamp') || adsLeft('camp')) return;
  if (typeof adBrandPick === 'function') CAMPS.brand = adBrandPick(CAMPS.brand);   // an account of one brand: its own, whatever the address says
  campsWinDraw();
  campsTabsDraw();
  if ($('campsBrand')) $('campsBrand').value = CAMPS.brand;
  $('paneCamp').classList.toggle('is-par', cparOn() && staHave());      // (the parents have a stage of their own in the table's place)
  if (!cparOn() && $('cparStage')) $('cparStage').innerHTML = '';
  adsKit(() => adsAsOfPaint('campsAsOf', campsBrands(), CAMPS.brand));
  if (staHave()) atgPaint('campsTgt', campsBrands());
  const body = $('campsTable'), clear = () => { ['campsSum', 'campsCrumbs', 'campsFoot', 'campsSets', 'campsCols', 'campsChips'].forEach(id => { if ($(id)) $(id).innerHTML = ''; }); campsSelBar(null); };
  if (!staHave()) {
    const busy = (typeof STA_SURE !== 'undefined' && STA_SURE) || (typeof STA_LOADING !== 'undefined' && STA_LOADING);
    clear();
    $('campsTitle').textContent = 'Campaigns';
    $('campsSub').textContent = '';
    if (busy || !ST.loadErr) staLoadScreen('camp'); else adsKit(() => adsLoadOff('camp'));
    if (busy || !ST.loadErr) {
      $('campsMsg').innerHTML = '<span>Loading the campaigns, ad groups, targets and search terms…</span>';
      body.innerHTML = `<tbody><tr><td>${pkLoading('Loading the campaigns, ad groups, targets and search terms…')}${'<div class="camps-skel" aria-hidden="true"></div>'.repeat(6)}</td></tr></tbody>`;
    } else {
      $('campsMsg').innerHTML = `<span class="sta-bad">The ad reports could not be read: ${campsEsc(ST.loadErr)}</span>`;
      body.innerHTML = `<tbody><tr><td>${pkError(ST.loadErr, 'data-campsretry="1"')}</td></tr></tbody>`;
    }
    return;
  }
  adsKit(() => adsLoadOff('camp'));
  if (cparOn()) { renderParents(); return; }
  const IX = campsIx();
  const L = campsLevel(IX, CAMPS.path);
  CAMPS.path = Object.assign({ pf: '', cp: '', ag: '', tg: '' }, L.path);
  CAMPS.last = L;
  $('campsMsg').innerHTML = campsMsgHtml(IX);
  $('campsCrumbs').innerHTML = campsCrumbsHtml(L);
  if (!IX.cp.size) {
    clear();
    $('campsCrumbs').innerHTML = campsCrumbsHtml(L);
    $('campsTitle').textContent = 'No ad figures';
    $('campsSub').textContent = '';
    const fix = [campsWin() !== '30' ? '<button type="button" class="sta-btn sm" data-campswin="30">Show 30 days</button>' : '',
      CAMPS.brand !== 'ALL' && staMyBrands().length > 1 ? '<button type="button" class="sta-btn sm" data-campsbrand="ALL">Show both brands</button>' : ''].filter(Boolean).join(' ');
    body.innerHTML = `<tbody><tr><td>${pkEmpty(`No keyword or target figures for ${CAMPS.brand === 'ALL' ? 'either brand' : staBrandName(CAMPS.brand)} in ${campsWin() === '30' ? 'these 30 days' : 'the last ' + staWinDef(campsWin()).t}.`, fix)}</td></tr></tbody>`;
    adsKit(() => pkHashSet('camp', campsQuery()));
    return;
  }
  $('campsSum').innerHTML = campsSumHtml(L);
  const kindDown = CAMPS_KIND[L.level];
  $('campsTitle').textContent = L.parent.kind === 'all' ? (L.level === 'pf' ? 'Portfolios' : 'Campaigns') : `${L.parent.name}`;
  $('campsSub').innerHTML = `<span class="camps-lvl is-${L.level}">${campsEsc(kindDown)}s</span>`
    + (L.parent.kind !== 'all' ? ` in this ${campsEsc(CAMPS_KIND[L.parent.kind].toLowerCase())}` : '') + (CAMPS_DOWN[L.level] ? ' · click a row to open it' : '');
  if ($('campsChips')) $('campsChips').innerHTML = campsChipsHtml(L);
  const T = campsTableHtml(L);
  body.innerHTML = T.html;
  $('campsFoot').innerHTML = campsFootHtml(L, IX, T.shown, T.rows.length);
  campsSelBar(L);
  adsKit(() => {
    const page = campsColsPage(L.level);
    if (campsNewLook()) {
      let had = null;
      try { had = localStorage.getItem('sellora.cols.' + page); } catch (e) { had = null; }
      if (had == null && !pkColsOf(page).length) pkColsSet(page, campsSetHides('money'));   // the first time: the money
      else campsMoneyMore(page);
      if ($('campsSets')) $('campsSets').innerHTML = campsSetsHtml(L.level);
    }
    pkTableKit('campsTable', { page, picker: 'campsCols' });
  });
  adsKit(() => pkHashSet('camp', campsQuery()));
}

/* ---------- the Excel file: the level on screen ---------- */
function campsXlSpec() {
  if (cparOn()) return staHave() ? cparXlSpec() : null;
  const L = CAMPS.last;
  if (!L || !staHave()) return null;
  const IX = campsIx(), cols = campsCols(L.level), rows = campsRows(L), next = L.level === 'st';
  const list = rows.concat(L.rest && !CAMPS.q ? [L.rest] : []);
  const fig = (k, x) => { const v = campsFigVal(k, x.f); return v == null ? null : k === 'acos' || k === 'cvr' ? Math.round(v * 100) / 100 : v; };
  const T = { money: 'money', pct: 'pct', int: 'int', text: 'text' };
  const sheet = pkSheet(CAMPS_KIND[L.level] + 's', [['Brand', 'text', x => staBrandName(x.b)], [CAMPS_KIND[L.level], 'text', x => x.name]]
    .concat(next ? [['Next step', 'text', x => (x.kind === 'rest' ? null : campsNext(x).txt || null)]] : [])
    .concat(CAMPS_FIGS.map(([k, l]) => [l, k === 'sp' || k === 's' || k === 'cpc' ? 'money' : k === 'acos' || k === 'cvr' ? 'pct' : 'int', x => fig(k, x)]))
    .concat(cols.filter(c => c[0] !== 'Brand').map(c => [c[0], T[c[3]] || 'text', x => (x.kind === 'rest' ? null : c[2](x))])), list);
  const W = IX.win || {};
  return { page: 'Campaigns', brand: CAMPS.brand === 'ALL' ? 'Both brands' : staBrandName(CAMPS.brand), from: W.from || '', to: W.to || '',
    winNote: campsWin() === '30' ? 'final figures (days 8-37 ago)' : campsWin() === '30y' ? 'last 30 days to yesterday, 30-day sales' : `last ${staWinDef(campsWin()).t}, ${(W.from && adsKit(() => adsFinalTxt(W.from, W.to))) || 'sales still coming in'}`,
    sources: [['ad reports', ST.at || ''], ['Amazon\'s record (adEntities)', (ST.ent || {}).at || ''], ['portfolios', (CAMPS.pf || {}).at || '']],
    filters: [['Level', L.crumbs.map(c => c.name).join(' › ')], ['Search', CAMPS.q]],
    totals: [['Spend', L.total.sp, 'money'], ['Sales', L.total.s, 'money'], ['Orders', L.total.o, 'int'], ['Clicks', L.total.c, 'int'], ['Impressions', L.total.i, 'int']],
    note: 'Read only: figures as on screen. ' + (L.rest ? `"${CAMPS_REST}" is what the listed search terms do not cover.` : ''),
    sheets: [sheet] };
}
adsKit(() => pkExportReg('camp', campsXlSpec));

/* ---------- the page's controls: once ---------- */
(() => {
  const pane = $('paneCamp');
  if (!pane) return;
  $('campsBrand').addEventListener('change', e => { CAMPS.brand = e.target.value; CAMPS.pg = 0; renderCamps(); });
  if ($('campsRlBtn')) $('campsRlBtn').addEventListener('click', () => staRlOpen('camp'));   // on this page's view of the list
  let qT = 0;
  $('campsFilter').addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => { CAMPS.q = e.target.value.trim(); CAMPS.pg = 0; renderCamps(); }, 180); });
  // a column ticked in the Columns menu: the set it made (or broke) shows at once
  pane.addEventListener('change', e => {
    if (!e.target.closest) return;
    if (e.target.closest('#campsCols')) campsSetsSoon();
    if (e.target.closest('[data-campsbarpct]')) { CAMPS_ED.pct = Number(e.target.value) || 10; renderCamps(); campsFocus('#campsBarPct'); return; }
    const one = e.target.closest('[data-campstick]'), all = one ? null : e.target.closest('[data-campstickall]');
    // (the table is drawn again: the keyboard stays on the box that was ticked)
    if (one) { campsTick([one.dataset.campstick], !!one.checked); campsFocus(`[data-campstick="${one.dataset.campstick}"]`); }
    if (all) { campsTick(String(all.dataset.campstickall || '').split(' ').filter(Boolean), !!all.checked); campsFocus('[data-campstickall]'); }
  });
  pane.addEventListener('click', e => {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    const tab = t.closest('[data-campstab]');
    if (tab) {
      if (CAMPS.tab === tab.dataset.campstab) return;
      Object.assign(CAMPS, { tab: tab.dataset.campstab, q: '', pg: 0 });
      Object.assign(CPAR, { all: false, up: false });
      $('campsFilter').value = '';
      campsPopClose();
      const h = new URLSearchParams(campsQuery()).toString();
      location.hash = 'camp' + (h ? '?' + h : '');      // (a step of its own: Back goes to the other tab)
      renderCamps();
      campsFocus(`[data-campstab="${CAMPS.tab}"]`);
      return;
    }
    if (cparOn() && cparClick(t)) return;
    const w = t.closest('[data-campswin]');
    if (cparOn() && w) return;
    if (w && !w.disabled) {
      CAMPS.win = w.dataset.campswin;
      CAMPS.pg = 0;
      if (campsLate(CAMPS.win)) campsMoreWait().then(() => { if (!$('paneCamp').classList.contains('hide')) renderCamps(); }); else renderCamps();
      return;
    }
    const b = t.closest('[data-campsbrand]');
    if (b) { CAMPS.brand = b.dataset.campsbrand; CAMPS.pg = 0; renderCamps(); return; }
    if (t.closest('[data-pkcolall]')) campsSetsSoon();
    const set = t.closest('[data-campsset]');
    if (set) {
      const lvl = (CAMPS.last || {}).level;
      pkColsSet(campsColsPage(lvl), campsSetHides(set.dataset.campsset));
      renderCamps();
      const on = pane.querySelector(`[data-campsset="${set.dataset.campsset}"]`);
      if (on) on.focus({ preventScroll: true });
      return;
    }
    const s = t.closest('[data-campssort]');
    if (s) { const k = s.dataset.campssort; CAMPS.sort = CAMPS.sort.k === k ? { k, d: -CAMPS.sort.d } : { k, d: k === 'name' ? 1 : -1 }; CAMPS.pg = 0; renderCamps(); return; }
    if (t.closest('[data-campsclear]')) { CAMPS.q = ''; $('campsFilter').value = ''; renderCamps(); return; }
    const show = t.closest('[data-campsshow]');
    if (show) { CAMPS.show = show.dataset.campsshow; CAMPS.pg = 0; renderCamps(); campsFocus(`#campsChips [data-campsshow="${CAMPS.show}"]`); return; }
    const sw = t.closest('[data-campssw]');
    if (sw) { if (!sw.disabled) campsFlip(sw.dataset.campssw, sw); return; }
    const sw2 = t.closest('[data-campssw2]'), val = t.closest('[data-campsval]'), ed = t.closest('[data-campsedit]');
    if (sw2) { if (!sw2.disabled) campsFlip2(sw2.dataset.campssw2, sw2); return; }
    if (val) { if (!val.disabled) campsPopOpen(val.dataset.campsval, val.dataset.k, val); return; }
    if (ed) { campsPanelOpen(ed.dataset.campsedit); return; }
    const bar = t.closest('[data-campsbar]');
    if (bar) { if (!bar.disabled) { const k = bar.dataset.campsbar; campsBarDo(k, bar); if (k === 'pause' || k === 'on' || k === 'budget') campsFocus(`[data-campsbar="${k}"]`); } return; }
    if (t.closest('[data-campsretry]')) { ST.loadErr = ''; ensureCamps(); return; }
    const pg = t.closest('#campsFoot [data-pkpg]');
    if (pg && !pg.disabled) { CAMPS.pg = Number(pg.dataset.pkpg) || 0; renderCamps(); $('campsBody').scrollIntoView({ block: 'start' }); return; }
    // a click anywhere on a row (not on its own link or a control) follows the row's link one level down
    if (t.closest('a, button, input, select, label, .camps-swbox, .camps-wait')) return;      // (nor does a press just beside a switch)
    const row = t.closest('tr.camps-go');
    const a = row && row.querySelector('a.camps-down');
    if (a) location.hash = a.getAttribute('href').slice(1);
  });
  adsKit(() => pkLayoutPaint(pane));
})();
