/* OUR OWN TEST (never touched by the sync): ONE ACoS STANDARD (23 Dec 2026, step 12 of the Advertising plan) in a real browser (headless
 * Chrome), over the made-up figures of sellora-ads-harness.js and two made-up targets, 18% and 14%. What it checks:
 *   1. every Advertising page that judges an ACoS says which target it went by, with Change beside it: readable in light and dark, whole on
 *      a phone, with room for a finger
 *   2. with both brands on screen each campaign is judged by its own brand's target; nothing is told to rise above it
 *   3. Change opens the Targets box on the target; the pick is saved, and the Overview follows without a reload
 *   4. no target saved: 25 to 35%, and each page says so
 * The rule itself, on every figure: ads-target-acos-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-target-chrome-test.js */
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

const TGT = { SP: 18, CPC: 14 };
// two campaigns more for each brand: one at 16% (good at a target of 18, too high at 14) and one at 5% with stock in hand
for (const [b, sku, asin] of [['SP', 'RUN-01', 'B0RUNNER01'], ['CPC', 'CPC-NAVY-18', 'B0CPCNAVY1']]) {
  const G = CACHE.adGroup.d[b], E = CACHE.adEntities.d[b], S = CACHE.stSettled.d[b];
  [['x1', 'Middle', 640, 4000], ['x2', 'Low', 200, 4000]].forEach(([k, n, sp, s]) => {
    const cid = 'c' + b + k, ag = 'a' + b + k, name = `${b} - ${n}`;
    G.rows.push({ ag, cid, a: asin, sku, s, sp, c: 700, o: 90, i: 14000, st: 'E' });
    G.groups[ag] = { a: [asin] };
    [G.names, S.names, CACHE.targeting.d[b].names, CACHE.tgtSettled.d[b].names].forEach(m => { m[cid] = name; m[ag] = name; });
    E.cp[cid] = [name, 'ENABLED', 30, 'LEGACY_FOR_SALES', 0, 0, 0, 'MANUAL', '20260101'];
    E.ag[ag] = [cid, name, 0.75, 'ENABLED'];
    // its one keyword (Campaigns adds up the keywords and targets)
    const kw = { t: n.toLowerCase() + ' word', mt: 'EXACT', ag, cid, c: 700, sp, o: 90, s };
    [...new Set([CACHE.targeting.d[b].rows, CACHE.tgtSettled.d[b].rows])].forEach(l => l.push(kw));
    E.kw.push(['k' + b + k, ag, cid, kw.t, 'EXACT', 0.9, 'ENABLED', 0]);
  });
}
// [tab, title, the line]
const PAGES = [['trends', 'Overview', '#tTgt'], ['today', 'Today', '#tdyMain .atg-line'], ['camp', 'Campaigns', '#campsTgt'], ['ppcn', 'Product Performance', '#panePpcn .px-boxes .atg-line'],
  ['st', 'Search Term Analysis', '#stTgt'], ['ngram', 'N-Gram Analysis', '#ngTgt'], ['plc', 'Placement', '#plcTgt'], ['invguard', 'Inventory Guard', '#igTgt']];

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, click, size, theme, open, send, MODE, errs } = H;
  const J = async code => JSON.parse(await Hm(`JSON.stringify(${code})`)), at = new Date().toISOString();
  const STOCK = { 'stock/SP': { m: { 'RUN-01': 90000, 'NAP-01': 0, 'MAT-01': 4000 }, rsv: { 'NAP-01': [60, 0] }, at }, 'stock/CPC': { m: { 'CPC-NAVY-18': 50000, 'CPC-OLIVE-18': 6000 }, rsv: {}, at } };
  const go = async store => { MODE.store = store; await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#trends' }); await H.signedIn(); };
  const lineOf = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e && e.getClientRects().length ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`);
  const said = async sel => { await until(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && e.getClientRects().length > 0 && /ACoS/.test(e.innerText); })()`, 25000, sel).catch(() => {}); return lineOf(sel); };
  const pale = async sel => (await H.measure(sel)).filter(x => x.size < 12 || (x.ratio != null && x.ratio < x.need)).map(x => [x.text, x.sel, x.size, x.ratio, x.color, x.bg]).slice(0, 5);
  const part = async (name, fn) => { console.log(`== ${name} ==`); try { await fn(); } catch (e) { fail++; console.log(`  FAIL ${name}: stopped — ` + String((e && e.stack) || e).slice(0, 500)); } };

  await part('every page says its target', async () => {
    await go(Object.assign({ 'adsSettings/SP': { fallbackTgt: TGT.SP, fallbackBe: 40 }, 'adsSettings/CPC': { fallbackTgt: TGT.CPC, fallbackBe: 36 } }, STOCK));
    for (const [tab, title, sel] of PAGES) {
      await open(tab, 9000);
      const t = await said(sel);
      ok(`${title}: "Target ACoS: Ridhi 18%, Cotton Print Club 14%" and Change`, /^Target ACoS: Ridhi 18%, Cotton Print Club 14%.* Change$/.test(t), t);
      await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' })`);
      const light = await pale(sel);
      await theme('dark');
      const dark = await pale(sel);
      await theme('light');
      ok(`${title}: the line can be read, light and dark`, !light.length && !dark.length, { light, dark });
      await size(390, 844, true);
      await sleep(700);
      const ph = await ev(`(() => { const W = document.documentElement, e = document.querySelector(${JSON.stringify(sel)}), b = e.querySelector('button'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(), l = e.getBoundingClientRect(), hit = dy => document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2 + dy) === b;
        return { wide: W.scrollWidth - W.clientWidth, in: l.left >= 0 && l.right <= W.clientWidth + 1 && r.right <= W.clientWidth + 1, cut: e.scrollWidth > e.clientWidth + 1, tap: hit(0) && hit(18) && hit(-18) }; })()`);
      ok(`${title} at 390 px: whole, nothing wider than the phone, and 40 px high for a finger`, ph.wide <= 1 && ph.in && !ph.cut && ph.tap, ph);
      await size(1440, 900);
      await sleep(300);
    }
  });

  await part('a break-even nobody typed in', async () => {
    const kept = MODE.store, NOT = /^Target ACoS: Ridhi 18%, Cotton Print Club 14%\. Break-even not set for Ridhi: target \+ 20 points \(38%\) is used until it is typed in Change$/;
    await go(Object.assign({ 'adsSettings/SP': { fallbackTgt: TGT.SP, fallbackBe: null }, 'adsSettings/CPC': { fallbackTgt: TGT.CPC, fallbackBe: 36 } }, STOCK));
    const tint = sel => ev(`(() => { const p = document.createElement('p'), e = document.querySelector(${JSON.stringify(sel + ' .atg-nobe')}); if (!e) return false; e.after(p); p.style.color = 'var(--warn-ink)'; const c = getComputedStyle(p).color; p.remove(); return getComputedStyle(e).color === c; })()`);
    for (const [tab, title, sel] of PAGES) {
      await open(tab, 9000);
      const t = await said(sel), says = !['ppcn', 'invguard'].includes(tab);
      ok(`${title}: ${says ? 'says it, in orange, and what is used' : 'goes by the target alone, so it does not say it'}`, says ? NOT.test(t) && await tint(sel) : /^Target ACoS: Ridhi 18%, Cotton Print Club 14%.* Change$/.test(t) && !/reak-even/.test(t), t);
      if (!['trends', 'st'].includes(tab)) continue;
      await size(390, 844, true);
      await sleep(600);
      const ph = await ev(`(() => { const W = document.documentElement, e = document.querySelector(${JSON.stringify(sel)}), l = e.getBoundingClientRect(); e.scrollIntoView({ block: 'center' }); return { wide: W.scrollWidth - W.clientWidth, in: l.left >= 0 && l.right <= W.clientWidth + 1, cut: e.scrollWidth > e.clientWidth + 1 }; })()`), light = await pale(sel);
      await theme('dark');
      const dark = await pale(sel);
      await theme('light');
      ok(`${title} at 390 px: whole, and it can be read, light and dark`, ph.wide <= 1 && ph.in && !ph.cut && !light.length && !dark.length, { ph, light, dark });
      await size(1440, 900);
      await sleep(300);
    }
    await open('trends', 9000);
    await said('#tTgt');
    await click('#tTgt .atg-set');
    await until(`!!document.getElementById('tgBox') && !document.getElementById('tgBox').classList.contains('hide')`, 8000, 'the Targets box open');
    const under = () => lineOf('#tgbBeSPN');
    ok('the Targets box says it under the empty box, in orange', await under() === 'Not set. 38% used: target + 20' && await tint('#tgbBeSPN'), await under());
    await ev(`(() => { const f = document.getElementById('tgbBeSP'); f.value = '33'; f.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    ok('…and no longer once a number is typed', await under() === '', await under());
    await click('#tgbOk');
    await until(`document.getElementById('tgBox').classList.contains('hide')`, 8000, 'closed after Save');
    await until(`!/reak-even/.test(document.getElementById('tTgt').innerText)`, 8000, 'the Overview without the note').catch(() => {});
    ok('33% saved: the note is gone from the Overview at once', /^Target ACoS: Ridhi 18%, Cotton Print Club 14% Change$/.test(await lineOf('#tTgt')) && await ev(`window.__FB.STORE.get('adsSettings/SP').fallbackBe`) === 33, await lineOf('#tTgt'));
    await go(kept);
  });

  await part('each brand by its own target', async () => {
    await open('camp', 9000);
    await until(`!!document.querySelector('#campsTable .ac-cell')`, 15000, 'the ACoS column');
    const camp = await ev(`(() => { const o = {}; document.querySelectorAll('#campsTable tbody tr').forEach(r => { const c = r.querySelector('.ac-cell'), m = /(SP|CPC) - (Middle|Low)/.exec(r.innerText); if (c && m) o[m[0]] = c.querySelector('b').textContent + ' ' + c.querySelector('.ac-w').textContent; }); return { o, head: (document.querySelector('#campsTable .camps-rng') || {}).textContent }; })()`);
    ok('Campaigns: 16% is in range at Ridhi\'s 18% and High at Cotton Print Club\'s 14%; 5% is Low for both; the heading says "up to its target"', /^16(\.0)?% In range$/.test(camp.o['SP - Middle']) && /^16(\.0)?% High$/.test(camp.o['CPC - Middle']) && /Low$/.test(camp.o['SP - Low']) && /Low$/.test(camp.o['CPC - Low'])
      && camp.head === 'good: up to its target', camp);
    await open('trends', 9000);
    await until(`!!document.querySelector('#tBoxes [data-k="acos"] .ac-r')`, 20000, 'the ACoS box');
    const box = await ev(`(() => { const x = [...document.querySelectorAll('#tBoxes [data-k="acos"] .ac-r small')].map(e => e.textContent).join(), m = /^([\\d.]+) to ([\\d.]+)%$/.exec(x); return m ? [Number(m[1]), Number(m[2])] : x; })()`);
    ok('the Overview\'s ACoS box, both brands: a range between the two targets', Array.isArray(box) && box[1] > TGT.CPC && box[1] < TGT.SP && Math.abs(box[0] - box[1] * 0.75) <= 0.1, box);
    await until(`(() => { try { return window.__H("ADSH.list().filter(f => ['lower', 'raise'].includes(f.id) && f.st === 'found').length") === 2; } catch (e) { return false; } })()`, 25000, 'the suggestions').catch(() => {});
    const F = await J(`Object.fromEntries(ADSH.read(['SP', 'CPC']).list.filter(f => f.st === 'found' && ['lower', 'raise'].includes(f.id)).map(f => [f.id, f.full.map(r => [r.brand, r.acos, r.name])]))`);
    ok('lower bids: only campaigns above their own brand\'s target, the 16% one of Cotton Print Club among them and Ridhi\'s not', (F.lower || []).length > 0 && F.lower.every(([b, a]) => a > TGT[b]) && F.lower.some(x => x[2] === 'CPC - Middle') && !F.lower.some(x => x[2] === 'SP - Middle'), F.lower);
    ok('room to grow: only campaigns under three quarters of their own brand\'s target', (F.raise || []).length > 0 && F.raise.every(([b, a]) => a < TGT[b] * 0.75), F.raise);
    for (const w of [390, 360]) {
      await size(w, 800, true);
      await sleep(500);
      const cut = await ev(`[...document.querySelectorAll('#tFirst .ovf-t small')].filter(e => e.getClientRects().length).map(e => [e.textContent, e.scrollWidth > e.clientWidth + 1])`);
      ok(`Actions at a Glance at ${w} px: what each action goes by is whole`, cut.length > 0 && cut.some(x => /ACoS/.test(x[0])) && cut.every(x => !x[1]), cut);
    }
    await size(1440, 900);
    await open('today', 9000);
    await said('#tdyMain .atg-line');
    const up = await J(`TDY.T.list.filter(a => ['raise', 'scale'].includes(a.id)).flatMap(a => a.rows.map(r => [r.b, r.d.sp / r.d.s * 100, r.n]))`);
    ok('Today says raise or scale for nothing above its brand\'s target', up.length > 0 && up.every(([b, a]) => a <= TGT[b]), up);
    ok('Today: napkins at 0 with 60 units in FC transfer are not counted as out of stock', !(await J(`TDY.T.list.some(a => a.id === 'oosSpend' && a.rows.some(r => r.n === 'NAP-01'))`)));
  });

  await part('Change', async () => {
    await open('trends', 9000);
    await said('#tTgt');
    await click('#tTgt .atg-set');
    await until(`!!document.getElementById('tgBox') && !document.getElementById('tgBox').classList.contains('hide')`, 8000, 'the Targets box open');
    ok('opens the Targets box on Ridhi\'s target, 18% picked', await ev(`document.activeElement === document.getElementById('tgbTgtSP') && document.getElementById('tgbTgtSP').value === '18'`));
    await ev(`(() => { const f = document.getElementById('tgbTgtSP'); f.value = '20'; f.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await click('#tgbOk');
    await until(`document.getElementById('tgBox').classList.contains('hide')`, 8000, 'closed after Save');
    await until(`/Ridhi 20%/.test(document.getElementById('tTgt').innerText)`, 8000, 'the Overview says 20%').catch(() => {});
    const t = await lineOf('#tTgt');
    ok('closed after Save: the keyboard is on Change again, not at the top of the page', await ev(`document.activeElement === document.querySelector('#tTgt .atg-set')`), await ev('document.activeElement.outerHTML.slice(0, 120)'));
    ok('20% saved: the Overview says so at once, and only Ridhi\'s changed', /^Target ACoS: Ridhi 20%, Cotton Print Club 14% Change$/.test(t) && await ev(`window.__FB.STORE.get('adsSettings/SP').fallbackTgt`) === 20, t);
    // a colleague saves two words and a limit while the window stands open here; then this person changes only the target
    for (const how of ['Escape', 'Cancel', 'Save']) {
      await click('#tTgt .atg-set');
      await until(`!!document.getElementById('tgBox') && !document.getElementById('tgBox').classList.contains('hide')`, 8000, 'open again');
      await sleep(300);
      if (how === 'Save') {
        await ev(`(() => { const S = window.__FB.STORE, d = Object.assign({}, S.get('adsSettings/SP')); d.blocked = (d.blocked || []).concat(['plastic', 'vinyl']); d.ig = Object.assign({}, d.ig, { low: 9 }); S.set('adsSettings/SP', d); })()`);
        await ev(`(() => { const f = document.getElementById('tgbTgtSP'); f.value = '18'; f.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await click('#tgbOk');
      } else if (how === 'Cancel') await click('#tgbNo');
      else await ev(`document.getElementById('tgbTgtSP').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await until(`document.getElementById('tgBox').classList.contains('hide')`, 8000, how);
      ok(`${how}: closed, and the keyboard is back on Change`, await ev(`document.activeElement === document.querySelector('#tTgt .atg-set')`), await ev('document.activeElement.outerHTML.slice(0, 120)'));
    }
    const d = await ev(`(() => { const d = window.__FB.STORE.get('adsSettings/SP'); return [d.fallbackTgt, d.blocked.includes('plastic') && d.blocked.includes('vinyl'), d.ig.low]; })()`);
    ok('…the target saved, and the words and the limit the colleague saved meanwhile are still there', JSON.stringify(d) === '[18,true,9]', d);
    await click('#tTgt .atg-set');
    await until(`!!document.getElementById('tgBox') && !document.getElementById('tgBox').classList.contains('hide')`, 8000, 'open once more');
    await ev(`(() => { const f = document.getElementById('tgbTgtSP'); f.value = '20'; f.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await click('#tgbOk');
    await until(`/Ridhi 20%/.test(document.getElementById('tTgt').innerText)`, 8000, '20% again').catch(() => {});
    await open('camp', 9000);
    ok('…and Campaigns too', /Ridhi 20%/.test(await said('#campsTgt')));
    // saved in Settings (core/ads-targets.js adtSave), with Today already opened once this visit: its list and the Overview's are worked out again
    const said14 = await J(`TDY.T.list.filter(a => a.id === 'lower').flatMap(a => a.rows.map(r => r.n)).sort()`);
    await Hm(`adtSave('SP', 14, 40)`);
    await open('today', 9000);
    await until(`/Ridhi 14%/.test((document.querySelector('#tdyMain .atg-line') || {}).innerText || '')`, 8000, 'Today says 14%').catch(() => {});
    const now = await J(`TDY.T.list.filter(a => a.id === 'lower').flatMap(a => a.rows.map(r => [r.b, r.d.acos, r.n]))`), up = await J(`TDY.T.list.filter(a => ['raise', 'scale'].includes(a.id)).flatMap(a => a.rows.map(r => [r.b, r.d.sp / r.d.s * 100]))`);
    ok('14% saved in Settings: Today goes by it (the 16% campaign is now too high) and raises nothing above it', !said14.includes('SP - Middle') && now.some(x => x[2] === 'SP - Middle') && now.every(([, a]) => a > 14) && up.every(([, a]) => a <= 14), { said14, now, up });
    await open('trends', 9000);
    ok('…and the Overview too', /Ridhi 14%/.test(await said('#tTgt')));
  });

  await part('an account that may not open Search Term Analysis', async () => {
    await go(Object.assign({ 'perms/tester@example.com': { admin: false, tabs: ['trends', 'ppcn'] }, 'adsSettings/SP': { fallbackTgt: TGT.SP, fallbackBe: 40 }, 'adsSettings/CPC': { fallbackTgt: TGT.CPC, fallbackBe: 36 } }, STOCK));
    await open('trends', 9000);
    const t = await said('#tTgt');
    ok('the target is said, without a button that would not work', /^Target ACoS: Ridhi 18%, Cotton Print Club 14%$/.test(t) && !(await ev(`!!document.querySelector('#tTgt button')`)), t);
  });

  await part('no target saved', async () => {
    await go(STOCK);
    for (const [tab, title, sel] of PAGES.slice(0, 4)) {
      await open(tab, 9000);
      const t = await said(sel);
      ok(`${title}: "no target ACoS yet, so 25 to 35% counts as good" and Set it`, /^Ridhi and Cotton Print Club have no target ACoS yet, so 25 to 35% counts as good Set it$/.test(t), t);
    }
    await open('trends', 9000);
    await until(`!!document.querySelector('#tBoxes [data-k="acos"] .ac-r')`, 20000, 'the ACoS box');
    ok('the Overview\'s ACoS box: 25 to 35%', await ev(`[...document.querySelectorAll('#tBoxes [data-k="acos"] .ac-r small')].map(x => x.textContent).join() === '25 to 35%'`));
  });

  const bad = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e));
  ok('no error in the page', !bad.length, bad.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
