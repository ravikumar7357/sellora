/* OUR OWN TEST (never touched by the sync): ONE ACoS STANDARD, WHAT A SEPARATE CHECK OF ITS FIGURES FOUND (24 Dec 2026), over the real files
 * in the stand-in page of ads-today-test.js. Each part fails without its fix.
 *   1. Lists & settings, opened by "Change": two people saving at nearly the same time keep each other's words, limits and targets; a read or
 *      a write that fails changes nothing and says so; what a colleague saved is read again on opening, and with new nightly figures
 *   2. an ACoS exactly on the target, or exactly on three quarters of it, is good: never too high for the computer's 14.000000000000002
 *   3. no raise from just under the target: Inventory Guard's Overstock (+15%); nothing rises above the brand's own target
 *   4. a SKU at 0 with units in FC transfer is not out of stock: Campaign × product, the Out of stock chip, Product Performance
 *   5. the words when only one brand has a target; the Overview's Excel shows the target its verdict goes by
 *   6. the shared targets cannot be read: an old copy in this browser is never shown as the brand's target, and the page says why
 *   node tests/ads-target-safe-test.js */
'use strict';
const { app, settle, strip, STOCK, start, J } = require('./ads-today-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const clone = x => JSON.parse(JSON.stringify(x));
const un = h => String(h).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/* ---------- the window: its fields hold what was drawn in them, as a browser's do ---------- */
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
const ONE = { fallbackTgt: 24, fallbackBe: 40, brandTerms: ['ridhi'], productWords: ['runner'], blocked: ['cheap', 'free'], competitors: ['solino'], ig: { win: 14, low: 7, watch: 14 }, later: 'a field of a newer page' };
const P = 'adsSettings/SP';
// one person's page over the shared documents, with the lists read
async function person(store, o) {
  const C = fields(app(Object.assign({ store }, o || {})));
  C.run(`renderSt = () => {}; atgRedraw = () => {}; staRedrawAds = () => {};`);
  await C.run('atgLoad()');
  return C;
}
const open = async C => { C.run(`staSetOpen('SP', 'tgt')`); await settle(4); };
const save = async C => { await C.run('staSetOk()'); await settle(4); };
const note = C => strip(C.$('stSetNote').innerHTML || C.$('stSetNote').textContent), shut = C => C.$('stSet').classList.contains('hide');

(async () => {
  console.log('== 0. an empty break-even box says so ==');
  {
    const docs = { [P]: Object.assign(clone(ONE), { fallbackBe: null }) }, A = await person(docs), say = () => { A.run('staSetBeSay()'); return A.$('stSetBeNot').classList.contains('hide') ? '' : strip(A.$('stSetBeNot').innerHTML); };
    await open(A);
    same('empty: not set, in orange, and what is used', [strip(A.$('stSetBeNot').innerHTML), /class="atg-nobe">Break-even not set\./.test(A.$('stSetBeNot').innerHTML)], ['Break-even not set. 44% is used until it is typed in: the target + 20 points.', true]);
    A.$('stSetTgt').value = '18';
    same('…it follows the target picked', say(), 'Break-even not set. 38% is used until it is typed in: the target + 20 points.');
    A.$('stSetBe').value = '35';
    same('…and goes as soon as one is typed', say(), '');
    A.$('stSetBe').value = '';
    A.$('stSetTgt').value = '';
    same('…no target either: nothing is judged, nothing is said', say(), '');
    A.$('stSetTgt').value = '18';
    await save(A);
    same('an empty box is saved empty, never filled in', [docs[P].fallbackTgt, docs[P].fallbackBe], [18, null]);
  }

  console.log('== 1. the lists: nobody\'s save undoes another\'s ==');
  {
    const docs = { [P]: clone(ONE) }, A = await person(docs), B = await person(docs);
    await open(A);
    await open(B);
    // both windows are open on the same lists; B saves words and an Inventory Guard limit, then A only a target
    B.$('stSetBlock').value = 'cheap\nfree\nplastic';
    B.$('stSetBrand').value = 'ridhi\nridhi home';
    B.$('igSetLow').value = '10';
    await save(B);
    A.$('stSetTgt').value = '18';
    await save(A);
    const d = docs[P];
    ok('the target of the one is saved', d.fallbackTgt === 18 && shut(A), d);
    same('…and the words and the limit the other saved meanwhile stay', [d.blocked, d.brandTerms, d.ig.low], [['cheap', 'free', 'plastic'], ['ridhi', 'ridhi home'], 10]);
    same('…and everything nobody touched: break-even, other words, other limits, a field this page does not know', [d.fallbackBe, d.productWords, d.competitors, d.ig.win, d.later], [40, ['runner'], ['solino'], 14, 'a field of a newer page']);
    same('…and the page of the one now goes by all of it', J(A, '[STS.SP.fallbackTgt, STS.SP.blocked.length, STS.SP.ig.low]'), [18, 3, 10]);
  }
  {
    const docs = { [P]: clone(ONE) }, A = await person(docs), B = await person(docs);
    await open(A);
    await open(B);
    A.$('stSetBlock').value = 'free\nused';             // "cheap" taken out, "used" added
    B.$('stSetBlock').value = 'cheap\nfree\nplastic';   // "plastic" added
    await Promise.all([B.run('staSetOk()')]);
    await save(A);
    same('the same list changed by both: every word added, the one taken out gone', [...docs[P].blocked].sort(), ['free', 'plastic', 'used']);
  }
  {
    // pressed at the same moment: the database runs the second one again on what the first wrote (Firestore's transaction)
    const docs = { [P]: clone(ONE) };
    let ver = 0;
    const tx = async (db, fn) => {
      for (let i = 0; i < 5; i++) {
        const at = ver, later = [];
        await fn({ get: async r => { const v = docs[r.path] === undefined ? undefined : clone(docs[r.path]); await new Promise(r2 => setTimeout(r2, 5)); return { exists: () => v !== undefined, data: () => v }; }, set: (r, v) => later.push([r.path, clone(v)]) });
        if (at !== ver) continue;
        ver++;
        later.forEach(([p, v]) => { docs[p] = v; });
        return;
      }
      throw new Error('too busy');
    };
    const A = await person(docs, { globals: { runTransaction: tx } }), B = await person(docs, { globals: { runTransaction: tx } });
    await open(A);
    await open(B);
    A.$('stSetTgt').value = '18';
    B.$('stSetComp').value = 'solino\nbenson';
    await Promise.all([A.run('staSetOk()'), B.run('staSetOk()')]);
    same('both pressed Save at the same moment: both are kept', [docs[P].fallbackTgt, docs[P].competitors, docs[P].blocked], [18, ['solino', 'benson'], ['cheap', 'free']]);
  }
  {
    const docs = { [P]: clone(ONE) }, A = await person(docs), B = await person(docs);
    await open(A);
    await open(B);
    B.$('stSetTgt').value = '30';
    await save(B);
    A.$('stSetBe').value = '27';                        // above the 24 this window shows, under the 30 just saved
    await save(A);
    ok('two halves that no longer fit (a break-even under the other\'s new target): not saved, and said', docs[P].fallbackBe === 40 && docs[P].fallbackTgt === 30 && !shut(A) && /Somebody else changed the target.*Nothing changed/.test(note(A)), [docs[P], note(A)]);
  }
  {
    // the read inside the save fails; then the write
    const docs = { [P]: clone(ONE) };
    let how = '';
    const tx = async (db, fn) => { const later = []; await fn({ get: async r => { if (how === 'read') throw Object.assign(new Error('The network is down'), { code: 'unavailable' }); return { exists: () => true, data: () => clone(docs[r.path]) }; }, set: (r, v) => later.push([r.path, v]) }); if (how === 'write') throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); later.forEach(([p, v]) => { docs[p] = clone(v); }); };
    const A = await person(docs, { globals: { runTransaction: tx, saveErrWords: e => 'Not saved: ' + e.message + '.' } });
    for (const w of ['read', 'write']) {
      how = '';
      await open(A);
      docs[P].blocked = ['cheap', 'free', 'by a colleague'];
      A.$('stSetTgt').value = '18';
      how = w;
      await save(A);
      ok(`the ${w} of the save fails: nothing is written, the window stays with what was typed, and it is said`, docs[P].fallbackTgt === 24 && docs[P].blocked.length === 3 && !shut(A) && A.$('stSetTgt').value === '18' && /Not saved.*Nothing changed/.test(note(A)), [docs[P], note(A)]);
      ok('…and the page still goes by the saved target', A.run('atgOf("SP").high') === 24);
    }
    how = '';
    await save(A);
    ok('…pressed again when it works: saved, the colleague\'s word with it', docs[P].fallbackTgt === 18 && docs[P].blocked.includes('by a colleague') && shut(A), docs[P]);
  }
  {
    // opened a while after the lists were read
    const docs = { [P]: clone(ONE) }, A = await person(docs);
    docs[P] = Object.assign(clone(ONE), { fallbackTgt: 30, blocked: ['cheap', 'free', 'plastic'] });
    A.run(`staSetOpen('SP', 'tgt')`);
    await settle(4);
    ok('Change shows what a colleague saved since this page was opened', A.$('stSetTgt').value === '30' && /plastic/.test(A.$('stSetBlock').value), [A.$('stSetTgt').value, A.$('stSetBlock').value]);
    ok('…and the page goes by it', A.run('atgOf("SP").high') === 30 && A.run('STS.stamp') > 0);
    A.run(`$('stSet').classList.add('hide')`);
    docs[P].fallbackTgt = 28;
    A.run(`staSetOpen('SP', 'tgt')`);
    A.$('stSetComp').value = 'solino\nbenson';          // typed before the read is back
    await settle(4);
    ok('something typed already: the window is not drawn again under the person\'s hands', /benson/.test(A.$('stSetComp').value) && A.$('stSetTgt').value === '30', [A.$('stSetComp').value, A.$('stSetTgt').value]);
    await save(A);
    same('…and the save keeps the colleague\'s newer target', [docs[P].fallbackTgt, docs[P].competitors], [28, ['solino', 'benson']]);
  }
  {
    // new nightly figures: the lists are read again with them; a read that fails keeps the lists the page has
    let down = false;
    const docs = { [P]: clone(ONE) }, reads = [];
    const get = async r => { reads.push(r.path); if (down) throw new Error('The network is down'); const v = docs[r.path]; return { exists: () => v !== undefined, data: () => clone(v) }; };
    const A = await person(docs, { globals: { getDoc: get } });
    await A.run('staLoad()');
    await settle(20);
    docs[P].fallbackTgt = 18;
    const again = async () => { reads.length = 0; A.run('ST.loaded = false; ST.extra = false; STS.at = Date.now() - 3600000;'); await A.run('staLoad()'); await settle(20); return reads.includes(P); };
    down = true;
    ok('new nightly figures, the lists cannot be read: the page keeps the ones it has, still the shared ones', await again() && A.run('atgOf("SP").high') === 24 && A.run('STS.where') === 'fs', [A.run('atgOf("SP").high'), A.run('STS.where')]);
    down = false;
    ok('…read again with the next ones: the target a colleague saved counts', await again() && A.run('atgOf("SP").high') === 18, A.run('atgOf("SP").high'));
  }
  {
    // never saved before, and lists kept in this browser because the shared ones are refused
    const docs = {}, A = await person(docs);
    await open(A);
    A.$('stSetTgt').value = '18';
    await save(A);
    ok('no lists saved yet: the first save makes them, target and all', docs[P] && docs[P].fallbackTgt === 18 && Array.isArray(docs[P].brandTerms), docs);
    const no = async () => { throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); }, D = {}, L = await person(D, { globals: { getDoc: no, runTransaction: no } });
    await open(L);
    L.$('stSetTgt').value = '18';
    await save(L);
    ok('the shared lists refused: kept in this browser, nothing written to the shared ones, and no page judges by it', !D[P] && /"fallbackTgt":18/.test(L.ls.staSettings) && L.run('atgOf("SP").set') === false && shut(L), [D, note(L)]);
  }

  console.log('\n== 2. exactly on the target ==');
  {
    const C = app();
    const bad = J(C, `(() => { const out = []; for (let t = 1; t <= 60; t++) for (const s of [100, 300, 700, 1000, 1700, 2000, 2300, 3700]) {
      const b = atgAt(t), on = s * t / 100, low = s * b.low / 100;
      if (atgIs(on / s * 100, b) !== 'in') out.push([t, s, 'top']);
      if (atgIs(low / s * 100, b) !== 'in') out.push([t, s, 'low']);
    } return out; })()`);
    same('every target from 1 to 60%, spend exactly on it and exactly on three quarters of it: good', bad, []);
    same('$280 on $2,000 with a target of 14%; $2 more is still 14.1% and too high', J(C, `[280, 282].map(x => atgIs(x / 2000 * 100, atgAt(14)))`), ['in', 'high']);
    C.run(`STS.where = 'fs'; STS.SP = { fallbackTgt: 14, fallbackBe: 40 }`);
    same('Product Performance: exactly on the target is not over it', J(C, `[280, 300].map(sp => pxAcosHigh({ spend: sp, adSales: 2000, acos: sp / 2000 * 100 }, 'SP'))`), [false, true]);
  }

  console.log('\n== 3. no raise from just under the target ==');
  {
    const C = app();
    C.run(`STS.where = 'fs'; STS.SP = { fallbackTgt: 16, fallbackBe: 40 }; STS.CPC = {}; STS.stamp = 9;`);
    const up = (acos, tgt) => J(C, `igBidRows({ asin: 'A1', acos7: ${acos}, tgt: ${tgt ? `{ tgt: ${tgt} }` : `staTgtOf('SP', 'A1')`}, ads: [{ ag: 'g1', st: 'E' }] },
      { kw: new Map([['g1|runner|exact', { ag: 'g1', cid: 'c1', st: 'ENABLED', bid: 1, id: 'k1' }]]), tg: new Map(), ag: { g1: ['c1', 'ag', 1, 'ENABLED'] }, cp: { c1: ['C', 'ENABLED'] } }, 0.15, null, null, 'SP')`).length;
    same('Overstock, target 16%: 11.9% may rise; 12%, 15.99% and 16% may not', [11.9, 12, 15.99, 16, 20].map(a => up(a)), [1, 0, 0, 0, 0]);
    same('…asked for a looser target, 32%: not above the brand\'s 16% either; for a stricter one, 10%: under 7.5% only', [up(14, 32), up(11, 32), up(9, 10), up(7, 10)], [0, 1, 0, 1]);
    // Search Term Analysis: one target for every product of the brand, and the looser limit of the brand's own name
    const verdict = (acos, tgt, brandTerm) => J(C, `(() => { const g = { brand: 'SP', kw: 'kitchen towels', ai: { types: new Set() }, c: 200, sp: 100, s: ${100 / acos * 100}, o: 20, acos: ${acos}, ln: { tgt: ${tgt}, be: ${tgt * 1.5}, cover: 90 }, ent: { bid: 1 }, cpc: 1, rate: { p: 0.05 } };
      staTgtVerdict(g, {}, { isBrand: () => ${!!brandTerm}, brandOrders: new Map() }); return [g.cat, g.next, g.hold]; })()`);
    same('a keyword at 14%, its brand 16%: over three quarters of the target, no raise, and why', verdict(14, 16), ['', null, 'Selling within target']);
    same('…at 11%: a raise, as before', verdict(11, 16).slice(0, 2), ['scale', 'raise']);
    same('…at 20%, over the target and under the break-even: none', verdict(20, 16).slice(0, 2), ['', null]);
    same('…your own brand name\'s searches keep their looser limit on that page', verdict(20, 32, true).slice(0, 2), ['scale', 'raise']);
    C.run(`STS.SP = { fallbackTgt: 24, fallbackBe: 40 }`);
    same('Today, target 24%: a term to add as its own keyword at 20% stays, at 30% it does not; a raise at 20% does not, at 18% it does', J(C, `[{ scaleKind: 'exact', acos: 20 }, { scaleKind: 'exact', acos: 30 }, { scaleKind: 'raise', acos: 20 }, { scaleKind: 'raise', acos: 18 }].map(r => tdyOverTgt(Object.assign({ brand: 'SP' }, r)))`), [false, true, true, false]);
  }

  console.log('\n== 4. units in FC transfer ==');
  {
    const C = app();
    C.run(`STS.where = 'fs'; STS.SP = { fallbackTgt: 16, fallbackBe: 40 }; STS.CPC = {};`);
    const v = r => J(C, `(r => { const x = cpVerdict(r); return [x.act, x.why]; })(${JSON.stringify(Object.assign({ brand: 'SP', st: 'E', stock: 0, fc: 0, cover: 0, sp: 100, s: 1000, o: 20, c: 200, be: null, tgt: 16 }, r))})`);
    ok('Campaign × product: nothing in FBA and nothing in transfer: pause', v({})[0] === 'Pause — no stock');
    ok('…254 units in transfer: not paused, not scaled, and said', v({ fc: 254, cover: 60 })[0] === 'Keep' && /254 units are in FC transfer/.test(v({ fc: 254, cover: 60 })[1]), v({ fc: 254, cover: 60 }));
    ok('…and an ACoS over the target there is still said', v({ fc: 254, cover: 60, sp: 300 })[0] === 'Lower bids', v({ fc: 254, cover: 60, sp: 300 }));
    ok('…a few units in transfer: low stock', /low stock/.test(v({ fc: 3, cover: 2 })[0]), v({ fc: 3, cover: 2 }));
    ok('…the transfer not known: pause as before, and it says to check first', v({ fc: null })[0] === 'Pause — no stock' && /FC transfer is not known/.test(v({ fc: null })[1]));
    same('the Out of stock chip', J(C, `[{ st: 0, fc: 0, days: 0 }, { st: 0, fc: 40, days: 30 }, { st: 0, fc: null, days: 0 }, { st: 5, fc: 0, days: 9 }].map(s => [staStockOk(s, 'oos'), staStockOk(s, 'low')])`), [[true, true], [false, false], [true, true], [false, true]]);
    // the rows themselves: the SKU's own transfer, and the days it covers
    C.run(`cpPace = () => ({ perDay: 2, tacos: 5, price: 20 }); CP = { loaded: true, stock: { SP: { 'S-1': 0, 'S-2': 0, 'S-3': 10 } }, rsv: { SP: { 'S-1': [40, 0] } }, base: null };
      ST.ag = { SP: { rows: ['S-1', 'S-2', 'S-3'].map((sku, i) => ({ a: 'A' + i, sku, cid: 'c', ag: 'g', st: 'E', c: 50, sp: 20, s: 200, o: 9 })) }, CPC: {} };`);
    same('…each row\'s own stock, transfer and days', J(C, `cpBase().map(r => [r.sku, r.stock, r.fc, r.cover])`), [['S-1', 0, 40, 20], ['S-2', 0, 0, 0], ['S-3', 10, 0, 5]]);
  }
  {
    const row = (sku, asin, qty) => ({ sku, asin, qty }), C = app({ store: { 'stock/SP': { m: {}, rsv: { 'S-1': [40, 0] } }, 'stock/CPC': { m: {} } } });
    C.run(`HEALTH = { SP: { rows: ${JSON.stringify([row('S-1', 'A1', 0), row('S-2', 'A2', 0), row('S-3', 'A3', 7)])} }, CPC: { rows: [] } }; PW_QTY = null; pxQuickU = (a, p) => (p.n5 ? 0 : 30); pxPlan = (lo, hi) => ({ lo, hi, n5: Date.parse(hi) - Date.parse(lo) < 6 * 864e5 });`);
    const out = () => C.run(`pxStockOf({ asins: ['A1', 'A2', 'A3'] }).out`);
    ok('Product Performance: before the transfer is known, both sizes at 0 count', out() === 2, out());
    await C.run('pwFcLoad()');
    ok('…40 units of one in transfer: only the other is out of stock', out() === 1 && J(C, `['A1', 'A2', 'A3'].map(pwOut)`).join() === 'false,true,false', out());
  }

  console.log('\n== 5. the words and the Excel file ==');
  {
    const C = app();
    C.run(`STS.where = 'fs'; STS.SP = { fallbackTgt: 14, fallbackBe: 40 }; STS.CPC = {};`);
    same('only one brand has a target: the other is named with what it was judged by', [C.run(`atgEach(['SP', 'CPC'])`), C.run(`atgEach(['SP'])`), C.run(`atgEach(['CPC'])`)], ['Ridhi 14%, Cotton Print Club 35%, none saved', 'Ridhi 14%', '']);
  }
  {
    // the Overview's Excel (the file itself: xl-overview-weekly-ppcn-test.js): the column holds the brand's target, whatever a row may bring of its own
    const C = app(), src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app', 'ads', 'ads-health.js'), 'utf8');
    const get = h => { const m = new RegExp(`\\['${h}', 'pct', (r => \\(.*?\\))\\],`).exec(src); return m && m[1]; };
    C.run(`STS.where = 'fs'; STS.SP = { fallbackTgt: 14, fallbackBe: 40 }; STS.CPC = {};`);
    same('the Overview\'s Excel: the target its verdict goes by', J(C, `[{ brand: 'SP', be: 40, tgt: 32 }, { brand: 'SP' }, { brand: 'CPC' }].map(r => (${get('Target ACoS')})(r))`), [14, 14, null]);
    ok('…and no column from a unit cost', !get('Target ACoS from unit costs') && !get('Break-even ACoS'));
  }

  console.log('\n== 6. the shared targets cannot be read ==');
  for (const [code, words] of [['permission-denied', 'Your account can\'t see the brands\' target ACoS, so 25 to 35% counts as good'], ['unavailable', 'The saved targets could not be read just now, so 25 to 35% counts as good']]) {
    // an old copy of the lists in this browser, with other targets than the shared ones
    const no = async () => { throw Object.assign(new Error(code), { code }); }, ls = { staSettings: JSON.stringify({ SP: { fallbackTgt: 30, fallbackBe: 50, blocked: ['mine'] }, CPC: { fallbackTgt: 45, fallbackBe: 60 } }) };
    const C = await person({ [P]: clone(ONE) }, { globals: { getDoc: no, runTransaction: no }, ls });
    same(code + ': an old copy in this browser is not the brand\'s target', J(C, `[atgOf('SP'), staTgtOf('CPC', 'A1')]`), [{ low: 25, high: 35, set: false }, null]);
    same('…and it is said, on every page the same', [strip(C.run(`atgLine(['SP', 'CPC'])`)), strip(C.run(`atgLine(atgSetOnly(['SP']))`))], [words, words]);
    C.run(`staTgtWarn('stTgtWarn', ['SP', 'CPC'], '')`);
    ok('…never as "no target ACoS: set one"', C.$('stTgtWarn').innerHTML === '' && C.$('stTgtWarn').classList.contains('hide'));
    await open(C);
    ok('…Lists & settings still shows that copy, and says it is this browser\'s alone', C.$('stSetTgt').value === '30' && /could not be read.*stays in this browser/.test(note(C)), note(C));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
