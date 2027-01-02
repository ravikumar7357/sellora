/* Dashboard › Overview (2 Jan 2027): the sums of sales/hov-calc.js, and how the page is wired into the menu.
 * Made-up figures only. Run: node frontend/scripts/run-tests.js hov */
const fs = require('fs');
const path = require('path');
const SRC = path.join(__dirname, '..', 'src');
const read = f => fs.readFileSync(path.join(SRC, f), 'utf8');
let fail = 0;
const ok = (name, cond, got) => { console.log((cond ? 'PASS  ' : 'FAIL  ') + name + (cond || got === undefined ? '' : '  → ' + JSON.stringify(got))); if (!cond) fail++; };
const C = new Function(read('app/sales/hov-calc.js')
  + '\nreturn { hovLaunchOf, HOV_NEW_MONTHS, hovYmOk, hovYmAdd, hovYmName, hovDaysIn, hovDays, hovIsNew, hovInGroup, hovRatio, hovPace, hovPts, hovView, hovKids, hovSort };')();

console.log('== months and days ==');
ok('a month moved across a year end', C.hovYmAdd('2026-12', 1) === '2027-01' && C.hovYmAdd('2026-01', -1) === '2025-12' && C.hovYmAdd('2026-06', -6) === '2025-12');
ok('its name', C.hovYmName('2026-12') === 'Dec \'26' && C.hovYmName('x') === '');
ok('its days', C.hovDaysIn('2026-02') === 28 && C.hovDaysIn('2028-02') === 29 && C.hovDaysIn('2026-12') === 31);
ok('the month still running counts its days so far; a finished one all of them', C.hovDays('2027-01', '2027-01', '2027-01-02') === 2 && C.hovDays('2026-12', '2027-01', '2027-01-02') === 31
  && C.hovDays('2027-01', '2027-01', '') === 31);

console.log('== new or old: the first sale, and 6 months ==');
ok('new = launched in the month on view or the five before it', C.HOV_NEW_MONTHS === 6 && ['2026-12', '2026-09', '2026-07'].every(f => C.hovIsNew(f, '2026-12', '2025-01')));
ok('…a month earlier is old; a launch after the month on view is not new in it', !C.hovIsNew('2026-06', '2026-12', '2025-01') && !C.hovIsNew('2027-01', '2026-12', '2025-01'));
ok('a first sale in the first month held means "then or earlier": old', !C.hovIsNew('2025-01', '2025-03', '2025-01') && C.hovIsNew('2025-02', '2025-03', '2025-01'));
ok('no first sale: old', !C.hovIsNew('', '2026-12', '2025-01'));

console.log('== ratios and the change at the same daily pace ==');
ok('ACoS and TACoS: null when a part is missing or there is nothing to divide by, never 0', C.hovRatio(10, 40) === 25 && C.hovRatio(null, 40) === null && C.hovRatio(10, 0) === null && C.hovRatio(10, null) === null);
const p = C.hovPace(100, 310, 10, 31);
ok('a month 10 days old at the same daily rate as the month before: no change', p.pct === 0 && p.diff === 0, p);
const p2 = C.hovPace(150, 310, 10, 31);
ok('…and 50% faster: +50%, +$50 over what the month before made in 10 days', Math.abs(p2.pct - 50) < 1e-9 && p2.diff === 50, p2);
ok('nothing the month before: no percentage, the whole figure as the change', C.hovPace(80, 0, 31, 30).pct === null && C.hovPace(80, 0, 31, 30).diff === 80);
ok('a missing side: no change at all', C.hovPace(null, 5, 31, 30) === null && C.hovPts(null, 3) === null && C.hovPts(30, 25) === 5);

/* One brand. Parents: 0 OLDP (since Jan 2025), 1 NEWP (first sale Oct 2026), 2 MWCP (My Whimsical Corner, first sale Nov 2026),
 * 3 GONE (deleted listings). November has an ad report, December has none. */
const A = {
  from: '2025-01', cur: '2026-12', day: '2026-12-10', month: '2026-12', prev: '2026-11', months: ['2025-01', '2026-10', '2026-11', '2026-12'],
  parents: [{ k: 'OLDP', t: 'Old mats', f: '2025-01', n: 4 }, { k: 'NEWP', t: 'New runner', f: '2026-10', n: 2 }, { k: 'MWCP', t: 'Whimsical quilt', f: '2026-11', n: 3, g: 'mwc' }, { k: 'GONE', t: 'Not in the catalog', f: '2025-01', n: 0, gone: 1 }],
  m: {
    '2025-01': [[0, 500, 20, 18, 2, null, null], [3, 50, 2, 2, 1, null, null]],
    '2026-10': [[0, 900, 30, 28, 3, null, null], [1, 100, 4, 4, 1, null, null]],
    '2026-11': [[0, 1200, 40, 36, 4, 120, 400], [1, 300, 10, 9, 2, 60, 150], [2, 90, 3, 3, 1, 0, 0], [3, 30, 1, 1, 1, 0, 0]],
    '2026-12': [[0, 400, 14, 12, 3, null, null], [1, 200, 7, 7, 2, null, null], [2, 60, 2, 2, 2, null, null]],
  },
  kids: {
    '2026-11': [[0, 'A1', 'Mat small', 800, 25, 22, 100, 300, '2025-01'], [0, 'A2', 'Mat large', 400, 15, 14, 20, 100, '2026-09'], [1, 'N1', 'Runner', 300, 10, 9, 60, 150, '2026-10']],
    '2026-12': [[0, 'A1', 'Mat small', 300, 10, 9, null, null, '2025-01'], [0, 'A3', 'Mat round', 100, 4, 3, null, null, '2026-12'], [1, 'N1', 'Runner', 200, 7, 7, null, null, '2026-10']],
  },
  ads: { '2026-11': ['sp'] }, orders: { '2026-11': 47, '2026-12': 20 },
  amz: { '2026-11': [1630, 55, 30, '2026-11-30'], '2026-12': [663.3, 23, 10, '2026-12-10'] },
};

console.log('== the month on view: rows, totals, the two cards ==');
const V = C.hovView(A, { month: '2026-12', grp: '' });
ok('December is still running: 10 days so far against November\'s 30', V.partial && V.days === 10 && V.daysPrev === 30);
ok('every parent with a sale in the month or the one before has a row', V.rows.map(r => r.k).join() === 'OLDP,NEWP,MWCP,GONE', V.rows.map(r => r.k));
ok('the total is the rows added up, to the cent', V.total.s === 660 && V.total.u === 23 && V.total.o === 21 && V.totalWas.s === 1620);
ok('no ad report for December: ad spend, ad sales, ACoS and TACoS are null, not 0', V.adNow === false && V.total.sp === null && V.total.as === null && V.total.acos === null && V.total.tacos === null
  && V.rows.every(r => r.now.sp === null && r.now.acos === null));
ok('November has one: the figures and the ratios', V.adPrev && V.totalWas.sp === 180 && V.totalWas.as === 550 && Math.abs(V.totalWas.acos - 180 / 550 * 100) < 1e-9 && Math.abs(V.totalWas.tacos - 180 / 1620 * 100) < 1e-9);
ok('new = NEWP (Oct) and MWCP (Nov); old = OLDP and the deleted listings', V.rows.filter(r => r.isNew).map(r => r.k).join() === 'NEWP,MWCP');
ok('the cards add up to the total', V.cards.neu.now.s + V.cards.old.now.s === V.total.s && V.cards.neu.now.s === 260 && V.cards.old.now.s === 400);
ok('…with their parents, listings and share of sales', V.cards.neu.parents === 2 && V.cards.neu.kids === 5 && V.cards.old.parents === 1 && V.cards.old.kids === 4
  && Math.abs(V.cards.neu.share - 260 / 660 * 100) < 1e-9, V.cards);
ok('the deleted listings count as old sales but not as a parent', V.cards.old.was.s === 1230 && V.cards.old.parents === 1);
const pc = V.cards.neu.pace;
ok('the change is at the same daily pace: new made $260 in 10 days against $390 in 30', Math.abs(pc.pct - 100) < 1e-9 && pc.diff === 130, pc);
ok('a row that sold last month and not this one stays, at 0', (() => { const g = V.rows.find(r => r.k === 'GONE'); return g.now.s === 0 && g.was.s === 30 && g.pace.pct === -100; })());
ok('the last 12 months of sales a day, for the two groups as they are now', V.bars.length === 12 && V.bars[11].ym === '2026-12' && V.bars[11].neu === 26 && V.bars[11].old === 40 && V.bars[10].neu === 13 && V.bars[10].old === 41, V.bars.slice(-2));
ok('our whole brand against Amazon\'s own month, when Amazon\'s days reach as far', V.check && V.check.ours === 660 && V.check.amazon === 663.3 && Math.abs(V.check.pct + 0.4975) < 0.001, V.check);
const short = C.hovView(Object.assign({}, A, { amz: { '2026-12': [600, 20, 8, '2026-12-08'] } }), { month: '2026-12', grp: '' });
ok('…and not compared while Amazon\'s days stop short of ours', short.check === null);
ok('the brand\'s own count of orders (each once) only for the whole brand', V.orders === 20 && C.hovView(A, { month: '2026-12', grp: 'cpc' }).orders === null);

console.log('== a finished month with an ad report ==');
const N = C.hovView(A, { month: '2026-11', grp: '' });
ok('November: whole month, 30 days against October\'s 31', !N.partial && N.days === 30 && N.daysPrev === 31);
ok('a parent with no row in the report has 0 spend that month, not a blank', N.rows.find(r => r.k === 'MWCP').now.sp === 0 && N.rows.find(r => r.k === 'MWCP').now.acos === null);
ok('new in November: NEWP and MWCP; in May 2027 neither is', N.rows.filter(r => r.isNew).length === 2 && C.hovView(A, { month: '2027-05', grp: '' }).cards.neu.parents === 0);

console.log('== CPC and My Whimsical Corner ==');
const W = C.hovView(A, { month: '2026-12', grp: 'mwc' }), Q = C.hovView(A, { month: '2026-12', grp: 'cpc' });
ok('My Whimsical Corner holds only its parents', W.rows.map(r => r.k).join() === 'MWCP' && W.total.s === 60);
ok('CPC holds the rest, the deleted listings included', Q.rows.map(r => r.k).join() === 'OLDP,NEWP,GONE' && Q.total.s === 600);
ok('the two add up to the account', W.total.s + Q.total.s === V.total.s && W.totalWas.s + Q.totalWas.s === V.totalWas.s);
ok('a group is not compared with Amazon as if it were the account… the check is the whole brand\'s', W.check.ours === 660);

console.log('== a parent\'s children ==');
const K = C.hovKids(A, '2026-12', 0);
ok('this month\'s children, best seller first, then one that sold only the month before', K.map(k => k.a).join() === 'A1,A3,A2', K.map(k => k.a));
ok('…each with the month before beside it', K[0].was.s === 800 && K[1].was === null && K[2].now.s === 0 && K[2].was.s === 400);
ok('a child\'s own first sale decides its New mark', !K[0].isNew && K[1].isNew && K[2].isNew);
ok('no ad report this month: the children\'s ad figures are null too', K.every(k => k.now.sp === null) && K[0].was.sp === 100);
ok('their sales add up to the parent\'s row', K.reduce((s, k) => s + k.now.s, 0) === V.rows[0].now.s);

console.log('== a kept list of new products instead of the first sale ==');
{
  // the list: OLDP (sold since 2025) is NEW on it, NEWP (first sale October) is not, MWCP is a group of its own
  const AL = Object.assign({}, A, { launch: { new: ['OLDP', 'NOSUCHPAR1'], groups: { 'Pillow Inserts': ['MWCP'] } } });
  const VL = C.hovView(AL, { month: '2026-12', grp: '' });
  ok('the list decides: the listed parent is new whatever its first sale, an unlisted recent launch is old', VL.byList && VL.rows.filter(r => r.isNew).map(r => r.k).join() === 'OLDP' && !VL.rows.find(r => r.k === 'NEWP').isNew);
  ok('a named group has a card of its own, beside New and Old', VL.extra.length === 1 && VL.extra[0].name === 'Pillow Inserts' && VL.extra[0].now.s === 60 && VL.extra[0].parents === 1 && VL.rows.find(r => r.k === 'MWCP').lg === 'Pillow Inserts');
  ok('new, the group and old add up to the total', VL.cards.neu.now.s + VL.extra[0].now.s + VL.cards.old.now.s === VL.total.s && VL.cards.neu.now.s === 400 && VL.cards.old.now.s === 200, [VL.cards.neu.now.s, VL.extra[0].now.s, VL.cards.old.now.s]);
  ok('…the month before too, with the deleted listings as old', VL.cards.neu.was.s + VL.extra[0].was.s + VL.cards.old.was.s === VL.totalWas.s && VL.cards.old.was.s === 330);
  ok('the bars follow the same groups', VL.bars[11].neu === 40 && VL.bars[11].old === 20 && VL.bars[11].x['Pillow Inserts'] === 6, VL.bars[11]);
  ok('the first sale is still shown as a date', VL.rows.find(r => r.k === 'OLDP').f === '2025-01');
  const KL = C.hovKids(AL, '2026-12', 0, true), KO = C.hovKids(AL, '2026-12', 1, false);
  ok('with a list the children carry their parent\'s mark', KL.every(k => k.isNew) && KO.every(k => !k.isNew));
  ok('without a list nothing changes: the first sale decides, no extra card', !V.byList && V.extra.length === 0 && V.rows.every(r => r.lg === ''));
  ok('an empty list is no list', C.hovLaunchOf({ launch: { new: [], groups: {} } }) === null && C.hovLaunchOf({}) === null && C.hovLaunchOf({ launch: { new: ['X'] } }).neu.has('X'));
  ok('a parent in a named group is not also new', (() => { const L = C.hovLaunchOf({ launch: { new: ['A', 'B'], groups: { G: ['B'] } } }); return L.neu.has('A') && !L.neu.has('B') && L.grp.get('B') === 'G'; })());
}

console.log('== sorting ==');
ok('by sales, highest first; blanks last whichever way', C.hovSort(V.rows, 's', -1).map(r => r.k).join() === 'OLDP,NEWP,MWCP,GONE' && C.hovSort(N.rows, 'acos', 1).map(r => r.k).slice(-2).join() === 'MWCP,GONE'
  && C.hovSort(N.rows, 'acos', -1).map(r => r.k).slice(-2).join() === 'MWCP,GONE', C.hovSort(N.rows, 'acos', 1).map(r => r.k));
ok('by name', C.hovSort(V.rows, 't', 1).map(r => r.k).join() === 'NEWP,GONE,OLDP,MWCP', C.hovSort(V.rows, 't', 1).map(r => r.k));

console.log('== nothing read yet ==');
const E = C.hovView({ parents: [], m: {}, months: [], ads: {}, orders: {}, amz: {} }, { month: '2026-12', grp: '' });
ok('an empty answer draws an empty page, not an error', E.rows.length === 0 && E.total.s === 0 && E.total.sp === null && E.check === null && E.cards.neu.share === null);

console.log('== the page in the menu ==');
const NAV = read('app/core/nav.js'), HTML = read('index.html'), ORDER = read('app/ORDER'), PAGE = read('app/sales/hov.js');
ok('Dashboard is a module of two screens: the Dashboard and Overview', /<button class="navgrp" id="grpDash" type="button" aria-controls="secDash" data-grp="dash" data-tabs="dash,hov">/.test(HTML)
  && /<a id="tabDash" class="nav" href="#dash">Dashboard<\/a>\r?\n\s*<a id="tabHov" class="nav" href="#hov">Overview<\/a>/.test(HTML));
ok('the new screen has its own key, so Advertising › Overview (trends) is untouched', /const TABS = \['dash', 'hov',/.test(NAV) && /hov: 'Overview'/.test(NAV) && /trends: 'Overview'/.test(NAV) && /id="paneHov"/.test(HTML) && /id="paneTrends"/.test(HTML));
ok('it comes with the rights Live vs Last Year comes with', /hov: \['weekly', 'sales'\]/.test(NAV));
ok('the Dashboard still opens first', /const TABS = \['dash',/.test(NAV));
ok('nav.js opens it', /if \(which === 'hov'\) ensureHov\(\);/.test(NAV) && /async function ensureHov\(\)/.test(PAGE));
ok('its two files are in the page, the sums first', ORDER.indexOf('sales/hov-calc.js\n') > 0 && ORDER.indexOf('sales/hov-calc.js\n') < ORDER.indexOf('sales/hov.js\n'));
ok('it only reads: one GET route, no write', /baCall\(\{ route: 'hov:months'/.test(PAGE) && !/setDoc|updateDoc|deleteDoc|method:\s*'POST'/.test(PAGE));
ok('a missing ad figure is drawn as a dash with its reason', /No ad figures per product for/.test(PAGE) && /hovNoAd/.test(PAGE));

process.exit(fail ? 1 : 0);
