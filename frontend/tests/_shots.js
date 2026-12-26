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
  // for the biggest keywords: a campaign that raises Top of Search and bids up and down, its last 7 days, and some of its searches
  E.cp.cs1[3] = 'AUTO_FOR_SALES'; E.cp.cs1[4] = 80; E.cp.cs2[4] = 25;
  term('sample runner blue long', 'cs1', 'as1', 'sample runner s1', 'EXACT', 420, 460, 24, 560); term('sample runner fringe', 'cs2', 'as2', 'sample runner s2', 'EXACT', 200, 210, 9, 240);
  const RR = CACHE.stRecent; CACHE.tgtRecent = { at: RR.at, d: { SP: { from: RR.d.SP.from, to: RR.d.SP.to, rows: [] }, CPC: { from: RR.d.CPC.from, to: RR.d.CPC.to, rows: [] } } };
  CACHE.tgtRecent.d.SP.rows.push({ t: 'sample runner s1', mt: 'EXACT', ag: 'as1', cid: 'cs1', c: 90, sp: 205, o: 6, s: 140 }, { t: 'sample runner s2', mt: 'EXACT', ag: 'as2', cid: 'cs2', c: 60, sp: 66, o: 4, s: 90 });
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
  const picOf = async (sel, name) => {
    const m = await ev(`(() => { const e = document.querySelector(${J(sel)}); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: Math.max(0, r.left + scrollX - 12), y: Math.max(0, r.top + scrollY - 12), width: r.width + 24, height: Math.min(2400, r.height + 24), scale: 1 }; })()`);
    if (!m) { console.log('nothing to picture:', sel); return; }
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 74, captureBeyondViewport: true, clip: m }), b = r.result.data;
    for (let i = 0; i * 3000 < b.length; i++) console.log(`@@PIC ${TAG}-${name} ${i} ${b.slice(i * 3000, i * 3000 + 3000)}`);
  };
  const all = async () => { if (await ev(`!!document.querySelector('#tdyMain [data-tdyall="1"]')`)) { await click('#tdyMain [data-tdyall="1"]'); await sleep(200); } await ev('window.scrollTo(0, 0)'); await sleep(200); };
  const has = s => ev(`!!document.querySelector(${J(s)})`);
  const win = async (id, kind, name) => {
    const s = `#tdyMain [data-tdy${kind}="${id}"]`;
    if (!await has(s)) { console.log('no', kind, id); return false; }
    await click(s); await until(`!!document.querySelector('#tdyDlg #tdyDlgOk, #tdyDlg .btns > *') && !document.querySelector('#tdyDlg .tdy-wait')`, 15000, 'window'); await sleep(400);
    console.log('WINDOW', TAG, name, await ev(`document.getElementById('tdyDlg').innerText.replace(/\\s+/g, ' ').slice(0, 1200)`));
    return true;
  };
  await size(1440, 900);
  await open('today', 9000); await ready(); await all();
  console.log('SAYS', TAG, await ev(`document.getElementById('tdyMain').innerText.replace(/\\s+/g, ' ')`));
  await pic('today-computer', true);
  await picOf('#tdyJobs', 'biggest');
  if (await has('#tdyJobs [data-tdj="add"]')) {
    console.log('BIGGEST', TAG, await ev(`document.getElementById('tdyJobs').innerText.replace(/\\s+/g, ' ')`));
    await click('#tdyJobs tbody tr:nth-child(2) [data-tdj="add"]'); await sleep(1500); await ready(); await picOf('#tdyJobs', 'biggest-added');
    await click('#tdyJobs tbody tr:first-child [data-tdj="done"]'); await sleep(700); await pic('biggest-done-window'); await key('Escape'); await sleep(300);
    await Hm(`staRlMove(ST_RL.items[0], ['review', 'approved'], { status: 'removed', removedAt: Date.now() }).then(() => { STM = null; tdyAfterChange(); return 1; })`); await sleep(900); await ready(); await all();
    await theme('dark'); await sleep(400); await picOf('#tdyJobs', 'biggest-dark'); await theme('light');
  }
  if (await win('lower', 'hand', 'done')) {
    await click('#tdyDlg [data-tdytick="0"]'); await sleep(200); await pic('done-window');
    await theme('dark'); await sleep(300); await pic('done-window-dark'); await theme('light');
    await click('#tdyDlg [data-tdymark]'); await sleep(1500); await pic('done-said'); await key('Escape'); await sleep(1500); await ready(); await all(); await pic('today-after-done', true);
    if (await win('oosSpend', 'hand', 'oos')) { await pic('done-window-ads'); await key('Escape'); }
    await Hm(`(async () => { ST_RL.view = 'all'; ST_RL.tab = 'done'; ST_RL.tabs.all = 'done'; await staRlOpen('all'); })()`); await sleep(600); await pic('review-list-done'); await Hm('staRlClose()');
    await open('ppch', 9000); await sleep(2500); await pic('ppc-history');
    await open('today', 9000); await ready();
  }
  // Postpone and Remove: what they ask
  const ask = async (act, name, dark) => {
    await all(); await click(`#tdyMain [data-tdyoff="${act}"][data-id="burn"]`); await sleep(500);
    if (!await ev(`!!document.querySelector('#mkAsk:not(.hide)')`)) { console.log('no window for', act); return; }
    console.log('ASKS', TAG, name, await ev(`document.getElementById('mkAsk').innerText.replace(/\\s+/g, ' ')`));
    await pic(name); if (dark) { await theme('dark'); await sleep(300); await pic(name + '-dark'); await theme('light'); }
    if (act === 'snooze') { await click('#mkAsk [data-mkpick]:nth-of-type(2)'); await click('#mkAsk [data-mkwhy]:nth-of-type(1)'); await sleep(200); await pic(name + '-picked'); await click('#mkAsk [data-mkok]'); await sleep(700); await click('#tdyMain [data-tdychip="away"]'); await sleep(400); await pic('today-postponed-list'); await click('#tdyMain [data-tdyundo]'); await sleep(500); if (await ev(`!!document.querySelector('#tdyMain [data-tdychip="away"].on')`)) await click('#tdyMain [data-tdychip="away"]'); }
    else await key('Escape');
    await sleep(300);
  };
  await ask('snooze', 'postpone', true); await ask('dismiss', 'remove', false);
  await theme('dark'); await sleep(400); await all(); await pic('today-computer-dark', true); await theme('light');
  for (const w of [1300, 1100]) { await size(w, 900); await sleep(400); await all(); await pic('today-' + w, true); await picOf('#tdyJobs', 'biggest-' + w); }
  await size(390, 844, true); await sleep(600); await all(); await pic('today-phone', true); await picOf('#tdyJobs', 'biggest-phone');
  if (await win('lower', 'hand', 'done on a phone')) { await pic('done-window-phone'); await key('Escape'); }
  await click('#tdyMain [data-tdyoff="snooze"][data-id="lower"]'); await sleep(500);
  if (await ev(`!!document.querySelector('#mkAsk:not(.hide)')`)) { await pic('postpone-phone'); await key('Escape'); }
})().catch(e => { console.log('STOPPED', e && e.stack || e); process.exitCode = 1; }).finally(() => { if (H) H.stop(); setTimeout(() => process.exit(), 300); });
