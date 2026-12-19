/* OUR OWN TEST (never touched by the sync): Home → Dashboard, "Briefing + Pulse" (19 Dec 2026), in a real browser (headless Chrome).
 * The stand-ins are tests/sellora-variation-harness.js (made-up figures dated from today, a stand-in backend with every call logged,
 * an in-memory Firebase, every outside address blocked) plus, for this page only: PPC & Organic's weekly store and Sales Analysis'
 * saved summaries (Firestore stand-in documents) and the listing cache (stand-in backend answers). Nothing goes to Amazon, Supabase,
 * Firebase, Claude or mail. The server and Chrome are started here and both stopped at the end.
 * What it checks: the page after sign-in — the top bar (logo, tagline, date and time, brand switch), the greeting with the name, the
 * serif headline and the story, the five points (tags, figures, a click into each module), the ring and the three small cards on the
 * Sales Dashboard's own figures; Ridhi / CPC / All change every figure; the button opens the Sales Dashboard; the browser copy kept for
 * the next visit; dark mode; a phone puts the Pulse under the Briefing with nothing wider than the screen; no page error; nothing saved.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: DASH_SHOTS=<dir>, else <OS temp>/sellora-dashboard-chrome.   node tests/sellora-dashboard-chrome-test.js */
'use strict';
const os = require('os'), path = require('path');
const { canRun, start, sleep, money, sdSum, TODAY, YEST, WEEKS } = require('./sellora-variation-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 500) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------- this page's own stand-ins ---------- */
// PPC & Organic's weekly store: the running week and the one before, both brands (Ridhi $50 on $600 · $90 on $900; CPC $30 on $150 · $20 on $200).
const W = WEEKS.slice(-8), RUN = W[7], BEFORE = W[6];
const DOCS = {
  'audit/weekly': { weeks: W, at: TODAY + ' 05:10', adAt: TODAY + ' 07:40', chunks: 1 },
  'weeklyrows/0': { r: {
    B0STANDIN1: { brand: 'SP', weeks: { [BEFORE]: { rev: 900, spend: 90 }, [RUN]: { rev: 600, spend: 50 } } },
    B0STANDIN2: { brand: 'CPC', weeks: { [BEFORE]: { rev: 200, spend: 20 }, [RUN]: { rev: 150, spend: 30 } } } } },
};
// Sales Analysis' saved summaries: 18 months, newest first, built today (so last month is the latest complete one).
const MONTHS = Array.from({ length: 18 }, (_, i) => { const d = new Date(Date.UTC(+TODAY.slice(0, 4), +TODAY.slice(5, 7) - 1 - i, 1)); return d.toISOString().slice(0, 7); });
const saDoc = rows => ({ months: MONTHS, labels: MONTHS, at: TODAY + ' 06:00', skuChunks: 0,
  color: Object.entries(rows).map(([name, [now, was]]) => ({ name, m: MONTHS.map((m, i) => ({ qty: 120, amt: 2400, pct: i >= 1 && i <= 3 ? now : i >= 13 && i <= 15 ? was : (now + was) / 2 })) })) });
DOCS['salesanalysis/SP'] = saDoc({ 'Sage Green': [0.34, 0.22], 'Navy Blue': [0.16, 0.30], Ivory: [0.50, 0.48] });
DOCS['salesanalysis/CPC'] = saDoc({ Olive: [0.55, 0.45], Mustard: [0.45, 0.55] });
// The listing cache: its last full pass two hours ago (IST, as ListingMatch writes it); Ridhi 3 listings of 2 products, CPC 2 of 1.
const IST = new Date(Date.now() - 2 * 3600e3 + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const LMMETA = { parts: { listings: { SP: ['lmListings_SP_MAIN_0'], CPC: ['lmListings_CPC_MAIN_0'] }, catalog: { SP: ['lmCatalog_SP_MAIN_0'], CPC: ['lmCatalog_CPC_MAIN_0'] } },
  finishedAt: IST, kind: 'full', lastFull: { finishedAt: IST, brands: ['SP', 'CPC'] } };
const LMTABS = {
  lmListings_SP_MAIN_0: { 'TC-RED-6090': { asin: 'B0RED06090', st: 'Active' }, 'TC-SAGE-6090': { asin: 'B0SAGE6090', st: 'Active' }, 'TC-RED-70R': { asin: 'B0RED06090', st: 'Active' } },
  lmListings_CPC_MAIN_0: { 'CPC-NAVY-18': { asin: 'B0CPCNAVY1', st: 'Active' }, 'CPC-OLIVE-18': { asin: 'B0CPCNAVY1', st: 'Active' } },
  lmCatalog_SP_MAIN_0: { B0RED06090: { t: 'Red' }, B0SAGE6090: { t: 'Sage' } },
  lmCatalog_CPC_MAIN_0: { B0CPCNAVY1: { t: 'Navy' } },
};
const backend = q => {
  if (q.cache === 'lmMeta') return { ok: true, data: LMMETA };
  if (q.cache && LMTABS[q.cache]) return { ok: true, data: { items: LMTABS[q.cache] } };
  return undefined;
};

let H = null;
(async () => {
  H = await start({ docs: DOCS, backend, out: process.env.DASH_SHOTS || path.join(os.tmpdir(), 'sellora-dashboard-chrome') });
  const { LOG, errs, blocked, send, ev, Hm, until, txt, click, shot, size, theme, signedIn } = H;
  const BASE = H.BASE;
  const filled = () => until(`(() => { const p = document.querySelectorAll('#paneDash .dash-pt'); return p.length === 5 && !document.querySelector('#paneDash .dash-sk')
    && [...p].every(x => !/couldn't load/.test(x.textContent)); })()`, 30000, 'every figure of the Dashboard filled');
  const pts = () => ev(`[...document.querySelectorAll('#paneDash .dash-pt')].map(p => ({ tag: p.querySelector('.dash-tag').textContent, text: p.querySelector('.dash-pt-text').textContent.replace(/\\s+/g, ' ').trim(),
    open: p.dataset.dashOpen || '' }))`);

  console.log('== sign-in opens the Dashboard; every figure fills in ==');
  await send('Page.navigate', { url: BASE + '/' });
  await signedIn();
  await theme('light');
  await until(`!document.getElementById('paneDash').classList.contains('hide')`, 10000, 'the Dashboard shown');
  await filled();
  await sleep(1300);                                  // the counting numbers have ended on their exact text
  eq('the page title', await txt('#pageTitle'), 'Dashboard');
  await shot('dashboard-light', true);

  console.log('== the top bar ==');
  ok('the Sellora logo with "· your end-to-end seller partner"', (await txt('#paneDash .dash-logo')) === 'Sellora· your end-to-end seller partner' || (await txt('#paneDash .dash-logo')) === 'Sellora · your end-to-end seller partner', await txt('#paneDash .dash-logo'));
  ok('today\'s date and the time', /^\w+day,? \d{1,2} \w+ \d{4} · \d\d:\d\d$/.test(await txt('#paneDash .dash-now')), await txt('#paneDash .dash-now'));
  ok('"Updated HH:MM" once fresh figures are in', /^Updated \d\d:\d\d$/.test(await txt('#paneDash .dash-upd')), await txt('#paneDash .dash-upd'));
  eq('the brand switch: Ridhi / CPC / All, All picked', await ev(`[...document.querySelectorAll('#paneDash [data-dash-brand]')].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''))`), ['Ridhi', 'CPC', 'All*']);

  console.log('== the Briefing ==');
  ok('"Good morning / afternoon / evening, Tester. Here is your business in two minutes."', /^Good (morning|afternoon|evening), Tester\. Here is your business in two minutes\.$/.test(await txt('#paneDash .dash-hello')), await txt('#paneDash .dash-hello'));
  const monthStart = TODAY.slice(0, 8) + '01';
  const mtd = sdSum(['SP', 'CPC'], monthStart, TODAY);
  eq('the month\'s sales are the Sales Dashboard\'s (the stand-in days added up)', Math.round(await Hm('DASH_CALC.sales().ALL.mtd')), Math.round(mtd));
  const head = await txt('#paneDash .dash-headline');
  ok('the headline is written from that month', head.includes(await Hm(`brfCompact(${mtd})`)) && /^\w+ (is going well|is level with last year|is behind last year|so far|has just begun)/.test(head), head);
  const hs = await ev(`(() => { const c = getComputedStyle(document.querySelector('#paneDash .dash-headline')); return { f: c.fontFamily, s: parseFloat(c.fontSize) }; })()`);
  ok('…big, in Fraunces (falling back to the page\'s serif while the font is blocked here)', /Fraunces/.test(hs.f) && hs.s >= 36, JSON.stringify(hs));
  ok('the story: the projection, then the most urgent point or "nothing urgent"', /^On track for about \$[\d.,]+[kM]? by the end of \w+(, unless the pace picks up)?\. (The one thing to watch: .+\.|Nothing needs you urgently today\.)$/.test(await txt('#paneDash .dash-story'))
    || /^No month projection yet/.test(await txt('#paneDash .dash-story')), await txt('#paneDash .dash-story'));
  const P = await pts();
  eq('five points, numbered, tags in order', [await ev(`[...document.querySelectorAll('#paneDash .dash-pn')].map(n => n.textContent).join('')`), P.map(p => p.tag)],
    ['12345', ['Inventory', 'Inventory', 'Advertising', 'Sales', 'Listing']]);
  ok('1: the top seller with the fewest days of stock — available, reserved "—" (the saved stock has no reserved column), a day\'s sales, the days',
    /^.+ \(Ridhi|CPC\) has [\d,]+ available \(reserved: —\), sells [\d.]+ a day — about [\d,]+ days? of stock\.$/.test(P[0].text) || /^.+ has [\d,]+ available \(reserved: —\), sells [\d.]+ a day — about [\d,]+ days? of stock\.$/.test(P[0].text), P[0].text);
  const inv = await Hm('DASH_CALC.inv().ALL');
  ok('…the same product and figures as Variation Insights\' model', inv && inv.top && P[0].text.startsWith(inv.top.name + ' has ' + inv.top.q.toLocaleString('en-US') + ' available'), JSON.stringify(inv && inv.top));
  ok('2: how many top sellers are under 30 days of stock', /^(\d+ products? selling 30\+ a month (is|are) under 30 days of stock|No product selling 30\+ a month is under 30 days of stock.*)\.?$/.test(P[1].text), P[1].text);
  ok('3: ad spend this week $80 (its days so far; last week $110), TACoS ▼ / ▲ vs last week', /^Ad spend this week \$80 \(\d\/7 days so far\); last week \$110 · TACoS 11%, ▲ 1 pt vs last week\.$/.test(P[2].text), P[2].text);
  ok('4: the fastest-growing and fastest-falling colour (Sales Analysis, in pts; All: with the brand)', /^Fastest-growing colour: Sage Green \(Ridhi\) \+12\.0 pts; fastest-falling: Navy Blue \(Ridhi\) −14\.0 pts \(share of units, the last 3 complete months vs the same months last year\)\.$/.test(P[3].text), P[3].text);
  ok('5: listings per brand from the listing cache and its refresh', /^Ridhi 3 listings \(2 products\) · CPC 2 listings \(1 product\) · last refreshed \d{1,2} \w{3} \d\d:\d\d\.$/.test(P[4].text), P[4].text);
  eq('each point opens its module', P.map(p => p.open), ['vins', 'vins', 'ppcn', 'sa', 'health']);

  console.log('== the Pulse ==');
  eq('"Are we OK today?"', await txt('#paneDash .dash-ok-h'), 'Are we OK today?');
  const s = await Hm('DASH_CALC.sales().ALL');
  const ring = await txt('#paneDash .dash-ring-c');
  ok('the ring\'s centre: month sales, % vs LY, "X% of ~$Y projected"', ring.startsWith(await Hm(`brfCompact(${s.mtd})`)) && ring.includes(`${Math.round(s.mtd / s.proj * 100)}% of ~${await Hm(`brfCompact(${s.proj})`)} projected`) && /[+−][\d.]+% vs LY/.test(ring), ring);
  const arc = await ev(`(() => { const c = document.querySelector('#paneDash .dash-ring-fg'); return c ? { off: parseFloat(getComputedStyle(c).strokeDashoffset), len: parseFloat(c.getAttribute('stroke-dasharray')) } : null; })()`);
  ok('…the ring is filled to that share', arc && Math.abs((1 - arc.off / arc.len) - Math.min(1, s.mtd / s.proj)) < 0.02, JSON.stringify(arc));
  const minis = await ev(`[...document.querySelectorAll('#paneDash .dash-mini')].map(m => m.textContent.replace(/\\s+/g, ' ').trim())`);
  ok('Yesterday = the Sales Dashboard\'s yesterday, vs the same weekday last year', minis[0].startsWith('Yesterday' + money(sdSum(['SP', 'CPC'], YEST, YEST))) && /[▲▼] [\d.]+%vs \w{3} \d{1,2} \w{3} last year$/.test(minis[0]), minis[0]);
  ok('Year to date, vs last year', /^Year to date\$[\d.]+[kM]?[▲▼] [\d.]+%vs last year$/.test(minis[1]), minis[1]);
  ok('TACoS 11%, ▲ 1 pt vs last week — red (higher is worse)', /^TACoS11%▲ 1 ptvs last week$/.test(minis[2]) && await ev(`!!document.querySelector('#paneDash .dash-mini:nth-child(3) .dash-chg.is-dn')`), minis[2]);
  const cols = await ev(`(() => { const l = document.querySelector('#paneDash .dash-left').getBoundingClientRect(), r = document.querySelector('#paneDash .dash-right').getBoundingClientRect(); return { lr: l.right, rl: r.left, lt: l.top, rt: r.top }; })()`);
  ok('on a wide screen the Pulse is to the right of the Briefing', cols.rl > cols.lr && Math.abs(cols.rt - cols.lt) < 40, JSON.stringify(cols));

  console.log('== Ridhi / CPC / All change every figure ==');
  const all = { head, ring, minis: minis.join('|'), pts: P.map(p => p.text).join('|') };
  await click('#paneDash [data-dash-brand="CPC"]');
  await sleep(1200);
  const cpc = { head: await txt('#paneDash .dash-headline'), ring: await txt('#paneDash .dash-ring-c'), minis: (await ev(`[...document.querySelectorAll('#paneDash .dash-mini')].map(m => m.textContent.replace(/\\s+/g, ' ').trim())`)).join('|'), pts: (await pts()).map(p => p.text).join('|') };
  ok('CPC: the headline, the ring, the cards and the points all change', Object.keys(all).every(k => all[k] !== cpc[k]), JSON.stringify(cpc).slice(0, 400));
  ok('…CPC\'s month is CPC\'s own', cpc.head.includes(await Hm(`brfCompact(${sdSum(['CPC'], monthStart, TODAY)})`)), cpc.head);
  ok('…its listing point names CPC only', /^CPC 2 listings \(1 product\) · last refreshed/.test((await pts())[4].text), (await pts())[4].text);
  eq('…remembered in this browser', await ev(`localStorage.getItem('selloraDashBrand')`), 'CPC');
  await click('#paneDash [data-dash-brand="SP"]');
  await sleep(900);
  ok('Ridhi: its own month', (await txt('#paneDash .dash-headline')).includes(await Hm(`brfCompact(${sdSum(['SP'], monthStart, TODAY)})`)), await txt('#paneDash .dash-headline'));
  await click('#paneDash [data-dash-brand="ALL"]');
  await sleep(900);

  console.log('== a click opens the module ==');
  await click('#paneDash .dash-pt[data-dash-open="sa"]');
  await until(`!document.getElementById('paneSa').classList.contains('hide')`, 8000, 'Sales Analysis shown');
  eq('point 4 opens Sales Analysis', await ev('location.hash'), '#sa');
  await send('Page.navigate', { url: BASE + '/#dash' });
  await signedIn();
  await filled();
  await click('#paneDash .dash-cta');
  await until(`!document.getElementById('paneSales').classList.contains('hide')`, 8000, 'the Sales Dashboard shown');
  eq('"Open the full Sales story" opens the Sales Dashboard', await ev('location.hash'), '#sales');
  const kept = await ev(`Object.keys(JSON.parse(localStorage.getItem('selloraDash.v5') || '{}')).sort()`);
  eq('the figures are kept in this browser for the next visit (painted first, then refreshed)', kept, ['ads', 'inv', 'lc', 'sa', 'sales']);

  console.log('== dark mode and a phone ==');
  await send('Page.navigate', { url: BASE + '/#dash' });
  await signedIn();
  await filled();
  await sleep(1300);                                  // the counting numbers have ended on their exact text
  await theme('dark');
  const dk = await ev(`(() => { const r = getComputedStyle(document.querySelector('#paneDash .dash-right')), h = getComputedStyle(document.querySelector('#paneDash .dash-headline'));
    const lum = c => { const m = c.match(/[\\d.]+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; }; return { card: lum(r.backgroundColor), ink: lum(h.color) }; })()`);
  ok('dark: a dark card, light words (the app\'s tokens)', dk.card < 0.25 && dk.ink > 0.6, JSON.stringify(dk));
  await shot('dashboard-dark', true);
  await theme('light');
  await size(390, 844, true);
  await sleep(600);
  const ph = await ev(`(() => { const l = document.querySelector('#paneDash .dash-left').getBoundingClientRect(), r = document.querySelector('#paneDash .dash-right').getBoundingClientRect();
    return { below: r.top >= l.bottom - 1, wide: document.documentElement.scrollWidth, w: innerWidth }; })()`);
  ok('a phone: the Pulse moves under the Briefing', ph.below, JSON.stringify(ph));
  ok('…and nothing is wider than the screen', ph.wide <= ph.w + 1, JSON.stringify(ph));
  await shot('dashboard-phone', true);
  await size(1366, 900);

  console.log('== nothing broken, nothing saved, nothing outside ==');
  ok('no page error', !errs.length, errs.join(' | '));
  const writes = await ev('window.__FB.writes');
  ok('the Dashboard saved nothing (no write to the stores it reads)', !writes.some(w => /^(audit|weeklyrows|salesanalysis|sarows|stock)\//.test(w)), JSON.stringify(writes));
  ok('every backend call was a read', LOG.every(c => c.method === 'GET' || (c.q && (c.q.ai || c.q.route === 'ai:variation_insight'))), JSON.stringify(LOG.filter(c => c.method !== 'GET').map(c => c.q)).slice(0, 300));
  ok('nothing reached an outside address but the blocked fonts / libraries', blocked.every(u => /fonts\.|jsdelivr|gstatic|googleapis|cdnjs|unpkg/.test(u)), blocked.filter(u => !/fonts\.|jsdelivr|gstatic|googleapis|cdnjs|unpkg/.test(u)).join(' '));
})().catch(e => { fail++; console.log('  FAIL the run stopped: ' + (e && e.stack || e)); }).finally(() => {
  try { if (H) H.stop(); } catch { /* gone */ }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
