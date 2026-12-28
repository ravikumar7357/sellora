/* OUR OWN TEST (never touched by the sync): Home → Dashboard, "Briefing + Pulse" (19 Dec 2026), in a real browser (headless Chrome).
 * The stand-ins are tests/sellora-variation-harness.js (made-up figures dated from today, a stand-in backend with every call logged,
 * an in-memory Firebase, every outside address blocked) plus, for this page only: PPC & Organic's weekly store and Sales Analysis'
 * saved summaries (Firestore stand-in documents) and the listing cache (stand-in backend answers). Nothing goes to Amazon, Supabase,
 * Firebase, Claude or mail. The server and Chrome are started here and both stopped at the end.
 * What it checks: the page after sign-in — the top bar (logo, tagline, date and time, brand switch), the greeting with the name, the
 * serif headline and the story, the five points (tags, figures, a click into each module), the ring and the three small cards on the
 * Sales Dashboard's own figures; Ridhi / CPC / All change every figure; the button opens the Sales Dashboard; the browser copy kept for
 * the next visit; dark mode; a phone puts the Pulse under the Briefing with nothing wider than the screen; no page error; nothing saved.
 * THE MOTION (21 Dec 2026), ✨ on and off: the Sales Dashboard's story background (its glow, wave lines and dots; behind everything, never
 * a click; the dots stop on another screen, a hidden tab and a phone), the page arriving (top bar, greeting, the headline word by word,
 * the story, the five points 60 ms apart, the Pulse, the numbers counting up from 0, the ring drawing), a brand picked (the ring re-draws
 * from where it was, the numbers count over), fresh figures (only a changed number flashes), hover (lift, glow, the arrow) and press;
 * ✨ off: nothing moves, the exact figures at once. Early in the week (a Sunday, US Pacific) point 3 and the TACoS card say last week.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: DASH_SHOTS=<dir>, else <OS temp>/sellora-dashboard-chrome.   node tests/sellora-dashboard-chrome-test.js */
'use strict';
const os = require('os'), path = require('path');
process.env.SELLORA_CLOCK_MONTH = '1';   // on the 1st of a month the page rightly says "January has just begun" and has no month to add up: this suite starts on the 2nd then
const { canRun, start, sleep, money, sdSum, TODAY, YEST, WEEKS } = require('./sellora-variation-harness.js');
// a Sunday (US Pacific): the running week has no complete day yet, so point 3 and the TACoS card say the last complete week
const SUNDAY = new Date(TODAY + 'T00:00:00Z').getUTCDay() === 0;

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
  const { LOG, errs, blocked, send, ev, Hm, until, txt, click, hover, box, shot, size, theme, signedIn } = H;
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
  await ev(`document.querySelector('#paneDash .dash-hello').textContent = 'Good morning. Here is your business in two minutes.'`);
  await Hm('dashHello()');
  ok('…a greeting drawn before the account was known is written again with the name (dashHello: on sign-in and every 2 s)', /, Tester\. Here is/.test(await txt('#paneDash .dash-hello')), await txt('#paneDash .dash-hello'));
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
  if (SUNDAY) ok('3 (a Sunday: no complete day this week yet): the last complete week, "Last week: $110 · TACoS 10%."', /^Last week: \$110 · TACoS 10%\. \(ad spend; this week has no complete day yet\)$/.test(P[2].text), P[2].text);
  else ok('3: ad spend this week $80 (its days so far; last week $110), TACoS ▼ / ▲ vs last week', /^Ad spend this week \$80 \([1-6]\/7 days so far\); last week \$110 · TACoS 11%, ▲ 1 pt vs last week\.$/.test(P[2].text), P[2].text);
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
  if (SUNDAY) ok('TACoS (a Sunday): the last complete week, 10% — nothing the week before to compare with', /^TACoS10%last week—$/.test(minis[2]), minis[2]);
  else ok('TACoS 11%, ▲ 1 pt vs last week — red (higher is worse)', /^TACoS11%▲ 1 ptvs last week$/.test(minis[2]) && await ev(`!!document.querySelector('#paneDash .dash-mini:nth-child(3) .dash-chg.is-dn')`), minis[2]);
  const cols = await ev(`(() => { const l = document.querySelector('#paneDash .dash-left').getBoundingClientRect(), r = document.querySelector('#paneDash .dash-right').getBoundingClientRect(); return { lr: l.right, rl: r.left, lt: l.top, rt: r.top }; })()`);
  ok('on a wide screen the Pulse is to the right of the Briefing', cols.rl > cols.lr && Math.abs(cols.rt - cols.lt) < 40, JSON.stringify(cols));

  console.log('== the motion (✨ on): the background ==');
  eq('✨ on: the Dashboard moves (#paneDash.dash-fx)', await ev(`document.getElementById('paneDash').classList.contains('dash-fx')`), true);
  const bg = await ev(`(() => { const b = document.querySelector('#paneDash .dash-bg'); if (!b) return null; const cs = getComputedStyle(b), l = b.querySelector('.sdx-lines');
    return { pos: cs.position, pe: cs.pointerEvents, paths: b.querySelectorAll('.sdx-lines path').length, glow: !!b.querySelector('.sdx-glow'), cv: !!b.querySelector('#dashDots'),
      drift: getComputedStyle(l).animationName, stroke: getComputedStyle(l.querySelector('path')).stroke }; })()`);
  ok('the background: the glow, three wave lines (drifting) and the dots canvas, fixed behind everything, never taking a click', bg && bg.pos === 'fixed' && bg.pe === 'none' && bg.paths === 3 && bg.glow && bg.cv && bg.drift === 'dashDrift', JSON.stringify(bg));
  ok('…the Sales Dashboard\'s own lines (its code, its first chapter\'s seed), in its faint line colour', await Hm(`(() => { const t = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); t.innerHTML = sdcLinePaths(sdcSeeded(7)); return document.querySelector('#paneDash .dash-bg .sdx-lines').innerHTML === t.innerHTML; })()`) && /rgba?\(/.test(bg.stroke), bg.stroke);
  await sleep(200);
  ok('…the dots are rising: the Sales Dashboard\'s loop runs on this page\'s canvas', await Hm(`DASH.bg.dotsRaf > 0 && document.getElementById('dashDots').width > 0`));
  ok('…clicks go through it: a point\'s middle is the point', await ev(`(() => { const p = document.querySelector('#paneDash .dash-pt'); p.scrollIntoView({ block: 'center' }); const r = p.getBoundingClientRect();
    const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && !!e.closest('.dash-pt'); })()`));

  console.log('== the motion (✨ on): the page arriving ==');
  // ✨ off and on again in one go: the page is drawn afresh and arrives; everything is looked at in the same moment
  const intro = await Hm(`(() => { const b = document.getElementById('fxBtn'); b.click(); b.click();
    const pane = document.getElementById('paneDash'), anims = document.getAnimations().filter(a => a.effect && a.effect.target && pane.contains(a.effect.target) && !(a instanceof CSSAnimation));
    const on = sel => anims.filter(a => a.effect.target.matches(sel));
    const pts = on('.dash-points > li').map(a => a.effect.getTiming().delay);
    return { fx: pane.classList.contains('dash-fx'), top: on('.dash-top').length, hello: on('.dash-hello').length, right: on('.dash-right').length,
      words: on('.dash-w').length, nWords: pane.querySelectorAll('.dash-headline .dash-w').length, story: on('.dash-story').length, pts: pts.length,
      apart: pts.slice(1).map((d, i) => Math.round(d - pts[i])), ring: on('.dash-ring-fg').length, minis: on('.dash-mini').length, lines: on('.dash-bg .sdx-lines path').length,
      counting: [...DASH.cu.keys()].sort(), ringv: pane.querySelector('.dash-ring-v').textContent, head: pane.querySelector('.dash-headline').textContent,
      from: ['.dash-top', '.dash-hello', '.dash-story', '.dash-ring-c', '.dash-points > li:last-child', '.dash-right'].map(sel => getComputedStyle(pane.querySelector(sel)).opacity) }; })()`);
  ok('…each part starts unseen and comes IN (never shown, then faded out): top bar, greeting, story, ring centre, last point, the Pulse', Number(intro.from[0]) < 0.5 && intro.from.slice(1).every(o => Number(o) === 0), JSON.stringify(intro.from));   // the top bar starts at once: a few ms in already
  ok('the top bar fades in, the greeting rises, the Pulse slides in, the background lines draw in', intro.fx && intro.top === 1 && intro.hello === 1 && intro.right === 1 && intro.lines === 3, JSON.stringify(intro));
  ok('…the headline word by word (each word its own move; the headline reads exactly as before)', intro.nWords >= 4 && intro.words === intro.nWords && intro.head === head, JSON.stringify(intro));
  ok('…then the story fades in', intro.story === 1, JSON.stringify(intro));
  ok('…the five points one after another, 60 ms apart (RV_MS.cascade)', intro.pts === 5 && intro.apart.every(d => Math.abs(d - 60) <= 2), JSON.stringify(intro.apart));
  ok('…the three small cards rise in, the ring draws to its share', intro.minis === 3 && intro.ring === 1, JSON.stringify(intro));
  ok('…every number counts up from 0 ($0 at first), the ring\'s and the cards\'', ['ringc', 'ringp', 'ringv', 'tacos', 'yest', 'ytd'].every(k => intro.counting.includes(k)) && intro.ringv === '$0', JSON.stringify(intro));
  await sleep(1700);
  const after = await ev(`(() => { const pane = document.getElementById('paneDash'); return { left: document.getAnimations().filter(a => a.effect && a.effect.target && pane.contains(a.effect.target) && !a.effect.target.closest('.dash-bg') && !(a instanceof CSSAnimation) && a.playState === 'running').length,
    ringv: pane.querySelector('.dash-ring-v').textContent, glow: getComputedStyle(pane.querySelector('.dash-ring'), '::before').animationName }; })()`);
  ok('…all over within ~1.5 s (the background lines draw in more slowly): the exact figures, then only the slow loops (the ring\'s soft glow breathing)', after.left === 0 && after.ringv === ring.split(/[+−]/)[0].trim() && after.glow === 'dashGlow', JSON.stringify(after));

  console.log('== the motion (✨ on): fresh figures, hover, press ==');
  const fl = await Hm(`(() => { const n = document.querySelector('#dash-cards .dash-mini-v span'); dashPaint(['cards'], 'swap'); const same = document.querySelector('#dash-cards .dash-mini-v span') === n;
    DASH.shown.yest = 1; DASH.html.cards = ''; dashPaint(['cards'], 'swap');
    const f = [...document.querySelectorAll('#paneDash .dash-flash')]; return { same, n: f.length, k: f.map(x => x.dataset.k), anim: f[0] ? getComputedStyle(f[0], '::after').animationName : '' }; })()`);
  ok('fresh figures that are the same: nothing is redrawn, nothing restarts', fl.same, JSON.stringify(fl));
  ok('…a figure that changed: only that number flashes once (and counts over)', fl.n === 1 && fl.k[0] === 'yest' && fl.anim === 'dashFlash', JSON.stringify(fl));
  await sleep(1000);
  await hover('#paneDash .dash-pt[data-dash-open="sa"]');
  await sleep(250);
  const hv = await ev(`(() => { const p = document.querySelector('#paneDash .dash-pt[data-dash-open="sa"]'); return { lift: new DOMMatrix(getComputedStyle(p).transform).m42,
    glow: Number(getComputedStyle(p, '::after').opacity), arrow: new DOMMatrix(getComputedStyle(p.querySelector('.dash-pt-go')).transform).m41 }; })()`);
  ok('hover on a point: it lifts a little, a soft border glow fades in, the arrow slides right', hv.lift <= -1.5 && hv.glow > 0.9 && hv.arrow >= 2.5, JSON.stringify(hv));
  await hover('#paneDash .dash-mini');
  await sleep(250);
  const hm = await ev(`(() => { const m = document.querySelector('#paneDash .dash-mini'); return { lift: new DOMMatrix(getComputedStyle(m).transform).m42, glow: Number(getComputedStyle(m, '::after').opacity) }; })()`);
  ok('…on a small card: the same lift and glow', hm.lift <= -1.5 && hm.glow > 0.9, JSON.stringify(hm));
  const pb = await box('#paneDash .dash-pt[data-dash-open="sa"]');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pb.x, y: pb.y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pb.x, y: pb.y, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(250);
  const press = await ev(`new DOMMatrix(getComputedStyle(document.querySelector('#paneDash .dash-pt[data-dash-open="sa"]')).transform).a`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 4, button: 'left', buttons: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 4, y: 4, button: 'left', buttons: 0, clickCount: 1 });
  ok('a press: the point sinks back a touch (scale under 1) — released elsewhere, it opens nothing', press < 1 && press > 0.95 && await ev(`!document.getElementById('paneDash').classList.contains('hide')`), press);

  console.log('== Ridhi / CPC / All change every figure ==');
  const all = { head, ring, minis: minis.join('|'), pts: P.map(p => p.text).join('|') };
  const sw = await Hm(`(() => { const before = parseFloat(getComputedStyle(document.querySelector('#paneDash .dash-ring-fg')).strokeDashoffset);
    document.querySelector('#paneDash [data-dash-brand="CPC"]').click();
    const fg = document.querySelector('#paneDash .dash-ring-fg'), a = fg.getAnimations().find(x => !(x instanceof CSSAnimation)), k = a ? a.effect.getKeyframes() : [];
    return { before, from: k.length ? parseFloat(k[0].strokeDashoffset) : null, to: k.length ? parseFloat(k[k.length - 1].strokeDashoffset) : null, target: parseFloat(fg.style.getPropertyValue('--off')),
      counting: [...DASH.cu.keys()], flashes: document.querySelectorAll('#paneDash .dash-flash').length }; })()`);
  // (on the first days of a month both shares are next to nothing: the ring is where it should be already and stays there)
  ok('CPC picked: the ring re-draws from where it was to CPC\'s share — no jump', Math.abs(sw.before - sw.target) < 0.5 ? sw.from == null : sw.from != null && Math.abs(sw.from - sw.before) < 0.5 && Math.abs(sw.to - sw.target) < 0.5, JSON.stringify(sw));
  ok('…the numbers count over to CPC\'s values (no flash: nothing new arrived)', ['ringv', 'yest', 'ytd'].every(k => sw.counting.includes(k)) && sw.flashes === 0, JSON.stringify(sw));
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
  await sleep(150);
  ok('…another screen: the background\'s dots stop (nothing runs unseen)', await Hm('DASH.bg.dotsRaf === 0'));
  await send('Page.navigate', { url: BASE + '/#dash' });
  await signedIn();
  await filled();
  await click('#paneDash .dash-cta');
  await until(`!document.getElementById('paneSales').classList.contains('hide')`, 8000, 'the Sales Dashboard shown');
  eq('"Open the full Sales story" opens the Sales Dashboard', await ev('location.hash'), '#sales');
  const kept = await ev(`Object.keys(JSON.parse(localStorage.getItem('selloraDash.v5') || '{}')).sort()`);
  eq('the figures are kept in this browser for the next visit (painted first, then refreshed)', kept, ['ads', 'inv', 'lc', 'sa', 'sales']);

  console.log('== a hidden tab, and ✨ off ==');
  await send('Page.navigate', { url: BASE + '/#dash' });
  await signedIn();
  await filled();
  await sleep(1300);                                  // the counting numbers have ended on their exact text
  const hid = await Hm(`(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange')); const r = { paused: document.getElementById('paneDash').classList.contains('dash-paused'), raf: DASH.bg.dotsRaf,
      play: getComputedStyle(document.querySelector('#paneDash .dash-bg .sdx-lines')).animationPlayState };
    delete document.visibilityState; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); return r; })()`);
  ok('the tab hidden: the dots stop and the CSS loops pause', hid.paused && hid.raf === 0 && hid.play === 'paused', JSON.stringify(hid));
  await sleep(150);
  ok('…the tab back: the dots run again, the loops go on', await Hm(`DASH.bg.dotsRaf > 0 && !document.getElementById('paneDash').classList.contains('dash-paused')`));
  await click('#fxBtn');
  await sleep(150);
  const off = await Hm(`(() => { const pane = document.getElementById('paneDash');
    const moving = () => document.getAnimations().filter(a => a.effect && a.effect.target && pane.contains(a.effect.target) && a.playState === 'running').length;
    const r = { fx: pane.classList.contains('dash-fx'), eng: DASH.eng, saved: localStorage.getItem('selloraDashFx'), moving: moving(), raf: DASH.bg.dotsRaf, counting: DASH.cu.size,
      lines: pane.querySelectorAll('.dash-bg .sdx-lines path').length, ringv: pane.querySelector('.dash-ring-v').textContent };
    document.querySelector('#paneDash [data-dash-brand="CPC"]').click();
    r.cpcMoving = moving(); r.cpcCounting = DASH.cu.size; r.cpcRingv = pane.querySelector('.dash-ring-v').textContent; r.cpcFinal = brfCompact(DASH_CALC.sales().CPC.mtd);
    document.querySelector('#paneDash [data-dash-brand="ALL"]').click();
    return r; })()`);
  ok('✨ off: nothing on the Dashboard moves — no entrance, no loop, no count, no dots; the background still there, still', !off.fx && off.eng === 'none' && off.saved === '0' && off.moving === 0 && off.raf === 0 && off.counting === 0 && off.lines === 3, JSON.stringify(off));
  ok('…the exact figures at once', off.ringv === ring.split(/[+−]/)[0].trim(), JSON.stringify(off));
  ok('…a brand picked: its figures at once, nothing counts or re-draws', off.cpcMoving === 0 && off.cpcCounting === 0 && off.cpcRingv === off.cpcFinal, JSON.stringify(off));
  await hover('#paneDash .dash-pt[data-dash-open="sa"]');
  await sleep(250);
  eq('…hover: no lift', await ev(`getComputedStyle(document.querySelector('#paneDash .dash-pt[data-dash-open="sa"]')).transform`), 'none');
  await click('#fxBtn');
  await sleep(1700);
  eq('✨ on again: it moves again', await Hm(`DASH.eng + ',' + document.getElementById('paneDash').classList.contains('dash-fx') + ',' + localStorage.getItem('selloraDashFx')`), 'css,true,1');

  console.log('== dark mode and a phone ==');
  await theme('dark');
  const dk = await ev(`(() => { const r = getComputedStyle(document.querySelector('#paneDash .dash-right')), h = getComputedStyle(document.querySelector('#paneDash .dash-headline'));
    const lum = c => { const m = c.match(/[\\d.]+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; }; return { card: lum(r.backgroundColor), ink: lum(h.color) }; })()`);
  ok('dark: a dark card, light words (the app\'s tokens)', dk.card < 0.25 && dk.ink > 0.6, JSON.stringify(dk));
  const lineDark = await ev(`getComputedStyle(document.querySelector('#paneDash .dash-bg .sdx-lines path')).stroke`);
  ok('…the background follows the theme (the Sales Dashboard\'s dark line colour)', lineDark !== bg.stroke && /rgba?\(/.test(lineDark), lineDark + ' vs ' + bg.stroke);
  await shot('dashboard-dark', true);
  await theme('light');
  await size(390, 844, true);
  await sleep(600);
  const ph = await ev(`(() => { const l = document.querySelector('#paneDash .dash-left').getBoundingClientRect(), r = document.querySelector('#paneDash .dash-right').getBoundingClientRect();
    return { below: r.top >= l.bottom - 1, wide: document.documentElement.scrollWidth, w: innerWidth }; })()`);
  ok('a phone: the Pulse moves under the Briefing', ph.below, JSON.stringify(ph));
  ok('…and nothing is wider than the screen', ph.wide <= ph.w + 1, JSON.stringify(ph));
  ok('…the background still on a phone: no wave lines, no dots', await ev(`getComputedStyle(document.querySelector('#paneDash .dash-bg .sdx-lines')).display === 'none'`) && await Hm('DASH.bg.dotsRaf === 0'));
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
