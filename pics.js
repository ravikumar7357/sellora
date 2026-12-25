/* PICTURES, NEVER MERGED (25 Dec 2026): figures that are not final yet, and a break-even nobody typed in, before and after. Everything on them is
 * made up. node pics.js before|after */
'use strict';
const path = require('path'), which = process.argv[2], T = require(path.join(process.env.TREE, 'frontend', 'tests', 'sellora-ads-harness.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms)), at = new Date().toISOString();
const { CACHE, DAILY, ADS, TODAY, add } = T, BR = ['SP', 'CPC'];
// ad sales still coming in: the newest days hold less of them
BR.forEach(b => Object.keys(ADS[b]).forEach(d => { const n = Math.round((Date.parse(TODAY) - Date.parse(d)) / 864e5), k = n <= 1 ? 0.8 : n <= 3 ? 0.9 : 1; ADS[b][d] = ADS[b][d].map((v, i) => (i === 4 ? v * k : v)); }));
const biz = Object.fromEntries(BR.map(b => [b, Object.fromEntries(Object.entries(DAILY[b]).map(([d, v]) => [d, [v[0], v[1], v[2], v[1] * 25, v[1] * 33]]))]));
const ads = Object.fromEntries(BR.map(b => [b, Object.fromEntries(Object.entries(ADS[b]).map(([d, v]) => [d, { sp: [v[0] * 0.8, v[1] * 0.8, v[2] * 0.85, v[4] * 0.88, v[3]], sb: [v[0] * 0.2, v[1] * 0.2, v[2] * 0.15, v[4] * 0.12, 0] }]))]));
const STOCK = { 'stock/SP': { m: { 'RUN-01': 90000, 'NAP-01': 0, 'MAT-01': 4000 }, rsv: {}, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 50000, 'CPC-OLIVE-18': 6000 }, rsv: {}, at } };
const TGT = { 'adsSettings/SP': { fallbackTgt: 20, fallbackBe: null }, 'adsSettings/CPC': { fallbackTgt: 20, fallbackBe: null } };
(async () => {
  const H = await T.start(), { ev, Hm, size, theme, send, MODE, open, until } = H;
  MODE.answer = q => (q.cache === 'matchBiz' ? { ok: true, data: { at: CACHE.daily.at, d: biz } } : q.cache === 'matchAds' ? { ok: true, data: { at: CACHE.daily.at, d: ads } } : undefined);
  const pic = async name => { await ev('document.activeElement && document.activeElement.blur()'); await sleep(700); const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 78 }), b = r.result.data; for (let i = 0; i * 3000 < b.length; i++) console.log(`@@PIC ${which}-${name} ${i} ${b.slice(i * 3000, i * 3000 + 3000)}`); };
  const top = (sel, up) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) { e.scrollIntoView({ block: 'start' }); scrollBy(0, -${up || 90}); } else scrollTo(0, 0); return !!e; })()`);
  const step = async (n, f) => { try { await f(); } catch (e) { console.log('NOT TAKEN ' + n + ' ' + String(e && e.message).slice(0, 200)); } };
  MODE.store = Object.assign({}, STOCK, TGT);
  await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#trends' }); await H.signedIn();
  await until(`!document.querySelector('#paneTrends .adl') && document.querySelectorAll('#tBoxes .adx-box').length === 10`, 25000, 'the Overview'); await sleep(2500);
  const look = async (n, f) => { await step(n, async () => { await f(); await pic(n); }); };
  await look('1-yesterday', () => ev('scrollTo(0, 0)'));
  await theme('dark'); await look('1-yesterday-dark', () => ev('scrollTo(0, 0)')); await theme('light');
  await look('2-table-yesterday', () => top('#tSide'));
  await look('3-ad-types-yesterday', () => top('#tTypes'));
  await Hm(`tRangePick('14')`); await sleep(900); await look('4-14-days', () => ev('scrollTo(0, 0)'));
  await Hm(`tRangePick('7')`); await sleep(900);
  await size(390, 844, true); await sleep(900);
  await look('5-7-days-phone', () => top('#tBoxes', 70)); await look('6-7-days-phone-lower', () => top('#tBoxes [data-k="organicPct"]', 70));
  await theme('dark'); await look('6-7-days-phone-lower-dark', () => top('#tBoxes [data-k="organicPct"]', 70)); await theme('light');
  await look('7-table-phone', () => top('#tSide', 70));
  await size(1440, 900); await sleep(500);
  await step('today', async () => { await open('today', 9000); await sleep(2500); await ev('scrollTo(0, 0)'); await pic('8-today'); });
  await step('st', async () => { await open('st', 9000); await sleep(2500); await ev('scrollTo(0, 0)'); await pic('9-search-terms'); await size(390, 844, true); await sleep(900); await top('#stTgt', 200); await pic('9-search-terms-phone'); await theme('dark'); await pic('9-search-terms-phone-dark'); await theme('light'); await size(1440, 900); });
  await step('set', async () => { await Hm(`staSetOpen('SP', 'tgt')`); await sleep(1500); await ev(`document.getElementById('stSetBe').scrollIntoView({ block: 'center' })`); await pic('10-lists-and-settings'); await size(390, 844, true); await sleep(900); await ev(`document.getElementById('stSetBe').scrollIntoView({ block: 'center' })`); await pic('10-lists-and-settings-phone'); });
  H.stop(); await sleep(1500); process.exitCode = 0; setTimeout(() => process.exit(0), 3000);
})().catch(e => { console.log('ERR ' + (e && e.stack)); process.exit(1); });
