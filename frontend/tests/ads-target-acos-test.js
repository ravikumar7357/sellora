/* OUR OWN TEST (never touched by the sync): ONE ACoS STANDARD (23 Dec 2026, step 12 of the Advertising plan), over the real files in the
 * stand-in page of ads-today-test.js. Every campaign and product is judged here again, from its own spend and sales.
 *   1. the rule (ads/ads-numbers.js, atgOf): good from three quarters of a brand's target up to it; no target: 25 to 35%; two brands together
 *   2. the words: which target a page went by, where to change it, and what it says without one
 *  2b. (25 Dec 2026) a break-even nobody typed in: said in orange, with what is used in its place; the sum itself stays target + 20
 *   3. the Overview's suggestions and Today, with one brand's target far under the other's: each campaign by its own brand's; nothing is
 *      told to rise above the target; a list kept with other targets is not shown
 *   4. Campaigns and Product Performance: the same campaign or product, good or bad by its own brand
 *   5. a SKU at 0 with units in FC transfer is not out of stock, as on Inventory Guard; not known: said
 *   node tests/ads-target-acos-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { app, settle, strip, STOCK, start, J, ids } = require('./ads-today-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) + ' instead of ' + JSON.stringify(b));
const clone = x => JSON.parse(JSON.stringify(x));
// made-up targets: { SP, CPC }, null = none saved
const withTgt = (t, more) => { const s = Object.assign(clone(STOCK), more || {}); ['SP', 'CPC'].forEach(b => { delete s['adsSettings/' + b]; if (t[b]) s['adsSettings/' + b] = { fallbackTgt: t[b], fallbackBe: t[b] * 1.5 }; }); return s; };

(async () => {
  console.log('== 1. the rule ==');
  {
    const C = app();
    C.run(`STS.where = 'fs'; STS.SP = Object.assign({}, STS.SP, { fallbackTgt: 24, fallbackBe: 40 }); STS.CPC = Object.assign({}, STS.CPC, { fallbackTgt: 0, fallbackBe: 0 })`);
    same('a target of 24: good is 18 to 24; no target: 25 to 35', J(C, `[atgOf('SP'), atgOf('CPC')]`), [{ low: 18, high: 24, set: true }, { low: 25, high: 35, set: false }]);
    same('exactly the target and exactly three quarters are good; a tenth over or under is not; no ACoS, no verdict', J(C, `[24, 18, 24.1, 17.9, null, Infinity].map(v => atgIs(v, atgOf('SP')))`), ['in', 'in', 'high', 'low', '', '']);
    C.run('STS.CPC.fallbackTgt = 12');
    same('two brands together: the two targets weighted by their ad sales (24 on $300 and 12 on $100: 21)', J(C, `atgBand(['SP', 'CPC'], b => ({ SP: 300, CPC: 100 })[b])`), { low: 15.8, high: 21, set: true, mixed: true });
    // each brand exactly on its own target: together they are exactly on the shared one
    ok('…which is the ACoS both make together when each is exactly on its own', Math.abs((300 * 0.24 + 100 * 0.12) / 400 * 100 - J(C, `atgBand(['SP', 'CPC'], b => ({ SP: 300, CPC: 100 })[b])`).high) < 0.05);
    same('…no ad sales yet: halfway; the same target: that one', [J(C, `atgBand(['SP', 'CPC'], () => 0)`).high, C.run(`STS.CPC.fallbackTgt = 24; atgBand(['SP', 'CPC'], () => 1).high`)], [18, 24]);
    C.run(`STS.where = ''`);
    ok('until the saved targets are read, nothing is said and no page judges', C.run(`atgReady()`) === false && C.run(`atgLine(['SP'])`) === '');
    // the live targets are never in the code: the only figures are the share and the 25 to 35% without a target
    const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'ads', 'ads-numbers.js'), 'utf8');
    ok('the 25, the 35 and the three quarters are written once', (src.match(/const ATG = \{ GROW: 0\.75, LOW: 25, HIGH: 35/g) || []).length === 1 && !/const BAND\b/.test(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'ads', 'ads-charts.js'), 'utf8')));
  }

  console.log('\n== 2. the words ==');
  {
    const C = app(), line = (sp, cpc, bs) => strip(C.run(`STS.where = 'fs'; STS.SP = Object.assign({}, STS.SP, { fallbackTgt: ${sp}, fallbackBe: ${sp ? 60 : 0} }); STS.CPC = Object.assign({}, STS.CPC, { fallbackTgt: ${cpc}, fallbackBe: ${cpc ? 60 : 0} }); atgLine(${JSON.stringify(bs)})`));
    same('both targets, and the way to change them', line(24, 12, ['SP', 'CPC']), 'Target ACoS: Ridhi 24%, Cotton Print Club 12% Change');
    same('one brand without: both said', line(24, 0, ['SP', 'CPC']), 'Target ACoS: Ridhi 24%. Cotton Print Club has no target ACoS yet, so 25 to 35% counts as good Change');
    same('none', line(0, 0, ['SP', 'CPC']), 'Ridhi and Cotton Print Club have no target ACoS yet, so 25 to 35% counts as good Set it');
    ok('Change opens Lists & settings on a brand', /data-settgt="CPC"/.test(C.run(`atgLine(['CPC'])`)));
    ok('the saved targets could not be read: said, never "no target"', /^The saved targets could not be read just now, so 25 to 35% counts as good$/.test(strip(C.run(`STS.where = 'local'; STS.err = 'denied'; atgLine(['SP'])`))));
  }

  console.log('\n== 2b. a break-even nobody typed in ==');
  {
    const C = app(), set = (sp, cpc) => C.run(`STS.where = 'fs'; STS.SP = Object.assign({}, STS.SP, { fallbackTgt: ${sp[0]}, fallbackBe: ${sp[1]} }); STS.CPC = Object.assign({}, STS.CPC, { fallbackTgt: ${cpc[0]}, fallbackBe: ${cpc[1]} })`);
    const line = (sp, cpc, bs, o) => { set(sp, cpc); return strip(C.run(`atgLine(${JSON.stringify(bs || ['SP', 'CPC'])}${o ? ', ' + o : ''})`)); }, USED = 'is used until it is typed in Change';
    same('both boxes empty, one target', line([24, null], [24, null]), `Target ACoS: Ridhi 24%, Cotton Print Club 24%. Break-even not set: target + 20 points (44%) ${USED}`);
    same('both empty, two targets: what is used for each', line([24, null], [12, 0]), `Target ACoS: Ridhi 24%, Cotton Print Club 12%. Break-even not set: target + 20 points (Ridhi 44%, Cotton Print Club 32%) ${USED}`);
    same('one typed in: the other is named', line([24, 40], [12, null]), `Target ACoS: Ridhi 24%, Cotton Print Club 12%. Break-even not set for Cotton Print Club: target + 20 points (32%) ${USED}`);
    same('one brand on view', line([24, null], [12, 30], ['SP']), `Target ACoS: Ridhi 24%. Break-even not set: target + 20 points (44%) ${USED}`);
    same('…both typed in: nothing more is said', line([24, 40], [12, 30]), 'Target ACoS: Ridhi 24%, Cotton Print Club 12% Change');
    same('a brand with no target has no break-even to miss', line([24, null], [0, 0]), `Target ACoS: Ridhi 24%. Cotton Print Club has no target ACoS yet, so 25 to 35% counts as good. Break-even not set for Ridhi: target + 20 points (44%) ${USED}`);
    same('…and a break-even alone is one that was typed in', line([0, 45], [0, 45]), 'Target ACoS: Ridhi 25%, Cotton Print Club 25% Change');
    same('a page that goes by the target alone (Product Performance, Inventory Guard) does not say it', line([24, null], [24, null], null, '{ be: false }'), 'Target ACoS: Ridhi 24%, Cotton Print Club 24% Change');
    ok('the words are in orange (atg-nobe), and only they', (set([24, null], [24, null]), /<span class="atg-nobe">Break-even not set:<\/span> target/.test(C.run(`atgLine(['SP'])`)) && /<span class="atg-nobe">break-even not set<\/span> \(44% used\)/.test(C.run(`staFbTxt('SP')`))), C.run(`staFbTxt('SP')`));
    ok('the lists could not be read: nothing about a break-even', !/reak-even/.test(C.run(`STS.where = 'local'; STS.err = 'denied'; atgLine(['SP', 'CPC'])`)));
    // the sum is as it was: an empty box is the target + 20, a typed one itself (never under the target), a break-even alone gives the target
    const want = (t, e) => (!t && !e ? null : t && !e ? { tgt: t, be: t + 20 } : !t ? { tgt: Math.max(1, e - 20), be: e } : { tgt: t, be: Math.max(e, t) });
    const cases = [[24, null], [24, 0], [12.5, null], [24, 40], [24, 20], [0, 45], [0, 15], [0, 0]];
    same('the target and break-even every page judges by are the same as before', cases.map(c => { set(c, [0, 0]); return J(C, `staTgtOf('SP')`); }), cases.map(c => want(...c)));
  }

  console.log('\n== 3. the Overview\'s suggestions and Today ==');
  // every running campaign with 10 orders or more, from the 30-day report itself
  const camps = C => J(C, `(() => { const o = {}; ['SP', 'CPC'].forEach(b => ST.ag[b].rows.forEach(r => { const k = b + '|' + r.cid, x = o[k] = o[k] || { b, sp: 0, s: 0, o: 0 }; x.sp += r.sp; x.s += r.s; x.o += r.o; })); return o; })()`);
  const found = (C, id) => J(C, `((ADSH.read(['SP', 'CPC']).list.find(f => f.id === '${id}') || {}).full || []).map(r => [r.brand + '|' + r.cid, r.over || 0])`);
  for (const T of [{ SP: 24, CPC: 12 }, { SP: 12, CPC: 40 }, { SP: 90, CPC: 90 }, { SP: 0, CPC: 0 }]) {
    const C = await start({ store: withTgt(T) }), K = camps(C), top = b => T[b] || 35, low = b => (T[b] ? T[b] * 0.75 : 25), ac = x => x.sp / x.s * 100;
    const lower = found(C, 'lower'), raise = found(C, 'raise'), say = `targets ${T.SP || 'none'} and ${T.CPC || 'none'}: `;
    const want = Object.entries(K).filter(([, x]) => x.s > 0 && x.o >= 10 && ac(x) > top(x.b)).map(([k]) => k).sort();
    same(say + 'lower bids is every campaign above its own brand\'s target (35% without one)', lower.map(x => x[0]).sort(), want);
    ok(say + '…and what it spent above it', lower.every(([k, v]) => Math.abs(v - (K[k].sp - K[k].s * top(K[k].b) / 100)) < 0.01), lower);
    ok(say + 'room to grow is only a campaign under three quarters of its own brand\'s target', raise.every(([k]) => ac(K[k]) < low(K[k].b)) && raise.length >= 1, raise);
    // Today: whatever goes up is under the target it was judged by
    const up = J(C, `TDY.T.list.filter(a => ['raise', 'scale'].includes(a.id)).flatMap(a => a.rows.map(r => [a.id, r.b, r.d.sp / r.d.s * 100, r.n]))`);
    ok(say + 'Today says raise or scale for nothing above its brand\'s target', up.length > 0 && up.every(([, b, v]) => v <= top(b)), up);
    const page = strip(C.els.tdyMain.innerHTML);
    ok(say + 'Today says what it went by', T.SP ? page.includes(`Target ACoS: Ridhi ${T.SP}%, Cotton Print Club ${T.CPC}% Change`) : page.includes('have no target ACoS yet, so 25 to 35% counts as good Set it'), page.slice(0, 200));
    if (want.length && ids(C).includes('lower')) ok(say + 'the card names the range it went by', T.SP ? /ACoS above (\d+%|their target)/.test(page) && /Target: /.test(page) : /ACoS above 35%/.test(page) && /Good range 25 to 35%/.test(page), page.slice(0, 600));
    ok(say + 'the day\'s list is kept with the targets it was made with', C.docs['history/adstoday'].tg === C.run('atgKey()'), C.docs['history/adstoday']);
    if (T.SP === 24) {
      ok('a list kept with other targets is not shown while the figures load', C.run('tdySavedNow()') === true && C.run(`STS.SP.fallbackTgt = 16; tdySavedNow()`) === false);
      C.run('STS.SP.fallbackTgt = 24');
    }
  }
  {
    // your own brand name's searches may go up to 50% on Search Term Analysis: one above the target is not raised from Today
    const C = await start({ store: withTgt({ SP: 24, CPC: 12 }) });
    same('your own brand name\'s search above the target stays off Today; well under it, it may go up; another search, allowed by its product\'s unit cost, neither', J(C, `[{ brandTerm: 1, acos: 30 }, { brandTerm: 1, acos: 17 }, { scaleBrand: 1, acos: 30 }, { acos: 22 }].map(r => tdyOverTgt(Object.assign({ brand: 'SP' }, r)))`), [true, false, true, true]);
  }

  console.log('\n== 4. Campaigns and Product Performance ==');
  {
    const C = app({ files: ['ads/cards-calc.js', 'ads/ads-cards.js', 'ads/campaigns.js'], globals: { TREND: { d: {} } } });
    C.run(`STS.where = 'fs'; STS.SP = Object.assign({}, STS.SP, { fallbackTgt: 24, fallbackBe: 40 }); STS.CPC = Object.assign({}, STS.CPC, { fallbackTgt: 12, fallbackBe: 20 });`);
    const cls = (v, b) => (/is-(high|low|in)/.exec(C.run(`campsRange(${v}, atgOf('${b}'))`)) || [])[1];
    same('Campaigns: 20% is good for one brand and too high for the other; 8% is room to grow for both', [cls(20, 'SP'), cls(20, 'CPC'), cls(8, 'SP'), cls(8, 'CPC')], ['in', 'high', 'low', 'low']);
    same('Product Performance, SP ACoS over target: by the product\'s own brand, on $50 or more', J(C, `[[{ spend: 60, acos: 20 }, 'SP'], [{ spend: 60, acos: 20 }, 'CPC'], [{ spend: 60, acos: 25 }, 'SP'], [{ spend: 49, acos: 90 }, 'CPC']].map(x => pxAcosHigh(x[0], x[1]))`), [false, true, true, false]);
    same('…and the spend over it: $60 on $300 of ad sales is $24 above a 12% target, none above 24%', J(C, `[pxOverSp({ spend: 60, adSales: 300 }, 'CPC'), pxOverSp({ spend: 60, adSales: 300 }, 'SP')]`), [24, 0]);
  }

  console.log('\n== 5. out of stock, as Inventory Guard counts it ==');
  {
    const names = C => J(C, `(a => a ? a.rows.map(r => r.n) : [])(TDY.T.list.find(a => a.id === 'oosSpend'))`), t = { SP: 30, CPC: 30 };
    const A = await start({ store: withTgt(t) }), base = names(A);
    ok('two SKUs at 0 with nothing on the way: both counted', base.length === 2 && base.includes('NAP-01'), base);
    ok('…and nothing said about FC transfer', !/FC transfer not known/.test(strip(A.els.tdyMain.innerHTML)));
    const S = withTgt(t); S['stock/SP'].rsv = { 'RUN-01': [0, 0], 'NAP-01': [40, 0] };
    const B = await start({ store: S });
    same('40 units of one in FC transfer: only the other is out of stock', names(B), base.filter(x => x !== 'NAP-01'));
    const U = withTgt(t); delete U['stock/SP'].rsv;
    const D = await start({ store: U });
    ok('the transfer not known: both counted, and said on the card and on the Overview', names(D).length === 2 && /FC transfer not known/.test(strip(D.els.tdyMain.innerHTML))
      && /FC transfer is not known for Ridhi/.test(D.run(`ADSH.read(['SP', 'CPC']).list.find(f => f.id === 'oosSpend').why`)), names(D));
  }

  console.log('\n== 6. a target changed in Settings while the pages are kept ==');
  {
    const C = await start({ store: withTgt({ SP: 90, CPC: 90 }), files: ['core/ads-targets.js'] }), low = () => J(C, `(a => a ? a.rows.map(r => r.k).sort() : [])(TDY.T.list.find(a => a.id === 'lower'))`);
    const K = camps(C), over = T => Object.entries(K).filter(([, x]) => x.s > 0 && x.o >= 10 && x.sp / x.s * 100 > T[x.b]).map(([k]) => 'cp:' + k).sort();
    same('Today, targets 90 and 90: the campaigns above them', low(), over({ SP: 90, CPC: 90 }));
    C.run(`$('paneToday').classList.add('hide')`);
    await C.run(`adtSave('SP', 6, 40)`);            // Settings, Brands & ad targets
    C.run(`$('paneToday').classList.remove('hide'); ensureToday()`);
    await settle(60);
    same('…6 saved for Ridhi in Settings, Today opened again: judged by 6, Cotton Print Club still by 90', low(), over({ SP: 6, CPC: 90 }));
    ok('…more of them than before, and the line says 6%', low().length > over({ SP: 90, CPC: 90 }).length && strip(C.els.tdyMain.innerHTML).includes('Ridhi 6%, Cotton Print Club 90%'), low());
    C.run(`$('paneToday').classList.add('hide')`);
    await C.run(`adtSave('CPC', 5, 40)`);
    ok('…and the Overview\'s Actions at a Glance, which shows Today\'s list, is worked out again too', C.run(`tdyListOf('ALL').list.find(a => a.id === 'lower').rows.length`) === over({ SP: 6, CPC: 5 }).length && over({ SP: 6, CPC: 5 }).length > over({ SP: 6, CPC: 90 }).length, over({ SP: 6, CPC: 5 }));
    const up = J(C, `TDY.T.list.filter(a => ['raise', 'scale'].includes(a.id)).flatMap(a => a.rows.filter(r => r.b === 'SP').map(r => r.d.sp / r.d.s * 100))`);
    ok('…and nothing of Ridhi above 6% is told to rise', up.every(v => v <= 6), up);
  }
  {
    const C = app({ files: ['ads/cards-calc.js', 'ads/ads-cards.js', 'ads/campaigns-calc.js', 'ads/campaigns.js'], globals: { TREND: { d: {} } } });
    ok('Campaigns: its next steps are worked out again after a change of the lists, and only then', C.run(`(() => { let n = 0; staModel = () => ({ n: ++n }); CAMPS.model = null; STS.stamp = 1; const a = campsModel(), b = campsModel(); STS.stamp = 2; const c = campsModel(); return a === b && c !== b && n === 2; })()`));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
