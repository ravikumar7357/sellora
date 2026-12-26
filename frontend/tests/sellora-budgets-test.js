/* OUR OWN TEST: Advertising › Budgets (PR 8, 23 Dec 2026), the maths on its own (src/app/ads/budgets-calc.js), and what the page's
 * file may and may not do (src/app/ads/budgets.js). No page, no browser, nothing real is reached.
 *   node tests/sellora-budgets-test.js
 * Covers: the month (spent, the 7-day average, expected at month end; the 1st of a month, a store one day behind, December into
 * January); the plan (typed amounts, a month that goes on with the last one, one brand without a plan, saving one month leaves
 * the others); out of budget: 90% or more of that day's own budget on both of the last two days (26 Dec 2026), beside what the rule before it
 * said (the 7 days' average against today's budget): normal days, a cut, a raise, a missed night, a new campaign, two brands; paused
 * campaigns and ones with no budget; days at 90% only where that night's budget was saved; the end of a long name; where the plan is kept.
 * The page in a real browser: tests/sellora-budgets-chrome-test.js. */
'use strict';
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 600) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });
const ADS = path.join(__dirname, '..', 'src', 'app', 'ads'), read = f => fs.readFileSync(path.join(ADS, f), 'utf8');
const C = new Function(read('budgets-calc.js') + '\nreturn { budMonth, budPlanOf, budPlanPut, budCamps, budNum, budNightOn, budShift, budLen, budYmShift, budEnds };')();
const { budMonth, budPlanOf, budPlanPut, budCamps, budNum, budNightOn, budShift, budLen, budYmShift, budEnds } = C;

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

console.log('== the running campaigns, before the first nightly save ==');
const ent = { d: { SP: { cp: { a: ['A runner', 'ENABLED', 10], b: ['B napkin', 'ENABLED', 10], c: ['C paused', 'PAUSED', 10], e: ['E no budget', 'ENABLED', null], f: ['F quiet', 'ENABLED', 50] } } } };
const rows = [{ cid: 'a', sp: 40 }, { cid: 'a', sp: 23 }, { cid: 'b', sp: 62.9 }, { cid: 'c', sp: 70 }, { cid: 'e', sp: 700 }, { cid: 'gone', sp: 99 }];
const tgt = { d: { SP: { rows, from: '2026-12-16', to: '2026-12-22' } } };
let R = budCamps({ today: '2026-12-23', brands: ['SP'], use: 0.9, ent, night: null, tgt });
const by = r => Object.fromEntries(R.rows.map(x => [x.cid, x[r]]));
eq('only running campaigns are listed: not the paused one, not one Amazon no longer has', R.rows.map(x => x.cid).sort(), ['a', 'b', 'e', 'f']);
eq('spend a day: the 7 days\' spend ÷ 7, a campaign\'s targets added up', [by('day').a, by('day').b, by('day').f], [9, 8.99, 0]);
eq('no saved budgets: none is called out of budget, not even at 90% on average; the brand is named as not known', [by('out'), R.out, R.wait], [{ a: false, b: false, e: false, f: false }, 0, ['SP']]);
eq('…the ones that spent are "not known yet"; one with no spend is known not to run out', by('few'), { a: true, b: true, e: false, f: false });
ok('no budget known: no share, never out', by('share').e === null && by('share').f === 0);
eq('the counts, the days, where they come from', [R.running, R.per.SP, R.from, R.to, R.src.SP], [4, { running: 4, out: 0 }, '2026-12-16', '2026-12-22', 'tgt']);
ok('without the nightly save nothing is said of single days', R.rows.every(x => x.of === 0 && !x.two.length) && R.trend.length === 0);
R = budCamps({ today: '2026-12-23', brands: ['SP'], use: 0.9, ent, night: null, tgt: { d: { SP: { rows: [{ cid: 'a', sp: 350 }], from: '2026-12-16', to: '2026-12-22' } } } });
eq('$50 a day on a budget of $10 now: more than Amazon lets it spend, so it was cut, and there is no share to show', [by('cut').a, by('share').a, by('few').a, R.cut], [{ sp: 50, day: '' }, null, false, 1]);

console.log('== the nightly save ==');
const days = Array.from({ length: 9 }, (_, i) => budShift('2026-12-14', i));            // 14 … 22 Dec: 9 days, budgets saved for the last 3 nights
const no = n => Array(n).fill(null);
const night = { d: { SP: { at: 'x', from: days[0], to: days[8], days, cp: {
  a: ['A runner', 'ENABLED', 10, [15, 15, 9, 9, 9, 9, 10, 8.9, 9], [...no(6), 10, 10, 10]],
  b: ['B napkin', 'ENABLED', 10, [0, 0, 1, 1, 1, 1, 1, 9, 9], [...no(6), 10, 10, 10]] } } } };
R = budCamps({ today: '2026-12-23', brands: ['SP'], use: 0.9, ent, night, tgt });
eq('fresh: it is read, its last 7 days only (the two $15 days before them do not count)', [R.src.SP, R.from, R.to, by('day').a], ['night', '2026-12-16', '2026-12-22', Math.round((9 * 5 + 10 + 8.9) / 7 * 100) / 100]);
eq('out of budget: 90% exactly on both of the last two days is, 89% on one of them is not', [by('out').a, by('out').b, R.out], [false, true, 1]);
eq('Share used is the lower of the two days, so "out" is a share of 90% or more', [Math.round(by('share').a), by('share').b], [89, 90]);
eq('days at 90%: only the nights whose budget was saved are counted', R.rows.filter(x => x.of).map(x => [x.cid, x.hot, x.of]), [['a', 2, 3], ['b', 2, 3]]);
eq('…and how many campaigns reached it on each of those days', R.trend, [['2026-12-20', 1], ['2026-12-21', 1], ['2026-12-22', 2]]);
ok('two days old is fresh, three is not: then the target report is read again', budNightOn(night, 'SP', '2026-12-24') && !budNightOn(night, 'SP', '2026-12-25') && !budNightOn(night, 'CPC', '2026-12-23') && !budNightOn(null, 'SP', '2026-12-23'));
R = budCamps({ today: '2026-12-25', brands: ['SP'], use: 0.9, ent, night, tgt });
eq('…it is, and nothing is called out of budget by it', [R.src.SP, R.out, R.wait], ['tgt', 0, ['SP']]);
R = budCamps({ today: '2026-12-23', brands: ['SP', 'CPC'], use: 0.9, ent, night: null, tgt });
eq('a brand with no figures is named, not counted as zero', [R.miss, R.running], [['CPC'], 4]);
R = budCamps({ today: '2026-12-23', brands: ['SP'], use: 0.9, ent: null, night, tgt: null });
eq('Amazon\'s record not read: the nightly save knows the names, states and budgets too', R.rows.map(x => [x.cid, x.n, x.budget]), [['a', 'A runner', 10], ['b', 'B napkin', 10]]);

console.log('== each day against its own budget, beside the rule before (the 7-day average against today\'s budget) ==');
// One campaign: what it spent on each of the last 7 days, the budget saved each night (a figure: every night), the budget at Amazon now.
const D7 = Array.from({ length: 7 }, (_, i) => budShift('2026-12-20', i));               // 20 … 26 Dec, looked at on the 27th
const seven = v => (Array.isArray(v) ? v : Array(7).fill(v));
const look = (camps, o) => {
  const x = Object.assign({ b: 'SP', at: '', entAt: '' }, o), cp = {}, ncp = {};
  Object.entries(camps).forEach(([cid, [spent, saved, now]]) => {
    cp[cid] = [cid, 'ENABLED', now];
    if (spent) ncp[cid] = [cid, 'ENABLED', now, seven(spent), seven(saved)];
  });
  return { ent: { d: { [x.b]: { at: x.entAt, cp } } }, night: { d: { [x.b]: { at: x.at, from: D7[0], to: D7[6], days: D7, cp: ncp } } } };
};
const say = r => (r.out ? 'out' : r.cut ? 'cut' : r.up ? 'raised' : r.few ? 'not known' : 'no'), was = r => (r.budget > 0 && r.day >= 0.9 * r.budget ? 'out' : 'no');
const both = (camps, o) => {
  const L = look(camps, o);
  R = budCamps({ today: '2026-12-27', brands: [(o || {}).b || 'SP'], use: 0.9, ent: L.ent, night: L.night, tgt: null });
  return Object.fromEntries(R.rows.map(r => [r.cid, was(r) + ' → ' + say(r)]));
};
eq('normal days: full every day stays, half full stays off, and only the last two days count now', both({
  full: [10, 10, 10], half: [5, 10, 10],
  late: [[2, 2, 2, 2, 2, 10, 10], 10, 10],            // a slow week, then full on both of the last two days: joins
  over: [[10, 10, 10, 10, 10, 10, 6], 10, 10],        // full all week, not yesterday: leaves
  one: [[2, 2, 2, 2, 2, 5, 19], 10, 10],              // one very full day (Amazon lets a day go to twice the budget): not on the list
}), { full: 'out → out', half: 'no → no', late: 'no → out', over: 'out → no', one: 'no → no' });
eq('a budget cut is shown apart, never as out of budget', both({
  known: [[50, 50, 50, 50, 50, 3, 3], [50, 50, 50, 50, 50, 3, 3], 3],         // the saves show it
  before: [[50, 50, 50, 3, 3, 3, 3], [null, null, null, null, null, 3, 3], 3],  // cut before the budgets were saved: $50 a day says it was higher
  today: [50, 50, 3],                                                          // cut today, after the last save
  small: [[3.6, 3, 7.2, 3, 3, 3.6, 3.3], 3, 3],                                // $3 a day, always: one click over it is no cut
}), { known: 'out → cut', before: 'out → cut', today: 'out → cut', small: 'out → out' });
eq('…with what it was, and when', R.rows.filter(r => r.cut).map(r => [r.cid, r.cut]), [['known', { v: 50, day: '2026-12-24' }], ['before', { sp: 50, day: '2026-12-22' }], ['today', { v: 50, day: '2026-12-26' }]]);
eq('…and its share is of the budgets it ran on, not 1200%', R.rows.map(r => [r.cid, Math.round(r.share)]), [['known', 6], ['before', 100], ['today', 100], ['small', 110]]);
eq('the day a budget is cut ran on the higher one until then: the save of the night before counts', both({
  mid: [[50, 50, 50, 50, 50, 50, 40], [50, 50, 50, 50, 50, 50, 30], 30],
}), { mid: 'out → cut' });
eq('…so 80% of $50 is not 133% of $30', R.rows[0].two, [['2026-12-25', 50, 50], ['2026-12-26', 40, 50]]);
eq('a budget raised: off the list at once, back when it is full on two days of the new one', both({
  now: [10, 10, 20],                                                           // raised today
  yest: [[10, 10, 10, 10, 10, 10, 11], [10, 10, 10, 10, 10, 10, 20], 20],       // raised in the course of the last day
  again: [[10, 10, 10, 10, 10, 20, 20], [10, 10, 10, 10, 20, 20, 20], 20],      // two full days with $20: full again, which the average did not see
}), { now: 'no → raised', yest: 'no → no', again: 'no → out' });
eq('a missed night: not known, unless the other day settles it; never called out of budget', both({
  full: [10, [10, 10, 10, 10, 10, null, 10], 10], half: [5, [10, 10, 10, 10, 10, null, 10], 10],
}), { full: 'out → not known', half: 'no → no' });
eq('…the brand is named: no campaign of it has a budget for that night', [R.wait, R.few, R.out], [['SP'], 1, 0]);
eq('…two nights later it is known again', both({ full: [10, [10, 10, 10, null, 10, 10, 10], 10] }), { full: 'out → out' });
eq('the first night: one saved budget is not two', both({ full: [10, [...no(6), 10], 10] }), { full: 'out → not known' });
eq('a new campaign: not known on its first day, judged from its second, among others that are known', both({
  first: [[0, 0, 0, 0, 0, 0, 10], [...no(6), 10], 10], second: [[0, 0, 0, 0, 0, 10, 10], [...no(5), 10, 10], 10], today: [null, null, 10], old: [5, 10, 10],
}), { first: 'no → no', second: 'no → out', today: 'no → no', old: 'no → no' });
eq('…and the brand is not', [R.wait, R.few], [[], 0]);
eq('spent far more than the saved budget allows: that budget was not the day\'s own, so the day has none', [both({ odd: [[10, 10, 10, 10, 10, 40, 40], [10, 10, 10, 10, 10, 10, 40], 40] }), R.rows[0].two.map(x => x[2])], [{ odd: 'no → not known' }, [null, 40]]);
{
  // two brands: each by its own saves; one of them has none for the last two days
  const S = look({ s1: [10, 10, 10], s2: [50, 50, 3] }), P = look({ c1: [10, [10, 10, 10, 10, 10, null, null], 10], c2: [4, [10, 10, 10, 10, 10, null, null], 10] }, { b: 'CPC' });
  R = budCamps({ today: '2026-12-27', brands: ['SP', 'CPC'], use: 0.9, ent: { d: Object.assign({}, S.ent.d, P.ent.d) }, night: { d: Object.assign({}, S.night.d, P.night.d) }, tgt: null });
  eq('two brands: one is counted, the other named as not known', [R.rows.map(r => [r.key, say(r)]), R.per, R.out, R.cut, R.wait], [[['SP:s1', 'out'], ['SP:s2', 'cut'], ['CPC:c1', 'not known'], ['CPC:c2', 'not known']], { SP: { running: 2, out: 1 }, CPC: { running: 2, out: 0 } }, 1, 1, ['CPC']]);
  eq('…the line of days leaves the cut one out, and holds only days both brands have', R.trend.map(x => x[1]), [2, 2, 2, 2, 2]);
}
{
  // the save (6 PM) comes an hour before Amazon's record is read again (7 PM): the newer of the two knows the budget
  const x = { up: [10, [10, 10, 10, 10, 10, 10, 20], 10] };
  eq('raised this afternoon, and only the save knows it yet: no "cut", and $20 is shown', [both(x, { at: '2026-12-27 18:04', entAt: '2026-12-27 07:12' }), R.rows[0].budget], [{ up: 'no → no' }, 20]);
  eq('…Amazon\'s record read after the save wins', [both(x, { at: '2026-12-27 18:04', entAt: '2026-12-27 19:02' }), R.rows[0].budget], [{ up: 'out → cut' }, 10]);
}
eq('90% to the cent: $2.70 of $3 and $63 of $70 are out of budget, a cent less is not', both({ a: [2.7, 3, 3], b: [63, 70, 70], c: [2.69, 3, 3], d: [62.99, 70, 70] }), { a: 'out → out', b: 'out → out', c: 'no → no', d: 'no → no' });

console.log('== the end of a long name ==');
eq('names that begin alike keep their end, from the start of a word', budEnds(['SP - Table runner with a fringe - Exact - Green', 'SP - Table runner with a fringe - Exact - Blue']), [['SP - Table runner with a fringe', ' - Exact - Green'], ['SP - Table runner with a', ' fringe - Exact - Blue']]);
{
  const N = ['SP - Made-up table runner with a fringe - Green, set of 12 pieces', 'SP - Made-up table runner with a fringe - White, set of 12 pieces'], E = budEnds(N);
  ok('names that end alike: as many letters as tell them apart', E[0][1] !== E[1][1] && E.every((x, i) => x.join('') === N[i] && x[1].length > 16 && x[1].length <= 39), E);
  eq('a short name is all end; the same name twice and no name at all are no trouble', [budEnds(['Runner', 'Runner']), budEnds([])], [[['', 'Runner'], ['', 'Runner']], []]);
  ok('one long word: cut where it falls', budEnds(['x'.repeat(60)])[0][1].length === 16);
}

console.log('== the page\'s file ==');
const P = read('budgets.js'), code = P.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
ok('the rule\'s 90% is one number, Placement\'s (PLX.BUDGET_USE)', /PLX\.BUDGET_USE/.test(code) && /BUDGET_USE: 0\.9,/.test(read('placement-decide.js')));
ok('…and Placement asks the same function who is out of budget', /budCamps\(\{[^}]*night: ST\.bud/.test(read('placement-decide.js')));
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
