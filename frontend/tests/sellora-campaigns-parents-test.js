/* OUR OWN TEST: Advertising › Campaigns, THE PARENTS TAB (30 Dec 2026; src/app/ads/campaigns-parents.js), without a browser, over the real files in the stub page and the made-up account of
 * tests/sellora-campaigns-test.js. Nothing real is reached.
 *   node tests/sellora-campaigns-parents-test.js
 * Covers: the tab in the address and back; the 30 days to yesterday, and 7, 14 and 60 days shut until the backend has read them, then with their own figures; each parent = the sum of its children, each child = the sum of its campaigns, all of them =
 * the report; a parent from Amazon's answer, Listing Health and the report, in that order; a child with no ad shown is listed and counted; "Shared by n products"; the chips and the search; a size and a colour read
 * the same however they are written, from Amazon's details, the seller's, the pictures list or the title, in that order; the map of a parent, two listings of one colour and size, a wall for one size, the list where
 * there is nothing to draw a map with, 334 children; the switch of this product's own ad, a daily budget and a default bid as review items; a pause made here is not put in the bulk file; the Excel file. In a real browser: sellora-campaigns-chrome-test.js. */
'use strict';
globalThis.Date = require('./sellora-test-clock.js').shifted(Date, Date.parse('2026-12-17T14:00:00Z') - Date.now());
const fs = require('fs'), path = require('path');
const { page, strip } = require('./sellora-campaigns-test.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'ads', f), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
// the house rule for a size in a title, from the file that owns it (listing/listing-rules.js)
const RULES = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'listing', 'listing-rules.js'), 'utf8').replace(/\r/g, '');
const SIZES = RULES.slice(RULES.indexOf('const LR_ROUND_RE ='), RULES.indexOf('function lrIsRound(')) + RULES.slice(RULES.indexOf('function hTitleSizes('), RULES.indexOf('/* Is this a ROUND product?'));
const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const cents = v => Math.round(v * 100) / 100, btn = () => ({ dataset: {}, style: {}, innerHTML: 'x', textContent: 'x', disabled: false });
const NAMES = ['CPAR', 'cparDays', 'campsPanelOpen', 'campsEv', 'staRange', 'setDrawer: f => { pkDrawerOpen = f; }', 'cparWin', 'cparPick', 'cparIndex', 'cparRows', 'cparMap', 'cparOf', 'cparSize', 'cparColour', 'cparFromTitle', 'cparTone', 'cparNow', 'cparHit', 'cparShows', 'cparName', 'cparRunHtml', 'cparAdHtml', 'cparAdFlip', 'cparAdItem', 'cparRun', 'cparClick', 'cparXlSpec', 'campsField', 'campsSendItems', 'campsValueHtml', 'campsGet', 'campsPanelNow',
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
    pxParentOf: a => PARENT[a] || null, wTitle: a => TITLES[a] || '', imThumb: u => u }, o.ctx || {}), more: read('ad-ids.js') + '\n' + SIZES });
  const at = S.C.ST.at;
  S.C.ST.ag = { SP: { rows: o.rows || ROWS, groups: {}, parent: { B0NAPKIN01: 'B0NAPKNPAR' }, names: {}, stAt: at }, CPC: S.C.ST.ag.CPC };
  await S.C.ensureCamps();
  await settle();
  return S;
}
// What stands on the stage, in words: the shelf's parents ("par", the picked one with *), the children (squares and list rows: "kid ASIN"), and the campaigns of the child at the side ("run").
const stage = S => S.$('cparStage').innerHTML, all = (h, re) => [...h.matchAll(re)];
const shelf = S => all(stage(S), /<button type="button" class="cpar-card( is-on)?" data-cparpar="([^"]+)"/g).map(m => m[2] + (m[1] ? '*' : ''));
const kids = S => all(stage(S).split('<aside')[0], /data-cparkid="([^"]+)"/g).map(m => m[1]);
const side = S => (stage(S).split('<aside')[1] || ''), runs = S => all(side(S), /<article class="cpar-run" data-k="([^"]+)"/g).map(m => m[1]);
const press = (C, k, v, o) => C.cparClick({ closest: s => (s === `[data-cpar${k}]` ? { disabled: false, dataset: { ['cpar' + k]: v }, closest: () => null } : null), ...(o || {}) });
const live = S => S.C.ST_RL.items.filter(x => ['review', 'approved', 'exported'].includes(x.status));

(async () => {
  console.log('== the parents ==');
  {
    const S = await open(), C = S.C, X = C.cparIndex();
    eq('#camp?tab=par opens the Parents tab: a card for each parent, the highest spend first and picked', shelf(S), ['SP:B0RUNNRPAR*', 'SP:B0NAPKNPAR', 'CPC:B0PILLOW01']);
    eq('…its children, and the campaigns of the one that spends most', [kids(S), runs(S)], [['B0RUNNER01', 'B0RUNNER02', 'B0RUNNER03'], ['SP:B0RUNNER01|a1|RUN-01', 'SP:B0RUNNER01|a3|RUN-01']]);
    eq('…and stays in the address', C.campsQuery().tab, 'par');
    ok('30 days is on; 7, 14 and 60 are shut, "not read yet", while the backend\'s job is off', /segbtn on" data-cparwin="30"/.test(S.$('campsWin').innerHTML) && (S.$('campsWin').innerHTML.match(/disabled[^>]*>\d+ days<small>not read yet/g) || []).length === 3, S.$('campsWin').innerHTML);
    eq('…found with one read: the 7 days', S.reads.filter(r => /^agD/.test(r)), ['agD7']);
    const pars = [...X.par.values()], add = (l, k) => cents(l.reduce((t, x) => t + x.f[k], 0));
    ok('each parent = the sum of its children, each child = the sum of its campaigns, all of them = the report', ['sp', 's', 'o', 'c', 'i'].every(k => pars.every(P => cents(P.f[k]) === add([...P.kids.values()], k) && [...P.kids.values()].every(K => cents(K.f[k]) === add(K.runs, k)))
      && cents(X.all[k]) === cents(ROWS.concat(C.ST.ag.CPC.rows).reduce((t, r) => t + r[k], 0)) && add(pars, k) === cents(X.all[k])));
    eq('a parent: three children (one with no ad shown), three campaigns', [X.par.get('SP:B0RUNNRPAR').kids.size, X.par.get('SP:B0RUNNRPAR').cids.size, /2 of 3 children with an ad shown · 3 campaigns/.test(strip(stage(S)))], [3, 3, true]);
    ok('the parent itself is never listed as its own child', !X.par.get('SP:B0RUNNRPAR').kids.has('B0RUNNRPAR'));
    ok('nothing was sent or saved by looking', !live(S).length && S.reads.every(r => !/^\{/.test(r)), S.reads);
  }
  {
    const S = await open({ ctx: { H_LOADED: false } });
    eq('before Listing Health is in: the report\'s own parents, and a product stands alone where it names none', [...S.C.cparIndex().par.keys()].sort(), ['CPC:B0PILLOW01', 'SP:B0NAPKNPAR', 'SP:B0RUNNER01', 'SP:B0RUNNER02']);
  }

  console.log('== a child picked, and its campaigns ==');
  {
    const S = await open(), C = S.C;
    press(C, 'kid', 'B0RUNNER03');
    ok('a child with no ad shown: said, and no campaign beside it', !runs(S).length && /No ad shown in these days/.test(side(S)), side(S));
    press(C, 'kid', 'B0RUNNER02');
    eq('a child picked: its campaigns beside it, in the address with its parent', [runs(S), C.campsQuery().k], [['SP:B0RUNNER02|a2|RUN-02'], 'B0RUNNER02']);
    ok('Apply to Amazon stands there, locked, and the way to the review list', /is-locked/.test(side(S)) && /data-openrl="camp"/.test(side(S)), side(S).slice(-900));
    press(C, 'par', 'SP:B0NAPKNPAR');
    eq('another parent picked: its own child', [shelf(S)[1], runs(S), C.campsQuery().p, C.campsQuery().k], ['SP:B0NAPKNPAR*', ['SP:B0NAPKIN01|a2|NAP-01'], 'SP:B0NAPKNPAR', undefined]);
    press(C, 'par', 'SP:B0RUNNRPAR'); press(C, 'kid', 'B0RUNNER02');
    const r = C.cparIndex().par.get('SP:B0RUNNRPAR').kids.get('B0RUNNER02').runs[0], h = C.cparRunHtml(r);
    ok('a campaign\'s card: its name leads to the ad group on the other tab, Edit, and that its bid is shared by two products', /href="#camp\?cp=SP%3Ac2&amp;ag=SP%3Aa2"/.test(h) && /data-campsedit="SP:c2"/.test(h) && /Shared by 2 products/.test(h), h);
    ok('…its daily budget and the ad group\'s default bid are buttons', /data-campsval="budget" data-k="SP:c2"/.test(h) && /data-campsval="agbid" data-k="SP:a2"/.test(h), h);
    ok('an ad group with one product says so', /Only this product/.test(C.cparRunHtml(C.cparRun('SP:B0RUNNER01|a1|RUN-01'))));
    ok('the ad of a paused campaign has no switch: that is what is said', C.cparAdHtml({ st: 'c', sku: 'x', b: 'SP', ag: 'a3' }) === '<span class="camps-swl">Campaign paused</span>');

    await C.cparAdFlip('SP:B0RUNNER02|a2|RUN-02', btn());
    await C.campsSendItems([C.campsField('budget', C.campsGet('cp', 'SP:c2')).make(18)], btn());
    await settle();
    const [a, b] = ['stock', 'budget'].map(k => live(S).find(x => x.kind === k) || {});
    eq('the switch of this product\'s ad: ONE review item, for this SKU in this ad group only', [live(S).length, a.stock && a.stock.act, a.stock && a.stock.sku, a.ag, a.cid, a.cn, a.reason, C.staRlPage(a)], [2, 'enable-ad', 'RUN-02', 'a2', 'c2', 'SP - Napkins - Auto', 'camp', 'camp']);
    eq('…and the campaign\'s budget, asked for from here', [b.budget, b.cid], [{ from: 15, to: 18 }, 'c2']);
    ok('…both show as waiting on the row, and the ad\'s switch is shut', /data-cparad="SP:B0RUNNER02\|a2\|RUN-02" disabled/.test(side(S)) && (strip(C.cparRunHtml(r)).match(/waiting/g) || []).length >= 2, strip(C.cparRunHtml(r)));
    await C.cparAdFlip('SP:B0RUNNER02|a2|RUN-02', btn());
    eq('asked again: nothing twice', live(S).length, 2);
    C.CPAR.show = 'waiting'; C.renderCamps();
    eq('the chip Changes waiting: the parent it is in with that child, and the other parent that the changed campaign is for too', [shelf(S), kids(S), runs(S)], [['SP:B0RUNNRPAR*', 'SP:B0NAPKNPAR'], ['B0RUNNER02'], ['SP:B0RUNNER02|a2|RUN-02']]);
    C.CPAR.show = 'none'; C.renderCamps();
    C.CPAR.kid = ''; C.renderCamps();
    eq('the chip With children not shown', [shelf(S), kids(S)], [['SP:B0RUNNRPAR*'], ['B0RUNNER03']]);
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
    eq('a SKU: its parent picked, with that child alone and its campaigns', [shelf(S), kids(S), runs(S).length], [['SP:B0RUNNRPAR*'], ['B0RUNNER02'], 1]);
    C.CAMPS.q = 'napkins - auto'; C.renderCamps();
    eq('a campaign\'s name: every parent with a child in it', shelf(S), ['SP:B0RUNNRPAR*', 'SP:B0NAPKNPAR']);
    C.CAMPS.q = 'zzz'; C.renderCamps();
    ok('nothing found: said, with a button that clears it', /Nothing here matches/.test(stage(S)) && /data-campsclear/.test(stage(S)));
    C.CAMPS.q = '';
    const XL = C.cparXlSpec();
    eq('the Excel file: the parents, and every child with each campaign it runs in', [XL.sheets.length, XL.sheets.map(s => s.name)], [2, ['Parents', 'Children and campaigns']]);
  }

  console.log('== a colour and a size, however they are written ==');
  {
    const S = await open(), C = S.C, z = (t, r) => (C.cparSize(t, r) || {}).t;
    eq('one size written seven ways is one size', ['60 x 90 Inch', '90x60', '60" x 90"', '60 Inch x 90 Inch', '60 × 90 in', 'Rectangle 60*90 Inches', '60.0 X 90 inc'].map(t => z(t)), Array(7).fill('60 × 90'));
    eq('a round one: from its words, or because the product is round', [z('70 Inch Round'), z('Round 70'), z('70" x 70" Round'), z('70 Inch', true), z('70', true)], Array(5).fill('70 round'));
    eq('a pack, centimetres, three sides and a named size stay apart', [z('18 x 18 Inch (Set of 6)'), z('18 x 18 (Set of 4)'), z('140 x 180 cm'), z('20 x 20 x 4 Inch'), z('King'), z('72 Inch'), z('')], ['18 × 18, set of 6', '18 × 18, set of 4', '140 × 180 cm', '20 × 20 × 4', 'King', '72 in', undefined]);
    eq('a colour: the same with other spaces, signs and capitals', [C.cparColour('Agate  Green').k, C.cparColour('agate-green').k, C.cparColour(' ')], ['agate green', 'agate green', null]);
    const T = t => { const v = C.cparFromTitle(t); return [v.c, z(v.z, v.round)]; };
    eq('from a title by the house\'s way of writing one', [T('CPC Tablecloth Rectangle 100% Cotton 60 x 90 Inch Block Print - Indigo Blue'), T('Ridhi Napkins 18x18 Inches Set of 4 - Red'), T('Round Tablecloth 90 Inch Block Print - Rust')], [['Indigo Blue', '60 × 90'], ['Red', '18 × 18, set of 4'], ['Rust', '90 round']]);
    eq('…two sizes in one title: neither is taken; a size after the dash is no colour', [T('Tablecloth 60 x 90 Inch with Napkins 18 x 18 Inch - Red')[1], T('Runner - 14 x 72 in')[0]], [undefined, '']);
  }
  // A parent of 24 colours in 9 sizes and more, as the big tablecloth has: the listing store knows most, some only the title does, three nobody.
  const COL = ['Agate Green', 'Emerald', 'Indigo Blue', 'Rust', 'Mustard', 'Dusty Rose', 'Charcoal', 'Ivory', 'Teal', 'Lavender', 'Terracotta', 'Olive', 'Navy', 'Plum', 'Sage', 'Coral', 'Sky Blue', 'Brick Red', 'Sand', 'Peach', 'Forest', 'Slate', 'Berry', 'Lemon'];
  const SIZ = ['60 x 60 Inch', '60x84', '104 x 60', '60 x 120 Inch', '60 x 144', '52 x 70 Inch', '70 Inch Round', '90 Inch Round', '14 x 108 Inch'], big = [], store = {}, ttl = {};
  COL.forEach((c, i) => SIZ.forEach((z, j) => { const a = 'B0BIG' + String(i * 9 + j).padStart(5, '0'); if (j === 3 && i % 4 === 1) return; big.push([a, c, z, i, j]); if (i === 5) ttl[a] = `CPC Tablecloth ${z} Block Print - ${c}`; else store[a] = { vals: { color: c, size: z } }; }));
  [['B0BIGTWIN1', { color: 'agate green', size: '60 x 60' }], ['B0BIGNONE1', {}], ['B0BIGNONE2', { color: 'Rust' }], ['B0BIGNONE3', {}]].forEach(([a, vals]) => { big.push([a, '', '', 30, 1]); store[a] = { vals }; });
  const bigRows = big.filter(x => (x[3] + x[4]) % 3).map((x, n) => R('a1', 'c1', x[0], 'BIG-' + n, x[0] === 'B0BIGTWIN1' ? 900 : 200 - n / 2, n % 9 === 4 ? 0 : 200 * (1 + n % 7), n % 5, 90, 900, 'E'));
  const bigCtx = { pxParentOf: a => (/^B0BIG/.test(a) ? 'B0BIGPARNT' : null), HEALTH: { SP: { rows: big.map(x => ({ asin: x[0], sku: 'H-' + x[0] })), parentNames: {} }, CPC: { rows: [] } }, wTitle: a => ttl[a] || '', lmVersion: () => 1, lmGetAsin: a => store[a] || null, lmGet: () => null };
  console.log('== the map ==');
  {
    const S = await open({ rows: bigRows, ctx: bigCtx }), C = S.C, P = C.cparIndex().par.get('SP:B0BIGPARNT'), M = C.cparMap(P);
    eq('24 colours, 9 sizes: small to big, the round ones after the others', [M.how, M.rows.length, M.cols.map(z => z.t)], ['map', 24, ['14 × 108', '52 × 70', '60 × 60', '60 × 84', '60 × 104', '60 × 120', '60 × 144', '70 round', '90 round']]);
    const on = M.rows.flatMap(c => M.cols.flatMap(z => M.at(c, z)));
    ok('every child stands once: on the map, or under it by its name', on.length + M.left.length === P.kids.size && new Set(on.concat(M.left)).size === P.kids.size && M.left.map(K => K.asin).sort().join() === 'B0BIGNONE1,B0BIGNONE2,B0BIGNONE3', M.left.map(K => K.asin));
    ok('the rows and the ones left add up to the parent', cents(M.rows.reduce((t, c) => t + c.f.sp, 0) + M.left.reduce((t, K) => t + K.f.sp, 0)) === cents(P.f.sp));
    eq('a colour that only the titles have is there too', M.rows.find(c => c.k === 'dusty rose').kids.length, 8);
    eq('two listings of one colour and size share a square, the one that spends more first', M.at(M.rows.find(c => c.k === 'agate green'), M.cols.find(z => z.t === '60 × 60')).map(K => K.asin), ['B0BIGTWIN1', 'B0BIG00000']);
    ok('…with their number on it, and both to pick from at the side', /class="cpar-many"[^>]*>2</.test(stage(S)) && all(side(S), /data-cparkid="([^"]+)"/g).map(m => m[1]).join() === 'B0BIGTWIN1,B0BIG00000', side(S).slice(0, 900));
    eq('fifteen colours first, and a button for the rest', [all(stage(S), /role="rowheader"/g).length, /9 more colours/.test(stage(S))], [15, true]);
    press(C, 'more', 'colours');
    eq('…then all of them', all(stage(S), /role="rowheader"/g).length, 24);
    ok('a colour that is not sold in a size is an empty place, a child with no ad a dashed square that says so', /is-gap/.test(stage(S)) && /is-none[^>]*aria-label="[^"]*no ad shown/.test(stage(S)));
    press(C, 'tint', 'sp');
    ok('tinted by spend: the strongest is the one that spends most', /by-sp[^>]*style="--p:70%"/.test(stage(S)) && !/cpar-sq t-/.test(stage(S)));
    press(C, 'look', 'list');
    eq('the list: 25 children, the highest spend first, in the address', [kids(S).length, kids(S)[0], C.campsQuery().view], [25, 'B0BIGTWIN1', 'list']);
    press(C, 'more', 'rows');
    eq('…and 25 more', kids(S).length, 50);
    press(C, 'look', 'map');
    C.CAMPS.q = 'indigo blue'; C.renderCamps();
    ok('a search for a colour: its squares stay bright, the others are dimmed, and one of it is picked', all(stage(S), /cpar-sq[^"]*is-dim/g).length > 100 && /Indigo Blue/.test(C.cparNow(C.cparIndex()).K.v.c.t), C.cparNow(C.cparIndex()).K.asin);
  }
  {
    const S = await open({ hash: '#camp?tab=par&p=SP:B0BIGPARNT&k=B0BIG00200', rows: bigRows, ctx: bigCtx });
    ok('a link to a child far down: its row is there and it is picked', /cpar-sq[^"]*is-on[^"]*" data-cparkid="B0BIG00200"/.test(stage(S)), S.C.campsQuery());
  }
  {
    const one = Object.assign({}, bigCtx, { lmGetAsin: a => (store[a] ? { vals: Object.assign({}, store[a].vals, { size: '60 x 60' }) } : null), wTitle: () => '' });
    const S = await open({ rows: bigRows, ctx: one }), M = S.C.cparMap(S.C.cparIndex().par.get('SP:B0BIGPARNT'));
    ok('one size in many colours: a wall of squares with their names', M.how === 'wall' && /class="cpar-wall"/.test(stage(S)) && !/role="rowheader"/.test(stage(S)));
    const N = await open({ rows: bigRows, ctx: Object.assign({}, bigCtx, { lmGetAsin: () => null, wTitle: () => '' }) });
    ok('no colours and sizes anywhere: the list, Map shut, and why', /class="cpar-list"/.test(stage(N)) && /data-cparlook="map"[^>]* disabled/.test(stage(N)) && /no colour and size at Amazon/.test(stage(N)));
    const G = await open({ rows: bigRows, ctx: Object.assign({}, bigCtx, { lmGetAsin: () => ({ vals: { color: 'Page', size: '1 x 1' } }), lmGet: () => ({ va: { color: 'Own', size: '2 x 2' } }), PX_IMG: {} }) });
    eq('Amazon\'s page is asked before the seller\'s own details', G.C.cparOf([...G.C.cparIndex().par.get('SP:B0BIGPARNT').kids.values()][0]), { c: { k: 'page', t: 'Page' }, z: { k: '1 × 1', t: '1 × 1', n: [0, 1, 1] } });
  }
  {
    const S = await open({ hash: '#camp' }), C = S.C;
    ok('without tab= the page is the campaigns, as before', !C.campsQuery().tab && C.CAMPS.last && C.CAMPS.last.level === 'pf' && !stage(S));
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL ' + e.stack); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
