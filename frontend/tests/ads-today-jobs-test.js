/* OUR OWN TEST (never touched by the sync): THE BIGGEST KEYWORDS, ONE JOB A LINE (26 Dec 2026, step 4 of the plan "Sellora Advertising: final plan"), without a browser, over the
 * real files and the made-up account of tests/ads-today-test.js. The same in a real browser: sellora-ads-today-chrome-test.js.
 *   SUMS     today-jobs.js: money above target, small searches, the click price, Top of Search, half of the spend, the order of the lines;
 *   PAGE     the lines on Today are the cards' own changes, one a keyword; what each says;
 *   BUTTONS  Add to bulk file, Done, Postpone, Remove, and what the cards say afterwards; two people at once.
 *   node tests/ads-today-jobs-test.js */
'use strict';
const T = require('./ads-today-test.js');
const { start, press, settle, strip, STOCK, richer, J, ids } = T;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), [a, b]);
const clone = x => JSON.parse(JSON.stringify(x)), DAY = 86400000;
const shared = store => ({ getDocs: async () => ({ docs: Object.keys(store).filter(k => k.startsWith('adsActions/')).map(k => ({ id: k.slice(11), data: () => clone(store[k]) })) }) });
const items = store => Object.entries(store).filter(([k]) => k.startsWith('adsActions/')).map(([k, v]) => Object.assign({ id: k.slice(11) }, v));
// The made-up account with four dear keywords of different sizes, one that never sold, and the last 7 days.
function dear() {
  const C = richer(), S = C.stSettled.d.SP, G = C.adGroup.d.SP, E = C.adEntities.d.SP, W = C.tgtSettled.d.SP;
  const add = (n, text, mt, c, sp, o, s, bid, cp, in_) => {
    const cid = 'cj' + (in_ || n), ag = 'aj' + (in_ || n), name = 'SP - Runner - Job ' + n;
    G.rows.push({ ag, cid, a: 'B0RUNNER01', sku: 'RUN-01', s, sp, c, o, i: c * 20, st: 'E' });
    if (cp) {
      G.groups[ag] = { a: ['B0RUNNER01'] };
      [G.names, S.names, C.targeting.d.SP.names, W.names].forEach(x => { x[cid] = name; x[ag] = name + ' group'; });
      E.cp[cid] = [name, 'ENABLED', 30, cp[0], cp[1], 0, 0, 'MANUAL', '20260101'];
      E.ag[ag] = [cid, name + ' group', bid, 'ENABLED'];
    }
    [C.targeting.d.SP.rows, W.rows].filter((x, i, l) => l.indexOf(x) === i).forEach(r => r.push({ t: text, mt, ag, cid, c, sp, o, s }));
    E.kw.push(['kj' + n, ag, cid, text, mt, bid, 'ENABLED', 0]);
  };
  add(1, 'runner big', 'BROAD', 2000, 2000, 60, 3000, 0.6, ['AUTO_FOR_SALES', 80]);
  add(2, 'runner middle', 'PHRASE', 800, 700, 30, 1000, 1.0, ['LEGACY_FOR_SALES', 0]);
  add(3, 'runner small', 'EXACT', 300, 200, 12, 380, 0.9, ['MANUAL', 25]);
  add(4, 'runner never sold', 'EXACT', 400, 160, 0, 0, 0.5, null, 2);      // (in the campaign of the one before)
  // the search terms of the big one that are listed: 1,200 of its 2,000
  S.rows.push({ t: 'big runner one', cid: 'cj1', ag: 'aj1', c: 700, sp: 800, o: 40, s: 2000, i: 14000, kw: 'runner big', mt: 'BROAD' }, { t: 'big runner two', cid: 'cj1', ag: 'aj1', c: 300, sp: 400, o: 20, s: 1000, i: 6000, kw: 'runner big', mt: 'BROAD' });
  C.srchTerm = { at: C.stSettled.at, d: { SP: clone(S), CPC: clone(C.stSettled.d.CPC) } };
  C.tgtRecent = { at: C.tgtSettled.at, d: { SP: { from: '2026-12-17', to: '2026-12-23', rows: [{ t: 'runner big', mt: 'BROAD', ag: 'aj1', cid: 'cj1', c: 400, sp: 600, o: 9, s: 400 }, { t: 'runner middle', mt: 'PHRASE', ag: 'aj2', cid: 'cj2', c: 4, sp: 9, o: 0, s: 0 }] }, CPC: { from: '2026-12-17', to: '2026-12-23', rows: [] } } };
  return C;
}
const visit = async (store, cache, more) => { const C = await start(Object.assign({ store, cache: cache || dear(), globals: shared(store) }, more || {})); C.els.tdyDlg.querySelector = () => ({ scrollTop: 0, focus() {} }); C.els.stRlTable.querySelector = () => null; C.els.stRlSeg.querySelectorAll = () => []; await settle(60); return C; };
const lines = C => J(C, `TJB.on.map(j => ({ k: j.g.kw, above: Math.round(j.above), id: j.id, on: j.on ? j.on.status : '', from: j.bid, to: j.it.bid ? j.it.bid.to : 0, kind: j.it.kind, small: j.small ? Math.round(j.small.v * 100) : null, b: j.g.brand }))`);
const html = C => { C.els.tdyJobs.innerHTML = ''; C.run('renderToday()'); return C.els.tdyJobs.innerHTML; };
const row = (C, kw) => (html(C).match(new RegExp(`<tr data-tdjk="[^"]*">(?:(?!</tr>).)*<span>${kw.replace(/[().]/g, '\\$&')}(?:(?!</tr>).)*</tr>`)) || [''])[0];
const key = (C, kw) => C.run(`(TJB.on.find(j => j.g.kw === ${JSON.stringify(kw)}) || {}).k`);
const push = async (C, act, kw) => { press(C, 'tdyMain', '[data-tdj]', { tdj: act, k: key(C, kw) }); await settle(120); };

(async () => {
  console.log('== SUMS ==');
  const C = await visit(clone(STOCK));
  {
    same('money above target: spend less sales × target; all of it with no sale; none without a target', J(C, `[[{ sp: 100, s: 200 }, 25], [{ sp: 40, s: 200 }, 25], [{ sp: 30, s: 0 }, 25], [{ sp: 30, s: 0 }, null], [{ sp: 30, s: 10 }, null]].map(x => tdjAbove(...x))`), [50, 0, 30, 30, 0]);
    same('small searches: the spend that no listed search term has; a cent over is rounding, more is not known', J(C, `[[100, 1, 40], [100, 1, 0], [100, 1, 100.5], [100, 1, 140], [0, 0, 0]].map(([sp, n, listed]) => tdjShare({ sp, n, listed })).concat([tdjShare(undefined)])`),
      [{ v: 0.6, own: true }, { v: 1, own: true }, { v: 0, own: true }, null, null, null]);
    // the report has one row for each ad group and term, under the first of its keywords that found it: "big runner red" is broad's and phrase's
    same('…added up by ad group, because a search term of two keywords is listed under one of them', J(C, `(m => ['SP|a', 'SP|b', 'CPC|a'].map(k => [k, m.get(k), tdjShare(m.get(k))]))(tdjSmall([{ brand: 'SP', ag: 'a', sp: 50 }, { brand: 'SP', ag: 'a', sp: 100 }, { brand: 'SP', ag: 'a', sp: 0 }, { brand: 'SP', ag: 'b', sp: 10 }, { brand: 'CPC', ag: 'a', sp: 8 }],
      [{ brand: 'SP', ag: 'a', sp: 130, tkey: 'broad' }, { brand: 'SP', ag: 'b', sp: 4 }]))`), [['SP|a', { sp: 150, n: 2, listed: 130 }, { v: 20 / 150, own: false }], ['SP|b', { sp: 10, n: 1, listed: 4 }, { v: 0.6, own: true }], ['CPC|a', { sp: 8, n: 1, listed: 0 }, { v: 1, own: true }]]);
    same('the click price: 7 days from 10 clicks on, with how many times the bid; else the 30 days; none without a click', J(C, `[tdjPrice({ r7: { c: 10, sp: 12 }, cpc: 0.5 }, 0.6), tdjPrice({ r7: { c: 9, sp: 12 }, cpc: 0.5 }, 0.6), tdjPrice({ r7: null, cpc: 0 }, 0.6)]`),
      [{ p: 1.2, w: '7 days', x: 2 }, { p: 0.5, w: '30 days', x: null }, null]);
    same('Top of Search: the raise, doubled by up and down bids; nothing to say without either', J(C, `[['x', 'E', 1, 'AUTO_FOR_SALES', 80], ['x', 'E', 1, 'AUTO_FOR_SALES', 0], ['x', 'E', 1, 'LEGACY_FOR_SALES', 50], ['x', 'E', 1, 'MANUAL', 0], null].map(c => tdjTop(c, 1))`),
      [{ pct: 80, dyn: true, max: 3.6 }, { pct: 0, dyn: true, max: 2 }, { pct: 50, dyn: false, max: 1.5 }, null, null]);
    same('half of the spend: the fewest that take it', J(C, `(h => [h.n, h.of, [...h.keys]])(tdjHalf([{ pathKey: 'a', sp: 10 }, { pathKey: 'b', sp: 50 }, { pathKey: 'c', sp: 25 }, { pathKey: 'd', sp: 15 }, { pathKey: 'e', sp: 0 }]))`), [1, 4, ['b']]);
    const L = J(C, `(() => { const g = (k, sp, s) => ({ pathKey: k, sp, s, ent: { bid: 1 }, cpc: 0.9 }), it = (kind, dir) => ({ it: { kind, bid: kind === 'bid' ? { from: 1, to: 0.8, dir } : undefined }, id: 'lower' });
      return tdjList([g('low', 60, 100), g('big', 500, 100), g('up', 900, 100), g('away', 800, 100), g('none', 700, 100), g('fine', 20, 100), g('way', 300, 100), g('stop', 90, 0), g('just', 400, 100)],
        new Map([['low', it('bid', 'down')], ['big', it('bid', 'down')], ['up', it('bid', 'up')], ['away', it('bid', 'down')], ['fine', it('bid', 'down')], ['stop', it('pause')], ['just', it('bid', 'down')]]), new Map([['way', { kind: 'bid', bid: { from: 1, to: 0.8, dir: 'down' }, status: 'approved', tdy: 'lower' }]]),
        { tgt: () => 25, cp: () => null, small: () => null, off: x => x.pathKey === 'away', cool: x => x.pathKey === 'just' }).map(j => [j.k, j.above, !!j.on]); })()`);
    same('the lines: only money off, only above target, the most first; not one put away or changed lately, a raise, or one with no change', L, [['big', 475, false], ['way', 275, true], ['stop', 90, false], ['low', 35, false]]);
  }

  console.log('\n== PAGE ==');
  const list = lines(C);
  {
    const go = J(C, `Object.fromEntries(['lower', 'tacos', 'burn', 'combine'].map(id => [id, ((TDY.N.by.get(id) || {}).jobs || []).map(it => it.pathKey)]))`), all = new Set(Object.values(go).flat());
    ok('each line is a change that a card holds, and one keyword is one line', list.length > 3 && (k => new Set(k).size === k.length && k.every(x => all.has(x)))(J(C, 'TJB.on.map(j => j.k)')), [list, go]);
    ok('the most money above target first', list.every((x, i) => !i || list[i - 1].above >= x.above) && list[0].k === 'runner big' && list[0].above === 2000 - 3000 * 0.3, list);
    ok('…a bid as its card would change it', list.filter(x => x.kind === 'bid').every(x => x.to > 0 && x.to < x.from) && J(C, `TJB.on.every(j => !staRlBulk(j.it).skip)`), list);
    const big = strip(row(C, 'runner big (broad)'));
    ok('a line says it all: name, brand and campaign, ACoS and orders, small searches, the bid now and new, the money above target', /^runner big \(broad\) Ridhi · SP - Runner - Job 1 66\.7% 60 orders 40% of its spend \$0\.60 → \$0\.\d\d/.test(big) && /\$1,100 of \$2,000 spent/.test(big), big);
    ok('…what a click cost beside the bid, how high it can go on Top of Search, and to look there first', /Click price \$1\.50, 2\.5 times the bid Top of Search \+80%, up and down: up to \$2\.16 Look at the placement first/.test(big) && /href="#plc\?brand=SP&amp;q=SP\+-\+Runner\+-\+Job\+1"/.test(row(C, 'runner big (broad)')), big);
    const mid = strip(row(C, 'runner middle (phrase)'));
    ok('…with too few clicks in 7 days, the price of the 30 days, and nothing about a placement that is not raised', /Click price \$0\.88 \(30 days\)/.test(mid) && !/Top of Search/.test(mid) && !/placement first/.test(mid), mid);
    ok('…a raise without up and down bids', /Top of Search \+25%: up to \$1\.13/.test(strip(row(C, 'runner small (exact)'))), strip(row(C, 'runner small (exact)')));
    ok('…one that never sold: said, with its clicks', /No sale 400 clicks/.test(strip(row(C, 'runner never sold (exact)'))) && /\$160 of \$160 spent/.test(strip(row(C, 'runner never sold (exact)'))), strip(row(C, 'runner never sold (exact)')));
    const h = strip(html(C)), half = J(C, 'tdjNow().half');
    ok('how many take half of the spend, and how many of them are here', new RegExp(`${half.n} keywords? (or target|and targets) of ${half.of} takes? half of the ad spend\\. \\d+ of them ha(s|ve) a change here\\.`).test(h), h.slice(-300));
    ok('…an ad group of two keywords: the share is said to be the ad group\'s', /100% of its ad group/.test(mid), mid);
    ok('the list kept for everybody, and the count in the menu, do not know of the section', !/jobs/.test(C.run('JSON.stringify(TDY.saved || {})')) && C.badge.n === ids(C).length, C.badge);
    same('a keyword with an own brand word goes by the limit of those words', J(C, `(() => { const g = TJB.M.tgAll.find(x => x.kw === 'runner big'); g.brandTerm = true; const a = tdjNow().list.find(j => j.g === g).above; g.brandTerm = false; return [a, STA.BRAND_TGT]; })()`), [2000 - 3000 * 0.5, 50]);
    press(C, 'tdyMain', '[data-tdychip]', { tdychip: 'up' });
    ok('it stands under All and under Reduce, not under Scale', !/id="tdyJobs"/.test(C.els.tdyMain.innerHTML));
    press(C, 'tdyMain', '[data-tdychip]', { tdychip: 'down' });
    ok('…back under Reduce', /id="tdyJobs"/.test(C.els.tdyMain.innerHTML));
    press(C, 'tdyMain', '[data-tdychip]', { tdychip: '' });
    ok('its words are for a person: no name of a file, no rule number, nothing about unit costs', !/undefined|NaN|null|unit cost|staQuick/i.test(h), h);
    // another day in one of the two reports: the share is not known
    const c2 = dear(); c2.stSettled.d.SP.from = '2026-01-01';
    const D = await visit(clone(STOCK), c2);
    ok('the two reports of other days: "—" for small searches, the rest as before', lines(D).length > 0 && J(D, `TJB.on.filter(j => j.g.brand === 'SP').every(j => j.small === null) && TJB.on.some(j => j.g.brand === 'CPC' && j.small !== null)`) && /66\.7% 60 orders — not known/.test(strip(row(D, 'runner big (broad)'))), lines(D));
    // one brand picked: its own lines alone; none with a change: no section, no empty table
    const E = await visit(clone(STOCK), null, { vals: { tdyBrand: 'CPC' } });
    ok('one brand picked: only its lines', lines(E).length > 0 && lines(E).every(x => x.b === 'CPC') && !/Ridhi/.test(strip(html(E))), lines(E));
    E.run(`TJB.its = new Map(); tdjPaint()`);
    ok('no change for any keyword: no section, no empty table', E.els.tdyJobs.innerHTML === '', E.els.tdyJobs.innerHTML);
    // many: 8 at first, then 20 more at a time
    const c3 = dear(), more = 31;
    for (let n = 0; n < more; n++) { [c3.targeting.d.SP.rows, c3.tgtSettled.d.SP.rows].filter((x, i, l) => l.indexOf(x) === i).forEach(r => r.push({ t: 'runner extra ' + n, mt: 'EXACT', ag: 'aj1', cid: 'cj1', c: 150, sp: 90 + n, o: 6, s: 100 })); c3.adEntities.d.SP.kw.push(['kx' + n, 'aj1', 'cj1', 'runner extra ' + n, 'EXACT', 0.8, 'ENABLED', 0]); }
    const F = await visit(clone(STOCK), c3), sizes = [lines(F).length];
    const say = [strip(F.els.tdyJobs.innerHTML).match(/(\d+ of \d+) (Show (?:\d+ more|fewer))/)];
    for (const act of ['more', 'more', 'less']) { press(F, 'tdyMain', '[data-tdj]', { tdj: act }); sizes.push(lines(F).length); say.push(strip(F.els.tdyJobs.innerHTML).match(/(\d+ of \d+) (Show (?:\d+ more|fewer))/)); }
    const all36 = J(F, 'tdjNow().list.length');
    ok('eight at first, twenty more at a time, every one can be reached', all36 > 28 && sizes.join() === [8, 28, all36, 8].join() && say.map(m => m && m[2]).join() === `Show 20 more,Show ${all36 - 28} more,Show fewer,Show 20 more`, [all36, sizes, say.map(m => m && m.slice(1))]);
    // a campaign with odd signs in its name
    const c4 = dear(); [c4.adGroup.d.SP.names, c4.stSettled.d.SP.names, c4.targeting.d.SP.names, c4.tgtSettled.d.SP.names].forEach(x => { x.cj1 = 'SP $& " onmouseover=alert(1) x='; }); c4.adEntities.d.SP.cp.cj1[0] = 'SP $& " onmouseover=alert(1) x=';
    const O = await visit(clone(STOCK), c4), odd = row(O, 'runner big (broad)');
    ok('a campaign with odd signs in its name stays text in every button', !/this suggestion/.test(odd) && !/" onmouseover/.test(odd) && (odd.match(/aria-label="[^"]*\$&amp; &quot; onmouseover=alert\(1\) x="/g) || []).length === 4, odd);
  }

  console.log('\n== BUTTONS ==');
  {
    const st = clone(STOCK), D = await visit(st);
    const n0 = J(D, `TDY.T.list.find(a => a.id === 'lower').c.n`);
    await push(D, 'add', 'runner big');
    const it = items(st)[0];
    ok('Add to bulk file: approved by this person, in the shared review list, ready for the file', items(st).length === 1 && it.status === 'approved' && it.kind === 'bid' && it.kw === 'runner big' && it.trail.map(e => e.act).join() === 'added,approved' && it.trail[1].person === 'Asha' && it.tdy === 'lower' && D.run('tdyReady()') === 1, items(st));
    ok('…said, and the line stays, saying where it is', /“runner big \(broad\)” added to the bulk file\./.test(strip(D.els.pkToast.innerHTML) || D.els.pkToast.textContent) && /In the bulk file/.test(row(D, 'runner big (broad)')) && !/Add to bulk file/.test(row(D, 'runner big (broad)')), [D.els.pkToast.innerHTML, strip(row(D, 'runner big (broad)'))]);
    ok('…and its card counts one fewer', J(D, `TDY.T.list.find(a => a.id === 'lower').c.n`) === n0 - 1, [n0, J(D, `TDY.T.list.find(a => a.id === 'lower').c`)]);
    await push(D, 'add', 'runner big');
    ok('pressed again: not twice', items(st).length === 1);
    const S2 = clone(STOCK), D2 = await visit(S2);
    press(D2, 'tdyMain', '[data-tdj]', { tdj: 'add', k: key(D2, 'runner big') }); press(D2, 'tdyMain', '[data-tdj]', { tdj: 'add', k: key(D2, 'runner big') });
    await settle(150);
    ok('…nor pressed twice at once', items(S2).length === 1, items(S2).map(x => x.status));
    // the window of its card, for a day before the record was read: done at once, and the line is gone, before and after the next count
    press(D2, 'tdyMain', '[data-tdj]', { tdj: 'done', k: key(D2, 'runner middle') }); await settle(120);
    D2.els.tdyDlg.on.change.forEach(f => f({ target: { closest: s => (s === '[data-tdyday]' ? { value: '2' } : null) } }));
    press(D2, 'tdyDlg', '[data-tdymark]'); await settle(5);
    D2.run('tdjPaint()');
    const soon = lines(D2).map(x => x.k);
    await settle(200);
    ok('ticked for an earlier day: the line goes at once, and stays away', items(S2).some(x => x.kw === 'runner middle' && x.status === 'done' && x.said === 1) && !soon.includes('runner middle') && !lines(D2).some(x => x.k === 'runner middle'), [items(S2).map(x => [x.kw, x.status, x.said]), soon]);
    await push(D, 'done', 'runner middle');
    const w = strip(D.els.tdyDlg.innerHTML);
    ok('Done: the window with this one change, ticked, and the day', /^What did you change in Amazon\? runner middle \(phrase\) · Ridhi · SP - Runner - Job 2 ✕ Tick only/.test(w) && /1 of 1 ticked/.test(w) && /Changed on/.test(w) && /Mark 1 as done/.test(w), w);
    press(D, 'tdyDlg', '[data-tdymark]'); await settle(200);
    const h = items(st).find(x => x.hand);
    ok('…followed like any change made by hand', h && h.status === 'exported' && h.kw === 'runner middle' && h.tdy === 'lower' && h.trail.map(e => e.act).join() === 'added,by-hand' && /Done by hand/.test(row(D, 'runner middle (phrase)')), [h, strip(row(D, 'runner middle (phrase)'))]);
    press(D, 'tdyDlg', '[data-tdyunmark]'); await settle(200);
    press(D, 'tdyDlg', '[data-tdyx]');
    ok('…Undo: the line has its buttons again', /Add to bulk file/.test(row(D, 'runner middle (phrase)')), strip(row(D, 'runner middle (phrase)')));
    await push(D, 'done', 'runner middle');
    press(D, 'tdyDlg', '[data-tdymark]'); await settle(200);
    press(D, 'tdyDlg', '[data-tdyx]');
    ok('…ticked again: an item of its own, the one taken back keeps its history', items(st).filter(x => x.kw === 'runner middle').map(x => x.status).sort().join() === 'exported,removed', items(st).map(x => [x.kw, x.status]));
    // postponed here is postponed on Search Term Analysis
    await push(D, 'snooze', 'runner small');
    ok('Postpone asks until when', /^Postpone “runner small \(exact\) · SP - Runner - Job 3”/.test(strip(D.els.mkAsk.innerHTML)), strip(D.els.mkAsk.innerHTML));
    D.run('mkAskOk()'); await settle(200);
    ok('…the line goes, the foot says so, and Search Term Analysis has it put away too', !row(D, 'runner small (exact)') && /1 postponed or removed Show/.test(strip(html(D))) && D.run(`!!staMarkOf(staModel('ALL', '30').tgAll.find(g => g.kw === 'runner small'))`), strip(html(D)).slice(-300));
    // one that a search's card holds: put away on its line, its card leaves the bid out too
    const com = J(D, `(j => j && [j.k, j.g.kw])(TJB.on.find(j => j.id === 'combine' && j.g.brand === 'SP'))`), of = C2 => C2.run(`tdyChanges(TDY.T.list.find(a => a.id === 'combine')).then(x => JSON.stringify([x.go.map(y => y.it.pathKey), x.no]))`).then(JSON.parse);
    const was = await of(D);
    press(D, 'tdyMain', '[data-tdj]', { tdj: 'dismiss', k: com[0] }); await settle(20);
    D.run('mkAskOk()'); await settle(200);
    const now = await of(D);
    ok('a bid that the Consolidate card holds, removed on its line: the card leaves it out too, and says why', was[0].includes(com[0]) && !now[0].includes(com[0]) && now[1].some(x => x[0] === 'Its keyword was postponed or removed'), [com, was, now]);
    // … and the card whose campaign has no other keyword to lower gives that reason too, not that none is too expensive
    {
      const F = await visit(clone(STOCK)), why = () => F.run(`tdyChanges(TDY.T.list.find(a => a.id === 'lower')).then(x => JSON.stringify(Object.fromEntries(x.no)))`).then(JSON.parse);
      const a = await why();
      await push(F, 'dismiss', 'runner big'); F.run('mkAskOk()'); await settle(200);
      const b = await why(), AWAY = 'Its keyword was postponed or removed', NONE = 'No keyword there is judged too expensive yet';
      ok('one removed on its line: the card of its campaign says so', !a[AWAY] && b[AWAY] === 1 && (b[NONE] || 0) === (a[NONE] || 0), [a, b]);
    }
    // the focus stays on the line, however often the section is drawn anew
    {
      const F = await visit(clone(STOCK)), at = [], btns = h => [...h.matchAll(/<button ([^>]*)>/g)].map(m => { const a = [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(x => ({ name: x[1], value: x[2] })), of = n => (a.find(x => x.name === n) || {}).value;
        const b = { tagName: 'BUTTON', attributes: a, off: / disabled/.test(m[1]), isConnected: true, classList: (of('class') || '').split(' '), dataset: { tdj: of('data-tdj') }, getAttribute: n => (of(n) === undefined ? null : of(n)), focus() { at.push(of('aria-label') || of('title')); F.document.activeElement = b; } }; return b; });
      const trs = () => [...F.els.tdyJobs.innerHTML.matchAll(/<tr data-tdjk="([^"]*)">(.*?)<\/tr>/g)].map(m => { const l = btns(m[2]); return { dataset: { tdjk: m[1] }, querySelector: q => l.find(b => !b.off && (!/data-tdj=/.test(q) || q.includes(`[data-tdj="${b.dataset.tdj}"]`))) || null }; });
      F.els.tdyJobs.querySelectorAll = trs;
      F.document.querySelectorAll = () => btns(F.els.tdyJobs.innerHTML);
      F.document.activeElement = null;
      await push(F, 'add', 'runner big');
      ok('added to the file: the focus goes to where the line says it is now', at.length > 0 && at.every(x => x === 'Open the bulk file'), at);
      // a window from a line is open, and the line above goes: Cancel is back on the same keyword, not on the one that took its place
      const from = btns(row(F, 'runner costly') || row(F, 'runner middle (phrase)')).find(b => b.dataset.tdj === 'snooze'), nm = from.getAttribute('aria-label');
      F.B = from; from.isConnected = false;
      F.run(`mkAsk('snooze', [{ page: 'st', key: 'x', brand: 'SP', label: 'x' }], { from: B })`);
      F.run(`(k => { ST_RL.items.unshift({ id: 'z', kind: 'bid', pathKey: k, status: 'done', doneAt: Date.now(), bid: { from: null, to: 0.6, dir: 'down' } }); ST_RL.items = ST_RL.items.filter(x => x.pathKey !== k || x.id === 'z'); ST_RL.stamp++; STM = null; tdjPaint(); })(TJB.on[0].k)`);
      at.length = 0;
      F.run('mkAskClose()');
      ok('…Cancel after the lines moved: back on the same keyword', at.length === 1 && at[0] === nm && /^Postpone/.test(nm), [nm, at]);
    }
    // somebody else is quicker
    const n1 = items(st).length, twin = J(D, `Object.assign({}, TJB.on.find(j => j.g.kw === 'runner never sold').it, { id: 'other', status: 'approved' })`);
    D.run(`TJB.on.find(j => j.g.kw === 'runner never sold').on = null; ST_RL.items.unshift(${JSON.stringify(twin)})`);
    await push(D, 'add', 'runner never sold');
    ok('the same change put on the list by somebody else meanwhile: not a second one, and said', items(st).length === n1 && /was put on the review list, or marked as done, by somebody meanwhile/.test(strip(D.els.pkToast.innerHTML) || D.els.pkToast.textContent), D.els.pkToast.innerHTML);
    // every line put away: how to bring them back is still said
    D.run(`TJB.on.forEach(j => MK.m.set(mkId('st', staMarkKey(j.g)), ['snooze', Date.now(), Date.now() + 864e5, 'Asha', 'st', j.g.brand, 'x', ''])); ST_RL.items = []; tdjPaint()`);
    ok('all of them put away: the way back stays', /^Biggest keywords: \d+ postponed or removed Show$/.test(strip(D.els.tdyJobs.innerHTML)), strip(D.els.tdyJobs.innerHTML));
    ok('nothing in this file calls Amazon', !/pkApply|staApply|igApply|\/sp\/|baCall/i.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app', 'ads', 'today-jobs.js'), 'utf8')));
  }
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); });
