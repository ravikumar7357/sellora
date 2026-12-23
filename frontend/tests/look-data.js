/* TEMPORARY, side branch only (never merged): made-up figures for the pictures of the seven pages of PR 18. */
'use strict';
module.exports = ({ CACHE, PRODUCTS, TODAY, YEST, WEEKS, DAILY, ADS, add }) => {
  const B = ['SP', 'CPC'], r2 = v => Math.round(v * 100) / 100, NOW = new Date(Date.now() - 2 * 3600e3).toISOString();
  const days = n => Array.from({ length: n }, (_, i) => add(TODAY, i - n));
  const NAMES = ['Plaid tablecloth, 60 x 84 in', 'Velvet cushion cover, 18 x 18 in', 'Cotton napkins, set of 12', 'Block print runner, 16 x 90 in', 'Quilted placemats, set of 6', 'Linen curtains, 2 panels', 'Round tablecloth, 70 in', 'Kitchen towels, set of 4', 'Christmas runner, red', 'Outdoor tablecloth, zip', 'Bed cover, queen', 'Table skirt, black', 'Chair pads, set of 4', 'Apron, floral'];
  const extra = [];
  B.forEach(b => NAMES.forEach((t, i) => { if (b === 'CPC' && i > 5) return; extra.push([b, `B0${b === 'SP' ? 'RD' : 'CP'}NEW${String(i).padStart(3, '0')}`, `${b}-X${i}`, t, 500 - i * 25, 20 - i]); }));
  const ALL = PRODUCTS.concat(extra), of = b => ALL.filter(p => p[0] === b);
  extra.forEach(([b, a, sku, t, s, u], i) => {
    CACHE.weekly.rows[b][a] = Object.fromEntries(WEEKS.filter(w => w <= YEST).map(w => [w, [u * 7, s * 7]]));
    CACHE.adsAsin.d[b][a] = Object.fromEntries(WEEKS.slice(8, 25).map(w => [w, [r2(s * 0.9), u * 14, u * 4, u, r2(s * 2.8)]]));
    CACHE.dailyAsin.d[b][a] = Object.fromEntries(days(45).map(d => [d, [u, s]]));
    const G = CACHE.adGroup.d[b], ag = 'ax' + b + i, cid = 'cx' + b + i, n = `${b === 'SP' ? 'Ridhi' : 'CPC'} · ${t.split(',')[0]} · Exact`;
    G.rows.push({ ag, cid, a, sku, s: s * 3, sp: r2(s * 0.8), c: 90, o: 12, i: i % 5 === 4 ? 0 : 4000, st: 'E' });
    G.groups[ag] = { a: [a] }; G.names[cid] = n; G.names[ag] = n;
    CACHE.adEntities.d[b].cp[cid] = [n, 'ENABLED', 30, 'LEGACY_FOR_SALES', 10, 0, 0, 'MANUAL', '20260101']; CACHE.adEntities.d[b].ag[ag] = [cid, n, 0.75, 'ENABLED'];
    CACHE.adEntities.d[b].kw.push(['kx' + b + i, ag, cid, t.split(',')[0].toLowerCase(), 'EXACT', 0.8, 'ENABLED', 0]);
    // placements: two of them clearly good (raise), most without enough orders
    const P = CACHE.plcSettled.d[b].rows, good = i === 1 || i === 3;
    P.push({ cid, cn: n, p: 'Top of Search on-Amazon', i: 5000, c: 150, sp: 80, o: good ? 24 : 4, s: good ? 900 : 190 }, { cid, cn: n, p: 'Detail Page on-Amazon', i: 3000, c: 40, sp: 18, o: 1, s: 45 });
  });
  // search terms for the word patterns
  ['gold runner', 'gold tablecloth cheap', 'free sample napkins', 'paper tablecloth roll', 'paper plates', 'waterproof cover', 'waterproof tablecloth', 'red velvet cushion', 'red runner', 'linen napkins white'].forEach((t, i) => {
    const row = { t, cid: 'cxSP' + (i % 6), ag: 'axSP' + (i % 6), c: 120 + i * 11, sp: 38 + i * 4, o: i > 6 ? 14 : 0, s: i > 6 ? 420 : 0, i: 4000, kw: 'tablecloth', mt: 'BROAD' };
    CACHE.stSettled.d.SP.rows.push(row);
  });
  Object.assign(CACHE.stSettled.d.SP.names, CACHE.adGroup.d.SP.names);
  const at = new Date(Date.now() - 3 * 3600e3).toISOString();
  const stock = b => { const m = {}, rsv = {}, inn = {}, skuOf = {}, a = {}; of(b).forEach((p, i) => { m[p[2]] = i === 0 ? 9000 : i % 2 ? 0 : i % 3 === 0 ? p[5] * 9 : i === 4 ? 6000 : p[5] * 60; rsv[p[2]] = [i === 1 ? 700 : 0, 0]; inn[p[2]] = [0, 0, 0]; skuOf[p[1]] = [p[2]]; a[p[2]] = p[1]; }); return { m, rsv, in: inn, a, skuOf, at }; };
  const STK = { SP: stock('SP'), CPC: stock('CPC') };
  const paused = extra.filter(p => p[0] === 'SP').slice(10, 12);
  const wk0 = add(TODAY, -new Date(TODAY + 'T00:00:00Z').getUTCDay()), wk = n => add(wk0, 7 * n);
  const par = p => 'B0P' + p[1].slice(3);
  const STORE = {
    'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 },
    'audit/deals': { at: TODAY + ' 05:00', entries: [], events: {}, imgs: {}, hda: [], hdaMin: 30, plan: { [`${par(PRODUCTS[1])}|${wk(1)}`]: { t: 'PED', v: 20, by: 'Priya' }, [`${par(extra[4])}|${wk(0)}`]: { t: 'COUPON', v: 10, by: 'Sam' }, [`${par(extra[4])}|${wk(3)}`]: { t: 'BEST DEAL', v: 25, by: 'Sam' }, [`${par(PRODUCTS[3])}|${wk(9)}`]: { t: 'PED', v: 15, by: '' } } },
  };
  B.forEach(b => {
    STORE['stock/' + b] = STK[b];
    STORE['health/' + b] = { rows: of(b).map(p => ({ s: p[2], i: p[1], p: par(p), n: p[3], pr: 25, q: 40, st: 'Active', ch: 'FBA' })), parentNames: Object.fromEntries(of(b).map(p => [par(p), p[3]])) };
    STORE['bsr/' + b] = { weeks: [wk0] };
    STORE[`bsrweeks/${b}__${wk0}`] = { takenOn: TODAY, r: Object.fromEntries(of(b).map((p, i) => [par(p), { rank: 800 + i * 431, cat: 'Home & Kitchen' }])) };
  });
  const T0 = Date.now(), act = (i, o) => { STORE['adsActions/a' + i] = Object.assign({ id: 'a' + i, v: 2, brand: i % 3 ? 'SP' : 'CPC', kind: 'neg', key: 'k' + i, term: 'paper plates', target: '', kw: 'tablecloth', mt: 'BROAD', cid: 'cxSP1', ag: 'axSP1', cn: 'Ridhi · Velvet cushion cover · Exact', agn: 'Exact', what: 'Negative exact “paper plates”', why: '0 orders in 142 clicks', ev: { c: 142, sp: 46, o: 0, s: 0 }, status: 'applied', by: 'Vishesh', byEmail: 'tester@example.com', at: T0 - i * 26 * 36e5, trail: [{ a: 'added', t: T0 - i * 26 * 36e5 - 9e5, by: 'Vishesh', em: 'tester@example.com', dev: 'Chrome on Windows', id: 'd1' }, { a: 'applied', t: T0 - i * 26 * 36e5, by: 'Vishesh', em: 'tester@example.com', dev: 'Chrome on Windows', id: 'd1' }] }, o); };
  for (let i = 0; i < 9; i++) act(i, i % 2 ? { kind: 'plc', term: '', what: 'Rest of Search 10% → 0%', why: 'ACoS 62% is above break-even 45%', target: 'Rest of Search', plc: { pk: 'ros', name: 'Rest of Search', from: 10, to: 0 }, status: i === 3 ? 'review' : 'applied' } : { status: i === 4 ? 'exported' : 'applied' });
  paused.forEach((p, i) => act(20 + i, { kind: 'stock', brand: 'SP', what: 'Pause product ad · ' + p[2], why: 'Out of stock', stock: { act: 'pause-ad', asin: p[1] }, cid: '', status: 'applied' }));
  // back in stock: paused by Sellora, now with stock
  paused.forEach(p => { STK.SP.m[p[2]] = 2500; const r = CACHE.adGroup.d.SP.rows.find(x => x.a === p[1]); if (r) r.st = 'a'; });
  /* orders by hour, as the backend answers them: Sunday first */
  const shape = [9, 6, 4, 3, 3, 5, 10, 17, 26, 34, 40, 43, 44, 42, 41, 43, 47, 52, 58, 64, 66, 55, 36, 19];
  const orders = q => { const n = Number(q.days), k = (q.brand === 'SP' ? 1 : 0.45) * n / 7, o = Array.from({ length: 7 }, (_, d) => shape.map((v, h) => Math.round(v * k * [1.25, 1.05, 1, 0.95, 0.9, 0.95, 1.15][d] * (0.94 + ((d * 7 + h * 3) % 5) * 0.03)))), u = o.map(r => r.map(v => Math.round(v * 1.15))), s = o.map(r => r.map(v => v * 33)); const t = x => x.flat().reduce((a, b) => a + b, 0);
    return { ok: true, brand: q.brand, days: n, from: add(TODAY, -n), to: YEST, tz: 'America/Los_Angeles', o, u, s, orders: t(o), units: t(u), sales: t(s), at: NOW }; };
  /* Live vs Last Year */
  const pt = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })), hourNow = Math.max(pt.getHours(), 0);
  const row = (v, f) => ({ sales: r2(v * f), units: Math.round(v * f / 34), orders: Math.round(v * f / 37) }), tot = shape.reduce((a, b) => a + b, 0);
  const big = { SP: 38000, CPC: 14500 };
  const yoy = q => { const h = f => shape.map(v => row(v / tot * big[q.brand], f)); const W = days(6).concat(TODAY);
    return { ok: true, day: q.day, ly: q.ly, lw: add(q.day, -7), asOf: new Date().toISOString(), now: h(1.12).slice(0, hourNow + 1), last: h(1), lastWeek: h(1.05),
      week: W.map(d => ({ t: d + 'T00:00', sales: big[q.brand] * 1.08, units: 1100, orders: 1000 })), ads: { at: NOW, types: ['Products', 'Brands', 'Display'], days: Object.fromEntries(W.concat(add(TODAY, -7)).map(d => [d, { impressions: 410000, clicks: 3900, spend: big[q.brand] * 0.13, orders: 420, sales: big[q.brand] * 0.41 }])) } }; };
  const range = q => { const D = [], L = []; for (let d = q.from; d <= q.to; d = add(d, 1)) { D.push(d); L.push(add(d, -Number(q.shift))); } const g = (l, f) => Object.fromEntries(l.map(d => [d, row(big[q.brand], f)])); return { ok: true, dates: D, lyDates: L, now: g(D.filter(d => d <= TODAY), 1.1), last: g(L, 1) }; };
  const hist = () => { const H = {}, A = {}; B.forEach(b => { H[b] = {}; A[b] = {}; for (let d = add(TODAY, -800); d <= YEST; d = add(d, 1)) { const w = 0.85 + ((Number(d.replace(/-/g, '')) * 7) % 31) / 100, v = big[b] * w * (d > add(TODAY, -365) ? 1.1 : 1); H[b][d] = [r2(v), Math.round(v / 34), Math.round(v / 37)]; if (d > add(TODAY, -90)) A[b][d] = [400000, 3800, r2(v * 0.13), 400, r2(v * 0.4)]; } }); return { ok: true, through: YEST, d: H, ads: A }; };
  const answer = q => (q.route === 'daypart:get' ? { ok: true, hourly: {}, sched: {} } : q.route === 'daypart:orders' ? orders(q) : q.route === 'stock:get' ? Object.assign({ ok: true, brand: q.brand, n: 1 }, STK[q.brand])
    : q.live === 'yoy' ? yoy(q) : q.live === 'range' ? range(q) : q.live === 'hist' ? hist(q) : undefined);
  const boot = "window.SELLORA_BACKEND = { newBackendUrl: location.origin, routes: { 'daypart:get': 'new', 'daypart:orders': 'new', 'stock:get': 'new' } };";
  return { STORE, answer, boot };
};
