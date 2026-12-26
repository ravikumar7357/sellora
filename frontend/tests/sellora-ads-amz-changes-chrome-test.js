/* OUR OWN TEST (never touched by the sync): WHAT WAS CHANGED AT AMAZON, ON PPC HISTORY, in a real browser (headless Chrome). The stand-ins are in
 * tests/sellora-ads-harness.js; the words and the matching are checked in tests/amz-changes-test.js.
 *   before    the backend has not read Amazon's record: the page as it always was
 *   after     Amazon's changes among Sellora's, one change once, the new filter choices, a row of forty words opened
 * and: every word 12 px or more and readable (4.5:1) in light and dark, nothing wider than the window at 1440 and 390 px, no error.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-amz-changes-chrome-test.js */
'use strict';
const { canRun, start, sleep, add, TODAY } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- made-up changes ---------------- */
const at = (d, h) => Date.parse(`${d}T${h || '20'}:00:00Z`), DAY = add(TODAY, -5), sec = at(DAY, '21') / 1000;
const STORE = { 'adsActions/w1': { v: 2, brand: 'SP', kind: 'bid', cid: 'c1', cn: 'SP - Runner - Broad', ag: 'a1', agn: 'Runner broad', kw: 'table runner', mt: 'BROAD', term: '', target: 'table runner (broad)', what: '$0.90 → $0.75',
  bid: { from: 0.9, to: 0.75, dir: 'down' }, status: 'done', at: at(DAY, '18'), exportedAt: at(DAY, '20'), doneAt: at(add(DAY, 1)), byEmail: 'tester@example.com', by: 'Tester', trail: [] } };
const words = Array.from({ length: 40 }, (_, i) => `made up word number ${i + 1}|${i % 2 ? 'P' : 'E'}`);
const RECORD = { v: 1, at: TODAY + ' 20:12', err: {}, d: {
  SP: { at: TODAY + ' 20:12', till: at(add(TODAY, -1), '14') / 1000, low: at(add(TODAY, -88)) / 1000, cp: { c1: 'SP - Runner - Broad', c2: 'SP - Napkins - Auto' }, ag: { a1: 'Runner broad' }, gone: {}, e: [
    [sec + 86400, 'cp', 'bud', 'c2', '', 'c2', '', 20, 35], [sec + 7200, 'nk', 'new', 'c1', 'a1', '', words, '', ''], [sec + 3600, 'cp', 'plc', 'c1', '', 'c1', 'top', 0, 25],
    [sec, 'kw', 'bid', 'c1', 'a1', '501', 'table runner|B', 0.9, 0.75], [sec - 600, 'cp', 'st', 'c2', '', 'c2', '', 'PAUSED', 'ENABLED']] },
  CPC: { at: TODAY + ' 20:14', till: at(add(TODAY, -1), '14') / 1000, low: at(add(TODAY, -88)) / 1000, cp: {}, ag: {}, gone: {}, e: [] } } };

let H = null;
(async () => {
  H = await start();
  const { ev, until, txt, shot, size, theme, open, send, MODE, errs } = H;
  const pale = async sel => (await H.measure(sel)).filter(x => x.size < 12 || (x.ratio != null && x.ratio < x.need)).map(x => [x.text, x.sel, x.size, x.ratio, x.color, x.bg]).slice(0, 5);
  const rows = () => ev(`[...document.querySelectorAll('#panePpch .pkg .ppch-row')].map(r => r.textContent.replace(/\\s+/g, ' ').trim())`);
  const wide = () => ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  const load = async () => { await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#ppch' }); await H.signedIn(); await open('ppch', 9000); await until(`!!document.querySelector('#panePpch .pkg .ppch-row')`, 20000, 'the changes'); };
  MODE.store = STORE;
  MODE.lists = true;

  console.log('== before ==');
  await load();
  await sleep(600);
  ok('Amazon\'s record is not there: Sellora\'s one change, the page\'s own words', (await rows()).length === 1 && await txt('#ppchTitle') === 'Every change made from Sellora' && /console are not in this record/.test(await txt('#ppchMsg')), [await rows(), await txt('#ppchTitle'), await txt('#ppchMsg')]);
  ok('…and no choice of Amazon\'s in the filters', !(await ev(`/made-at-amazon|value="budget"/.test(document.getElementById('ppchFAct').innerHTML + document.getElementById('ppchFKind').innerHTML)`)));

  console.log('== after ==');
  MODE.answer = q => (q.cache === 'adChanges' ? { ok: true, data: RECORD } : undefined);
  await load();
  await until(`/at Amazon/.test(document.getElementById('ppchTitle').textContent) && document.querySelectorAll('#panePpch .pkg .ppch-row').length > 1`, 15000, 'Amazon\'s changes');
  await sleep(600);
  const R = await rows();
  ok('five rows: Sellora\'s, and the four that only Amazon knows', R.length === 5 && R.filter(r => /Made at Amazon/.test(r)).length === 4, R);
  ok('…the bid that is in both stands once', R.filter(r => /\$0\.90 → \$0\.75/.test(r)).length === 1, R);
  ok('…the budget, the placement, the forty negatives, the campaign switched on', [/Budget \$20\.00 → \$35\.00/, /Top of Search 0% → 25%/, /40 negatives · ad group/, /Campaign enabled/].every(x => R.some(r => x.test(r))), R);
  ok('the line above says what Amazon does not', /4 made at Amazon, its record as of .*Amazon does not say who made them/.test(await txt('#ppchMsg')), await txt('#ppchMsg'));
  ok('the filters have one new choice each', await ev(`['made-at-amazon', 'in-amazon-history'].every(v => document.querySelectorAll('#ppchFAct option[value="' + v + '"]').length === 1) && ['budget', 'state', 'camp'].every(v => document.querySelectorAll('#ppchFKind option[value="' + v + '"]').length === 1)`));
  const cut = await ev(`[...document.querySelectorAll('#panePpch .pkg .ppch-row .ppch-what')].map(e => { const c = e.closest('.tabulator-cell').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e); return [e.textContent.trim(), Math.round(r.getBoundingClientRect().right - c.right)]; })`);
  ok('what was changed stands whole in its column', cut.length === 5 && cut.every(x => x[1] <= 0), cut);
  for (const th of ['light', 'dark']) { await theme(th); const p = (await pale('#panePpch .pkg')).concat(await pale('#ppchMsg'), await pale('#ppchActBar')); ok(`${th}: every word can be read`, !p.length, p); await shot('amz-changes-' + th); }
  await theme('light');
  ok('nothing is wider than the window', await wide() <= 0, await wide());
  const OPEN = '#panePpch .pkg .ppch-steps', openIt = async () => {
    await ev(`(() => { const r = [...document.querySelectorAll('#panePpch .pkg .ppch-row')].find(x => /40 negatives/.test(x.textContent)), b = r.querySelector('[data-open]'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); })()`);
    await until(`!!document.querySelector('${OPEN} .rsl-more')`, 8000, 'the opened row');
    await ev(`document.querySelector('${OPEN}').scrollIntoView({ block: 'center' })`);
    await sleep(500);
    return ev(`(() => { const e = document.querySelector('${OPEN} .rsl-more'), l = document.querySelector('${OPEN} .ppch-tl'), r = e.getBoundingClientRect(), row = document.querySelector('${OPEN}').getBoundingClientRect(), c = e.closest('.tabulator-tableholder').getBoundingClientRect();
      return { t: e.textContent, left: Math.round(r.left - c.left), right: Math.round(c.right - r.right), inner: e.scrollWidth - e.clientWidth, under: Math.round(l.getBoundingClientRect().top - r.bottom), end: Math.round(row.bottom - l.getBoundingClientRect().bottom) }; })()`);
  };
  const whole = o => /^Add negatives, 40 together, ad-group level, in SP - Runner - Broad · Runner broad: made up word number 1 \(exact\), .*made up word number 40 \(phrase\)$/.test(o.t) && o.left >= 0 && o.right >= 0 && o.inner <= 1 && o.under >= 0 && o.end >= 0;
  const o1 = await openIt();
  ok('a row of forty opened: all forty words, inside the table, its step under them', whole(o1), o1);
  { const p = await pale(OPEN); ok('…and they can be read', !p.length, p); }
  await shot('amz-changes-open');

  console.log('== on a phone ==');
  await size(390, 844, true);
  await sleep(900);
  await until(`!!document.querySelector('#panePpch .pkg .ppch-row')`, 8000, 'the table on a phone');
  const o2 = await openIt();
  ok('the same row: the words wrap inside the window', whole(o2), o2);
  ok('…and the page does not go sideways', await wide() <= 0, await wide());
  await shot('amz-changes-phone');
  await size(1440, 900);
  ok('no error on the page', !errs.length, errs.slice(0, 4).join(' | '));
  console.log('  (screenshots in ' + H.OUT + ')');
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => {
  if (H) H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
