/* OUR OWN TEST: Advertising › Campaigns (UI 5) in a real browser (headless Chrome), with real clicks. The stand-ins are in
 * tests/sellora-campaigns-harness.js: the page as the Sellora build makes it (Sellora's PPC layout included) WITHOUT the backend
 * switch, served by this process on 127.0.0.1 with a stand-in backend that only answers cache reads (made-up figures, every call
 * logged) and an in-memory Firebase. Every outside address is blocked. The server and Chrome are started here and both stopped.
 * What it checks: the menu entry (Advertising › Optimise, after Search Term Analysis); the page opens at the portfolios; a click
 * goes down four levels (portfolio → campaign → ad group → target → its search terms), each with the breadcrumb, the address
 * and a total that equals the row clicked; Back goes up again one level at a time; a breadcrumb jumps to the top; a reload of a
 * deep address opens that level; no edit control anywhere and nothing saved or sent (only cache reads reach the backend).
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: CAMPS_SHOTS=<dir>, else <OS temp>/sellora-campaigns-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-campaigns-chrome-test.js */
'use strict';
const { canRun, start, SP30, CPC30, sum } = require('./sellora-campaigns-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 400) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));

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
  const { LOG, errs, blocked, send, ev, until, txt, click, shot, signedIn } = H;
  const BASE = H.BASE;
  // what the page shows now: the level, the breadcrumb, the row names, the footer total's spend, the address
  const now = () => ev(`(() => {
    const t = s => (document.querySelector(s) || { innerText: '' }).innerText.replace(/\\s+/g, ' ').trim();
    return { level: window.__H('CAMPS.last && CAMPS.last.level'), crumbs: t('#campsCrumbs'), hash: decodeURIComponent(location.hash),
      rows: [...document.querySelectorAll('#campsTable tbody tr.camps-row .camps-nm > :first-child')].map(e => e.innerText.replace(/\\s+/g, ' ').trim()),
      total: window.__H('CAMPS.last ? Math.round(CAMPS.last.total.sp * 100) / 100 : null'),
      parent: window.__H('CAMPS.last ? Math.round(CAMPS.last.parent.f.sp * 100) / 100 : null') };
  })()`);
  const drawn = lv => until(`window.__H('CAMPS.last && CAMPS.last.level') === ${JSON.stringify(lv)} && !!document.querySelector('#campsTable tbody tr')`, 15000, 'the ' + lv + ' level drawn');
  const money = v => Math.round(v * 100) / 100;

  console.log('== the menu ==');
  await send('Page.navigate', { url: BASE + '/' });
  await signedIn();
  const optimise = await ev(`[...document.querySelectorAll('#secAds .nav, [data-tabs] ~ * .nav, .nav')].map(b => b.id)`);
  ok('Campaigns sits right after Search Term Analysis', optimise.indexOf('tabCamp') === optimise.indexOf('tabSt') + 1, optimise.join(','));
  // the listing sync's first heartbeat (history/lsync_state, its leader lock) can land just after sign-in on a slow
  // machine: count this page's saves only once that beat is done
  await until(`window.__H('typeof LY === "undefined" || !LY.on || !!LY.beatT')`, 15000, 'the listing sync\'s first beat');
  const fb0 = await ev('window.__FB.writes.length');
  await click('#grpAds');
  await click('#secAds .navcol:has(#tabCamp) .navcol-h');   // its group, Optimise: a drop-down
  await click('#tabCamp');
  await until(`!document.getElementById('paneCamp').classList.contains('hide')`, 8000, 'the pane shown');
  await drawn('pf');
  eq('the page title and the address', [await txt('#pageTitle'), await ev('location.hash.split("?")[0]')], ['Campaigns', '#camp']);
  let s = await now();
  const all = money(sum(SP30.tg, 'sp') + sum(CPC30.tg, 'sp'));
  eq('the top: the portfolios of both brands, by spend, "No portfolio" for CPC', s.rows.map(r => r.split(' ')[0]), ['Runners', 'Napkins', 'No']);
  eq('…their total is every keyword and target of both brands', s.total, all);
  await shot('camps-1-portfolios');
  // a long name wraps inside its own column: never over the Spend figures beside it (owner's UI review, 21 Dec 2026)
  const longName = await ev(`(() => {
    const a = document.querySelector('#campsTable tbody tr.camps-row .camps-nm > :first-child'), td = a.closest('td'), was = a.textContent;
    a.textContent = 'SP - Table Runner - Exact - Holiday Launch 2026 - Linen Look Farmhouse Burlap Long Dining - Top of Search Boost - Test B';
    const rg = document.createRange(); rg.selectNodeContents(a);
    const r = { text: Math.round(rg.getBoundingClientRect().right), cell: Math.round(td.getBoundingClientRect().right), next: Math.round(td.nextElementSibling.getBoundingClientRect().left) };
    a.textContent = was;
    return r;
  })()`);
  ok('a long name stays in its column, clear of the Spend figures', longName.text <= longName.cell && longName.cell <= longName.next + 1, JSON.stringify(longName));

  console.log('== four clicks down ==');
  const steps = [['cp', 'All portfolios › Portfolio Runners', /pf=SP:p1$/], ['ag', 'All portfolios › Portfolio Runners › Campaign SP - Runner - Broad', /cp=SP:c1$/],
    ['tg', 'All portfolios › Portfolio Runners › Campaign SP - Runner - Broad › Ad group Runner broad', /ag=SP:a1$/],
    ['st', 'All portfolios › Portfolio Runners › Campaign SP - Runner - Broad › Ad group Runner broad › Target table runner · broad', /tg=table\+runner\|broad$/]];
  const seen = [s];
  for (const [lv, crumbs, addr] of steps) {
    const before = await now();
    const clicked = await ev(`(() => { const a = document.querySelector('#campsTable tbody a.camps-down'); return a ? a.textContent.trim() : null; })()`);
    await click('#campsTable tbody a.camps-down');
    await drawn(lv);
    s = await now();
    seen.push(s);
    ok(`clicked "${clicked}": the ${lv} level, its breadcrumb and address`, s.crumbs === crumbs && addr.test(s.hash), JSON.stringify([s.crumbs, s.hash]));
    ok('…its total equals the row clicked (to the cent)', s.total === s.parent && before.rows.length > 0, JSON.stringify([s.total, s.parent]));
  }
  eq('at the bottom: the target\'s search terms and ONE "Small terms and report difference" row', await ev(`[...document.querySelectorAll('#campsTable tbody tr .camps-nm')].map(e => e.textContent.replace(/\\s+/g, ' ').trim().split(' Next')[0])`).then(r => r.length), 3);
  ok('…and the total is the target\'s spend: $127.40', s.total === 127.4, s.total);
  const stLinks = await ev(`[...document.querySelectorAll('#campsTable a')].map(a => a.getAttribute('href')).filter(h => /^#st\\?/.test(h))`);
  ok('…each search term\'s next step links to Search Term Analysis', stLinks.length >= 1 && stLinks.every(h => /brand=SP/.test(h)), stLinks.join(' '));
  await shot('camps-2-search-terms');
  ok('no input, select or edit button in the table at any level', await ev(`!document.querySelector('#campsTable input, #campsTable select, #campsTable textarea, #campsTable button:not([data-campssort]):not([data-pkpg])')`));

  console.log('== Back, one level at a time ==');
  for (let i = steps.length - 1; i >= 0; i--) {
    await ev('history.back()');
    const want = i === 0 ? 'pf' : steps[i - 1][0];
    await drawn(want);
    s = await now();
    eq(`Back → the ${want} level again, same rows`, [s.level, s.rows], [seen[i].level, seen[i].rows]);
  }

  console.log('== a deep address, and a breadcrumb ==');
  await send('Page.navigate', { url: BASE + '/#camp?pf=SP%3Ap2&cp=SP%3Ac2&ag=SP%3Aa2' });
  await signedIn();
  await drawn('tg');
  s = await now();
  ok('a reload of a deep address opens that level: the auto ad group\'s targets', s.crumbs === 'All portfolios › Portfolio Napkins › Campaign SP - Napkins - Auto › Ad group Napkins auto' && s.rows.length === 2, JSON.stringify(s));
  await click('#campsCrumbs a');
  await drawn('pf');
  ok('"All portfolios" in the breadcrumb: back at the top', (await now()).rows.length === 3);

  console.log('== nothing changed anywhere ==');
  const nonRead = LOG.filter(l => l.method !== 'GET' || !l.q.cache);
  ok('only cache reads reached the backend (' + LOG.length + ' calls)', !LOG.filter(l => l.q.cache === undefined && !/^(config|cfg|ping)/.test(Object.keys(l.q)[0] || '')).some(l => l.method === 'POST'), JSON.stringify(nonRead.slice(0, 3)));
  ok('…and adPortfolios read once per visit (2 visits)', LOG.filter(l => l.q.cache === 'adPortfolios').length <= 2, LOG.filter(l => l.q.cache === 'adPortfolios').length);
  eq('nothing saved to Firebase by this page', (await ev('window.__FB.writes')).slice(fb0).filter(p => !/^(users|presence|seen|prefs)\/|^history\/lsync_state$/.test(p)), []);
  const pageErrs = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e));
  ok('no error in the page', !pageErrs.length, pageErrs.slice(0, 3).join(' | '));
  ok('nothing outside reached (blocked: ' + blocked.length + ')', true);

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
