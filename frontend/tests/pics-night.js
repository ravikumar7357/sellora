'use strict';
process.env.PICS = '1';
const fs = require('fs'), { start, sleep, CACHE, ADS, DAILY } = require('./sellora-ads-harness.js');
const r2 = v => Math.round(v * 100) / 100, BRANDS = ['SP', 'CPC'];
const biz = Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(Object.entries(DAILY[b]).map(([d, v]) => [d, [v[0], v[1], v[2], v[1] * 25, v[1] * 33]]))]));
const pt = (v, k) => [Math.round(v[0] * k), Math.round(v[1] * k), r2(v[2] * k), r2(v[4] * (k > 0.5 ? 0.86 : 0.14)), Math.round(v[3] * k)];
const byType = Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(Object.entries(ADS[b]).map(([d, v]) => [d, { sp: pt(v, 0.8), sb: pt(v, 0.2) }]))]));
for (const [b, sku, asin, L] of [['SP', 'RUN-01', 'B0RUNNER01', [['Runner - Exact', 800, 3400], ['Runner - Best sellers', 240, 4000], ['Runner - Phrase 2', 640, 4000]]], ['CPC', 'CPC-NAVY-18', 'B0CPCNAVY1', [['Navy - Exact', 560, 3500], ['Navy - Best sellers', 210, 3900]]]]) {
  const G = CACHE.adGroup.d[b], E = CACHE.adEntities.d[b], S = CACHE.stSettled.d[b];
  L.forEach(([n, sp, s], i) => { const cid = 'q' + b + i, ag = 'g' + b + i, name = `${b} - ${n}`;
    G.rows.push({ ag, cid, a: asin, sku, s, sp, c: 700, o: 90, i: 14000, st: 'E' }); G.groups[ag] = { a: [asin] };
    [G.names, S.names, CACHE.targeting.d[b].names, CACHE.tgtSettled.d[b].names].forEach(m => { m[cid] = name; m[ag] = name; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101']; E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
    S.rows.push({ t: n.toLowerCase().replace(' - ', ' '), cid, ag, c: 700, sp, o: 90, s, i: 14000, kw: n.toLowerCase(), mt: 'EXACT' }); });
}
CACHE.adsAsinDay = { at: CACHE.dailyAsin.at, d: Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(Object.entries(CACHE.dailyAsin.d[b]).map(([a, days], j) => [a, Object.fromEntries(Object.entries(days).map(([d, [u, s]]) => [d, [u * 40, u * 2, r2(s * (0.04 + j * 0.03)), Math.round(u / 3), r2(s * 0.33)]]))]))])) };
(async () => {
  const H = await start(), { ev, until, shot, size, theme, open, send, MODE } = H, at = new Date().toISOString();
  const STOCK = { 'stock/SP': { m: { 'RUN-01': 90000, 'NAP-01': 0, 'MAT-01': 4000 }, rsv: { 'NAP-01': [60, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 50000, 'CPC-OLIVE-18': 6000 }, rsv: {}, at } };
  MODE.answer = q => (q.cache === 'matchBiz' ? { ok: true, data: { at: CACHE.daily.at, d: biz } } : q.cache === 'matchAds' ? { ok: true, data: { at: CACHE.daily.at, d: byType } } : undefined);
  const T = { 'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40 }, 'adsSettings/CPC': { fallbackTgt: 14, fallbackBe: 36 } };
  const go = async s => { MODE.store = s; await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#trends' }); await H.signedIn(); };
  const put = (n, f) => { const b = fs.readFileSync(f).toString('base64'); const k = 3000; for (let i = 0; i * k < b.length; i++) console.log(`@@PIC ${n} ${i} ${b.slice(i * k, i * k + k)}`); };
  const P = [['trends', 'overview', '#tTgt'], ['today', 'today', '#tdyMain .atg-line'], ['camp', 'campaigns', '#campsTgt'], ['ppcn', 'products', '#panePpcn .px-boxes .atg-line'], ['st', 'searchterms', '#stTgt'], ['ngram', 'ngram', '#ngTgt'], ['plc', 'placement', '#plcTgt']];
  const run = async (list, tag) => { for (const [tab, n, sel] of list) { try {
    await size(1440, 1000); await open(tab, 9000);
    await until(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && /ACoS/.test(e.innerText); })()`, 20000, sel).catch(e => console.log('NOLINE', n, e.message));
    await sleep(900); await ev('window.scrollTo(0,0)'); await sleep(300);
    put(`${tag}${n}-computer`, await shot(n));
    if (tag === '') { await theme('dark'); await sleep(300); put(`${n}-dark`, await shot(n + 'd')); }
    await size(390, 844, true); await sleep(900);
    if (tag === '') { await ev(`[...document.querySelectorAll('#stTable small')].find(e => /in FC transfer/.test(e.textContent)).scrollIntoView({block:'center', inline:'center'})`); await sleep(300); put(`${n}-phone-dark`, await shot(n + 'pd')); await theme('light'); await sleep(300); }
    await ev(`[...document.querySelectorAll('#stTable small')].find(e => /in FC transfer/.test(e.textContent)).scrollIntoView({block:'center', inline:'center'})`); await sleep(300);
    put(`${tag}${n}-phone`, await shot(n + 'p'));
    await size(1440, 1000); await sleep(300);
  } catch (e) { console.log('ERR', n, e.stack); await theme('light'); } } };

  await go(Object.assign({}, STOCK, T));
  const { Hm, click } = H;
  const step = async (n, f) => { try { await f(); } catch (e) { console.log('ERR', n, e.stack); } };
  const four = async (n, sel) => { for (const [w, h, m, t] of [[1440, 1000, false, ''], [390, 844, true, '-phone']]) { await size(w, h, m); await sleep(700); for (const th of ['light', 'dark']) { await theme(th); await sleep(300);
    await ev(`[...document.querySelectorAll('#stTable small')].find(e => /in FC transfer/.test(e.textContent)).scrollIntoView({block:'center', inline:'center'})`); await sleep(300); put(n + t + (th === 'dark' ? '-dark' : ''), await shot(n)); } } await theme('light'); await size(1440, 1000); };
  await step('cp', async () => { await open('st', 9000); await sleep(1500); await Hm(`staSetView('cp')`); await sleep(2500);
    console.log('NOTE cp ' + await Hm(`JSON.stringify(cpBase().filter(r => r.stock === 0).map(r => [r.sku, r.stock, r.fc, r.cover, cpVerdict(r)]))`));
    await until(`/in FC transfer/.test(document.querySelector('#stTable').innerText)`, 9000, 'the transfer cell');
    await ev(`[...document.querySelectorAll('#stTable small')].find(e => /in FC transfer/.test(e.textContent)).id = 'fcx'`); console.log('NOTE ' + await ev(`JSON.stringify([...document.querySelectorAll('#stTable small')].filter(e => /in FC transfer/.test(e.textContent)).map(e => { const r = e.getBoundingClientRect(); return [e.textContent, r.x, r.y, r.width, e.closest('td').className, e.closest('td').innerText]; }).concat([scrollY, document.documentElement.scrollHeight, getComputedStyle(document.documentElement).overflow]))`)); await ev(`(() => { const e = [...document.querySelectorAll('#stTable small')].find(e => /in FC transfer/.test(e.textContent)); window.scrollTo({ top: e.getBoundingClientRect().top + scrollY - 400, behavior: 'instant' }); return 1; })()`); await sleep(700); put('n-cell', await shot('c')); await size(390, 844, true); await sleep(900); await ev(`(() => { const e = [...document.querySelectorAll('#stTable small')].find(e => /in FC transfer/.test(e.textContent)); window.scrollTo({ top: e.getBoundingClientRect().top + scrollY - 400, behavior: 'instant' }); return 1; })()`); await sleep(700); put('n-cell-phone', await shot('c')); });
  H.stop(); process.exit(0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
