/* OUR OWN TEST (never touched by the sync): UNDO AFTER EVERY "ADD TO REVIEW LIST" (26 Dec 2026), without a browser, over the real files and the made-up accounts
 * of ads-today-test.js, ads-builder-goals-test.js and daypart-test.js. The same in a real browser: sellora-ads-undo-chrome-test.js.
 *   NOTE      Undo · Open the list, for 30 seconds, kept when the page is drawn again; each note undoes its own changes only
 *   ANSWER    taken back; already approved; a save that failed says so, with the reason and "Try again"
 *   PAGES     Search Term Analysis, N-Gram, Placement, the shared bar of the details (Inventory Guard too), Dayparting, the Campaign builder, "Block in the
 *             old campaigns"
 *   node tests/ads-undo-test.js */
'use strict';
const { app, settle, strip } = require('./ads-today-test.js');
const { page: builder } = require('./ads-builder-goals-test.js');
const { NAP } = require('./ads-builder-test.js');
const DP = require('./daypart-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), [a, b]);
const undoOf = html => (String(html).match(/data-undoadd="(\w+)"/) || [])[1] || '';
const btn = html => (String(html).match(/data-undoadd="\w+"[^>]*>([^<]*)</) || [])[1] || '';
const listOf = html => (String(html).match(/data-openrl="(\w+)"/) || [])[1] || '';
const REFUSED = new TypeError('Failed to fetch');
const item = (id, o) => Object.assign({ id, kind: 'pause', brand: 'SP', status: 'review', term: 'word ' + id, target: '', cid: 'c' + id, ag: 'a' + id, key: 'k' + id, pathKey: 'p' + id, kid: 'q' + id, kw: 'word ' + id, mt: 'EXACT', at: 1, trail: [], ev: {} }, o || {});

(async () => {
  console.log('== NOTE: 30 seconds, its own changes, on Search Term Analysis and N-Gram ==');
  {
    const C = app();
    C.run(`ST_RL.where = 'local'; ST_RL.items = ${JSON.stringify([item('1'), item('2'), item('3', { status: 'approved' })])}; renderSt = () => { drawn++; }; var drawn = 0;`);
    C.run(`staAddedFoot([ST_RL.items[0]], 'Added 1 change to the review list.')`);
    const foot = () => C.els.stFoot.innerHTML, a = undoOf(foot());
    ok('under the table: "Undo · Open the list", on this page\'s view of the list', a && btn(foot()) === 'Undo' && listOf(foot()) === 'st' && /Undo · Open the list$/.test(strip(foot())), foot());
    C.run(`staAddedFoot([ST_RL.items[1]], 'Added 1 change to the review list.')`);
    const b = undoOf(foot());
    ok('the next one has a number of its own', b && b !== a, [a, b]);
    await C.run(`staUndoAdd('${a}')`); await settle(10);
    same('the first note\'s Undo takes back the first change alone', C.run('JSON.stringify(ST_RL.items.map(x => x.status))'), '["removed","review","approved"]');
    ok('…said there, with nothing left to undo', /^Taken back: 1 change\./.test(strip(foot())) && !undoOf(foot()) && C.run('drawn') > 0, foot());
    await C.run(`staUndoAdd('${a}')`);
    same('…pressed again: nothing more happens', C.run('JSON.stringify(ST_RL.items.map(x => x.status))'), '["removed","review","approved"]');
    same('the page can give the note its buttons again when it is drawn anew', undoOf(C.run(`staUndoBtns('${b}')`)), b);
    C.run(`STA_ADDS.of.get('${b}').t -= 31000`);
    ok('after 30 seconds: no Undo, the list can still be opened', !undoOf(C.run(`staUndoBtns('${b}')`)) && listOf(C.run(`staUndoBtns('${b}')`)) === 'st');
    const c = C.run(`staAdded([ST_RL.items[1], ST_RL.items[2]], { view: 'st', say: staSayFoot })`);
    await C.run(`staUndoAdd('${c}')`); await settle(10);
    ok('one is approved already: it stays, and the note says so', /Taken back: 1 change\. 1 change not: already approved or changed\./.test(strip(foot())) && C.run('ST_RL.items[2].status') === 'approved', foot());
    same('the list remembers that it was taken back right away', C.run(`ST_RL.items[1].note`), 'Taken back right after adding');
    ok('an unknown note does nothing', (await C.run(`staUndoAdd('n999')`)) === undefined);
  }

  console.log('\n== ANSWER: a save that fails ==');
  {
    const store = { 'adsActions/1': item('1'), 'adsActions/2': item('2') }, C = app({ files: ['core/save-errors.js'], store });
    C.run(`ST_RL.where = 'fs'; ST_RL.items = ${JSON.stringify([item('1'), item('2')])}; renderSt = () => {}; back = 0;`);
    const tx = C.runTransaction; let off = 1;
    C.runTransaction = async (d, fn) => { if (off === 1 || (off === 2 && ++C.nth === 2)) throw REFUSED; return tx(d, fn); }; C.nth = 0;
    const k = C.run(`staAdded(ST_RL.items.slice(), { view: 'all', back: () => { back++; } })`), toast = () => C.els.pkToast.innerHTML;
    await C.run(`staUndoAdd('${k}')`); await settle(10);
    ok('the internet dropped: said, with the reason, never "already approved"', /^2 changes not taken back: .*(internet|reach)/.test(strip(toast())) && !/already approved/.test(toast()) && C.els.pkToast.classList.contains('pk-bad'), toast());
    ok('…"Try again" beside it, and nothing changed', undoOf(toast()) === k && btn(toast()) === 'Try again' && C.run('back') === 0 && store['adsActions/1'].status === 'review', toast());
    off = 2;
    await C.run(`staUndoAdd('${k}')`); await settle(10);
    ok('one went through, the other did not: both said', /^Taken back: 1 change\. 1 change not taken back: /.test(strip(toast())) && btn(toast()) === 'Try again' && C.run('back') === 1, toast());
    off = 0;
    await C.run(`staUndoAdd('${k}')`); await settle(10);
    ok('…and Try again takes back the one that was left', /^Taken back: 1 change\./.test(strip(toast())) && !undoOf(toast()) && !C.els.pkToast.classList.contains('pk-bad') && store['adsActions/1'].status === 'removed' && store['adsActions/2'].status === 'removed', [toast(), store]);
    // pressed twice while it saves
    C.run(`ST_RL.items = ${JSON.stringify([item('9')])}; var goOn = null, moves = 0;`); store['adsActions/9'] = item('9');
    C.runTransaction = async (d, fn) => { C.moves++; await new Promise(r => { C.goOn = r; }); return tx(d, fn); };
    const k2 = C.run(`staAdded(ST_RL.items, {})`), p = C.run(`var UB = { innerHTML: 'Undo', disabled: false, style: {} }; staUndoAdd('${k2}', UB)`); await settle(5);
    same('while it goes: "Taking back…", and off', [C.run('UB.textContent'), C.run('UB.disabled')], ['Taking back…', true]);
    C.run(`staUndoAdd('${k2}')`); await settle(5);
    C.goOn(); await p; await settle(10);
    same('…a second press does nothing', C.moves, 1);
  }

  {
    // the list is kept in this browser only, and the browser would not store it: nothing was moved, so "Try again" can
    const C = app({ files: ['core/save-errors.js'] });
    C.run(`ST_RL.where = 'local'; ST_RL.items = ${JSON.stringify([item('1')])}; renderSt = () => {}; var refuse = true; staRlSave = async it => { if (refuse) throw new Error('this browser would not store it'); };`);
    const k = C.run('staAdded(ST_RL.items.slice(), {})'), toast = () => C.els.pkToast.innerHTML;
    await C.run(`staUndoAdd('${k}')`); await settle(10);
    ok('the browser would not store it: it still waits', /^1 change not taken back: this browser would not store it/.test(strip(toast())) && C.run('ST_RL.items[0].status') === 'review' && !C.run('ST_RL.items[0].removedAt') && C.run('ST_RL.items[0].trail.length') === 0, [toast(), C.run('JSON.stringify(ST_RL.items[0])')]);
    C.run('refuse = false');
    await C.run(`staUndoAdd('${k}')`); await settle(10);
    ok('…and Try again takes it back', /^Taken back: 1 change\./.test(strip(toast())) && C.run('ST_RL.items[0].status') === 'removed', toast());
  }

  console.log('\n== PAGES: N-Gram and Placement ==');
  {
    const C = app({ files: ['core/save-errors.js'] });
    C.run(`ST_RL.where = 'local'; ST_RL.items = []; staRlSave = async it => { if (it.id === 'bad') throw new TypeError('Failed to fetch'); if (!ST_RL.items.includes(it)) ST_RL.items.unshift(it); }; renderSt = () => {}; var drew = 0; renderPlx = () => { drew++; };
      plxItem = r => ({ id: r.key, key: r.key, kind: 'plc', status: 'review', trail: [] });`);
    await C.run(`plxSend([{ key: 'p1', can: true }, { key: 'bad', can: true }, { key: 'p3', can: false }])`);
    const note = () => C.run('plxNoteHtml()'), k = undoOf(note());
    ok('Placement: what was sent and what was not, with Undo and the list', /^1 change added to the review list · 1 skipped .* · 1 could not be saved: .*Undo · Open the list$/.test(strip(note())) && k && listOf(note()) === 'plc', note());
    await C.run(`staUndoAdd('${k}')`); await settle(10);
    ok('…taken back: off the list, said there, and the table drawn again', C.run(`ST_RL.items.find(x => x.id === 'p1').status`) === 'removed' && /^Taken back: 1 change\./.test(strip(note())) && !undoOf(note()) && C.run('drew') >= 2, note());
    await C.run(`plxSend([{ key: 'bad', can: true }])`);
    ok('…nothing was saved: no Undo, and why', /^Nothing added · 1 could not be saved: /.test(strip(note())) && !undoOf(note()) && /sta-bad/.test(note()), note());
    // N-Gram: under its own table
    C.run(`$('paneNgram').classList.remove('hide'); renderNg = () => {}; ST_RL.items = [${JSON.stringify(item('n1'))}]; staAddedFoot(ST_RL.items.slice(), 'Added 1 change to the review list.');`);
    ok('N-Gram: the same note with the same Undo, kept for its table', undoOf(C.run('staUndoBtns(NG_NOTE.k)')) && C.run('NG_NOTE.k') === undoOf(C.els.stFoot.innerHTML), C.run('JSON.stringify(NG_NOTE)'));
    await C.run('staUndoAdd(NG_NOTE.k)'); await settle(10);
    ok('…and its answer', /^Taken back: 1 change\./.test(C.run('NG_NOTE.text')) && !C.run('NG_NOTE.k'), C.run('JSON.stringify(NG_NOTE)'));
  }

  console.log('\n== PAGES: the bar of the details, Inventory Guard too ==');
  {
    const C = app({ files: ['core/save-errors.js'] });
    C.run(`ST_RL.where = 'local'; ST_RL.items = []; renderSt = () => {}; var refuse = '', dones = []; staRlSave = async it => { if (it.id === refuse) throw new TypeError('Failed to fetch'); if (!ST_RL.items.includes(it)) ST_RL.items.unshift(it); };
      var LIST = [${JSON.stringify(item('d1'))}, ${JSON.stringify(item('d2'))}, ${JSON.stringify(item('d3'))}];
      pkActions({ id: 'x1', list: () => LIST, review: async l => Object.assign(await staRlAdd(l), { view: 'invguard' }), bulk: async () => 'file', done: w => dones.push(w) });`);
    await C.run(`pkRun('x1', 'review')`); await settle(10);
    const toast = () => C.els.pkToast.innerHTML, k = undoOf(toast());
    ok('"3 changes sent to the review list." with Undo and the list', /^3 changes sent to the review list\./.test(strip(toast())) && k && listOf(toast()) === 'invguard' && !C.els.pkToast.classList.contains('pk-bad'), toast());
    await C.run(`staUndoAdd('${k}')`); await settle(10);
    ok('…all three off the list again, and the page and the open details are told', C.run(`ST_RL.items.every(x => x.status === 'removed')`) && /^Taken back: 3 changes\./.test(strip(toast())) && C.run('JSON.stringify(dones)') === '["review","undo"]', [toast(), C.run('JSON.stringify(dones)')]);
    // the details stay open and keep their changes: sent once more, they are new changes that wait, and the ones taken back stay in the history
    await C.run(`pkRun('x1', 'review')`); await settle(10);
    const L = JSON.parse(C.run('JSON.stringify(ST_RL.items)')), wait = L.filter(x => x.status === 'review');
    ok('sent, taken back, sent again: they wait in the list, and the ones taken back are kept', L.length === 6 && wait.length === 3 && new Set(L.map(x => x.id)).size === 6 && L.filter(x => x.status === 'removed').every(x => /^d\d$/.test(x.id))
      && wait.every(x => !x.removedAt && !x.note && x.trail.length === 1 && x.trail[0].act === 'added'), L.map(x => [x.id, x.status, x.trail.map(t => t.act)]));
    await C.run(`staUndoAdd('${undoOf(toast())}')`); await settle(10);
    ok('…and Undo takes those back too', C.run(`ST_RL.items.filter(x => x.status === 'removed').length`) === 6, C.run('JSON.stringify(ST_RL.items.map(x => x.status))'));
    // …also when the list was read again in between: the details' copy still says "waiting", the list's own says it was taken back
    C.run(`LIST.forEach((x, i) => { x.id = 'e' + (i + 1); x.status = 'review'; x.trail = []; }); ST_RL.items = JSON.parse(JSON.stringify(LIST)).map(x => Object.assign(x, { status: 'removed' }));`);
    await C.run(`pkRun('x1', 'review')`); await settle(10);
    ok('the list was read again meanwhile: the ones taken back stay as they are', C.run(`ST_RL.items.length`) === 6 && C.run(`['e1', 'e2', 'e3'].every(id => ST_RL.items.find(x => x.id === id).status === 'removed')`), C.run('JSON.stringify(ST_RL.items.map(x => [x.id, x.status]))'));
    C.run(`ST_RL.items = []; LIST.forEach((x, i) => { x.id = 'd' + (i + 1); x.status = 'review'; }); refuse = 'd2'; dones = [];`);
    await C.run(`pkRun('x1', 'review')`); await settle(10);
    ok('the second one failed: "1 of 3", why, and Undo for the one that is in', /^1 of 3 changes sent to the review list\. The others could not be saved: .*(internet|reach)/.test(strip(toast())) && undoOf(toast()) && C.els.pkToast.classList.contains('pk-bad'), toast());
    C.run(`ST_RL.items = []; refuse = 'd1';`);
    await C.run(`pkRun('x1', 'review')`); await settle(10);
    ok('the first one failed: nothing sent, no Undo', /^Could not send to review: /.test(strip(toast())) && !undoOf(toast()), toast());
    C.run(`pkActions({ id: 'x2', list: () => LIST, review: async () => 'Nothing to send.', bulk: async () => 'file' });`);
    await C.run(`pkRun('x2', 'review')`); await settle(10);
    ok('a page that gives back only words: as before', /^Nothing to send\./.test(strip(toast())) && !undoOf(toast()), toast());
  }

  console.log('\n== PAGES: Dayparting ==');
  {
    const C = DP.app();
    C.run(require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app', 'core', 'save-errors.js'), 'utf8'));
    C.HOURLY = { key: 'SP', brand: 'SP', uploadedAt: C.run('Date.now()'), of: 1, trail: [], meta: {}, rows: DP.sample((d, w, h) => (h === 3 ? [40, 30, 0, 0] : [10, 5, 40, 2])) };
    const on = {}; C.$('paneDaypart').addEventListener = (t, f) => { on[t] = f; };
    C.run(`ST_RL.where = 'local'; ST_RL.items = []; $('paneDaypart').classList.remove('hide'); DPX.hourly.SP = HOURLY; DPX.brand = 'SP'; DPX.sched.SP = { key: 'SP', brand: 'SP', cells: {}, cids: null, mode: 'review', status: 'saved', trail: [] }; dpWire(); renderDaypart();`);
    const main = () => C.els.dpMain.innerHTML, note = () => (main().match(/id="dpPropNote"[^>]*>(.*?)<\/span><\/div><\/div>/) || ['', ''])[1];
    const n = C.run('DPX.prop ? DPX.prop.list.length : 0');
    on.click({ target: { closest: s => (/data-dped-save/.test(s) ? { dataset: { dpprop: 'review' } } : null) } }); await settle(60);
    const k = undoOf(note());
    ok('Send to review: how many rules, with Undo and the list, beside the button', n > 0 && /^\d+ rules? sent to the review list\. Undo · Open the list/.test(strip(note())) && listOf(note()) === 'daypart', [n, note()]);
    C.run('renderDaypart()');
    same('…drawn again: still there', undoOf(note()), k);
    const sent = C.run(`ST_RL.items.length`);
    await C.run(`staUndoAdd('${k}')`); await settle(30);
    ok('…taken back, every rule, said there', sent > 0 && C.run(`ST_RL.items.every(x => x.status === 'removed')`) && /^Taken back: \d+ changes?\./.test(strip(note())) && !undoOf(note()), note());
  }

  console.log('\n== PAGES: the Campaign builder ==');
  {
    const C = await builder();
    C.run(`cbStart('SP|${NAP}', '', null, 'best')`); await settle(20);
    C.run(`CB.b.name = CB.b.name; CB.b.total = 37; renderBuilder();`);
    const was = C.run('JSON.stringify([CB.b, CB.sel])'), body = () => C.els.cbBody.innerHTML;
    await C.run(`cbDo('review')`); await settle(30);
    const k = undoOf(body());
    ok('sent: Undo stands before "Open the review list"', /Sent to the review list/.test(C.body()) && k && btn(body()) === 'Undo' && /Undo\s*Open the review list/.test(strip(body())), strip(body()).slice(0, 300));
    const id = C.run(`ST_RL.items.find(x => x.kind === 'launch').id`);
    await C.run(`staUndoAdd('${k}')`); await settle(30);
    ok('…taken back: the launch is off the list', C.run(`ST_RL.items.find(x => x.id === '${id}').status`) === 'removed' && /^Taken back: 1 change\./.test(strip(C.els.pkToast.innerHTML)), strip(C.els.pkToast.innerHTML));
    same('…and the build is on screen as it was, its budget and ticked words too', C.run('JSON.stringify([CB.b, CB.sel])'), was);
    ok('…to send again', C.run('CB.tab === "build" && !CB.done') && /data-cbdo="review"/.test(body()), strip(body()).slice(0, 200));
    await C.run(`cbDo('review')`); await settle(30);
    ok('…which works', /Sent to the review list/.test(C.body()) && C.run(`ST_RL.items.filter(x => x.kind === 'launch' && x.status === 'review').length`) === 1);
    // another build was begun before Undo was pressed
    const k2 = undoOf(body());
    C.run(`cbStart('SP|${NAP}', '', null, 'best'); CB.b.total = 99;`); await settle(20);
    await C.run(`staUndoAdd('${k2}')`); await settle(30);
    ok('another build was begun meanwhile: that one stays, and the launch is taken back', C.run('CB.b.total') === 99 && C.run(`ST_RL.items.filter(x => x.kind === 'launch' && x.status === 'review').length`) === 0);
    // "Build another" was pressed, and nothing is begun yet
    await C.run(`cbDo('review')`); await settle(30);
    const k3 = undoOf(body());
    C.run('CB.done = null; CB.b = null; renderBuilder();');
    await C.run(`staUndoAdd('${k3}')`); await settle(30);
    same('"Build another" was pressed and none begun: the build is back', C.run('CB.b && CB.b.total'), 99);
  }
  {
    const C = await builder();
    C.run(`cbStart('SP|${NAP}', '', null, 'best'); CB.b.total = 41;`); await settle(20);
    await C.run(`cbDraftSave()`); await settle(30);
    const id = C.run(`(ST_RL.items.find(x => x.kind === 'launch' && x.status === 'draft') || {}).id`);
    ok('a draft was saved', !!id, C.body().slice(0, 200));
    C.run(`cbDraftOpen(lndDraft('${id}')); CB.b.total = 55; renderBuilder();`); await settle(20);
    const before = C.run(`JSON.stringify(ST_RL.items.find(x => x.id === '${id}').launch)`), nTrail = C.run(`ST_RL.items.find(x => x.id === '${id}').trail.length`);
    await C.run(`cbDo('review')`); await settle(30);
    ok('opened, changed and sent: it waits in the review list', C.run(`ST_RL.items.find(x => x.id === '${id}').status`) === 'review', C.body().slice(0, 300));
    await C.run(`staUndoAdd('${undoOf(C.els.cbBody.innerHTML)}')`); await settle(30);
    const d = JSON.parse(C.run(`JSON.stringify(ST_RL.items.find(x => x.id === '${id}'))`));
    ok('Undo: it is that draft again, with what it was saved with', d.status === 'draft' && JSON.stringify(d.launch) === before, [d.status, strip(C.els.pkToast.innerHTML)]);
    ok('…the screen has what was typed, and the history keeps both steps', C.run('CB.b && CB.b.total') === 55 && d.trail.length === nTrail + 2, [C.run('JSON.stringify(CB.b)'), d.trail.map(t => t.act)]);
    await C.run(`cbDo('review')`); await settle(30);
    ok('…and it can be sent again: it is not taken for somebody else\'s change', C.run(`ST_RL.items.find(x => x.id === '${id}').status`) === 'review' && /Sent to the review list/.test(C.body()), [C.body().slice(0, 200), strip(C.els.pkToast.innerHTML)]);
    // the negatives of the Launched tab
    C.run(`staNegItem = r => ({ id: 'n' + (++C_N), kind: 'neg', brand: 'SP', status: 'review', term: r.t || 'x', cid: 'c' + C_N, ag: 'a', key: 'neg' + C_N, neg: { type: 'negativeExact', level: 'ag' }, trail: [] }); var C_N = 0;`);
    await C.run(`lndBlock([{ id: 'w1', t: 'napkins', o: 5, cn: 'x', x: { id: 'L' }, old: [{ brand: 'SP', cid: 'c', o: 1, sp: 1, c: 2, s: 3 }] }], 'w1')`); await settle(30);
    const t = C.els.pkToast.innerHTML;
    ok('"Block in the old campaigns": Undo there too', /1 negative sent to the review list\./.test(strip(t)) && undoOf(t) && listOf(t) === 'cbuild', t);
    await C.run(`staUndoAdd('${undoOf(t)}')`); await settle(30);
    ok('…and it takes it back', C.run(`ST_RL.items.find(x => x.id === 'n1').status`) === 'removed');
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
