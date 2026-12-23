/* OUR OWN TEST HELPER (never touched by the sync; not a test itself: run-tests.js runs *-test.js only): the made-up account and the page readers of the two
 * real-browser checks of the ways into the Campaign builder (PR 22, 23 Dec 2026), sellora-ads-builder-links-chrome-test.js (the links on the three pages, who may) and
 * sellora-ads-builder-open-chrome-test.js (what an address brings, a build that is open already, a page left half loaded), over tests/sellora-ads-harness.js:
 * the page as the Sellora build makes it, made-up figures, an in-memory Firebase, every outside address blocked. Nothing real is reached or saved.
 *   run(async ({ part, st, links }) => { await part('links', 'Search Term Analysis', async () => { … }); });      one part only: node <test> links */
'use strict';
const { canRun, start, sleep, CACHE, WEEKS, YEST, add } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 1200) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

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

const NAP = 'SP|B0NAPPARNT', readyNap = [...new Set(WORDS.B0NAPPARNT.filter(w => !['napkins', 'red napkins', 'party napkins'].includes(w[0])).map(w => w[0]))];

const J = JSON.stringify, PART = process.argv[2] || '';
/** Start the browser, run the checks (f gets the page's readers), say the result and end. Without Chrome: SKIP, exit 0 — except in CI (CI=true), where it is required. */
async function run(f) {
  const why = canRun();
  if (why) {
    if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
    console.log('  SKIP the real-browser check: ' + why);
    console.log('\n0 passed, 0 failed (skipped)');
    process.exit(0);
  }
  let H = null;
  try {
    H = await start();
    await f(reader(H));
  } catch (e) { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }
  console.log(`\n${pass} passed, ${fail} failed`);
  if (H) H.stop();
  setTimeout(() => process.exit(fail ? 1 : 0), 500);
}
function reader(H) {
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
  return { H, MODE, ev, Hm, until, txt, press, shot, size, theme, fresh, signedIn, nav, stock, st, links, row, built, state, readAll, to, enc, change, askTxt, drafts, builder, sideways, still, pale, errsNo, part };
}

module.exports = { run, ok, eq, sleep, J, FAMS, WORDS, ODD, STORE, NAP, readyNap };
