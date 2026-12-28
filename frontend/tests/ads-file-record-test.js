/* OUR OWN TEST (never touched by the sync): A BULK FILE MADE AT ONCE KEEPS ITS RECORD (26 Dec 2026), without a browser, over the real files. "Add to bulk file" in a details panel
 * (core/page-kit.js pkBulkItems) and "Download bulk file" on Inventory Guard (ads/inv-guard.js igBulk) gave a file and kept nothing of it: no item in the review list, no line on
 * PPC History, no undo (ads/search-terms.js, A FILE MADE AT ONCE).
 *   PANEL   Search Term Analysis's details: the file as it always was, what is kept, a save that fails, a second press, a shared login;
 *   GUARD   Inventory Guard: every kind it can write; what is on the list already is moved, never kept twice; what is left out; a save that fails half way; this browser's own list;
 *   SEEN    Amazon's record shows a campaign's state or a bid: done, by that record; a bid then waits its 14 days;
 *   UNDO    "Undo this file" and "Download again" for them;
 *   ONCE    the same change in Amazon's own record of changes: one line on PPC History.
 * Nothing is sent anywhere: the store and the page are stand-ins.
 *   node tests/ads-file-record-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const D = require('./ads-details-test.js'), IG = require('./inv-guard-test.js');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), [a, b]);
const clone = x => JSON.parse(JSON.stringify(x)), DAY = 864e5, acts = x => x.trail.map(e => e.act).join();
const APP = f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'ads', f), 'utf8');
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };

(async () => {
  console.log('== PANEL: "Add to bulk file" in Search Term Analysis\'s details ==');
  {
    const NAMES = ['ST', 'STS', 'STA_SET_DEF', 'staModel', 'renderSt', 'staDrOpen', 'staBulkRow', 'staXlsx', 'STA_BULK_COLS', 'PK_REC', 'pkRun', 'pkDrawerIsOpen', 'pkActionsHtml',
      'setView: (v, s) => { ST_VIEW = v; ST_SUB = s || ST_SUB; }', 'staFileNow', 'getLast: () => ST_LAST'];
    // sheets: each file as it is written; refuse: a save that the store turns away; gate: a save that waits
    const mk = o => {
      const W = { sheets: [], names: [], refuse: false, gate: null }, docs = {};
      const S = D.page(Object.assign({ names: NAMES, where: 'fs', docs, ctx: {
        lcZip: parts => { W.sheets.push(JSON.stringify(parts)); return new Uint8Array(0); },
        document: { addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, createElement: () => ({ click() { W.names.push(this.download); }, href: '', download: '' }) },
        runTransaction: async (d, fn) => {
          if (W.gate) await W.gate;
          if (W.refuse) throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
          return fn({ get: async ref => ({ exists: () => !!docs[ref.id], data: () => clone(docs[ref.id]) }), set: (ref, data) => { docs[ref.id] = clone(data); } });
        } } }, o || {}));
      S.C.setView('burn', 'term');
      S.C.renderSt();
      return Object.assign(W, { S, C: S.C, docs, items: () => Object.values(docs), row: S.C.getLast().find(r => r.term === 'plastic table runner' && r.ag === 'a1'), said: () => D.strip(S.els.pkToast.innerHTML).trim() });
    };

    const W = mk(), { C } = W, id = C.staDrOpen(W.row.key), it = C.PK_REC[id].own[0].item;
    // the file as it was before 26 Dec 2026: one row a change, in the columns of every bulk file
    C.staXlsx('Sponsored Products Campaigns', [C.STA_BULK_COLS, C.STA_BULK_COLS.map(c => { const r = C.staBulkRow(it).row; return r[c] == null ? '' : r[c]; })]);
    const was = W.sheets.pop();
    await C.pkRun(id, 'bulk');
    ok('the file is the one it always was, byte for byte, under the same name', W.sheets.length === 1 && W.sheets[0] === was && /plastic table runner/.test(was) && /^sellora-bulk-search terms-.*-\d{4}-\d\d-\d\d\.xlsx$/.test(W.names[0]), [W.names, W.sheets.length]);
    const x = W.items()[0];
    ok('its change is in the shared review list, as downloaded, by that person', W.items().length === 1 && x.kind === 'neg' && x.status === 'exported' && /^f/.test(x.batch) && x.exportedBy === 'asha.verma@example.com' && x.approvedBy === x.exportedBy && x.exportedAt > 0, x);
    ok('…with the row that went in the file, to download it again', JSON.stringify(x.bulk) === JSON.stringify(Object.fromEntries(C.STA_BULK_COLS.filter(c => { const v = C.staBulkRow(it).row[c]; return v != null && v !== ''; }).map(c => [c, C.staBulkRow(it).row[c]]))), x.bulk);
    ok('…and its steps for PPC History: added, approved, downloaded in that file, each with who and which device', acts(x) === 'added,approved,downloaded' && x.trail[2].batch === x.batch && x.trail.every(e => e.person === 'Asha' && e.dev.id), x.trail);
    ok('the panel says where it is', /^1 row in the bulk file\. Kept in the review list, under Downloaded and done\./.test(W.said()), W.said());
    ok('…is open again, and does not offer it twice', C.pkDrawerIsOpen('sta:' + W.row.key) && C.PK_REC[id].own.every(c => c.item.pathKey !== W.row.pathKey));

    const F = mk(), fid = F.C.staDrOpen(F.row.key);
    F.refuse = true;
    await F.C.pkRun(fid, 'bulk');
    ok('the save fails: no file, nothing kept, and it says so in words', F.sheets.length === 0 && F.names.length === 0 && F.items().length === 0 && F.C.ST_RL.items.length === 0 && /^Could not write the bulk file: you don't have permission to save this OK$/.test(F.said()), F.said());
    ok('…the change is still there to send', F.C.PK_REC[fid].own.some(c => c.on && c.item.pathKey === F.row.pathKey));
    F.refuse = false;
    await F.C.pkRun(fid, 'bulk');
    ok('…and the next press sends it, with each step once', F.sheets.length === 1 && F.items().length === 1 && acts(F.items()[0]) === 'added,approved,downloaded', F.items());

    const P = mk(), pid = P.C.staDrOpen(P.row.key);
    let go; P.gate = new Promise(r => { go = r; });
    const btn = { innerHTML: 'Add to bulk file', textContent: 'Add to bulk file', disabled: false }, a = P.C.pkRun(pid, 'bulk', btn), b = P.C.pkRun(pid, 'bulk'), c = P.C.pkRun(pid, 'review');
    await settle();
    ok('while it is being saved its button says so, and is off', btn.textContent === 'Saving…' && btn.disabled === true, btn);
    go();
    await Promise.all([a, b, c]);
    ok('…then it is itself again', btn.innerHTML === 'Add to bulk file' && btn.disabled === false, btn);
    ok('two quick presses, and "Send to review" in between: one file, one change', P.sheets.length === 1 && P.items().length === 1, [P.sheets.length, P.items().length]);

    // two changes in one panel, one of them taken off by hand
    const T = mk(), tid = T.C.staDrOpen(T.row.key), own = () => T.C.PK_REC[tid].own;
    own().push(Object.assign({}, own()[0], { on: false, item: Object.assign({}, own()[0].item, { term: 'another word', key: own()[0].item.key + 'x' }) }));
    T.refuse = true;
    await T.C.pkRun(tid, 'bulk');
    ok('a save that fails leaves the ticks as the person set them', own().map(c => !!c.on).join() === 'true,false', own().map(c => c.on));
    // two files for different changes while the first is still being saved (from a panel and from the page behind it)
    T.refuse = false;
    T.gate = new Promise(r => { go = r; });
    const both = own().map(c => T.C.staFileNow([c.item], 'x'));
    await settle();
    go();
    await Promise.all(both);
    ok('a file asked for meanwhile, for another change: a file of its own, and both are kept', T.sheets.length === 2 && /plastic table runner/.test(T.sheets[0]) && !/another word/.test(T.sheets[0]) && /another word/.test(T.sheets[1]) && !/plastic table runner/.test(T.sheets[1])
      && T.items().map(x => x.term).sort().join() === 'another word,plastic table runner' && new Set(T.items().map(x => x.batch)).size === 2, [T.sheets.length, T.items().map(x => [x.term, x.batch])]);

    const N = mk({ me: { email: 'it@example.com' } }), nid = N.C.staDrOpen(N.row.key), run = N.C.pkRun(nid, 'bulk');
    await settle();
    ok('a shared login: the name is asked first', !N.S.$('ppchDlg').classList.contains('hide') && N.sheets.length === 0);
    N.C.ppchDlgClose(false);
    await run;
    ok('…no name: no file, and why', N.sheets.length === 0 && N.items().length === 0 && /^Could not write the bulk file: on a shared login Sellora needs the name of the person making the change/.test(N.said()), N.said());

    const U = mk(), uid = U.C.staDrOpen(U.row.key);
    U.C.ST_RL.where = '';
    await U.C.pkRun(uid, 'bulk');
    ok('the review list is not read yet: no file that nobody would find again', U.sheets.length === 0 && U.C.ST_RL.items.length === 0 && /^Could not write the bulk file: the review list is still being read — try again in a moment/.test(U.said()), U.said());
  }

  // Inventory Guard on its made-up account (Ridhi), with a shared list; rows: what each file holds
  const guard = o => {
    const G = IG.app(), docs = {}, W = { docs, refuse: () => false, items: () => Object.values(docs) };
    IG.fixture(G);
    G.saveErrWhy = e => e.message;
    G.run(APP('launch-file.js'));
    G.runTransaction = async (d, fn) => { const put = []; const r = await fn({ get: async ref => ({ exists: () => !!docs[ref.id], data: () => clone(docs[ref.id]) }), set: (ref, v) => put.push([ref.id, v]) }); if (W.refuse(put)) throw new Error('made up: the store is away'); put.forEach(([id, v]) => { docs[id] = Object.assign(clone(v), { id }); }); return r; };
    G.run(`FILES = []; staBulkFiles = async (pairs, tag) => { FILES.push({ tag, rows: pairs.map(p => p.row), brands: pairs.map(p => p.x.brand) }); };
      ST_RL.where = '${(o && o.where) || 'fs'}'; $('paneInvguard').classList.remove('hide'); IG.loaded = true; IG.every = true; renderInvGuard();`);
    G.run('ST_RL.items').forEach(x => { x.trail = x.trail || []; docs[x.id] = clone(x); });
    W.n0 = W.items().length;
    return Object.assign(W, { G, run: c => G.run(c), J: c => JSON.parse(G.run(`JSON.stringify(${c})`)), mine: () => W.items().filter(x => x.batch) });
  };
  const pick = (W, f) => W.run(`(l => { __l = l; return l.length; })(igTicked().filter(o => ${f}))`);

  console.log('\n== GUARD: "Download bulk file" on Inventory Guard ==');
  {
    const W = guard();
    // everything a file can hold: campaigns paused and turned on, bids, a new campaign; and product ads, which it cannot
    W.run(`Object.values(IG_M.cards).flat().forEach(c => c.rows.forEach(r => { if (!r.blocked && !r.note) IG.ticks[r.key] = true; }))`);
    pick(W, 'true');
    const old = W.J(`__l.map(o => igBulkRow(igItem('SP', o.r, o.p, o.card, 'review'))).filter(b => !b.skip).flatMap(b => b.rows || [b.row])`), can = W.J(`__l.filter(o => !igBulkRow(igItem('SP', o.r, o.p, o.card, 'review')).skip).map(o => o.r.key)`), acts0 = W.J(`[...new Set(__l.map(o => o.r.act))].sort()`);
    same('the made-up account has every kind of change', acts0, ['bid', 'create', 'enable-ad', 'pause-ad', 'pause-cp']);
    const msg = await W.run('igBulk(__l)'), F = W.J('FILES');
    ok('the file holds what it always held, line for line', F.length === 1 && F[0].tag === 'stock' && JSON.stringify(F[0].rows) === JSON.stringify(old), [F, old]);
    same('every change in it is kept, once, and nothing else', W.mine().map(x => x.key).sort(), can.slice().sort());
    ok('…as downloaded, in one file, with its steps', W.mine().every(x => x.status === 'exported' && x.batch === W.mine()[0].batch && acts(x) === 'added,approved,downloaded' && (x.bulk || x.bulkRows)), W.mine());
    ok('what a file cannot carry is left out, said, and not kept', /^\d+ rows in the bulk file · \d+ left out \(.*Ad ID.*\)\. Kept in the review list, under Downloaded and done\.$/.test(msg) && !W.mine().some(x => /-ad$/.test(x.stock.act)), msg);
    const key = W.J(`__l.find(o => o.r.act === 'pause-cp').r`);
    W.run('IG_M = null; renderInvGuard();');
    ok('on the page they are "already in the review list" now, the ones ticked by hand too', W.J(`Object.values(IG_M.cards).flat().flatMap(c => c.rows).filter(r => ${JSON.stringify(can)}.includes(r.key)).every(r => !igOn(r) && r.note === 'Already in the review list')`),
      W.J(`Object.values(IG_M.cards).flat().flatMap(c => c.rows).filter(r => ${JSON.stringify(can)}.includes(r.key) && (igOn(r) || r.note !== 'Already in the review list'))`));
    ok('PPC History counts them, and the review list shows them under Inventory Guard', W.J(`ST_RL.items.filter(x => x.batch).map(staRlPage)`).every(p => p === 'invguard') && W.J(`ST_RL.items.filter(x => x.batch).map(x => ppchStatusWord(x))`).every(t => t === 'In bulk file'));
    // the campaign's own panel: said, not ticked; ticked by hand, it goes again and is still one change
    const n = W.mine().length, cid = key.cid;
    W.run(`igDrawerOpen('cp:${cid}')`);
    ok('its details panel says so too, and does not tick it', W.J(`PK_REC['dr:ig:cp:${cid}'].own.map(c => [c.on, c.note])`).join() === 'false,Already in the review list', W.J(`PK_REC['dr:ig:cp:${cid}'].own`));
    W.run(`PK_REC['dr:ig:cp:${cid}'].own[0].on = true`);
    await W.run(`pkRun('dr:ig:cp:${cid}', 'bulk')`);
    const cp = W.items().find(x => x.key === key.key);
    ok('…sent again by hand: the file comes, and the change stays one, "downloaded again"', W.J('FILES').length === 2 && W.J('FILES[1].rows').length === 1 && W.mine().length === n && acts(cp) === 'added,approved,downloaded,downloaded-again' && cp.status === 'exported', [acts(cp), W.mine().length, n]);
  }
  {
    // from its own details panel: drawn again by itself, so the same change is not offered twice
    const W = guard(), cid = W.J(`Object.values(IG_M.cards).flat().flatMap(c => c.rows).find(r => r.act === 'pause-cp').cid`), id = `dr:ig:cp:${cid}`;
    W.run(`igDrawerOpen('cp:${cid}')`);
    same('a campaign\'s own panel offers its pause', W.J(`PK_REC['${id}'].own.map(c => c.on)`), [true]);
    await W.run(`pkRun('${id}', 'bulk')`);
    same('…after "Add to bulk file" it is said there, and not ticked', W.J(`PK_REC['${id}'].own.map(c => [c.on, c.note])`), [[false, 'Already in the review list']]);
    // a campaign paused in another page's details: no word of a pause for stock here
    const over = W.J(`(p => p && { asin: p.asin, why: p.why })(IG_M.products.find(p => p.card === 'over'))`);
    W.run(`ST_RL.items.push(Object.assign(pkStateItem('SP', { cid: 'CPX', cn: 'x', ag: '', sku: 'S', asin: '${over.asin}' }, 'pause-cp', { reason: 'overview' }), { status: 'exported' })); IG_M = null; renderInvGuard();`);
    same('a campaign that somebody paused on another page is not called a pause for stock', W.J(`(p => [p.card, p.why])(IG_M.products.find(p => p.asin === '${over.asin}'))`), ['over', over.why]);
  }
  {
    // a campaign turned on: one key, on the page (a line for each of its ads) and in every panel; and the ticks of the page
    const W = guard(), P = W.J(`(p => p && p.asin)(IG_M.products.find(p => p.card === 'ready' && !p.ads.length))`);
    W.run(`['AGX', 'AGY'].forEach(ag => ST.ag.SP.rows.push({ ag, cid: 'CPZ', a: '${P}', sku: 'S5', i: 0, c: 0, sp: 0, o: 0, s: 0, st: 'c' })); ST.pf.d.SP.end.CPZ = ''; IG_M = null; renderInvGuard();`);
    const on = () => W.J(`Object.values(IG_M.cards).flat().flatMap(c => c.rows).filter(r => r.act === 'enable-cp').map(r => [r.key, !!igOn(r), r.note])`);
    same('a paused campaign with two ads of the product: two lines, one change', on(), [['stk:enable-cp:CPZ', true, ''], ['stk:enable-cp:CPZ', true, '']]);
    // ticked by hand, then a save that fails, then one that works from the panel
    W.run(`IG.ticks['stk:enable-cp:CPZ'] = true; ST_RL.items.unshift(Object.assign(pkStateItem('SP', { cid: 'CPZ', cn: 'x', ag: 'AGX' }, 'enable-cp', { reason: 'overview' }), { id: 'w1' }));`);
    W.docs.w1 = W.J('ST_RL.items[0]');
    W.refuse = () => true;
    pick(W, `o.r.act === 'enable-cp'`);
    ok('a change that waits in the list, ticked by hand, and a save that fails: no file, and the tick stays', /^Not downloaded: /.test(await W.run('igBulk(__l)')) && W.J('FILES').length === 0 && W.run(`IG.ticks['stk:enable-cp:CPZ']`) === true && W.docs.w1.status === 'review');
    W.refuse = () => false;
    W.run(`IG_M = null; renderInvGuard(); igDrawerOpen('${P}'); (l => l.forEach(r => { r.on = r.on == null ? undefined : r.on; }))(PK.where['dr:ig:${P}'] || []);`);
    const sent = W.J(`PK.acts['dr:ig:${P}'].list().map(c => c.item.key)`);
    await W.run(`pkRun('dr:ig:${P}', 'bulk')`);
    ok('sent from its panel: the page does not tick it any more, though a person had', sent.includes('stk:enable-cp:CPZ') && W.docs.w1.status === 'exported' && on().every(r => !r[1] && r[2] === 'Already in the review list'), [sent, W.docs.w1.status, on()]);
    // what the person set in the panel stays: an action chosen for an ad, a change unticked; only what went out is unticked, and says so
    W.run(`ST_RL.items = []; IG.ticks = {}; IG_M = null; renderInvGuard(); igDrawerOpen('${P}'); (l => { l[0].pick = 'pause-cp'; l[0].on = true; l[1].on = false; })(PK.where['dr:ig:${P}'].filter(r => r.cid === 'CPZ'));`);
    await W.run(`pkRun('dr:ig:${P}', 'bulk')`);
    same('after a button the panel keeps what was chosen in it', W.J(`PK.where['dr:ig:${P}'].filter(r => r.cid === 'CPZ').map(r => [r.pick || '', r.on, r.act.note])`), [['pause-cp', false, 'Already in the review list'], ['', false, W.J(`PK.where['dr:ig:${P}'].filter(r => r.cid === 'CPZ')[1].act.note`)]]);
    W.run(`ST_RL.items.forEach(x => { x.status = 'removed'; }); IG_M = null; renderInvGuard(); PK.acts['dr:ig:${P}'].done('undo');`);
    same('…and the change can go again once it was taken back', W.J(`PK.where['dr:ig:${P}'].filter(r => r.cid === 'CPZ').map(r => [r.pick || '', r.on == null ? 'ticked' : r.on])`), [['pause-cp', 'ticked'], ['', false]]);
    // opened from the review list: closing the panel goes back there, also after a button
    W.run(`__back = 0; igDrawerOpen('${P}'); { const d = PK.dr, prev = d.o.onClose; d.o.onClose = () => { prev(); __back++; }; } PK.acts['dr:ig:${P}'].done('bulk'); pkDrawerClose();`);
    ok('closing it still goes back to where it was opened', W.run('__back') === 1);
  }
  {
    // "Both brands", the page as it opens: the button above the page holds both brands' changes
    const W = guard();
    W.run(`VI.data.stock.CPC = JSON.parse(JSON.stringify(VI.data.stock.SP)); ST.ag.CPC = JSON.parse(JSON.stringify(ST.ag.SP)); ST.ent.d.CPC = JSON.parse(JSON.stringify(ST.ent.d.SP)); ST.pf.d.CPC = JSON.parse(JSON.stringify(ST.pf.d.SP)); STS.CPC = Object.assign({}, STS.SP);
      ST_RL.items = []; IG.brand = 'ALL'; IG.ticks = {}; renderInvGuard(); __real = staBulkFiles; staBulkFiles = async (pairs, tag) => { await __real(pairs, tag); return new Set(pairs.map(p => p.x.brand)).size; };`);
    Object.keys(W.docs).forEach(k => delete W.docs[k]);
    const msg = await W.run('igBulk(igTicked())'), by = b => W.items().filter(x => x.brand === b).map(x => x.key.replace(':' + b + ':', ':')).sort();
    ok('both brands on screen: each change is kept under its own brand, and goes in that brand\'s file', by('SP').length > 0 && JSON.stringify(by('SP')) === JSON.stringify(by('CPC')) && W.items().every(x => ['SP', 'CPC'].includes(x.brand))
      && W.J('FILES[0].brands').every(b => ['SP', 'CPC'].includes(b)), [W.items().map(x => [x.brand, x.key]), W.J('FILES[0].brands')]);
    ok('…and it says there are two files', /^\d+ rows in 2 bulk files, one for each brand( · .*)?\. Kept in the review list, under Downloaded and done\.$/.test(msg), msg);
  }
  {
    // on the list already: waiting, approved, ticked as done by hand; and somebody quicker
    const W = guard();
    pick(W, `o.r.act === 'pause-cp'`);
    W.run(`__o = __l[0]; const w = igItem('SP', __o.r, __o.p, __o.card, 'review'); w.id = 'wait'; ST_RL.items.unshift(w);`);
    W.docs.wait = W.J('ST_RL.items[0]');
    const base = clone(W.docs.wait), again = async st => {
      Object.keys(W.docs).forEach(k => delete W.docs[k]);
      W.docs.wait = Object.assign(clone(base), st);
      W.run(`ST_RL.items = [${JSON.stringify(W.docs.wait)}]; FILES = [];`);
      const msg = await W.run('igBulk([__o])');
      return { msg, x: W.docs.wait, n: W.items().length, files: W.J('FILES.map(f => f.rows.length)') };
    };
    let r = await again({});
    ok('it waits in the review list: that one goes out, no second one', r.n === 1 && r.x.status === 'exported' && acts(r.x) === 'added,downloaded' && r.x.approvedBy && r.files.join() === '1' && r.x.bulk.State === 'paused', r);
    r = await again({ status: 'approved', approvedBy: 'ravi@example.com', approvedAt: 5 });
    ok('…approved by somebody: it goes out, still approved by them', r.n === 1 && r.x.status === 'exported' && r.x.approvedBy === 'ravi@example.com' && acts(r.x) === 'added,downloaded', r);
    // twice on the list, out and failed: the one that is out
    W.docs.wait2 = Object.assign(clone(base), { status: 'failed' });
    W.docs.wait = Object.assign(clone(base), { status: 'exported', batch: 'fold' });
    W.run(`ST_RL.items = ${JSON.stringify([W.docs.wait, Object.assign({ id: 'wait2' }, W.docs.wait2, { id: 'wait2' })])}; FILES = [];`);
    await W.run('igBulk([__o])');
    ok('…on the list twice: the one that is out is the one', W.docs.wait2.status === 'failed' && acts(W.docs.wait) === 'added,downloaded-again' && W.docs.wait.batch === 'fold', W.docs);
    r = await again({ status: 'failed', err: 'x' });
    ok('…Apply failed for it: it goes out in the file, still one', r.n === 1 && r.x.status === 'exported' && acts(r.x) === 'added,downloaded', r);
    r = await again({ status: 'exported', hand: 1, live: 1, exportedAt: 7, batch: 'h1', batchAt: 7 });
    ok('…ticked as done by hand: it is a downloaded one from now on', r.n === 1 && r.x.status === 'exported' && !r.x.hand && /^f/.test(r.x.batch) && r.x.exportedAt > 7 && r.x.trail[1].act === 'downloaded' && r.x.trail[1].batch === r.x.batch, r);
    // the shared list has moved on: somebody removed it a second ago, this page does not know yet
    Object.assign(W.docs.wait, base, { status: 'removed' });
    W.run(`ST_RL.items = [${JSON.stringify(base)}]; FILES = [];`);
    const msg = await W.run('igBulk([__o])');
    ok('somebody removed it meanwhile: theirs stands, no file, and why', W.docs.wait.status === 'removed' && W.J('FILES').length === 0 && msg === 'Not downloaded: someone made it removed meanwhile.', msg);
    // two that wait, and the second is taken back while the first is being saved
    Object.keys(W.docs).forEach(k => delete W.docs[k]);
    W.run(`['C1', 'C2'].forEach(c => { ST.pf.d.SP.end[c] = ''; }); ST_RL.items = ['C1', 'C2'].map(c => Object.assign(pkStateItem('SP', { cid: c, cn: c }, 'pause-cp', { reason: 'stock' }), { id: c })); FILES = []; __two = ['C1', 'C2'].map(c => pkStateItem('SP', { cid: c, cn: c }, 'pause-cp', { reason: 'stock' }));`);
    W.J('ST_RL.items').forEach(x => { W.docs[x.id] = x; });
    W.refuse = () => { W.docs.C2.status = 'removed'; W.run(`ST_RL.items.find(x => x.id === 'C2').status = 'removed'`); return false; };
    const back = await W.run(`staFileNow(__two, 'stock')`);
    W.refuse = () => false;
    ok('one taken back while the file is being saved: not in the file, and it stays taken back', W.docs.C1.status === 'exported' && W.docs.C2.status === 'removed' && W.J('FILES[0].rows').map(r => r['Campaign ID']).join() === 'C1' && /1 left out/.test(back), [back, W.docs.C2.status, W.J('FILES')]);
    // one row twice in one press (a panel lists a campaign once for each of its ad groups): the file as before, one change
    Object.keys(W.docs).forEach(k => delete W.docs[k]);
    W.run('ST_RL.items = []; FILES = [];');
    await W.run(`pkBulkItems([1, 2].map(() => pkStateItem('SP', { cid: 'CP1', cn: 'x', ag: 'AG1' }, 'enable-cp', { reason: 'overview' })), 'overview')`);
    ok('the same campaign twice in one press: one change', W.items().length === 1 && W.J('FILES[0].rows').length === 2 && W.items()[0].reason === 'overview' && W.J('FILES[0].tag') === 'overview', W.items());
    // a change of state in a panel's "Where it runs": out in a file, it is not ticked again; one that only waits is, as before
    const row = `[{ cid: 'CP1', cn: 'x', ag: 'AG1', agn: 'g', own: { label: 'Product ad', st: '' }, w: null, d7: null, act: { act: 'enable-cp', now: 'Campaign paused', after: 'Campaign enabled', opts: ['none', 'enable-cp'] } }]`;
    const ticks = () => W.J(`(pkRecOpen({ key: 't', brand: 'SP', reason: 'overview', title: 't', sub: '', why: '', rows: ${row} }), [pkWhereTicked('dr:t').length, (PK.where['dr:t'][0].act.note || '')])`);
    same('a panel does not tick a change of state that is out in a file, and says why', ticks(), [0, 'Already in the review list']);
    W.run(`ST_RL.items[0].status = 'done'`);
    same('…once that is done, a new one is ticked as ever', ticks(), [1, '']);
  }
  {
    // 400 changes: saved 150 at a time, and the store goes away after the first 150
    const W = guard();
    W.run(`__m = Array.from({ length: 400 }, (_, i) => pkStateItem('SP', { cid: 'C' + i, cn: 'Camp ' + i }, 'pause-cp', { reason: 'stock' })); __m.forEach(x => { ST.pf.d.SP.end[x.cid] = ''; }); ST_RL.items = []; FILES = [];`);
    Object.keys(W.docs).forEach(k => delete W.docs[k]);
    let saves = 0;
    W.refuse = () => ++saves > 1;
    const msg = await W.run(`staFileNow(__m, 'stock')`);
    ok('a save that fails half way: the file holds the 150 that are kept, no other', W.items().length === 150 && W.J('FILES[0].rows').length === 150 && W.J('FILES[0].rows').every((r, i) => r['Campaign ID'] === 'C' + i) && W.run('ST_RL.items.length') === 150, [W.items().length, W.J('FILES').length]);
    ok('…and it says how many were left out, and why', /^150 rows in the bulk file · 250 left out \(Pause campaign Camp \d+: made up: the store is away; .*…\)\./.test(msg), msg);
    W.refuse = () => false;
    const more = await W.run(`staFileNow(__m, 'stock')`);
    ok('…the next press brings all 400, and every change is there once', /^400 rows in the bulk file\./.test(more) && W.items().length === 400 && new Set(W.items().map(x => x.key)).size === 400 && new Set(W.items().map(x => x.id)).size === 400, [more, W.items().length]);
    // the file itself cannot be made: the changes are kept, and the way to the file is said
    W.run(`ST_RL.items = []; staBulkFiles = async () => { throw new Error('out of memory'); };`);
    ok('the file cannot be made: said, with the way to get it', (await W.run(`staFileNow(__m.slice(0, 1), 'stock')`)) === 'The file could not be made (out of memory). Its changes are in the review list, under Downloaded and done: use Download again there.');
  }
  {
    // the shared list could not be read: kept in this browser, as every other change then
    const W = guard({ where: 'local' });
    pick(W, `o.r.act === 'pause-cp'`);
    const msg = await W.run('igBulk(__l.slice(0, 1))');
    ok('no shared list: kept in this browser, and said', /^1 row in the bulk file\. Kept in the review list \(in this browser only\), under Downloaded and done\.$/.test(msg) && JSON.parse(W.G.store.staReview).some(x => x.status === 'exported' && x.stock.act === 'pause-cp') && W.J('FILES').length === 1, msg);
    W.run(`ST_RL.items = []; localStorage.setItem = () => { throw new Error('full'); }; FILES = [];`);
    const no = await W.run('igBulk(__l.slice(0, 1))');
    ok('…the browser would not store it: no file, and nothing shown as if it were kept', no === 'Not downloaded: this browser would not store it.' && W.J('FILES').length === 0 && W.run('ST_RL.items.length') === 0, [no, W.J('ST_RL.items')]);
    W.run(`ST_RL.items = [Object.assign(igItem('SP', __l[0].r, __l[0].p, __l[0].card, 'review'), { id: 'w' })];`);
    const no2 = await W.run('igBulk(__l.slice(0, 1))');
    ok('…nor one that waited there: it waits still', no2 === 'Not downloaded: this browser would not store it.' && W.J('FILES').length === 0 && W.J('ST_RL.items.map(x => [x.id, x.status, x.batch || 0, x.trail.length])').join() === 'w,review,0,1', [no2, W.J('ST_RL.items')]);
  }

  console.log('\n== SEEN and UNDO: Amazon\'s record, for what Inventory Guard sends ==');
  {
    const W = guard(), put = code => W.run(`(D => { ${code} })(ST.ent.d.SP); for (const k in STA_ENTX) delete STA_ENTX[k];`), one = k => W.items().find(x => x.batch && x.stock.act === k);
    W.run(`Object.values(IG_M.cards).flat().forEach(c => c.rows.forEach(r => { if (!r.blocked && !r.note) IG.ticks[r.key] = true; }))`);
    pick(W, `['pause-cp', 'bid', 'create'].includes(o.r.act)`);
    W.run(`__l = ['pause-cp', 'bid', 'create'].map(a => __l.find(o => o.r.act === a))`);
    await W.run('igBulk(__l)');
    const cp = one('pause-cp'), bid = one('bid'), mk = one('create'), batch = cp.batch, st = () => ['pause-cp', 'bid', 'create'].map(k => one(k).status).join();
    ok('sent: a campaign paused, a bid, a new campaign', !!cp && !!bid && !!mk && W.mine().length === 3, W.mine());
    await W.run('staRlSeen()');
    same('Amazon\'s record as before: all three are on their way', st(), 'exported,exported,exported');
    W.run('FILES = []');
    await W.run(`staUndoBatch('${batch}')`);
    ok('…and there is nothing to undo yet', W.J('FILES').length === 0 && /Nothing to undo — .*not seen at Amazon/.test(W.G.els.stRlSel.innerHTML), W.G.els.stRlSel.innerHTML);
    put(`D.cp['${cp.cid}'][1] = 'PAUSED';`);
    await W.run('staRlSeen()');
    same('the campaign is paused there: seen, the others wait', st(), 'done,exported,exported');
    ok('…by Amazon\'s record, not a person', cp.id && one('pause-cp').trail[3].act === 'seen-at-amazon' && one('pause-cp').trail[3].sys === true && one('pause-cp').doneAt > 0, one('pause-cp').trail);
    put(`D.kw.find(k => k[0] === '${bid.stock.bid.id}')[5] = ${bid.stock.bid.to - 0.02};`);
    await W.run('staRlSeen()');
    ok('another bid there is not this one', one('bid').status === 'exported');
    put(`D.kw.find(k => k[0] === '${bid.stock.bid.id}')[5] = ${bid.stock.bid.to}; D.cp.CP99 = ['${mk.stock.create.name}', 'ENABLED', 10, '', 0, 0, 0, 'AUTO', 0]; ST.pf.d.SP.end.CP99 = '';`);
    await W.run('staRlSeen()');
    same('the bid and the new campaign: seen too', st(), 'done,done,done');
    W.run('IG_M = null; renderInvGuard();');
    const b = () => W.J(`Object.values(IG_M.cards).flat().flatMap(c => c.rows).filter(r => r.key === '${bid.key}').map(r => [r.tick, r.note])`);
    ok('a bid that was just changed is left alone for 14 days, as Search Term Analysis does: not ticked again, and why', b().length === 1 && b()[0][0] === false && /^Bid changed \d+ \w+, wait 14 days$/.test(b()[0][1]), b());
    W.run(`ST_RL.items.find(x => x.key === '${bid.key}').doneAt -= 15 * 864e5; IG_M = null; renderInvGuard();`);
    same('…after them it can be suggested again', b(), [[true, '']]);
    // Undo this file: the three put back
    await W.run(`staUndoBatch('${batch}')`);
    const F = W.J('FILES[0]'), row = id => F.rows.find(r => r['Campaign ID'] === id);
    ok('"Undo this file": the campaign on again, the old bid, the new campaign paused', F.tag === 'UNDO' && F.rows.length === 3 && row(cp.cid).State === 'enabled' && row(cp.cid).Entity === 'Campaign' && row(bid.cid).Bid === bid.stock.bid.from && row(bid.cid)['Keyword ID'] === bid.stock.bid.id
      && row('CP99').State === 'paused' && row('CP99').Operation === 'Update', F);
    same('…and they say so', st(), 'undone,undone,undone');
    same('a campaign turned on is paused again, a product ad still cannot go in a file, a bid with no old one on record is left out', W.J(`[{ act: 'enable-cp' }, { act: 'pause-ad' }, { act: 'bid', bid: { to: 1, id: 'k' } }].map(s => staUndoRow({ kind: 'stock', brand: 'SP', cid: 'CP1', stock: s })).map(u => u.row ? u.row.State : /Ad ID|no undo/.test(u.skip) ? 'no' : u.skip)`),
      ['paused', 'no', 'the old bid is not on record']);
    // Download again, days later: a new campaign cannot start on a past day
    W.run(`FILES = []; ST_RL.items.find(x => x.batch === '${batch}' && x.stock.create).bulkRows[0]['Start Date'] = '20200101';`);
    await W.run(`staRedownload('${batch}')`);
    ok('"Download again": the same rows, the new campaign\'s first day today', W.J('FILES[0].rows').length === 5 && W.J('FILES[0].rows').find(r => r['Start Date'])['Start Date'] === W.run(`sdToday().replace(/-/g, '')`), W.J('FILES[0].rows'));
    // one downloaded long before Sellora could tell: it counts from its own days. One of these days that was uploaded late: from the day it is seen
    W.run(`ST_RL.items = [['old', Date.UTC(2026, 10, 1)], ['late', Date.UTC(2027, 1, 1)]].map(([id, exportedAt]) => Object.assign(${JSON.stringify(cp)}, { id, status: 'exported', exportedAt })); __was = __now; __now = Date.UTC(2027, 1, 17);`);
    W.J('ST_RL.items').forEach(x => { W.docs[x.id] = x; });
    await W.run('staRlSeen()');
    W.run('__now = __was');
    ok('one from long before is done on its own days, not today', W.docs.old.status === 'done' && W.docs.old.doneAt === W.docs.old.exportedAt + DAY, W.docs.old);
    ok('…one that was uploaded 16 days after its download, from the day it is seen', W.docs.late.status === 'done' && W.docs.late.doneAt === Date.UTC(2027, 1, 17), W.docs.late);
  }

  console.log('\n== ONCE: the same change in Amazon\'s own record of changes ==');
  {
    const W = guard();
    W.run(APP('amz-changes-calc.js'));
    W.run(`Object.values(IG_M.cards).flat().forEach(c => c.rows.forEach(r => { if (!r.blocked && !r.note) IG.ticks[r.key] = true; }))`);
    pick(W, `['pause-cp', 'bid', 'create'].includes(o.r.act)`);
    W.run(`__l = ['pause-cp', 'bid', 'create'].map(a => __l.find(o => o.r.act === a))`);
    await W.run('igBulk(__l)');
    W.run('IG_M = null; renderInvGuard();');
    const [cp, bid, mk] = ['pause-cp', 'bid', 'create'].map(k => W.mine().find(x => x.stock.act === k));
    // Amazon's rows, an hour after the download: [seconds, thing, change, campaign, ad group, id, words, from, to]; and one that Sellora did not make
    const t = Math.round(cp.exportedAt / 1000) + 3600, b = bid.stock.bid;
    const e = [[t, 'cp', 'st', cp.cid, '', cp.cid, '', 'ENABLED', 'PAUSED'], [t, 'kw', 'bid', bid.cid, bid.ag, b.id, `${b.kw}|E`, b.from, b.to], [t, 'cp', 'new', 'CP99', '', 'CP99', '', '', ''], [t, 'cp', 'bud', 'CP6', '', 'CP6', '', 20, 25]];
    const j = W.J(`(r => ({ n: r.n, items: r.items }))(achJoin({ own: ST_RL.items.filter(x => x.batch), packs: { SP: { cp: { CP99: ${JSON.stringify(mk.stock.create.name)} }, ag: {}, e: ${JSON.stringify(e)} } }, from: 0, now: ${(t + 60) * 1000}, trailOf: ppchTrailOf }))`);
    same('three changes sent from here and made at Amazon: three lines, and one more for what Amazon shows and Sellora did not send', [j.items.length, j.n, j.items.filter(x => !x.ach).map(x => x.status)], [4, 1, ['done', 'done', 'done']]);
    ok('…each of the three with Amazon\'s step at its end', j.items.filter(x => !x.ach).every(x => x.trail[x.trail.length - 1].act === 'in-amazon-history'), j.items.map(x => (x.trail || []).map(s => s.act)));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL ' + (e && e.stack)); process.exit(1); });
