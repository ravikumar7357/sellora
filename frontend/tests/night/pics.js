/* LOAD ON OPEN, PICTURES (never merged): runs the pull request's own browser test with a folder for its pictures, adds the
 * Overview after its code came (computer and phone), and prints every picture into the log as @@PIC lines. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const PR = process.env.PR_TREE, OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'later-pics-'));
// every line written at once (a line still waiting when the process ends would be lost)
const out = s => { const b = Buffer.from(s + '\n'); let o = 0; while (o < b.length) { try { o += fs.writeSync(1, b, o); } catch (e) { if (e.code !== 'EAGAIN') throw e; } } };
const put = (n, f) => { const b = fs.readFileSync(f).toString('base64'), k = 3000; for (let i = 0; i * k < b.length; i++) out(`@@PIC ${n} ${i} ${b.slice(i * k, i * k + k)}`); };
const r = cp.spawnSync(process.execPath, [path.join(PR, 'frontend', 'tests', 'sellora-later-chrome-test.js')], { cwd: path.join(PR, 'frontend'), env: Object.assign({}, process.env, { ADS_SHOTS: OUT, CI: 'true' }), encoding: 'utf8', maxBuffer: 1 << 28 });
console.log(r.stdout); console.log(r.stderr);
(async () => {
  const { start, sleep } = require(path.join(PR, 'frontend', 'tests', 'sellora-ads-harness.js'));
  const H = await start({ out: OUT }), { ev, size, open, send } = H;
  const jpg = async n => { const p = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); fs.writeFileSync(path.join(OUT, n + '.jpg'), Buffer.from(p.result.data, 'base64')); };
  for (const [tab, n] of [['trends', 'overview'], ['ngram', 'ngram']]) {
    await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#sales' }); await H.signedIn(); await sleep(1500);
    const before = await ev(`performance.getEntriesByType('resource').filter(r => r.name.includes('sellora-later-')).length`);
    await size(1440, 900); await open(tab, 9000); await sleep(1500); await ev('scrollTo(0,0)');
    console.log(`PIC-NOTE ${n}: later file fetched before ${before}, after ${await ev(`performance.getEntriesByType('resource').filter(r => r.name.includes('sellora-later-')).length`)}`);
    await jpg(`after-${n}-computer`);
    await size(390, 844, true); await sleep(1200); await ev('scrollTo(0,0)'); await jpg(`after-${n}-phone`);
    await size(1440, 900);
  }
  // what the browser fetched for a Sales page and for an Advertising page: names and sizes
  await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#sales' }); await H.signedIn(); await sleep(2500);
  console.log('FETCHED-SALES ' + await ev(`JSON.stringify(performance.getEntriesByType('resource').concat(performance.getEntriesByType('navigation')).map(r => [r.name.replace(location.origin, ''), r.transferSize, r.decodedBodySize]).filter(x => /later|^\\/$|#/.test(x[0]) || x[2] > 200000))`));
  await open('trends', 9000);
  console.log('FETCHED-ADS ' + await ev(`JSON.stringify(performance.getEntriesByType('resource').map(r => [r.name.replace(location.origin, ''), r.transferSize, r.decodedBodySize, Math.round(r.duration)]).filter(x => /later/.test(x[0])))`));
  H.stop();
  for (const f of fs.readdirSync(OUT).filter(x => /\.(png|jpg)$/.test(x)).sort()) put(f.replace(/\.(png|jpg)$/, ''), path.join(OUT, f));
  out('PICS-DONE');
  process.exit(r.status ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
