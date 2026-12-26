/* OUR OWN TEST (never touched by the sync): cleaner Advertising pages (22 Dec 2026, step 6 of the Advertising plan), in a real
 * browser (headless Chrome) with real clicks. The stand-ins are in tests/sellora-ads-harness.js: the page as the Sellora build
 * makes it (the PPC layout on) with a stand-in backend and an in-memory Firebase; every outside address is blocked.
 *   (a) on opening, each of the 11 pages shows no note, no source tag and no line on where the data comes from; every note the
 *       layout took off the page is in the ⓘ's drawer, word for word;
 *   (b) a window whose sales are still coming in: a chip under the bar and a dot on the ⓘ; the drawer says it first, and its
 *       button goes back to the settled days;
 *   (c) what went wrong stays on the page: figures that could not be read, with their "Try again";
 *   (d) the bar in two rows at most (the brand and the dates; then the search and the filters) on every page from 1440 down to 1100 px; saved views, the review list and Data notes are in the ⋯ menu
 *       and work there; the ⋯ shows how many changes wait; Product Performance's view and parent are in its Filters;
 *   (e) a locked "Apply to Amazon" shows with its lock beside the other buttons (vishesh, 26 Dec 2026; until then it was hidden) and why
 *       in a few words, and the ⓘ says what it waits for; switched on (config/adsApply), the buttons open by themselves;
 *   (f) the off switch ('sellora.layout' = 'classic') gives the notes and the tags back, as the page has them.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-clean-chrome-test.js */
'use strict';
const { canRun, start, sleep, ADS_PAGES } = require('./sellora-ads-harness.js');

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
const PAGES = ADS_PAGES.slice(0, 4).concat([['camp', 'paneCamp', 'Campaigns']], ADS_PAGES.slice(4));
// the page's own notes and source tags, wherever they are drawn (not the copies in the drawers and pop-ups)
const NOTES = '.sta-h small, .sta-thead .tt > small, .plx-tags, #plcMsg, #stMsg, #ngMsg, #ppchMsg, #campsMsg, .sta-winnote, .sta-warnline, .ig-both, .ig-lost, .ig-chead .tt > small, .dp-both, '
  + '#paneDaypart .dp-empty > p, .dp-empty > ol, .dp-empty > p + p, #tBoxes .adx-meta, .adx-ch-sub, .adx-cfoot > span, .adh-notes, .adh-foot > .adh-rest, .adh-foot > .adh-srcs, .adh-tt > small, .px-note, .yoy-sec-sub, .yoy-pnote, '
  + '.sd-panel > .yoy-note, #campsFoot .camps-split, #stSum .sta-bline > .sta-dash';
const SEEN = pane => `(() => { const P = document.getElementById(${J(pane)}), out = [];
  for (const e of P.querySelectorAll(${J(NOTES)})) {
    if (e.closest('.sx-drawer, .sx-pop, .sx-alarm') || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') continue;
    // a note cut to a few words, or to its button: what is drawn of it is short
    if (e.classList.contains('sx-brief') && (e.dataset.sxBrief || '').length <= 90) continue;
    if (e.classList.contains('sx-onlyact')) continue;
    const t = e.textContent.replace(/\\s+/g, ' ').trim(); if (t) out.push((e.id || e.className) + ': ' + t.slice(0, 90));
  }
  return out; })()`;
// every note the layout hid, and whether the open drawer holds its words
const TOLD = pane => `(() => { const P = document.getElementById(${J(pane)}), D = P.querySelector('.sx-dr-help'), norm = t => t.replace(/[▸▾▴]/g, '').replace(/\\s+/g, '').trim();
  const all = norm(D.textContent), hid = [...P.querySelectorAll('.sx-tohelp')].filter(e => !e.closest('.sx-drawer, .sx-pop') && !e.classList.contains('hide') && !e.hidden && norm(e.textContent));
  const parts = e => (e.querySelector('.sta-stat-t') ? [e.querySelector('.sta-stat-t'), e.querySelector('.sta-stat-p')] : [e]).filter(Boolean).map(x => norm(x.textContent)).filter(Boolean);
  return { open: !D.hidden, n: hid.length, missing: hid.filter(e => parts(e).some(t => !all.includes(t))).map(e => (e.id || e.className) + ': ' + e.textContent.trim().slice(0, 80)).slice(0, 5),
    heads: [...D.querySelectorAll('.sx-help-sec h4')].map(h => h.textContent) }; })()`;
// the rows of filters: the bar's controls by their middle line (Product Performance: its own bar); and is anything off the window?
const ROWS = pane => `(() => { const P = document.getElementById(${J(pane)}), b = P.querySelector('.sx-bar') || P.querySelector('.px-toolbar'), W = document.documentElement.clientWidth;
  const it = [...b.querySelectorAll('.sx-bar-l > *, .sx-bar-r > *, .px-tb > *')].filter(e => e.getClientRects().length && e.getBoundingClientRect().width > 2 && !e.closest('.sx-dates'));
  const mids = []; it.forEach(e => { const r = e.getBoundingClientRect(), m = r.top + r.height / 2; if (!mids.some(x => Math.abs(x - m) < 14)) mids.push(m); });
  return { rows: mids.length, n: it.length, off: it.filter(e => e.getBoundingClientRect().right > W + 0.5).map(e => e.id || e.className), wide: document.documentElement.scrollWidth - W }; })()`;

let H = null;
(async () => {
  H = await start();
  const { ev, open, click, key, size, shot, MODE, errs, until } = H;
  const shown = sel => ev(`[...document.querySelectorAll(${J(sel)})].filter(e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden').length`);
  const paneOf = tab => PAGES.find(p => p[0] === tab)[1];
  const reload = async tab => { await H.send('Page.navigate', { url: 'about:blank' }); await sleep(150); await open(tab, 8000); await sleep(500); };

  console.log('== (a) every page opens on its figures, its notes behind the ⓘ; (d) one row of filters ==');
  for (const [tab, pane, title] of PAGES) {
    await size(1440, 900);
    await open(tab, 8000);
    await sleep(600);
    const left = await ev(SEEN(pane));
    ok(`${title}: no note, no source tag, no data line on the page`, !left.length, left);
    await click('.sx-help-btn');
    await sleep(250);
    let t = await ev(TOLD(pane));
    for (let i = 0; i < 15 && t.missing.length; i++) { await sleep(200); t = await ev(TOLD(pane)); }   // on a slow machine the page's last read lands now: the drawer follows it
    ok(`${title}: the ⓘ opens the page's drawer, with every note taken off the page (${t.n}) in it, word for word`, t.open && !t.missing.length, t);
    if (['plc', 'trends', 'st'].includes(tab)) ok(`${title}: "About this report" is one of its sections`, t.n > 0 && t.heads.includes('About this report'), t.heads);
    if (tab === 'plc') {
      const again = await ev(`(async () => { const P = document.getElementById('panePlc'), D = P.querySelector('.sx-dr-help'), e = [...P.querySelectorAll('.sx-tohelp')].find(x => !x.closest('.sx-drawer, .sx-pop') && x.textContent.trim());
        const was = e.innerHTML; e.innerHTML = '<span>Drawn anew while the drawer is open</span>';
        await new Promise(r => setTimeout(r, 700));
        const said = D.textContent.includes('Drawn anew while the drawer is open'); e.innerHTML = was;
        await new Promise(r => setTimeout(r, 700));
        return { said, back: !D.textContent.includes('Drawn anew while'), open: !D.hidden }; })()`);
      ok('…and a note the page draws anew while the drawer is open is in it too', again.said && again.back && again.open, again);
    }
    await key('Escape');
    if (tab === 'plc') await shot('clean-placement');
    // (d) one row of filters, from a wide window to a small one
    const got = [];
    for (const w of [1440, 1366, 1280, 1170, 1100]) { await size(w, 900); await sleep(260); got.push([w, await ev(ROWS(pane))]); }
    ok(`${title}: the bar in two rows at most at 1440, 1366, 1280, 1170 and 1100 px, nothing past the window`, got.every(([, x]) => x.rows <= 2 && !x.off.length && x.wide <= 1), got.filter(([, x]) => x.rows > 2 || x.off.length || x.wide > 1));
  }
  await size(1440, 900);

  console.log('== (b) sales still coming in: said by a chip and the ⓘ, first in the drawer ==');
  for (const [tab, note] of [['st', 'stWinNote'], ['ngram', 'ngWinNote'], ['plc', 'plcWinNote']]) {
    const P = '#' + paneOf(tab);
    await open(tab, 8000);
    ok(`${tab}: settled days: no chip`, await shown(`${P} .sx-nowchip`) === 0);
    await click(`${P} .sx-dates [data-win="7"]`);
    await until(`!!document.querySelector(${J(P + ' .sx-nowchip:not(.hide)')})`, 8000, 'the chip on ' + tab);
    const c = await ev(`({ chip: document.querySelector(${J(P + ' .sx-nowchip')}).textContent.trim(), note: document.getElementById(${J(note)}).getClientRects().length, dot: document.querySelector('.sx-help-btn').classList.contains('has-news') })`);
    ok(`${tab}: 7 days: the chip "Sales still coming in", the dot on the ⓘ, no paragraph`, c.chip === 'Sales still coming in' && c.note === 0 && c.dot, c);
    await click(`${P} .sx-nowchip`);
    await sleep(250);
    const d = await ev(`(() => { const D = document.querySelector(${J(P + ' .sx-dr-help')}), s = D.querySelector('.sx-help-sec'); return { open: !D.hidden, first: s.querySelector('h4').textContent, says: /can still turn into an order/.test(s.textContent), n: s.querySelectorAll('[data-win="30"]').length }; })()`);
    ok(`${tab}: a click on the chip opens the drawer: "Good to know now" first, with the whole note`, d.open && d.first === 'Good to know now' && d.says && d.n === 1, d);
    await click(`${P} .sx-dr-help [data-win="30"]`);
    await until(`document.querySelector(${J(P + ' .sx-dates [data-win="30"]')}).getAttribute('aria-pressed') === 'true' || document.querySelector(${J(P + ' .sx-dates [data-win="30"]')}).classList.contains('on')`, 8000, 'settled days again');
    await sleep(400);
    ok(`${tab}: "Switch to Settled 30 days" in the drawer works; the chip and the open drawer are gone`, await shown(`${P} .sx-nowchip`) === 0 && await shown(`${P} .sx-dr-help`) === 0);
  }

  console.log('== (d) saved views, the review list and the rest of the filters: in the ⋯ menu and in Filters ==');
  await open('st', 8000);
  ok('Search Term Analysis: Saved views and Review list are not in the bar itself', await ev(`!document.querySelector('#paneSt .sx-bar-l #stViews, #paneSt .sx-bar-r > #stRlBtn') && !!document.querySelector('#paneSt .sx-menu #stViews') && !!document.querySelector('#paneSt .sx-menu #stRlBtn')`));
  await click('#paneSt .sx-more-btn');
  const menu = await ev(`(() => { const m = document.querySelector('#paneSt .sx-menu'), v = e => !!e && e.getClientRects().length > 0; const r = m.getBoundingClientRect(); return { open: !m.hidden, sel: v(m.querySelector('.pk-viewsel')), save: v(m.querySelector('.pk-viewsave')), rl: v(document.getElementById('stRlBtn')), line: v(m.querySelector('.sx-sep')), inW: r.right <= document.documentElement.clientWidth && r.left >= 0, html: [...m.children].map(e => e.tagName + '.' + e.className + '#' + e.id + ':' + Math.round(e.getBoundingClientRect().height)).join(' ') }; })()`);
  ok('…the ⋯ menu holds the saved views, Save view and the review list, on screen', menu.open && menu.sel && menu.save && menu.rl && menu.line && menu.inW, menu);
  await ev(`window.prompt = () => 'My view'; window.alert = () => {}; true`);
  await click('#paneSt .sx-menu .pk-viewsave');
  await sleep(300);
  ok('…Save view works there: the view is in the list, and the menu closed', await ev(`[...document.querySelectorAll('#paneSt .pk-viewsel option')].some(o => /My view/.test(o.textContent)) && document.querySelector('#paneSt .sx-menu').hidden`), await ev(`document.querySelector('#paneSt .pk-viewsel').textContent`));
  await click('#paneSt .sx-more-btn');
  await click('#paneSt .sx-menu #stRlBtn');
  await sleep(300);
  ok('…Review list opens the review list', await shown('#stRl') > 0 || await ev(`[...document.querySelectorAll('.modal:not(.hide)')].some(m => /Review list/.test(m.textContent))`));
  await key('Escape');
  await sleep(200);
  await ev(`(() => { const n = document.getElementById('stRlN'); n.textContent = '3'; n.classList.remove('hide'); return true; })()`);
  await sleep(300);
  const badge = await ev(`(() => { const b = document.querySelector('#paneSt .sx-more-btn'), n = b.querySelector('.sx-n'); return { t: n.textContent, v: n.getClientRects().length > 0, label: b.getAttribute('aria-label') }; })()`);
  ok('…three changes waiting: the ⋯ button wears a 3', badge.t === '3' && badge.v && /3 waiting/.test(badge.label), badge);

  await open('ppcn', 8000);
  ok('Product Performance: the view and the parent are not in the bar', await ev(`!document.querySelector('#panePpcn .px-toolbar > .px-tb > .px-view, #panePpcn .px-toolbar > .px-tb > #pxPar')`));
  await click('#panePpcn .sx-pxf');
  await sleep(250);
  ok('…they are in its Filters, with their names', await shown('#panePpcn .px-row2 .sx-pxset .px-view') === 1 && await shown('#panePpcn .px-row2 .sx-pxset #pxPar') === 1);
  await click('#panePpcn .px-row2 [data-pxmode="cols"]');
  await sleep(900);
  ok('…"Columns by date" works from there, and the page drawn again has them there once', await ev(`document.querySelectorAll('#panePpcn .px-view').length === 1 && document.querySelector('#panePpcn .sx-pxset [data-pxmode="cols"]').getAttribute('aria-pressed') === 'true'`));
  await click('#panePpcn .px-row2 [data-pxmode="range"]');
  await sleep(900);
  await key('Escape');

  console.log('== (e) a locked "Apply to Amazon" shows with its lock; it opens by itself ==');
  const ig = async () => {
    await open('invguard', 8000);
    await ev(`document.getElementById('igDemoBtn').click()`);
    // the lists are closed until one is opened (inv-guard.js): the demo's longest list has three products, each with its locked button
    await until(`document.querySelectorAll('#igMain [data-iglist]').length > 0`, 9000, 'the demo cards on Inventory Guard');
    await ev(`document.querySelector('#igMain [data-igevery]').click()`);   // the page opens on one list (PR 18): every one
    await until(`(() => { const n = () => document.querySelectorAll('#igMain .pk-apply').length;
      for (const k of [...document.querySelectorAll('#igMain [data-iglist]')].map(b => b.dataset.iglist)) { if (n() > 2) break; const b = document.querySelector('#igMain [data-iglist="' + k + '"][aria-expanded="false"]'); if (b) b.click(); }
      return n() > 2; })()`, 9000, 'a demo list with its buttons on Inventory Guard');
    await sleep(500);
    return ev(`(() => { const v = s => [...document.querySelectorAll('#igMain ' + s)].filter(e => e.getClientRects().length > 0).length; return { drawn: document.querySelectorAll('#igMain .pk-apply').length, apply: v('.pk-apply'), shut: v('.pk-apply.is-locked[disabled]'), why: v('.pk-locked'), steps: v('.pk-lsteps'), bars: v('.ig-cact .pk-acts'), review: v('[data-pkact="review"]'), bulk: v('[data-pkact="bulk"]') }; })()`);
  };
  const L = await ig();
  ok(`Inventory Guard (demo data): the ${L.drawn} locked Apply buttons show, shut, beside Send to review and Add to bulk file; why is said once a list, without the steps`,
    L.drawn > 2 && L.apply === L.drawn && L.shut === L.drawn && L.review === L.drawn && L.bulk === L.drawn && L.bars > 0 && L.why === L.bars && L.steps === 0, L);
  await shot('clean-invguard-demo');
  await click('.sx-help-btn');
  await sleep(250);
  ok('…the ⓘ says they are locked, what they wait for, and what to use until then', await ev(`(() => { const t = document.querySelector('#paneInvguard .sx-dr-help').textContent; return /Changes at Amazon/.test(t) && /buttons are locked/.test(t) && /They wait for: .*the safety checks on the server/.test(t) && /bulk file/.test(t); })()`), await ev(`document.querySelector('#paneInvguard .sx-dr-help').textContent.slice(0, 600)`));
  await key('Escape');
  await open('daypart', 8000);
  await ev(`document.getElementById('dpDemoBtn').click()`);
  await sleep(900);
  await ev(`(() => { const s = document.getElementById('dpBrand'); s.value = 'SP'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await until(`!!document.querySelector('#dpMain [data-dpamz]')`, 9000, 'the Apply button of Dayparting\'s demo');
  await sleep(400);
  await ev(`(() => { for (let d = document.querySelector('#dpMain [data-dpamz]').closest('details'); d; d = d.parentElement.closest('details')) d.open = true; })()`);
  await sleep(300);
  ok('Dayparting (demo data): the locked Apply button shows, shut, with why and what to do until then, beside the rest of the card', await shown('#dpMain [data-dpamz][disabled]') === 1 && await ev(`[...document.querySelectorAll('#dpMain .pk-locked')].some(e => e.innerText.trim() === "Apply is locked: Sellora can't change ads at Amazon yet. Set it in Amazon yourself for now, with the steps in this card.")`) && await shown('#dpMain [data-dpcopy]') === 1
    && await ev(`document.querySelector('#dpMain [data-dpamz]').textContent`) === '🔒 Apply to Amazon');

  // THE SWITCH ALONE opens nothing (vishesh, 26 Dec 2026: "that lock will wait for these safety parts"): only with the safety checks built too
  MODE.store = { 'config/adsApply': { on: true, editor: true, route: true, dryRun: true } };
  await reload('trends');
  const S = await ig();
  ok('Apply switched on (config/adsApply), the safety checks not built: every button still shut', S.drawn > 2 && S.shut === S.drawn && S.why === S.bars, S);
  await reload('trends');
  await H.Hm('({ d: STA_SAFE.forEach(x => { x.ok = true; }), r: 1 }).r');
  const U = await ig();
  ok('…and with the safety checks there too: the same buttons are open, nothing changed in the layout', U.drawn > 2 && U.apply === U.drawn && U.shut === 0 && U.why === 0, U);
  await click('.sx-help-btn');
  await sleep(250);
  ok('…and the ⓘ no longer says they are locked', await ev(`!/buttons are locked/.test(document.querySelector('#paneInvguard .sx-dr-help').textContent)`));
  await key('Escape');
  MODE.store = {};

  const before = errs.length;
  ok('no error on any page', !before, errs.slice(0, 4).join(' | '));

  console.log('== (c) what went wrong stays on the page ==');
  await H.fresh();
  MODE.fail = true;
  await open('st', 9000);
  await until(`(() => { const m = document.getElementById('stMsg'); return !!m.querySelector('.sta-bad') && m.getClientRects().length > 0; })()`, 15000, 'Search Term Analysis saying what it could not read').catch(() => {});
  ok('Search Term Analysis, figures that could not be read: the message is on the page, in red, with its Try again', await shown('#stMsg .sta-bad') > 0 && await shown('#stMsg [data-staretry]') > 0, await ev(`document.getElementById('stMsg').outerHTML.slice(0, 500)`));
  await open('camp', 9000);
  await until(`[...document.querySelectorAll('#paneCamp .sx-under .sta-bad')].some(e => e.getClientRects().length)`, 25000, 'Campaigns saying what it could not read').catch(() => {});
  ok('Campaigns: "The ad reports could not be read" is on the page', await ev(`[...document.querySelectorAll('#paneCamp .sx-under .sta-bad, #paneCamp .sx-under .sx-alarm > *')].some(e => e.getClientRects().length && /could not be read/i.test(e.textContent))`), await ev(`document.querySelector('#paneCamp .sx-under').innerHTML.slice(0, 500)`));
  MODE.fail = false;

  console.log('== (f) the off switch ==');
  await H.fresh();
  await open('plc', 6000);
  await ev(`localStorage.setItem('sellora.layout', 'classic')`);
  await H.send('Page.reload');
  await H.signedIn();
  await open('plc', 8000);
  await sleep(500);
  ok('with \'sellora.layout\' = \'classic\': Placement\'s notes, source tags and Review list are where the page has them', await shown('#plcMsg') === 1 && (await ev(`document.querySelector('[data-fold="plc-boxes"]').open = true`), await sleep(300), await shown('#plxKpis .plx-tags') > 0) && await shown('#plxRlBtn') === 1 && await shown('#panePlc .sta-thead .tt > small') > 0);
  await ev(`localStorage.removeItem('sellora.layout')`);
  console.log('  (screenshots in ' + H.OUT + ')');

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
