/* OUR OWN TEST (never touched by the sync): TODAY AND THE CAMPAIGN BUILDER ON THE NIGHT'S LISTS (24 Dec 2026, PR 13), in a real browser (headless Chrome), over
 * the made-up figures of sellora-ads-harness.js with a few campaigns and words more. The night's two caches are made here as the server makes them
 * (scripts/night-run.js), from the same figures the page then reads, and every report takes three seconds to come.
 *   OPEN     Today and the Campaign builder show the night's list while the reports are on their way, and say so; no button works yet; when the figures are
 *            in, the same lines stand there, on the same spot, with their buttons; one brand; the Overview's Actions at a Glance and the menu's count
 *   PEOPLE   what is snoozed in the day stays away after a reload; the night's caches are never written
 *   LOOK     light and dark (12 px, 4.5:1), a phone
 *   OFF      without the two caches (the switch is off), with old ones, for other targets, of another version: the loading screen, then the list, as before
 * The lists themselves, line by line, and everything that can be wrong with them: ads-night-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * ADS_SHOTS=<folder>: where its pictures go.   node tests/sellora-ads-night-chrome-test.js */
'use strict';
const path = require('path');
const { canRun, start, sleep, CACHE } = require('./sellora-ads-harness.js');
const { nightRun } = require('../scripts/night-run.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };
const J = JSON.stringify, clone = x => JSON.parse(J(x));

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

/* ---------------- the made-up account, with something for every kind of line and a page of ready words ---------------- */
for (const b of ['SP', 'CPC']) {
  const x = b === 'SP' ? '' : 'p', G = CACHE.adGroup.d[b], E = CACHE.adEntities.d[b], S = CACHE.stSettled.d[b], [sku, a] = b === 'SP' ? ['RUN-01', 'B0RUNNER01'] : ['CPC-NAVY-18', 'B0CPCNAVY1'], w = b === 'SP' ? 'runner' : 'pillow cover';
  const lists = [CACHE.targeting.d[b].rows, CACHE.tgtSettled.d[b].rows].filter((l, i, all) => all.indexOf(l) === i);
  [['c5', 'a5', 'Exact', 40, 900, 800, 700, 'long ' + w], ['c6', 'a6', 'Best sellers', 90, 4000, 240, 900, w + ' 72 inch'], ['c7', 'a7', 'Test', 0, 0, 130, 300, 'test ' + w]].forEach(([c, g, n, o, s, sp, cl, term]) => {
    const cid = c + x, ag = g + x, name = `${b} - Runner - ${n}`;
    G.rows.push({ ag, cid, a, sku, s, sp, c: cl, o, i: cl * 20, st: 'E' });
    G.groups[ag] = { a: [a] };
    [G.names, S.names, CACHE.targeting.d[b].names, CACHE.tgtSettled.d[b].names].forEach(m => { m[cid] = name; m[ag] = name; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
    E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
    E.kw.push(['k' + c + x, ag, cid, term, 'EXACT', 0.9, 'ENABLED', 0]);
    S.rows.push({ t: term, cid, ag, c: cl, sp, o, s, i: cl * 20, kw: term, mt: 'EXACT' });
    lists.forEach(l => l.push({ t: term, mt: 'EXACT', ag, cid, c: cl, sp, o, s }));
  });
  ['green', 'blue', 'long', 'cotton', 'woven', 'farmhouse', 'washable', 'kitchen', 'dining', 'outdoor'].forEach((k, i) => S.rows.push({ t: `${k} ${w} ${i % 2 ? 'set' : ''}`.trim(), cid: 'c2' + x, ag: 'a2' + x, c: 60 + 9 * i, sp: 20 + 3 * i, o: 4 + i, s: 110 + 25 * i, i: 1500, kw: 'close-match', mt: 'TARGETING_EXPRESSION_PREDEFINED' }));
}
CACHE.srchTerm = { at: CACHE.stSettled.at, d: clone(CACHE.stSettled.d) };
const at = new Date().toISOString();
const STORE = { 'stock/SP': { m: { 'RUN-01': 9000, 'NAP-01': 0, 'MAT-01': 400 }, rsv: { 'RUN-01': [0, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 50000, 'CPC-OLIVE-18': 600 }, rsv: {}, at },
  'adsSettings/SP': { fallbackTgt: 30, fallbackBe: 45 }, 'adsSettings/CPC': { fallbackTgt: 28, fallbackBe: 45 } };
// what the backend hands to the night's run: the same caches, stock and documents
const night = store => nightRun({ front: path.join(__dirname, '..'), now: () => Date.now(), ask: async (what, name) => {
  if (what === 'cache') return CACHE[name] ? J(CACHE[name]) : null;
  if (what === 'stock') return J(Object.assign({ ok: true, brand: name, n: 3 }, store['stock/' + name]));
  if (what === 'doc') return store[name] ? J(store[name]) : null;
  return J(Object.entries(store).filter(([p]) => p.startsWith(name + '/')).map(([p, data]) => ({ id: p.split('/')[1], data })));
} });

let H = null;
(async () => {
  const N = await night(STORE);
  H = await start();
  const { ev, Hm, until, click, shot, size, theme, measure, errs, send, MODE, BASE } = H, SLOW = 3000;
  let given = { adTodayList: N.today, adReadyWords: N.words }, asked = [];
  MODE.lists = true;
  MODE.answer = q => { if (/^ad(TodayList|ReadyWords)$/.test(q.cache || '')) { asked.push(q.cache); return given[q.cache] ? { ok: true, name: q.cache, data: given[q.cache] } : { ok: false, error: `nothing cached for "${q.cache}" yet` }; } return undefined; };
  MODE.wait = q => (q.cache && !/^ad(TodayList|ReadyWords)$/.test(q.cache) ? SLOW : 0);
  // the page as its own build has it: these two caches come from the new backend (this test's own server), and it knows its version
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.SELLORA_BACKEND = { newBackendUrl: location.origin + '/exec', default: 'old', routes: { 'cache=adTodayList': 'new', 'cache=adReadyWords': 'new' } }; window.SELLORA_NIGHT_V = ${J(N.v)}; window.__STOCK_TIME = true;` });
  const go = async (hash, store, more) => { MODE.store = Object.assign(clone(STORE), store || {}); given = more || { adTodayList: N.today, adReadyWords: N.words }; asked = []; await H.fresh(); await send('Page.navigate', { url: `${BASE}/#${hash}` }); await H.signedIn(); };
  const still = async () => { for (let i = 0; i < 25 && await ev(`document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)`); i++) await sleep(120); };
  const see = () => ev(`(() => { const m = document.getElementById('tdyMain'), n = m.querySelector('[data-tdyn]'), l = [...m.querySelectorAll('.tdy-card, .tdy-row')]; return { n: n ? Number(n.dataset.tdyn) : 0, head: (m.querySelector('.tdy-big') || {}).textContent || '', menu: document.getElementById('tabToday').dataset.n || '', msg: (m.querySelector('.tdy-wait') || {}).textContent || '',
    top: l[0] ? Math.round(l[0].getBoundingClientRect().top + window.scrollY) : 0, lines: l.map(e => e.innerText.replace(/, FC transfer not known/, '').replace(/\\s+/g, ' ').trim()), ids: l.map(e => e.dataset.tdy), off: m.querySelectorAll('button[data-tdyadd]:not([disabled]), button[data-tdyoff]:not([disabled])').length }; })()`);
  const words = () => ev(`(() => { const t = s => (document.querySelector(s) || { innerText: '' }).innerText.replace(/\\s+/g, ' ').trim(); return { boxes: t('#cbBoxes'), msg: t('#cbMsg'), rows: [...document.querySelectorAll('#cbBody tr.cb-row')].map(r => r.innerText.replace(/\\s+/g, ' ').trim()), off: document.querySelectorAll('#cbBody :is([data-cbgo],[data-cbtick],[data-cball]):not([disabled])').length,
    top: Math.round((document.querySelector('#cbBody tr.cb-row') || document.body).getBoundingClientRect().top + window.scrollY) }; })()`);
  const st = () => Hm('TDY.st'), live = () => until(`window.__H("TDY.st") === 'ready' && !!document.querySelector('#tdyMain [data-tdyn]') && !document.querySelector('#tdyMain [data-tdyoff][disabled]') && window.__H("tdyCounted(TDY.T)")`, 40000, 'Today with its figures');
  const wlive = () => until(`window.__H("staHave()") && !document.getElementById('cbMsg').textContent && !document.querySelector('#cbBody [data-cbgo][disabled]') && !!document.querySelector('#cbBody tr.cb-row')`, 40000, 'the builder with its figures');
  const pale = async sel => (await measure(sel)).filter(x => x.size < 12 || (x.ratio != null && x.ratio < x.need)).map(x => [x.text, x.sel, x.size, x.ratio, x.color, x.bg]).slice(0, 5);
  const wide = () => ev('document.documentElement.scrollWidth - document.documentElement.clientWidth');
  const part = async (name, fn) => { console.log(`== ${name} ==`); try { await fn(); } catch (e) { fail++; console.log(`  FAIL ${name}: stopped — ` + String((e && e.stack) || e).slice(0, 500)); } };
  const LIST = N.today.b.ALL.list, SAYS = /^Reading last night's figures… This is the list of \d+ \w+, \d\d:\d\d\.$/;

  await part('OPEN: Today', async () => {
    await go('today');
    const t0 = Date.now();
    await until(`!!document.querySelector('#tdyMain [data-tdyn]')`, 15000, 'the night\'s list');
    const ms = Date.now() - t0;
    await still();
    const a = await see(), s = await st();
    await shot('today-night-1440-light');
    ok(`the list stands there while the reports are on their way (${ms} ms after the sign-in)`, s === 'loading' && a.n === LIST.length && a.n >= 8 && ms < SLOW, [s, a.n, LIST.length, ms]);
    ok('it says that the figures are being read, and of when the list is', SAYS.test(a.msg), a.msg);
    ok('its buttons wait for the figures', a.off === 0, a.off);
    ok('the menu counts the same', a.menu === String(a.n), a.menu);
    const readable = await pale('#paneToday');
    ok('every word can be read, light', !readable.length, readable);
    await live();
    await still();
    const b = await see();
    ok('the figures are in: the very same lines, in the same order, with the same money', J(a.lines) === J(b.lines) && a.head === b.head, a.lines.map((x, i) => (x === b.lines[i] ? '' : [x, b.lines[i]])).filter(Boolean));
    ok('…with their buttons, and without the note', b.off >= 6 && !b.msg, [b.off, b.msg]);
    ok('…and no line moved by more than a few pixels: the target stands where the note was', Math.abs(b.top - a.top) <= 6, [a.top, b.top]);
    ok('the night\'s list was asked for once, and only there', asked.filter(x => x === 'adTodayList').length === 1 && !asked.includes('adReadyWords'), asked);
    // (the listing sync's turn and the tasks' names are not this page's: every sign-in saves them, sooner or later)
    ok('nothing was saved but the day\'s own list', (await ev('window.__FB.writes.filter(x => !/^history\\/(adstoday|lsync_state|tasknames)$/.test(x)).join()')) === '', await ev('window.__FB.writes.join()'));
  });

  await part('OPEN: one brand, and the Overview', async () => {
    await go('today?brand=CPC');
    await until(`!!document.querySelector('#tdyMain [data-tdyn]')`, 15000, 'the night\'s list of one brand');
    const a = await see();
    ok('Cotton Print Club picked: its own list, at once', await st() === 'loading' && a.n === N.today.b.CPC.list.length && J(a.ids) === J(N.today.b.CPC.list.slice(0, a.ids.length).map(x => x.i)), [a.ids, N.today.b.CPC.list.map(x => x.i)]);
    await go('trends');
    await until(`document.querySelectorAll('#tFirst a.ovf-a').length === 4 && /^Today's list/.test((document.querySelector('#tFirst .adt-sk-see') || {}).title || '')`, 40000, 'Actions at a Glance by the night\'s list');
    const f = await ev(`(() => { const e = document.getElementById('tFirst'); return { n: /4 of (\\d+)/.exec(e.innerText), when: (e.querySelector('.adt-sk-see') || {}).title, menu: document.getElementById('tabToday').dataset.n }; })()`);
    ok('the Overview\'s Actions at a Glance goes by the same list', f.n && Number(f.n[1]) === LIST.length && /^Today's list, made /.test(f.when), f);
    await until(`document.getElementById('tabToday').dataset.n === '${LIST.length}'`, 15000, 'the menu\'s count').catch(() => {});
    ok('…and so does the count in the menu, without Today opened', await ev(`document.getElementById('tabToday').dataset.n`) === String(LIST.length));
  });

  await part('OPEN: the Campaign builder', async () => {
    await go('cbuild');
    const t0 = Date.now();
    await until(`!!document.querySelector('#cbBody tr.cb-row')`, 15000, 'the night\'s words');
    const ms = Date.now() - t0;
    await still();
    const a = await words(), n = N.words.b.SP.words.length + N.words.b.CPC.words.length;
    await shot('builder-night-1440-light');
    ok(`the five boxes and the ready words stand there while the reports are on their way (${ms} ms after the sign-in)`, !(await Hm('staHave()')) && a.rows.length === Math.min(25, n) && n >= 15 && ms < SLOW, [a.rows.length, n, ms]);
    ok('it says so, and of when they are', /^Reading last night's figures… These are the words of \d+ \w+, \d\d:\d\d\.$/.test(a.msg), a.msg);
    ok('no word can be ticked or launched yet', a.off === 0, a.off);
    const readable = await pale('#paneCbuild');
    ok('every word can be read, light', !readable.length, readable);
    await wlive();
    await still();
    const b = await words();
    ok('the figures are in: the same boxes and the same words, in the same order', a.boxes === b.boxes && J(a.rows) === J(b.rows), [a.boxes, b.boxes, a.rows.find((x, i) => x !== b.rows[i]), b.rows.find((x, i) => x !== a.rows[i])]);
    ok('…and they can be launched', b.off >= n, b.off);
    ok('…and no word moved: the note\'s place is kept when it goes', Math.abs(b.top - a.top) <= 2, [a.top, b.top]);
    // the keyboard stays at the button it is on when the figures come in
    for (const [hash, row, sel, done] of [['cbuild', '#cbBody tr.cb-row', '[data-cbbox="ready"]', wlive], ['cbuild', '#cbBody tr.cb-row', '#cbBody [data-cbsort="s"]', wlive], ['today', '#tdyMain [data-tdyn]', '#tdyMain [data-tdyall]', live], ['today', '#tdyMain [data-tdyn]', '#tdyMain [data-tdychip="down"]', live]]) {
      await go(hash);
      await until(`!!document.querySelector('${row}')`, 15000, 'the night\'s list');
      await ev(`document.querySelector('${sel}').focus({ preventScroll: true })`);
      const was = await ev(`document.activeElement.matches('${sel}')`) && !(await Hm(hash === 'today' ? 'TDY.st === "ready"' : 'CB.ready'));
      await done();
      await sleep(300);
      ok(`the keyboard at ${sel}: still there once the figures are in`, was && await ev(`document.activeElement.matches('${sel}')`), [was, await ev('document.activeElement.outerHTML.slice(0, 120)')]);
    }
    // a product picked in the address that has no ready word: it stays picked, with no other product's words
    await go('cbuild?p=' + encodeURIComponent('SP|B0NOSUCH00'));
    await until(`/No word matches/.test(document.getElementById('cbBody').textContent)`, 15000, 'no word of that product');
    ok('a product without a ready word picked in the address: none stands there, and it stays picked', !(await Hm('CB.ready')) && await ev(`document.getElementById('cbPf').value`) === 'SP|B0NOSUCH00' && !(await words()).rows.length);
    // an address that goes straight to building is not touched by it
    await go('cbuild?tab=build');
    await sleep(1200);
    ok('an address of the Build tab shows no words of the night', !(await ev(`!!document.querySelector('#cbBody tr.cb-row')`)));
  });

  await part('PEOPLE: a snooze stays', async () => {
    await go('today');
    await live();
    const id = LIST[0].i;
    await click(`#tdyMain [data-tdyoff="snooze"][data-id="${id}"]`);
    await until(`!!document.querySelector('#mkAsk:not(.hide) [data-mkok]')`, 8000, 'the window that asks until when');
    await click('#mkAsk [data-mkok]');
    await until(`!document.querySelector('#tdyMain [data-tdy="${id}"]')`, 8000, 'the line gone');
    await sleep(400);
    const marks = await ev(`JSON.stringify(window.__FB.STORE.get('history/adsmarks'))`).then(JSON.parse), w = await ev('[...new Set(window.__FB.writes)].join()');
    ok('snoozed on the page: written to the list of snoozes, never to the night\'s', !!marks && Object.keys(marks.marks || marks).length > 0 && !/adTodayList|adReadyWords/.test(w), w);
    await go('today', { 'history/adsmarks': marks });
    await until(`!!document.querySelector('#tdyMain [data-tdyn]')`, 15000, 'the night\'s list again');
    const a = await see();
    ok('the page opened again on the night\'s list: the snoozed line is not on it', await st() === 'loading' && a.n === LIST.length - 1 && !a.ids.includes(id), [a.n, a.ids]);
    ok('…nor in the count', a.menu === String(LIST.length - 1), a.menu);
  });

  await part('LOOK: dark, and a phone', async () => {
    for (const [hash, name, row] of [['today', 'today', '#tdyMain [data-tdyn]'], ['cbuild', 'builder', '#cbBody tr.cb-row']]) {
      await go(hash);
      await theme('dark');
      await until(`!!document.querySelector('${row}')`, 15000, 'the night\'s list');
      await still();
      const p = await pale('#' + (name === 'today' ? 'paneToday' : 'paneCbuild'));
      ok(`${name}: every word can be read, dark`, !p.length, p);
      await shot(name + '-night-1440-dark');
      for (const th of ['light', 'dark']) {
        await size(390, 844, true);
        await go(hash);
        if (th === 'dark') await theme('dark');
        await until(`!!document.querySelector('${row}')`, 15000, 'the night\'s list on a phone');
        await still();
        const say = await ev(`(() => { const e = document.querySelector('${name === 'today' ? '#tdyMain .tdy-wait' : '#cbMsg'}'), r = e.getBoundingClientRect(); return { t: e.textContent, in: r.left >= 0 && r.right <= document.documentElement.clientWidth + 1 && e.scrollWidth <= e.clientWidth + 1 }; })()`);
        const q = await pale('#' + (name === 'today' ? 'paneToday' : 'paneCbuild'));
        ok(`${name} at 390 px, ${th}: nothing wider than the phone, the note whole, every word readable`, await wide() <= 1 && say.in && /^Reading last night/.test(say.t) && !q.length, [await wide(), say, q]);
        await shot(`${name}-night-390-${th}`, true);
        if (name === 'today' && th === 'light') {
          const a = await see();
          await live();
          await still();
          const b = await see();
          ok('today at 390 px: no line moves by more than one line of text when the figures come in', a.lines.length > 0 && Math.abs(b.top - a.top) <= 22, [a.top, b.top]);
        }
        if (name === 'builder' && th === 'light') {
          // on a phone the note takes three lines: when it went, every word jumped up by them (57 px), under a finger about to tap Build
          const a = await words();
          await wlive();
          await still();
          const b = await words();
          ok('the builder at 390 px: no word moves when the figures come in', a.rows.length > 0 && Math.abs(b.top - a.top) <= 2, [a.top, b.top]);
          await ev(`document.querySelector('[data-cbbox="find"]').click()`);
          await sleep(300);
          ok('…and the note\'s place is given back with the next box pressed', (await ev(`document.getElementById('cbMsg').style.minHeight`)) === '', await ev(`document.getElementById('cbMsg').style.minHeight`));
        }
        await size(1440, 900);
      }
    }
  });

  // 24 Dec 2026, the night check's P: something that adds to the money at stake was put away since the night. The night's headline then has no
  // money (it is not known until the figures are in), and on a phone the money came on a second line and pushed every row down by 33 px.
  await part('PHONE: the money at stake comes with the figures, and no row moves', async () => {
    await go('today');
    await live();
    const id = await Hm(`(TDY.T.list.find(a => a.K.stake && a.brands.length === 2) || TDY.T.list.find(a => a.K.stake) || {}).id || ''`);
    await click(`#tdyMain [data-tdyoff="snooze"][data-id="${id}"]`);
    await until(`!!document.querySelector('#mkAsk:not(.hide) [data-mkok]')`, 8000, 'the window that asks until when');
    await click('#mkAsk [data-mkok]');
    await until(`!document.querySelector('#tdyMain [data-tdy="${id}"]')`, 8000, 'the line gone');
    await sleep(400);
    const marks = await ev(`JSON.stringify(window.__FB.STORE.get('history/adsmarks'))`).then(JSON.parse);
    for (const [w, th] of [[390, 'light'], [360, 'light'], [390, 'dark'], [1440, 'light']]) {
      await size(w, w > 500 ? 900 : 844, w <= 500);
      await go('today', { 'history/adsmarks': marks });
      if (th === 'dark') await theme('dark');
      await until(`!!document.querySelector('#tdyMain [data-tdyn]')`, 15000, 'the night\'s list');
      await still();
      const a = await see(), s = await st(), q = await pale('#tdyMain .tdy-head');
      if (w === 390) await shot(`today-night-put-away-390-${th}`, true);
      await live();
      await still();
      const b = await see();
      if (w === 390) await shot(`today-night-put-away-390-${th}-after`, true);
      ok(`${w} px, ${th}: the night's headline keeps the money's place ("… at stake") and can be read`, s === 'loading' && !!id && /to do\s*·\s*… at stake$/.test(a.head.trim()) && !q.length && await wide() <= 1, [s, id, a.head, q]);
      ok(`${w} px, ${th}: the money comes with the figures and no row moves`, /\$[\d,]+ at stake$/.test(b.head.trim()) && a.lines.length > 0 && Math.abs(b.top - a.top) <= 4, [a.head, b.head, a.top, b.top]);
    }
    await size(1440, 900);
  });

  await part('OFF: as before', async () => {
    const odd = f => { const g = clone({ adTodayList: N.today, adReadyWords: N.words }); f(g.adTodayList); f(g.adReadyWords); return g; };
    for (const [name, g] of [['nothing saved (the switch is off)', {}], ['two days old', odd(x => { x.when -= 48 * 3600e3; })], ['made for other targets', odd(x => { x.tg = '1|10-12|10-12'; })], ['made by another version of the page', odd(x => { x.v = '0'; })]]) {
      await go('today', {}, g);
      await until(`!!document.querySelector('#paneToday .adl')`, 8000, 'the loading screen');
      await sleep(900);
      const a = await ev(`({ load: !!document.querySelector('#paneToday .adl'), list: !!document.querySelector('#tdyMain [data-tdyn]') })`);
      ok(`${name}: Today shows its loading screen, no list`, a.load && !a.list, a);
      if (name.startsWith('nothing')) {
        await live();
        const b = await see();
        ok('…then the list, with its buttons', b.n === LIST.length && b.off >= 6, [b.n, b.off]);
      }
      await go('cbuild', {}, g);
      await sleep(1200);
      const c = await words();
      ok(`${name}: the Campaign builder shows its loading screen, no words`, !c.rows.length && await ev(`!!document.querySelector('#paneCbuild .adl')`), c);
    }
  });

  const bad = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e));
  ok('no error in the page', !bad.length, bad.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
