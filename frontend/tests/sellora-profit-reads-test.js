/* OUR OWN TEST (never touched by the sync): Profit & Margin tells a failed read from "nothing there" (sales/profit-margin.js PF_UNREAD, pfUnread, pfAgain).
 *   1. an empty cost list: the four money boxes say nothing was typed, not $0     2. the cost list cannot be read: the reason and "Try again", no "— set —",
 *   no cost can be typed, and "Try again" reads it     3. the weekly sales or the product names cannot be read     4. with costs the boxes are as before
 *   node tests/sellora-profit-reads-test.js */
'use strict';
const { app, text, counter } = require('./sellora-sales-sandbox.js');
const { ok, threw, done } = counter();
const NOW = '2026-12-16T18:00:00Z';
const WEEK = { weeks: ['2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13'], at: '2026-12-16 05:47', chunks: 1 };
const ROWS = { K1: { brand: 'SP', weeks: { '2026-12-06': { u: 10, rev: 200, spend: 20 } } }, K2: { brand: 'SP', weeks: { '2026-12-06': { u: 5, rev: 100, spend: 0 } } }, C1: { brand: 'CPC', weeks: { '2026-12-13': { u: 1, rev: 30, spend: 3 } } } };
const OFF = Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' });
const REASON = 'Sellora could not reach the database — check your internet connection and try again';
/** The page on a made-up database: docs by path; bad: the paths that fail. */
function page(o) {
  const docs = Object.assign({ 'audit/weekly': WEEK, 'weeklyrows/0': { r: ROWS } }, o.docs), bad = new Set(o.bad || []), writes = [];
  const snap = k => ({ id: k.split('/').pop(), exists: () => k in docs, data: () => JSON.parse(JSON.stringify(docs[k])) });
  const C = app({ now: NOW, files: ['ads/ppc-organic.js', 'sales/profit-margin.js'], vals: { pfWeeks: '4', pfBrand: 'ALL', pfView: 'asin', pfHave: '', pfFilter: '', wWeeks: '13', wBrand: 'ALL', wView: 'asin', wFilter: '', wMetric: 'sales' },
    ctx: { db: {}, doc: (d, a, b) => a + '/' + b, collection: (d, a) => a, getDoc: async k => { if (bad.has(k)) throw OFF; return snap(k); }, getDocs: async () => { throw OFF; }, setDoc: async (k, v) => { writes.push([k, v]); },
      prompt: () => '5', sdToday: () => '2026-12-16', sdShift: (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), serverTimestamp: () => 0, loadParentNames: async () => {}, HEALTH: { SP: { rows: [] }, CPC: { rows: [] } }, H_LOADED: false, H_AGAIN: false, H_UNREAD: {}, PNAME: {}, PNAME_LOADED: true, BSR_UNREAD: {}, BSR_WEEKS: {}, BSR_LOADED: true,
      wParentOf: () => 'P', wTitle: a => 'Product ' + a, adsKit: f => f(), hLost: () => true } });
  C.loadHealthCache = async () => { C.H_LOADED = true; if (bad.has('health/SP')) C.H_UNREAD.SP = OFF; else delete C.H_UNREAD.SP; };
  Object.assign(C, { bad, writes, docs, open: async () => { await C.run('ensureProfit()'); return C; } });
  return C;
}
const boxes = C => text(C, 'pfKpis');
const click = C => C.$('pfTable').on.click.forEach(f => f({ target: { closest: () => ({ dataset: { pf: 'K1' } }) } }));

(async () => {
  console.log('== 1. nobody has typed a cost yet ==');
  {
    const C = await page({}).open();
    ok('the four money boxes show no amount', /— Sales \(costed rows\) — COGS — Ad spend — Profit — Margin — ROI on goods/.test(boxes(C)) && !/\$0/.test(boxes(C)), boxes(C));
    ok('…and the words: no unit costs typed yet, and how', /No unit costs typed yet, so there is no profit to show\. Click a Unit cost in the table to type one, or press Import costs for many\./.test(boxes(C)), boxes(C));
    ok('the rows say "— set —" and "no unit cost"', /— set —/.test(text(C, 'pfTable')) && /no unit cost — nothing here is guessed/.test(text(C, 'pfTable')));
    ok('no red line: the count as before', /^3 row\(s\) · 0 ASIN\(s\) have a unit cost · fees are the 15% \/ 11% model/.test(text(C, 'pfMsg')) && !/Try again/.test(text(C, 'pfMsg')), text(C, 'pfMsg'));
  }
  console.log('== 2. the cost list cannot be read ==');
  {
    const C = await page({ bad: ['audit/costs'], docs: { 'audit/costs': { c: { K1: { c: 5 } } } } }).open();
    ok('the line says what and why, with "Try again"', text(C, 'pfMsg').startsWith(`The unit costs could not be read: ${REASON}. Try again 3 row(s)`) && /data-pkretry="profit"/.test(C.$('pfMsg').innerHTML), text(C, 'pfMsg'));
    ok('the boxes: the same reason, no $0, no "typed yet"', /The unit costs could not be read, so there is no profit to show\./.test(boxes(C)) && !/\$0|typed yet|0% Sales covered/.test(boxes(C)), boxes(C));
    ok('the rows do not say a cost was never typed', !/— set —|no unit cost/.test(text(C, 'pfTable')) && /its unit cost could not be read/.test(text(C, 'pfTable')));
    ok('…the sales and the ad spend are there', /\$200 \$20 10\.0%/.test(text(C, 'pfTable')), text(C, 'pfTable'));
    click(C);
    ok('a click on a cost asks for none, and saves nothing', C.writes.length === 0 && C.run('Object.keys(COST).length') === 0, C.writes);
    C.bad.clear();
    await C.run("pkTryAgain('profit', null)");
    ok('"Try again": the costs are here, the red line is gone, the profit is worked out', /^3 row\(s\) · 1 ASIN\(s\) have a unit cost/.test(text(C, 'pfMsg')) && /\$50 COGS/.test(boxes(C)) && /\$5\.00/.test(text(C, 'pfTable')), [text(C, 'pfMsg'), boxes(C)]);
  }
  console.log('== 3. the weekly sales, the names ==');
  {
    let C = await page({ bad: ['audit/weekly', 'audit/costs'] }).open();
    ok('both in one sentence', text(C, 'pfMsg').startsWith(`The unit costs and the weekly sales could not be read: ${REASON}. Try again`), text(C, 'pfMsg'));
    ok('…and the table does not send to Product Performance', /Nothing to cost until the weekly sales are read\./.test(text(C, 'pfTable')) && !/Open Product Performance/.test(text(C, 'pfTable')), text(C, 'pfTable'));
    C.bad.clear();
    await C.run("pkTryAgain('profit', null)");
    ok('…"Try again" brings the rows', /^3 row\(s\)/.test(text(C, 'pfMsg')) && /K1/.test(text(C, 'pfTable')), text(C, 'pfMsg'));
    C = await page({ bad: ['health/SP'] }).open();
    ok('the names of Listing Health: said too, the rows stay', text(C, 'pfMsg').startsWith(`The products of Listing Health could not be read: ${REASON}. Try again 3 row(s)`), text(C, 'pfMsg'));
    C = await page({ docs: { 'audit/weekly': undefined } });
    delete C.docs['audit/weekly'];
    await C.open();
    ok('no weekly store at all: as before, where to go', /No weekly sales data is cached yet\. Open Product Performance once/.test(text(C, 'pfTable')) && text(C, 'pfMsg') === '', text(C, 'pfTable'));
  }
  console.log('== 4. with costs, the boxes are as before ==');
  {
    const C = await page({ docs: { 'audit/costs': { c: { K1: { c: 5 } } } } }).open();
    ok('one costed row: its money, 67% of the sales covered (the running week is not counted), and the note about the rest', /\$200 Sales \(costed rows\) \$50 COGS \$20 Ad spend \$33 Profit 16\.5% Margin 66% ROI on goods 67% Sales covered 2 ASINs with no cost Every figure above covers ONLY the rows that have a unit cost — \$100 of sales is not in them\./.test(boxes(C)), boxes(C));
    C.$('pfBrand').value = 'CPC';
    C.run('renderProfit()');
    ok('CPC alone has none: its own words, no $0', /None of these rows has a unit cost yet/.test(boxes(C)) && !/\$0/.test(boxes(C)), boxes(C));
  }
})().catch(threw).then(done);
