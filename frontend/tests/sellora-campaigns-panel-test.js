/* OUR OWN TEST: Advertising › Campaigns, THE VALUES THAT CAN BE CHANGED AND THE EDIT PANEL (30 Dec 2026; src/app/ads/campaigns-panel.js, src/app/ads/camp-kinds.js), without a browser, over the
 * real files in the stub page and the made-up account of tests/sellora-campaigns-test.js. Nothing real is reached.
 *   node tests/sellora-campaigns-panel-test.js
 * Covers: a daily budget, an ad group's default bid and state, a target's bid and pause, each as ONE review item with the value now and the new one; what can't be typed; what is open is shown and
 * not asked twice; the four new kinds in the review list (name, now → after, a value changed there, their page, their clashes), in the bulk file (with the campaign's portfolio and end date, or not at
 * all; one row for each campaign, a placement's row with the new bidding), in its undo, in Amazon's record (seen, done by hand) and on PPC History; no call to Amazon exists for them; the panel's five
 * values as items; the budget choice in the bar of ticked campaigns; the Money columns. In a real browser: sellora-campaigns-chrome-test.js. */
'use strict';
globalThis.Date = require('./sellora-test-clock.js').shifted(Date, Date.parse('2026-12-17T14:00:00Z') - Date.now());
const fs = require('fs'), path = require('path');
const { page, PF, strip, tbl } = require('./sellora-campaigns-test.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'ads', f), 'utf8'), cut = (s, a, z) => s.slice(s.indexOf(a), s.indexOf(z, s.indexOf(a)));
// Inventory Guard's row of a campaign's state, read as it stands: the stub page does not hold that file.
const MORE = cut(read('inv-guard.js'), 'function igBulkRow(x) {', '// The reverse of a stock item') + '\n';
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const NAMES = ['CAMPS_ED', 'CAMPS_PN', 'CAMPS_SETS', 'CMK', 'cmkItem', 'campsField', 'campsValueOf', 'campsValueHtml', 'campsSmallSwitch', 'campsFlip2', 'campsSendItems', 'campsBulkItems', 'campsOpenOn', 'campsPanelSet', 'campsPanelItems',
  'campsPanelFoot', 'campsPanelAct', 'campsPanelNow', 'campsTick', 'campsBarDo', 'campsBarPlan', 'campsBarItems', 'campsPopHtml', 'campsTgItem', 'campsShows', 'staKindName', 'staRlChange', 'staRlEditPatch', 'staRlPage', 'staBulkRow', 'staUndoRow', 'staApiCall',
  'staRlSeen', 'staHandSeen', 'staHandCan', 'staRlClashMap', 'staFoldRows', 'staEnt', 'STA_ENTX', 'ppchKind', 'ppchChange', 'ppchNums', 'staRlFigs', 'staPfWait'];
const at = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
const PF_END = () => ({ v: 1, at: at(), err: {}, d: { SP: { at: at(), pf: PF.d.SP.pf, cp: PF.d.SP.cp, end: { c1: '', c2: '2027-03-31', c3: '' } }, CPC: { at: at(), pf: PF.d.CPC.pf, cp: {}, end: { k1: '' } } } });
async function open(hash) { const S = page({ names: NAMES, more: MORE, caches: { adPortfolios: PF_END() }, hash: hash || '#camp?pf=SP%3Ap1' }); await S.C.ensureCamps(); await settle(); return S; }
const go = (S, h) => { S.loc.hash = h; S.C.campsFromHash(true); S.C.renderCamps(); };
const btn = d => ({ dataset: d || {}, style: {}, innerHTML: 'x', textContent: 'x', disabled: false });
const live = S => S.C.ST_RL.items.filter(x => ['review', 'approved', 'exported'].includes(x.status));
const AG = '#camp?pf=SP%3Ap1&cp=SP%3Ac1', TG = AG + '&ag=SP%3Aa1';

(async () => {
  console.log('== a value in the table ==');
  {
    const S = await open(), C = S.C, r = C.CAMPS.ix.cp.get('SP:c1'), F = C.campsField('budget', r);
    ok('a daily budget is a button in the table, $25.00, and says where the change goes', /data-campsval="budget" data-k="SP:c1"[^>]*title="Change it: the change goes to the review list, nothing is sent to Amazon"><span>\$25\.00<\/span>/.test(tbl(S)));
    eq('what can be typed: from $1 to $10,000, and not what it is now', ['30', '0.5', '', '25', '20000'].map(v => JSON.stringify(C.campsValueOf(v, F))), ['{"v":30}', '{"why":"From $1.00 to $10,000.00."}', '{"why":"Type an amount."}', '{"why":"That is what it is now."}', '{"why":"From $1.00 to $10,000.00."}']);
    const box = C.campsPopHtml(r, F);
    ok('the box: the value now, a field, three steps (−10%, +10%, +20%), Send to review, and Apply to Amazon locked', /Now \$25\.00/.test(box) && /value="25\.00"/.test(box) && ['22.50', '27.50', '30.00'].every(v => box.includes(`data-v="${v}"`)) && /data-campspop="go" disabled>Send to review/.test(box) && /pk-apply is-locked[^>]*disabled/.test(box), box);
    await C.campsSendItems([F.make(30)], btn());
    await settle();
    const x = live(S)[0] || {};
    eq('sent: ONE review item, the budget from $25 to $30, from this page', [live(S).length, x.kind, x.brand, x.cid, x.cn, x.budget, x.what, x.status, x.reason], [1, 'budget', 'SP', 'c1', 'SP - Runner - Broad', { from: 25, to: 30 }, 'Daily budget $25.00 → $30.00', 'review', 'camp']);
    ok('…with the figures on screen as its reason, and as the list\'s own line', /^Set on Campaigns: \$127 spend, \$500 sales, ACoS 25\.5% · /.test(x.why) && /^290 clicks · \$127\.40 · 20 orders · 30 days, final figures/.test(C.staRlFigs(x)), [x.why, C.staRlFigs(x)]);
    const h = C.campsValueHtml('budget', r);
    ok('the table: still $25.00 as Amazon has it, shut, "→ $30.00 waiting · Open the list"', / disabled/.test(h) && strip(h) === '$25.00 → $30.00 waiting · Open the list' && /data-openrl="camp"/.test(h), strip(h));
    eq('the chip "Changes waiting" has it', C.campsShows(r, 'waiting'), true);
    await C.campsSendItems([F.make(35)], btn());
    eq('asked again: nothing twice', live(S).length, 1);
    ok('the Money columns show the budget and the bids that can be changed', ['Daily budget', 'Default bid', 'Bid'].every(k => C.CAMPS_SETS.money[1].includes(k)));
  }

  console.log('== an ad group, a target ==');
  {
    const S = await open(AG), C = S.C, g = C.CAMPS.ix.ag.get('SP:a1');
    ok('an ad group: its switch is on, its default bid a button', /data-campssw2="SP:a1"(?! disabled)/.test(tbl(S)) && /aria-checked="true"/.test(tbl(S)) && /data-campsval="agbid" data-k="SP:a1"/.test(tbl(S)));
    await C.campsSendItems([C.campsField('agbid', g).make(0.85)], btn());
    await C.campsFlip2('SP:a1', btn({ campssw2: 'SP:a1' }));
    await settle();
    const by = k => live(S).find(x => x.kind === k) || {};
    eq('its default bid, and its pause', [by('agbid').agbid, by('agbid').cid, by('agbid').ag, by('agbid').agn, by('agstate').agstate, by('agstate').what], [{ from: 0.75, to: 0.85 }, 'c1', 'a1', 'Runner broad', { from: 'ENABLED', to: 'PAUSED' }, 'Pause ad group']);
    eq('…named, and now → after', ['agbid', 'agstate'].map(k => { const c = C.staRlChange(by(k)); return [C.staKindName(by(k)), c.now, c.to]; }), [['Raise default bid', '$0.75', '$0.85'], ['Pause ad group', 'Enabled', 'Paused']]);
    const cl = C.staRlClashMap(['review']).get(by('agbid')) || [];
    ok('…a raised bid and a pause of the same ad group clash, in words', cl.length === 1 && cl[0].why === 'one pauses the ad group, the other raises a bid or adds in it', cl.map(c => c.why));
    eq('…their rows in the bulk file', [C.staBulkRow(by('agbid')).row, C.staBulkRow(by('agstate')).row], [
      { 'Product': 'Sponsored Products', 'Entity': 'Ad Group', 'Operation': 'Update', 'Campaign ID': 'c1', 'Ad Group ID': 'a1', 'Ad Group Default Bid': 0.85 },
      { 'Product': 'Sponsored Products', 'Entity': 'Ad Group', 'Operation': 'Update', 'Campaign ID': 'c1', 'Ad Group ID': 'a1', 'State': 'paused' }]);
    eq('…and the rows that put them back', [C.staUndoRow(by('agbid')).row['Ad Group Default Bid'], C.staUndoRow(by('agstate')).row['State']], [0.75, 'enabled']);

    go(S, TG);
    const t = [...C.CAMPS.ix.tg.values()].find(x => x.name === 'table runner');
    await C.campsSendItems([C.campsField('bid', t).make(0.7)], btn());
    await settle();
    const b = by('bid');
    eq('a target\'s bid: the kind Search Term Analysis makes, so that page knows it too', [b.bid.from, b.bid.to, b.bid.dir, b.kid, b.kw, b.mt, b.pathKey, C.staKindName(b), C.staRlPage(b)], [0.9, 0.7, 'down', 'kw1', 'table runner', 'BROAD', 'p:SP|a1|table runner|broad', 'Lower bid', 'camp']);
    eq('…its row in the bulk file', C.staBulkRow(b).row, { 'Product': 'Sponsored Products', 'Campaign ID': 'c1', 'Entity': 'Keyword', 'Operation': 'Update', 'Ad Group ID': 'a1', 'Keyword ID': 'kw1', 'Bid': 0.7 });
    ok('…with that open, its switch and its bid are shut', / disabled/.test(C.campsSmallSwitch(t)) && / disabled/.test(C.campsValueHtml('bid', t)));
    go(S, '#camp?pf=SP%3Ap1&cp=SP%3Ac3&ag=SP%3Aa3');
    const p = [...C.CAMPS.ix.tg.values()].find(x => x.name === 'runner');
    ok('a paused target: shown Paused, its switch shut (turning one on is done in Amazon)', / disabled/.test(C.campsSmallSwitch(p)) && /Turn a target on again in Campaign Manager/.test(C.campsSmallSwitch(p)));
    go(S, '#camp?pf=SP%3Ap2&cp=SP%3Ac2&ag=SP%3Aa2');
    const c = [...C.CAMPS.ix.tg.values()].find(x => x.name === 'close-match');
    await C.campsFlip2(c.key, btn({ campssw2: c.key }));
    await settle();
    eq('a target that runs, paused by its switch: the usual pause, with its ID at Amazon', [by('pause').kid, by('pause').kw, by('pause').ag, C.staBulkRow(by('pause')).row['State'], C.staBulkRow(by('pause')).row['Entity']], ['t1', 'close-match', 'a2', 'paused', 'Product Targeting']);
    const none = [...C.CAMPS.ix.tg.values()].find(x => x.name === 'loose-match');
    eq('a target that is not in Amazon\'s record: no switch and no bid to change', [C.campsSmallSwitch(none), C.campsValueHtml('bid', none)], ['', '']);
  }

  console.log('== the four kinds in the review list, the file, the undo, Amazon\'s record and the history ==');
  {
    const S = await open(), C = S.C, w = { b: 'SP', cid: 'c2', cn: 'SP - Napkins - Auto' };
    await C.staPfWait();
    const B = C.cmkItem('budget', w, 15, 12, { why: 'x' }), T = C.cmkItem('strat', w, 'AUTO_FOR_SALES', 'LEGACY_FOR_SALES', { why: 'x' });
    const base = { 'Product': 'Sponsored Products', 'Entity': 'Campaign', 'Operation': 'Update', 'Campaign ID': 'c2' }, keep = { 'Portfolio ID': 'p2', 'End Date': '20270331' };
    eq('a budget\'s row: the budget, the campaign\'s portfolio and end date, and nothing of its state', C.staBulkRow(B).row, Object.assign({}, base, { 'Daily Budget': 12 }, keep));
    eq('a bidding\'s row: in the words of Amazon\'s sheet', C.staBulkRow(T).row, Object.assign({}, base, { 'Bidding Strategy': 'Dynamic bids - down only' }, keep));
    eq('…and the rows that put them back', [C.staUndoRow(B).row['Daily Budget'], C.staUndoRow(T).row['Bidding Strategy']], [15, 'Dynamic bids - up and down']);
    eq('named: Lower budget, Change bidding', [B, T].map(x => [C.staKindName(x), C.staRlChange(x).now, C.staRlChange(x).to]), [['Lower budget', '$15.00', '$12.00'], ['Change bidding', 'Up and down', 'Down only']]);
    eq('a budget can be changed while it waits', [C.staRlChange(B).edit.val, C.staRlEditPatch(B, 14)], [12, { budget: { from: 15, to: 14 }, what: 'Daily budget $15.00 → $14.00' }]);
    const plc = { kind: 'plc', brand: 'SP', cid: 'c2', at: Date.now() - 1000, plc: { pk: 'tos', name: 'Top of Search', amz: 'PLACEMENT_TOP', bulk: 'Placement Top', ix: 4, from: 0, to: 20, strategy: 'AUTO_FOR_SALES' } };
    const pause = { kind: 'stock', brand: 'SP', cid: 'c2', stock: { act: 'pause-cp' } }, rows = [B, plc, T, pause].map(x => ({ x, row: C.staBulkRow(x).row })), F = C.staFoldRows(rows);
    eq('one file with a campaign\'s budget, bidding, pause and a placement: ONE row for the campaign, and the placement with the new bidding', F.map(y => y.row), [
      Object.assign({}, base, { 'Daily Budget': 12 }, keep, { 'Bidding Strategy': 'Dynamic bids - down only', 'State': 'paused' }),
      { 'Product': 'Sponsored Products', 'Campaign ID': 'c2', 'Entity': 'Bidding Adjustment', 'Operation': 'Update', 'Placement': 'Placement Top', 'Percentage': 20, 'Bidding Strategy': 'Dynamic bids - down only' }]);
    eq('…rows of other things are left as they are', C.staFoldRows([rows[1], { x: B, row: { 'Entity': 'Keyword', 'Operation': 'Update', 'Campaign ID': 'c2' } }]).length, 2);
    C.ST_RL.items.push(Object.assign({}, T, { status: 'exported' }));
    eq('a placement sent before a change of the bidding that is out already does not put the old bidding back', C.staBulkRow(plc).row['Bidding Strategy'], 'Dynamic bids - down only');
    C.ST_RL.items.length = 0;
    eq('two budgets of one campaign clash', (() => { C.ST_RL.items.push(B, C.cmkItem('budget', w, 15, 20, {})); const m = C.staRlClashMap(['review']).get(B) || []; C.ST_RL.items.length = 0; return m.map(c => c.why); })(), ['both change the same daily budget']);
    const E = C.staEnt('SP'), rec = E.cp.c2;
    eq('Amazon\'s record does not show them yet', [C.CMK.budget.seen(B, E), C.CMK.strat.seen(T, E)], [false, false]);
    const now = rec.slice(); rec[2] = 12; rec[3] = 'LEGACY_FOR_SALES';
    eq('…and once it does, a downloaded one is done', [C.CMK.budget.seen(B, E), C.CMK.strat.seen(T, E)], [true, true]);
    rec[2] = 13;
    ok('done by hand with another amount, seen in a newer record: that amount is kept, and what Sellora asked', (() => { const p = C.staHandSeen(Object.assign({}, B, { exportedAt: 1 }), E); return p && p.budget.to === 13 && p.asked.budget.to === 12 && /\$15\.00 → \$13\.00/.test(p.what); })());
    Object.assign(rec, now);
    ok('each can be ticked as done by hand', [B, T].every(C.staHandCan));
    eq('NO CALL TO AMAZON exists for them: Apply would leave them alone', ['budget', 'strat', 'agbid', 'agstate'].map(k => C.staApiCall(C.cmkItem(k, Object.assign({ ag: 'a2' }, w), 1, 2, {}))), [null, null, null, null]);
    eq('on PPC History: under Budget, Campaign set-up, Bid and Pause, with from and to', [C.ppchKind(B), C.ppchKind(T), C.ppchKind(C.cmkItem('agbid', w, 1, 2, {})), C.ppchKind(C.cmkItem('agstate', w, 'ENABLED', 'PAUSED', {})), C.ppchChange(B).from, C.ppchChange(B).to, C.ppchNums(B)], ['budget', 'camp', 'bid', 'pause', '$15.00', '$12.00', { bf: 15, bt: 12 }]);
    eq('a kind with nothing in it is not taken for one of them', C.staKindName({ kind: 'budget' }), 'Change (budget)');
  }

  console.log('== the edit panel ==');
  {
    const S = await open(), C = S.C, r = C.CAMPS.ix.cp.get('SP:c1');
    C.CAMPS_PN.key = 'SP:c1';
    const act = C.campsPanelAct(r, C.campsPanelNow(r));
    ok('on or paused, the daily budget, the bidding, three placements, and Apply to Amazon locked', ['st', 'strat'].every(k => act.includes(`data-campspnset="${k}"`)) && ['budget', 'tos', 'ros', 'pp'].every(k => act.includes(`data-campspnin="${k}"`)) && /pk-apply is-locked[^>]*disabled/.test(act) && /Nothing changed yet/.test(act));
    C.campsPanelSet('budget', '40'); C.campsPanelSet('strat', 'AUTO_FOR_SALES'); C.campsPanelSet('tos', '35'); C.campsPanelSet('st', 'paused'); C.campsPanelSet('ros', '10');
    eq('what differs goes, each as its own change (the placement as Placement makes it, with its key there)', C.campsPanelItems().map(x => [x.kind, x.key].concat(x.kind === 'stock' ? [] : x.what)), [['stock', 'stk:pause-cp:c1'], ['budget', 'budget|SP|c1', 'Daily budget $25.00 → $40.00'],
      ['strat', 'strat|SP|c1', 'Bidding Down only → Up and down'], ['plc', 'plc|SP|c1|tos', 'Top of Search +20% → +35%']]);
    ok('the foot says all of it', /^4 changes: State Enabled → Paused · Daily budget \$25\.00 → \$40\.00 · Bidding Down only → Up and down · Top of Search \+20% → \+35% Send 4 to review Add to bulk file/.test(strip(C.campsPanelFoot())), strip(C.campsPanelFoot()));
    C.campsPanelSet('st', 'enabled'); C.campsPanelSet('tos', '20');
    eq('put back to what it is now: not a change any more', C.campsPanelItems().map(x => x.kind), ['budget', 'strat']);
    C.campsPanelSet('pp', '950');
    ok('a value that can\'t be: said, and nothing can be sent', /Product pages: from 0% to 900%\./.test(strip(C.campsPanelFoot())) && /data-campspn="review" disabled/.test(C.campsPanelFoot()));
    C.campsPanelSet('pp', '5');
    await C.campsSendItems(C.campsPanelItems(), btn());
    await settle();
    eq('sent: both in the review list, on the Campaigns view', live(S).map(x => [x.kind, C.staRlPage(x)]).sort(), [['budget', 'camp'], ['strat', 'camp']]);
    ok('…and the panel shows them waiting, shut', (() => { const a = C.campsPanelAct(r, C.campsPanelNow(r)); return /data-campspnin="budget"[^>]* disabled/.test(a) && /→ Up and down waiting/.test(strip(a)); })());
  }

  console.log('== the budgets of the ticked campaigns ==');
  {
    const S = await open(), C = S.C, bar = () => strip(S.$('campsSelBar').innerHTML);
    C.campsTick(['SP:c1', 'SP:c3'], true);
    await C.campsBarDo('budget');
    ok('Budget 2, by +10% to begin with, Send 2 to review, Apply locked', /Pause 1 Turn on 1 Budget 2/.test(bar()) && /Send 2 to review/.test(bar()) && C.campsBarItems(C.campsBarPlan()).map(x => x.budget.to).join() === '27.5,11' && /Apply to Amazon/.test(bar()), bar());
    C.CAMPS_ED.pct = -20;
    await C.campsBarDo('review', btn());
    await settle();
    eq('by −20%: each from its own budget, and the ticks come off', [live(S).map(x => [x.cid, x.budget.from, x.budget.to]).sort(), C.CAMPS_ED.sel.size], [[['c1', 25, 20], ['c3', 10, 8]], 0]);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
