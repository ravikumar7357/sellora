/* OUR OWN TEST (never touched by the sync): DONE BY HAND (26 Dec 2026, step 2 of the plan "Sellora Advertising: final plan"), without a browser, over the real files and the made-up
 * account of tests/ads-today-test.js. The same in a real browser: sellora-ads-today-chrome-test.js.
 *   WINDOW   Done on Today: which actions have it, nothing ticked at first, the day, what is saved, and that none of it can go in the bulk file;
 *   SEEN     Amazon's record, kind by kind: what counts as the change (another bid the same way does), what does not;
 *   BACK     not in the record after 7 days: off again by itself, by nobody's name; Undo; a day before the record was read;
 *   LIST     the review list: its own button for changes that wait there, its words, its groups;
 *   AFTER    PPC History and the result, 14 days before against 14 days after, like a change from the file.
 *   node tests/ads-done-by-hand-test.js */
'use strict';
const T = require('./ads-today-test.js');
const { start, press, settle, strip, STOCK, richer, J, ids } = T;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), [a, b]);
const clone = x => JSON.parse(JSON.stringify(x)), DAY = 86400000;
// the shared review list: read from the made-up store
const shared = store => ({ getDocs: async () => ({ docs: Object.keys(store).filter(k => k.startsWith('adsActions/')).map(k => ({ id: k.slice(11), data: () => clone(store[k]) })) }) });
const items = store => Object.entries(store).filter(([k]) => k.startsWith('adsActions/')).map(([k, v]) => Object.assign({ id: k.slice(11) }, v));
const visit = (store, cache, more) => start(Object.assign({ store, cache: cache || richer(), globals: shared(store) }, more || {}));
const open = async (C, id) => { press(C, 'tdyMain', '[data-tdyhand]', { tdyhand: id }); await settle(80); return strip(C.els.tdyDlg.innerHTML); };
const tick = (C, i, on) => C.els.tdyDlg.on.change.forEach(f => f({ target: { closest: s => (s === '[data-tdytick]' ? { dataset: { tdytick: String(i) }, checked: on !== false } : null) } }));
const pickDay = (C, n) => C.els.tdyDlg.on.change.forEach(f => f({ target: { closest: s => (s === '[data-tdyday]' ? { value: String(n) } : null) } }));
const mark = async C => { press(C, 'tdyDlg', '[data-tdymark]'); await settle(200); return strip(C.els.tdyDlg.innerHTML); };
const cardOf = (C, id) => { C.run('TDY.all = true; renderToday()'); return C.els.tdyMain.innerHTML.split(/(?=<article )|(?=<div class="tdy-row")/).find(x => x.includes(`data-tdy="${id}"`)) || ''; };
const btn = (C, id) => (cardOf(C, id).match(/<button[^>]*data-tdyhand="[^"]*"[^>]*>[^<]*<\/button>/) || [''])[0];
// a record read after all that was done here
const later = () => new Date(Date.now() + 3600000).toISOString();
// the window's own scroll box, for the ticks
const stubDlg = C => { C.els.tdyDlg.querySelector = () => ({ scrollTop: 0, focus() {} }); };

(async () => {
  console.log('== WINDOW: Done on Today ==');
  const store = clone(STOCK), C = await visit(store);
  stubDlg(C);
  {
    ok('the review list is the shared one here', C.run('ST_RL.where') === 'fs');
    ok('Done stands on every action with something to change in Amazon', ids(C).every(id => /^<button type="button" class="tdy-soft" /.test(btn(C, id)) && />Done</.test(btn(C, id))), ids(C).map(id => btn(C, id)));
    ok('…its name says what it does', /aria-label="Done: tick what you changed in Amazon yourself\. Bids on 1 campaign"/.test(btn(C, 'lower')), btn(C, 'lower'));
    same('…and not where there is nothing to change in the ads', J(C, `['sup', 'oos', 'low'].map(k => tdyHandable({ K: TDY_KINDS[k] }))`), [false, false, false]);
    ok('…nor where nothing is ready', J(C, `[{ n: 0, m: 0, of: 2, d: 0, k: 2, w: 'x' }, { n: 1, m: 1, of: 2, d: 0, k: 1, w: 'x' }].map(c => tdyCanHand({ K: TDY_KINDS.lower, c }))`).join() === 'false,true'
      && C.run(`tdyCanHand({ K: TDY_KINDS.oosSpend, c: { n: 0 } }) && tdyCanHand({ K: TDY_KINDS.resume })`));
    const w = await open(C, 'burn');
    ok('its window asks what was changed, nothing ticked, today picked', /^What did you change in Amazon\? Check 15 search terms/.test(w) && /0 of 5 ticked/.test(w) && /<option value="0" selected>Today, /.test(C.els.tdyDlg.innerHTML) && /id="tdyDlgOk" data-tdymark="1" disabled/.test(C.els.tdyDlg.innerHTML), w.slice(0, 200));
    ok('…in plain words, and no amount is spoken of where there is none', /Tick only what you changed in Amazon yourself\. Sellora keeps your name and the day/.test(w) && !/different amount/.test(w) && /This changes nothing at Amazon/.test(w), w);
    const n0 = C.writes.length;
    await mark(C);
    ok('nothing ticked: nothing is saved', C.writes.length === n0);
    tick(C, 1); tick(C, 3);
    ok('two ticked: the button counts them', /Mark 2 as done/.test(strip(C.els.tdyDlg.innerHTML)));
    const said = await mark(C), saved = items(store);
    ok('…saved, and it says by whom, what happens next and when the result comes', /^5 search terms ready to reduce|^Check|2 changes marked as done by Asha, \d+ \w+\./.test(said) && /2 changes marked as done by Asha/.test(said) && /looks for them in Amazon's record, which it reads every day/.test(said) && /suggested again/.test(said) && /about three weeks/.test(said), said);
    ok('…in the shared review list, as on its way to Amazon since now, made by hand, by that person', saved.length === 2 && saved.every(x => x.status === 'exported' && x.hand === 1 && x.tdy === 'burn' && /^h/.test(x.batch) && Math.abs(Date.now() - x.exportedAt) < 60000 && !x.said
      && x.trail.map(e => e.act).join() === 'added,by-hand' && x.trail[1].person === 'Asha' && !x.trail[1].batch), saved);
    ok('…never in the bulk file, nor counted there', C.run(`tdyReady() === 0 && staRlPool().length === 0 && tdyInFile('burn') === 0`));
    ok('the page says so on the action, and does not offer them again', /2 done by hand/.test(strip(cardOf(C, 'burn'))) && J(C, `TDY.T.list.find(a => a.id === 'burn').c`).n === 3, [strip(cardOf(C, 'burn')), J(C, `TDY.T.list.find(a => a.id === 'burn').c`)]);
    ok('…with its own reason', JSON.parse(await C.run(`tdyChanges(TDY.T.list.find(a => a.id === 'burn')).then(x => JSON.stringify(x.no))`)).some(([w2, n]) => w2 === 'done by hand, waiting for Amazon\'s record' && n === 2));
    press(C, 'tdyDlg', '[data-tdyunmark]'); await settle(200);
    ok('Undo: taken back, and suggested again', /Taken back: 2 changes/.test(strip(C.els.tdyDlg.innerHTML)) && items(store).every(x => x.status === 'removed' && x.trail[2].act === 'taken-back') && J(C, `TDY.T.list.find(a => a.id === 'burn').c`).n === 5, items(store).map(x => [x.status, x.trail.map(e => e.act)]));
    // from the window of the file, and back
    press(C, 'tdyMain', '[data-tdyadd]', { tdyadd: 'burn' }); await settle(80);
    const f = strip(C.els.tdyDlg.innerHTML);
    ok('the file\'s own window has a way there: its ticks stay its own', /For the bulk file 5 of 5 ticked/.test(f) && /Changed some of these in Amazon yourself\? Mark them as done/.test(f), f);
    press(C, 'tdyDlg', '[data-tdyswap]');
    const h = strip(C.els.tdyDlg.innerHTML);
    press(C, 'tdyDlg', '[data-tdyswap]');
    ok('…there with nothing ticked, and Back', /0 of 5 ticked/.test(h) && /Back Mark as done/.test(h) && /For the bulk file 5 of 5 ticked/.test(strip(C.els.tdyDlg.innerHTML)), h);
    press(C, 'tdyDlg', '[data-tdyx]');
    const one = await open(C, 'raise');
    ok('one change only: it is ticked already, and a different amount is said to be fine', /1 of 1 ticked/.test(one) && /Mark 1 as done/.test(one) && /A different amount from Sellora's is fine/.test(one), one);
    press(C, 'tdyDlg', '[data-tdyx]');
  }

  console.log('\n== WINDOW: what no file can do ==');
  {
    const st = clone(STOCK), cache = richer(), G = cache.adGroup.d.SP;
    G.rows.filter(x => x.sku === 'NAP-01').forEach(x => G.rows.push(Object.assign({}, x, { sku: 'RUN-01', a: 'B0RUNNER01' })));
    // a paused ad that was selling, with stock
    G.rows.push({ ag: 'a6', cid: 'c6', a: 'B0MAT00001', sku: 'MAT-01', s: 500, sp: 60, c: 90, o: 12, i: 2000, st: 'a' });
    st['stock/SP'].m['MAT-01'] = 4000;
    const D = await visit(st, cache);
    stubDlg(D);
    const w = await open(D, 'oosSpend');
    ok('out of stock: the whole campaign that can go, and each ad that shares its campaign with others', /Pause campaign \(stock\)/.test(w) && /Pause product ad \(stock\) Pause product ad · NAP-01/.test(w), w);
    ok('…such an ad was never in the file, and still is not', JSON.parse(await D.run(`tdyChanges(TDY.T.list.find(a => a.id === 'oosSpend')).then(x => JSON.stringify([x.go.map(y => y.it.stock.act), x.by.map(y => y.stock.act)]))`)).join(' ') === 'pause-cp pause-ad');
    const i = D.run(`TDY.dlg.H.findIndex(x => x.it.stock.act === 'pause-ad')`);
    tick(D, i); await mark(D);
    const x = items(st)[0];
    ok('…marked: kept with its ad group and SKU', x && x.kind === 'stock' && x.stock.act === 'pause-ad' && x.stock.sku === 'NAP-01' && x.ag && x.cid && x.hand === 1, x);
    ok('…and not offered twice', !(await open(D, 'oosSpend')).includes('Pause product ad · NAP-01'));
    press(D, 'tdyDlg', '[data-tdyx]');
    ok('paused ads to turn back on have Done too: they had only Open', ids(D).includes('resume') && /1 of 1 ticked/.test(await open(D, 'resume')) && /Enable product ad · MAT-01/.test(strip(D.els.tdyDlg.innerHTML)) && /Paused — ad\. It sold at 12\.0% ACoS, and there is stock/.test(strip(D.els.tdyDlg.innerHTML)), [ids(D), strip(D.els.tdyDlg.innerHTML)]);
    await mark(D);
    // the next read of Amazon: the first is paused now, the second still is
    G.rows.filter(r => r.sku === 'NAP-01').forEach(r => { r.st = 'a'; });
    const N = await visit(st, cache);
    const got = items(st).map(y => [y.stock.act, y.status]);
    ok('the next read of the ads\' states: the paused one is seen, the one still paused waits', JSON.stringify(got.sort()) === JSON.stringify([['enable-ad', 'exported'], ['pause-ad', 'done']]), [got, N.run('TDY.err')]);
  }

  console.log('\n== SEEN: Amazon\'s record, kind by kind ==');
  {
    const S = await visit(clone(STOCK));
    // E: what the record holds now; → what staHandSeen says of an item
    const ask = (x, put) => JSON.parse(S.run(`(() => { delete STA_ENTX.SP; const E0 = JSON.stringify(ST.ent.d.SP), D = ST.ent.d.SP; (${put || (() => {})})(D); const E = staEnt('SP'), r = staHandSeen(Object.assign({ brand: 'SP', hand: 1, exportedAt: staReadMs(staEnt('SP').at) - 3600000 }, ${JSON.stringify(x)}), E); ST.ent.d.SP = JSON.parse(E0); delete STA_ENTX.SP; return JSON.stringify(r); })()`));
    const bid = { kind: 'bid', ag: 'a5', kw: 'runner costly', mt: 'EXACT', bid: { from: 1.2, to: 0.92, dir: 'down', base: 'bid', cpc: 1 }, what: '$1.20 → $0.92' };
    same('a bid still where it was: not yet', ask(bid), null);
    same('…the very bid Sellora proposed: seen, kept as it was ticked', ask(bid, `D => { D.kw.find(k => k[0] === 'k5')[5] = 0.92; }`), {});
    const other = ask(bid, `D => { D.kw.find(k => k[0] === 'k5')[5] = 0.8; }`);
    ok('…another lower one: seen, and the one Amazon shows is kept', other && other.bid.to === 0.8 && other.bid.from === 1.2 && other.what === '$1.20 → $0.80', other);
    ok('…with the one Sellora proposed kept beside it', other && other.asked.bid.to === 0.92 && other.asked.what === '$1.20 → $0.92', other);
    const before = S.run(`staReadMs(staEnt('SP').at) + 60000`);
    same('…but not from a record read before the change: that is what was there before it (the very bid counts)', [ask(Object.assign({ exportedAt: before }, bid), `D => { D.kw.find(k => k[0] === 'k5')[5] = 1.1; }`),
      ask(Object.assign({ exportedAt: before }, bid), `D => { D.kw.find(k => k[0] === 'k5')[5] = 0.92; }`)], [null, {}]);
    same('…a bid with no old one on record: only the very bid', [ask(Object.assign({}, bid, { bid: { from: null, to: 0.92, dir: 'down' } }), `D => { D.kw.find(k => k[0] === 'k5')[5] = 0.8; }`),
      ask(Object.assign({}, bid, { bid: { from: null, to: 0.92, dir: 'down' } }), `D => { D.kw.find(k => k[0] === 'k5')[5] = 0.92; }`)], [null, {}]);
    same('…a higher one is not a lower bid', ask(bid, `D => { D.kw.find(k => k[0] === 'k5')[5] = 1.5; }`), null);
    same('…nor is a keyword that the record does not hold', ask(bid, `D => { D.kw = D.kw.filter(k => k[0] !== 'k5'); }`), null);
    const up = { kind: 'bid', ag: 'a6', kw: 'winner runner', mt: 'EXACT', bid: { from: 0.4, to: 0.48, dir: 'up' } };
    same('a raised bid the same way round', [ask(up), (ask(up, `D => { D.kw.find(k => k[0] === 'k6')[5] = 0.45; }`) || {}).what, ask(up, `D => { D.kw.find(k => k[0] === 'k6')[5] = 0.3; }`)], [null, '$0.40 → $0.45', null]);
    const pause = { kind: 'pause', ag: 'a5', kw: 'runner costly', mt: 'EXACT' };
    same('a pause: only once it is paused', [ask(pause), ask(pause, `D => { D.kw.find(k => k[0] === 'k5')[6] = 'PAUSED'; }`)], [null, {}]);
    const gone = `D => { D.kw = D.kw.filter(k => k[0] !== 'k5'); }`;
    same('…or gone from a later record, where it was when it was ticked: archived. Not where it never was, nor from an older record', [ask(Object.assign({ live: 1 }, pause), gone), ask(pause, gone), ask(Object.assign({ live: 1, exportedAt: before }, pause), gone)], [{}, null, null]);
    const neg = { kind: 'neg', cid: 'c5', ag: 'a5', term: 'runner for dogs', neg: { type: 'negativeExact', level: 'cp' } };
    same('a negative: not yet; for the campaign; for its ad group; a phrase that blocks it; one in another campaign does not count',
      [ask(neg), ask(neg, `D => { D.neg.push(['cp', '1', 'c5', '', 'runner for dogs', 'NEGATIVE_EXACT']); }`), ask(neg, `D => { D.neg.push(['ag', '1', 'c5', 'a5', 'runner for dogs', 'NEGATIVE_EXACT']); }`),
        ask(neg, `D => { D.neg.push(['cp', '1', 'c5', '', 'for dogs', 'NEGATIVE_PHRASE']); }`), ask(neg, `D => { D.neg.push(['cp', '1', 'c6', '', 'runner for dogs', 'NEGATIVE_EXACT']); }`)], [null, {}, { asked: { neg: neg.neg }, neg: { type: 'negativeExact', level: 'ag' } }, {}, null]);
    const exact = { kind: 'exact', cid: 'c5', ag: 'a5', term: 'runner for cats', newBid: 0.5, dest: { ag: 'a6', cid: 'c6', cn: 'x', agn: 'y' } }, made = Date.now();
    same('a new exact keyword where Sellora proposed it', [ask(exact), ask(exact, `D => { D.kw.push(['k9', 'a6', 'c6', 'Runner for cats', 'EXACT', 0.5, 'ENABLED', 0]); }`)], [null, {}]);
    const where = ask(exact, `D => { D.kw.push(['k9', 'a7', 'c7', 'runner for cats', 'EXACT', 0.61, 'ENABLED', ${made}]); }`);
    ok('…or in another ad group, when it was made since: kept with where it is and its bid', where && where.dest.ag === 'a7' && where.dest.cid === 'c7' && /^New exact keyword at \$0\.61 in /.test(where.what), where);
    same('…an old one elsewhere is not it, nor a phrase keyword', [ask(exact, `D => { D.kw.push(['k9', 'a7', 'c7', 'runner for cats', 'EXACT', 0.61, 'ENABLED', ${made - 40 * DAY}]); }`), ask(exact, `D => { D.kw.push(['k9', 'a6', 'c6', 'runner for cats', 'PHRASE', 0.61, 'ENABLED', ${made}]); }`)], [null, null]);
    const plc = { kind: 'plc', cid: 'c5', plc: { pk: 'ros', name: 'Rest of Search', ix: 5, from: 30, to: 10 } };
    const plcMid = ask(plc, `D => { D.cp.c5[5] = 15; }`);
    ok('a placement: not yet, as proposed, another lower %', ask(plc, `D => { D.cp.c5[5] = 30; }`) === null && JSON.stringify(ask(plc, `D => { D.cp.c5[5] = 10; }`)) === '{}' && plcMid && plcMid.plc.to === 15 && plcMid.what === 'Rest of Search +30% → +15%', plcMid);
    const cp = act => ({ kind: 'stock', cid: 'c7', stock: { act } });
    same('a campaign paused, or turned on', [ask(cp('pause-cp')), ask(cp('pause-cp'), `D => { D.cp.c7[1] = 'PAUSED'; }`), ask(cp('enable-cp'), `D => { D.cp.c7[1] = 'PAUSED'; }`), ask(cp('enable-cp'))], [null, {}, null, {}]);
    const noC7 = `D => { delete D.cp.c7; }`;
    same('…or archived: gone from a later record, where it was when it was ticked', [ask(Object.assign({ live: 1 }, cp('pause-cp')), noC7), ask(cp('pause-cp'), noC7), ask(Object.assign({ live: 1 }, cp('enable-cp')), noC7)], [{}, null, null]);
    const adSt = (act, st) => S.run(`(() => { const R = pkAgPack('SP').rows; R.push({ ag: 'zz', cid: 'c7', sku: 'X', st: '${st}' }); try { return !!staHandSeen({ brand: 'SP', kind: 'stock', ag: 'zz', stock: { act: '${act}', sku: 'X' }, exportedAt: 1 }, staEnt('SP')); } finally { R.pop(); } })()`);
    same('a product ad: paused or archived itself, not because its campaign or ad group is; turned on: it runs', ['E', 'a', 'g', 'c', 'A', '?'].map(k => [adSt('pause-ad', k), adSt('enable-ad', k)]),
      [[false, true], [true, false], [false, false], [false, false], [true, false], [false, false]]);
  }

  {
    const S = await visit(clone(STOCK));
    same('when the record was read: India\'s clock as the backend writes it, or a full time', J(S, `['2026-12-26 06:10', '2026-12-26T00:40:00.000Z', '', null].map(staReadMs)`), [Date.UTC(2026, 11, 26, 0, 40), Date.UTC(2026, 11, 26, 0, 40), 0, 0]);
  }

  console.log('\n== BACK: a lower bid by hand, the next visits ==');
  {
    const st = clone(STOCK), cache = richer(), D = await visit(st, cache);
    stubDlg(D);
    await open(D, 'lower'); await mark(D);
    const it = () => items(st)[0], key = Object.keys(st).find(k => k.startsWith('adsActions/'));
    ok('ticked: a bid from $1.20', it().bid.from === 1.2 && it().bid.to === 0.92 && it().status === 'exported', it());
    const wait = await visit(st, cache);
    ok('the record as before: it still waits, and is not suggested again', it().status === 'exported');
    const why = JSON.parse(await wait.run(`tdyChanges(TDY.T.list.find(a => a.id === 'lower')).then(x => JSON.stringify([x.go.length, x.no]))`));
    ok('…its campaign is left out because of that, not because nothing there is too expensive', why[0] === 0 && why[1].some(x => x[0] === 'done by hand, waiting for Amazon\'s record' && x[1] === 1), why);
    const cut = clone(cache); cut.adEntities.d.SP.kw.find(k => k[0] === 'k5')[5] = 0.75;
    await visit(st, cut);
    ok('Amazon shows $0.75, but in a record read before the change: not yet', it().status === 'exported');
    cut.adEntities.at = later();
    const seen = await visit(st, cut);
    ok('Amazon shows $0.75: done, with that bid, by Amazon\'s own record', it().status === 'done' && it().bid.to === 0.75 && it().what === '$1.20 → $0.75' && it().trail[2].act === 'seen-at-amazon' && it().trail[2].sys === true && it().doneAt > 0, it());
    const hold = async X => JSON.parse(await X.run(`tdyChanges(TDY.T.list.find(a => a.id === 'lower')).then(x => JSON.stringify([x.go.length, staModel('ALL', '30').tgRows.find(g => g.kw === 'runner costly' && g.ag === 'a5').hold]))`));
    ok('…and the bid waits its 14 days before another cut, as after any change', (h => h[0] === 0 && /changed/i.test(h[1]))(await hold(seen)), await hold(seen));
    // ten days old and not there
    const late = clone(st); Object.assign(late[key], { status: 'exported', exportedAt: Date.now() - 10 * DAY, bid: { from: 1.2, to: 0.92, dir: 'down', base: 'bid', cpc: 1 }, trail: late[key].trail.slice(0, 2) });
    const old = clone(cache); old.adEntities.at = new Date(Date.now() - 9 * DAY).toISOString();
    const L0 = await visit(late, old);
    ok('not in the record, but the record itself is old: nothing is said yet', late[key].status === 'exported' && L0.run('TDY.st') === 'ready');
    const L = await visit(late, cache, { me: { email: 'it@example.com' } });
    ok('read again 7 days or more after: off by itself, by nobody\'s name, and nobody is asked for one', late[key].status === 'removed' && late[key].trail[2].act === 'not-seen' && late[key].trail[2].sys === true && !late[key].trail[2].email && !L.run('PPCH_DLG'), late[key]);
    ok('…so it is suggested again', L.run(`TDY.T.list.find(a => a.id === 'lower').c.n`) === 1);
    // somebody else is quicker: the same change goes in the file while this window is open
    {
      const st3 = clone(STOCK), A = await visit(st3, cache);
      stubDlg(A);
      await open(A, 'lower');
      const twin = JSON.parse(A.run(`JSON.stringify(Object.assign({}, TDY.dlg.H[0].it, { id: 'other', status: 'approved' }))`));
      A.run(`ST_RL.items.unshift(${JSON.stringify(twin)})`);
      const w = await mark(A);
      ok('the same change put in the file by somebody else meanwhile: not marked as well, and said', items(st3).length === 0 && /^.*Nothing was marked: 1 was put on the review list, or marked as done, by somebody meanwhile\./.test(w) && !/Undo/.test(w), [items(st3), w]);
    }
    // … or ticks it for a day before the record was read: then it is done at once
    {
      const st5 = clone(STOCK), A = await visit(st5, cache);
      stubDlg(A);
      await open(A, 'lower');
      A.run(`ST_RL.items.unshift(Object.assign({}, TDY.dlg.H[0].it, { id: 'other', status: 'done', hand: 1, said: 1, exportedAt: Date.now() - 2 * 864e5, doneAt: Date.now() - 2 * 864e5 }))`);
      const w = await mark(A);
      ok('…nor one that somebody ticked for an earlier day', items(st5).length === 0 && /Nothing was marked: 1 was put on/.test(w), [items(st5), w]);
      ok('…while one changed long ago, or taken back, is free', J(A, `[{ status: 'done', doneAt: Date.now() - 20 * 864e5 }, { status: 'removed' }].map(o => { const it = TDY.dlg.H[0].it; ST_RL.items[0] = Object.assign({}, it, { id: 'other' }, o); return tdyFree([it]).length; })`).join() === '1,1');
      // (Consolidate can pause a twin whose bid was changed lately: that change was there already when the window worked out its own)
      ok('…and one that was done before the window worked out its changes stops nothing', J(A, `(() => { const it = TDY.dlg.H[0].it; ST_RL.items[0] = Object.assign({}, it, { id: 'old', status: 'done', doneAt: Date.now() - 2 * 864e5 });
        const seen = tdyLately(), a = tdyFree([it], seen).length; ST_RL.items.unshift(Object.assign({}, it, { id: 'new', status: 'done', doneAt: Date.now() })); return [a, tdyFree([it], seen).length]; })()`).join() === '1,0');
    }
    // the same for the file: the window open, and somebody else is quicker
    for (const [what, other] of [['ticked it for an earlier day', { status: 'done', hand: 1, said: 1, doneAt: Date.now() - 2 * DAY }], ['put it in the file', { status: 'approved' }]]) {
      const st6 = clone(STOCK), A = await visit(st6, cache);
      stubDlg(A);
      press(A, 'tdyMain', '[data-tdyadd]', { tdyadd: 'lower' }); await settle(80);
      A.run(`ST_RL.items.unshift(Object.assign({}, TDY.dlg.C.go[0].it, { id: 'other' }, ${JSON.stringify(other)}))`);
      press(A, 'tdyDlg', '[data-tdyok]'); await settle(200);
      const w = strip(A.els.tdyDlg.innerHTML);
      ok(`the bulk file: somebody else ${what} meanwhile, so it is not added too`, items(st6).length === 0 && /Nothing was added: 1 was put on the review list, or marked as done, by somebody meanwhile\./.test(w) && !/0 changes added/.test(w), [items(st6), w]);
    }
    // taken back after another bid was seen, and put back on the list: what Sellora proposed, for the file
    {
      const st4 = clone(st);
      const B = await visit(st4, cut);
      Object.assign(st4[key], {});
      await B.run(`staHandUndo([ST_RL.items[0].id])`);
      B.els.stRlTable.querySelector = () => null; B.els.stRlSeg.querySelectorAll = () => [];
      await B.run(`staRlOpen('all')`);
      B.run(`ST_RL.tab = 'removed'; ST_RL.sel = new Set([ST_RL.items[0].id])`);
      await B.run(`staRlSet('review')`); await settle(40);
      const z = items(st4)[0];
      ok('put back on the list: a suggestion for the file again, with the bid that Sellora proposed', z.status === 'review' && !z.hand && !z.said && !z.batch && z.bid.to === 0.92 && z.what === '$1.20 → $0.92' && J(B, `staRlBulk(ST_RL.items[0]).row.Bid`) === 0.92, z);
    }
    // made on a day that the record was read after
    const st2 = clone(STOCK), Y = await visit(st2, cache);
    stubDlg(Y);
    await open(Y, 'lower');
    pickDay(Y, 2);
    ok('a day before Amazon\'s record was read: the window says the bid that the record shows', /Lower bid Bid now \$1\.20/.test(strip(Y.els.tdyDlg.innerHTML)), strip(Y.els.tdyDlg.innerHTML));
    tick(Y, 0);
    const word = await mark(Y), y = items(st2)[0], day = new Date(Date.now() - 2 * DAY);
    ok('…done at once, on that person\'s word, on that day', y.status === 'done' && y.said === 1 && y.bid.to === 1.2 && y.bid.from === null && new Date(y.exportedAt).getDate() === day.getDate() && new Date(y.doneAt).getDate() === day.getDate() && !/looks for/.test(word), [y, word]);
    ok('…and it waits its 14 days from there', (h => h[0] === 0 && /changed/i.test(h[1]))(await hold(Y)), await hold(Y));
    ok('…its chip says by hand, not "seen"', /^Done by hand · \d+ \w+$/.test(strip(Y.run(`staRlChip(ST_RL.items[0])`))), Y.run(`staRlChip(ST_RL.items[0])`));
    {
      Y.els.stRlTable.querySelector = () => null; Y.els.stRlSeg.querySelectorAll = () => [];
      await Y.run(`staRlOpen('all')`);
      Y.run(`ST_RL.tab = 'done'; staRlDraw(); ST_RL.sel = new Set([ST_RL.items[0].id]); staRlSelTxt()`);
      const l = strip(Y.els.stRlTable.innerHTML);
      ok('…never counted as seen, and it can still be taken back there', /Done by hand in Amazon · .* by Asha 1 change (?!·)/.test(l) && Y.run(`staRlTickable(ST_RL.items[0], 'done')`) && Y.els.stRlCancel.textContent === 'Not done after all' , l);
      await Y.run(`staRlSet('cancel')`); await settle(40);
      ok('…which takes it off, with what Sellora proposed kept', items(st2)[0].status === 'removed' && items(st2)[0].asked.bid.to === 0.92, items(st2)[0]);
      Y.run(`staRlClose()`);
    }
    // the day that the record was read on is two: after that reading, and before it
    {
      const now = Date.now(), at = h => Y.run(`(() => { const E = staEnt('SP'), was = E.at; E.at = new Date(${now} - ${h} * 3600000).toISOString(); try { return JSON.stringify(staHandDays([{ brand: 'SP', kind: 'bid' }])); } finally { E.at = was; } })()`);
      const L2 = JSON.parse(at(30 / 60)), today = new Date(now).getDate() === new Date(now - 1800000).getDate();
      const two = L2.filter(d => d.ago === (today ? 0 : 1));
      ok('a bid, on the day of the last reading: before or after it', L2.length === 8 && two.length === 2 && /, after \d\d:\d\d$/.test(two[0].t) && /, before \d\d:\d\d$/.test(two[1].t) && two[0].at >= two[0].cut && two[1].at < now - 1800000 && two[1].cut === two[1].at, L2);
      ok('…with no bid or placement in the list, only the days', J(Y, `staHandDays([{ kind: 'neg' }]).map(d => d.v)`).join() === '0,1,2,3,4,5,6');
      const cut2 = Y.run(`staReadMs(staEnt('SP').at)`) - 60000, x = J(Y, `staHandMake({ v: '0b', at: ${cut2}, cut: ${cut2} }).patch({ brand: 'SP', kind: 'bid', ag: 'a5', kw: 'runner costly', mt: 'EXACT', bid: { from: 1.2, to: 0.92, dir: 'down' }, what: 'x' })`);
      ok('…"before": the bid in that record is the new one', x.status === 'done' && x.said === 1 && x.bid.to === 1.2 && x.asked.bid.to === 0.92, x);
      Y.run(`STM = null`);
    }
    await open(Y, 'burn'); pickDay(Y, 2); tick(Y, 0); await mark(Y);
    ok('…a negative of that day that the record does not show waits like any other', (z => z && z.status === 'exported' && !z.said)(items(st2).find(z => z.kind === 'neg')));
  }

  console.log('\n== LIST: the review list ==');
  {
    const st = clone(STOCK), D = await visit(st);
    stubDlg(D);
    D.els.stRlTable.querySelector = () => null; D.els.stRlSeg.querySelectorAll = () => [];
    press(D, 'tdyMain', '[data-tdyadd]', { tdyadd: 'burn' }); await settle(80);
    press(D, 'tdyDlg', '[data-tdyok]'); await settle(200);
    press(D, 'tdyDlg', '[data-tdyx]');
    await D.run(`staRlOpen('all')`);
    D.run(`ST_RL.items.slice(0, 2).forEach(x => ST_RL.sel.add(x.id)); staRlSelTxt();`);
    ok('two approved ones ticked: "Done by hand 2"', D.els.stRlHand.textContent === 'Done by hand 2' && !D.els.stRlHand.disabled, D.els.stRlHand.textContent);
    await D.run(`staRlSet('hand')`); await settle(40);
    const got = items(st).filter(x => x.hand);
    ok('…out of the file, on their way, by the person who said so', got.length === 2 && got.every(x => x.status === 'exported' && x.trail.map(e => e.act).join() === 'added,approved,by-hand' && !x.trail[2].batch) && D.run('tdyReady()') === 3, got.map(x => [x.status, x.trail.map(e => e.act)]));
    D.run(`ST_RL.tab = 'done'; staRlDraw()`);
    const list = strip(D.els.stRlTable.innerHTML);
    ok('…under Downloaded and done as a group of their own, with nothing to download', /Done by hand in Amazon · .* by Asha 2 changes · 0 seen at Amazon/.test(list) && !/Download again/.test(list) && /Undo these/.test(list) && /Done by hand · \d+ \w+/.test(list), list);
    D.run(`ST_RL.sel = new Set([ST_RL.items.find(x => x.hand).id]); staRlSelTxt();`);
    ok('…ticked there: "Not done after all"', D.els.stRlCancel.textContent === 'Not done after all' && !D.els.stRlCancel.disabled);
    await D.run(`staRlSet('cancel')`); await settle(40);
    ok('…takes it back, in those words', items(st).some(x => x.hand && x.status === 'removed' && x.trail[3].act === 'taken-back' && /by hand: taken back/.test(x.note)));
    ok('a launch or a dayparting rule is not ticked done here', J(D, `[{ kind: 'launch', status: 'approved' }, { kind: 'daypart', status: 'review' }, { kind: 'stock', status: 'review', stock: { act: 'create', create: {} } }, { kind: 'stock', status: 'review', stock: { act: 'bid' } }, { kind: 'bid', status: 'done' }, { kind: 'bid', status: 'review' }, { kind: 'stock', status: 'review', stock: { act: 'pause-cp' } }].map(staHandCan)`).join() === 'false,false,false,false,false,true,true');
    // a downloaded file is as it was
    ok('a file\'s own words did not change', J(D, `[{ status: 'exported', exportedAt: Date.now() }, { status: 'exported', exportedAt: Date.now() - 5 * 864e5 }, { status: 'done' }].map(x => staRlChip(x).replace(/<[^>]+>/g, ''))`).join('|').replace(/\d+ \w{3}/, 'D') === 'In bulk file · D|Not seen at Amazon · 5 days|Done · seen at Amazon');
    // a campaign paused through the bulk file is seen now
    const cache = richer(), st2 = clone(STOCK);
    st2['adsActions/a1'] = { v: 2, brand: 'SP', kind: 'stock', reason: 'overview', key: 'stk:pause-cp:c7', cid: 'c7', cn: 'x', term: 'x', status: 'exported', exportedAt: Date.now() - DAY, at: Date.now() - DAY, batch: 'f1', stock: { act: 'pause-cp' }, trail: [] };
    await visit(st2, cache);
    const still = st2['adsActions/a1'].status;
    cache.adEntities.d.SP.cp.c7[1] = 'PAUSED';
    const P = await visit(st2, cache);
    ok('a campaign paused with the bulk file is seen in Amazon\'s record too (it stayed "not seen" for good)', still === 'exported' && st2['adsActions/a1'].status === 'done', [still, st2['adsActions/a1'].status]);
    const again = J(P, `null`) || JSON.parse(await P.run(`tdyChanges(Object.assign({}, TDY.T.list[0], { id: 'pause', K: TDY_KINDS.pause, rows: [{ b: 'SP', k: 'c7', n: 'x', d: { cid: 'c7', cl: 50, sp: 60 } }] })).then(x => JSON.stringify([x.go.length, x.no]))`));
    ok('…and is not offered again, though the night\'s list still has it', again[0] === 0 && again[1][0][0] === 'Paused at Amazon since', again);
    const st5 = clone(STOCK), t40 = Date.UTC(2026, 10, 16);      // (a fixed day: from before pauses were looked for)
    st5['adsActions/a1'] = Object.assign({}, st2['adsActions/a1'], { status: 'exported', exportedAt: t40, at: t40, doneAt: 0, trail: [] });
    await visit(st5, cache);
    ok('…one from long before that counts from its own days, not from today', st5['adsActions/a1'].status === 'done' && st5['adsActions/a1'].doneAt === t40 + DAY, st5['adsActions/a1']);
  }

  console.log('\n== AFTER: PPC History and the result ==');
  {
    const D = await visit(clone(STOCK)), day = n => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
    same('its status in an export is that of the page: done by hand, then seen or not seen', J(D, `[{ status: 'exported', hand: 1, exportedAt: Date.now() }, { status: 'exported', hand: 1, exportedAt: Date.now() - 5 * 864e5 }, { status: 'exported', exportedAt: Date.now() }, { status: 'done', hand: 1 }, { status: 'done', hand: 1, said: 1 }].map(ppchStatusWord)`), ['Done by hand', 'Not seen at Amazon', 'In bulk file', 'Seen at Amazon', 'Done by hand']);
    same('its steps in words', J(D, `['by-hand', 'not-seen'].map(k => PPCH_VERB[k])`), ['Done by hand in Amazon', 'Not found at Amazon, suggested again']);
    const S = J(D, `ppchSums([{ trail: [], x: { status: 'exported', hand: 1 } }, { trail: [], x: { status: 'exported' } }])`);
    ok('counted apart from the files', S.exported === 1 && S.hand === 1 && S.waiting === 2, S);
    // the same maths as for a file: results-calc.js is asked with an item of each kind
    const fs = require('fs'), path = require('path'), vm = require('vm'), ctx = vm.createContext({ Date, Math, Number, Set, Map, WeakMap, Object, String });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'ads', 'results-calc.js'), 'utf8') + '\nthis.rslAll = rslAll;', ctx);
    const from = day(-60), days = Array.from({ length: 60 }, (_, i) => [i, 10, 20, i < 28 ? 1 : 2, i < 28 ? 20 : 60]), other = Array.from({ length: 60 }, (_, i) => [i, 100, 200, 10, 300]);
    const pack = { SP: { from, to: day(-1), cp: { c5: ['x', days], c9: ['y', other] } } }, t = Date.now() - 32 * DAY;
    const base = { brand: 'SP', kind: 'bid', cid: 'c5', status: 'done', exportedAt: t, doneAt: t + DAY / 2 };
    const r = ctx.rslAll([Object.assign({ id: 'file' }, base), ], pack, ms => new Date(ms).toISOString().slice(0, 10)).get('file');
    // (the item as the page saves it: a bid ticked today, seen at the next reading; its times then moved back)
    const st6 = clone(STOCK), c6 = richer(), V = await visit(st6, c6);
    stubDlg(V);
    await open(V, 'lower'); await mark(V);
    const id6 = Object.keys(st6).find(k => k.startsWith('adsActions/'));
    st6[id6].exportedAt -= 3600000;
    c6.adEntities.d.SP.kw.find(k => k[0] === 'k5')[5] = 0.8;
    c6.adEntities.at = later();
    await visit(st6, c6);
    const own = Object.assign({ id: 'hand' }, st6[id6], { exportedAt: t, doneAt: t + DAY / 2 });
    ok('a change ticked today and seen later has all that a result needs', st6[id6].status === 'done' && st6[id6].bid.to === 0.8 && own.cid === 'c5' && own.brand === 'SP', st6[id6]);
    const h = ctx.rslAll([own], pack, ms => new Date(ms).toISOString().slice(0, 10)).get('hand');
    ok('its result is worked out as a file\'s: 14 days before against 14 days after', h && h.k === 'worked' && JSON.stringify(h) === JSON.stringify(r), [h, r]);
  }
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); });
