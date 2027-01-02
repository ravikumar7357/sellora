/* EVERY FINISHED DAY IS HERE, AND IS AMAZON'S (2 Jan 2027). node tests/sellora-day-check-test.js
 * Numbers Check (sales/sales-check.js, ncDayRun) looks at the last 35 finished US days of each brand: Amazon's sales, Amazon's ads, the order
 * sheets against Amazon, and how late Seller Central's report is. Its chip on the Dashboard and the Sales Dashboard names what is missing.
 *   1. all well     2. a sheet that lacks a day, and is short on another     3. not loaded is never "missing"     4. a day Amazon's figures lack
 *   5. Amazon does not answer     6. the nightly run did not come, the report is late     7. the sheets are kept as they came
 *   8. a read that failed is not "not loaded yet": the reason, and "Try again" (2 Jan 2027)
 * The figures are made up; the dates are those of 2 Jan 2027, when Ridhi's sheet had no 31 Dec and a short 30 Dec. */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), { got, want });
const read = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', f), 'utf8');
// core/page-kit.js's own "Try again" and the words for what could not be read (the whole file would change how other pages here draw)
const KIT = (s => "const pkEsc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;');\n" + s.slice(s.indexOf('const PK_RETRY = new Map()'), s.indexOf('// The brands whose Listing Health could not be read')))(read('core/page-kit.js'));
const SRC = [KIT].concat(['core/save-errors.js', 'ads/ads-numbers.js', 'sales/sales-dashboard.js', 'ads/account-trends.js', 'sales/sales-check.js'].map(read)).join('\n;\n');
const NOW = '2027-01-02T07:00:00Z';         // 23:00 Pacific on 1 Jan, 12:30 in India
const plain = o => JSON.parse(JSON.stringify(o));

// Names of other files this test has no use for become inert stubs, as in sales-metrics-test.js.
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub() });
const STUBS = [];
function app(extra) {
  for (let tries = 0; tries < 200; tries++) {
    const els = {}, mk = id => ({ id, value: '', innerHTML: '', textContent: '', className: '', style: {}, dataset: {}, classList: { on: {}, add() {}, remove() {}, toggle(c, x) { this.on[c] = !!x; }, contains(c) { return !!this.on[c]; } }, addEventListener() {} });
    const ctx = { __now: Date.parse(NOW), console: { log() {}, warn() {}, error() {}, table() {} }, Intl, Math, JSON, Promise, Set, Map, Number, String, Object, Array, isFinite, isNaN, parseFloat, parseInt, Error, RegExp, Symbol,
      $: id => els[id] || (els[id] = mk(id)), setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      document: { addEventListener() {}, querySelectorAll: () => [], querySelector: () => null }, window: { addEventListener() {} },
      ME: { email: 'x@example.com', admin: true, tabs: [], brands: [] }, W_MON: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      ST: { loaded: false }, adBrands: () => ['SP', 'CPC'], tBrands: () => ['SP', 'CPC'], TAB_OK: () => true, baCall: async () => { throw new Error('nothing cached'); } };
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

// 60 days of made-up figures for both brands, $100 and more a day; each case then takes something away.
const shift = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const span = (to, n) => Array.from({ length: n }, (_, i) => shift(to, i - n + 1));
const fill = (days, f) => Object.fromEntries(days.map((d, i) => [d, f(i, d)]));
const BRANDS = ['SP', 'CPC'];
const both = f => Object.fromEntries(BRANDS.map(b => [b, f(b)]));
const usd = d => 100 + Number(d.slice(8, 10));
function data() {
  return {
    sheet: { at: '2027-01-02 07:28', d: both(() => fill(span('2027-01-01', 60), (i, d) => (d === '2027-01-01' ? [40, 1, 1] : [usd(d) * 0.995, 3, 3]))) },
    biz: { at: '2027-01-01 14:12', d: both(() => fill(span('2026-12-30', 60), (i, d) => [usd(d), 3, 3, 500, 700])) },
    ads: { at: '2027-01-01 14:12', d: both(() => fill(span('2026-12-31', 60), () => ({ sp: [1000, 20, 12, 40, 2], sb: [0, 0, 0, 0, 0], sd: [0, 0, 0, 0, 0] }))) },
    live: { ok: true, day: '2027-01-01', daily: both(() => ({ amazon: fill(span('2026-12-31', 10), (i, d) => [usd(d), 3, 3]) })),
      hours: both(() => ({ amazon: { now: [[20, 1, 1, 20], [22, 1, 1, 30]] } })), ads: both(() => ({ sp: fill(span('2027-01-01', 4), () => [900, 18, 11, 1, 38]) })),
      runs: { 'amazon_sales:SP': { ok: true, at: '2027-01-02T06:58:00Z' }, 'amazon_sales:CPC': { ok: true, at: '2027-01-02T06:58:00Z' } } },
  };
}
function days(change) {
  const C = app(), D = data();
  if (change) change(D);
  C.run(`SD = ${JSON.stringify({ at: '2027-01-02 07:28', d: {} })}; sdSheetKeep(${JSON.stringify(D.sheet)}); T_MATCH.biz = ${JSON.stringify(D.biz)}; T_MATCH.ads = ${JSON.stringify(D.ads)};`
    + `ADS_LIVE.pd = ${JSON.stringify(D.live)}; ADS_LIVE.at = ${D.live ? 'Date.now()' : 0};`);
  C.run('NC.res = []; NC.at = Date.now(); NC.days = ncDayRun(); ncChipPaint();');
  const rows = plain(C.run('NC.days'));
  return { C, rows, at: (brand, id) => rows.find(r => r.brand === brand && r.id === id) || {}, bad: rows.filter(r => r.status === 'warn').map(r => r.brand + ' ' + r.id), chip: C.$('ncChipDash') };
}

(async () => {
  console.log('== 1. all well ==');
  {
    const x = days();
    eq('four rows a brand, every one fine', x.rows.map(r => r.brand + ' ' + r.id + ' ' + r.status), BRANDS.map(b => (b === 'SP' ? 'Ridhi' : 'CPC')).flatMap(b => ['sales', 'ads', 'sheet', 'report'].map(k => `${b} ${k} ok`)));
    eq('the sales: 35 finished days, to 31 Dec (1 Jan is still running)', x.at('Ridhi', 'sales').result, 'all 35 days, to 31 Dec');
    ok('the sheet: how far the product rows are from Amazon, per window', /last day −0\.5%, 7 days −0\.5%, 14 days −0\.5%, 30 days −0\.5%\./.test(x.at('CPC', 'sheet').say), x.at('CPC', 'sheet').say);
    x.C.run("NC.res = [{ id: 'a', status: 'ok' }]; ncChipPaint();");
    ok('the chip stays green', /^🔒 Numbers checked ✓/.test(x.chip.textContent) && !x.chip.classList.contains('is-warn'), x.chip.textContent);
  }

  console.log('== 2. Ridhi\'s sheet has no 31 Dec, and 30 Dec is short ==');
  {
    const x = days(D => { delete D.sheet.d.SP['2026-12-31']; delete D.sheet.d.SP['2027-01-01']; D.sheet.d.SP['2026-12-30'] = [123, 3, 3]; });
    eq('only Ridhi\'s sheet is named', x.bad, ['Ridhi sheet']);
    eq('…with the day, and how short the other is (123 of 130)', x.at('Ridhi', 'sheet').result, 'no 31 Dec; 30 Dec −5.4%');
    ok('…and what it does to the last day and the last 7', /last day −100\.0%, 7 days −15\.\d%/.test(x.at('Ridhi', 'sheet').say), x.at('Ridhi', 'sheet').say);
    eq('Ridhi\'s sales are still Amazon\'s own for every day', x.at('Ridhi', 'sales').status, 'ok');
    eq('the chip says it in words, amber', [x.chip.textContent, x.chip.classList.contains('is-warn'), x.chip.hidden], ['⚠ Ridhi: order sheet: no 31 Dec; 30 Dec −5.4%', true, false]);
    x.C.run("NC.res = [{ id: 'a', status: 'warn' }, { id: 'b', status: 'warn' }]; ncChipPaint();");
    eq('…and counts what else differs', x.chip.textContent, '⚠ Ridhi: order sheet: no 31 Dec; 30 Dec −5.4% +2');
    const html = x.C.run('ncDaysHtml()');
    ok('the page lists the days in one table: 8 rows, 1 amber', (html.match(/<tr class="is-/g) || []).length === 8 && (html.match(/<tr class="is-warn"/g) || []).length === 1 && !/NaN|undefined|Infinity/.test(html), html.slice(0, 300));
  }

  console.log('== 3. not loaded is never "missing" ==');
  {
    const none = days(D => { D.sheet = null; D.biz = null; D.ads = null; D.live = null; });
    eq('nothing loaded: every row waits', [...new Set(none.rows.map(r => r.status))], ['wait']);
    eq('…and no chip', none.chip.hidden, true);
    const noLive = days(D => { D.live = null; });
    eq('the live figures did not come: the days the report does not hold yet are not called missing', noLive.bad, []);
    eq('…the sales are said as far as they go', noLive.at('Ridhi', 'sales').result, 'all 34 days, to 30 Dec');
  }

  console.log('== 4. a day Amazon\'s figures lack ==');
  {
    const x = days(D => { delete D.live.daily.SP.amazon['2026-12-31']; });
    eq('31 Dec is in neither source: named', [x.at('Ridhi', 'sales').status, x.at('Ridhi', 'sales').result, x.chip.textContent], ['warn', 'no 31 Dec', '⚠ Ridhi: no sales for 31 Dec']);
    const h = days(D => { ['2026-12-10', '2026-12-11', '2026-12-14'].forEach(d => delete D.biz.d.CPC[d]); });
    eq('a hole in the report\'s older days: named, in runs', h.at('CPC', 'sales').result, 'no 10 Dec to 11 Dec, 14 Dec');
    eq('…by the report\'s own row too', h.at('CPC', 'report').result, 'no 10 Dec to 11 Dec, 14 Dec');
    const a = days(D => { delete D.ads.d.SP['2026-12-31']; });
    eq('the ad report lacks a day the live read has: fine', a.bad, []);
    const a2 = days(D => { delete D.ads.d.SP['2026-12-31']; delete D.live.ads.SP.sp['2026-12-31']; });
    eq('neither has it: named', [a2.bad, a2.at('Ridhi', 'ads').result], [['Ridhi ads'], 'no 31 Dec']);
  }

  console.log('== 5. Amazon does not answer ==');
  {
    const x = days(D => { D.live.runs['amazon_sales:SP'] = { ok: false, at: '2027-01-02T06:58:00Z', error: 'secret words of the answer' }; D.live.hours.SP.amazon.now = [[15, 1, 1, 20]]; });
    eq('its reads fail and no sale has come in for hours: said', [x.bad, x.at('Ridhi', 'sales').result], [['Ridhi sales'], 'Amazon does not answer']);
    ok('…without the error\'s own words', !/secret/.test(JSON.stringify(x.rows)));
    const once = days(D => { D.live.runs['amazon_sales:SP'] = { ok: false, at: '2027-01-02T06:58:00Z' }; });
    eq('one failed read with the last hour in: nothing is said', once.bad, []);
    const stop = days(D => { ['SP', 'CPC'].forEach(b => { D.live.runs['amazon_sales:' + b].at = '2027-01-02T02:00:00Z'; }); });
    ok('nothing read for 5 hours, though the last read was fine: said for both', JSON.stringify(stop.bad) === '["Ridhi sales","CPC sales"]' && /^not read since \d\d:\d\d$/.test(stop.at('CPC', 'sales').result), stop.rows);
    const open = days(D => { D.live.day = '2026-12-31'; delete D.live.daily.SP.amazon['2026-12-31']; delete D.live.daily.CPC.amazon['2026-12-31']; });
    eq('a page left open over midnight Pacific: the day that ended since is not called missing', open.bad, []);
  }

  console.log('== 6. the nightly run did not come; the report is late ==');
  {
    const x = days(D => { D.sheet.at = '2026-12-31 07:28'; });      // = 30 Dec in the US
    eq('last run two nights ago: said for both brands', [x.bad, x.at('CPC', 'sheet').result], [['Ridhi sheet', 'CPC sheet'], 'last run 2026-12-31']);
    const part = days(D => { D.sheet.at = '2027-01-01 07:28'; });     // = 31 Dec in the US, before that day was over
    eq('last night\'s run was before 31 Dec ended: 31 Dec is not judged', part.bad, []);
    ok('…and the row says so', /\(31 Dec was not over at last night's run: the next one completes it\)/.test(part.at('Ridhi', 'sheet').say), part.at('Ridhi', 'sheet').say);
    const late = n => days(D => { span('2026-12-30', n).forEach(d => delete D.biz.d.SP[d]); });
    eq('the report to 28 Dec: still within what is normal', late(2).bad, []);
    eq('the report to 27 Dec: said, and nothing else (the live days stand in)', [late(3).bad, late(3).at('Ridhi', 'report').result], [['Ridhi report'], 'stops at 27 Dec']);
  }

  console.log('== 8. a read that failed is not "not loaded yet" ==');
  {
    const net = { down: true }, asked = [];
    const C = app({ db: {}, doc: (d, c, id) => c + '/' + id, AGE: { SP: null, CPC: null }, AGE_LOADED: false, loadAgeCache: async () => {}, WEEKLY: { weeks: [], rows: {} },
      loadSaved: 0, dashLoadAds: async () => { asked.push('ppc'); if (net.down) throw new Error('Failed to fetch'); },
      getDoc: async ref => { asked.push(ref); if (net.down) throw Object.assign(new Error('x'), { code: 'unavailable' }); return { exists: () => false, data: () => null }; },
      baCall: async p => { asked.push(p.cache || Object.keys(p)[0]); if (net.down) throw new Error('Failed to fetch'); throw new Error('nothing cached yet'); } });
    const WHY = 'Sellora could not reach the database — check your internet connection and try again';
    await C.run('salesCheck({ quiet: true })');
    const row = (id, v) => C.run('NC.res').find(r => r.id === id && r.view === v);
    eq('each row says what could not be read, and why', [row('sales-mtd', 'Ridhi').why, row('ads-week', 'CPC').why, row('age-units', 'Both').why],
      [`The sales history could not be read: ${WHY}.`, `The weekly product figures could not be read: ${WHY}.`, `Inventory Age could not be read: ${WHY}.`]);
    ok('…after the words that name what is missing, where there are some', row('ovw-sp', 'Ridhi').why.startsWith('Ridhi: Overview ad figures not loaded · Ridhi: weekly ad figures per product not loaded — not $0. ') && row('ovw-sp', 'Ridhi').why.endsWith(`could not be read: ${WHY}.`), row('ovw-sp', 'Ridhi').why);
    eq('…and so do the days', C.run('NC.days').filter(r => r.brand === 'Ridhi').map(r => r.result), ['could not be read', 'could not be read', 'could not be read', 'could not be read']);
    C.run('ncRender()');
    const html = C.run("$('ncPane').innerHTML"), text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    ok('one line above the checks names them all once, with "Try again"', /The sales history, Amazon's day totals, the weekly product figures, [^.]* and Inventory Age could not be read: [^.]*\. Try again/.test(text) && /data-pkretry="ncheck"/.test(html), text.slice(0, 700));
    ok('…no row that failed is called "not loaded"', !/is-skip">not loaded/.test(html) && /is-skip">could not be read/.test(html));
    net.down = false; asked.length = 0;
    await C.run('salesCheck({ quiet: true })');
    ok('tried again with the line back: everything that failed is asked again', ['ppc', 'matchBiz', 'matchAds', 'daily', 'age/SP'].every(x => asked.includes(x)), asked);
    C.run('ncRender()');
    ok('…a cache that is not written yet is no failure: "not loaded", no line', !/data-pkretry/.test(C.run("$('ncPane').innerHTML")) && /is-skip">not loaded/.test(C.run("$('ncPane').innerHTML")) && row('sales-mtd', 'Ridhi').why === 'Sales not loaded yet.', [row('sales-mtd', 'Ridhi').why, C.run('NC.bad')]);
  }

  console.log('== 7. the sheets are kept as they came ==');
  {
    const C = app({ baCall: async p => {
      if (p.cache === 'daily') return { data: { at: '2027-01-02 07:28', d: { SP: { '2026-12-30': [240, 6, 5], '2026-06-01': [1, 1, 1] } } } };
      if (p.daily === 'recent') return { data: { at: 'x', d: { SP: { '2026-12-30': [258, 7, 6], '2026-12-31': [227, 6, 5] } } } };
      throw new Error('nothing cached');
    } });
    await C.run('ncLoad()');
    eq('Numbers Check reads them itself when no page has', plain(C.run('SD_SHEET')), { at: '2027-01-02 07:28', d: { SP: { '2026-12-30': [240, 6, 5] } } });
    C.run("SD.d.SP['2026-12-30'] = [258, 7, 6]; SD.d.SP['2026-12-31'] = [227, 6, 5]; SD.d.SP['2026-12-30'][0] = 259;");
    eq('…and a later top-up of the page\'s days does not touch them', plain(C.run('SD_SHEET.d.SP')), { '2026-12-30': [240, 6, 5] });
    eq('days in words', C.run("ncDayTxt(['2026-12-31', '2027-01-01', '2026-12-28', '2026-12-25', '2026-12-20', '2026-12-21'])"), '20 Dec to 21 Dec, 25 Dec, 28 Dec and 2 more');
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
