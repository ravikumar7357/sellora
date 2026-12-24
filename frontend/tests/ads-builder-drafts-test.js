/* OUR OWN TEST (never touched by the sync): A SAVED DRAFT OF THE CAMPAIGN BUILDER STAYS AS IT WAS SAVED (24 Dec 2026), without a browser, over the real files
 * and the made-up account of ads-builder-goals-test.js. Before this, only the goal Best words kept its picked words: a draft of New product, Own brand or Rivals
 * picked again every time it was opened (2 pages became 40 in one night's check), and every goal's campaigns and budgets followed the newer figures.
 *   EVERY GOAL   saved one day, opened the next with newer figures: the same words and pages, in the same campaigns, with the same budgets; what passes
 *                now and did not then is offered apart ("New since saved") and joins only by hand; the page says what is different
 *   THE RULES    are still looked at every day: a picked word or page that does not pass today is left out with its reason, and is back when it passes
 *   BUDGETS      a campaign keeps its saved budget while it holds what it held then; a typed budget or total goes first, as before
 *   OLDER ONES   a draft saved before this change opens with the words, pages and budgets of its saved campaigns
 *   BY HAND      add, take out, another goal and back, a save that fails
 *   THE MATHS    cbKeep, cbKept, cbKeptBud, cbNewer, cbSince, lndKeepOf and the picked ones of each goal, each by itself
 * Nothing is sent anywhere: the store, the backend and the page are stand-ins.
 *   node tests/ads-builder-drafts-test.js */
'use strict';
const { settle, strip } = require('./ads-today-test.js');
const { page, NEW } = require('./ads-builder-goals-test.js');
const { press, change, NAP, TC } = require('./ads-builder-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 1100) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const J = JSON.stringify, AUTO = 'TARGETING_EXPRESSION_PREDEFINED';

// What stands in a build: its words and pages, its campaigns with what each holds and its budget, and what is left out, by reason.
const seen = P => P.json(`(() => { const B = CB.b, X = cbBuild(cbModel()), out = {}; X.out.forEach(o => (out[o.why] = out[o.why] || []).push(o.w.a || o.w.t));
  return { w: X.words.map(w => w.t), p: X.pages.map(p => p.a), camps: X.camps.map(c => [c.key, c.bud, c.words.map(x => x.t).concat(c.pages.map(x => x.a))]), bud: X.bud, out, changed: cblChanged(B), draft: B.id }; })()`);
const body = P => strip(P.els.cbBody.innerHTML);
// The next day's figures: rows of search terms added (a row: [term, clicks, spend, orders, sales]), others changed, then the page drawn again.
const day = (P, add, each) => P.run(`(() => { const R = ST.set.d.SP.rows; ${J(add || [])}.forEach(([t, c, sp, o, s]) => R.push({ t, ag: 'nauto', cid: 'cNA', c, sp, o, s, i: c * 20, kw: 'close-match', mt: '${AUTO}' }));
  (${each || '() => {}'})(R); STS.stamp = (STS.stamp || 0) + 1; STM = null; Object.keys(CB_STM).forEach(k => delete CB_STM[k]); CB.m = null; renderBuilder(); })()`);
const docs = P => Object.entries(P.docs).filter(([k]) => k.startsWith('adsActions/')).map(x => x[1]);
const draftOf = P => P.run(`ST_RL.items.find(x => x.status === 'draft').id`);
// Opened as a person does it: Open under Launched; or by its address, as a reload does it.
const open = async (P, id) => { P.run('CB.b = null;'); await press(P, '[data-lnddraft]', { lnddraft: id }); };
const reload = (P, id) => P.run(`CB.b = null; location.hash = '#cbuild?tab=build&d=${id}'; cbFromHash(true); cblIn(true); renderBuilder();`);

(async () => {
  console.log('== NEW PRODUCT: THE TEN WORDS OF THE DAY IT WAS SAVED ==');
  let P = await page();
  P.build('SP|' + NEW, 'new');
  let x0 = seen(P);
  await press(P, '[data-cbdraft]');
  let d = P.json(`ST_RL.items.find(x => x.status === 'draft')`), id = d.id;
  same('saved: the draft holds its picked words, the campaigns they are in with their budgets, and what else passed', [d.draft.only.map(p => p.t), d.draft.camps.map(c => [c.k, c.bud, c.ks.length]), d.draft.seen],
    [x0.w, [['auto', 10, 0], ['phrase', 10, 5]], []]);
  ok('…and it can be stored: no list inside a list, no word as the name of a field', !/\[\[/.test(J(docs(P)[0])) && d.draft.only.every(p => typeof p.k === 'string' && typeof p.t === 'string'), d.draft);
  same('the build that was just saved is the same build, and not "changed"', [seen(P).w, seen(P).camps, seen(P).changed], [x0.w, x0.camps, false]);
  // the next day three other words sell far better for napkins, and one that was held back passes
  const better = [['party napkins', 90, 30, 30, 900], ['wedding napkins', 80, 28, 25, 800], ['blue napkins', 70, 21, 22, 700]], floral = `R => R.forEach(r => { if (r.t === 'floral napkins') r.c += 10; })`;
  day(P, better, floral);
  await open(P, id);
  let x1 = seen(P);
  same('opened the next day: the same words, in the same order, in the same two campaigns, with the same budgets', [x1.w, x1.camps, x1.bud], [x0.w, x0.camps, x0.bud]);
  same('…what passes now and did not then stands apart, and nothing of it is in', x1.out.newer.slice().sort(), ['blue napkins', 'floral napkins', 'party napkins', 'wedding napkins']);
  same('…each word is still blocked in the auto campaign, and no other is', P.json(`cbBuild(cbModel()).camps[0].neg.map(n => n.t)`), x0.w);
  ok('…it is not "changed": nobody touched it', x1.changed === false && x1.draft === id);
  ok('the page says so, with a way to see them', /4 words pass now that did not when this draft was saved\. They are not added: see New since saved \./.test(body(P)) && /Left out: .*New since saved 4/.test(body(P)), body(P));
  P.build('SP|' + NEW, 'new');
  ok('a new build of the same product, not the draft: Sellora picks anew (the draft\'s own first campaigns stand in its way)', seen(P).w.includes('party napkins') && !seen(P).draft, seen(P));
  await open(P, id);
  await press(P, '[data-cbleft]', { cbleft: 'newer', cbsee: '1' });
  ok('"see New since saved" lists them, each with Add', P.run('CB.b.left') === 'newer' && (P.els.cbBody.innerHTML.match(/data-cbadd=/g) || []).length === 4, body(P));
  await press(P, '[data-cbadd]', { cbadd: P.run(`cbModel().words.find(w => w.t === 'party napkins').k`) });
  x1 = seen(P);
  same('one of them added by hand joins, the others stay out', [x1.w.includes('party napkins'), x1.w.length, x1.out.newer.length, x1.changed], [true, 6, 3, true]);
  await press(P, '[data-cbdraft]');
  day(P, [['green napkins', 60, 20, 20, 600]]);
  reload(P, id);
  x1 = seen(P);
  same('saved again and opened by its address after another night: the six words; only what is new since THAT save is called new', [x1.w.length, x1.w.includes('party napkins'), x1.out.newer, (x1.out.you || []).slice().sort()], [6, true, ['green napkins'], ['blue napkins', 'floral napkins', 'wedding napkins']]);

  console.log('== OWN BRAND: THE SEARCHES AND PAGES OF THE DAY IT WAS SAVED ==');
  P = await page();
  P.run('CBC.PAGES = 4;');      // (the made-up account has six own pages: with room for four, which four is a choice)
  P.build('SP|' + NAP, 'own');
  x0 = seen(P);
  same('to begin with: two searches and four of your pages, $15 a day', [x0.w, x0.p, x0.bud, x0.out.you], [['ridhi napkins', 'ridhi'], ['B0NAPKIN01', 'B0NAPKIN02', 'B0TCLOTH01', 'B0NAPKIN03'], 15, ['B0NAPKIN04']]);
  await press(P, '[data-cbdraft]');
  id = draftOf(P);
  // the next day: five more searches with the brand's name sell, and another size sells best
  const brand = ['cloth', 'dinner', 'table', 'linen', 'party'].map(w => [`ridhi ${w} napkins`, 400, 160, 60, 1600]);
  day(P, brand);
  P.run('__pace.B0NAPKIN05 = 90; __pace.B0NAPKIN04 = 60; renderBuilder();');
  await open(P, id);
  x1 = seen(P);
  same('opened the next day: the same two searches and the same four pages, in the same campaigns, $15 a day', [x1.w, x1.p, x1.camps, x1.bud], [x0.w, x0.p, x0.camps, 15]);
  same('…the five new searches and the size that sells best now are offered, not taken', [x1.out.newer.filter(t => /^ridhi/.test(t)).length, x1.out.newer.includes('B0NAPKIN05'), x1.out.you], [5, true, ['B0NAPKIN04']]);
  ok('the page says how many, words and pages apart', /5 words and 1 page pass now that did not when this draft was saved\. They are not added/.test(body(P)), body(P));
  const live = await page();
  live.run('CBC.PAGES = 4;');
  live.build('SP|' + NAP, 'own');
  day(live, brand);
  live.run('__pace.B0NAPKIN05 = 90; __pace.B0NAPKIN04 = 60; renderBuilder();');
  ok('a build that is not saved still follows the figures: seven searches, the pages of today, a higher budget', seen(live).w.length === 7 && seen(live).p[0] === 'B0NAPKIN05' && seen(live).bud > 15 && !('newer' in seen(live).out), seen(live));
  // a goal and back
  await press(P, '[data-cbgoal]', { cbgoal: 'rivals' });
  const riv = seen(P);
  await press(P, '[data-cbgoal]', { cbgoal: 'own' });
  same('another goal is not held to these picks (Rivals picks its own pages); back on Own brand they are there again', [riv.p, riv.w, seen(P).w, seen(P).p, seen(P).bud], [['B0ABCDEFGH'], [], x0.w, x0.p, 15]);

  console.log('== RIVALS: THE PAGES OF THE DAY IT WAS SAVED ==');
  P = await page();
  P.build('SP|' + NAP, 'rivals');
  await P.type('B0RIVAL001');
  x0 = seen(P);
  await press(P, '[data-cbdraft]');
  id = draftOf(P);
  const rivals = [100, 101, 102, 103].map(i => ['b0rival' + i, 40, 10, 6, 200]);
  day(P, rivals);
  await open(P, id);
  x1 = seen(P);
  same('opened the next day: the same two pages, one campaign, the same budget', [x1.p, x1.camps, x1.bud], [x0.p, x0.camps, x0.bud]);
  same('…the four pages that sell now are offered apart', x1.out.newer, ['B0RIVAL100', 'B0RIVAL101', 'B0RIVAL102', 'B0RIVAL103']);
  await P.type('B0RIVAL555');
  same('a page typed into the open draft comes in (a typed page is the person\'s own pick)', seen(P).p, ['B0RIVAL001', 'B0RIVAL555', 'B0ABCDEFGH']);
  ok('…and its campaign, which holds more now than it was saved with, gets today\'s budget by the rule, not a kept one', seen(P).camps[0][1] === P.json(`cbBud(cbBuild(cbModel()).camps[0].day)`), seen(P).camps);
  // the page it sold on has no order in these days any more
  await open(P, id);
  day(P, [], `R => R.forEach(r => { if (r.t === 'b0abcdefgh') Object.assign(r, { o: 0, s: 0 }); })`);
  x1 = seen(P);
  same('a picked page that sold nothing in these days is said, not lost, and no other takes its place', [x1.p, x1.out.none, x1.out.newer.length], [['B0RIVAL001'], ['B0ABCDEFGH'], 4]);
  ok('…the page says it', /1 page of this draft is left out today: No order\./.test(body(P)), body(P));
  day(P, [], `R => R.forEach(r => { if (r.t === 'b0abcdefgh') Object.assign(r, { o: 4, s: 100 }); })`);
  same('…and it is back with its orders, the budget as saved', [seen(P).p, seen(P).bud], [x0.p, x0.bud]);

  console.log('== BEST WORDS: THE SAME CAMPAIGNS AND BUDGETS ==');
  P = await page();
  P.build('SP|' + NAP, 'best');
  x0 = seen(P);
  same('to begin with: five words in three campaigns, $18 a day', [x0.w.length, x0.camps.map(c => [c[1], c[2].length]), x0.bud], [5, [[8, 1], [5, 1], [5, 3]], 18]);
  await press(P, '[data-cbdraft]');
  id = draftOf(P);
  // the next day "table napkins" has 14 orders (10 give a word its own campaign), every word costs more a day, and "floral napkins" passes
  const more = `R => R.forEach(r => { if (r.t === 'table napkins') { r.o += 8; r.s += 320; } if (r.s > 0 && r.ag !== 'tauto') { r.c *= 3; r.sp *= 3; r.o *= 3; r.s *= 3; } if (r.t === 'floral napkins') r.c += 10; })`;
  const fresh = await page();
  fresh.build('SP|' + NAP, 'best');
  day(fresh, [], more);
  ok('(a build that is not saved follows them: more campaigns, a higher budget)', seen(fresh).camps.length > 3 && seen(fresh).bud > 18, seen(fresh));
  day(P, [], more);
  await open(P, id);
  x1 = seen(P);
  same('opened the next day: the same five words in the same three campaigns, $18 a day', [x1.w.slice().sort(), x1.camps.map(c => [c[0], c[1], c[2].slice().sort()]), x1.bud], [x0.w.slice().sort(), x0.camps.map(c => [c[0], c[1], c[2].slice().sort()]), 18]);
  ok('…"table napkins" is still with the others, not in a campaign of its own', x1.camps[2][2].includes('table napkins'));
  same('…and the word that passes now is offered', x1.out.newer, ['floral napkins']);
  ok('Launched shows the draft with the same count and money as the build', (() => { P.run(`CB.tab = 'launched'; renderBuilder();`); const t = body(P); P.run(`CB.tab = 'build'; renderBuilder();`); return /3 campaigns, 5 words · \$18 a day/.test(t); })());
  same('start bids follow today\'s cost a click, never over what the target allows', P.json(`cbBuild(cbModel()).camps.flatMap(c => c.words.map(x => x.bid === cbBid(x.w, cbLift(x.w.acos, cbBuild(cbModel()).tgt, 0))))`), [true, true, true, true, true]);
  // by hand: a word added to the shared campaign, then a typed budget, then a typed total
  await press(P, '[data-cbadd]', { cbadd: P.run(`cbModel().words.find(w => w.t === 'floral napkins').k`) });
  x1 = seen(P);
  same('a word added by hand was not in the draft, so it goes by today\'s rule (12 orders: a campaign of its own, with today\'s budget); the three saved ones stay as saved', [x1.camps.map(c => c[2].slice().sort()), [x1.camps[0][1], x1.camps[1][1], x1.camps[3][1]], x1.camps[2][1] === P.json(`cbBud(cbBuild(cbModel()).camps[2].day)`)],
    [[['cloth napkins'], ['cotton napkins'], ['floral napkins'], x0.camps[2][2].slice().sort()], [8, 5, 5], true]);
  await press(P, '[data-cbdrop]', { cbdrop: P.run(`cbModel().words.find(w => w.t === 'floral napkins').k`) });
  same('…taken out again: as saved again', [seen(P).camps.map(c => c[1]), seen(P).bud], [[8, 5, 5], 18]);
  await press(P, '[data-cbdrop]', { cbdrop: P.run(`cbModel().words.find(w => w.t === 'dinner napkins').k`) });
  x1 = seen(P);
  same('a saved word taken out by hand: the campaign it was in holds less than was saved, so that one gets today\'s budget; the two others keep theirs', [x1.camps.map(c => c[2].length), [x1.camps[0][1], x1.camps[1][1]], x1.camps[2][1] === P.json(`cbBud(cbBuild(cbModel()).camps[2].day)`), /left out today/.test(body(P))], [[1, 1, 2], [8, 5], true, false]);
  await press(P, '[data-cbadd]', { cbadd: P.run(`cbModel().words.find(w => w.t === 'dinner napkins').k`) });
  same('…put back: as saved again', [seen(P).camps.map(c => c[1]), seen(P).bud], [[8, 5, 5], 18]);
  await change(P, { cbbud: 'rest' }, '9');
  same('a typed budget goes first', seen(P).camps.map(c => c[1]), [8, 5, 9]);
  await change(P, { cbtotal: '1' }, '40');
  same('a typed total is shared out over the campaigns, as before', [seen(P).bud, seen(P).camps.length], [40, 3]);
  // the rules, every day
  await open(P, id);
  day(P, [], `R => R.forEach(r => { if (r.t === 'linen napkins') r.sp = r.s * 0.9; })`);
  x1 = seen(P);
  same('a picked word whose ACoS is too high today is left out, with the reason; the campaign it was in gets today\'s budget', [x1.w.includes('linen napkins'), x1.out.acos.includes('linen napkins'), x1.camps.length, x1.camps[2][2].length], [false, true, 3, 2]);
  ok('…the page says it', /1 word of this draft is left out today: ACoS too high\./.test(body(P)), body(P));
  ok('…and it is not in the file\'s rows', !J(P.json(`lnfRows(cbLaunch(cbBuild(cbModel()), cbModel(), false)).rows`)).includes('linen napkins'));

  console.log('== A SAVE THAT FAILS, AND A DRAFT THAT MAKES NO CAMPAIGN ==');
  P = await page();
  P.build('SP|' + NAP, 'own');
  P.run(`var staRlSave0 = staRlSave; staRlSave = async () => { throw new Error('no'); };`);
  await press(P, '[data-cbdraft]');
  ok('not saved: it says so, and nothing is kept (the build goes on following the figures)', /Draft not saved/.test(strip(P.els.pkToast.innerHTML)) && P.run('CB.b.only') === null && P.run('CB.b.kept') === null && !P.run('CB.b.id'), strip(P.els.pkToast.innerHTML));
  P = await page();
  P.build('SP|' + TC, 'rivals');
  same('a build with nothing in it yet', [seen(P).p, seen(P).camps], [[], []]);
  await press(P, '[data-cbdraft]');
  d = P.json(`ST_RL.items.find(x => x.status === 'draft')`);
  ok('saved half done: it keeps no picks, so what sells later comes in by itself', !!d && d.draft.only === undefined && d.draft.camps === undefined && P.run('CB.b.only') === null, d && d.draft);

  console.log('== A DRAFT SAVED BEFORE THIS CHANGE ==');
  for (const [goal, key, type] of [['own', 'SP|' + NAP, ''], ['rivals', 'SP|' + NAP, 'B0RIVAL001'], ['new', 'SP|' + NEW, ''], ['best', 'SP|' + NAP, '']]) {
    P = await page();
    P.build(key, goal);
    if (type) await P.type(type);
    x0 = seen(P);
    await press(P, '[data-cbdraft]');
    // as the older page saved it: no campaigns and nothing seen in it, and picked words for Best words alone
    P.run(`(x => { delete x.draft.camps; delete x.draft.seen; ${goal === 'best' ? '' : 'delete x.draft.only;'} })(ST_RL.items.find(x => x.status === 'draft')); ST_RL.stamp++;`);
    day(P, [['ridhi cloth napkins', 40, 16, 6, 160], ['b0rival100', 40, 10, 6, 200], ['party napkins', 90, 30, 30, 900]], `R => R.forEach(r => { if (r.t === 'table napkins') { r.o += 8; r.s += 320; } })`);
    await open(P, draftOf(P));
    x1 = seen(P);
    same(`${goal}: the words, pages, campaigns and budgets of its saved campaigns`, [x1.w.slice().sort(), x1.p, x1.camps.map(c => [c[0], c[1], c[2].length]), x1.bud], [x0.w.slice().sort(), x0.p, x0.camps.map(c => [c[0], c[1], c[2].length]), x0.bud]);
    ok('…what else passes is offered as not picked (nobody knows what was new: it kept no list of that)', (x1.out.you || []).length > 0 && !x1.out.newer && x1.changed === false, x1.out);
  }

  console.log('== THE MATHS, EACH BY ITSELF ==');
  const C = await page();
  const K = `cbKept({ camps: [{ k: 'SP|a', bud: 12, ks: ['SP|a'] }, { k: 'rest', bud: 7, ks: ['SP|b', 'SP|c'] }], seen: ['SP|x'] })`, w = (k, o) => `{ k: 'SP|${k}', t: '${k}', o: ${o}, s: ${o * 10}, day: 1, cpc: 0.5, acos: 10 }`;
  same('cbKept: the campaigns, where each word was, what was seen, the budget of all', C.json(`(K => [[...K.camps].map(([k, c]) => [k, c.bud, [...c.ks]]), [...K.where], [...K.seen], K.bud])(${K})`), [[['SP|a', 12, ['SP|a']], ['rest', 7, ['SP|b', 'SP|c']]], [['SP|a', 'SP|a'], ['SP|b', 'rest'], ['SP|c', 'rest']], ['SP|x'], 19]);
  same('…nothing kept: null (no campaign, or no draft); an older draft has no list of what was seen', C.json(`[cbKept(null), cbKept({}), cbKept({ camps: [] }), cbKept({ camps: [{ k: 'rest', bud: 5, ks: [] }] }).seen]`), [null, null, null, null]);
  const camps = (ws, more) => `cbCamps(Object.assign({ words: [${ws}], prod: 'P', asin: 'B0X', tgt: 35, roof: 0, taken: new Set(), bids: {}, buds: {}, total: null, kept: ${K} }, ${more || '{}'})).map(c => [c.key, c.bud, c.words.map(x => x.t)])`;
  same('a saved word stays where it was saved: "b" has 30 orders now and stays with "c"; "a" has 2 and stays alone; the budgets as saved', C.json(camps([w('a', 2), w('b', 30), w('c', 4)].join())), [['SP|a', 12, ['a']], ['rest', 7, ['b', 'c']]]);
  same('a word that was not in the draft goes by its orders: 10 or more alone, fewer with the others, whose budget is then today\'s', C.json(camps([w('a', 2), w('b', 30), w('c', 4), w('n', 11), w('m', 3)].join())), [['SP|n', 5, ['n']], ['SP|a', 12, ['a']], ['rest', 5, ['b', 'c', 'm']]]);
  same('a campaign that lost a word: today\'s budget; the other keeps its own', C.json(camps([w('a', 2), w('b', 30)].join())), [['SP|a', 12, ['a']], ['rest', 5, ['b']]]);
  same('a typed budget first; a typed total shared out, no kept budget in it', [C.json(camps([w('a', 2), w('b', 30), w('c', 4)].join(), `{ buds: { rest: 9 } }`)).map(c => c[1]), C.json(camps([w('a', 2), w('b', 30), w('c', 4)].join(), `{ total: 30 }`)).map(c => c[1])], [[12, 9], [15, 15]]);
  same('no draft: by the orders, as before', C.json(camps([w('a', 2), w('b', 30), w('c', 4)].join(), '{ kept: null }')).map(c => [c[0], c[2]]), [['SP|b', ['b']], ['rest', ['c', 'a']]]);
  same('cbNewer: what passes and is not picked is new when it was neither seen nor in the draft nor taken out by hand; without a list of what was seen, nothing is', C.json(`[${K}, cbKept({ camps: [{ k: 'rest', bud: 5, ks: ['SP|b'] }] }), null].map(K => cbNewer(['SP|x', 'SP|b', 'SP|d', 'SP|n', 'SP|q'].map((k, i) => ({ w: { k }, why: i === 4 ? 'acos' : 'you' })), K, new Set(['SP|d'])).map(o => o.why))`),
    [['you', 'you', 'you', 'newer', 'acos'], ['you', 'you', 'you', 'you', 'acos'], ['you', 'you', 'you', 'you', 'acos']]);
  same('cbSince: the draft\'s own that the rules leave out today (not what a person took out), and the new ones', C.json(`(S => [S.gone.map(o => o.w.k), S.fresh.map(w => w.k)])(cbSince({ out: [{ w: { k: 'SP|a' }, why: 'acos' }, { w: { k: 'SP|b' }, why: 'you' }, { w: { k: 'SP|c' }, why: 'win' }, { w: { k: 'SP|n' }, why: 'newer' }, { w: { k: 'SP|z' }, why: 'orders' }] }, ${K}, new Set(['SP|c'])))`), [['SP|a'], ['SP|n']]);
  same('cbKeep: lists only, what a campaign holds by its keys', C.json(`cbKeep({ camps: [{ key: 'pages', bud: 6, words: [], pages: [{ w: { k: 'a:B01' } }] }], out: [{ w: { k: 'a:B02' }, why: 'you' }, { w: { k: 'a:B03' }, why: 'newer' }, { w: { k: 'a:B04' }, why: 'win' }] })`), { camps: [{ k: 'pages', bud: 6, ks: ['a:B01'] }], seen: ['a:B02', 'a:B03'] });
  const mk = t => `{ k: 'SP|' + staWordKey('${t}'), key: staWordKey('${t}'), brand: 'SP', t: '${t}', o: 9, c: 50, acos: 10, box: 'find', pk: 'P', fams: new Map([['P', { o: 9 }]]) }`;
  const ideas = (only, more) => C.json(`(r => [r.in.map(w => w.t), r.out.map(o => [o.w.t, o.why])])(cbIdeas(Object.assign({ words: [${['cloth napkins', 'red napkins', 'blue napkins'].map(mk).join()}], brand: 'SP', like: () => true, types: [], tgt: 35, running: new Map(), taken: new Map(), typed: [], force: new Set(), drop: new Set(), only: ${only} }, ${more || '{}'})))`);
  same('New product, picked: only those; the others that pass are offered; one that sells no more is said', ideas(`new Map([['SP|' + staWordKey('red napkins'), 'red napkins'], ['SP|' + staWordKey('gone napkins'), 'gone napkins']])`), [['red napkins'], [['cloth napkins', 'you'], ['blue napkins', 'you'], ['gone napkins', 'none']]]);
  same('…one put in by hand joins the picked ones; nothing picked: all of them, as before', [ideas(`new Map([['SP|' + staWordKey('red napkins'), 'red napkins']])`, `{ force: new Set(['SP|' + staWordKey('blue napkins')]) }`)[0], ideas('null')[0]], [['red napkins', 'blue napkins'], ['cloth napkins', 'red napkins', 'blue napkins']]);
  const pg = (a, o) => `['${a}', { k: 'a:${a}', a: '${a}', who: 'comp', o: ${o}, c: 40, sp: 5, s: 100, acos: 5, cpc: 0.2, day: 0.2 }]`;
  const pages = (goal, only, more) => C.json(`(r => [r.in.map(p => p.a), r.out.map(o => [o.w.a, o.why])])(cbPickPages(Object.assign({ goal: '${goal}', brand: 'SP', pk: 'P', seen: new Map([${[pg('B0AAAAAAA1', 6), pg('B0AAAAAAA2', 5), pg('B0AAAAAAA3', 0)].join()}]), typed: [], mine: ['B0MINE0001', 'B0MINE0002', 'B0MINE0003'], isOwn: () => false, isSister: () => false, paged: new Set(), taken: new Map(), tgt: 35, force: new Set(), drop: new Set(), only: ${only} }, ${more || '{}'})))`);
  same('Rivals, picked: only those; another that sells is offered; a picked one without an order is said; a typed one is in', pages('rivals', `new Map([['a:B0AAAAAAA2', 'B0AAAAAAA2'], ['a:B0AAAAAAA3', 'B0AAAAAAA3']])`, `{ typed: ['B0TYPED001'] }`), [['B0TYPED001', 'B0AAAAAAA2'], [['B0AAAAAAA1', 'you'], ['B0AAAAAAA3', 'none']]]);
  same('…a picked page where the ad runs by now: said as that; one taken out by hand: not picked', pages('rivals', `new Map([['a:B0AAAAAAA1', 'B0AAAAAAA1'], ['a:B0AAAAAAA2', 'B0AAAAAAA2']])`, `{ paged: new Set(['B0AAAAAAA1']), drop: new Set(['a:B0AAAAAAA2']) }`), [[], [['B0AAAAAAA1', 'win'], ['B0AAAAAAA2', 'you']]]);
  same('Own brand\'s pages, picked: those, in the order they were saved, the other pages of yours offered', pages('own', `new Map([['a:B0MINE0003', 'B0MINE0003'], ['a:B0MINE0001', 'B0MINE0001']])`), [['B0MINE0003', 'B0MINE0001'], [['B0MINE0002', 'you']]]);
  same('…nothing picked: the first of yours, as before', pages('own', 'null')[0], ['B0MINE0001', 'B0MINE0002', 'B0MINE0003']);
  const own = only => C.json(`(r => [r.in.map(w => w.t), r.out.map(o => [o.w.t, o.why])])(cbOwnWords({ words: [${['ridhi napkins', 'ridhi cloth'].map(mk).join()}].map(w => Object.assign(w, { box: 'own' })), brand: 'SP', pk: 'P', names: [], tgt: 50, running: new Map(), taken: new Map(), typed: [], force: new Set(), drop: new Set(), only: ${only} }))`);
  same('Own brand\'s searches, picked: only those; a picked one this product has no order from is said', own(`new Map([['SP|' + staWordKey('ridhi cloth'), 'ridhi cloth'], ['SP|' + staWordKey('ridhi gone'), 'ridhi gone'], ['a:B0MINE0001', 'B0MINE0001']])`), [['ridhi cloth'], [['ridhi napkins', 'you'], ['ridhi gone', 'none']]]);
  same('lndKeepOf, for a draft that kept less: the keys of its saved campaigns, one that stands alone only with 10 orders', C.json(`(r => [[...r.only], r.keep])(lndKeepOf({ goal: 'best', camps: [{ n: '1', words: [{ t: 'Big Word', o: 12 }] }, { n: '2', words: [{ t: 'small word', o: 4 }] }] }, t => 'SP|' + t.toLowerCase()))`),
    [[['SP|big word', 'Big Word'], ['SP|small word', 'small word']], { camps: [{ k: 'SP|big word', bud: 0, ks: ['SP|big word'] }, { k: 'rest', bud: 0, ks: ['SP|small word'] }] }]);
  same('…the other goals: a campaign\'s key by its kind, pages by their ASIN', C.json(`lndKeepOf({ goal: 'own', camps: [{ n: '1', type: 'exact', bud: 7, words: [{ t: 'ridhi' }] }, { n: '2', type: 'product', bud: 9, pages: [{ a: 'b0mine0001' }] }] }, t => 'SP|' + t).keep.camps.concat(lndKeepOf({ goal: 'new', camps: [{ n: '1', type: 'auto', bud: 10 }, { n: '2', type: 'phrase', bud: 10, words: [{ t: 'x y' }] }] }, t => 'SP|' + t).keep.camps)`),
    [{ k: 'brand', bud: 7, ks: ['SP|ridhi'] }, { k: 'pages', bud: 9, ks: ['a:B0MINE0001'] }, { k: 'auto', bud: 10, ks: [] }, { k: 'phrase', bud: 10, ks: ['SP|x y'] }]);
  await settle(10);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
