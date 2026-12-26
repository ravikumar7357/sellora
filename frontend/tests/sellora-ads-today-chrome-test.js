/* OUR OWN TEST (never touched by the sync): THE TODAY PAGE and POSTPONE / REMOVE (23 Dec 2026), in a real browser (headless Chrome), on the
 * shared stand-ins (tests/sellora-ads-harness.js) with a few campaigns more, so that every kind of action has something. The sums and
 * the rules behind them: tests/ads-today-test.js.
 *   PAGE    the menu's first item with its count; the headline; three cards in one row, the same height; the rows under them;
 *   KEPT    the day's list on screen while the figures are read, and the menu's count without opening the page;
 *   AWAY    Postpone and Remove with real clicks, the Undo on the message and under Postponed; the count follows;
 *   FILE    the window with the changes: focus, Escape, a tick, Add, then the review list's own preview of the file;
 *   DONE    what was changed in Amazon by hand (26 Dec 2026): the window with nothing ticked, the day, the mark on its action, Undo, the review list's own button;
 *   OTHERS  the two buttons on Search Term Analysis (in its table and on the bar of ticked rows), the list with Undo, the review list's own Remove, and Today after it;
 *   LOOK    light and dark: no text under 12 px, every one 4.5:1 (the windows and the list of put-away ones too); a phone; the four buttons
 *           of a card at every width between.
 * Everything saved goes to the in-memory stand-in; every outside address is blocked; nothing is sent to Amazon.
 * ADS_SHOTS=<folder>: where its pictures go. */
'use strict';
const { canRun, start, sleep, CACHE } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- the stand-ins, with something for every kind of action ---------------- */
{
  const G = CACHE.adGroup.d.SP, E = CACHE.adEntities.d.SP, S = CACHE.stSettled.d.SP, lists = [CACHE.targeting.d.SP.rows, CACHE.tgtSettled.d.SP.rows].filter((x, i, l) => l.indexOf(x) === i);
  const camp = (cid, ag, name, sku, a, o, s, sp, c) => {
    G.rows.push({ ag, cid, a, sku, s, sp, c, o, i: c * 20, st: 'E' });
    G.groups[ag] = { a: [a] };
    [G.names, S.names, CACHE.targeting.d.SP.names, CACHE.tgtSettled.d.SP.names].forEach(n => { n[cid] = name; n[ag] = name; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
    E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
  };
  camp('c5', 'a5', 'Ridhi · Runner · Exact', 'RUN-01', 'B0RUNNER01', 40, 900, 800, 700);
  camp('c6', 'a6', 'Ridhi · Runner · Best sellers', 'RUN-01', 'B0RUNNER01', 90, 4000, 240, 900);
  camp('c7', 'a7', 'Ridhi · Runner · Test', 'RUN-01', 'B0RUNNER01', 0, 0, 130, 300);
  const t = (term, cid, ag, c, sp, o, s) => ({ t: term, cid, ag, c, sp, o, s, i: c * 20, kw: 'long table runner', mt: 'EXACT' });
  S.rows.push(t('long table runner', 'c5', 'a5', 700, 800, 40, 900), t('table runner 72 inch', 'c6', 'a6', 900, 240, 90, 4000), t('dog runner', 'c5', 'a5', 90, 45, 0, 0));
  const kw = (ag, cid, text, c, sp, o, s) => ({ t: text, mt: 'EXACT', ag, cid, c, sp, o, s });
  lists.forEach(r => r.push(kw('a5', 'c5', 'long table runner', 700, 800, 40, 900), kw('a6', 'c6', 'table runner 72 inch', 900, 240, 90, 4000)));
  E.kw.push(['k5', 'a5', 'c5', 'long table runner', 'EXACT', 1.2, 'ENABLED', 0], ['k6', 'a6', 'c6', 'table runner 72 inch', 'EXACT', 0.4, 'ENABLED', 0]);
  CACHE.srchTerm = { at: CACHE.stSettled.at, d: { SP: JSON.parse(JSON.stringify(S)), CPC: JSON.parse(JSON.stringify(CACHE.stSettled.d.CPC)) } };
}
const at = new Date().toISOString();
const STORE = { 'stock/SP': { m: { 'RUN-01': 9000, 'NAP-01': 0, 'MAT-01': 400 }, rsv: { 'RUN-01': [0, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 5000, 'CPC-OLIVE-18': 600 }, rsv: {}, at },
  'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 30, fallbackBe: 45 } };
const J = JSON.stringify;

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, open, click, key, shot, size, theme, measure, errs, MODE, LOG } = H;
  // The locked "Apply to Amazon" buttons on screen in one place, each with the reason beside it; "past the side" when one is not whole on the screen.
  const LOCKED = "🔒 Apply to Amazon · Apply is locked: Sellora can't change ads at Amazon yet. Use Add to bulk file for now.";
  const locks = sel => ev(`(() => { const on = e => e.getClientRects().length > 0, w = document.documentElement.clientWidth, R = document.querySelector(${JSON.stringify(sel)}), y = [...R.querySelectorAll('.pk-lwhy')].filter(on);
    return [...R.querySelectorAll('.pk-apply')].filter(on).map((b, i) => [b, y[i]].map(e => (!e ? 'no reason' : e.getBoundingClientRect().right > w + 1 ? 'past the side' : e.innerText.trim())).join(' · ') + (b.disabled && b.matches('.is-locked') ? '' : ' OPEN')); })()`);
  MODE.store = STORE;
  await H.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__STOCK_TIME = true;' });
  const store = p => ev(`JSON.stringify(window.__FB.STORE.get(${J(p)}) || null)`).then(JSON.parse);
  const ready = () => until(`!!document.querySelector('#tdyMain [data-tdyn]') && !document.querySelector('#tdyMain [data-tdyoff][disabled]') && !document.querySelector('#paneToday .adl') && window.__H('tdyCounted(TDY.T)')`, 20000, 'the Today page ready');
  const still = async () => { for (let i = 0; i < 20 && await ev(`document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)`); i++) await sleep(120); };
  const see = () => ev(`(() => { const m = document.getElementById('tdyMain'), n = m.querySelector('[data-tdyn]'); return { n: n ? Number(n.dataset.tdyn) : 0, head: (m.querySelector('.tdy-big') || {}).textContent, menu: document.getElementById('tabToday').dataset.n || '',
    ids: [...m.querySelectorAll('[data-tdy]')].map(e => e.dataset.tdy), away: (m.querySelector('[data-tdychip="away"] b') || {}).textContent, text: m.innerText.replace(/\\s+/g, ' ') }; })()`);
  const go = async t => { await ev(`location.hash = '#${t}'`); await sleep(300); };
  // what a screen reader says of a button: [its name, its description]
  const heard = async sel => {
    const o = await H.send('Runtime.evaluate', { expression: `document.querySelector(${J(sel)})` }), t = await H.send('Accessibility.getPartialAXTree', { objectId: o.result.result.objectId, fetchRelatives: false });
    return ['name', 'description'].map(k => ((t.result.nodes[0] || {})[k] || {}).value || '');
  };
  // the buttons in sel whose words are cut, or that stand past the side of the screen
  const cut = sel => ev(`[...document.querySelectorAll(${J(sel)})].filter(e => e.getClientRects().length && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 || e.getBoundingClientRect().left < 0)).map(e => e.textContent)`);
  const all = async () => { if (await ev(`!!document.querySelector('#tdyMain [data-tdyall="1"]')`)) await click('#tdyMain [data-tdyall="1"]'); };

  console.log('== PAGE: the list ==');
  await open('today', 9000);
  await ready();
  await still();
  const p = await see();
  ok('Today is the first item of the Advertising menu, with its picture and its count', await ev(`(() => { const a = document.querySelector('#secAds .nav'), s = getComputedStyle(a, '::before'); return a.id === 'tabToday' && a.dataset.n === String(${p.n}) && s.content !== 'none' && /url\\(/.test(s.maskImage || s.webkitMaskImage || ''); })()`), p.menu);
  ok(`the headline says how many and how much ("${p.head}")`, /^\d+ things to do · \$[\d,]+ at stake$/.test(p.head) && p.n >= 8, p.head);
  ok('the page\'s title is Today, with the freshness dot after it', await ev(`document.getElementById('pageTitle').textContent.trim() === 'Today' && !!document.querySelector('.main > .topbar .sx-hdr .sx-dot-btn')`));
  const cards = await ev(`[...document.querySelectorAll('#tdyMain .tdy-card')].map(c => { const r = c.getBoundingClientRect(), b = c.querySelector('.tdy-btns').getBoundingClientRect(); return { x: Math.round(r.left), top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width), btn: Math.round(b.top), n: c.querySelectorAll('.tdy-btns > *').length, lines: new Set([...c.querySelectorAll('.tdy-btns > *')].map(x => Math.round(x.getBoundingClientRect().top))).size, in: b.right <= r.right }; })`);
  ok('three cards in one row, the same width and height, the main button over the three small ones', cards.length === 3 && new Set(cards.map(c => c.top)).size === 1 && new Set(cards.map(c => c.h)).size === 1 && Math.max(...cards.map(c => c.w)) - Math.min(...cards.map(c => c.w)) <= 1
    && new Set(cards.map(c => c.btn)).size === 1 && cards.every(c => c.n === 4 && c.in && c.lines === 2), cards);
  const money = await ev(`[...document.querySelectorAll('#tdyMain :is(.tdy-v,.tdy-rv).is-waste b')].map(b => Number(b.textContent.replace(/[$,]/g, '')))`);
  ok('most money first', money.length >= 3 && money.every((v, i) => !i || v <= money[i - 1]), money);
  await shot('today-1440-light', true);
  await all();
  const full = await see();
  ok('"Show n more" shows them all', full.ids.length === p.n && new Set(full.ids).size === p.n, full.ids);
  ok('the money at stake is what the Overview calls "Named below"', await Hm(`Math.abs(TDY.T.stake - ADSH.stakeOf(ADSH.read(['SP', 'CPC']).list.filter(f => f.st === 'found')).lo) < 0.005`));
  await click('#tdyMain .tdy-head [data-pkwhy]');
  await sleep(300);
  ok('…its i says how it is added up', /counted once, with its largest figure/.test(await ev('document.body.innerText')));
  await key('Escape');

  console.log('\n== READY: the title counts what the file would take ==');
  {
    const says = () => ev(`JSON.stringify([...document.querySelectorAll('#tdyMain [data-tdy]')].map(e => ({ id: e.dataset.tdy, name: (e.querySelector('.tdy-name') || {}).textContent, left: (e.querySelector('.tdy-left') || {}).textContent || '', go: (e.querySelector('.tdy-go') || {}).textContent, mine: e.dataset.mine || '',
      at: Math.round(e.getBoundingClientRect().top + window.scrollY), btn: Math.round(e.querySelector('.tdy-btns').getBoundingClientRect().top + window.scrollY) })))`).then(JSON.parse);
    const want = JSON.parse(await Hm(`JSON.stringify(TDY.T.list.map(a => ({ id: a.id, name: tdyHead(a.K, a.n, a.c), left: a.K.file ? tdyLeftOut(a.K, a.c) : '', add: !!a.K.file && a.c.n > 0 })))`)), a = await says();
    ok('every action says how many changes are ready, and what is left out', a.length === p.n && a.every((x, i) => x.id === want[i].id && x.name === want[i].name && x.left === want[i].left) && a.some(x => /ready to/.test(x.name)) && a.some(x => /left out: /.test(x.left)), [a, want]);
    ok('"Add to bulk file" only where something is ready, else Open', a.every((x, i) => x.go === (want[i].add ? 'Add to bulk file' : 'Open')), a.map(x => [x.id, x.go]));
    // counted once the list is there: the words change where they stand
    await Hm(`(() => { TDY.N.by.clear(); clearTimeout(TDY.saveT); TDY.saved = null; const real = tdyChanges; window.__REAL = real; let held = true; window.__GO = () => { held = false; };
      tdyChanges = async x => { while (held) await new Promise(r => setTimeout(r, 20)); return x.id === 'lower' ? { go: [], no: [], per: new Map(x.rows.map(r => [r, 'No keyword there is judged too expensive yet'])) } : real(x); };
      TDY.T = null; renderToday(); document.querySelectorAll('#tdyMain [data-tdy]').forEach(e => { e.dataset.mine = '1'; }); document.querySelector('#tdyMain [data-tdy="lower"] .tdy-go').focus({ preventScroll: true }); })()`);
    const b = await says();
    ok('until it is counted: the titles by what was found, "Counting what is ready…"', b.length === p.n && b.filter(x => want.find(w => w.id === x.id).add).every(x => x.left === 'Counting what is ready…' && x.go === 'Add to bulk file' && !/ready to/.test(x.name)), b);
    await shot('today-counting', true);
    await ev('window.__GO()');
    await ready();
    const c = await says(), low = c.find(x => x.id === 'lower');
    ok('…then counted in its place: no card or row is drawn anew, and none moves by more than a line', c.length === p.n && c.every((x, i) => x.mine === '1' && Math.abs(x.at - b[i].at) <= 20 * Math.max(1, i - 2) && (i > 2 || x.btn === b[i].btn)), c.map((x, i) => [x.id, x.mine, x.at - b[i].at, x.btn - b[i].btn]));
    ok('…one with nothing ready: titled by what was found, why, and Open, which has the keyboard now', /^Bids on \d+ campaign/.test(low.name) && low.left === 'Nothing ready for the bulk file: no keyword there is judged too expensive yet' && low.go === 'Open'
      && await ev(`document.activeElement.matches('#tdyMain [data-tdy="lower"] a.tdy-go')`), [low, await ev('document.activeElement.outerHTML.slice(0, 200)')]);
    await shot('today-nothing-ready', true);
    await Hm(`(() => { tdyChanges = window.__REAL; TDY.N.by.clear(); renderToday(); })()`);
    await ready();
    ok('…counted again: as at first', JSON.stringify((await says()).map(x => [x.name, x.left, x.go])) === JSON.stringify(a.map(x => [x.name, x.left, x.go])));
  }

  console.log('\n== KEPT: the day\'s list ==');
  await until(`!!window.__FB.STORE.get('history/adstoday')`, 8000, 'the day\'s list kept');
  const kept = await store('history/adstoday');
  ok('kept for everybody, a moment after it was made', kept.list.length === p.n && kept.stake > 0, kept);
  MODE.store = Object.assign({}, STORE, { 'history/adstoday': kept });
  await H.fresh();
  await H.send('Page.navigate', { url: H.BASE + '/#trends' });
  await H.signedIn();
  await until(`(document.getElementById('tabToday').dataset.n || '') === '${p.n}'`, 40000, 'the count in the menu').catch(() => { /* said below */ });
  ok('on the Overview: the menu already says how many, Today not opened', (await ev(`document.getElementById('tabToday').dataset.n || ''`)) === String(p.n) && await ev(`document.getElementById('tdyMain').innerHTML === ''`));
  MODE.wait = () => 1500;
  await H.fresh();
  await H.send('Page.navigate', { url: H.BASE + '/#today' });
  await H.signedIn();
  await until(`!!document.querySelector('#tdyMain [data-tdyn]')`, 8000, 'the kept list').catch(() => { /* said below */ });
  const early = await see();
  ok('opened while the figures are still being read: the kept list at once, its buttons waiting, and the page says which list it is', early.n === p.n && await ev(`!!document.querySelector('#tdyMain [data-tdyoff][disabled]')`) && /This is the list of \d+ \w+/.test(await ev(`(document.querySelector('#tdyMain .tdy-wait') || {}).textContent || ''`)), early);
  MODE.wait = null;
  await ready();
  ok('…then the live one', (await see()).n === p.n && await ev(`!document.querySelector('#tdyMain .tdy-wait')`));

  console.log('\n== AWAY: Postpone, Remove, Undo ==');
  const first = p.ids[0], second = p.ids[1];
  await click(`#tdyMain [data-tdyoff="snooze"][data-id="${first}"]`);
  await sleep(300);
  // the small window: until which day, and why
  const Ask = () => ev(`(() => { const m = document.getElementById('mkAsk'), b = m.querySelector('.modalbox').getBoundingClientRect(), d = m.querySelector('[data-mkday]'); return { on: !m.classList.contains('hide'), t: m.innerText.replace(/\\s+/g, ' '), ok: m.querySelector('[data-mkok]').textContent, focus: document.activeElement === m.querySelector('[data-mkok]'),
    day: d ? d.value : '', on7: [...m.querySelectorAll('[aria-pressed="true"]')].map(x => x.textContent).join(), in: b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth }; })()`);
  let q = await Ask();
  ok('Postpone asks until which day, 7 days on at first, and why; Enter is enough', q.on && q.in && q.focus && q.on7 === '7 days' && /^Postpone until \d+ \w+$/.test(q.ok) && /Until when/.test(q.t) && /Why \(can stay empty\)/.test(q.t) && (await see()).n === p.n, q);
  await shot('today-postpone-ask');
  await key('Escape');
  ok('…Escape: nothing happened, the focus back on Postpone', !(await Ask()).on && (await see()).n === p.n && await ev(`document.activeElement.dataset.tdyoff === 'snooze' && document.activeElement.dataset.id === '${first}'`), await ev('document.activeElement.outerHTML.slice(0, 160)'));
  await click(`#tdyMain [data-tdyoff="snooze"][data-id="${first}"]`);
  await sleep(200);
  await click('#mkAsk [data-mkpick]:nth-of-type(2)');
  await click('#mkAsk [data-mkwhy]:nth-of-type(1)');
  q = await Ask();
  ok('another day and a reason, each with one press', q.on7 === '3 days,Waiting for stock' && await ev(`document.querySelector('#mkAsk [data-mkreason]').value`) === 'Waiting for stock' && q.day === await Hm('mkIso(mkIn(3))'), q);
  await ev(`(() => { const d = document.querySelector('#mkAsk [data-mkday]'); d.value = '2020-01-01'; d.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  ok('…a day that has passed: the button waits', await ev(`document.querySelector('#mkAsk [data-mkok]').disabled`));
  await click('#mkAsk [data-mkpick]:nth-of-type(3)');
  await click('#mkAsk [data-mkok]');
  await sleep(400);
  let s = await see();
  ok('Postpone: the card goes, one thing fewer, in the menu too', s.n === p.n - 1 && !s.ids.includes(first) && s.menu === String(p.n - 1) && s.away !== '0', s);
  ok('the review list is in the ⋯ menu of the bar, and there is no empty Filters', await ev(`!!document.querySelector('#paneToday .sx-menu #tdyRlBtn') && ![...document.querySelectorAll('#paneToday .sx-fbtn')].some(e => e.getClientRects().length)`));
  ok('…said at the foot of the screen, with the day it comes back and an Undo', await ev(`(() => { const t = document.getElementById('pkToast'); return !!t && t.getClientRects().length > 0 && /postponed until \\d+ \\w+/.test(t.textContent) && [...t.querySelectorAll('button')].some(b => b.textContent === 'Undo'); })()`), await ev(`(document.getElementById('pkToast') || {}).textContent`));
  await shot('today-postponed');
  await click('#pkToast .sta-linkbtn');
  await sleep(400);
  s = await see();
  ok('…Undo there: back where it was', s.n === p.n && s.ids[0] === first && s.away === '0', s);
  await click(`#tdyMain [data-tdyoff="dismiss"][data-id="${second}"]`);
  await sleep(300);
  await ev(`(() => { const w = document.querySelector('#mkAsk [data-mkreason]'); w.focus(); w.value = 'Agreed with the team'; w.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await key('Enter');
  await sleep(400);
  s = await see();
  ok('Remove: gone', s.n === p.n - 1 && !s.ids.includes(second), s);
  await click('#tdyMain [data-tdychip="away"]');
  await sleep(200);
  s = await see();
  ok('the Postponed chip lists it, with who and when', /Postponed and removed/.test(s.text) && /Removed on \d+ \w+ by [^·]+ · Agreed with the team/.test(s.text), s.text.slice(0, 400));
  await shot('today-away');
  const marks = await store('history/adsmarks');
  ok('kept in the shared store, without a name in the key', marks && Object.keys(marks.marks).length >= 2 && Object.keys(marks.marks).every(k => /^today_[0-9a-z]+$/.test(k)), marks);
  while (await ev(`!!document.querySelector('#tdyMain [data-tdyundo]')`)) { await click('#tdyMain [data-tdyundo]'); await sleep(300); }
  if (await ev(`!!document.querySelector('#tdyMain [data-tdychip="away"].on')`)) await click('#tdyMain [data-tdychip="away"]');
  await sleep(200);
  ok('…Undo: all back', (await see()).n === p.n);

  console.log('\n== FILE: Add to bulk file ==');
  await all();
  await click('#tdyMain [data-tdyadd="burn"].tdy-go');
  await until(`!!document.querySelector('#tdyDlg [data-tdyok]')`, 8000, 'the changes worked out');
  await sleep(300);
  const D = () => ev(`(() => { const d = document.getElementById('tdyDlg'), b = d.querySelector('.modalbox').getBoundingClientRect(); return { on: !d.classList.contains('hide'), text: d.innerText.replace(/\\s+/g, ' '), ticks: d.querySelectorAll('[data-tdytick]').length, ticked: d.querySelectorAll('[data-tdytick]:checked').length,
    in: b.top >= 0 && b.bottom <= innerHeight + 1 && b.left >= 0 && b.right <= innerWidth, focus: d.contains(document.activeElement) }; })()`);
  let d = await D();
  const said = await ev(`[document.querySelector('#tdyMain [data-tdy="burn"] .tdy-name').textContent, document.getElementById('tdyDlgT').textContent]`), was = await Hm(`TDY.T.list.find(a => a.id === 'burn').c.n`);
  ok('the window has the title of its card, and ticks as many changes as were counted', said[0] === said[1] && d.ticks === was, [said, d.ticks, was]);
  ok('the window lists the changes, ticked, inside the screen, the focus in it', d.on && d.ticks > 0 && d.ticked === d.ticks && d.in && d.focus && /Nothing changes at Amazon until you upload the file/.test(d.text), d);
  await shot('today-changes');
  await key('Escape');
  ok('Escape closes it, the focus back on its button', await ev(`document.getElementById('tdyDlg').classList.contains('hide') && document.activeElement.dataset.tdyadd === 'burn'`));
  await click('#tdyMain [data-tdyadd="burn"].tdy-go');
  await until(`!!document.querySelector('#tdyDlg [data-tdyok]')`, 8000, 'the changes again');
  await click('#tdyDlg [data-tdytick="0"]');
  await sleep(150);
  const n = d.ticks - 1;
  d = await D();
  ok('one unticked: the button counts the rest', d.ticked === n && new RegExp(`Add ${n} to bulk file`).test(d.text), d.text.slice(-200));
  await click('#tdyDlg [data-tdyok]');
  await until(`/added to the bulk file/.test(document.getElementById('tdyDlg').innerText)`, 8000, 'added').catch(() => { /* said below */ });
  d = await D();
  ok('…added, and what to do next', new RegExp(`${n} changes? added to the bulk file`).test(d.text) && /See the bulk file/.test(d.text), d.text);
  ok('…in the shared review list, approved', await Hm(`ST_RL.items.filter(x => x.tdy === 'burn' && x.status === 'approved').length`) === n);
  await click('#tdyDlg [data-tdyfile]');
  await until(`!document.getElementById('stRl').classList.contains('hide')`, 8000, 'the review list');
  await sleep(400);
  ok('"See the bulk file": the review list\'s own preview, with Download', await ev(`(() => { const r = document.getElementById('stRl'); return r.getClientRects().length > 0 && /Download/.test(r.innerText) && document.getElementById('tdyDlg').classList.contains('hide'); })()`), await ev(`document.getElementById('stRl').innerText.slice(0, 400)`));
  await shot('today-file');
  await Hm('staRlClose()');
  await sleep(400);
  ok('back on the page: the file\'s button counts them, and so does the action', await ev(`document.getElementById('tdyDlN').textContent`) === String(n) && new RegExp(`${n} in the bulk file`).test((await see()).text), (await see()).text.slice(0, 600));

  console.log('\n== DONE: changed in Amazon by hand ==');
  await all();
  await click('#tdyMain [data-tdyhand="lower"]');
  await until(`!!document.querySelector('#tdyDlg [data-tdymark]') && !document.querySelector('#tdyDlg .tdy-wait')`, 8000, 'the window of what was done');
  await sleep(200);
  const bids = (await D()).ticks;
  await key('Escape');
  ok('Escape closes it, the focus back on Done', await ev(`document.getElementById('tdyDlg').classList.contains('hide') && document.activeElement.dataset.tdyhand === 'lower'`), await ev('document.activeElement.outerHTML.slice(0, 200)'));
  await click('#tdyMain [data-tdyhand="words"]');
  await until(`!!document.querySelector('#tdyDlg [data-tdymark]') && !document.querySelector('#tdyDlg .tdy-wait')`, 8000, 'the window again');
  await sleep(200);
  d = await D();
  ok('Done: the changes with nothing ticked, today picked, inside the screen, the button waiting', bids > 0 && d.on && d.ticks > 1 && d.ticked === 0 && d.in && d.focus && /What did you change in Amazon\?/.test(d.text) && await ev(`document.querySelector('#tdyDlg [data-tdyday]').value === '0' && document.getElementById('tdyDlgOk').disabled`), [bids, d]);
  await click('#tdyDlg [data-tdytick="0"]');
  await sleep(150);
  ok('one ticked: "Mark 1 as done"', await ev(`document.getElementById('tdyDlgOk').textContent`) === 'Mark 1 as done');
  await shot('today-done');
  await click('#tdyDlg [data-tdymark]');
  await until(`/marked as done/.test(document.getElementById('tdyDlg').innerText)`, 8000, 'marked').catch(() => { /* said below */ });
  await sleep(200);
  d = await D();
  ok('…saved, and it says what happens next', /1 change marked as done/.test(d.text) && /looks for it in Amazon's record/.test(d.text) && /Undo/.test(d.text) && /See PPC History/.test(d.text), d.text);
  ok('…in the shared review list as made by hand, not in the file', await Hm(`ST_RL.items.filter(x => x.tdy === 'words' && x.hand === 1 && x.status === 'exported').length`) === 1 && await Hm('tdyReady()') === n);
  await shot('today-done-said');
  await key('Escape');
  await ready();
  ok('…and its action says so', /1 done by hand/.test(await ev(`document.querySelector('#tdyMain [data-tdy="words"]').innerText`)), await ev(`document.querySelector('#tdyMain [data-tdy="words"]').innerText`));
  // the review list's own button, for a change that waits there
  await Hm(`staRlOpen('all')`);
  await until(`!!document.querySelector('#stRlTable input[data-rl]')`, 8000, 'the review list');
  await click('#stRlTable input[data-rl]');
  await sleep(150);
  ok('the review list: a waiting change ticked, "Done by hand 1", every button inside the window', await ev(`document.getElementById('stRlHand').textContent`) === 'Done by hand 1' && !(await cut('#stRl .btns > *')).length, await cut('#stRl .btns > *'));
  await shot('today-review-list-hand');
  await click('#stRlHand');
  await until(`window.__H("ST_RL.items.filter(x => x.hand && x.status === 'exported').length") === 2`, 8000, 'moved').catch(() => { /* said below */ });
  await click('#stRlSeg [data-r="done"]');
  await sleep(200);
  ok('…it is under Downloaded and done, in a group of its own', /Done by hand in Amazon/.test(await ev(`document.getElementById('stRlTable').innerText`)) && !/Download again/.test(await ev(`document.getElementById('stRlTable').innerText`)), (await ev(`document.getElementById('stRlTable').innerText`)).slice(0, 400));
  await shot('today-review-list-hand-done');
  await Hm(`(async () => { await staHandUndo(ST_RL.items.filter(x => x.hand).map(x => x.id)); ST_RL.tab = 'open'; ST_RL.tabs.all = 'open'; staRlClose(); })()`);
  await sleep(400);
  ok('taken back: nothing is marked any more', await Hm(`ST_RL.items.filter(x => x.hand && x.status !== 'removed').length`) === 0);
  await ready();

  console.log('\n== BIGGEST: one job a line, under the actions ==');
  {
    await go('today');
    await ready();
    const jobs = () => ev(`(() => { const s = document.getElementById('tdyJobs'), l = [...s.querySelectorAll('tbody tr')], w = document.documentElement.clientWidth, last = [...document.querySelectorAll('#tdyMain [data-tdy]')].pop(); return { n: l.length, on: s.getClientRects().length > 0, under: !!last && s.getBoundingClientRect().top > last.getBoundingClientRect().bottom,
      keys: l.map(r => r.dataset.tdjk), over: [...s.querySelectorAll('*')].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > w + 1).length, first: l.length ? l[0].innerText.replace(/\\s+/g, ' ') : '', btns: l.length ? [...l[0].querySelectorAll('button')].map(b => b.textContent.trim()) : [] }; })()`);
    await until(`!!document.querySelector('#tdyJobs tbody tr')`, 8000, 'the biggest keywords').catch(() => { /* said below */ });
    const g = await jobs();
    ok('the biggest keywords stand under the actions, each once, with the bid now and new and four buttons', g.n > 0 && g.on && g.under && new Set(g.keys).size === g.n && /(\$\d+\.\d\d → \$\d+\.\d\d|Pause)/.test(g.first) && g.btns.join() === 'Add to bulk file,Done,Postpone,Remove', g);
    // the locked "Apply to Amazon" (26 Dec 2026): once over each list, not on every line (every other place: tests/sellora-ads-apply-everywhere-chrome-test.js)
    ok('the locked "Apply to Amazon" stands once over the actions and once over the biggest keywords, shut, with why', (await locks('#tdyMain')).join('|') === [LOCKED, LOCKED].join('|') && (await locks('#tdyJobs')).join('|') === LOCKED, [await locks('#tdyMain'), await locks('#tdyJobs')]);
    for (const w of [1440, 1100, 900]) {
      await size(w, 900);
      await sleep(250);
      const o = await jobs();
      ok(`…${w} px wide: nothing past the side, no button's words cut`, !o.over && !(await cut('#tdyJobs :is(.tdy-go, .tdy-soft)')).length, [o.over, await cut('#tdyJobs :is(.tdy-go, .tdy-soft)')]);
      if (w === 1440) await shot('today-biggest');
    }
    await size(1440, 900);
    await click('#tdyJobs tbody tr:first-child [data-tdj="done"]');
    await until(`!!document.querySelector('#tdyDlg [data-tdymark]') && !document.querySelector('#tdyDlg .tdy-wait')`, 8000, 'its Done');
    d = await D();
    ok('Done on a line: the window with that one change, ticked', d.on && d.ticks === 1 && d.ticked === 1 && await ev(`document.getElementById('tdyDlgOk').textContent`) === 'Mark 1 as done', d);
    await key('Escape');
    ok('…Escape: the focus is back on it', await ev(`document.activeElement.dataset.tdj === 'done'`), await ev('document.activeElement.outerHTML.slice(0, 160)'));
    const before = await Hm('ST_RL.items.length');
    await click('#tdyJobs tbody tr:first-child [data-tdj="add"]');
    await until(`/In the bulk file|In the review list/.test((document.querySelector('#tdyJobs tbody tr') || {}).innerText || '')`, 8000, 'where it is now').catch(() => { /* said below */ });
    ok('Add to bulk file: in the shared review list, and the line says where it is', await Hm('ST_RL.items.length') === before + 1 && (await jobs()).keys[0] === g.keys[0], [before, await Hm('ST_RL.items.length'), (await jobs()).first]);
    await ready();
    ok('…the focus stays on that line', await ev(`((document.activeElement.closest && document.activeElement.closest('tr[data-tdjk]')) || { dataset: {} }).dataset.tdjk || ''`) === g.keys[0], await ev('document.activeElement.outerHTML.slice(0, 160)'));
    // (out again, so that what follows finds the lists as they were)
    await Hm(`staRlMove(ST_RL.items.find(x => x.pathKey === ${J(g.keys[0])} && x.status !== 'removed'), ['review', 'approved'], { status: 'removed', removedBy: '', removedAt: Date.now() }).then(() => { STM = null; staRlBadge(); tdyAfterChange(); return 1; })`);
    await sleep(300);
    await ready();
    ok('…taken off the list there: its buttons are back', (await jobs()).btns.length === 4, await jobs());
  }

  console.log('\n== OTHERS: Search Term Analysis ==');
  await go('st');
  await until(`!!document.querySelector('#paneSt [data-act="mk-snooze"]')`, 15000, 'its buttons');
  await Hm(`(() => { ST_VIEW = 'burn'; ST_SUB = 'term'; ST_PG = 0; renderSt(); })()`);   // Burning money, by search term
  await still();
  const V = () => ev(`(() => { const vis = e => e.getClientRects().length > 0; return { n: [...document.querySelectorAll('#paneSt [data-act="mk-snooze"]')].filter(vis).length, foot: (([...document.querySelectorAll('#paneSt .mk-hid')].find(vis)) || {}).textContent || '', last: 0 }; })()`);
  const v0 = await V(), last0 = await Hm('ST_LAST.length'), key0 = await ev(`[...document.querySelectorAll('#paneSt [data-act="mk-snooze"]')].find(e => e.getClientRects().length > 0).dataset.k`);
  ok('Postpone and Remove beside the next step of every row', v0.n > 0 && !v0.foot, v0);
  const cell = await ev(`(() => { const e = [...document.querySelectorAll('#paneSt [data-act="mk-snooze"]')].find(x => x.getClientRects().length > 0), c = e.closest('.pkg-c') || e.closest('td'), b = e.closest('.mk-btns').getBoundingClientRect(), r = c.getBoundingClientRect(); return { words: e.textContent, tip: e.title, in: b.right <= r.right + 1 && b.left >= r.left, w: Math.round(b.width), h: Math.round(r.height) }; })()`);
  ok('…as two small pictures inside the cell, with their words for a screen reader and on hover', cell.words === 'Postpone' && /leaves its list until the day you pick/.test(cell.tip) && cell.in && cell.w <= 60, cell);
  const gone = await heard('#paneSt .pkg [data-act="mk-dismiss"]');
  ok('…Remove is heard as "Remove this suggestion", and that nothing is deleted at Amazon', gone[0] === 'Remove this suggestion' && /only the suggestion leaves its list, nothing is deleted at Amazon/.test(gone[1]), gone);
  await shot('today-st');
  const idx = await ev(`(() => { const l = [...document.querySelectorAll('#paneSt [data-act="mk-dismiss"]')], e = l.find(x => x.getClientRects().length > 0); e.id = 'mkTestBtn'; return l.indexOf(e); })()`);
  await click('#mkTestBtn');
  await sleep(300);
  ok('…it asks why first, and the row is still there', await ev(`!document.getElementById('mkAsk').classList.contains('hide')`) && await Hm('ST_LAST.length') === last0);
  await click('#mkAsk [data-mkok]');
  await sleep(500);
  const v1 = await V();
  ok('Remove: the row leaves the list, and the foot says "1 postponed or removed · Show"', await Hm('ST_LAST.length') === last0 - 1 && !await Hm(`ST_LAST.some(r => r.key === ${J(key0)})`) && /1 postponed or removed/.test(v1.foot), [idx, last0, v1]);
  await click('#paneSt .mk-hid [data-mkshow]');
  await sleep(300);
  ok('Show: the list, each with Undo', await ev(`(() => { const m = document.getElementById('mkDlg'); return !m.classList.contains('hide') && m.querySelectorAll('.mk-list li').length === 1 && /Removed on/.test(m.innerText) && m.contains(document.activeElement); })()`), await ev(`(document.getElementById('mkDlg') || {}).innerText`));
  await shot('today-st-away');
  await click('#mkDlg [data-mkundo]');
  await sleep(300);
  await key('Escape');
  ok('Undo: the row is back', await Hm('ST_LAST.length') === last0 && !(await V()).foot);
  await ev(`(() => { [...document.querySelectorAll('#paneSt .sta-cb[data-sel]')].find(x => x.getClientRects().length > 0).id = 'mkTestTick'; })()`);
  await click('#mkTestTick');
  await sleep(300);
  const bar = await ev(`(() => { const b = document.getElementById('stSelBar'); return { on: b.getClientRects().length > 0, t: b.innerText.replace(/\\s+/g, ' ') }; })()`);
  ok('a ticked row: the bar has Postpone and Remove too', bar.on && /Postpone/.test(bar.t) && /Remove/.test(bar.t), bar);
  const apart = await ev(`(() => { const a = document.getElementById('pkToast').getBoundingClientRect(), b = document.getElementById('stSelBar').getBoundingClientRect(); return [document.getElementById('pkToast').getClientRects().length > 0, Math.round(b.top - a.bottom)]; })()`);
  ok('…and the line with Undo stands over it, not on it', !apart[0] || apart[1] >= 0, apart);
  // the review list has a Remove of its own: in its own window, over the bar, and it says what it removes
  const mine = await heard('#stSelDismiss');
  await Hm(`staRlOpen('all')`);
  await until(`!!document.querySelector('#stRlTable input[data-rl]')`, 8000, 'the review list');
  await click('#stRlTable input[data-rl]');
  await sleep(200);
  const its = await heard('#stRlRemove');
  ok('its two Remove buttons are never both in reach, and each is heard as what it removes', await ev(`(() => { const r = document.getElementById('stSelDismiss').getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !t || !!t.closest('#stRl'); })()`)
    && mine[0] === 'Remove the ticked suggestions' && /nothing is deleted at Amazon/.test(mine[1]) && its[0] === 'Remove 1' && its[1] === 'Takes the ticked changes out of the review list', [mine, its]);
  await shot('today-st-review-list');
  await Hm('staRlClose()');
  await sleep(300);
  await click('#stSelSnooze');
  await sleep(300);
  await click('#mkAsk [data-mkok]');
  await sleep(400);
  ok('…and it works on the ticked ones', await Hm('ST_LAST.length') === last0 - 1);
  await go('today');
  await ready();
  ok('Today again: its list goes by it', await Hm(`TDY.R !== null && mkList('st').length === 1`));

  console.log('\n== LOOK: light, dark, a phone ==');
  const fmt = l => l.slice(0, 6).map(x => `${x.sel} "${x.text}" ${x.size}px ${x.ratio}:1 (${x.color} on ${x.bg})`).join(' | ');
  for (const th of ['light', 'dark']) {
    await theme(th);
    await still();
    await all();
    await click('#tdyMain [data-tdyhand="lower"]');
    await until(`!!document.querySelector('#tdyDlg [data-tdymark]') && !document.querySelector('#tdyDlg .tdy-wait')`, 8000, 'the window of what was done');
    await sleep(200);
    {
      const m = await measure('#tdyDlg'), small = m.filter(x => x.size < 12), low = m.filter(x => x.ratio != null && x.ratio < x.need);
      ok(`${th}, the window of what was done: ${m.length} pieces of text, none under 12 px, every one 4.5:1`, m.length > 5 && !small.length && !low.length, fmt(small.concat(low)));
      await shot('today-done-' + th);
      await key('Escape');
    }
    for (const [sel, what] of [['#paneToday', 'the page'], ['#tdyDlg', 'the window of changes'], ['#mkDlg', 'the list of what was put away'], ['#mkAsk', 'the window that asks until when']]) {
      if (sel === '#tdyDlg') { await click('#tdyMain [data-tdyadd="lower"].tdy-go'); await until(`!!document.querySelector('#tdyDlg [data-tdyok]')`, 8000, 'the window'); await sleep(200); }
      if (sel === '#mkDlg') { await Hm(`mkOpen('st')`); await sleep(200); }
      if (sel === '#mkAsk') { await click('#tdyMain [data-tdyoff="snooze"][data-id="lower"]'); await sleep(300); await shot('today-postpone-' + th); }
      const m = await measure(sel), small = m.filter(x => x.size < 12), low = m.filter(x => x.ratio != null && x.ratio < x.need);
      ok(`${th}, ${what}: ${m.length} pieces of text, none under 12 px, every one 4.5:1`, m.length > 5 && !small.length && !low.length, fmt(small.concat(low)));
      if (sel === '#tdyDlg') { await shot('today-changes-' + th); await key('Escape'); }
      if (sel === '#mkDlg' || sel === '#mkAsk') { await key('Escape'); }
    }
    await ev('window.scrollTo(0, 0)');
    if (th === 'dark') await shot('today-1440-dark', true);
  }
  await theme('light');
  // the main button over the three others, or all four on one line: never one of them alone
  const odd = [];
  for (const w of [1440, 1400, 1300, 1160, 1090, 1080, 1060, 1024, 900, 800, 780, 761]) {
    await size(w, 900);
    await sleep(250);
    odd.push(...await ev(`[...document.querySelectorAll('#tdyMain .tdy-card')].map(c => [...c.querySelectorAll('.tdy-btns > *')].map(b => Math.round(b.getBoundingClientRect().top))).filter(t => !(t[1] === t[2] && t[2] === t[3] && t[0] <= t[1])).map(t => ${w} + ': ' + t.join(' '))`), ...(await cut('#tdyMain .tdy-btns > *')).map(t => w + ': ' + t + ' cut'));
  }
  ok('the four buttons of a card, at every width: one line, or the main one over the other three; no word cut', !odd.length, odd);
  await size(390, 844, true);
  await sleep(500);
  const ph = await ev(`(() => { const W = document.documentElement.clientWidth, P = document.getElementById('paneToday'); return { wide: document.documentElement.scrollWidth - W, off: [...P.querySelectorAll('button, a, .tdy-card, .tdy-row')].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > W + 1).map(e => e.className || e.id).slice(0, 5) }; })()`);
  ok('a phone: one card under the other, nothing past the side', ph.wide <= 1 && !ph.off.length, ph);
  ok('…the buttons and chips whole, no word cut', !(await cut('#tdyMain :is(.tdy-btns > *, .tdy-chip)')).length, await cut('#tdyMain :is(.tdy-btns > *, .tdy-chip)'));
  const narrow = await ev(`[...document.querySelectorAll('#tdyMain .tdy-row .tdy-rt')].map(e => Math.round(e.getBoundingClientRect().width))`);
  ok('…the words of a row keep their room beside its money', narrow.length >= 2 && Math.min(...narrow) >= 120, narrow);
  await shot('today-390', true);
  ok('…the locked "Apply to Amazon" over both lists, with why, nothing past the side', (await locks('#tdyMain')).join('|') === [LOCKED, LOCKED].join('|'), await locks('#tdyMain'));
  ok('…the biggest keywords too, each a block with its figures named', await ev(`(() => { const t = document.querySelector('#tdyJobs tbody tr'), w = document.documentElement.clientWidth; return !!t && getComputedStyle(t).display === 'grid' && [...document.querySelectorAll('#tdyJobs *')].every(e => !e.getClientRects().length || e.getBoundingClientRect().right <= w + 1); })()`) && !(await cut('#tdyJobs :is(.tdy-go, .tdy-soft)')).length, await cut('#tdyJobs :is(.tdy-go, .tdy-soft)'));
  await click('#tdyMain [data-tdyadd="lower"].tdy-go');
  await until(`!!document.querySelector('#tdyDlg [data-tdyok]') && !document.querySelector('#tdyDlg .tdy-wait')`, 8000, 'the window on a phone');
  await sleep(200);
  ok('…the window\'s buttons are all inside the screen, no word cut', !(await cut('#tdyDlg .btns > *')).length && await ev(`(() => { const r = document.getElementById('tdyDlgOk').getBoundingClientRect(); return r.bottom <= innerHeight && document.getElementById('tdyDlgOk').contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })()`), await cut('#tdyDlg .btns > *'));
  ok('…the locked "Apply to Amazon" and why among them', (await locks('#tdyDlg')).join('|') === LOCKED, await locks('#tdyDlg'));
  await shot('today-changes-390');
  await key('Escape');
  await click('#tdyMain [data-tdyhand="lower"]');
  await until(`!!document.querySelector('#tdyDlg [data-tdymark]') && !document.querySelector('#tdyDlg .tdy-wait')`, 8000, 'the window of what was done, on a phone');
  await sleep(200);
  ok('…and those of the window of what was done, with the day', !(await cut('#tdyDlg :is(.btns > *, select)')).length && await ev(`document.getElementById('tdyDlgOk').getBoundingClientRect().bottom <= innerHeight`), await cut('#tdyDlg :is(.btns > *, select)'));
  ok('…its longest day fits too: nothing to push sideways', await ev(`(() => { const m = document.querySelector('#tdyDlg .sta-mb'); return m.scrollWidth <= m.clientWidth + 1; })()`), await ev(`(() => { const m = document.querySelector('#tdyDlg .sta-mb'); return [m.scrollWidth, m.clientWidth]; })()`));
  await shot('today-done-390');
  await key('Escape');
  await click('#tdyMain [data-tdyoff="snooze"][data-id="lower"]');
  await sleep(300);
  ok('the window that asks until when, on a phone: all of it inside the screen, no word cut', !(await cut('#mkAsk :is(button, input)')).length && await ev(`(() => { const b = document.querySelector('#mkAsk .modalbox').getBoundingClientRect(), m = document.querySelector('#mkAsk .sta-mb'); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && m.scrollWidth <= m.clientWidth + 1; })()`), await cut('#mkAsk :is(button, input)'));
  await shot('today-postpone-390');
  await key('Escape');
  await go('st');
  await until(`[...document.querySelectorAll('#paneSt .sta-cb[data-sel]')].some(x => x.getClientRects().length > 0)`, 15000, 'its rows on a phone');
  await Hm('ST_SEL.set(ST_LAST[0].key, ST_LAST[0]); renderSt()');
  await sleep(500);
  ok('…Search Term Analysis: the bar of the ticked rows inside the screen, no words cut', await ev(`document.getElementById('stSelBar').getClientRects().length > 0`) && !(await cut('#stSelBar button')).length, await cut('#stSelBar button'));
  await shot('today-st-390');
  await Hm('ST_SEL.clear(); renderSt()');
  await size(1440, 900);

  ok('the backend was only read: nothing sent to Amazon', LOG.every(l => l.method === 'GET' && !/apply|upload|send/i.test(J(l.q))), LOG.filter(l => l.method !== 'GET').slice(0, 3));
  ok('no error on any page', !errs.length, errs.slice(0, 4).join(' | '));
  console.log('  (pictures in ' + H.OUT + ')');
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); }).finally(() => {
  if (H) H.stop();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
