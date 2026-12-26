/* OUR OWN TEST: one answer to "is this campaign out of budget?" (26 Dec 2026). Budgets and the Overview's card, Placement (its hold on a raise, its chip,
 * the words beside the budget) and Today all go by budCamps (src/app/ads/budgets-calc.js; its own rules: sellora-budgets-test.js). Over the pages' real files,
 * without a screen, and the made-up account of ads-today-test.js: one campaign (c6) that sells well, so Placement would raise it.
 *   node tests/ads-out-of-budget-test.js
 * Covers: out of budget on both of the last two days (held, called so, not on Today); near today's budget on average only (held as before, not called so);
 * a budget just cut (held, called that); half used (raised, as before); no nightly save; and that no case is raised now that was held before. */
'use strict';
const { start, richer, J } = require('./ads-today-test.js');
const { YEST, add } = require('./sellora-ads-harness.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 700) : '')); } };
const same = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

// c6 at Amazon with a budget of $100 a day. spent, saved: its last 7 days in the nightly save (null: no nightly save at all).
const NOW = 100, DAYS = Array.from({ length: 7 }, (_, i) => add(YEST, i - 6));
async function look(spent, saved, week) {
  const c = richer(), at = c.adEntities.at;
  c.adEntities.d.SP.cp.c6 = ['SP - Runner - Winner', 'ENABLED', NOW, 'LEGACY_FOR_SALES', 10, 10, 10, 'MANUAL', '20260101'];
  c.plcSettled.d.SP.rows.push({ cid: 'c6', cn: 'SP - Runner - Winner', p: 'Top of Search on-Amazon', i: 6000, c: 300, sp: 60, o: 40, s: 1500 });
  c.plcRecent.d.SP.rows.push({ cid: 'c6', cn: 'SP - Runner - Winner', p: 'Top of Search on-Amazon', i: 900, c: 60, sp: week, o: 5, s: 200 });
  if (spent) c.adBudgets = { v: 1, at, d: { SP: { at, from: DAYS[0], to: YEST, days: DAYS, cp: { c6: ['SP - Runner - Winner', 'ENABLED', NOW, spent, saved] } } } };
  const C = await start({ cache: c });
  C.run('$(\'plcBrand\').value = \'SP\'; $(\'panePlc\').classList.remove(\'hide\'); PLX_ACT = \'\'; renderPlx();');
  const r = J(C, `(r => [r.dec, r.chip, r.why])(plxModel({ brand: 'SP' }).rowsAll.find(r => r.cid === 'c6' && r.pk === 'tos'))`);
  const html = String(C.els.plxTable.innerHTML), i = html.indexOf('SP - Runner - Winner');
  return { dec: r[0], chip: r[1], why: r[2], head: html.slice(i, html.indexOf('</tr>', i)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '),
    today: J(C, 'TDY.T.list.some(a => a.id === "plcUp" && a.rows.some(r => r.k === "plc|SP|c6|tos"))'),
    bud: J(C, `(r => (r ? [r.out, !!r.cut, r.few] : null))(budCamps({ today: sdToday(), brands: ['SP'], use: PLX.BUDGET_USE, ent: ST.ent, night: ST.bud, tgt: null }).rows.find(r => r.cid === 'c6'))`) };
}
const all = v => Array(7).fill(v), week = l => l.reduce((t, v) => t + v, 0);
// the rule before 26 Dec 2026: a raise is held when the last 7 days' average is 90% or more of today's budget
const heldBefore = sum => sum / 7 >= 0.9 * NOW;

(async () => {
  const seen = [];
  const on = async (spent, saved, sum) => { const x = await look(spent, saved, sum === undefined ? week(spent) : sum); seen.push([heldBefore(sum === undefined ? week(spent) : sum), x.dec]); return x; };

  console.log('== half of its budget used ==');
  let x = await on(all(50), all(NOW));
  same('not out of budget: Placement raises it and Today lists it, as before', [x.bud, x.dec, x.today], [[false, false, false], 'raise', true]);
  ok('…and nothing is said beside its budget', /\$100\/day/.test(x.head) && !/out of budget|budget cut|used up/.test(x.head), x.head);

  console.log('== out of budget on both of the last two days, after a slow week ==');
  const slow = [20, 20, 20, 20, 20, 95, 100];
  x = await on(slow, all(NOW));
  same('Budgets counts it; Placement holds the raise under "Out of budget"; it is not on Today', [x.bud, x.dec, x.chip, x.today], [[true, false, false], 'hold', 'budget', false]);
  ok('…the reason says which two days, and to raise the budget first', /used 90% or more of its \$100\/day budget on both of the last two days: raise the budget first/.test(x.why), x.why);
  ok('…"out of budget" beside its budget', /\$100\/day · out of budget/.test(x.head), x.head);

  console.log('== near today\'s budget on average, but not yesterday ==');
  x = await on([100, 100, 100, 100, 100, 100, 60], all(NOW));
  same('not out of budget by any page; the raise is held as before', [x.bud, x.dec, x.chip, x.today], [[false, false, false], 'hold', 'hold', false]);
  ok('…and the words are about the average', /spent about \$94 a day over the last 7 days, close to its \$100\/day budget/.test(x.why) && !/out of budget/i.test(x.why + x.head), [x.why, x.head]);

  console.log('== its budget was cut two days ago ==');
  x = await on([400, 400, 400, 400, 400, 100, 100], [400, 400, 400, 400, 400, 100, 100]);
  same('a cut, not out of budget; the raise is held under "Recently changed"', [x.bud, x.dec, x.chip, x.today], [[false, true, false], 'hold', 'cool', false]);
  ok('…both places say so', /its budget was just cut to \$100\/day/.test(x.why) && /\$100\/day · budget cut/.test(x.head) && !/out of budget/i.test(x.why + x.head), [x.why, x.head]);

  console.log('== a budget not known for one of the two days, and no nightly save at all ==');
  x = await on(all(100), [NOW, NOW, NOW, NOW, NOW, null, NOW]);
  same('not known: held as before, never called out of budget', [x.bud, x.dec, x.chip, /out of budget/i.test(x.why + x.head)], [[false, false, true], 'hold', 'hold', false]);
  x = await on(null, null, 700);
  same('no nightly save: the same', [x.bud, x.dec, x.chip, /out of budget/i.test(x.why + x.head)], [null, 'hold', 'hold', false]);
  x = await on(null, null, 350);
  same('…and half used is raised as before', [x.dec, x.today], ['raise', true]);

  console.log('== nothing is raised that was held before ==');
  same('every case above', seen.filter(([held, dec]) => held && dec === 'raise'), []);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL stopped: ' + (e && e.stack || e)); process.exit(1); });
