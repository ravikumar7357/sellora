/* OUR OWN TEST (never touched by the sync): "SAVING…" ON EVERY SAVE OF THE ADVERTISING PAGES (26 Dec 2026), without a browser, over the real files and the
 * made-up accounts of ads-today-test.js, ads-builder-goals-test.js and daypart-test.js. Every save here waits until the check lets it go (gate), so what the
 * page shows meanwhile can be read; then it goes through, or is refused. The same in a real browser: sellora-ads-saving-chrome-test.js.
 *   BUTTON    staSaving: the words, off meanwhile, put back as it was; words the page wrote on it meanwhile stay
 *   LIST      Approve, Un-approve, Remove, Put back: the button pressed says so, no other can be pressed, no file from a list that is half approved
 *   LISTS     Lists & settings: said on its line, cannot be shut or typed over meanwhile; a refused save is said, and Save works again
 *   PAGES     the shared bar of the details, Placement, Dayparting, the Campaign builder, "Block in the old campaigns"
 *   node tests/ads-saving-test.js */
'use strict';
const { app, settle, strip } = require('./ads-today-test.js');
const { page: builder, NEW } = require('./ads-builder-goals-test.js');
const { press, NAP } = require('./ads-builder-test.js');
const DP = require('./daypart-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), [a, b]);
const S = 'Saving…', OFF = () => { throw Object.assign(new TypeError('Failed to fetch'), {}); };

// A save that waits: gate() lets the next ones go; gate(err) refuses them.
function gated() {
  const G = { on: false, wait: [], n: 0, err: null };
  G.save = async () => { G.n++; if (G.on) await new Promise(r => G.wait.push(r)); if (G.err) throw G.err; };
  G.go = async err => { G.err = err || null; G.on = false; G.wait.splice(0).forEach(r => r()); await settle(60); G.err = null; };
  return G;
}

(async () => {
  console.log('== BUTTON: one helper for every button ==');
  {
    const C = app();
    const b = o => Object.assign({ innerHTML: 'Send 3 to review', textContent: 'Send 3 to review', disabled: false, style: { minWidth: '' }, offsetWidth: 120 }, o || {});
    // (a stand-in button whose words and markup are one, as in a browser)
    C.mk = o => { const x = b(o); let t = x.innerHTML; Object.defineProperty(x, 'innerHTML', { get: () => t, set: v => { t = v; } }); Object.defineProperty(x, 'textContent', { get: () => t, set: v => { t = v; } }); return x; };
    C.run('var B1 = mk(), back = staSaving(B1);');
    same('it says "Saving…" and is off, as wide as it was', C.run('JSON.stringify([B1.textContent, B1.disabled, B1.style.minWidth])'), JSON.stringify([S, true, '120px']));
    ok('a second one on the same button does nothing', C.run('typeof staSaving(B1)') === 'function' && C.run('staSaving(B1)(); B1.disabled') === true);
    same('put back: its words, its width, on again', C.run('back(); JSON.stringify([B1.textContent, B1.disabled, B1.style.minWidth])'), JSON.stringify(['Send 3 to review', false, '']));
    same('…only once', C.run('B1.disabled = true; back(); B1.disabled'), true);
    same('words the page wrote on it meanwhile stay', C.run('var B2 = mk(), b2 = staSaving(B2); B2.textContent = "Send 1 to review"; b2(); B2.textContent'), 'Send 1 to review');
    ok('no button: nothing breaks', C.run('staSaving(null)(); true'));
  }

  console.log('== LIST: the review list ==');
  {
    const G = gated(), store = {};
    const item = (id, st) => ({ id, kind: 'pause', brand: 'SP', status: st, term: 'word ' + id, target: '', cid: 'c' + id, ag: 'a' + id, key: 'k' + id, pathKey: 'p' + id, kid: 'q' + id, kw: 'word ' + id, mt: 'EXACT', at: Date.now(), trail: [{ act: 'added', t: Date.now(), email: 'asha.verma@example.com' }], ev: {} });
    ['1', '2', '3'].forEach(i => { store['adsActions/r' + i] = item('r' + i, 'review'); });
    const C = app({ store, globals: { getDocs: async () => ({ docs: Object.keys(store).filter(k => k.startsWith('adsActions/')).map(k => ({ id: k.slice(11), data: () => JSON.parse(JSON.stringify(store[k])) })) }) } });
    const tx = C.runTransaction;
    C.runTransaction = async (d, fn) => { await G.save(); return tx(d, fn); };
    await C.run('staRlLoad()');
    await C.run(`staRlOpen('all')`);
    const see = id => [C.els[id].textContent, C.els[id].disabled], all = ['stRlApprove', 'stRlRemove', 'stRlUnapprove', 'stRlHand', 'stRlRestore', 'stRlCancel', 'stRlDl', 'stRlApply'];
    const tick = ids => C.run(`ST_RL.sel = new Set(${JSON.stringify(ids)}); staRlSelTxt();`);
    tick(['r1', 'r2']);
    same('two ticked', see('stRlApprove'), ['Approve 2', false]);
    G.on = true;
    C.run(`staRlSet('approved')`); await settle(10);
    same('Approve says "Saving…" while the first is on its way', see('stRlApprove'), [S, true]);
    ok('…and nothing else on the list can be pressed, the bulk file and Apply included', all.every(id => C.els[id].disabled === true), all.map(see));
    C.run('staRlDraw()');
    same('…the list drawn again meanwhile (a colleague\'s change came in): still so', see('stRlApprove'), [S, true]);
    const n = G.n;
    C.run(`staRlSet('removed')`); await settle(10);
    same('a second press does nothing', G.n, n);
    await G.go(); await settle(60);
    same('saved: both approved, the button as before', [C.run(`ST_RL.items.filter(x => x.status === 'approved').length`), see('stRlApprove'), C.run('ST_RL.busy')], [2, ['Approve', true], '']);
    ok('…and the bulk file can be looked at again', see('stRlDl')[1] === false && /2 approved/.test(see('stRlDl')[0]), see('stRlDl'));
    tick(['r3']); G.on = true;
    C.run(`staRlSet('removed')`); await settle(10);
    same('Remove', see('stRlRemove'), [S, true]);
    await G.go(new TypeError('Failed to fetch'));
    ok('the save was refused: nothing changed, it says why, and Remove is itself again', C.run(`ST_RL.items.find(x => x.id === 'r3').status`) === 'review' && /1 not changed — word r3: could not save/.test(strip(C.els.stRlSel.innerHTML)) && C.els.stRlRemove.textContent === 'Remove' && C.run('ST_RL.busy') === '', [strip(C.els.stRlSel.innerHTML), see('stRlRemove')]);
    tick(['r1']); G.on = true;
    C.run(`staRlSet('review')`); await settle(10);
    same('Un-approve', [see('stRlUnapprove'), C.els.stRlRestore.textContent], [[S, true], 'Put back']);
    await G.go();
    await C.run(`staRlSet('removed')`);
    tick(['r3']); await C.run(`staRlSet('removed')`); await settle(20);
    C.run(`ST_RL.tab = 'removed'; staRlDraw();`); tick(['r3']); G.on = true;
    C.run(`staRlSet('review')`); await settle(10);
    same('Put back, on its own tab', [see('stRlRestore'), C.els.stRlUnapprove.textContent !== S], [[S, true], true]);
    await G.go();
    same('…and it is back on the list, the button with its words', [C.run(`ST_RL.items.find(x => x.id === 'r3').status`), C.els.stRlRestore.textContent], ['review', 'Put back']);
  }

  console.log('== LISTS: Lists & settings, and the bar of the details ==');
  {
    const G = gated(), C = app({ files: ['core/save-errors.js'], store: { 'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 } } });
    C.run(`STS.where = 'fs'; STS_B = 'SP'; staSetSaveOver = async () => { await save(); };`.replace('save()', 'gateSave()')); C.gateSave = G.save;
    Object.assign(C.els.stSetBody || C.$('stSetBody'), { inert: false });
    ['stSetBrand', 'stSetProd', 'stSetBlock', 'stSetComp'].forEach(id => { C.$(id).value = ''; }); C.$('stSetTgt').value = '20'; C.$('stSetBe').value = '40';
    C.run(`$('stSet').classList.remove('hide'); STS_WAS = staSetForm();`);
    G.on = true;
    C.run('staSetOk()'); await settle(10);
    same('its line says "Saving…", Save is off, and what is saved cannot be typed over', [C.els.stSetNote.textContent, C.els.stSetOk.disabled, C.els.stSetBody.inert, C.els.stSetSeg.inert], [S, true, true, true]);
    C.run('staSetShut()');
    ok('Cancel, the cross and Escape wait for it: a save that failed would be said to nobody', !C.els.stSet.classList.contains('hide'));
    await G.go(new TypeError('Failed to fetch'));
    ok('it failed: said, nothing changed, the window still open, Save on again', /Nothing changed\./.test(strip(C.els.stSetNote.innerHTML)) && !C.els.stSet.classList.contains('hide') && C.els.stSetOk.disabled === false && C.els.stSetBody.inert === false, [strip(C.els.stSetNote.innerHTML), C.els.stSetOk.disabled]);
    await C.run('staSetOk()'); await settle(30);
    ok('…a second press saves and shuts it', C.els.stSet.classList.contains('hide'));
    // the bar every details panel and Inventory Guard's cards share
    let sent = 0;
    C.sendIt = async l => { sent++; await G.save(); return `${l.length} change sent to the review list.`; };
    C.run(`var BTN = { innerHTML: 'Send to review', disabled: false, style: {} }; pkActions({ id: 'x1', list: () => [{ act: 'bid' }], review: sendIt, bulk: async () => 'file' });`);
    G.on = true;
    C.run(`pkRun('x1', 'review', BTN)`); await settle(10);
    same('Send to review in the details: off, "Saving…"', [C.run('BTN.textContent'), C.run('BTN.disabled')], [S, true]);
    C.run(`pkRun('x1', 'review')`); await settle(10);
    same('…pressed again while it saves (the bar was drawn anew): sent once', sent, 1);
    await G.go(new TypeError('Failed to fetch'));
    ok('…failed: why, at the foot of the screen, and the button on again', /Could not send to review: /.test(strip(C.els.pkToast.innerHTML)) && C.run('BTN.disabled') === false && C.run('BTN.innerHTML') === 'Send to review', strip(C.els.pkToast.innerHTML));
    await C.run(`pkRun('x1', 'review', BTN)`);
    ok('…and it can be sent then', sent === 2 && /1 change sent to the review list/.test(strip(C.els.pkToast.innerHTML)));
  }

  console.log('== PAGES: Placement ==');
  {
    const G = gated(), C = app();
    C.gateSave = G.save;
    C.run(`staRlSave = async it => { await gateSave(); ST_RL.items.unshift(it); }; renderPlx = () => {}; plxItem = r => ({ id: r.key, key: r.key, kind: 'plc', status: 'review' }); var BTN = { innerHTML: 'Send 2 to review', disabled: false, style: {} }, R = [{ key: 'p1', can: true }, { key: 'p2', can: true }];`);
    G.on = true;
    C.run('plxSend(R, BTN)'); await settle(10);
    same('the button pressed says so', [C.run('BTN.textContent'), C.run('BTN.disabled')], [S, true]);
    C.run('plxSend(R)'); await settle(10);
    await G.go(); await settle(30);
    same('pressed twice (a row drawn anew): each change once', C.run('JSON.stringify(ST_RL.items.map(x => x.id).sort())'), '["p1","p2"]');
    same('…and it is on again', C.run('BTN.disabled'), false);
  }

  console.log('== PAGES: Dayparting ==');
  {
    const G = gated(), C = DP.app();
    C.gateSave = G.save;
    C.run(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app', 'core', 'save-errors.js'), 'utf8'));
    C.HOURLY = { key: 'SP', brand: 'SP', uploadedAt: C.run('Date.now()'), of: 1, trail: [], meta: {}, rows: DP.sample((d, w, h) => (h === 3 ? [40, 30, 0, 0] : [10, 5, 40, 2])) };
    const on = {}; C.$('paneDaypart').addEventListener = (t, f) => { on[t] = f; };
    C.run(`$('paneDaypart').classList.remove('hide'); ensureDayTest = 1; DPX.hourly.SP = HOURLY; DPX.brand = 'SP'; DPX.sched.SP = { key: 'SP', brand: 'SP', cells: {}, cids: null, mode: 'review', status: 'saved', trail: [] }; dpWire(); renderDaypart();`);
    C.run(`dpSaveSched = async (b, patch) => { await gateSave(); DPX.sched[b] = Object.assign({}, DPX.sched[b], patch); return DPX.sched[b]; };`);
    const hit = data => on.click({ target: { closest: s => (/data-dped-save/.test(s) ? { dataset: data } : null) } });
    const main = () => C.els.dpMain.innerHTML, save = () => (main().match(/<button[^>]*data-dped-save="1"[^>]*>[^<]*/) || [''])[0], dis = () => (main().match(/<button[^>]*data-dped-discard="1"[^>]*>/) || [''])[0];
    C.run(`dpSetCell(0, 5, 'P'); renderDaypart();`);
    ok('something to save: Save is on', !/disabled/.test(save()) && /Save$/.test(save()), save());
    G.on = true;
    hit({ dpedSave: '1' }); await settle(10);
    ok('Save says "Saving…", and Save and Discard are off', /disabled/.test(save()) && save().endsWith(S) && /disabled/.test(dis()), [save(), dis()]);
    on.pointerdown({ target: { closest: () => ({ dataset: { dped: '0|6' } }) } });
    same('…the schedule takes no change that this save would not hold', C.run('JSON.stringify(Object.keys(DPX.draft.cells))'), '["0|5"]');
    await G.go(new TypeError('Failed to fetch'));
    ok('it failed: said at the foot of the screen, in red, and the schedule is still there to save', /Not saved: /.test(strip(C.els.pkToast.innerHTML)) && C.els.pkToast.classList.contains('pk-bad') && !/disabled/.test(save()) && /Save$/.test(save()), [strip(C.els.pkToast.innerHTML), save()]);
    hit({ dpedSave: '1' }); await settle(30);
    ok('saved the second time: said there too', /Saved: 1 hour of the week changed\./.test(strip(C.els.pkToast.innerHTML)) && !C.els.pkToast.classList.contains('pk-bad') && C.run('DPX.draft === null'), strip(C.els.pkToast.innerHTML));
    const prop = k => (main().match(new RegExp(`<button[^>]*data-dpprop="${k}"[^>]*>[^<]*`)) || [''])[0];
    if (C.run('DPX.prop && DPX.prop.list.length')) {
      G.on = true;
      hit({ dpprop: 'apply' }); await settle(10);
      ok('Apply to schedule: "Saving…", Send to review off', prop('apply').endsWith(S) && /disabled/.test(prop('review')), [prop('apply'), prop('review')]);
      await G.go();
      ok('…what it did is said beside it', /id="dpPropNote" role="status">\d+ proposed hours? put into the schedule/.test(main()), (main().match(/dpPropNote.{0,120}/) || [''])[0]);
    } else ok('the sample has hours to propose', false);
    G.on = true;
    hit({ dpmode: 'observe' }); await settle(10);
    ok('the mode pressed says so', />Saving…</.test(C.els.dpModeSeg.innerHTML), C.els.dpModeSeg.innerHTML);
    await G.go(new TypeError('Failed to fetch'));
    ok('…refused: the mode stays as it was, and it is said', C.run(`dpMode('SP')`) === 'review' && /Not saved/.test(strip(C.els.pkToast.innerHTML)));
  }

  console.log('== PAGES: the Campaign builder ==');
  {
    const G = gated(), C = await builder();
    C.gateSave = G.save;
    C.run(`var saveWas = staRlSave; staRlSave = async (it, n) => { await gateSave(); return saveWas(it, n); }; var manyWas = staRlSaveMany; staRlSaveMany = async l => { await gateSave(); return manyWas(l); };`);
    C.run(`cbStart('SP|${NAP}', '', null, 'best')`); await settle(20);
    const rv = () => (C.els.cbBody.innerHTML.match(/<button[^>]*data-cbdo="review"[^>]*>[^<]*/) || [''])[0];
    ok('Send to review is there', /Send to review$/.test(rv()) && !/disabled/.test(rv()), rv());
    G.on = true;
    C.run(`cbDo('review')`); await settle(20);
    ok('"Saving…" while it goes, and off', rv().endsWith(S) && /disabled/.test(rv()), rv());
    await G.go(new TypeError('Failed to fetch'));
    ok('refused: why, and the build is still there to send', /Not sent: /.test(strip(C.els.pkToast.innerHTML)) && /Send to review$/.test(rv()) && !/disabled/.test(rv()), [strip(C.els.pkToast.innerHTML), rv()]);
    await C.run(`cbDo('review')`); await settle(20);
    ok('…sent the second time', /Sent to the review list/.test(C.body()), C.body().slice(0, 200));
    // the negatives of the Launched tab
    const row = id => C.run(`lndBlocksHtml(cbModel(), [{ id: 'w1', t: 'napkins', o: 5, sp: 10, cn: 'x', old: [{ cid: 'c', o: 1, sp: 1 }] }, { id: 'w2', t: 'cloth', o: 5, sp: 10, cn: 'x', old: [{ cid: 'c', o: 1, sp: 1 }] }])`).match(new RegExp(id === 'all' ? 'data-lndall[^>]*>[^<]*' : `data-lndblock="${id}"[^>]*>[^<]*`))[0];
    C.run(`staNegItem = r => ({ id: 'n' + Math.random(), kind: 'neg', brand: 'SP', status: 'review', term: r.t || 'x', cid: 'c', ag: 'a', neg: { type: 'negativeExact', level: 'ag' }, trail: [] });`);
    G.on = true;
    C.run(`lndBlock([{ id: 'w1', t: 'napkins', o: 5, cn: 'x', x: { id: 'L' }, old: [{ brand: 'SP', cid: 'c', o: 1, sp: 1, c: 2, s: 3 }] }], 'w1')`); await settle(20);
    ok('Block in the old campaigns: the word pressed says so, the others are off', row('w1').endsWith(S) && /disabled/.test(row('w1')) && /disabled/.test(row('w2')) && /Block$/.test(row('w2')) && /disabled/.test(row('all')) && /Block all/.test(row('all')), [row('w1'), row('w2'), row('all')]);
    await G.go();
    ok('…and it is sent', /1 negative sent to the review list\./.test(strip(C.els.pkToast.innerHTML)) && /Block$/.test(row('w1')) && !/disabled/.test(row('w1')), strip(C.els.pkToast.innerHTML));
    void NEW; void OFF; void press;
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
