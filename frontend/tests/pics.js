// TEMPORARY, never merged: pictures of the Out of budget card and of Budgets, printed to the log. node pics.js <frontend folder> <tag>
'use strict';
const fs = require('fs'), path = require('path');
const F = path.resolve(process.argv[2]), TAG = process.argv[3], OUT = path.join(require('os').tmpdir(), 'pics-' + TAG);
fs.mkdirSync(OUT, { recursive: true });
process.env.ADS_SHOTS = OUT;
const H0 = require(path.join(F, 'tests', 'sellora-ads-harness.js'));
const src = fs.readFileSync(path.join(__dirname, 'sellora-budgets-chrome-test.js'), 'utf8');
const a = src.indexOf('/* ---------------- 60 made-up campaigns'), b = src.indexOf('/* ---------------- what the boxes should say');
const { answer, CUT } = new Function('add', 'CACHE', 'TODAY', 'YEST', src.slice(a, b) + ';return { answer, CUT };')(H0.add, H0.CACHE, H0.TODAY, H0.YEST);
(async () => {
  const H = await H0.start(), { ev, until, shot, size, fresh, signedIn, MODE } = H, files = [];
  const go = async hash => { await H.send('Page.navigate', { url: 'about:blank' }); await H.send('Page.navigate', { url: H.BASE + '/#' + hash }); await signedIn(); };
  const take = async (name, full) => { files.push([name, await shot(TAG + '-' + name, full)]); };
  for (const [kind, x] of [['cut', answer(true, CUT)], ['none', answer(false)]]) {
    MODE.answer = x;
    await fresh();
    for (const [w, h, m] of [[1440, 900], [390, 844, true]]) {
      await size(w, h, m);
      await go('trends');
      await until(`!!document.querySelector('#tOob .bud-of')`, 45000, 'the card');
      await H0.sleep(2500);
      await ev(`document.getElementById('tOob').scrollIntoView({ block: 'center' })`);
      await H0.sleep(400);
      await take(kind + '-overview-' + w);
      if (kind === 'none' && w === 390) continue;
      await go('budgets');
      await until(`document.querySelectorAll('#budTable tr.bud-row').length > 3`, 30000, 'Budgets');
      await H0.sleep(1200);
      await take(kind + '-budgets-' + w);
      if (kind === 'none') continue;
      if (TAG === 'after') {
        await ev(`document.querySelector('#budShow [data-budshow="cut"]').click()`);
        await H0.sleep(600);
        await take(kind + '-budgets-cut-' + w, w === 390);
      }
    }
  }
  for (const [name, f] of files) {
    const t = fs.readFileSync(f).toString('base64');
    for (let i = 0; i * 4000 < t.length; i++) fs.writeFileSync(path.join(OUT, 'log.txt'), `@@PIC ${TAG}-${name} ${i} ${t.slice(i * 4000, i * 4000 + 4000)}\n`, { flag: 'a' });
  }
  H.stop();
  setTimeout(() => process.exit(0), 400);
})().catch(e => { console.log('PICS STOPPED ' + TAG + ' ' + (e && e.stack || e)); process.exit(1); });
