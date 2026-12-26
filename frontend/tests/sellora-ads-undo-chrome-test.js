/* OUR OWN TEST (never touched by the sync): UNDO AFTER EVERY "ADD TO REVIEW LIST" (26 Dec 2026), in a real browser (headless Chrome) with real clicks, over the
 * made-up figures of sellora-ads-harness.js. On each page: a change is sent, "Undo · Open the list" stands beside what was sent, can be read and is on screen;
 * Undo takes the change off the shared list again and the page shows it as open. A lost connection: the reason and "Try again", which then works. Pages:
 * Placement, the details panel, Inventory Guard's bar, Dayparting, N-Gram Analysis. Light, dark and a phone. State by state: ads-undo-test.js. The Campaign
 * builder: sellora-ads-builder-chrome-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-undo-chrome-test.js */
'use strict';
const { canRun, start, sleep, add, YEST } = require('./sellora-ads-harness.js');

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
// An hourly upload of 30 days for Ridhi: a poor hour at night, good ones in the evening.
const HOURS = [];
for (let i = 29; i >= 0; i--) for (let h = 0; h < 24; h++) HOURS.push(Object.assign({ d: add(YEST, -i), h, cid: 'c1', cn: 'SP - Runner - Broad', i: 300 }, h === 3 ? { c: 12, sp: 9, s: 0, o: 0, u: 0 } : h === 20 ? { c: 10, sp: 3, s: 90, o: 4, u: 4 } : { c: 10, sp: 5, s: 40, o: 1, u: 1 }));
const STORE = { 'stock/SP': { m: { 'RUN-01': 0, 'NAP-01': 50, 'MAT-01': 4000 }, rsv: { 'RUN-01': [0, 0], 'NAP-01': [0, 0], 'MAT-01': [0, 0] }, a: { 'RUN-01': 'B0RUNNER01', 'NAP-01': 'B0NAPKIN01', 'MAT-01': 'B0MAT00001' }, n: 3, at: new Date().toISOString() }, 'stock/CPC': { m: { 'CPC-NAVY-18': 0, 'CPC-OLIVE-18': 20 }, rsv: { 'CPC-NAVY-18': [0, 0], 'CPC-OLIVE-18': [0, 0] }, a: { 'CPC-NAVY-18': 'B0CPCNAVY1', 'CPC-OLIVE-18': 'B0CPCOLIV1' }, n: 2, at: new Date().toISOString() },
  'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40, brandTerms: ['ridhi'] }, 'adsSettings/CPC': { fallbackTgt: 18, fallbackBe: 40 },
  'adsHourly/SP_0': { brand: 'SP', n: 0, of: 1, uploadedAt: Date.now() - 36e5, trail: [], meta: {}, rows: HOURS } };

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, click, key, size, theme, shot, box, measure, send, MODE, errs } = H;
  MODE.store = STORE;
  MODE.lists = true;
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__STOCK_TIME = true;' });
  const part = async (name, fn) => { console.log(`== ${name} ==`); try { await fn(); } catch (e) { fail++; console.log(`  FAIL ${name}: stopped — ` + String((e && e.stack) || e).slice(0, 600)); } };
  const drop = on => ev(`(() => { const S = window.__FB.STORE; S.__set = S.__set || S.set; S.set = ${on ? `() => { throw Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' }); }` : 'S.__set'}; return 1; })()`);
  const open1 = kind => ev(`[...window.__FB.STORE].filter(([k, v]) => k.startsWith('adsActions/') && v.kind === ${J(kind)} && v.status === 'review').length`);
  const text = id => ev(`(() => { const e = document.getElementById(${J(id)}); return e && !e.classList.contains('hide') ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`);
  let picks = 0;
  const pick = async (sel, ms) => {
    const id = 'undoPick' + (++picks);
    await until(`(() => { const e = [...document.querySelectorAll(${J(sel)})].find(x => x.getClientRects().length > 0 && !x.disabled); if (!e) return false; e.setAttribute('data-pick', ${J(id)}); return true; })()`, ms || 15000, sel + ' on screen');
    return `[data-pick="${id}"]`;
  };
  // The note: its words, whether Undo and "Open the list" can be read and pressed (nothing over them), and in the dark too.
  const note = async (id, o) => {
    await until(`!!document.querySelector('#${id} [data-undoadd]')`, 12000, 'Undo in ' + id);
    const seen = () => ev(`(() => { const w = document.getElementById(${J(id)}); return [...w.querySelectorAll('[data-undoadd],[data-openrl]')].map(b => { const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [b.textContent, r.height > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && (at === b || b.contains(at))]; }); })()`);
    const pale = async () => (await measure('#' + id)).filter(x => /Undo|Open the list|sent|added|Taken/i.test(x.text) && x.ratio != null && x.ratio < x.need).map(x => [x.text, x.ratio, x.color, x.bg]);
    if (id !== 'pkToast') await box(`#${id} [data-undoadd]`);
    await sleep(150);
    const r = { t: await text(id), b: await seen(), pale: await pale() };
    if (o && o.pic) await shot(o.pic);
    if (o && o.dark) { await theme('dark'); r.dark = await pale(); if (o.pic) await shot(o.pic + '-dark'); await theme('light'); }
    return r;
  };
  const good = (r, re) => re.test(r.t) && J(r.b.map(x => x[0])) === J(['Undo', 'Open the list']) && r.b.every(x => x[1]) && !r.pale.length && !(r.dark || []).length;
  const undo = async id => { await click(`#${id} [data-undoadd]`); await until(`/Taken back|not taken back|Nothing taken/.test((document.getElementById(${J(id)}) || {}).textContent || '')`, 12000, 'the answer'); await sleep(200); return text(id); };

  await part('Placement', async () => {
    await open('plc', 15000);
    const SEND = '#panePlc [data-send]', n = () => ev(`document.querySelectorAll('#plxTable [data-send]').length`);
    const row = await pick(SEND, 30000), was = await n();
    await click(row);
    const r = await note('plxFoot', { pic: 'undo-placement', dark: true });
    ok('Send to review: "1 change added to the review list." with Undo and the list, in light and dark', good(r, /^1 change added to the review list/), r);
    ok('…it is in the list, and its row is not offered again', await open1('plc') === 1 && await n() === was - 1, [await open1('plc'), was, await n()]);
    await drop(true);
    await click('#plxFoot [data-undoadd]');
    await until(`/not taken back/.test(document.getElementById('plxFoot').innerText)`, 12000, 'the refusal');
    ok('the connection drops at Undo: the reason and "Try again", never "already approved"', /1 change not taken back: Sellora could not reach the database.*Try again/.test(await text('plxFoot')) && await open1('plc') === 1, await text('plxFoot'));
    await shot('undo-placement-refused');
    await drop(false);
    const t = await undo('plxFoot');
    ok('…Try again takes it back: off the list, and the row has its button again', /^Taken back: 1 change\./.test(t) && await open1('plc') === 0 && await n() === was, [t, await open1('plc'), await n(), was]);
    await size(390, 844, true);
    await sleep(500);
    await click(await pick(SEND, 15000));
    const p = await note('plxFoot', { pic: 'undo-placement-phone' });
    ok('on a phone: the same, inside the screen', good(p, /^1 change added to the review list/) && await ev('document.documentElement.scrollWidth <= innerWidth + 1'), [p, await ev('[document.documentElement.scrollWidth, innerWidth]')]);
    await undo('plxFoot');
    await size(1440, 900);
    await sleep(400);
  });

  await part('The details panel, on Placement', async () => {
    await click(await pick('#panePlc [data-plxdr]'));
    await until(`!!document.querySelector('#pkDrawer:not(.hide) [data-pkact="review"]:not([disabled])')`, 8000, 'Send to review in the details');
    await click('#pkDrawer [data-pkact="review"]');
    const r = await note('pkToast', { pic: 'undo-details', dark: true });
    ok('Send to review: what was sent, with Undo and the list, over the panel', good(r, /^\d+ changes? sent to the review list\./), r);
    const n = await open1('plc'), t = await undo('pkToast');
    ok('…Undo: all of it off the list, and the panel can send it again', n > 0 && /^Taken back: \d+ changes?\./.test(t) && await open1('plc') === 0 && await ev(`!!document.querySelector('#pkDrawer:not(.hide) [data-pkact="review"]:not([disabled])')`), [n, t, await open1('plc')]);
    await click('#pkDrawer [data-pkact="review"]');
    await until(`!!document.querySelector('#pkToast:not(.hide) [data-openrl]')`, 8000, 'Open the list');
    await click('#pkToast [data-openrl]');
    await sleep(500);
    ok('"Open the list": the review list, with nothing over it', await ev(`!document.getElementById('stRl').classList.contains('hide') && document.getElementById('pkToast').classList.contains('hide') && !document.querySelector('#pkDrawer:not(.hide)')`));
    await key('Escape');
    await sleep(300);
  });

  await part('Inventory Guard', async () => {
    await open('invguard', 20000);
    await ev(`(() => { const s = document.getElementById('igBrand'); s.value = 'SP'; s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    await until(`(() => { const b = document.querySelector('#igMain [data-igevery]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); return !!document.querySelector('#igMain [data-iglist]'); })()`, 30000, 'every list');
    // …one after the other, until one is open that holds a change to tick
    await until(`(() => { if (document.querySelector('#igMain [data-igtick]:not([disabled])')) return true; const l = [...document.querySelectorAll('#igMain [data-iglist]')], b = l[(window.__igN = (window.__igN || 0) + 1) % l.length]; if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); return false; })()`, 30000, 'a change to tick');
    await ev(`(() => { const c = [...document.querySelectorAll('#igMain [data-igtick]')].filter(x => !x.disabled)[0]; c.click(); if (!c.checked) { const d = document.querySelector('#igMain [data-igtick="' + CSS.escape(c.dataset.igtick) + '"]'); if (d && !d.checked) d.click(); } return 1; })()`);
    await until(`!!document.querySelector('#igSel:not(.hide) [data-igact="review"]:not([disabled])')`, 8000, 'the bar over the ticked changes');
    await click('#igSel [data-igact="review"]');
    const r = await note('pkToast', { pic: 'undo-inventory-guard' }), n = await open1('stock');
    const over = await ev(`(() => { const b = [...document.querySelectorAll('.sta-selbar')].find(x => x.offsetHeight > 0), t = document.getElementById('pkToast').getBoundingClientRect(); if (!b) return 'no bar'; const q = b.getBoundingClientRect(); return t.bottom > q.top && t.top < q.bottom && t.right > q.left && t.left < q.right ? [t.top, t.bottom, q.top, q.bottom] : 'above'; })()`);
    ok('…never over the bar of what is still ticked', typeof over === 'string', over);
    ok('Send to review of the ticked changes: the same, at the foot of the screen', good(r, /^\d+ changes? sent to the review list \(reason: stock\)\./) && n > 0, [r, n]);
    const t = await undo('pkToast');
    ok('…Undo takes them back', /^Taken back: \d+ changes?\./.test(t) && await open1('stock') === 0, [t, await open1('stock')]);
  });

  await part('Dayparting', async () => {
    await open('daypart', 15000);
    await ev(`(() => { const s = document.getElementById('dpBrand'); if (s.value !== 'SP') { s.value = 'SP'; s.dispatchEvent(new Event('change', { bubbles: true })); } return 1; })()`);
    await until(`!!document.querySelector('[data-dpprop="review"]')`, 30000, 'the proposal');
    await ev(`document.querySelectorAll('#dpMain details').forEach(d => { d.open = true; })`);
    await click('[data-dpprop="review"]');
    const r = await note('dpPropNote', { pic: 'undo-dayparting', dark: true }), n = await open1('daypart');
    ok('Send to review of the hourly proposal: the same, beside the button', good(r, /^\d+ rules? sent to the review list\./) && n > 0, [r, n]);
    const t = await undo('dpPropNote');
    ok('…Undo takes every rule back', /^Taken back: \d+ changes?\./.test(t) && await open1('daypart') === 0, [t, await open1('daypart')]);
  });

  await part('N-Gram Analysis', async () => {
    await open('ngram', 15000);
    const all = await pick('#paneNgram [data-ngselall]', 20000).catch(() => '');
    if (all) await click(all);
    await sleep(300);
    if (!(await ev(`!document.getElementById('ngSelBar').classList.contains('hide')`))) { await ev(`(() => { const c = [...document.querySelectorAll('#paneNgram table input[type="checkbox"]')].find(x => !x.disabled); if (c) c.click(); return !!c; })()`); await sleep(300); }
    await click('#ngSelAdd');
    await until(`!!document.querySelector('#paneNgram [data-openrl]')`, 12000, 'the note');
    const t = await ev(`document.querySelector('#paneNgram [data-openrl]').closest('div').innerText.replace(/\\s+/g, ' ').trim()`), n = await open1('neg');
    await shot('undo-ngram');
    ok('as it was: "Added … Undo · Open the list" under the table', /Added \d+ changes? to the review list.*Undo · Open the list/.test(t) && n > 0, [t, n]);
    await click('#paneNgram [data-undoadd]');
    await until(`/Taken back/.test(document.getElementById('paneNgram').innerText)`, 12000, 'the answer');
    ok('…and Undo takes them back', await open1('neg') === 0, await open1('neg'));
  });

  const bad = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e));
  ok('no error in the page', !bad.length, bad.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
