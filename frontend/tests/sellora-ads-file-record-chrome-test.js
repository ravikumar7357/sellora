/* OUR OWN TEST (never touched by the sync): a bulk file made at once keeps its record (26 Dec 2026), in a real browser (headless Chrome) with real clicks. The stand-ins are in
 * tests/sellora-ads-harness.js: the page as the Sellora build makes it, a stand-in backend, an in-memory Firebase; every outside address is blocked, and no file is really saved.
 *   (a) Search Term Analysis, a row's details, "Add to bulk file": the file comes, the panel says where the change is, the review list has it under Downloaded and done with Download
 *       again and Undo this file, PPC History has its line and its three steps; on a phone the words are whole;
 *   (b) a save that fails: no file, and it says so;
 *   (c) Inventory Guard, "Download bulk file" with both brands on screen: a file for each brand, the same record, and a campaign's own panel does not tick it again.
 * What is kept, change by change, and what Amazon's record then shows: ads-file-record-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-file-record-chrome-test.js */
'use strict';
const { canRun, start, sleep } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, click, key, size, theme, shot, errs, MODE, txt } = H;
  const J = async code => JSON.parse(await Hm(`JSON.stringify(${code})`));
  // the files that the page hands to the browser, by name
  const watch = () => ev(`(() => { if (window.__FILES) return; window.__FILES = []; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__FILES.push(this.download); else c.call(this); }; })()`);
  const files = () => ev('window.__FILES');
  const kept = () => J(`ST_RL.items.filter(x => x.batch).map(x => ({ id: x.id, kind: x.kind, status: x.status, batch: x.batch, acts: x.trail.map(e => e.act) }))`);
  const said = want => until(`${want}.test((document.getElementById('pkToast') || {}).innerText || '')`, 8000, 'the words after it').catch(() => { /* said below */ });
  // whole on the screen: the message line, and nothing wider than the page
  const whole = sel => ev(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(), W = document.documentElement; return r.width > 0 && r.left >= 0 && r.right <= W.clientWidth && r.bottom <= innerHeight && W.scrollWidth <= W.clientWidth + 1; })()`);
  // the details of a search term whose change can go in a file: opened by its own button
  const details = async () => {
    await open('st', 15000);
    await watch();
    await Hm(`ST_VIEW = 'burn'; ST_SUB = 'term'; renderSt(); 1`);
    await until(`!!document.querySelector('#stTable [data-stdr]')`, 20000, 'a row with Details');
    const n = await ev(`document.querySelectorAll('#stTable [data-stdr]').length`);
    for (let i = 0; i < n; i++) {
      await ev(`document.querySelectorAll('#stTable [data-stdr]')[${i}].click()`);
      await until(`!document.getElementById('pkDrawer').classList.contains('hide')`, 5000, 'the details panel');
      await sleep(250);
      if (await ev(`!!document.querySelector('#pkDrawer [data-pkact="bulk"]:not(:disabled)')`)) return;
      await key('Escape');
      await sleep(150);
    }
    throw new Error('no row here has a change that a file can carry');
  };

  console.log('== (a) "Add to bulk file" in a details panel ==');
  await H.fresh();
  await details();
  await click('#pkDrawer [data-pkact="bulk"]');
  await said('/rows? in the bulk file/');
  const t1 = await txt('#pkToast span'), k1 = await kept(), f1 = await files();
  ok('one file, and its changes are kept as downloaded, with their steps', f1.length === 1 && /^sellora-bulk-search terms-Ridhi-|^sellora-bulk-search terms-Cotton/.test(f1[0]) && k1.length > 0 && k1.every(x => x.status === 'exported' && x.acts.join() === 'added,approved,downloaded'), [f1, k1]);
  ok('…in the shared store', await ev(`[...window.__FB.STORE].filter(([p, v]) => p.startsWith('adsActions/') && v.status === 'exported').length`) === k1.length);
  ok('the panel says where they are', /^\d+ rows? in the bulk file\. Kept in the review list, under Downloaded and done\.$/.test(t1), t1);
  await sleep(300);
  ok('…and stays open, without offering them again', await ev(`!document.getElementById('pkDrawer').classList.contains('hide')`) && await Hm(`Object.values(PK_REC).every(R => !R.own.some(c => c.on && ST_RL.items.some(x => x.batch && x.kind === c.item.kind && x.key === c.item.key && x.cid === c.item.cid)))`));
  await shot('file-record-panel');
  await size(390, 844, true);
  await sleep(500);
  await Hm(`pkMsg(${JSON.stringify(t1)}); 1`);
  await sleep(300);
  ok('on a phone the words are whole', await whole('#pkToast'));
  await shot('file-record-panel-phone');
  await size(1440, 900);
  await sleep(300);
  await key('Escape');
  await Hm(`staRlOpen('all'); 1`);
  await until(`!document.getElementById('stRl').classList.contains('hide')`, 8000, 'the review list');
  await click('#stRlSeg [data-r="done"]');
  await sleep(300);
  const list = await ev(`document.getElementById('stRlTable').innerText`);
  ok('the review list has them under Downloaded and done, as one file, with Download again and Undo this file', /Bulk file · /.test(list) && /In bulk file/.test(list) && /Download again/.test(list) && /Undo this file/.test(list), list.slice(0, 500));
  await shot('file-record-review-list');
  await click(`#stRlTable [data-rlredl="${k1[0].batch}"]`);
  await until('window.__FILES.length === 2', 8000, 'the file again').catch(() => { /* said below */ });
  ok('…Download again brings the file, and is one step more, not a second change', (await files()).length === 2 && (await kept()).length === k1.length && (await kept()).every(x => x.acts[3] === 'downloaded-again'), [await files(), await kept()]);
  await Hm('staRlClose(); 1');
  await open('ppch', 9000);
  const hist = await ev(`document.getElementById('panePpch').innerText`);
  ok('PPC History has their lines', new RegExp(`In bulk file`).test(hist) && /Negative|negative|bid|Pause/.test(hist), hist.slice(0, 600));
  await shot('file-record-history');

  console.log('\n== (b) a save that fails ==');
  await H.fresh();
  await details();
  await Hm(`staRlSaveMany = async () => { throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); }; 1`);
  await click('#pkDrawer [data-pkact="bulk"]');
  await said('/Could not write/');
  const t2 = await txt('#pkToast span');
  ok('no file, nothing kept, and it says why', (await files()).length === 0 && (await kept()).length === 0 && t2 === "Could not write the bulk file: you don't have permission to save this", [t2, await files()]);
  ok('…in the colour of what went wrong, whole, light and dark', await ev(`document.getElementById('pkToast').classList.contains('pk-bad')`) && await whole('#pkToast'));
  await theme('dark');
  const pale = (await H.measure('#pkToast')).filter(x => x.ratio != null && x.ratio < x.need).map(x => [x.text, x.ratio, x.need]);
  await shot('file-record-failed-dark');
  await theme('light');
  ok('…readable', !pale.length, pale);

  console.log('\n== (c) "Download bulk file" on Inventory Guard, as the page opens: both brands ==');
  const at = new Date().toISOString(), none = { 'RUN-01': [0, 0], 'NAP-01': [0, 0], 'MAT-01': [0, 0], 'CPC-NAVY-18': [0, 0], 'CPC-OLIVE-18': [0, 0] };
  // (a: which product each SKU is, as Listing Health saves it)
  MODE.store = { 'stock/SP': { m: { 'RUN-01': 0, 'NAP-01': 9000, 'MAT-01': 900 }, rsv: none, at, a: { 'RUN-01': 'B0RUNNER01', 'NAP-01': 'B0NAPKIN01', 'MAT-01': 'B0MAT00001' } },
    'stock/CPC': { m: { 'CPC-NAVY-18': 0, 'CPC-OLIVE-18': 900 }, rsv: none, at, a: { 'CPC-NAVY-18': 'B0CPCNAVY1', 'CPC-OLIVE-18': 'B0CPCOLIV1' } } };
  await H.fresh();
  await H.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__STOCK_TIME = true;' });
  await open('invguard', 20000);
  await watch();
  // a campaign of each brand whose only product is out of stock: ticked by the page itself (a third one, a launch, is not)
  await until(`window.__H("IG.brand === 'ALL' && !!IG_M && !!IG_M.cards && igTicked().filter(o => o.r.act === 'pause-cp').length === 2 && ST_RL.where === 'fs'")`, 30000, 'both brands\' stock and ads');
  await H.settle();
  await click('#igBulkBtn');
  await until(`/bulk file.*Kept|Not downloaded/.test(document.getElementById('igSel').innerText)`, 9000, 'what it says after it').catch(() => { /* said below */ });
  const t3 = await ev(`document.getElementById('igSel').innerText`), k3 = await J(`ST_RL.items.filter(x => x.batch).map(x => [x.brand, x.cid, x.stock.act, x.status]).sort()`), f3 = await files();
  ok('a file for each brand', f3.length === 2 && /Ridhi/.test(f3[0]) && /Cotton-Print-Club/.test(f3[1]), f3);
  ok('…each change kept as downloaded, under its own brand', JSON.stringify(k3) === JSON.stringify([['CPC', 'c1p', 'pause-cp', 'exported'], ['SP', 'c1', 'pause-cp', 'exported']]), k3);
  ok('…and the page says so', /2 rows in 2 bulk files, one for each brand.*Kept in the review list, under Downloaded and done\./.test(t3), t3);
  await shot('file-record-inventory-guard');
  await size(390, 844, true);
  await sleep(500);
  ok('…whole on a phone', await ev(`(() => { const r = document.getElementById('igSel').getBoundingClientRect(), W = document.documentElement; return r.left >= 0 && r.right <= W.clientWidth + 1 && W.scrollWidth <= W.clientWidth + 1; })()`));
  await shot('file-record-inventory-guard-phone');
  await size(1440, 900);
  await Hm(`IG.brand = 'SP'; renderInvGuard(); igDrawerOpen('cp:c1'); 1`);
  await sleep(300);
  ok('the campaign\'s own panel says it is in the review list, and does not tick it', await ev(`(d => /Already in the review list/.test(d.innerText) && !d.querySelector('input[data-pkown]').checked)(document.getElementById('pkDrawer'))`), await txt('#pkDrawer .pk-own'));
  await shot('file-record-inventory-guard-panel');

  ok('no error in the page\'s console', errs.length === 0, errs.slice(0, 3));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL ' + String((e && e.stack) || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
