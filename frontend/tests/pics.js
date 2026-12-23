/* TEMPORARY, side branch only: pictures of the Overview with made-up figures, printed in the log. */
'use strict';
const { start, sleep } = require('./sellora-ads-harness.js');
const WHO = process.argv[2];
(async () => {
  const H = await start();
  const pic = async (name, o) => {
    const so = { format: 'jpeg', quality: (o && o.q) || 72 };
    if (o && o.full) { const m = await H.send('Page.getLayoutMetrics'), c = m.result.cssContentSize; Object.assign(so, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: Math.min(c.height, 5200), scale: 1 } }); }
    const s = (await H.send('Page.captureScreenshot', so)).result.data;
    for (let i = 0, j = 0; i < s.length; i += 6000, j++) console.log(`@@PIC ${WHO}-${name} ${j} ${s.slice(i, i + 6000)}`);
    console.log(`@@END ${WHO}-${name}`);
  };
  const top = async () => { await H.ev('window.scrollTo(0, 0)'); await sleep(400); };
  const walk = async () => { for (let y = 0; y < 4000; y += 500) { await H.ev(`window.scrollTo(0, ${y})`); await sleep(120); } await top(); };
  await H.size(1440, 900);
  await H.open('trends', 9000); await sleep(1500);
  // the made-up account five times as big: figures as long as real ones
  await H.Hm(`(() => { Object.values(TREND.d).forEach(m => Object.values(m).forEach(v => { for (let i = 0; i < v.length; i++) v[i] *= 5; })); T_COPY = true; tRangePick('30'); })()`);
  if (WHO === 'before') await H.ev(`document.getElementById('tPerf').open = true`);
  await sleep(1200); await walk();
  await pic('30days', { full: true });
  await H.Hm(`tRangePick('y')`); await sleep(1000); await walk();
  await pic('yesterday', { full: true });
  if (WHO === 'after') {
    await H.Hm(`(() => { T_COPY = false; tRangePick('y'); })()`); await sleep(600);
    await H.click('#tBoxes .adx-moreb'); await sleep(400); await H.ev(`document.getElementById('tBoxes').scrollIntoView({ block: 'center' })`); await sleep(400);
    await pic('more-open');
    await H.click('#tBoxes .adx-moreb'); await sleep(300);
    await H.Hm(`(() => { T_COPY = true; tRangePick('7'); })()`); await sleep(900);
    await H.click('#tBoxes [data-k="organicPct"] .adx-v'); await sleep(900);
    await pic('box-pressed');
    await sleep(2500);
    await H.theme('dark'); await sleep(500); await H.ev(`document.getElementById('tSide').scrollIntoView({ block: 'center' })`); await sleep(400);
    await pic('dark'); await top(); await pic('dark-top');
    await H.theme('light');
    for (const w of [1280, 1100, 768]) { await H.size(w, 900); await sleep(500); await top(); await pic('w' + w, { full: true, q: 55 }); }
  }
  await H.Hm(`tRangePick('30')`);
  await H.size(390, 844, true); await sleep(700); await walk();
  await pic('phone', { full: true });
  if (WHO === 'after') { await H.ev(`document.getElementById('tSide').scrollIntoView({ block: 'center' })`); await sleep(500); await pic('phone-table', { q: 85 }); }
  if (H.errs.length) H.errs.slice(0, 10).forEach(e => console.log('@@JSERR ' + e.slice(0, 300)));
  H.stop();
  await new Promise(done => process.stdout.write('@@DONE\n', done));
  await sleep(1500);
  process.exit(0);
})().catch(e => { console.log('@@ERR ' + (e && e.stack || e)); process.exit(1); });
