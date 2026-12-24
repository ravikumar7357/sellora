'use strict';
// TEMPORARY: reload the tab, then open another Advertising page at once, many times. Which document answers, and what is on screen.
const { start, sleep } = require('./sellora-ads-harness.js');
const N = +process.env.N || 40, SLOW = +process.env.SLOW || 1, FROM = process.env.FROM || 'cbuild';
(async () => {
  const H = await start(), { ev, Hm, send, size } = H;
  let bad = 0, old1 = 0, old2 = 0, stop = Date.now() + 200000, n = 0;
  await H.open(FROM, 8000);
  if (SLOW > 1) await send('Emulation.setCPUThrottlingRate', { rate: SLOW });
  for (let i = 1; i <= N && Date.now() < stop; i++) {
    n++;
    await ev(`window.__doc = ${i}`);
    const t0 = Date.now(), ms = () => Date.now() - t0;
    await send('Page.reload');
    const a = ms();
    await H.signedIn();
    const b = ms(), m1 = await ev('window.__doc');
    await size(390, 844, true);
    const st = await Hm(`adsCodeState().st + '|' + TAB_HASH + '|' + TAB_NOW`).catch(e => 'ERR ' + String(e).slice(0, 60));
    let w = 0;
    for (const t1 = Date.now(); Date.now() - t1 < 10000 && await Hm(`typeof adsCodeState === 'function' && adsCodeState().st === 'loading'`).catch(() => false);) { w++; await sleep(50); }
    const m2 = await ev(`(() => { location.hash = '#trends'; return [window.__doc || 0, location.hash]; })()`).catch(e => 'ERR ' + String(e).slice(0, 60));
    const c = ms();
    let on = false;
    for (let k = 0; k < 60 && !on; k++) { on = await ev(`(() => { const p = document.getElementById('paneTrends'); return !!p && !p.classList.contains('hide'); })()`).catch(() => false); if (!on) await sleep(100); }
    await sleep(700);                    // (a page that took it, then lost it to the reload)
    const still = await ev(`(() => { const p = document.getElementById('paneTrends'); return !!p && !p.classList.contains('hide'); })()`).catch(() => false);
    const end = await Hm(`[location.hash, TAB_NOW, TAB_HASH, adsCodeState().st, adsCodeState().shown, window.__doc || 0].join(' ')`).catch(e => 'ERR ' + String(e).slice(0, 60));
    if (m1) old1++;
    if (Array.isArray(m2) && m2[0]) old2++;
    if (!on || !still) bad++;
    if (!on || !still || i <= 3) console.log(`#${i} on ${on} still ${still} | reload answered ${a} ms, signedIn ${b} ms in doc ${m1 || 'new'}, state ${st}, waited ${w}, hash set ${c} ms in ${JSON.stringify(m2)} | end ${end}`);
    await size(1440, 900);
    await H.open(FROM, 4000).catch(e => console.log('   back: ' + e.message));
  }
  console.log(`RESULT slow ${SLOW} from ${FROM}: ${bad} of ${n} lost; signedIn answered by the old page ${old1}, address set on the old page ${old2}`);
  H.stop(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
