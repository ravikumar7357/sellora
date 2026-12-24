/* OUR OWN TEST (never touched by the sync): ADVERTISING KNOWS NO UNIT COSTS (24 Dec 2026), in a real browser (headless Chrome), over the
 * made-up figures of sellora-ads-harness.js. The rule itself: ads-no-unit-costs-test.js. What it checks, on every Advertising page:
 *   1. no unit cost saved, each brand with its target: the page draws, and says nothing of a unit cost, on screen or in a tip
 *   2. the same account with unit costs saved for its products: the same page, word for word, and the costs are never read
 *   3. no target saved either: the pages that judge an ACoS ask for the target ACoS, and for nothing else; readable in light and dark, whole on a phone
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-no-unit-costs-chrome-test.js */
'use strict';
const { canRun, start, sleep, ADS_PAGES, PRODUCTS, WEEKS } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const PAGES = [['trends', 'Overview'], ['today', 'Today'], ['st', 'Search Term Analysis'], ['ngram', 'N-Gram Analysis'], ['plc', 'Placement'], ['camp', 'Campaigns'], ['ppcn', 'Product Performance'],
  ['invguard', 'Inventory Guard'], ['budgets', 'Budgets'], ['daypart', 'Dayparting'], ['cbuild', 'Campaign builder']];
// the pages that say it at the top when a brand has no target: tab: the warning in full, which the page folds into one line with a button (.sx-tgt)
const WARN = { st: '#stTgtWarn', ngram: '#ngTgtWarn', plc: '#plcTgtWarn' };
const COST_WORDS = /unit cost|costs? arrive|left after ads|cost for \d+ of/i;
const at = new Date().toISOString();
const STOCK = { 'stock/SP': { m: { 'RUN-01': 90000, 'NAP-01': 0, 'MAT-01': 4000 }, rsv: { 'NAP-01': [60, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 50000, 'CPC-OLIVE-18': 6000 }, rsv: {}, at } };
const TARGETS = { 'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40 }, 'adsSettings/CPC': { fallbackTgt: 14, fallbackBe: 36 } };
// the weekly sales, which give each product its price: with one, a unit cost becomes a break-even
const done = WEEKS.slice(-7, -1), WEEKLY = { 'audit/weekly': { weeks: done, at: '2026-12-01 10:00', chunks: 1, doneWeeks: {} },
  'weeklyrows/0': { r: Object.fromEntries(PRODUCTS.map(p => [p[1], { brand: p[0], weeks: Object.fromEntries(done.map(w => [w, { u: p[5] * 7, rev: p[4] * 7, spend: p[4] }])) }])) } };
const COSTS = { 'audit/costs': { c: Object.fromEntries(PRODUCTS.map(p => [p[1], { c: p[0] === 'SP' ? 12 : 8 }])), model: { oh: 3, sal: 1 }, at: '2026-12-01 10:00', by: 'asha.verma@example.com' } };

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, size, theme, open, send, MODE, errs } = H;
  const part = async (name, fn) => { console.log(`== ${name} ==`); try { await fn(); } catch (e) { fail++; console.log(`  FAIL ${name}: stopped — ` + String((e && e.stack) || e).slice(0, 500)); } };
  const go = async store => { MODE.store = Object.assign({}, store); MODE.lists = true; await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#trends' }); await H.signedIn(); };
  // everything the page says, once it has stopped changing: the text on screen, and every tip and label. Clock times and "3 min ago" do not count.
  const says = async tab => {
    const pane = await open(tab, 9000), get = () => ev(`(() => { const p = document.getElementById(${JSON.stringify(pane)}); return p.innerText + ' ¦ ' + [...p.querySelectorAll('[title], [aria-label], [data-tip]')].map(e => [e.getAttribute('title'), e.getAttribute('aria-label'), e.getAttribute('data-tip')].filter(Boolean).join(' ')).join(' ¦ '); })()`);
    let t = await get(), still = 0;
    for (let i = 0; i < 60 && still < 5; i++) { await sleep(250); const n = await get(); still = n === t ? still + 1 : 0; t = n; }
    return t.replace(/\s+/g, ' ').replace(/\b\d{1,2}:\d\d(:\d\d)?( ?[AP]M)?\b/gi, '<time>').replace(/\b(just now|\d+ (s|sec|min|h|hours?|seconds?|minutes?) ago)\b/g, '<ago>').trim();
  };
  // what is written in the pane at all, folded and hidden parts too
  const all = tab => ev(`document.getElementById(${JSON.stringify((ADS_PAGES.find(p => p[0] === tab) || [])[1] || 'pane' + tab.charAt(0).toUpperCase() + tab.slice(1))}).textContent.replace(/\\s+/g, ' ')`);
  const line = sel => ev(`(() => { const e = document.querySelector('${sel} + .sx-tgt'); return e && e.getClientRects().length ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`);
  const where = (t, re) => { const m = re.exec(t); return m ? t.slice(Math.max(0, m.index - 80), m.index + 120) : ''; };
  const apart = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i === a.length && i === b.length ? '' : [a.slice(Math.max(0, i - 60), i + 100), b.slice(Math.max(0, i - 60), i + 100)]; };
  const plain = {};

  await part('no unit cost saved, a target for each brand', async () => {
    await go(Object.assign({}, TARGETS, STOCK, WEEKLY));
    for (const [tab, title] of PAGES) {
      const t = plain[tab] = await says(tab);
      const h = await all(tab);
      ok(`${title}: drawn, and nothing about a unit cost, folded parts and tips too`, t.length > 150 && !COST_WORDS.test(t) && !COST_WORDS.test(h), [t.length, where(t, COST_WORDS), where(h, COST_WORDS)]);
      if (WARN[tab]) ok(`${title}: no warning, as each brand has its target`, !(await line(WARN[tab])), await line(WARN[tab]));
    }
    await open('st', 9000);
    await Hm(`staSetOpen('SP', 'tgt')`);
    await until(`!document.getElementById('stSet').classList.contains('hide')`, 8000, 'Lists & settings');
    const s = await ev(`document.getElementById('stSetBody').innerText.replace(/\\s+/g, ' ')`);
    ok('Lists & settings: "Target ACoS for Ridhi (%)", and nothing about a unit cost', /Target ACoS for Ridhi \(%\)/.test(s) && !COST_WORDS.test(s), where(s, /Target ACoS|unit cost/i));
  });

  await part('the same account with unit costs saved', async () => {
    await go(Object.assign({}, TARGETS, STOCK, WEEKLY, COSTS));
    // in the page's memory as Profit & Margin reads them, before any Advertising page opens
    const known = JSON.parse(await Hm(`loadCosts().then(() => loadWeekly()).then(() => JSON.stringify(${JSON.stringify(PRODUCTS.map(p => p[1]))}.map(a => cpBreakEven(a, (cpPace(a) || {}).price))))`));
    ok('(each product has a break-even of its own from its cost, far from its brand\'s 40% or 36%)', known.length === PRODUCTS.length && known.every(x => x > 0 && x < 35), known);
    await ev('window.__FB.reads.length = 0');
    for (const [tab, title] of PAGES) {
      const t = await says(tab), d = apart(plain[tab] || '', t);
      ok(`${title}: the same, word for word`, !!plain[tab] && !d, d);
    }
    const reads = JSON.parse(await ev('JSON.stringify(window.__FB.reads)'));
    ok('…and no Advertising page read the unit costs', reads.length > 5 && !reads.some(p => /costs/.test(p)), reads.filter(p => /costs/.test(p)));
  });

  await part('no target saved either', async () => {
    await go(Object.assign({}, STOCK, WEEKLY));
    const pale = async sel => (await H.measure(sel)).filter(x => x.size < 12 || (x.ratio != null && x.ratio < x.need)).map(x => [x.text, x.sel, x.size, x.ratio, x.color, x.bg]).slice(0, 5);
    for (const [tab, title] of PAGES) {
      const t = await says(tab);
      const h = await all(tab), sel = WARN[tab];
      ok(`${title}: drawn, and nothing about a unit cost, folded parts and tips too`, t.length > 150 && !COST_WORDS.test(t) && !COST_WORDS.test(h), [t.length, where(t, COST_WORDS), where(h, COST_WORDS)]);
      if (!sel) continue;
      const w = await ev(`document.querySelector('${sel}').textContent.replace(/\\s+/g, ' ')`), one = await line(sel);
      ok(`${title}: the warning asks each brand for its target ACoS, and for nothing else`, /Ridhi: no target ACoS\./.test(w) && /Cotton Print Club: no target ACoS\./.test(w) && /Until one is set in Lists & settings, /.test(w) && (w.match(/Set a target ACoS/g) || []).length === 2 && /^Set target ACoS for 2 brands( · \d+ term rows? not judged)? Set$/.test(one), [one, w]);
      await ev(`document.querySelector('${sel} + .sx-tgt').scrollIntoView({ block: 'center' })`);
      const light = await pale(`${sel} + .sx-tgt`);
      await theme('dark'); const dark = await pale(`${sel} + .sx-tgt`); await theme('light');
      await size(390, 844, true); await sleep(600);
      const ph = await ev(`(() => { const W = document.documentElement, e = document.querySelector('${sel} + .sx-tgt'), r = e.getBoundingClientRect(); return { wide: W.scrollWidth - W.clientWidth, in: r.left >= 0 && r.right <= W.clientWidth + 1, cut: [...e.querySelectorAll('*')].some(x => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'visible') }; })()`);
      await size(1440, 900);
      ok(`${title}: it can be read in light and dark, and is whole on a phone`, !light.length && !dark.length && ph.wide <= 1 && ph.in && !ph.cut, { light, dark, ph });
    }
  });

  const bad = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e));
  ok('no error in the page', !bad.length, bad.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
