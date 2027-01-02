/* THE NEWEST DAYS ARE AMAZON'S TOO (2 Jan 2027). node tests/sellora-newest-days-test.js
 * Until Amazon's Business Report (matchBiz) holds a day, the Sales Dashboard, the Dashboard, the Overview and Numbers Check take it from
 * Amazon's Sales API (Sellora-Backend's live figures), not from the order sheets, which can lack a whole day.
 *   1. which source each day comes from (tAmzDays, sdDays)     2. a failed read of Amazon     3. the Overview holds the same days
 *   4. the "Data as of" bar says how far they reach            5. no page waits for live figures that do not come
 * The figures are made up; the shape is that of 2 Jan 2027: Ridhi's sheet ends on 30 Dec (and that day is short), its report on 28 Dec. */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), { got, want });
const read = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', f), 'utf8');
const SRC = ['ads/ads-numbers.js', 'sales/sales-dashboard.js', 'ads/account-trends.js', 'sales/sales-check.js'].map(read)
  .concat(/^const tCell = [^]*?^};/m.exec(read('ads/placement.js'))[0]).join('\n;\n');      // tCell: one day of the Overview's store
const NOW = '2027-01-02T02:00:00Z';         // 18:00 Pacific on 1 Jan
const plain = o => JSON.parse(JSON.stringify(o));

// Names of other files this test has no use for become inert stubs, as in sales-metrics-test.js.
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub() });
const STUBS = [];
function app(extra) {
  for (let tries = 0; tries < 200; tries++) {
    const els = {}, mk = id => ({ id, value: '', innerHTML: '', textContent: '', className: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {} });
    const ctx = { __now: Date.parse(NOW), console: { log() {}, warn() {}, error() {}, table() {} }, Intl, Math, JSON, Promise, Set, Map, Number, String, Object, Array, isFinite, isNaN, parseFloat, parseInt, Error, RegExp, Symbol,
      $: id => els[id] || (els[id] = mk(id)), setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      document: { addEventListener() {}, querySelectorAll: () => [], querySelector: () => null }, window: { addEventListener() {} },
      ME: { email: 'x@example.com', admin: true, tabs: [], brands: [] }, W_MON: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      ST: { loaded: false }, adBrands: () => ['SP', 'CPC'], tBrands: () => ['SP', 'CPC'], baCall: async () => { throw new Error('nothing cached'); } };
    STUBS.forEach(n => { if (!(n in ctx)) ctx[n] = stub(); });
    Object.assign(ctx, extra);
    vm.createContext(ctx);
    vm.runInContext('(() => { const RD = Date; class FD extends RD { constructor(...a) { if (a.length) super(...a); else super(globalThis.__now); } static now() { return globalThis.__now; } } globalThis.Date = FD; })();', ctx);
    try {
      vm.runInContext(SRC, ctx, { filename: 'app.js' });
      ctx.run = code => vm.runInContext(code, ctx);
      return ctx;
    } catch (e) {
      const m = /^(\w+) is not defined/.exec(e.message);
      if (m && !STUBS.includes(m[1])) { STUBS.push(m[1]); continue; }
      throw e;
    }
  }
  throw new Error('sandbox: too many missing globals');
}

const SHEETS = { SP: { '2026-12-20': [95, 3, 2], '2026-12-28': [270, 8, 7], '2026-12-29': [250, 7, 6], '2026-12-30': [240, 6, 5] },
  CPC: { '2026-12-28': [130, 4, 4], '2026-12-29': [120, 3, 3], '2026-12-30': [135, 4, 3], '2026-12-31': [80, 2, 2], '2027-01-01': [40, 1, 1] } };
const BIZ = { at: '2027-01-01 14:15', d: { SP: { '2026-12-28': [271.5, 8, 8, 900, 1200] }, CPC: { '2026-12-28': [131, 4, 4, 800, 1000], '2026-12-29': [121, 3, 3, 800, 1000], '2026-12-30': [136, 4, 4, 800, 1000] } } };
const LIVE = (o = {}) => Object.assign({ ok: true, day: '2027-01-01', asOf: '2027-01-02T01:55:00Z',
  daily: { SP: { amazon: { '2026-11-20': [1, 1, 1], '2026-12-20': [999, 99, 99], '2026-12-28': [268, 8, 7], '2026-12-29': [251, 7, 6], '2026-12-30': [258, 7, 6], '2026-12-31': [227.4, 6, 5] } },
    CPC: { amazon: { '2026-12-30': [136, 4, 3], '2026-12-31': [84, 3, 2] } } },
  hours: { SP: { amazon: { now: [[0, 1, 1, 20.5], [1, 2, 3, 60]] } }, CPC: { amazon: { now: [] } } }, ads: {}, runs: { 'amazon_sales:SP': { ok: true }, 'amazon_sales:CPC': { ok: true } } }, o);
const put = (C, live) => C.run(`SD = ${JSON.stringify({ at: '2027-01-02 10:07', d: SHEETS })}; T_MATCH.biz = ${JSON.stringify(BIZ)}; ADS_LIVE.pd = ${JSON.stringify(live)}; ADS_LIVE.at = Date.now(); ADS_LIVE.st = 'ready';`);

(async () => {
  console.log('== 1. which source each day comes from ==');
  {
    const C = app();
    put(C, LIVE());
    const d = plain(C.run("sdDays('SP')"));
    eq('28 Dec is in the Business Report: its own figures, not the live ones', d['2026-12-28'], [271.5, 8, 8]);
    eq('30 Dec is not yet: Amazon\'s live figure (258), not the sheet\'s short one (240)', d['2026-12-30'], [258, 7, 6]);
    eq('31 Dec, which the sheet does not have at all: Amazon\'s live figure', d['2026-12-31'], [227.4, 6, 5]);
    eq('today so far: its hours added up', d['2027-01-01'], [80.5, 4, 3]);
    eq('a day the live figures may not speak for (older than 10 days): the sheet stays', d['2026-12-20'], [95, 3, 2]);
    ok('…and no day older than that is brought in', !d['2026-11-20']);
    eq('CPC today: no live hour yet, the sheet\'s figure stays', plain(C.run("sdDays('CPC')"))['2027-01-01'], [40, 1, 1]);
    C.run("SD_CH = 'SP'");
    eq('the last 7 days hold 31 Dec: 271.5 + 251 + 258 + 227.4', plain(C.run("sdSum('2026-12-25', '2026-12-31')")), [1007.9, 28, 25]);
    eq('a store older than midnight Pacific says nothing about today', (() => { put(C, LIVE({ day: '2026-12-31' })); return plain(C.run("sdDays('SP')"))['2027-01-01']; })(), undefined);
    C.run('ADS_LIVE.pd = null;');
    eq('no live figures at all: as before, the sheet\'s', plain(C.run("sdDays('SP')"))['2026-12-30'], [240, 6, 5]);
    eq('…and the Business Report\'s', plain(C.run("sdDays('SP')"))['2026-12-28'], [271.5, 8, 8]);
  }

  console.log('== 2. Amazon\'s last read failed for one brand ==');
  {
    const C = app();
    put(C, LIVE({ runs: { 'amazon_sales:SP': { ok: false, error: 'login' }, 'amazon_sales:CPC': { ok: true } },
      daily: { SP: { amazon: { '2026-12-29': [90, 2, 2], '2026-12-31': [60, 2, 2] } }, CPC: { amazon: { '2026-12-31': [70, 1, 1] } } } }));
    const d = plain(C.run("sdDays('SP')"));
    eq('a live day with fewer units than the sheet may be a part of a day: the sheet stays', d['2026-12-29'], [250, 7, 6]);
    eq('a day only the live figures have is still shown', d['2026-12-31'], [60, 2, 2]);
    eq('the other brand\'s read went well: its live day wins', plain(C.run("sdDays('CPC')"))['2026-12-31'], [70, 1, 1]);
  }

  console.log('== 3. the Overview and Numbers Check hold the same days ==');
  {
    const C = app();
    put(C, LIVE());
    C.run(`TREND.d = { SP: {}, CPC: {} }; ['SP', 'CPC'].forEach(b => Object.entries(SD.d[b]).forEach(([day, v]) => { const c = tCell(b, day); c[T_I.sales] = v[0]; c[T_I.units] = v[1]; c[T_I.orders] = v[2]; })); tMatchApply();`);
    const days = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'];
    ['SP', 'CPC'].forEach(b => eq(`${b}: every day of the Overview = the Sales Dashboard's`, plain(C.run(`${JSON.stringify(days)}.map(d => { const c = tCell('${b}', d); return [c[T_I.sales], c[T_I.units], c[T_I.orders]]; })`)), plain(C.run(`${JSON.stringify(days)}.map(d => sdDays('${b}')[d])`))));
    C.run(`NC.ov.daily = SD.d; NC.ov.ads = {};`);
    eq('Numbers Check rebuilds the same finished days (today is left out)', plain(C.run("(() => { const o = ncOvDays('SP'); return ['2026-12-28', '2026-12-30', '2026-12-31'].map(d => o[d].sales); })()")), [271.5, 258, 227.4]);
    eq('the last day with sales for both brands is today, not the sheet\'s 30 Dec', C.run('tSalesEnd()'), '2027-01-01');
  }

  console.log('== 4. the "Data as of" bar ==');
  {
    const C = app();
    put(C, LIVE());
    C.run(`TREND.d = { SP: { '2026-12-31': [] }, CPC: { '2026-12-31': [] } }; tMatchApply();
      adsAsOfTake({ data: { d: SD.d } }, { data: { d: { SP: { '2026-12-31': [1, 1, 1] }, CPC: { '2026-12-31': [1, 1, 1] } } } });`);
    const txt = id => String(C.run(`adsAsOfHtml(['SP'], 'SP', '${id}')`)).replace(/<[^>]+>/g, '');
    ok('the Overview: Ridhi\'s sales reach 1 Jan', /Ridhi sales to 1 Jan · ads to 31 Dec/.test(txt('tAsOf')), txt('tAsOf'));
    ok('a page that reads the sheets still says how far THEY reach (30 Dec)', /Ridhi sales to 30 Dec/.test(txt('pxAsOf')), txt('pxAsOf'));
  }

  console.log('== 5. a page never stands still for the live figures ==');
  {
    const waits = [];
    const C = app({ onNewBackend: () => true, LiveData: { recent: () => new Promise(() => {}) }, setTimeout: (f, ms) => { waits.push(ms); setImmediate(f); return 1; }, clearTimeout() {},
      baCall: async p => ({ data: p.cache === 'matchBiz' ? BIZ : { d: {} } }) });
    const bad = await C.run('tMatchLoad()');
    ok('no answer: given up after 6 seconds, and the Business Report is there', waits.includes(6000) && C.run('!!T_MATCH.biz') && bad.length === 0, { waits, bad });
    const D = app({ onNewBackend: () => true, LiveData: { recent: async () => { throw new Error('not allowed'); } }, baCall: async p => ({ data: p.cache === 'matchBiz' ? BIZ : { d: {} } }) });
    ok('an error: the same, and nothing is reported as unread', (await D.run('tMatchLoad()')).length === 0 && D.run("tLiveAt()") === 0);
    let asked = 0;
    const E = app({ onNewBackend: r => r !== 'live:page', LiveData: { recent: async () => { asked++; return LIVE(); } }, baCall: async p => ({ data: p.cache === 'matchBiz' ? BIZ : { d: {} } }) });
    await E.run('tMatchLoad()');
    const F = app({ onNewBackend: r => r === 'live:page', LiveData: { recent: async () => { asked += 10; return LIVE(); } }, baCall: async p => ({ data: p.cache === 'matchBiz' ? BIZ : { d: {} } }) });
    await F.run('tMatchLoad()');
    ok('they are asked for through Sellora\'s own backend, and not at all where that is not in use', asked === 10 && E.run('tLiveAt()') === 0 && F.run('tLiveAt()') > 0, asked);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
