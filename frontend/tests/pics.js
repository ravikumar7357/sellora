/* TEMPORARY, side branch only: pictures and words of every Advertising page, printed in the log. */
'use strict';
const { start, sleep, ADS_PAGES, CACHE, TODAY, add, sunday } = require('./sellora-ads-harness.js');
const PAGES = ADS_PAGES.slice(0, 4).concat([['camp', 'paneCamp', 'Campaigns']], ADS_PAGES.slice(4));
const LAST_WK = add(sunday(TODAY), -7);
const STOCK = { 'stock/SP': { m: { 'RUN-01': 0, 'NAP-01': 50, 'MAT-01': 0 }, n: 3 }, 'stock/CPC': { m: { 'CPC-NAVY-18': 0, 'CPC-OLIVE-18': 20 }, n: 2 },
  'audit/weekly': { weeks: [LAST_WK], chunks: 1 },
  'weeklyrows/0': { r: { B0RUNNER01: { brand: 'SP', weeks: { [LAST_WK]: { spend: 41.25, rev: 900 } } }, B0MAT00001: { brand: 'SP', weeks: { [LAST_WK]: { spend: 3, rev: 60 } } }, B0CPCNAVY1: { brand: 'CPC', weeks: { [LAST_WK]: { spend: 18.4, rev: 300 } } } } } };
const [k, n] = process.argv[2].split('/').map(Number);
const WANT = (process.env.PIC_TABS || '').split(',').filter(Boolean);
const mine = PAGES.filter((p, i) => (WANT.length ? WANT.includes(p[0]) : true) && i % n === k - 1);
(async () => {
  const H = await start();
  H.MODE.store = Object.assign({}, STOCK);
  const pic = async (name, full, q) => {
    const so = { format: 'jpeg', quality: q || 62 };
    if (full) { const m = await H.send('Page.getLayoutMetrics'); const c = m.result.cssContentSize; Object.assign(so, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: Math.min(c.height, 5200), scale: 0.75 } }); }
    const p = await H.send('Page.captureScreenshot', so);
    const s = p.result.data;
    for (let i = 0, j = 0; i < s.length; i += 6000, j++) console.log(`@@PIC ${name} ${j} ${s.slice(i, i + 6000)}`);
    console.log(`@@END ${name}`);
  };
  const DUMP = pane => `(() => { const P = document.getElementById('${pane}'), out = [];
    const vis = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
    const w = document.createTreeWalker(P, NodeFilter.SHOW_ELEMENT);
    for (let e = w.nextNode(); e; e = w.nextNode()) {
      if (!vis(e) || e.closest('tbody, svg, select, .sx-drawer, .sx-pop')) continue;
      const own = [...e.childNodes].filter(c => c.nodeType === 3).map(c => c.textContent).join(' ').replace(/\\s+/g, ' ').trim();
      if (!own) continue;
      const r = e.getBoundingClientRect(); let a = e, path = [];
      for (let i = 0; a && a !== P && i < 4; i++, a = a.parentElement) path.unshift(a.tagName.toLowerCase() + (a.id ? '#' + a.id : '') + (typeof a.className === 'string' && a.className.trim() ? '.' + a.className.trim().split(/\\s+/).join('.') : ''));
      out.push(Math.round(r.top + scrollY) + ' ' + path.join('>') + ' :: ' + e.textContent.replace(/\\s+/g, ' ').trim().slice(0, 260));
    }
    return out.slice(0, 220); })()`;
  for (const [tab, pane, title] of mine) {
    try {
      await H.size(1440, 900);
      await H.open(tab, 9000); await sleep(1500); await H.ev('window.scrollTo(0,0)');
      if (tab === 'invguard') await sleep(1500);
      if (tab === 'trends') { for (let y = 0; y < 5000; y += 600) { await H.ev(`window.scrollTo(0, ${y})`); await sleep(120); } await H.ev('window.scrollTo(0,0)'); await sleep(400); }
      (await H.ev(DUMP(pane))).forEach(l => console.log('@@TXT ' + tab + ' ' + l));
      const bar = `(() => { const P = document.getElementById('${pane}'), b = P.querySelector('.sx-bar') || P.querySelector('.px-toolbar'); if (!b) return null; const L = b.querySelector('.sx-bar-l') || b, items = [...b.querySelectorAll('.sx-bar-l > *, .sx-bar-r > *, .px-tb > *')].filter(e => e.getClientRects().length && e.getBoundingClientRect().width > 2); return { w: document.documentElement.clientWidth, bw: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height), dates: (d => d ? Math.round(d.getBoundingClientRect().height) : 0)([...b.querySelectorAll('.sx-dates')].find(e => e.getClientRects().length)), rows: new Set(items.map(e => { const r = e.getBoundingClientRect(); return Math.round((r.top + r.height / 2) / 14); })).size, items: items.map(e => (e.id || String(e.className).slice(0, 24)) + ':' + Math.round(e.getBoundingClientRect().width)).join(' ') }; })()`;
      await pic(`${tab}-1440`, false);
      await pic(`${tab}-full`, true, 55);
      for (const w of [1440, 1366, 1280, 1170, 1100, 1024, 900, 768, 390]) { await H.size(w, 900, w < 500); await sleep(350); console.log('@@BAR ' + tab + ' ' + JSON.stringify(await H.ev(bar))); if (w === 1170 || w === 390) await pic(`${tab}-${w}`, false, 55); }
      await H.size(1440, 900); await sleep(300);
      await H.ev(`(() => { const b = document.querySelector('.sx-help-btn'); if (b) b.click(); })()`); await sleep(500);
      await pic(`${tab}-help`, false, 55);
      console.log('@@HELP ' + tab + ' ' + await H.ev(`(() => { const d = document.querySelector('#${pane} .sx-dr-help'); return d ? d.innerText.replace(/\\n+/g, ' ⏎ ').slice(0, 5000) : ''; })()`));
      await H.key('Escape'); await sleep(200);
      if (await H.ev(`(() => { const b = [...document.querySelectorAll('#${pane} .sx-more-btn')].find(e => e.getClientRects().length); if (b) b.click(); return !!b; })()`)) { await sleep(300); await pic(`${tab}-menu`, false, 55); await H.key('Escape'); }
      // the extra states: a window whose sales still come in; Product Performance's Filters; the demo data (full lists)
      if (['st', 'ngram', 'plc'].includes(tab)) {
        await H.ev(`(() => { const b = document.querySelector('#${pane} .sx-dates [data-win="7"]'); if (b) b.click(); })()`); await sleep(1200);
        await pic(`${tab}-7d`, false, 55);
        await H.ev(`(() => { const b = document.querySelector('.sx-help-btn'); if (b) b.click(); })()`); await sleep(500);
        await pic(`${tab}-7dhelp`, false, 55); await H.key('Escape');
        await H.ev(`(() => { const b = document.querySelector('#${pane} .sx-dates [data-win="30"]'); if (b) b.click(); })()`); await sleep(800);
      }
      if (tab === 'ppcn') { await H.ev(`(() => { const b = document.querySelector('#panePpcn .sx-pxf'); if (b) b.click(); })()`); await sleep(500); await pic('ppcn-filters', false, 55); await H.key('Escape'); }
      if (tab === 'invguard' || tab === 'daypart') {
        await H.ev(`document.getElementById('${tab === 'invguard' ? 'igDemoBtn' : 'dpDemoBtn'}').click()`); await sleep(2500); await H.ev('window.scrollTo(0,0)');
        await pic(`${tab}-demo`, true, 50);
        (await H.ev(DUMP(pane))).forEach(l => console.log('@@TXT ' + tab + 'demo ' + l));
        if (tab === 'daypart') {
          await H.ev(`(() => { const s = document.getElementById('dpBrand'); s.value = 'SP'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(1200);
          await pic('daypart-demosp', true, 50);
          await H.ev(`(() => { const b = [...document.querySelectorAll('#dpModeSeg button')].pop(); if (b) b.click(); })()`); await sleep(1200);
          await pic('daypart-demodo', true, 50);
        }
      }
      if (['trends', 'plc', 'invguard', 'ngram'].includes(tab)) { await H.theme('dark'); await pic(`${tab}-dark`, false, 55); await H.theme('light'); }
    } catch (e) { console.log('@@ERR ' + tab + ' ' + (e && e.stack || e)); }
  }
  if (H.errs.length) H.errs.slice(0, 10).forEach(e => console.log('@@JSERR ' + e.slice(0, 300)));
  H.stop();
  process.exit(0);
})().catch(e => { console.log('@@ERR ' + (e && e.stack || e)); process.exit(1); });
