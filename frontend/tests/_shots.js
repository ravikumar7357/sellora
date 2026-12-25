/* PICTURES, NEVER MERGED: Today and its windows, the same made-up account in the page of the tree this file stands in. */
'use strict';
const { start, sleep, CACHE } = require('./sellora-ads-harness.js');
const TAG = process.env.TAG || 'x', J = JSON.stringify, r2 = v => Math.round(v * 100) / 100;
{
  const G = CACHE.adGroup.d.SP, E = CACHE.adEntities.d.SP, S = CACHE.stSettled.d.SP, lists = [CACHE.targeting.d.SP.rows, CACHE.tgtSettled.d.SP.rows].filter((x, i, l) => l.indexOf(x) === i);
  const camp = (cid, ag, name, prods, o, s, sp, c) => {
    prods.forEach(([sku, a], i) => G.rows.push({ ag, cid, a, sku, s: i ? 0 : s, sp: i ? r2(sp / 50) : sp, c: i ? 5 : c, o: i ? 0 : o, i: c * 20, st: 'E' }));
    G.groups[ag] = { a: prods.map(p => p[1]) };
    [G.names, S.names, CACHE.targeting.d.SP.names, CACHE.tgtSettled.d.SP.names].forEach(n => { n[cid] = name; n[ag] = name; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
    E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
  };
  let k = 90;
  const kw = (ag, cid, text, mt, c, sp, o, s, bid) => { lists.forEach(l => l.push({ t: text, mt, ag, cid, c, sp, o, s })); E.kw.push(['q' + ++k, ag, cid, text, mt, bid || 0.8, 'ENABLED', 0]); };
  const term = (t, cid, ag, kwt, mt, c, sp, o, s) => S.rows.push({ t, cid, ag, c, sp, o, s, i: c * 20, kw: kwt, mt });
  const RUN = ['RUN-01', 'B0RUNNER01'], NAP = ['NAP-01', 'B0NAPKIN01'], MAT = ['MAT-01', 'B0MAT00001'];
  // campaigns above the range: two with a dear keyword, the others with none that is too expensive
  [['s1', 1, 900, 800], ['s2', 1, 700, 610], ['s3', 0, 1500, 560], ['s4', 0, 1400, 500], ['s5', 0, 900, 330], ['s6', 0, 800, 290], ['s7', 0, 600, 220]].forEach(([id, dear, s, sp], i) => {
    camp('c' + id, 'a' + id, `Sample · Runner · ${['Exact', 'Phrase', 'Blue', 'Green', 'Long', 'Round', 'Gift'][i]}`, [RUN], Math.round(s / 24), s, sp, Math.round(sp / 1.1));
    if (dear) kw('a' + id, 'c' + id, 'sample runner ' + id, 'EXACT', Math.round(sp / 1.1), sp, Math.round(s / 24), s, 1.2); else kw('a' + id, 'c' + id, 'sample runner ' + id, 'BROAD', Math.round(sp / 1.1), r2(sp), Math.round(s / 24), s, 1.1);
  });
  // a winner whose ad group sells two kinds of product: its searches name one or the other
  camp('cm', 'am', 'Sample · All products · Auto', [RUN, NAP, MAT], 160, 5200, 520, 900);
  camp('cr', 'ar', 'Sample · Table runners · Exact', [RUN], 90, 3000, 300, 500);
  kw('ar', 'cr', 'sample table runner', 'EXACT', 500, 300, 90, 3000, 0.9);
  kw('am', 'cm', 'sample everything', 'BROAD', 900, 520, 160, 5200, 0.9);
  [['sample table runner blue', 40, 22, 14, 420], ['sample table runner long', 38, 21, 12, 380], ['sample round placemats', 36, 19, 11, 330], ['sample cloth napkins', 34, 18, 10, 300]].forEach(([t, c, sp, o, s]) => term(t, 'cm', 'am', 'sample everything', 'BROAD', c, sp, o, s));
  CACHE.srchTerm = { at: CACHE.stSettled.at, d: { SP: JSON.parse(J(S)), CPC: JSON.parse(J(CACHE.stSettled.d.CPC)) } };
}
const at = new Date().toISOString();
const STORE = { 'stock/SP': { m: { 'RUN-01': 9000, 'NAP-01': 0, 'MAT-01': 400 }, rsv: { 'RUN-01': [0, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 5000, 'CPC-OLIVE-18': 600 }, rsv: {}, at },
  'adsSettings/SP': { fallbackTgt: 25, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 25, fallbackBe: 45 } };
let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, click, key, send, size, theme, MODE } = H;
  MODE.store = STORE;
  await H.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__STOCK_TIME = true;' });
  const pic = async (name, full) => {
    let clip; if (full) { const m = await ev('({ w: document.documentElement.clientWidth, h: Math.min(2600, document.documentElement.scrollHeight) })'); clip = { x: 0, y: 0, width: m.w, height: m.h, scale: 1 }; }
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72, captureBeyondViewport: !!full, ...(clip ? { clip } : {}) }), b = r.result.data;
    for (let i = 0; i * 3000 < b.length; i++) console.log(`@@PIC ${TAG}-${name} ${i} ${b.slice(i * 3000, i * 3000 + 3000)}`);
  };
  const ready = async () => { await until(`!!document.querySelector('#tdyMain [data-tdyn]') && !document.querySelector('#tdyMain [data-tdyoff][disabled]') && !/Counting what is ready/.test(document.getElementById('tdyMain').textContent)`, 40000, 'Today'); await sleep(800); };
  const all = async () => { if (await ev(`!!document.querySelector('#tdyMain [data-tdyall="1"]')`)) { await click('#tdyMain [data-tdyall="1"]'); await sleep(200); } await ev('window.scrollTo(0, 0)'); await sleep(200); };
  await size(1440, 900);
  await open('today', 9000); await ready(); await all();
  console.log('SAYS', TAG, await ev(`document.getElementById('tdyMain').innerText.replace(/\\s+/g, ' ')`));
  await pic('today-computer', true);
  for (const id of ['scale', 'lower']) {
    if (!await ev(`!!document.querySelector('#tdyMain [data-tdyadd="${id}"]')`)) { console.log('no', id); continue; }
    await click(`#tdyMain [data-tdyadd="${id}"]`); await until(`!!document.querySelector('#tdyDlg [data-tdyok]') && !document.querySelector('#tdyDlg .tdy-wait')`, 15000, 'window'); await sleep(400);
    console.log('WINDOW', TAG, id, await ev(`document.getElementById('tdyDlg').innerText.replace(/\\s+/g, ' ').slice(0, 1500)`));
    await pic('window-' + id); await key('Escape'); await sleep(200);
  }
  await theme('dark'); await sleep(400); await pic('today-computer-dark', true); await theme('light');
  await size(390, 844, true); await sleep(600); await all(); await pic('today-phone', true);
  await click('#tdyMain [data-tdyadd="scale"]'); await sleep(1500); await pic('window-scale-phone'); await key('Escape');
  await size(1440, 900); await open('trends', 9000); await until(`!!document.querySelector('#tFirst .ovf-a[href]')`, 40000, 'glance'); await sleep(1200);
  console.log('GLANCE', TAG, await ev(`document.getElementById('tFirst').innerText.replace(/\\s+/g, ' ')`));
  await ev(`document.getElementById('tFirst').scrollIntoView({ block: 'center' })`); await sleep(400); await pic('overview-glance');
})().catch(e => { console.log('STOPPED', e && e.stack || e); process.exitCode = 1; }).finally(() => { if (H) H.stop(); setTimeout(() => process.exit(), 300); });
