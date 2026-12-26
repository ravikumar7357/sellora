// TEMPORARY, never merged: pictures of the Targets box and the pages that use a target TACoS, printed to the log. node tacos-pics.js <frontend folder> <tag> [typed: 1]
'use strict';
const fs = require('fs'), path = require('path');
const F = path.resolve(process.argv[2]), TAG = process.argv[3], TYPED = process.argv[4] === '1', OUT = path.join(require('os').tmpdir(), 'pics-' + TAG);
fs.mkdirSync(OUT, { recursive: true });
process.env.ADS_SHOTS = OUT;
const H0 = require(path.join(F, 'tests', 'sellora-ads-harness.js'));
const tac = v => (TYPED ? { fallbackTacos: v } : {});
const STORE = { 'adsSettings/SP': Object.assign({ fallbackTgt: 30, fallbackBe: 45, brandTerms: ['ridhi'], blocked: ['cheap', 'free'], competitors: [] }, tac(12)),
  'adsSettings/CPC': Object.assign({ fallbackTgt: 35, fallbackBe: null, brandTerms: ['cotton print club'], blocked: ['cheap'], competitors: [] }, tac(15)) };
(async () => {
  const H = await H0.start(), { ev, until, shot, size, fresh, signedIn, theme, MODE, open, click } = H, files = [];
  MODE.store = STORE;
  const go = async hash => { await H.send('Page.navigate', { url: 'about:blank' }); await H.send('Page.navigate', { url: H.BASE + '/#' + hash }); await signedIn(); await open(hash, 15000); };
  const take = async (name, full) => { files.push([name, await shot(TAG + '-' + name, full)]); };
  const step = async (name, fn) => { try { await fn(); } catch (e) { console.log('PICS PART STOPPED ' + TAG + ' ' + name + ' ' + String(e && e.message || e).slice(0, 300)); } };
  await fresh();
  for (const [kind, w, h, m, dark] of [['light', 1440, 900, false, false], ['dark', 1440, 900, false, true], ['phone', 390, 844, true, false]]) {
    await size(w, h, m);
    await step(kind + ' overview', async () => {
      await go('trends');
      if (dark) await theme('dark');
      await until(`!!document.querySelector('#tBoxes [data-k="tacos"] .adx-v>b[data-v]') && !!document.querySelector('#tTgt .atg-set')`, 45000, 'the boxes');
      await H0.sleep(3000);
      await take('overview-' + kind, m);
      await ev(`(() => { const e = document.getElementById('tCharts'); const d = e && e.closest('details'); if (d) d.open = true; e.scrollIntoView({ block: 'center' }); })()`);
      await H0.sleep(2500);
      await take('chart-' + kind);
      await click('#tTgt .atg-set');
      await H0.sleep(1500);
      await take('change-' + kind);
    });
    await step(kind + ' product performance', async () => {
      await go('ppcn');
      if (dark) await theme('dark');
      await until(`document.querySelectorAll('#panePpcn .px-box').length > 3`, 45000, 'the boxes');
      await H0.sleep(2500);
      await take('product-' + kind, m);
      await ev(`(() => { const t = document.querySelector('#panePpcn table'); if (t) t.scrollIntoView({ block: 'center' }); })()`);
      await H0.sleep(500);
      if (!m) await take('product-table-' + kind);
    });
  }
  for (const [name, f] of files) {
    const t = fs.readFileSync(f).toString('base64');
    for (let i = 0; i * 4000 < t.length; i++) fs.writeFileSync(path.join(OUT, 'log.txt'), `@@PIC ${TAG}-${name} ${i} ${t.slice(i * 4000, i * 4000 + 4000)}\n`, { flag: 'a' });
  }
  console.log('PICS ' + TAG + ' ' + files.length + ' errors ' + JSON.stringify(H.errs.slice(0, 3)));
  H.stop();
  setTimeout(() => process.exit(0), 400);
})().catch(e => { console.log('PICS STOPPED ' + TAG + ' ' + (e && e.stack || e)); process.exit(1); });
