/* OUR OWN TEST: Advertising › Campaigns (UI 5, 17 Dec 2026) — the read-only drill-down Portfolio → Campaign → Ad group → Target
 * → Search term (src/app/ads/campaigns-calc.js: the maths; src/app/ads/campaigns.js: the page), over the real files in the stub
 * page ppc-history-test.js uses (core/page-kit.js, ads/ads-numbers.js, ads/search-terms.js, ads/ngram.js, …), with a small
 * made-up account of both brands. Nothing real is reached.
 *   node tests/sellora-campaigns-test.js
 * Covers: each level's totals = the row above, to the cent (both brands, 30 and 7 days); the "Small terms and report difference"
 * row under a target (never spread over the terms) and the brand line (listed terms, small terms not listed, report difference);
 * portfolios from adPortfolios (side_adPortfolios when that is all there is; without them, the campaign level, said in one
 * line); the address (a link opens the same level, a wrong key is dropped with the ones under it, Back = the address); the next
 * step read from Search Term Analysis's model, with a real link to it; an edit control at the campaign level only (the edits
 * themselves: tests/sellora-campaigns-edit-test.js); empty, loading and a failed
 * read; the Excel spec; the shared load is not repeated. */
// The words below have no year in them, and Sellora leaves the year out only in that year itself: today is 17 December 2026 here.
globalThis.Date = require('./sellora-test-clock.js').shifted(Date, Date.parse('2026-12-17T14:00:00Z') - Date.now());
const fs = require('fs'), path = require('path');
const { setup } = require('./ppc-history-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 600) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
const SRC = path.join(__dirname, '..', 'src', 'app', 'ads');
const L = f => fs.readFileSync(path.join(SRC, f), 'utf8');
const strip = html => String(html).replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const nowIst = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');

/* ---------------- the account ---------------- */
// Target rows (the keyword-and-target report) and search-term rows (the search-term report), 30 days and 7 days.
const TG = (t, mt, cid, ag, i, c, sp, o, s) => ({ t, mt, cid, ag, i, c, sp, o, s });
const STR = (t, kw, mt, cid, ag, i, c, sp, o, s) => ({ t, kw, mt, cid, ag, i, c, sp, o, s });
const AUTO = 'TARGETING_EXPRESSION_PREDEFINED';
const NAMES = { c1: 'SP - Runner - Broad', c2: 'SP - Napkins - Auto', c3: 'SP - Runner - Phrase', a1: 'Runner broad', a2: 'Napkins auto', a3: 'Runner phrase',
  k1: 'CPC - Pillow - Exact', g1: 'Pillow exact' };
const SP30 = {
  tg: [TG('table runner', 'BROAD', 'c1', 'a1', 5800, 290, 127.4, 20, 500.25), TG('runner', 'PHRASE', 'c3', 'a3', 2400, 120, 90, 3, 110),
    TG('close-match', AUTO, 'c2', 'a2', 12000, 612, 149.13, 9, 180), TG('loose-match', AUTO, 'c2', 'a2', 3000, 50, 10, 0, 0)],
  st: [STR('table runner', 'table runner', 'BROAD', 'c1', 'a1', 4000, 200, 100, 20, 500.25), STR('plastic table runner', 'table runner', 'BROAD', 'c1', 'a1', 1200, 60, 18.4, 0, 0),
    STR('table runner', 'runner', 'PHRASE', 'c3', 'a3', 2400, 120, 90, 3, 110),
    STR('linen napkins', 'close-match', AUTO, 'c2', 'a2', 900, 40, 20, 6, 120), STR('plastic napkins', 'close-match', AUTO, 'c2', 'a2', 3000, 150, 30, 0, 0)],
};
const CPC30 = { tg: [TG('pillow cover', 'EXACT', 'k1', 'g1', 3000, 100, 50, 5, 150)], st: [STR('pillow cover', 'pillow cover', 'EXACT', 'k1', 'g1', 3000, 100, 50, 5, 150)] };
const SP7 = { tg: [TG('table runner', 'BROAD', 'c1', 'a1', 900, 40, 20.5, 2, 60), TG('close-match', AUTO, 'c2', 'a2', 2000, 90, 22, 1, 20)],
  st: [STR('table runner', 'table runner', 'BROAD', 'c1', 'a1', 700, 30, 15, 2, 60)] };
const sum = (rows, k) => rows.reduce((t, x) => t + x[k], 0);
const cents = v => Math.round(v * 100) / 100;

function account(C) {
  const ST = C.ST, at = nowIst();
  ST.set = { at, d: { SP: { rows: SP30.st, from: '2026-10-14', to: '2026-11-12', names: NAMES, grams: [], dropped: 40, dropSpend: 12.5 },
    CPC: { rows: CPC30.st, from: '2026-10-14', to: '2026-11-12', names: NAMES, grams: [], dropped: 3, dropSpend: 1.25 } } };
  ST.tset = { at, d: { SP: { rows: SP30.tg, from: '2026-10-14', to: '2026-11-12', names: NAMES }, CPC: { rows: CPC30.tg, from: '2026-10-14', to: '2026-11-12', names: NAMES } } };
  ST.rec = { at, d: { SP: { rows: SP7.st, from: '2026-12-08', to: '2026-12-14', names: NAMES, dropped: 5, dropSpend: 2 } } };
  ST.trec = { at, d: { SP: { rows: SP7.tg, from: '2026-12-08', to: '2026-12-14', names: NAMES } } };
  ST.terms = {}; ST.tgts = {};
  ST.ag = { SP: { rows: [{ ag: 'a1', cid: 'c1', a: 'B0RUNNER01', sku: 'RUN-01', s: 500, sp: 127, c: 290, o: 20, i: 5800, st: 'E' },
    { ag: 'a2', cid: 'c2', a: 'B0NAPKIN01', sku: 'NAP-01', s: 180, sp: 159, c: 662, o: 9, i: 15000, st: 'E' },
    { ag: 'a3', cid: 'c3', a: 'B0RUNNER01', sku: 'RUN-01', s: 110, sp: 90, c: 120, o: 3, i: 2400, st: 'E' }],
    groups: { a1: { a: ['B0RUNNER01'] }, a2: { a: ['B0NAPKIN01'] }, a3: { a: ['B0RUNNER01'] } }, parent: {}, names: NAMES },
    CPC: { rows: [{ ag: 'g1', cid: 'k1', a: 'B0PILLOW01', sku: 'PIL-01', s: 150, sp: 50, c: 100, o: 5, i: 3000, st: 'E' }], groups: { g1: { a: ['B0PILLOW01'] } }, parent: {}, names: NAMES } };
  ST.ent = { at, d: {
    SP: { kw: [['kw1', 'a1', 'c1', 'table runner', 'BROAD', 0.9, 'ENABLED', 0], ['kw3', 'a3', 'c3', 'runner', 'PHRASE', 0.8, 'PAUSED', 0]],
      tg: [['t1', 'a2', 'c2', 'close-match', 0.6, 'ENABLED', 0]], neg: [],
      cp: { c1: ['SP - Runner - Broad', 'ENABLED', 25, 'LEGACY_FOR_SALES', 20, 10, 5, 'MANUAL', 0], c2: ['SP - Napkins - Auto', 'ENABLED', 15, 'AUTO_FOR_SALES', 0, 0, 0, 'AUTO', 0],
        c3: ['SP - Runner - Phrase', 'PAUSED', 10, 'MANUAL', 0, 0, 0, 'MANUAL', 0] },
      ag: { a1: ['c1', 'Runner broad', 0.75, 'ENABLED'], a2: ['c2', 'Napkins auto', 0.5, 'ENABLED'], a3: ['c3', 'Runner phrase', 0.5, 'ENABLED'] } },
    CPC: { kw: [['kq1', 'g1', 'k1', 'pillow cover', 'EXACT', 1.1, 'ENABLED', 0]], tg: [], neg: [], cp: { k1: ['CPC - Pillow - Exact', 'ENABLED', 30, 'MANUAL', 0, 0, 0, 'MANUAL', 0] },
      ag: { g1: ['k1', 'Pillow exact', 1, 'ENABLED'] } } } };
  ST.loaded = true; ST.extra = true; ST.at = at;
  const fresh = { ok: true, at, err: {} };
  ST.src = { srchTerm: fresh, targeting: fresh, adGroup: fresh, adEntities: fresh, stSettled: fresh, tgtSettled: fresh };
  C.STS.SP = Object.assign({}, C.STA_SET_DEF.SP, { fallbackTgt: 30, fallbackBe: 45 });
  C.STS.where = 'fs';
  C.STS.stamp = (C.STS.stamp || 0) + 1;
}
const PF = { v: 1, at: '2026-12-17 07:30', err: {}, d: { SP: { at: '2026-12-17 07:30', pf: { p1: 'Runners', p2: 'Napkins', p9: 'Empty one' }, cp: { c1: 'p1', c3: 'p1', c2: 'p2' } },
  CPC: { at: '2026-12-17 07:30', pf: { q1: 'Pillows' }, cp: {} } } };

/* ---------------- the stub page ---------------- */
// 'daily' and 'ads' are the shared "data as of" line every Advertising page paints (read once, kept): not this page's reads
const own = S => S.reads.filter(r => r !== 'daily' && r !== 'ads');
const RETURN = ['ST', 'STS', 'STA_SET_DEF', 'CAMPS', 'renderCamps', 'ensureCamps', 'campsIx', 'campsLevel', 'campsIndex', 'campsSplit', 'campsRound', 'campsXlSpec', 'campsFromHash', 'campsQuery',
  'campsHref', 'campsNext', 'campsPfLoad', 'CAMPS_REST', 'staModel', 'staActOf', 'STA_ACTS', 'PK_PAGES',
  'setStm: v => { STM = v; }', 'getStm: () => STM', 'setSure: v => { STA_SURE = v; }'];
function page(o = {}) {
  const loc = { hash: o.hash || '', pathname: '/', search: '' }, hist = [];
  const reads = [];
  const caches = Object.assign({ adPortfolios: PF }, o.caches || {});
  const baCall = async q => {
    reads.push(q.cache || JSON.stringify(q));
    if (o.pfFail && q.cache === 'adPortfolios') throw new Error('Backend error 500');
    if (q.cache && caches[q.cache]) return { ok: true, data: caches[q.cache] };
    throw new Error('nothing cached for "' + q.cache + '" yet');
  };
  const S = setup({ ngram: true, ngText: L('ngram.js') + '\n' + L('campaigns-calc.js') + '\n' + L('camp-kinds.js') + '\n' + L('campaigns-edit.js') + '\n' + L('campaigns-panel.js') + '\n' + L('campaigns-parents.js') + '\n' + L('campaigns-parents-map.js') + '\n' + L('campaigns.js') + (o.more ? '\n' + o.more : ''), names: RETURN.concat(o.names || []),
    ctx: { location: loc, history: { state: null, replaceState: (s, t, u) => { hist.push(u); loc.hash = u.slice(u.indexOf('#')); } }, TAB_NOW: 'camp', baCall,
      wTitle: () => '', WEEKLY: { rows: {}, weeks: [] }, wWeekDone: () => true, BRAND_NAME: { SP: 'Ridhi' }, ...(o.ctx || {}) } });
  if (!o.empty) account(S.C);
  S.$('paneCamp').classList.remove('hide');
  return Object.assign(S, { loc, hist, reads });
}
const tbl = S => S.$('campsTable').innerHTML;
const rowNames = S => [...tbl(S).matchAll(/<tr class="camps-row[^"]*"[^>]*>(.*?)<\/tr>/g)].map(m => strip((/<div class="camps-nm">(.*?)<\/div>/.exec(m[1]) || ['', ''])[1].replace(/ · <button[^>]*data-campsedit.*?<\/button>/, '')));
const footTxt = S => strip((/<tfoot>(.*?)<\/tfoot>/.exec(tbl(S)) || ['', ''])[1]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Run as a test; required, it only hands over the stub page and its made-up account (tests/sellora-campaigns-edit-test.js).
module.exports = { page, PF, NAMES, SP30, CPC30, strip, tbl, rowNames, footTxt };
if (require.main === module) (async () => {
  console.log('== the maths (campaigns-calc.js on its own) ==');
  {
    const M = new Function(L('campaigns-calc.js') + '\nreturn { campsIndex, campsLevel, campsSplit, campsRound, campsRates, CAMPS_REST };')();
    const name = (b, id) => NAMES[id] || '';
    const IX = M.campsIndex({ brands: ['SP', 'CPC'], name, by: { SP: { tg: SP30.tg, st: SP30.st, pf: PF.d.SP, small: { n: 40, sp: 12.5 } }, CPC: { tg: CPC30.tg, st: CPC30.st, pf: PF.d.CPC, small: { n: 3, sp: 1.25 } } } });
    const R = M.campsRound;
    // walk every level of every path: each total = the row it opens, which is a row of the level above
    let checked = 0, bad = [];
    const walk = (path, parentRow) => {
      const lv = M.campsLevel(IX, path);
      if (!same(R(lv.total), R(lv.parent.f))) bad.push(JSON.stringify(path) + ' total ' + JSON.stringify(R(lv.total)) + ' ≠ ' + JSON.stringify(R(lv.parent.f)));
      if (parentRow && !same(R(lv.parent.f), R(parentRow.f))) bad.push(JSON.stringify(path) + ' parent');
      checked++;
      lv.rows.forEach(r => {
        const p = r.kind === 'pf' ? { pf: r.key } : r.kind === 'cp' ? { pf: lv.path.pf, cp: r.key } : r.kind === 'ag' ? { pf: lv.path.pf, cp: lv.path.cp, ag: r.key }
          : r.kind === 'tg' ? { pf: lv.path.pf, cp: lv.path.cp, ag: lv.path.ag, tg: r.tg } : null;
        if (p) walk(p, r);
      });
    };
    walk({}, null);
    ok(`every level's total equals the row above, to the cent — both brands, ${checked} levels walked`, !bad.length && checked >= 13, bad.join('\n'));
    const top = M.campsLevel(IX, {});
    eq('the top: portfolios (adPortfolios for both brands), the empty one left out, campaigns in none grouped as "No portfolio"', top.rows.map(r => r.b + ' ' + r.name).sort(),
      ['CPC No portfolio', 'SP Napkins', 'SP Runners']);
    eq('…their total is every keyword and target of both brands', R(top.total).sp, cents(sum(SP30.tg, 'sp') + sum(CPC30.tg, 'sp')));
    const tgL = M.campsLevel(IX, { cp: 'SP:c1', ag: 'SP:a1', tg: 'table runner|broad' });
    eq('a target\'s search terms: the ones listed, matched by ad group + keyword + match type', tgL.rows.map(r => r.name), ['table runner', 'plastic table runner']);
    ok('…and what they do not cover is ONE row of its own, "Small terms and report difference" (never spread)', tgL.rest && tgL.rest.name === M.CAMPS_REST
      && same(R(tgL.rest.f), { i: 600, c: 30, sp: 9, o: 0, s: 0 }) && tgL.rows.every(r => same(r.f, { i: r.raw.i, c: r.raw.c, sp: r.raw.sp, o: r.raw.o, s: r.raw.s })), JSON.stringify(tgL.rest));
    const auto = M.campsLevel(IX, { ag: 'SP:a2', tg: 'close-match|' + AUTO.toLowerCase() });
    eq('an auto target\'s terms (keyword "close-match") and its own difference', [auto.rows.map(r => r.name), R(auto.rest.f)], [['linen napkins', 'plastic napkins'], { i: 8100, c: 422, sp: 99.13, o: 3, s: 60 }]);
    const exact = M.campsLevel(IX, { ag: 'CPC:g1', tg: 'pillow cover|exact' });
    ok('a target its terms cover exactly: no remainder row', exact.rest === null && exact.rows.length === 1);
    const S2 = M.campsSplit(IX);
    eq('the brand line: ad spend = listed terms + small terms not listed + report difference (SP)', [S2.SP.ad, cents(S2.SP.listed), S2.SP.small, cents(S2.SP.diff)],
      [cents(sum(SP30.tg, 'sp')), cents(sum(SP30.st, 'sp')), 12.5, cents(sum(SP30.tg, 'sp') - sum(SP30.st, 'sp') - 12.5)]);
    eq('…and for both brands together', cents(S2.all.listed + S2.all.small + S2.all.diff), cents(S2.all.ad));
    const noPf = M.campsIndex({ brands: ['SP', 'CPC'], name, by: { SP: { tg: SP30.tg, st: SP30.st, pf: PF.d.SP }, CPC: { tg: CPC30.tg, st: CPC30.st, pf: null } } });
    const L0 = M.campsLevel(noPf, {});
    ok('a brand without adPortfolios: the top is the campaign level, every campaign of both brands', !noPf.hasPf && L0.level === 'cp' && L0.rows.length === 4 && L0.crumbs[0].name === 'All campaigns');
    const wrong = M.campsLevel(IX, { pf: 'SP:p1', cp: 'SP:c2', ag: 'SP:a1', tg: 'x|y' });
    eq('keys that do not belong together: the ad group of another campaign is dropped with the target under it; the campaign\'s own portfolio kept', [wrong.level, wrong.path], ['ag', { pf: 'SP:p2', cp: 'SP:c2' }]);
    eq('a key that is not in the data (another brand picked): back to the level above', M.campsLevel(IX, { cp: 'SP:gone' }).level, 'pf');
    eq('ACoS, CPC and CVR from the sums (never averaged); none without sales or clicks', [M.campsRates({ i: 0, c: 10, sp: 5, o: 1, s: 20 }), M.campsRates({ i: 0, c: 0, sp: 5, o: 0, s: 0 })],
      [{ acos: 25, cpc: 0.5, cvr: 10 }, { acos: null, cpc: null, cvr: null }]);
    const E = M.campsIndex({ brands: ['SP'], name, by: {} });
    eq('nothing at all: an empty level, a zero total, no error', [E.cp.size, M.campsLevel(E, {}).rows.length, R(M.campsLevel(E, {}).total)], [0, 0, { i: 0, c: 0, sp: 0, o: 0, s: 0 }]);
  }

  console.log('== the page: opening, the shared load, portfolios ==');
  {
    const S = page();
    const C = S.C;
    await C.ensureCamps();
    ok('the page opens at All portfolios, both brands, 30 days', C.CAMPS.last.level === 'pf' && strip(S.$('campsCrumbs').innerHTML) === 'All portfolios', strip(S.$('campsCrumbs').innerHTML));
    ok('…the 30 days whose sales are all in (they stop 8 days back)', /data-campswin="30"[^>]*>30 days<small class="pk-chipd">settled 14 Oct–12 Nov</.test(S.$('campsWin').innerHTML), S.$('campsWin').innerHTML);
    eq('…its rows: the portfolios by spend', rowNames(S), ['Runners Ridhi', 'Napkins Ridhi', 'No portfolio Cotton Print Club']);
    eq('the shared data is not read again (Search Term Analysis\'s load was done): only adPortfolios is read', own(S), ['adPortfolios']);
    await C.ensureCamps();
    eq('…and adPortfolios only once per visit', own(S), ['adPortfolios']);
    ok('the tiles: the brands\' total ad spend', strip(S.$('campsSum').innerHTML).startsWith('Spend $' + Math.round(sum(SP30.tg, 'sp') + sum(CPC30.tg, 'sp')).toLocaleString('en-US')), strip(S.$('campsSum').innerHTML));
    ok('the totals row equals the brands\' total', footTxt(S).startsWith('Total = both brands $427 $940'), footTxt(S));
    ok('…its Spend and Sales in whole dollars, no cents (UI review, 21 Dec 2026)', /^Total = both brands \$427 \$940 /.test(footTxt(S)) && !/\$\d[\d,]*\.\d\d \$/.test(footTxt(S).slice(0, 40)), footTxt(S));
    ok('the line under the table: where the ad spend sits (listed terms, small terms not listed, report difference)',
      /Where the \$427 ad spend sits: \$308 in listed search terms \$14 small terms, not listed \(43 terms\) \$104 report difference/.test(strip(S.$('campsFoot').innerHTML)), strip(S.$('campsFoot').innerHTML));
    ok('the header from the page kit, and "read only" in the status line', C.PK_PAGES.camp && C.PK_PAGES.camp.t === 'Campaigns' && /Read only/.test(strip(S.$('campsMsg').innerHTML)));
    ok('the address keeps only what is not the default', S.loc.hash === '#camp', S.loc.hash);

    console.log('== drilling down: every level a real link, the address, the next step ==');
    const href = name => { const m = new RegExp(`<a class="camps-down[^"]*" href="([^"]+)"[^>]*>${name}</a>`).exec(tbl(S)); return m ? m[1].replace(/&amp;/g, '&') : null; };
    const go = h => { S.loc.hash = h; C.campsFromHash(true); C.renderCamps(); };
    const h1 = href('Runners');
    eq('a portfolio row links one level down (#camp?pf=…)', h1, '#camp?pf=SP%3Ap1');
    go(h1);
    eq('Runners: its two campaigns', rowNames(S), ['SP - Runner - Broad Ridhi', 'SP - Runner - Phrase Ridhi']);
    ok('…with Amazon\'s record: the state as a switch (30 Dec 2026), then daily budget, bidding, placement % as plain text', /On \$25\.00 Down only 20% 10% 5% manual/.test(strip(tbl(S))) && /Paused \$10\.00 Fixed/.test(strip(tbl(S))), strip(tbl(S)));
    ok('…and its total is the portfolio\'s', footTxt(S).startsWith('Total = this portfolio $217 $610'), footTxt(S));
    go(href('SP - Runner - Broad'));
    eq('a campaign: its ad groups; the breadcrumb All portfolios › Runners › the campaign', [rowNames(S), strip(S.$('campsCrumbs').innerHTML)],
      [['Runner broad'], 'All portfolios › Portfolio Runners › Campaign SP - Runner - Broad']);
    go(href('Runner broad'));
    ok('an ad group: its keywords and targets, with the bid and state from adEntities', rowNames(S).join() === 'table runner' && /broad On \$0\.90 2/.test(strip(tbl(S))), strip(tbl(S)));
    const h4 = href('table runner');
    eq('the address of a target holds the whole path', h4, '#camp?pf=SP%3Ap1&cp=SP%3Ac1&ag=SP%3Aa1&tg=table+runner%7Cbroad');
    go(h4);
    eq('a target: its search terms, then the remainder row last', rowNames(S).concat(strip((/<tr class="camps-rest"[^>]*>(.*?)<\/tr>/.exec(tbl(S)) || ['', ''])[1]).slice(0, 33)),
      ['table runner', 'plastic table runner', 'Small terms and report difference']);
    ok('…the totals row is the target\'s own figures', footTxt(S).startsWith('Total = this target $127 $500'), footTxt(S));
    ok('the search terms have no link down (the last level)', !/camps-down is-st/.test(tbl(S)) && !/class="camps-row camps-go"/.test(tbl(S)));
    // the next step: Search Term Analysis's own verdict (its model), read, with a real link to it
    const keep = C.getStm();
    const M = C.staModel('ALL', '30');
    C.setStm(keep);
    const m = M.byKey.get('t:SP|a1|plastic table runner'), act = C.STA_ACTS.find(a => a[0] === C.staActOf(m))[1];
    const cell = strip((/<tr class="camps-row" data-campskey="SP:a1#table runner\|broad~plastic table runner">.*?<td class="camps-nextc">(.*?)<\/td>/.exec(tbl(S)) || ['', ''])[1]);
    ok('a term\'s next step is Search Term Analysis\'s verdict, as its model gives it (' + m.badges[0][0] + ' · ' + act + ')', cell.startsWith(m.badges[0][0]) && cell.includes(act === 'Watch / hold' ? (m.hold ? 'Hold' : 'No change') : act), cell);
    ok('…with "Open in Search Term Analysis" as a real link that opens that page on the term', /<a class="camps-stlink" href="#st\?brand=SP&amp;win=30&amp;q=plastic\+table\+runner"/.test(tbl(S)));
    ok('the breadcrumb goes back up: each level above is a real link with its own address', /href="#camp\?pf=SP%3Ap1&amp;cp=SP%3Ac1"/.test(S.$('campsCrumbs').innerHTML) && /href="#camp"/.test(S.$('campsCrumbs').innerHTML));
    // a link opened straight (a new tab): the same level
    const S2 = page({ hash: h4 });
    await S2.C.ensureCamps();
    ok('a link opened straight (#camp?…&tg=…) opens the same level', S2.C.CAMPS.last.level === 'st' && rowNames(S2).join() === 'table runner,plastic table runner');
    // Back: the address alone says where
    go('#camp?pf=SP%3Ap1');
    eq('Back to #camp?pf=… is the portfolio again', C.CAMPS.last.level, 'cp');
    go('#camp');
    eq('…and #camp the top', C.CAMPS.last.level, 'pf');

    console.log('== the windows: 30 days are final figures; 30 days to yesterday, 14 and 60 days (22 Dec 2026) ==');
    {
      // the nightly reports: 30 days to yesterday, the target "table runner" at $300 (the 30 days with final figures: $127.40)
      const late = [TG('table runner', 'BROAD', 'c1', 'a1', 9000, 400, 300, 25, 700)], lateT = [STR('plastic table runner', 'table runner', 'BROAD', 'c1', 'a1', 1500, 80, 30, 0, 0)];
      const span = { from: '2026-11-22', to: '2026-12-21', names: NAMES };
      const S3 = page({ hash: '#camp?win=30y' }), C3 = S3.C;
      C3.ST.tgts = { SP: Object.assign({ rows: late }, span) };
      C3.ST.terms = { SP: Object.assign({ rows: lateT }, span) };
      await C3.ensureCamps();
      ok('30 days to yesterday, under More: the nightly report\'s figures, its days in the line under the bar', strip(S3.$('campsSum').innerHTML).startsWith('Spend $300 Sales $700') && /data-campswin="30y" data-more="2" aria-pressed="true"[^>]*>30 days to yesterday<small class="pk-chipd">calendar 22 Nov–21 Dec</.test(S3.$('campsWin').innerHTML)
        && /^30 days to yesterday · 22 Nov/.test(strip(S3.$('campsMsg').innerHTML)), [strip(S3.$('campsSum').innerHTML), strip(S3.$('campsMsg').innerHTML)].join(' | '));
      S3.loc.hash = '#camp?win=30y&pf=SP%3Ap1&cp=SP%3Ac1&ag=SP%3Aa1&tg=table+runner%7Cbroad'; C3.campsFromHash(true); C3.renderCamps();
      const cell3 = strip((/plastic table runner">.*?<td class="camps-nextc">(.*?)<\/td>/.exec(tbl(S3)) || ['', ''])[1]);
      ok('…a search term\'s next step is still the 30 days\' verdict (never one on days whose sales are still coming in), and its link opens them', cell3 === cell && /href="#st\?brand=SP&amp;win=30&amp;q=plastic\+table\+runner"[^>]*title="[^"]*the 30 days \(final figures\)/.test(tbl(S3)), [cell3, cell]);
      S3.loc.hash = '#camp'; C3.campsFromHash(true); C3.renderCamps();
      ok('30 days itself: the days whose sales are all in, not those of the nightly report', strip(S3.$('campsSum').innerHTML).startsWith(strip(S.$('campsSum').innerHTML).slice(0, 5)) && !/\$300/.test(strip(S3.$('campsSum').innerHTML)) && /^30 days · 14 Oct – 12 Nov/.test(strip(S3.$('campsMsg').innerHTML)), strip(S3.$('campsMsg').innerHTML));
      // 14 days: read when it is picked, not before
      const rep = rows => ({ at: '2026-12-22 06:00', d: { SP: { rows, from: '2026-12-08', to: '2026-12-21', names: NAMES } } });
      const S4 = page({ caches: { stD14: rep(lateT), tgtD14: rep(late) } });
      await S4.C.ensureCamps();
      ok('14 and 60 days are not read until one is picked', !S4.reads.some(n => /D14|D60/.test(n)) && /data-campswin="14" aria-pressed="false">14 days</.test(S4.$('campsWin').innerHTML), S4.reads.join());
      const S5 = page({ hash: '#camp?win=14', caches: { stD14: rep(lateT), tgtD14: rep(late) } });
      await S5.C.ensureCamps();
      ok('a link to 14 days opens on them: the 14-day report\'s figures and days', S5.reads.includes('tgtD14') && strip(S5.$('campsSum').innerHTML).startsWith('Spend $300 Sales $700') && /data-campswin="14" aria-pressed="true"[^>]*>14 days<small class="pk-chipd">calendar 8 Dec–21 Dec</.test(S5.$('campsWin').innerHTML)
        && /^Last 14 days · 8 – 21 Dec/.test(strip(S5.$('campsMsg').innerHTML)), [strip(S5.$('campsMsg').innerHTML), S5.$('campsWin').innerHTML]);
      const S6 = page({ hash: '#camp?win=14' });
      await S6.C.ensureCamps();
      ok('…a report the backend has not written: 30 days are shown, and the button says "coming soon"', /data-campswin="30"[^>]*aria-pressed="true"/.test(S6.$('campsWin').innerHTML) && /data-campswin="14"[^>]*disabled[^>]*>14 days<small>coming soon</.test(S6.$('campsWin').innerHTML), S6.$('campsWin').innerHTML);
    }

    console.log('== what can be changed, and where (30 Dec 2026): campaigns, ad groups and targets; portfolios and search terms are read only ==');
    const lv = {};
    for (const [k, h] of [['pf', '#camp'], ['cp', h1], ['ag', '#camp?pf=SP%3Ap1&cp=SP%3Ac1'], ['tg', '#camp?pf=SP%3Ap1&cp=SP%3Ac1&ag=SP%3Aa1'], ['st', h4]]) { go(h); lv[k] = tbl(S) + S.$('campsSum').innerHTML + S.$('campsFoot').innerHTML + S.$('campsMsg').innerHTML + S.$('campsChips').innerHTML; }
    const html = Object.values(lv).join('\n'), rest = ['pf', 'st'].map(k => lv[k]).join('\n');
    ok('no input, select or text box at the portfolio, ad group, target and search term levels', !/<(input|select|textarea)\b/i.test(rest + lv.ag + lv.tg));
    ok('…and no Apply, review list, bulk file or action hook there', !/Apply|review list|bulk|data-pkact|data-act=|data-qx|Send to review|data-campssw|data-campstick|data-campsval|data-campsedit/i.test(rest), (rest.match(/Apply|review list|bulk|data-pkact|data-act=|data-qx|data-campssw|data-campstick|data-campsval|data-campsedit/i) || [''])[0]);
    ok('…their only buttons sort the columns or turn the page of rows', [...rest.matchAll(/<button[^>]*>/g)].every(b => /data-campssort|data-pkpg/.test(b[0])));
    ok('…and each of them says so: "Read only at this level"', ['pf', 'st'].every(k => /Read only at this level/.test(strip(lv[k]))) && !/Read only/.test(strip(lv.cp + lv.ag + lv.tg)));
    ok('an ad group: its switch and its default bid; a target: its switch and its bid', (lv.ag.match(/data-campssw2="/g) || []).length === 1 && (lv.ag.match(/data-campsval="agbid"/g) || []).length === 1 && (lv.tg.match(/data-campssw2="/g) || []).length === 1 && (lv.tg.match(/data-campsval="bid"/g) || []).length === 1);
    ok('the campaign level: a tick on each campaign and one over the column, a switch on each, and nothing to type',
      (lv.cp.match(/data-campstick="/g) || []).length === 2 && (lv.cp.match(/data-campstickall="/g) || []).length === 1 && (lv.cp.match(/role="switch"/g) || []).length === 2 && !/<(select|textarea)\b|type="(text|number)"/i.test(lv.cp));
    ok('…its buttons: the sort, the pages, the switches, the daily budgets, Edit and the chips over the table', [...lv.cp.matchAll(/<button[^>]*>/g)].every(b => /data-campssort|data-pkpg|data-campssw|data-campsshow|data-campsval="budget"|data-campsedit/.test(b[0])));
    const links = [...html.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map(m => m[1]);
    ok('every link only opens a level here or Search Term Analysis (where a suggestion like "Lower bid" is acted on): ' + links.length + ' links', links.length > 5 && links.every(h => /^#camp(\?|$)|^#st\?/.test(h)), links.filter(h => !/^#camp(\?|$)|^#st\?/.test(h)).join(' '));
    const pane = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8').split('<div id="paneCamp"')[1].split('<!-- /paneCamp -->')[0];
    ok('the pane itself: brand, window, search, the review list, Download Excel and the bar of the ticked campaigns — nothing to upload, no Apply written into it',
      !/Apply|Upload|Save|type="file"/i.test(pane.replace(/Download Excel/g, '')) && /id="campsXl"/.test(pane) && /id="campsRlBtn"/.test(pane) && /id="campsSelBar" class="sta-selbar camps-selbar hide"/.test(pane) && /id="campsChips"/.test(pane));
    const code = L('campaigns.js'), edit = (L('campaigns-edit.js') + L('campaigns-panel.js') + L('campaigns-parents.js') + '\n' + L('campaigns-parents-map.js') + L('camp-kinds.js')).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    ok('campaigns.js itself saves nothing: no Firestore write, no POST, no adsPost, no staRlSave / staApply', !/setDoc|updateDoc|addDoc|runTransaction|adsPost|method: 'POST'|staRlSave|staApply\(|pkApplyItems|pkReviewItems|pkBulkItems/.test(code));
    ok('campaigns-edit.js, campaigns-panel.js and camp-kinds.js send a change two ways only, the review list (pkReviewItems) and the bulk file (pkBulkItems): never to Amazon, never a write of its own',
      /pkReviewItems\(/.test(edit) && /pkBulkItems\(/.test(edit) && !/setDoc|updateDoc|addDoc|runTransaction|adsPost|method: 'POST'|staRlSave|staApply\(|pkApplyItems|staApiCall|igApiCall/.test(edit));
    ok('…and where Apply to Amazon stands there it is the locked one of a place with no Apply of its own (pkLockSet)', /pkLockSet\(\)/.test(edit) && !/pkActions\(|data-pkact/.test(edit));

    console.log('== brand, window, search, sort ==');
    go('#camp?brand=CPC');
    ok('one brand: its portfolios only (CPC: all in "No portfolio")', rowNames(S).join() === 'No portfolio Cotton Print Club' && S.$('campsBrand').value === 'CPC');
    go('#camp?brand=SP&win=7');
    ok('7 days: the 7-day reports (its targets\' total)', footTxt(S).startsWith('Total = all $' + Math.round(cents(sum(SP7.tg, 'sp'))) + ' '), footTxt(S));
    go('#camp?brand=SP&win=7&cp=SP%3Ac1&ag=SP%3Aa1&tg=table+runner%7Cbroad');
    ok('…and the 7-day search terms under a target, with its own difference row', rowNames(S).join() === 'table runner' && /camps-rest/.test(tbl(S)) && footTxt(S).startsWith('Total = this target $21'), footTxt(S));
    go('#camp?brand=SP&cp=SP%3Ac2&ag=SP%3Aa2&sort=sp.up');
    eq('sort in the address (spend, smallest first)', rowNames(S), ['loose-match', 'close-match']);
    go('#camp?brand=SP&cp=SP%3Ac2&ag=SP%3Aa2&q=loose');
    ok('the search narrows the level; the totals row then says it is the rows found', rowNames(S).join() === 'loose-match' && footTxt(S).startsWith('Total of the rows found 1 of 2 $10'), footTxt(S));
    ok('…and the address holds the level, the sort and the search', /q=loose/.test(S.loc.hash) && /cp=SP%3Ac2/.test(S.loc.hash), S.loc.hash);

    console.log('== Excel ==');
    go('#camp?pf=SP%3Ap1&cp=SP%3Ac1&ag=SP%3Aa1&tg=table+runner%7Cbroad');
    const X = C.campsXlSpec();
    const sh = X.sheets[0], hd = sh.cols.map(c => c.h);
    eq('the level on screen as one sheet: brand, the name, the next step, the figures in the agreed order, its own columns', hd.slice(0, 11), ['Brand', 'Search term', 'Next step', 'Spend', 'Sales', 'ACoS', 'Orders', 'CPC', 'CVR', 'Impressions', 'Clicks']);
    eq('…every row with the remainder last, money as numbers; spend adds up to the target', [sh.rows.length, sh.rows[2][1], cents(sh.rows.reduce((t, r) => t + r[3], 0))], [3, 'Small terms and report difference', 127.4]);
    ok('…and the Summary names the level', X.filters[0][1] === 'All portfolios › Runners › SP - Runner - Broad › Runner broad › table runner · broad', X.filters[0][1]);
  }

  console.log('== an account of one brand (Settings → Access) sees that brand only ==');
  {
    const ACC = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'core', 'access.js'), 'utf8').replace(/\r\n/g, '\n'), fn = n => new RegExp('function ' + n + '\\([\\s\\S]*?\\n\\}').exec(ACC)[0];
    const as = (brands, admin) => new Function('ME', fn('adBrands') + '\n' + fn('adBrandPick') + '\nreturn { adBrands, adBrandPick };')({ admin: !!admin, brands });
    for (const [b, mine, other] of [['SP', /Ridhi/, /Cotton Print Club/], ['CPC', /Cotton Print Club/, /Ridhi/]]) {
      for (const hash of ['', '#camp', '#camp?brand=ALL', '#camp?brand=' + (b === 'SP' ? 'CPC' : 'SP')]) {
        const S = page({ hash, ctx: as([b]) });
        await S.C.ensureCamps();
        const names = rowNames(S);
        ok(`${b} only, opened at "${hash || 'no address'}": its own campaigns, none of the other brand's`, S.C.CAMPS.brand === b && names.length > 0 && names.every(n => mine.test(n) && !other.test(n)), names);
      }
    }
    const S = page({ hash: '#camp?brand=CPC&win=7', ctx: as(['CPC']) });
    await S.C.ensureCamps();
    ok('…no figures in the window: no "Show both brands" button', !/data-campsbrand/.test(tbl(S)), tbl(S));
    for (const [who, acc] of [['both brands ticked', as(['SP', 'CPC'])], ['none ticked', as([])], ['an admin with one ticked', as(['SP'], true)]]) {
      const B = page({ ctx: acc });
      await B.C.ensureCamps();
      eq(`${who}: both brands, as before`, rowNames(B), ['Runners Ridhi', 'Napkins Ridhi', 'No portfolio Cotton Print Club']);
    }
  }

  console.log('== portfolios not there, a side run, a failed read ==');
  {
    const S = page({ caches: { adPortfolios: null, side_adPortfolios: PF } });
    await S.C.ensureCamps();
    ok('only side_adPortfolios (a side run on the test server): read, and said so', S.C.CAMPS.last.level === 'pf' && /portfolios from a side run/.test(strip(S.$('campsMsg').innerHTML)) && same(own(S), ['adPortfolios', 'side_adPortfolios']), JSON.stringify([S.C.CAMPS.last && S.C.CAMPS.last.level, strip(S.$('campsMsg').innerHTML), S.reads]));
  }
  {
    const S = page({ caches: { adPortfolios: null } });
    await S.C.ensureCamps();
    ok('no adPortfolios yet: the page starts at the campaign level and says so in one line', S.C.CAMPS.last.level === 'cp' && strip(S.$('campsCrumbs').innerHTML) === 'All campaigns'
      && /Portfolios are not read yet .*starting at the campaign level\./.test(strip(S.$('campsMsg').innerHTML)), strip(S.$('campsMsg').innerHTML));
    eq('…every campaign of both brands', rowNames(S).length, 4);
  }
  {
    const S = page({ pfFail: true });
    await S.C.ensureCamps();
    ok('adPortfolios could not be read: the campaign level, with the reason', S.C.CAMPS.last.level === 'cp' && /Portfolios could not be read \(Backend error 500\)/.test(strip(S.$('campsMsg').innerHTML)));
  }
  {
    const S = page({ empty: true });
    S.C.ST.loaded = false; S.C.ST.had = false; S.C.ST.extra = false; S.C.ST.loadErr = 'The search terms could not be read: Backend error 502';
    S.C.renderCamps();
    ok('a failed read: the error card with Try again (no "$0" anywhere)', /pk-error/.test(tbl(S)) && /data-campsretry/.test(tbl(S)) && /Backend error 502/.test(tbl(S)) && !/\$0/.test(tbl(S) + S.$('campsSum').innerHTML));
    S.C.ST.loadErr = '';
    S.C.setSure(Promise.resolve());
    S.C.renderCamps();
    ok('while loading: the loading state and skeletons, "Loading…" in the status line (the layer\'s busy words)', /pk-loading/.test(tbl(S)) && /camps-skel/.test(tbl(S)) && /^Loading/.test(strip(S.$('campsMsg').innerHTML)));
    S.C.setSure(null);
  }
  {
    const S = page();
    S.loc.hash = '#camp?brand=CPC&win=7';
    await S.C.ensureCamps();
    ok('no figures for a brand in the window: one empty card, with buttons that HAVE data (30 days, both brands)', /pk-empty/.test(tbl(S)) && /No keyword or target figures for Cotton Print Club/.test(strip(tbl(S)))
      || /data-campswin="30"/.test(tbl(S)), strip(tbl(S)));
    ok('…nothing is switched behind the person\'s back: the address keeps CPC and 7 days, no rows', /brand=CPC&win=7/.test(S.loc.hash) && S.C.CAMPS.last && S.C.CAMPS.last.rows.length === 0, JSON.stringify([S.loc.hash, S.C.CAMPS.last && S.C.CAMPS.last.rows.length, strip(tbl(S)).slice(0, 300)]));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
