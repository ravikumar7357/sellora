/* TEMPORARY: pictures of the page, printed in the log. Never merged. */
'use strict';
const { canRun, start, sleep, add, CACHE, TODAY, WEEKS } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- a bigger made-up catalogue ---------------- */
const J = JSON.stringify, r2 = v => Math.round(v * 100) / 100, pad3 = n => String(n).padStart(3, '0');
const TYPES = [['TABLE_RUNNER', 'table runner, 14 x 72 in'], ['TABLECLOTH', 'rectangle tablecloth, 60 x 120 in'], ['NAPKIN', 'dinner napkins, set of 12'], ['PLACEMAT', 'placemats, set of 6'], ['PILLOW_COVER', 'throw pillow cover, 18 x 18 in'], ['KITCHEN_TOWEL', 'kitchen towels, pack of 4']];
const COLOURS = ['navy', 'olive', 'natural', 'burgundy', 'sage', 'black', 'white', 'rust', 'grey', 'blush', 'teal', 'mustard'];
const FAMS = Array.from({ length: 44 }, (_, i) => {
  const b = i % 3 === 2 ? 'CPC' : 'SP', [pt, name] = TYPES[i % TYPES.length], par = `B0PAR${b === 'SP' ? 'R' : 'C'}F${pad3(i)}`;
  const day = 9000 / (1 + i * 0.8), share = i % 5 === 4 ? 0 : 0.06 + (i % 7) * 0.035;   // sales a day; the ad spend's part of them
  return { b, pt, par, n: 2 + (i * 5) % 11, day, share, title: `Made-up cotton ${name}, machine washable, for the dining room, the kitchen and parties, style ${i + 1}`, falls: i % 6 === 3 };
});
const KIDS = FAMS.flatMap((f, i) => Array.from({ length: f.n }, (_, k) => ({ f, b: f.b, a: `B0K${pad3(i)}${pad3(k)}X`, sku: `${f.b}-${f.pt.slice(0, 4)}-${pad3(i)}-${COLOURS[k % 12].toUpperCase()}-${k + 1}`, w: 2 * (f.n - k) / (f.n * (f.n + 1)), title: `${f.title}, ${COLOURS[k % 12]}` })));
const DAYS45 = Array.from({ length: 45 }, (_, i) => add(TODAY, i - 45));
const wave = (d, k) => 0.9 + ((Number(d.replace(/-/g, '')) * 7 + k * 13) % 21) / 100;
const by = fn => { const o = { SP: {}, CPC: {} }; KIDS.forEach((k, i) => { o[k.b][k.a] = fn(k, i); }); return o; };
const sales = (k, d, i) => k.f.day * k.w * wave(d, i) * (k.f.falls && d >= add(TODAY, -8) ? 0.5 : 1);
const adSales = (k, s) => (k.f.share ? s * (0.24 + (k.f.day * 7 % 9) * 0.05) : 0);   // the sales with an ad click: none without spend
const NOW = CACHE.weekly.at;
CACHE.weekly = { at: NOW, check: { bad: [] }, rows: by((k, i) => Object.fromEntries(WEEKS.filter(w => w < TODAY).map(w => { const s = 7 * sales(k, w, i); return [w, [Math.round(s / 24), r2(s)]]; }))) };
CACHE.adsAsin = { at: NOW, d: by((k, i) => Object.fromEntries(WEEKS.slice(8, 25).map(w => { const s = 7 * sales(k, w, i), sp = s * k.f.share, a = adSales(k, s); return [w, [Math.round(sp * 40), Math.round(sp / 0.8), r2(sp), Math.round(a / 24), r2(a)]]; }))) };
CACHE.sessions = { at: NOW, d: by((k, i) => Object.fromEntries(WEEKS.slice(0, 25).map(w => { const n = Math.round(sales(k, w, i)); return [w, [n, Math.round(n * 1.3), Math.round(n * 0.9)]]; }))) };
CACHE.dailyAsin = { at: NOW, from: DAYS45[0], d: by((k, i) => Object.fromEntries(DAYS45.map(d => { const s = sales(k, d, i); return [d, [Math.round(s / 24), r2(s)]]; }))) };
CACHE.adsAsinDay = { at: NOW, d: by((k, i) => Object.fromEntries(DAYS45.map(d => { const s = sales(k, d, i), sp = s * k.f.share, a = adSales(k, s); return [d, [Math.round(sp * 40), Math.round(sp / 0.8), r2(sp), Math.round(a / 24), r2(a)]]; }))) };
// Amazon's own days for the whole brands: Seller Central's sales, and the campaign reports of the three ad types
const days = fn => Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(DAYS45.map(d => { const t = [0, 0, 0]; KIDS.forEach((k, i) => { if (k.b === b) { const s = sales(k, d, i); t[0] += s; t[1] += s * k.f.share; t[2] += adSales(k, s); } }); return [d, fn(...t)]; }))]));
CACHE.matchBiz = { at: NOW, d: days(s => [r2(s), Math.round(s / 24), Math.round(s / 26), Math.round(s * 1.1), Math.round(s * 1.5)]) };
CACHE.matchAds = { at: NOW, d: days((s, sp, a) => ({ sp: [Math.round(sp * 420), Math.round(sp / 0.8), r2(sp), r2(a * 0.92), Math.round(a * 0.92 / 24), r2(a * 0.96), Math.round(a * 0.96 / 24), r2(a), Math.round(a / 24), r2(sp)],
  sb: [Math.round(sp * 90), Math.round(sp / 6), r2(sp * 0.2), r2(s * 0.05), Math.round(s / 500), r2(s * 0.06), Math.round(s / 450), r2(s * 0.04), Math.round(s / 600)], sd: [Math.round(sp * 160), Math.round(sp / 9), r2(sp * 0.1), r2(s * 0.03), Math.round(s / 800), r2(s * 0.04), Math.round(s / 700), r2(s * 0.02), Math.round(s / 900)] })) };
const now = Date.now(), IST = ms => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const PARTS = { listings: { SP: ['lmListings_SP_1_0'], CPC: ['lmListings_CPC_1_0'] }, catalog: { SP: ['lmCatalog_SP_1_0'], CPC: ['lmCatalog_CPC_1_0'] } };
const STORE = { 'health/SP': { at: '', chunks: 1 }, 'health/CPC': { at: '', chunks: 1 } };
for (const b of ['SP', 'CPC']) {
  const mine = KIDS.filter(k => k.b === b);
  CACHE[`lmListings_${b}_1_0`] = { items: Object.fromEntries(mine.map(k => [k.sku, { sku: k.sku, asin: k.a, b, pt: k.f.pt, as: 'BUYABLE,DISCOVERABLE', t: k.title, iss: [], readAt: now - 3600e3, img: {}, va: {}, bl: [], hl: [] }])) };
  CACHE[`lmCatalog_${b}_1_0`] = { items: Object.fromEntries(mine.map(k => [k.a, { asin: k.a, t: k.title, img: {}, pa: [k.f.par], kids: [], vals: {}, readAt: now - 3600e3 }])) };
  STORE[`healthrows/${b}_0`] = { r: mine.map(k => ({ s: k.sku, i: k.a, p: k.f.par, n: k.title, nf: 1, q: 200, st: 'Active', ch: 'AMAZON_NA' })) };
}
CACHE.lmMeta = { v: 2, kind: 'full', startedAt: IST(now - 5400e3), finishedAt: IST(now - 3600e3), counts: {}, lastFull: { finishedAt: IST(now - 3600e3), brands: ['SP', 'CPC'], gaveUp: [] }, parts: PARTS };


let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, size, MODE, theme } = H;
  MODE.store = STORE;
  MODE.lists = true;
  const pic = async (name, h, y) => {
    const w = await ev('document.documentElement.clientWidth');
    const p = await H.send('Page.captureScreenshot', { format: 'jpeg', quality: 74, captureBeyondViewport: true, clip: { x: 0, y: y || 0, width: w, height: h, scale: 1 } });
    const d = p.result.data, n = Math.ceil(d.length / 6000);
    for (let i = 0; i < n; i++) console.log(`MEASURED PIC ${name} ${i + 1}/${n} ${d.slice(i * 6000, (i + 1) * 6000)}`);
  };
  await H.fresh();
  await open('ppcn', 15000);
  await until(`!document.querySelector('#panePpcn .adl') && document.querySelectorAll('#panePpcn .px-tcard tbody tr').length > 20`, 20000, 'the table');
  await sleep(6000);
  const at = async (w, h) => { await size(w, h || 900, w < 500); await sleep(500); await ev('window.scrollTo(0, 0)'); await sleep(300); };
  const NEW = await ev(`!!document.querySelector('#panePpcn .px-boxes')`);
  await at(1440); await size(1440, 1800); await sleep(700); await pic('1440-open', 1800);
  await ev(`(() => { const d = document.getElementById('pxSum'); if (d.open) d.querySelector('summary').click(); })()`); await sleep(400);
  await at(1440); await size(1440, 1500); await sleep(500); await pic('1440-shut', 1500);
  await at(1280); await size(1280, 1100); await sleep(500); await pic('1280-shut', 1100);
  if (NEW) {
    await at(1913); await size(1913, 1100); await sleep(500); await pic('1913-shut', 1100);
    await at(1280); await size(1280, 1100); await sleep(500);
    await Hm(`(() => { PX.hide = PX_RCOLS.map(x => x[0]).filter(k => !PX_SETS.find(s => s[0] === 'all')[2].includes(k)); PX.cOff = null; pxRender(); })()`); await sleep(400); await pic('1280-all', 1100);
    await Hm(`(() => { PX.mode = 'cols'; PX.pc = { n: 4, len: 7, end: '', preset: null }; PX.cOff = null; pxRender(); })()`); await sleep(400); await pic('1280-cols', 1100);
    await Hm(`(() => { PX.mode = 'range'; PX.dkey = 'd30'; PX.hide = PX_RCOLS.map(x => x[0]).filter(k => !PX_MAIN.includes(k)); PX.moved = true; PX.show = 5; pxRender(); })()`); await sleep(600);
    await size(1280, 4200); await sleep(700);
    const h = await ev(`Math.min(3400, document.documentElement.scrollHeight)`);
    await pic('1280-end', h);
    await ev(`document.querySelector('#panePpcn .px-tcard tbody tr:nth-child(3) .px-name').click()`); await sleep(900); await pic('1280-why', 1900);
  }
  console.log('\n1 passed, 0 failed');
  setTimeout(() => { H.stop(); process.exit(0); }, 3000);
})().catch(e => { console.error(e); if (H) H.stop(); console.log('\n0 passed, 1 failed'); process.exit(1); });
