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
  const { ev, Hm, txt, click, shot, size, theme, fresh, signedIn, MODE } = H, T00 = Date.now(); let nth = 0;
  await H.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const L = window.__L = [], t = () => Math.round(performance.now()); ['mousedown', 'mouseup', 'click'].forEach(k => document.addEventListener(k, e => L.push([k, String(e.target.className || e.target.id || e.target.tagName).slice(0, 40), (e.target.closest && (e.target.closest('[data-cbpick]') || { dataset: {} }).dataset.cbpick) || '', t()]), true));
    const w = () => { const b = document.getElementById('cbBody'); if (!b) { setTimeout(w, 50); return; } new MutationObserver(() => L.push(['draw', t()])).observe(b, { childList: true }); }; w(); })()` });
  const until = async (code, ms, what) => { if (what === 'the build') nth++; try { return await H.until(code, ms, what); } catch (e) {
    console.log('@@WHY', what, 'nth', nth, 'at', Date.now() - T00, await ev('location.hash'), await Hm(`JSON.stringify({ tab: CB.tab, b: CB.b && CB.b.key, sel: [...CB.sel].length, done: !!CB.done, note: CB.note, box: CB.box, pane: TAB_NOW, st: !!ST.loaded, err: ST.loadErr })`).catch(x => x.message), await ev('JSON.stringify(window.__L.slice(-24))'), (await ev(`document.getElementById('cbBody').innerText.slice(0, 200)`)).replace(/\s+/g, ' '), H.errs.slice(-3).join(' | ')); throw e; } };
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
  await click('.cb-ps .cb-p');
  await until(`!!document.querySelector('.cb-camps')`, 15000, 'the build');
  const L = JSON.parse(await ev('JSON.stringify(window.__L)')), md = L.map(x => x[0]).lastIndexOf('mousedown'), mu = L.map(x => x[0]).lastIndexOf('mouseup');
  if (L.slice(md, mu).some(x => x[0] === 'draw')) console.log('@@SAVED', JSON.stringify(L.slice(md, md + 6)));
  console.log('@@RUN ok', Date.now() - T00, fail);
  H.stop(); process.exit(0);
})().catch(e => { console.log('@@RUN stopped', e.message); try { H.stop(); } catch { /* gone */ } process.exit(1); });
