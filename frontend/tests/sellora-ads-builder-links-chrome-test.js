/* OUR OWN TEST: Advertising › the Campaign builder opened from Search Term Analysis, Product Performance and Inventory Guard (PR 22, 23 Dec 2026) in a
 * real browser (headless Chrome), with real clicks, over tests/sellora-ads-harness.js: the page as the Sellora build makes it, made-up figures, an in-memory
 * Firebase, every outside address blocked. Nothing real is reached or saved.
 * What it checks: which rows get a link and which say why not (short of stock, over the target, no word, an exact keyword running, in a draft); what arrives:
 * brand, product, words, size, days, goal; a word with odd characters, many words at once, words of several products, a product and a word of the other
 * brand, a product Sellora does not know; a link pressed twice, Back and Forward, a reload, a page left half loaded; a build or a draft that is open already is
 * never replaced without asking (add, save, open, keep); an account that may not open the builder sees no link and is not let in by the address; no sideways
 * scroll on a phone, readable in light and dark. The sums themselves: tests/ads-builder-links-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.   One part only: node … links | odd | others | builds | slow | access
 *   node tests/sellora-ads-builder-links-chrome-test.js */
'use strict';
const { canRun, start, sleep, CACHE, WEEKS, YEST, add } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 1200) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- a made-up account ---------------- */
// [brand, family, Amazon's product type, its name, [[ASIN, SKU, size, units a day, units in stock, units in FC transfer, no ads]…]]
const FAMS = [
  ['SP', 'B0NAPPARNT', 'NAPKIN', 'Cloth napkins', [['B0NAPKIN01', 'NAP-NAT-20', 'Natural · 20 x 20', 24, 1900, 0], ['B0NAPKIN02', 'NAP-WHT-20', 'White · 20 x 20', 17, 1500, 0], ['B0NAPKIN03', 'NAP-SGE-20', 'Sage · 20 x 20', 0, 60, 0, true]]],
  ['SP', 'B0LOWPARNT', 'TABLECLOTH', 'Tablecloth', [['B0LOWTC001', 'TC-60-84', '60 x 84', 14, 140, 0]]],                    // 10 days of stock
  ['SP', 'B0FCTPARNT', 'TABLE_RUNNER', 'Table runner', [['B0FCTRUN01', 'RUN-14-72', '14 x 72', 10, 60, 540]]],                  // 6 days, and 54 more on their way between warehouses
  ['SP', 'B0OVRPARNT', 'PLACEMAT', 'Placemats', [['B0OVRMAT01', 'MAT-NAT-4', 'Natural · 13 x 19', 8, 900, 0]]],                 // its ads are over the target; one word is not
  ['SP', 'B0NONPARNT', 'APRON', 'Apron', [['B0NONAPR01', 'APR-BLU-1', 'Blue · one size', 6, 700, 0]]],                          // no word is ready
  ['CPC', 'B0PCVPARNT', 'PILLOW_COVER', 'Pillow covers', [['B0PILLOW01', 'PIL-NVY-18', 'Navy · 18 x 18', 20, 2100, 0]]],
  // no ads yet
  ['SP', 'B0NEWPARNT', 'NAPKIN', 'Boho cloth napkins', [['B0NEWNAPK1', 'BOH-CLY-20', 'Clay · 20 x 20', 0, 240, 0, true], ['B0NEWNAPK2', 'BOH-SND-20', 'Sand · 20 x 20', 0, 180, 0, true]]],
  ['SP', 'B0SHTPARNT', 'CURTAIN', 'Curtains', [['B0SHTCUR01', 'CUR-WHT-84', 'White · 52 x 84', 4, 44, 0, true]]],               // sells without ads, 11 days of stock
  ['CPC', 'B0DRFPARNT', 'TOTE_BAG', 'Tote bag', [['B0DRFTOT01', 'TOT-NAT-1', 'Natural · one size', 0, 90, 0, true]]],           // a draft has its first campaigns
];
// the words: [term, orders, clicks, a click's cost, ACoS %, found by]
const ODD = ['napkins 20" x 20" (set of 12)', 'b&w napkins + rings', 'serviettes en coton été', '100% cotton napkins', "women's day napkins", 'napkins a/b = c?d#e'];
const WORDS = {
  B0NAPPARNT: [['cloth napkins', 95, 820, 0.62, 21, 'BROAD'], ['cloth napkins', 6, 60, 0.6, 24, 'AUTO'], ['linen napkins', 27, 260, 0.71, 33, 'AUTO'], ['cotton napkins', 33, 290, 0.58, 26, 'PHRASE'], ['napkins', 60, 700, 0.7, 30, 'EXACT'], ['red napkins', 5, 90, 0.6, 58, 'AUTO'], ['party napkins', 1, 15, 0.4, 20, 'AUTO']]
    .concat(ODD.map((t, i) => [t, 9 - i, 60, 0.5, 20 + i, 'AUTO']), Array.from({ length: 60 }, (x, i) => [`napkins color ${String(i + 1).padStart(2, '0')}`, 3, 30, 0.4, 22, 'AUTO'])),
  B0LOWPARNT: [['cotton tablecloth', 30, 260, 0.7, 28, 'BROAD'], ['rectangle tablecloth', 24, 230, 0.68, 30, 'AUTO']],
  B0FCTPARNT: [['cotton table runner', 13, 120, 0.6, 24, 'AUTO'], ['woven table runner', 4, 38, 0.52, 25, 'PHRASE']],
  B0OVRPARNT: [['woven placemats', 12, 110, 0.6, 27, 'AUTO'], ['placemats', 9, 700, 0.8, 95, 'BROAD'], ['kitchen placemats', 4, 300, 0.7, 88, 'AUTO']],
  B0NONPARNT: [['kitchen apron', 2, 60, 0.6, 60, 'AUTO'], ['apron', 9, 100, 0.7, 30, 'EXACT']],
  B0PCVPARNT: [['navy pillow covers', 26, 240, 0.6, 27, 'AUTO'], ['18 x 18 pillow covers', 19, 180, 0.62, 29, 'BROAD'], ['cotton napkins', 4, 40, 0.5, 22, 'AUTO']],
};
const AUTO = 'TARGETING_EXPRESSION_PREDEFINED', HOW = { AUTO: 'Auto', BROAD: 'Broad', PHRASE: 'Phrase', EXACT: 'Exact' }, r2 = v => Math.round(v * 100) / 100;
const AT = CACHE.daily.at, S0 = CACHE.stSettled.d.SP, D = { SP: null, CPC: null }, MINE = b => FAMS.filter(f => f[0] === b), SIZES = b => MINE(b).flatMap(f => f[4].map(x => [f, x]));
for (const b of ['SP', 'CPC']) {
  const rows = [], tg = [], names = {}, ag = { rows: [], groups: {}, parent: {}, names }, ent = { kw: [], tg: [], neg: [], cp: {}, ag: {} };
  MINE(b).forEach(([, par, , nm, all]) => {
    const sizes = all.filter(x => !x[6]);
    all.forEach(([a]) => { ag.parent[a] = par; });
    if (sizes.length) Object.keys(HOW).forEach(k => {
      const cid = `c${k[0]}${par}`, g = `a${k[0]}${par}`, mine = (WORDS[par] || []).filter(w => w[5] === k), mt = k === 'AUTO' ? AUTO : k, kw = k === 'AUTO' ? 'close-match' : nm.toLowerCase();
      if (!mine.length) return;
      names[cid] = `${nm} - ${HOW[k]}`;
      names[g] = `${nm} ${HOW[k].toLowerCase()}`;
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
const of = k => ({ at: AT, d: { SP: D.SP[k], CPC: D.CPC[k] } }), byA = f => Object.fromEntries(['SP', 'CPC'].map(b => [b, Object.fromEntries(SIZES(b).filter(([, x]) => x[3] > 0).map(([, x]) => [x[0], f(x)]))]));
const DAYS45 = Array.from({ length: 45 }, (x, i) => add(YEST, i - 44)), past = WEEKS.filter(w => w <= YEST);
Object.assign(CACHE, { stSettled: of('st'), srchTerm: of('st'), targeting: of('tg'), tgtSettled: of('tg'), adGroup: of('ag'), adEntities: of('ent'), stRecent: { at: AT, d: { SP: { rows: [], from: S0.to, to: YEST }, CPC: { rows: [], from: S0.to, to: YEST } } },
  weekly: Object.assign({}, CACHE.weekly, { rows: byA(x => Object.fromEntries(past.map(w => [w, [x[3] * 7, r2(x[3] * 7 * 24)]]))) }), dailyAsin: { at: AT, from: DAYS45[0], d: byA(x => Object.fromEntries(DAYS45.map(d => [d, [x[3], r2(x[3] * 24)]]))) },
  adsAsin: { at: AT, d: byA(x => Object.fromEntries(past.slice(-17).map(w => [w, [r2(x[3] * 7 * 3), x[3] * 6, x[3] * 100, x[3] * 2, r2(x[3] * 7 * 9)]]))) }, sessions: { at: AT, d: byA(x => Object.fromEntries(past.map(w => [w, [x[3] * 60, x[3] * 80, x[3] * 60]]))) } });
const IST = new Date(Date.now() + 5.5 * 3600e3 - 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const list = b => Object.fromEntries(SIZES(b).map(([f, [a, sku, z]]) => [sku, { sku, asin: a, as: 'BUYABLE,DISCOVERABLE', iss: [], pt: f[2], va: { color: z.split(' · ')[1] ? z.split(' · ')[0] : '', size: z.split(' · ').pop() } }]));
const LISTS = { lmMeta: { finishedAt: IST, kind: 'full', parts: { listings: { SP: ['lmL_SP'], CPC: ['lmL_CPC'] }, catalog: {} } }, lmL_SP: { items: list('SP') }, lmL_CPC: { items: list('CPC') } };
const STORE = { 'audit/weekly': { weeks: WEEKS, at: 'x', chunks: 2 }, 'adsSettings/SP': { fallbackTgt: 35, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 35, fallbackBe: 45 } };
for (const b of ['SP', 'CPC']) {
  STORE['health/' + b] = { at: '', chunks: 1, scope: null, parentNames: {} };
  STORE[`healthrows/${b}_0`] = { r: SIZES(b).map(([f, [a, sku, z, , q]]) => ({ s: sku, i: a, p: f[1], n: `${f[3]}, 100% cotton, ${z}`, nf: 1, q, st: 'Active', ch: 'AMAZON_NA' })) };
  STORE['weeklyrows/' + (b === 'SP' ? 0 : 1)] = { r: Object.fromEntries(SIZES(b).filter(([, x]) => x[3] > 0).map(([f, x]) => [x[0], { brand: b, parent: f[1], weeks: Object.fromEntries(past.map(w => [w, { u: x[3] * 7, rev: x[3] * 7 * 24, spend: x[6] ? 0 : x[3] * 7 * 3 }])) }])) };
  STORE['stock/' + b] = { at: '', m: Object.fromEntries(SIZES(b).map(([, x]) => [x[1], x[4]])), rsv: Object.fromEntries(SIZES(b).map(([, x]) => [x[1], [x[5], 0]])) };
}
const DAY = n => Date.now() - n * 864e5;
const DRAFT = (id, brand, par, prod, goal, camp, more) => ({ v: 2, id, brand, kind: 'launch', key: '', term: prod, target: par, cn: camp.n, what: '', why: '', by: 'Vansh', byEmail: 'vansh@example.com', status: 'draft', at: DAY(0.2), up: DAY(0.2),
  trail: [{ t: DAY(0.2), act: 'drafted', email: 'vansh@example.com', person: 'Vansh', dev: { id: 'd', label: 'Windows · Chrome 158', name: '' } }],
  launch: { v: 1, goal, pk: par, prod, state: 'paused', start: YEST, tgt: 35, camps: [camp] }, draft: Object.assign({ v: 1, goal, key: brand + '|' + par, state: 'paused', win: '30', force: [], drop: [], typed: [], bids: [], buds: [] }, more) });
STORE['adsActions/drafttote'] = DRAFT('drafttote', 'CPC', 'B0DRFPARNT', 'Tote bag', 'new', { n: 'Tote bag - B0DRFPARNT - Auto', type: 'auto', bud: 5, bid: 0.5, skus: ['TOT-NAT-1'], asins: ['B0DRFTOT01'], words: [] });

const J = JSON.stringify, PART = process.argv[2] || '';
let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, txt, click, shot, size, theme, fresh, signedIn, MODE } = H;
  MODE.store = STORE;
  MODE.lists = true;
  MODE.answer = q => (LISTS[q.cache] ? { ok: true, data: LISTS[q.cache] } : undefined);
  const nav = async hash => { await H.send('Page.navigate', { url: 'about:blank' }); await H.send('Page.navigate', { url: H.BASE + '/#' + hash }); await signedIn(); };
  // the stock's time, as Firestore's own timestamps give it (the stand-in keeps plain values only)
  const stock = () => Hm(`stockSnap('SP').then(() => cpLoadBasics()).then(() => { CP.stockAt = { SP: new Date(), CPC: new Date() }; return 1; })`);
  const press = async sel => {
    for (let i = 0, at = '', same = 0; i < 60 && same < 4; i++) {
      const n = await ev(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return ''; const b = e.getBoundingClientRect(); return [b.left, b.top + scrollY, b.width, b.height].map(Math.round).join(); })()`);
      same = n && n === at ? same + 1 : 0;
      at = n;
      await sleep(60);
    }
    await click(sel);
  };
  const st = async (q = '') => {
    await nav('st' + (q ? '?' + q : ''));
    await until(`!!document.querySelector('#stTable tbody tr, #paneSt .tabulator-row') && !document.querySelector('#paneSt .adl')`, 30000, 'Search Term Analysis drawn');
    await stock();
    await until(`window.__H('staTitlesIn()')`, 20000, 'the titles');
    await Hm('STM = null; renderSt(); 1');
  };
if (process.env.EXPLORE) { await require(process.env.EXPLORE)({ H, ev, Hm, until, txt, press, shot, size, theme, fresh, nav, stock, st }, { FAMS, WORDS, ODD, STORE, MODE, J, sleep }); return; }
  /* ---------------- reading the pages ---------------- */
  const links = root => ev(`[...document.querySelectorAll(${J(root + ' a.cbl-go')})].map(a => decodeURIComponent(a.getAttribute('href').replace(/\\+/g, ' ')))`);
  const row = t => `#paneSt .tabulator-row:has([data-k$="|${t}"], [data-stdr$="|${t}"])`;
  // the builder: what is built, for whom, with which words, sizes and notes
  const built = async what => {
    await until(`!document.getElementById('paneCbuild').classList.contains('hide') && !document.querySelector('#paneCbuild .adl') && !!document.querySelector('#cbBody .cb-build, #cbBody .cb-pickp, #cbBody .cb-words') && window.__H('!CB.link && !CB.busy')`, 30000, what || 'the builder drawn');
    return state();
  };
  const state = () => Hm(`(() => { const B = CB.b, X = B ? cbBuild(cbModel()) : null, h = pkHashGet('cbuild') || {}; return { tab: CB.tab, win: CB.win, key: B && B.key, goal: B && B.goal, id: B && B.id, words: X && X.words.map(w => w.t), camps: X && X.camps.length, sizes: X && X.on.map(x => x.asin), total: B && B.total, tgt: B && B.tgt,
    ask: !!CB.ask, note: (document.querySelector('.cbl-note') || { textContent: '' }).textContent, sel: [...CB.sel].length, h: { p: h.p, w: h.w, s: h.s, goal: h.goal, from: h.from, d: h.d, tab: h.tab } }; })()`);
  const readAll = () => until(`window.__H("CB.lm === 'done'")`, 20000, 'the listings read');
  const to = async hash => { await ev(`location.hash = ${J('#' + hash)}`); await sleep(150); };
  const enc = o => 'cbuild?' + Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  const change = async (sel, v) => { await ev(`(() => { const e = document.querySelector(${J(sel)}); e.value = ${J(v)}; e.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(200); };
  const askTxt = () => txt('.cbl-ask');
  const drafts = () => ev(`[...window.__FB.STORE].filter(([p, v]) => p.startsWith('adsActions/') && v.status === 'draft').map(([p, v]) => [v.launch.pk, v.launch.goal, (v.draft || {}).total || 0])`);
  const builder = async () => { await nav('cbuild'); await until(`!!document.querySelector('#cbBody .cb-words')`, 30000, 'the words'); await stock(); await Hm('renderBuilder(); 1'); };
  const sideways = () => ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  const still = async () => { for (let i = 0; i < 20 && await ev(`document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)`); i++) await sleep(120); };
  const pale = async sel => { await still(); return (await H.measure(sel)).filter(x => x.ratio != null && x.ratio < x.need).map(x => [x.text, x.ratio, x.need]); };
  const errsNo = name => { ok(`no error in the browser (${name})`, !H.errs.length, H.errs.splice(0)); };
  const part = async (k, t, f) => { if (PART && PART !== k) return; console.log(`== ${t} ==`); await fresh(); try { await f(); } catch (e) { fail++; console.log(`  FAIL ${t}: stopped: ${e && e.stack || e}`); } errsNo(k); };
  const NAP = 'SP|B0NAPPARNT', W1 = WORDS.B0NAPPARNT, readyNap = [...new Set(W1.filter(w => !['napkins', 'red napkins', 'party napkins'].includes(w[0])).map(w => w[0]))];

  await part('links', 'Search Term Analysis', async () => {
    await st();
    let L = await links('#paneSt .tabulator');
    const has = t => L.find(h => h.includes(`w=SP|${t}&`) || h.includes(`w=CPC|${t}&`));
    eq('a ready word has a link: that word, its brand and product, and where it comes from', has('linen napkins'), '#cbuild?tab=build&p=SP|B0NAPPARNT&w=SP|linen napkins&from=st');
    eq('…a word of the other brand with its own', has('navy pillow covers'), '#cbuild?tab=build&p=CPC|B0PCVPARNT&w=CPC|navy pillow covers&from=st');
    ok('…a word of both brands goes with the brand of its row', L.includes('#cbuild?tab=build&p=CPC|B0PCVPARNT&w=CPC|cotton napkins&from=st') && L.includes('#cbuild?tab=build&p=SP|B0NAPPARNT&w=SP|cotton napkins&from=st'), L);
    ok('no link: an exact keyword runs, over the target, too few orders', !['napkins', 'red napkins', 'party napkins', 'placemats', 'kitchen placemats', 'apron', 'kitchen apron'].some(has), L);
    ok('the good word of a product whose other words lose money has one', !!has('woven placemats'));
    eq('a product with 10 days of stock: no link but the reason', [has('cotton tablecloth') || '', await txt(row('cotton tablecloth') + ' .cbl-no')], ['', 'No new campaign: low stock']);
    ok('…and which size, in its tip', /Tablecloth is not\. 1 of 1 size under 30 days of stock/.test(await ev(`document.querySelector(${J(row('cotton tablecloth') + ' .cbl-no')}).title`)));
    ok('6 days in stock and 54 on their way between Amazon\'s warehouses: a link, as Inventory Guard counts them', !!has('cotton table runner'));
    ok('every odd word has its link', ODD.every(has), ODD.filter(t => !has(t)));
    // one word on two paths: the word's row has the link, its paths have none
    const n0 = L.filter(h => /w=SP\|cloth napkins&/.test(h)).length;
    await press(`#paneSt .tabulator-row [data-open="a:SP|${await Hm(`staWordKey('cloth napkins')`)}"].sta-btn`);
    await sleep(500);
    L = await links('#paneSt .tabulator');
    eq('a word with two paths has one link, open or closed', [n0, L.filter(h => /w=SP\|cloth napkins&/.test(h)).length, await ev(`document.querySelectorAll('#paneSt .tabulator-row.sta-subrow, #paneSt .tabulator-row .sta-s').length > 0`)], [1, 1, true]);
    await ev(`document.querySelector(${J(row('linen napkins'))}).scrollIntoView({ block: 'center' })`);
    await still();
    ok('at 1440 px the link is whole, inside its row', await ev(`(() => { const a = document.querySelector(${J(row('linen napkins') + ' a.cbl-go')}), r = a.getBoundingClientRect(), c = a.closest('.tabulator-cell').getBoundingClientRect(); return a.scrollWidth <= a.clientWidth + 1 && r.left >= c.left && r.right <= c.right + 1 && r.top >= c.top && r.bottom <= c.bottom + 1; })()`));
    await shot('links-st-1440');
    // the review list has it: no second way to the same word
    await press(row('linen napkins') + ' [data-act="exact"]');
    await until(`!!document.getElementById('stDlgOk') && !document.getElementById('stDlgOk').disabled && document.getElementById('stDlgOk').getBoundingClientRect().height > 0`, 8000, 'the dialog');
    await press('#stDlgOk');
    await until(`/In the review list/.test((document.querySelector(${J('#paneSt .tabulator')}) || {}).textContent || '')`, 10000, 'in the review list');
    L = await links('#paneSt .tabulator');
    ok('a word sent to the review list has no link any more', !has('linen napkins'));

    console.log('  -- a press --');
    await press(row('cotton napkins') + ' a.cbl-go');
    let s = await built();
    await readAll();
    s = await state();
    eq('opens the builder: the product, the goal, that one word', [s.key, s.goal, s.words, s.camps, s.ask, s.note], [NAP, 'best', ['cotton napkins'], 1, false, '']);
    eq('the address keeps the word, not where it came from', [s.h.p, s.h.w, s.h.from || ''], [NAP, 'SP|cotton napkins', '']);
    ok('the target ACoS is the brand\'s, and the money in US dollars', await ev(`document.querySelector('[data-cbtgt]').value === '35' && /\\$/.test(document.getElementById('cbBody').textContent)`));
    ok('the other ready words wait under "Left out"', new RegExp(`Taken out by you ${readyNap.length - 1 - 1}|\\b${readyNap.length - 2}\\b`).test(await txt('.cb-leftout')) || /\d/.test(await txt('.cb-leftout')), await txt('.cb-leftout'));
    ok('nothing was sent or saved by it', !(await ev(`window.__FB.writes.filter(w => /launch|draft/i.test(w)).length`)));
    await shot('links-build-1440');
    await ev('history.back()');
    await until(`!document.getElementById('paneSt').classList.contains('hide') && !!document.querySelector('#paneSt .tabulator-row')`, 15000, 'back');
    ok('Back goes to Search Term Analysis', true);
    await ev('history.forward()');
    s = await built();
    eq('…and Forward to the same build', [s.key, s.words, s.ask], [NAP, ['cotton napkins'], false]);
    await H.send('Page.reload');
    await signedIn();
    s = await built();
    eq('…a reload too', [s.key, s.words, s.ask, s.h.w], [NAP, ['cotton napkins'], false, 'SP|cotton napkins']);
    errsNo('a press');

    console.log('  -- several words ticked --');
    await st();
    const tick = async t => { await press(row(t) + ' input[type="checkbox"]'); await sleep(150); };
    await tick('linen napkins');
    await tick(ODD[0].replace(/"/g, '\\"'));
    eq('two words of one product, ticked: one link for both', [await txt('#stSelBuild'), (await links('#stSelBuild'))[0]], ['Build with 2 words →', `#cbuild?tab=build&p=${NAP}&w=SP|linen napkins\nSP|${ODD[0]}&from=st`]);
    await tick('cotton tablecloth');
    ok('…a word short of stock does not come along, and the tip says how many do', await txt('#stSelBuild') === 'Build with 2 words →' && /2 of the 3 search terms picked are ready/.test(await ev(`document.querySelector('#stSelBuild a').title`)));
    await shot('links-st-ticked-1440');
    await press('#stSelBuild a');
    s = await built();
    eq('…they are the build', [s.key, s.words.slice().sort(), s.note], [NAP, ['linen napkins', ODD[0]].sort(), '']);
    await st();
    for (const t of ['linen napkins', 'woven placemats', 'navy pillow covers']) await tick(t);
    eq('words of three products', [await txt('#stSelBuild'), (await links('#stSelBuild'))[0]], ['Build with 3 words →', '#cbuild?w=SP|linen napkins\nCPC|navy pillow covers\nSP|woven placemats&from=st']);
    await press('#stSelBuild a');
    s = await built();
    eq('…open the Words tab with the three ticked, nothing built yet', [s.tab, s.sel, s.key], ['words', 3, null]);
  });

  await part('odd', 'What an address brings', async () => {
    await builder();
    for (const t of ODD) {
      await to(enc({ tab: 'build', p: NAP, w: 'SP|' + t, from: 'st' }));
      const s = await built();
      // a build a link opened and nobody touched, of another word of the same product: the question; without it here
      if (s.ask) await press('[data-cblask="open"]');
      const x = await state();
      eq(`"${t}" arrives letter for letter`, [x.key, x.words, x.note, x.h.w], [NAP, [t], '', 'SP|' + t]);
    }
    await to(enc({ tab: 'build', p: NAP, w: readyNap.map(t => 'SP|' + t).join('\n'), from: 'st' }));
    let s = await built();
    await press('[data-cblask="open"]');
    s = await state();
    eq(`${readyNap.length} words at once: every one, once`, [s.words.length, new Set(s.words).size, s.note], [readyNap.length, readyNap.length, '']);
    await H.send('Page.reload'); await signedIn(); s = await built();
    eq('…and after a reload', s.words.length, readyNap.length);
    await to(enc({ tab: 'build', p: 'SP|B0OVRPARNT', from: 'ppcn' }));
    s = await built();
    eq('a link to another product takes the place of a build nobody touched, without a question', [s.key, s.words, s.ask], ['SP|B0OVRPARNT', ['woven placemats'], false]);
    await to(enc({ tab: 'build', p: 'SP|B0NONPARNT', from: 'ppcn' }));
    s = await built();
    eq('a product with no ready word: an empty build that says so', [s.key, s.words, s.ask, /No word of this product is ready/.test(await txt('#cbBody'))], ['SP|B0NONPARNT', [], false, true]);
    await to(enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins\nSP|red napkins\nSP|napkins\nSP|never seen before\nCPC|navy pillow covers\nSP|woven placemats\nXX|bad\nSP|', from: 'st' }));
    s = await built();
    eq('words that are not ready, not known, of the other brand or of another product stay out', s.words, ['cotton napkins']);
    ok('…and the page says which and why', /^5 of the 6 words did not come along:/.test(s.note) && /red napkins Its ACoS is over the target\./.test(s.note) && /napkins It has its own exact keyword/.test(s.note) && /never seen before It has no order in these days\./.test(s.note) && /navy pillow covers It is a word of your other brand\./.test(s.note) && /woven placemats Another product/.test(s.note), s.note);
    await shot('links-note-1440');
    ok('…the note reads well in light', !(await pale('.cbl-note')).length);
    await theme('dark');
    ok('…and dark', !(await pale('.cbl-note')).length);
    await theme('light');
    await to(enc({ tab: 'build', goal: 'new', p: 'SP|B0ZZZZZZZZ', from: 'invguard' }));
    await built();
    await readAll();
    await until(`!!document.querySelector('#cbBody .cbl-note')`, 8000, 'the note');
    s = await state();
    eq('a product Sellora does not know: no build, and it says so', [s.key, s.note], [null, 'Sellora does not know the product B0ZZZZZZZZ in Ridhi.']);
    await to(enc({ tab: 'build', goal: 'new', p: 'SP|b0newnapk2', from: 'invguard' }));
    s = await built();
    eq('a size typed for its product (small letters too): the product, with that size', [s.key, s.goal, s.sizes], ['SP|B0NEWPARNT', 'new', ['B0NEWNAPK2']]);
    await to(enc({ tab: 'build', goal: 'new', p: 'SP|B0NEWPARNT', s: 'B0PILLOW01', from: 'invguard' }));
    s = await built();
    ok('a size of another product: Sellora\'s own pick, and it says so', s.sizes.length === 2 && /not one of this product/.test(s.note), s);
    await to(enc({ tab: 'build', goal: 'nonsense', p: '<img src=x onerror=alert(1)>', w: '<b>x</b>', from: 'evil' }));
    s = await built();
    ok('an address with nonsense in it opens nothing and breaks nothing', s.key === 'SP|B0NEWPARNT' && !(await ev(`!!document.querySelector('#paneCbuild img[src="x"]')`)), s);
    await to(enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins', win: '7', from: 'st' }));
    s = await built();
    ok('the days of the link are the days of the page', s.win === '7' && (await ev(`document.querySelector('#cbWin .on').dataset.cbwin`)) === '7', s);
  });

  await part('others', 'Product Performance and Inventory Guard', async () => {
    await nav('ppcn');
    await until(`!!document.querySelector('#panePpcn [data-pxwhy="B0NAPPARNT"]')`, 30000, 'the products');
    ok('Product Performance reads no search terms when it opens', !(await Hm('!!ST.loaded')));
    await stock();
    const open = async k => { await press(`#panePpcn [data-pxwhy="${k}"]`); await until(`!!document.querySelector('#cblProd') && !document.querySelector('#cblProd .cbl-wait') && document.querySelector('.pw-meta').textContent.startsWith(${J(k)})`, 25000, k); return [await txt('#cblProd'), (await links('#cblProd'))[0] || '']; };
    let [t, h] = await open('B0NAPPARNT');
    ok('a product opened: how many of its words are ready, the best three named', t.startsWith(`Campaign builder${readyNap.length} words are ready for their own campaign: cloth napkins, cotton napkins, linen napkins and ${readyNap.length - 3} more.`), t);
    eq('…and the way to the builder with the product', h, '#cbuild?tab=build&p=SP|B0NAPPARNT&from=ppcn');
    await ev(`document.getElementById('cblProd').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('links-pp-1440');
    ok('…readable in light', !(await pale('#cblProd')).length);
    await theme('dark'); ok('…and dark', !(await pale('#cblProd')).length); await theme('light');
    [t, h] = await open('B0LOWPARNT');
    ok('short of stock: no link, and why', !h && /2 words are ready.*Not now: 1 of 1 size under 30 days of stock: 60 x 84\.$/.test(t), [t, h]);
    [t, h] = await open('B0OVRPARNT');
    ok('ads over the target: it says so with both figures, and only the word under it goes along', /ACoS 7\d\.\d%, target 35%\. Only this word, which is under it, goes along\./.test(t) && h === '#cbuild?tab=build&p=SP|B0OVRPARNT&from=ppcn', [t, h]);
    await shot('links-pp-over-1440');
    [t, h] = await open('B0NONPARNT');
    ok('no ready word: it says so, no link', !h && /^Campaign builderNo word of this product is ready for its own campaign\./.test(t), [t, h]);
    [t, h] = await open('B0SHTPARNT');
    ok('no ads and 11 days of stock: not for a new campaign now', !h && /No ads running\. Not for a new campaign now: 1 of 1 size under 30 days of stock/.test(t), [t, h]);
    [t, h] = await open('B0PCVPARNT');
    eq('the other brand\'s product goes with its brand', h, '#cbuild?tab=build&p=CPC|B0PCVPARNT&from=ppcn');
    await press('#cblProd a.cbl-go');
    let s = await built();
    eq('…and opens there with its ready words', [s.key, s.words, s.ask], ['CPC|B0PCVPARNT', ['navy pillow covers', '18 x 18 pillow covers', 'cotton napkins'], false]);
    await ev('history.back()');
    await until(`!document.getElementById('panePpcn').classList.contains('hide') && !!document.querySelector('#cblProd a')`, 15000, 'back on Product Performance');
    ok('Back: the product is still open there', true);
    await size(390, 844, true);
    await sleep(700);
    await ev(`document.getElementById('cblProd').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('links-pp-390');
    ok('on a phone: nothing wider than the screen, the button 44 px high', await sideways() <= 1 && await ev(`document.querySelector('#cblProd a').getBoundingClientRect().height >= 44`));
    await size(1440, 900);

    console.log('  -- Inventory Guard --');
    await nav('invguard');
    await until(`!!document.querySelector('#igMain [data-igbox]')`, 30000, 'Inventory Guard');
    await stock();
    await until(`window.__H('staHave() && staTitlesIn()')`, 20000, 'the ads and titles');
    await Hm(`IG.box = 'ready'; IG_M = null; renderInvGuard(); 1`);
    await sleep(500);
    const ig = await ev(`Object.fromEntries([...document.querySelectorAll('#igMain [data-igitem]')].map(i => [i.dataset.igitem, [(i.querySelector('.cbl-no') || { textContent: '' }).textContent, decodeURIComponent((i.querySelector('a[data-cbl]') || { getAttribute: () => '' }).getAttribute('href'))]]))`);
    eq('stock and no ads: the goal New product, with that size', ig.B0NEWNAPK1, ['', '#cbuild?tab=build&goal=new&p=SP|B0NEWPARNT&s=B0NEWNAPK1&from=invguard']);
    ok('…under 30 days of stock: no link, and why', /^Campaign builder: not now\. 1 of 1 size under 30 days of stock/.test(ig.B0SHTCUR01[0]) && !ig.B0SHTCUR01[1], ig.B0SHTCUR01);
    eq('…other sizes of it advertised: it is no new product', ig.B0NAPKIN03, ['Other sizes of this product have ads running already.', '']);
    await ev(`document.querySelector('#igMain [data-igitem="B0NEWNAPK1"]').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('links-ig-1440');
    ok('…readable in light', !(await pale('#igMain [data-igitem="B0SHTCUR01"] .ig-iact')).length && !(await pale('#igMain [data-igitem="B0NEWNAPK1"] .ig-iact')).length);
    await theme('dark');
    ok('…and dark', !(await pale('#igMain [data-igitem="B0SHTCUR01"] .ig-iact')).length && !(await pale('#igMain [data-igitem="B0NEWNAPK1"] .ig-iact')).length);
    await theme('light');
    await size(390, 844, true);
    await sleep(700);
    await ev(`document.querySelector('#igMain [data-igitem="B0NEWNAPK1"] a[data-cbl]').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('links-ig-390');
    ok('on a phone: nothing wider than the screen', await sideways() <= 1);
    await size(1440, 900);
    await sleep(400);
    await press('#igMain [data-igitem="B0NEWNAPK2"] a[data-cbl]');
    s = await built();
    await readAll();
    await sleep(300);
    s = await state();
    eq('a press opens New product with that one size, an auto and a phrase campaign', [s.key, s.goal, s.sizes, s.camps, s.note], ['SP|B0NEWPARNT', 'new', ['B0NEWNAPK2'], 2, '']);
    ok('…its stock check is green', await ev(`document.querySelector('.cb-check').className.includes('is-ok')`), await txt('.cb-checks'));
    await shot('links-new-1440');
    await ev('history.back()');
    await until(`!document.getElementById('paneInvguard').classList.contains('hide') && !!document.querySelector('#igMain [data-igitem]')`, 15000, 'back on Inventory Guard');
    await change('#igBrand', 'CPC');
    await until(`!!document.querySelector('#igMain [data-igitem="B0DRFTOT01"] a[data-cbl]')`, 8000, 'Cotton Print Club');
    eq('a product whose first campaigns are in a draft: the draft', [await txt('#igMain [data-igitem="B0DRFTOT01"] .cbl-no'), (await links('#igMain [data-igitem="B0DRFTOT01"]'))[0]], ['Its first campaigns are in a draft.', '#cbuild?tab=build&d=drafttote&from=invguard']);
    await press('#igMain [data-igitem="B0DRFTOT01"] a[data-cbl]');
    s = await built();
    eq('the draft opens as the draft it is', [s.key, s.goal, s.id, s.ask], ['CPC|B0DRFPARNT', 'new', 'drafttote', false]);
  });

  await part('builds', 'A build that is open already', async () => {
    const A = enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins', from: 'st' }), B2 = enc({ tab: 'build', p: NAP, w: 'SP|linen napkins', from: 'st' }), O = enc({ tab: 'build', p: 'CPC|B0PCVPARNT', from: 'ppcn' });
    await builder();
    await to(A);
    let s = await built();
    await to(A);
    s = await built();
    eq('the same link twice: the same build, no question', [s.words, s.ask], [['cotton napkins'], false]);
    await to(B2);
    s = await built();
    ok('another word of the same product: it asks', s.ask && s.words.length === 1 && s.words[0] === 'cotton napkins', s);
    ok('…in plain words', /^You have a build open: (Napkin|Cloth napkins), Best words, not saved\.The link from Search Term Analysis opens (Napkin|Cloth napkins), Best words, with “linen napkins”\.Add the word to my buildOpen it, without mineKeep mine$/.test(await askTxt()), await askTxt());
    await press('[data-cblask="add"]');
    s = await state();
    eq('Add: both words are in it, and in the address', [s.words.slice().sort(), s.ask, s.h.w], [['cotton napkins', 'linen napkins'], false, 'SP|cotton napkins\nSP|linen napkins']);
    await to(B2);
    s = await built();
    eq('…the same link again asks nothing', [s.words.length, s.ask], [2, false]);
    await change('[data-cbtotal]', '44');
    await to(O);
    s = await built();
    ok('a budget was typed: another product\'s link asks, and the build stands as it was', s.ask && s.key === NAP && s.total === 44 && s.words.length === 2, s);
    ok('…the question', /^You have a build open: (Napkin|Cloth napkins), Best words, not saved\.The link from Product Performance opens Pillow covers?, Best words\.Save mine as a draft, then open itOpen it, without mineKeep mine$/.test(await askTxt()), await askTxt());
    await ev('scrollTo(0, 0)');
    await still();
    await shot('links-ask-1440');
    ok('…readable in light', !(await pale('.cbl-ask')).length);
    await theme('dark');
    ok('…and dark', !(await pale('.cbl-ask')).length);
    await shot('links-ask-dark-1440');
    await size(390, 844, true);
    await sleep(600);
    await ev(`document.querySelector('.cbl-ask').scrollIntoView({ block: 'center' })`);
    await still();
    await shot('links-ask-dark-390');
    ok('…on a phone: nothing wider than the screen, each button 44 px high', await sideways() <= 1 && await ev(`[...document.querySelectorAll('.cbl-ask button')].every(b => b.getBoundingClientRect().height >= 44)`));
    await theme('light');
    await shot('links-ask-390');
    await size(1440, 900);
    await sleep(300);
    await press('[data-cblask="keep"]');
    s = await state();
    eq('Keep mine: nothing changed, and the address is its own again', [s.key, s.total, s.words.length, s.ask, s.h.p], [NAP, 44, 2, false, NAP]);
    await to(O);
    await built();
    await to('st');
    await until(`!document.getElementById('paneSt').classList.contains('hide')`, 8000, 'another page');
    await to('cbuild');
    s = await built();
    eq('the question left open, another page, back by the menu: the build is there, the question gone', [s.key, s.total, s.ask], [NAP, 44, false]);
    await to(O);
    await built();
    await press('[data-cblask="save"]');
    await until(`window.__H("CB.b && CB.b.key === 'CPC|B0PCVPARNT'")`, 8000, 'saved, then opened');
    s = await state();
    eq('Save mine, then open: a draft for the team, and the link\'s build', [(await drafts()).filter(d => d[0] === 'B0NAPPARNT'), s.key, s.id, s.ask, s.words.length], [[['B0NAPPARNT', 'best', 44]], 'CPC|B0PCVPARNT', '', false, 3]);
    // the draft opened again, untouched
    await press('#cbTabs [data-cbtab="launched"]');
    await until(`!!document.querySelector('[data-lnddraft]')`, 8000, 'the drafts');
    const id = await ev(`(() => { const x = [...window.__FB.STORE].find(([p, v]) => p.startsWith('adsActions/') && v.status === 'draft' && v.launch.pk === 'B0NAPPARNT'); return x[1].id || x[0].split('/')[1]; })()`);
    await press(`[data-lnddraft="${id}"]`);
    s = await built();
    eq('the draft opens as it was saved', [s.id, s.total, s.words.length], [id, 44, 2]);
    await to(O);
    s = await built();
    ok('a saved draft is open: it asks, and says that the draft stays', s.ask && /a saved draft\./.test(await askTxt()) && /Open it\. My draft stays under LaunchedKeep mine$/.test(await askTxt()), await askTxt());
    await press('[data-cblask="open"]');
    s = await state();
    eq('…opened: the draft is still there, as it was', [s.key, s.id, (await drafts()).filter(d => d[0] === 'B0NAPPARNT')], ['CPC|B0PCVPARNT', '', [['B0NAPPARNT', 'best', 44]]]);
    await to(enc({ tab: 'build', d: id, p: NAP, from: 'invguard' }));
    s = await built();
    eq('a link to the draft opens it', [s.id, s.ask], [id, false]);
    await change('[data-cbtotal]', '55');
    await to(O);
    s = await built();
    ok('the draft was changed: it says so', s.ask && /a draft with changes you did not save\./.test(await askTxt()), await askTxt());
    await press('[data-cblask="save"]');
    await until(`window.__H("CB.b && CB.b.key === 'CPC|B0PCVPARNT'")`, 8000, 'saved, then opened');
    eq('…saved into the same draft, then opened', (await drafts()).filter(d => d[0] === 'B0NAPPARNT'), [['B0NAPPARNT', 'best', 55]]);
    // a build begun by hand
    await press('#cbAgain');
    await press('#cbTabs [data-cbtab="words"]');
    await press('#cbTable [data-cbgo]');
    s = await built();
    const mine = s.key;
    await to(mine === NAP ? O : A);
    s = await built();
    ok('a build begun by hand, nothing changed in it yet: it asks too', s.ask && s.key === mine, s);
    await press('[data-cblask="open"]');
    s = await state();
    ok('Open it, without mine: the link\'s', !s.ask && s.key !== mine, s);
    errsNo('the questions');

    console.log('  -- while a launch is being sent, a failed save --');
    // (cotton and linen napkins are in the draft saved above: taken, so another word here)
    await to(A); s = await built(); if (s.ask) await press('[data-cblask="open"]');
    ok('a word that is in a draft by now does not come along, and the page says so', !(await state()).words.length && /cotton napkins/.test((await state()).note), await state());
    await to(enc({ tab: 'build', p: NAP, w: 'SP|napkins color 07', from: 'st' })); s = await built(); if (s.ask) await press('[data-cblask="open"]');
    await readAll();
    await change('[data-cbtotal]', '20');
    await until(`!document.querySelector('[data-cbdo="review"]').disabled`, 8000, 'the checks green');
    await ev('window.__FB.wait = 0');
    await Hm(`(() => { const f = staRlSave; window.__held = new Promise(r => { window.__go = r; }); staRlSave = async (...a) => { await window.__held; staRlSave = f; return f(...a); }; return 1; })()`);
    await press('[data-cbdo="review"]');
    await to(O);
    s = await Hm(`({ busy: CB.busy, key: CB.b && CB.b.key, link: !!CB.link })`);
    eq('a link while a launch is being sent waits', [s.busy, s.key, s.link], ['review', NAP, true]);
    await ev('window.__go()');
    s = await built();
    eq('…then opens, and the launch is in the review list', [s.key, s.ask, await ev(`[...window.__FB.STORE].filter(([p, v]) => p.startsWith('adsActions/') && v.kind === 'launch' && v.status === 'review').length`)], ['CPC|B0PCVPARNT', false, 1]);
    await change('[data-cbtotal]', '33');
    await to(enc({ tab: 'build', p: 'SP|B0OVRPARNT', from: 'ppcn' }));
    await built();
    await Hm(`(() => { window.__f = staRlSave; staRlSave = async () => { throw new Error('the save failed'); }; return 1; })()`);
    await press('[data-cblask="save"]');
    await sleep(600);
    s = await state();
    ok('the draft could not be saved: the build stays, and so does the question', s.ask && s.key === 'CPC|B0PCVPARNT' && s.total === 33, s);
    await Hm('staRlSave = window.__f; 1');
    await press('[data-cblask="keep"]');
    H.errs.splice(0);
  });

  await part('slow', 'A page left half loaded', async () => {
    MODE.wait = q => (q.cache ? 1500 : 0);
    const A = enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins', from: 'st' });
    await nav(A);
    await until(`!document.getElementById('paneCbuild').classList.contains('hide')`, 15000, 'the pane');
    ok('while it loads the address is left as it is', /from=st/.test(await ev('location.hash')) && !(await Hm('!!CB.b')));
    await to('trends');
    await sleep(3500);
    ok('left while loading: nothing opens behind the other page', !(await Hm('!!CB.b')) && /^#trends/.test(await ev('location.hash')));
    await ev('history.back()');
    let s = await built();
    eq('Back: the link opens now', [s.key, s.words, s.ask], [NAP, ['cotton napkins'], false]);
    // reloaded, and a second link before the first is read
    await nav(A);
    await until(`!document.getElementById('paneCbuild').classList.contains('hide')`, 15000, 'the pane');
    await to(enc({ tab: 'build', p: 'CPC|B0PCVPARNT', from: 'ppcn' }));
    s = await built();
    eq('two links before the page is read: the second one, no question', [s.key, s.ask], ['CPC|B0PCVPARNT', false]);
    MODE.wait = null;
    await fresh();
    MODE.fail = true;
    await nav(A);
    await until(`!!document.querySelector('#cbBody [data-cbretry]')`, 60000, 'the read failed');
    ok('the read failed: it says so, and the link is not lost', /from=st/.test(await ev('location.hash')));
    MODE.fail = false;
    await press('#cbBody [data-cbretry]');
    s = await built();
    eq('Try again opens it', [s.key, s.words], [NAP, ['cotton napkins']]);
    H.errs.splice(0);
    // Product Performance: the search terms cannot be read
    await fresh();
    await nav('ppcn');
    await until(`!!document.querySelector('#panePpcn [data-pxwhy="B0NAPPARNT"]')`, 30000, 'the products');
    MODE.fail = true;
    await press('#panePpcn [data-pxwhy="B0NAPPARNT"]');
    await until(`!!document.querySelector('#cblProd [data-cblagain]')`, 60000, 'the line says so');
    ok('Product Performance: the words could not be read, and the page itself stands', /could not be read/.test(await txt('#cblProd')) && !!(await ev(`!!document.querySelector('.pw-hero')`)));
    MODE.fail = false;
    await press('#cblProd [data-cblagain]');
    await until(`!!document.querySelector('#cblProd a.cbl-go')`, 25000, 'read now');
    ok('…Try again reads them', true);
    H.errs.splice(0);
  });

  await part('access', 'Who may', async () => {
    const as = perms => { MODE.store = Object.assign({}, STORE, { 'perms/tester@example.com': perms }); };
    const A = enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins', from: 'st' });
    as({ admin: false, tabs: ['trends', 'ppcn'] });
    await nav('ppcn');
    await until(`!!document.querySelector('#panePpcn [data-pxwhy="B0NAPPARNT"]')`, 30000, 'the products');
    await press('#panePpcn [data-pxwhy="B0NAPPARNT"]');
    await until(`!!document.querySelector('.pw-hero')`, 8000, 'the product opened');
    await sleep(900);
    ok('Product Performance without the builder: no line, no link, and no search term is read', !(await ev(`!!document.querySelector('#cblProd, a.cbl-go')`)) && !(await Hm('!!ST.loaded')));
    await to(A);
    await sleep(900);
    ok('…typing the address does not open it', await ev(`document.getElementById('paneCbuild').classList.contains('hide')`) && !(await Hm('!!CB.b')));
    await nav(A);
    await sleep(1200);
    ok('…nor does a reload on it', await ev(`document.getElementById('paneCbuild').classList.contains('hide')`) && !(await Hm('!!CB.b')));
    // Search Term Analysis for an account whose builder is taken away
    as({ admin: true });
    await st();
    ok('(an account that may: the links are there)', (await links('#paneSt .tabulator')).length > 0);
    await Hm(`(() => { const f = TAB_OK; TAB_OK = t => t !== 'cbuild' && f(t); STM = null; renderSt(); return 1; })()`);
    await sleep(500);
    ok('Search Term Analysis without the builder: no link and no word of it', !(await ev(`!!document.querySelector('#paneSt .cbl-go, #paneSt .cbl-no')`)));
    await to('invguard');
    await until(`!!document.querySelector('#igMain [data-igbox]')`, 30000, 'Inventory Guard');
    await Hm(`IG.box = 'ready'; IG_M = null; renderInvGuard(); 1`);
    await sleep(500);
    ok('Inventory Guard without it: the same', await ev(`document.querySelectorAll('#igMain [data-igitem]').length > 0 && !document.querySelector('#igMain .cbl-go, #igMain .cbl-no')`));
    // one brand only
    as({ admin: false, tabs: ['trends', 'ppcn', 'st'], brands: ['SP'] });
    await st();
    ok('an account of one brand: links of that brand only', (await links('#paneSt .tabulator')).every(h => /p=SP\|/.test(h)) && (await links('#paneSt .tabulator')).length > 0);
    await to(enc({ tab: 'build', p: 'CPC|B0PCVPARNT', from: 'ppcn' }));
    await sleep(1200);
    ok('…a link to the other brand opens nothing, and says why', !(await Hm('!!CB.b')) && /This link is for Cotton Print Club, which your account does not show\./.test(await ev('document.body.textContent')));
    await to(enc({ tab: 'build', p: NAP, w: 'SP|cotton napkins\nCPC|navy pillow covers', from: 'st' }));
    const s = await built();
    ok('…nor does a word of it', s.words.length === 1 && /It is a word of your other brand|no order/.test(s.note), s);
  });
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => {
  console.log(`\n${pass} passed, ${fail} failed`);
  if (H) H.stop();
  setTimeout(() => process.exit(fail ? 1 : 0), 500);
});
