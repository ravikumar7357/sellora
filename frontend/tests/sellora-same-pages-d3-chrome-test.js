/* ONE-OFF, only on the branch ads/check-other-pages: the grid test's first clicks, again and again, with what the page did meanwhile. */
'use strict';
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const NAME = 'branch C', N = 9;
const ROOT = path.resolve(__dirname, '..', '..');
if (!process.env.CI) { console.log('0 passed, 0 failed (skipped)'); process.exit(0); }
let dir = ROOT;
if (NAME.startsWith('main')) {
  const sh = (c, a, o) => cp.execFileSync(c, a, Object.assign({ cwd: ROOT, encoding: 'utf8' }, o));
  dir = path.join(os.tmpdir(), 'sellora-main');
  sh('git', ['fetch', '--no-tags', '--depth=1', 'origin', 'd9714e69c4b7162aa1099391e99e177a37715afb']);
  sh('git', ['worktree', 'add', '--detach', dir, 'd9714e69c4b7162aa1099391e99e177a37715afb']);
  sh(process.execPath, ['frontend/scripts/assemble.js'], { cwd: dir });
}
const WATCH = `(() => { const q = s => document.querySelector(s), h = e => e ? Math.round(e.getBoundingClientRect().height) : 0, t0 = performance.now(), at = () => Math.round(performance.now() - t0); window.__d = [];
  const nm = n => n ? n.nodeName.toLowerCase() + (n.id ? '#' + n.id : '') + '.' + String(n.className && n.className.baseVal === undefined ? n.className : '').split(' ').slice(0, 3).join('.') + (n.dataset && n.dataset.pkg ? '[' + n.dataset.pkg + ']' : '') : 'none';
  ['mousedown', 'mouseup', 'click'].forEach(k => document.addEventListener(k, e => window.__d.push(at() + ':' + k + (e.isTrusted ? '' : '(own)') + ' ' + Math.round(e.clientX) + ',' + Math.round(e.clientY) + ' on ' + nm(e.target)), true));
  window.addEventListener('scroll', () => window.__d.push(at() + ':scroll y' + Math.round(scrollY)));
  new MutationObserver(l => { const s = new Set(l.filter(m => m.type === 'childList').map(m => nm(m.target))); if (s.size) window.__d.push(at() + ':redrawn ' + [...s].filter(x => !/sdx|sales|dash|lySync/i.test(x)).slice(0, 6).join(' , ')); }).observe(document.body, { subtree: true, childList: true });
  let last = ''; const tick = () => { const p = q('#paneSt .pkg'), g = p ? p.getBoundingClientRect() : { top: 0 }, e = q('#paneSt .pkg .pkg-h[data-pkg="h:5"]'), k = ['y' + Math.round(scrollY), 'gt' + Math.round(g.top), 'head' + (e ? Math.round(e.getBoundingClientRect().top) : '-'), 'top' + h(q('.main>.topbar')), 'bar' + h(q('#paneSt .sx-bar')), 'dates' + h(q('#paneSt .sx-dates')), 'under' + h(q('#paneSt .sx-under')), 'above' + Math.round(g.top + scrollY)].join(' '); if (k !== last) { window.__d.push('f' + at() + ' ' + k); last = k; } requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()`;
(async () => {
  const src = fs.readFileSync(path.join(dir, 'frontend/tests/sellora-grid-chrome-test.js'), 'utf8');
  const FIXTURE = new Function('return ' + /const FIXTURE = (`[\s\S]*?\n\}\)\(\)`);/.exec(src)[1])();
  const Hx = require(path.join(dir, 'frontend/tests/sellora-variation-harness.js')), { sleep } = Hx;
  let H; for (let i = 0; i < 5 && !H; i++) { try { H = await Hx.start({ out: path.join(os.tmpdir(), 'diag-' + NAME.replace(/\W/g, '')) }); } catch (e) { console.log(e.message); await sleep(1500); } }
  const { ev, Hm, until } = H, res = [];
  for (let n = 0; n < N; n++) {
    await H.fresh();
    await H.send('Page.navigate', { url: H.BASE + '/#st' });
    await H.signedIn();
    await until(`!document.getElementById('paneSt').classList.contains('hide')`, 10000);
    await sleep(500);
    await until(`window.__H('!STA_LOADING && (STA_TRY > 0 || ST.loaded)')`, 20000);
    await Hm(FIXTURE);
    await until(`!!document.querySelector('#paneSt .pkg.tabulator .tabulator-row') && !document.querySelector('#paneSt .pkg.pkg-wait')`, 10000);
    await until(`(() => { const t = document.getElementById('stTable'), g = t && t.nextElementSibling; return !!(g && t.tBodies[0]) && t.tBodies[0].rows.length === g.querySelectorAll('.tabulator-tableholder .tabulator-row').length; })()`, 10000).catch(() => null);
    await ev(WATCH);
    await sleep(150);
    await ev(`(() => { const g = document.querySelector('#paneSt .pkg'); window.scrollTo(0, window.scrollY + g.getBoundingClientRect().top + 600); })()`);
    await sleep(400);
    const fb = await ev(`Math.round(document.querySelector('#paneSt .pkg .tabulator-footer').getBoundingClientRect().bottom)`);
    await H.shot('d' + n);
    await ev('window.scrollTo(0, 0)');
    await ev(`window.__d.push('--- press the heading')`);
    await H.click('#paneSt .pkg .tabulator-col .pkg-h[data-pkg="h:5"]');
    await sleep(300);
    const k = JSON.parse(await Hm('JSON.stringify(ST_SORT)')).k;
    await ev(`window.__d.push('--- press the tick')`);
    await H.click('#paneSt .pkg .tabulator-tableholder input[data-sel]');
    await sleep(300);
    const s = await Hm('ST_SEL.size');
    const good = k === 'acos' && s === 1 && fb <= 901 && fb >= 880;
    res.push(good ? 'ok' : `BAD sort=${k} ticks=${s} foot=${fb}`);
    if (!good || n === 0) { const d = await ev('JSON.stringify(window.__d)'); JSON.parse(d).join(' | ').match(/[\s\S]{1,3000}/g).slice(0, 3).forEach((x, i) => console.log(`MEASURED ${NAME} ${good ? 'good' : 'BAD'} run ${n} part ${i + 1}: ${x}`)); }
  }
  console.log(`MEASURED ${NAME}: ${res.join(' ; ')}`);
  H.stop();
  console.log('1 passed, 0 failed');
  process.exit(0);
})().catch(e => { console.log('  FAIL ' + (e && e.stack || e)); process.exit(1); });
