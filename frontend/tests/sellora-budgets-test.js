/* OUR OWN TEST: Advertising › Budgets (PR 8, 23 Dec 2026), the maths on its own (src/app/ads/budgets-calc.js), and what the page's
 * file may and may not do (src/app/ads/budgets.js). No page, no browser, nothing real is reached.
 *   node tests/sellora-budgets-test.js
 * Covers: the month (spent, the 7-day average, expected at month end; the 1st of a month, a store one day behind, December into
 * January); the plan (typed amounts, a month that goes on with the last one, one brand without a plan, saving one month leaves
 * the others); out of budget by Placement's rule, 90% exactly, from the nightly save and from the target report alike; paused
 * campaigns and ones with no budget; days at 90% only where that night's budget was saved; where the plan is kept.
 * The page in a real browser: tests/sellora-budgets-chrome-test.js. */
'use strict';
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 600) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
const ADS = path.join(__dirname, '..', 'src', 'app', 'ads'), read = f => fs.readFileSync(path.join(ADS, f), 'utf8');
const C = new Function(read('budgets-calc.js') + '\nreturn { budMonth, budPlanOf, budPlanPut, budCamps, budNum, budNightOn, budShift, budLen, budYmShift };')();
const { budMonth, budPlanOf, budPlanPut, budCamps, budNum, budNightOn, budShift, budLen, budYmShift } = C;

console.log('== the calendar ==');
eq('days in a month: December, February, a leap February', [budLen('2026-12'), budLen('2027-02'), budLen('2028-02')], [31, 28, 29]);
eq('the next month, over the year\'s end', [budYmShift('2026-12', 1), budYmShift('2027-01', -1)], ['2027-01', '2026-12']);

console.log('== what is typed ==');
eq('30000, "$30,000", "30k" and "12,345.50" are read', ['30000', '$30,000', '30k', ' 12,345.50 '].map(budNum), [30000, 30000, 30000, 12345.5]);
ok('nothing typed is "no plan"', budNum('') === null && budNum('  ') === null && budNum(null) === null);
ok('words, zero, a minus and a slip of the keyboard are refused', ['abc', '0', '-500', '30.000.000', '1e9', '999999999'].every(t => Number.isNaN(budNum(t))));

console.log('== the plan ==');
const DOC = { v: 1, months: { '2026-10': { plan: 20000, by: 'a@x', at: 5 }, '2026-12': { plan: 30000, by: 'b@x', at: 9 } } };
eq('a month\'s own plan', budPlanOf(DOC, '2026-12'), { plan: 30000, from: '2026-12', by: 'b@x', at: 9 });
eq('a month without one goes on with the last one typed before it, and says which', [budPlanOf(DOC, '2026-11'), budPlanOf(DOC, '2027-02')].map(p => [p.plan, p.from]), [[20000, '2026-10'], [30000, '2026-12']]);
ok('none typed up to then: none', budPlanOf(DOC, '2026-09') === null && budPlanOf(null, '2026-12') === null && budPlanOf({}, '2026-12') === null);
const put = budPlanPut(Object.assign({ other: 'kept' }, DOC), { '2027-01': 35000, '2026-12': null }, 'me@x', 77);
eq('saving writes the months typed, takes away the emptied one, and leaves everything else', put,
  { other: 'kept', v: 1, months: { '2026-10': { plan: 20000, by: 'a@x', at: 5 }, '2027-01': { plan: 35000, by: 'me@x', at: 77 } }, up: 77, by: 'me@x' });
ok('…and the document it was given is not changed', DOC.months['2026-12'].plan === 30000 && !DOC.months['2027-01']);

console.log('== the month ==');
// Ridhi spends $1,000 a day in December, $700 a day before; CPC $100 a day throughout
const spend = (b, d) => (b === 'SP' ? (d >= '2026-12-01' ? 1000 : 700) : 100);
const base = { today: '2026-12-23', adFrom: '2026-09-01', adTo: '2026-12-23', brands: ['SP', 'CPC'], spend };
let M = budMonth(base);
eq('the 1st to yesterday: 22 days, never today', [M.first, M.last, M.done, M.left], ['2026-12-01', '2026-12-22', 22, 9]);
eq('spent: both brands added up', [M.spent, M.per.SP.spent, M.per.CPC.spent], [24200, 22000, 2200]);
eq('expected = spent + the 7-day average × the days left, today included', [M.day, M.expect], [1100, 24200 + 1100 * 9]);
ok('no plan typed: nothing is compared', M.plan === null && M.use === null && M.over === null && M.none.join() === 'SP,CPC');
M = budMonth(Object.assign({}, base, { plans: { SP: DOC, CPC: { months: { '2026-11': { plan: 5000 } } } } }));
eq('with both plans: used, gone, over or under', [M.plan, Math.round(M.use), Math.round(M.gone), M.over], [35000, 69, 71, -900]);
eq('…CPC\'s goes on from November', M.plans.CPC.from, '2026-11');
M = budMonth(Object.assign({}, base, { plans: { SP: DOC } }));
ok('one brand has no plan: the other\'s is shown, but half a plan is never compared with the whole spend', M.plan === 30000 && M.use === null && M.over === null && M.none.join() === 'CPC');
M = budMonth(Object.assign({}, base, { brands: ['SP'], plans: { SP: DOC } }));
eq('…that brand alone is', [M.plan, M.over], [30000, 22000 + 9000 - 30000]);
M = budMonth(Object.assign({}, base, { adTo: '2026-12-20' }));
eq('ad figures two days behind: the days that are in, and the missing ones count as left', [M.last, M.done, M.left, M.spent, M.expect], ['2026-12-20', 20, 11, 22000, 22000 + 1100 * 11]);
M = budMonth(Object.assign({}, base, { today: '2026-12-01', adTo: '2026-12-01' }));
eq('the 1st: no finished day yet, the whole month ahead at last week\'s average', [M.last, M.done, M.left, M.spent, M.expect], ['', 0, 31, 0, 800 * 31]);
M = budMonth(Object.assign({}, base, { today: '2027-01-03', adTo: '2027-01-03' }));
eq('a new year: 2 days in, the average reaches into December', [M.ym, M.first, M.done, M.left, M.spent, M.dayFrom], ['2027-01', '2027-01-01', 2, 29, 2200, '2026-12-27']);
M = budMonth(Object.assign({}, base, { adFrom: '', adTo: '' }));
ok('no ad figures at all: known is false, never $0 as a fact', M.known === false && M.expect === 0 && M.last === '');
M = budMonth(Object.assign({}, base, { adFrom: '2026-12-05' }));
ok('the month\'s first days are not in the store: said', M.late === '2026-12-05');
M = budMonth(Object.assign({}, base, { adFrom: '2026-12-20' }));
eq('fewer than 7 days of figures: the average of those there are', [M.dayFrom, M.day], ['2026-12-20', 1100]);

console.log('== out of budget ==');
const ent = { d: { SP: { cp: { a: ['A runner', 'ENABLED', 10], b: ['B napkin', 'ENABLED', 10], c: ['C paused', 'PAUSED', 10], e: ['E no budget', 'ENABLED', null], f: ['F quiet', 'ENABLED', 50] } } } };
const rows = [{ cid: 'a', sp: 40 }, { cid: 'a', sp: 23 }, { cid: 'b', sp: 62.9 }, { cid: 'c', sp: 70 }, { cid: 'e', sp: 700 }, { cid: 'gone', sp: 99 }];
const tgt = { d: { SP: { rows, from: '2026-12-16', to: '2026-12-22' } } };
let R = budCamps({ today: '2026-12-23', brands: ['SP'], use: 0.9, ent, night: null, tgt });
const by = r => Object.fromEntries(R.rows.map(x => [x.cid, x[r]]));
eq('only running campaigns are listed: not the paused one, not one Amazon no longer has', R.rows.map(x => x.cid).sort(), ['a', 'b', 'e', 'f']);
eq('spend a day: the 7 days\' spend ÷ 7, a campaign\'s targets added up', [by('day').a, by('day').b, by('day').f], [9, 8.99, 0]);
eq('exactly 90% is out of budget, a cent under is not (Placement\'s rule)', by('out'), { a: true, b: false, e: false, f: false });
ok('no budget known: no share, never out', by('share').e === null && by('share').f === 0);
eq('the counts, the days, where they come from', [R.running, R.out, R.per.SP, R.from, R.to, R.src.SP], [4, 1, { running: 4, out: 1 }, '2026-12-16', '2026-12-22', 'tgt']);
ok('without the nightly save nothing is said of single days', R.rows.every(x => x.of === 0) && R.trend.length === 0);

console.log('== the nightly save ==');
const days = Array.from({ length: 9 }, (_, i) => budShift('2026-12-14', i));            // 14 … 22 Dec: 9 days, budgets saved for the last 3 nights
const night = { d: { SP: { at: 'x', from: days[0], to: days[8], days, cp: {
  a: ['A runner', 'ENABLED', 10, [50, 50, 9, 9, 9, 9, 10, 8.9, 9], [null, null, null, null, null, null, 10, 10, 10]],
  b: ['B napkin', 'ENABLED', 10, [0, 0, 1, 1, 1, 1, 1, 1, 9], [null, null, null, null, null, null, 10, 10, 10]] } } } };
R = budCamps({ today: '2026-12-23', brands: ['SP'], use: 0.9, ent, night, tgt });
eq('fresh: it is read, its last 7 days only (the two $50 days before them do not count)', [R.src.SP, R.from, R.to, by('day').a], ['night', '2026-12-16', '2026-12-22', budCentsOf((9 * 5 + 10 + 8.9) / 7)]);
function budCentsOf(v) { return Math.round(v * 100) / 100; }
eq('days at 90%: only the nights whose budget was saved are counted', R.rows.filter(x => x.of).map(x => [x.cid, x.hot, x.of]), [['a', 2, 3], ['b', 1, 3]]);
eq('…and how many campaigns reached it on each of those days', R.trend, [['2026-12-20', 1], ['2026-12-21', 0], ['2026-12-22', 2]]);
ok('two days old is fresh, three is not: then the target report is read again', budNightOn(night, 'SP', '2026-12-24') && !budNightOn(night, 'SP', '2026-12-25') && !budNightOn(night, 'CPC', '2026-12-23') && !budNightOn(null, 'SP', '2026-12-23'));
R = budCamps({ today: '2026-12-25', brands: ['SP'], use: 0.9, ent, night, tgt });
eq('…it is', [R.src.SP, R.out], ['tgt', 1]);
const same = { d: { SP: { from: '2026-12-16', to: '2026-12-22', days: days.slice(2), cp: { a: ['A runner', 'ENABLED', 10, [9, 9, 9, 9, 9, 9, 9], []], b: ['B napkin', 'ENABLED', 10, [62.9, 0, 0, 0, 0, 0, 0], []] } } } };
const viaNight = budCamps({ today: '2026-12-23', brands: ['SP'], use: 0.9, ent, night: same, tgt: null }), viaTgt = budCamps({ today: '2026-12-23', brands: ['SP'], use: 0.9, ent, night: null, tgt });
eq('the same spend gives the same answer from either', viaNight.rows.filter(x => 'abf'.includes(x.cid)).map(x => [x.cid, x.day, x.out]), viaTgt.rows.filter(x => 'abf'.includes(x.cid)).map(x => [x.cid, x.day, x.out]));
R = budCamps({ today: '2026-12-23', brands: ['SP', 'CPC'], use: 0.9, ent, night: null, tgt });
eq('a brand with no figures is named, not counted as zero', [R.miss, R.running], [['CPC'], 4]);
R = budCamps({ today: '2026-12-23', brands: ['SP'], use: 0.9, ent: null, night, tgt: null });
eq('Amazon\'s record not read: the nightly save knows the names, states and budgets too', R.rows.map(x => [x.cid, x.n, x.budget]), [['a', 'A runner', 10], ['b', 'B napkin', 10]]);

console.log('== the page\'s file ==');
const P = read('budgets.js'), code = P.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
ok('the rule\'s 90% is Placement\'s own number (PLX.BUDGET_USE), not a second one', /PLX\.BUDGET_USE/.test(code) && /BUDGET_USE: 0\.9,/.test(read('placement-decide.js')));
ok('the plan is kept in two documents of its own, never in Search Term Analysis\'s (saved whole there, so it would be written over)', (code.match(/doc\(db, 'adsSettings', '?([^)]*)\)/g) || []).every(x => x.includes("'budget_' + b")) && (code.match(/doc\(db,/g) || []).length === 2);
ok('it is read again right before it is saved, and one place saves', /async function budPlanWrite[^]*?await getDoc\(ref\)[^]*?await setDoc\(ref/.test(code) && (code.match(/setDoc\(/g) || []).length === 1);
ok('nothing is changed at Amazon: no Apply, no review list, no ads call', !/pkApply|pkReviewItems|pkBulk|ads:|baPost|writeKey/.test(code));
const reads = [...code.matchAll(/get\('(\w+)'\)/g)].map(m => m[1]).sort();
eq('three caches at most, none of Placement\'s', reads, ['adBudgets', 'adEntities', 'tgtRecent']);
const nav = fs.readFileSync(path.join(ADS, '..', 'core', 'nav.js'), 'utf8');
ok('…and the Overview\'s card is only for who may open the page', /if \(!TAB_OK\('budgets'\)/.test(code));
ok('it opens with Search Term Analysis\'s right, like Campaigns', /budgets: 'st'/.test(nav) && /which === 'budgets'\) ensureBudgets\(\)/.test(nav));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
