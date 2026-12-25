/* OUR OWN TEST (never touched by the sync): THE NEW LOOK OF ADVERTISING (step 10 of the 22 Dec 2026 plan, PR 10), in a real browser
 * (headless Chrome) with real clicks. The stand-ins are in tests/sellora-ads-harness.js; nothing is saved.
 *   (a) the menu: light sky blue, on an Advertising page and on every other (each module: tests/sellora-sidebar-chrome-test.js); its four
 *       groups are drop-downs, only the one with the page on screen open, by click and by keyboard; a shut group wears its screens' count;
 *       the page beside it is in the new look on Advertising only;
 *   (b) every page: five to seven columns in each table and nothing to scroll sideways, at 1440 and at 1280 px; rows 54 px;
 *       one lime button at most;
 *   (c) Campaigns' Money, Traffic and Settings; the Columns picker still has the last word;
 *   (d) the Overview's Potential Budget Recovery: one line, and Review opens the rest;
 *   (e) a phone (390 px): the brand switch, one date button and ⋯ in one row, every date range under the button; tables are cards,
 *       each figure under its name; no page wider than the window; the search in letters an iPhone does not zoom into;
 *   (f) 'sellora.layout' = 'classic': none of it. */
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
const PAGES = ADS_PAGES.concat([['camp', 'paneCamp', 'Campaigns'], ['budgets', 'paneBudgets', 'Budgets']]);
const LIME = 'rgb(201, 255, 73)';
const NAV = `(() => { const s = document.getElementById('sideNav'), G = [...document.querySelectorAll('#secAds .navcol')].filter(c => c.querySelector('.navcol-h'));
  return { bg: getComputedStyle(s).backgroundColor, page: getComputedStyle(document.body).getPropertyValue('--bg').trim(), root: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), all: document.querySelectorAll('#sideNav .navcol').length, ads: document.body.classList.contains('sx-ads'),
    g: G.map(c => { const h = c.querySelector('.navcol-h'), scr = [...c.querySelectorAll('.nav:not(.hide)')]; return { t: h.textContent.trim(), open: !c.classList.contains('sx-shut'), exp: h.getAttribute('aria-expanded'), role: h.getAttribute('role'), n: h.dataset.n || '', seen: scr.filter(e => e.getClientRects().length).length, all: scr.length, on: scr.some(e => e.classList.contains('on')) }; }) }; })()`;
// every table on the page: how many columns, how high its rows, does it scroll sideways inside its card
const TABLES = pane => `(() => { const P = document.getElementById(${J(pane)}), vis = e => e.getClientRects().length > 0;
  return [...P.querySelectorAll('.pkg, #campsTable')].filter(vis).map(e => { const g = e.matches('.pkg'), box = g ? e.querySelector('.tabulator-tableholder') : e.parentElement;
    const heads = [...e.querySelectorAll(g ? '.tabulator-header .tabulator-col' : 'thead th')].filter(h => vis(h) && h.textContent.trim());
    const rows = [...e.querySelectorAll(g ? '.tabulator-tableholder .tabulator-row:not(.pkg-row-full):not(.ppch-steps)' : 'tbody tr.camps-go')].filter(vis).slice(0, 30).map(r => Math.round(r.getBoundingClientRect().height));
    return { id: g ? (e.previousElementSibling || {}).id : e.id, n: heads.length, over: box.scrollWidth - box.clientWidth, h: [...new Set(rows)] }; }); })()`;
const LIMES = pane => `[...document.querySelectorAll('#' + ${J(pane)} + ' *')].filter(e => { const r = e.getBoundingClientRect(); return r.width * r.height >= 1500 && getComputedStyle(e).backgroundColor === ${J(LIME)}; }).map(e => e.textContent.trim().slice(0, 40))`;

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, open, click, key, size, shot, errs, until } = H;

  console.log('== (a) the menu ==');
  await open('trends', 8000);
  await sleep(500);
  const n1 = await ev(NAV);
  ok('on an Advertising page the menu is light sky blue, and the page has the new look\'s own colours', n1.ads && n1.bg === 'rgb(221, 240, 255)' && n1.page !== n1.root, n1);
  ok('its four groups are drop-downs, in today\'s words: Results, Optimise, Plan, Records', J(n1.g.map(x => x.t)) === J(['Results', 'Optimise', 'Plan', 'Records']) && n1.g.every(x => x.role === 'button' && x.exp === String(x.open)), n1.g);
  ok('…only the one with the page on screen is open', n1.g.filter(x => x.open).length === 1 && n1.g[0].open && n1.g[0].on && n1.g[0].seen === n1.g[0].all && n1.g.slice(1).every(x => x.seen === 0), n1.g);
  await click('#secAds .navcol:has(#tabSt) .navcol-h');
  await sleep(300);
  const n2 = await ev(NAV);
  ok('a click on Optimise opens it and shuts Results; the page on screen stays', n2.g[1].open && n2.g[1].seen === n2.g[1].all && !n2.g[0].open && (await ev('location.hash')).startsWith('#trends'), n2.g);
  await ev(`document.querySelector('#secAds .navcol:has(#tabPpch) .navcol-h').focus()`);
  await key('Enter');
  await sleep(300);
  const n3 = await ev(NAV);
  ok('…Enter on Records opens it too', n3.g[3].open && !n3.g[1].open, n3.g);
  await click('#tabPpch');
  await until(`!document.getElementById('panePpch').classList.contains('hide')`, 10000, 'PPC History');
  await sleep(400);
  const n4 = await ev(NAV);
  ok('a screen opened from its group: that group stays the open one', n4.g[3].open && n4.g[3].on && n4.g.filter(x => x.open).length === 1, n4.g);
  await shot('newlook-menu');
  await Hm(`showTab('dash')`);
  await sleep(500);
  const n5 = await ev(NAV);
  ok('outside Advertising: the same menu and drop-downs, on their first group; the page has its own colours back', !n5.ads && n5.bg === 'rgb(221, 240, 255)' && n5.page === n5.root && n5.g.every((x, i) => x.role === 'button' && x.open === (i === 0)), n5);

  console.log('== (b) every page: its tables fit, 54 px rows, one lime button ==');
  for (const [tab, pane, title] of PAGES) {
    await size(1440, 900);
    await open(tab, 9000);
    await sleep(900);
    const a = await ev(TABLES(pane)), lime = await ev(LIMES(pane));
    await size(1280, 800);
    await sleep(700);
    const b = await ev(TABLES(pane));
    if (a.length) {
      ok(`${title}: ${a.length} table(s) of five to seven columns, nothing to scroll sideways at 1440 and 1280 px`, a.concat(b).every(t => t.n >= 5 && t.n <= 7 && t.over <= 1), { a, b });
      ok(`${title}: rows 54 px`, a.every(t => t.h.every(h => h >= 53 && h <= 58)), a);
    }
    ok(`${title}: one lime button at most`, lime.length <= 1, lime);
  }
  await size(1440, 900);

  await open('st', 9000);
  await sleep(700);
  const bar = await ev(`(() => { const c = [...document.querySelectorAll('#paneSt .pkg .tabulator-tableholder .tabulator-cell[data-l="ACoS"]')].filter(e => /%/.test(e.textContent)); return { n: c.length, drawn: c.filter(e => { const t = e.querySelector('.sta-acb .ac-t'), b = e.querySelector('b'); return t && b && t.getBoundingClientRect().width >= 40 && t.getBoundingClientRect().top >= b.getBoundingClientRect().bottom - 2 && t.getBoundingClientRect().bottom <= e.getBoundingClientRect().bottom; }).length, say: c[0] && c[0].querySelector('.ac-r').title }; })()`);
  ok('Search Term Analysis: under each ACoS its line, with the good range 25 to 35% on it, whole in the row', bar.n > 0 && bar.drawn === bar.n && /Good range 25 to 35%/.test(bar.say || ''), bar);

  console.log('== (c) Campaigns: Money, Traffic, Settings ==');
  await open('camp', 9000);
  await until(`!!document.querySelector('#campsSets [data-campsset]')`, 15000, 'the three sets');
  const cols = () => ev(`[...document.querySelectorAll('#campsTable thead th')].filter(h => h.getClientRects().length).map(h => (h.childNodes[0].textContent || h.textContent).replace(/[▲▼↑↓]/g, '').trim())`);
  const m = await cols();
  ok('Money first: spend, sales, ACoS, orders and the state', ['Spend', 'Sales', 'ACoS', 'Orders', 'State'].every(x => m.some(h => h.startsWith(x))) && m.length <= 7, m);
  await click('#campsSets [data-campsset="traffic"]');
  await sleep(500);
  const tr = await cols();
  ok('Traffic: impressions, clicks, CPC and CVR, no sales', ['Impressions', 'Clicks', 'CPC', 'CVR'].every(x => tr.some(h => h.startsWith(x))) && !tr.some(h => h.startsWith('Sales')) && tr.length <= 7, tr);
  await click('#campsSets [data-campsset="settings"]');
  await sleep(500);
  const se = await cols();
  ok('Settings: the state, the budget and the bidding', ['State', 'Daily budget', 'Bidding'].every(x => se.some(h => h.startsWith(x))) && se.length <= 7, se);
  ok('…the one picked is marked', await ev(`document.querySelector('#campsSets [aria-pressed="true"]').dataset.campsset`) === 'settings');
  await click('#campsSets [data-campsset="money"]');

  console.log('== (d) Potential Budget Recovery: one line, then the rest ==');
  await open('trends', 9000);
  await until(`!!document.querySelector('#tStake .adt-sk-review')`, 15000, 'Review');
  const st = `(() => { const S = document.getElementById('tStake'), c = [...S.querySelectorAll('.adt-sk-chip')], b = S.querySelector('.adt-sk-cl').getBoundingClientRect(); return { h: Math.round(S.getBoundingClientRect().height), all: c.length, seen: c.filter(e => { const r = e.getBoundingClientRect(); return r.height && r.bottom <= b.bottom + 2 && r.right <= b.right + 2; }).length, exp: S.querySelector('.adt-sk-review').getAttribute('aria-expanded'), more: (S.querySelector('.adt-sk-more') || {}).textContent }; })()`;
  const s1 = await ev(st);
  ok('one line, with what fits of the reasons and "+N more" for the rest', s1.h <= 90 && s1.exp === 'false' && (s1.seen === s1.all || s1.more.includes('+' + (s1.all - s1.seen))), s1);
  await click('#tStake .adt-sk-review');
  await sleep(400);
  const s2 = await ev(st);
  ok('Review opens every reason', s2.exp === 'true' && s2.seen === s2.all, s2);
  await click('#tStake .adt-sk-review');

  console.log('== (e) a phone, 390 px ==');
  await size(390, 844, true);
  for (const [tab, pane, title] of PAGES) {
    await open(tab, 9000);
    await sleep(900);
    const p = await ev(`(() => { const P = document.getElementById(${J(pane)}), W = document.documentElement.clientWidth, vis = e => !!e && e.getClientRects().length > 0, bar = P.querySelector('.sx-bar') || P.querySelector('.px-toolbar'), t = e => Math.round(e.getBoundingClientRect().top);
      const b = [...P.querySelectorAll('.sx-bpill')].find(vis), d = [...P.querySelectorAll('.sx-dmore-btn')].find(vis), m = [...P.querySelectorAll('.sx-more-btn')].find(vis);
      const inp = [...bar.querySelectorAll('.sx-search input, input.sx-search, .px-search input')].find(vis);
      const cards = [...P.querySelectorAll('.pkg .tabulator-tableholder .tabulator-row:not(.pkg-row-full):not(.ppch-steps), table.sx-cards tbody tr:not(.sx-one)')].filter(vis).slice(0, 12);
      const cut = cards.flatMap(r => [...r.children].filter(c => vis(c) && (c.getBoundingClientRect().right > W || c.getBoundingClientRect().left < 0)).map(c => c.textContent.trim().slice(0, 30)));
      const bare = cards.flatMap(r => [...r.querySelectorAll('.pkg-num, td[data-l]')].filter(c => vis(c) && ['none', '""', ''].includes(getComputedStyle(c, '::before').content)).map(c => c.textContent.trim().slice(0, 30)));
      return { wide: document.documentElement.scrollWidth - W, bar: Math.round(bar.getBoundingClientRect().height), row: [b, d, m].filter(Boolean).map(t), date: !!d, fs: inp ? parseFloat(getComputedStyle(inp).fontSize) : 16, cards: cards.length, cut: cut.slice(0, 4), bare: bare.slice(0, 4) }; })()`);
    ok(`${title}: the brand switch, ${p.date ? 'one date button ' : ''}and ⋯ in the bar's first row; no wider than the phone; the search in 16 px letters`, p.wide <= 1 && p.row.length >= 2 && Math.max(...p.row) - Math.min(...p.row) <= 4 && p.fs >= 16 && p.bar <= 260, p);
    if (p.cards) ok(`${title}: ${p.cards} rows are cards, every figure under its name, nothing past the edge`, !p.cut.length && !p.bare.length, p);
    if (tab === 'plc') await shot('newlook-phone-placement');
  }
  await open('trends', 9000);
  await sleep(500);
  await click('#paneTrends .sx-dmore-btn');
  await sleep(300);
  const dates = await ev(`(() => { const p = document.querySelector('#paneTrends .sx-dmore-pop'), r = p.getBoundingClientRect(); return { b: [...p.querySelectorAll('button')].filter(e => e.getClientRects().length).map(e => [e.textContent.trim().slice(0, 14), Math.round(e.getBoundingClientRect().height)]), in: r.left >= 0 && r.right <= innerWidth }; })()`);
  ok('the one date button holds every range, each easy to press', dates.in && dates.b.length >= 6 && dates.b.every(([, h]) => h >= 40) && dates.b.some(([t]) => t.startsWith('Yesterday')) && dates.b.some(([t]) => t.startsWith('30 days')), dates);
  await size(1440, 900);

  console.log('== (f) the off switch ==');
  await ev(`localStorage.setItem('sellora.layout', 'classic')`);
  await H.send('Page.reload');
  await H.signedIn();
  await open('trends', 8000);
  await sleep(500);
  const c = await ev(NAV);
  ok('classic: the white menu, every group open, the other modules plain lists, no Review button', c.bg === 'rgb(255, 255, 255)' && c.g.every(x => x.open && x.role === null) && c.all === 12 && !(await ev(`[...document.querySelectorAll('#tStake .adt-sk-review')].some(e => e.getClientRects().length)`)), c);
  await ev(`localStorage.removeItem('sellora.layout')`);
  ok('no error on any page', !errs.length, errs.slice(0, 3).join(' | '));
  console.log('  (screenshots in ' + H.OUT + ')');

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
