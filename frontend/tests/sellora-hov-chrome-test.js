/* OUR OWN TEST: Dashboard › Overview (2 Jan 2027) in a real browser (headless Chrome), with real clicks, over
 * tests/sellora-ads-harness.js: the page as the Sellora build makes it, made-up figures, an in-memory Firebase, every outside
 * address blocked. Nothing real is reached or saved.
 * What it checks: a copy that still asks the old backend says so in plain words, with Try again; the menu (Dashboard is a module
 * of two screens), the trail and the title; the three cards against the made-up figures worked out by sales/hov-calc.js; a month
 * with no ad figures shows dashes and says why, a month with one shows the figures; a parent unfolds to its children by click
 * and by key; Ridhi, CPC and My Whimsical Corner, and the address that keeps the choice; the month choice; one backend call per
 * brand and month and nothing but reads; no sideways scroll at 1440, 1170, 760 and 390 px; every text readable, none under
 * 12 px, in light and dark.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-hov-chrome-test.js */
'use strict';
const fs = require('fs'), path = require('path');
const { canRun, start, sleep, TODAY } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 700) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const C = new Function(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'sales', 'hov-calc.js'), 'utf8') + '\nreturn { hovYmAdd, hovYmName, hovDaysIn, hovView, hovKids };')();
const J = JSON.stringify, r2 = v => Math.round(v * 100) / 100;

/* ---------------- a made-up account: the months from January 2025 to this month, for both brands ---------------- */
const CUR = TODAY.slice(0, 7), PREV = C.hovYmAdd(CUR, -1), FROM = '2025-01';
const MONTHS = []; for (let ym = FROM; ym <= CUR; ym = C.hovYmAdd(ym, 1)) MONTHS.push(ym);
const NAMES = ['Made-up table runner', 'Made-up linen napkins', 'Made-up woven placemats', 'Made-up throw pillow cover', 'Made-up lace doily', 'Made-up burlap roll', 'Made-up tea towel',
  'Made-up cushion cover', 'Made-up quilted throw', 'Made-up table cloth', 'Made-up bread basket', 'Made-up apron'];
// launched: how many months before this one the parent first sold (99 = since the first month)
const LAUNCH = { SP: [99, 99, 99, 14, 9, 7, 5, 4, 2, 1, 0, 99], CPC: [99, 99, 10, 6, 3, 1, 99, 5, 2, 0] };
const MWC = { SP: [], CPC: [6, 7, 8, 9] };
function account(brand) {
  const day = Number(TODAY.slice(8, 10)), scale = ym => (ym === CUR ? day / C.hovDaysIn(CUR) : 1);
  const P = LAUNCH[brand].map((ago, i) => {
    const f = ago === 99 ? FROM : C.hovYmAdd(CUR, -ago), n = 2 + (i % 4), mwc = MWC[brand].includes(i);
    return { k: 'B0' + brand + 'PAR' + String(i).padStart(3, '0'), t: (mwc ? 'Made-up Whimsical Corner ' : '') + NAMES[i % NAMES.length] + (mwc ? '' : ' set'), f, n, g: mwc ? 'mwc' : undefined,
      kids: Array.from({ length: n }, (_, k) => ({ a: 'B0' + brand + String(i).padStart(2, '0') + 'KID' + k, t: NAMES[i % NAMES.length] + ', size ' + (k + 1), f: C.hovYmAdd(f, Math.min(k, 2)) > CUR ? f : C.hovYmAdd(f, Math.min(k, 2)) })) };
  });
  P.push({ k: 'GONE', t: 'Not in the catalog (deleted listings)', f: FROM, n: 0, gone: 1, kids: [{ a: 'B0' + brand + 'DELETED1', t: '', f: FROM }] });
  const hasAds = ym => ym !== CUR && ym !== C.hovYmAdd(CUR, -4);            // this month and one old month have no ad report
  const kidRow = (i, k, ym) => {
    const kid = P[i].kids[k], mi = MONTHS.indexOf(ym);
    if (ym < kid.f || (P[i].gone && ym > PREV)) return null;      // the deleted listings sold until last month
    const s = r2((120 + ((i * 37 + k * 11 + mi * 7) % 90) * 9) * scale(ym)), u = Math.max(1, Math.round(s / 31)), o = Math.max(1, u - (k % 2));
    return [i, kid.a, kid.t, s, u, o, hasAds(ym) ? r2(s * 0.11) : null, hasAds(ym) ? r2(s * 0.42) : null, kid.f];
  };
  const m = {}, ads = {}, orders = {}, amz = {}, kidsOf = {};
  MONTHS.forEach(ym => {
    const rows = []; let tot = 0, units = 0, ord = 0;
    kidsOf[ym] = [];
    P.forEach((p, i) => {
      const ks = p.kids.map((_, k) => kidRow(i, k, ym)).filter(Boolean);
      if (!ks.length) return;
      kidsOf[ym].push(...ks);
      const sum = j => r2(ks.reduce((a, x) => a + x[j], 0));
      rows.push([i, sum(3), sum(4), sum(5), ks.length, hasAds(ym) ? sum(6) : null, hasAds(ym) ? sum(7) : null]);
      tot += sum(3); units += sum(4); ord += sum(5);
    });
    m[ym] = rows;
    if (hasAds(ym)) ads[ym] = ['sd', 'sp'];
    orders[ym] = Math.round(ord * 0.93);
    amz[ym] = [r2(tot * 1.004), units, ym === CUR ? day : C.hovDaysIn(ym), ym === CUR ? TODAY : ym + '-' + C.hovDaysIn(ym)];
  });
  return { P, m, ads, orders, amz, kidsOf };
}
const ACC = { SP: account('SP'), CPC: account('CPC') };
const ASKED = [];
function answer(q) {
  if (q.route !== 'hov:months') return undefined;
  ASKED.push(q.brand + '|' + (q.month || ''));
  return build(q.brand, q.month);
}
// The backend's answer for a brand and a month (no month: this one).
function build(brand, monthIn) {
  const b = brand === 'CPC' ? 'CPC' : 'SP', X = ACC[b], month = monthIn || CUR, prev = C.hovYmAdd(month, -1);
  const kids = {}; [prev, month].forEach(ym => { if (X.kidsOf[ym]) kids[ym] = X.kidsOf[ym]; });
  return { ok: true, at: TODAY + 'T08:00:00Z', day: TODAY, cur: CUR, adsAt: '', amzAt: '', catalog: 100, brand: b, from: FROM, month, prev, months: MONTHS,
    parents: X.P.map(p => { const o = { k: p.k, t: p.t, f: p.f, n: p.n }; if (p.g) o.g = p.g; if (p.gone) o.gone = 1; return o; }),
    m: X.m, kids, ads: X.ads, orders: X.orders, amz: X.amz, amzAds: {} };
}
const viewOf = (b, month, grp) => C.hovView(build(b, month), { month, grp: grp || '' });
const money = v => '$' + Math.round(v).toLocaleString('en-US');

let H = null;
(async () => {
  H = await start();
  const { ev, until, txt, click, shot, size, theme, MODE } = H;
  MODE.answer = answer;
  const drawn = () => until(`!!document.querySelector('#paneHov .hov-cards') && !document.querySelector('#paneHov .pk-loading')`, 20000, 'the Overview drawn');
  const sideways = () => ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  const cards = () => ev(`[...document.querySelectorAll('#paneHov .hov-card')].map(c => ({ tag: c.querySelector('.hov-tag').textContent.trim(), big: c.querySelector('.hov-big').textContent.trim(),
    rows: [...c.querySelectorAll('.hov-mini tbody tr')].map(r => [...r.children].map(x => x.textContent.trim())) }))`);
  const rowKeys = () => ev(`[...document.querySelectorAll('#paneHov tr.hov-prow')].map(r => r.dataset.hovrow)`);

  console.log('== a copy that still asks the old backend ==');
  await H.open('hov');
  await until(`!!document.querySelector('#paneHov .pk-error, #paneHov .hov-cards')`, 20000, 'the first drawing');
  ok('it says in plain words that the page needs new Sellora\'s backend, with Try again', /needs new Sellora's backend/.test(await txt('#paneHov')) && await ev(`!!document.querySelector('#paneHov [data-hovretry]')`), await txt('#paneHov'));
  ok('…and asked the backend nothing', ASKED.length === 0, ASKED);
  await ev(`(() => { window.SELLORA_BACKEND = { newBackendUrl: location.origin + '/exec', 'default': 'new', routes: {} }; return true; })()`);
  await click('#paneHov [data-hovretry]');
  await drawn();
  ok('on new Sellora: Try again reads it', ASKED.length === 1 && ASKED[0] === 'SP|', ASKED);

  console.log('== the menu, the trail and the title ==');
  const nav = await ev(`({ on: [...document.querySelectorAll('#sideNav .nav.on')].map(b => b.id), here: [...document.querySelectorAll('#sideNav .navgrp.here')].map(b => b.id),
    title: document.getElementById('pageTitle').textContent.trim(), crumb: document.getElementById('pageCrumb').textContent.replace(/\\s+/g, ' ').trim(),
    items: [...document.querySelectorAll('#secDash .nav')].filter(a => !a.classList.contains('hide')).map(a => a.textContent.trim()) })`);
  ok('Dashboard holds two screens: Dashboard and Overview', J(nav.items) === J(['Dashboard', 'Overview']), nav.items);
  ok('Overview is the screen on view, inside Dashboard', J(nav.on) === J(['tabHov']) && J(nav.here) === J(['grpDash']), nav);
  ok('the title is Overview and the trail starts with Dashboard', nav.title === 'Overview' && /^Dashboard/.test(nav.crumb), nav);
  ok('Advertising\'s own Overview is still there, untouched', await ev(`!!document.getElementById('tabTrends') && !!document.getElementById('paneTrends')`));

  console.log('== this month: the cards against the made-up figures ==');
  const V = viewOf('SP', CUR);
  let c = await cards();
  ok('three cards: all of Ridhi, new, old', c.length === 3 && /All of Ridhi/i.test(c[0].tag) && /^New/i.test(c[1].tag) && /^Old/i.test(c[2].tag), c.map(x => x.tag));
  ok('the sales of each are the sums of sales/hov-calc.js', c[0].rows[0][1] === money(V.total.s) && c[1].rows[0][1] === money(V.cards.neu.now.s) && c[2].rows[0][1] === money(V.cards.old.now.s),
    [c.map(x => x.rows[0][1]), money(V.total.s), money(V.cards.neu.now.s), money(V.cards.old.now.s)]);
  ok('new and old add up to the whole', Math.abs(V.cards.neu.now.s + V.cards.old.now.s - V.total.s) < 0.01 && V.cards.neu.parents > 0 && V.cards.old.parents > 0);
  ok('the month before is beside it', c[0].rows[0][2] === money(V.totalWas.s), [c[0].rows[0], money(V.totalWas.s)]);
  ok('no ad report this month: ad sales, ad spend, ACoS and TACoS are dashes, never $0 or 0%', c.every(x => [1, 2, 3, 4].every(i => x.rows[i][1] === '—')), c[0].rows);
  ok('…and the page says why', /No ad figures per product for .* yet/.test(await txt('#paneHov .hov-notes')), await txt('#paneHov .hov-notes'));
  ok('the month before has its report: figures there', c[0].rows[1][2] === money(V.totalWas.as) && c[0].rows[2][2] === money(V.totalWas.sp), c[0].rows);
  ok('the page compares the whole account with Amazon\'s own total', /Amazon's Business Reports/.test(await txt('#paneHov .hov-notes')));
  ok('every parent with a sale has a row, best seller first', J(await rowKeys()) === J(V.rows.slice().sort((a, b) => b.now.s - a.now.s || (a.k < b.k ? -1 : 1)).map(r => r.k)), await rowKeys());
  ok('the deleted listings are one row, named as such', /Not in the catalog \(deleted listings\)/.test(await txt('#paneHov .hov-tbl')));
  await shot('hov-1440', true);

  console.log('== a parent and its children ==');
  const first = (await rowKeys())[0], pi = V.rows.find(r => r.k === first).i;
  await click(`#paneHov tr.hov-prow[data-hovrow="${first}"] .hov-name`);
  await sleep(200);
  const kids = await ev(`[...document.querySelectorAll('#paneHov tr.hov-kid')].map(r => r.querySelector('.hov-name b').textContent.trim())`);
  const want = C.hovKids(build('SP', CUR), CUR, pi).map(k => k.a);
  ok('a click unfolds its children, best seller first', J(kids) === J(want) && kids.length > 1, [kids, want]);
  ok('…and the row says it is open', await ev(`document.querySelector('#paneHov tr.hov-prow[data-hovrow="${first}"]').getAttribute('aria-expanded') === 'true'`));
  await ev(`document.querySelector('#paneHov tr.hov-prow[data-hovrow="${first}"]').focus()`);
  await H.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await H.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await sleep(200);
  ok('Enter on the row folds it again', (await ev(`document.querySelectorAll('#paneHov tr.hov-kid').length`)) === 0);

  console.log('== another month ==');
  await ev(`(() => { const s = document.getElementById('hovMonth'); s.value = ${J(PREV)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await until(`/month=${PREV}/.test(location.hash) && !!document.querySelector('#paneHov .hov-cards')`, 10000, 'the month before on view');
  await sleep(300);
  const VP = viewOf('SP', PREV);
  c = await cards();
  ok('the month before, whole: its ad figures and ratios are shown', c[0].rows[0][1] === money(VP.total.s) && c[0].rows[1][1] === money(VP.total.as) && c[0].rows[2][1] === money(VP.total.sp)
    && c[0].rows[3][1] === VP.total.acos.toFixed(1) + '%' && c[0].rows[4][1] === VP.total.tacos.toFixed(1) + '%', [c[0].rows, VP.total]);
  ok('…and no "no ad figures" line', !/No ad figures per product/.test(await txt('#paneHov .hov-notes')));
  ok('the address keeps the month', /#hov\?.*month=/.test(await ev('location.hash')), await ev('location.hash'));
  ok('one call for this month and one for that: nothing asked twice', J(ASKED) === J(['SP|', 'SP|' + PREV]), ASKED);

  console.log('== CPC and My Whimsical Corner ==');
  await click('#paneHov [data-hovbrand="CPC"]');
  await until(`/brand=CPC/.test(location.hash) && !!document.querySelector('#paneHov [data-hovgrp]') && !!document.querySelector('#paneHov .hov-cards')`, 10000, 'CPC on view');
  await sleep(300);
  const VC = viewOf('CPC', PREV, 'cpc'), VW = viewOf('CPC', PREV, 'mwc');
  c = await cards();
  ok('CPC shows a second choice: CPC and My Whimsical Corner', J(await ev(`[...document.querySelectorAll('#paneHov [data-hovgrp]')].map(b => b.textContent.trim())`)) === J(['CPC', 'My Whimsical Corner']));
  ok('CPC without My Whimsical Corner', c[0].rows[0][1] === money(VC.total.s) && J((await rowKeys()).slice().sort()) === J(VC.rows.map(r => r.k).sort()), [c[0].rows[0], money(VC.total.s)]);
  await click('#paneHov [data-hovgrp="mwc"]');
  await until(`/grp=mwc/.test(location.hash)`, 10000, 'My Whimsical Corner on view');
  await sleep(300);
  c = await cards();
  ok('My Whimsical Corner: only its own parents', c[0].rows[0][1] === money(VW.total.s) && J((await rowKeys()).slice().sort()) === J(VW.rows.map(r => r.k).sort()) && VW.rows.length >= 2 && VW.rows.every(r => r.mwc), [c[0].rows[0], money(VW.total.s), await rowKeys()]);
  ok('the two add up to CPC\'s account', Math.abs(VC.total.s + VW.total.s - viewOf('CPC', PREV, '').total.s) < 0.01);
  ok('one more call, for CPC; switching to My Whimsical Corner asked nothing', J(ASKED) === J(['SP|', 'SP|' + PREV, 'CPC|' + PREV]), ASKED);
  ok('Ridhi shows no such choice', (await click('#paneHov [data-hovbrand="SP"]'), await sleep(400), await ev(`!document.querySelector('#paneHov [data-hovgrp]')`)));
  ok('…and the page only read: every call a GET, none but hov:months for this page', H.LOG.filter(x => x.q.route === 'hov:months').every(x => x.method === 'GET') && !H.LOG.some(x => x.method === 'POST' && /hov/.test(J(x.q))));

  console.log('== widths, light and dark ==');
  await ev(`(() => { const s = document.getElementById('hovMonth'); s.value = ${J(CUR)}; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  await sleep(500);
  for (const w of [1440, 1170, 760, 390]) {
    await size(w, 900, w < 800);
    await sleep(500);
    ok(`${w} px: no sideways scroll`, (await sideways()) <= 0, await sideways());
    const cut = await ev(`[...document.querySelectorAll('#paneHov .hov-card')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className + ' ' + e.scrollWidth + '/' + e.clientWidth)`);
    ok(`${w} px: nothing is cut off in a card`, !cut.length, cut);
    if (w !== 1440) await shot('hov-' + w, w === 390);
  }
  await size(1440, 900);
  await sleep(400);
  for (const t of ['light', 'dark']) {
    await theme(t);
    const all = await H.measure('#paneHov');
    const dim = all.filter(x => x.ratio != null && x.ratio < x.need), small = all.filter(x => x.size < 12);
    ok(`${t}: every text on the page is readable`, all.length > 60 && !dim.length, [all.length, dim.slice(0, 6)]);
    ok(`${t}: no text under 12 px`, !small.length, small.slice(0, 6));
  }
  await shot('hov-dark', true);
  await theme('light');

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
