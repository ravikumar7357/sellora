/* Made-up figures for Parent Performance in a real browser (tests/sellora-plr-chrome-test.js, Vansh's own helper, 21 Dec 2026).
 * Built on the Variation Insights harness (tests/sellora-variation-harness.js: the page, the stand-in backend, the in-memory Firebase);
 * this file only adds a bigger catalogue: `parents` parents per brand, each with `kids` sizes, and every store the page reads:
 *   the backend: the catalogue (sales:cat), the nightly caches weekly · adsAsin · adsAsinDay · sessions · dailyAsin, the monthly orders
 *   (sales:chunk) and the monthly ad reports (ads:ppcRange → ppcStatus → ppcFetch);
 *   Firebase: Listing Health (health/{b} + healthrows), the saved stock (stock/{b}), the parent names, the Deal Calendar's photos,
 *   the BSR snapshots, and PPC & Organic's weekly store (audit/weekly + weeklyrows: what the OLD page read, for the "before" timing);
 *   (21 Dec 2026) the Deal Calendar's deals (a Lightning Deal, a coupon, a 7-day deal on a size) and a stand-in change log (the routes
 *   chlog:list, POST chlog:add · edit · delete: kept in memory here; CHLOG.missing = true answers "not set up yet").
 * Nothing here talks to Amazon, Supabase, Firebase or Claude. */
'use strict';
const pad = n => String(n).padStart(2, '0');
const ptToday = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const add = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const sunday = iso => add(iso, -new Date(iso + 'T00:00:00Z').getUTCDay());
const TODAY = ptToday(), YEST = add(TODAY, -1), THIS_WK = sunday(TODAY);
const WEEKS = Array.from({ length: 26 }, (_, i) => add(THIS_WK, -7 * (25 - i)));     // the last one is still running
const LAST = WEEKS[24], PREV = WEEKS[23];
const NOW = new Date(Date.now() - 2 * 3600e3).toISOString();
const FIRST_DAY = add(TODAY, -800);
const DAYS = []; for (let d = FIRST_DAY; d <= YEST; d = add(d, 1)) DAYS.push(d);
const SIZES = ['60x84', '60x102', '60x120', '70 Round', '90 Round', '52x52'];
const COLOURS = ['sage green', 'navy blue', 'red', 'ivory', 'mustard yellow', 'blush pink', 'olive green', 'taupe'];
const PIX = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#9ab"/></svg>');

/** The catalogue: [{ b, parent, name, kids: [{ sku, asin, color, size, sub, s (sales a day), u (units a day), ad: bool, stock }] }]. */
function makeParents(o) {
  const per = o.parents || 40, nk = o.kids || 4, out = [];
  ['SP', 'CPC'].forEach((b, bi) => {
    for (let i = 0; i < per; i++) {
      const id = (b === 'SP' ? 'PR' : 'PC') + String(i).padStart(5, '0') + 'X';
      const color = COLOURS[i % COLOURS.length], sub = bi ? 'Piping Throw Pillow Cover' : 'Rectangle Tablecloth';
      const big = Math.max(1, 60 - i);                               // the first parents sell the most
      const kids = Array.from({ length: nk }, (_, k) => ({
        sku: `${b}-${i}-${k}`, asin: (b === 'SP' ? 'BR' : 'BC') + String(i).padStart(5, '0') + String(k).padStart(2, '0') + 'K',
        color, size: SIZES[k % SIZES.length], sub,
        u: Math.round(big * (k + 1) / 10 * 10) / 10, price: 20 + k * 5,
        pi: i, ad: i % 3 !== 2, hot: i % 8 === 5, stock: i % 7 === 0 ? 0 : i % 5 === 1 ? 8 + k : 400 + 90 * k + i * 3,
      }));
      out.push({ b, parent: id, name: `${bi ? 'CPC' : 'Ridhi'} ${color} ${bi ? 'pillow' : 'tablecloth'} ${i}`, kids });
    }
  });
  return out;
}
const dayFig = (k, day) => { const u = k.u * (day >= add(TODAY, -40) ? 1 : 0.9); return [u, Math.round(u * k.price * 100) / 100]; };
const sumDays = (k, from, to) => { let u = 0, s = 0; for (let d = from; d <= to; d = add(d, 1)) { if (d > YEST) break; const f = dayFig(k, d); u += f[0]; s += f[1]; } return [u, s]; };
// ad spend 12% of sales (60% for the "hot" parents: Spend too high), ad sales 42% of sales
const adOf = (k, s) => (k.ad ? [Math.round(s * 9), Math.round(s / 6), Math.round(s * (k.hot ? 0.6 : 0.12) * 100) / 100, Math.max(0, Math.round(s / 90)), Math.round(s * 0.42 * 100) / 100] : null);

function build(o) {
  const PS = makeParents(o || {});
  const kidsOf = b => PS.filter(p => p.b === b).flatMap(p => p.kids.map(k => Object.assign({ parent: p.parent }, k)));
  const byB = fn => Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(kidsOf(b).map(k => [k.asin, fn(k)]).filter(x => x[1]))]));
  const doneWeeks = WEEKS.filter(w => add(w, 6) <= YEST);
  const CACHE = {
    weekly: { at: NOW, check: { bad: [] }, rows: byB(k => Object.fromEntries(WEEKS.filter(w => w <= YEST).map(w => [w, sumDays(k, w, add(w, 6))]))) },
    // ads: in the last week every 10th parent (from the 2nd) spent 15% more, every 10th (from the 4th) half (the Week by week tints)
    adsAsin: { at: NOW, d: byB(k => (k.ad ? Object.fromEntries(doneWeeks.slice(-13).map(w => { const a = adOf(k, sumDays(k, w, add(w, 6))[1]), f = w !== LAST ? 1 : k.pi % 10 === 1 ? 1.15 : k.pi % 10 === 3 ? 0.5 : 1; a[2] = Math.round(a[2] * f * 100) / 100; return [w, a]; })) : null)) },
    // sessions: every 6th parent (from the 4th) lost 70% of its traffic in the last complete week (Traffic drop)
    sessions: { at: NOW, d: byB(k => Object.fromEntries(doneWeeks.map(w => { const f = w === LAST && k.pi % 6 === 3 ? 0.3 : 1; return [w, [Math.round(k.u * 7 * 12 * f), Math.round(k.u * 7 * 18 * f), 90]]; }))) },
    dailyAsin: { at: NOW, from: add(YEST, -44), d: byB(k => Object.fromEntries(DAYS.slice(-45).map(d => [d, dayFig(k, d)]))) },
    adsAsinDay: { at: NOW, from: add(YEST, -59), d: byB(k => (k.ad ? Object.fromEntries(DAYS.slice(-60).map(d => [d, adOf(k, dayFig(k, d)[1])])) : null)) },
    daily: { at: NOW, d: { SP: {}, CPC: {} } },
  };
  const CAT = b => Object.fromEntries(kidsOf(b).map(k => [k.sku, { asin: k.asin, color: k.color, size: k.size, subcat: k.sub }]));
  const MONTHS = [...new Set(DAYS.map(d => d.slice(0, 7)))];
  const chunkOf = b => Object.fromEntries(kidsOf(b).map(k => [k.sku, Object.fromEntries(MONTHS.map(m => { const from = m + '-01'; const to = add(add(from, 32).slice(0, 7) + '-01', -1); return [m, sumDays(k, from < FIRST_DAY ? FIRST_DAY : from, to)]; }))]));
  const adMonth = (b, start, end) => Object.fromEntries(kidsOf(b).filter(k => k.ad).map(k => [k.asin, adOf(k, sumDays(k, start, end)[1])]));
  // the change log's stand-in (backend/src/modules/changelog: the same answers, kept in memory)
  const CHLOG = { missing: false, n: 0, rows: [{ id: 'c0', brand: 'CPC', asin: 'PC00002X', parent_asin: 'PC00002X', change_date: add(LAST, -14), change_type: 'Title', what: 'Shorter title',
    why: 'More clicks on mobile', status: 'Done', notes: null, created_by: 'vansh@example.com', created_at: NOW, updated_at: NOW }] };
  const NOT_SET_UP = { ok: false, setup: false, error: 'Change log not set up yet: migration 0012_change_log.sql has not been run on Supabase.' };
  const chlog = (route, body) => {
    if (CHLOG.missing) return NOT_SET_UP;
    const b = body || {};
    if (route === 'chlog:list') return { ok: true, rows: CHLOG.rows.slice() };
    if (route === 'chlog:add') { const row = Object.assign({ id: 'c' + (++CHLOG.n), created_by: 'vansh@example.com', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }, b.change); CHLOG.rows.unshift(row); return { ok: true, row }; }
    if (route === 'chlog:edit') { const r = CHLOG.rows.find(x => x.id === b.id); if (!r) return { ok: false, error: 'No change with that id (it may have been deleted).' }; Object.assign(r, b.change); return { ok: true, row: r }; }
    if (route === 'chlog:delete') { const n = CHLOG.rows.length; CHLOG.rows = CHLOG.rows.filter(x => x.id !== b.id); return n === CHLOG.rows.length ? { ok: false, error: 'No change with that id (it may have been deleted).' } : { ok: true, id: b.id }; }
    return undefined;
  };
  const backend = (q, body) => {
    if (q.route && /^chlog:/.test(q.route)) return chlog(q.route, body);
    if (q.cache) return CACHE[q.cache] ? { ok: true, data: CACHE[q.cache] } : undefined;
    if (q.sales === 'cat') return { ok: true, map: CAT(q.brand) };
    if (q.sales === 'chunk') return { ok: true, lastRow: 1000, read: 1000, d: chunkOf(q.book === '1' ? 'CPC' : 'SP'), next: 0, done: true };
    if (q.ads === 'ppcRange') return { ok: true, reportId: 'r|' + q.brand + '|' + q.start + '|' + q.end };
    if (q.ads === 'ppcStatus') return { ok: true, status: 'COMPLETED', ready: true };
    if (q.ads === 'ppcFetch') { const [, b, s, e] = String(q.id).split('|'); return { ok: true, asins: adMonth(b, s, e) }; }
    return undefined;
  };
  const at = { seconds: Math.floor(Date.now() / 1000) - 3 * 3600 };
  const docs = {};
  ['SP', 'CPC'].forEach(b => {
    const ps = PS.filter(p => p.b === b);
    docs['health/' + b] = { chunks: 1, at, parentNames: Object.fromEntries(ps.map(p => [p.parent, p.name])) };
    docs['healthrows/' + b + '_0'] = { r: ps.flatMap(p => p.kids.map(k => ({ s: k.sku, i: k.asin, p: p.parent, n: p.name + ' ' + k.size, q: k.stock, st: 'Active', od: '2025-03-01' }))) };
    docs['stock/' + b] = { m: Object.fromEntries(ps.flatMap(p => p.kids.map(k => [k.sku, k.stock]))), at };
    docs['parentnames/' + b] = { n: {} };
    docs['bsr/' + b] = { weeks: [PREV, LAST] };
    docs[`bsrweeks/${b}__${PREV}`] = { r: Object.fromEntries(ps.map((p, i) => [p.parent, { rank: 1000 + i * 40, cat: 'Home & Kitchen', sub: 100 + i * 4, subCat: 'Tablecloths' }])) };
    docs[`bsrweeks/${b}__${LAST}`] = { r: Object.fromEntries(ps.map((p, i) => [p.parent, { rank: 1000 + i * 40, cat: 'Home & Kitchen', sub: i % 5 ? 100 + i * 4 : 400 + i * 4, subCat: 'Tablecloths' }])) };
  });
  // the Deal Calendar: a Lightning Deal on the top Ridhi parent in the last complete week, a coupon on the next one the week before,
  // and a 7-day deal on one of its sizes (the HDA list) in the last week
  docs['audit/deals'] = { imgs: Object.fromEntries(PS.map(p => [p.parent, PIX])), entries: [], events: {},
    plan: { ['PR00000X|' + LAST]: { t: 'LIGHTNING', v: 20 }, ['PR00001X|' + PREV]: { t: 'COUPON', v: 10 } },
    hda: [{ id: 'h1', asin: 'BR0000101K', parent: 'PR00001X', brand: 'SP', t: 'DEAL', v: 30, s: LAST, e: add(LAST, 6), by: 'vansh@example.com', note: '' }] };
  // PPC & Organic's weekly store: what the OLD page was built from
  const wrows = {};
  PS.forEach(p => p.kids.forEach(k => {
    wrows[k.asin] = { brand: p.b, weeks: Object.fromEntries(doneWeeks.map(w => { const [u, s] = sumDays(k, w, add(w, 6)); const a = adOf(k, s); const c = { rev: s, u, sessions: Math.round(k.u * 7 * 12), pv: Math.round(k.u * 7 * 18) }; if (a) c.spend = a[2]; return [w, c]; })) };
  }));
  docs['audit/weekly'] = { chunks: 1, weeks: doneWeeks, at: NOW, adAt: NOW, nAt: { weekly: NOW, adsAsin: NOW, sessions: NOW }, doneWeeks: {}, pending: [], adDone: {}, check: null };
  docs['weeklyrows/0'] = { r: wrows };
  return { PS, CACHE, CAT, CHLOG, backend, docs, TODAY, YEST, WEEKS, LAST, PREV, add, sunday, sumDays, dayFig, adOf };
}

module.exports = { build, add, sunday, TODAY, YEST, WEEKS, LAST, PREV };
