/* SIGNING OUT CLEARS THE SALES FIGURES KEPT IN THIS BROWSER (2 Jan 2027).   node tests/sellora-sign-out-forgets-test.js
 * sales/brand-analytics.js baForget: the caches (the store "sellora-cache") and, by name, the figures pages keep for their next visit.
 *   1. what goes     2. what stays: Reimbursement's copies first of all, they can be the only ones
 *   3. a page that is still reading when somebody signs out     4. the names are the ones the pages really use */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), { got, want });
const APP = path.join(__dirname, '..', 'src', 'app'), read = f => fs.readFileSync(path.join(APP, f), 'utf8');
const src = read('sales/brand-analytics.js'), code = src.slice(src.indexOf('const BA_MEM = new Map()'), src.indexOf('/* ---- the Analytics screen ---- */'));

const GOES = { 'sd.daily.v1': '{"d":1}', 'viAi.v1': '{}', 'selloraDash.v5': '{}', 'sellora.plr.snap.asha@example.com': '{}', 'sellora.adsOverview.days.asha@example.com': '{}', 'sellora.adsOverview.days.someone.before@example.com': '{}' };
const STAYS = { reimbCases: '[{"id":"c1"}]', reimbCasesSample: '[]', rbPrefs: '{}', staReview: '[1]', staSettings: '{}', staPlan: '{}', adsMarks: '{}', 'forecast.v1': '{"own":{}}', 'salesAlerts.v1': '{"own":{}}',
  cbFull: '{"f":1}', 'sellora.plr.view.asha@example.com': '{}', 'sellora.plr.cols.asha@example.com': '[]', 'sellora.views.campaigns': '[]', selloraDashBrand: 'SP', selloraDashFx: '1', theme: 'dark' };
function page(signedIn) {
  const on = {}, els = {}, cleared = [], opened = [];
  const localStorage = Object.create({ setItem(k, v) { this[k] = String(v); }, getItem(k) { return k in this ? this[k] : null; }, removeItem(k) { delete this[k]; }, clear() { throw new Error('everything would go'); } });
  Object.assign(localStorage, GOES, STAYS);
  const store = { get: () => ({}), put: () => ({}), clear: () => { cleared.push(1); return {}; } };
  const indexedDB = { open: name => { opened.push(name); const r = {}; setTimeout(() => { r.result = { transaction: () => ({ objectStore: () => store }) }; r.onsuccess(); }, 0); return r; }, deleteDatabase() { throw new Error('a whole store would go'); } };
  const win = { dispatchEvent() {}, addEventListener: (t, f) => { on[t] = f; } };
  const doc = { visibilityState: 'visible', getElementById: () => ({}), body: { appendChild() {} }, addEventListener: (t, f) => { on[t] = f; } };
  let auth = null;
  const ctx = vm.createContext({ indexedDB, localStorage, setTimeout, clearTimeout, Promise, Map, Set, Date, JSON, Object, console, auth: { currentUser: signedIn ? { uid: 'u1' } : null }, window: win, document: doc,
    onAuthStateChanged: (a, f) => { auth = f; }, $: id => els[id] || (els[id] = { addEventListener(t, f) { this[t] = f; } }), baCallNet: async () => ({ data: {}, text: '{}' }) });
  vm.runInContext(code, ctx);
  return { localStorage, opened, cleared, doc, keys: () => Object.keys(localStorage).sort(), auth: u => auth(u), out: () => els.logoutBtn.click(), fire: t => on[t] && on[t]({}) };
}
const all = Object.keys(Object.assign({}, GOES, STAYS)).sort(), left = Object.keys(STAYS).sort();

(async () => {
  console.log('== 1, 2. what goes, and what stays ==');
  {
    const P = page(true);
    P.auth({ uid: 'u1' });
    eq('signed in: every copy is kept', P.keys(), all);
    P.out();
    await new Promise(r => setTimeout(r, 10));
    eq('signed out: the sales figures are gone, those of somebody who used this computer before too; nothing else is', P.keys(), left);
    ok('…Reimbursement\'s cases are as they were', P.localStorage.reimbCases === STAYS.reimbCases);
    eq('…the caches\' own store is emptied, and no other store is touched', [[...new Set(P.opened)], P.cleared.length], [['sellora-cache'], 1]);
  }

  console.log('== 3. a read still on its way; signed out elsewhere ==');
  {
    const P = page(true);
    P.auth({ uid: 'u1' });
    P.out();
    P.localStorage.setItem('sd.daily.v1', 'late');
    P.auth(null);
    eq('kept between the press and the sign-in screen: deleted when that comes', P.keys(), left);
    P.localStorage.setItem('sd.daily.v1', 'later');
    P.doc.visibilityState = 'visible'; P.fire('visibilitychange');
    ok('(only looking at the page deletes nothing)', P.keys().includes('sd.daily.v1'));
    P.doc.visibilityState = 'hidden'; P.fire('visibilitychange');
    eq('…or later still: when the page is hidden', P.keys(), left);
    P.localStorage.setItem('selloraDash.v5', 'later'); P.fire('pagehide');
    eq('…or closed', P.keys(), left);
    P.auth({ uid: 'u2' });
    P.localStorage.setItem('sd.daily.v1', 'new'); P.fire('pagehide'); P.fire('visibilitychange');
    ok('the next person signed in: their copies are kept, page closed or not', P.localStorage['sd.daily.v1'] === 'new');
    const Q = page(true);
    Q.auth({ uid: 'u1' });
    Q.auth(null);
    eq('signed out in another tab, or the sign-in ran out: the same', Q.keys(), left);
  }

  console.log('== 4. the names are the pages\' own ==');
  {
    const names = [['sales/sales-dashboard.js', "const SD_LS = 'sd.daily.v1'"], ['sales/sales-insight.js', "const VI_LS = 'viAi.v1'"], ['core/dashboard.js', "cache: 'selloraDash.v"], ['sales/parent-listing-review.js', "snap: () => 'sellora.plr.snap.' +"],
      ['ads/account-trends.js', "'sellora.adsOverview.days.' +"], ['reimb/reimb-overview.js', "RB_LOCAL = 'reimbCases', RB_LOCAL_SAMPLE = 'reimbCasesSample'"]];
    eq('each page still keeps its copy under this name', names.filter(([f, s]) => !read(f).includes(s)).map(([f]) => f), []);
    const js = fs.readdirSync(APP, { recursive: true }).map(String).filter(f => f.endsWith('.js')).map(f => [f, read(f).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')]);
    ok('(the whole app was read)', js.length > 80, js.length);
    eq('nothing in the app empties the whole browser storage or deletes a store', js.filter(([, t]) => /localStorage\.clear\(|deleteDatabase\(/.test(t)).map(([f]) => f), []);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
