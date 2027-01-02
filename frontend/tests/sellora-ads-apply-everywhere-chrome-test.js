/* OUR OWN TEST (never touched by the sync): the locked "Apply to Amazon" in every place of the Advertising pages that offers a change (26 Dec 2026;
 * vishesh: "apply to amazon should appear everywhere … we can keep it locked until … that lock will wait for these safety parts"), in a real browser
 * (headless Chrome) with real clicks. The stand-ins are in tests/sellora-ads-harness.js: a stand-in backend that logs every call, an in-memory Firebase;
 * every outside address is blocked, so nothing here can reach Amazon.
 * THE SWITCH IS ON in all of it: config/adsApply { on, editor, route } is true and the account is an admin. Only the safety checks are not built. If the switch
 * alone ever opened a button, (a) fails.
 *   (a) on a computer, on a phone and in the dark, in every place: the same button (its words, its look), shut, on the screen, with why in the same plain words
 *       beside it, or once over a long list; a press on it does nothing, and nothing is sent;
 *   (b) with the safety checks there too: the places that have an Apply of their own open; the others stay shut and say it is not ready there yet.
 * The other places: Today in tests/sellora-ads-today-chrome-test.js, the Campaign builder and its Launched tab in tests/sellora-ads-builder-chrome-test.js,
 * the details panel in tests/sellora-ads-details-panel-chrome-test.js. The lock itself: tests/ads-apply-lock-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-apply-everywhere-chrome-test.js */
'use strict';
const { canRun, start, sleep } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const J = JSON.stringify, LOCKED = '🔒 Apply to Amazon', LEAD = 'Apply is locked: ';
const WHY = "Sellora can't change ads at Amazon yet.", NOT_HERE = 'it is not ready in this place yet.';
const STORE = { 'stock/SP': { m: { 'RUN-01': 0, 'NAP-01': 50, 'MAT-01': 4000 }, n: 3 }, 'stock/CPC': { m: { 'CPC-NAVY-18': 0, 'CPC-OLIVE-18': 20 }, n: 2 },
  'config/adsApply': { on: true, editor: true, route: true, dryRun: false } };

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, key, size, theme, fresh, errs, LOG, MODE } = H;
  const sent = () => LOG.filter(x => x.method === 'POST' && x.body && (x.body.ads === 'apply' || x.body.ads === 'undo')).length;
  // The Apply buttons on screen in one place: each one's words, whether it is shut, its look, whether it is whole on the screen; and the reasons beside them.
  const at = sel => ev(`(() => {
    const seen = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden', root = [...document.querySelectorAll(${J(sel)})].find(seen);
    if (!root) return null;
    root.scrollIntoView({ block: 'center' });
    const look = s => [s.backgroundColor, s.color, s.boxShadow, s.cursor, s.opacity].join(' ');
    return { b: [...root.querySelectorAll('button')].filter(e => seen(e) && /Apply(?! to schedule)/.test(e.textContent)).map(e => { const r = e.getBoundingClientRect();
        return { t: e.textContent.trim(), shut: e.disabled && e.matches('.pk-apply.is-locked'), look: look(getComputedStyle(e)), whole: r.left >= -0.5 && r.right <= document.documentElement.clientWidth + 0.5 && r.height >= 20 && e.scrollWidth <= e.clientWidth + 1 }; }),
      why: [...root.querySelectorAll('.pk-lwhy')].filter(seen).map(e => { const r = e.getBoundingClientRect(); return [e.innerText.replace(/\\s+/g, ' ').trim(), r.left >= -0.5 && r.right <= document.documentElement.clientWidth + 0.5]; }) };
  })()`);
  const tick = (sel, n) => ev(`(() => { const c = [...document.querySelectorAll(${J(sel)})].filter(x => !x.disabled); c.filter(x => !x.checked).slice(0, ${n || 1}).forEach(x => x.click()); return c.length; })()`);
  const wait = (code, what) => until(code, 30000, what);
  // open, and its fade-in over (.modal, 0.15 s): half-faded words read as too faint
  const on = id => wait(`(e => !e.classList.contains('hide') && e.getAnimations().every(a => a.playState !== 'running'))(document.getElementById(${J(id)}))`, id);
  // Every place: [its name, the element that holds the button, what to press until then, how to get there; more: { many: a button on each line, whyIn: where the
  // reason stands, dark: the dark bar of ticked rows, own: it has an Apply of its own (so it opens with the lock)] }]
  const PLACES = [
    ['Search Term Analysis: over its table', '#stActBar', 'Use the buttons in the table for now.', async () => { await open('st', 15000); await wait(`!!document.querySelector('#stActBar .pk-apply')`, 'the table'); }],
    ['…its bar of ticked rows', '#stSelBar', 'Use Add to the review list for now.', async () => {
      await ev(`document.querySelector('#stActBar [data-a="neg"]').click()`); await sleep(300);
      await tick('#stTable input[type="checkbox"]:not([data-tickall])'); await on('stSelBar'); }, { dark: true, then: async view => {
      await Hm(`(pkMsg('1 change postponed'), 1)`); await sleep(150);
      const gap = await ev(`Math.round(document.getElementById('stSelBar').getBoundingClientRect().top - document.getElementById('pkToast').getBoundingClientRect().bottom)`);
      ok(`…a message ("1 change postponed") stands over the bar, not on it: ${view}`, gap >= 4, gap);
      const on = [];                       // …nor when the page is scrolled and the bar leaves the foot of the screen, at the end of its table
      for (let i = 0; i <= 12; i++) {
        await ev(`window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * ${i} / 12)`); await sleep(60);
        const o = await ev(`(() => { const a = document.getElementById('pkToast').getBoundingClientRect(), b = document.getElementById('stSelBar').getBoundingClientRect(); return a.bottom > b.top && a.top < b.bottom ? [Math.round(scrollY), Math.round(a.top), Math.round(b.top)] : 0; })()`);
        if (o) on.push(o);
      }
      ok(`…nor on it anywhere down the page: ${view}`, !on.length, on);
      await ev(`document.querySelector('#pkToast [data-pktoastx]').click()`); } }],
    ['…the window of one change', '#stDlg', 'Use Add to review list for now.', async () => {
      await ev(`[...document.querySelectorAll('#paneSt [data-act][data-k]')].find(b => b.getClientRects().length && !/^(mk-|qx|qp)/.test(b.dataset.act)).click()`); await on('stDlg'); }, { own: true }],
    ['…the review list', '#stRl', 'Use the bulk file for now.', async () => {
      await key('Escape'); await ev(`document.getElementById('stSelAdd').click()`); await wait(`document.getElementById('stSelBar').classList.contains('hide')`, 'the change in the review list');
      await ev(`document.getElementById('stRlBtn').click()`); await on('stRl');
      await Hm(`(async () => { for (const x of ST_RL.items.slice()) await staRlMove(x, ['review'], { status: 'approved' }); staRlDraw(); return 1; })()`); await sleep(200); }, { own: true }],
    ['…the look at its bulk file', '#stRl', 'Use the file for now.', async () => { await Hm(`(ST_RL.preview = true, staRlDraw(), 1)`); await sleep(200); }, { after: async () => { await Hm(`(ST_RL.preview = false, 1)`); await key('Escape'); } }],
    ['…a view whose only button is "Lower bid anyway"', '#stActBar', 'Use the buttons in the table for now.', async () => {
      await Hm(`(ST_ACT = '', ST_VIEW = 'tall', renderSt(), 1)`); await sleep(300);
      const t = await ev(`[...new Set([...document.querySelectorAll('#stTable .sta-next [data-act]')].map(b => b.textContent.trim()))].join()`);
      if (!/Lower bid anyway/.test(t)) ok('All Targets has "Lower bid anyway"', false, t); }],
    ['N-Gram Analysis: over its table', '#ngActBar', 'Use the buttons in the table for now.', async () => { await open('ngram', 15000); await wait(`!!document.querySelector('#ngActBar .pk-apply')`, 'the patterns'); }],
    ['…its bar of ticked patterns', '#ngSelBar', 'Use Add to the review list for now.', async () => { await tick('#paneNgram input[data-ngsel]'); await on('ngSelBar'); }, { dark: true }],
    ['Campaigns: its bar of ticked campaigns', '#campsSelBar', 'Use Send to review for now.', async () => {
      await open('camp', 15000); await wait(`!!document.querySelector('#campsTable input[data-campstick]:not(:disabled)')`, 'the campaigns');
      await tick('#campsTable input[data-campstick]'); await on('campsSelBar'); }, { dark: true }],
    ['Placement: each row with a change', '#panePlc .sta-tcard', 'Use Send to review for now.', async () => { await open('plc', 15000); await wait(`!!document.querySelector('#panePlc .plx-acts .pk-apply, #panePlc .plx-acts .plx-apply')`, 'the rows'); }, { own: true, many: true, whyIn: '#plxActBar' }],
    ['…its bar of ticked rows', '#plxSelBar', 'Use Send to review for now.', async () => { await tick('#panePlc input[data-tick]'); await on('plxSelBar'); }, { dark: true }],
    ['Dayparting: the proposal', '.dp-propcard > .sta-more', 'Use Send to review for now.', async () => {
      await open('daypart', 15000);
      if (!await ev(`document.querySelectorAll('[data-dpdr]').length > 0`)) { await ev(`document.getElementById('dpDemoBtn').click()`); await sleep(700); }
      await ev(`(() => { const s = document.getElementById('dpBrand'); if (s.value !== 'SP') { s.value = 'SP'; s.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
      await wait(`!!document.querySelector('.dp-propcard > .sta-more')`, 'the proposal');
      await ev(`document.querySelectorAll('#paneDaypart details').forEach(d => { d.open = true; })`); await sleep(300); }],
    ['…its Amazon card', '.dp-amzcard', 'Set it in Amazon yourself for now, with the steps in this card.', async () => { await ev(`document.querySelectorAll('#paneDaypart details').forEach(d => { d.open = true; })`); await sleep(200); }, { own: true }],
    ['Inventory Guard: each list', '#igMain .pk-acts', 'Use Send to review for now.', async () => {
      await open('invguard', 15000);
      if (!await ev(`/DEMO/.test(document.getElementById('igMain').textContent)`)) { await ev(`document.getElementById('igDemoBtn').click()`); await sleep(700); }
      await wait(`(() => { const l = document.querySelector('#igMain [data-iglist][aria-expanded="false"]'); if (l && !document.querySelector('#igMain .pk-acts')) l.click(); return !!document.querySelector('#igMain .pk-acts'); })()`, 'a list open'); await sleep(300); }, { own: true, many: true }],
    ['…its bar of ticked changes', '#igSel', 'Use Send to review for now.', async () => {
      for (let i = 0; i < 4 && await ev(`document.getElementById('igSel').classList.contains('hide')`); i++) { await ev(`(document.querySelector('#igMain [data-igtick]:not(:disabled)') || document.querySelector('#igMain [data-iglist][aria-expanded="false"]')).click()`); await sleep(300); }
      await on('igSel'); }, { own: true, dark: true }],
    ['Overview: Pause these', '#tPause', '', async () => {
      await open('trends', 15000); await wait(`!!document.querySelector('.adt-sk-pause')`, 'Pause these');
      await ev(`document.querySelector('.adt-sk-pause').click()`); await wait(`!/^Checking/.test((document.getElementById('tPauseWhy') || { textContent: 'Checking' }).textContent.trim())`, 'its window'); }, { own: true, after: () => key('Escape') }],
  ];
  const right = r => !!r && r.b.length > 0 && r.b.every(x => x.t === LOCKED && x.shut && x.whole);
  const said = (r, use, says) => !!r && r.why.length > 0 && r.why.every(([t, whole]) => t === (LEAD + says + (use ? ' ' + use : '')) && whole);

  MODE.store = STORE;
  for (const [view, w, h, phone, dark] of [['a computer', 1440, 900, false, false], ['a phone', 390, 844, true, false], ['a computer, dark', 1440, 900, false, true]]) {
    console.log(`== (a) every setting on, the safety checks not built: ${view} ==`);
    await size(1440, 900);
    await fresh();
    const looks = { '': new Set(), dark: new Set() }, faint = [];
    for (const [name, sel, use, go, o = {}] of PLACES) {
      await size(1440, 900);          // reached as on a computer, looked at in the window of this round
      await go();
      if (dark && await ev(`document.documentElement.getAttribute('data-theme') !== 'dark'`)) await theme('dark');
      if (phone) { await size(w, h, phone); await sleep(350); }
      const r = await at(sel), w1 = o.whyIn ? await at(o.whyIn) : r;
      ok(`${name}: the locked button${o.many ? 's' : ''} and why`, right(r) && said(w1, use, WHY) && (o.many || r.b.length === 1), { r, w1 });
      if (r) r.b.forEach(x => looks[o.dark ? 'dark' : ''].add(x.look));
      (await H.measure(sel)).concat(o.whyIn ? await H.measure(o.whyIn) : []).filter(x => (x.text === LOCKED || x.text.startsWith(LEAD)) && !(x.ratio >= 4.5)).forEach(x => faint.push([name, x.text.slice(0, 20), x.ratio]));
      if (o.then) await o.then(view);
      if (o.after) await o.after();
    }
    ok('its words and why can be read in every place (4.5:1)', !faint.length, faint);
    ok('the same look in every place (one more for the dark bar of ticked rows)', looks[''].size === 1 && looks.dark.size === 1, [...looks[''], '|', ...looks.dark]);
  }
  await size(1440, 900);
  await theme('light');
  ok('nothing was sent to apply or undo a change', sent() === 0, sent());

  console.log('== (b) the safety checks there too ==');
  await fresh();
  await open('trends', 15000);       // (marked before the pages below are drawn: in the code it is there from the start)
  await Hm(`(async () => { STA_SAFE.forEach(x => { x.ok = true; }); ADS_CFG.read = false; await staApplyCfg(); return 1; })()`);
  for (const [name, sel, use, go, o = {}] of PLACES) {
    await go();
    const r = await at(sel);
    if (o.own) ok(`${name}: open, with no lock and no reason`, !!r && r.b.concat(await ev(`[...document.querySelectorAll('#tPause:not(.hide) #tPauseGo')].map(b => ({ shut: b.disabled }))`)).length > 0 && r.b.every(x => !x.shut && x.t !== LOCKED) && !r.why.length, r);
    else ok(`${name}: shut, "not ready in this place yet"`, right(r) && said(r, use, NOT_HERE), r);
    if (o.after) await o.after();
  }
  ok('nothing was sent by looking', sent() === 0, sent());

  ok('no error on any page', !errs.length, errs.slice(0, 4).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
