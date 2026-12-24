/* PICTURES, NEVER MERGED (24 Dec 2026): Advertising without unit costs, before and after. Everything on them is made up. node pics.js before|after */
'use strict';
const path = require('path'), which = process.argv[2], T = require(path.join(process.env.TREE, 'frontend', 'tests', 'sellora-ads-harness.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms)), at = new Date().toISOString();
const { CACHE, PRODUCTS, WEEKS } = T;
const done = WEEKS.slice(-7, -1), WEEKLY = { 'audit/weekly': { weeks: done, at: '2026-12-01 10:00', chunks: 1, doneWeeks: {} }, 'weeklyrows/0': { r: Object.fromEntries(PRODUCTS.map(p => [p[1], { brand: p[0], weeks: Object.fromEntries(done.map(w => [w, { u: p[5] * 7, rev: p[4] * 7, spend: p[4] }])) }])) } };
for (const [b, sku, asin] of [['SP', 'RUN-01', 'B0RUNNER01'], ['CPC', 'CPC-NAVY-18', 'B0CPCNAVY1']]) {
  const G = CACHE.adGroup.d[b], E = CACHE.adEntities.d[b], S = CACHE.stSettled.d[b];
  [['x1', 'Middle', 640, 4000], ['x2', 'Low', 200, 4000], ['x3', 'High', 1640, 4000]].forEach(([k, n, sp, s]) => {
    const cid = 'c' + b + k, ag = 'a' + b + k, name = `${b} - ${n}`;
    G.rows.push({ ag, cid, a: asin, sku, s, sp, c: 700, o: 90, i: 14000, st: 'E' }); G.groups[ag] = { a: [asin] };
    [G.names, S.names, CACHE.targeting.d[b].names, CACHE.tgtSettled.d[b].names].forEach(m => { m[cid] = name; m[ag] = name; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101']; E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
    const kw = { t: n.toLowerCase() + ' word', mt: 'EXACT', ag, cid, c: 700, sp, o: 90, s };
    [...new Set([CACHE.targeting.d[b].rows, CACHE.tgtSettled.d[b].rows])].forEach(l => l.push(kw)); E.kw.push(['k' + b + k, ag, cid, kw.t, 'EXACT', 0.9, 'ENABLED', 0]);
  });
}
const STOCK = { 'stock/SP': { m: { 'RUN-01': 90000, 'NAP-01': 0, 'MAT-01': 4000 }, rsv: { 'NAP-01': [60, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 50000, 'CPC-OLIVE-18': 6000 }, rsv: {}, at } };
const TGT = { 'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40 }, 'adsSettings/CPC': { fallbackTgt: 14, fallbackBe: 36 } };
const COSTS = { 'audit/costs': { c: Object.fromEntries(PRODUCTS.map(p => [p[1], { c: p[0] === 'SP' ? 12 : 8 }])), at: '2026-12-01 10:00' } };
(async () => {
  const H = await T.start(), { ev, Hm, size, theme, send, MODE, open, until } = H;
  const pic = async name => { await ev('document.activeElement && document.activeElement.blur()'); await sleep(700); const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 72 }), b = r.result.data; for (let i = 0; i * 3000 < b.length; i++) console.log(`@@PIC ${which}-${name} ${i} ${b.slice(i * 3000, i * 3000 + 3000)}`); };
  const go = async store => { MODE.store = Object.assign({}, WEEKLY, store); MODE.lists = true; await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#trends' }); await H.signedIn(); await sleep(2500); };
  const top = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) { e.scrollIntoView({ block: 'start' }); scrollBy(0, -90); } else scrollTo(0, 0); return !!e; })()`);
  const step = async (n, f) => { try { await f(); } catch (e) { console.log('NOT TAKEN ' + n + ' ' + String(e && e.message).slice(0, 200)); } };
  const view = v => ev(`(() => { const b = document.querySelector('#stViewSeg [data-v="${v}"]'); if (b) b.click(); return !!b; })()`);
  await go(STOCK);
  await step('st', async () => { await open('st', 9000); await sleep(2500); await ev('scrollTo(0, 0)'); await pic('1-search-terms-no-target'); await theme('dark'); await pic('1-search-terms-no-target-dark'); await theme('light');
    await size(390, 844, true); await sleep(900); await top('#stTgtWarn'); await pic('1-search-terms-no-target-phone'); await theme('dark'); await pic('1-search-terms-no-target-phone-dark'); await theme('light'); await size(1440, 900); });
  await step('ng', async () => { await open('plc', 9000); await sleep(2500); await ev('scrollTo(0, 0)'); await pic('2-placement-no-target'); });
  await go(Object.assign({}, STOCK, TGT));
  await step('cp', async () => { await open('st', 9000); await sleep(1500); await view('cp'); await sleep(3000); await ev(`document.querySelectorAll('#stViewSeg')[0].scrollIntoView({ block: 'start' }); scrollBy(0, -80)`); await sleep(500); await pic('3-campaign-x-product'); });
  await step('set', async () => { await Hm(`staSetOpen('SP', 'tgt')`); await sleep(1500); await pic('4-lists-and-settings'); await size(390, 844, true); await sleep(900); await ev(`document.getElementById('stSetTgt').scrollIntoView({ block: 'center' })`); await pic('4-lists-and-settings-phone'); await size(1440, 900); await ev(`document.getElementById('stSetX').click()`); });
  await step('ngr', async () => { await open('ngram', 9000); await sleep(2500); await ev('scrollTo(0, 0)'); await pic('5-n-gram'); });
  await go(Object.assign({}, STOCK, TGT, COSTS));
  await step('camp', async () => { await open('trends', 9000); await until(`document.querySelectorAll('#tCamp tr').length > 3`, 15000, 'campaigns').catch(() => {}); await sleep(2500); await top('#tCamp'); await pic('6-overview-campaigns-costs-saved'); await size(390, 844, true); await sleep(900); await top('#tCamp'); await pic('6-overview-campaigns-costs-saved-phone'); await size(1440, 900); });
  await step('plc', async () => { await open('plc', 9000); await sleep(2500); await top('#plxTable'); await pic('7-placement-costs-saved'); });
  H.stop(); await sleep(1500); process.exitCode = 0; setTimeout(() => process.exit(0), 3000);
})().catch(e => { console.log('ERR ' + (e && e.stack)); process.exit(1); });
