/* OUR OWN TEST (never touched by the sync): ONE PRODUCT AD IN THE BULK FILE (26 Dec 2026, ads/ad-ids.js), without a browser, over the real files and the made-up accounts of
 * tests/ads-today-test.js and tests/inv-guard-test.js. The same in a real browser: sellora-ads-ad-ids-chrome-test.js.
 *   LIST   Amazon's Ad IDs: exactly one ad by brand, campaign, ad group and SKU, or none and why; no list, a brand missing or an old one: as if there were none;
 *   OFF    without the list Today and Inventory Guard are what they were, to the letter;
 *   TODAY  the ads of a product out of stock in a campaign with other products go in the file, one row each; what stays out, and why; Done keeps those;
 *   FILE   review list → file → the same row again → seen at Amazon → the undo file, which turns the very same ad on again; the other changes of a shared ad group go on;
 *   GUARD  Inventory Guard: its cards, its details and Back in stock, for each ad; a SKU whose own stock is not known, or a launch campaign, never goes in as a pause;
 *   NIGHT  the server's own run of the page counts the same.
 *   node tests/ads-ad-ids-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const T = require('./ads-today-test.js'), G = require('./inv-guard-test.js');
const { start, press, settle, strip, STOCK, richer, J, app } = T;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra) || '').slice(0, 900) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), [a, b]);
const clone = x => JSON.parse(JSON.stringify(x)), H = 3600000, ago = h => new Date(Date.now() - h * H).toISOString();
const APP = path.join(__dirname, '..', 'src', 'app');

/* NAP-01 is out of stock and shares its campaigns, c2 and c5, with RUN-01, which is not; OLD-01 is alone in campaign c8. */
function shop() {
  const store = clone(STOCK), cache = richer(), rows = cache.adGroup.d.SP.rows;
  const nap = rows.find(x => x.sku === 'NAP-01');
  rows.push(Object.assign({}, nap, { sku: 'RUN-01', a: 'B0RUNNER01' }), Object.assign({}, nap, { ag: 'a5', cid: 'c5' }));
  cache.adGroup.d.SP.stAt = ago(20);
  return { store, cache };
}
// The list as the server keeps it: every ad of the account, numbered.
const listOf = (cache, at) => ({ v: 1, at: at || ago(2), err: {}, d: Object.fromEntries(['SP', 'CPC'].map((b, i) => [b, { at: at || ago(2), n: {}, ad: ((cache.adGroup.d[b] || {}).rows || []).map((r, n) => [`${i + 4}00000000000${String(n).padStart(3, '0')}`, String(r.ag), String(r.cid), r.sku, r.st === 'a' ? 'P' : 'E']) }])) });
const shared = store => ({ getDocs: async () => ({ docs: Object.keys(store).filter(k => k.startsWith('adsActions/')).map(k => ({ id: k.slice(11), data: () => clone(store[k]) })) }) });
const items = store => Object.entries(store).filter(([k]) => k.startsWith('adsActions/')).map(([k, v]) => Object.assign({ id: k.slice(11) }, v));
const visit = (o, more) => start(Object.assign({ store: o.store, cache: o.cache, globals: shared(o.store) }, more || {}));
const oos = async C => JSON.parse(await C.run(`tdyChanges(TDY.T.list.find(a => a.id === 'oosSpend')).then(x => JSON.stringify({ go: x.go.map(y => ({ act: y.it.stock.act, sku: y.it.stock.sku, cid: y.it.cid, ag: y.it.ag, row: staRlBulk(y.it).row })), no: x.no, by: x.by.map(y => [y.stock.act, y.stock.sku, y.cid]) }))`));
const card = C => { C.run('TDY.all = true; renderToday()'); return strip(C.els.tdyMain.innerHTML.split(/(?=<article )|(?=<div class="tdy-row")/).find(x => x.includes('data-tdy="oosSpend"')) || ''); };

(async () => {
  console.log('== LIST ==');
  {
    const C = app({ cache: { adIds: { at: ago(1), d: { SP: { at: ago(1), ad: [['41', 'g1', 'c1', 'A-1', 'E'], ['42', 'g1', 'c1', 'A-2', 'P'], ['43', 'g2', 'c1', 'A-1', 'E'], ['44', 'g3', 'c2', 'B', 'E'], ['45', 'g3', 'c2', 'B', 'P'], ['4X', 'g4', 'c2', 'C', 'E']] } } } } });
    const of = (cid, ag, sku, act, b) => J(C, `aidOf('${b || 'SP'}', '${cid}', '${ag}', '${sku}', '${act || 'pause-ad'}')`);
    same('before it is read: no list', of('c1', 'g1', 'A-1'), null);
    await C.run('aidLoad()'); await C.run('aidLoad()'); await Promise.all([C.run('aidLoad()'), C.run('aidLoad()')]);
    same('read once a visit', C.asked.filter(x => x === 'adIds').length, 1);
    same('the same SKU in two ad groups: each its own', [of('c1', 'g1', 'A-1'), of('c1', 'g2', 'A-1')], [{ id: '41' }, { id: '43' }]);
    same('no such ad: another SKU, another case of it, its ad group under another campaign, nothing given',
      [of('c1', 'g1', 'A-3'), of('c1', 'g1', 'a-1'), of('c2', 'g1', 'A-1'), of('c1', '', 'A-1'), of('c1', 'g1', '')].map(x => x.no), Array(5).fill('Its Ad ID is not in Amazon\'s list: change it in Campaign Manager'));
    ok('two ads of one SKU in one ad group: neither is picked', /^Amazon lists this SKU more than once/.test(of('c2', 'g3', 'B').no) && !of('c2', 'g3', 'B').id);
    ok('an id that is no plain number is none', /does not read as a number/.test(of('c2', 'g4', 'C').no));
    same('a brand that is not in it: as before', of('c1', 'g1', 'A-1', 'pause-ad', 'CPC'), null);
    same('already so at Amazon, by a list newer than the on and off letters', [of('c1', 'g1', 'A-2').no, of('c1', 'g1', 'A-1', 'enable-ad').no, of('c1', 'g1', 'A-2', 'enable-ad')], ['Paused at Amazon since', 'Turned on at Amazon since', { id: '42' }]);
    C.run(`ST.ag = { SP: { rows: [], stAt: '${ago(0.5)}' } }`);
    same('…letters read after the list are believed instead', of('c1', 'g1', 'A-2'), { id: '42' });
    C.run(`AID.d.SP.at = '${ago(71)}'`);
    const y = of('c1', 'g1', 'A-1');
    C.run(`AID.d.SP.at = '${ago(73)}'`);
    same('71 hours old: used. 73 hours old, or without a time: as if it were off', [y, of('c1', 'g1', 'A-1'), J(C, `(AID.d.SP.at = '', aidOf('SP', 'c1', 'g1', 'A-1', 'pause-ad'))`)], [{ id: '41' }, null, null]);
    const late = app({ globals: { setTimeout: (f, ms) => (ms === 10000 ? setTimeout(f, 30) : ms > 9000 ? 0 : setTimeout(f, 0)) } });
    late.run('baCall = () => new Promise(r => { ANSWER = r; })');
    await late.run('aidLoad()');
    const before = J(late, `aidOf('SP', 'c1', 'g1', 'A-1', 'pause-ad')`);
    late.run(`ANSWER({ data: { d: { SP: { at: '${ago(1)}', ad: [['41', 'g1', 'c1', 'A-1', 'E']] } } } })`);
    await settle(5);
    same('one that does not answer holds no page longer than 10 seconds; an answer that comes later is used', [before, J(late, `aidOf('SP', 'c1', 'g1', 'A-1', 'pause-ad')`)], [null, { id: '41' }]);
    const F = app({ fail: true });
    await F.run('aidLoad()');
    same('a read that fails is no error, only no list', J(F, `aidOf('SP', 'c1', 'g1', 'A-1', 'pause-ad')`), null);
  }

  console.log('\n== OFF: as before ==');
  {
    const o = shop(), A = await visit(o), a = await oos(A), old = shop();
    old.cache.adIds = listOf(old.cache, ago(80));
    const B = await visit(old), b = await oos(B);
    ok('no list: the campaign that has only such ads, and the ads of the others are left out in the words of before', a.go.length === 1 && a.go[0].act === 'pause-cp' && a.go[0].cid === 'c8' && a.no.length === 1
      && a.no[0][0] === 'The campaign has other products in stock: pause only these ads, in Campaign Manager (Amazon\'s file needs an Ad ID for that, which Sellora does not have yet)' && a.by.length === a.no[0][1] && a.by.every(x => x[0] === 'pause-ad' && x[1] === 'NAP-01'), a);
    ok('…the card too', /\b1 campaign ready to pause/.test(card(A)) && /left out: other products in the campaign are in stock, so pause these ads in Amazon/.test(card(A)), card(A));
    ok('a list that is too old: the same, to the letter', JSON.stringify(a) === JSON.stringify(b) && card(A) === card(B), [b, card(B)]);
  }

  console.log('\n== TODAY ==');
  const o = shop();
  o.cache.adIds = listOf(o.cache);
  const nap = o.cache.adIds.d.SP.ad.filter(r => r[3] === 'NAP-01'), C = await visit(o);
  C.els.tdyDlg.querySelector = () => ({ scrollTop: 0, focus() {} });
  C.run('FILED = []; staBulkFiles = async (pairs, tag) => { FILED.push({ tag, rows: pairs.map(p => p.row) }); }');
  {
    const x = await oos(C), ads = x.go.filter(y => y.act === 'pause-ad');
    ok('every ad of the product without stock goes in the file by its own Ad ID, and the whole campaign as before', nap.length >= 2 && ads.length === nap.length && x.go.length === nap.length + 1 && !x.no.length && !x.by.length
      && nap.every(r => ads.some(y => y.ag === r[1] && y.cid === r[2] && y.row['Ad ID'] === r[0])), [x, nap]);
    same('…the row: that ad, paused, and nothing else', ads[0].row, { Product: 'Sponsored Products', 'Campaign ID': ads[0].cid, Entity: 'Product Ad', Operation: 'Update', 'Ad Group ID': ads[0].ag, 'Ad ID': ads[0].row['Ad ID'], State: 'paused' });
    ok('…no ad of a product that has stock', x.go.every(y => y.sku !== 'RUN-01') && ads.every(y => y.sku === 'NAP-01'));
    ok('the card says campaigns and ads, and nothing is left out', new RegExp(`\\b1 campaign and ${nap.length} ads ready to pause`).test(card(C)) && !/left out/.test(card(C)) && /Add to bulk file/.test(card(C)), card(C));
    same('its title for one kind alone, and for one', J(C, `[{ n: 2, d: 0 }, { n: 1, d: 1 }, { n: 5, d: 5 }, { n: 3, d: 1 }].map(TDY_KINDS.oosSpend.r)`), ['2 campaigns ready to pause', '1 ad ready to pause', '5 ads ready to pause', '2 campaigns and 1 ad ready to pause']);
  }
  {
    // each reason, on a page of its own
    const left = async (f, st) => { const z = shop(); z.cache.adIds = listOf(z.cache); f(z); const X = await visit(z); if (st) X.run(st); const r = await oos(X); return { ads: r.go.filter(y => y.act === 'pause-ad').map(y => y.ag), no: r.no, by: r.by.length, card: card(X) }; };
    const n = nap.length, one = nap[0];
    let r = await left(z => { z.cache.adIds.d.SP.ad = z.cache.adIds.d.SP.ad.filter(y => y[0] !== one[0]); });
    ok('one ad is not in the list: it stays out with that reason, and in what Done lists; the others go', r.ads.length === n - 1 && !r.ads.includes(one[1]) && r.no.join() === 'Its Ad ID is not in Amazon\'s list: change it in Campaign Manager,1' && r.by === 1
      && /1 of \d+ ads left out: its Ad ID is not in Amazon's list/.test(r.card), r);
    r = await left(z => z.cache.adIds.d.SP.ad.push(['499', one[1], one[2], 'NAP-01', 'P']));
    ok('…named twice: neither', r.ads.length === n - 1 && /more than once/.test(r.no[0][0]), r);
    r = await left(z => { z.cache.adIds.d.SP.ad.find(y => y[0] === one[0])[4] = 'P'; });
    ok('…paused at Amazon since', r.ads.length === n - 1 && r.no.join() === 'Paused at Amazon since,1', r);
    r = await left(z => { z.cache.adEntities.d.SP.cp[one[2]][1] = 'PAUSED'; });
    ok('…its campaign paused since', !r.ads.includes(one[1]) && r.no.some(y => y[0] === 'Paused at Amazon since'), r);
    r = await left(z => { z.cache.adEntities.d.SP.cp[one[2]][0] = 'Launch · napkins ranking'; });
    ok('…a launch campaign is left alone', !r.ads.includes(one[1]) && r.no.some(y => /^Launch/.test(y[0])), r);
    r = await left(z => { z.store['adsActions/a1'] = { v: 2, brand: 'SP', kind: 'stock', reason: 'stock', key: 'stk:pause-ad:' + one[1] + ':NAP-01', cid: one[2], ag: one[1], term: 'NAP-01', status: 'review', at: Date.now(), stock: { act: 'pause-ad', sku: 'NAP-01', asin: 'B0NAPKIN01' }, trail: [] }; });
    ok('…already in the review list', r.ads.length === n - 1 && !r.ads.includes(one[1]) && r.no.join() === 'already in the review list,1', r);
    r = await left(z => { z.store['adsActions/a1'] = { v: 2, brand: 'SP', kind: 'stock', reason: 'stock', key: 'stk:pause-cp:' + one[2], cid: one[2], ag: '', term: 'x', status: 'approved', at: Date.now(), stock: { act: 'pause-cp' }, trail: [] }; });
    ok('…its whole campaign is on the list to be paused', !r.ads.includes(one[1]) && r.no.some(y => y[0] === 'already in the review list'), r);
    const stock = m => `stockSnap = async b => ({ exists: () => true, data: () => ({ m: ${JSON.stringify(m)}, rsv: { 'NAP-01': [${m.fc || 0}, 0] }, at: { toDate: () => new Date() } }) })`;
    r = await left(() => {}, stock({ 'RUN-01': 9000, 'OLD-01': 0 }));
    ok('a SKU whose stock is not known is never paused', !r.ads.length && r.no.join() === 'The stock of this SKU is not known,' + n, r);
    r = await left(() => {}, stock({ 'RUN-01': 9000, 'OLD-01': 0, 'NAP-01': 3 }));
    ok('…nor one that has stock again', !r.ads.length && /^It has stock again/.test(r.no[0][0]), r);
    r = await left(() => {}, stock({ 'RUN-01': 9000, 'OLD-01': 0, 'NAP-01': 0, fc: 40 }));
    ok('…nor one with units between Amazon\'s warehouses', !r.ads.length && /units on their way back$/.test(r.no[0][0]), r);
    r = await left(z => { z.store['stock/SP'].at = ago(60); });
    ok('…nor on a stock figure over a day old', !r.ads.length && r.no.length === 1 && /was read over 24 hours ago/.test(r.no[0][0]) && r.by > 0, r);
    r = await left(z => { delete z.store['stock/SP'].rsv; });
    ok('…nor when no FC transfer is known at all', !r.ads.length && /units in FC transfer of Ridhi are not known/.test(r.no[0][0]), r);
  }

  console.log('\n== FILE: there and back ==');
  {
    press(C, 'tdyMain', '[data-tdyadd]', { tdyadd: 'oosSpend' }); await settle(80);
    const w = strip(C.els.tdyDlg.innerHTML);
    ok('the window lists each ad with its SKU and campaign, ticked', new RegExp(`${nap.length + 1} of ${nap.length + 1} ticked`).test(w) && w.split('Pause product ad (stock)').length === nap.length + 1 && /Out of stock, and its ads still spend/.test(w) && !/Left out/.test(w), w.slice(0, 700));
    press(C, 'tdyDlg', '[data-tdyok]'); await settle(200);
    const mine = () => items(o.store).filter(x => x.stock && x.stock.act === 'pause-ad');
    ok('added: approved in the shared review list, each with its Ad ID', mine().length === nap.length && mine().every(x => x.status === 'approved' && nap.some(r => r[0] === x.stock.adId && r[1] === x.ag)), mine());
    C.run('staPreview()');
    const p = strip(C.els.stRlTable.innerHTML);
    ok('the preview shows the SKU and the Ad ID of each', nap.every(r => p.includes(`NAP-01 · Ad ID ${r[0]}`)) && /Product Ad Update/.test(p) && !/Can't go in the file/.test(p), p);
    await C.run('staDownload()'); await settle(80);
    const file = J(C, 'FILED.pop()'), rows = file.rows.filter(r => r.Entity === 'Product Ad');
    ok('the file holds them', rows.length === nap.length && rows.every(r => r.State === 'paused' && r.Operation === 'Update'), file);
    ok('…and each item keeps its row', mine().every(x => x.status === 'exported' && x.bulk['Ad ID'] === x.stock.adId && x.bulk.State === 'paused'));
    await C.run(`staUndoBatch(ST_RL.items.find(x => x.stock && x.stock.adId).batch)`);
    ok('no undo for what was never seen at Amazon', J(C, 'FILED.length') === 0);
    // the next visit: Amazon's nightly states say that one of them is paused
    const next = { store: o.store, cache: clone(o.cache) };
    next.cache.adGroup.d.SP.rows.find(x => x.sku === 'NAP-01' && String(x.ag) === nap[0][1]).st = 'a';
    delete next.cache.adIds;                                                             // (whatever became of the list since)
    const D = await visit(next);
    D.run('FILED = []; staBulkFiles = async (pairs, tag) => { FILED.push({ tag, rows: pairs.map(p => p.row) }); }');
    ok('seen at Amazon: that one is done, the others wait', mine().filter(x => x.status === 'done').map(x => x.ag).join() === nap[0][1] && mine().filter(x => x.status === 'exported').length === nap.length - 1, mine().map(x => [x.ag, x.status]));
    await D.run(`staUndoBatch(ST_RL.items.find(x => x.stock && x.stock.adId).batch)`); await settle(80);
    const undo = J(D, 'FILED.pop()');
    ok('Undo this file: the very same ad on again, by the number it was paused with', undo && undo.tag === 'UNDO' && undo.rows.length === 1 && undo.rows[0].State === 'enabled' && undo.rows[0]['Ad ID'] === nap[0][0] && undo.rows[0].Entity === 'Product Ad' && undo.rows[0]['Ad Group ID'] === nap[0][1], undo);
    ok('…and it is taken back in the list', mine().find(x => x.ag === nap[0][1]).status === 'undone');
    same('one without an Ad ID on record has no undo row, and one turned on is paused again', [J(D, `staUndoRow({ kind: 'stock', brand: 'SP', cid: 'c', ag: 'g', stock: { act: 'pause-ad', sku: 'X' } })`), J(D, `staUndoRow({ kind: 'stock', brand: 'SP', cid: 'c', ag: 'g', stock: { act: 'enable-ad', sku: 'X', adId: '7' } }).row.State`)],
      [{ skip: 'its Ad ID is not on record' }, 'paused']);
  }

  {
    // the ad group a2 holds NAP-01 (paused) and RUN-01 (it runs): what is done for RUN-01 there goes on
    const E = await visit({ store: clone(STOCK), cache: shop().cache }), at = 'cid: "c2", ag: "a2"';
    const clash = (stock, more) => J(E, `(ST_RL.items = [{ id: 'p', kind: 'stock', brand: 'SP', status: 'exported', ${at}, term: 'NAP-01', stock: ${JSON.stringify(stock)} }, { id: 'b', kind: 'bid', brand: 'SP', status: 'approved', ${at}, term: 'w', kw: 'w', mt: 'EXACT', bid: { from: 1, to: 1.2, dir: 'up' } }${more || ''}], staClashOf(ST_RL.items[1]))`);
    const ad = { act: 'pause-ad', sku: 'NAP-01', adId: '7' };
    same('a bid raised in the ad group of a paused ad: no clash while another product\'s ad runs in it', clash(ad), '');
    ok('…a clash when that one is paused too, or for a change from before the Ad IDs', /one pauses a product ad of the ad group/.test(clash(ad, `, { id: 'q', kind: 'stock', brand: 'SP', status: 'review', ${at}, term: 'RUN-01', stock: { act: 'pause-ad', sku: 'RUN-01', adId: '8' } }`)) && /one pauses a product ad/.test(clash({ act: 'pause-ad', sku: 'NAP-01' })));
    ok('…and two changes of the same ad always do', /both change the same product ad/.test(J(E, `(ST_RL.items = [{ id: 'p', kind: 'stock', brand: 'SP', status: 'approved', ${at}, stock: ${JSON.stringify(ad)} }, { id: 'q', kind: 'stock', brand: 'SP', status: 'approved', ${at}, stock: { act: 'enable-ad', sku: 'NAP-01', adId: '7' } }], staClashOf(ST_RL.items[0]))`)));
    // its campaign was paused after the upload: the letters say "campaign paused" and nothing of the ad; Amazon's list has the ad's own state
    const w = shop(), out = (id, h) => ({ v: 2, brand: 'SP', kind: 'stock', reason: 'stock', key: 'k' + id, cid: 'c2', ag: 'a2', term: 'NAP-01', status: 'exported', at: Date.now() - 50 * H, exportedAt: Date.now() - h * H, batch: 'f' + id, stock: { act: 'pause-ad', sku: 'NAP-01', asin: 'B0NAPKIN01', adId: id }, trail: [] });
    w.cache.adGroup.d.SP.rows.filter(x => x.ag === 'a2').forEach(x => { x.st = 'c'; });
    w.cache.adIds = { at: ago(2), d: { SP: { at: ago(2), ad: [['71', 'a2', 'c2', 'NAP-01', 'P'], ['72', 'a2', 'c2', 'NAP-02', 'E'], ['73', 'a2', 'c2', 'NAP-03', 'P']] } } };
    Object.assign(w.store, { 'adsActions/x1': out('71', 30), 'adsActions/x2': out('72', 30), 'adsActions/x3': out('73', 1) });
    const K = await visit(w);
    await K.run('aidLoad(true)'); await settle(60);
    same('seen in Amazon\'s list by its number; not one that still runs, nor in a list from before the file', ['x1', 'x2', 'x3'].map(k => w.store['adsActions/' + k].status), ['done', 'exported', 'exported']);
    const LC = fs.readFileSync(path.join(APP, 'listing', 'listing-content.js'), 'utf8');
    E.run(LC.slice(LC.indexOf('const LC_CRC'), LC.indexOf('};', LC.indexOf('const lcColName')) + 2));      // (the sheet's own writer: a zip that is not packed, so its text can be read)
    const xml = Buffer.from(J(E, `(() => { const r = igBulkRow({ kind: 'stock', cid: '300000000000000021', ag: '300000000000000022', stock: { act: 'pause-ad', sku: 'X', adId: '300000000000000023' } }).row; return Array.from(staXlsx('Sponsored Products Campaigns', [STA_BULK_COLS, STA_BULK_COLS.map(c => r[c] == null ? '' : r[c])])); })()`)).toString('utf8');
    ok('in the sheet the three numbers are text, every digit there', ['21', '22', '23'].every(n => new RegExp(`t="inlineStr"[^>]*><is><t[^>]*>3000000000000000${n}</t>`).test(xml)), xml.slice(xml.indexOf('<row r="2"'), xml.indexOf('<row r="2"') + 600));
  }

  console.log('\n== GUARD ==');
  {
    const page = async list => {
      const X = G.app();
      X.run(fs.readFileSync(path.join(APP, 'ads', 'ad-ids.js'), 'utf8'));
      G.fixture(X);
      X.baCall = async p => { if (p.cache === 'adIds' && list) return { ok: true, data: list }; throw new Error('nothing cached'); };
      await X.run('aidLoad()');
      X.run(`IG.brand = 'SP'; IG_M = (() => { PX_MEMO = new Map(); return igModel(igSources(), 'SP'); })(); FILED = []; staBulkFiles = async (pairs, tag) => { FILED.push(pairs.map(p => p.row)); }; SENT = []; staRlSave = async it => { SENT.push(it); };`);
      return X;
    };
    const at = '2026-12-02T18:00:00Z', ad = (n, ag, cid, sku, st) => ['80000000000' + n, ag, cid, sku, st || 'E'];
    const L = { at, d: { SP: { at, ad: [ad(1, 'AG1', 'CP1', 'S1'), ad(2, 'AG2', 'CP2', 'S2'), ad(3, 'AG2', 'CP2', 'S3', 'P'), ad(7, 'AG7', 'CP7', 'S7', 'P'), ad(12, 'AG1', 'CP1', 'S1B')] } } };
    const pick = `(k, sku) => { const c = IG_M.cards[k].find(x => x.rows.some(r => r.sku === sku)), r = c.rows.find(y => y.sku === sku && /-ad$/.test(y.act)); return { card: k, r, p: c.p }; }`;
    const Off = await page(null), On = await page(L);
    const off = 'A product ad needs its Ad ID in Amazon\'s bulk sheet, which Sellora\'s record does not hold yet: Apply, or pause it in Campaign Manager.';
    same('no list: the bulk file says what it said', [J(Off, `igBulkRow(igItem('SP', (${pick})('oos', 'S1').r, null, 'oos'))`), J(Off, `igChange((${pick})('oos', 'S1')).bulkSkip`), J(Off, `Object.keys(igItem('SP', (${pick})('oos', 'S1').r, null, 'oos').stock).filter(k => /id$/i.test(k))`)],
      [{ skip: off }, 'a product ad needs its Ad ID, which Sellora does not hold yet', []]);
    same('with it: out of stock and low cover paused, FC transfer and back in stock turned on', [['oos', 'S1'], ['low', 'S2'], ['fc', 'S3'], ['back', 'S7']].map(([k, s]) => J(On, `(r => [r['Ad ID'], r['Ad Group ID'], r['Campaign ID'], r.State])(igBulkRow(igItem('SP', (${pick})('${k}', '${s}').r, null, 'x')).row)`)),
      [['800000000001', 'AG1', 'CP1', 'paused'], ['800000000002', 'AG2', 'CP2', 'paused'], ['800000000003', 'AG2', 'CP2', 'enabled'], ['800000000007', 'AG7', 'CP7', 'enabled']]);
    same('its button counts such an ad in', J(On, `igChange((${pick})('oos', 'S1')).bulkSkip`), '');
    ok('one that is not in the list: out, with that reason', /not in Amazon's list/.test(J(On, `igBulkRow(igItem('SP', (${pick})('oos', 'S10').r, null, 'oos')).skip`)) && /not in Amazon's list/.test(J(On, `igChange((${pick})('oos', 'S10')).bulkSkip`)));
    same('one in a launch campaign stays out, also when a person ticks it', J(On, `igBulkRow(igItem('SP', (${pick})('oos', 'S9').r, null, 'oos'))`), { skip: 'Launch / ranking campaign: left alone' });
    On.run('ST_RL.items = []');
    const said = await On.run(`igBulk([(${pick})('oos', 'S1'), (${pick})('oos', 'S10')])`), kept = J(On, 'ST_RL.items');
    ok('the file from the card: the one row, and what was left out', /^1 row in the bulk file · 1 left out \([^)]*S10: Its Ad ID/.test(said) && J(On, 'FILED[0]').length === 1 && J(On, 'FILED[0][0]')['Ad ID'] === '800000000001', said);
    ok('…kept in the review list as downloaded, so it has its undo: the same ad on again', kept.length === 1 && kept[0].status === 'exported' && !!kept[0].batch && kept[0].bulk['Ad ID'] === '800000000001' && J(On, 'staUndoRow(ST_RL.items[0]).row').State === 'enabled' && J(On, 'staUndoRow(ST_RL.items[0]).row')['Ad ID'] === '800000000001', kept);
    await On.run(`igSend([(${pick})('oos', 'S1')])`);
    same('Send to review: the item has its Ad ID, so the file can be made there', J(On, 'SENT.pop().stock.adId'), '800000000001');
    // the same product under a second SKU that the stock does not know
    On.run(`ST_RL.items = []; ST.ag.SP.rows.push({ ag: 'AG1', cid: 'CP1', a: 'B0A1', sku: 'S1B', i: 5, c: 1, sp: 1, o: 0, s: 0, st: 'E' }); PX_MEMO = new Map(); IG_M = igModel(igSources(), 'SP');`);
    same('a SKU whose own stock is not known is never paused through the file, though the list has it', [J(On, `igBulkRow(igItem('SP', (${pick})('oos', 'S1B').r, null, 'oos'))`), J(On, `igBulkRow(igItem('SP', (${pick})('oos', 'S1').r, null, 'oos')).row['Ad ID']`)], [{ skip: 'The stock of this SKU is not known now' }, '800000000001']);
    On.run(`pkReviewItems = async l => { SENT.push(...l); return ''; }; igDrawerOpen('B0A1');`);
    await On.run(`PK.acts['dr:ig:B0A1'].review(PK.acts['dr:ig:B0A1'].list())`);
    same('from its details too', J(On, `SENT.filter(x => x.stock.act === 'pause-ad').map(x => [x.stock.sku, x.stock.adId || x.stock.noId])`), [['S1', '800000000001'], ['S1B', 'The stock of this SKU is not known now']]);
    same('one that was put on the list without its Ad ID does not get it afterwards', J(On, `igBulkRow({ kind: 'stock', brand: 'SP', cid: 'CP1', ag: 'AG1', stock: { act: 'pause-ad', sku: 'S1' } })`), { skip: 'It was put on the list without its Ad ID: remove it, then add it from Today or Inventory Guard' });
    {
      // S7 was paused in two ad groups; its product has 60 units, all of them under S7, none under S7B
      const B = await page({ at, d: { SP: { at, ad: L.d.SP.ad.concat([ad(8, 'AG8', 'CP8', 'S7', 'P'), ad(9, 'AG7', 'CP7', 'S7B', 'P')]) } } });
      const was = (id, ag, sku, act, status) => ({ id, kind: 'stock', brand: 'SP', status: status || 'done', at: 1000 + Number(id.slice(1)), cid: 'x', ag, reason: 'stock', key: id, stock: { act, asin: 'B0A7', sku, adId: '1' } });
      B.run(`ST.ag.SP.rows.push({ ag: 'AG8', cid: 'CP8', a: 'B0A7', sku: 'S7', i: 9, c: 1, sp: 1, o: 0, s: 0, st: 'a' }, { ag: 'AG7', cid: 'CP7', a: 'B0A7', sku: 'S7B', i: 9, c: 1, sp: 1, o: 0, s: 0, st: 'a' }); VI.data.stock.SP.m.S7B = 0; VI.data.stock.SP.rsv.S7B = [0, 0]; VI.data.stock.SP.skuOf.B0A7 = ['S7', 'S7B'];`);
      const back = l => { B.run(`ST_RL.items = ${JSON.stringify(l)}; PX_MEMO = new Map(); IG_M = igModel(igSources(), 'SP');`); return J(B, `(c => c ? c.rows.map(r => [r.ag, r.sku, r.tick, r.note]) : null)(IG_M.cards.back.find(x => x.p.asin === 'B0A7'))`); };
      const all = [was('i1', 'AG7', 'S7', 'pause-ad'), was('i2', 'AG8', 'S7', 'pause-ad'), was('i3', 'AG7', 'S7B', 'pause-ad')];
      same('Back in stock: both ads of the SKU that has stock are ticked, the one of the SKU without is not', back(all), [['AG7', 'S7', true, ''], ['AG8', 'S7', true, ''], ['AG7', 'S7B', false, 'This SKU has no stock of its own']]);
      const one = back(all.concat(was('i4', 'AG7', 'S7', 'enable-ad', 'exported')));
      ok('…one of them turned on: the other is still offered', !!one && one.some(r => r[0] === 'AG8' && r[1] === 'S7' && r[2]), one);
      const hand = l => l.map(x => Object.assign({}, x, { stock: Object.assign({}, x.stock, { adId: undefined }) }));
      same('…paused without an Ad ID (by hand): as it was, by the last change of the product', back(hand(all.concat(was('i4', 'AG7', 'S7', 'enable-ad')))), null);
    }
    On.run('igDemoSet(true)');
    same('the demo takes no real Ad ID', J(On, `Object.keys(igItem('SP', { act: 'pause-ad', sku: 'S1', cid: 'CP1', ag: 'AG1', known: true }, null, 'oos').stock).includes('adId')`), false);
  }

  console.log('\n== NIGHT ==');
  {
    const N = require('../scripts/night-run.js'), back = fs.readFileSync(path.join(__dirname, '..', '..', 'backend', 'src', 'modules', 'ads', 'timers', 'today.ts'), 'utf8');
    ok('the server\'s run of the page may read the list, on both sides', N.CACHES.test('adIds') && new RegExp((/TL_CACHE_OK = \/(.*)\/;/.exec(back) || [])[1] || '^$').test('adIds'));
  }

  {
    const { nightRun } = require('../scripts/night-run.js'), z = shop(), text = d => (d === undefined ? null : JSON.stringify(d));
    z.cache.adIds = listOf(z.cache);
    const ask = async (what, name) => { const d = z.store['stock/' + name]; return what === 'cache' ? text(z.cache[name]) : what === 'stock' ? text(d ? { ok: true, brand: name, at: d.at, m: d.m, rsv: d.rsv, n: 1 } : { ok: true, brand: name, none: true }) : what === 'doc' ? text(z.store[name]) : text([]); };
    const r = await nightRun({ front: path.join(__dirname, '..'), ask }), P = await visit(z), has = l => (l.find(x => x.i === 'oosSpend') || {}).c;
    const list = JSON.parse(P.run('JSON.stringify(tdyBrief(TDY.T))'));
    ok('the server\'s run of the page counts the same ads as the page', r.asked.includes('cache adIds') && has(list)[3] === nap.length && JSON.stringify(r.today).includes(JSON.stringify(has(list))), [has(list), r.asked.filter(x => /adIds/.test(x))]);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the check stopped: ' + (e.stack || e)); process.exit(1); });
