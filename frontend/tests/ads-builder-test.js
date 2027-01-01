/* OUR OWN TEST (never touched by the sync): THE CAMPAIGN BUILDER (PR 20, 23 Dec 2026), without a browser, over the real files in the sandbox
 * of ads-today-test.js and a made-up account. The same page in a real browser: sellora-ads-builder-chrome-test.js.
 *   WORDS    builder-calc.js: a word is one term of one brand; the five boxes; every rule that keeps a word back, one at a time
 *   BUILD    the campaigns: 10 orders get their own; bids and budgets worked out here again; a total shared out; days of stock; the three checks
 *   FILE     launch-file.js: the rows of new campaigns, their names, first day and state; what is refused, and why
 *   LIST     the review list carries a launch as one item: file, preview, download again, undo, seen at Amazon, clashes, who may download;
 *            "Add as exact" and Inventory Guard's "Create auto campaign" as before
 *   PAGE     builder.js: the tabs, the words table, a build begun from a word, "Send to review" and "Download bulk file"
 * Nothing is sent anywhere: the store, the backend and the page are stand-ins.
 *   node tests/ads-builder-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { app, settle, strip } = require('./ads-today-test.js');
const { TODAY, add } = require('./sellora-ads-harness.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));

/* ---------- a made-up account: Ridhi's napkins (5 sizes) and tablecloths, Cotton Print Club's pillow covers ---------- */
const FROM = add(TODAY, -38), TO = add(TODAY, -9), AT = new Date(Date.now() - 3 * 3600e3).toISOString(), AUTO = 'TARGETING_EXPRESSION_PREDEFINED';
const NAP = 'B0NAPPARNT', TC = 'B0TCLPARNT', PC = 'B0PCVPARNT';
const agOf = { nauto: ['cNA', 'B0NAPKIN01'], nbroad: ['cNB', 'B0NAPKIN01'], nphrase: ['cNP', 'B0NAPKIN02'], nexact: ['cNX', 'B0NAPKIN01'], nold: ['cNO', 'B0NAPKIN01'], tauto: ['cTA', 'B0TCLOTH01'], pauto: ['cPA', 'B0PILLOW01'] };
// [term, ad group, clicks, spend, orders, sales, keyword, match type]
const R = (t, ag, c, sp, o, s, kw, mt) => ({ t, ag, cid: agOf[ag][0], c, sp, o, s, i: c * 20, kw: kw || 'close-match', mt: mt || AUTO });
const SP = [
  R('cloth napkins', 'nauto', 200, 120, 60, 2400), R('cloth napkins', 'nbroad', 100, 60, 34, 1200, 'napkins', 'BROAD'), R('cloth napkin', 'nbroad', 10, 6, 1, 30, 'napkins', 'BROAD'),
  R('cotton napkins', 'nphrase', 60, 24, 12, 400, 'napkins', 'PHRASE'), R('linen napkins', 'nauto', 40, 30, 4, 100),                              // ACoS 30%: the target allows less than +20%
  R('dinner napkins', 'nauto', 20, 9, 3, 90), R('dinner napkins', 'tauto', 5, 2, 1, 30),
  R('floral napkins', 'nauto', 8, 3, 4, 120),                                                                                                  // under 10 clicks
  R('paper napkins', 'nauto', 30, 20, 2, 50),                                                                                                  // under 3 orders
  R('red napkins', 'nauto', 30, 60, 3, 90),                                                                                                    // ACoS 66.7%
  R('ridhi napkins', 'nauto', 30, 6, 9, 300),                                                                                                  // our brand's name
  R('napkins', 'nexact', 300, 200, 40, 1500, 'napkins', 'EXACT'), R('napkins', 'nauto', 50, 30, 5, 180),                                          // its own exact keyword runs
  R('table napkins', 'nold', 40, 16, 6, 240, 'table napkins', 'EXACT'),                                                                         // its exact keyword's campaign is paused
  R('square tablecloth', 'tauto', 80, 40, 9, 380), R('square tablecloth', 'nauto', 20, 10, 3, 60),                                               // sells for napkins too: another product's word
  R('b0abcdefgh', 'nauto', 30, 6, 4, 100), R('nothing sold', 'nauto', 90, 30, 0, 0),
];
const SEASON = 'zz season napkins';
const CPC = [R('pillow covers', 'pauto', 100, 40, 11, 400), R('ridhi pillow covers', 'pauto', 30, 6, 5, 160)];
const caches = () => {
  const names = b => Object.fromEntries(Object.entries(agOf).flatMap(([g, [c]]) => [[g, g], [c, b + ' ' + c]]));
  const agRows = (l) => l.map(([ag, a, sku, o, s]) => ({ ag, cid: agOf[ag][0], a, sku, c: 100, o, sp: s / 4, s, i: 2000, st: 'E' }));
  const groups = l => { const g = {}; l.forEach(([ag, a]) => { (g[ag] = g[ag] || { a: [] }).a.push(a); }); return g; };
  const nap = [1, 2, 3, 4, 5].map(i => 'B0NAPKIN0' + i), SPAG = [...nap.map((a, i) => ['nauto', a, 'NAP-' + (i + 1), 60 - i * 10, 2000 - i * 300]), ['nbroad', nap[0], 'NAP-1', 20, 900], ['nphrase', nap[1], 'NAP-2', 12, 400], ['nexact', nap[0], 'NAP-1', 40, 1500], ['nold', nap[0], 'NAP-1', 6, 240], ['tauto', 'B0TCLOTH01', 'TC-1', 10, 410]];
  const CPAG = [['pauto', 'B0PILLOW01', 'PIL-1', 16, 560]];
  const cp = (n, st, tt) => [n, st || 'ENABLED', 20, 'LEGACY_FOR_SALES', 0, 0, 0, tt || 'MANUAL', '20260101'];
  const ent = {
    SP: { kw: [['k1', 'nbroad', 'cNB', 'napkins', 'BROAD', 0.6, 'ENABLED', 0], ['k2', 'nphrase', 'cNP', 'napkins', 'PHRASE', 0.5, 'ENABLED', 0], ['k3', 'nexact', 'cNX', 'napkins', 'EXACT', 0.9, 'ENABLED', 0], ['k4', 'nold', 'cNO', 'table napkins', 'EXACT', 0.9, 'ENABLED', 0],
      ['k5', 'nexact', 'cNX', 'cotton napkins', 'EXACT', 0.9, 'PAUSED', 0]], tg: [], neg: [],
    cp: { cNA: cp('Napkins auto', '', 'AUTO'), cNB: cp('Napkins broad'), cNP: cp('Napkins phrase'), cNX: cp('Napkins exact'), cNO: cp('Napkins old', 'PAUSED'), cTA: cp('Cloth auto', '', 'AUTO') },
    ag: { nauto: ['cNA', 'nauto', 0.5, 'ENABLED'], nbroad: ['cNB', 'nbroad', 0.5, 'ENABLED'], nphrase: ['cNP', 'nphrase', 0.5, 'ENABLED'], nexact: ['cNX', 'nexact', 0.5, 'ENABLED'], nold: ['cNO', 'nold', 0.5, 'ENABLED'], tauto: ['cTA', 'tauto', 0.5, 'ENABLED'] } },
    CPC: { kw: [['q1', 'pauto', 'cPA', 'throw pillow', 'BROAD', 0.6, 'ENABLED', 0]], tg: [], neg: [], cp: { cPA: cp('Pillow auto', '', 'AUTO') }, ag: { pauto: ['cPA', 'pauto', 0.5, 'ENABLED'] } } };
  const both = f => ({ SP: f(SP, 'SP'), CPC: f(CPC, 'CPC') }), tg = both((rows, b) => ({ rows: rows.map(r => ({ t: r.kw, mt: r.mt, ag: r.ag, cid: r.cid, c: r.c, sp: r.sp, o: r.o, s: r.s })).filter((r, i, l) => l.findIndex(x => x.t === r.t && x.ag === r.ag && x.mt === r.mt) === i), names: names(b), from: FROM, to: TO }));
  const st = both((rows, b) => ({ rows, names: names(b), from: FROM, to: TO, grams: [] }));
  return { srchTerm: { at: AT, d: st }, stSettled: { at: AT, d: st }, targeting: { at: AT, d: tg }, tgtSettled: { at: AT, d: tg }, adEntities: { at: AT, d: ent },
    adGroup: { at: AT, d: { SP: { rows: agRows(SPAG), groups: groups(SPAG), parent: Object.assign(Object.fromEntries(nap.map(a => [a, NAP])), { B0TCLOTH01: TC }), names: names('SP') }, CPC: { rows: agRows(CPAG), groups: groups(CPAG), parent: { B0PILLOW01: PC }, names: names('CPC') } } } };
};
// THE ONE RULE for a listing, from its own file
const LR = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'listing', 'listing-rules.js'), 'utf8');
const RULE = LR.slice(LR.indexOf('const LR_SUPPRESS_ACTS'), LR.indexOf("// The same, for one listing's Amazon facts"));
// (the other goals, the drafts and the Launched tab: ads-builder-goals-test.js)
const FILES = ['ads/launch-file.js', 'ads/results-calc.js', 'ads/builder-calc.js', 'ads/builder-goals.js', 'ads/launched-calc.js', 'ads/builder.js', 'ads/launched.js', 'ads/builder-links.js', 'ads/full-calc.js', 'ads/full.js'];
// stock: units by SKU; pace: units a day by ASIN; st: a listing's status by SKU (none: not read)
async function page(o) {
  o = o || {};
  const st = Object.assign({ 'NAP-1': 'BUYABLE,DISCOVERABLE', 'NAP-2': 'BUYABLE,DISCOVERABLE', 'NAP-3': 'BUYABLE,DISCOVERABLE', 'NAP-4': 'BUYABLE,DISCOVERABLE', 'NAP-5': 'BUYABLE,DISCOVERABLE', 'TC-1': 'BUYABLE,DISCOVERABLE', 'PIL-1': 'BUYABLE,DISCOVERABLE' }, o.st || {});
  const at = d => new Date(Date.now() - d * 864e5).toISOString();
  const C = app({ cache: o.cache || caches(), me: o.me, store: { 'stock/SP': { at: at(o.stockAge || 1), m: Object.assign({ 'NAP-1': 900, 'NAP-2': 700, 'NAP-3': 90, 'NAP-4': 500, 'NAP-5': 400, 'TC-1': 300 }, o.stock || {}) }, 'stock/CPC': { at: at(0), m: { 'PIL-1': 800 } } }, vals: { cbBrand: 'ALL' }, files: FILES, globals: Object.assign({ LR_FYP: { SP: null, CPC: null }, TAB_NOW: 'cbuild', lmGet: (sku, b) => (st[sku] ? { as: st[sku], iss: [], va: { size: [{ value: sku.slice(-1) + ' pack' }] } } : null), lmSettled: async () => {}, pxImages: async () => {} }, o.globals || {}) });
  C.run(RULE.replace(/^const /gm, 'var '));
  C.run(`var __pace = { B0NAPKIN01: 20, B0NAPKIN02: 10, B0NAPKIN03: 5, B0NAPKIN04: 4, B0NAPKIN05: 2, B0TCLOTH01: 3, B0PILLOW01: 8 }; ADSX.lines = a => ({ perDay: __pace[a] || 0, tgt: null, be: null });`);
  // its files as they are written, not made
  C.run(`var FILES_OUT = []; staBulkFiles = async (pairs, tag) => { FILES_OUT.push({ tag, brands: [...new Set(pairs.map(y => y.x.brand))], rows: pairs.map(y => y.row) }); return 1; };`);
  C.run(`$('paneCbuild').classList.remove('hide'); ensureBuilder();`);
  await settle(200);
  return Object.assign(C, { json: code => JSON.parse(C.run(`JSON.stringify(${code})`) || 'null'), fire: (type, target) => C.els.paneCbuild.on[type].forEach(f => f(Object.assign({ target }))) });
}
// a press on a button, a change of a field: the page's own handlers see the element they look for
const press = async (C, sel, data) => { C.fire('click', { closest: s => (s === sel ? { dataset: data || {}, disabled: false } : null) }); await settle(30); };
const change = async (C, data, v) => { C.fire('change', Object.assign({ dataset: data }, typeof v === 'boolean' ? { checked: v } : { value: v })); await settle(20); };

module.exports = { page, press, change, caches, NAP, TC, PC, FROM, TO, R };

if (require.main === module) (async () => {
  console.log('== WORDS ==');
  const C = await page();
  const W = C.json(`cbModel().words.map(w => ({ k: w.k, t: w.t, o: w.o, c: w.c, sp: w.sp, s: w.s, pk: w.pk, box: w.box, why: w.why, kinds: w.kinds, cps: w.cps, offx: w.offx, tgt: w.tgt }))`), w = t => W.find(x => x.t === t);
  same('"cloth napkin" and "cloth napkins" are one word, its figures added up over all its campaigns, written the way that sold most', [w('cloth napkins').o, w('cloth napkins').c, w('cloth napkins').sp, w('cloth napkins').s, w('cloth napkins').cps, w('cloth napkins').kinds, !!w('cloth napkin')], [95, 310, 186, 3630, 2, ['Auto', 'Broad'], false]);
  ok('an ASIN is not a word, and a term that never sold is not counted', !w('b0abcdefgh') && !w('nothing sold'));
  same('Win: its own exact keyword is running; one in a paused campaign, or paused itself, is not', [w('napkins').box, w('table napkins').box, w('table napkins').offx, w('cotton napkins').box], ['win', 'find', true, 'test']);
  same('Own brand: the brand\'s name in it, whatever found it', [w('ridhi napkins').box, w('ridhi napkins').why], ['own', 'own']);
  same('what keeps a word back: orders, clicks, ACoS, the sister brand\'s name', [w('paper napkins').why, w('floral napkins').why, w('red napkins').why, w('ridhi pillow covers').why], ['orders', 'clicks', 'acos', 'sister']);
  same('ready: the words that pass, most orders first', W.filter(x => !x.why).map(x => x.t), ['cloth napkins', 'cotton napkins', 'square tablecloth', 'pillow covers', 'table napkins', 'dinner napkins', 'linen napkins'].sort((a, b) => w(b).o - w(a).o || w(b).s - w(a).s));
  const B = C.json(`cbBoxes(cbModel().words)`);
  same('the boxes: every word is in one of Find, Test, Win and Own brand; Ready counts some of them again', [B.find.n + B.test.n + B.win.n + B.own.n, B.ready.n, Math.round(B.ready.s)], [W.length, 7, 3630 + 400 + 440 + 400 + 240 + 120 + 100]);
  same('a word belongs to the product that sells most with it', [w('square tablecloth').pk, w('dinner napkins').pk], [TC, NAP]);
  same('no target set: 35%; one in Lists & settings is used instead', [w('cloth napkins').tgt, C.run(`STS.SP = Object.assign({}, STA_SET_DEF.SP, { fallbackTgt: 25, fallbackBe: 40 }); STS.stamp = (STS.stamp || 0) + 1; cbModel().words.find(w => w.t === 'linen napkins').why`)], [35, 'acos']);
  C.run(`STS.SP = null; STS.stamp++;`);
  same('out of season waits, in season is judged like any other', C.json(`[false, true].map(inSeason => cbWhy({ t: 'x y', box: 'find', o: 50, c: 90, acos: 10, season: { t: 'Christmas', inSeason } }, 35))`), ['season', '']);
  same('too long for a keyword: over 10 words, over 80 letters', C.json(`['a b c d e f g h i j k', 'x'.repeat(81)].map(t => cbWhy({ t, box: 'find', o: 50, c: 90, acos: 10 }, 35))`), ['long', 'long']);
  ok('Amazon\'s record not read: nobody is told a word is free (its exact keyword counts as running), and it is said', C.run(`cbWords({ rows: [{ brand: 'SP', term: 'napkins', tl: 'napkins', tk: 'napkin', mt: 'EXACT', o: 5, c: 20, sp: 5, s: 90, cid: 'c', ai: { pk: 'P', asins: [] } }], running: { SP: null }, taken: new Map(), days: { SP: 30 }, tgt: () => 35 })[0].box`) === 'win');

  console.log('== BUILD ==');
  C.run(`CB.tab = 'build'; CB.b = cbNew('SP|${NAP}'); CB.lm = 'done'; cbReadMore = () => {}; renderBuilder();`);
  const X = C.json(`(X => ({ tgt: X.tgt, camps: X.camps.map(c => ({ n: c.n, label: c.label, bud: c.bud, words: c.words.map(x => [x.t, x.bid]) })), out: X.out.map(o => [o.w.t, o.why]), on: X.on.map(s => s.sku), checks: X.checks.map(c => c.ok), ok: X.ok, day: X.day, bud: X.bud }))(cbBuild(cbModel()))`);
  const cents = v => Math.floor(v * 100 + 1e-6) / 100;
  same('10 orders or more: a campaign of its own; the others share one', X.camps.map(c => [c.label, c.words.length]), [['cloth napkins', 1], ['cotton napkins', 1], ['More good words', 3]]);
  same('one name style: product, ASIN, type, word', X.camps.map(c => c.n), [`Napkins - ${NAP} - Exact - cloth napkins`, `Napkins - ${NAP} - Exact - cotton napkins`, `Napkins - ${NAP} - Exact - More good words`].map(n => n.replace('Napkins - ', C.run(`lnfText(cbName(cbModel(), 'SP', '${NAP}'))`) + ' - ')));
  same('start bid: today\'s cost a click plus 20%, or less when the target ACoS allows less', [X.camps[0].words[0][1], X.camps[2].words.find(x => x[0] === 'linen napkins')[1]], [cents(186 / 310 * 1.2), cents(Math.min(30 / 40 * 1.2, 30 / 40 * 35 / 30))]);
  same('budget: what the words cost a day now plus 20%, whole dollars, never under $5', X.camps.map(c => c.bud), [Math.ceil(186 / 30 * 1.2), 5, 5]);
  same('left out, each with its reason: another product\'s word too; brand words and running ones have their own', X.out.map(o => o.join(': ')).sort(), ['floral napkins: clicks', 'napkins: win', 'red napkins: acos', 'ridhi napkins: own', 'square tablecloth: product'].sort());
  same('the 4 best-selling sizes with 30 days of stock: NAP-3 (18 days) is passed over', X.on, ['NAP-1', 'NAP-2', 'NAP-4', 'NAP-5']);
  same('the three checks are green', [X.checks, X.ok], [[true, true, true], true]);
  same('a total shared out: by weight, never under $5, to the cent', C.json(`[cbShare(54, [14, 5, 5, 5, 7, 18]), cbShare(100, [8, 5, 5]), cbShare(9, [8, 5, 5])]`).map(l => [Math.round(l.reduce((t, v) => t + v, 0) * 100) / 100, Math.min(...l)]), [[54, 5], [100, 5], [15, 5]]);
  same('days of stock: units ÷ units a day, less the days since the stock was read; not known without a pace', C.json(`[cbCover(900, 20, 1), cbCover(0, 0, 0), cbCover(5, 0, 0), cbCover(null, 3, 0)]`), [44, 0, null, null]);
  const chk = o => C.json(`cbChecks(Object.assign({ sizes: [{ name: 'A', days: 40, shop: 'ok' }], stockAge: 1, camps: [{ words: [{ t: 'one' }] }], running: new Map(), taken: new Map(), brand: 'SP' }, ${o})).map(c => c.ok)`);
  same('In stock: under 30 days is red, old or unknown stock is not known', [chk(`{ sizes: [{ name: 'A', days: 29, shop: 'ok' }] }`)[0], chk(`{ sizes: [{ name: 'A', days: null, shop: 'ok' }] }`)[0], chk(`{ stockAge: 8 }`)[0], chk(`{ stockAge: null }`)[0], chk('{}')[0]], [false, null, null, null, true]);
  same('Listing active: suppressed, not buyable or closed is red, not read is not known', ['sup', 'nobuy', 'off', 'unk', 'ok'].map(s => chk(`{ sizes: [{ name: 'A', days: 40, shop: '${s}' }] }`)[1]), [false, false, false, null, true]);
  same('No double words: running already, in another launch, or twice in this one is red; Amazon\'s list not read is not known', [chk(`{ running: new Map([['one', {}]]) }`)[2], chk(`{ taken: new Map([['SP|one', {}]]) }`)[2], chk(`{ camps: [{ words: [{ t: 'one' }, { t: 'Ones' }] }] }`)[2], chk('{ running: null }')[2], chk('{}')[2]], [false, false, false, null, true]);
  const D = await page({ st: { 'NAP-1': 'DISCOVERABLE', 'NAP-2': '' } });
  D.run(`CB.tab = 'build'; CB.b = cbNew('SP|${NAP}'); CB.lm = 'done'; cbReadMore = () => {}; renderBuilder();`);
  same('a size shoppers cannot buy, or whose listing is not read, is not picked by itself; picked by hand it holds the file', [D.json(`cbBuild(cbModel()).on.map(s => s.sku)`), D.run(`CB.b.sizes = new Set(['B0NAPKIN01']); cbBuild(cbModel()).checks.map(c => c.ok).join()`)], [['NAP-4', 'NAP-5'], 'true,false,true']);

  console.log('== FILE ==');
  const L = `({ v: 1, goal: 'best', pk: '${NAP}', prod: 'Napkins', state: 'paused', start: '2020-01-01', tgt: 35, camps: [{ n: 'Napkins - ${NAP} - Exact - cloth napkins', bud: 14, bid: 0.72, skus: ['NAP-1', 'NAP-2'], asins: ['B0NAPKIN01', 'B0NAPKIN02'], words: [{ t: 'Cloth  Napkins!', bid: 0.72 }, { t: 'table napkins', bid: 0.48 }] }] })`;
  const rows = C.json(`lnfRows(${L}).rows`), tomorrow = C.run(`sdShift(sdToday(), 1)`).replace(/-/g, '');
  same('one campaign: a Campaign row, an Ad Group row, a Product Ad row a SKU, a Keyword row a word, all new', rows.map(r => r.Entity + '/' + r.Operation), ['Campaign/Create', 'Ad Group/Create', 'Product Ad/Create', 'Product Ad/Create', 'Keyword/Create', 'Keyword/Create']);
  same('the campaign: manual, paused, its budget, from tomorrow (US Pacific) when the day asked for is over', ['Campaign Name', 'Targeting Type', 'State', 'Daily Budget', 'Start Date', 'Bidding Strategy'].map(k => rows[0][k]), [`Napkins - ${NAP} - Exact - cloth napkins`, 'Manual', 'paused', 14, tomorrow, 'Dynamic bids - down only']);
  ok('a text of our own links its rows, the same on every one: it has no ID at Amazon yet', new Set(rows.map(r => r['Campaign ID'])).size === 1 && /\D/.test(rows[0]['Campaign ID']) && new Set(rows.slice(1).map(r => r['Ad Group ID'])).size === 1 && rows[0]['Ad Group ID'] === undefined);
  same('the keywords: exact, clean text, each its bid', rows.slice(4).map(r => [r['Keyword Text'], r['Match Type'], r.Bid, r.State]), [['cloth napkins', 'exact', 0.72, 'enabled'], ['table napkins', 'exact', 0.48, 'enabled']]);
  ok('every column is one of the bulk sheet\'s own', rows.every(r => Object.keys(r).every(k => C.json('STA_BULK_COLS').includes(k))));
  ok('running from the upload when the person says so', C.run(`lnfRows(Object.assign(${L}, { state: 'enabled' })).rows[0].State`) === 'enabled');
  const bad = ch => C.run(`(L => { (${ch})(L.camps[0], L); return lnfRows(L).skip || ''; })(${L})`);
  same('refused, with why: no SKU, no word, no bid, the same word twice, too long, no budget, two campaigns of one name', [bad('c => { c.skus = []; }'), bad('c => { c.words = []; }'), bad('c => { c.words[0].bid = 0; }'), bad('c => { c.words[1].t = "cloth napkins"; }'), bad('c => { c.words[0].t = "a b c d e f g h i j k"; }'), bad('c => { c.bud = 0; }'), bad('(c, L) => { L.camps.push(c); }')]
    .map(s => /no SKU|no word|no bid|twice|too long|no daily budget|Two campaigns/.exec(s) && RegExp['$&']), ['no SKU', 'no word', 'no bid', 'twice', 'too long', 'no daily budget', 'Two campaigns']);
  same('a name used at Amazon already gets a number; letters Amazon may refuse go; never over 120', C.json(`[lnfName('Napkins', 'B0A', 'Exact', 'x', new Set(['napkins - b0a - exact - x'])), lnfText('Café “20×20” – blue | set'), lnfName('Napkins', 'B0A', 'Exact', 'w '.repeat(100), null).length <= 120]`), ['Napkins - B0A - Exact - x 2', 'Cafe 20x20 - blue set', true]);

  console.log('== LIST ==');
  const E = await page();
  E.run(`ST_RL.where = 'fs'; CB.tab = 'build'; CB.b = cbNew('SP|${NAP}'); CB.lm = 'done'; cbReadMore = () => {}; renderBuilder();`);
  await press(E, '[data-cbdo]', { cbdo: 'review' });
  const it = E.json(`ST_RL.items[0]`);
  same('"Send to review": one item, waiting, with every campaign in it and the figures it was made from', [E.run('ST_RL.items.length'), it.kind, it.status, it.brand, it.launch.camps.length, it.what, it.ev.o], [1, 'launch', 'review', 'SP', 3, '3 new campaigns · 5 words · $18.00 a day', 95 + 12 + 6 + 4 + 4]);
  ok('…kept in the shared list, and it can be stored there (no list inside a list)', Object.keys(E.docs).some(k => k.startsWith('adsActions/')) && !/\[\[/.test(JSON.stringify(it.launch)));
  same('its words are taken now: they leave Ready to launch', E.json(`cbModel().words.filter(w => w.launch).map(w => w.why)`), ['launch', 'launch', 'launch', 'launch', 'launch']);
  same('the list names it, and gives it its own view', [E.run(`staKindName(ST_RL.items[0])`), E.run(`staRlPageName(ST_RL.items[0])`), E.json(`staRlCounts()`)], ['Launch campaigns', 'Campaign builder', { all: 1, cbuild: 1 }]);
  E.run(`ST_RL.view = 'cbuild'; ST_RL.tab = 'open'; ST_RL.preview = false; staRlDraw();`);
  ok('…drawn in full, its Details with every campaign and word', /Launch campaigns/.test(strip(E.els.stRlTable.innerHTML)) && !/Shown plainly/.test(E.els.stRlTable.innerHTML) && /cloth napkins \$0\.72/.test(strip(E.run(`lnfListHtml(ST_RL.items[0].launch)`))), strip(E.els.stRlTable.innerHTML));
  E.run(`ST_RL.items[0].status = 'approved'; ST_RL.stamp++; ST_RL.preview = true; staRlDraw();`);
  const nRows = E.run(`staBulkRow(ST_RL.items[0]).rows.length`);
  ok('the preview shows every row of it and counts them', nRows === 3 * 2 + 3 * 4 + 5 && new RegExp(`${nRows} rows in 1 file`).test(E.els.stRlSub.textContent) && (E.els.stRlTable.innerHTML.match(/<tr><td><\/td><td>Ridhi/g) || []).length === nRows, [nRows, E.els.stRlSub.textContent]);
  // another word's exact keyword starts meanwhile
  ok('a launch that waited is looked at again: a word that got its exact keyword meanwhile holds the file', /exact keyword running by now/.test(E.run(`(R => { R.set('cottonnapkin', {}); const s = staBulkRow(ST_RL.items[0]).skip; R.delete('cottonnapkin'); return s; })(cbRunning(staEnt('SP')))`)));
  ok('…and so does a size that sold out', /under 30 days of stock by now/.test(E.run(`(() => { CP.stock.SP['NAP-4'] = 0; const s = staBulkRow(ST_RL.items[0]).skip; CP.stock.SP['NAP-4'] = 500; return s; })()`)));
  await E.run(`staDownload()`);
  await settle();
  const F1 = E.json('FILES_OUT'), x1 = E.json('ST_RL.items[0]');
  same('the download: one file with every row, the rows kept with the item, which is now "in a bulk file"', [F1.length, F1[0].rows.length, x1.status, x1.bulkRows.length, x1.bulk === undefined], [1, nRows, 'exported', nRows, true]);
  await E.run(`staRedownload(ST_RL.items[0].batch)`);
  await settle();
  same('Download again: the same rows, one step in its history', [E.json('FILES_OUT')[1].rows.length, E.json(`ST_RL.items[0].trail.filter(t => t.act === 'downloaded-again').length`)], [nRows, 1]);
  same('Undo before Amazon shows it: nothing to undo', E.json(`staUndoRow(ST_RL.items[0])`).skip.slice(0, 22), 'not in Amazon\'s record');
  await E.run(`(() => { const E = ST.ent.d.SP; ST_RL.items[0].launch.camps.slice(0, 2).forEach((c, i) => { E.cp['new' + i] = [c.n, 'PAUSED', c.bud, '', 0, 0, 0, 'MANUAL', '']; }); Object.keys(STA_ENTX).forEach(k => delete STA_ENTX[k]); })(); staRlSeen()`);
  const half = E.run('ST_RL.items[0].status');
  await E.run(`(() => { const c = ST_RL.items[0].launch.camps[2]; ST.ent.d.SP.cp.new2 = [c.n, 'PAUSED', c.bud, '', 0, 0, 0, 'MANUAL', '']; Object.keys(STA_ENTX).forEach(k => delete STA_ENTX[k]); })(); staRlSeen()`);
  same('done once Amazon\'s record holds every campaign, not two of three', [half, E.run('ST_RL.items[0].status')], ['exported', 'done']);
  same('Undo while their portfolios and end dates are not read: no half undo, and why', E.json(`staUndoRow(ST_RL.items[0])`).skip.replace(/^.*? - Exact - [^:]*: /, '').slice(0, 46), 'Its portfolio and end date are not read yet: p');
  E.run(`ST.pf = { d: { SP: { at: new Date().toISOString(), cp: {}, end: { new0: '', new1: '', new2: '' } } } }`);
  await E.run(`staUndoBatch(ST_RL.items[0].batch)`);
  await settle();
  const U = E.json('FILES_OUT').pop();
  same('Undo this file: its campaigns paused, by the IDs Amazon gave them', [U.tag, U.rows.map(r => [r.Entity, r.Operation, r['Campaign ID'], r.State].join(' ')), E.run('ST_RL.items[0].status')], ['UNDO', ['Campaign Update new0 paused', 'Campaign Update new1 paused', 'Campaign Update new2 paused'], 'undone']);
  // clashes
  const clash = E.json(`(() => { const L = ${L}, l1 = Object.assign(lnfItem('SP', L, ''), { id: 'l1' }), l2 = Object.assign(lnfItem('SP', JSON.parse(JSON.stringify(L)), ''), { id: 'l2' }), l3 = Object.assign(lnfItem('CPC', L, ''), { id: 'l3' }),
    e = { id: 'e', kind: 'exact', brand: 'SP', term: 'table napkin', status: 'review', dest: { ag: 'nexact', cid: 'cNX' }, newBid: 1 }, e2 = Object.assign({}, e, { id: 'e2', dest: { ag: 'zz', cid: 'zz' } });
    const was = ST_RL.items; ST_RL.items = [l1, l2, l3, e, e2]; const m = staRlClashMap(STA_RL_CLASH_OPEN), out = [l1, l3, e].map(x => (m.get(x) || []).map(c => c.y.id).sort()); ST_RL.items = was; return out; })()`);
  same('two launches with the same word clash, and so do a launch and "Add as exact"; the other brand\'s does not, nor do two "Add as exact" (as before)', clash, [['e', 'e2', 'l2'], [], ['l1', 'l2']]);
  const G = await page({ me: { admin: false, adsApply: false, email: 'team@example.com' } });
  G.run(`ST_RL.where = 'fs'; CB.tab = 'build'; CB.b = cbNew('SP|${NAP}'); CB.lm = 'done'; cbReadMore = () => {}; renderBuilder();`);
  ok('who may not change ads at Amazon: the download is off and says why, "Send to review" works', /data-cbdo="file" disabled/.test(G.els.cbBody.innerHTML) && /Only an admin/.test(G.els.cbBody.innerHTML) && !/data-cbdo="review" disabled/.test(G.els.cbBody.innerHTML) && !/data-cbdo="test"/.test(G.els.cbBody.innerHTML));
  await press(G, '[data-cbdo]', { cbdo: 'file' });
  ok('…and a press that comes through all the same makes no file; nor does the review list', G.run('FILES_OUT.length') === 0 && /Only an admin/.test(G.run(`staBulkRow(Object.assign(lnfItem('SP', ${L}, ''), { status: 'approved' })).skip`)));
  ok('the Apply right (ME.adsApply) is enough', G.run(`ME.adsApply = true; !!staBulkRow(Object.assign(lnfItem('SP', ${L}, ''), { status: 'exported' })).rows`));
  same('"Add as exact" is one row, as before', E.json(`staBulkRow({ kind: 'exact', brand: 'SP', cid: 'cNA', term: 'blue napkins', dest: { ag: 'nexact', cid: 'cNX' }, newBid: 0.5 })`), { row: { Product: 'Sponsored Products', 'Campaign ID': 'cNX', 'Ad Group ID': 'nexact', Operation: 'Create', State: 'enabled', Bid: 0.5, Entity: 'Keyword', 'Keyword Text': 'blue napkins', 'Match Type': 'exact' } });
  same('Inventory Guard\'s "Create auto campaign": its three rows, from the review list too', E.json(`staBulkRow({ kind: 'stock', brand: 'SP', stock: { act: 'create', create: { name: 'N', budget: 10, bid: 0.5, sku: 'NAP-1' } } }).rows.map(r => r.Entity)`), ['Campaign', 'Ad Group', 'Product Ad']);

  console.log('== PAGE ==');
  const P = await page(), body = () => strip(P.els.cbBody.innerHTML);
  P.run(`ST_RL.where = 'fs'; CB.lm = 'done'; cbReadMore = () => {};`);
  ok('it opens on Words, Ready to launch: the boxes with their counts, the words with their figures and a Build button', P.run('CB.tab + CB.box') === 'wordsready' && /Ready to launch i 7 \$5,330 of sales/.test(strip(P.els.cbBoxes.innerHTML)) && /cloth napkins .* · Ridhi Auto, broad 95 \$3,630 5\.1% 2 \$0\.72 Build/.test(body()), strip(P.els.cbBoxes.innerHTML) + ' | ' + body());
  ok('…and the rule in one line', /3 orders, 10 clicks, ACoS 35% or less, in season, no exact keyword running\./.test(body()));
  ok('a stopped exact keyword is said: "Exact, not running now"', /table napkins[^$]*Exact, not running now/.test(body()));
  await press(P, '[data-cbbox]', { cbbox: 'win' });
  ok('a press on a box opens its words; one that runs already has no Build', /napkins .*Runs already/.test(body()) && !/data-cbgo/.test(P.els.cbBody.innerHTML));
  await press(P, '[data-cbbox]', { cbbox: 'find' });
  ok('…a word a person may overrule has both, the reason and Build', /red napkins .*ACoS too high Build/.test(body()), body());
  await press(P, '[data-cbgo]', { cbgo: P.json(`cbModel().words.find(w => w.t === 'red napkins').k`) });
  ok('Build on it opens the build of its product, with that word in', P.run('CB.tab') === 'build' && P.json(`cbBuild(cbModel()).words.map(w => w.t)`).includes('red napkins') && /4 best-selling sizes/.test(body()), body());
  P.run(`CB.b = cbNew('SP|${NAP}'); renderBuilder();`);
  await change(P, { cbtgt: '1' }, '25');
  same('the target ACoS changed: the words are judged again', P.json(`(X => [X.tgt, X.words.some(w => w.t === 'linen napkins'), X.out.find(o => o.w.t === 'linen napkins').why])(cbBuild(cbModel()))`), [25, false, 'acos']);
  await change(P, { cbtgt: '1' }, 'abc');
  await change(P, { cbtgt: '1' }, '35');
  await change(P, { cbbid: P.json(`cbModel().words.find(w => w.t === 'cloth napkins').k`) }, '$0.90');
  await change(P, { cbbud: 'rest' }, '12.5');
  await press(P, '[data-cbdrop]', { cbdrop: P.json(`cbModel().words.find(w => w.t === 'dinner napkins').k`) });
  same('a bid, a budget typed, a word taken out: all kept, the word waits under "Not picked"', P.json(`(X => [X.camps[0].words[0].bid, X.camps[2].bud, X.words.length, X.out.find(o => o.why === 'you').w.t])(cbBuild(cbModel()))`), [0.9, 12.5, 4, 'dinner napkins']);
  await change(P, { cbtotal: '1' }, '60');
  same('a total typed is shared out over the campaigns', P.json(`(X => [X.bud, Math.min(...X.camps.map(c => c.bud)) >= 5])(cbBuild(cbModel()))`), [60, true]);
  await press(P, '[data-cbstate]', { cbstate: 'enabled' });
  await press(P, '[data-cbdo]', { cbdo: 'test' });
  const T = P.json('FILES_OUT')[0], ti = P.json('ST_RL.items[0]');
  same('the small test file: one paused campaign, one size, one word, $5 a day, named as a test, kept in the review list', [T.tag, T.rows.map(r => r.Entity), T.rows[0].State, T.rows[0]['Daily Budget'], / - test$/.test(T.rows[0]['Campaign Name']), ti.status, ti.launch.test], ['test', ['Campaign', 'Ad Group', 'Product Ad', 'Keyword'], 'paused', 5, true, 'exported', true]);
  same('…it takes no word from the build, which is still there', [P.run('cbModel().words.filter(w => w.launch).length'), P.run('!!CB.b')], [0, true]);
  await press(P, '[data-cbagain]', {});
  await press(P, '[data-cbdo]', { cbdo: 'file' });
  const FF = P.json('FILES_OUT')[1], fi = P.json('ST_RL.items[0]');
  same('"Download bulk file": the file at once, running as chosen; the item downloaded, with who added, approved and downloaded it', [FF.tag, FF.rows[0].State, fi.status, fi.bulkRows.length === FF.rows.length, fi.trail.map(t => t.act)], ['launch', 'enabled', 'exported', true, ['added', 'approved', 'downloaded']]);
  ok('…and the page says what to do next', /The file is on this device: 3 campaigns, 4 words\./.test(body()) && /Bulk operations, Upload/.test(body()), body());
  // ticks
  await press(P, '[data-cbagain]', {});
  await press(P, '[data-cbtab]', { cbtab: 'words' });
  const k = t => P.json(`cbModel().words.find(w => w.t === ${JSON.stringify(t)}).k`);
  await change(P, { cbtick: k('square tablecloth') }, true);
  await change(P, { cbtick: k('pillow covers') }, true);
  ok('words of two products ticked: one Build button for each', /2 words picked Build .* \(1\) Build .* \(1\) Clear/.test(body()), body());
  await press(P, '[data-cbpick]', { cbpick: 'CPC|' + PC });
  same('…a build is one product, its ticked words only', P.json(`(X => [X.brand, X.words.map(w => w.t)])(cbBuild(cbModel()))`), ['CPC', ['pillow covers']]);
  const S = P.json('cbXlSpec()');
  const sh = n => S.sheets.find(x => x.name === n) || { rows: [], cols: [] };
  same('Excel: the words on screen, the build, and what was launched (the build of the first product is out in a file)', [S.sheets.map(s => s.name), sh('Build').rows.length, sh('Launched').rows.length > 0], [['Words', 'Build', 'Launched'], 1, true]);
  same('the address holds the build', P.json('cbQuery()').p, 'CPC|' + PC);
  // the page drawn again between the press and the release of the mouse: the button pressed is gone, the one in its place gets the click (24 Dec 2026)
  {
    const btn = (data, on) => { const b = { dataset: data, isConnected: on !== false, n: 0, L: new Set(), closest: s => (s === 'button' ? b : null), addEventListener: (t, f) => b.L.add(f), removeEventListener: (t, f) => b.L.delete(f), click: () => { b.n++; b.L.forEach(f => f()); } }; return b; };
    const mouse = async (down, up, own) => { P.fire('mousedown', down); P.fire('mouseup', up); if (own) up.click(); await settle(20); return [up.n, up.L.size]; };
    const nap = { cbpick: 'SP|' + NAP }, other = { cbpick: 'CPC|' + PC };
    same('a product pressed while the page is drawn again: its new button is clicked, once', await mouse(btn(nap, false), btn(nap)), [1, 0]);
    const still = btn(nap);
    same('…nothing is added while the button is still there: the browser gives that click', await mouse(still, still), [0, 0]);
    same('…nor when another product came under the mouse', await mouse(btn(nap, false), btn(other)), [0, 0]);
    same('…and a browser that gives the click by itself: still once', await mouse(btn(nap, false), btn(nap), true), [1, 0]);
    same('…a tab, a box, a goal, Build, and a word put in or taken out too', await Promise.all([{ cbtab: 'words' }, { cbbox: 'find' }, { cbgoal: 'new' }, { cbgo: 'x' }, { cbleft: 'you' }, { cbopen: 'x' }, { cbadd: 'x' }, { cbdrop: 'x' }].map(async d => { const b = btn(d); P.fire('mousedown', btn(d, false)); P.fire('mouseup', b); await settle(20); return b.n; })), [1, 1, 1, 1, 1, 1, 1, 1]);
    same('…never what sends, saves, deletes or makes a file: that waits for a press on what is shown now', await Promise.all([{ cbdo: 'file' }, { cbdo: 'review' }, { cbdraft: '1' }, { lnddel: 'x' }, { lndblock: 'x' }].map(async d => { const b = btn(d); P.fire('mousedown', btn(d, false)); P.fire('mouseup', b); await settle(20); return b.n; })), [0, 0, 0, 0, 0]);
    P.fire('mousedown', btn(nap, false)); P.fire('mousedown', { closest: () => null }); const late = btn(nap); P.fire('mouseup', late); await settle(20);
    same('…and only for the press just made', late.n, 0);
  }
  // one brand only
  const Q = await page({ globals: { adBrands: () => ['CPC'] } });
  ok('an account with one brand sees only that brand\'s words', Q.json('cbModel().words.map(w => w.brand)').every(b => b === 'CPC'));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
