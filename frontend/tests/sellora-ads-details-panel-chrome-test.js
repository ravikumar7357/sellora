/* OUR OWN TEST (never touched by the sync): the details panel of the Advertising pages, and the locked "Apply to Amazon" in it (26 Dec 2026), in a real
 * browser (headless Chrome) with real clicks. The stand-ins are in tests/sellora-ads-harness.js: the page as the Sellora build makes it (the PPC layout on)
 * with a stand-in backend and an in-memory Firebase; every outside address is blocked.
 *   (a) on every page with "Details", the panel's name, its line and its Close button can be seen whole and pressed: a wide window, a small one with the left
 *       menu open and folded, a phone; the page at its top and scrolled. (Until 26 Dec the page's top bar lay over them, and the open menu in a small window.)
 *   (b) what opens over a page still does: the left menu of a phone, the box that confirms an Apply, the message line, the "why" pop-up;
 *   (c) while Sellora cannot change ads at Amazon, "Apply to Amazon" shows in its place everywhere, shut and with its lock, with why in a few plain words, on a
 *       phone too; it cannot be pressed, and nothing here sends a change to Amazon.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-details-panel-chrome-test.js */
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

const J = JSON.stringify;
const STOCK = { 'stock/SP': { m: { 'RUN-01': 0, 'NAP-01': 50, 'MAT-01': 4000 }, n: 3 }, 'stock/CPC': { m: { 'CPC-NAVY-18': 0, 'CPC-OLIVE-18': 20 }, n: 2 } };
const PLAIN = "Apply is locked: Sellora can't change ads at Amazon yet. Use Send to review for now.";
// Is each of these whole on the screen, with nothing over it? Five points of each are looked up (its corners and its middle) → '' or what lies there.
const COVERED = (inside, parts) => `(() => {
  const IN = document.querySelector(${J(inside)}), W = innerWidth, HH = innerHeight, out = [];
  for (const [name, sel, text] of ${J(parts)}) {
    const e = document.querySelector(sel);
    if (!e || !e.getClientRects().length) { out.push(name + ': not drawn'); continue; }
    let r = e.getBoundingClientRect();
    if (text) { const g = document.createRange(); g.selectNodeContents(e); r = g.getBoundingClientRect(); }
    for (const [x, y] of [[r.left + 3, r.top + 3], [r.right - 3, r.top + 3], [r.left + r.width / 2, r.top + r.height / 2], [r.left + 3, r.bottom - 3], [r.right - 3, r.bottom - 3]]) {
      if (x < 0 || y < 0 || x >= W || y >= HH) { out.push(name + ': off the screen'); break; }
      const t = document.elementFromPoint(x, y);
      if (!t || !IN.contains(t)) { const o = t && (t.closest('.topbar, #sideNav, .modal, .pk-toast') || t); out.push(name + ': under ' + (o ? o.tagName + (o.id ? '#' + o.id : '') + '.' + String(o.className).split(' ')[0] : 'nothing')); break; }
    }
  }
  return out.join('; '); })()`;
const HEAD = COVERED('#pkDrPanel', [['name', '#pkDrTitle', 1], ['line', '#pkDrSub', 1], ['Close', '#pkDrClose']]);

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, click, key, size, theme, fresh, errs, LOG, MODE } = H;
  const isOpen = () => ev(`!document.getElementById('pkDrawer').classList.contains('hide')`);
  const shown = sel => ev(`[...document.querySelectorAll(${J(sel)})].filter(e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden').length`);
  const sent = () => LOG.filter(x => x.method === 'POST' && x.body && x.body.ads === 'apply').length;
  const mini = on => ev(`document.documentElement.classList.toggle('sb-mini', ${on})`);
  // a mouse press where the Close button stands, on whatever lies there
  const pressAt = async sel => {
    const p = await ev(`(() => { const r = document.querySelector(${J(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await H.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
    await sleep(150);
  };
  const demo = async (btn, has) => {
    if (!await ev(has)) { await ev(`document.getElementById(${J(btn)}).click()`); await sleep(700); }
  };
  // [tab, its name, what opens the details, what the page needs first]
  const PAGES = [
    ['trends', 'Overview', '[data-adhdr]'], ['st', 'Search Term Analysis', '[data-stdr]'], ['ngram', 'N-Gram Analysis', '[data-ngdr]'], ['plc', 'Placement', '[data-plxdr]'],
    ['daypart', 'Dayparting', '[data-dpdr]', async () => {
      await demo('dpDemoBtn', `document.querySelectorAll('[data-dpdr]').length > 0`);
      await ev(`(() => { const s = document.getElementById('dpBrand'); if (s.value !== 'SP') { s.value = 'SP'; s.dispatchEvent(new Event('change', { bubbles: true })); } })()`);
    }],
    ['invguard', 'Inventory Guard', '#igMain [data-igopen]', () => demo('igDemoBtn', `document.querySelectorAll('#igMain .pk-acts, #igMain [data-iglist]').length > 0 && /DEMO/.test(document.getElementById('igMain').textContent)`)],
  ];
  const ready = async ([tab, , sel, first]) => {
    await open(tab, 15000);
    if (first) await first();
    await until(`!!document.querySelector(${J(sel)})`, 40000, 'a Details button on ' + tab);
  };
  const details = async sel => { await ev(`document.querySelector(${J(sel)}).click()`); await until(`!document.getElementById('pkDrawer').classList.contains('hide')`, 5000, 'the details panel'); await sleep(300); };

  MODE.store = STOCK;
  await fresh();
  console.log('== (a) the panel\'s name, its line and its Close button are in view on every page with details; (c) with Apply shut beside the other buttons ==');
  for (const [view, w, h, phone, folded, dark] of [['a wide window', 1440, 900, false, false, false], ['a small window, the menu open', 1100, 800, false, false, false], ['a small window, the menu folded, dark', 1100, 800, false, true, true], ['a phone', 390, 844, true, false, false]]) {
    await size(w, h, phone);
    for (const P of PAGES) {
      const [tab, name, sel] = P;
      await ready(P);
      await mini(folded);
      if (dark || tab === 'trends') await theme(dark ? 'dark' : 'light');
      const got = [];
      for (const y of [0, 100000]) {
        await ev(`window.scrollTo(0, ${y})`);
        await sleep(200);
        await details(sel);
        const covered = await ev(HEAD), at = await ev('Math.round(scrollY)');
        await pressAt('#pkDrClose');
        const shut = !await isOpen();
        if (!shut) await key('Escape');
        got.push({ scrolled: at, covered, shut });
      }
      ok(`${name}, ${view}: at the top and scrolled, nothing covers them, and a press on Close closes the panel`, got.every(g => !g.covered && g.shut), got);
      await details(sel);
      const bar = await ev(`(() => { const a = document.querySelector('#pkDrawer .pk-acts'), v = e => !!e && e.getClientRects().length > 0; if (!a) return null; const b = a.querySelector('.pk-apply'), l = a.querySelector('.pk-locked'), R = document.getElementById('pkDrPanel').getBoundingClientRect();
        return { words: b.textContent, seen: v(b), shut: b.disabled, first: a.querySelector('.pk-btns').firstElementChild === b, beside: ['review', 'bulk'].every(k => v(a.querySelector('[data-pkact="' + k + '"]'))), why: l.innerText.trim(), whySeen: v(l),
          in: [...a.querySelectorAll('button, .pk-lwhy')].every(e => { const r = e.getBoundingClientRect(); return r.left >= R.left && r.right <= R.right + 0.5; }) }; })()`);
      ok(`${name}, ${view}: "Apply to Amazon" stands first beside Send to review and Add to bulk file, shut, with its lock and why in a few words`,
        !!bar && bar.words === '🔒 Apply to Amazon' && bar.seen && bar.shut && bar.first && bar.beside && bar.whySeen && bar.why === PLAIN && bar.in, bar);
      await key('Escape');
      await sleep(120);
    }
  }

  // the pages with no Details button in this made-up account open the same panel: it stands over their top bar too
  await size(1440, 900);
  await theme('light');
  await mini(false);
  const other = [];
  for (const tab of ['ppcn', 'today', 'camp', 'budgets', 'cbuild', 'yoy', 'deals', 'ppch']) {
    await open(tab, 9000);
    await ev('window.scrollTo(0, 0)');
    await Hm(`pkDrawerOpen({ key: 'test', title: 'A made-up row', sub: 'Ridhi', why: '<p>Its reason</p>' })`);
    await sleep(300);
    const covered = await ev(HEAD);
    if (covered) other.push(tab + ': ' + covered);
    await key('Escape');
  }
  ok('the other Advertising pages: the same panel is whole there', !other.length, other);

  console.log('== (b) what opens over a page still does ==');
  await size(390, 844, true);
  await open('st', 9000);
  await until(`!!document.querySelector('[data-stdr]')`, 30000, 'the rows');
  await ev('window.scrollTo(0, 0)');
  await click('.main>.topbar .hamb');
  await sleep(400);
  const MENU = COVERED('#sideNav', [['the menu', '#sideNav .brand'], ['its foot', '#sideNav .sidefoot']]);
  ok('a phone: ☰ opens the left menu over the page', await ev(MENU) === '', await ev(MENU));
  await ev(`document.querySelector('[data-stdr]').click()`);
  await sleep(400);
  ok('…and it stays over everything with the details open too', await isOpen() && await ev(MENU) === '', await ev(MENU));
  await ev(`document.getElementById('navScrim').click()`);
  await sleep(400);
  ok('…closed, the panel is whole', await ev(HEAD) === '', await ev(HEAD));
  await key('Escape');

  await size(1440, 900);
  await sleep(200);
  await details('[data-stdr]');
  await click('#pkDrawer [data-pkact="review"]');
  await sleep(500);
  const LINE = COVERED('#pkToast', [['the message', '#pkToast span', 1], ['its OK', '#pkToast button']]);
  ok('a message ("sent to the review list") stands over the panel', await isOpen() && /sent to the review list/.test(await ev(`document.getElementById('pkToast').textContent`)) && await ev(LINE) === '', await ev(LINE));
  await click('#pkToast [data-pktoastx]');
  await key('Escape');
  await open('invguard', 9000);
  await ev(`(() => { const i = document.querySelector('.main>[id^="pane"]:not(.hide) [data-pkwhy]'); if (i) i.click(); })()`);
  await sleep(300);
  const POP = COVERED('#pkWhyPop', [['its name', '#pkWhyT', 1], ['its ×', '#pkWhyPop .pk-whyx']]);
  ok('the "Why these differ" pop-up is whole, over the page', await ev(POP) === '', await ev(POP));
  await key('Escape');

  console.log('== (c) Apply, shut, where it stands outside the panel ==');
  const LOCKED = '🔒 Apply to Amazon';
  const OWN = sel => ev(`[...document.querySelectorAll(${J(sel)})].filter(e => e.getClientRects().length).map(e => ({ t: e.textContent.trim(), shut: e.disabled, off: e.getBoundingClientRect().right > innerWidth + 0.5 }))`);
  for (const [view, w, h, phone] of [['a computer', 1440, 900, false], ['a phone', 390, 844, true]]) {
    await size(w, h, phone);
    await ready(PAGES.find(p => p[0] === 'plc'));
    await until(`document.querySelectorAll('.plx-acts [data-apply]').length > 0`, 20000, 'Placement\'s own buttons');
    await sleep(500);
    const b = await OWN('#panePlc .plx-acts [data-apply]'), r = await OWN('#panePlc .plx-acts [data-send]');
    ok(`Placement, ${view}: the locked button shows, shut, in each row that proposes a change, with Send to review whole beside it`, b.length > 0 && b.length === r.length && b.every(x => x.t === LOCKED && x.shut && !x.off) && r.every(x => !x.shut && !x.off)
      && await ev(`[...document.querySelectorAll('.plx-acts')].filter(e => e.getClientRects().length).every(e => { const c = (e.closest('.tabulator-cell') || e).getBoundingClientRect(); return [...e.children].every(b => { const r = b.getBoundingClientRect(); return r.right <= c.right + 0.5 && r.bottom <= c.bottom + 0.5 && r.top >= c.top - 0.5; }); })`), { b, r });
    ok('…and why is said once over the table', await ev(`(document.querySelector('#plxActBar .pk-locked') || {}).innerText`) === PLAIN && await shown('#plxActBar .pk-locked') === 1);
    await ready(PAGES.find(p => p[0] === 'invguard'));
    await ev(`(() => { const t = document.querySelector('#igMain [data-igtick]:checked') || document.querySelector('#igMain [data-igtick]'); if (t) { t.click(); t.isConnected && t.checked === false && t.click(); } else { const l = document.querySelector('#igMain [data-iglist][aria-expanded="false"]'); if (l) l.click(); } })()`);
    await sleep(500);
    if (!await shown('#igSel')) { await ev(`(() => { const t = document.querySelector('#igMain [data-igtick]'); if (t) t.click(); })()`); await sleep(500); }
    const s = await OWN('#igSel [data-igact]');
    ok(`Inventory Guard, ${view}: the bar of the ticked changes has the same locked button, shut, and why`, s.length === 3 && s[0].t === LOCKED && s[0].shut && s.every(x => !x.off) && await ev(`document.querySelector('#igSel .pk-locked').innerText.trim()`) === PLAIN, s);
    await ready(PAGES.find(p => p[0] === 'st'));
    await ev(`(document.querySelector('#stTable [data-act]:not([data-act^="mk-"])') || document.querySelector('#paneSt .pkg [data-act]:not([data-act^="mk-"])')).click()`);
    await until(`!document.getElementById('stDlg').classList.contains('hide')`, 5000, 'the change\'s dialog');
    const d = await OWN('#stDlg .btns button');
    ok(`Search Term Analysis, ${view}: a change's dialog has the same locked button, shut, why, and every button on the screen`, d.some(x => x.t === LOCKED && x.shut) && d.some(x => x.t === 'Add to review list') && d.every(x => !x.off) && await ev(`document.getElementById('stDlgNote').innerText.trim()`) === PLAIN.replace('Send to review', 'Add to review list'), d);
    await key('Escape');
    await ev(`document.getElementById('stRlBtn').click()`);
    await until(`!document.getElementById('stRl').classList.contains('hide')`, 5000, 'the review list');
    const l = await OWN('#stRl .btns button');
    ok(`the review list, ${view}: the same locked button shows, shut, and every button is on the screen`, l.some(x => x.t === LOCKED && x.shut) && l.some(x => /^Preview bulk file/.test(x.t)) && l.every(x => !x.off), l);
    await key('Escape');
  }
  ok('nothing was sent to Amazon', sent() === 0, sent());

  // (Every step there, the safety checks too, which only their own changes mark: tests/ads-apply-lock-test.js has that the switch alone opens nothing.)
  console.log('== (b) Apply open: its confirm box stands over the panel ==');
  await size(1440, 900);
  MODE.store = Object.assign({ 'config/adsApply': { on: true, editor: true, route: true, dryRun: true } }, STOCK);
  await H.send('Page.navigate', { url: 'about:blank' });
  await sleep(150);
  await ready(PAGES.find(p => p[0] === 'st'));
  await Hm('({ d: STA_SAFE.forEach(x => { x.ok = true; }), r: staApplyCfg() }).r');
  await details('[data-stdr]');
  const free = await ev(`(() => { const b = document.querySelector('#pkDrawer .pk-apply'); return { t: b.textContent, shut: b.disabled, why: document.querySelectorAll('#pkDrawer .pk-locked').length }; })()`);
  ok('the button is open and its lock is gone, nothing changed in the layout', free.t === 'Apply to Amazon' && !free.shut && free.why === 0, free);
  await click('#pkDrawer .pk-apply');
  await until(`!document.getElementById('pkConf').classList.contains('hide')`, 5000, 'the confirm box');
  await sleep(300);
  const BOX = COVERED('#pkConf', [['its name', '#pkConfTitle', 1], ['Cancel', '#pkConf [data-pkconf="cancel"]'], ['Dry run', '#pkConfDry']]);
  ok('the confirm box is whole, over the panel and the top bar', await isOpen() && await ev(BOX) === '', await ev(BOX));
  await pressAt('#pkConf [data-pkconf="cancel"]');
  ok('…a press on Cancel closes it and leaves the panel, whole; nothing was sent', await ev(`document.getElementById('pkConf').classList.contains('hide')`) && await isOpen() && await ev(HEAD) === '' && sent() === 0);
  await key('Escape');

  console.log('== only your own right missing: the words say so ==');
  MODE.store = Object.assign({ 'config/adsApply': { on: true, editor: true, route: true, dryRun: true }, 'perms/tester@example.com': { admin: false, tabs: ['trends', 'st', 'health'], brands: ['SP', 'CPC'] } }, STOCK);
  await H.send('Page.navigate', { url: 'about:blank' });
  await sleep(150);
  await ready(PAGES.find(p => p[0] === 'st'));
  await Hm('({ d: STA_SAFE.forEach(x => { x.ok = true; }), r: staApplyCfg() }).r');
  await details('[data-stdr]');
  const mine = await ev(`(() => { const a = document.querySelector('#pkDrawer .pk-acts'); return { shut: a.querySelector('.pk-apply').disabled, why: (a.querySelector('.pk-locked') || {}).innerText }; })()`);
  ok('an account without the Apply right reads that an admin can allow it', mine.shut && String(mine.why).trim() === 'Apply is locked for your account. An admin can allow it on the Access page.', mine);
  await key('Escape');

  ok('no error on any page', !errs.length, errs.slice(0, 4).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
