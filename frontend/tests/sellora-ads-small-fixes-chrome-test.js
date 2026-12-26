/* OUR OWN TEST (never touched by the sync): THE SMALL THINGS THE NIGHT CHECKS OF 24 DEC 2026 LEFT OPEN, in a real browser (headless Chrome), over
 * the made-up figures of sellora-ads-harness.js and two made-up targets, 18% and 14%. What it checks, each as the check found it:
 *   CURRENT   the targets cannot be read while the Overview opens and can a moment later: the next page opened has them, and so has the Overview
 *             by itself after a few seconds; a colleague's new target reaches a tab that stays open
 *   WINDOW    Lists & settings: what was typed for Ridhi is still there after Cotton Print Club was pressed, and Save saves both; Tab stays in
 *             the window; a colleague's change that arrives late leaves the keyboard where the person put it
 *   KEYBOARD  after Save on Today the keyboard is on Change again; closed after it was opened from Search Term Analysis's "More" menu, it is on
 *             that menu's button; Product Performance's search box keeps it while the page is drawn again
 *   STOCK     5 units in FBA and 600 in FC transfer is not "could run out"
 *   PHONE     the Overview's "Compare with" stays inside its card at 360 px
 * Today's headline on a phone: sellora-ads-night-chrome-test.js. The same without a browser: ads-small-fixes-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-small-fixes-chrome-test.js */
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

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, click, size, open, send, shot, MODE, errs } = H;
  const at = new Date().toISOString(), clone = x => JSON.parse(JSON.stringify(x));
  const STORE = { 'stock/SP': { m: { 'RUN-01': 90000, 'NAP-01': 0, 'MAT-01': 5 }, rsv: { 'NAP-01': [60, 0], 'MAT-01': [600, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 50000, 'CPC-OLIVE-18': 6000 }, rsv: {}, at },
    'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40, brandTerms: ['ridhi'], blocked: ['cheap', 'free'], competitors: [] },
    'adsSettings/CPC': { fallbackTgt: 14, fallbackBe: 36, brandTerms: ['cotton print club'], blocked: ['cheap'], competitors: [] } };
  // refuse: the database refuses the targets from the page's very first read on (taken back in the page: window.__FB_REFUSE = null)
  const go = async (hash, refuse) => {
    MODE.store = clone(STORE);
    await H.fresh();
    const s = refuse ? await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__FB_REFUSE = p => p.indexOf('adsSettings/') === 0;` }) : null;
    await send('Page.navigate', { url: `${H.BASE}/#${hash}` });
    await H.signedIn();
    if (s && s.result && s.result.identifier) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: s.result.identifier });
  };
  const J = async code => JSON.parse(await Hm(`JSON.stringify(${code})`));
  const line = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e && e.getClientRects().length ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`);
  const says = (sel, re, ms) => until(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && e.getClientRects().length > 0 && ${re}.test(e.innerText.replace(/\\s+/g, ' ')); })()`, ms || 20000, `${sel} to say ${re}`).then(() => true, () => false);
  const doc = p => ev(`JSON.stringify(window.__FB.STORE.get(${JSON.stringify(p)}))`).then(JSON.parse);
  const put = (p, o) => ev(`(() => { const S = window.__FB.STORE; S.set(${JSON.stringify(p)}, Object.assign({}, S.get(${JSON.stringify(p)}), ${JSON.stringify(o)})); })()`);
  const reads = () => ev(`window.__FB.reads.filter(p => p === 'adsSettings/SP').length`);
  const on = () => ev(`(() => { const a = document.activeElement; return a ? { tag: a.tagName, id: a.id || '', cls: a.className || '', set: (a.dataset || {}).settgt || '', v: a.value, at: a.selectionStart, in: !!a.closest('#stSet') } : null; })()`);
  // Lists & settings, with the keyboard going back to the Change button of the page (Change itself opens the Targets box since 26 Dec 2026)
  const lists = async () => { await ev(`document.querySelector('#stTgt .atg-set').focus()`); await Hm(`staSetOpen('SP', 'tgt')`); };
  const box = () => until(`!document.getElementById('stSet').classList.contains('hide') && !!document.getElementById('stSetTgt')`, 8000, 'Lists & settings open');
  const gone = () => until(`document.getElementById('stSet').classList.contains('hide')`, 8000, 'Lists & settings shut');
  const type = async (id, text) => { await ev(`document.getElementById(${JSON.stringify(id)}).focus()`); await send('Input.insertText', { text }); await sleep(150); };
  const pick = (id, v) => ev(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  const tab = async shift => { const k = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: shift ? 8 : 0 }; await send('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, k)); await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, k)); await sleep(150); };
  const part = async (name, fn) => { console.log(`== ${name} ==`); try { await fn(); } catch (e) { fail++; console.log(`  FAIL ${name}: stopped — ` + String((e && e.stack) || e).slice(0, 600)); } };
  const TGT = /Target ACoS: Ridhi 18%, Cotton Print Club 14%/, LOST = /can't see the brands' target ACoS|could not be read just now/;

  await part('CURRENT: a read that failed once is tried again', async () => {
    await go('trends', true);
    ok('the targets cannot be read while the Overview opens: it says so, and goes by 25 to 35%', await says('#tTgt', LOST, 25000) && /25 to 35%/.test(await line('#tTgt')), await line('#tTgt'));
    await ev('window.__FB_REFUSE = null');
    await sleep(3300);
    await open('camp', 9000);
    ok('they can be read again: Campaigns, opened next, has the real targets, with no reload', await says('#campsTgt', TGT), await line('#campsTgt'));
    await open('trends', 9000);
    ok('…and so has the Overview when it is opened again', await says('#tTgt', TGT), await line('#tTgt'));
    // nobody opens another page: the Overview mends itself
    await go('trends', true);
    await says('#tTgt', LOST, 25000);
    await ev('window.__FB_REFUSE = null');
    ok('nobody opens another page: the Overview tries again by itself and has them some seconds later', await says('#tTgt', TGT, 22000), await line('#tTgt'));
  });

  await part('CURRENT: a colleague\'s new target reaches a tab that stays open', async () => {
    await go('trends');
    await says('#tTgt', TGT, 25000);
    await open('camp', 9000);
    await says('#campsTgt', TGT);
    const r0 = await reads();
    await open('plc', 9000);
    await open('camp', 9000);
    ok('pages opened one after the other read the targets no more often than before', await reads() === r0, [r0, await reads()]);
    await put('adsSettings/SP', { fallbackTgt: 14 });
    await Hm('STS.at = Date.now() - 11 * 60000; 1');           // the tab has been open for eleven minutes
    await open('trends', 9000);
    ok('eleven minutes later a colleague has saved 14% for Ridhi: the Overview, opened again, shows it', await says('#tTgt', /Target ACoS: Ridhi 14%, Cotton Print Club 14%/), await line('#tTgt'));
    await open('camp', 9000);
    ok('…and Campaigns after it', await says('#campsTgt', /Ridhi 14%/), await line('#campsTgt'));
    await put('adsSettings/SP', { fallbackTgt: 16 });
    await Hm('STS.at = Date.now() - 11 * 60000; 1');
    await ev(`document.dispatchEvent(new Event('visibilitychange'))`);
    ok('…the tab looked at again after a while, on the same page: 16% without opening anything', await says('#campsTgt', /Ridhi 16%/), await line('#campsTgt'));
  });

  await part('WINDOW: what was typed for one brand stays when the other is pressed', async () => {
    await go('st');
    await open('st', 12000);
    await says('#stTgt', TGT, 25000);
    await lists();
    await box();
    await type('stSetComp', 'solino');
    await click('#stSetSeg [data-b="CPC"]');
    await sleep(300);
    const note = await line('#stSetNote'), seg = await ev(`[...document.querySelectorAll('#stSetSeg [data-b]')].map(b => b.textContent)`);
    await shot('small-fixes-lists-1440');
    ok('Cotton Print Club pressed: its own lists, and the window says Ridhi\'s changes are kept', /What you changed for Ridhi is kept: Save saves it too/.test(note) && await ev(`document.getElementById('stSetBrand').value`) === 'cotton print club' && seg[0] === 'Ridhi •', [note, seg]);
    await click('#stSetSeg [data-b="SP"]');
    await sleep(300);
    ok('back on Ridhi: the word typed is still there', await ev(`document.getElementById('stSetComp').value`) === 'solino');
    await click('#stSetSeg [data-b="CPC"]');
    await sleep(300);
    await pick('stSetTgt', '16');
    await click('#stSetOk');
    await gone();
    await sleep(600);
    const sp = await doc('adsSettings/SP'), cpc = await doc('adsSettings/CPC');
    ok('Save: Ridhi\'s word and Cotton Print Club\'s target are both saved, and nothing else moved', JSON.stringify(sp.competitors) === '["solino"]' && sp.fallbackTgt === 18 && JSON.stringify(sp.blocked) === '["cheap","free"]' && cpc.fallbackTgt === 16 && cpc.fallbackBe === 36, [sp, cpc]);
    ok('…and the page goes by the new target at once', await says('#stTgt', /Cotton Print Club 16%/), await line('#stTgt'));
    // a phone: the line about the kept changes is whole
    await size(390, 844, true);
    await sleep(600);
    await lists();
    await box();
    await type('stSetComp', '\nbenson');
    await click('#stSetSeg [data-b="CPC"]');
    await sleep(300);
    const ph = await ev(`(() => { const W = document.documentElement, e = document.getElementById('stSetNote'), r = e.getBoundingClientRect(), b = document.querySelector('#stSetSeg [data-b="SP"]').getBoundingClientRect(); return { wide: W.scrollWidth - W.clientWidth, in: r.left >= 0 && r.right <= W.clientWidth + 1 && b.right <= W.clientWidth + 1, cut: e.scrollWidth > e.clientWidth + 1, t: e.innerText }; })()`);
    await shot('small-fixes-lists-390');
    ok('at 390 px the window, its brand buttons and that line fit the phone', ph.wide <= 1 && ph.in && !ph.cut && /is kept/.test(ph.t), ph);
    await click('#stSetCancel');
    await gone();
    ok('Cancel: nothing of it is saved', JSON.stringify((await doc('adsSettings/SP')).competitors) === '["solino"]');
    await size(1440, 900);
    await sleep(500);
  });

  await part('WINDOW: the keyboard', async () => {
    await go('st');
    await open('st', 12000);
    await says('#stTgt', TGT, 25000);
    await lists();
    await box();
    await sleep(900);
    await ev(`document.getElementById('stSetOk').focus()`);
    await tab(false);
    const a = await on();
    await tab(true);
    const b = await on();
    ok('Tab on the last button goes to the first thing in the window, Shift+Tab back to the last: never to the page underneath', a.in && a.id === 'stSetX' && b.in && b.id === 'stSetOk', [a, b]);
    await H.key('Escape');
    await gone();
    const c = await on();
    ok('Escape shuts it, and the keyboard is on Change again', !!c && c.set === 'SP' && !c.in, c);
    // a colleague's change arrives a moment after the window opened; the person is already in another field
    await Hm(`window.__sf = staSetFresh; staSetFresh = () => new Promise(r => setTimeout(r, 1300)).then(window.__sf); 1`);
    await put('adsSettings/SP', { blocked: ['cheap', 'free', 'plastic'] });
    await lists();
    await box();
    await ev(`(() => { const e = document.getElementById('stSetBlock'); e.focus(); e.setSelectionRange(2, 2); })()`);
    await sleep(2300);
    const d = await on();
    ok('a colleague\'s word arrives while the person stands in another field: the word is there, and the keyboard stays in that field, cursor and all', !!d && d.id === 'stSetBlock' && /plastic/.test(d.v) && d.at === 2, d);
    await Hm(`staSetFresh = window.__sf; 1`);
    await click('#stSetCancel');
    await gone();
    // opened from the page's own menu
    await ev(`(() => { const b = document.querySelector('#paneSt .sx-more-btn') || document.querySelector('.sx-more-btn'); b.setAttribute('data-sf', '1'); })()`);
    await click('[data-sf="1"]');
    await sleep(300);
    await click('#stSetBtn');
    await box();
    await click('#stSetX');
    await gone();
    const e = await on();
    ok('opened from "More" on Search Term Analysis and closed: the keyboard is on the More button, not at the top of the page', !!e && /sx-more-btn/.test(e.cls), e);
  });

  await part('KEYBOARD: Today after Save, Product Performance while typing', async () => {
    await go('today');
    await open('today', 15000);
    ok('(Today has its list and its target line)', await says('#tdyMain .atg-line', TGT, 40000), await line('#tdyMain .atg-line'));
    await click('#tdyMain .atg-set');
    await until(`!!document.getElementById('tgbTgtSP') && !document.getElementById('tgBox').classList.contains('hide')`, 8000, 'the Targets box open');
    await pick('tgbTgtSP', '20');
    await click('#tgbOk');
    await until(`document.getElementById('tgBox').classList.contains('hide')`, 8000, 'the Targets box shut');
    ok('Today: the new target is on the page', await says('#tdyMain .atg-line', /Ridhi 20%/), await line('#tdyMain .atg-line'));
    await sleep(900);                                          // the list is drawn again a moment after the window has shut
    const a = await on();
    ok('…and the keyboard is on Change, in the list as it is drawn now', !!a && a.set === 'SP' && await ev(`!!document.activeElement.closest('#tdyMain') && document.activeElement.isConnected`), a);
    await open('ppcn', 15000);
    await until(`!!document.getElementById('pxQ') && document.getElementById('pxQ').getClientRects().length > 0`, 20000, 'the search box');
    await says('#panePpcn .atg-line', /Ridhi 20%/, 25000);
    await type('pxQ', 'run');
    await sleep(700);
    await ev(`document.getElementById('pxQ').setSelectionRange(1, 1)`);
    await put('adsSettings/SP', { fallbackTgt: 14 });
    await Hm('STS.at = 0; atgLoad(); 1');
    ok('Product Performance: a colleague\'s target arrives while somebody types in the search box, and the page is drawn by it', await says('#panePpcn .atg-line', /Ridhi 14%/), await line('#panePpcn .atg-line'));
    const b = await on();
    ok('…the box still has the keyboard, the word and the cursor where it stood', !!b && b.id === 'pxQ' && b.v === 'run' && b.at === 1, b);
  });

  await part('STOCK: units in FC transfer count in the days of stock', async () => {
    await go('trends');
    await says('#tTgt', TGT, 25000);
    await until(`window.__H("ADSH.stockReady()") === 1`, 25000, 'the stock');
    const s = await J(`[ADSH.stockInfo('SP', 'MAT-01', 'B0MAT00001'), ADSH.stockInfo('SP', 'NAP-01', 'B0NAPKIN01')].map(x => [x.st, x.fc, x.perDay, x.days])`);
    ok('5 in FBA and 600 in transfer: days of both together; at 0 with 60 in transfer: the days those cover', s[0][0] === 5 && s[0][1] === 600 && (s[0][2] > 0 ? Math.abs(s[0][3] - 605 / s[0][2]) < 1e-9 : s[0][3] === null) && (s[1][2] > 0 ? Math.abs(s[1][3] - 60 / s[1][2]) < 1e-9 : s[1][3] === null), s);
    const low = await J(`((ADSH.read(['SP', 'CPC']).list.find(f => f.id === 'low') || {}).full || []).map(r => r.sku)`);
    ok('…so the size with 600 on their way is not on the list of products about to run out', !low.includes('MAT-01'), low);
  });

  await part('PHONE: the Overview\'s "Compare with" stays in its card', async () => {
    for (const w of [390, 360]) {
      await size(w, 844, true);
      await go('trends');
      await until(`!!document.querySelector('#tSide .ts-cmp')`, 25000, 'the side-by-side table');
      await sleep(600);
      const x = await ev(`(() => { const W = document.documentElement, c = document.getElementById('tSide').getBoundingClientRect(), l = document.querySelector('#tSide .ts-cmp').getBoundingClientRect(), s = document.querySelector('#tSide .ts-cmp select'); return { wide: W.scrollWidth - W.clientWidth, out: Math.round(l.right - c.right), list: s ? Math.round(s.getBoundingClientRect().width) : 0, card: Math.round(c.width) }; })()`);
      ok(`${w} px: "Compare with" and its list end inside the card, and the list is still wide enough to read`, x.wide <= 1 && x.out <= 0 && (!x.list || x.list >= 120), x);
    }
    await size(1440, 900);
  });

  ok('no error in the browser', !errs.length, [...new Set(errs)].slice(0, 5));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); try { H && H.stop(); } catch { /* gone */ } process.exit(1); });
