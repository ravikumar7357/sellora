/* OUR OWN TEST: Advertising › Campaigns (UI 5) in a real browser (headless Chrome), with real clicks. The stand-ins are in
 * tests/sellora-campaigns-harness.js: the page as the Sellora build makes it (Sellora's PPC layout included) WITHOUT the backend
 * switch, served by this process on 127.0.0.1 with a stand-in backend that only answers cache reads (made-up figures, every call
 * logged) and an in-memory Firebase. Every outside address is blocked. The server and Chrome are started here and both stopped.
 * What it checks: the menu entry (Advertising › Optimise, after Search Term Analysis); the page opens at the portfolios; a click
 * goes down four levels (portfolio → campaign → ad group → target → its search terms), each with the breadcrumb, the address
 * and a total that equals the row clicked; Back goes up again one level at a time; a breadcrumb jumps to the top; a reload of a
 * deep address opens that level; looking saves and sends nothing (only cache reads reach the backend).
 * THE CAMPAIGN LEVEL'S EDITS (30 Dec 2026, ads/campaigns-edit.js): a real click on a campaign's switch sends the change to the review list
 * (the switch itself stays as Amazon has it), Undo takes it back; ticks give one bar with Pause / Turn on, a LOCKED Apply to Amazon and
 * Send to review; the chips pick which campaigns show; the review list opens on the Campaigns view; on a phone the bar stays inside the
 * window. Nothing but cache reads reaches the backend in all of it: nothing is sent to Amazon.
 * THE VALUES AND THE EDIT PANEL (ads/campaigns-panel.js): a click on a daily budget opens the small box, a step and Send to review send it; Edit opens the panel, where the
 * bidding and a placement are changed together; an ad group's default bid; both stay inside a phone's window.
 * THE PARENTS TAB (ads/campaigns-parents.js, campaigns-parents-map.js): a click on it, the map of a big parent whole at three widths, a parent and a child picked, the switch of that product's ad and the small box
 * from a campaign's card, all parents laid out, a narrow window and a phone where the campaigns come up from below, the keyboard, Back to the campaigns.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: CAMPS_SHOTS=<dir>, else <OS temp>/sellora-campaigns-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-campaigns-chrome-test.js */
'use strict';
const { canRun, start, sleep, SP30, CPC30, sum, CACHE, bigParent } = require('./sellora-campaigns-harness.js');
// Two runners under one parent; the second is advertised in the napkins' ad group too, paused there.
CACHE.adGroup.d.SP.parent = { B0RUNNER01: 'B0RUNNRPAR', B0RUNNER02: 'B0RUNNRPAR' };
CACHE.adGroup.d.SP.rows.push({ ag: 'a2', cid: 'c2', a: 'B0RUNNER02', sku: 'RUN-02', s: 40, sp: 12, c: 30, o: 1, i: 700, st: 'a' });
// The 7 days are there, the 14 and 60 are not.
CACHE.agD7 = { v: 1, at: CACHE.adGroup.at, err: {}, d: { SP: { from: '2026-12-08', to: '2026-12-14', names: {}, rows: [{ ag: 'a1', cid: 'c1', a: 'B0RUNNER01', sku: 'RUN-01', i: 900, c: 60, sp: 30, o: 4, s: 90 }] }, CPC: { from: '2026-12-08', to: '2026-12-14', names: {}, rows: [] } } };
// And a parent of 24 colours in 9 sizes, for the map.
const BIG = bigParent([['a1', 'c1', 'E'], ['a2', 'c2', 'E']]);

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
  ok('no input, select or edit button in the table below the campaign level', await ev(`!document.querySelector('#campsTable input, #campsTable select, #campsTable textarea, #campsTable button:not([data-campssort]):not([data-pkpg])')`));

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

  console.log('== looking changed nothing anywhere ==');
  const posts = () => LOG.filter(l => l.q.cache === undefined && !/^(config|cfg|ping)/.test(Object.keys(l.q)[0] || '')).filter(l => l.method === 'POST');
  const nonRead = LOG.filter(l => l.method !== 'GET' || !l.q.cache);
  ok('only cache reads reached the backend (' + LOG.length + ' calls)', !posts().length, JSON.stringify(nonRead.slice(0, 3)));
  ok('…and adPortfolios read once per visit (2 visits)', LOG.filter(l => l.q.cache === 'adPortfolios').length <= 2, LOG.filter(l => l.q.cache === 'adPortfolios').length);
  const saves = async from => (await ev('window.__FB.writes')).slice(from).filter(p => !/^(users|presence|seen|prefs)\/|^history\/lsync_state$/.test(p));
  eq('nothing saved to Firebase by looking', await saves(fb0), []);

  console.log('== the campaign level: a switch, the ticks, their bar ==');
  await send('Page.navigate', { url: BASE + '/#camp?pf=SP%3Ap1' });
  await signedIn();
  await drawn('cp');
  await until(`window.__H('!!ST_RL.where')`, 15000, 'the review list read');
  // what the campaign level shows: each row's switch, what waits under it and its tick; the chips; the bar; the review list's count
  const cpNow = () => ev(`(() => {
    const t = e => (e ? e.textContent.replace(/\\s+/g, ' ').trim() : '');
    const rows = [...document.querySelectorAll('#campsTable tbody tr.camps-row')].map(tr => { const sw = tr.querySelector('.camps-sw'), tk = tr.querySelector('input[data-campstick]');
      return { key: tr.dataset.campskey, on: sw ? sw.getAttribute('aria-checked') : null, shut: sw ? sw.disabled : null, says: t(tr.querySelector('.camps-swl')), wait: t(tr.querySelector('.camps-wait')), tick: tk ? tk.checked : null }; });
    const bar = document.getElementById('campsSelBar'), n = document.getElementById('campsRlN'), lock = bar.querySelector('button.pk-apply');
    return { rows, chips: [...document.querySelectorAll('#campsChips [data-campsshow]')].map(b => b.dataset.campsshow + ' ' + b.querySelector('span').textContent + (b.getAttribute('aria-pressed') === 'true' ? ' on' : '')).join(', '),
      bar: bar.classList.contains('hide') ? '' : t(bar), picked: [...bar.querySelectorAll('[data-campsbar][aria-pressed="true"]')].map(b => b.dataset.campsbar).join(),
      lock: lock ? [t(lock), lock.disabled, lock.matches('.is-locked')] : null, why: [...bar.querySelectorAll('.pk-lwhy')].map(e => e.innerText.replace(/\\s+/g, ' ').trim()).join(' | '), rl: n.classList.contains('hide') ? '' : n.textContent, hash: decodeURIComponent(location.hash) };
  })()`);
  const row = (S, key) => S.rows.find(r => r.key === key) || {};
  const open = () => ev(`window.__H('ST_RL.items.filter(x => STA_OPEN_ST.includes(x.status)).map(x => [x.brand, x.cid, (x.stock || {}).act, x.status, x.reason].join(" ")).sort().join(", ")')`);
  const fb1 = await ev('window.__FB.writes.length');
  let c = await cpNow();
  eq('Portfolio Runners: two campaigns, each with a switch as Amazon has it (one on, one paused) and a tick', c.rows.map(r => [r.key, r.on, r.says, r.shut, r.tick]),
    [['SP:c1', 'true', 'On', false, false], ['SP:c3', 'false', 'Paused', false, false]]);
  ok('the chips over them: All 2, On 1, Paused 1, Changes waiting 0; All picked', /^all 2 on, on 1, paused 1, above \d+, waiting 0$/.test(c.chips), c.chips);
  ok('no bar until a campaign is ticked, and nothing waits', c.bar === '' && c.rl === '' && await open() === '', JSON.stringify([c.bar, c.rl]));
  await shot('camps-3-campaign-level');

  await click('#campsTable [data-campssw="SP:c1"]');
  await until(`!!document.querySelector('#campsTable tr[data-campskey="SP:c1"] .camps-wait')`, 15000, 'the change under the switch');
  c = await cpNow();
  eq('a click on the switch of a campaign that is on: "Pause waiting" under it, and the switch stays on (Amazon has not changed) and shut',
    [row(c, 'SP:c1').on, row(c, 'SP:c1').shut, row(c, 'SP:c1').wait], ['true', true, 'Pause waiting · Open the list']);
  eq('…the change is in the review list, as a campaign pause from this page', await open(), 'SP c1 pause-cp review camp');
  ok('…the review list\'s count says 1, the chip "Changes waiting" 1', c.rl === '1' && /waiting 1$/.test(c.chips), JSON.stringify([c.rl, c.chips]));
  ok('…the other campaign is as it was', row(c, 'SP:c3').on === 'false' && !row(c, 'SP:c3').shut && !row(c, 'SP:c3').wait, JSON.stringify(row(c, 'SP:c3')));
  ok('…the page still shows the campaign level (the click did not open the campaign)', await ev(`window.__H('CAMPS.last.level')`) === 'cp' && /pf=SP:p1$/.test(c.hash), c.hash);
  const said = await ev(`(() => { const t = document.getElementById('pkToast'); return t.classList.contains('hide') ? '' : t.textContent.replace(/\\s+/g, ' ').trim(); })()`);
  ok('…and it says so, with Undo', /1 change sent to the review list/.test(said) && await ev(`!!document.querySelector('#pkToast [data-undoadd]')`), said);

  await click('#pkToast [data-undoadd]');
  await until(`!document.querySelector('#campsTable tr[data-campskey="SP:c1"] .camps-wait')`, 15000, 'the change taken back');
  c = await cpNow();
  ok('Undo: nothing waits, the switch can be pressed again', await open() === '' && row(c, 'SP:c1').shut === false && c.rl === '' && /waiting 0$/.test(c.chips), JSON.stringify([await open(), row(c, 'SP:c1'), c.rl, c.chips]));

  await click('#campsTable input[data-campstick="SP:c1"]');
  await until(`!document.getElementById('campsSelBar').classList.contains('hide')`, 8000, 'the bar of ticked campaigns');
  await click('#campsTable input[data-campstick="SP:c3"]');
  await until(`/^2 selected/.test(document.getElementById('campsSelBar').textContent.trim())`, 8000, 'two ticked');
  c = await cpNow();
  ok('two ticks: the bar counts them and their spend, Pause picked first (1 on), Turn on beside it (1 paused)', /^2 selected · \$217 spend/.test(c.bar) && /Pause 1/.test(c.bar) && /Turn on 1/.test(c.bar) && c.picked === 'pause' && /Send 1 to review/.test(c.bar), c.bar + ' | ' + c.picked);
  eq('…Apply to Amazon stands in the bar, locked', c.lock, ['🔒 Apply to Amazon', true, true]);
  eq('…with why, in the words every page uses', c.why, "Apply is locked: Sellora can't change ads at Amazon yet. Use Send to review for now.");
  ok('…the ticks did not open a campaign', await ev(`window.__H('CAMPS.last.level')`) === 'cp');
  await ev(`document.querySelector('#campsSelBar button.pk-apply').click()`);
  await click('#campsSelBar [data-campsbar="on"]');
  await until(`document.querySelector('#campsSelBar [data-campsbar="on"]').getAttribute('aria-pressed') === 'true'`, 8000, 'Turn on picked');
  await shot('camps-4-ticked-bar');
  await click('#campsSelBar [data-campsbar="review"]');
  await until(`!!document.querySelector('#campsTable tr[data-campskey="SP:c3"] .camps-wait')`, 15000, 'the paused campaign\'s change');
  c = await cpNow();
  eq('Turn on, then Send to review: only the paused campaign is asked for, "Turn on waiting" under its switch', [await open(), row(c, 'SP:c3').wait, row(c, 'SP:c3').on], ['SP c3 enable-cp review camp', 'Turn on waiting · Open the list', 'false']);
  ok('…its tick is off, the other one stays ticked: 1 selected', row(c, 'SP:c3').tick === false && row(c, 'SP:c1').tick === true && /^1 selected/.test(c.bar), JSON.stringify([c.rows.map(r => r.tick), c.bar]));

  await click('#campsChips [data-campsshow="waiting"]');
  await until(`document.querySelectorAll('#campsTable tbody tr.camps-row').length === 1`, 8000, 'the chip\'s rows');
  c = await cpNow();
  ok('the chip "Changes waiting": only that campaign, and the address keeps the chip', c.rows.length === 1 && c.rows[0].key === 'SP:c3' && /show=waiting/.test(c.hash) && /waiting 1 on$/.test(c.chips), JSON.stringify([c.rows.map(r => r.key), c.hash, c.chips]));
  await click('#campsChips [data-campsshow="all"]');
  await until(`document.querySelectorAll('#campsTable tbody tr.camps-row').length === 2`, 8000, 'every campaign again');

  console.log('== a daily budget, and the edit panel ==');
  const pop = () => ev(`(() => { const p = document.getElementById('campsPop'), r = p.getBoundingClientRect(); return p.classList.contains('hide') ? null : { text: p.textContent.replace(/\\s+/g, ' ').trim(), whole: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, focus: document.activeElement.id,
    lock: !!p.querySelector('button.pk-apply.is-locked:disabled') }; })()`);
  ok('the table is as wide as its card: nothing to scroll sideways with the budgets in it', await ev(`(() => { const b = document.getElementById('campsBody'); return b.scrollWidth <= b.clientWidth + 1; })()`), await ev(`(() => { const b = document.getElementById('campsBody'); return [b.scrollWidth, b.clientWidth].join(); })()`));
  await click('#campsTable [data-campsval="budget"][data-k="SP:c1"]');
  let q = await pop();
  ok('a click on a daily budget: the box beside it, whole in the window, the field ready to type in, Apply to Amazon locked', !!q && q.whole && q.focus === 'campsPopIn' && q.lock && /Now \$25\.00/.test(q.text), JSON.stringify(q));
  ok('…and the campaign did not open', await ev(`window.__H('CAMPS.last.level')`) === 'cp');
  await click('#campsPop [data-campspop="set"][data-v="30.00"]');
  ok('+20%: "$25.00 → $30.00, +20%"', /\$25\.00 → \$30\.00, \+20%/.test((await pop()).text), (await pop()).text);
  await shot('camps-7-budget-box');
  await click('#campsPopGo');
  await until(`/30\\.00 waiting/.test(document.querySelector('#campsTable tr[data-campskey="SP:c1"]').textContent)`, 15000, 'the budget waiting');
  ok('Send to review: the box is shut, the change is in the list and under the budget', await pop() === null && /SP c1 {2}review camp/.test(await open()), await open());
  await click('#campsTable [data-campsval="budget"][data-k="SP:c3"]');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await until(`document.getElementById('campsPop').classList.contains('hide')`, 8000, 'Escape shuts the box');
  ok('Escape shuts the box and goes back to its button', await ev(`document.activeElement.dataset.k`) === 'SP:c3');

  await click('#campsTable [data-campsedit="SP:c1"]');
  await until(`!document.getElementById('pkDrawer').classList.contains('hide') && !!document.querySelector('#pkDrBody [data-campspnset="strat"]')`, 8000, 'the edit panel');
  await sleep(400);
  const panel = () => ev(`(() => { const p = document.getElementById('pkDrPanel'), f = document.getElementById('campsPnFoot'); return { title: document.getElementById('pkDrTitle').textContent, foot: f.textContent.replace(/\\s+/g, ' ').trim(), over: p.scrollWidth - p.clientWidth,
    bud: p.querySelector('[data-campspnin="budget"]').disabled, lock: !!f.querySelector('button.pk-apply.is-locked:disabled') }; })()`);
  q = await panel();
  ok('Edit: the panel of that campaign, its budget shut (one waits), Apply to Amazon locked, nothing changed yet', q.title === 'SP - Runner - Broad' && q.bud && q.lock && /^Nothing changed yet/.test(q.foot) && q.over <= 0, JSON.stringify(q));
  await click('#pkDrBody [data-campspnset="strat"][data-v="MANUAL"]');
  await ev(`(() => { const i = document.querySelector('#pkDrBody [data-campspnin="tos"]'); i.value = '40'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  q = await panel();
  ok('fixed bids and top of search 40%: "2 changes", both written out', /^2 changes: Bidding Down only → Fixed bids · Top of Search \+20% → \+40%/.test(q.foot), q.foot);
  await shot('camps-8-edit-panel');
  await click('#campsPnFoot [data-campspn="review"]');
  await until(`/^Nothing changed yet/.test(document.getElementById('campsPnFoot').textContent) && /Fixed bids waiting/.test(document.getElementById('pkDrBody').textContent)`, 15000, 'both sent');
  ok('sent together: the panel shows both waiting', /\+40% waiting/.test(await ev(`document.getElementById('pkDrBody').textContent.replace(/\\s+/g, ' ')`)));
  await click('#pkDrClose');
  await send('Page.navigate', { url: BASE + '/#camp?pf=SP%3Ap1&cp=SP%3Ac1' });
  await drawn('ag');
  await click('#campsTable [data-campsval="agbid"]');
  ok('one level down: the ad group\'s default bid opens the same box', /Default bid.*Now \$0\.75/.test(((await pop()) || {}).text || ''), JSON.stringify(await pop()));
  await shot('camps-9-ad-group');
  await click('#campsPop [data-campspop="close"]');
  await send('Page.navigate', { url: BASE + '/#camp?pf=SP%3Ap1' });
  await drawn('cp');
  await until(`!!document.querySelector('#campsTable tr[data-campskey="SP:c3"] .camps-wait [data-openrl]')`, 8000, 'the campaigns again');

  await click('#campsTable tr[data-campskey="SP:c3"] .camps-wait [data-openrl]');
  await until(`!document.getElementById('stRl').classList.contains('hide') && !!document.querySelector('#stRlTable tbody tr')`, 15000, 'the review list');
  const rl = await ev(`({ view: [...document.querySelectorAll('#stRlViews [aria-pressed="true"]')].map(b => b.dataset.rlview).join(), text: document.getElementById('stRlTable').textContent.replace(/\\s+/g, ' ') })`);
  ok('"Open the list": the review list, on the Campaigns view, with the campaign and what was asked', rl.view === 'camp' && /SP - Runner - Phrase/.test(rl.text), JSON.stringify(rl).slice(0, 300));
  await shot('camps-5-review-list');
  await click('#stRlX');
  await until(`document.getElementById('stRl').classList.contains('hide')`, 8000, 'the review list shut');

  console.log('== the same on a phone ==');
  await H.size(390, 844, true);
  await sleep(500);
  await drawn('cp');
  await ev(`document.getElementById('campsSelBar').scrollIntoView({ block: 'center' })`);
  await H.settle();
  const ph = await ev(`(() => {
    const W = document.documentElement.clientWidth, inW = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= -0.5 && r.right <= W + 0.5; };
    const bar = document.getElementById('campsSelBar');
    return { w: W, page: document.documentElement.scrollWidth, bar: inW(bar), btns: [...bar.querySelectorAll('button')].map(b => [b.textContent.trim().slice(0, 14), inW(b)]),
      sw: [...document.querySelectorAll('#campsTable .camps-sw')].map(inW), ticks: [...document.querySelectorAll('#campsTable tbody input[data-campstick]')].map(inW),
      chips: [...document.querySelectorAll('#campsChips [data-campsshow]')].map(inW) };
  })()`);
  ok('the page is no wider than the phone', ph.page <= ph.w + 1, JSON.stringify([ph.page, ph.w]));
  ok('the bar and each of its buttons inside the window', ph.bar && ph.btns.length >= 5 && ph.btns.every(b => b[1]), JSON.stringify(ph.btns));
  ok('each campaign\'s switch and tick, and the chips, inside the window', ph.sw.length === 2 && ph.sw.every(Boolean) && ph.ticks.length === 2 && ph.ticks.every(Boolean) && ph.chips.length === 5 && ph.chips.every(Boolean), JSON.stringify([ph.sw, ph.ticks, ph.chips]));
  await shot('camps-6-phone', true);
  await click('#campsTable [data-campsval="budget"][data-k="SP:c3"]');
  q = await pop();
  ok('on a phone the box of a budget is whole in the window', !!q && q.whole, JSON.stringify(q));
  await shot('camps-10-phone-box');
  await click('#campsPop [data-campspop="close"]');
  await click('#campsTable [data-campsedit="SP:c3"]');
  await until(`!!document.querySelector('#pkDrBody [data-campspnset="strat"]')`, 8000, 'the panel on a phone');
  await sleep(400);
  q = await panel();
  ok('…and nothing in the edit panel is past its edge', q.over <= 0, JSON.stringify(q));
  await shot('camps-11-phone-panel');
  await click('#pkDrClose');
  await H.size(1366, 900);

  console.log('== the Parents tab ==');
  await send('Page.navigate', { url: BASE + '/#camp' });
  await drawn('pf');
  await click('#campsTabs [data-campstab="par"]');
  await until(`document.querySelectorAll('#cparStage .cpar-card').length === 4 && document.querySelectorAll('#cparStage [role="rowheader"]').length === 15`, 15000, 'the parents and the map');
  ok('a click on Parents: four parents, the tab in the address, its own four windows of days', /[?&]tab=par/.test(await ev('location.hash')) && await ev(`document.querySelectorAll('[data-cparwin]').length`) === 4, await ev('location.hash'));
  const fits = () => ev(`(() => { const m = document.querySelector('.cpar-mapw'), d = document.documentElement; return [m ? m.scrollWidth - m.clientWidth : 0, d.scrollWidth - d.clientWidth]; })()`);
  // every thing that can be pressed is a whole one inside its own box: no words cut, nothing under something else
  const whole = () => ev(`(() => { const bad = []; document.querySelectorAll('#cparStage :is(.cpar-sq,.cpar-mz,.camps-val,.cpar-figs dd,.segbtn,.cpar-tag,.cpar-sh)').forEach(e => { if (e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') bad.push(e.className + ' ' + e.textContent.trim().slice(0, 30) + ' ' + e.scrollWidth + '>' + e.clientWidth); }); return bad.slice(0, 6); })()`);
  ok('the big parent is picked: every colour and size, drawn whole at 1366 px, nothing to scroll sideways', (await fits()).every(v => v <= 1) && !(await whole()).length, JSON.stringify([await fits(), await whole()]));
  await shot('camps-12-parents', true);
  await click('#cparStage [data-cparmore="colours"]');
  eq('all 24 colours, each child once', [await ev(`document.querySelectorAll('#cparStage [role="rowheader"]').length`), await ev(`document.querySelectorAll('.cpar-map [data-cparkid]').length`)], [24, BIG]);
  await H.size(1280, 800); await sleep(500);
  ok('…and at 1280 px', (await fits())[1] <= 1 && !(await whole()).length, JSON.stringify([await fits(), await whole()]));
  await H.size(1366, 900); await sleep(300);
  // the keyboard: Tab to a square, Enter, and the focus stays on it
  await ev(`document.querySelector('.cpar-map [data-cparkid="B0CLOTH101"]').focus()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await until(`/[?&]k=B0CLOTH101/.test(location.hash)`, 5000, 'the child in the address');
  ok('the keyboard picks a square too, and stays on it', await ev(`document.activeElement.dataset.cparkid === 'B0CLOTH101' && document.activeElement.classList.contains('is-on')`));
  await click('#cparStage [data-cparpar="SP:B0RUNNRPAR"]');
  await until(`/B0RUNNRPAR/.test(document.querySelector('.cpar-hd').textContent)`, 8000, 'the runners');
  eq('a parent with no colours and sizes: the list, with its two children', await ev(`[...document.querySelectorAll('.cpar-list [data-cparkid]')].map(e => e.dataset.cparkid)`), ['B0RUNNER01', 'B0RUNNER02']);
  await click('.cpar-list [data-cparkid="B0RUNNER02"]');
  await until(`/SP - Napkins - Auto/.test((document.querySelector('.cpar-side') || {}).textContent)`, 8000, 'its campaign');
  await click('[data-cparwin="7"]');
  await until(`/\\$30/.test(document.querySelector('.cpar-hd').textContent)`, 8000, 'the 7 days');
  ok('7 days: their own figures, the parent and the child still picked', /win=7/.test(await ev('location.hash')) && /k=B0RUNNER02/.test(await ev('location.hash')) && await ev(`document.querySelectorAll('.cpar-run').length`) === 1, await ev('location.hash'));
  await click('[data-cparwin="30"]'); await sleep(200);
  const run = () => ev(`document.querySelector('.cpar-run').textContent.replace(/\\s+/g, ' ')`);
  ok('under it its campaign, shared with other products', /Shared by \d+ products.*SP - Napkins - Auto/.test(await run()), await run());
  await click('.cpar-run [data-cparad]');
  await until(`/waiting/.test(document.querySelector('.cpar-run').textContent)`, 15000, 'the ad waits');
  ok('the switch of this product\'s ad: it waits in the review list, the switch stays as Amazon has it', await ev(`(() => { const b = document.querySelector('.cpar-run [data-cparad]'); return b.disabled && b.getAttribute('aria-checked') === 'false'; })()`));
  await click('.cpar-run [data-campsval="budget"]');
  q = await pop();
  ok('the campaign\'s budget opens the same small box', !!q && /Daily budget.*Now \$15\.00/.test(q.text) && q.whole, JSON.stringify(q));
  await click('#campsPop [data-campspop="close"]');
  ok('Apply to Amazon stands under the campaigns, locked', await ev(`(() => { const b = document.querySelector('.cpar-sf .pk-apply'); return !!b && b.disabled; })()`));
  await click('#cparStage [data-cparall="1"]'); await sleep(200);
  eq('All parents: laid out, the stage away', await ev(`[document.querySelectorAll('.cpar-every .cpar-card').length, !!document.querySelector('.cpar-hd')]`), [4, false]);
  await click('.cpar-every [data-cparpar="SP:B0CLOTHPAR"]');
  await until(`!!document.querySelector('.cpar-map')`, 8000, 'the map again');
  await H.size(1000, 800); await sleep(500);
  ok('at 1000 px the map has the whole width, and the campaigns wait below the window', (await fits())[1] <= 1 && await ev(`getComputedStyle(document.querySelector('.cpar-side')).display === 'none'`), JSON.stringify(await fits()));
  await H.size(390, 844, true); await sleep(600);
  ok('on a phone the page is no wider than the window', (await fits())[1] <= 1, JSON.stringify(await fits()));
  await shot('camps-13-parents-phone', true);
  await click('.cpar-map [data-cparkid="B0CLOTH100"]'); await sleep(400);
  const up = () => ev(`(() => { const e = document.querySelector('.cpar-side'), r = e.getBoundingClientRect(); return [getComputedStyle(e).display !== 'none', Math.round(innerHeight - r.bottom), r.left >= 0 && r.right <= innerWidth, r.top > 0]; })()`);
  eq('a square pressed: its campaigns come up from the foot of the window', await up(), [true, 0, true, true]);
  ok('…all of them inside it, and the focus on Close', await ev(`[...document.querySelectorAll('.cpar-side :is(button, a)')].filter(e => e.getClientRects().length).every(e => { const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; }) && document.activeElement.classList.contains('cpar-close')`));
  await shot('camps-14-parents-phone-side');
  await click('.cpar-side [data-campsval]:not(:disabled)');
  q = await pop();
  ok('the small box opens over it, whole', !!q && q.whole, JSON.stringify([q, await ev(`(() => { const b = document.querySelector('.cpar-side [data-campsval="budget"]'), r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [b.disabled, r.top, t && t.outerHTML.slice(0, 160)]; })()`)]));
  const esc = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(250); };
  await esc();
  ok('Escape closes the box first', (await up())[0] && await ev(`document.getElementById('campsPop').classList.contains('hide')`));
  await esc();
  ok('…then the campaigns, and the focus is back on the square', !(await up())[0] && await ev(`document.activeElement.dataset.cparkid === 'B0CLOTH100'`));
  await H.size(1366, 900);
  await ev('history.back()');
  await until(`window.__H('CAMPS.tab') === '' && window.__H('CAMPS.last && CAMPS.last.level') === 'pf' && !document.querySelector('#cparStage .cpar-card')`, 8000, 'Back');
  ok('Back: the campaigns again', true);

  console.log('== nothing was sent anywhere ==');
  ok('still only cache reads at the backend: nothing was sent to Amazon', !posts().length, JSON.stringify(posts().slice(0, 3)));
  const kept = await saves(fb1);
  // (Sellora itself takes the day's sales-rank snapshot a while after anyone signs in, whatever page is open: listing/bsr-audit.js bsrDaily)
  const own = kept.filter(p => p !== 'bsrweeks/__days');
  ok('what was saved: the review list\'s own records only (adsActions)', own.length > 0 && own.every(p => /^(delete )?adsActions\//.test(p)), JSON.stringify(kept));
  const pageErrs = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e));
  ok('no error in the page', !pageErrs.length, pageErrs.slice(0, 3).join(' | '));
  ok('nothing outside reached (blocked: ' + blocked.length + ')', true);

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
