/* PICTURES, NEVER MERGED: Advertising > Campaigns, the campaign level's edits, on a made-up account. */
'use strict';
const { start, sleep, CACHE, SP30, bigParent } = require('./sellora-campaigns-harness.js');
const J = JSON.stringify;
{
  const E = CACHE.adEntities.d.SP, N = CACHE.tgtSettled.d.SP.names, P = CACHE.adPortfolios.d.SP;
  const camp = (id, name, state, budget, sp, s, o, c, mt) => {
    const cid = 'c' + id, ag = 'a' + id;
    N[cid] = name; N[ag] = name + ' group';
    E.cp[cid] = [name, state, budget, 'LEGACY_FOR_SALES', 0, 0, 0, mt === 'AUTO' ? 'AUTO' : 'MANUAL', 0];
    E.ag[ag] = [cid, name + ' group', 0.75, 'ENABLED'];
    E.kw.push(['kx' + id, ag, cid, 'sample runner ' + id, mt === 'AUTO' ? 'BROAD' : mt, 0.8, 'ENABLED', 0]);
    SP30.tg.push({ t: 'sample runner ' + id, mt: mt === 'AUTO' ? 'BROAD' : mt, cid, ag, i: c * 22, c, sp, o, s });
    P.cp[cid] = 'p1';
  };
  camp(4, 'SP - Runner - Exact', 'ENABLED', 40, 310.2, 1480, 61, 640, 'EXACT');
  camp(5, 'SP - Runner - Auto', 'ENABLED', 20, 205.6, 390, 15, 520, 'AUTO');
  camp(6, 'SP - Runner - Product pages', 'PAUSED', 10, 64.1, 0, 0, 170, 'EXACT');
  camp(7, 'SP - Runner - Brand defence', 'ENABLED', 15, 48.3, 620, 28, 110, 'EXACT');
  camp(8, 'SP - Runner - Christmas', 'ENABLED', 30, 156.9, 260, 9, 400, 'PHRASE');
  P.end = Object.fromEntries(Object.keys(E.cp).map(id => [id, '']));
}
{
  const A = CACHE.adGroup.d.SP, H = (asin, sku, title) => ({ asin, sku, title });
  A.rows = [];
  const kids = [['B0RUNNER01', 'RUN-72', 'B0RUNNRPAR'], ['B0RUNNER02', 'RUN-90', 'B0RUNNRPAR'], ['B0RUNNER03', 'RUN-108', 'B0RUNNRPAR'], ['B0NAPKIN01', 'NAP-SET4', 'B0NAPKNPAR'], ['B0NAPKIN02', 'NAP-SET8', 'B0NAPKNPAR'], ['B0TOTEBAG1', 'TOTE-01', 'B0TOTEBAG1']];
  A.parent = Object.fromEntries(kids.map(k => [k[0], k[2]]));
  const row = (k, id, sp, sv, o, c, st) => A.rows.push({ ag: 'a' + id, cid: 'c' + id, a: kids[k][0], sku: kids[k][1], sp, s: sv, o, c, i: c * 22, st });
  row(0, 1, 127.4, 500.25, 20, 290, 'E'); row(0, 4, 210.2, 980, 41, 420, 'E'); row(0, 8, 156.9, 260, 9, 400, 'E'); row(1, 4, 100, 500, 20, 220, 'E'); row(1, 5, 205.6, 390, 15, 520, 'a'); row(2, 6, 64.1, 0, 0, 170, 'c');
  row(3, 2, 99.1, 420, 22, 300, 'E'); row(4, 2, 60, 80, 4, 362, 'E'); row(5, 7, 48.3, 620, 28, 110, 'E');
}
bigParent([['a4', 'c4', 'E'], ['a5', 'c5', 'E'], ['a8', 'c8', 'E']]);
{
  const R = CACHE.adGroup.d.SP.rows.map(r => ({ ag: r.ag, cid: r.cid, a: r.a, sku: r.sku, i: Math.round(r.i / 4), c: Math.round(r.c / 4), sp: Math.round(r.sp * 25) / 100, o: Math.round(r.o / 4), s: Math.round(r.s * 27) / 100 }));
  for (const [k, from] of [['agD7', 7], ['agD14', 14], ['agD60', 60]]) { const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10); CACHE[k] = { v: 1, at: CACHE.adGroup.at, err: {}, d: { SP: { from: day(from), to: day(1), names: {}, rows: R }, CPC: { from: day(from), to: day(1), names: {}, rows: [] } } }; }
}
let H = null;
(async () => {
  H = await start();
  const { send, ev, until, click, size, theme, signedIn, BASE } = H;
  const pic = async (name, full) => {
    await ev('window.scrollTo(0, 0)'); await sleep(150);
    let clip; if (full) { const m = await ev('({ w: document.documentElement.clientWidth, h: Math.min(3000, document.documentElement.scrollHeight) })'); clip = { x: 0, y: 0, width: m.w, height: m.h, scale: 1 }; }
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 76, captureBeyondViewport: !!full, ...(clip ? { clip } : {}) }), b = r.result.data;
    for (let i = 0; i * 3000 < b.length; i++) console.log(`@@PIC ${name} ${i} ${b.slice(i * 3000, i * 3000 + 3000)}`);
  };
  const drawn = lv => until(`window.__H('CAMPS.last && CAMPS.last.level') === ${J(lv)} && !!document.querySelector('#campsTable tbody tr')`, 20000, lv);
  const says = async (what, code) => console.log('SAYS ' + what + ' ' + J(await ev(code)));
  await send('Page.navigate', { url: BASE + '/#camp?tab=par' });
  await signedIn();
  await until(`document.querySelectorAll('#cparStage [role="rowheader"]').length === 15`, 25000, 'the map');
  await until(`window.__H('!!ST_RL.where')`, 15000, 'the review list');
  await sleep(1200);
  await size(1440, 900); await sleep(500);
  const see = async name => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 76 }), b = r.result.data; for (let i = 0; i * 3000 < b.length; i++) console.log(`@@PIC ${name} ${i} ${b.slice(i * 3000, i * 3000 + 3000)}`); };
  await pic('1-map', true);
  await click('.cpar-side [data-campsval="budget"]'); await sleep(200); await see('2-box');
  await click('#campsPop [data-campspop="set"]'); await click('#campsPopGo'); await until(`/waiting/.test(document.querySelector('.cpar-side').textContent)`, 15000, 'waiting');
  await ev(`document.getElementById('pkToast').classList.add('hide')`); await pic('3-waiting', true);
  await click('[data-cpartint="sp"]'); await theme('dark'); await pic('4-dark-spend', true); await theme('light'); await click('[data-cpartint="acos"]');
  await click('[data-cparlook="list"]'); await sleep(200); await pic('5-list', true); await click('[data-cparlook="map"]');
  await click('[data-cparall="1"]'); await sleep(200); await pic('6-all'); await click('.cpar-every [data-cparpar="SP:B0CLOTHPAR"]');
  await size(1280, 800); await sleep(600); await pic('7-1280', true);
  await size(820, 1100); await sleep(600); await pic('8-tablet', true);
  await size(390, 844, true); await sleep(900); await pic('9-phone', true);
  await click('.cpar-map [data-cparkid="B0CLOTH100"]'); await sleep(500); await see('10-phone-side'); await says('top', `(() => { const b = document.querySelector('.cpar-side [data-campsval="budget"]'), r = b.getBoundingClientRect(); return [b.disabled, r.top]; })()`); await click('.cpar-side [data-campsval="agbid"]'); await sleep(200); await see('10b-phone-box'); await ev(`document.querySelector('[data-campspop="close"]') && document.querySelector('[data-campspop="close"]').click()`);
  await click('.cpar-close'); await sleep(200); await click('[data-cparlook="list"]'); await sleep(300); await pic('11-phone-list', true);
  await size(1366, 900); await sleep(500); await click('#campsTabs [data-campstab=""]'); await sleep(700); await pic('12-campaigns');
  console.log('SAYS errors ' + J(H.errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e)).slice(0, 5)));
  H.stop();
  process.exit(0);
})().catch(e => { console.log('STOPPED ' + (e && e.stack || e)); if (H) H.stop(); process.exit(1); });
