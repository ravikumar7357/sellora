/* OUR OWN TEST (never touched by the sync): THE SALES PAGES IN A REAL BROWSER (2 Jan 2027).   node tests/sellora-sales-chrome-test.js
 * The page as the build makes it, in headless Chrome, with tests/sellora-variation-harness.js' made-up figures, its stand-in backend and its
 * in-memory database (every outside address is blocked, nothing reaches a real backend).
 *   1. Sales Dashboard: the cards against the made-up days, the brand, the tables, the Custom Range; a reading that fails says so, and
 *      "Try again" mends it     2. Profit & Margin: the money of a costed product, a cost typed in the page's own window, Escape, the cost model
 *   3. Numbers Check: the checks run, a rule opens, "Check again"     4. every Sales page at a phone's width (390 px): nothing runs past the side
 * Needs Chrome (found as the other real-browser checks find it); without one it is skipped here and fails on GitHub. */
'use strict';
const path = require('path'), os = require('os');
const { canRun, start, sleep, money, add, sdSum, TODAY, YEST, WEEKS } = require('./sellora-variation-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), { got, want });

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------- this page's own stand-ins ---------- */
// Six weeks of two products, the last one still running: a finished week is 10 units, $200 of sales and $20 of ads, the running one $30 and $3.
const W = WEEKS.slice(-6), RUN = W[5], RIDHI = 'B0BLUE6090', CPC = 'B0CPCNAVY1';
const weeks = Object.fromEntries(W.map(w => [w, w === RUN ? { u: 1, rev: 30, spend: 3 } : { u: 10, rev: 200, spend: 20 }]));
const DOCS = {
  'audit/weekly': { weeks: W, at: TODAY + ' 05:10', adAt: TODAY + ' 07:40', chunks: 1 },
  'weeklyrows/0': { r: { [RIDHI]: { brand: 'SP', weeks }, [CPC]: { brand: 'CPC', weeks } } },
  'audit/costs': { c: { [RIDHI]: { c: 5 } }, model: { ref: 15, fba: 11, ret: 10, oh: 10, sal: 10 }, at: TODAY + ' 04:00' },
};
// Today so far, as the order sheets have it: $123 for Ridhi, $50 for CPC. down: the sheets cannot be read.
const SO_FAR = { SP: [123, 4, 4], CPC: [50, 2, 2] }, NET = { down: false };
const backend = q => {
  if (q.daily === 'recent') return NET.down ? { ok: false, error: 'Service unavailable' } : { ok: true, at: TODAY + ' 09:00', d: { SP: { [TODAY]: SO_FAR.SP }, CPC: { [TODAY]: SO_FAR.CPC } } };
  if (q.cache === 'matchBiz' || q.cache === 'matchAds') return { ok: false, error: 'Nothing cached yet.' };
  return undefined;
};
const MONTH = TODAY.slice(0, 8) + '01', J = JSON.stringify;
// the made-up days from … to, with today's part when the days reach it
const sales = (brands, from, to) => sdSum(brands, from, to) + (to >= TODAY ? brands.reduce((s, b) => s + SO_FAR[b][0], 0) : 0);

let H = null;
(async () => {
  H = await start({ docs: DOCS, backend, out: process.env.SALES_SHOTS || path.join(os.tmpdir(), 'sellora-sales-chrome') });
  const { BASE, LOG, errs, blocked, send, ev, Hm, until, txt, click, shot, size, signedIn } = H;
  const words = sel => ev(`(() => { const e = document.querySelector(${J(sel)}); return e ? e.innerText.replace(/\\s+/g, ' ').trim() : null; })()`);
  const open = async (tab, pane) => { await Hm(`showTab(${J(tab)})`); await until(`!document.getElementById(${J(pane)}).classList.contains('hide')`, 15000, tab + ' open'); };
  const key = async (k, code) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code }); await sleep(120); };
  const pick = (id, v) => ev(`(() => { const e = document.getElementById(${J(id)}); e.value = ${J(v)}; e.dispatchEvent(new Event('change', { bubbles: true })); return e.value; })()`);

  await send('Page.navigate', { url: BASE + '/' });
  await signedIn();

  console.log('== 1. Sales Dashboard ==');
  await open('sales', 'paneSales');
  const settled = () => until(`/today refreshed/.test(document.getElementById('sdSynced').textContent) && !/…$/.test(document.getElementById('sdMsg').textContent.trim()) && !document.getElementById('sdRefresh').disabled`, 40000, 'the Sales Dashboard read');
  await settled();
  const cards = async () => [await txt('#sdToday'), await txt('#sdYest'), await txt('#sd7'), await txt('#sdMtd'), await txt('#sdYtd')];
  const want = brands => [money(sales(brands, TODAY, TODAY)), money(sales(brands, YEST, YEST)), money(sales(brands, add(YEST, -6), YEST)), money(sales(brands, MONTH, TODAY)), money(sales(brands, TODAY.slice(0, 4) + '-01-01', TODAY))];
  eq('the cards are the made-up days of Ridhi: today, yesterday, the last 7 days, the month, the year', await cards(), want(['SP']));
  eq('nothing is red: no line about a reading that failed', await txt('#sdMsg'), '');
  await click('#sdBrand [data-ch="CPC"]');
  eq('CPC: its own days', await cards(), want(['CPC']));
  await click('#sdBrand [data-ch="ALL"]');
  eq('All: the two added', await cards(), want(['SP', 'CPC']));
  ok('…and the button that is on says so', await ev(`document.querySelector('#sdBrand [data-ch="ALL"]').classList.contains('on')`));
  await click('#sdBrand [data-ch="SP"]');
  await click('#sdTablesBtn');
  ok('"Show tables" opens the tables', await ev(`!document.getElementById('sdTables').hidden && document.getElementById('sdPeriodBody').getBoundingClientRect().height > 40`));
  const row = await ev(`[...document.querySelectorAll('#sdPeriodBody tr')][0] && [...document.querySelectorAll('#sdPeriodBody tr')[0].cells].map(c => c.textContent.trim())`);
  eq('…the Sales row says the same as the cards', row && [row[0], row[1], row[2], row[3], row[6], row[9]], ['Sales'].concat(want(['SP'])));
  await ev(`(() => { for (const [id, v] of [['sdFrom', ${J(add(YEST, -2))}], ['sdTo', ${J(YEST)}]]) document.getElementById(id).value = v; })()`);
  await click('#sdApply');
  eq('a Custom Range of three days', await txt('#sdrSales'), money(sales(['SP'], add(YEST, -2), YEST)));
  // the order sheets cannot be read
  NET.down = true;
  await click('#sdRefresh');
  await until(`!!document.querySelector('#sdMsg [data-pkretry]')`, 20000, 'the line with "Try again"');
  ok('a reading that fails: the line says what could not be read, and the figures stay', /could not be read/.test(await txt('#sdMsg')) && (await txt('#sdYest')) === want(['SP'])[1], await txt('#sdMsg'));
  NET.down = false;
  await click('#sdMsg [data-pkretry]');
  await until(`document.getElementById('sdMsg').textContent.trim() === ''`, 30000, 'the line gone');
  eq('"Try again" reads it, and the line goes', await cards(), want(['SP']));
  if (process.env.SALES_SHOTS) await shot('sales-dashboard', true);

  console.log('== 2. Profit & Margin ==');
  await open('profit', 'paneProfit');
  await until(`document.querySelectorAll('#pfTable tbody tr').length >= 2`, 30000, 'the rows of Profit & Margin');
  const line = asin => ev(`(() => { const r = [...document.querySelectorAll('#pfTable tbody tr')].find(x => x.cells[0].textContent.trim() === ${J(asin)}); return r ? r.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`);
  // 4 finished weeks: 40 units, $800, $80 of ads; goods 40 × $5 = $200; fees 26% = $208; returns 10% of the goods = $20, overhead and salary 20% = $160 → $132
  ok('a product with a cost: 4 finished weeks, its goods, its profit and its margin', /\b40 \$800 \$80 10\.0% \$5\.00 \$200 \$208 \$180 \$132 16\.5% 66% \$3\.30/.test(await line(RIDHI)), await line(RIDHI));
  ok('a product without one is not given a profit', /— set — no unit cost/.test(await line(CPC)), await line(CPC));
  ok('the boxes add up the products that have a cost', /\$800 Sales \(costed rows\) \$200 COGS \$80 Ad spend \$132 Profit 16\.5% Margin/i.test(await words('#pfKpis')) && /50% Sales covered/i.test(await words('#pfKpis')), await words('#pfKpis'));
  // typing a cost: the page's own window
  const cell = `#pfTable [data-pf="${CPC}"]`, asked = () => ev(`!!document.querySelector('.pk-ask')`), saves = () => ev(`window.__FB.writes.filter(w => w === 'audit/costs').length`);
  await click(cell);
  await until(`!!document.querySelector('.pk-ask input')`, 5000, 'the window for a cost');
  ok('a click on "— set —" opens the window, with the product in its title and the cursor in the box', await ev(`document.querySelector('.pk-ask h3').textContent.includes(${J(CPC)}) && document.activeElement === document.querySelector('.pk-ask input')`));
  await key('Escape', 27);
  eq('Escape closes it, and nothing is saved', [await asked(), await saves()], [false, 0]);
  await click(cell);
  await until(`!!document.querySelector('.pk-ask input')`, 5000, 'the window again');
  await send('Input.insertText', { text: 'six' });
  await click('.pk-ask [type="submit"]');
  ok('a word is no cost: the window stays and says so', (await asked()) && /positive number of dollars/.test(await txt('.pk-askwhy')), await txt('.pk-ask'));
  await ev(`document.querySelector('.pk-ask input').select()`);
  await send('Input.insertText', { text: '6' });
  await click('.pk-ask [type="submit"]');
  await until(`/^Saved/.test(document.getElementById('pfMsg').textContent.trim())`, 15000, 'the cost saved');
  ok('a number is saved once, and the row has its profit', (await saves()) === 1 && /\$6\.00 \$240/.test(await line(CPC)), await line(CPC));
  eq('the brand: CPC alone', [await pick('pfBrand', 'CPC'), await ev(`document.querySelectorAll('#pfTable tbody tr').length`)], ['CPC', 1]);
  await pick('pfBrand', 'ALL');
  await click('#pfModel');
  ok('the cost model opens with the percentages in use', await ev(`!document.getElementById('pfModelModal').classList.contains('hide') && document.getElementById('pmRef').value === '15'`));
  await click('#pmCancel');
  ok('…and closes', await ev(`document.getElementById('pfModelModal').classList.contains('hide')`));
  if (process.env.SALES_SHOTS) await shot('profit', true);

  console.log('== 3. Numbers Check ==');
  await open('ncheck', 'paneNcheck');
  const checked = () => until(`(() => { const b = document.getElementById('ncAgain'); return !!b && !b.disabled && document.querySelectorAll('#ncPane .nc-tbl tbody tr.nc-grp').length > 3; })()`, 60000, 'the checks run');
  await checked();
  const tops = () => ev(`[...document.querySelectorAll('#ncPane .nc-kpi')].map(k => k.innerText.replace(/\\s+/g, ' ').trim())`);
  ok('the boxes count the checks, and say when', await ev(`/\\d/.test(document.querySelector('#ncPane .nc-kpi .val').textContent)`) && /\d\d:\d\d/.test((await tops())[3]), await tops());
  ok('the Sales Dashboard and the Dashboard say the same month', /is-ok/.test(await ev(`(() => { const rows = [...document.querySelectorAll('#ncPane .nc-tbl tbody tr')], i = rows.findIndex(r => r.classList.contains('nc-grp') && /MTD/.test(r.textContent)); return i < 0 ? 'no such check' : rows[i + 1].className; })()`)));
  eq('every rule is in the rule list', await ev(`document.querySelectorAll('#ncPane .nc-rules details').length`), await Hm('NC_RULES.length'));
  await click('#ncPane .nc-rules details summary');
  ok('…and opens with a click', await ev(`(() => { const d = document.querySelector('#ncPane .nc-rules details'); return d.open && d.querySelector('dl').getBoundingClientRect().height > 40; })()`));
  await click('#ncAgain');
  await checked();
  ok('"Check again" runs them again', /\d\d:\d\d/.test((await tops())[3]), await tops());
  if (process.env.SALES_SHOTS) await shot('numbers-check', true);

  console.log('== 4. a phone, 390 px wide ==');
  await size(390, 844, true);
  const PAGES = [['sales', 'paneSales', 'Sales Dashboard'], ['profit', 'paneProfit', 'Profit & Margin'], ['ncheck', 'paneNcheck', 'Numbers Check'], ['salert', 'paneSalert', 'Sales Alerts'],
    ['fcast', 'paneFcast', 'Forecast'], ['atrack', 'paneAtrack', 'Action Tracker'], ['sa', 'paneSa', 'Sales Analysis']];
  for (const [tab, pane, name] of PAGES) {
    await open(tab, pane);
    await sleep(900);
    // what runs past the side of the screen, unless it is in a box that scrolls sideways by itself (a wide table) or is hidden
    const past = await ev(`(() => { const P = document.getElementById(${J(pane)}), D = document.documentElement;
      const inBox = e => { for (let p = e.parentElement; p && p !== P.parentElement; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true; } return false; };
      const seen = e => { const s = getComputedStyle(e); return e.getClientRects().length && s.visibility !== 'hidden' && s.opacity !== '0'; };
      const bad = [...P.querySelectorAll('button, input, select, h1, h2, h3, p, .kpi, .sdx-kpi, .nc-kpi')].filter(e => seen(e) && !inBox(e) && (e.getBoundingClientRect().right > D.clientWidth + 1 || e.getBoundingClientRect().left < -1));
      return { wide: D.scrollWidth - D.clientWidth, bad: bad.slice(0, 6).map(e => e.tagName + (e.id ? '#' + e.id : '.' + String(e.className).split(' ')[0]) + ' ' + Math.round(e.getBoundingClientRect().right)) }; })()`);
    ok(name + ': the page is no wider than the screen, and no button, box or line runs past its side', past.wide <= 1 && !past.bad.length, past);
    if (process.env.SALES_SHOTS) await shot('phone-' + tab, true);
  }
  await open('profit', 'paneProfit');
  await click(cell);
  await until(`!!document.querySelector('.pk-ask input')`, 5000, 'the window on a phone');
  ok('the window for a cost is whole on a phone', await ev(`(() => { const r = document.querySelector('.pk-ask .modalbox').getBoundingClientRect(), D = document.documentElement; return r.left >= 0 && r.right <= D.clientWidth && r.top >= 0 && r.bottom <= innerHeight; })()`));
  await key('Escape', 27);
  await size(1366, 900);

  console.log('== nothing broken, nothing else saved, nothing outside ==');
  ok('no page error', !errs.length, errs.join(' | '));
  const writes = await ev('window.__FB.writes');
  eq('the one cost is all that was saved', writes.filter(w => /^(audit|weeklyrows|salesanalysis|sarows|stock|tasks|config)\//.test(w)), ['audit/costs']);
  ok('every backend call was a read', LOG.every(c => c.method === 'GET' || (c.q && (c.q.ai || c.q.route === 'ai:variation_insight'))), LOG.filter(c => c.method !== 'GET').map(c => c.q));
  ok('nothing reached an outside address but the blocked fonts / libraries', blocked.every(u => /fonts\.|jsdelivr|gstatic|googleapis|cdnjs|unpkg/.test(u)), blocked.filter(u => !/fonts\.|jsdelivr|gstatic|googleapis|cdnjs|unpkg/.test(u)).join(' '));
})().catch(e => { fail++; console.log('  FAIL the run stopped: ' + ((e && e.stack) || e)); }).finally(() => {
  try { if (H) H.stop(); } catch { /* gone */ }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
