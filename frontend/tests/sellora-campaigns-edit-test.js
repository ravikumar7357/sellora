/* OUR OWN TEST: Advertising › Campaigns, WHAT CAN BE CHANGED THERE (30 Dec 2026; src/app/ads/campaigns-edit.js), without a browser, over the real
 * files in the stub page and the made-up account of tests/sellora-campaigns-test.js. Nothing real is reached.
 *   node tests/sellora-campaigns-edit-test.js
 * Covers: a campaign's switch (On / Paused, from Amazon's record; a press asks for the other state through the review list, with the figures
 * on screen as its reason); what is open in the review list shows under the switch and is not asked twice, whichever page asked for it; Undo;
 * the ticks and their bar (Pause or Turn on, Send to review, Add to bulk file, Clear, and Apply to Amazon locked); the bulk file's row keeps the
 * campaign's portfolio and end date, or no file is made; the chips (which campaigns show, the address, the totals row); the review list's own
 * view "Campaigns"; a campaign that is not in Amazon's record; every other level untouched. In a real browser: sellora-campaigns-chrome-test.js. */
'use strict';
globalThis.Date = require('./sellora-test-clock.js').shifted(Date, Date.parse('2026-12-17T14:00:00Z') - Date.now());
const fs = require('fs'), path = require('path');
const { page, PF, strip, tbl, rowNames, footTxt } = require('./sellora-campaigns-test.js');
// A campaign's state is a review item of the kind Inventory Guard made first, and its bulk row is written there (ads/inv-guard.js igBulkRow, which hands a
// whole campaign to search-terms.js staCampRow). The stub page does not hold Inventory Guard, so that one function is read out of its file, as it stands.
const IG = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'ads', 'inv-guard.js'), 'utf8');
const IG_ROW = IG.slice(IG.indexOf('function igBulkRow(x) {'), IG.indexOf('// The reverse of a stock item'));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const NAMES = ['CAMPS_ED', 'CAMPS_SHOWS', 'campsFlip', 'campsTick', 'campsBarDo', 'campsSelBar', 'campsStateItem', 'campsShows', 'campsChipsHtml', 'campsWaitOf', 'campsStateOf',
  'staRlPage', 'staRlCounts', 'staKindName', 'staRlChange', 'staRlFigs', 'staRlBulk', 'STA_RL_PAGES', 'STA_RL_BTN', 'pkStateItem', 'pkReviewItems', 'staPagesDraw'];
// Amazon's list of portfolios with every campaign's end date, as the backend's ent job writes it now (a bulk file's campaign row needs both).
const at = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
const PF_END = () => ({ v: 1, at: at(), err: {}, d: { SP: { at: at(), pf: PF.d.SP.pf, cp: PF.d.SP.cp, end: { c1: '', c2: '2027-03-31', c3: '' } }, CPC: { at: at(), pf: PF.d.CPC.pf, cp: {}, end: { k1: '' } } } });
// The stub page at the campaign level of both brands (no portfolios read: the page then starts at its campaigns), or with them (o.pf).
async function open(o = {}) {
  const S = page(Object.assign({ names: NAMES, more: IG_ROW, caches: o.pf ? { adPortfolios: o.pf } : { adPortfolios: undefined } }, o.hash ? { hash: o.hash } : {}));
  await S.C.ensureCamps();
  await settle();
  return S;
}
const btn = () => ({ dataset: {}, style: {}, innerHTML: 'x', textContent: 'x', disabled: false });
const sw = key => Object.assign(btn(), { dataset: { campssw: key } });
const cell = (S, name) => { const m = [...tbl(S).matchAll(/<tr class="camps-row[^"]*"[^>]*>(.*?)<\/tr>/g)].find(x => x[1].includes('>' + name + '</a>')); return m ? m[1] : ''; };
const open1 = S => S.C.ST_RL.items.filter(x => ['review', 'approved', 'exported'].includes(x.status));
const bar = S => S.$('campsSelBar');
const toast = S => S.$('pkToast').innerHTML;

(async () => {
  console.log('== the switch: Amazon\'s record, and a press ==');
  {
    const S = await open(), C = S.C;
    eq('both brands, no portfolios read: the four campaigns', rowNames(S), ['SP - Napkins - Auto Ridhi', 'SP - Runner - Broad Ridhi', 'SP - Runner - Phrase Ridhi', 'CPC - Pillow - Exact Cotton Print Club']);
    ok('a campaign that is on: its switch is on, and says On', /class="camps-sw is-on" role="switch" aria-checked="true" data-campssw="SP:c1"/.test(cell(S, 'SP - Runner - Broad')) && />On<\/span>/.test(cell(S, 'SP - Runner - Broad')), cell(S, 'SP - Runner - Broad'));
    ok('a paused one: off, and says Paused', /class="camps-sw" role="switch" aria-checked="false" data-campssw="SP:c3"/.test(cell(S, 'SP - Runner - Phrase')) && />Paused<\/span>/.test(cell(S, 'SP - Runner - Phrase')));
    ok('the switch says what a press does, and that nothing is sent to Amazon', /title="Pause this campaign: the change goes to the review list, nothing is sent to Amazon"/.test(cell(S, 'SP - Runner - Broad')) && /title="Turn on this campaign: /.test(cell(S, 'SP - Runner - Phrase')));
    eq('nothing waits yet', [open1(S).length, bar(S).classList.contains('hide')], [0, true]);

    await C.campsFlip('SP:c1', sw('SP:c1'));
    await settle();
    const it = open1(S)[0] || {};
    eq('a press on a campaign that is on: ONE change in the review list, to pause it', [open1(S).length, it.kind, (it.stock || {}).act, it.brand, it.cid, it.cn, it.status, it.reason],
      [1, 'stock', 'pause-cp', 'SP', 'c1', 'SP - Runner - Broad', 'review', 'camp']);
    ok('…with the figures on screen as its reason', /^Paused on Campaigns: \$127 spend, \$500 sales, ACoS 25\.5% · /.test(it.why) && JSON.stringify(it.ev) === JSON.stringify({ c: 290, sp: 127.4, o: 20, s: 500.25, win: 'settled' }), [it.why, it.ev]);
    eq('…named and shown as every campaign pause is: "Pause campaign", Enabled → Paused', [C.staKindName(it), C.staRlChange(it).now, C.staRlChange(it).to], ['Pause campaign', 'Enabled', 'Paused']);
    ok('…its figures in the list: clicks, spend, orders, "30 days, final figures"', /^290 clicks · \$127\.40 · 20 orders · 30 days, final figures/.test(C.staRlFigs(it)), C.staRlFigs(it));
    eq('…in the review list\'s own view "Campaigns", counted for this page\'s button', [C.staRlPage(it), C.staRlCounts().camp, C.STA_RL_PAGES.find(p => p[0] === 'camp'), C.STA_RL_BTN.camp], ['camp', 1, ['camp', 'Campaigns', 'Campaigns'], ['campsRlBtn', 'campsRlN']]);
    ok('the page says so at the foot, with Undo and "Open the list" on the Campaigns view', /1 change sent to the review list\./.test(strip(toast(S))) && /data-undoadd="n\d+"/.test(toast(S)) && /data-openrl="camp"/.test(toast(S)), toast(S));
    ok('the campaign still shows Amazon\'s state (On), and under it what waits: "Pause waiting · Open the list"; its switch is off until then',
      /aria-checked="true" data-campssw="SP:c1" disabled/.test(cell(S, 'SP - Runner - Broad')) && /Pause waiting · Open the list/.test(strip(cell(S, 'SP - Runner - Broad'))) && /data-openrl="camp"/.test(cell(S, 'SP - Runner - Broad')), cell(S, 'SP - Runner - Broad'));
    await C.campsFlip('SP:c1', sw('SP:c1'));
    await settle();
    ok('a second press for the same campaign asks nothing twice, and says why', open1(S).length === 1 && /Nothing sent: that change is in the review list already\./.test(strip(toast(S))), toast(S));

    await C.campsFlip('SP:c3', sw('SP:c3'));
    await settle();
    const on = open1(S).find(x => x.cid === 'c3') || {};
    eq('a press on a paused campaign: a change to turn it on ("Enable campaign", Paused → Enabled)', [open1(S).length, (on.stock || {}).act, C.staKindName(on), C.staRlChange(on).to, /^Turned on on Campaigns: /.test(on.why)], [2, 'enable-cp', 'Enable campaign', 'Enabled', true]);
    ok('…and under its switch: "Turn on waiting"', /Turn on waiting · Open the list/.test(strip(cell(S, 'SP - Runner - Phrase'))));

    const k = (/data-undoadd="(n\d+)"/.exec(toast(S)) || [])[1];
    await C.staUndoAdd(k, btn());
    await settle();
    eq('Undo takes back that one change only', [open1(S).map(x => x.cid), (C.ST_RL.items.find(x => x.cid === 'c3') || {}).status], [['c1'], 'removed']);
    ok('…and the page shows it at once: the paused campaign\'s switch can be pressed again, nothing waits under it', /data-campssw="SP:c3" aria-label/.test(cell(S, 'SP - Runner - Phrase')) && !/waiting/.test(strip(cell(S, 'SP - Runner - Phrase'))), cell(S, 'SP - Runner - Phrase'));
    await C.campsFlip('SP:c3', sw('SP:c3'));
    await settle();
    eq('asked again after the Undo: a new change, the one taken back stays in the history', [open1(S).length, C.ST_RL.items.filter(x => x.cid === 'c3').map(x => x.status).sort()], [2, ['removed', 'review']]);
  }

  console.log('== what another page asked for shows here too ==');
  {
    const S = await open(), C = S.C;
    await C.pkReviewItems([C.pkStateItem('CPC', { cid: 'k1', cn: 'CPC - Pillow - Exact' }, 'pause-cp', { reason: 'overview', why: 'No order in 30 days' })]);
    C.renderCamps();
    ok('a pause sent from the Overview: "Pause waiting" under that campaign\'s switch here, which is off', /Pause waiting/.test(strip(cell(S, 'CPC - Pillow - Exact'))) && /data-campssw="CPC:k1" disabled/.test(cell(S, 'CPC - Pillow - Exact')), cell(S, 'CPC - Pillow - Exact'));
    await C.campsFlip('CPC:k1', sw('CPC:k1'));
    await settle();
    eq('…and it is not asked a second time from here', open1(S).length, 1);
    eq('…it stays in the view it came from (Inventory Guard\'s, as before), not in Campaigns\'', [C.staRlPage(open1(S)[0]), C.staRlCounts().camp || 0], ['invguard', 0]);
    const done = Object.assign(C.pkStateItem('SP', { cid: 'c2', cn: 'SP - Napkins - Auto' }, 'pause-cp', { reason: 'camp' }), { status: 'exported', hand: 1 });
    C.ST_RL.items.unshift(done);
    C.renderCamps();
    ok('one ticked "Done by hand" and not yet in Amazon\'s record: "Pause done by hand"', /Pause done by hand · Open the list/.test(strip(cell(S, 'SP - Napkins - Auto'))), strip(cell(S, 'SP - Napkins - Auto')));
  }

  console.log('== the ticks and their bar ==');
  {
    const S = await open(), C = S.C;
    ok('a tick on every campaign, and one over the column for the page of rows', (tbl(S).match(/data-campstick="/g) || []).length === 4 && /data-campstickall="SP:c2 SP:c1 SP:c3 CPC:k1"/.test(tbl(S)), tbl(S).slice(0, 600));
    C.campsTick(['SP:c1', 'SP:c2'], true);
    ok('two ticked: the rows are marked, their ticks checked, and the bar stands', (tbl(S).match(/<tr class="camps-row camps-go is-sel"/g) || []).length === 2 && (tbl(S).match(/data-campstick="[^"]*" checked/g) || []).length === 2 && !bar(S).classList.contains('hide'));
    ok('the bar: how many and their spend; Pause 2 picked, Turn on 0 off; Send 2 to review; Add to bulk file; Clear', /^2 selected · \$287 spend Pause 2 Turn on 0 /.test(strip(bar(S).innerHTML)) && /Send 2 to review Add to bulk file Clear$/.test(strip(bar(S).innerHTML))
      && /data-campsbar="pause" aria-pressed="true"/.test(bar(S).innerHTML) && /data-campsbar="on" aria-pressed="false" disabled/.test(bar(S).innerHTML), strip(bar(S).innerHTML));
    ok('Apply to Amazon stands in the bar, LOCKED, with why in plain words', /<button type="button" class="pk-apply is-locked" disabled>🔒 Apply to Amazon<\/button>/.test(bar(S).innerHTML) && /Apply is locked: Sellora can't change ads at Amazon yet\. Use Send to review for now\./.test(strip(bar(S).innerHTML)), bar(S).innerHTML);
    C.campsTick(['SP:c3', 'CPC:k1'], true);
    ok('all four ticked, a paused one among them: Pause 3 (picked), Turn on 1; the tick over the column is checked', /4 selected · \$427 spend Pause 3 Turn on 1 /.test(strip(bar(S).innerHTML)) && /Send 3 to review/.test(strip(bar(S).innerHTML)) && /data-campstickall="[^"]*" checked/.test(tbl(S)), strip(bar(S).innerHTML));

    await C.campsBarDo('review', btn());
    await settle();
    eq('Send 3 to review: three pauses, one a campaign, each in its own brand', open1(S).map(x => [x.brand, x.cid, x.stock.act]).sort(), [['CPC', 'k1', 'pause-cp'], ['SP', 'c1', 'pause-cp'], ['SP', 'c2', 'pause-cp']]);
    ok('…said at the foot with Undo; the ticks of the ones sent come off, the paused one stays ticked', /3 changes sent to the review list\./.test(strip(toast(S))) && /data-undoadd=/.test(toast(S)) && JSON.stringify([...C.CAMPS_ED.sel]) === '["SP:c3"]', [toast(S), [...C.CAMPS_ED.sel]]);
    ok('…the bar now offers what is left: Turn on 1, Send 1 to review', /1 selected · \$90 spend Pause 0 Turn on 1 /.test(strip(bar(S).innerHTML)) && /data-campsbar="on" aria-pressed="true"/.test(bar(S).innerHTML) && /Send 1 to review/.test(strip(bar(S).innerHTML)), strip(bar(S).innerHTML));
    C.campsTick(['SP:c1'], true);
    ok('a campaign whose change is open, ticked again: counted, and said ("1 already in the review list"), never sent twice', /2 selected · \$217 spend · 1 already in the review list Pause 1 Turn on 1 /.test(strip(bar(S).innerHTML)) && /data-campsbar="pause" aria-pressed="true"/.test(bar(S).innerHTML) && /data-campsbar="review" disabled>Send 0 to review/.test(bar(S).innerHTML), strip(bar(S).innerHTML));
    await C.campsBarDo('on', btn());
    ok('Turn on picked: Send 1 to review', /data-campsbar="on" aria-pressed="true"/.test(bar(S).innerHTML) && /Send 1 to review/.test(strip(bar(S).innerHTML)));
    await C.campsBarDo('review', btn());
    await settle();
    eq('…sent: the paused campaign is asked to be turned on', open1(S).filter(x => x.cid === 'c3').map(x => x.stock.act), ['enable-cp']);
    await C.campsBarDo('clear', btn());
    eq('Clear: no tick, no bar', [[...C.CAMPS_ED.sel], bar(S).classList.contains('hide'), bar(S).innerHTML], [[], true, '']);
    C.campsTick(['SP:c1'], true);
    S.loc.hash = '#camp?cp=SP%3Ac1';
    C.campsFromHash(true);
    C.renderCamps();
    ok('one level down (the campaign\'s ad groups): no bar, no tick, no campaign\'s switch; the tick is kept for when the campaigns show again', bar(S).classList.contains('hide') && !/data-campstick|data-campssw=/.test(tbl(S)) && C.CAMPS_ED.sel.has('SP:c1'));
  }

  console.log('== the bulk file: with the campaign\'s portfolio and end date, or not at all ==');
  {
    const S = await open(), C = S.C;
    C.campsTick(['SP:c2'], true);
    await C.campsBarDo('bulk', btn());
    await settle();
    ok('portfolios and end dates not read: no file, said with the reason and what to do instead; nothing is kept as downloaded and the tick stays',
      /^Not in a bulk file: .*Its portfolio and end date are not read yet: pause it in Campaign Manager/.test(strip(toast(S))) && open1(S).length === 0 && C.CAMPS_ED.sel.has('SP:c2'), strip(toast(S)));
  }
  {
    const S = await open({ pf: PF_END(), hash: '#camp?pf=SP%3Ap2' }), C = S.C;
    eq('with portfolios read: the Napkins portfolio\'s one campaign', rowNames(S), ['SP - Napkins - Auto Ridhi']);
    C.campsTick(['SP:c2'], true);
    await C.campsBarDo('bulk', btn());
    await settle();
    const row = C.staRlBulk(C.campsStateItem(C.CAMPS.ix.cp.get('SP:c2'), 'pause-cp')).row || {};
    eq('the row a pause writes: Campaign · Update · paused, WITH its portfolio and its end date', row, { 'Product': 'Sponsored Products', 'Entity': 'Campaign', 'Operation': 'Update', 'Campaign ID': 'c2', 'State': 'paused', 'Portfolio ID': 'p2', 'End Date': '20270331' });
    const it = C.ST_RL.items.find(x => x.cid === 'c2') || {};
    ok('Add to bulk file: the file is made and the change is kept in the review list as downloaded; its tick comes off', it.status === 'exported' && !C.CAMPS_ED.sel.has('SP:c2') && !/Not in a bulk file|Not downloaded/.test(strip(toast(S))), [it.status, strip(toast(S))]);
    ok('…and under its switch: what is out in a file waits for Amazon\'s record', /Pause waiting · Open the list/.test(strip(cell(S, 'SP - Napkins - Auto'))), strip(cell(S, 'SP - Napkins - Auto')));
  }

  console.log('== the chips: which campaigns show ==');
  {
    const S = await open(), C = S.C;
    const chips = () => strip(S.$('campsChips').innerHTML);
    eq('All 4 · On 3 · Paused 1 · Above target ACoS 2 · Changes waiting 0', chips(), 'All 4 On 3 Paused 1 Above target ACoS 2 Changes waiting 0');
    ok('All is the one picked', /data-campsshow="all" aria-pressed="true"/.test(S.$('campsChips').innerHTML));
    C.CAMPS.show = 'paused';
    C.renderCamps();
    eq('Paused: the one paused campaign, and the address keeps the chip', [rowNames(S), S.loc.hash], [['SP - Runner - Phrase Ridhi'], '#camp?show=paused']);
    ok('…the totals row says it is of the rows found (1 of 4), not the brands\' total', /^Total of the rows found 1 of 4 \$90 \$110 /.test(footTxt(S)), footTxt(S));
    C.CAMPS.show = 'above';
    C.renderCamps();
    eq('Above target ACoS: the campaigns over their own brand\'s target (Ridhi 30% here), also one with spend and little to show', rowNames(S), ['SP - Napkins - Auto Ridhi', 'SP - Runner - Phrase Ridhi']);
    await C.campsFlip('SP:c2', sw('SP:c2'));
    await settle();
    C.CAMPS.show = 'waiting';
    C.renderCamps();
    eq('Changes waiting: the campaign whose pause was just sent', [rowNames(S), /Changes waiting 1$/.test(chips())], [['SP - Napkins - Auto Ridhi'], true]);
    S.loc.hash = '#camp?show=on&q=runner';
    C.campsFromHash(true);
    C.renderCamps();
    eq('a link with a chip and a search opens the same rows; the chips count what the search leaves', [rowNames(S), chips()], [['SP - Runner - Broad Ridhi'], 'All 2 On 1 Paused 1 Above target ACoS 1 Changes waiting 0']);
    S.loc.hash = '#camp?show=nonsense';
    C.campsFromHash(true);
    eq('a chip the page does not know: All', C.CAMPS.show, 'all');
    C.CAMPS.show = 'waiting'; C.CAMPS.brand = 'CPC';
    C.renderCamps();
    ok('a chip with no campaign: said, with a way back', /No campaign here is (&quot;|")Changes waiting(&quot;|")\./.test(strip(tbl(S))) && /data-campsshow="all">Show all campaigns/.test(tbl(S)), strip(tbl(S)));
    S.loc.hash = '#camp?cp=SP%3Ac1';
    C.campsFromHash(true);
    C.renderCamps();
    eq('no chips below the campaign level', S.$('campsChips').innerHTML, '');
  }

  console.log('== a campaign that is not in Amazon\'s record ==');
  {
    const S = page({ names: NAMES, more: IG_ROW, caches: { adPortfolios: undefined } }), C = S.C;
    delete C.ST.ent.d.SP.cp.c3;
    await C.ensureCamps();
    await settle();
    ok('no switch for it (the state is "—", as before), and its tick cannot be set', !/data-campssw="SP:c3"/.test(tbl(S)) && /data-campstick="SP:c3" disabled/.test(tbl(S)) && /data-campstickall="SP:c2 SP:c1 CPC:k1"/.test(tbl(S)), cell(S, 'SP - Runner - Phrase'));
    await C.campsFlip('SP:c3', sw('SP:c3'));
    await settle();
    eq('…and nothing can be asked for it', open1(S).length, 0);
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
