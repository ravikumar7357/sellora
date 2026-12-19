/* LIVE AD FIGURES ON THE ADVERTISING PAGES (17 Dec 2026). node tests/ads-live-figures-test.js
 *   1. public/live-data.js LiveData.recent: ONE call for every page that asks within 10 minutes (and one in flight shared);
 *      laid over Live vs Last Year's full history when that is already held, so both see the same figures.
 *   2. ads/ads-numbers.js: today's and yesterday's ad spend, ACoS and TACoS per brand on the "Data as of" bar.
 *   3. ads/account-trends.js: on new Sellora's backend nothing is saved to the shared audit/trends. */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const tick = () => new Promise(r => setImmediate(r));

const TODAY = '2026-12-17', YEST = '2026-12-16';
function answer(days) {
  return { ok: true, day: TODAY, ly: '2025-12-18', lw: '2026-12-10', m4: '2026-11-19', asOf: '2026-12-17T11:25:00Z', days,
    hours: { SP: { amazon: { now: [[0, 2, 3, 100], [1, 1, 1, 50]], ly: [[0, 1, 1, 40]] } }, CPC: { amazon: { now: [[0, 1, 1, 30]], ly: [] } } },
    daily: { SP: { amazon: { [YEST]: [1000, 40, 30] } }, CPC: { amazon: { [YEST]: [300, 12, 10] } } },
    ads: { SP: { sp: { [TODAY]: [900, 30, 20, 2, 60], [YEST]: [5000, 200, 150, 10, 500] }, sb: { [YEST]: [100, 5, 10, 1, 50] } },
      CPC: { sp: { [YEST]: [800, 20, 30, 1, 60] } } },
    shop_breakdown: {}, runs: {} };
}
function liveData() {
  const calls = [];
  const ctx = { window: {}, Date, Math, JSON, Promise, Object, Array, String, Number, Set, setTimeout,
    fetch: async (u, init) => { const b = JSON.parse(init.body); calls.push(b.p_days); await tick(); return { ok: true, status: 200, text: async () => JSON.stringify(answer(b.p_days)) }; } };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'live-data.js'), 'utf8'), ctx);
  ctx.window.LiveData.todayPT = () => TODAY;
  return { L: ctx.window.LiveData, calls };
}

(async () => {
  console.log('== 1. one shared read ==');
  {
    const { L, calls } = liveData();
    const [a, b] = await Promise.all([L.recent(TODAY), L.recent(TODAY)]);
    ok('two pages at once: one call of the last 10 days', calls.length === 1 && calls[0] === 10 && a === b, calls);
    await L.recent(TODAY);
    ok('again within 10 minutes: no call', calls.length === 1, calls);
    await L.recent(TODAY, 0);
    ok('older than asked: read again', calls.length === 2, calls);
  }
  {
    const { L, calls } = liveData();
    await L.load(TODAY);
    await L.recent(TODAY);
    ok('Live vs Last Year already read the history: the Advertising pages take it, no call', calls.length === 1 && calls[0] === 800, calls);
    const pd = await L.recent(TODAY, 0);
    ok('…when it is old: only the last 10 days, laid over the history', calls.length === 2 && calls[1] === 10 && pd.days === 800, [calls, pd.days]);
  }

  console.log('== 2. the "Data as of" bar\'s live line ==');
  {
    const { L } = liveData();
    const C = { LiveData: L, Date, Math, JSON, Promise, Object, Array, String, Number, Map, Set, console, document: undefined };
    vm.createContext(C);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'ads', 'ads-numbers.js'), 'utf8')
      + '\n;this.__x = { ADS_LIVE, adsLiveLoad, adsLiveDays, adsLiveLine };', C);
    vm.runInContext('function adsAsOfRepaint() {}', C);
    const X = C.__x;
    ok('before the read: "reading…"', /Live ad spend: reading/.test(X.adsLiveLine(['SP'])));
    await X.adsLiveLoad();
    const D = X.adsLiveDays(X.ADS_LIVE.pd, 'SP');
    ok('Ridhi today: spend 20, ad sales 60, sales so far 150', D.today.spend === 20 && D.today.adSales === 60 && D.today.sales === 150, D.today);
    ok('Ridhi yesterday: Products + Brands (160, 550), sales 1,000', D.yest.spend === 160 && D.yest.adSales === 550 && D.yest.sales === 1000, D.yest);
    const line = X.adsLiveLine(['SP', 'CPC']).replace(/<[^>]+>/g, '');
    ok('the line: today ACoS 33.3%, TACoS 13.3%; yesterday $160, ACoS 29.1%, TACoS 16%', /Ridhi today so far \$20 · ACoS 33\.3% · TACoS 13\.3% · yesterday \$160 · ACoS 29\.1% · TACoS 16%/.test(line), line);
    ok('a day with no ad figure yet shows —, never $0', /Cotton Print Club today so far — · yesterday \$30/.test(line), line);
  }

  console.log('== 3. nothing saved to the shared store on the new backend ==');
  {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'ads', 'account-trends.js'), 'utf8');
    const body = src.slice(src.indexOf('async function saveTrends'), src.indexOf('await setDoc(doc(db, \'audit\', \'trends\')'));
    ok('saveTrends returns before setDoc when on new Sellora\'s backend', /onNewBackend\('cache=\*'\)\) return;/.test(body));
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
