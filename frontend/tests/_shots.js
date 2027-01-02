/* PICTURES, NEVER MERGED: Inventory Age on made-up reports, and a fingerprint of every Advertising page (before and after). */
'use strict';
const crypto = require('crypto'), fs = require('fs');
const { start, sleep, ADS_PAGES } = require('./sellora-ads-harness.js');
const TAG = process.env.TAG || 'x', J = JSON.stringify;
const COLS = ['inv-age-0-to-90-days', 'inv-age-91-to-180-days', 'inv-age-181-to-330-days', 'inv-age-331-to-365-days', 'inv-age-366-to-455-days', 'inv-age-456-plus-days'];
const rowsOf = (b, n) => Array.from({ length: n * 2 }, (_, i) => { const p = Math.floor(i / 2); return { sku: `${b}-${p}-${i % 2 ? 'L' : 'S'}`, asin: `B0${b}${String(p).padStart(3, '0')}${i % 2}XX`, parent: `B0PAR${b}${String(p).padStart(3, '0')}`, product: `Sample ${b === 'SP' ? 'table runner, block print' : 'piping pillow cover'} ${p}`, available: 200 + i * 31, storage: 10 + p * 3.4, age: Object.fromEntries(COLS.map((c, k) => [c, [900, 260, 120, 15, p % 3 ? 0 : 20 + p, p % 6 ? 0 : 7][k]])) }; });
const PUT = `(() => { const at = new Date(Date.now() - 2 * 864e5); AGE.SP = { cols: ${J(COLS)}, rows: ${J(rowsOf('SP', 24))}, at }; AGE.CPC = { cols: ${J(COLS)}, rows: ${J(rowsOf('CPC', 6))}, at: new Date(Date.now() - 9 * 864e5) }; AGE_LOADED = true; renderAge(); return true; })()`;
(async () => {
  const H = await start(), { ev, Hm, open, click, send, size, theme } = H;
  const pic = async (name, full, w) => {
    let clip; if (full) { const m = await ev('({ w: document.documentElement.clientWidth, h: Math.min(2400, document.documentElement.scrollHeight) })'); clip = { x: 0, y: 0, width: m.w, height: m.h, scale: 1 }; }
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72, captureBeyondViewport: !!full, ...(clip ? { clip } : {}) }), b = r.result.data;
    for (let i = 0; i * 3000 < b.length; i++) console.log(`@@PIC ${TAG}-${name} ${i} ${b.slice(i * 3000, i * 3000 + 3000)}`);
  };
  if (process.env.WHAT !== 'ads') {
    await open('age', 6000); await sleep(1500); await Hm(PUT); await sleep(900);
    /* NAMES */ await Hm(`(() => { PNAME.SP = Object.assign({}, PNAME.SP, Object.fromEntries(AGE.SP.rows.slice(0, 30).map((r, i) => [r.parent, { v: ['Fern Runner', 'Ruffle Pillow Cover', 'Gingham Tablecloth'][(i >> 1) % 3] }]))); AGE_MORE.SP = { v: Object.fromEntries(AGE.SP.rows.map((r, i) => [r.sku, { c: i % 2 ? 'Blue' : 'Sage', z: i % 2 ? '90 in' : '72 in' }])) }; renderAge(); })()`); await sleep(300);
    await pic('1440', true);
    /* DETAILS */ await Hm(`AGE_MORE.SP.on = { unsellable: true, awd: true, months: true }; Object.values(AGE_MORE.SP.v).forEach((m, i) => { m.u = i % 4; m.w = [i * 3, i]; m.r = { '2027-02': 40 + i }; })`); await click('#ageTable tr.ag-prow [data-ago]'); await sleep(600); await pic('details'); await H.key('Escape'); await sleep(200);
    await click('#ageTable tr.ag-prow td.frz'); await ev(`window.scrollTo(0, 620)`); await sleep(700); await pic('scrolled');
    await ev(`window.scrollTo(0, 0)`); await sleep(300);
    if (await ev(`!!document.querySelector('#paneAge .sx-more-btn')`)) { await click('#paneAge .sx-more-btn'); await sleep(300); await pic('menu'); await click('#pageTitle'); await click('.sx-help-btn'); await sleep(400); await pic('help'); await H.key('Escape'); }
    if (await ev(`!!document.querySelector('.sx-dot-btn:not(.hide)')`)) { await click('.sx-dot-btn'); await sleep(300); await pic('dotpop'); await H.key('Escape'); }
    await ev('window.__FB.wait = 2500'); await Hm(`AGE_LOADED = false; showTab('age')`); await sleep(900); await pic('loading'); await sleep(6000); await Hm(PUT); await sleep(400);
    await theme('dark'); await pic('dark'); await theme('light');
    await size(1180, 800); await sleep(600); await pic('1180');
    await size(390, 844, true); await sleep(800); await pic('phone'); await ev(`window.scrollTo(0, 1180)`); await sleep(500); await pic('phone2');
  } else {
    for (const [tab] of ADS_PAGES.concat([['camp'], ['budgets']])) {
      await open(tab, 9000); await sleep(2500);
      await ev(`(() => { const s = document.createElement('style'); s.textContent = '*,*::before,*::after{animation:none !important;transition:none !important;caret-color:transparent !important}#envSlot,.sx-clk,#sideNav{visibility:hidden !important}'; document.head.appendChild(s); document.activeElement.blur(); scrollTo(0,0); })()`);
      await sleep(500);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      const css = await ev(`(() => { let n = 0, h = 0; document.querySelectorAll('.main *').forEach(e => { if (!e.getClientRects().length) return; n++; const s = getComputedStyle(e), b = e.getBoundingClientRect(); for (const c of [s.color, s.backgroundColor, s.fontSize, s.borderColor, s.padding, Math.round(b.width), Math.round(b.height)].join('|')) h = (h * 31 + c.charCodeAt(0)) | 0; }); return n + ' ' + h; })()`);
      console.log(`LINES ${TAG} ${tab} png ${crypto.createHash('sha1').update(r.result.data).digest('hex').slice(0, 12)} css ${css}`);
    }
  }
  H.stop(); process.exit(0);
})().catch(e => { console.error('STOPPED', e); process.exit(1); });
