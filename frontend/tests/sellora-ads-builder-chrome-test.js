/* OUR OWN TEST: Advertising › Campaign builder (PR 20, 23 Dec 2026) in a real browser (headless Chrome), with real clicks, over
 * tests/sellora-ads-harness.js: the page as the Sellora build makes it, made-up figures, an in-memory Firebase, every outside address
 * blocked. Nothing real is reached or saved, and no file leaves the browser (its download is caught and looked at here).
 * PR 21: the other goals (New product, Own brand, Rivals) built with real clicks, a draft kept for the team, opened and deleted, and the Launched tab:
 * where each campaign stands, its figures, and the negatives in the old campaigns. The sums: tests/ads-builder-goals-test.js.
 * What it checks: the menu entry right under Campaigns; the five boxes against the made-up words; 25 words a page, the sort, the search,
 * the filters, the address; words ticked and built; a whole product built: its campaigns, bids, budgets, the words left out; the three
 * checks, each red once, and both buttons off until they are green; "Send to review" (one item in the shared list) and "Download bulk
 * file" (the rows of new paused campaigns); an account that may not download; a failed read; no sideways scroll at 1440, 1280, 1170,
 * 760 and 390 px; every text readable in light and dark. The sums themselves: tests/ads-builder-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-ads-builder-chrome-test.js */
'use strict';
const { canRun, start, sleep, CACHE, WEEKS, YEST, TODAY } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 900) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- a made-up account ---------------- */
// [brand, family, Amazon's product type, [[ASIN, SKU, size, units a day, units in stock]…]]
const FAMS = [
  ['SP', 'B0NAPPARNT', 'NAPKIN', [['B0NAPKIN01', 'NAP-NAT-20', 'Natural · 20 x 20', 24, 1900], ['B0NAPKIN02', 'NAP-WHT-20', 'White · 20 x 20', 17, 1500], ['B0NAPKIN03', 'NAP-SGE-20', 'Sage · 20 x 20', 9, 90], ['B0NAPKIN04', 'NAP-BGE-20', 'Beige · 20 x 20', 8, 640], ['B0NAPKIN05', 'NAP-RED-20', 'Red · 20 x 20', 5, 700], ['B0NAPKIN06', 'NAP-BLU-18', 'Blue · 18 x 18', 2, 300]]],
  ['SP', 'B0TCLPARNT', 'TABLECLOTH', [['B0TCLOTH01', 'TC-60-84', '60 x 84', 14, 1300], ['B0TCLOTH02', 'TC-60-102', '60 x 102', 9, 800]]],
  ['SP', 'B0RUNPARNT', 'TABLE_RUNNER', [['B0RUNNER01', 'RUN-14-72', '14 x 72', 12, 900]]],
  ['CPC', 'B0PCVPARNT', 'PILLOW_COVER', [['B0PILLOW01', 'PIL-NVY-18', 'Navy · 18 x 18', 20, 2100], ['B0PILLOW02', 'PIL-OLV-18', 'Olive · 18 x 18', 9, 700]]],
];
// the words: [term, orders, clicks, a click's cost, ACoS %, found by]. By family, all of them ready.
const READY = {
  B0NAPPARNT: [['cloth napkins', 95, 820, 0.62, 21, 'BROAD'], ['cloth napkins set of 12', 41, 330, 0.66, 24, 'AUTO'], ['cotton napkins', 33, 290, 0.58, 26, 'PHRASE'], ['linen napkins', 27, 260, 0.71, 33, 'AUTO'], ['white cloth napkins', 22, 180, 0.6, 27, 'BROAD'], ['dinner napkins cloth', 18, 150, 0.63, 25, 'AUTO'], ['fabric napkins', 14, 120, 0.55, 22, 'AUTO'], ['sage green cloth napkins', 11, 90, 0.52, 18, 'PHRASE'],
    ['beige cloth napkins', 8, 74, 0.6, 28, 'AUTO'], ['washable cloth napkins', 7, 70, 0.57, 27, 'BROAD'], ['cotton napkins bulk', 6, 55, 0.51, 24, 'AUTO'], ['farmhouse napkins', 5, 48, 0.5, 23, 'AUTO'], ['napkins cloth 20 x 20', 4, 36, 0.49, 21, 'PHRASE'], ['cloth cocktail napkins', 3, 30, 0.45, 20, 'AUTO']],
  B0TCLPARNT: [['cotton tablecloth', 30, 260, 0.7, 28, 'BROAD'], ['rectangle tablecloth', 24, 230, 0.68, 30, 'AUTO'], ['tablecloth 60 x 84', 17, 150, 0.66, 26, 'PHRASE'], ['washable tablecloth', 12, 110, 0.64, 27, 'AUTO'], ['fabric tablecloth', 9, 85, 0.6, 25, 'AUTO'], ['farmhouse tablecloth', 6, 60, 0.61, 29, 'BROAD'], ['kitchen tablecloth', 5, 50, 0.55, 24, 'AUTO'], ['white tablecloth fabric', 4, 41, 0.58, 28, 'AUTO']],
  B0RUNPARNT: [['cotton table runner', 13, 120, 0.6, 24, 'AUTO'], ['table runner 14 x 72', 8, 80, 0.62, 27, 'BROAD'], ['dining table runner', 5, 52, 0.58, 26, 'AUTO'], ['woven table runner', 4, 38, 0.52, 25, 'PHRASE'], ['kitchen table runner', 3, 31, 0.5, 24, 'AUTO']],
  B0PCVPARNT: [['navy pillow covers', 26, 240, 0.6, 27, 'AUTO'], ['18 x 18 pillow covers', 19, 180, 0.62, 29, 'BROAD'], ['olive pillow covers', 9, 90, 0.57, 26, 'AUTO'], ['piping pillow covers', 6, 55, 0.5, 22, 'AUTO'], ['cotton throw pillow covers', 4, 44, 0.55, 28, 'PHRASE']],
};
// the ones a rule keeps back: [term, orders, clicks, a click's cost, ACoS %, found by, the box, the reason]
const NOT = {
  B0NAPPARNT: [['napkins', 60, 700, 0.7, 30, 'EXACT', 'win'], ['cloth dinner napkins', 21, 200, 0.66, 26, 'EXACT', 'win'], ['ridhi napkins', 12, 60, 0.3, 9, 'AUTO', 'own'], ['paper napkins', 2, 40, 0.5, 60, 'AUTO', 'find'], ['plaid napkins', 2, 20, 0.5, 30, 'PHRASE', 'test'], ['red napkins', 5, 90, 0.6, 58, 'AUTO', 'find'], ['blue napkins', 4, 70, 0.55, 49, 'BROAD', 'find'], ['party napkins', 1, 15, 0.4, 40, 'AUTO', 'find']],
  B0TCLPARNT: [['tablecloth', 44, 520, 0.8, 33, 'EXACT', 'win'], ['round tablecloth', 4, 80, 0.7, 70, 'AUTO', 'find'], ['ridhi tablecloth', 6, 30, 0.3, 8, 'PHRASE', 'own']],
  B0RUNPARNT: [['table runner', 38, 430, 0.75, 31, 'EXACT', 'win'], ['burlap runner', 1, 22, 0.5, 55, 'AUTO', 'find']],
  B0PCVPARNT: [['pillow covers', 31, 360, 0.7, 32, 'EXACT', 'win'], ['cotton print club pillow', 5, 24, 0.3, 9, 'AUTO', 'own'], ['velvet pillow covers', 2, 44, 0.5, 66, 'AUTO', 'find']],
};
const AUTO = 'TARGETING_EXPRESSION_PREDEFINED', HOW = { AUTO: 'Auto', BROAD: 'Broad', PHRASE: 'Phrase', EXACT: 'Exact' }, r2 = v => Math.round(v * 100) / 100;
// a product with stock and no ads yet, for the goal New product
const NEWF = ['SP', 'B0NEWPARNT', 'NAPKIN', [['B0NEWNAPK1', 'BOH-CLY-20', 'Clay · 20 x 20', 0, 240], ['B0NEWNAPK2', 'BOH-SND-20', 'Sand · 20 x 20', 0, 180]]], KNOWN = FAMS.concat([NEWF]);
const AT = CACHE.daily.at, S0 = CACHE.stSettled.d.SP, D = { SP: null, CPC: null };
const NAME = { B0NAPPARNT: 'Napkins', B0TCLPARNT: 'Tablecloths', B0RUNPARNT: 'Runners', B0PCVPARNT: 'Pillow covers', B0NEWPARNT: 'Boho cloth napkins' };
for (const b of ['SP', 'CPC']) {
  const rows = [], tg = [], names = {}, ag = { rows: [], groups: {}, parent: {}, names }, ent = { kw: [], tg: [], neg: [], cp: {}, ag: {} };
  FAMS.filter(f => f[0] === b).forEach(([, par, , sizes]) => {
    sizes.forEach(([a]) => { ag.parent[a] = par; });
    Object.keys(HOW).forEach(k => {
      const cid = `c${k[0]}${par}`, g = `a${k[0]}${par}`, mine = READY[par].concat(NOT[par]).filter(w => w[5] === k), mt = k === 'AUTO' ? AUTO : k, kw = k === 'AUTO' ? 'close-match' : NAME[par].toLowerCase();
      names[cid] = `${NAME[par]} - ${HOW[k]}`;
      names[g] = `${NAME[par]} ${HOW[k].toLowerCase()}`;
      ent.cp[cid] = [names[cid], 'ENABLED', 40, 'LEGACY_FOR_SALES', 0, 0, 0, k === 'AUTO' ? 'AUTO' : 'MANUAL', '20260101'];
      ent.ag[g] = [cid, names[g], 0.5, 'ENABLED'];
      const T = { c: 0, sp: 0, o: 0, s: 0 };
      mine.forEach(([t, o, c, cpc, acos], i) => {
        const sp = r2(c * cpc), s = r2(sp / acos * 100);
        rows.push({ t, cid, ag: g, c, sp, o, s, i: c * 24, kw: k === 'EXACT' ? t : kw, mt });
        Object.assign(T, { c: T.c + c, sp: r2(T.sp + sp), o: T.o + o, s: r2(T.s + s) });
        if (k === 'EXACT') { ent.kw.push(['k' + par + i, g, cid, t, 'EXACT', cpc, 'ENABLED', 0]); tg.push({ t, mt, ag: g, cid, c, sp, o, s }); }
      });
      if (k === 'AUTO') ent.tg.push(['t' + par, g, cid, 'close-match', 0.6, 'ENABLED', 0]); else if (k !== 'EXACT') ent.kw.push(['k' + par + k, g, cid, kw, k, 0.6, 'ENABLED', 0]);
      if (k !== 'EXACT') tg.push(Object.assign({ t: kw, mt, ag: g, cid }, T));
      ag.groups[g] = { a: sizes.map(x => x[0]) };
      const per = sizes.reduce((t, x) => t + x[3], 0);
      sizes.forEach(([a, sku, , u]) => ag.rows.push({ ag: g, cid, a, sku, s: r2(T.s * u / per), sp: r2(T.sp * u / per), c: Math.round(T.c * u / per), o: Math.round(T.o * u / per), i: T.c * 24, st: 'E' }));
    });
  });
  D[b] = { st: { rows, from: S0.from, to: S0.to, names, grams: [] }, tg: { rows: tg, from: S0.from, to: S0.to, names }, ag, ent };
}
const of = k => ({ at: AT, d: { SP: D.SP[k], CPC: D.CPC[k] } });
Object.assign(CACHE, { stSettled: of('st'), srchTerm: of('st'), targeting: of('tg'), tgtSettled: of('tg'), adGroup: of('ag'), adEntities: of('ent'), stRecent: { at: AT, d: { SP: { rows: [], from: S0.to, to: YEST }, CPC: { rows: [], from: S0.to, to: YEST } } },
  weekly: Object.assign({}, CACHE.weekly, { rows: Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(FAMS.filter(f => f[0] === b).flatMap(f => f[3]).map(([a, , , u]) => [a, Object.fromEntries(WEEKS.filter(w => w <= YEST).map(w => [w, [u * 7, r2(u * 7 * 24)]]))]))])) }) });
// the listing cache the Listing pages keep: every size for sale and in search
const IST = new Date(Date.now() + 5.5 * 3600e3 - 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const list = b => Object.fromEntries(KNOWN.filter(f => f[0] === b).flatMap(f => f[3].map(([a, sku, z]) => [sku, { sku, asin: a, as: 'BUYABLE,DISCOVERABLE', iss: [], pt: f[2], va: { color: z.split(' · ')[1] ? z.split(' · ')[0] : '', size: z.split(' · ').pop() } }])));
const LISTS = { lmMeta: { finishedAt: IST, kind: 'full', parts: { listings: { SP: ['lmL_SP'], CPC: ['lmL_CPC'] }, catalog: {} } }, lmL_SP: { items: list('SP') }, lmL_CPC: { items: list('CPC') } };
// the titles and the stock
const STORE = {};
for (const b of ['SP', 'CPC']) {
  const mine = KNOWN.filter(f => f[0] === b).flatMap(f => f[3].map(x => [f, x])), sells = mine.filter(([, x]) => x[3] > 0);
  STORE['health/' + b] = { at: '', chunks: 1, scope: null, parentNames: {} };
  STORE[`healthrows/${b}_0`] = { r: mine.map(([f, [a, sku, z, , q]]) => ({ s: sku, i: a, p: f[1], n: `${NAME[f[1]]}, 100% cotton, ${z}`, nf: 1, q, st: 'Active', ch: 'AMAZON_NA' })) };
  // the weeks each size sold (its units a day come from here)
  STORE['audit/weekly'] = { weeks: WEEKS, at: 'x', chunks: 2 };
  STORE['weeklyrows/' + (b === 'SP' ? 0 : 1)] = { r: Object.fromEntries(sells.map(([, x]) => [x[0], { brand: b, weeks: Object.fromEntries(WEEKS.filter(w => w <= YEST).map(w => [w, { u: x[3] * 7, rev: x[3] * 7 * 24, spend: x[3] * 7 * 3 }])) }])) };
  STORE['stock/' + b] = { at: '', m: Object.fromEntries(mine.map(([, x]) => [x[1], x[4]])), rsv: {} };
}

/* ---------------- the Launched tab's own account: what was launched before today ---------------- */
// Napkins' first campaigns were uploaded 40 days ago: one runs with orders (its word can be blocked now), one is over its target, one is paused. The runners' went up
// 12 days ago; the tablecloths' file was downloaded yesterday. Two drafts of two people.
const DAY = n => Date.now() - n * 864e5, daySh = n => new Date(Date.parse(YEST + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10), STEP = (act, n, who) => ({ t: DAY(n), act, email: `${who.toLowerCase()}@example.com`, person: who, dev: { id: 'd', label: 'Windows · Chrome 158', name: '' } });
const W = (t, bid, o) => ({ t, bid, o, c: o * 9, sp: o * 5, s: o * 25 }), CP = (par, n, words, bud) => ({ n: `${n} - ${par} - Exact - ${words.length > 1 ? 'More good words' : words[0][0]}`, type: 'exact', bud, bid: words[0][1], skus: [FAMS.find(f => f[1] === par)[3][0][1]], asins: [FAMS.find(f => f[1] === par)[3][0][0]], words: words.map(w => W(...w)) });
const LAUNCH = (id, par, prod, goal, camps, more) => Object.assign({ v: 2, brand: par === 'B0PCVPARNT' ? 'CPC' : 'SP', kind: 'launch', key: '', term: prod, target: par, cn: camps[0] ? camps[0].n : '', what: '', why: '', by: 'Vansh', byEmail: 'vansh@example.com',
  launch: { v: 1, goal, pk: par, prod, state: 'paused', start: daySh(0), tgt: 35, camps } }, more, { id });
const NC = [CP('B0NAPPARNT', 'Napkin', [['cloth napkins', 0.74, 95]], 21), CP('B0NAPPARNT', 'Napkin', [['linen napkins', 0.75, 27]], 8), CP('B0NAPPARNT', 'Napkin', [['beige cloth napkins', 0.7, 8], ['farmhouse napkins', 0.6, 5]], 5)];
const RC = [CP('B0RUNPARNT', 'Table runner', [['cotton table runner', 0.72, 13]], 6)], TCC = [CP('B0TCLPARNT', 'Tablecloth', [['cotton tablecloth', 0.8, 30]], 9)];
const PAGES = as => as.map(a => ({ a, bid: 0.55, o: 0, c: 0, sp: 0, s: 0 }));
const DR = (id, par, prod, goal, camp, who, n, more) => LAUNCH(id, par, prod, goal, [camp], Object.assign({ status: 'draft', at: DAY(n), up: DAY(n), trail: [STEP('drafted', n, who)], draft: Object.assign({ v: 1, goal, key: (par === 'B0PCVPARNT' ? 'CPC|' : 'SP|') + par, state: 'paused', win: '30', force: [], drop: [], typed: [], bids: [], buds: [] }, more) }));
const MADE = {
  'adsActions/launchNap': LAUNCH('launchNap', 'B0NAPPARNT', 'Napkin', 'best', NC, { status: 'done', at: DAY(41), exportedAt: DAY(41), doneAt: DAY(40), up: DAY(40), cids: ['n0', 'n1', 'n2'], trail: [STEP('added', 41, 'Vansh')] }),
  'adsActions/launchRun': LAUNCH('launchRun', 'B0RUNPARNT', 'Table runner', 'best', RC, { status: 'done', at: DAY(13), exportedAt: DAY(13), doneAt: DAY(12), up: DAY(12), cids: ['n3'], trail: [STEP('added', 13, 'Vishesh')] }),
  'adsActions/launchTc': LAUNCH('launchTc', 'B0TCLPARNT', 'Tablecloth', 'best', TCC, { status: 'exported', at: DAY(1.2), exportedAt: DAY(1.1), up: DAY(1.1), batch: 'f1', trail: [STEP('added', 1.2, 'Vishesh')] }),
  'adsActions/draftRiv': DR('draftRiv', 'B0NAPPARNT', 'Napkin', 'rivals', { n: 'Napkin - B0NAPPARNT - Product - rivals', type: 'product', bud: 12, bid: 0.55, skus: ['NAP-NAT-20'], asins: ['B0NAPKIN01'], words: [], pages: PAGES(['B0RIVAL001', 'B0RIVAL002', 'B0RIVAL003']) }, 'Vansh', 0.2, { typed: ['B0RIVAL001', 'B0RIVAL002', 'B0RIVAL003'], total: 12 }),
  'adsActions/draftOwn': DR('draftOwn', 'B0PCVPARNT', 'Pillow cover', 'own', { n: 'Pillow cover - B0PCVPARNT - Exact - own brand', type: 'exact', bud: 5, bid: 0.4, skus: ['PIL-NVY-18'], asins: ['B0PILLOW01'], words: [W('cotton print club', 0.4, 0)] }, 'Vishesh', 1.3),
};
// Amazon's record with them in it, the new keywords' own orders, and each campaign's days
const LATER = () => {
  const ent = JSON.parse(JSON.stringify(CACHE.adEntities)), tg = JSON.parse(JSON.stringify(CACHE.targeting)), E = ent.d.SP, days = {};
  [[NC[0], 'n0', 'ENABLED', 40, [1.6, 3, 0.2, 8]], [NC[1], 'n1', 'ENABLED', 40, [2.4, 4, 0.12, 4]], [NC[2], 'n2', 'PAUSED', 40, null], [RC[0], 'n3', 'ENABLED', 12, [1.4, 2, 0.2, 6]]].forEach(([c, cid, st, made, d]) => {
    E.cp[cid] = [c.n, st, c.bud, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', DAY(made)];
    E.ag['g' + cid] = [cid, 'Exact', c.bid, 'ENABLED'];
    c.words.forEach((w, i) => { E.kw.push(['k' + cid + i, 'g' + cid, cid, w.t, 'EXACT', w.bid, 'ENABLED', DAY(made)]); if (d) tg.d.SP.rows.push({ t: w.t, mt: 'EXACT', ag: 'g' + cid, cid, c: 90, sp: r2(d[0] * 30), o: Math.round(d[2] * 30), s: r2(d[3] * 30) }); });
    // a day: spend, clicks, orders (whole ones, now and then), sales
    if (d) days[cid] = [c.n, Array.from({ length: Math.min(made, 60) }, (x, i) => [60 - Math.min(made, 60) + i, d[0], d[1], i % Math.round(1 / d[2]) ? 0 : 1, i % Math.round(1 / d[2]) ? 0 : r2(d[3] / d[2])])];
  });
  return { adEntities: ent, targeting: tg, adCampDays: { at: AT, d: { SP: { at: AT, from: daySh(59), to: YEST, cp: days }, CPC: { at: AT, from: daySh(59), to: YEST, cp: {} } } } };
};

/* ---------------- what the page should say ---------------- */
const all = Object.keys(READY).flatMap(p => READY[p].map(w => ({ t: w[0], p, o: w[1], how: w[5], box: w[5] === 'PHRASE' ? 'test' : 'find', ready: true })).concat(NOT[p].map(w => ({ t: w[0], p, o: w[1], how: w[5], box: w[6], ready: false }))));
const count = f => String(all.filter(f).length), nReady = all.filter(w => w.ready).length;
const J = JSON.stringify;

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, txt, click, shot, size, theme, fresh, signedIn, MODE } = H;
  MODE.store = STORE;
  MODE.lists = true;
  MODE.answer = q => (LISTS[q.cache] ? { ok: true, data: LISTS[q.cache] } : undefined);
  const go = async hash => { await H.send('Page.navigate', { url: 'about:blank' }); await H.send('Page.navigate', { url: H.BASE + '/#' + hash }); await signedIn(); };
  const drawn = () => until(`!document.getElementById('paneCbuild').classList.contains('hide') && !document.querySelector('#paneCbuild .adl') && document.querySelectorAll('#cbBoxes .adx-box').length === 5 && !!document.getElementById('cbBody').children.length`, 30000, 'Campaign builder drawn');
  const named = () => until(`/Napkin · Ridhi/.test(document.getElementById('cbBody').textContent)`, 20000, 'the products named');
  const press = async sel => {
    for (let i = 0, at = '', same = 0; i < 60 && same < 4; i++) {
      const n = await ev(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return ''; const b = e.getBoundingClientRect(); return [b.left, b.top + scrollY, b.width, b.height].map(Math.round).join(); })()`);
      same = n && n === at ? same + 1 : 0;
      at = n;
      await sleep(100);
    }
    await click(sel);
  };
  const boxes = () => ev(`[...document.querySelectorAll('#cbBoxes .adx-box')].map(b => [b.querySelector('.adx-lt').textContent, b.querySelector('.adx-v > b').textContent])`);
  const rows = () => ev(`[...document.querySelectorAll('#cbTable tbody tr.cb-row')].map(r => [r.querySelector('.cb-w b').textContent].concat([...r.children].slice(2).map(c => c.textContent.replace(/\\s+/g, ' ').trim())))`);
  const type = async (sel, v, what) => { await ev(`(() => { const e = document.querySelector(${J(sel)}); e.value = ${J(v)}; e.dispatchEvent(new Event(${J(what || 'change')}, { bubbles: true })); })()`); await sleep(400); };
  const camps = () => ev(`[...document.querySelectorAll('.cb-camps tbody tr.cb-crow')].map(r => ({ label: r.querySelector('.cb-w b').textContent, name: r.querySelector('.cb-w small').textContent, words: Number(r.children[2].textContent), bid: (r.querySelector('[data-cbbid]') || { value: r.children[3].textContent }).value, bud: Number(r.querySelector('[data-cbbud]').value) }))`);
  const checks = () => ev(`[...document.querySelectorAll('.cb-check')].map(c => [c.textContent.trim(), (/is-(ok|no|ask)/.exec(c.className) || [])[1]])`);
  const can = () => ev(`[...document.querySelectorAll('.cb-btns [data-cbdo]')].map(b => [b.dataset.cbdo, !b.disabled])`);
  const sideways = () => ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  const stockAt = days => Hm(`CP.stockAt = { SP: new Date(Date.now() - ${days} * 864e5), CPC: new Date(Date.now() - ${days} * 864e5) }; renderBuilder(); 1`);
  const still = async () => { for (let i = 0; i < 20 && await ev(`document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)`); i++) await sleep(120); };

  console.log('== the menu and the words ==');
  await fresh();
  await go('dash');
  await press('#grpAds');
  await press('#secAds .navcol:has(#tabCbuild) .navcol-h');   // its group, Optimise: a drop-down
  await press('#tabCbuild');
  await drawn();
  await named();
  const menu = await ev(`[...document.querySelectorAll('#secAds .nav')].map(b => b.id)`);
  ok('in the menu right under Campaigns, with its picture', menu.indexOf('tabCbuild') === menu.indexOf('tabCamp') + 1 && await ev(`(() => { const s = getComputedStyle(document.getElementById('tabCbuild'), '::before'); return /url\\(/.test(s.maskImage || s.webkitMaskImage || ''); })()`), menu);
  eq('its title', await txt('#pageTitle'), 'Campaign builder');
  eq('five boxes, each with its count', await boxes(), [['Ready to launch', String(nReady)], ['Find', count(w => w.box === 'find')], ['Test', count(w => w.box === 'test')], ['Win', count(w => w.box === 'win')], ['Own brand', count(w => w.box === 'own')]]);
  let r = await rows();
  eq('25 of the ready words, most orders first', [r.length, r[0][0], r[1][0], r[0][2]], [25, 'cloth napkins', 'cloth napkins set of 12', '95']);
  eq('its columns', await ev(`[...document.querySelectorAll('#cbTable thead th')].slice(1).map(h => h.textContent.replace(/[ ▲▼]+$/, ''))`), ['Word', 'Found in', 'Orders', 'Sales', 'ACoS', 'Campaigns now', 'Start bid', 'Next step']);
  eq('one row: found in, orders, sales, ACoS, campaigns now, and today\'s cost a click plus 20%', r[0].slice(1, 7), ['Broad', '95', '$2,421', '21.0%', '1', '$0.74']);
  ok('…a word near the target starts at what the target allows', r.find(x => x[0] === 'linen napkins')[6] === '$0.75', r.find(x => x[0] === 'linen napkins'));
  eq('the product under the word is Amazon\'s word for it', await txt('#cbTable .cb-row small'), 'Napkin · Ridhi');
  ok('the rule is one line under the table', /3 orders, 10 clicks, ACoS 35% or less, in season, no exact keyword running\./.test(await txt('.cb-rule')), await txt('.cb-rule'));
  await still();
  await shot('builder-words-1440');
  await click('#cbTablePg [data-pkpg="1"]:not(.on)');
  eq('the next page holds the rest', [(await rows()).length, new RegExp(`Rows 26–${nReady} of ${nReady} words`).test(await txt('#cbTablePg'))], [nReady - 25, true]);
  await click('#cbTable [data-cbsort="s"]');
  r = await rows();
  ok('a heading sorts, and the address says so', r[0][0] === 'cloth napkins' && /sort=s/.test(await ev('location.hash')), [r[0], await ev('location.hash')]);
  await click('#cbTable [data-cbsort="o"]');
  await type('#cbQ', 'runner', 'input');
  r = await rows();
  ok('the search', r.length === 5 && r.every(x => /runner/.test(x[0])), r.map(x => x[0]));
  await type('#cbQ', 'B0PILLOW02', 'input');
  eq('…also by a size\'s ASIN', (await rows()).length, READY.B0PCVPARNT.length);
  await type('#cbQ', '', 'input');
  await type('#cbPf', 'SP|B0TCLPARNT');
  eq('one product', (await rows()).length, READY.B0TCLPARNT.length);
  await type('#cbPf', '');
  await click('#cbFilt');
  await click('#cbKind [data-cbkind="Phrase"]');
  await type('#cbMin', '10');
  r = await rows();
  eq('the filters: found by a phrase keyword, 10 orders or more', r.map(x => x[0]).sort(), all.filter(w => w.ready && w.how === 'PHRASE' && w.o >= 10).map(w => w.t).sort());
  eq('…the button counts them', await txt('#cbFilt'), 'Filters 2');
  await click('#cbKind [data-cbkind=""]');
  await type('#cbMin', '');
  await click('#cbFilt');
  await click('[data-cbbox="win"]');
  r = await rows();
  eq('Win: the words whose own exact keyword runs, with no box to tick and no Build', [r.map(x => x[0]).sort(), await ev(`document.querySelectorAll('#cbTable [data-cbtick], #cbTable [data-cbgo]').length`), await ev('location.hash')], [all.filter(w => w.box === 'win').map(w => w.t).sort(), 0, '#cbuild?box=win']);
  await click('[data-cbbox="find"]');
  await type('#cbQ', 'red napkins', 'input');
  eq('Find: a word a rule keeps back says why, and can still be built', [(await rows())[0].slice(-1)[0], await ev(`document.querySelectorAll('#cbTable [data-cbgo]').length`)], ['ACoS too highBuild', 1]);
  await type('#cbQ', '', 'input');
  await click('[data-cbbox="ready"]');

  console.log('== words ticked, and built ==');
  await click('#cbTable tbody tr:nth-child(1) .sta-cb');
  await click('#cbTable tbody tr:nth-child(2) .sta-cb');
  eq('two ticked: the way to build them', [await txt('.cb-sel b'), await txt('.cb-sel [data-cbpick]')], ['2 words picked', 'Build Napkin']);
  await shot('builder-words-picked');
  await click('.cb-sel [data-cbpick]');
  await until(`!!document.querySelector('.cb-camps')`, 15000, 'the build');
  let C = await camps();
  eq('Build holds those two, each strong word its own campaign', C.map(c => [c.label, c.words]), [['cloth napkins', 1], ['cloth napkins set of 12', 1]]);
  eq('the campaign\'s name: product, ASIN, type, word', C[0].name, 'Napkin - B0NAPPARNT - Exact - cloth napkins');
  const chip = k => ev(`(document.querySelector('.cb-chip[data-cbleft="${k}"] b') || {}).textContent || ''`);
  eq('the other ready words wait beside it', await chip('you'), String(READY.B0NAPPARNT.length - 2));
  await click('.cb-chip[data-cbleft="you"]');
  await click('.cb-outl [data-cbadd]');
  eq('…one added by hand', (await camps()).length, 3);

  console.log('== a whole product ==');
  await click('#cbAgain');
  await until(`!(document.querySelector('.cb-chip[data-cbleft="you"]'))`, 8000, 'the build begun again');
  eq('Start again: the same product, with every ready word of it', await ev(`Number(document.querySelector('.cb-ch span').textContent.split(' ')[0])`), READY.B0NAPPARNT.length);
  await go('cbuild?tab=build');
  await until(`document.querySelectorAll('.cb-ps .cb-p').length > 3 && /Napkin/.test(document.querySelector('.cb-ps').textContent)`, 20000, 'the products to pick from');
  await sleep(500);
  ok('Build with no product yet: the products to pick, most ready sales first', /^Napkin/.test(await txt('.cb-ps .cb-p b')) && await ev(`document.querySelectorAll('.cb-ps .cb-p').length`) === 4, await txt('.cb-ps'));
  await shot('builder-pick');
  // the page fills in and draws itself again while the mouse is down on a product: the press counts (24 Dec 2026: 4 of 318 openings lost it)
  const spot = n => ev(`(() => { const b = document.querySelectorAll('.cb-ps .cb-p')[${n}].getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
  const mouse = (type, at) => H.send('Input.dispatchMouseEvent', Object.assign({ type, button: 'left', clickCount: 1 }, at));
  await ev(`window.__clicks = 0; document.getElementById('paneCbuild').addEventListener('click', e => { if (e.target.closest('[data-cbpick]')) window.__clicks++; }, true)`);
  const pressed = async (from, to, draw) => { const a = await spot(from), b = await spot(to); await ev('window.__clicks = 0'); await mouse('mousePressed', a); if (draw) await Hm('renderBuilder(); 1'); await mouse('mouseReleased', b); await sleep(400);
    const got = [await ev('window.__clicks'), await Hm('CB.b ? CB.b.key : null')]; await Hm(`CB.b = null; CB.tab = 'build'; renderBuilder(); 1`); await sleep(200); return got; };
  eq('a product pressed while the page is drawn again: it opens, with one click', await pressed(0, 0, true), [1, 'SP|B0NAPPARNT']);
  eq('…as when nothing is drawn', await pressed(0, 0, false), [1, 'SP|B0NAPPARNT']);
  eq('…let go on another product: nothing opens', await pressed(0, 1, true), [0, null]);
  await click('.cb-ps .cb-p');
  await until(`!!document.querySelector('.cb-camps')`, 15000, 'the build');
  await until(`!/Reading the listings/.test(document.querySelector('.cb-foot').textContent)`, 20000, 'the listings read');
  eq('the address holds the build', await ev('location.hash'), '#cbuild?tab=build&p=SP%7CB0NAPPARNT');
  C = await camps();
  const strong = READY.B0NAPPARNT.filter(w => w[1] >= 10), more = READY.B0NAPPARNT.length - strong.length;
  eq('10 orders or more: a campaign each; the others share one', C.map(c => [c.label.replace(/ [▴▾]$/, ''), c.words]), strong.map(w => [w[0], 1]).concat([['More good words', more]]));
  // 820 clicks at $0.62 over the 30 days of the window: $16.95 a day, plus 20%, whole dollars up
  eq('the first one: its start bid and its budget a day', [C[0].bid, C[0].bud], ['0.74', 21]);
  ok('no campaign under $5 a day, and the total is their sum', C.every(c => c.bud >= 5) && Number(await ev(`document.querySelector('[data-cbtotal]').value`)) === C.reduce((t, c) => t + c.bud, 0), C.map(c => c.bud));
  eq('what is left out, by reason', [await chip('win'), await chip('own'), await chip('acos')], ['2', '1', '2']);
  eq('they start paused', await txt('.cb-step .segbtn.on'), 'Paused');
  // the locked "Apply to Amazon" (26 Dec 2026; every other place: tests/sellora-ads-apply-everywhere-chrome-test.js)
  const lock = sel => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].map(e => { const b = e.querySelector('.pk-apply'), y = e.querySelector('.pk-lwhy'); return !b || !y || !b.getClientRects().length || !y.getClientRects().length ? 'not there' : [b.innerText.trim(), b.disabled && b.matches('.is-locked') ? 'shut' : 'open', y.innerText.trim()].join(' · '); })`);
  eq('beside the build\'s buttons: the locked "Apply to Amazon", shut, with why', await lock('#cbBody .cb-foot'), ["🔒 Apply to Amazon · shut · Apply is locked: Sellora can't change ads at Amazon yet. Use Send to review for now."]);
  eq('the four best-selling sizes that can be launched (Sage has 10 days of stock)', [await txt('.cb-szbtn'), await Hm(`JSON.stringify(cbBuild(cbModel()).on.map(x => x.sku))`)], ['4 best-selling sizes ▾', J(['NAP-NAT-20', 'NAP-WHT-20', 'NAP-BGE-20', 'NAP-RED-20'])]);
  eq('the stock was never read: that check is open, nothing can be sent or downloaded', [await checks(), await can()], [[['In stock', 'ask'], ['Listing active', 'ok'], ['No double words', 'ok']], [['test', false], ['review', false], ['file', false]]]);
  ok('…in words', /The stock could not be read\./.test(await txt('.cb-saywhy')), await txt('.cb-saywhy'));
  await stockAt(1);
  eq('three green checks: all buttons on', [await checks(), await can()], [[['In stock', 'ok'], ['Listing active', 'ok'], ['No double words', 'ok']], [['test', true], ['review', true], ['file', true]]]);
  await still();
  await shot('builder-build-1440');
  await shot('builder-build-full', true);
  await click('.cb-szbtn');
  eq('the sizes, the best seller first', await ev(`[...document.querySelectorAll('.cb-sz b')].map(b => b.textContent)`), FAMS[0][3].map(x => x[2]));
  await click('.cb-sz:nth-child(3) .sta-cb');
  ok('a size with too little stock: that check is red, both ways out are shut, and it says which', J((await checks())[0]) === J(['In stock', 'no']) && (await can()).every(b => !b[1]) && /1 of 5 sizes under 30 days of stock: Sage/.test(await txt('.cb-saywhy')), [await checks(), await can(), await txt('.cb-saywhy')]);
  await shot('builder-build-stock');
  await click('.cb-sz:nth-child(3) .sta-cb');
  await click('.cb-szbtn');
  // a size that is not in search any more, and a word that has got its own exact keyword
  await Hm(`LM.list.SP.set('NAP-WHT-20', Object.assign({}, LM.list.SP.get('NAP-WHT-20'), { as: 'BUYABLE' })); renderBuilder(); 1`);
  ok('a size not in search: the listing check is red', J((await checks())[1]) === J(['Listing active', 'no']) && (await can()).every(b => !b[1]), [await checks(), await txt('.cb-saywhy')]);
  await Hm(`LM.list.SP.set('NAP-WHT-20', Object.assign({}, LM.list.SP.get('NAP-WHT-20'), { as: 'BUYABLE,DISCOVERABLE' })); renderBuilder(); 1`);
  await type('[data-cbtgt]', '20');
  C = await camps();
  ok('a lower target ACoS: the words over it leave, the bids come down', C.length < strong.length + 1 && Number(await chip('acos')) > 2, [C.map(c => c.label), await chip('acos')]);
  await type('[data-cbtgt]', '35');
  await type('[data-cbtotal]', '120');
  C = await camps();
  ok('a budget typed for all of them is shared out, to the cent', Math.abs(C.reduce((t, c) => t + c.bud, 0) - 120) < 0.005 && C.every(c => c.bud >= 5) && C[0].bud === Math.max(...C.map(c => c.bud)), C.map(c => c.bud));
  await type(`[data-cbbid]`, '0.9');
  eq('a start bid typed by hand stays', (await camps())[0].bid, '0.90');
  await click('.cb-crow:nth-child(2) [data-cbdrop]');
  ok('a word taken out', (await camps()).length === strong.length && await chip('you') === '1', (await camps()).map(c => c.label));
  await click('[data-cbopen="rest"]');
  eq('the shared campaign opens on its words', await ev(`document.querySelectorAll('.cb-camps .cb-wrow').length`), more);
  await shot('builder-build-open');
  await click('[data-cbopen="rest"]');

  console.log('== to the review list, and as a file ==');
  await ev(`(() => { window.__files = []; const real = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__files.push(this.download); else real.call(this); }; })()`);
  await click('[data-cbdo="review"]');
  await until(`!!document.querySelector('.cb-done')`, 15000, 'sent to review');
  ok('Send to review: said in one line, and no file was made', new RegExp(`^Sent to the review list: ${strong.length} campaigns, ${READY.B0NAPPARNT.length - 1} words\\.$`).test(await txt('.cb-done h3')) && (await ev('window.__files.length')) === 0, await txt('.cb-done h3'));
  await click('.cb-done [data-undoadd]');      // (its Undo, 26 Dec 2026: off the list, and the build back as it was, to send again)
  await until(`!document.querySelector('.cb-done') && !!document.querySelector('[data-cbdo="review"]:not([disabled])')`, 15000, 'the build again');
  eq('Undo: the build is back with the same campaigns, and the launch is off the list', [(await camps()).length, /^Taken back: 1 change\./.test(await txt('#pkToast')), await ev(`[...window.__FB.STORE.entries()].filter(([k]) => /^adsActions\\//.test(k)).map(x => x[1].status)`)], [strong.length, true, ['removed']]);
  await ev(`(() => { for (const k of [...window.__FB.STORE.keys()]) if (k.startsWith('adsActions/')) window.__FB.STORE.delete(k); return 1; })()`);
  await Hm(`ST_RL.items = []; ST_RL.stamp++; 1`);
  await click('[data-cbdo="review"]');
  await until(`!!document.querySelector('.cb-done')`, 15000, 'sent to review again');
  const docs = () => ev(`JSON.stringify([...window.__FB.STORE.entries()].filter(([k]) => /^adsActions\\//.test(k)).map(x => x[1]))`).then(JSON.parse);
  let A = await docs();
  eq('one item, waiting for a yes', A.map(x => [x.kind, x.status, x.launch.state, x.launch.camps.length]), [['launch', 'review', 'paused', strong.length]]);
  await shot('builder-sent');
  await click('.cb-done [data-cbrl]');
  await until(`!document.getElementById('stRl').classList.contains('hide') && /Launch/.test(document.getElementById('stRlTable').textContent)`, 10000, 'the launch in the review list');
  ok('it is one line of the shared review list', /Launch campaigns/.test(await txt('#stRlTable')) && /Napkin/.test(await txt('#stRlTable')), await txt('#stRlTable'));
  await still();
  await shot('builder-review-list');
  await Hm(`staRlClose(); 1`);
  await click('.cb-done [data-cbagain]');
  await until(`!document.querySelector('.cb-done')`, 8000, 'back to the build');
  const left = await ev(`[...document.querySelectorAll('.cb-ps .cb-p b')].map(b => b.textContent)`);
  ok('its words are taken now: the word taken out by hand is the one still ready there', left.length === 4 && /^1 word/.test(await ev(`[...document.querySelectorAll('.cb-ps .cb-p')].find(b => /Napkin/.test(b.textContent)).querySelector('em').textContent`)), await txt('.cb-ps'));
  await click('.cb-ps .cb-p');
  await until(`!!document.querySelector('.cb-camps')`, 15000, 'the next product');
  await stockAt(1);
  eq('the next product, all green', [await txt('.cb-pn b'), (await checks()).every(c => c[1] === 'ok')], ['Tablecloth', true]);
  await click('[data-cbdo="file"]');
  await until(`!!document.querySelector('.cb-done')`, 15000, 'the file');
  const F = await ev('window.__files');
  ok('Download bulk file: one Excel file with the brand in its name', F.length === 1 && /^sellora-bulk-launch-Ridhi-\d{4}-\d\d-\d\d\.xlsx$/.test(F[0]), F);
  A = await docs();
  const it = A.find(x => x.status === 'exported') || { bulkRows: [], launch: { camps: [] } }, R = it.bulkRows, ent = e => R.filter(x => x.Entity === e), nT = READY.B0TCLPARNT.length, sT = READY.B0TCLPARNT.filter(w => w[1] >= 10).length;
  eq('its rows, kept with the item: a campaign and an ad group each, two sizes in each, every word once', ['Campaign', 'Ad Group', 'Product Ad', 'Keyword'].map(e => ent(e).length), [sT + 1, sT + 1, (sT + 1) * 2, nT]);
  ok('…new campaigns, paused, exact, starting after today', R.every(x => x.Operation === 'Create') && ent('Campaign').every(x => x.State === 'paused' && String(x['Start Date']) > TODAY.replace(/-/g, '')) && ent('Keyword').every(x => x['Match Type'] === 'exact' && Number(x.Bid) > 0), R.slice(0, 2));
  ok('the next steps are said: where the file goes, and that they start paused', /Campaign manager, Bulk operations, Upload/.test(await txt('.cb-done')) && /paused/.test(await txt('.cb-done')), await txt('.cb-done'));
  await shot('builder-downloaded');
  await click('.cb-done [data-cbagain]');
  await click('.cb-ps .cb-p');
  await until(`!!document.querySelector('.cb-camps')`, 15000, 'a third product');
  await stockAt(1);
  await click('[data-cbdo="test"]');
  await until(`!!document.querySelector('.cb-done')`, 15000, 'the test file');
  A = await docs();
  const T = A.find(x => x.launch && x.launch.test) || { bulkRows: [] };
  eq('Small test file: one paused campaign, one size, one word, $5 a day', [T.bulkRows.map(x => x.Entity), T.bulkRows[0] && T.bulkRows[0].State, T.bulkRows[0] && Number(T.bulkRows[0]['Daily Budget'])], [['Campaign', 'Ad Group', 'Product Ad', 'Keyword'], 'paused', 5]);
  await click('.cb-done [data-cbagain]');
  await until(`!!document.querySelector('.cb-camps')`, 8000, 'the build again');
  ok('…and the build is still there', (await camps()).length > 0);
  await Hm(`ME.admin = false; ME.adsApply = false; renderBuilder(); 1`);
  eq('someone who may not download: "Send to review" only', await can(), [['review', true], ['file', false]]);
  await Hm(`ME.admin = true; renderBuilder(); 1`);

  console.log('== the other goals ==');
  await fresh();
  await go('cbuild?tab=build');
  await until(`document.querySelectorAll('.cb-pickp .cb-goal').length === 4 && /Napkin/.test((document.querySelector('.cb-ps') || {}).textContent || '')`, 20000, 'the four goals');
  eq('four goals over the products', await ev(`[...document.querySelectorAll('.cb-goal b')].map(b => b.textContent)`), ['Best words', 'New product', 'Own brand', 'Rivals']);
  await click('[data-cbgoal="new"]');
  await until(`document.querySelectorAll('.cb-ps .cb-p').length === 1`, 20000, 'the products with no ads');
  ok('New product: only the one with stock and no ads', /B0NEWPARNT · Ridhi/.test(await txt('.cb-ps')) && /420\s*in stock/.test(await txt('.cb-ps')), await txt('.cb-ps'));
  await shot('goals-pick');
  const listed = () => until(`!!document.querySelector('.cb-camps') && !/Reading the listings/.test(document.querySelector('.cb-foot').textContent)`, 20000, 'the build with its listings read');
  await click('.cb-ps .cb-p');
  await listed();
  await stockAt(1);
  C = await camps();
  eq('an auto campaign, and a phrase campaign: the words that hold another one, or are five words long, are left out', [C.map(c => c.label.replace(/ [▴▾]$/, '')), C[1].words], [['Auto campaign', 'Phrase campaign'], 7]);
  ok('its words are what sells for your other napkins, two to four words each', await ev(`[...document.querySelectorAll('.cb-camps .cb-wrow:not(.cb-blocked) .cb-w')].map(t => t.firstChild.textContent).every(t => /napkins/.test(t) && t.split(' ').length > 1 && t.split(' ').length < 5)`), await txt('.cb-camps'));
  eq('three green checks for a product that sold nothing yet', [await checks(), await can()], [[['In stock', 'ok'], ['Listing active', 'ok'], ['No double words', 'ok']], [['test', true], ['review', true], ['file', true]]]);
  await click('[data-cbopen="auto"]');
  ok('the auto campaign blocks each of them from day 1', /Blocked here from day 1, so each search has one place: cloth napkins, /.test(await txt('.cb-blocked')), await txt('.cb-blocked'));
  await still();
  await shot('goal-new-1440', true);
  const typeIn = async v => { await click('[data-cbtype]'); await ev(`(() => { const e = document.querySelector('[data-cbtype]'); e.value = ${J(v)}; })()`); await H.key('Enter'); await sleep(300); };
  await typeIn('woven boho napkins');
  ok('a word typed, and Enter: it is the first of the phrase campaign', /^woven boho napkins/.test(await ev(`document.querySelector('.cb-camps .cb-wrow:not(.cb-blocked) .cb-w').textContent`)), await txt('.cb-camps'));
  await click('[data-cbgoal="own"]');
  await until(`document.querySelectorAll('.cb-ps .cb-p').length > 3`, 8000, 'the products to show for the brand');
  ok('Own brand: a product with no ads and no sales is not one to show; the others are', !/B0NEWPARNT/.test(await txt('.cb-ps')) && /B0NAPPARNT/.test(await txt('.cb-ps')), await txt('.cb-ps'));
  await click('[data-cbpick="SP|B0NAPPARNT"]');
  await listed();
  C = await camps();
  eq('your brand words, and your own product pages', C.map(c => c.label.replace(/ [▴▾]$/, '')), ['Your brand words', 'Your product pages']);
  await click('[data-cbopen="pages"]');
  ok('each page links to Amazon, with its title', await ev(`[...document.querySelectorAll('.cb-wrow a')].every(a => /^https:\\/\\/www\\.amazon\\.com\\/dp\\/B0[A-Z0-9]{8}$/.test(a.href) && a.target === '_blank')`) && /Napkins, 100% cotton/.test(await txt('.cb-ptt')), await txt('.cb-ptt'));
  await still();
  await shot('goal-own-1440', true);
  await click('[data-cbgoal="rivals"]');
  await until(`/Type the ASINs/.test(document.getElementById('cbBody').textContent)`, 8000, 'the goal Rivals');
  await typeIn('https://www.amazon.com/dp/B0RIVAL001 B0RIVAL002, b0rival003');
  C = await camps();
  eq('Rivals: links and ASINs, one campaign', [C.map(c => c.label.replace(/ [▴▾]$/, '')), C[0].words], [['Rivals\' pages'], 3]);
  await typeIn('B0NAPKIN02');
  ok('your own product is refused, with the reason', /It is one of your own products/.test(await txt('#pkToast')) && (await camps())[0].words === 3, await txt('#pkToast'));
  await still();
  await shot('goal-rivals-1440', true);

  console.log('== a draft for the team ==');
  await click('[data-cbdraft]');
  await until(`/Draft saved/.test(document.getElementById('pkToast').textContent)`, 10000, 'the draft saved');
  A = await docs();
  eq('one item in the shared list, a draft, waiting for nobody', [A.length, A[0].status, await txt('#cbRlN')], [1, 'draft', '0']);
  const link = await ev('location.hash');
  ok('its address opens it', /d=a[a-z0-9]+/.test(link), link);
  await click('#cbTabs [data-cbtab="launched"]');
  await until(`!!document.querySelector('.lnd-d')`, 8000, 'the draft under Launched');
  ok('under Launched for everyone: product, goal, what it holds', /Napkin\s*Rivals · Ridhi\s*1 campaign, 3 pages/.test(await txt('.lnd-d')), await txt('.lnd-d'));
  await click('[data-lnddraft]');
  await listed();
  eq('Open: the same build', [(await camps())[0].words, await ev(`document.querySelector('.cb-goal.on b').textContent`)], [3, 'Rivals']);
  await click('#cbTabs [data-cbtab="launched"]');
  await click('[data-lnddel]');
  ok('Delete asks once more', await txt('[data-lnddel]') === 'Yes, delete');
  await click('[data-lnddel]');
  await until(`!document.querySelector('.lnd-d')`, 8000, 'the draft gone');
  ok('…and it is gone', /No campaign was launched from here yet/.test(await txt('#cbBody')), await txt('#cbBody'));

  console.log('== Launched ==');
  MODE.store = Object.assign({}, STORE, MADE);
  const NOW = LATER();
  MODE.answer = q => (LISTS[q.cache] ? { ok: true, data: LISTS[q.cache] } : NOW[q.cache] ? { ok: true, data: NOW[q.cache] } : undefined);
  await fresh();
  await go('cbuild?tab=launched');
  await until(`document.querySelectorAll('.lnd-row').length === 5 && /since each campaign began/.test(document.getElementById('cbBody').textContent) && /Napkin/.test(document.querySelector('.lnd-row small').textContent + document.querySelector('.lnd-ds').textContent)`, 30000, 'the launched campaigns with their days');
  await named().catch(() => 0);
  const rowsL = () => ev(`[...document.querySelectorAll('.lnd-row')].map(r => [...r.children].map(c => [...c.childNodes].filter(n => !(n.matches && n.matches('.lnd-copy, .lnd-tk'))).map(n => n.textContent).join('').replace(/\\s+/g, ' ').trim()))`);
  let RL = await rowsL();
  eq('five campaigns, the newest launch first', RL.map(x => x[2].replace(/\d+ \w+$/, '').trim()), ['Waiting for uploadDownloaded', `Day ${await Hm(`staDayNo(lndList()[1].st.since)`)} of 30Too early to judge`, 'RunningSince', 'RunningSince', 'Paused at AmazonThere since']);
  ok('the first 30 days: no verdict, only the day it is judged from', /^Judged from \d+ \w+$/.test(RL[1][6]) && !(await ev(`!!document.querySelectorAll('.lnd-row')[1].querySelector('.cb-good, .cb-over')`)), RL[1]);
  ok('after that its ACoS is held against its target', RL[2][6] === 'On target' && RL[3][6] === 'Over its target: lower its bids' && await ev(`!!document.querySelectorAll('.lnd-row')[2].querySelector('.cb-good') && !!document.querySelectorAll('.lnd-row')[3].querySelector('.cb-over')`), [RL[2], RL[3]]);
  eq('each has a Copy beside it', await ev(`document.querySelectorAll('.lnd-row .lnd-copy').length`), 5);
  ok('a campaign opens in Campaigns', /^#camp\?brand=SP&cp=n0$/.test(await ev(`document.querySelectorAll('.lnd-row')[2].querySelector('a').getAttribute('href')`)));
  eq('the two drafts, the newest first', await ev(`[...document.querySelectorAll('.lnd-d b')].map(b => b.textContent)`), ['Napkin', 'Pillow cover']);
  ok('the word that has its orders can be blocked in the old campaigns, and the tab counts it', /cloth napkins/.test(await txt('.lnd-w')) && /6 orders in its new campaign · 1 old campaign, \$\d+ in 30 days/.test(await txt('.lnd-w')) && await txt('#cbTabs .sta-n') === String(await ev(`document.querySelectorAll('.lnd-w').length`)), await txt('.lnd-neg'));
  eq('…with the locked "Apply to Amazon" once over them, not on each word', await lock('.lnd-neg'), ["🔒 Apply to Amazon · shut · Apply is locked: Sellora can't change ads at Amazon yet. Use Block for now."]);
  await click('.lnd-w [data-lndopen]');
  ok('…opened: where, and what it sold there', /Napkins - Broad/.test(await txt('.lnd-old')) && /95 orders/.test(await txt('.lnd-old')), await txt('.lnd-old'));
  await still();
  await shot('launched-1440', true);
  const nW = await ev(`document.querySelectorAll('.lnd-w').length`);
  await click('.lnd-w [data-lndblock]');
  await until(`document.querySelectorAll('.lnd-w').length === ${nW - 1}`, 10000, 'the word sent');
  A = (await docs()).filter(x => x.kind === 'neg');
  eq('Block: a negative exact in the old ad group, waiting in the review list', A.map(x => [x.status, x.term, x.neg.type, x.neg.level, x.lid]), [['review', 'cloth napkins', 'negativeExact', 'ag', 'launchNap']]);
  eq('…counted on this page\'s Review list button', await txt('#cbRlN'), '1');

  console.log('== every width, light and dark ==');
  await fresh();
  await go('cbuild');
  await drawn();
  await named();
  const VIEWS = [['words', async () => { await click('#cbTabs [data-cbtab="words"]'); }], ['build', async () => { await Hm(`cbStart('SP|B0NAPPARNT'); 1`); await until(`!!document.querySelector('.cb-camps')`, 15000, 'the build'); await until(`!/Reading the listings/.test(document.querySelector('.cb-foot').textContent)`, 20000, 'the listings read'); await stockAt(1); }],
    ['new', async () => { await Hm(`cbStart('SP|B0NEWPARNT', '', null, 'new'); CB.b.open = new Set(['auto', 'phrase']); 1`); await stockAt(1); await listed(); }], ['launched', async () => { await click('#cbTabs [data-cbtab="launched"]'); await Hm(`LNDS.open = (lndBlocks(cbModel())[0] || {}).id || ''; renderBuilder(); 1`); await until(`document.querySelectorAll('.lnd-row').length === 5`, 15000, 'the launched campaigns'); }]];
  for (const [w, h, m] of [[1440, 900], [1280, 800], [1170, 900], [760, 900], [390, 844, true]]) {
    await size(w, h, m);
    await sleep(500);
    for (const [k, open] of VIEWS) {
      await open();
      await sleep(400);
      ok(`${w} px, ${k}: no sideways scroll`, (await sideways()) <= 0, await sideways());
      const cut = await ev(`[...document.querySelectorAll('#cbBoxes .adx-box, #cbBody .cb-step, #cbBody .cb-foot, #cbBody button, #cbBody .cb-inb, #cbBody .cb-crow td, #cbBody .lnd-row td, #cbBody .lnd-d, #cbBody .lnd-w, .cb-bar')].filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map(e => e.tagName + '.' + e.className + ' ' + e.textContent.trim().slice(0, 30) + ' ' + e.scrollWidth + '/' + e.clientWidth).slice(0, 6)`);
      ok(`${w} px, ${k}: nothing is cut off`, !cut.length, cut);
      if (w >= 1170 && (k === 'words' || k === 'launched')) { const t = await ev(`(() => { const t = document.getElementById('cbTable'); return [Math.ceil(t.getBoundingClientRect().width), t.parentElement.clientWidth]; })()`); ok(`${w} px, ${k}: the whole table without scrolling`, t[0] <= t[1] + 1, t); }
      if (w === 390) {
        const small = await ev(`[...document.querySelectorAll('#cbBody button, #cbBody select, #cbBody input:not([type=checkbox]), #cbTabs button')].filter(e => e.getClientRects().length && !e.disabled && !e.closest('thead')).map(e => [e.textContent.trim().slice(0, 20) || e.getAttribute('aria-label') || '', Math.round(e.getBoundingClientRect().height)]).filter(x => x[1] < 32).slice(0, 6)`);
        ok(`${w} px, ${k}: every button and box is high enough for a thumb`, !small.length, small);
        if (k === 'words') {
          await shot('builder-words-390-top');
          await click('#cbFilt');
          await type('#cbSort', 'acos.up');
          const o = (await rows()).map(x => parseFloat(x[4]));
          ok(`${w} px: no headings to press, so Filters sorts too`, o.every((v, i) => !i || v >= o[i - 1]), o);
          await shot('builder-words-390-filters');
          await type('#cbSort', 'o');
          await click('#cbFilt');
        }
      }
      await shot(`builder-${k}-${w}`, w <= 760);
    }
  }
  await size(1440, 900);
  await sleep(300);
  for (const t of ['light', 'dark']) {
    await theme(t);
    for (const [k, open] of VIEWS) {
      await open();
      if (k === 'build') { await click('.cb-szbtn'); await click('.cb-chip'); }
      if (k === 'new') { await click('[data-cbgoal="best"]'); await sleep(200); await open(); }
      await sleep(300);
      await still();
      const seen = await H.measure('#paneCbuild'), dim = seen.filter(x => x.ratio != null && x.ratio < x.need), small = seen.filter(x => x.size < 12);
      ok(`${t}, ${k}: every text is readable`, seen.length > 60 && !dim.length, [seen.length, dim.slice(0, 6)]);
      ok(`${t}, ${k}: no text under 12 px`, !small.length, small.slice(0, 6));
      if (t === 'dark') await shot('builder-' + k + '-dark');
    }
  }
  await size(390, 844, true);
  await VIEWS[1][1]();
  await still();
  await shot('builder-build-390-dark', true);
  await VIEWS[3][1]();
  await still();
  await shot('builder-launched-390-dark', true);
  await size(1440, 900);
  await theme('light');

  console.log('== a link to a build, a failed read, nothing yet ==');
  MODE.store = STORE;
  MODE.answer = q => (LISTS[q.cache] ? { ok: true, data: LISTS[q.cache] } : undefined);
  await fresh();
  await go('cbuild?tab=build&p=CPC%7CB0PCVPARNT');
  await drawn();
  await until(`/Pillow cover/.test(document.getElementById('cbBody').textContent) && !!document.querySelector('.cb-camps')`, 20000, 'the linked build');
  ok('a link opens that product\'s build', await ev(`document.querySelector('[data-cbprod]').value`) === 'CPC|B0PCVPARNT');
  MODE.answer = null;
  MODE.fail = true;
  await fresh();
  await go('cbuild');
  await until(`!!document.querySelector('#cbBody [data-cbretry]')`, 30000, 'the failed read');
  ok('a failed read says so, with Try again', /read failed/.test(await txt('#cbBody')), await txt('#cbBody'));
  MODE.fail = false;
  MODE.answer = q => (LISTS[q.cache] ? { ok: true, data: LISTS[q.cache] } : undefined);
  await click('#cbBody [data-cbretry]');
  await drawn();
  await until(`document.querySelectorAll('#cbTable tr.cb-row').length === 25`, 20000, 'the words after Try again');
  ok('…which reads again', true);

  const errs = H.errs.filter(e => !/stand-in/.test(e));
  ok('no error in the browser', !errs.length, errs.slice(0, 4));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  setTimeout(() => process.exit(fail ? 1 : 0), 400);
})().catch(e => {
  console.log('  FAIL stopped: ' + (e && e.stack || e));
  console.log(`\n${pass} passed, ${fail + 1} failed`);
  try { H && H.stop(); } catch { /* gone */ }
  setTimeout(() => process.exit(1), 400);
});
