/* OUR OWN TEST (never touched by the sync): ONE-BRAND ACCOUNTS (24 Dec 2026), the setting in Lists & settings that is switched off, in a real
 * browser (headless Chrome), over the made-up figures of sellora-ads-harness.js and made-up accounts. What it checks:
 *   1. off: an account of one brand opens the other brand's target in Lists & settings and saves it, as before, and sees nothing of the setting
 *      (Campaigns itself shows it its own brand only since 2 Jan 2027, also when a link asks for the other one)
 *   2. on: the same window is view only: seen, not changed, said why, readable in light and dark, whole on a phone; its own brand is saved
 *   3. an admin's switch: asks once, goes on and off, with the keyboard staying on it; readable in light and dark, whole on a phone
 *   4. Settings → Brands & ad targets shows an account of one brand its own brand only
 *   5. Inventory Guard shows an account of one brand its own brand only, also when a link asks for the other one
 * Every kind of account, and a switch pressed while a page is open: ads-brand-lock-test.js.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-brand-lock-chrome-test.js */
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

const LOCK = 'adsSettings/brandLock', ON = { [LOCK]: { on: true, up: Date.now() - 864e5, by: 'ravi@example.com' } };
const LISTS = { 'adsSettings/SP': { fallbackTgt: 18, fallbackBe: 40, brandTerms: ['ridhi'], blocked: ['cheap'] }, 'adsSettings/CPC': { fallbackTgt: 14, fallbackBe: 36, brandTerms: ['cotton print club'], blocked: ['cheap', 'free'] } };
const RIDHI = { 'perms/tester@example.com': { admin: false, tabs: ['trends', 'st', 'ppcn'], brands: ['SP'] } };

let H = null;
(async () => {
  H = await start();
  const { ev, Hm, until, click, key, size, theme, open, send, shot, MODE, errs } = H;
  // Signed in, and the first page really open: its code comes in a file of its own, and until that is in, a new address can be overtaken by the page that was waiting for it
  const go = async (...store) => { MODE.store = JSON.parse(JSON.stringify(Object.assign({}, LISTS, ...store))); await H.fresh(); await send('Page.navigate', { url: H.BASE + '/#trends' }); await H.signedIn();
    await until(`!document.getElementById('paneTrends').classList.contains('hide')`, 30000, 'the Overview open'); };
  const kept = p => ev(`JSON.parse(JSON.stringify(window.__FB.STORE.get(${JSON.stringify(p)}) || null))`);
  const text = sel => H.txt(sel), isOpen = `!document.getElementById('stSet').classList.contains('hide')`, isShut = `document.getElementById('stSet').classList.contains('hide')`;
  const fields = () => ev(`(l => [l.length, l.filter(x => x.disabled).length])([...document.querySelectorAll('#stSetBody textarea,#stSetBody input,#stSetBody select')])`);
  const pick = v => ev(`(() => { const f = document.getElementById('stSetTgt'); f.value = '${v}'; f.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  // what a person reads in the window: not the words inside a shut field or on a Save that is off, which are grey on purpose, nor the found words' small labels (11 px on every page)
  const pale = async () => { const off = await ev(`document.getElementById('stSetOk').disabled`); return (await H.measure('#stSet')).filter(x => !/^(textarea|option|select)|\.ui-badge/.test(x.sel) && !(x.sel === 'button#stSetOk' && off) && (x.size < 12 || (x.ratio != null && x.ratio < x.need))).map(x => [x.text, x.sel, x.size, x.ratio, x.color, x.bg]).slice(0, 6); };
  const part = async (name, fn) => { console.log(`== ${name} ==`); try { await fn(); } catch (e) { fail++; console.log(`  FAIL ${name}: stopped — ` + String((e && e.stack) || e).slice(0, 500)); } };
  // Campaigns, opened by a link for Cotton Print Club: this account's own brand, and the button beside its target
  // (Change opens the Targets box since 26 Dec 2026, sellora-ads-targets-box-chrome-test.js; Lists & settings opens here on that brand, the keyboard going back to Change)
  const lists = async () => { await ev(`document.querySelector('#campsTgt [data-settgt]').focus()`); await Hm(`staSetOpen('CPC', 'tgt')`); };
  const fromCampaigns = async () => {
    await open('camp', 9000);
    await ev(`location.hash = 'camp?brand=CPC'`);
    await until(`/Ridhi 18%/.test((document.querySelector('#campsTgt') || {}).innerText || '') && !!document.querySelector('#campsTgt [data-settgt]')`, 15000, 'the target line of Campaigns');
    const c = await ev(`(s => ({ picks: [...s.options].map(o => o.value).join(), on: s.value, shut: s.disabled, other: /Cotton Print Club/.test(document.querySelector('#paneCamp').innerText) }))(document.getElementById('campsBrand'))`);
    ok('Campaigns, opened by a link for the other brand: Ridhi only, and no other brand to pick', c.picks === 'SP' && c.on === 'SP' && c.shut && !c.other, c);
    await lists();
    await until(isOpen, 8000, 'Lists & settings open');
    await until(`window.__FB.reads.includes(${JSON.stringify(LOCK)})`, 8000, 'the setting read');
    await sleep(400);
  };
  // on a phone: nothing wider than the window's box, and every button of the foot on screen
  const phone = async sel => {
    await size(390, 844, true);
    await sleep(600);
    if (sel) await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' })`);
    await sleep(200);
    return ev(`(() => { const W = document.documentElement, b = document.querySelector('#stSet .sta-mb'), s = document.getElementById('stSetOk').getBoundingClientRect(); return { page: W.scrollWidth - W.clientWidth, box: b.scrollWidth - b.clientWidth, save: s.left >= 0 && s.right <= W.clientWidth && s.bottom <= window.innerHeight + 1 }; })()`);
  };
  const desk = async () => { await size(1440, 900); await sleep(400); };

  await part('off: an account of one brand, as before', async () => {
    await go(RIDHI);
    await fromCampaigns();
    const f = await fields();
    ok('Cotton Print Club opens in Lists & settings, every field open', await Hm('STS_B') === 'CPC' && f[0] > 8 && f[1] === 0 && !(await ev(`document.getElementById('stSetOk').disabled`)), f);
    ok('…the keyboard is on the target', await ev(`document.activeElement === document.getElementById('stSetTgt')`));
    ok('…and nothing in the window speaks of the setting', await text('#stSetNote') === 'Shared with everyone who has this tab.' && !(await ev(`/One-brand accounts|View only/i.test(document.getElementById('stSet').innerText)`)), await text('#stSetNote'));
    await pick(20);
    await click('#stSetOk');
    await until(isShut, 8000, 'closed after Save');
    ok('…20% is saved for Cotton Print Club', (await kept('adsSettings/CPC')).fallbackTgt === 20, await kept('adsSettings/CPC'));
  });

  await part('Inventory Guard: an account of one brand', async () => {
    // Stock of both brands, and the right to read it (Listing Health's)
    const at = new Date().toISOString(), none = (...k) => Object.fromEntries(k.map(x => [x, [0, 0]]));
    const STOCK = { 'stock/SP': { m: { 'RUN-01': 0, 'NAP-01': 50, 'MAT-01': 4000 }, rsv: none('RUN-01', 'NAP-01', 'MAT-01'), a: { 'RUN-01': 'B0RUNNER01', 'NAP-01': 'B0NAPKIN01', 'MAT-01': 'B0MAT00001' }, n: 3, at },
      'stock/CPC': { m: { 'CPC-NAVY-18': 0, 'CPC-OLIVE-18': 20 }, rsv: none('CPC-NAVY-18', 'CPC-OLIVE-18'), a: { 'CPC-NAVY-18': 'B0CPCNAVY1', 'CPC-OLIVE-18': 'B0CPCOLIV1' }, n: 2, at } };
    const guard = async brands => { await go({ 'perms/tester@example.com': { admin: false, tabs: ['trends', 'st', 'health'], brands } }, STOCK); await open('invguard', 15000);
      await until(`!!document.querySelector('#igMain [data-igbox]')`, 30000, 'the boxes of Inventory Guard'); };
    await guard(['SP']);
    const look = () => ev(`(s => ({ picks: [...s.options].map(o => o.value).join(), on: s.value, shut: s.disabled, parts: document.querySelectorAll('#igMain [data-igb]').length, other: /Cotton Print Club/.test(document.getElementById('paneInvguard').innerText) }))(document.getElementById('igBrand'))`);
    const mine = x => x.picks === 'SP' && x.on === 'SP' && x.shut && x.parts === 0 && !x.other;
    const plain = await look();
    ok('opened: Ridhi only, and no other brand to pick', mine(plain), plain);
    await ev(`location.hash = 'invguard?brand=CPC'`);
    await sleep(1200);
    const link = await look();
    ok('…the same by a link for the other brand', mine(link), link);
    await guard([]);
    const both = await look();
    ok('…an account with no brand picked: both, as before', both.picks === 'ALL,SP,CPC' && both.on === 'ALL' && !both.shut && both.parts > 1 && both.other, both);
  });

  await part('on: the other brand is view only', async () => {
    await go(RIDHI, ON);
    await fromCampaigns();
    const f = await fields();
    ok('the same way in: every field is shut, and Save is off', await Hm('STS_B') === 'CPC' && f[0] > 8 && f[1] === f[0] && await ev(`document.getElementById('stSetOk').disabled`), f);
    ok('…and they look shut', await ev(`[...document.querySelectorAll('#stSetBody textarea,#stSetBody input,#stSetBody select')].every(x => Number(getComputedStyle(x).opacity) < 0.75)`));
    ok('…the saved target can be seen, and it says why', await ev(`document.getElementById('stSetTgt').value`) === '14' && await text('#stSetNote') === "View only. Your account is for Ridhi, so it can't change Cotton Print Club's target or lists.", await text('#stSetNote'));
    ok('…the keyboard is inside the window', await ev(`document.getElementById('stSet').contains(document.activeElement)`), await ev('document.activeElement.outerHTML.slice(0, 120)'));
    await shot('on-one-brand-computer');
    const light = await pale();
    await theme('dark');
    const dark = await pale();
    await shot('on-one-brand-computer-dark');
    await theme('light');
    ok('…readable, light and dark', !light.length && !dark.length, { light, dark });
    const ph = await phone();
    await shot('on-one-brand-phone');
    ok('…whole on a phone', ph.page <= 1 && ph.box <= 1 && ph.save, ph);
    await desk();
    await click('#stSetSeg [data-b="SP"]');
    await sleep(200);
    const own = await fields();
    ok('Ridhi pressed: open', own[1] === 0 && !(await ev(`document.getElementById('stSetOk').disabled`)), own);
    await pick(20);
    await click('#stSetOk');
    await until(isShut, 8000, 'closed after Save');
    ok('…and saved; Cotton Print Club as it was', (await kept('adsSettings/SP')).fallbackTgt === 20 && (await kept('adsSettings/CPC')).fallbackTgt === 14);
    await lists();
    await until(isOpen, 8000, 'open again');
    ok('opened again: view only from the first moment', (await fields())[1] > 8);
    await key('Escape');
    ok('Escape closes it', await ev(isShut));
  });

  await part('the admin\'s switch', async () => {
    await go();
    await open('trends', 9000);
    const openIt = async () => { await Hm(`staSetOpen('SP'); 1`); await until(isOpen, 8000, 'open'); await until(`!!document.querySelector('#stSetLock [data-stalock]')`, 8000, 'the switch'); };
    await openIt();
    ok('off, at the foot of the window', /^One-brand accounts ?Off: everyone who can open this window can change both brands\./.test(await text('#stSetLock')) && await text('#stSetLock [data-stalock]') === 'Switch on', await text('#stSetLock'));
    await ev(`document.getElementById('stSetLock').scrollIntoView({ block: 'center' })`);
    await sleep(600);
    await shot('off-admin-computer');
    const light = await pale();
    await theme('dark');
    const dark = await pale();
    await theme('light');
    ok('…readable, light and dark', !light.length && !dark.length, { light, dark });
    const ph = await phone('#stSetLock');
    await shot('off-admin-phone');
    ok('…whole on a phone', ph.page <= 1 && ph.box <= 1 && ph.save, ph);
    await desk();
    await click('#stSetLock [data-stalock="ask"]');
    ok('Switch on asks first, and the keyboard is on the answer', /Switch it on for everybody\?/.test(await text('#stSetLock')) && await ev(`document.activeElement === document.querySelector('#stSetLock [data-stalock="on"]')`) && await kept(LOCK) === null);
    await shot('asks-admin-computer');
    await click('#stSetLock [data-stalock="on"]');
    await until(`!!document.querySelector('#stSetLock [data-stalock="off"]')`, 8000, 'on');
    const d = await kept(LOCK);
    ok('Yes: on, kept with who and when, and said', d.on === true && d.by === 'tester@example.com' && d.up > 0 && /On: someone whose account has one brand.*by tester@example\.com/.test(await text('#stSetLock')), [d, await text('#stSetLock')]);
    ok('…the keyboard is on Switch off, and the lists are still there to change', await ev(`document.activeElement === document.querySelector('#stSetLock [data-stalock="off"]')`) && (await fields())[1] === 0);
    await shot('on-admin-computer');
    await key('Escape');
    await openIt();
    ok('opened again: still on', /On: someone/.test(await text('#stSetLock')));
    await click('#stSetLock [data-stalock="off"]');
    await until(`!!document.querySelector('#stSetLock [data-stalock="ask"]')`, 8000, 'off');
    ok('Switch off: off at once, and neither brand\'s lists were touched', (await kept(LOCK)).on === false && (await kept('adsSettings/SP')).fallbackTgt === 18 && (await kept('adsSettings/CPC')).fallbackTgt === 14);
    await key('Escape');
  });

  await part('Settings → Brands & ad targets', async () => {
    for (const [how, more] of [['off', {}], ['on', ON]]) {
      await go(RIDHI, more);
      await ev(`location.hash = '#settings/ads'`);
      await until(`!!document.querySelector('#setxAdsBody .setx-brand #setxTgtSP')`, 15000, 'the targets in Settings');
      const cards = await ev(`[...document.querySelectorAll('#setxAdsBody .setx-brand')].map(x => x.dataset.b).join()`);
      ok(`${how}: an account of one brand has its own brand there and no other`, cards === 'SP', cards);
    }
  });

  await part('N-Gram Analysis, PPC History and Dayparting follow the brand too', async () => {
    const CHANGES = `['SP', 'CPC'].forEach((b, i) => PPCH.items.push({ id: 'seed-' + b, brand: b, kind: 'neg', term: 'seed word ' + b, cn: b + ' - Runner - Broad', cid: 'c1', status: 'applied', at: Date.now() - 36e5 * (i + 1), up: Date.now() - 36e5 * (i + 1), trail: [{ act: 'added', t: Date.now() - 36e5, email: 'x@example.com', name: 'Asha' }] })); renderPpch(); 1`;
    // the pane's words, its brand picker, and whether the other brand is named outside the picker
    const see = (pane, sel, words) => ev(`((p, s) => { const c = p.cloneNode(true); c.querySelectorAll('select, .hide, [hidden]').forEach(x => x.remove()); return { picks: [...s.options].map(o => o.value).join(), on: s.value, shut: s.disabled, found: ${words}.test(c.textContent) }; })(document.getElementById('${pane}'), document.getElementById('${sel}'))`);
    for (const [who, more, one] of [['one brand', RIDHI, true], ['both brands', { 'perms/tester@example.com': { admin: false, tabs: ['trends', 'st', 'ppcn'], brands: [] } }, false]]) {
      await go(more);
      const want = v => (one ? v.picks === 'SP' && v.on === 'SP' && v.shut && !v.found : v.picks === 'ALL,SP,CPC' && !v.shut && v.found);
      await ev(`location.hash = 'ngram?brand=${one ? 'CPC' : 'ALL'}'`);
      await until(`document.querySelectorAll('#ngTable tbody tr').length > 1`, 20000, 'the patterns');
      let v = await see('paneNgram', 'ngBrand', '/Cotton Print Club|pillow/');
      ok(`N-Gram Analysis, ${who}${one ? ', by a link for the other one' : ''}: ${one ? 'its own patterns only' : 'the patterns of both, as before'}`, want(v), v);
      if (one) await shot('ngram-one-brand');
      await ev(`location.hash = 'ppch'`);
      await until(`!document.getElementById('panePpch').classList.contains('hide') && !!document.querySelector('#ppchTable tbody tr')`, 20000, 'PPC History');
      await sleep(800);
      await Hm(CHANGES);
      if (one) await ev(`(s => { s.value = 'CPC'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.getElementById('ppchBrand'))`);
      v = await see('panePpch', 'ppchBrand', '/Cotton Print Club|seed word CPC/');
      ok(`PPC History, ${who}: ${one ? 'its own changes only' : 'the changes of both, as before'}`, want(v) && /seed word SP/.test(await text('#ppchTable')), v);
      if (one) await shot('history-one-brand');
      await ev(`location.hash = 'daypart?brand=${one ? 'CPC' : 'ALL'}'`);
      await until(`!document.getElementById('paneDaypart').classList.contains('hide') && !!document.querySelector('#dpCal [data-dscb]') && !!document.getElementById('dpDataLine').textContent`, 20000, 'Dayparting');
      await sleep(500);
      v = await see('paneDaypart', 'dpBrand', '/Cotton Print Club|\\bCPC\\b/');
      const cal = await ev(`[...document.querySelectorAll('#dpCal [data-dscb]')].map(x => x.dataset.dscb).join()`);
      ok(`Dayparting, ${who}: ${one ? 'its own hours and sales calendar only' : 'both, as before'}`, want(v) && cal === (one ? 'SP' : 'SP,CPC,ALL'), [v, cal]);
      if (one) await shot('dayparting-one-brand');
      await Hm('dpUpOpen(); 1');
      const up = await ev(`[...document.querySelectorAll('#dpUpBrand [data-b]')].filter(x => x.getClientRects().length).map(x => x.dataset.b + (x.classList.contains('on') ? '*' : '')).join()`);
      ok(`…and its upload takes ${one ? 'its own brand\'s report only' : 'either brand\'s report'}`, up === (one ? 'SP*' : 'SP,CPC'), up);
    }
  });

  const bad = errs.filter(e => !/Failed to load resource|BlockedByClient|net::ERR/.test(e));
  ok('no error in the page', !bad.length, bad.slice(0, 3).join(' | '));
  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL the test itself threw: ' + (e && e.stack || e)); console.log(`\n${pass} passed, ${fail + 1} failed`); if (H) H.stop(); process.exit(1); });
