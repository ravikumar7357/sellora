/* OUR OWN TEST: Advertising › Budgets and the Overview's Out of budget card (PR 8, 23 Dec 2026) in a real browser (headless Chrome),
 * with real clicks, over tests/sellora-ads-harness.js: the page as the Sellora build makes it, made-up figures, an in-memory
 * Firebase, every outside address blocked. Nothing real is reached or saved.
 * What it checks: the Overview's card and its links; the menu entry; the four boxes against the made-up figures (Spent this month
 * = the Overview's "This month"); 25 of 60 campaigns, the sort, the search, the pages, the Out of budget filter and its address; the
 * monthly plan typed, checked, saved in documents of its own, read again after a reload, and a refused save in plain words; the
 * page before the first nightly save, with no figures and with a failed read; budgets just cut, shown apart, and long names that begin alike, told apart by
 * their ends, on a computer and on a phone (26 Dec 2026); nothing of Placement's asked for; the page opens on its title, bar,
 * boxes and table with no sentence; no sideways scroll at 1440, 1170, 760 and 390 px; every text readable in light and dark.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-budgets-chrome-test.js */
'use strict';
const { canRun, start, sleep, add, sumDays, ADS, CACHE, TODAY, YEST } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 700) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- 60 made-up campaigns: how much of its daily budget each spends a day ---------------- */
const WHAT = ['Table runner', 'Linen napkins', 'Woven placemats', 'Throw pillow cover', 'Lace doily', 'Burlap roll'], HOW = ['Exact', 'Phrase', 'Broad', 'Auto', 'Product targeting', 'Brand', 'Top of search'];
const SHARES = [1.12, 0.98, 0.95, 0.93, 0.91, 0.9, 0.89, 0.84, 0.78, 0.71];        // the first six are out of budget; 0.89 is not
const CAMPS = { SP: [], CPC: [] };
for (let i = 0; i < 60; i++) {
  const b = i % 10 < 7 ? 'SP' : 'CPC', share = i < SHARES.length ? SHARES[i] : 0.68 - (i - 10) * 0.013;
  CAMPS[b].push({ cid: 'k' + (100 + i), n: `SP - ${WHAT[i % 6]} - ${HOW[i % 7]}${i > 41 ? ' - 2' : ''}`, budget: 10 * (1 + (i * 7) % 12), share });
}
CAMPS.SP.push({ cid: 'k900', n: 'SP - Paused runner', budget: 20, share: 2, paused: true });
const r2 = v => Math.round(v * 100) / 100;
const NIGHT_DAYS = Array.from({ length: 14 }, (_, i) => add(YEST, i - 13)), SAVED = 5;                // budgets saved for the last 5 nights
const ENT = { at: CACHE.adEntities.at, d: {} }, NIGHT = { v: 1, at: CACHE.adEntities.at, d: {} }, TGT = { at: CACHE.adEntities.at, d: {} };
['SP', 'CPC'].forEach(b => {
  const cp = {}, ncp = {}, rows = [];
  CAMPS[b].forEach(c => {
    const st = c.paused ? 'PAUSED' : 'ENABLED', day = c.budget * c.share;
    cp[c.cid] = [c.n, st, c.budget, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', 0];
    // level days (the same total from the nightly save and from the target report)
    ncp[c.cid] = [c.n, st, c.budget, NIGHT_DAYS.map(() => r2(day)), NIGHT_DAYS.map((_, i) => (i >= NIGHT_DAYS.length - SAVED ? c.budget : null))];
    rows.push({ t: 'one', mt: 'EXACT', cid: c.cid, ag: 'g' + c.cid, i: 100, c: 10, sp: r2(r2(day) * 7 * 0.4), o: 1, s: 30 }, { t: 'two', mt: 'EXACT', cid: c.cid, ag: 'g' + c.cid, i: 100, c: 10, sp: r2(r2(day) * 7) - r2(r2(day) * 7 * 0.4), o: 1, s: 30 });
  });
  ENT.d[b] = Object.assign({}, CACHE.adEntities.d[b], { cp });
  NIGHT.d[b] = { at: CACHE.adEntities.at, from: NIGHT_DAYS[0], to: YEST, days: NIGHT_DAYS, cp: ncp };
  TGT.d[b] = { rows, from: add(YEST, -6), to: YEST, names: {} };
});
// The same account with four budgets just cut (three between two saves, one before the first), one campaign whose last night was not saved, and three
// out of budget whose long names differ only near their end.
const LONG = ['SP - Made-up table runner with tassels - Dining room - Exact - Green 72 in', 'SP - Made-up table runner with tassels - Dining room - Exact - White 72 in', 'SP - Made-up table runner with tassels - Dining room - Phrase - Green 72 in'];
const CUT = (() => {
  const E = JSON.parse(JSON.stringify(ENT)), N = JSON.parse(JSON.stringify(NIGHT)), of = i => [i % 10 < 7 ? 'SP' : 'CPC', 'k' + (100 + i)], n = NIGHT_DAYS.length;
  const set = (i, f) => { const [b, cid] = of(i); f(E.d[b].cp[cid], N.d[b].cp[cid]); };
  LONG.forEach((t, i) => set(i, (e, c) => { e[0] = c[0] = t; }));
  [3, 4, 5].forEach(i => set(i, (e, c) => { const was = c[2]; e[2] = c[2] = 3; c[4] = c[4].map((v, k) => (v == null ? null : k < n - 2 ? was : 3)); c[3][n - 2] = 3.2; c[3][n - 1] = 3; }));      // saved higher, two nights at $3
  set(20, (e, c) => { e[2] = c[2] = 2; c[4] = c[4].map(v => (v == null ? null : 2)); c[3] = c[3].map((v, k) => (k < n - SAVED ? 60 : 2)); });                                                    // cut before the first save
  set(12, (e, c) => { c[3][n - 1] = c[3][n - 2] = c[2]; c[4][n - 1] = null; });                                                                                                                  // full, one night not saved
  return { ENT: E, NIGHT: N };
})();
const answer = (night, x) => q => {
  if (q.cache === 'adEntities') return { ok: true, data: x ? x.ENT : ENT };
  if (q.cache === 'tgtRecent') return { ok: true, data: TGT };
  if (q.cache === 'adBudgets') return night ? { ok: true, data: x ? x.NIGHT : NIGHT } : { ok: false, error: 'nothing cached for "adBudgets" yet' };
  return undefined;
};

/* ---------------- what the boxes should say ---------------- */
const YM = TODAY.slice(0, 7), FIRST = YM + '-01', LEN = new Date(Date.UTC(+YM.slice(0, 4), +YM.slice(5, 7), 0)).getUTCDate();
const spend = (b, from, to) => sumDays(ADS, b, from, to, 2), whole = v => '$' + Math.round(v).toLocaleString('en-US');
const DONE = YEST >= FIRST ? +YEST.slice(8) : 0;
const SPENT = b => (DONE ? spend(b, FIRST, YEST) : 0), DAY = b => spend(b, add(YEST, -6), YEST) / 7;
const EXPECT = b => SPENT(b) + DAY(b) * (LEN - DONE);
const both = f => f('SP') + f('CPC');
const num = t => Number(String(t || '').replace(/[^0-9.-]/g, ''));
const near = (a, b) => Math.abs(a - b) <= 1;

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, txt, click, shot, size, theme, fresh, signedIn, LOG, MODE } = H;
  MODE.answer = answer(true);
  const boxes = () => ev(`[...document.querySelectorAll('#budBoxes .adx-box')].map(b => [b.querySelector('.adx-lt').textContent, (b.querySelector('.adx-v > b') || { textContent: '' }).textContent, b.querySelector('.adx-note').textContent.trim()])`);
  const rows = () => ev(`[...document.querySelectorAll('#budTable tbody tr.bud-row')].map(r => [...r.children].map((c, i) => (i ? c : c.querySelector('a')).textContent.replace(/\\s+/g, ' ').trim()))`);
  const drawn = () => until(`!document.getElementById('paneBudgets').classList.contains('hide') && !document.querySelector('#paneBudgets .adl') && !!document.querySelector('#budBoxes .adx-box') && !!document.querySelector('#budTable td')`, 30000, 'Budgets drawn')
    .catch(async e => { throw new Error(e.message + ' — ' + await ev(`JSON.stringify({ at: location.hash, hidden: document.getElementById('paneBudgets').classList.contains('hide'), loading: !!document.querySelector('#paneBudgets .adl'), boxes: document.querySelectorAll('#budBoxes .adx-box').length, ready: document.querySelectorAll('#budTable td').length, menu: document.getElementById('grpAds').getAttribute('aria-expanded') })`) + ' after ' + pass + ' checks'); });
  // pressed only once it stands still: the menu's group slides open, and the Overview goes on filling around the card
  const press = async sel => {
    for (let i = 0, at = '', same = 0; i < 60 && same < 4; i++) {
      const n = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return ''; const b = e.getBoundingClientRect(); return [b.left, b.top + scrollY, b.width, b.height].map(Math.round).join(); })()`);
      same = n && n === at ? same + 1 : 0;
      at = n;
      await sleep(100);
    }
    await click(sel);
  };
  const go = async hash => { await H.send('Page.navigate', { url: 'about:blank' }); await H.send('Page.navigate', { url: H.BASE + '/#' + hash }); await signedIn(); };
  const sideways = () => ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  const allOut = SHARES.filter(x => x >= 0.9).length;

  console.log('== the Overview\'s card ==');
  await fresh();
  await go('trends');
  await until(`!!document.querySelector('#tOob .bud-of')`, 45000, 'the Out of budget card');
  eq('how many are out of budget, of the running campaigns (the paused one is not counted)', [await txt('#tOob .bud-n'), await txt('#tOob .bud-of')], [String(allOut), 'of 60 running campaigns']);
  const chips = await ev(`[...document.querySelectorAll('#tOob .bud-top a')].map(a => [a.querySelector('span').textContent, a.querySelector('b').textContent, a.getAttribute('href')])`);
  eq('the three that use the most of their budget are named, the first one first', chips.map(c => c[1]), ['112%', '98%', '95%']);
  ok('…each opens Budgets on it', chips.every(c => /^#budgets\?show=out&q=/.test(c[2])), chips);
  ok('it is one short row under the boxes', await ev(`document.getElementById('tOob').getBoundingClientRect().height`) < 130, await ev(`document.getElementById('tOob').getBoundingClientRect().height`));
  ok('nothing of Placement\'s is read for it', !LOG.some(x => /^plc/.test(x.q.cache || '')), LOG.map(x => x.q.cache).filter(Boolean));
  const overviewMonth = await Hm(`ADSX.trendSum(adBrands(), '${FIRST}', '${YEST}').spend`);
  await ev(`document.getElementById('tOob').scrollIntoView({ block: 'center' })`);
  await shot('budgets-overview-card');
  await press('#tOob .adt-sk-see');
  await drawn();
  eq('"See all" opens Budgets on the campaigns out of budget', [await txt('#pageTitle'), (await rows()).length, await ev('location.hash')], ['Budgets', allOut, '#budgets?show=out']);

  console.log('== the page ==');
  LOG.length = 0;
  await fresh();
  await go('dash');
  await press('#grpAds');
  await press('#secAds .navcol:has(#tabBudgets) .navcol-h');   // its group, Optimise: a drop-down
  await press('#tabBudgets');
  await drawn();
  const menu = await ev(`[...document.querySelectorAll('#secAds .nav')].map(b => b.id)`);
  ok('in the menu right after Dayparting', menu.indexOf('tabBudgets') === menu.indexOf('tabDaypart') + 1, menu);
  let b = await boxes();
  eq('four boxes, in the PDF\'s order', b.map(x => x[0]), ['Spent this month', 'Monthly plan', 'Expected month end', 'Out of budget']);
  ok('Spent this month: every day of the month so far, both brands', near(num(b[0][1]), both(SPENT)), [b[0], both(SPENT)]);
  ok('…the Overview\'s own figure for the same days', near(num(b[0][1]), overviewMonth), [b[0][1], overviewMonth]);
  ok('Expected month end: what is spent, and the last 7 days\' average for the days left', near(num(b[2][1]), both(EXPECT)), [b[2], both(EXPECT)]);
  ok('no plan yet: the box says so and holds the way to set it', b[1][1] === '' && b[1][2] === 'Not set yet' && await txt('.bud-plan .bud-set') === 'Set the plan', b[1]);
  eq('Out of budget: the same count as the Overview', b[3], ['Out of budget', String(allOut), 'of 60 running campaigns']);
  let r = await rows();
  eq('25 of the 60 campaigns, the fullest first', [r.length, r[0][3], r[1][3]], [25, '112%', '98%']);
  eq('its columns', await ev(`[...document.querySelectorAll('#budTable thead th')].map(h => h.textContent.replace(/[ ▲▼]+$/, ''))`), ['Campaign', 'Daily budget', 'Spend a day', 'Share used', 'Days at 90%']);
  eq('one row, to the cent: budget, spend a day, share, and the nights whose budget was saved', r[0].slice(1), ['$10.00', '$11.20', '112%', '5 of 5']);
  eq('…89% is not out of budget, and has no such day', r[6].slice(3), ['89%', '0 of 5']);
  ok('the page opens on its title, bar, boxes and table: no sentence under the bar', (await txt('#budMsg')) === '' && !(await ev(`[...document.querySelectorAll('#paneBudgets .muted, #paneBudgets p')].some(e => e.getClientRects().length && !e.closest('.sx-drawer, .sx-pop') && e.textContent.trim())`)));
  ok('nothing of Placement\'s is read', !LOG.some(x => /^plc/.test(x.q.cache || '')));
  await shot('budgets-1440');
  await click('#budTable [data-budsort="budget"]');
  r = await rows();
  ok('a heading sorts: the biggest budget first', num(r[0][1]) >= num(r[1][1]) && num(r[0][1]) === 120, r.slice(0, 3));
  await click('#budTable [data-budsort="share"]');
  await click('#budTablePg [data-pkpg="2"]:not(.on)');
  r = await rows();
  eq('the last page holds the rest', [r.length, /Rows 51–60 of 60 campaigns/.test(await txt('#budTablePg'))], [10, true]);
  await click('.bud-out');
  r = await rows();
  eq('a press on Out of budget shows those alone, and the address says so', [r.length, await ev('location.hash')], [allOut, '#budgets?show=out']);
  await click('.bud-out');
  eq('…a second press shows all again', (await rows()).length, 25);
  await ev(`(() => { const q = document.getElementById('budQ'); q.value = 'doily'; q.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(500);
  r = await rows();
  ok('the search', r.length === 10 && r.every(x => /doily/i.test(x[0])), r.map(x => x[0]));
  await ev(`(() => { const s = document.getElementById('budBrand'); s.value = 'CPC'; s.dispatchEvent(new Event('change', { bubbles: true })); const q = document.getElementById('budQ'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(500);
  b = await boxes();
  ok('one brand: its own figures', near(num(b[0][1]), SPENT('CPC')) && b[3][2] === 'of 18 running campaigns', b);
  const link = await ev(`document.querySelector('#budTable a.camps-down').getAttribute('href')`);
  ok('a campaign\'s name opens it on Campaigns', /^#camp\?cp=CPC%3Ak1\d\d$/.test(link), link);
  await ev(`(() => { const s = document.getElementById('budBrand'); s.value = 'ALL'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);

  console.log('== the monthly plan ==');
  await click('.bud-plan .bud-set');
  eq('two months, a box a brand, the first one ready to type in', [await ev(`document.querySelectorAll('#budEdit input').length`), await ev(`document.activeElement.dataset.budin`)], [4, 'SP|' + YM]);
  const type = (k, v) => ev(`(() => { const i = document.querySelector('#budEdit [data-budin="${k}"]'); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await type('SP|' + YM, 'lots');
  await click('#budEdit .bud-save');
  ok('words are refused, nothing is saved', /Type an amount in dollars/.test(await txt('.bud-emsg')) && !(await ev(`window.__FB.writes.some(w => /adsSettings/.test(JSON.stringify(w)))`)), await txt('.bud-emsg'));
  // a plan the month will go over, for one brand: the other one has none yet
  const PLAN = { SP: Math.round(EXPECT('SP') * 0.9 / 100) * 100, CPC: Math.round(EXPECT('CPC') * 0.9 / 100) * 100 };
  await type('SP|' + YM, '$' + PLAN.SP.toLocaleString('en-US'));
  eq('…and the words go once it is typed again', await txt('.bud-emsg'), '');
  await shot('budgets-plan-typing');
  await click('#budEdit .bud-save');
  await until(`document.getElementById('budEdit').classList.contains('hide')`, 8000, 'the plan saved');
  b = await boxes();
  eq('one brand\'s plan: shown, and the missing one named; not compared with both brands\' spend', [b[1][1], b[1][2], /plan/.test(b[2][2])], [whole(PLAN.SP), 'Ridhi only. Cotton Print Club not set yet', false]);
  await click('#budPlanBtn');
  await type('CPC|' + YM, String(PLAN.CPC));
  await ev(`document.querySelector('#budEdit form').requestSubmit()`);
  await until(`document.getElementById('budEdit').classList.contains('hide')`, 8000, 'the second plan saved');
  b = await boxes();
  ok('both: the plan, how much is used, and how far over the month will end', b[1][1] === whole(PLAN.SP + PLAN.CPC) && b[1][2] === `${Math.round(both(SPENT) / (PLAN.SP + PLAN.CPC) * 100)}% used, day ${DONE} of ${LEN}`
    && near(num(b[2][2]), both(EXPECT) - PLAN.SP - PLAN.CPC) && / over the plan$/.test(b[2][2]), b);
  const saved = await ev(`JSON.stringify([...window.__FB.STORE.entries()].filter(([k]) => /^adsSettings/.test(k)))`);
  const S = Object.fromEntries(JSON.parse(saved));
  eq('kept in documents of their own, with who typed it', [S['adsSettings/budget_SP'].months[YM].plan, S['adsSettings/budget_CPC'].months[YM].plan, S['adsSettings/budget_SP'].months[YM].by], [PLAN.SP, PLAN.CPC, 'tester@example.com']);
  ok('Search Term Analysis\'s own documents are not touched', !S['adsSettings/SP'] && !S['adsSettings/CPC'], Object.keys(S));
  await sleep(400);
  await shot('budgets-plan-1440');
  await shot('budgets-plan-full', true);
  // the next visit reads them; last month's plan goes on into this one
  const last = add(FIRST, -1).slice(0, 7);
  MODE.store = { 'adsSettings/budget_SP': { v: 1, months: { [last]: { plan: 9000, by: 'someone@example.com', at: Date.now() - 30 * 864e5 } } }, 'adsSettings/budget_CPC': S['adsSettings/budget_CPC'] };
  await fresh();
  await go('budgets');
  await drawn();
  b = await boxes();
  eq('read again on the next visit; a month without a plan goes on with the last one typed, and says so', [b[1][1], /^[A-Z][a-z]{2}'s plan$/.test(await txt('.bud-plan .adx-chip'))], [whole(9000 + PLAN.CPC), true]);
  await click('#budPlanBtn');
  eq('…its box is empty, with that figure in grey', await ev(`(() => { const i = document.querySelector('#budEdit [data-budin="SP|${YM}"]'); return [i.value, i.placeholder]; })()`), ['', '9,000']);
  await ev(`window.__FB.STORE.set = () => { throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); }`);
  await type('SP|' + YM, '9500');
  await click('#budEdit .bud-save');
  await until(`/permission/.test(document.querySelector('.bud-emsg').textContent)`, 8000, 'the refusal in words');
  eq('a refused save: plain words, and what was typed is still there', [await txt('.bud-emsg'), await ev(`document.querySelector('#budEdit [data-budin="SP|${YM}"]').value`)], ["You don't have permission to save this.", '9500']);
  await H.ev(`document.querySelector('#budEdit [data-budcancel]').click()`);

  console.log('== every width, light and dark ==');
  for (const [w, h, m] of [[1440, 900], [1280, 800], [1170, 900], [760, 900], [390, 844, true]]) {
    await size(w, h, m);
    await sleep(700);
    ok(`${w} px: no sideways scroll`, (await sideways()) <= 0, await sideways());
    const cut = await ev(`[...document.querySelectorAll('#budBoxes .adx-box')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className + ' ' + e.scrollWidth + '/' + e.clientWidth)`);
    ok(`${w} px: nothing in a box is cut off`, !cut.length, cut);
    const top = await ev(`[...document.querySelectorAll('#budBoxes .adx-l')].map(e => Math.round(e.getBoundingClientRect().top - e.closest('.adx-box').getBoundingClientRect().top))`);
    ok(`${w} px: every box starts at its top`, Math.max(...top) - Math.min(...top) <= 1, top);
    // (a tablet and a phone scroll the table inside its card, as on every page of Advertising)
    if (w >= 1170) { const t = await ev(`(() => { const t = document.getElementById('budTable'); let p = t.parentElement; while (p && !/auto|scroll/.test(getComputedStyle(p).overflowX)) p = p.parentElement; return [Math.ceil(t.getBoundingClientRect().width), (p || t.parentElement).clientWidth]; })()`); ok(`${w} px: the whole table fits, no sideways scroll in it`, t[0] <= t[1] + 1, t); }
    await shot('budgets-' + w, w === 390);
  }
  await size(1440, 900);
  await sleep(400);
  for (const t of ['light', 'dark']) {
    await theme(t);
    const all = await H.measure('#paneBudgets');
    const dim = all.filter(x => x.ratio != null && x.ratio < x.need), small = all.filter(x => x.size < 12);
    ok(`${t}: every text on the page is readable`, all.length > 60 && !dim.length, [all.length, dim.slice(0, 6)]);
    ok(`${t}: no text under 12 px`, !small.length, small.slice(0, 6));
  }
  await shot('budgets-dark');
  await ev(`location.hash = '#trends'`);
  await until(`!!document.querySelector('#tOob .bud-of')`, 30000, 'the card in dark');
  await sleep(1500);
  const dk = (await H.measure('#tOob')).filter(x => x.ratio != null && x.ratio < x.need);
  ok('dark: every text on the Overview\'s card is readable', !dk.length, dk);
  await ev(`document.getElementById('tOob').scrollIntoView({ block: 'center' })`);
  await shot('budgets-overview-card-dark');
  await theme('light');

  console.log('== before the first nightly save, with nothing, and with a failed read ==');
  MODE.store = {};
  MODE.answer = answer(false);
  await fresh();
  await go('budgets');
  await drawn();
  b = await boxes();
  r = await rows();
  eq('no nightly save yet: the same figures, from the reports the pages already read; nothing is called out of budget', [b[3][1], b[3][2], r[0].slice(1), r[6][3], await ev(`document.querySelectorAll('#budTable .ui-badge.is-bad').length`)],
    ['—', 'not known yet: it takes two nights of saved budgets', ['$10.00', '$11.20', '112%'], '89%', 0]);
  eq('…without the column only the nightly save can fill', await ev(`document.querySelectorAll('#budTable thead th').length`), 4);
  await go('trends');
  await until(`!!document.querySelector('#tOob .bud-of')`, 45000, 'the card without a nightly save');
  eq('…on the Overview too: "—", and why', [await txt('#tOob .bud-n'), await txt('#tOob .bud-of'), await ev(`document.querySelectorAll('#tOob .bud-top a').length`)], ['—', 'not known yet: it takes two nights of saved budgets', 0]);

  console.log('== budgets just cut, and names that begin alike ==');
  MODE.answer = answer(true, CUT);
  await fresh();
  for (const [w, h, m] of [[1440, 900], [390, 844, true]]) {
    await size(w, h, m);
    await go('trends');
    await until(`!!document.querySelector('#tOob .bud-of')`, 45000, 'the card with cut budgets');
    eq(`${w} px: the three out of budget are counted, the four just cut are not, one night is not known`, [await txt('#tOob .bud-n'), await txt('#tOob .bud-cut b'), await txt('#tOob .bud-few')], ['3', '4', '1 not known yet']);
    const names = await ev(`[...document.querySelectorAll('#tOob .bud-nm')].map(e => { const z = e.lastElementChild, b = z.getBoundingClientRect(), c = e.getBoundingClientRect(); return { all: e.textContent, end: z.textContent, seen: b.right <= c.right + 1 && b.left >= c.left - 1, cut: e.firstElementChild.scrollWidth > e.firstElementChild.clientWidth }; })`);
    ok(`${w} px: each name shows its end, and no two look the same`, names.length === 3 && names.every(x => x.seen) && new Set(names.map(x => x.end)).size === 3 && names.every(x => LONG.includes(x.all)), names);
    const wide = await ev(`(() => { const c = document.getElementById('tOob').getBoundingClientRect(); return [...document.querySelectorAll('#tOob *')].filter(e => e.getBoundingClientRect().right > c.right + 1).length; })()`);
    ok(`${w} px: nothing stands out of the card, no sideways scroll`, !wide && (await sideways()) <= 0, [wide, await sideways()]);
    await sleep(1200);
    if (!m) ok('…and it is still a short card', await ev(`document.getElementById('tOob').getBoundingClientRect().height`) < 130, await ev(`document.getElementById('tOob').getBoundingClientRect().height`));
    await ev(`document.getElementById('tOob').scrollIntoView({ block: 'center' })`);
    await shot('budgets-cut-card-' + w);
    await press('#tOob .bud-cut');
    await drawn();
    r = await rows();
    eq(`${w} px: "Budget just cut" opens those four`, [r.length, await ev('location.hash'), await ev(`document.querySelectorAll('#budTable .ui-badge.is-bad').length`)], [4, '#budgets?show=cut', 0]);
    const why = await ev(`[...document.querySelectorAll('#budTable .bud-sub small')].map(e => e.textContent).sort()`);
    ok(`${w} px: …each with what it was, or what it spent, and when`, why.length === 4 && why.filter(t => /^was \$\d+\.00 on \d+ [A-Z][a-z]{2}$/.test(t)).length === 3 && why.filter(t => /^spent \$\d+\.\d\d on \d+ [A-Z][a-z]{2}$/.test(t)).length === 1, why);
    ok(`${w} px: Budgets does not scroll sideways`, (await sideways()) <= 0, await sideways());
    ok(`${w} px: the words under the count are whole`, /^of 60 running campaigns\. 1 not known yet$/.test(await txt('.bud-out .adx-note')) && await ev(`(e => e.scrollWidth <= e.clientWidth + 1)(document.querySelector('.bud-out .adx-note'))`), await txt('.bud-out .adx-note'));
    if (m) ok('…and a name has the whole width of its card', await ev(`document.querySelector('#budTable td.bud-name').getBoundingClientRect().width`) > 280, await ev(`document.querySelector('#budTable td.bud-name').getBoundingClientRect().width`));
    await shot('budgets-cut-list-' + w);
    await click('#budShow [data-budshow=""]');
    await sleep(300);
    await shot('budgets-cut-all-' + w, w === 390);
  }
  await size(1440, 900);
  MODE.answer = null;
  MODE.empty = true;
  await fresh();
  await go('budgets');
  await drawn();
  b = await boxes();
  ok('nothing in Sellora yet: "—" and words, never $0 as a figure', b[0][1] === '—' && b[2][1] === '—' && b[3][1] === '—' && /No campaign budgets in Sellora yet/.test(await txt('#budTable')), [b, await txt('#budTable')]);
  await go('trends');
  await sleep(6000);
  ok('…and no card on the Overview', await ev(`document.getElementById('tOob').classList.contains('hide') || !document.getElementById('tOob').querySelector('.bud-of')`));
  MODE.empty = false;
  MODE.fail = true;
  await fresh();
  await go('budgets');
  await drawn();
  ok('a failed read says so, with Try again', /stand-in: the read failed/.test(await txt('#budTable')) && await ev(`!!document.querySelector('#budTable [data-budretry]')`), await txt('#budTable'));
  MODE.fail = false;
  MODE.answer = answer(true);
  await click('#budTable [data-budretry]');
  await until(`document.querySelectorAll('#budTable tr.bud-row').length === 25`, 20000, 'the campaigns after Try again');
  ok('…which reads again', true);

  const errs = H.errs.filter(e => !/stand-in/.test(e));
  ok('no error in the browser', !errs.length, errs.slice(0, 4));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  setTimeout(() => process.exit(fail ? 1 : 0), 400);
})().catch(e => {
  console.log('  FAIL stopped: ' + (e && e.stack || e));
  console.log(`\n${pass} passed, ${fail + 1} failed`);
  try { H && H.stop(); } catch { /* gone */ }
  setTimeout(() => process.exit(1), 400);
});
