/* OUR OWN TEST: Advertising › Campaigns, THE PARENTS TAB (30 Dec 2026; src/app/ads/campaigns-parents.js), without a browser, over the real files in the stub page and the made-up account of
 * tests/sellora-campaigns-test.js. Nothing real is reached.
 *   node tests/sellora-campaigns-parents-test.js
 * Covers: the tab in the address and back; the 30 days to yesterday, and 7, 14 and 60 days shut until the backend has read them, then with their own figures; each parent = the sum of its children, each child = the sum of its campaigns, all of them =
 * the report; a parent from Amazon's answer, Listing Health and the report, in that order; a child with no ad shown is listed and counted; "Shared by n products"; the chips and the search; 10 children at a
 * time; the switch of this product's own ad, a daily budget and a default bid as review items; a pause made here is not put in the bulk file; the Excel file. In a real browser: sellora-campaigns-chrome-test.js. */
'use strict';
globalThis.Date = require('./sellora-test-clock.js').shifted(Date, Date.parse('2026-12-17T14:00:00Z') - Date.now());
const fs = require('fs'), path = require('path');
const { page, strip, tbl } = require('./sellora-campaigns-test.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'ads', f), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const cents = v => Math.round(v * 100) / 100, btn = () => ({ dataset: {}, style: {}, innerHTML: 'x', textContent: 'x', disabled: false });
const NAMES = ['CPAR', 'cparDays', 'campsPanelOpen', 'campsEv', 'staRange', 'setDrawer: f => { pkDrawerOpen = f; }', 'cparWin', 'cparPick', 'cparIndex', 'cparRows', 'cparHit', 'cparShows', 'cparName', 'cparRunHtml', 'cparAdHtml', 'cparAdFlip', 'cparAdItem', 'cparRun', 'cparClick', 'cparXlSpec', 'campsField', 'campsSendItems', 'campsValueHtml', 'campsGet', 'campsPanelNow',
  'staBulkRow', 'staRlPage'];
// Two parents of Ridhi and one of Cotton Print Club. B0RUNNER02 and B0NAPKIN01 are advertised together in ad group a2; B0RUNNER03 has no ad in the report.
const R = (ag, cid, a, sku, sp, s, o, c, i, st) => ({ ag, cid, a, sku, sp, s, o, c, i, st });
const ROWS = [R('a1', 'c1', 'B0RUNNER01', 'RUN-01', 127.4, 500.25, 20, 290, 5800, 'E'), R('a3', 'c3', 'B0RUNNER01', 'RUN-01', 90, 110, 3, 120, 2400, 'c'), R('a2', 'c2', 'B0RUNNER02', 'RUN-02', 60.1, 80, 2, 200, 4000, 'a'),
  R('a2', 'c2', 'B0NAPKIN01', 'NAP-01', 99.03, 100, 7, 462, 11000, 'E')];
const HEALTH = { SP: { rows: ['B0RUNNER01', 'B0RUNNER02', 'B0RUNNER03', 'B0RUNNRPAR'].map((asin, i) => ({ asin, sku: 'RUN-0' + (i + 1) })), parentNames: {} }, CPC: { rows: [] } };
const PARENT = { B0RUNNER01: 'B0RUNNRPAR', B0RUNNER02: 'B0RUNNRPAR', B0RUNNER03: 'B0RUNNRPAR', B0RUNNRPAR: 'B0RUNNRPAR' };
const TITLES = { B0RUNNRPAR: 'Hand block table runner', B0RUNNER01: 'Runner, 14 x 72 in', B0RUNNER02: 'Runner, 14 x 108 in', B0RUNNER03: 'Runner, 14 x 90 in' };
async function open(o = {}) {
  const S = page({ names: NAMES, caches: o.caches, hash: o.hash || '#camp?tab=par', ctx: Object.assign({ HEALTH, H_LOADED: true, PX_IMG: {}, PX_AMZP: {}, loadHealthCache: async () => {}, loadParentNames: async () => {}, pxImages: async () => {}, pxNameOf: () => '', pxSize: () => '',
    pxParentOf: a => PARENT[a] || null, wTitle: a => TITLES[a] || '', imThumb: u => u }, o.ctx || {}), more: read('ad-ids.js') });
  const at = S.C.ST.at;
  S.C.ST.ag = { SP: { rows: o.rows || ROWS, groups: {}, parent: { B0NAPKIN01: 'B0NAPKNPAR' }, names: {}, stAt: at }, CPC: S.C.ST.ag.CPC };
  await S.C.ensureCamps();
  await settle();
  return S;
}
const names = S => [...tbl(S).matchAll(/<tr class="camps-row cpar-(par|kid|run)[^"]*"[^>]*>.*?<(?:b|span|a) class="(?:cpar-t|camps-down)"[^>]*>(.*?)<\/(?:b|span|a)>/g)].map(m => m[1] + ' ' + strip(m[2]));
const live = S => S.C.ST_RL.items.filter(x => ['review', 'approved', 'exported'].includes(x.status));

(async () => {
  console.log('== the parents ==');
  {
    const S = await open(), C = S.C, X = C.cparIndex();
    eq('#camp?tab=par opens the Parents tab: one row for each parent, the highest spend first', names(S), ['par Hand block table runner', 'par B0NAPKNPAR', 'par B0PILLOW01']);
    eq('…and stays in the address', C.campsQuery().tab, 'par');
    ok('30 days is on; 7, 14 and 60 are shut, "not read yet", while the backend\'s job is off', /segbtn on" data-cparwin="30"/.test(S.$('campsWin').innerHTML) && (S.$('campsWin').innerHTML.match(/disabled[^>]*>\d+ days<small>not read yet/g) || []).length === 3, S.$('campsWin').innerHTML);
    eq('…found with one read: the 7 days', S.reads.filter(r => /^agD/.test(r)), ['agD7']);
    const pars = [...X.par.values()], add = (l, k) => cents(l.reduce((t, x) => t + x.f[k], 0));
    ok('each parent = the sum of its children, each child = the sum of its campaigns, all of them = the report', ['sp', 's', 'o', 'c', 'i'].every(k => pars.every(P => cents(P.f[k]) === add([...P.kids.values()], k) && [...P.kids.values()].every(K => cents(K.f[k]) === add(K.runs, k)))
      && cents(X.all[k]) === cents(ROWS.concat(C.ST.ag.CPC.rows).reduce((t, r) => t + r[k], 0)) && add(pars, k) === cents(X.all[k])));
    eq('a parent: three children (one with no ad shown), three campaigns', [X.par.get('SP:B0RUNNRPAR').kids.size, X.par.get('SP:B0RUNNRPAR').cids.size, /2 of 3 children with an ad shown · 3 campaigns/.test(strip(tbl(S)))], [3, 3, true]);
    ok('the parent itself is never listed as its own child', !X.par.get('SP:B0RUNNRPAR').kids.has('B0RUNNRPAR'));
    ok('nothing was sent or saved by looking', !live(S).length && S.reads.every(r => !/^\{/.test(r)), S.reads);
  }
  {
    const S = await open({ ctx: { H_LOADED: false } });
    eq('before Listing Health is in: the report\'s own parents, and a product stands alone where it names none', [...S.C.cparIndex().par.keys()].sort(), ['CPC:B0PILLOW01', 'SP:B0NAPKNPAR', 'SP:B0RUNNER01', 'SP:B0RUNNER02']);
  }

  console.log('== a parent opened, a child opened ==');
  {
    const S = await open(), C = S.C;
    C.CPAR.open.add('SP:B0RUNNRPAR'); C.CPAR.kid.add('SP:B0RUNNER02'); C.renderCamps();
    eq('its children under it, the one with no ad last, and the campaigns of the child that is open', names(S).slice(0, 5), ['par Hand block table runner', 'kid Runner, 14 x 72 in', 'kid Runner, 14 x 108 in', 'run SP - Napkins - Auto', 'kid Runner, 14 x 90 in']);
    ok('…"No ad shown" on the child that has none', /Runner, 14 x 90 in.*?No ad shown/.test(strip(tbl(S))));
    const r = C.cparIndex().par.get('SP:B0RUNNRPAR').kids.get('B0RUNNER02').runs[0], h = C.cparRunHtml(r);
    ok('a campaign row: its name leads to the ad group on the other tab, Edit, and that its bid is shared by two products', /href="#camp\?cp=SP%3Ac2&amp;ag=SP%3Aa2"/.test(h) && /data-campsedit="SP:c2"/.test(h) && /Shared by 2 products/.test(h), h);
    ok('…its daily budget and the ad group\'s default bid are buttons', /data-campsval="budget" data-k="SP:c2"/.test(h) && /data-campsval="agbid" data-k="SP:a2"/.test(h), h);
    ok('an ad group with one product says so', /Only this product/.test(C.cparRunHtml(C.cparRun('SP:B0RUNNER01|a1|RUN-01'))));
    ok('the ad of a paused campaign has no switch: that is what is said', C.cparAdHtml({ st: 'c', sku: 'x', b: 'SP', ag: 'a3' }) === '<span class="camps-swl">Campaign paused</span>');

    await C.cparAdFlip('SP:B0RUNNER02|a2|RUN-02', btn());
    await C.campsSendItems([C.campsField('budget', C.campsGet('cp', 'SP:c2')).make(18)], btn());
    await settle();
    const [a, b] = ['stock', 'budget'].map(k => live(S).find(x => x.kind === k) || {});
    eq('the switch of this product\'s ad: ONE review item, for this SKU in this ad group only', [live(S).length, a.stock && a.stock.act, a.stock && a.stock.sku, a.ag, a.cid, a.cn, a.reason, C.staRlPage(a)], [2, 'enable-ad', 'RUN-02', 'a2', 'c2', 'SP - Napkins - Auto', 'camp', 'camp']);
    eq('…and the campaign\'s budget, asked for from here', [b.budget, b.cid], [{ from: 15, to: 18 }, 'c2']);
    ok('…both show as waiting on the row, and the ad\'s switch is shut', /data-cparad="SP:B0RUNNER02\|a2\|RUN-02" disabled/.test(tbl(S)) && (strip(C.cparRunHtml(r)).match(/waiting/g) || []).length >= 2, strip(C.cparRunHtml(r)));
    await C.cparAdFlip('SP:B0RUNNER02|a2|RUN-02', btn());
    eq('asked again: nothing twice', live(S).length, 2);
    C.CPAR.show = 'waiting'; C.renderCamps();
    eq('the chip Changes waiting: the parent and the child it is in, and the other parent that the changed campaign is for too', names(S), ['par Hand block table runner', 'kid Runner, 14 x 108 in', 'run SP - Napkins - Auto', 'par B0NAPKNPAR']);
    C.CPAR.show = 'none'; C.renderCamps();
    eq('the chip With children not shown', names(S), ['par Hand block table runner', 'kid Runner, 14 x 90 in']);
  }
  {
    const S = await open(), C = S.C;
    const x = C.cparAdItem(C.cparRun('SP:B0NAPKIN01|a2|NAP-01') || (C.cparIndex(), C.cparRun('SP:B0NAPKIN01|a2|NAP-01')));
    ok('a pause of one product\'s ad made here has no Ad ID, and says why', x.stock.act === 'pause-ad' && !x.stock.adId && /know its stock/.test(x.stock.noId), x.stock);
  }

  console.log('== the edit panel opened from a parent: the days on screen, not the other tab\'s ==');
  {
    const S = await open({}), C = S.C, shown = [];
    C.setDrawer(o => { shown.push(o); return true; });
    C.campsPanelOpen('SP:c1');
    const D = C.cparDays(), own = C.CAMPS.ix.cp.get('SP:c1'), row = C.CPAR.ix.cp.get('SP:c1');
    ok('the two tabs have two reports of this campaign (another 30 days, sales counted another way)', own && row && own !== row && C.CAMPS.ix.win.from !== D.from, [C.CAMPS.ix.win, D]);
    ok('its header is the whole campaign in the days of this tab', shown.length === 1 && shown[0].sub.includes('whole campaign: $127 spend · $500 sales') && !shown[0].sub.includes(C.staRange(C.CAMPS.ix.win.from, C.CAMPS.ix.win.to)), shown.map(x => x.sub));
    eq('…a change made from here says those days', [C.campsEv(row).win, C.campsEv(own).win], ['30d', 'settled']);
    ok('…it says when Amazon was asked for the budget, and the ad groups keep their number of targets', /Budget, bidding and on or paused as Amazon had them \d+ Dec, \d\d:\d\d/.test(shown[0].act) && /1 target</.test(shown[0].where), shown[0].where);
    C.CAMPS.tab = '';
    C.campsPanelOpen('SP:c1');
    ok('opened from the Campaigns tab: that tab\'s days, as before', shown[1].sub.includes(C.staRange(C.CAMPS.ix.win.from, C.CAMPS.ix.win.to)), shown[1].sub);
  }

  console.log('== 7, 14 and 60 days ==');
  {
    const W = (from, rows) => ({ v: 1, at: '2026-12-17 19:20', d: { SP: { from, to: '2026-12-16', names: {}, rows } }, err: {} }), bare = (r, f) => Object.assign({}, r, { st: undefined }, f);
    const caches = { agD7: W('2026-12-10', [bare(ROWS[0], { sp: 30, s: 90, o: 4, c: 60, i: 900 }), bare(ROWS[2], { sp: 6, s: 0, o: 0, c: 12, i: 300 })]), agD14: W('2026-12-03', [bare(ROWS[0], { sp: 55, s: 200, o: 8, c: 120, i: 1900 })]) };
    const S = await open({ caches }), C = S.C, P = () => C.cparIndex().par.get('SP:B0RUNNRPAR'), win = k => C.cparClick({ closest: s => (s === '[data-cparwin]' ? { disabled: false, dataset: { cparwin: k } } : null) });
    ok('once they are read none is shut, and the tab still opens on 30 days', !/ disabled/.test(S.$('campsWin').innerHTML) && C.cparWin() === '30' && cents(P().f.sp) === 277.5, S.$('campsWin').innerHTML);
    win('7'); await settle();
    eq('7 days: its own figures, in the address too', [C.cparWin(), C.campsQuery().win, P().f.sp, P().f.s, P().f.o], ['7', '7', 36, 90, 4]);
    eq('…a product ad of the 30 days that was not shown in them stays, with zeros, and each ad keeps its on or paused', [...P().kids.values()].flatMap(K => K.runs.map(r => [K.asin, r.cid, r.st, r.f.sp])), [['B0RUNNER01', 'c1', 'E', 30], ['B0RUNNER01', 'c3', 'c', 0], ['B0RUNNER02', 'c2', 'a', 6]]);
    ok('…it says that the sales are of 7 days after each click, and that Cotton Print Club\'s are not read', /sales of 7 days after each click/.test(S.$('campsMsg').innerHTML) && /not read yet, so the figures are zero/.test(S.$('campsMsg').innerHTML), S.$('campsMsg').innerHTML);
    await C.cparAdFlip('SP:B0RUNNER02|a2|RUN-02', btn());
    const x = live(S)[0];
    eq('…and a change made in them carries their figures', [x.ev.win, x.ev.sp, /last 7 days$/.test(x.why)], ['7d', 6, true]);
    win('60'); await settle();
    eq('a window that is not there after all: back on 30 days, its button shut', [C.cparWin(), C.CPAR.win, /data-cparwin="60"[^>]* disabled/.test(S.$('campsWin').innerHTML)], ['30', '30', true]);
    const T = await open({ caches, hash: '#camp?tab=par&win=14' });
    eq('a link with win=14 opens on them', [T.C.cparWin(), T.C.cparIndex().par.get('SP:B0RUNNRPAR').f.sp], ['14', 55]);
  }

  console.log('== the search, many children, the Excel file ==');
  {
    const S = await open(), C = S.C;
    C.CAMPS.q = 'RUN-02'; C.renderCamps();
    eq('a SKU: its parent open, with that child alone', names(S), ['par Hand block table runner', 'kid Runner, 14 x 108 in']);
    C.CAMPS.q = 'napkins - auto'; C.renderCamps();
    eq('a campaign\'s name: every parent with a child in it', names(S), ['par Hand block table runner', 'kid Runner, 14 x 108 in', 'par B0NAPKNPAR', 'kid B0NAPKIN01'].map(x => x.replace('kid B0NAPKIN01', 'kid NAP-01')));
    C.CAMPS.q = 'zzz'; C.renderCamps();
    ok('nothing found: said, with a button that clears it', /Nothing here matches/.test(tbl(S)) && /data-campsclear/.test(tbl(S)));
    C.CAMPS.q = '';
    const XL = C.cparXlSpec();
    eq('the Excel file: the parents, and every child with each campaign it runs in', [XL.sheets.length, XL.sheets.map(s => s.name)], [2, ['Parents', 'Children and campaigns']]);
  }
  {
    const many = Array.from({ length: 23 }, (_, i) => R('a1', 'c1', 'B0MANY' + String(i).padStart(4, '0'), 'M-' + i, 50 - i, 100, 1, 10, 100, 'E'));
    const S = await open({ rows: many, ctx: { pxParentOf: a => (/^B0MANY/.test(a) ? 'B0MANYPARX' : null), HEALTH: { SP: { rows: [] }, CPC: { rows: [] } } } }), C = S.C;
    C.CPAR.open.add('SP:B0MANYPARX'); C.renderCamps();
    eq('23 children: ten show, with a button for ten more', [names(S).filter(x => /^kid/.test(x)).length, /Show 10 more of 23 children/.test(tbl(S))], [10, true]);
    C.CPAR.more.set('SP:B0MANYPARX', 20); C.renderCamps();
    eq('…then the last three', [names(S).filter(x => /^kid/.test(x)).length, /Show 3 more of 23 children/.test(tbl(S))], [20, true]);
  }
  {
    const S = await open({ hash: '#camp' }), C = S.C;
    ok('without tab= the page is the campaigns, as before', !C.campsQuery().tab && C.CAMPS.last && C.CAMPS.last.level === 'pf' && !/cpar-par/.test(tbl(S)));
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL ' + e.stack); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
