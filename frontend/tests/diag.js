/* TEMPORARY, side branch only: why the pinned header of the search terms table can stand 17 px off after a scroll. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');
const { start, sleep } = require('./sellora-variation-harness.js');
const src = fs.readFileSync(path.join(__dirname, 'sellora-grid-chrome-test.js'), 'utf8');
const FIXTURE = eval(src.slice(src.indexOf('const FIXTURE = `') + 16, src.indexOf('})()`;') + 5));
const [k] = process.argv[2].split('/').map(Number);
const WATCH = `(() => {
  const g = () => document.querySelector('#paneSt .pkg'), T0 = performance.now(), log = [];
  const name = e => e.id || String(e.className).split(' ').slice(0, 3).join('.') || e.tagName;
  const above = () => { const o = {}, G = g(), tb = document.querySelector('.main > .topbar'); o.topbar = Math.round(tb.getBoundingClientRect().height * 10) / 10;
    let n = G; while (n && n.id !== 'paneSt') { for (let p = n.previousElementSibling; p; p = p.previousElementSibling) if (p.getClientRects().length) o[name(p)] = Math.round(p.getBoundingClientRect().height * 10) / 10; n = n.parentElement; }
    const P = document.getElementById('paneSt'); [...P.querySelectorAll('.sx-under > *, .sta-box, .sta-box > *, #stSum > *, .sx-bar > *')].forEach((e, i) => { if (e.getClientRects().length) o['~' + i + name(e)] = Math.round(e.getBoundingClientRect().height * 10) / 10; });
    return o; };
  let last = null;
  const snap = why => { const G = g(); if (!G) return; const h = G.querySelector('.tabulator-header'), f = G.querySelector('.tabulator-footer'), bar = document.querySelector('#paneSt .sx-bar'), a = above();
    const d = {}; if (last) { for (const x of new Set([...Object.keys(a), ...Object.keys(last)])) if (a[x] !== last[x]) d[x] = [last[x], a[x]]; } last = a;
    log.push([Math.round(performance.now() - T0), why, Math.round(scrollY), Math.round(G.getBoundingClientRect().top), Math.round(h.getBoundingClientRect().top), Math.round(bar.getBoundingClientRect().bottom), h.style.transform + '/' + (f ? f.style.transform : ''), document.documentElement.classList.contains('sx-scrolled') ? 1 : 0, d]); };
  addEventListener('scroll', () => snap('scroll'), { passive: true });
  let stop = false; const raf = () => { if (stop) return; snap('raf'); requestAnimationFrame(raf); }; requestAnimationFrame(raf);
  new MutationObserver(r => { const s = [...new Set(r.map(x => x.type[0] + ':' + (x.attributeName || '') + ':' + name(x.target)))].slice(0, 6).join(' ; '); snap('mut ' + r.length + ' ' + s); }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  window.__diag = () => { snap('end'); stop = true; return log; };
})()`;
(async () => {
  const H = await start({ out: '/tmp/diag' }), { send, ev, Hm, until, signedIn, BASE } = H;
  const burn = k % 2 ? [] : [0, 1, 2].map(() => cp.spawn(process.execPath, ['-e', 'for(;;){}'], { stdio: 'ignore' }));
  for (let n = 0; n < 12; n++) {
    try {
      await send('Page.navigate', { url: 'about:blank' }); await sleep(150);
      await send('Page.navigate', { url: BASE + '/#st' }); await signedIn();
      await until(`!document.getElementById('paneSt').classList.contains('hide')`, 10000, 'open');
      await sleep(500);
      await until(`window.__H('!STA_LOADING && (STA_TRY > 0 || ST.loaded)')`, 20000, 'first read');
      await Hm(FIXTURE);
      await until(`!!document.querySelector('#paneSt .pkg.tabulator .tabulator-row') && !document.querySelector('#paneSt .pkg.pkg-wait')`, 10000, 'grid');
      await until(`(() => { const t = document.getElementById('stTable'), g = t && t.nextElementSibling; return !!(g && t.tBodies[0]) && t.tBodies[0].rows.length === g.querySelectorAll('.tabulator-tableholder .tabulator-row').length; })()`, 10000, 'rows');
      await sleep(n % 3 * 60);
      await ev(WATCH);
      await ev(`(() => { const g = document.querySelector('#paneSt .pkg'); window.scrollTo(0, window.scrollY + g.getBoundingClientRect().top + 600); })()`);
      await sleep(400);
      const pin = await ev(`(() => { const g = document.querySelector('#paneSt .pkg'); return { gt: Math.round(g.getBoundingClientRect().top), ht: Math.round(g.querySelector('.tabulator-header').getBoundingClientRect().top), line: Math.round(document.querySelector('#paneSt .sx-bar').getBoundingClientRect().bottom), fb: Math.round(g.querySelector('.tabulator-footer').getBoundingClientRect().bottom) }; })()`);
      const log = await ev('window.__diag()'), bad = Math.abs(pin.ht - pin.line) > 2 || pin.fb > 901;
      console.log(`@@RES ${k}.${n} ${bad ? 'BAD' : 'ok'} ${JSON.stringify(pin)} ${log.length}`);
      if (bad || n < 1) log.forEach(x => console.log(`@@T ${k}.${n} ${JSON.stringify(x).slice(0, 900)}`));
    } catch (e) { console.log(`@@ERR ${k}.${n} ${String(e && e.message).slice(0, 300)}`); }
  }
  burn.forEach(b => b.kill());
  process.exit(0);
})().catch(e => { console.log('@@ERR ' + (e && e.stack)); process.exit(1); });
