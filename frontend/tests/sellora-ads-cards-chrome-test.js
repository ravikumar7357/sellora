/* OUR OWN TEST (never touched by the sync): THE NEW ADVERTISING CARDS (step 9 of the 22 Dec 2026 plan, PR 9), in a real browser (headless
 * Chrome). The stand-ins are in tests/sellora-ads-harness.js; the sums are checked in tests/ads-cards-test.js. In light and in dark:
 *   OVERVIEW   Sales by day beside Do first, Ad types, the ACoS box on its line, More charts folded and drawn when opened; Amazon's clock
 *   CALENDAR   "Your own dates" opens it; a day clicked, days dragged over, the keyboard; Live vs Last Year picks one day
 *   PAGES      Campaigns' ACoS column, Product Performance's sales bar and its dates, Word patterns' small terms, PPC History's results
 * and: every word 12 px or more and readable (4.5:1), nothing cut off, no page wider than its window from 1440 to 390 px, no error.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-cards-chrome-test.js */
'use strict';
const { canRun, start, sleep, add, DAILY, ADS, CACHE, TODAY, YEST } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- made-up figures ---------------- */
const BRANDS = ['SP', 'CPC'], r2 = v => Math.round(v * 100) / 100;
const usd = v => '$' + Math.round(v).toLocaleString('en-US');
const biz = Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(Object.entries(DAILY[b]).map(([d, v]) => [d, [v[0], v[1], v[2], v[1] * 25, v[1] * 33]]))]));
// campaigns, terms and stock with something to do for Today: a dear one, a cheap one, one that never sold, and napkins out of stock
{
  const G = CACHE.adGroup.d.SP, E = CACHE.adEntities.d.SP, S = CACHE.stSettled.d.SP, lists = [...new Set([CACHE.targeting.d.SP.rows, CACHE.tgtSettled.d.SP.rows])];
  const camp = (cid, ag, name, sku, a, o, s, sp, c) => {
    G.rows.push({ ag, cid, a, sku, s, sp, c, o, i: c * 20, st: 'E' });
    G.groups[ag] = { a: [a] };
    [G.names, S.names, CACHE.targeting.d.SP.names, CACHE.tgtSettled.d.SP.names].forEach(n => { n[cid] = name; n[ag] = name; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
    E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
  };
  camp('c5', 'a5', 'SP - Runner - Exact', 'RUN-01', 'B0RUNNER01', 40, 900, 800, 700);
  camp('c6', 'a6', 'SP - Runner - Best sellers', 'RUN-01', 'B0RUNNER01', 90, 4000, 240, 900);
  camp('c7', 'a7', 'SP - Runner - Test', 'RUN-01', 'B0RUNNER01', 0, 0, 130, 300);
  const term = (t, cid, ag, c, sp, o, s) => ({ t, cid, ag, c, sp, o, s, i: c * 20, kw: 'long table runner', mt: 'EXACT' });
  S.rows.push(term('long table runner', 'c5', 'a5', 700, 800, 40, 900), term('table runner 72 inch', 'c6', 'a6', 900, 240, 90, 4000), term('dog runner', 'c5', 'a5', 90, 45, 0, 0));
  const kw = (ag, cid, t, c, sp, o, s) => ({ t, mt: 'EXACT', ag, cid, c, sp, o, s });
  lists.forEach(l => l.push(kw('a5', 'c5', 'long table runner', 700, 800, 40, 900), kw('a6', 'c6', 'table runner 72 inch', 900, 240, 90, 4000)));
  E.kw.push(['k5', 'a5', 'c5', 'long table runner', 'EXACT', 1.2, 'ENABLED', 0], ['k6', 'a6', 'c6', 'table runner 72 inch', 'EXACT', 0.4, 'ENABLED', 0]);
}
// a day's ads by type: four fifths Sponsored Products, the rest Sponsored Brands, no Display
const part = (v, k) => [Math.round(v[0] * k), Math.round(v[1] * k), r2(v[2] * k), r2(v[4] * (k > 0.5 ? 0.86 : 0.14)), Math.round(v[3] * k)];
const byType = Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(Object.entries(ADS[b]).map(([d, v]) => [d, { sp: part(v, 0.8), sb: part(v, 0.2) }]))]));
CACHE.stSettled.d.SP = Object.assign({}, CACHE.stSettled.d.SP, { dropped: 132205, dropSpend: 260, grams: [['runner', 400, 520, 61, 0, 0, [['c1', 40]]], ['plastic', 160, 190, 44, 0, 0, [['c2', 30]]], ['linen', 90, 110, 21, 0, 0, [['c2', 12]]], ['tablecloth', 60, 80, 12, 0, 0, [['c2', 9]]]] });
CACHE.stSettled.d.CPC = Object.assign({}, CACHE.stSettled.d.CPC, { dropped: 48100, dropSpend: 140, grams: [['pillow', 310, 420, 52, 0, 0, [['c1p', 30]]], ['navy', 70, 90, 17, 0, 0, [['c1p', 9]]]] });
// each product's ads by day (Product Performance): a third of its sales came through ads, for 11 cents a dollar sold
CACHE.adsAsinDay = { at: CACHE.dailyAsin.at, d: Object.fromEntries(BRANDS.map(b => [b, Object.fromEntries(Object.entries(CACHE.dailyAsin.d[b]).map(([a, days]) => [a, Object.fromEntries(Object.entries(days).map(([d, [u, s]]) => [d, [u * 40, u * 2, r2(s * 0.11), Math.round(u / 3), r2(s * 0.33)]]))]))])) };
// every campaign's days, as the nightly save has them, and nine changes of the last weeks
const FROM = add(YEST, -92), DAY0 = add(YEST, -36);
const CD = { c1: [[50, 60, 5, 120], [35, 50, 5, 120]], c2: [[40, 50, 5, 130], [60, 60, 4, 100]], c3: [[40, 50, 4, 120], [41, 50, 4, 121]], c4: [[1, 1, 0, 0], [1, 1, 0, 0]], rest: [[900, 1000, 90, 3000], [900, 1000, 90, 3000]] };
CACHE.adCampDays = { v: 1, at: CACHE.daily.at, d: { SP: { at: '', from: FROM, to: YEST, low: FROM, cp: Object.fromEntries(Object.entries(CD).map(([c, [b, a]]) => [c, [c, Array.from({ length: 93 }, (_, i) => [i].concat(add(FROM, i) <= DAY0 ? b : a))]])) } } };
const at = (d, h) => Date.parse(`${d}T${h || '20'}:00:00Z`);
const change = (id, cid, cn, d, o) => ['adsActions/' + id, Object.assign({ v: 1, brand: 'SP', kind: 'bid', cid, cn, ag: 'a1', agn: 'Runner broad', term: 'table runner ' + id, what: 'Bid $0.90 → $0.75', bid: { from: 0.9, to: 0.75 }, status: 'done', at: at(d, '10'), up: at(d),
  exportedAt: at(d), doneAt: at(d, '23'), byEmail: 'tester@example.com', by: 'Tester' }, o)];
const STORE = Object.fromEntries([change('w1', 'c1', 'SP - Runner - Broad', DAY0), change('w2', 'c1', 'SP - Runner - Broad', DAY0), change('w3', 'c2', 'SP - Napkins - Auto', DAY0), change('w4', 'c3', 'SP - Runner - Phrase', DAY0),
  change('w5', 'c4', 'SP - Placemat - Launch', DAY0), change('w6', 'c1', 'SP - Runner - Broad', add(TODAY, -3)), change('w7', 'c2', 'SP - Napkins - Auto', add(TODAY, -6)), change('w8', 'c2', 'SP - Napkins - Auto', add(TODAY, -2), { status: 'review', exportedAt: 0, doneAt: 0 })]);

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, txt, click, shot, size, theme, open, send, MODE, errs } = H;
  const at = new Date().toISOString();
  MODE.store = Object.assign({ 'stock/SP': { m: { 'RUN-01': 9000, 'NAP-01': 0, 'MAT-01': 400 }, rsv: { 'RUN-01': [0, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 5000, 'CPC-OLIVE-18': 600 }, rsv: {}, at },
    'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 } }, STORE);
  MODE.lists = true;
  MODE.answer = q => (q.cache === 'matchBiz' ? { ok: true, data: { at: CACHE.daily.at, d: biz } } : q.cache === 'matchAds' ? { ok: true, data: { at: CACHE.daily.at, d: byType } } : undefined);
  await H.fresh();
  await send('Page.navigate', { url: H.BASE + '/#trends' });
  await H.signedIn();

  // what is wrong with the words under a selector: under 12 px, or too pale
  const pale = async sel => (await H.measure(sel)).filter(x => x.size < 12 || (x.ratio != null && x.ratio < x.need)).map(x => [x.text, x.sel, x.size, x.ratio, x.color, x.bg]).slice(0, 5);
  // how far the page is wider than its window, and which of these parts hold words that are cut
  const fits = sels => ev(`(() => { const W = document.documentElement; return { wide: W.scrollWidth - W.clientWidth, cut: ${JSON.stringify(sels)}.flatMap(s => [...document.querySelectorAll(s)]).filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map(e => (e.id || e.className) + ': ' + e.textContent.trim().slice(0, 40)).slice(0, 5) }; })()`);
  const mid = sel => ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const mouse = (type, p, b) => send('Input.dispatchMouseEvent', Object.assign({ type, x: p.x, y: p.y }, b ? { button: 'left', buttons: 1, clickCount: 1 } : {}));
  const drag = async (a, z) => { const p = await mid(a), q = await mid(z); await mouse('mouseMoved', p); await mouse('mousePressed', p, true); for (let i = 1; i <= 6; i++) { await mouse('mouseMoved', { x: p.x + (q.x - p.x) * i / 6, y: p.y + (q.y - p.y) * i / 6 }, true); await sleep(30); } await mouse('mouseReleased', q, true); await sleep(500); };
  const press = async k => { const code = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Enter: 13, Escape: 27 }[k.key], x = { key: k.key, code: k.key, windowsVirtualKeyCode: code, modifiers: k.shift ? 8 : 0 }; await send('Input.dispatchKeyEvent', Object.assign({ type: k.key === 'Enter' ? 'keyDown' : 'rawKeyDown', text: k.key === 'Enter' ? '\r' : undefined }, x)); await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, x)); await sleep(80); };
  // each part on its own: one that stops does not hide what the others say
  const part = async (name, fn) => { console.log(`== ${name} ==`); try { await fn(); } catch (e) { fail++; console.log(`  FAIL ${name}: stopped — ` + String((e && e.stack) || e).slice(0, 500)); } };
  const drawn = () => until(`!!document.querySelector('#tDaysPlot svg') && !!document.querySelector('#tFirst .ovf-a[href]') && !!document.querySelector('#tTypes .ovt') && !document.querySelector('#paneTrends .adl')`, 30000, 'the new cards of the Overview')
    .catch(async e => { console.log('  (' + e.message + ': ' + await ev(`JSON.stringify(['tDays', 'tFirst', 'tTypes'].map(i => [i, document.getElementById(i).className, document.getElementById(i).textContent.replace(/\\s+/g, ' ').slice(0, 160)]).concat([['adl', !!document.querySelector('#paneTrends .adl')]]))`)
      + ' ' + await Hm(`JSON.stringify({ asked: OVC.asked, state: ADSX.state().st, list: ADSH.list().map(x => [x.id, x.st]), ads: !!(T_MATCH.ads && T_MATCH.ads.d) })`) + ')'); });

  await part('the Overview', async () => {
  await drawn();
  await Hm(`tRangePick('7')`);
  await sleep(900);
  const row = await ev(`(() => { const r = id => { const b = document.getElementById(id).getBoundingClientRect(); return { top: Math.round(b.top), left: Math.round(b.left), w: Math.round(b.width), h: Math.round(b.height) }; }; return { days: r('tDays'), first: r('tFirst'), types: r('tTypes'), side: r('tSide') }; })()`);
  ok('Sales by day stands beside Do first, level and equally high; Side by side, then Ad types, under them', row.days.top === row.first.top && row.days.h === row.first.h && row.first.left > row.days.left + row.days.w && row.days.w > row.first.w && row.side.top > row.days.top && row.types.top > row.side.top, row);
  const plot = await ev(`(() => { const s = document.querySelector('#tDaysPlot svg'), n = c => s.querySelectorAll(c).length, col = c => getComputedStyle(s.querySelector(c)).fill; return { w: Math.round(s.getBoundingClientRect().width), ad: n('.ovc-b.is-ad'), rest: n('.ovc-b.is-rest'), dots: n('.ovc-dot'), lit: n('.ovc-lit'), cols: [col('.is-ad'), col('.is-rest'), getComputedStyle(s.querySelector('.ovc-sp')).stroke] }; })()`);
  ok('14 days, each in two parts, the ad spend over them, the 7 days picked lit; three colours, all different', plot.ad === 14 && plot.rest === 14 && plot.dots === 14 && plot.lit === 7 && new Set(plot.cols).size === 3 && !plot.cols.some(c => /none|rgba\(0, 0, 0, 0\)/.test(c)), plot);
  const over = await mid('#tDaysPlot svg');
  await ev(`document.getElementById('tDays').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  await mouse('mouseMoved', await mid('#tDaysPlot svg'));
  await sleep(300);
  const tip = await ev(`(() => { const t = document.querySelector('#tDaysPlot .ck-tip:not([hidden])'); return t ? t.textContent.replace(/\\s+/g, ' ') : ''; })()`);
  ok('the mouse on a day: its sales through ads and without, the ad spend, all sales', /Through ads.*\$[\d,]+.*Without ads.*\$[\d,]+.*Ad spend.*\$[\d,]+.*All sales.*\$[\d,]+/.test(tip), [tip, over]);
  const T = await ev(`[...document.querySelectorAll('#tTypes tbody tr')].map(r => [...r.children].map(c => c.textContent.replace(/\\s+/g, ' ').trim()))`);
  const spend = k => { let t = 0; for (let d = add(YEST, -6); d <= YEST; d = add(d, 1)) BRANDS.forEach(b => { t += (k === 'all' ? byType[b][d].sp[2] + byType[b][d].sb[2] : byType[b][d][k][2]); }); return t; };
  ok('Ad types: the 7 days\' spend of each, Display "not used", all three added up', T.length === 4 && T[0][1].startsWith(usd(spend('sp'))) && T[1][1].startsWith(usd(spend('sb'))) && /not used/.test(T[2][4]) && T[3][1].startsWith(usd(spend('all'))), T);
  ok('the ACoS box on its line, the good range marked and named under it', await ev(`(() => { const b = document.querySelector('#tBoxes [data-k="acos"] .ac-r'); return !!b && b.getBoundingClientRect().width > 60 && [...b.querySelectorAll('small')].map(x => x.textContent).join() === '25 to 35%'; })()`));
  const first = await ev(`(() => { const a = [...document.querySelectorAll('#tFirst .ovf-a')]; return { n: a.length, t: a.map(x => x.querySelector('b').textContent + ' ' + x.querySelector('.ovf-v').textContent), to: a.map(x => x.getAttribute('href')) }; })()`);
  ok('Do first: up to four actions, each with a number, all leading to Today', first.n >= 2 && first.n <= 4 && first.t.every(x => /\d/.test(x)) && first.to.every(h => /today/.test(h)), first);
  ok('the older charts are folded', await ev(`!document.getElementById('tMore').open && !document.getElementById('tCharts').checkVisibility({ contentVisibilityAuto: true }) && document.getElementById('tMore').getBoundingClientRect().height < 80`));
  await click('#tMore > summary');
  await sleep(900);
  ok('…and drawn as wide as their cards once the fold is open', await ev(`(() => { const s = [...document.querySelectorAll('#tCharts svg, #tBars svg')].filter(x => x.getClientRects().length); return s.length >= 2 && s.every(x => x.getBoundingClientRect().width > 300); })()`), await ev(`[...document.querySelectorAll('#tMore svg')].map(x => Math.round(x.getBoundingClientRect().width))`));
  await click('#tMore > summary');
  // the brand pill and the clock
  await click('#paneTrends .sx-bpill [data-b="SP"]');
  await sleep(900);
  ok('Ridhi on the pill: the page is that brand\'s', await ev(`document.getElementById('tBrand').value === 'SP' && document.querySelector('#paneTrends .sx-bpill [data-b="SP"]').getAttribute('aria-pressed') === 'true'`) && (await txt('#tTypes tbody tr td')).startsWith(usd((() => { let t = 0; for (let d = add(YEST, -6); d <= YEST; d = add(d, 1)) t += byType.SP[d].sp[2]; return t; })())), await txt('#tTypes tbody tr td'));
  await click('#paneTrends .sx-bpill [data-b="ALL"]');
  await sleep(700);
  const PT = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', day: 'numeric', hour: 'numeric' }).formatToParts(new Date()).reduce((o, p) => Object.assign(o, { [p.type]: p.value }), {});
  const clk = await txt('.sx-clk');
  ok(`Amazon's clock by the title: its day and time ("${clk}")`, new RegExp(`^Amazon time ?${PT.weekday} ${PT.day} \\w{3}, ?${PT.hour}:\\d\\d [ap]m$`).test(clk || ''), clk);
  await click('.sx-clk');
  await sleep(200);
  ok('…pressed, it says India\'s time, which day "yesterday" is, and when Amazon\'s next day starts', /Amazon now.*India now.*"Yesterday" on these pages.*next day starts, in India.*1[23]?:30 [ap]m/.test((await txt('.sx-clk-pop')) || ''), await txt('.sx-clk-pop'));
  await shot('cards-clock');
  await press({ key: 'Escape' });
  await ev('window.scrollTo(0, 0)');
  for (const th of ['light', 'dark']) {
    await theme(th);
    for (const sel of ['#tDaysRow', '#tTypes', '.sx-bpill', '.sx-hdr', '#tMore > summary']) { const p = await pale(sel); ok(`${th}: ${sel} can be read`, !p.length, p); }
    await ev('window.scrollTo(0, 0)');
    await shot('cards-overview-' + th, true);
  }
  await theme('light');
  for (const w of [1440, 1280, 1100, 768, 390]) {
    await size(w, 900, w < 500);
    await sleep(500);
    const f = await fits(['#tDays', '#tFirst', '.ovf-t b', '.sx-bpill', '.sx-clk', '#tBoxes .adx-box']);
    ok(`Overview at ${w} px: no wider than the window, nothing cut off`, f.wide <= 1 && !f.cut.length, f);
    const hd = await ev(`(() => { const c = document.querySelector('.sx-hdr').getBoundingClientRect(), k = document.querySelector('.sx-clk').getClientRects()[0], b = [...document.querySelectorAll('.topbar button, .topbar a')].filter(x => x.getClientRects().length && !x.closest('.sx-hdr') && x.getBoundingClientRect().left > c.left).map(x => Math.round(x.getBoundingClientRect().left)); return { clock: !!k, end: Math.round(k ? k.right : c.right), next: Math.min(...b) }; })()`);
    ok(`…the clock ${w < 620 ? 'is not on a phone' : 'is beside the title'}, nothing in the header over anything else`, hd.clock === (w >= 620) && hd.end <= hd.next, hd);
    if (w === 390) { await ev(`document.getElementById('tDays').scrollIntoView({ block: 'start' })`); await sleep(300); await shot('cards-overview-390'); }
  }
  await size(1440, 900);
  await sleep(300);
  });

  await part('the calendar', async () => {
  await ev('window.scrollTo(0, 0)');
  await click('#paneTrends .sx-dates .sx-dmore-btn');
  await sleep(200);
  await ev(`[...document.querySelectorAll('#paneTrends .sx-dmore-list button')].find(b => b.textContent.startsWith('Your own dates')).click()`);
  await until(`!!document.querySelector('#tCustom .acal-pop:not([hidden]) .acal-d')`, 5000, 'the calendar');
  await sleep(400);
  const cal = await ev(`(() => { const p = document.querySelector('#tCustom .acal-pop'), r = p.getBoundingClientRect(), d = [...p.querySelectorAll('.acal-d')]; return { n: d.length, off: d.filter(x => x.disabled).length, in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, shades: new Set(d.filter(x => !x.disabled).map(x => getComputedStyle(x).backgroundColor)).size, h: Math.round(d[0].getBoundingClientRect().height) }; })()`);
  ok('"Your own dates" opens the sales calendar: 13 weeks, whole on screen, the days shaded by their sales', cal.n === 91 && cal.in && cal.shades > 8, cal);
  const day = d => `#tCustom [data-acd="${d}"]`, A = add(YEST, -20), Z = add(YEST, -11);
  console.log('@@M ' + await ev(`JSON.stringify([...document.querySelectorAll('#tCustom .acal-pop, #tCustom .acal-pop tr, #tCustom .acal-pop th, #tCustom .acal-pop td, #tCustom .acal-w, #tCustom .acal-f, #tCustom .acal-key')].slice(0, 26).map(e => [e.tagName, e.className, Math.round(e.getBoundingClientRect().height), getComputedStyle(e).height, getComputedStyle(e).padding, getComputedStyle(e).lineHeight, getComputedStyle(e).borderSpacing]))`));
  await shot('cards-calendar');
  { const p = await pale('#tCustom .acal-pop'); ok('light: the calendar can be read', !p.length, p); }
  await theme('dark');
  { const p = await pale('#tCustom .acal-pop'); ok('dark: the calendar can be read', !p.length, p); await shot('cards-calendar-dark'); }
  await theme('light');
  await drag(day(Z), day(A));
  await sleep(700);
  const picked = await ev(`({ from: document.getElementById('tFrom').value, to: document.getElementById('tTo').value, open: !document.querySelector('#tCustom .acal-pop').hidden })`);
  ok('ten days dragged over, from the last to the first: both dates filled in order, the calendar shut', picked.from === A && picked.to === Z && !picked.open, [picked, A, Z]);
  ok('…and the page shows them', new RegExp(`^${Number(A.slice(8))}( \\w{3})? to ${Number(Z.slice(8))} `).test(await txt('#tWhen')), await txt('#tWhen'));
  await click('#tCustom .acal-btn');
  await sleep(300);
  await press({ key: 'ArrowLeft' });
  await press({ key: 'ArrowUp' });
  await press({ key: 'Enter' });
  await sleep(700);
  const kb = await ev(`[document.getElementById('tFrom').value, document.getElementById('tTo').value]`);
  ok('the keyboard: from the last day picked, one day back and one week up, Enter: that day alone', kb[0] === add(Z, -8) && kb[1] === kb[0], kb);
  await click('#tCustom .acal-btn');
  await sleep(200);
  await press({ key: 'Escape' });
  ok('Escape shuts it', await ev(`document.querySelector('#tCustom .acal-pop').hidden`));
  await size(390, 844, true);
  await sleep(400);
  await ev(`document.querySelector('#tCustom .acal-btn').click()`);
  await sleep(300);
  ok('at 390 px the calendar is inside the window', await ev(`(() => { const r = document.querySelector('#tCustom .acal-pop').getBoundingClientRect(); return r.left >= 0 && r.right <= document.documentElement.clientWidth + 1 && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1; })()`), await ev(`JSON.stringify(document.querySelector('#tCustom .acal-pop').getBoundingClientRect())`));
  await shot('cards-calendar-390');
  await size(1440, 900);
  await Hm(`tRangePick('y')`);
  });

  await part('Campaigns', async () => {
  await open('camp', 8000);
  await until(`!!document.querySelector('#campsTable .ac-cell')`, 15000, 'the ACoS column');
  const camp = await ev(`(() => { const c = [...document.querySelectorAll('#campsTable .ac-cell')].map(e => [e.querySelector('b').textContent, e.querySelector('.ac-w').textContent, Math.round(e.querySelector('.ac-t').getBoundingClientRect().width)]); return { c, head: (document.querySelector('#campsTable .camps-rng') || {}).textContent, tile: !!document.querySelector('.camps-tile.is-acos .ac-r.is-box') }; })()`);
  const word = t => { const v = parseFloat(t); return isNaN(v) ? 'No sales' : v > 35 ? 'High' : v < 25 ? 'Low' : 'In range'; };
  ok('each campaign\'s ACoS on a bar with its word; the range in the heading; the tile on its line', camp.c.length >= 3 && camp.c.every(([v, w, px]) => w === word(v) && px >= 40) && camp.head === 'good: 25 to 35%' && camp.tile, camp);
  const rows = await ev(`[...document.querySelectorAll('#campsTable tbody tr')].filter(r => r.querySelector('.ac-cell')).flatMap(r => { const h = r.getBoundingClientRect().height; return [...r.children].filter(c => Math.abs(c.getBoundingClientRect().height - h) > 1).map(c => [c.textContent.trim().slice(0, 30), c.getBoundingClientRect().height, h]); })`);
  ok('every cell as high as its row: one line under each campaign', !rows.length, rows);
  const seen = '#campsTable .ac-cell, #campsTable .camps-rng, .camps-tile.is-acos';   // (the table's own headings are not this step's)
  { const p = await pale(seen); ok('light: the ACoS column and its tile can be read', !p.length, p); }
  await shot('cards-campaigns');
  await theme('dark');
  { const p = await pale(seen); ok('dark: the ACoS column and its tile can be read', !p.length, p); }
  await theme('light');
  });

  await part('Product Performance', async () => {
  await open('ppcn', 8000);
  await until(`!!document.querySelector('#panePpcn .sb-b')`, 15000, 'the sales bars');
  const bars = await ev(`[...document.querySelectorAll('#panePpcn .sb-b')].map(e => { const b = e.getBoundingClientRect(), i = [...e.querySelectorAll('i')].map(x => x.getBoundingClientRect().width); return { w: Math.round(b.width), sum: Math.round(i.reduce((t, x) => t + x, 0)), parts: i.length, say: e.title }; })`);
  ok('every product\'s sales as a bar in two parts, the biggest seller\'s the longest, none past its cell', bars.length >= 2 && bars.some(b => Math.abs(b.sum - b.w) <= 1) && bars.every(b => b.sum <= b.w + 1 && /Through ads \$[\d,]+, without ads \$[\d,]+/.test(b.say)), bars);
  ok('its ACoS box on the line too', await ev(`!!document.querySelector('#panePpcn .px-kpis .ac-r.is-box, #panePpcn .ac-r.is-box')`));
  await ev(`document.querySelector('#panePpcn .sb-b').closest('table').scrollIntoView({ block: 'start' }); window.scrollBy(0, -180)`);
  await sleep(500);
  await shot('cards-products');
  await ev('window.scrollTo(0, 0)');
  await ev(`[...document.querySelectorAll('#panePpcn .sx-dates button, #panePpcn .sx-dmore-list button')].find(b => b.textContent.startsWith('Your own dates')).click()`);
  await until(`!!document.querySelector('#pxCal .acal-d')`, 5000, 'the calendar in Pick dates');
  await sleep(300);
  await drag(`#pxCal [data-acd="${add(YEST, -9)}"]`, `#pxCal [data-acd="${add(YEST, -5)}"]`);
  const px = await ev(`(() => { const r = document.querySelector('#panePpcn .px-dpop').getBoundingClientRect(); return { from: document.getElementById('pxFrom').value, to: document.getElementById('pxTo').value, in: r.left >= 0 && r.right <= innerWidth, says: document.querySelector('#panePpcn .px-dcmp').textContent.replace(/\\s+/g, ' ').trim() }; })()`);
  ok('Pick dates holds the calendar: five days dragged over fill the two boxes, and what they are compared with follows', px.from === add(YEST, -9) && px.to === add(YEST, -5) && px.in && px.says.length > 20, px);
  await shot('cards-products-dates');
  await click('#panePpcn [data-px="applydate"]');
  await sleep(900);
  ok('…Apply shows them', new RegExp(`${Number(add(YEST, -9).slice(8))}\\b.*${Number(add(YEST, -5).slice(8))}\\b`).test(await txt('#panePpcn .px-when .px-rlabel') || ''), await txt('#panePpcn .px-when .px-rlabel'));
  await ev('window.scrollTo(0, 0)');
  await sleep(400);
  await click('#panePpcn .sx-dates [data-pxdk="d7"]');
  await sleep(700);
  ok('…and "7 days" goes back to the newest week', new RegExp(`${Number(YEST.slice(8))}\\b`).test(await txt('#panePpcn .px-when .px-rlabel') || '') && await ev(`document.querySelector('#panePpcn .sx-dates [data-pxdk="d7"]').getAttribute('aria-pressed') === 'true'`), await txt('#panePpcn .px-when .px-rlabel'));
  });

  await part('Live vs Last Year: one day', async () => {
  await open('yoy', 8000);
  if (await ev(`!!document.querySelector('#yoyDayBox .acal-btn') && document.querySelector('#yoyDayBox .acal-btn').getClientRects().length > 0`)) {
    await click('#yoyDayBox .acal-btn');
    await sleep(300);
    await click(`#yoyDayBox [data-acd="${add(YEST, -8)}"]`);
    await sleep(500);
    ok('its calendar picks one day', await ev(`document.getElementById('yoyDay').value`) === add(YEST, -8), await ev(`document.getElementById('yoyDay').value`));
  } else ok('its calendar button is on the page', false, await ev(`document.getElementById('yoyDayBox').outerHTML.slice(0, 300)`));
  });

  await part('Word patterns: small search terms', async () => {
  await open('ngram', 8000);
  await until(`!!document.querySelector('#ngSmall .smt-w')`, 15000, 'the small terms');
  const smt = await ev(`({ t: document.querySelector('#ngSmall .smt-h').textContent.replace(/\\s+/g, ' ').trim(), w: [...document.querySelectorAll('#ngSmall .smt-g')].map(e => e.firstChild.textContent) })`);
  ok('what they cost together and the words that took the most, dearest first', /\$400/.test(smt.t) && /180,305 terms/.test(smt.t) && smt.w.slice(0, 3).join() === 'runner,pillow,plastic', smt);
  for (const th of ['light', 'dark']) { await theme(th); const p = await pale('#ngSmall'); ok(`${th}: the card can be read`, !p.length, p); await ev(`document.getElementById('ngSmall').scrollIntoView({ block: 'center' })`); await shot('cards-small-terms-' + th); }
  await theme('light');
  await click('#ngSmall .smt-w[data-g="plastic"]');
  await sleep(900);
  ok('a word opens its pattern in the table', await ev(`document.getElementById('ngFilter').value`) === 'plastic' && /plastic/.test(await txt('#ngTable tbody')), await txt('#ngTable tbody'));
  await Hm(`$('ngFilter').value = ''; $('ngBrand').value = 'ALL'; renderNg()`);
  });

  await part('PPC History: results of changes', async () => {
  await open('ppch', 8000);
  await until(`!!document.querySelector('#ppchRes .rsl-b')`, 15000, 'the results');
  const tiles = () => ev(`[...document.querySelectorAll('#ppchRes .rsl-b')].map(b => b.querySelector('b').textContent + ' ' + b.querySelector('span').textContent)`);
  ok('the counts', (await tiles()).join() === '2 Worked,1 No clear effect,1 Made worse,1 Too few clicks,2 Waiting', await tiles());
  const cut = await ev(`[...document.querySelectorAll('#panePpch .pkg .ppch-row .rsl-td')].map(e => { const c = e.closest('.tabulator-cell').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e); return [e.textContent.trim(), Math.round(r.getBoundingClientRect().right - c.right)]; })`);
  ok('each change\'s result whole in its column, though it came in after the table', cut.length === 8 && cut.every(x => x[1] <= 0), cut);
  await shot('cards-results');
  for (const th of ['light', 'dark']) { await theme(th); const p = (await pale('#ppchRes')).concat(await pale('#panePpch .pkg')); ok(`${th}: the card and the table can be read`, !p.length, p); if (th === 'dark') await shot('cards-results-dark'); }
  await theme('light');
  await click('#ppchRes [data-rsl="worse"]');
  await sleep(400);
  const rowsNow = await ev(`[...document.querySelectorAll('#panePpch .pkg .ppch-row .rsl-td')].map(e => [e.textContent.replace(/\\s+/g, ' ').trim(), e.title])`);
  ok('a count pressed: those changes alone, the ACoS before and after, the ad sales in the tip', rowsNow.length === 1 && /^Made worse ?ACoS 31% to 60%$/.test(rowsNow[0][0]) && /Ad sales \$1,820 to \$1,400$/.test(rowsNow[0][1]), rowsNow);
  await click('#ppchRes [data-rsl="worse"]');
  await sleep(300);
  await ev(`document.querySelector('#ppchTable [data-open="w1"]').click()`);
  await sleep(400);
  const OPEN = '#panePpch .pkg .ppch-steps';
  ok('an opened change: both 14 days with every figure', /Lower ACoS, sales held.*Whole campaign.*14 days before.*\$700.*14 days after.*\$490/.test(await txt(OPEN + ' .rsl-more') || ''), await txt(OPEN));
  const tall = await ev(`(() => { const r = document.querySelector('${OPEN}'), l = r.querySelector('.ppch-tl'), n = r.nextElementSibling, b = r.getBoundingClientRect(); return { h: Math.round(b.height), list: Math.round(l.getBoundingClientRect().bottom - b.bottom), next: n ? Math.round(n.getBoundingClientRect().top - b.bottom) : 0, steps: l.children.length }; })()`);
  ok('…with its steps under it, one a line, all of it inside the row and the next row right after it', tall.h > 150 && tall.list <= 0 && Math.abs(tall.next) <= 1 && tall.steps >= 3, tall);
  { const p = await pale(OPEN); ok('…and it can be read', !p.length, p); }
  await ev(`document.querySelector('${OPEN}').scrollIntoView({ block: 'center' })`);
  await shot('cards-results-open');
  });

  await part('every width', async () => {
  for (const [tab, parts] of [['camp', ['.camps-tr', '.sx-bpill']], ['ppcn', ['.sx-bpill']], ['ngram', ['.smt-h', '.sx-bpill']], ['ppch', ['.rsl-b', '.sx-bpill']]]) {
    await size(1440, 900);
    await open(tab, 8000);
    const bad = [];
    for (const w of [1440, 1280, 1100, 768, 390]) { await size(w, 900, w < 500); await sleep(350); const f = await fits(parts); if (f.wide > 1 || f.cut.length) bad.push([w, f]); if (w === 390) await shot('cards-' + tab + '-390'); }
    ok(`${tab}: from 1440 to 390 px no wider than the window, nothing of the new cards cut off`, !bad.length, bad);
  }
  });
  await part('on a phone', async () => {
  await size(390, 844, true);
  const card = async (sel, name, w) => {
    await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'start' }); window.scrollBy(0, -150)`);
    await sleep(500);
    const m = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}), r = e.getBoundingClientRect(), W = document.documentElement.clientWidth; return { left: Math.round(r.left), right: Math.round(r.right), W, h: Math.round(r.height), side: [e, ...e.querySelectorAll('*')].filter(x => x.getClientRects().length && x.scrollWidth > x.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(x).overflowX)).map(x => x.className || x.id).slice(0, 3), small: [...e.querySelectorAll('button, a')].filter(x => x.getClientRects().length && x.getBoundingClientRect().height < 28).map(x => x.textContent.trim()).slice(0, 3) }; })()`);
    ok(`${name}: whole on the screen, nothing to push sideways, every button easy to press`, m.left >= 0 && m.right <= m.W && m.h > 60 && !m.side.length && !m.small.length, m);
    const p = await pale(sel);
    ok(`${name}: its words can be read`, !p.length, p);
    await shot(w);
  };
  await open('trends', 9000);
  await drawn();
  await sleep(600);
  await card('#tDaysRow', 'Sales by day and Do first', 'phone-days');
  await card('#tTypes', 'Ad types', 'phone-types');
  await open('ngram', 8000);
  await card('#ngSmall', 'Small search terms', 'phone-small-terms');
  await open('ppch', 8000);
  await until(`!!document.querySelector('#ppchRes .rsl-b')`, 8000, 'the results, on coming back to the page');
  await card('#ppchRes', 'Results of changes', 'phone-results');
  await until(`!!document.querySelector('#panePpch .pkg .ppch-row')`, 8000, 'the table of changes');
  const rows = await ev(`[...document.querySelectorAll('#panePpch .pkg .ppch-row')].map(r => { const b = r.getBoundingClientRect(), u = r.querySelector('.sta-under').getBoundingClientRect(), n = r.querySelector('.sta-term').getBoundingClientRect(); return [Math.round((n.top - b.top) * 10) / 10, Math.round((b.bottom - u.bottom) * 10) / 10]; })`);
  ok('each change: its name and its brand both whole in the row', rows.length > 3 && rows.every(x => x[0] >= 0 && x[1] >= 0), rows);
  await ev(`(() => { const b = document.querySelector('#ppchTable [data-open="w1"]'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); })()`);   // (a change opened before is still open on coming back)
  await until(`!!document.querySelector('#panePpch .pkg .ppch-steps .rsl-more')`, 8000, 'the opened change');
  await ev(`document.querySelector('#panePpch .pkg .ppch-steps').scrollIntoView({ block: 'center' })`);
  await sleep(300);
  const more = await ev(`(() => { const e = document.querySelector('#panePpch .pkg .rsl-more'), r = e.getBoundingClientRect(), c = e.closest('.tabulator-tableholder').getBoundingClientRect(); return { left: Math.round(r.left - c.left), right: Math.round(c.right - r.right), inner: e.scrollWidth - e.clientWidth }; })()`);
  ok('an opened change: its result inside the table\'s own width', more.left >= 0 && more.right >= 0 && more.inner <= 1, more);
  await shot('phone-one-change');
  await open('camp', 8000);
  await ev(`document.querySelector('#campsTable').scrollIntoView({ block: 'start' }); window.scrollBy(0, -150)`);
  await sleep(500);
  await shot('phone-campaigns');
  const cw = await ev(`(() => { const b = document.querySelector('#campsTable').parentElement.getBoundingClientRect(), t = [...document.querySelector('#campsTable tbody tr.camps-go').children].map(c => c.getBoundingClientRect()); return { name: Math.round(t[0].width), seen: t.slice(1).filter(c => c.right <= b.right + 1).length }; })()`);
  ok('Campaigns: the name leaves room for two figures beside it', cw.name <= 176 && cw.seen >= 2, cw);
  await open('ppcn', 8000);
  await until(`!!document.querySelector('#panePpcn .sb-b')`, 15000, 'the sales bars');
  await ev(`document.querySelector('#panePpcn .sb-b').closest('table').scrollIntoView({ block: 'start' }); window.scrollBy(0, -200)`);
  await sleep(500);
  await shot('phone-products');
  await ev(`window.scrollTo(0, 0); [...document.querySelectorAll('#panePpcn .sx-dmore-list button')].find(b => b.textContent.startsWith('Your own dates')).click()`);
  await until(`!!document.querySelector('#pxCal .acal-d')`, 5000, 'the calendar in Pick dates');
  await sleep(400);
  const dp = await ev(`(() => { const r = document.querySelector('#panePpcn .px-dpop').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), W: document.documentElement.clientWidth, H: innerHeight }; })()`);
  ok('Pick dates is inside the window', dp.left >= 0 && dp.right <= dp.W, dp);
  await shot('phone-pick-dates');
  });
  await size(1440, 900);
  ok('no error on any page', !errs.length, errs.slice(0, 4).join(' | '));
  console.log('  (screenshots in ' + H.OUT + ')');
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => {
  if (H) H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
