/* OUR OWN TEST (never touched by the sync): what the Sales Dashboard says when something could not be read (sales/sales-dashboard.js SD_BAD, sdUnread, sdAgain).
 *   1. the history: the line is down, no right, no nightly run yet, an old copy in this browser     2. the newest days: the reason, and last night's figures
 *   3. one brand's order book cannot be opened, or ends days ago: the page names the brand, and only where its figures are on view
 *   4. Amazon's own newest days are here: an order sheet that fails takes nothing away, so nothing is said above the cards     5. "Try again"
 *   node tests/sellora-sales-reads-test.js */
'use strict';
const { app, text, counter } = require('./sellora-sales-sandbox.js');
const { ok, eq, threw, done } = counter();
const NOW = '2026-12-16T18:00:00Z';                      // 10:00 Pacific on Wed 16 Dec
const DAILY = { ok: true, data: { at: '2026-12-16 05:47', d: { SP: { '2026-12-14': [900, 9, 9], '2026-12-15': [500, 5, 5] }, CPC: { '2026-12-14': [300, 3, 3], '2026-12-15': [200, 2, 2] } } } };
const TOP = { ok: true, at: '2026-12-16 23:30', d: { SP: { '2026-12-15': [510, 5, 5], '2026-12-16': [50, 1, 1] }, CPC: { '2026-12-15': [210, 2, 2], '2026-12-16': [20, 1, 1] } } };
const LIVE = { ok: true, day: '2026-12-16', daily: { SP: { amazon: { '2026-12-15': [512, 5, 5] } }, CPC: { amazon: { '2026-12-15': [212, 2, 2] } } },
  hours: { SP: { amazon: { now: [[9, 1, 1, 55]] } }, CPC: { amazon: { now: [[9, 1, 1, 25]] } } }, runs: { 'amazon_sales:SP': { ok: true }, 'amazon_sales:CPC': { ok: true } } };
const OFF = () => { throw new TypeError('Failed to fetch'); };
const clone = v => JSON.parse(JSON.stringify(v));
/** The page: daily / top = what the backend answers ({…}, or a function that throws); live: Amazon's own newest days are here; kept: this browser's copy. */
function page(o) {
  const calls = [], store = o.kept ? { 'sd.daily.v1': JSON.stringify(o.kept) } : {};
  const say = x => { const v = typeof x === 'function' ? x() : x; return clone(v); };
  const C = app({ now: NOW, files: ['ads/ads-numbers.js', 'sales/sales-dashboard.js', 'ads/account-trends.js'], store,
    ctx: { baCall: async p => { calls.push(p); if (p.cache === 'daily') return say(C.net.daily); if (p.daily === 'recent') return say(C.net.top); throw new Error('nothing cached'); } } });
  C.net = { daily: o.daily || DAILY, top: o.top || TOP };
  C.calls = calls;
  C.run("SD_CH = '" + (o.ch || 'SP') + "'");
  if (o.live) C.run(`ADS_LIVE.pd = ${JSON.stringify(LIVE)}; ADS_LIVE.at = Date.now(); ADS_LIVE.st = 'ready';`);
  C.open = async () => { await C.run('ensureSales()'); await C.run('SD_BUSY'); return C; };
  return C;
}
const line = C => text(C, 'sdMsg'), red = C => C.$('sdMsg').className === 'err', again = C => /data-pkretry="sd"/.test(C.$('sdMsg').innerHTML);

(async () => {
  console.log('== all is well ==');
  {
    const C = await page({}).open();
    ok('no line above the cards; the foot says when it was refreshed', line(C) === '' && !red(C) && /today refreshed 2026-12-16 23:30(?! \()/.test(text(C, 'sdSynced')), [line(C), text(C, 'sdSynced')]);
    eq('…today is the live figure', text(C, 'sdToday'), '$50');
  }
  console.log('== 1. the history ==');
  {
    let C = await page({ daily: OFF, top: OFF }).open();
    ok('the line is down, nothing on screen: the reason once, no "nightly run", "Try again"', /^The sales history could not be read: Sellora could not reach the database — check your internet connection and try again\. Try again$/.test(line(C)) && red(C) && again(C), line(C));
    C = await page({ daily: OFF }).open();
    ok('only the history fails: the newest days are read, and the words stay', /^The sales history could not be read: .* Older days can be missing here\. Try again$/.test(line(C)) && text(C, 'sdToday') === '$50', line(C));
    C = await page({ daily: () => { throw new Error('nothing cached yet for daily'); } }).open();
    ok('the nightly run has made none yet: that is said, and it is the only time it is', /^There are no sales figures yet: the nightly run makes them overnight\./.test(line(C)), line(C));
    C = await page({ daily: () => { throw new Error('The backend answered with a Google web page instead of data — this account is not allowed to run it.'); }, top: OFF }).open();
    ok('two reasons: both', /not allowed to run it\. The newest orders could not be read: Sellora could not reach/.test(line(C)) && !/last night/.test(line(C)), line(C));
    const kept = at => ({ at, d: clone(DAILY.data.d), live: '', liveMs: 0 });
    C = await page({ daily: OFF, kept: kept('2026-12-16 05:47') }).open();
    ok('last night\'s copy is in this browser: nothing is said about the history', line(C) === '', line(C));
    C = await page({ daily: OFF, kept: kept('2026-12-13 05:47') }).open();
    ok('a copy of three days ago: its day and the reason', /^The sales history here is from 13 Dec, and a newer one could not be read: Sellora could not reach/.test(line(C)) && red(C), line(C));
  }
  console.log('== 2. the newest days ==');
  {
    let C = await page({ top: OFF }).open();
    ok('Ridhi on view: the reason, and whose figures are last night\'s', /^The newest orders could not be read: Sellora could not reach .* Ridhi shows last night's figures\. Try again$/.test(line(C)) && red(C) && again(C), line(C));
    C = await page({ top: OFF, ch: 'ALL' }).open();
    ok('All on view: both', /Ridhi and CPC show last night's figures\./.test(line(C)), line(C));
    ok('…and the foot does not say "today refreshed"', !/today refreshed/.test(text(C, 'sdSynced')), text(C, 'sdSynced'));
  }
  console.log('== 3. one brand ==');
  const NO_SP = () => { const r = clone(TOP); delete r.d.SP; return r; };      // the backend leaves a book it cannot open out of its answer
  {
    const C = await page({ top: NO_SP }).open();
    ok('Ridhi\'s book cannot be opened, Ridhi on view: named', line(C) === "Ridhi's order sheet could not be read, so Ridhi shows last night's figures. Try again" && red(C), line(C));
    ok('…and in the foot beside "today refreshed"', /today refreshed 2026-12-16 23:30 \(Ridhi's order sheet could not be read\)/.test(text(C, 'sdSynced')), text(C, 'sdSynced'));
    C.run("SD_CH = 'CPC'; renderSales()");
    ok('CPC on view: its figures are whole, so nothing above the cards', line(C) === '' && !red(C), line(C));
    C.run("SD_CH = 'ALL'; renderSales()");
    ok('All on view: Ridhi is named', /^Ridhi's order sheet/.test(line(C)), line(C));
    const D = await page({ top: () => { const r = clone(TOP); r.d.SP = { '2026-12-12': [1, 1, 1], '2026-12-13': [2, 1, 1] }; return r; } }).open();
    ok('a sheet that ends three days ago: its last day', line(D) === "Ridhi's order sheet ends on 13 Dec, so its newest days can be missing here. Try again", line(D));
  }
  console.log('== 4. Amazon\'s own newest days are here ==');
  {
    let C = await page({ top: NO_SP, live: true }).open();
    ok('the order sheet fails, and nothing on screen waits for it: no line, the foot still names it', line(C) === '' && text(C, 'sdToday') === '$55' && /Ridhi's order sheet could not be read/.test(text(C, 'sdSynced')), [line(C), text(C, 'sdToday')]);
    C = await page({ top: OFF, live: true, ch: 'ALL' }).open();
    ok('…the same when both sheets fail', line(C) === '', line(C));
    C.run("ADS_LIVE.pd.day = '2026-12-15'; renderSales()");
    ok('…but not with Amazon\'s figures of a day that is over', /last night's figures/.test(line(C)), line(C));
  }
  console.log('== 5. Try again ==');
  {
    const C = await page({ daily: OFF, top: OFF }).open();
    C.net = { daily: DAILY, top: TOP };
    await C.run("pkTryAgain('sd', null)");
    ok('the line is back: pressed once, the history and today are here and the words are gone', line(C) === '' && !red(C) && text(C, 'sdToday') === '$50' && text(C, 'sd7') === '$1,410', [line(C), text(C, 'sdToday'), text(C, 'sd7')]);
    const n = C.calls.length;
    await C.open();
    ok('…and opening the page again within ten minutes reads nothing twice', C.calls.slice(n).every(p => p.cache !== 'daily' && p.daily !== 'recent'), C.calls.slice(n));
  }
})().catch(threw).then(done);
