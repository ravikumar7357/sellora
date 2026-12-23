/* TEMPORARY, side branch only: pictures of the Today page with made-up figures, printed in the log. */
'use strict';
const { start, sleep, CACHE } = require('./sellora-ads-harness.js');
/* ---------------- the stand-ins, with something for every kind of action ---------------- */
{
  const G = CACHE.adGroup.d.SP, E = CACHE.adEntities.d.SP, S = CACHE.stSettled.d.SP, lists = [CACHE.targeting.d.SP.rows, CACHE.tgtSettled.d.SP.rows].filter((x, i, l) => l.indexOf(x) === i);
  const camp = (cid, ag, name, sku, a, o, s, sp, c) => {
    G.rows.push({ ag, cid, a, sku, s, sp, c, o, i: c * 20, st: 'E' });
    G.groups[ag] = { a: [a] };
    [G.names, S.names, CACHE.targeting.d.SP.names, CACHE.tgtSettled.d.SP.names].forEach(n => { n[cid] = name; n[ag] = name; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
    E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
  };
  camp('c5', 'a5', 'Ridhi · Runner · Exact', 'RUN-01', 'B0RUNNER01', 40, 900, 800, 700);
  camp('c6', 'a6', 'Ridhi · Runner · Best sellers', 'RUN-01', 'B0RUNNER01', 90, 4000, 240, 900);
  camp('c7', 'a7', 'Ridhi · Runner · Test', 'RUN-01', 'B0RUNNER01', 0, 0, 130, 300);
  const t = (term, cid, ag, c, sp, o, s) => ({ t: term, cid, ag, c, sp, o, s, i: c * 20, kw: 'long table runner', mt: 'EXACT' });
  S.rows.push(t('long table runner', 'c5', 'a5', 700, 800, 40, 900), t('table runner 72 inch', 'c6', 'a6', 900, 240, 90, 4000), t('dog runner', 'c5', 'a5', 90, 45, 0, 0));
  const kw = (ag, cid, text, c, sp, o, s) => ({ t: text, mt: 'EXACT', ag, cid, c, sp, o, s });
  lists.forEach(r => r.push(kw('a5', 'c5', 'long table runner', 700, 800, 40, 900), kw('a6', 'c6', 'table runner 72 inch', 900, 240, 90, 4000)));
  E.kw.push(['k5', 'a5', 'c5', 'long table runner', 'EXACT', 1.2, 'ENABLED', 0], ['k6', 'a6', 'c6', 'table runner 72 inch', 'EXACT', 0.4, 'ENABLED', 0]);
  CACHE.srchTerm = { at: CACHE.stSettled.at, d: { SP: JSON.parse(JSON.stringify(S)), CPC: JSON.parse(JSON.stringify(CACHE.stSettled.d.CPC)) } };
}
const at = new Date().toISOString();
const STORE = { 'stock/SP': { m: { 'RUN-01': 9000, 'NAP-01': 0, 'MAT-01': 400 }, rsv: { 'RUN-01': [0, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 5000, 'CPC-OLIVE-18': 600 }, rsv: {}, at },
  'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 } };

// a bigger account: every figure of the campaigns and terms x 7, a few more campaigns and terms, so the page looks as with real ones
{
  const x7 = r => { ['s', 'sp', 'c', 'o', 'i'].forEach(k => { if (typeof r[k] === 'number') r[k] = Math.round(r[k] * 7 * 100) / 100; }); };
  const seen = new Set(), each = l => (l || []).forEach(r => { if (!seen.has(r)) { seen.add(r); x7(r); } });
  ['SP', 'CPC'].forEach(b => { [CACHE.adGroup, CACHE.targeting, CACHE.tgtSettled, CACHE.stSettled, CACHE.srchTerm, CACHE.plcSettled].forEach(c => each(c.d[b].rows)); });
}
(async () => {
  const H = await start();
  H.MODE.store = STORE;
  const pic = async (name, o) => {
    const so = { format: 'jpeg', quality: (o && o.q) || 78 };
    // the whole page: the window made as tall as it (a picture past the window folds the side menu)
    if (o && o.full) { await H.ev('window.scrollTo(0, 0)'); const h = await H.ev(`Math.max(${o.min || 900}, Math.min(3200, document.querySelector('.main').scrollHeight + 10))`); await H.size(o.w || 1440, h, o.w === 390); await sleep(900); }
    const s = (await H.send('Page.captureScreenshot', so)).result.data;
    if (o && o.full) { await H.size(o.w || 1440, 900, o.w === 390); await sleep(500); }
    for (let i = 0, j = 0; i < s.length; i += 6000, j++) console.log(`@@PIC ${name} ${j} ${s.slice(i, i + 6000)}`);
    console.log(`@@END ${name}`);
  };
  const step = async (name, f) => { try { await f(); } catch (e) { console.log('@@ERR ' + name + ' ' + String(e && e.message || e).slice(0, 300)); } };
  const { ev, Hm, until, click, key, size, theme } = H;
  await size(1440, 900);
  await H.open('today', 9000);
  // a stock record with its time, as the real one has it (paused campaigns need a fresh one)
  await Hm(`stockSnap = async b => ({ exists: () => true, data: () => Object.assign(JSON.parse(JSON.stringify(window.__FB.STORE.get('stock/' + b))), { at: { toDate: () => new Date() } }) })`);
  await until(`!!document.querySelector('#tdyMain [data-tdyn]') && !document.querySelector('#paneToday .adl')`, 20000, 'ready');
  await sleep(1500);
  await step('light', () => pic('today-light', { full: true }));
  await step('all', async () => { await click('#tdyMain [data-tdyall="1"]'); await sleep(300); await ev('window.scrollTo(0,0)'); await sleep(300); await pic('today-all', { full: true }); });
  await step('changes', async () => { await click('#tdyMain [data-tdyadd="burn"].tdy-go'); await until(`!!document.querySelector('#tdyDlg [data-tdyok]')`, 8000, 'changes'); await sleep(500); await pic('today-changes'); });
  await step('added', async () => { await click('#tdyDlg [data-tdyok]'); await until(`/added to the bulk file/.test(document.getElementById('tdyDlg').innerText)`, 8000, 'added'); await sleep(300); await pic('today-added'); await key('Escape'); await sleep(300); });
  await step('snoozed', async () => { await ev('window.scrollTo(0,0)'); const id = await ev(`document.querySelector('#tdyMain .tdy-card').dataset.tdy`); await click(`#tdyMain [data-tdyoff="snooze"][data-id="${id}"]`); await sleep(500); await ev('window.scrollTo(0,0)'); await pic('today-toast'); await click('#tdyMain [data-tdychip="away"]'); await sleep(400); await pic('today-snoozed'); await click('#tdyMain [data-tdychip="away"]'); });
  await step('why', async () => { await click('#tdyMain .tdy-head [data-pkwhy]'); await sleep(400); await pic('today-why'); await key('Escape'); });
  await step('laptop', async () => { await size(1280, 800); await sleep(500); await pic('today-1280', { full: true, w: 1280 }); await size(1440, 900); });
  await step('dark', async () => { await theme('dark'); await sleep(400); await ev('window.scrollTo(0,0)'); await sleep(300); await pic('today-dark', { full: true }); await theme('light'); });
  await step('narrow', async () => { await size(1100, 900); await sleep(500); await pic('today-1100', { full: true, w: 1100, q: 70 }); await size(1440, 900); });
  await step('st', async () => { await H.open('st', 9000); await sleep(1200); await pic('st-all', { full: true }); await Hm(`(() => { ST_VIEW = 'burn'; ST_SUB = 'term'; ST_PG = 0; renderSt(); })()`); await sleep(700); await pic('st-buttons', { full: true }); await click(await H.ev(`(() => { [...document.querySelectorAll('#paneSt [data-act="mk-snooze"]')].find(x => x.getClientRects().length > 0).id = 'pSn'; return '#pSn'; })()`)); await sleep(600); await click('#paneSt .mk-hid [data-mkshow]'); await sleep(400); await pic('st-list'); await key('Escape'); await click(await H.ev(`(() => { [...document.querySelectorAll('#paneSt .sta-cb[data-sel]')].find(x => x.getClientRects().length > 0).id = 'pCb'; return '#pCb'; })()`)); await sleep(500); await pic('st-bar'); });
  await step('ig', async () => {
    await H.open('invguard', 9000); await sleep(800);
    const D = 864e5, delta = Math.floor(Date.now() / D) - Date.parse('2026-12-02T00:00:00Z') / D, code = [];
    require('./inv-guard-test.js').fixture({ run: c => code.push(c) });
    await Hm(code.join('\n').replace(/2026-\d\d-\d\d(?!T)/g, d => new Date(Date.parse(d + 'T00:00:00Z') + delta * D).toISOString().slice(0, 10)));
    await Hm(`(() => { VI.data.stock.SP.at = new Date(Date.now() - 2 * 3600000).toISOString(); $('igBrand').value = 'SP'; IG.brand = 'SP'; renderInvGuard(); })()`);
    await sleep(600);
    await ev(`(() => { const h = document.querySelector('#paneInvguard [data-iglist="SP|oos"]'); if (h) h.click(); })()`); await sleep(500);
    await pic('ig-buttons', { full: true });
  });
  await step('phone', async () => { await H.open('today', 9000); await size(390, 844, true); await sleep(700); await ev('window.scrollTo(0,0)'); await sleep(300); await pic('today-phone', { full: true, w: 390 }); });
  if (H.errs.length) H.errs.slice(0, 10).forEach(e => console.log('@@JSERR ' + e.slice(0, 300)));
  H.stop();
  await new Promise(done => process.stdout.write('@@DONE\n', done));
  await sleep(1500);
  process.exit(0);
})().catch(e => { console.log('@@ERR ' + (e && e.stack || e)); process.exit(1); });
