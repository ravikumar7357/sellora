/* OUR OWN TEST (never touched by the sync): "SAVING…" ON EVERY SAVE OF THE ADVERTISING PAGES (26 Dec 2026), in a real browser (headless Chrome) with real
 * clicks, over the made-up figures of sellora-ads-harness.js. The stand-in database takes a while over each save here (saveWait, wait), or refuses it as a
 * lost connection does. On each page: the button pressed says "Saving…", is off, can be read and stands where it stood; pressed twice, the change is saved
 * once; a refused save says why, and the same button saves the second time. Pages: Placement (a row, the ticked ones), Search Term Analysis (a row's quick
 * negative, the ticked ones), the details panel, the review list (Approve, Remove), Lists & settings, the Targets box, Dayparting, Inventory Guard's bar.
 * Light, dark and a phone. What the page does meanwhile, state by state, and the Campaign builder: ads-saving-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-saving-chrome-test.js */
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

const J = JSON.stringify, S = 'Saving…', SLOW = 900;
// An hourly upload of 30 days for Ridhi: a poor hour at night, good ones in the evening.
const HOURS = [];
for (let i = 29; i >= 0; i--) for (let h = 0; h < 24; h++) HOURS.push(Object.assign({ d: add(YEST, -i), h, cid: 'c1', cn: 'SP - Runner - Broad', i: 300 }, h === 3 ? { c: 12, sp: 9, s: 0, o: 0, u: 0 } : h === 20 ? { c: 10, sp: 3, s: 90, o: 4, u: 4 } : { c: 10, sp: 5, s: 40, o: 1, u: 1 }));
const STORE = { 'stock/SP': { m: { 'RUN-01': 0, 'NAP-01': 50, 'MAT-01': 4000 }, rsv: { 'RUN-01': [0, 0], 'NAP-01': [0, 0], 'MAT-01': [0, 0] }, a: { 'RUN-01': 'B0RUNNER01', 'NAP-01': 'B0NAPKIN01', 'MAT-01': 'B0MAT00001' }, n: 3, at: new Date().toISOString() }, 'stock/CPC': { m: { 'CPC-NAVY-18': 0, 'CPC-OLIVE-18': 20 }, rsv: { 'CPC-NAVY-18': [0, 0], 'CPC-OLIVE-18': [0, 0] }, a: { 'CPC-NAVY-18': 'B0CPCNAVY1', 'CPC-OLIVE-18': 'B0CPCOLIV1' }, n: 2, at: new Date().toISOString() },
  'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40, brandTerms: ['ridhi'] }, 'adsSettings/CPC': { fallbackTgt: 18, fallbackBe: 40 },
  'adsHourly/SP_0': { brand: 'SP', n: 0, of: 1, uploadedAt: Date.now() - 36e5, trail: [], meta: {}, rows: HOURS } };

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, click, key, size, theme, shot, box, send, MODE, errs } = H;
  MODE.store = STORE;
  MODE.lists = true;
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__STOCK_TIME = true;' });
  const part = async (name, fn) => { console.log(`== ${name} ==`); try { await fn(); } catch (e) { fail++; console.log(`  FAIL ${name}: stopped — ` + String((e && e.stack) || e).slice(0, 600)); } };
  // a list is saved by one write or by a read and a write (a change of the review list): both take their time
  const slow = ms => ev(`(() => { window.__FB.saveWait = ${ms}; window.__FB.wait = ${ms}; return 1; })()`);
  // the connection drops: a save is refused as the database's own library does it
  const drop = on => ev(`(() => { const S = window.__FB.STORE; S.__set = S.__set || S.set; S.set = ${on ? `() => { throw Object.assign(new Error('Failed to get document because the client is offline.'), { code: 'unavailable' }); }` : 'S.__set'}; return 1; })()`);
  const saved = re => ev(`[...window.__FB.STORE].filter(([k]) => k.startsWith("adsActions/")).filter(([, v]) => (${re || "() => true"})(v)).length`);
  const tap = async p => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 }); };
  const look = sel => ev(`(() => { const b = document.querySelector(${J(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), off: b.disabled, w: Math.round(r.width), x: Math.round(r.left), o: Number(getComputedStyle(b).opacity) }; })()`);
  // the first of these that is on screen (a table can stand in the page twice: once for a phone, or shut): marked, so that it is the same one afterwards
  let picks = 0;
  const pick = async (sel, ms, off) => {
    const id = 'savePick' + (++picks);
    await until(`(() => { const e = [...document.querySelectorAll(${J(sel)})].find(x => x.getClientRects().length > 0 && (${!!off} || !x.disabled)); if (!e) return false; e.setAttribute('data-pick', ${J(id)}); return true; })()`, ms || 15000, sel + ' on screen');
    return `[data-pick="${id}"]`;
  };
  // Press it, look at it while the save is on its way (its words, readable), press the same place again, wait for the end. → what was seen
  const press = async (sel, o) => {
    await box(sel); await sleep(250);
    const was = await look(sel), p = await box(sel);
    // what lies where the press goes: the button, or something over it
    const under = await ev(`(() => { const e = document.elementFromPoint(${p.x}, ${p.y}), b = document.querySelector(${J(sel)}); return !e ? 'nothing' : b && (e === b || b.contains(e)) ? 'the button' : e.tagName + '#' + e.id + '.' + e.className + ' ' + e.textContent.trim().slice(0, 60); })()`);
    await tap(p);
    await sleep(160);
    // (on a wide table the button on screen is the table's own copy, drawn anew from the page's: then the one that says it saves)
    const now = await look(sel) || await look(await pick('[data-saving]', 1000, true).catch(() => sel)), at = (o && o.at) || (now ? '[data-saving]' : sel);
    // the second press, while the first is still being saved. (It came after the measuring and the picture: on a slow machine the save was over by then, and the press
    // landed on what had moved there, a box of Dayparting that opens its details over every page after it.)
    await tap(p);
    await sleep(220);                    // its colors have come (they change over a moment)
    const pale = (await H.measure(at)).filter(x => x.text === S && (x.size < 12 || (x.ratio != null && x.ratio < x.need))).map(x => [x.size, x.ratio, x.color, x.bg]);
    if (o && o.pic) await shot(o.pic);
    await until(`!document.querySelector('[data-saving]')`, 20000, 'the save to end');
    await sleep(350);
    return { was, now, pale, under };
  };
  const good = r => !!r.was && !!r.now && !r.was.off && r.was.t !== S && r.now.t === S && r.now.off && r.now.o > 0.95 && !r.pale.length;
  const toast = () => ev(`(() => { const t = document.getElementById('pkToast'); return t && !t.classList.contains('hide') ? t.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`);

  await part('Placement', async () => {
    await open('plc', 15000);
    const SEND = '#panePlc [data-send]', row = await pick(SEND, 30000);
    const n0 = await saved();
    await slow(SLOW);
    const r = await press(row, { pic: 'saving-placement-row' });
    ok('a row\'s "Send to review": "Saving…", off, readable, on the same place', good(r) && Math.abs(r.now.x - r.was.x) < 3, r);
    ok('…pressed twice: in the list once', await saved() === n0 + 1, [n0, await saved()]);
    await drop(true);
    const sel = await pick(SEND), before = await saved(), left = await ev(`document.querySelectorAll(${J(SEND)}).length`);
    await press(sel);
    ok('the connection is gone: it says why in plain words, nothing is in the list, and the row still has its button', /could not be saved: Sellora could not reach the database/.test(await ev(`document.getElementById('plxFoot').innerText`)) && await saved() === before
      && await ev(`document.querySelectorAll(${J(SEND)}).length`) === left && !!(await pick(SEND, 2000).catch(() => '')), await ev(`document.getElementById('plxFoot').innerText`));
    await drop(false);
    await ev(`document.querySelectorAll('#plxTable [data-tick]').forEach(x => { if (!x.checked) x.click(); })`);
    await sleep(300);
    const t = await ev(`document.querySelectorAll('#plxTable [data-tick]:checked').length`), b = await press('#plxSelAdd', { pic: 'saving-placement-bar' });
    ok(`the ticked ones (${t}): the same, and all are in the list once`, t > 0 && good(b) && await saved() === before + t, [t, b, await saved(), before]);
    await slow(0);
  });

  await part('Search Term Analysis, and the details panel', async () => {
    await open('st', 15000);
    await until(`!!document.querySelector('#paneSt [data-act]')`, 30000, 'the rows');
    await Hm(`(() => { ST_VIEW = 'burn'; ST_SUB = 'term'; ST_PG = 0; renderSt(); return 1; })()`);      // Burning money, by search term
    const quick = await pick('#paneSt [data-act="qx"]', 15000);
    const n0 = await saved(`v => v.kind === 'neg'`);
    await slow(SLOW);
    const r = await press(quick, { pic: 'saving-search-terms-row' });
    ok('a row\'s quick negative: "Saving…", off, readable', good(r), r);
    ok('…in the list once, with its Undo, as before', await saved(`v => v.kind === 'neg'`) === n0 + 1 && /Undo/.test(await ev(`document.getElementById('stFoot').innerText`)), await ev(`document.getElementById('stFoot').innerText`));
    await slow(0);
    // the details of a row whose change is not in the list yet
    await click(await pick('#paneSt :is(tr, .tabulator-row):has([data-act="qx"]) [data-stdr]'));
    await until(`!!document.querySelector('#pkDrawer:not(.hide) [data-pkact="review"]:not([disabled])')`, 8000, 'Send to review in the details');
    const n1 = await saved();
    await drop(true);
    await slow(SLOW);
    const d = await press('#pkDrawer [data-pkact="review"]', { pic: 'saving-details' });
    ok('Send to review in the details: the same', good(d), d);
    ok('…refused: said over the panel, in plain words; nothing in the list; the button is on again', /Could not send to review: Sellora could not reach the database/.test(await toast()) && await saved() === n1 && !(await look('#pkDrawer [data-pkact="review"]')).off, [await toast(), await look('#pkDrawer [data-pkact="review"]')]);
    await drop(false);
    await press('#pkDrawer [data-pkact="review"]');
    ok('…the connection is back: the same button sends it, once for two presses', await saved() > n1 && /sent to the review list/.test(await toast()), [n1, await saved(), await toast()]);
    await slow(0);
    await key('Escape');
  });

  await part('The review list', async () => {
    await Hm(`staRlOpen('all')`);
    await until(`document.querySelectorAll('#stRlTable [data-rl]').length > 1`, 15000, 'changes in the list');
    await ev(`document.querySelector('#stRlTable [data-rlall]').click()`);
    await sleep(200);
    await slow(500);
    const all = () => ev(`['stRlRemove', 'stRlUnapprove', 'stRlApprove', 'stRlDl'].map(id => document.getElementById(id)).filter(b => b && !b.classList.contains('hide')).every(b => b.disabled)`);
    const ticked = await Hm('ST_RL.sel.size'), p = await box('#stRlApprove'), was = await look('#stRlApprove');
    await tap(p);
    await sleep(160);
    const now = await look('#stRlApprove'), off = await all();
    await shot('saving-review-list');
    await theme('dark');
    await shot('saving-review-list-dark');
    const pale = (await H.measure('#stRl .sta-mf')).filter(x => x.text === S && x.ratio != null && x.ratio < x.need);
    await theme('light');
    ok('Approve: "Saving…" while each change is saved, readable in the dark too', /^Approve \d+$/.test(was.t) && now.t === S && now.off && !pale.length, [was, now, pale]);
    ok('…and Remove, Un-approve and the bulk file are off meanwhile', off);
    await until(`!document.querySelector('[data-saving]')`, 40000, 'every change saved');
    const yes = await saved(`v => v.status === 'approved'`), said = await ev(`document.getElementById('stRlSel').innerText`);
    ok('…then the button is itself again, and every ticked change is approved', (await look('#stRlApprove')).t === 'Approve' && ticked > 1 && yes === ticked, [await look('#stRlApprove'), ticked, yes, said]);
    await click('#stRlTable [data-rl]');
    await sleep(150);
    await click('#stRlRemove');
    const off0 = await saved(`v => v.status === 'removed'`), r = await press('#stRlRemove');
    ok('Remove, after its "Confirm remove"', /^Confirm remove 1$/.test(r.was.t) && r.now.t === S && await saved(`v => v.status === 'removed'`) === off0 + 1, [r, off0, await saved(`v => v.status === 'removed'`)]);
    await slow(0);
    await Hm('staRlClose()');
  });

  await part('Lists & settings, and the Targets box', async () => {
    await open('st', 9000);
    await Hm(`staSetOpen('SP')`);
    await until(`!document.getElementById('stSet').classList.contains('hide')`, 5000, 'Lists & settings');
    await sleep(500);
    await ev(`(() => { const t = document.getElementById('stSetBlock'); t.value = 'cheap\\nfree'; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    const note = () => ev(`document.getElementById('stSetNote').innerText.trim()`), isOpen = () => ev(`!document.getElementById('stSet').classList.contains('hide')`);
    await drop(true);
    await slow(SLOW);
    const p = await box('#stSetOk');
    await tap(p);
    await sleep(160);
    const st = [await note(), (await look('#stSetOk')).off];
    await shot('saving-lists-settings');
    ok('Save: the line beside it says "Saving…" and Save is off', st[0] === S && st[1] === true, st);
    await key('Escape');
    ok('…Escape does not shut it meanwhile', await isOpen());
    await until(`!/Saving/.test(document.getElementById('stSetNote').innerText)`, 15000, 'the refusal');
    ok('refused: why, in plain words; the window and what was typed are still there; Save is on', /Sellora could not reach the database.*Nothing changed\./.test(await note()) && await isOpen() && await ev(`document.getElementById('stSetBlock').value`) === 'cheap\nfree' && !(await look('#stSetOk')).off, await note());
    await drop(false);
    await tap(await box('#stSetOk'));
    await until(`document.getElementById('stSet').classList.contains('hide')`, 15000, 'saved');
    ok('…the connection is back: saved, and the window shuts', JSON.stringify((await ev(`window.__FB.STORE.get('adsSettings/SP')`)).blocked) === '["cheap","free"]');
    await size(390, 844, true);
    await sleep(400);
    await Hm(`tgbOpen('SP')`);
    await until(`!!document.getElementById('tgBox') && !document.getElementById('tgBox').classList.contains('hide')`, 8000, 'the Targets box');
    await sleep(500);
    await ev(`(() => { const i = document.getElementById('tgbBeSP'); i.value = '41'; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await tap(await box('#tgbOk'));
    await sleep(160);
    const tg = await ev(`document.getElementById('tgbNote').innerText.trim()`);
    await shot('saving-targets-phone');
    ok('the Targets box, on a phone: "Saving…" too', tg === S, tg);
    await until(`document.getElementById('tgBox').classList.contains('hide')`, 15000, 'the targets saved');
    await slow(0);
    await size(1440, 900);
  });

  await part('Dayparting', async () => {
    await open('daypart', 15000);
    await ev(`(() => { const s = document.getElementById('dpBrand'); if (s.value !== 'SP') { s.value = 'SP'; s.dispatchEvent(new Event('change', { bubbles: true })); } return 1; })()`);
    await until(`!!document.querySelector('#dpMain [data-fold="dp-sched"]')`, 30000, 'the schedule');
    await ev(`document.querySelectorAll('#dpMain details').forEach(d => { d.open = true; })`);
    await sleep(400);
    await box('[data-dped="1|5"]');
    await click('[data-dped="1|5"]');
    await sleep(300);
    await drop(true);
    await slow(SLOW);
    const r = await press('[data-dped-save]', { pic: 'saving-dayparting' });
    ok('Save under the schedule: "Saving…", off, readable', good(r), r);
    ok('…refused: said, though the proposal\'s part is shut or far away, and the hour is still there to save', /Not saved: Sellora could not reach the database/.test(await toast()) && await ev(`document.querySelector('[data-dped="1|5"]').textContent`) !== '' && !(await look('[data-dped-save]')).off, [await toast(), await look('[data-dped-save]')]);
    await drop(false);
    await press('[data-dped-save]');
    ok('…saved the second time, and said', /Saved: \d hours? of the week changed\./.test(await toast()) && !!(await ev(`window.__FB.STORE.get('adsDaypart/SP')`)), await toast());
    await until(`!!document.querySelector('[data-dpprop="review"]')`, 5000, 'the proposal');
    await ev(`document.querySelectorAll('#dpMain details').forEach(d => { d.open = true; })`);
    const n0 = await saved(`v => v.kind === 'daypart'`), v = await press('[data-dpprop="review"]');
    ok('Send to review of the hourly proposal: the same, each rule once', good(v) && await saved(`v => v.kind === 'daypart'`) > n0 && /sent to the review list/.test(await ev(`document.getElementById('dpPropNote').innerText`)), [v, await ev(`document.getElementById('dpPropNote').innerText`)]);
    ok('…the page stays where it is, so the second press at the same place opens nothing', await ev(`document.getElementById('pkDrawer').classList.contains('hide')`));
    await slow(0);
  });

  await part('Inventory Guard', async () => {
    await open('invguard', 20000);
    await ev(`(() => { const s = document.getElementById('igBrand'); s.value = 'SP'; s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    // the page opens on one list: every list…
    await until(`(() => { const b = document.querySelector('#igMain [data-igevery]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); return !!document.querySelector('#igMain [data-iglist]'); })()`, 30000, 'every list').catch(async e => { throw new Error(e.message + ': ' + await ev(`document.getElementById('igMain').outerHTML.slice(0, 1500)`)); });
    // …one after the other, until one is open that holds a change to tick
    await until(`(() => { if (document.querySelector('#igMain [data-igtick]:not([disabled])')) return true; const l = [...document.querySelectorAll('#igMain [data-iglist]')], b = l[(window.__igN = (window.__igN || 0) + 1) % l.length]; if (b && b.getAttribute('aria-expanded') !== 'true') b.click(); return false; })()`, 30000, 'a change to tick');
    await ev(`(() => { const c = [...document.querySelectorAll('#igMain [data-igtick]')].filter(x => !x.disabled)[0]; c.click(); if (!c.checked) { const d = document.querySelector('#igMain [data-igtick="' + CSS.escape(c.dataset.igtick) + '"]'); if (d && !d.checked) d.click(); } return 1; })()`);
    await until(`!!document.querySelector('#igSel:not(.hide) [data-igact="review"]:not([disabled])')`, 8000, 'the bar over the ticked changes');
    const n0 = await saved(`v => v.kind === 'stock'`);
    await drop(true);
    await slow(SLOW);
    const r = await press('#igSel [data-igact="review"]', { pic: 'saving-inventory-guard' });
    ok('the bar\'s Send to review: "Saving…", off, readable', good(r), r);
    ok('…refused: why, beside it (it said nothing at all before)', /Could not send to review: Sellora could not reach the database/.test(await ev(`document.getElementById('igSel').innerText`)) && await saved(`v => v.kind === 'stock'`) === n0, await ev(`document.getElementById('igSel').innerText.replace(/\\s+/g, ' ')`));
    await drop(false);
    await press('#igSel [data-igact="review"]');
    ok('…the second time it is sent', await saved(`v => v.kind === 'stock'`) > n0, [n0, await saved(`v => v.kind === 'stock'`)]);
    await slow(0);
  });

  const bad = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e));
  ok('no error in the page', !bad.length, bad.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
