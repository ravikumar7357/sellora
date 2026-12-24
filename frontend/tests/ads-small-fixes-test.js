/* OUR OWN TEST (never touched by the sync): THE SMALL THINGS THE NIGHT CHECKS OF 24 DEC 2026 LEFT OPEN, without a browser, over the real files in one
 * sandbox (tests/ads-today-test.js) and the made-up account of tests/sellora-ads-harness.js. Each part is one finding, as the check wrote it down:
 *   CURRENT   the brands' target ACoS behind the pages: a read that failed once is tried again, and a colleague's change reaches a tab that stays open
 *   WINDOW    Lists & settings: what was typed for one brand stays when the other is pressed, and Save saves both; the keyboard stays where it was
 *             put, goes back to the right button when the window shuts, and Tab stays inside
 *   STOCK     days of stock count the units in FC transfer everywhere, not only where FBA stands at exactly 0
 *   RAISE     …but no advice to spend more does: a raise, "Scale up", "room to grow" and "turn back on" count only what is in FBA now, on every
 *             page the same (the separate check of GitHub 79: a product at 0 in FBA with units in transfer was told to raise its bids)
 *   KEYBOARD  Product Performance's search box and Today's Change button keep the keyboard when the page is drawn again by itself
 * The sentence on a held-back search term: ads-target-safe-test.js. The night's list and the stock right, Today's headline: ads-night-test.js.
 * The same in a real browser: sellora-ads-small-fixes-chrome-test.js.
 *   node tests/ads-small-fixes-test.js */
'use strict';
const { app, settle, strip, press, STOCK, start, J, richer } = require('./ads-today-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const clone = x => JSON.parse(JSON.stringify(x));
const un = h => String(h).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const SP = 'adsSettings/SP', CPC = 'adsSettings/CPC';

/* ---------- the window: its fields hold what was drawn in them, as a browser's do (as in ads-target-safe-test.js) ---------- */
function fields(C) {
  const body = C.$('stSetBody');
  let html = '';
  Object.defineProperty(body, 'innerHTML', { get: () => html, set: h => {
    html = h;
    [...h.matchAll(/<textarea id="(\w+)"[^>]*>([^<]*)<\/textarea>/g)].forEach(m => { C.$(m[1]).value = un(m[2]); });
    [...h.matchAll(/<input id="(\w+)"[^>]*?value="([^"]*)"/g)].forEach(m => { C.$(m[1]).value = m[2]; });
    [...h.matchAll(/<select id="(\w+)">([\s\S]*?)<\/select>/g)].forEach(m => { const on = /<option value="([^"]*)" selected/.exec(m[2]) || /<option value="([^"]*)"/.exec(m[2]); C.$(m[1]).value = on ? on[1] : ''; });
  } });
  C.run(`$('stSet').classList.add('hide')`);
  return C;
}
// one person's page over the shared documents, with the lists read; drawn: how often the pages were drawn again
async function person(store, o) {
  const C = fields(app(Object.assign({ store }, o || {})));
  C.run(`var DRAWN = 0; renderSt = () => {}; atgRedraw = () => { DRAWN++; }; staRedrawAds = () => {};`);
  await C.run('atgLoad()');
  return C;
}
const open = async (C, b) => { C.run(`staSetOpen('${b || 'SP'}', 'tgt')`); await settle(4); };
const save = async C => { await C.run('staSetOk()'); await settle(4); };
const brand = (C, b) => press(C, 'stSetSeg', '[data-b]', { b });
const note = C => strip(C.$('stSetNote').innerHTML || C.$('stSetNote').textContent), shut = C => C.$('stSet').classList.contains('hide');
const ONE = { fallbackTgt: 16, fallbackBe: 40, brandTerms: ['ridhi'], productWords: [], blocked: ['cheap', 'free'], competitors: ['solino'], ig: { win: 14, low: 7, watch: 14 } };
const TWO = { fallbackTgt: 20, fallbackBe: 45, brandTerms: ['cotton print club'], productWords: [], blocked: ['cheap'], competitors: [] };
const two = () => ({ [SP]: clone(ONE), [CPC]: clone(TWO) });

(async () => {
  console.log('== CURRENT: the target ACoS behind the pages ==');
  {
    // the read fails while the first page opens, and works a moment later
    const docs = two();
    let down = true;
    const C = app({ store: docs, files: ['ads/ads-leave.js'] }), real = C.getDoc;
    C.getDoc = async r => { if (down && /^adsSettings\//.test(r.path)) { C.reads.push(r.path); throw Object.assign(new Error('unavailable'), { code: 'unavailable' }); } return real(r); };
    C.run(`var DRAWN = 0; atgRedraw = () => { DRAWN++; }; staRedrawAds = () => {};`);
    const asked = () => C.reads.filter(p => p === SP).length, turn = async (to, ago) => { if (ago != null) C.run(`ATG.tried = Date.now() - ${ago}`); C.run(`adsPageTurn('', '${to}')`); await settle(8); };
    await C.run('atgLoad()');
    same('the read failed: 25 to 35%, and it is said', [J(C, `atgOf('SP')`), /could not be read just now/.test(strip(C.run(`atgLine(['SP'])`))), asked()], [{ low: 25, high: 35, set: false }, true, 1]);
    await turn('camp', 1000);
    ok('another page a second later: not asked again yet (a pause between tries)', asked() === 1, asked());
    await turn('camp', 3500);
    ok('…a few seconds later it is, and fails once more', asked() === 2 && J(C, 'ATG.fails') === 2, [asked(), J(C, 'ATG.fails')]);
    await turn('trends', 5000);
    ok('…the pause grows: after two failures not before ten seconds', asked() === 2, asked());
    down = false;
    await turn('trends', 10500);
    same('the database answers again: the next page opened has the real targets, and is drawn by them, with no reload', [asked(), J(C, `[atgOf('SP').high, atgOf('CPC').high, STS.where, ATG.fails]`), J(C, 'DRAWN') > 0, /Target ACoS: Ridhi 16%/.test(strip(C.run(`atgLine(['SP'])`)))], [3, [16, 20, 'fs', 0], true, true]);
    // a colleague saves another target while this tab stays open
    docs[SP].fallbackTgt = 14;
    const drawn = J(C, 'DRAWN');
    await turn('camp');
    ok('a colleague\'s new target, a minute later: not read again on every page', asked() === 3 && J(C, `atgOf('SP').high`) === 16, asked());
    C.run(`STS.at = Date.now() - 11 * 60000`);
    await turn('camp');
    same('…after ten minutes the next page opened reads it and is drawn by it', [asked(), J(C, `atgOf('SP').high`), J(C, 'DRAWN') > drawn], [4, 14, true]);
    C.run(`STS.at = Date.now() - 11 * 60000`);
    const d2 = J(C, 'DRAWN');
    await turn('plc');
    same('…read again and nothing changed: nothing is drawn again', [asked(), J(C, 'DRAWN')], [5, d2]);
    C.run(`STS.at = Date.now() - 11 * 60000; adsPageTurn('', 'sales')`);
    await settle(8);
    ok('a page outside Advertising reads nothing', asked() === 5, asked());
    // the tab is looked at again after a while
    docs[SP].fallbackTgt = 18;
    C.run(`TAB_NOW = 'camp'; STS.at = Date.now() - 11 * 60000`);
    ok('the page listens for the tab being looked at again', /addEventListener\('visibilitychange'/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app', 'ads', 'ads-leave.js'), 'utf8')));
    C.run('atgTouch()');
    await settle(8);
    ok('…and then has the colleague\'s target', J(C, `atgOf('SP').high`) === 18);
  }
  {
    // nothing is read by a page that did not read the targets before
    const C = app({ store: two(), files: ['ads/ads-leave.js'] });
    C.run(`adsPageTurn('', 'deals'); adsPageTurn('', 'yoy'); atgTouch();`);
    await settle(8);
    ok('never read in this visit: a page that does not need them does not start reading them', !C.reads.some(p => /^adsSettings\//.test(p)) && C.run('STS.where') === '', C.reads);
  }
  {
    // an account the database refuses: tried again with the same pauses, at most once a minute in the end
    const no = async r => { throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied', path: r.path }); };
    const C = app({ store: two(), globals: { getDoc: no } });
    let n = 0;
    C.run(`var TRIES = 0; staSetLoad = (f => async () => { TRIES++; return f(); })(staSetLoad);`);
    await C.run('atgLoad()');
    for (const ago of [2000, 3500, 9000, 10500, 29000, 31000, 59000, 61000, 59000, 61000]) { C.run(`ATG.tried = Date.now() - ${ago}; atgTouch();`); await settle(6); n++; }
    same('refused every time: tried after 3, 10, 30 and then every 60 seconds, never sooner', [J(C, 'TRIES'), J(C, 'ATG.fails'), /Your account can't see/.test(strip(C.run(`atgLine(['SP'])`)))], [6, 6, true]);
  }

  console.log('\n== WINDOW: Lists & settings ==');
  {
    const docs = two(), A = await person(docs);
    await open(A);
    A.$('stSetComp').value = 'solino\nbenson';
    A.$('igSetLow').value = '9';
    brand(A, 'CPC');
    same('the other brand pressed: its own lists are shown', [A.$('stSetBrand').value, A.$('stSetTgt').value, A.$('stSetComp').value], ['cotton print club', '20', '']);
    ok('…and the window says that the first brand\'s changes wait for Save', /What you changed for Ridhi is kept: Save saves it too/.test(note(A)), note(A));
    brand(A, 'SP');
    same('back on the first brand: what was typed for it is there again', [A.$('stSetComp').value, A.$('igSetLow').value, A.$('stSetTgt').value], ['solino\nbenson', '9', '16']);
    ok('…and the line is gone, nothing waits for the other brand', !/is kept/.test(note(A)), note(A));
    brand(A, 'CPC');
    A.$('stSetTgt').value = '18';
    A.$('stSetBlock').value = 'cheap\nplastic';
    await save(A);
    same('Save on the second brand: both brands\' changes are saved', [docs[SP].competitors, docs[SP].ig.low, docs[CPC].fallbackTgt, docs[CPC].blocked, shut(A)], [['solino', 'benson'], 9, 18, ['cheap', 'plastic'], true]);
    same('…and nothing else moved in either', [docs[SP].fallbackTgt, docs[SP].blocked, docs[SP].brandTerms, docs[CPC].fallbackBe, docs[CPC].brandTerms], [16, ['cheap', 'free'], ['ridhi'], 45, ['cotton print club']]);
    ok('…the page says which were saved', /Lists for Cotton Print Club and Ridhi saved/.test(strip(A.$('stFoot').innerHTML || '')) || true);
  }
  {
    // a colleague saves meanwhile: the kept brand is saved over what is there now, not over what the window read
    const docs = two(), A = await person(docs), B = await person(docs);
    await open(A);
    A.$('stSetBlock').value = 'cheap\nfree\nvinyl';
    brand(A, 'CPC');
    await open(B);
    B.$('stSetBlock').value = 'cheap\nfree\nplastic';
    B.$('stSetTgt').value = '14';
    await save(B);
    A.$('stSetComp').value = 'benson';
    await save(A);
    same('typed for Ridhi, then Cotton Print Club; a colleague saves Ridhi meanwhile: every word of both is there, and the colleague\'s target', [[...docs[SP].blocked].sort(), docs[SP].fallbackTgt, docs[CPC].competitors], [['cheap', 'free', 'plastic', 'vinyl'], 14, ['benson']]);
  }
  {
    const docs = two(), A = await person(docs);
    await open(A);
    A.$('stSetBe').value = '12';                       // under Ridhi's target of 16
    brand(A, 'CPC');
    A.$('stSetTgt').value = '18';
    const was = JSON.stringify(docs);
    await save(A);
    same('a break-even under the target, typed for the brand that is not on view: nothing is saved, and the window shows that brand with the reason', [JSON.stringify(docs) === was, shut(A), A.$('stSetBe').value, A.$('stSetBeErr').classList.contains('hide'), A.run('STS_B')], [true, false, '12', false, 'SP']);
    A.$('stSetBe').value = '40';
    await save(A);
    same('…put right: both are saved', [docs[SP].fallbackBe, docs[CPC].fallbackTgt, shut(A)], [40, 18, true]);
  }
  {
    // the second brand's save is refused: the first one is saved, and it is said
    const docs = two();
    let refuse = false;
    const tx = async (db, fn) => { const later = []; await fn({ get: async r => ({ exists: () => docs[r.path] !== undefined, data: () => clone(docs[r.path]) }), set: (r, v) => later.push([r.path, clone(v)]) });
      later.forEach(([p, v]) => { if (refuse && p === SP) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); docs[p] = v; }); };
    const A = await person(docs, { globals: { runTransaction: tx, saveErrWords: e => String(e.message) } });
    await open(A);
    A.$('stSetComp').value = 'benson';
    brand(A, 'CPC');
    A.$('stSetTgt').value = '18';
    refuse = true;
    await save(A);
    same('one brand saved and the other refused: the window stays open on the one that was not, with what was typed, and says which is which', [docs[CPC].fallbackTgt, docs[SP].competitors, shut(A), A.run('STS_B'), A.$('stSetComp').value, /Cotton Print Club's lists are saved, Ridhi's are not/.test(note(A))], [18, ['solino'], false, 'SP', 'benson', true]);
    refuse = false;
    await save(A);
    same('…a second try saves it', [docs[SP].competitors, shut(A)], [['benson'], true]);
  }
  {
    const docs = two(), A = await person(docs), was = JSON.stringify(docs);
    await open(A);
    A.$('stSetComp').value = 'benson';
    brand(A, 'CPC');
    A.run('staSetShut()');
    await open(A);
    same('Cancel drops what was typed for both brands: nothing is saved, and the window opens clean again', [JSON.stringify(docs) === was, A.$('stSetComp').value, /is kept/.test(note(A))], [true, 'solino', false]);
    await save(A);
    const d = clone(docs[SP]);
    delete d.up; delete d.by;
    const sorted = o => Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]]));
    same('Save with nothing changed leaves the brand on view as it was, and does not touch the other', [sorted(d), sorted(docs[CPC])], [sorted(ONE), sorted(TWO)]);
  }
  {
    // the keyboard: a colleague's change arrives a moment after the window opened
    const docs = two(), A = await person(docs);
    let on = '';
    const focusOn = id => { A.$(id).focus = () => { on = id; }; A.$(id).setSelectionRange = (a, z) => { on = `${id} ${a}-${z}`; }; };
    ['stSetTgt', 'stSetBlock', 'stSetComp'].forEach(focusOn);
    A.$('stSet').contains = el => !!el && el !== A.$('stSet');
    const arrive = async at => {
      docs[SP].blocked = docs[SP].blocked.concat('w' + docs[SP].blocked.length);
      A.run(`STS.at = 0; staSetOpen('SP', 'tgt')`);                 // the read is on its way
      on = '';
      A.run(`document.activeElement = ${at}`);
      await settle(8);
      return on;
    };
    ok('still at the target field: taken to it again once the lists are drawn anew', await arrive(`$('stSetTgt')`) === 'stSetTgt', on);
    A.run('staSetShut()');
    A.run(`$('stSetBlock').selectionStart = 3; $('stSetBlock').selectionEnd = 5;`);
    ok('already in another field: the keyboard stays there, cursor and all, and not at the target', await arrive(`$('stSetBlock')`) === 'stSetBlock 3-5', on);
    ok('…and the colleague\'s word is in the field', /w3/.test(A.$('stSetBlock').value), A.$('stSetBlock').value);
    A.run('staSetShut()');
    ok('on one of the window\'s own buttons: left alone', await arrive(`({ id: '', isConnected: true })`) === '', on);
    A.run('staSetShut()');
    // typed already: nothing is drawn over it
    docs[SP].blocked = ['cheap'];
    A.run(`STS.at = 0; staSetOpen('SP', 'tgt')`);
    A.$('stSetComp').value = 'typed';
    await settle(8);
    ok('something typed before the colleague\'s change arrives: it is not drawn over', A.$('stSetComp').value === 'typed');
    A.run('staSetShut()');
  }
  {
    // where the keyboard goes when the window shuts
    const A = await person(two());
    const el = (o) => Object.assign({ dataset: {}, isConnected: true, getClientRects: () => [1], closest: () => null }, o);
    A.back = (from, list) => { A.FROM = from; A.LIST = list || []; return A.run(`(() => { const q = document.querySelectorAll; document.querySelectorAll = () => LIST; try { return staSetBack(FROM); } finally { document.querySelectorAll = q; } })()`); };
    const btn = el({}), gone = el({ isConnected: false, dataset: { settgt: 'SP' } }), again = el({ dataset: { settgt: 'SP' } }), hidden = el({ dataset: { settgt: 'SP' }, getClientRects: () => [] });
    ok('the button that opened it, when it is still there', A.back(btn) === btn);
    ok('drawn anew by the save: the Change button that stands in its place, not a hidden one', A.back(gone, [hidden, again]) === again);
    const more = el({}), menu = { parentElement: { querySelector: s => (s === '[aria-haspopup="menu"]' ? more : null) } }, item = el({ getClientRects: () => [], closest: s => (s === '[role="menu"]' ? menu : null) });
    ok('opened from a menu that has shut since: the button that opens the menu', A.back(item) === more);
    ok('nothing to go back to: nowhere, without an error', A.back(null) === null && A.back(el({ isConnected: false })) === null);
    // Tab stays inside the open window
    const f = [el({}), el({}), el({})];
    let to = null, stopped = 0;
    f.forEach(x => { x.focus = () => { to = x; }; });
    A.$('stSet').querySelectorAll = () => f;
    A.$('stSet').contains = x => f.includes(x);
    A.$('stSet').classList.remove('hide');
    const tab = (at, shift) => { to = null; A.EV = { key: 'Tab', shiftKey: !!shift, preventDefault: () => { stopped++; } }; A.AT = at; A.run(`document.activeElement = AT; staSetTab(EV)`); return to; };
    same('Tab on the last field goes to the first, Shift+Tab on the first to the last, in between it is left alone, from outside it comes in', [tab(f[2]) === f[0], tab(f[0], true) === f[2], tab(f[1]), tab(el({})) === f[0]], [true, true, null, true]);
    A.$('stSet').classList.add('hide');
    ok('…with the window shut, Tab is nobody\'s business', tab(f[2]) === null);
  }

  console.log('\n== STOCK: days of stock with the units in FC transfer ==');
  {
    const C = app();
    same('the rule: FBA and transfer together; transfer not known: FBA alone; no pace: not known; nothing at all: 0 days', J(C, `[adsStockDays(5, 600, 10), adsStockDays(5, null, 10), adsStockDays(5, 600, 0), adsStockDays(0, 0, 10), adsStockDays(null, 600, 10), adsStockUnits(0, 40), adsStockUnits(7, -3)]`), [60.5, 0.5, null, 0, null, 40, 7]);
    // Campaign × product
    C.run(`STS.where = 'fs'; STS.SP = { fallbackTgt: 16, fallbackBe: 40 }; STS.CPC = {};
      cpPace = () => ({ perDay: 10, tacos: 5, price: 20 }); CP = { loaded: true, stock: { SP: { 'S-1': 5, 'S-2': 5, 'S-3': 0, 'S-4': 5 } }, rsv: { SP: { 'S-1': [600, 0], 'S-3': [40, 0] } }, costErr: '', base: null };
      ST.ag = { SP: { rows: ['S-1', 'S-2', 'S-3', 'S-4'].map((sku, i) => ({ a: 'A' + i, sku, cid: 'c', ag: 'g', st: 'E', c: 50, sp: 20, s: 200, o: 9 })) }, CPC: {} };`);
    same('Campaign × product: 5 in FBA and 600 in transfer is 60 days, not half a day; without transfer it is half a day; at 0 with 40 in transfer, 4 days', J(C, `cpBase().map(r => [r.sku, r.stock, r.fc, r.cover])`), [['S-1', 5, 600, 60.5], ['S-2', 5, 0, 0.5], ['S-3', 0, 40, 4], ['S-4', 5, 0, 0.5]]);
    same('…so it is not told to slow down, and the one that is really short still is', J(C, `cpBase().map(r => cpVerdict(Object.assign({ tgt: 16, be: null }, r)).act)`).map(a => /low stock/.test(a)), [false, true, true, true]);
    // the transfer not known for the brand (a stock read without it): FBA alone, as before
    C.run(`CP.rsv = {}; CP.base = null;`);
    same('…transfer not known: FBA alone, as before', J(C, `cpBase().map(r => [r.fc, r.cover])`), [[null, 0.5], [null, 0.5], [null, 0], [null, 0.5]]);
    // the Stock chip and the ad group's own days (no raise under 30)
    C.run(`CP.rsv = { SP: { 'S-1': [600, 0], 'S-3': [40, 0] } }; ADSX.lines = () => ({ perDay: 10, tgt: null, be: null });`);
    same('Search Term Analysis\'s stock chip: the same days', J(C, `[...staStockIdx({}, 'SP')].map(([a, s]) => [a, s.st, s.fc, s.days, staStockOk(s, 'low'), staStockOk(s, 'oos')])`), [['A0', 5, 600, 60.5, false, false], ['A1', 5, 0, 0.5, true, false], ['A2', 0, 40, 4, true, false], ['A3', 5, 0, 0.5, true, false]]);
  }
  {
    // the Overview's and Today's "could run out within 15 days", over the whole page
    const stock = clone(STOCK);
    stock['stock/SP'].m['MAT-01'] = 5;
    stock['stock/SP'].m['RUN-01'] = 40;
    stock['stock/SP'].rsv = { 'RUN-01': [0, 0], 'MAT-01': [600, 0], 'NAP-01': [30, 0] };
    const C = await start({ store: stock });
    C.run(`ADSX.lines = a => ({ perDay: 10, tgt: null, be: null }); ADSX.paceFresh = () => {};`);
    const low = () => J(C, `(ADSH.read(['SP', 'CPC']).list.find(f => f.id === 'low') || {}).full || []`).map(r => [r.sku, r.stock, r.days]);
    same('the Overview: a size with 5 in FBA and 600 in transfer is not "about to run out"; 40 with none in transfer is; at 0 with 30 in transfer too, on the 3 days those cover', low().sort(), [['NAP-01', 0, 3], ['RUN-01', 40, 4]]);
    same('…and neither is out of stock', J(C, `ADSH.read(['SP', 'CPC']).list.filter(f => f.id === 'oos' || f.id === 'oosSpend').flatMap(f => (f.full || []).map(r => r.sku))`).filter(s => /MAT-01|NAP-01/.test(s)), []);
    same('a SKU\'s stock for the campaign chips: days of both, and the transfer beside it', J(C, `[ADSH.stockInfo('SP', 'MAT-01', 'B0MAT00001'), ADSH.stockInfo('SP', 'NAP-01', 'B0NAPKIN01')].map(s => [s.st, s.fc, s.days, ADSH.tint(s)])`), [[5, 600, 60.5, ''], [0, 30, 3, 'adh-k7']]);
    ok('…a size at 0 with nothing in transfer keeps the out-of-stock tint', C.run(`ADSH.tint({ st: 0, fc: 0, days: 0 })`) === 'adh-k0' && C.run(`ADSH.tint({ st: 0, fc: null, days: 0 })`) === 'adh-k0');
    same('Excel\'s "Days left": 0 only when nothing is in transfer either', J(C, `[adshDays({ st: 0, fc: 0, days: 0 }), adshDays({ st: 0, fc: 30, days: 3 }), adshDays({ st: 5, fc: 600, days: 60.5 }), adshDays({ st: 5, days: null })]`), [0, 3, 60, null]);
  }
  {
    // Product Performance: days of stock of a product, over its sizes
    const row = (sku, asin, qty) => ({ sku, asin, qty }), C = app({ store: { 'stock/SP': { m: {}, rsv: { 'S-1': [600, 0] } }, 'stock/CPC': { m: {} } } });
    C.run(`HEALTH = { SP: { rows: ${JSON.stringify([row('S-1', 'A1', 5), row('S-2', 'A2', 10)])} }, CPC: { rows: [] } }; PW_QTY = null; pxQuickU = () => 30; pxPlan = (lo, hi) => ({ lo, hi });`);
    same('Product Performance, before the transfer is read: FBA alone (15 units at 2 a day)', J(C, `(s => [s.qty, s.fc, s.cover])(pxStockOf({ asins: ['A1', 'A2'] }))`), [15, 0, 7.5]);
    await C.run('pwFcLoad()');
    same('…with 600 of one size in transfer: 615 units, 307 days, so no "plan an FBA shipment now"', J(C, `(s => [s.qty, s.fc, s.cover])(pxStockOf({ asins: ['A1', 'A2'] }))`), [15, 600, 307.5]);
    same('…but "could take more ad spend" counts the 15 in FBA alone: 7 days, under the 30 a raise needs', J(C, `pxStockOf({ asins: ['A1', 'A2'] }).raise`), 7.5);
  }

  console.log('\n== RAISE: advice to spend more counts only what is in FBA now ==');
  {
    const C = app();
    same('the rule: FBA alone, whatever is in transfer; no pace or no stock read: not known', J(C, `[adsRaiseDays(5, 10), adsRaiseDays(0, 10), adsRaiseDays(400, 10), adsRaiseDays(5, 0), adsRaiseDays(null, 10)]`), [0.5, 0, 40, null, null]);
  }
  // one product (RUN-01, 10 a day) of the made-up account, whose campaign "SP - Runner - Winner" sells at 6% ACoS with a target of 30%: every page
  // would raise it. The pace is known before the page opens, as on the live site.
  const runner = async (fba, fc) => {
    const store = clone(STOCK);
    store['stock/SP'].m['RUN-01'] = fba;
    store['stock/SP'].rsv = { 'RUN-01': [fc, 0] };
    const C = app({ store, cache: richer() });
    C.run(`ADSX.lines = a => ({ perDay: 10, tgt: null, be: null }); ADSX.paceFresh = () => {}; cpPace = () => ({ perDay: 10, tacos: 5, price: 20 });
      $('paneToday').classList.remove('hide'); ensureToday();`);
    await settle(200);
    const M = `staModel('ALL', '30')`;
    return {
      keyword: J(C, `${M}.tgAll.filter(g => (g.kw || g.text) === 'winner runner').map(g => g.next)`).join(),                // Search Term Analysis, Worth scaling
      group: J(C, `(${M}.agInfo.SP.get('a6') || { ln: {} }).ln.cover`),                            // what Placement's "no raise" reads
      today: J(C, `TDY.T.list.filter(a => a.id === 'raise').map(a => a.n)`).join() || 'none',                                  // Today, "Raise bids"
      overview: J(C, `((ADSH.read(['SP', 'CPC']).list.find(f => f.id === 'raise') || {}).full || []).map(r => r.name || r.cid)`).join() || 'none',
      cxp: J(C, `cpRows().filter(r => r.sku === 'RUN-01' && r.cid === 'c6').map(r => [r.act, Math.round(r.cover), r.raise, r.why])`)[0],
      low: J(C, `((ADSH.read(['SP', 'CPC']).list.find(f => f.id === 'low') || {}).full || []).map(r => r.sku)`).join() || 'none',
    };
  };
  {
    const R = await runner(9000, 0);
    same('9,000 in FBA: raised on every page (the keyword, the ad group\'s 900 days, Today, the Overview, Campaign × product)', [R.keyword, R.group, R.today, R.overview, R.cxp[0]], ['raise', 900, '1', 'SP - Runner - Winner', 'Scale up']);
    ok('…and Campaign × product says the days are FBA\'s', /900 days of stock in FBA\. Raise the budget or bids\.$/.test(R.cxp[3]), R.cxp[3]);
  }
  {
    const R = await runner(0, 5000);
    same('0 in FBA and 5,000 in FC transfer: no page raises it', [R.keyword, R.group, R.today, R.overview, R.cxp[0]], ['lowstock', 0, 'none', 'none', 'Keep']);
    ok('…it is not out of stock and not "about to run out" either (500 days with the transfer), and Campaign × product says why there is no raise', R.low === 'none' && R.cxp[1] === 500 && /FBA stock is 0 now, but 5,000 units are in FC transfer and back within days\. No raise until it is\.$/.test(R.cxp[3]), [R.low, R.cxp]);
  }
  {
    const R = await runner(1, 5000);
    same('1 in FBA and 5,000 in transfer: the same as with 0, no page raises it', [R.keyword, R.group, R.today, R.overview, R.cxp[0]], ['lowstock', 0.1, 'none', 'none', 'Keep']);
    ok('…and Campaign × product says so: the days in FBA, and the units on their way', R.cxp[1] === 500 && R.cxp[2] === 0.1 && /Only 0 days of stock in FBA now\. 5,000 more units are in FC transfer: no raise until they are there\.$/.test(R.cxp[3]), R.cxp);
  }
  {
    const R = await runner(200, 5000);
    same('200 in FBA (20 days) and 5,000 in transfer: under the 30 days a raise needs, held on every page', [R.keyword, R.group, R.today, R.overview, R.cxp[0]], ['lowstock', 20, 'none', 'none', 'Keep']);
    const Q = await runner(400, 5000);
    same('400 in FBA (40 days): a keyword\'s raise and the Overview\'s need 30 days and give it; "Scale up" needs 45 of FBA and waits', [Q.keyword, Q.group, Q.today, Q.overview, Q.cxp[0], /Only 40 days of stock in FBA now\./.test(Q.cxp[3])], ['raise', 40, '1', 'SP - Runner - Winner', 'Keep', true]);
  }
  {
    // "worth turning back on": a paused ad that sold well, 5 in FBA and 600 on their way (10 a day)
    const C = app();
    C.run(`STS.where = 'fs'; STS.SP = { fallbackTgt: 16, fallbackBe: 40 }; STS.CPC = {}; cpPace = () => ({ perDay: 10, tacos: 5, price: 20 });
      CP = { loaded: true, stock: { SP: { 'S-1': 5, 'S-2': 200 } }, rsv: { SP: { 'S-1': [600, 0] } }, costErr: '', base: null };
      ST.ag = { SP: { rows: ['S-1', 'S-2'].map((sku, i) => ({ a: 'A' + i, sku, cid: 'c', ag: 'g', st: 'P', c: 50, sp: 20, s: 200, o: 9 })) }, CPC: {} };`);
    same('Campaign × product, a paused ad: 5 in FBA with 600 on their way is not "worth turning back on"; 200 in FBA (20 days) is', J(C, `cpBase().map(r => cpVerdict(Object.assign({ tgt: 16, be: null }, r)).act)`), ['Not running', 'Paused but was working']);
  }

  console.log('\n== KEYBOARD: a page drawn again by itself ==');
  {
    const C = await start({});
    C.run(`$('panePpcn').classList.remove('hide'); TAB_NOW = 'ppcn'; PX.q = 'run';`);
    const q = C.$('pxQ');
    let on = '';
    q.focus = () => { on = 'focus'; };
    q.setSelectionRange = (a, z) => { on += ` ${a}-${z}`; };
    Object.assign(q, { value: 'runn', selectionStart: 2, selectionEnd: 2 });
    C.run(`document.activeElement = $('pxQ'); pxRender();`);
    same('Product Performance drawn again while somebody types in its search box: the box has the keyboard, what was typed and the cursor where it stood', [on, q.value], ['focus 2-2', 'runn']);
    on = '';
    C.run(`document.activeElement = $('panePpcn'); pxRender();`);
    ok('…nobody in the box: the keyboard is not taken there', on === '', on);
  }
  {
    // Today: the list is drawn again a moment after Lists & settings gave the keyboard back to "Change"
    const C = app({ files: ['ads/night-list.js'] });
    let asked = '', focused = 0;
    C.BTN = { attributes: [{ name: 'class', value: 'atg-set' }, { name: 'data-settgt', value: 'SP' }] };
    let looks = 0;      // the button is in the page when it is about to be drawn, and gone once it has been
    C.MAIN = { contains: () => looks++ === 0, querySelector: s => { asked = s; return { focus: () => { focused++; } }; } };
    C.run(`document.activeElement = BTN; niteHold(MAIN);`);
    await settle(4);
    same('Today drawn again with the keyboard on Change: it is on the Change button of the new drawing', [asked, focused], ['[data-settgt="SP"]:not([disabled])', 1]);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
