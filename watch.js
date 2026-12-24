/* NEVER MERGED: runs one of Sellora's browser tests several times and, when a wait runs out, says what the page was doing.
 *   TREE=<checkout> node watch.js <suite> <times> */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const T = path.join(process.env.TREE, 'frontend', 'tests'), H = path.join(T, 'sellora-ads-harness.js');
let t = fs.readFileSync(H, 'utf8');
const a = "throw new Error('timed out waiting for ' + (what || code)); };";
if (t.split(a).length !== 2) throw new Error('the harness changed');
t = t.replace(a, `const say = async (n, c) => { try { console.log('@@SEE ' + n + ' ' + JSON.stringify(await Promise.race([ev(c), new Promise(r => setTimeout(() => r('NO ANSWER in 5 s'), 5000))])).slice(0, 1500)); } catch (e) { console.log('@@SEE ' + n + ' ERR ' + String(e && e.message).slice(0, 300)); } };
    console.log('@@SEE waited ' + (what || code).slice(0, 200)); await say('address', 'location.href'); await say('shown', "[...document.querySelectorAll('[id^=pane]')].filter(p => !p.classList.contains('hide')).map(p => p.id)");
    await say('state', "window.__H ? window.__H(\\"JSON.stringify({ tab: TAB_NOW, how: TAB_HASH, code: typeof adsCodeState === 'function' ? { st: adsCodeState().st, why: adsCodeState().why, want: adsCodeState().want } : null })\\") : 'no hook'");
    await say('files', "performance.getEntriesByType('resource').slice(-12).map(r => [r.name.replace(location.origin, '').slice(0, 60), Math.round(r.startTime), Math.round(r.duration)])"); await say('text', "(document.querySelector('.main') || document.body).innerText.replace(/\\\\s+/g, ' ').slice(0, 700)");
    console.log('@@SEE page errors ' + JSON.stringify(errs.slice(-5)).slice(0, 900)); throw new Error('timed out waiting for ' + (what || code)); };`);
fs.writeFileSync(H, t);
const [, , suite, times] = process.argv; let bad = 0;
for (let i = 1; i <= +times; i++) {
  const t0 = Date.now(), r = cp.spawnSync(process.execPath, [path.join(T, suite)], { encoding: 'utf8', maxBuffer: 1 << 28 }), out = r.stdout + r.stderr;
  console.log(`@@RUN ${suite} ${i} exit ${r.status} ${Math.round((Date.now() - t0) / 1000)} s`);
  if (r.status) { bad++; const L = out.split('\n'); console.log(L.filter((l, n) => /FAIL|@@SEE|rror/.test(l) || (L[n + 1] || '').includes('@@SEE waited') || (L[n + 1] || '').includes('FAIL')).join('\n').slice(0, 9000)); console.log(L.slice(-30).join('\n').slice(0, 3000)); }
}
console.log(`@@ALL ${suite} ${bad} of ${times} failed`);
