/* OUR OWN TEST (never touched by the sync): THE TODAY PAGE and POSTPONE / REMOVE (23 Dec 2026), without a browser, over the real files in
 * one sandbox and the made-up account of tests/sellora-ads-harness.js. The same page in a real browser: sellora-ads-today-chrome-test.js.
 *   MARKS    ads-marks.js: ids, how long Postpone lasts, what is cleared, kept in the shared store and, when that is refused, here;
 *            what was put away while the buttons still said Snooze and Dismiss stays put away, and is still saved the same way;
 *   SUMS     today-calc.js: the order (money lost first), at most 15, each campaign's money once, a removed action back only with
 *            what is new, a suggestion put away on another page gone from its action;
 *   PAGE     today.js over the real pages' own figures: the money at stake is the Overview's own sum, every action's rows are the
 *            page's it names, the day's list is kept and read back, the menu's count, the buttons;
 *   READY    the title counts what the bulk file would take, the small line what is left out and why, and the button is Open when that is
 *            nothing; the order, the money and the number of actions are those of before it was counted; counted after the list is drawn;
 *   FILE     "Add to bulk file": only ticked changes, approved, in the shared review list, and all of them fit Amazon's file;
 *   OTHERS   Search Term Analysis and Inventory Guard: a suggestion put away leaves the list, not the figures;
 *   WORDS    the three pages say Postpone and Remove everywhere, and Remove says that only the suggestion goes.
 * Nothing is sent anywhere: the store, the backend and the page are stand-ins.
 *   node tests/ads-today-test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { CACHE, TODAY } = require('./sellora-ads-harness.js');
const APP = path.join(__dirname, '..', 'src', 'app');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 600) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), [a, b]);
const strip = h => String(h).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const clone = x => JSON.parse(JSON.stringify(x));
// Everything a person reads or hears of some HTML: its text, its hover texts and its names for a screen reader.
const said = h => strip(h) + ' ' + [...String(h).matchAll(/ (?:title|aria-label|placeholder)="([^"]*)"/g)].map(m => m[1]).join(' ');
const OLD = /snooz|dismiss/i;   // the two words of before 24 Dec 2026

/* ---------- the page's files in one sandbox ---------- */
const FILES = ['core/page-kit.js', 'core/product.js', 'sales/sales-dashboard.js', 'ads/ads-numbers.js', 'ads/ads-dates.js', 'ads/first-screens.js', 'ads/ads-marks.js', 'ads/account-trends.js', 'ads/search-terms.js', 'ads/ngram.js', 'ads/placement.js', 'ads/budgets-calc.js', 'ads/placement-decide.js',
  'ads/ppc-history.js', 'ads/ads-charts.js', 'ads/ads-health.js', 'ads/today-calc.js', 'ads/today.js', 'ads/today-jobs.js', 'ads/ppc-organic.js', 'ads/ppc-new.js', 'ads/product-why.js', 'inventory/inventory-age.js', 'ads/inv-guard.js', 'ads/ad-ids.js'];
const SRC = FILES.map(f => `/* ${f} */\n` + fs.readFileSync(path.join(APP, f), 'utf8')).join('\n;\n');
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : stub()), apply: () => stub() });
const tick = () => new Promise(r => setTimeout(r, 0));
let MISS = [];
// o: { files: more of the app's files (ads-builder-test.js), globals: more of the page's own names, store: the shared documents, refuse: path => bool (a write that is refused), cache: another set of caches, ls: this browser's }
function app(o) {
  o = o || {};
  const src = [SRC].concat((o.files || []).map(f => `/* ${f} */\n` + fs.readFileSync(path.join(APP, f), 'utf8'))).join('\n;\n');
  const docs = o.store || {}, writes = [], reads = [], ls = o.ls || {}, badge = {}, asked = [];
  const make = (id, vals) => {
    const cls = new Set(/^pane|^mkDlg|^tdyDlg/.test(id) ? ['hide'] : []);
    return { id, value: vals[id] != null ? vals[id] : '', checked: false, innerHTML: '', textContent: '', hidden: false, title: '', dataset: {}, style: { setProperty() {}, removeProperty() {} }, disabled: false, on: {},
      options: [{ value: 'ALL' }, { value: 'SP' }, { value: 'CPC' }], clientWidth: 900, className: '',
      classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, on) => { const v = on === undefined ? !cls.has(c) : !!on; if (v) cls.add(c); else cls.delete(c); return v; } },
      addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); }, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, querySelector: () => null, querySelectorAll: () => [], focus() {}, closest: () => null,
      appendChild() {}, insertAdjacentHTML() {}, scrollIntoView() {}, remove() {}, before() {}, contains: () => false, getBoundingClientRect: () => ({ width: 900, height: 300, left: 0, top: 0 }) };
  };
  for (let tries = 0; tries < 400; tries++) {
    const els = {}, vals = Object.assign({ tBrand: 'ALL', tSpan: '13', stBrand: 'ALL', ngBrand: 'ALL', ppchBrand: 'ALL', plcBrand: 'ALL', tdyBrand: 'ALL', igBrand: 'ALL' }, o.vals || {});
    const $ = id => els[id] || (els[id] = make(id, vals));
    const snap = p => ({ exists: () => docs[p] !== undefined, data: () => { const d = clone(docs[p]); if (d && d.at && /^stock\//.test(p)) { const t = new Date(d.at); d.at = { toDate: () => t }; } return d; } });
    const put = (ref, v, opt) => {
      if (o.refuse && o.refuse(ref.path)) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
      const merge = (a, b) => { Object.entries(b).forEach(([k, x]) => { if (x && typeof x === 'object' && !Array.isArray(x)) a[k] = merge(a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? a[k] : {}, x); else a[k] = x; }); return a; };
      writes.push(ref.path);
      docs[ref.path] = opt && opt.merge ? merge(clone(docs[ref.path] || {}), clone(v)) : clone(v);
    };
    const ref = (...p) => ({ path: p.slice(1).join('/'), id: p[p.length - 1] });
    const base = {
      $, els, console: { log() {}, warn() {}, error() {}, info() {}, table() {} }, Intl, Math, JSON, Promise, Set, Map, WeakMap, Date, Number, String, Object, Array, isFinite, isNaN, parseFloat, parseInt, Symbol, Proxy, Error, RegExp,
      encodeURIComponent, decodeURIComponent, URLSearchParams, Blob: function () {}, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, TextEncoder, TextDecoder, Uint8Array,
      setTimeout: (f, ms) => (ms > 9000 ? 0 : setTimeout(f, 0)), clearTimeout, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, performance: { now: () => 0 },
      localStorage: { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } },
      document: { addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, createElement: () => make('x', {}), getElementById: () => null, body: make('body', {}), head: make('head', {}), visibilityState: 'visible' },
      window: { addEventListener() {}, getSelection: () => '', matchMedia: () => ({ matches: false }) }, matchMedia: () => ({ matches: false }), location: { search: '', hash: '#today' }, history: { replaceState() {} },
      navigator: { userAgent: '', userAgentData: { platform: 'Windows', brands: [{ brand: 'Google Chrome', version: '158' }] } }, CSS: { escape: s => s }, MutationObserver: function () { this.observe = () => {}; },
      adBrands: () => o.brands || ['SP', 'CPC'], tBrands: () => o.brands || ['SP', 'CPC'], BRAND_NAME: { SP: 'Ridhi', CPC: 'Cotton Print Club' }, ME: Object.assign({ email: 'asha.verma@example.com', admin: true, tabs: [] }, o.me || {}),
      TABS: ['trends', 'st'], TAB_TITLE: { trends: 'Advertising · Overview', st: 'Advertising · Search Term Analysis', camp: 'Advertising · Campaigns', invguard: 'Advertising · Inventory Guard', lerr: 'Listing Errors', ngram: 'N-Gram', plc: 'Placement' }, TAB_INHERIT: {}, TAB_OK: () => true, TAB_NOW: 'today',
      CP: { stock: {}, loaded: false }, cpLoadBasics: async () => {},
      HEALTH: { SP: { rows: [] }, CPC: { rows: [] } }, H_LOADED: true, PNAME: {}, IML: {}, AMZ: { map: null, snapAt: {} }, API: { url: 'https://backend.example/exec', key: 'k' }, API_ERR: '',
      auth: { currentUser: { uid: 'u1', getIdToken: async () => 't' } }, db: {}, doc: ref, collection: ref,
      getDoc: async r => { reads.push(r.path); return snap(r.path); }, getDocs: async () => { throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); },
      setDoc: async (r, v, opt) => put(r, v, opt), deleteDoc: async () => {}, onSnapshot: () => () => {}, query: () => ({}), where: () => ({}), orderBy: () => ({}), serverTimestamp: () => 0,
      runTransaction: async (d, fn) => { const later = []; await fn({ get: async r => snap(r.path), set: (r, v, opt) => { later.push([r, v, opt]); }, update: (r, v) => { later.push([r, v, { merge: true }]); } }); later.forEach(x => put(...x)); },
      stockSnap: async b => snap('stock/' + b), loadHealth: async () => {}, saveErrWhy: e => e.message,
      baCall: async p => { if (o.fail) throw new Error('Script timed out'); asked.push(p.cache || Object.keys(p)[0]); const C = o.cache || CACHE; if (p.cache && C[p.cache]) return { ok: true, data: clone(C[p.cache]) }; throw new Error('nothing cached'); },
      sbBadge: (el, n, words) => { badge.n = n; badge.words = words; }, adsLoadOn() {}, adsLoadOff() {}, adsSettled: async () => {}, adsLeft: () => false, showTab() {}, navClick: (e, f) => f(), applyBrandPicker() {},
    };
    Object.assign(base, o.globals || {});
    MISS.forEach(n => { if (!(n in base)) base[n] = stub(); });
    const ctx = vm.createContext(base);
    try {
      vm.runInContext(src, ctx, { filename: 'today-app.js' });
      ctx.run = code => vm.runInContext(code, ctx);
      return Object.assign(ctx, { docs, writes, reads, ls, badge, asked });
    } catch (e) {
      const m = /^([\w$]+) is not defined/.exec(e.message);
      if (m && !MISS.includes(m[1])) { MISS.push(m[1]); continue; }
      throw e;
    }
  }
  throw new Error('sandbox: too many missing globals');
}
const settle = async (n = 60) => { for (let i = 0; i < n; i++) await tick(); };
// A press on something inside an element: its handler sees closest(selector) answer with the pressed button's data.
const press = (C, id, sel, data, type) => C.els[id].on[type || 'click'].forEach(f => f({ target: Object.assign({ closest: s => (s === sel ? { dataset: data || {} } : null) }, type === 'change' ? {} : {}), preventDefault() {} }));
module.exports = { app, settle, press, strip };

/* ---------- the made-up account, with something for every check ---------- */
const STOCK = { 'stock/SP': { m: { 'RUN-01': 9000, 'NAP-01': 0, 'MAT-01': 40, 'OLD-01': 0 }, rsv: { 'RUN-01': [0, 0] }, at: new Date().toISOString() },
  'stock/CPC': { m: { 'CPC-NAVY-18': 5000, 'CPC-OLIVE-18': 600 }, rsv: {}, at: new Date().toISOString() },
  'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 } };
function richer() {
  const C = clone(CACHE), G = C.adGroup.d.SP, E = C.adEntities.d.SP, S = C.stSettled.d.SP;
  const camp = (cid, ag, name, sku, a, o, s, sp, c) => {
    G.rows.push({ ag, cid, a, sku, s, sp, c, o, i: c * 20, st: 'E' });
    G.groups[ag] = { a: [a] };
    [G.names, S.names, C.targeting.d.SP.names, C.tgtSettled.d.SP.names].forEach(n => { n[cid] = name; n[ag] = name + ' group'; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
    C.adPortfolios.d.SP.end[cid] = '';
    E.ag[ag] = [cid, name + ' group', 0.75, 'ENABLED'];
  };
  camp('c5', 'a5', 'SP - Runner - Costly', 'RUN-01', 'B0RUNNER01', 40, 900, 800, 700);       // well above the range
  camp('c6', 'a6', 'SP - Runner - Winner', 'RUN-01', 'B0RUNNER01', 90, 4000, 240, 900);      // room to grow, stock in hand
  camp('c7', 'a7', 'SP - Runner - Dead', 'RUN-01', 'B0RUNNER01', 0, 0, 130, 300);            // no sale
  camp('c8', 'a8', 'SP - Old - All', 'OLD-01', 'B0OLD00001', 1, 20, 60, 70);                 // every ad of it is out of stock
  const t = (term, cid, ag, c, sp, o, s) => ({ t: term, cid, ag, c, sp, o, s, i: c * 20, kw: 'runner costly', mt: 'EXACT' });
  S.rows.push(t('runner costly', 'c5', 'a5', 700, 800, 40, 900), t('winner runner', 'c6', 'a6', 900, 240, 90, 4000), t('runner for dogs', 'c5', 'a5', 90, 45, 0, 0));
  const kw = (ag, cid, text, c, sp, o, s) => ({ t: text, mt: 'EXACT', ag, cid, c, sp, o, s });
  [C.targeting.d.SP.rows, C.tgtSettled.d.SP.rows].forEach(r => r.push(kw('a5', 'c5', 'runner costly', 700, 800, 40, 900), kw('a6', 'c6', 'winner runner', 900, 240, 90, 4000)));
  E.kw.push(['k5', 'a5', 'c5', 'runner costly', 'EXACT', 1.2, 'ENABLED', 0], ['k6', 'a6', 'c6', 'winner runner', 'EXACT', 0.4, 'ENABLED', 0]);
  C.srchTerm = { at: C.stSettled.at, d: { SP: clone(S), CPC: clone(C.stSettled.d.CPC) } };
  return C;
}
const start = async o => {
  const C = app(Object.assign({ store: clone(STOCK), cache: richer() }, o || {}));
  C.run(`$('paneToday').classList.remove('hide'); ensureToday();`);
  await settle(200);
  return C;
};

const J = (C, code) => JSON.parse(C.run(`JSON.stringify(${code})`));
const ids = C => J(C, 'TDY.T.list.map(a => a.id)');
Object.assign(module.exports, { STOCK, richer, start, J, ids });     // ads-target-acos-test.js: the same account
const act = (C, id) => J(C, `(a => a ? { n: a.n, v: Math.round(a.v), names: a.rows.map(r => r.n), brands: a.brands } : null)(TDY.T.list.find(a => a.id === '${id}'))`);

if (require.main === module) (async () => {
  console.log('== MARKS: postponed and removed ==');
  {
    const C = app(), run = C.run, day = 86400000;
    const seen = new Set(J(C, `Array.from({ length: 20000 }, (_, i) => mkId('st', 't:SP|ag' + (i % 40) + '|term ' + i))`));
    ok('20,000 suggestions: 20,000 different ids, none longer than 14 letters, and none with a name in it', seen.size === 20000 && [...seen].every(x => /^st_[0-9a-z]{1,11}$/.test(x)));
    ok('the same suggestion always has the same id, another page\'s its own', run(`mkId('st', 'a') === mkId('st', 'a') && mkId('st', 'a') !== mkId('ig', 'a')`));
    ok('postponed is in force until its day, removed always, undone never', J(C, `[mkLive(['snooze', 1, 100], 99), mkLive(['snooze', 1, 100], 100), mkLive(['dismiss', 1, 0], 9e15), mkLive(['', 1, 0], 2), mkLive(null, 1)]`).join() === 'true,false,true,false,false');
    const now = 1e12, old = now - 60 * day;
    ok('cleared: what has been over for 45 days; kept: a removed one however old, and what ended lately',
      J(C, `Object.keys(mkTidy({ a: ['dismiss', ${old}, 0], b: ['snooze', ${old}, ${old + 7 * day}], c: ['', ${old}, 0], d: ['', ${now - day}, 0], e: ['snooze', ${now}, ${now + day}], f: 'x' }, ${now}))`).join() === 'a,d,e');
    // two people at once: the second one's save leaves the first one's mark alone
    const store = {}, A = app({ store }), B = app({ store, me: { email: 'ravi.k@example.com' } });
    await A.run('mkLoad()'); await B.run('mkLoad()');
    await A.run(`mkPut('snooze', [{ page: 'st', key: 'one', brand: 'SP', label: 'one' }])`);
    await B.run(`mkPut('dismiss', [{ page: 'st', key: 'two', brand: 'CPC', label: 'two' }])`);
    const D = app({ store });
    await D.run('mkLoad()');
    ok('kept in the shared store (history/adsmarks): everybody sees both', A.writes.join() === 'history/adsmarks' && D.run(`!!mkOf('st', 'one') && !!mkOf('st', 'two') && !mkOf('ig', 'one')`));
    ok('…with who, and until when: 7 days', /^Postponed until \d+ \w+ by Asha/.test(D.run(`mkTxt(mkOf('st', 'one'))`)) && /^Removed on \d+ \w+ by Ravi/.test(D.run(`mkTxt(mkOf('st', 'two'))`))
      && Math.round(D.run(`(mkOf('st', 'one')[2] - mkOf('st', 'one')[1]) / 86400000`)) === 7, [D.run(`mkTxt(mkOf('st', 'one'))`), D.run(`mkTxt(mkOf('st', 'two'))`)]);
    // the words changed on 24 Dec 2026, what is saved did not: a page still open with the older code reads these marks as before
    ok('…saved as it always was: \'snooze\' with its day, \'dismiss\' without one', (m => Object.keys(m).length === 2 && m[D.run(`mkId('st', 'one')`)][0] === 'snooze' && m[D.run(`mkId('st', 'one')`)][2] > Date.now()
      && m[D.run(`mkId('st', 'two')`)].slice(0, 1).concat(m[D.run(`mkId('st', 'two')`)][2]).join() === 'dismiss,0')(store['history/adsmarks'].marks), store);
    // … and what the team put away while the buttons said Snooze and Dismiss (the very words of that page's document)
    const t0 = Date.now() - 2 * day, was = { 'history/adsmarks': { up: t0, marks: {
      [C.run(`mkId('st', 'x|down')`)]: ['snooze', t0, t0 + 7 * day, 'Asha', 'st', 'SP', 'dog runner · SP - Runner', ''], [C.run(`mkId('ig', 'SP|B0A1|oos')`)]: ['dismiss', t0, 0, 'Ravi', 'ig', 'SP', 'NAP-01 · Out of stock', ''],
      [C.run(`mkId('st', 'y|down')`)]: ['snooze', t0 - 7 * day, t0, 'Asha', 'st', 'SP', 'over', ''] } } }, O = app({ store: was });
    await O.run('mkLoad()');
    ok('put away before the words changed: still away, said in the new words; one whose 7 days are over is back', /^Postponed until \d+ \w+ by Asha$/.test(O.run(`mkTxt(mkOf('st', 'x|down'))`)) && /^Removed on \d+ \w+ by Ravi$/.test(O.run(`mkTxt(mkOf('ig', 'SP|B0A1|oos'))`)) && O.run(`!mkOf('st', 'y|down')`)
      && !O.writes.length, [O.run(`mkTxt(mkOf('st', 'x|down'))`), O.writes]);
    await O.run(`mkUndo([mkId('ig', 'SP|B0A1|oos')])`);
    ok('…and its Undo works', O.run(`!mkOf('ig', 'SP|B0A1|oos') && !!mkOf('st', 'x|down')`));
    await D.run(`mkUndo([mkId('st', 'two')])`);
    const E = app({ store });
    await E.run('mkLoad()');
    ok('Undo: back for everybody', E.run(`!mkOf('st', 'two') && !!mkOf('st', 'one')`));
    // the shared store refuses: this browser keeps it, and says so
    const ls = {}, L = app({ refuse: p => p === 'history/adsmarks', ls });
    await L.run('mkLoad()');
    await L.run(`mkPut('snooze', [{ page: 'st', key: 'three', brand: 'SP', label: 'three' }])`);
    ok('the shared store refuses: kept in this browser, and said', L.run(`!!mkOf('st', 'three')`) && /"three"/.test(ls.adsMarks || '') && /Kept in this browser only/.test(L.els.pkToast ? L.els.pkToast.innerHTML + L.els.pkToast.textContent : '') , [ls, L.els.pkToast && L.els.pkToast.innerHTML]);
    // an Undo that could not be saved goes before the older shared mark, also after a reload
    let shut = false;
    const st2 = {}, ls2 = {}, P = app({ store: st2, ls: ls2, refuse: () => shut });
    await P.run('mkLoad()');
    await P.run(`mkPut('snooze', [{ page: 'st', key: 'four', brand: 'SP', label: 'four' }])`);
    await new Promise(r => setTimeout(r, 5));
    shut = true;
    await P.run(`mkUndo([mkId('st', 'four')])`);
    const P2 = app({ store: st2, ls: ls2 });
    await P2.run('mkLoad()');
    ok('an Undo kept in this browser goes before the older shared mark', !!st2['history/adsmarks'] && P2.run(`!mkOf('st', 'four')`), [st2, ls2]);
    // until another day, and why (26 Dec 2026)
    const W = app({ store: {} }), dayIn = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); }, iso = t => { const d = new Date(t); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
    await W.run('mkLoad()');
    ok('a day that can be picked: from tomorrow to 90 days on, as its first moment here', J(W, `['${iso(dayIn(1))}', '${iso(dayIn(90))}', '${iso(dayIn(0))}', '${iso(dayIn(91))}', '', '2026-13-45x', null].map(mkFrom)`).join() === [dayIn(1), dayIn(90), 0, 0, 0, 0, 0].join());
    W.run(`mkAsk('snooze', [{ page: 'st', key: 'six', brand: 'SP', label: 'six' }]); MK.ask.day = '${iso(dayIn(12))}'; MK.ask.why = '  a deal until then, ${'x'.repeat(200)}'; mkAskOk()`);
    const six = J(W, `mkOf('st', 'six')`);
    ok('postponed until the day picked, with the reason, kept short', six[2] === dayIn(12) && /^a deal until then, x+$/.test(six[8]) && six[8].length === 120 && six.length === 9 && W.run(`!MK.ask`), six);
    ok('…said in the list, not beside the keyword', /^Postponed until \d+ \w+ by \w+ · a deal until then/.test(W.run(`mkTxtWhy(mkOf('st', 'six'))`)) && !/a deal/.test(W.run(`mkTxt(mkOf('st', 'six'))`)));
    W.run(`mkAsk('snooze', [{ page: 'st', key: 'seven', brand: 'SP', label: 'seven' }]); MK.ask.day = '${iso(dayIn(0))}'; mkAskOk()`);
    ok('a day that has passed: nothing is put away, the window stays', W.run(`!mkOf('st', 'seven') && !!MK.ask`));
    // the window itself, over a small stand-in of its parts: what is pressed, typed or picked, and what it then says
    {
      const part = d => ({ dataset: d, attrs: {}, textContent: '', value: '', disabled: false, setAttribute(k, v) { this.attrs[k] = v; } });
      const V = app({ store: {}, globals: {} }), day = n => iso(dayIn(n)), P = { picks: [1, 3, 7].map(n => part({ mkpick: day(n) })), whys: ['Waiting for stock', 'A deal is running'].map(t => part({ mkwhy: t })), day: part({}), why: part({}), ok: part({}) };
      V.run(`$('mkAsk')`);
      Object.assign(V.els.mkAsk, { querySelectorAll: s => (s === '[data-mkpick]' ? P.picks : s === '[data-mkwhy]' ? P.whys : []), querySelector: s => ({ '[data-mkday]': P.day, '[data-mkreason]': P.why, '[data-mkok]': P.ok }[s] || null) });
      V.run(`mkAsk('snooze', [{ page: 'st', key: 'eight', brand: 'SP', label: 'an <i>odd</i> name' }], {}); MK.ask.why = '"><img src=x onerror=alert(1)>'; mkAskDraw()`);
      const h = V.els.mkAsk.innerHTML;
      ok('a name and a reason with signs in them stay text', !/<i>|<img/.test(h) && /an &lt;i&gt;odd&lt;\/i&gt; name/.test(h) && /value="&quot;&gt;&lt;img src=x onerror=alert\(1\)&gt;"/.test(h), h);
      V.run(`MK.ask.day = '${day(3)}'; MK.ask.why = 'A deal is running'; mkAskSync()`);
      ok('a day and a reason picked: marked as picked, in both fields and on the button', P.picks.map(x => x.attrs['aria-pressed']).join() === 'false,true,false' && P.whys.map(x => x.attrs['aria-pressed']).join() === 'false,true' && P.day.value === day(3) && P.why.value === 'A deal is running'
        && P.ok.textContent === 'Postpone until ' + V.run(`mkDay(${dayIn(3)})`) && !P.ok.disabled, P);
      P.day.value = 'typed'; P.why.value = 'typed';
      V.run(`MK.ask.day = '${day(0)}'; mkAskSync(true)`);
      ok('…while typing the fields are left alone, and a day that cannot be waits', P.day.value === 'typed' && P.why.value === 'typed' && P.ok.disabled && P.ok.textContent === 'Postpone', P);
      P.ok.disabled = false;
      V.run('mkAskOk()');
      ok('…pressed all the same (left open past midnight): the button says so', P.ok.disabled && V.run('!!MK.ask'), P.ok);
    }
    W.run(`MK.ask.day = '${iso(dayIn(1))}'; mkAskOk()`);
    ok('…with no reason: saved as it always was', J(W, `mkOf('st', 'seven')`).length === 8);
    W.run(`mkUndo([mkId('st', 'six')])`);
    ok('…Undo: back, and its reason gone with it', W.run(`!mkOf('st', 'six') && MK.m.get(mkId('st', 'six')).length === 8`));
    // pressed while the marks are still being read
    const Q = app({ store: {} });
    await Q.run(`(() => { const p = mkLoad(); mkPut('dismiss', [{ page: 'st', key: 'five', brand: 'SP', label: 'five' }]); return p; })()`);
    ok('put away while the marks are being read: it stays away', Q.run(`!!mkOf('st', 'five')`));
  }

  console.log('\n== SUMS: the order, the 15, the money ==');
  {
    const C = app(), run = C.run;
    run(`R0 = { lower: [{ k: 'cp:SP|1', b: 'SP', v: 100, per: { 'SP|1': 100 }, n: 'A', d: {} }, { k: 'cp:SP|2', b: 'SP', v: 50, per: { 'SP|2': 50 }, n: 'B', d: {} }],
      burn: [{ k: 't:SP|a|x', b: 'SP', v: 80, per: { 'SP|1': 80 }, n: 'x', d: {}, at: [['st', 'x|down']] }, { k: 't:CPC|a|y', b: 'CPC', v: 30, per: { 'CPC|9': 30 }, n: 'y', d: {}, at: [['st', 'y|down']] }],
      combine: [{ k: 'g', b: 'SP', v: 900, n: 'g', d: {}, parts: [{ v: 700, at: [['st', 'p1|down']] }, { v: 200, at: [['st', 'p2|down']] }] }],
      raise: [{ k: 'cp:SP|5', b: 'SP', v: 9000, n: 'R', d: {} }], low: [{ k: 'sku:SP|s', b: 'SP', v: 0, n: 's', days: 9, d: {} }] }; M0 = {}; O = { words: tdyWords, mark: (p, k) => M0[p + ' ' + k] || null, hash: x => x };`);
    const T = () => J(C, `(t => ({ ids: t.list.map(a => a.id), v: t.list.map(a => a.v), stake: t.stake, away: t.away.map(y => [y.id, y.b, y.n]), titles: t.list.map(a => a.title) }))(tdyBuild(R0, O))`);
    let t = T();
    ok('money being lost first, the most on top; then what can grow; then what has no money of its own', t.ids.join() === 'combine,lower,burn,raise,low', t);
    ok('the money at stake: each campaign once (100 of the 180 in SP|1), and not the Consolidate money (it looks at the same spend again)', t.stake === 100 + 50 + 30, t.stake);
    run(`M0['st x|down'] = ['dismiss', 1, 0]`);
    t = T();
    ok('a search term put away on Search Term Analysis leaves its action here: one fewer, its money gone', t.titles.includes('Check 1 search term') && t.v[t.ids.indexOf('burn')] === 30, t);
    run(`M0['st p1|down'] = ['snooze', 1, 9e15]`);
    t = T();
    ok('…and a weaker path of a Consolidate pair takes only its own money', t.v[t.ids.indexOf('combine')] === 200);
    run(`M0 = {}; M0['today SP|lower'] = ['snooze', 1, 9e15]`);
    t = T();
    ok('an action postponed for a brand: gone, listed under Postponed, its money out of the sum (the campaign\'s next largest counts)', !t.ids.includes('lower') && JSON.stringify(t.away) === '[["lower","SP",2]]' && t.stake === 80 + 30, t);
    run(`M0 = {}; M0['today SP|lower'] = ['dismiss', 1, 0, '', 'today', 'SP', '', 'cp:SP|1,cp:SP|2']; `);
    ok('removed: gone…', !T().ids.includes('lower'));
    run(`R0.lower.push({ k: 'cp:SP|3', b: 'SP', v: 7, per: { 'SP|3': 7 }, n: 'C', d: {} })`);
    t = T();
    ok('…and back when it has a new campaign, with only that one', t.titles.includes('Bids on 1 campaign') && t.v[t.ids.indexOf('lower')] === 7 && JSON.stringify(t.away) === '[["lower","SP",2]]', t);
    run(`M0 = {}; R1 = {}; Object.keys(TDY_KINDS).filter(k => k !== 'oos').forEach((k, i) => { R1[k] = [{ k: 'k' + i, b: 'SP', v: 10 + i, per: null, n: 'n' + i, d: {}, days: 3 }]; });`);
    ok('15 actions at most, and there are never more kinds than that on one page', run(`tdyBuild(R1, O).list.length <= TDY_MAX && TDY_MAX === 15 && Object.keys(TDY_KINDS).length - 1 <= 15`));
    ok('the three kinds are named as on the Overview: Reduce / Pause, Scale, Consolidate', J(C, 'TDY_GROUPS.map(g => g[1])').join() === 'Reduce / Pause,Scale,Consolidate');
  }

  console.log('\n== PAGE: over the other pages\' own figures ==');
  const store = clone(STOCK), C = await start({ store });
  const html = () => C.els.tdyMain.innerHTML, page = () => strip(html());
  {
    ok('the page is in the menu\'s lists, with Search Term Analysis\'s right', C.run(`TABS.includes('today') && TAB_TITLE.today === 'Today' && TAB_INHERIT.today === 'st'`));
    ok('ready, with an action of every kind the account has', C.run('TDY.st') === 'ready' && ['lower', 'burn', 'oosSpend', 'words', 'pause', 'combine', 'plcDown', 'raise', 'scale'].every(k => ids(C).includes(k)), [C.run('TDY.err'), ids(C)]);
    ok('the headline: "9 things to do · $981 at stake"', new RegExp(`^${ids(C).length} things to do · \\$[\\d,]+ at stake`).test(page()), page().slice(0, 60));
    // the same figure as the Overview's own
    const own = C.run(`ADSH.stakeOf(ADSH.read(['SP', 'CPC']).list.filter(f => f.st === 'found'))`);
    ok('the money at stake is the Overview\'s own "Named below", to the cent', Math.abs(C.run('TDY.T.stake') - own.lo) < 0.005, [C.run('TDY.T.stake'), own.lo]);
    const found = J(C, `ADSH.read(['SP', 'CPC']).list.filter(f => f.st === 'found').map(f => [f.id, f.ev && f.ev.n, f.money.v])`);
    ok('each Recommendation action has that suggestion\'s count and money', found.filter(f => act(C, f[0])).length >= 5 && found.every(([id, n, v]) => { const a = act(C, id); return !a || (a.n === n && Math.abs(a.v - Math.round(v)) <= 1); }), [found, ids(C).map(i => [i, act(C, i).n, act(C, i).v])]);
    ok('Consolidate = Competing paths, Scale = Worth scaling, on both brands', act(C, 'combine').n === C.run(`staModel('ALL', '30').groups.filter(g => g.paths.some(r => r.role === 'other' && r.next)).length`)
      && act(C, 'scale').n === C.run(`staModel('ALL', '30').rows.filter(r => r.cat === 'scale' && r.act).length`));
    ok('the biggest three as cards, each with its reasons and three buttons', (html().match(/class="card tdy-card/g) || []).length === 3 && (html().match(/data-tdyoff="snooze"/g) || []).length === 5 && /ACoS above 30%/.test(page()) && /Target: 30%/.test(page()));
    ok('5 of 9, "Show 4 more", then all of them', /5 of 9 Show 4 more/.test(page()));
    press(C, 'tdyMain', '[data-tdyall]', { tdyall: '1' });
    ok('…shown', /9 of 9 Show fewer/.test(page()) && (html().match(/data-tdyoff="snooze"/g) || []).length === 9);
    press(C, 'tdyMain', '[data-tdychip]', { tdychip: 'join' });
    ok('the Consolidate chip: only that', (html().match(/data-tdyoff="snooze"/g) || []).length === 1 && /Consolidate 2 search terms/.test(page()) && /aria-pressed="true"/.test(html()));
    press(C, 'tdyMain', '[data-tdychip]', { tdychip: 'join' });
    ok('a check that could not run is said (no weekly sales in this account)', /2 checks could not run, so something may be missing here:/.test(page()), page().slice(-300));
    ok('the menu shows the count', C.badge.n === 9 && /^9 things to do in the ads/.test(C.badge.words), C.badge);
    await settle(20);
    const kept = store['history/adstoday'];
    ok('the day\'s list is kept for everybody (history/adstoday), with no name of a campaign, product or search term in it', kept && kept.list.length === 9 && kept.stake === Math.round(C.run('TDY.T.stake')) && !/runner|napkin|RUN-01|SP - /i.test(JSON.stringify(kept.list).replace(/Restock NAP-01 first~/, '')), kept);
  }

  console.log('\n== the day\'s list, the next person ==');
  {
    // the figures take their time: the kept list is on screen meanwhile, with buttons that wait
    let go; const gate = new Promise(r => { go = r; });
    const D = app({ store, cache: richer() });
    D.run('0');
    const real = D.baCall;
    D.baCall = async p => { await gate; return real(p); };
    D.run(`$('paneToday').classList.remove('hide'); ensureToday();`);
    await settle(20);
    const first = strip(D.els.tdyMain.innerHTML);
    ok('it opens on the kept list at once, its buttons waiting for the figures', /^9 things to do/.test(first) && /data-tdyoff="snooze" data-id="\w+" disabled/.test(D.els.tdyMain.innerHTML) && /tdy-wait/.test(D.els.tdyMain.innerHTML) && /This is the list of \d+ \w+/.test(first), first.slice(0, 200));
    ok('…and the menu has its count before the page is ever opened', await (async () => { const N = app({ store }); await N.run('Promise.all([tdySavedLoad(), mkLoad()]).then(tdyBadge)'); return N.badge.n === 9 && N.asked.length === 0; })());
    go();
    await settle(200);
    ok('…then the live one, buttons on', /^9 things to do/.test(strip(D.els.tdyMain.innerHTML)) && !/ disabled/.test(D.els.tdyMain.innerHTML.replace(/<button[^>]*(data-tdychip|pk-apply is-locked)[^>]*>/g, '')) && !/tdy-wait/.test(D.els.tdyMain.innerHTML));
    const w = D.writes.filter(x => x === 'history/adstoday').length;
    ok('nothing new in it: not saved again', w === 0, D.writes);
    // an account that may not read the stock never replaces the fuller list
    const few = clone(store); Object.keys(few).filter(k => /^stock/.test(k)).forEach(k => delete few[k]);
    const F = await start({ store: few });
    ok('a list with more checks missing does not replace it', !F.writes.includes('history/adstoday') && few['history/adstoday'].list.length === 9, [F.writes, F.run('TDY.H.na.length')]);
    const old = clone(store); old['history/adstoday'].when -= 40 * 3600000;
    const O = app({ store: old });
    await O.run('Promise.all([tdySavedLoad(), mkLoad()]).then(tdyBadge)');
    ok('a list over 36 hours old gives no count', O.badge.n === 0, O.badge);
    const one = await start({ store: clone(store), brands: ['SP'], vals: { tdyBrand: 'SP' } });
    ok('one brand picked: its own rows only, and the kept list is left alone', J(one, 'TDY.T.list.every(a => a.brands.join() === "SP")') && !one.writes.includes('history/adstoday') && one.run('TDY.T.stake') < C.run('TDY.T.stake'));
  }

  console.log('\n== READY: what an action has for the bulk file ==');
  {
    const why = (C, id) => J(C, `(a => ({ head: tdyHead(a.K, a.n, a.c), left: tdyLeftOut(a.K, a.c), money: tdyMoneyL(a.K, a.n, a.c), n: a.c.n, m: a.c.m, of: a.c.of }))(TDY.T.list.find(a => a.id === '${id}'))`);
    const drawn = C => { C.run('TDY.all = true; renderToday()'); return C.els.tdyMain.innerHTML; };
    const cardOf = (C, id) => (drawn(C).split(/(?=<article )|(?=<div class="tdy-row")/).find(x => x.includes(`data-tdy="${id}"`)) || '');
    const R = await start({ store: clone(STOCK) });
    // against the window itself, action by action
    const off = [];
    for (const id of ids(R)) {
      const r = JSON.parse(await R.run(`(async () => { const a = TDY.T.list.find(x => x.id === '${id}'); if (!a.K.file) return 'null'; const w = await tdyChanges(a); return JSON.stringify([a.c.n, w.go.length, a.c.m <= a.c.of, w.no.length > 0, a.c.w !== '' || a.c.m === a.c.of]); })()`));
      if (r && (r[0] !== r[1] || !r[2] || !r[4])) off.push([id, r]);
    }
    ok('each action has as many changes ready as its window ticks', !off.length && R.run('tdyCounted(TDY.T)'), off);
    ok('counting moves nothing: the same actions in the same order, the same money, the same count of things and money at stake', J(R, `(() => { const s = t => JSON.stringify([t.list.map(a => [a.id, a.n, a.v, a.title, a.tags]), t.stake, t.away]);
      return s(TDY.T) === s(tdyBuild(tdyRead(), { words: tdyWords, mark: mkOf, hash: mkHash, money: { words: rows => ngDistinct(rows.map(r => r.d)).sp } })); })()`));
    // (Scale by itself below: which campaigns a search may go to is another page's rule)
    same('the titles say what is ready…', ids(R).filter(id => id !== 'scale').map(id => why(R, id).head), ['1 bid ready to lower', '3 words ready to block', '5 search terms ready to reduce', '2 campaigns ready to pause', '1 campaign ready to stop', '2 search terms ready to consolidate', '2 placements ready to lower',
      '1 bid ready to raise']);
    same('…the small line what is left out, of how many, and why; nothing when all of it is ready', ['burn', 'words', 'lower'].map(id => why(R, id).left),
      ['10 of 15 search terms left out: protected, or not sure yet', '4 changes ready. 1 of 4 words left out: it sells somewhere', '']);
    const sc0 = why(R, 'scale');
    ok('…Scale: the search terms with a campaign to go to, and those without', sc0.m > 0 && sc0.of === 7 && sc0.head === `${sc0.m} search terms ready to scale` && new RegExp(`^${7 - sc0.m} of 7 search terms left out(, \\d of them)?: no ad group to add it to$`).test(sc0.left), sc0);
    const c = cardOf(R, 'burn');
    ok('…on the card, under its money, which says that it is of all 15', /5 search terms ready to reduce/.test(strip(c)) && /class="tdy-left">10 of 15 search terms left out: /.test(c) && /\$319 spent in 30 days, all 15 search terms/.test(strip(c)) && /class="tdy-go" data-tdyadd="burn"/.test(c), strip(c));
    ok('…and nothing is left out: the money is said as before', /\$530 above the range, 30 days ACoS/.test(strip(cardOf(R, 'lower'))), strip(cardOf(R, 'lower')));
    ok('an action that never had changes for the file says nothing new', J(R, `['sup', 'oos', 'low', 'resume'].every(k => !TDY_KINDS[k].r && tdyLeftTxt({ K: TDY_KINDS[k] }) === '' && tdyLeftHtml({ K: TDY_KINDS[k] }) === '' && tdyHead(TDY_KINDS[k], 3, null) === TDY_KINDS[k].t(3))`)
      && J(R, `Object.values(TDY_KINDS).every(K => !!K.file === !!K.r && !!K.file === !!K.u)`));
    press(R, 'tdyMain', '[data-tdyadd]', { tdyadd: 'burn' }); await settle(40);
    ok('the window has the same title', /^5 search terms ready to reduce No order in 30 days · \$319 spent in 30 days, all 15 search terms/.test(strip(R.els.tdyDlg.innerHTML)), strip(R.els.tdyDlg.innerHTML).slice(0, 160));
    // something landed late, or changed elsewhere: drawn anew at once, with what it last said until it is counted again
    const saw = JSON.parse(await R.run(`(async () => { const was = $('tdyMain').innerHTML; TDY.saved = null; TDY.R = null; renderToday(); return JSON.stringify([was === $('tdyMain').innerHTML, tdyCounted(TDY.T), /Counting/.test($('tdyMain').innerHTML)]); })()`));
    await settle(60);
    ok('drawn anew while it is open: the same words until it is counted again, no "Counting…" in between', saw.join() === 'true,false,false' && R.run('tdyCounted(TDY.T)'), saw);
    // all of them added: counted again, nothing left for the file, so no button for it
    press(R, 'tdyDlg', '[data-tdyok]'); await settle(200);
    const after = why(R, 'burn'), ac = cardOf(R, 'burn');
    ok('added to the bulk file: counted again. Nothing ready: titled by what was found, why, and Open in place of "Add to bulk file"', after.n === 0 && after.head === 'Check 15 search terms' && /^Nothing ready for the bulk file\. 10 of 15: protected, or not sure yet$/.test(after.left)
      && !/Add to bulk file/.test(strip(ac)) && /<a class="tdy-go" href="[^"]*#st[^"]*"[^>]*>Open</.test(ac) && /Postpone Remove/.test(strip(ac)), [after, ac]);
    ok('…the action keeps its place and its money', ids(R).indexOf('burn') === 2 && act(R, 'burn').v === 319 && ids(R).length === 9, ids(R));
    // products out of stock that share their campaigns with others: paused by hand in Amazon
    const shared = clone(STOCK); shared['stock/SP'].m['OLD-01'] = 50; shared['stock/SP'].m['NAP-01'] = 0;
    const cache = richer(); cache.adGroup.d.SP.rows.filter(x => x.sku === 'NAP-01').forEach(x => cache.adGroup.d.SP.rows.push(Object.assign({}, x, { sku: 'RUN-01', a: 'B0RUNNER01' })));
    const S = await start({ store: shared, cache }), sc = cardOf(S, 'oosSpend');
    ok('out of stock, in campaigns with other products: the card says Open, and to pause those ads in Amazon', why(S, 'oosSpend').n === 0 && /^Ads on 1 out-of-stock SKU$/.test(why(S, 'oosSpend').head) && /Nothing ready for the bulk file: other products in the campaign are in stock, so pause these ads in Amazon/.test(strip(sc))
      && /<a class="tdy-go" href="[^"]*#invguard[^"]*"[^>]*>Open</.test(sc) && !/Add to bulk file/.test(strip(sc)), strip(sc));
    // campaigns above the range, where no keyword is too expensive
    const few = richer(); few.adEntities.d.SP.kw = few.adEntities.d.SP.kw.filter(k => k[0] !== 'k5');
    const F = await start({ store: clone(STOCK), cache: few });
    ok('a bid that cannot be lowered (Amazon\'s record does not have it) is left out with its reason', why(F, 'lower').n === 0 && /^Nothing ready for the bulk file: /.test(why(F, 'lower').left) && why(F, 'lower').head === 'Bids on 1 campaign', why(F, 'lower'));
    // opened again: the kept list says what was ready, and one from before they were counted waits
    const kept = clone(store), D = app({ store: kept, cache: richer() }), real = D.baCall;
    let go; const gate = new Promise(r => { go = r; });
    D.baCall = async p => { await gate; return real(p); };
    D.run(`$('paneToday').classList.remove('hide'); ensureToday();`); await settle(20);
    const early = strip(cardOf(D, 'burn'));
    ok('opened again: the kept list says what was ready while the figures are read', D.run('TDY.st') === 'loading' && /5 search terms ready to reduce/.test(early) && /10 of 15 search terms left out/.test(early), early);
    go(); await settle(200);
    ok('…and it is not saved again when the count is the same', !D.writes.includes('history/adstoday'), D.writes);
    const older = clone(store); older['history/adstoday'].list.forEach(x => { delete x.c; if (x.p) x.p = x.p.map(y => y.slice(0, 4)); });
    const O = app({ store: older, cache: richer() }), r2 = O.baCall;
    let go2; const gate2 = new Promise(r => { go2 = r; });
    O.baCall = async p => { await gate2; return r2(p); };
    O.run(`$('paneToday').classList.remove('hide'); ensureToday();`); await settle(20);
    const o1 = strip(cardOf(O, 'burn'));
    ok('a kept list from before they were counted: its titles as they were, "Counting what is ready…"', /Check 15 search terms/.test(o1) && /Counting what is ready…/.test(o1) && /Add to bulk file/.test(o1), o1);
    go2(); await settle(200);
    ok('…then counted, and kept for everybody with the count', /5 search terms ready to reduce/.test(strip(cardOf(O, 'burn'))) && O.docs['history/adstoday'].list.every(x => !O.run(`!!TDY_KINDS['${x.i}'].file`) || (Array.isArray(x.c) && x.c.length === 6)), O.docs['history/adstoday'].list);
    // counted after the page is drawn, and only while it is open
    const L = app({ store: clone(STOCK), cache: richer() });
    L.run(`SEEN = []; HTML0 = ''; const real0 = tdyChanges; tdyChanges = async a => { if (!SEEN.length) HTML0 = $('tdyMain').innerHTML; SEEN.push([a.id, !!a.rest]); if (SEEN.length === 3) $('paneToday').classList.add('hide'); return real0(a); }; $('paneToday').classList.remove('hide'); ensureToday();`);
    await settle(200);
    const seen = J(L, 'SEEN');
    ok('the list is on the page before anything is counted, and it is counted a little at a time', /9 things to do/.test(strip(L.run('HTML0'))) && seen.every(x => x[1]), [seen, strip(L.run('HTML0')).slice(0, 80)]);
    ok('the page is left: the counting stops, and half a count is not kept', seen.length === 3 && !L.writes.includes('history/adstoday') && !L.run('tdyCounted(TDY.T)'), [seen, L.writes]);
    L.run(`$('paneToday').classList.remove('hide'); ensureToday();`); await settle(200);
    ok('…back on it: the rest is counted, what was counted is not counted twice', L.run('tdyCounted(TDY.T)') && new Set(J(L, 'SEEN.map(x => x[0])')).size === 9 && J(L, 'SEEN').length <= 10 && L.writes.includes('history/adstoday'), J(L, 'SEEN'));
    // another page's figures asked for in the middle of it (one model is kept at a time): counted again, and never for ever
    const again = async n => {
      const A = app({ store: clone(STOCK), cache: richer() });
      A.run(`LEFT = ${n}; const real2 = tdyChanges; tdyChanges = async a => { if (a.id === 'burn' && LEFT-- > 0) staModel('CPC', '30'); return real2(a); }; $('paneToday').classList.remove('hide'); ensureToday();`);
      await settle(300);
      return A;
    };
    const A1 = await again(2), A9 = await again(1e9);
    ok('the figures were changed under it: it begins again where it was', A1.run('LEFT') < 0 && why(A1, 'burn').head === '5 search terms ready to reduce' && why(A1, 'raise').head === '1 bid ready to raise', A1.run('LEFT'));
    ok('…and gives up after a few times: those titles as before there was a count, no "Counting…" left', A9.run('LEFT') > 1e9 - 20 && A9.run('tdyCounted(TDY.T)') && !/Counting/.test(drawn(A9)) && /Check 15 search terms/.test(strip(cardOf(A9, 'burn'))) && /1 bid ready to lower/.test(strip(cardOf(A9, 'lower'))), [1e9 - A9.run('LEFT'), strip(drawn(A9)).slice(0, 900)]);
    // one that cannot be counted
    const B = app({ store: clone(STOCK), cache: richer() });
    B.run(`const real1 = tdyChanges; tdyChanges = async a => { if (a.id === 'burn') throw new Error('x'); return real1(a); }; $('paneToday').classList.remove('hide'); ensureToday();`);
    await settle(200);
    const bc = strip(cardOf(B, 'burn'));
    ok('one that could not be counted: as it was before there was a count, the others with theirs', /^Reduce Check 15 search terms|Check 15 search terms/.test(bc) && /Add to bulk file/.test(bc) && !/Counting|left out/.test(bc) && /1 bid ready to lower/.test(strip(cardOf(B, 'lower'))), bc);
    // the words alone
    const T = (id, c, n) => J(C, `(K => [tdyHead(K, ${n || 12}, ${JSON.stringify(c)}), tdyLeftOut(K, ${JSON.stringify(c)}), tdyMoneyL(K, ${n || 12}, ${JSON.stringify(c)})])(TDY_KINDS.${id})`);
    same('bids and pauses together', T('lower', { n: 23, m: 9, of: 12, d: 3, k: 3, w: 'no keyword there is judged too expensive yet' }), ['20 bids ready to lower, 3 to pause', '3 of 12 campaigns left out: no keyword there is judged too expensive yet', 'above the range, 30 days, all 12 campaigns']);
    same('…only pauses, and more than one reason', T('tacos', { n: 1, m: 1, of: 12, d: 1, k: 8, w: 'a' }), ['1 keyword ready to pause', '11 of 12 products left out, 8 of them: a', 'above their sales, 4 weeks, all 12 products']);
    same('…two search terms with one change between them', T('burn', { n: 11, m: 12, of: 12, d: 0, k: 0, w: '' }), ['12 search terms ready to reduce', '11 changes ready', 'spent in 30 days']);
    same('…one SKU with two ads, in two campaigns', T('oosSpend', { n: 1, m: 1, of: 2, d: 0, k: 1, w: 'a' }, 1), ['1 campaign ready to pause', '1 of 2 ads left out: a', 'spent in 30 days']);
    same('a reason without its brackets and its advice (the window has them)', J(C, `['Protected, or not sure yet: Search Term Analysis says why', 'current bid not read from Amazon yet (open it to type the bid)', "Amazon's keyword and target IDs are not read yet.", 'No target ACoS for Ridhi, so no bid can be judged: set it in Search Term Analysis, Lists and settings', '',
      'it names placemats, but the campaigns it could go to sell other products', "it names napkins, and Sellora can't tell what the campaigns it could go to sell"].map(tdyWhy)`),
      ['protected, or not sure yet', 'current bid not read from Amazon yet', "Amazon's keyword and target IDs are not read yet", 'no target ACoS for Ridhi, so no bid can be judged', '', 'no campaign is known to sell the product it names', 'no campaign is known to sell the product it names']);
    same('a kept count that does not read as it should is no count', J(C, `[[5, 4, 3, 2, 1, 'x'], [5, 4, 3, 2, 1], [5, 4, 3, 2, null, 'x'], [5, -4, 3, 2, 1, 'x'], [5, 4, 3, 2, 1, 7], 'x', null].map(x => !!tdyCountIn(x))`), [true, false, false, false, false, false, false]);
    ok('put away for one brand: the kept list has the other\'s own count', J(C, `tdyBriefLeft([{ i: 'burn', n: 3, v: 70, b: 'SP,CPC', t: 'x', c: [3, 3, 3, 0, 0, ''], p: [['SP', 1, 20, 'x', [1, 1, 1, 0, 0, '']], ['CPC', 2, 50, 'x', [0, 0, 2, 0, 2, 'why']]] }], 5, (p, k) => (k === 'SP|burn' ? ['snooze', 9] : null))[0].c`).join() === '0,0,2,0,2,why');
  }

  console.log('\n== POSTPONE and REMOVE on the page ==');
  {
    const S = await start({ store }), was = S.run('TDY.T.stake'), burn = act(S, 'burn'), toast = () => strip(S.els.pkToast.innerHTML);
    const btn = a => (S.els.tdyMain.innerHTML.match(new RegExp(`<button[^>]*data-tdyoff="${a}"[^>]*>[^<]*<`)) || [''])[0];
    ok('the two buttons: Postpone, and Remove, which says on hover and to a screen reader that only the suggestion goes', />Postpone<$/.test(btn('snooze')) && />Remove<$/.test(btn('dismiss')) && /aria-label="Postpone this suggestion: /.test(btn('snooze')) && /title="Leaves this list until the day you pick"/.test(btn('snooze'))
      && /aria-label="Remove this suggestion: /.test(btn('dismiss')) && /title="Only leaves this list, until it has something new\. Nothing is deleted at Amazon"/.test(btn('dismiss')), [btn('snooze'), btn('dismiss')]);
    press(S, 'tdyMain', '[data-tdyoff]', { tdyoff: 'snooze', id: 'lower' });
    await settle(20);
    const askd = strip(S.els.mkAsk.innerHTML);
    ok('Postpone asks first: until which day, 7 days on unless another is picked, and why, which can stay empty', /^Postpone “Bids on 1 campaign” It leaves the list, and comes back by itself on the day you pick\./.test(askd) && /Until when Tomorrow 3 days 7 days 14 days 30 days or on/.test(askd)
      && /aria-pressed="true">7 days</.test(S.els.mkAsk.innerHTML) && /Why \(can stay empty\)/.test(askd) && new RegExp('Cancel Postpone until ' + S.run('mkDay(mkIn(7))') + '$').test(askd) && ids(S).includes('lower'), askd);
    S.run('mkAskOk()');
    await settle(20);
    ok('…said at the foot of the screen', /^“[^”]+” postponed until \d+ \w+\./.test(toast()), toast());
    ok('Postpone: gone from the list, 8 left, its money no longer in the headline, the menu\'s count too', !ids(S).includes('lower') && ids(S).length === 8 && S.run('TDY.T.stake') < was - 400 && S.badge.n === 8, [ids(S), S.run('TDY.T.stake'), S.badge]);
    press(S, 'tdyMain', '[data-tdyoff]', { tdyoff: 'dismiss', id: 'burn' });
    await settle(20);
    const askr = strip(S.els.mkAsk.innerHTML);
    ok('Remove asks only why, and says when it comes back and that nothing is deleted', /^Remove “Check \d+ search terms” It leaves this list until it has something new\. Nothing is deleted at Amazon\./.test(askr) && !/Until when/.test(askr) && /Cancel Remove$/.test(askr), askr);
    S.run('mkAskClose()');
    ok('…Cancel: nothing happened', S.run('MK.ask') === null && ids(S).includes('burn'));
    press(S, 'tdyMain', '[data-tdyoff]', { tdyoff: 'dismiss', id: 'burn' });
    S.run(`MK.ask.why = 'Already handled'`);
    S.run('mkAskOk()');
    await settle(20);
    ok('…said too: the suggestion is removed, nothing else', /^Suggestion “[^”]+” removed\./.test(toast()), toast());
    ok('Remove: gone too, on both brands', !ids(S).includes('burn') && burn.brands.length === 2 && J(S, 'TDY.T.away.map(y => y.id + y.b)').join() === 'lowerSP,burnSP,burnCPC', J(S, 'TDY.T.away.map(y => y.id + y.b)'));
    press(S, 'tdyMain', '[data-tdychip]', { tdychip: 'away' });
    const aw = strip(S.els.tdyMain.innerHTML);
    ok('the Postponed chip lists them, with who and until when, each with Undo', /Postponed 3/.test(aw) && /Bids on 1 campaign Ridhi · Postponed until \d+ \w+ by Asha Undo/.test(aw) && /Check \d+ search terms? Cotton Print Club · Removed on \d+ \w+ by Asha · Already handled/.test(aw), aw);
    ok('no Snooze and no Dismiss left in what the page says: the list, the two put away, the help text', !OLD.test(said(S.els.tdyMain.innerHTML)) && !OLD.test(S.run('PK_PAGES.today.how')) && /Postpone takes an action off this list until the day you pick\. Remove takes it off this list until it has something new; nothing is deleted\./.test(S.run('PK_PAGES.today.how')), said(S.els.tdyMain.innerHTML));
    // tomorrow, another person: the same, and a new search term with no order brings the removed action back with that one alone
    const cache = richer();
    cache.srchTerm.d.SP.rows.push({ t: 'runner for cats', cid: 'c5', ag: 'a5', c: 95, sp: 51, o: 0, s: 0, i: 1900, kw: 'runner costly', mt: 'EXACT' });
    const N = await start({ store, cache, me: { email: 'ravi.k@example.com' } });
    ok('the next person: what was put away stays away; the removed action is back with only its new search term', !ids(N).includes('lower') && JSON.stringify(act(N, 'burn')) === JSON.stringify({ n: 1, v: 51, names: ['runner for cats'], brands: ['SP'] }), act(N, 'burn'));
    press(S, 'tdyMain', '[data-tdyundo]', { tdyundo: S.run(`mkId('today', 'SP|lower')`) });
    press(S, 'tdyMain', '[data-tdychip]', { tdychip: 'away' });
    await settle(20);
    ok('Undo: back in the list', ids(S).includes('lower'));
    // one suggestion on Search Term Analysis
    const Q = await start({ store: clone(STOCK) }), before = act(Q, 'burn');
    Q.run(`$('paneSt').classList.remove('hide'); ST_VIEW = 'burn'; ST_SUB = 'term'; renderSt();`);
    const box = strip(Q.els.stBoxes.innerHTML), list = Q.run('ST_LAST.length'), key = Q.run('ST_LAST[0].key'), term = Q.run('ST_LAST[0].term');
    ok('Search Term Analysis: Postpone and Remove under each next step', (Q.els.stTable.innerHTML.match(/data-act="mk-snooze"/g) || []).length === list && list > 0, [list, (Q.els.stTable.innerHTML.match(/data-act="mk-snooze"/g) || []).length]);
    const pair = (Q.els.stTable.innerHTML.match(/<div class="mk-btns">.*?<\/div>/) || [''])[0];
    ok('…only pictures in the table, so the hover text starts with the word, and Remove says that nothing is deleted at Amazon', /title="Postpone: the suggestion leaves its list until the day you pick" aria-label="Postpone this suggestion"/.test(pair)
      && /title="Remove: only the suggestion leaves its list, nothing is deleted at Amazon\. Undo it under “postponed or removed”" aria-label="Remove this suggestion"/.test(pair), pair);
    Q.run(`ST_SEL.set(ST_LAST[0].key, ST_LAST[0]); staMarkRows([ST_LAST[0]], 'dismiss')`);
    await settle(20);
    ok('…it asks first: until then the row stays, and stays ticked', Q.run(`ST_LAST.length === ${list} && ST_SEL.size === 1`) && /^Remove “/.test(strip(Q.els.mkAsk.innerHTML)), strip(Q.els.mkAsk.innerHTML));
    Q.run(`MK.ask.why = 'a <b>rival</b> name'; mkAskOk()`);
    await settle(20);
    ok('…then it is ticked no more', Q.run('ST_SEL.size') === 0);
    ok('…removed: one row fewer, "1 postponed or removed · Show", the boxes unchanged', Q.run('ST_LAST.length') === list - 1 && !Q.run(`ST_LAST.some(r => r.key === ${JSON.stringify(key)})`)
      && /1 postponed or removed Show/.test(strip(Object.values(Q.els).map(e => e.innerHTML).join(' '))) && strip(Q.els.stBoxes.innerHTML) === box, [Q.run('ST_LAST.length'), list]);
    Q.run(`ST_VIEW = 'all'; renderSt();`);
    const all = Q.run(`staNextCell(ST_LAST.find(r => r.key === ${JSON.stringify(key)}) || staModel('ALL').rows.find(r => r.key === ${JSON.stringify(key)}))`);
    ok('…under All it stands beside the search term, so it says that the suggestion went: "Suggestion removed on 24 Dec by Asha", with Undo', /^Suggestion removed on \d+ \w+ by Asha Undo$/.test(strip(all)) && /title="Suggestion removed on [^"]*: a &lt;b&gt;rival&lt;\/b&gt; name\. Only the suggestion left its list, nothing was deleted at Amazon"/.test(all), all);
    Q.run(`ST_VIEW = 'burn'; renderSt(); mkOpen('st')`);
    ok('…Show lists it, in the same words', /Postponed and removed/.test(strip(Q.els.mkDlg.innerHTML)) && /Removed on \d+ \w+ by Asha · a &lt;b&gt;rival&lt;\/b&gt; name/.test(Q.els.mkDlg.innerHTML) && /come back by themselves on their day/.test(strip(Q.els.mkDlg.innerHTML)) && /Nothing was deleted at Amazon/.test(strip(Q.els.mkDlg.innerHTML)), strip(Q.els.mkDlg.innerHTML));
    const spoke = Object.entries(Q.els).filter(([, e]) => OLD.test(said(e.innerHTML))).map(([id]) => id), bar = (fs.readFileSync(path.join(APP, '..', 'index.html'), 'utf8').match(/<div id="stSelBar".*<\/div>/) || [''])[0];
    ok('…no Snooze and no Dismiss left on the page, nor on the bar of the ticked rows', !spoke.length && /id="stSelSnooze"[^>]*>Postpone</.test(bar) && /id="stSelDismiss"[^>]*>Remove</.test(bar) && !OLD.test(said(bar)), [spoke, bar]);
    ok('its two Remove buttons say what they remove: the ticked suggestions, or changes out of the review list', /id="stSelDismiss"[^>]*title="Only the ticked suggestions leave their list, nothing is deleted at Amazon[^>]*aria-label="Remove the ticked suggestions"/.test(bar)
      && /id="stRlRemove"[^>]*title="Takes the ticked changes out of the review list">Remove</.test(fs.readFileSync(path.join(APP, '..', 'index.html'), 'utf8')), bar);
    Q.run('tdyAfterChange()'); await settle(20);
    const after = act(Q, 'burn');
    ok('…and Today has one search term fewer in it', before.names.includes(term) ? after.n === before.n - 1 && after.v < before.v : after.n === before.n, [term, before, after]);
    // one product on Inventory Guard
    const kig = Q.run(`(r => r.at[0][1])(TDY.T.list.find(a => a.id === 'oosSpend').rows.find(r => r.n === 'NAP-01'))`), n0 = act(Q, 'oosSpend').n;
    Q.run(`mkPut('snooze', [{ page: 'ig', key: ${JSON.stringify(kig)}, brand: 'SP', label: 'NAP-01 · Out of stock' }])`);
    Q.run('tdyAfterChange()'); await settle(20);
    ok('Inventory Guard: a product put away there leaves "Ads on out-of-stock SKUs" here', n0 === 2 && act(Q, 'oosSpend').n === 1 && kig === 'SP|B0NAPKIN01|oos', [kig, n0, act(Q, 'oosSpend')]);
  }

  console.log('\n== Inventory Guard: Postpone and Remove on each recommendation (the sample of inv-guard-test.js) ==');
  {
    const IG = require('./inv-guard-test.js'), G = IG.app({ setDoc: async () => {} });
    IG.fixture(G);
    G.run('IG.demo = false');
    const M = IG.model(G), oos = M.cards.oos.length, boxes = JSON.stringify(M.boxes);
    G.run(`IG_M = (() => { PX_MEMO = new Map(); PX_ADEND = null; return igModel(igSources(), 'SP'); })()`);
    const seen = () => J(G, `(v => ({ on: v.items.concat(v.nospend).map(c => c.p.asin), off: v.off.map(c => c.p.asin) }))(igVisible(IG_M).oos)`);
    const a = seen();
    ok('its cards as before: nothing put away', a.on.length === oos && !a.off.length, a);
    G.run(`igMark('oos|SP|B0A1', 'snooze'); mkAskOk()`);
    const b = seen();
    ok('Postpone: the product leaves the card, and waits under "postponed or removed"', !b.on.includes('B0A1') && b.off.join() === 'B0A1' && b.on.length === oos - 1, b);
    ok('…the boxes still count it', J(G, 'IG_M.boxes') && JSON.stringify(IG.model(G).boxes) === boxes);
    ok('…its changes leave the page\'s file and its bars', !G.run(`igTicked(IG_M).some(x => JSON.stringify(x).includes('"B0A1"') && x.card === 'oos')`));
    ok('…with who and until when, and an Undo; the others have both buttons', /Suggestion postponed until \d+ \w+ by Asha.*data-igmark="undo"/.test(G.run(`igMarkBtns('oos', IG_M.cards.oos.find(c => c.p.asin === 'B0A1'))`)) && /data-igmark="snooze".*data-igmark="dismiss"/.test(G.run(`igMarkBtns('oos', IG_M.cards.oos.find(c => c.p.asin === 'B0A9'))`)));
    G.run(`igMark('camp|SP|CP1', 'dismiss'); mkAskOk()`);
    ok('a whole campaign (Campaign safety) can be removed too', J(G, `igVisible(IG_M).camp.off.map(c => c.cid)`).join() === 'CP1');
    const out = G.run(`igMarkBtns('oos', IG_M.cards.oos.find(c => c.p.asin === 'B0A9')) + igMarkBtns('camp', IG_M.cards.camp.find(c => c.cid === 'CP1')) + igCardsHtml(IG_M, 'oos')`);
    ok('…it says that only the suggestion went, and Remove beside the others says the same on hover and to a screen reader; no Snooze and no Dismiss', /Suggestion removed on \d+ \w+ by Asha/.test(strip(out)) && /title="Suggestion removed on [^"]*\. Only the suggestion left its list, nothing was deleted at Amazon"/.test(out)
      && /aria-label="Remove this suggestion"/.test(out) && /nothing is deleted at Amazon/.test(out) && /1 postponed or removed/.test(strip(out)) && !OLD.test(said(out)), said(out).slice(0, 900));
    G.run(`igMark('oos|SP|B0A1', 'undo')`);
    ok('Undo: back on the card', seen().on.length === oos);
  }

  console.log('\n== FILE: Add to bulk file ==');
  {
    const S = await start({ store: clone(STOCK) });
    const open = async id => { press(S, 'tdyMain', '[data-tdyadd]', { tdyadd: id }); await settle(40); };
    const dlg = () => strip(S.els.tdyDlg.innerHTML);
    await open('burn');
    ok('the window lists the changes first, ticked, with why, and what is left out', !S.els.tdyDlg.classList.contains('hide') && /For the bulk file 5 of 5 ticked/.test(dlg()) && /runner for dogs/.test(dlg()) && /Left out 10 Protected, or not sure yet/.test(dlg()) && /Add 5 to bulk file/.test(dlg())
      && /Nothing changes at Amazon until you upload the file/.test(dlg()), dlg().slice(0, 900));
    S.els.tdyDlg.querySelector = () => ({ scrollTop: 0, focus() {} });
    S.els.tdyDlg.on.change.forEach(f => f({ target: { closest: () => ({ dataset: { tdytick: '1' }, checked: false }) } }));
    ok('one unticked: "Add 4"', /4 of 5 ticked/.test(dlg()) && /Add 4 to bulk file/.test(dlg()));
    press(S, 'tdyDlg', '[data-tdyok]');
    await settle(60);
    const items = J(S, `ST_RL.items.map(x => ({ kind: x.kind, term: x.term, status: x.status, by: x.approvedBy, skip: staRlBulk(x).skip || '', tdy: x.tdy, trail: (x.trail || []).map(t => t.act) }))`);
    ok('…4 changes in the shared review list, approved by this person, each with its two steps in PPC History', items.length === 4 && items.every(x => x.status === 'approved' && x.by === 'asha.verma@example.com' && !x.skip && x.tdy === 'burn' && x.trail.join() === 'added,approved'), items);
    ok('…said, with the next step: the file, or postpone it', /^.*4 changes added to the bulk file\. Download it when you are ready/.test(dlg()) && /Postpone it for 7 days See the bulk file/.test(dlg()), dlg());
    press(S, 'tdyDlg', '[data-tdyx]');
    await settle(20);
    ok('the bar counts them, and the action says "4 in the bulk file"', S.els.tdyDlN.textContent === 4 && /4 in the bulk file/.test(strip(S.els.tdyMain.innerHTML)), [S.els.tdyDlN.textContent, strip(S.els.tdyMain.innerHTML).slice(0, 500)]);
    await open('burn');
    ok('opened again: only the one that was left is offered; the four are "already" there', /1 of 1 ticked/.test(dlg()) && /already in the review list/i.test(dlg()), dlg().slice(0, 700));
    press(S, 'tdyDlg', '[data-tdyx]');
    // every kind with a file: its changes fit Amazon's file, none twice
    const bad = [];
    for (const id of ids(S)) {
      const r = JSON.parse(await S.run(`(async () => { const a = TDY.T.list.find(x => x.id === '${id}'); if (!a.K.file) return 'null'; const c = await tdyChanges(a); return JSON.stringify({ n: c.go.length, bad: c.go.filter(x => staRlBulk(x.it).skip).length, no: c.no, d: new Set(c.go.map(x => JSON.stringify(staRlBulk(x.it)))).size }); })()`));
      if (r && (r.bad || r.d !== r.n || (!r.n && !r.no.length))) bad.push([id, r]);
    }
    ok('every action: each change fits Amazon\'s file, none is in it twice, and one with none says why', bad.length === 0, bad);
    await open('oosSpend');
    ok('out of stock: the whole campaign is paused only where every ad in it has no stock', /SP - Old - All/.test(dlg()) && /Every product it advertises is out of stock/.test(dlg()));
    press(S, 'tdyDlg', '[data-tdyx]');
    // the stock was read long ago: nothing is paused on it
    const st = clone(STOCK); st['stock/SP'].at = new Date(Date.now() - 60 * 3600000).toISOString();
    const X = await start({ store: st });
    press(X, 'tdyMain', '[data-tdyadd]', { tdyadd: 'oosSpend' }); await settle(40);
    ok('…never on a stock figure over a day old', /Nothing here can go in the bulk file right now/.test(strip(X.els.tdyDlg.innerHTML)) && /was read over 24 hours ago/.test(strip(X.els.tdyDlg.innerHTML)), strip(X.els.tdyDlg.innerHTML).slice(0, 500));
    ok('…and then it does not say to use a button that is shut', !/Use Add to bulk file/.test(strip(X.els.tdyDlg.innerHTML)) && /Add 0 to bulk file/.test(strip(X.els.tdyDlg.innerHTML)), strip(X.els.tdyDlg.innerHTML).slice(-500));
    const mixed = clone(STOCK); mixed['stock/SP'].rsv = undefined; delete mixed['stock/SP'].rsv;
    const Y = await start({ store: mixed });
    press(Y, 'tdyMain', '[data-tdyadd]', { tdyadd: 'oosSpend' }); await settle(40);
    ok('…nor when its units in FC transfer are not known', /units in FC transfer of Ridhi are not known/.test(strip(Y.els.tdyDlg.innerHTML)), strip(Y.els.tdyDlg.innerHTML).slice(0, 500));
  }

  console.log('\n== when it cannot be read ==');
  {
    const N = await start({ store: {}, cache: { none: 1 } });
    ok('last night\'s run has no figures: said, never "Nothing to do", not kept, no count', /^No ad figures to go by/.test(strip(N.els.tdyMain.innerHTML)) && !N.writes.length && !N.badge.n, [strip(N.els.tdyMain.innerHTML).slice(0, 200), N.writes, N.badge]);
    const F = await start({ store: {}, fail: true });
    ok('nothing could be read: said, with "Try again"', /Could not make today's list/.test(strip(F.els.tdyMain.innerHTML)) && /data-tdyretry/.test(F.els.tdyMain.innerHTML), [F.run('TDY.st'), strip(F.els.tdyMain.innerHTML).slice(0, 300)]);
    ok('…and it is not kept as "nothing to do", nor counted in the menu', !F.writes.length && !F.badge.n, [F.writes, F.badge]);
    const src = fs.readFileSync(path.join(APP, 'ads', 'today.js'), 'utf8') + fs.readFileSync(path.join(APP, 'ads', 'ads-marks.js'), 'utf8');
    ok('nothing on the page, or behind the two buttons, calls Amazon', !/baCall|fetch\(|apply=/.test(src));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
