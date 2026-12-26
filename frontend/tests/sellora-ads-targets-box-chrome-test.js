/* OUR OWN TEST (never touched by the sync): THE TARGETS BOX AND A TARGET TACoS FOR EACH BRAND (26 Dec 2026, step 1 of the final Advertising plan) in a real
 * browser (headless Chrome), over the made-up figures of sellora-ads-harness.js and made-up targets. What it checks:
 *   1. no target TACoS typed in: the Overview still says 20%, and "Change" opens one small window with both brands side by side
 *   2. the window can be read in light and dark, fits a phone (390 and 360 px) with room for a finger, and nothing on it is cut off
 *   3. the keyboard: it starts on the target, Tab stays inside, Enter saves, Escape shuts it and goes back to Change
 *   4. typed with real keys and saved: the Overview and Product Performance go by it at once; the lists of the brand are untouched
 *   5. a figure that cannot be saved is said under its box; Lists & settings opens from it; an account of one brand sees the other as view only
 * The rule itself, on every figure: ads-target-tacos-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-targets-box-chrome-test.js */
'use strict';
const { canRun, start, sleep } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 900) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const LISTS = { 'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40, brandTerms: ['ridhi'], blocked: ['cheap', 'free'], competitors: [] }, 'adsSettings/CPC': { fallbackTgt: 14, fallbackBe: null, brandTerms: ['cotton print club'], blocked: ['cheap'], competitors: [] } };
const IDS = ['tgbTgtSP', 'tgbTgtCPC', 'tgbBeSP', 'tgbBeCPC', 'tgbTacSP', 'tgbTacCPC'];

let H = null;
(async () => {
  H = await start();
  const { ev, until, click, key, size, theme, open, send, shot, MODE, errs } = H;
  const go = async store => { MODE.store = Object.assign({}, LISTS, store || {}); await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#trends' }); await H.signedIn(); };
  const line = sel => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e && e.getClientRects().length ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; })()`);
  const says = (sel, re, ms) => until(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && e.getClientRects().length > 0 && ${re}.test(e.innerText.replace(/\\s+/g, ' ')); })()`, ms || 25000, `${sel} to say ${re}`).then(() => true, () => false);
  const isOpen = `(() => { const e = document.getElementById('tgBox'); return !!e && !e.classList.contains('hide'); })()`, isShut = `document.getElementById('tgBox').classList.contains('hide')`;
  const box = async sel => { await click(sel); await until(isOpen, 8000, 'the Targets box open'); await sleep(700); };
  const kept = p => ev(`JSON.stringify(window.__FB.STORE.get(${JSON.stringify(p)}))`).then(JSON.parse);
  const at = () => ev(`(document.activeElement || {}).id || (document.activeElement || {}).className || ''`);
  const press = async (k, code, mods) => { const d = { key: k, code: k, windowsVirtualKeyCode: code, modifiers: mods || 0 }; await send('Input.dispatchKeyEvent', Object.assign({ type: 'rawKeyDown' }, d, k === 'Enter' ? { type: 'keyDown', text: '\r' } : {})); await send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, d)); await sleep(150); };
  // typed as a person does: into the box, over what stands in it
  const type = async (id, text) => { await ev(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.focus(); e.select(); })()`); if (text === '') await press('Delete', 46); else await send('Input.insertText', { text }); await sleep(200); };
  const pale = async () => (await H.measure('#tgBox')).filter(x => !/^(option|select)/.test(x.sel) && (x.size < 12 || (x.ratio != null && x.ratio < x.need))).map(x => [x.text, x.sel, x.size, x.ratio, x.color, x.bg]).slice(0, 6);
  const tacBox = () => ev(`(() => { const b = document.querySelector('#tBoxes [data-k="tacos"]'), v = b && b.querySelector('.adx-v>b'); return b ? { tip: b.querySelector('.adx-i').title, v: Number(v.dataset.v), red: v.classList.contains('ui-neg') } : null; })()`);
  const part = async (name, fn) => { console.log(`== ${name} ==`); try { await fn(); } catch (e) { fail++; console.log(`  FAIL ${name}: stopped — ` + String((e && e.stack) || e).slice(0, 500)); } };

  await part('nothing typed in, and the window', async () => {
    await go();
    await open('trends', 12000);
    ok('the Overview says the target ACoS of both, and not a word about a target TACoS', await says('#tTgt', /^Target ACoS: Ridhi 18%, Cotton Print Club 14%\./) && !/TACoS/.test(await line('#tTgt')), await line('#tTgt'));
    await until(`!!document.querySelector('#tBoxes [data-k="tacos"] .adx-v>b[data-v]')`, 25000, 'the TACoS box');
    const t = await tacBox();
    ok('…its TACoS box goes by 20%, as before', t.tip === 'Ad spend ÷ ALL the sales of the same days. 20% or under is the goal.' && t.red === (t.v > 20), t);
    await box('#tTgt .atg-set');
    const L = await ev(`(() => { const r = id => { const b = document.getElementById(id).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }; return Object.fromEntries(${JSON.stringify(IDS)}.map(id => [id, r(id)])); })()`);
    ok('one window, both brands side by side: the same line for the same figure, one column for each brand', ['Tgt', 'Be', 'Tac'].every(k => L[`tgb${k}SP`][1] === L[`tgb${k}CPC`][1] && L[`tgb${k}SP`][0] < L[`tgb${k}CPC`][0] && L[`tgb${k}SP`][2] === L[`tgb${k}CPC`][2])
      && new Set(['Tgt', 'Be', 'Tac'].map(k => L[`tgb${k}SP`][0])).size === 1, L);
    ok('an empty box says "Not set" and what is used', await line('#tgbBeCPCN') === 'Not set. 34% used: target + 20' && await line('#tgbTacSPN') === 'Not set. 20% used' && await line('#tgbBeSPN') === '', [await line('#tgbBeCPCN'), await line('#tgbTacSPN')]);
    const light = await pale();
    await shot('targets-box-light');
    await theme('dark');
    const dark = await pale();
    await shot('targets-box-dark');
    await theme('light');
    ok('every word can be read, light and dark', !light.length && !dark.length, { light, dark });
    await ev(`document.querySelector('#tgBox details').open = true`);
    await sleep(200);
    ok('"ACoS and TACoS read together" opens to four lines', await ev(`document.querySelectorAll('#tgBox details tbody tr').length`) === 4 && /High High Reduce/.test((await line('#tgBox details table'))), await line('#tgBox details table'));
    for (const w of [390, 360]) {
      await size(w, 780, true);
      await sleep(600);
      const ph = await ev(`(() => { const W = document.documentElement, m = document.querySelector('#tgBox .sta-mb'), s = document.getElementById('tgbOk').getBoundingClientRect(), f = ${JSON.stringify(IDS)}.map(id => document.getElementById(id));
        return { page: W.scrollWidth - W.clientWidth, box: m.scrollWidth - m.clientWidth, save: s.left >= 0 && s.right <= W.clientWidth && s.bottom <= window.innerHeight + 1 && s.height >= 44, low: f.filter(e => e.getBoundingClientRect().height < 44).length, zoom: f.filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length,
          cut: [...document.querySelectorAll('#tgBox :is(b, small, th, td, button, p)')].filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.textContent.slice(0, 30)),
          side: Math.abs(f[4].getBoundingClientRect().top - f[5].getBoundingClientRect().top) < 1 && f[4].getBoundingClientRect().right < f[5].getBoundingClientRect().left }; })()`);
      ok(`at ${w} px: inside the phone, still side by side, every box and Save 44 px high, nothing cut off, no zoom on an iPhone`, ph.page <= 1 && ph.box <= 1 && ph.save && !ph.low && !ph.zoom && !ph.cut.length && ph.side, ph);
      if (w === 390) await shot('targets-box-390');
    }
    await size(1440, 900);
    await sleep(400);
    await click('#tgbNo');
    await until(isShut, 8000, 'Cancel');
  });

  await part('the keyboard', async () => {
    await box('#tTgt .atg-set');
    // (Change opens on the first brand on the line)
    ok('it starts on Ridhi\'s target', await at() === 'tgbTgtSP', await at());
    const way = [];
    for (let i = 0; i < 12; i++) { await press('Tab', 9); way.push(await at()); }
    ok('Tab goes through the six boxes line by line, and round inside the window', way.slice(0, 5).join() === 'tgbTgtCPC,tgbBeSP,tgbBeCPC,tgbTacSP,tgbTacCPC' && way.includes('tgbHow') && way.includes('tgbMore') && way.includes('tgbOk') && way.includes('tgbX') && way.every(Boolean), way);
    await key('Escape');
    await until(isShut, 8000, 'Escape');
    ok('Escape shuts it, and the keyboard is on Change again', await ev(`document.activeElement === document.querySelector('#tTgt .atg-set')`), await at());
  });

  await part('typed and saved', async () => {
    await box('#tTgt .atg-set');
    await type('tgbTacSP', '0.5');
    ok('0.5: said under its box, and Save keeps the window open', await line('#tgbTacSPN') === 'Type a number from 1 to 100, or leave it empty.', await line('#tgbTacSPN'));
    await click('#tgbOk');
    await sleep(400);
    ok('…on that box, with nothing saved', await ev(isOpen) && await at() === 'tgbTacSP' && !('fallbackTacos' in await kept('adsSettings/SP')), await at());
    await type('tgbTacSP', '2');
    await type('tgbTacCPC', '2.5');
    ok('…right again: the words are gone', await line('#tgbTacSPN') === '' && await line('#tgbTacCPCN') === '', [await line('#tgbTacSPN'), await line('#tgbTacCPCN')]);
    await press('Enter', 13);
    await until(isShut, 8000, 'saved with Enter');
    const sp = await kept('adsSettings/SP'), cpc = await kept('adsSettings/CPC');
    ok('Enter saves both; the lists and the other figures are as they were', sp.fallbackTacos === 2 && cpc.fallbackTacos === 2.5 && sp.fallbackTgt === 18 && sp.fallbackBe === 40 && cpc.fallbackBe === null && sp.blocked.join() === 'cheap,free' && cpc.brandTerms.join() === 'cotton print club', [sp, cpc]);
    ok('the line under the boxes says it at once', await says('#tTgt', /Target TACoS: Ridhi 2%, Cotton Print Club 2\.5%\./, 8000), await line('#tTgt'));
    const t = await tacBox(), m = / ([\d.]+)% or under is the goal: the target TACoS of both brands, weighted by their sales \(Ridhi 2%, Cotton Print Club 2\.5%\)\.$/.exec(t.tip);
    ok('the TACoS box goes by the two, weighted, and is red above it', !!m && Number(m[1]) >= 2 && Number(m[1]) <= 2.5 && t.v > 2.5 && t.red, t);
    ok('…the keyboard is on Change, on the line as it is drawn now', await ev(`document.activeElement === document.querySelector('#tTgt .atg-set')`), await at());
    await shot('targets-overview-typed');

    await open('ppcn', 15000);
    ok('Product Performance says both targets', await says('#panePpcn .atg-line', /Target ACoS: Ridhi 18%, Cotton Print Club 14%\. Target TACoS: Ridhi 2%, Cotton Print Club 2\.5% Change/), await line('#panePpcn .atg-line'));
    const tac = () => ev(`(() => { const b = [...document.querySelectorAll('#panePpcn .px-box')].find(x => /^TACoS/.test(x.innerText)), e = b.querySelector('em'), n = b.querySelector('.px-st-big b'); return { sub: e.innerText, cut: e.scrollWidth > e.clientWidth + 1 || b.scrollWidth > b.clientWidth + 1, v: parseFloat(n.innerText), red: !!n.querySelector('.px-neg') }; })()`);
    const px = await tac();
    ok('…its TACoS box says its target under the figure, and is red above it', /^target: 2(\.\d)?% or under$/.test(px.sub) && !px.cut && px.red === (px.v > parseFloat(px.sub.slice(8))), px);
    for (const w of [1280, 390]) {
      await size(w, 844, w < 600);
      await sleep(700);
      const x = await tac();
      ok(`…whole at ${w} px too`, !x.cut && await ev(`document.documentElement.scrollWidth - document.documentElement.clientWidth`) <= 1, x);
    }
    await size(1440, 900);
    await open('trends', 9000);
    await says('#tTgt', /TACoS/);
    await box('#tTgt .atg-set');
    await type('tgbTacSP', '');
    await type('tgbTacCPC', '');
    await click('#tgbOk');
    await until(isShut, 8000, 'emptied');
    await until(`!/TACoS/.test(document.getElementById('tTgt').innerText)`, 8000, 'the line without it').catch(() => {});
    const e = await tacBox();
    ok('both emptied again: the 20% of before, and not a word about it on the line', /20% or under is the goal\.$/.test(e.tip) && e.red === (e.v > 20) && !/TACoS/.test(await line('#tTgt')) && (await kept('adsSettings/SP')).fallbackTacos === null, [e, await line('#tTgt')]);
  });

  await part('Lists & settings from it', async () => {
    await box('#tTgt .atg-set');
    await click('#tgbMore');
    await until(`!document.getElementById('stSet').classList.contains('hide')`, 8000, 'Lists & settings');
    ok('opens in its place, with the same target', await ev(isShut) && await ev(`document.getElementById('stSetTgt').value`) === '18');
    await key('Escape');
    await until(`document.getElementById('stSet').classList.contains('hide')`, 8000, 'shut');
    ok('…and Escape goes back to Change', await ev(`document.activeElement === document.querySelector('#tTgt .atg-set')`), await at());
  });

  await part('an account of one brand, with One-brand accounts on', async () => {
    await go({ 'perms/tester@example.com': { admin: false, tabs: ['trends', 'st'], brands: ['SP'] }, 'adsSettings/brandLock': { on: true } });
    await open('trends', 12000);
    await says('#tTgt', /Target ACoS: Ridhi 18%/);
    await box('#tTgt .atg-set');
    await until(`document.getElementById('tgbTgtCPC').disabled`, 8000, 'the other brand shut').catch(() => {});
    ok('the other brand\'s boxes are shut and it says View only; its own are open, the keyboard in the first', await ev(`${JSON.stringify(IDS)}.every(id => document.getElementById(id).disabled === /CPC$/.test(id))`) && /View only/.test(await line('#tgBox .tgb-grid')) && await at() === 'tgbTgtSP'
      && /can't change Cotton Print Club's target/.test(await line('#tgbNote')), [await at(), await line('#tgbNote')]);
    await type('tgbTacSP', '9');
    await click('#tgbOk');
    await until(isShut, 8000, 'saved');
    ok('…and its own is saved', (await kept('adsSettings/SP')).fallbackTacos === 9 && !('fallbackTacos' in await kept('adsSettings/CPC')));
  });

  const bad = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e));
  ok('no error in the page', !bad.length, bad.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
