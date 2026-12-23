/* OUR OWN TEST (UI 4, 17 Dec 2026): the page fixes in a real browser (headless Chrome), with real clicks.
 * The stand-ins are tests/sellora-variation-harness.js's: the page as the Sellora build makes it (its PPC layout included) without
 * the backend switch, on 127.0.0.1, with a stand-in backend and an in-memory Firebase (one admin test account); every outside
 * address is blocked, nothing is saved. (The look PR brings tests/sellora-ads-harness.js with made-up ads caches; once it is in,
 * these checks can move onto it.)
 * What it checks: a link opened straight (#ppcn, #st?brand=SP) shows the right page with its filters; the menu items are real
 * links — a plain click opens the screen here as one Back step, Ctrl and middle click open it in a new tab and leave this one
 * alone; Product Performance shows the table right under its six boxes (no By brand or Periods cards), then What moved, folded.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-page-fixes-chrome-test.js */
'use strict';
const { canRun, start, sleep } = require('./sellora-variation-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 400) : '')); } };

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
  const { BASE, LOG, errs, blocked, send, ev, until, txt, click, signedIn, fresh } = H;
  const shown = id => ev(`!document.getElementById(${JSON.stringify(id)}).classList.contains('hide')`);
  const open = async hash => { await send('Page.navigate', { url: 'about:blank' }); await sleep(200); await send('Page.navigate', { url: BASE + '/' + hash }); await signedIn(); await sleep(400); };
  const pages = async () => ((await send('Target.getTargets')).result || { targetInfos: [] }).targetInfos.filter(t => t.type === 'page').map(t => t.url);
  const writes0 = () => ev('window.__FB.writes.filter(p => !/^(history[/](lsync_state|adstoday|tasknames)$|bsrweeks[/])/.test(p)).length');   // not what the page keeps by itself on a timer, in the middle of this check: the Listing sync's record (core/auth.js), Today's list, the Action Tracker's names list, the daily BSR snapshot (30 seconds after opening)
  // UI 6 (the sidebar): the module of the screen on view is already open, and a click on an open module's heading shuts it —
  // so the Advertising module is clicked open only when it is shut
  const openAds = async () => { if (!(await ev(`document.getElementById('grpAds').classList.contains('open')`))) await click('#grpAds'); await sleep(450); };
  // Advertising's four groups are drop-downs on its own pages: the one with this screen, opened when it is shut
  const openGroup = async tab => { if (await ev(`!!document.querySelector('.navcol.sx-shut #${tab}')`)) await click(`#secAds .navcol:has(#${tab}) .navcol-h`); await sleep(300); };

  await fresh();
  console.log('== a link opened straight shows the right page ==');
  await open('#ppcn');
  await until(`!document.getElementById('panePpcn').classList.contains('hide')`, 15000, 'Product Performance shown');
  ok('#ppcn: Product Performance, its title, the address kept', (await txt('#pageTitle')) === 'Product Performance' && (await ev('location.hash')) === '#ppcn', await txt('#pageTitle'));
  // the page writes its own weekly record a moment after it opens: counted before that was in, the last check here failed now and then
  await until(`window.__FB.writes.includes('audit/weekly')`, 15000, 'the weekly record the page writes itself');
  const w0 = await writes0();
  await open('#st?brand=SP');
  await until(`!document.getElementById('paneSt').classList.contains('hide')`, 15000, 'Search Term Analysis shown');
  await sleep(600);
  ok('#st?brand=SP: Search Term Analysis on Ridhi (the filter from the address)', (await txt('#pageTitle')) === 'Search Term Analysis' && (await ev(`document.getElementById('stBrand').value`)) === 'SP',
    await ev(`document.getElementById('stBrand').value + ' ' + location.hash`));

  console.log('== the menu: real links ==');
  await open('#trends');
  ok('every menu item is a link with its screen\'s address', await ev(`[...document.querySelectorAll('.navsec .nav, #tabDash')].every(a => a.tagName === 'A' && a.getAttribute('href') === '#' + (a.id === 'tabPlaudit' ? 'parents' : a.id.slice(3, 4).toLowerCase() + a.id.slice(4)))`));
  ok('…and a tab this account may not open stays hidden (Keywords, Analytics, PPC & Organic, By Amazon Link)', await ev(`['tabKw', 'tabBa', 'tabWeekly', 'tabLink'].every(id => document.getElementById(id).classList.contains('hide') && !document.getElementById(id).getClientRects().length)`));
  const h0 = await ev('history.length');
  await openAds();
  await click('#tabPpcn');
  await until(`!document.getElementById('panePpcn').classList.contains('hide')`, 10000, 'Product Performance after the click');
  ok('a plain click opens the screen here: #ppcn, one more history entry (not two)', (await ev('location.hash')) === '#ppcn' && (await ev('history.length')) === h0 + 1, `${await ev('location.hash')} ${h0} → ${await ev('history.length')}`);
  await ev('history.back()');
  await until(`!document.getElementById('paneTrends').classList.contains('hide')`, 10000, 'Overview after Back');
  ok('…one Back goes back to Overview', (await ev('location.hash')) === '#trends');

  const before = (await pages()).length;
  await openAds();
  await openGroup('tabPlc');
  const b = await ev(`(() => { const r = document.getElementById('tabPlc').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const mod = process.platform === 'darwin' ? 4 : 2;   // Cmd on a Mac, Ctrl elsewhere
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1, modifiers: mod });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1, modifiers: mod });
  await sleep(1500);
  ok('Ctrl-click: this tab stays on Overview', (await ev('location.hash')) === '#trends' && await shown('paneTrends'), await ev('location.hash'));
  const after = await pages();
  ok('…and the browser opens Placement in a new tab (#plc; the table may add its sort to the address)', after.length === before + 1 && after.some(u => /#plc($|\?)/.test(u)), JSON.stringify(after));
  await openAds();
  await openGroup('tabSt');
  const m = await ev(`(() => { const r = document.getElementById('tabSt').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: m.x, y: m.y, button: 'middle', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: m.x, y: m.y, button: 'middle', clickCount: 1 });
  await sleep(1500);
  const after2 = await pages();
  ok('a middle click: a new tab too (#st), this one unchanged', (await ev('location.hash')) === '#trends' && after2.some(u => /#st($|\?)/.test(u)), JSON.stringify(after2));

  console.log('== Product Performance: the six boxes first, the table right under them (23 Dec 2026) ==');
  await open('#ppcn');
  await until(`!!document.querySelector('#panePpcn .px-tcard')`, 20000, 'the table card');
  await sleep(800);
  const order = await ev(`(() => { const p = document.getElementById('panePpcn'), q = s => p.querySelector(s);
    const at = e => e ? [...p.querySelectorAll('*')].indexOf(e) : -1;
    return { bar: at(q('.px-toolbar')), table: at(q('.px-tcard')), dates: at(q('.px-toolbar > .sx-dates')), boxes: at(q('.px-boxes')), end: at(q('.px-end')), old: p.querySelectorAll('#pxSum, .px-bcard, .px-pcard').length, words: /By brand|Periods/.test(p.textContent) }; })()`);
  ok('the bar with the dates in it, then the six boxes, then the table', order.bar >= 0 && order.dates > order.bar && order.boxes > order.dates && order.table > order.boxes && (order.end < 0 || order.end > order.table), JSON.stringify(order));
  ok('…the By brand and Periods cards, and the Summary fold that held them, are gone', order.old === 0 && !order.words, JSON.stringify(order));

  console.log('== Product Performance: "What moved" is a folded card of its own under the table, the dates theirs (22 Dec 2026) ==');
  // it used to be hidden with the dates' row and to open with it, at the same place on the screen and over it
  const shut = await ev(`(() => { const p = document.getElementById('panePpcn'), c = p.querySelector('#pxMoved'), t = p.querySelector('.px-tcard'); return c ? { open: c.open, under: !!(t.compareDocumentPosition(c) & 4), title: c.querySelector('summary').textContent.replace(/\\s+/g, ' ').trim(), rows: c.querySelectorAll('tbody tr').length } : null; })()`);
  ok('"What moved" is under the table, folded, saying its week and how many products it holds', !!shut && !shut.open && shut.under && !shut.rows && /^What moved.* against the week before · (\d+ products? fell 30%\+ or ran ACoS 60%\+|nothing fell 30%\+)$/.test(shut.title), JSON.stringify(shut));
  await click('#pxMoved > summary');
  await until(`!!document.querySelector('#panePpcn #pxMoved[open] > .px-hbar')`, 5000, 'What moved, open');
  await sleep(300);
  const moved = await ev(`(() => { const p = document.getElementById('panePpcn'), h = p.querySelector('.px-alerts > .px-hbar'), d = p.querySelector('.px-toolbar > .sx-dates'), c = p.querySelector('.px-alerts');
    if (!h || !d) return { h: !!h, d: !!d };
    h.scrollIntoView({ block: 'center' });
    const r = h.getBoundingClientRect(), k = c.getBoundingClientRect(), s = getComputedStyle(h), t = document.elementFromPoint(r.left + r.width / 2, r.top + 14);
    return { pos: s.position, shown: h.getClientRects().length > 0, title: c.querySelector('summary').textContent.replace(/\\s+/g, ' ').trim().slice(0, 60), weeks: h.querySelectorAll('[aria-label="Week"] button').length, inCard: r.top >= k.top - 1 && r.bottom <= k.bottom + 1 && r.left >= k.left - 1 && r.right <= k.right + 1, own: !!t && h.contains(t), apart: p.querySelectorAll('.px-dchips').length === 1 && !h.contains(d) }; })()`);
  ok('…a click opens it: its title and its week buttons in its own card, over nothing', moved.shown && moved.weeks > 1 && moved.inCard && moved.own && moved.apart && !['fixed', 'absolute'].includes(moved.pos) && /What moved/.test(moved.title), JSON.stringify(moved));
  await open('#ppcn');
  await until(`!!document.querySelector('#panePpcn #pxMoved')`, 20000, 'What moved again');
  ok('…and stays open after a reload (remembered in this browser)', (await ev(`document.getElementById('pxMoved').open`)) === true && (await ev(`localStorage.getItem('pxMovedOpen')`)) === '1');
  await ev('window.scrollTo(0, 0)');

  console.log('== nothing saved, nothing outside ==');
  ok('no write to the database from any of this', (await writes0()) === w0 || (await writes0()) === 0, await writes0());
  ok('no change sent to the backend (reads only)', !LOG.some(x => x.method === 'POST' && x.body && /save|apply|send|upload/i.test(JSON.stringify(x.body).slice(0, 200))), JSON.stringify(LOG.filter(x => x.method === 'POST').slice(0, 3)));
  ok('no page error', !errs.length, errs.join(' | '));
  ok('every outside address blocked', blocked.every(u => !/^http:\/\/127\.0\.0\.1/.test(u)));
})().catch(e => { fail++; console.log('  FAIL ' + (e && e.stack || e)); }).finally(() => {
  try { if (H) H.stop(); } catch { /* gone */ }
  console.log(`\n${pass} passed, ${fail} failed`);
  setTimeout(() => process.exit(fail ? 1 : 0), 400);
});
