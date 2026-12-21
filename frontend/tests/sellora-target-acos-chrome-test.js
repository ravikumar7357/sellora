/* OUR OWN TEST: the target ACoS in Lists & settings is a choice of 14 / 16 / 18 / 20 % (UI review, 21 Dec 2026), in a real
 * browser (headless Chrome) with real clicks. The stand-ins are tests/sellora-ads-harness.js's: the page as the Sellora build
 * makes it (the PPC layout on) without the backend switch, a stand-in backend and an in-memory Firebase; every outside address
 * is blocked. What it checks: the choices (blank first, then 14–20, a target saved earlier kept as a choice); N-Gram's "Set target
 * ACoS for 2 brands" line opens the box on the target; picking a target and Save saves it for that brand, for both brands; then
 * no brand is left without a target, every term row with orders is judged, and the line is gone; the box opens on the saved pick.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-target-acos-chrome-test.js */
'use strict';
const { canRun, start, sleep } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 400) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, click, errs } = H;
  const J = async code => JSON.parse(await Hm(`JSON.stringify(${code})`));
  const opts = () => ev(`[...document.querySelectorAll('#stSetTgt option')].map(o => [o.value, o.textContent, o.selected])`);
  const boxOpen = () => ev(`!document.getElementById('stSet').classList.contains('hide')`);

  await H.open('ngram');
  console.log('== the choices ==');
  eq('nothing saved: blank, then 14, 16, 18 and 20 %', await J('[...new DOMParser().parseFromString("<select>" + staTgtOpts(null) + "</select>", "text/html").querySelectorAll("option")].map(o => [o.value, o.textContent, o.selected])'),
    [['', 'Blank: from break-even', true], ['14', '14%', false], ['16', '16%', false], ['18', '18%', false], ['20', '20%', false]]);
  eq('a target saved earlier that is not a choice (30 %) stays offered and picked, so a save never drops it',
    await J('[...new DOMParser().parseFromString("<select>" + staTgtOpts(30) + "</select>", "text/html").querySelectorAll("option")].filter(o => o.selected).map(o => [o.value, o.textContent])'),
    [['30', '30% (saved earlier)']]);

  console.log('== N-Gram: no target yet ==');
  await until(`!!document.querySelector('#paneNgram .sx-tgt:not(.hide) button')`, 20000, 'the "Set target ACoS" line');
  eq('the line says both brands lack a target', await ev(`document.querySelector('#paneNgram .sx-tgt span').innerText.trim()`), 'Set target ACoS for 2 brands');
  eq('both brands judged against no target', await J(`staNoTgtBrands(['SP', 'CPC'])`), ['SP', 'CPC']);
  const before = await J('staNoTgtCount(staModel())');
  ok('term rows with orders not judged before (' + JSON.stringify(before) + ')', before.SP > 0 && before.CPC > 0, JSON.stringify(before));

  // Pick a target for a brand through the box: the line's Set (first brand), then the box's own brand switch (second).
  const pick = async (b, v) => {
    if (!(await boxOpen())) await click('#paneNgram .sx-tgt button');
    await until(`!document.getElementById('stSet').classList.contains('hide')`, 5000, 'the box open');
    if ((await Hm('STS_B')) !== b) { await click(`#stSetSeg [data-b="${b}"]`); await until(`window.__H('STS_B') === ${JSON.stringify(b)}`, 5000, b + ' picked'); }
    eq(b + ': the target is a choice (a select), on the target', await ev(`(() => { const f = document.getElementById('stSetTgt'); return [f.tagName, document.activeElement === f || ${JSON.stringify(b)} !== 'SP']; })()`), ['SELECT', true]);
    await ev(`(() => { const f = document.getElementById('stSetTgt'); f.value = ${JSON.stringify(String(v))}; f.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await click('#stSetOk');
    await until(`document.getElementById('stSet').classList.contains('hide')`, 8000, 'the box closed after Save');
    const saved = await ev(`(window.__FB.STORE.get('adsSettings/${b}') || {}).fallbackTgt`);
    eq(b + ': Save keeps ' + v + ' % as its target', saved, v);
  };

  console.log('== pick 16 % for Ridhi, 18 % for Cotton Print Club ==');
  await pick('SP', 16);
  await sleep(300);
  await click('[data-settgt="CPC"]').catch(async () => { await Hm(`staSetOpen('CPC', 'tgt')`); });
  await pick('CPC', 18);

  console.log('== now judged ==');
  eq('Ridhi: 16 % target, 36 % break-even (target + overhead and salary)', await J(`staFb('SP')`), { tgt: 16, be: 36, setBe: false });
  eq('Cotton Print Club: 18 % target, 38 % break-even', await J(`staFb('CPC')`), { tgt: 18, be: 38, setBe: false });
  eq('no brand left without a target', await J(`staNoTgtBrands(['SP', 'CPC'])`), []);
  eq('every term row with orders is judged now', await J('staNoTgtCount(staModel())'), { SP: 0, CPC: 0 });
  await until(`!document.querySelector('#paneNgram .sx-tgt:not(.hide)')`, 8000, 'the "Set target ACoS" line gone').then(() => ok('the "Set target ACoS" line is gone', true), e => ok('the "Set target ACoS" line is gone', false, e.message));

  console.log('== the box shows the saved pick ==');
  await Hm(`staSetOpen('SP')`);
  eq('Ridhi: 16 % picked', (await opts()).filter(o => o[2]).map(o => o[0]), ['16']);
  await click('#stSetSeg [data-b="CPC"]');
  await until(`window.__H('STS_B') === 'CPC'`, 5000, 'CPC picked');
  eq('Cotton Print Club: 18 % picked', (await opts()).filter(o => o[2]).map(o => o[0]), ['18']);

  const pageErrs = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e));
  ok('no error in the page', !pageErrs.length, pageErrs.slice(0, 3).join(' | '));

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
