/* OUR OWN TEST: "Pause these" by the Advertising Overview's "Out of stock, still spending" chip (21 Dec 2026), in a real browser
 * (headless Chrome) with real clicks. The stand-ins are tests/sellora-ads-harness.js's: the page as the Sellora build makes it
 * (the PPC layout on) without the backend switch, a stand-in backend that logs every call and answers none of them with a
 * change, and an in-memory Firebase; every outside address is blocked. Nothing here can pause anything: the only backend is the
 * stand-in, and it answers the one Apply this test sends with "not in this check".
 * The test's own data: FBA stock 0 for RUN-01, MAT-01 (Ridhi) and CPC-NAVY-18 (Cotton Print Club), through the harness's
 * optional MODE.store, and two more running product ads of MAT-01 in the ad-group cache, both WITHOUT an ad group id: one in
 * campaign c2 (Amazon's record gives that campaign one ad group, a2, so it is found there) and one in c9 (in no record: listed,
 * marked, left out of the call).
 * What it checks:
 *   (a) an admin sees "Pause these" by the chip; it opens a list of exactly the SKUs of the suggestion, grouped by campaign, with
 *       the suggestion's own spend per product ad, per campaign and in total;
 *   (b) with Apply locked, the button of the list is the one locked "Apply to Amazon" of every page, disabled, and says why, with Inventory
 *       Guard as the way to act today; Esc closes the list; THE SWITCH ALONE (config/adsApply on, editor and route true, the safety checks not
 *       built): still disabled, naming the safety checks;
 *   (c) an account that is not admin sees no "Pause these" (the chip and its link as before);
 *   (d) config/adsApply { on, editor, route, dryRun } and the safety checks built: Pause opens; the confirm lists exactly those product ads (SKU · campaign · ad
 *       group) and their count; Cancel sends nothing; "Pause N ads" sends ONE ads:'apply' request with dryRun true to the stand-in,
 *       a PUT /sp/productAds per product ad and no /sp/campaigns call, each a review item (reason stock, card oos, act pause-ad);
 *   (e) every other step sent no ads:'apply' at all;
 *   (f) the list and the confirm in light and in dark: theme colours (the box follows --card, text readable), no fixed colour.
 * Screenshots go to ADS_SHOTS (or the system's temp folder).
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-pause-chrome-test.js */
'use strict';
const { canRun, start, CACHE, TODAY, add, sunday } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

// FBA stock (Firestore stock/{brand}, as Listing Health saves it): three advertised SKUs at 0. And the weekly store (audit/weekly
// + weeklyrows, PPC & Organic's): each of the three still spent in the last finished week, so the suggestion keeps them.
const LAST_WK = add(sunday(TODAY), -7);
const STOCK = { 'stock/SP': { m: { 'RUN-01': 0, 'NAP-01': 50, 'MAT-01': 0 }, n: 3 }, 'stock/CPC': { m: { 'CPC-NAVY-18': 0, 'CPC-OLIVE-18': 20 }, n: 2 },
  'audit/weekly': { weeks: [LAST_WK], chunks: 1 },
  'weeklyrows/0': { r: { B0RUNNER01: { brand: 'SP', weeks: { [LAST_WK]: { spend: 41.25, rev: 900 } } }, B0MAT00001: { brand: 'SP', weeks: { [LAST_WK]: { spend: 3, rev: 60 } } },
    B0CPCNAVY1: { brand: 'CPC', weeks: { [LAST_WK]: { spend: 18.4, rev: 300 } } } } } };
// Two running product ads of MAT-01 with no ad group id in the ad-group cache (this test's own rows; the harness is not changed).
CACHE.adGroup.d.SP.rows.push({ cid: 'c2', a: 'B0MAT00001', sku: 'MAT-01', s: 30, sp: 12, c: 20, o: 1, i: 400, st: 'E' },
  { cid: 'c9', a: 'B0MAT00001', sku: 'MAT-01', s: 0, sp: 8, c: 10, o: 0, i: 200, st: 'E' });
// What may be paused: campaign · ad group · SKU (the c9 ad has no ad group on record).
const WANT = ['SP|c1|a1|RUN-01', 'SP|c3|a3|RUN-01', 'CPC|c1p|a1p|CPC-NAVY-18', 'CPC|c3p|a3p|CPC-NAVY-18', 'SP|c2|a2|MAT-01'].sort();
const NOT_ADMIN = { admin: false, tabs: ['trends', 'st', 'health'], brands: ['SP', 'CPC'] };

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, click, key, errs, LOG } = H;
  const J = async code => JSON.parse(await Hm(`JSON.stringify(${code})`));
  const applies = () => LOG.filter(x => x.method === 'POST' && x.body && x.body.ads === 'apply');
  const shown = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && !e.classList.contains('hide') && e.getClientRects().length > 0; })()`);
  const money = t => Math.round(Number(String(t).replace(/[^0-9.-]/g, '')));
  const chip = '#tStake .adt-sk-chip[data-f="oosSpend"]';
  // the strip is one line; Review opens the rest of it, "Pause these" among it
  const pauseThese = async () => { if (!(await ev(`document.getElementById('tStake').classList.contains('is-open')`))) await click('#tStake .adt-sk-review'); await click('#tStake .adt-sk-pause'); };
  const overview = async () => {
    await H.open('trends', 15000);
    await until(`!!document.querySelector(${JSON.stringify(chip)})`, 40000, 'the "Out of stock, still spending" chip');
    await H.settle();
  };
  // The suggestion itself, as the bar holds it: its SKUs, each SKU's spend per campaign and its product ads.
  const finding = () => J(`(() => { const f = ADSH.list().find(x => x.id === 'oosSpend' && x.st === 'found');
    return f && { v: f.money.v, skus: f.skus.map(r => ({ brand: r.brand, sku: r.sku, sp: r.sp, wk: r.wk, per: r.per, ads: r.ads })) }; })()`);
  // The list on screen: each campaign row and each product-ad row, in order.
  const panel = () => J(`(() => {
    const P = document.getElementById('tPause');
    const rows = [...P.querySelectorAll('tbody tr')].map(tr => ({ camp: tr.classList.contains('adp-camp'), k: tr.dataset.k, sku: tr.dataset.sku || '', ok: tr.dataset.ok,
      sp: Number((tr.querySelector('[data-sp]') || {}).dataset ? tr.querySelector('[data-sp]').dataset.sp : NaN), cells: [...tr.children].map(td => td.textContent.replace(/\\s+/g, ' ').trim()) }));
    const tot = P.querySelector('tfoot [data-sp]');
    return { rows, totSp: tot ? Number(tot.dataset.sp) : null, totTxt: tot ? tot.textContent.trim() : '', foot: P.querySelector('tfoot').textContent.replace(/\\s+/g, ' ').trim(), footCells: [...P.querySelectorAll('tfoot td')].map(td => td.textContent.trim()),
      head: [...P.querySelectorAll('thead th')].map(th => th.textContent.replace(/\\s+/g, ' ').trim()),
      go: (() => { const b = document.getElementById('tPauseGo'); return { dis: b.disabled, text: b.textContent.trim(), title: b.title }; })(),
      why: document.getElementById('tPauseWhy').textContent.replace(/\\s+/g, ' ').trim(), seen: document.getElementById('tPauseWhy').innerText.replace(/\\s+/g, ' ').trim(),
      see: (P.querySelector('#tPauseWhy a.adp-see') || {}).getAttribute ? P.querySelector('#tPauseWhy a.adp-see').getAttribute('href') : null,
      html: P.innerHTML };
  })()`);
  const footReady = () => until(`(() => { const w = document.getElementById('tPauseWhy'); return !!w && !/^Checking/.test(w.textContent.trim()); })()`, 15000, 'the switches read');

  /* ================= (a) and (b): an admin, Apply not switched on ================= */
  console.log('== (a) an admin: "Pause these" by the chip, the list of exactly the suggestion\'s product ads ==');
  H.MODE.store = Object.assign({}, STOCK);
  await overview();
  const F = await finding();
  eq('the suggestion names the three out-of-stock SKUs (RUN-01, CPC-NAVY-18, MAT-01)', F.skus.map(r => r.sku).sort(), ['CPC-NAVY-18', 'MAT-01', 'RUN-01']);
  const strip = await ev(`(() => { const c = document.querySelector(${JSON.stringify(chip)}), s = c && c.nextElementSibling, p = s && s.nextElementSibling;
    return { see: s ? s.className + ' ' + s.getAttribute('href') : '', pause: p ? p.className + ' | ' + p.textContent.trim() : '', n: document.querySelectorAll('.adt-sk-pause').length }; })()`);
  ok('the chip, then "See these campaigns" (Inventory Guard), then "Pause these" beside it — once', /^adt-sk-see #invguard\?box=oos/.test(strip.see) && strip.pause === 'adt-sk-pause | Pause these' && strip.n === 1, strip);
  ok('nothing on screen before it is pressed: no list, no confirm', !(await shown('#tPause')) && !(await shown('#tPauseConf')));
  await ev(`document.getElementById('tStake').scrollIntoView({ block: 'center' })`);
  await H.settle();
  await H.shot('ads-pause-these-0-strip-light');
  await pauseThese();
  await until(`(() => { const e = document.getElementById('tPause'); return !!e && !e.classList.contains('hide'); })()`, 5000, 'the list');
  await footReady();
  const P = await panel();
  ok('the list is a dialog, in the Overview\'s pane', await ev(`(() => { const e = document.getElementById('tPause'); return e.getAttribute('role') === 'dialog' && e.getAttribute('aria-modal') === 'true' && !!e.closest('#paneTrends') && e.classList.contains('sta-modal'); })()`));
  eq('the columns: SKU, ASIN, ad group, 30-day ad spend, last week', P.head.map(h => h.replace(/Last week.*/, 'Last week')), ['SKU', 'ASIN', 'Ad group', 'Ad spend, 30 days', 'Last week']);
  const ads = P.rows.filter(r => !r.camp), camps = P.rows.filter(r => r.camp);
  eq('exactly the SKUs of the suggestion, no other', [...new Set(ads.map(r => r.sku))].sort(), F.skus.map(r => r.sku).sort());
  eq('one row per running product ad behind the figure (the suggestion\'s own rows)', ads.length, F.skus.reduce((t, r) => t + r.ads.length, 0));
  let grouped = true, cur = '';
  P.rows.forEach(r => { if (r.camp) cur = r.k; else if (r.k !== cur) grouped = false; });
  ok('grouped by campaign: each product ad sits under its campaign\'s row', grouped && camps.length === new Set(camps.map(r => r.k)).size && camps.length === 6, camps.map(r => r.k));
  // each campaign's spend = the suggestion's spend per campaign (per), added over its SKUs
  const perCamp = {};
  F.skus.forEach(r => Object.entries(r.per).forEach(([k, v]) => { perCamp[k] = (perCamp[k] || 0) + v; }));
  ok('each campaign\'s 30-day spend is the suggestion\'s own (its spend per campaign, over its SKUs)', camps.every(r => Math.abs(r.sp - perCamp[r.k]) < 0.005) && Object.keys(perCamp).length === camps.length,
    camps.map(r => [r.k, r.sp, perCamp[r.k]]));
  ok('…and on screen as the suggestion shows money (whole dollars)', camps.every(r => money(r.cells[1]) === Math.round(perCamp[r.k])), camps.map(r => r.cells));
  const adSp = {};
  F.skus.forEach(r => r.ads.forEach(x => { adSp[r.brand + '|' + x.cid + '|' + r.sku] = (adSp[r.brand + '|' + x.cid + '|' + r.sku] || 0) + x.sp; }));
  ok('each product ad\'s spend is the suggestion\'s row for it', ads.every(r => Math.abs(r.sp - adSp[r.k + '|' + r.sku]) < 0.005), ads.map(r => [r.k, r.sku, r.sp]));
  ok('the total is the suggestion\'s money ($' + Math.round(F.v) + ', its 30-day ad spend) and counts its SKUs', Math.abs(P.totSp - F.v) < 0.005 && money(P.totTxt) === Math.round(F.v)
    && /Total · 3 SKUs · 6 product ads in 6 campaigns/.test(P.foot), [P.totSp, F.v, P.foot]);
  const wk = F.skus.filter(r => r.wk != null).reduce((t, r) => t + r.wk, 0);
  eq('the weekly store is read: each SKU\'s last full week as the suggestion has it', F.skus.map(r => [r.sku, r.wk]).sort(), [['CPC-NAVY-18', 18.4], ['MAT-01', 3], ['RUN-01', 41.25]]);
  ok('the last full week: each SKU the suggestion\'s figure, the total each product once', ads.every(r => { const s = F.skus.find(x => x.sku === r.sku); return r.cells[4] === (s.wk == null ? '—' : '$' + Math.round(s.wk).toLocaleString('en-US')); })
    && P.footCells[2] === (F.skus.some(r => r.wk != null) ? '$' + Math.round(wk).toLocaleString('en-US') : '—'), [ads.map(r => r.cells[4]), P.footCells, wk]);
  const c2 = ads.find(r => r.k === 'SP|c2'), c9 = ads.find(r => r.k === 'SP|c9');
  ok('a product ad with no ad group id is found in Amazon\'s record when its campaign has one ad group (c2 → "Napkins auto")', !!c2 && c2.ok === '1' && c2.cells[2] === 'Napkins auto', c2);
  ok('…one in no record is listed, marked "Can\'t pause from here: no ad group on record", and left out', !!c9 && c9.ok === '0' && /Can't pause from here: no ad group on record/.test(c9.cells[2]), c9);
  ok('every row with an ad group is tinted out of stock (the suggestion\'s light red)', await ev(`[...document.querySelectorAll('#tPause tr.adp-ad[data-ok="1"]')].every(tr => tr.classList.contains('adh-k0'))`));
  ok('the ASIN is a link to its Amazon page (the page kit\'s)', /<a class="pk-asin" href="https:\/\/www\.amazon\.com\/dp\/B0RUNNER01"/.test(P.html));
  ok('the list says it pauses only these products\' ads, never a whole campaign', /never a whole campaign/.test(P.html) && /other products may be in stock, and keep running/.test(P.html));
  await H.shot('ads-pause-these-1-list-light');

  console.log('== (b) Pause is disabled, and says why ==');
  ok('the button is on screen, disabled: the same locked "Apply to Amazon" as on every page', P.go.dis === true && P.go.text === '🔒 Apply to Amazon', P.go);
  ok('its line says why in a few plain words, the same as on every page', P.seen.startsWith("Apply is locked: Sellora can't change ads at Amazon yet."), P.seen);
  ok('…the button itself names what it waits for (its title): the Editor role, the route, the safety checks, the switch', /^Waiting for: .*Editor role.*The backend's Apply and Undo route.*The safety checks on the server.*Apply switched on/.test(P.go.title), P.go.title);
  ok('…and offers Inventory Guard ("See these campaigns") as the way to act today', P.see === '#invguard?box=oos' && /To act today: See these campaigns in Inventory Guard/.test(P.why), [P.see, P.why]);
  await click('#tPauseGo');
  ok('a click on the disabled Pause opens nothing', !(await shown('#tPauseConf')));
  await key('Escape');
  ok('Esc closes the list', !(await shown('#tPause')));
  ok('…and focus goes back to "Pause these"', await ev(`document.activeElement && document.activeElement.classList.contains('adt-sk-pause')`));
  eq('(e) nothing was sent: no ads:\'apply\' request', applies().length, 0);

  /* ================= (f) light and dark ================= */
  console.log('== (f) the list in light and in dark ==');
  const look = () => ev(`(() => {
    const box = document.querySelector('#tPause .modalbox'), t = document.createElement('div');
    t.style.cssText = 'background:var(--card);color:var(--ink)'; box.appendChild(t);
    const want = getComputedStyle(t); const r = { want: [want.backgroundColor, want.color] }; t.remove();
    const s = getComputedStyle(box), b = getComputedStyle(document.querySelector('#tPause .sta-mh b')), go = getComputedStyle(document.getElementById('tPauseGo'));
    return Object.assign(r, { bg: s.backgroundColor, ink: b.color, go: [go.backgroundColor, go.color, go.opacity] });
  })()`);
  await pauseThese();
  await footReady();
  const L1 = await look();
  const low = list => list.filter(x => x.ratio != null && x.ratio < x.need).map(x => `${x.text} (${x.ratio} < ${x.need}, ${x.sel})`);
  ok('light: the box follows --card, its heading --ink', L1.bg === L1.want[0] && L1.ink === L1.want[1], L1);
  const m1 = await H.measure('#tPause .modalbox');
  ok('light: every piece of text in the list reads at 4.5:1 (3:1 large), the disabled Pause too', m1.length > 20 && !low(m1).length, low(m1).join(' · ') || m1.length);
  await H.theme('dark');
  const L2 = await look();
  ok('dark: the box follows dark --card and --ink (not the light ones)', L2.bg === L2.want[0] && L2.ink === L2.want[1] && L2.bg !== L1.bg && L2.ink !== L1.ink, [L1, L2]);
  const m2 = await H.measure('#tPause .modalbox');
  ok('dark: every piece of text in the list reads at 4.5:1 (3:1 large)', m2.length > 20 && !low(m2).length, low(m2).join(' · ') || m2.length);
  ok('a disabled Pause is not faded (readable, its reason is on it)', L2.go[2] === '1' && L1.go[2] === '1', [L1.go, L2.go]);
  await H.shot('ads-pause-these-2-list-dark');
  ok('no colour written into the list\'s markup (theme classes only)', !/style="[^"]*(#[0-9a-f]{3,8}|rgb|hsl)/i.test(P.html));
  await key('Escape');
  await H.theme('light');

  /* ================= (c) an account that is not admin ================= */
  console.log('== (c) not an admin: no "Pause these" ==');
  H.MODE.store = Object.assign({}, STOCK, { 'perms/tester@example.com': NOT_ADMIN });
  await H.fresh();
  await overview();
  const me = await J('({ admin: ME.admin, tabs: ME.tabs })');
  ok('the account is not admin (Overview and Search Term Analysis rights)', me.admin === false && me.tabs.includes('trends'), me);
  const s2 = await ev(`(() => ({ pause: document.querySelectorAll('.adt-sk-pause, #tPause, #tPauseConf').length, see: !!document.querySelector('#tStake .adt-sk-see[href^="#invguard?box=oos"]') }))()`);
  ok('it sees the chip and "See these campaigns" as before, and no "Pause these" (nor its list)', s2.pause === 0 && s2.see, s2);
  eq('(e) nothing was sent: no ads:\'apply\' request', applies().length, 0);

  /* ================= (b) every setting on, the safety checks not built; then (d) those too ================= */
  console.log('== (b) the switch, the route and the Editor role all on, the safety checks not built: still disabled ==');
  H.MODE.store = Object.assign({}, STOCK, { 'config/adsApply': { on: true, editor: true, route: true, dryRun: true } });
  await H.fresh();
  await overview();
  await pauseThese();
  await footReady();
  const P2 = await panel();
  ok('the button stays disabled: no setting opens it while the safety checks are not there', P2.go.dis === true && P2.go.text === '🔒 Apply to Amazon', P2.go);
  ok('…and names only the safety checks', /^Waiting for: The safety checks on the server: 0 of 5 are ready — your Sellora admin$/.test(P2.go.title), P2.go.title);
  await key('Escape');
  eq('(e) nothing was sent: no ads:\'apply\' request', applies().length, 0);

  console.log('== (d) the safety checks there too, a dry run: Pause, the confirm, Cancel, Confirm ==');
  // Every step there (the five checks are marked in the code, each by the change that builds it), the page reads its settings again.
  await Hm(`(() => { STA_SAFE.forEach(x => { x.ok = true; }); ADS_CFG.read = false; return 1; })()`);
  await pauseThese();
  await footReady();
  await until(`!document.getElementById('tPauseGo').disabled`, 15000, 'Pause enabled');
  const P3 = await panel();
  ok('Pause is open now: "Pause 5 ads" (the c9 ad left out)', P3.go.dis === false && P3.go.text === 'Pause 5 ads', P3.go);
  ok('…its line says what it will do, that the dry run is on, and what is left out', /Pause asks Amazon to pause these 5 product ads, never a campaign\. You confirm first/.test(P3.why) && /Dry run is on/.test(P3.why)
    && /1 is listed but left out: no ad group on record/.test(P3.why), P3.why);
  eq('nothing sent by opening it', applies().length, 0);
  await click('#tPauseGo');
  await until(`(() => { const e = document.getElementById('tPauseConf'); return !!e && !e.classList.contains('hide'); })()`, 5000, 'the confirm');
  const C = await J(`(() => { const e = document.getElementById('tPauseConf');
    return { role: e.getAttribute('role'), title: e.querySelector('#tPauseConfT').textContent.trim(), li: [...e.querySelectorAll('.adp-clist li')].map(li => li.textContent.replace(/\\s+/g, ' ').trim()),
      ags: [...e.querySelectorAll('.adp-clist li')].map(li => li.dataset.ag), text: e.querySelector('.sta-mb').textContent.replace(/\\s+/g, ' ').trim(),
      btns: [...e.querySelectorAll('.btns button')].map(b => b.textContent.trim()), focus: document.activeElement ? document.activeElement.textContent.trim() : '' }; })()`);
  ok('the confirm is an alert dialog over the list: "Pause 5 product ads at Amazon?"', C.role === 'alertdialog' && C.title === 'Pause 5 product ads at Amazon?', C);
  eq('it lists exactly those product ads, one line each: SKU · campaign · ad group', C.li.slice().sort(), ['CPC-NAVY-18 · CPC - Runner - Broad · Runner broad', 'CPC-NAVY-18 · CPC - Runner - Phrase · Runner phrase',
    'MAT-01 · SP - Napkins - Auto · Napkins auto', 'RUN-01 · SP - Runner - Broad · Runner broad', 'RUN-01 · SP - Runner - Phrase · Runner phrase']);
  ok('…with their count, and says the campaigns and their other products keep running', /5 product ads will be paused\. The campaigns stay on, and their other products keep running\./.test(C.text), C.text);
  ok('…names what is left out (no ad group on record) and that the dry run is on', /Left out \(no ad group on record\): MAT-01 · c9/.test(C.text) && /Dry run is on/.test(C.text), C.text);
  eq('…and has Cancel and "Pause 5 ads" (focus on Cancel)', [C.btns, C.focus], [['Cancel', 'Pause 5 ads'], 'Cancel']);
  await H.shot('ads-pause-these-3-confirm-light');
  await H.theme('dark');
  const m3 = await H.measure('#tPauseConf .modalbox');
  ok('dark: the confirm\'s text reads at 4.5:1 (3:1 large)', m3.length > 8 && !low(m3).length, low(m3).join(' · ') || m3.length);
  await H.shot('ads-pause-these-4-confirm-dark');
  await H.theme('light');
  await click('#tPauseConf .btns [data-pzc="cancel"]');
  ok('Cancel closes the confirm and keeps the list', !(await shown('#tPauseConf')) && (await shown('#tPause')));
  eq('(e) Cancel sent nothing: no ads:\'apply\' request', applies().length, 0);
  const fbBefore = await ev('window.__FB.writes.length');

  await click('#tPauseGo');
  await until(`(() => { const e = document.getElementById('tPauseConf'); return !!e && !e.classList.contains('hide'); })()`, 5000, 'the confirm again');
  await click('#tPauseConf .btns [data-pzc="go"]');
  await until(`(() => { const e = document.getElementById('tPauseConf'); return e.classList.contains('hide'); })()`, 20000, 'the confirm closed after the answer');
  const A = applies();
  eq('Confirm sent ONE ads:\'apply\' request, to the stand-in backend', A.length, 1);
  const body = (A[0] || {}).body || {};
  ok('…a dry run (dryRun: true, as config/adsApply says)', body.dryRun === true, body.dryRun);
  const calls = body.calls || [];
  ok('…one PUT /sp/productAds per product ad, setting it PAUSED', calls.length === 5 && calls.every(c => c.call && c.call.method === 'PUT' && c.call.path === '/sp/productAds' && JSON.stringify(c.call.body) === '{"productAds":[{"adId":"","state":"PAUSED"}]}'),
    calls.map(c => c.call && [c.call.method, c.call.path]));
  eq('…exactly those product ads (brand · campaign · ad group · SKU)', calls.map(c => [c.brand, c.call.find.campaignId, c.call.find.adGroupId, c.call.find.sku].join('|')).sort(), WANT);
  ok('…each with what Sellora saw (enabled) and its undo (enable)', calls.every(c => c.call.expect && c.call.expect.was.state === 'ENABLED' && c.call.undo && c.call.undo.body.productAds[0].state === 'ENABLED'));
  ok('…and no campaign call at all (never /sp/campaigns)', !/\/sp\/campaigns/.test(JSON.stringify(body)));
  ok('every request went to this test\'s own server (nothing outside was reached)', H.blocked.every(u => !/apply|amazon-adsystem|advertising-api/i.test(u)), H.blocked.slice(0, 5));
  const items = await J(`[...window.__FB.STORE.entries()].filter(([k]) => k.startsWith('adsActions/')).map(([k, v]) => ({ kind: v.kind, reason: v.reason, act: v.stock && v.stock.act, card: v.stock && v.stock.card, sku: v.stock && v.stock.sku, ag: v.ag, status: v.status, trail: (v.trail || []).map(t => t.act) }))`);
  ok('each product ad became a review item (kind stock, reason stock, card oos, pause-ad) with its trail (PPC History)', items.length === 5 && items.every(x => x.kind === 'stock' && x.reason === 'stock' && x.act === 'pause-ad' && x.card === 'oos' && x.trail.length >= 2),
    items);
  ok('…the stand-in answered "not in this check", so each is marked failed: nothing was paused', items.every(x => x.status === 'failed'), items.map(x => x.status));
  ok('the review items were saved after Confirm only', (await ev('window.__FB.writes.length')) > fbBefore);
  const done = (await panel()).why;
  ok('the list says what came back (the dry run\'s answer)', /^Dry run: 0 of 5 would apply\./.test(done), done);

  ok('no error on the page', !errs.length, errs.slice(0, 5));
  console.log(`  (screenshots: ${H.OUT})`);
  H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
