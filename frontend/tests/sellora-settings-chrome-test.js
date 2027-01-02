/* OUR OWN TEST (never touched by the sync): the Settings page and New Product → Defaults (21 Dec 2026), in a real browser (headless
 * Chrome). The stand-ins are tests/sellora-variation-harness.js (a stand-in backend with every call logged, an in-memory Firebase, every
 * outside address blocked; window.__FB.deny makes the database refuse a path, as a missing Firebase rule does). Nothing goes to Amazon,
 * Supabase, Firebase, Claude or mail. The server and Chrome are started here and both stopped at the end.
 * What it checks, as an admin: a link straight to a section (#settings/ai) after sign-in; every section — Profile (name, e-mail, the
 * theme Light / Dark / System on the same saved key, motion ✨ = the ✨ button), Access (the Access screen, also from the Account menu),
 * Brands & ad targets (the values of adsSettings/{brand}, a save that keeps every other field, Search Terms' own check, a refused save
 * in plain words), Data & refresh (five sources, each green / amber / grey / red with its time or "—" and the reason), AI (ready, the
 * limit, used so far; "—" with the reason when the backend says no); the menu with the keyboard; the search (/ to it, Esc out, nothing
 * found); Back / Forward between sections and back to the screen before; New Product's Defaults panel (opens beside Calculate, focus
 * inside, Esc and the shade close it, Save as team default writes settings/default, Reset puts the starting values back and writes
 * nothing, a refused save says so); dark and light; a phone (nothing wider than the screen, the menu row scrolls to the section).
 * As an account with no Access right and no ad right: no Access item, a link to it says so, the ad targets read only, the Defaults
 * panel read only; a refused read shows this browser's copy and says why. No page error anywhere.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: SETX_SHOTS=<dir>, else <OS temp>/sellora-settings-chrome.   node tests/sellora-settings-chrome-test.js */
'use strict';
const os = require('os'), path = require('path');
const { canRun, start, sleep } = require('./sellora-variation-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 500) : '')); } };
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}
const OUT = process.env.SETX_SHOTS || path.join(os.tmpdir(), 'sellora-settings-chrome');
const DENIED = 'Saving is not allowed yet: ask Ravi to add the adsSettings rule';
const DOCS = {
  'adsSettings/SP': { brandTerms: ['ridhi'], productWords: [], blocked: ['cheap'], competitors: [], ig: { low: 14 }, fallbackTgt: 20, fallbackBe: 35, up: Date.now() - 3600e3, by: 'someone@example.com' },
  'settings/default': { profit: 22, tacos: 16, return: 3, oh: 10, salary: 10, ship: 30, duty: 15, fx: 90, factoh: 10, pm: 1.25, cats: [{ name: 'Home & Kitchen', pct: 15 }], tiers: [] },
};
const visible = sel => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !!e && !e.hidden && !e.closest('.hide,[hidden]') && e.getClientRects().length > 0; })()`;
const setVal = (id, v) => `(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`;
const key = (S, k, code, vk, text) => S.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text }).then(() => S.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }));
const sec = S => S.ev(`[...document.querySelectorAll('#setxMain > .setx-sec')].filter(s => !s.hidden).map(s => s.dataset.sec).join()`);

async function adminRun() {
  console.log('== as an admin ==');
  const S = await start({ out: OUT, docs: DOCS });
  const { ev, Hm, until, txt, click, shot, size, theme } = S;
  try {
    /* ---------- a link straight to a section ---------- */
    await S.send('Page.navigate', { url: S.BASE + '/#settings/ai' });
    await S.signedIn();
    await until(visible('#settingsCard'), 15000, 'Settings open from the address');
    eq('a link to #settings/ai opens Settings on AI after sign-in, the address kept, the title Settings', [await ev('location.hash'), await sec(S), await txt('#pageTitle')], ['#settings/ai', 'ai', 'Settings']);
    await until(`/Yes/.test(document.getElementById('setxAiBody').textContent)`, 15000, 'the AI status');
    const ai = await txt('#setxAiBody');
    ok('AI: Claude ready Yes, the monthly limit $80, used so far $1.24 (2% of the limit), from the backend\'s status answer', /Claude ready.*Yes/.test(ai) && /Monthly limit.*\$80/.test(ai) && /Used so far.*\$1\.24.*2% of the limit/.test(ai), ai);
    ok('…asked with the one cheap status call', S.LOG.some(l => l.q.ai === 'ask' && l.q.task === 'status') && !S.LOG.some(l => l.q.ai === 'ask' && l.q.task !== 'status'));
    ok('…the menu marks AI (aria-current), the others not', (await ev(`[...document.querySelectorAll('#setxNav [aria-current="page"]')].map(a => a.dataset.sec).join()`)) === 'ai');
    await shot('ai');

    /* ---------- Profile ---------- */
    await click('#setxNav [data-sec="profile"]');
    eq('Profile from the menu: one Back step (#settings/profile)', [await ev('location.hash'), await sec(S)], ['#settings/profile', 'profile']);
    ok('Profile: the name and the e-mail of the sign-in, read only', /Tester/.test(await txt('#setxName')) && (await txt('#setxMail')) === 'tester@example.com'
      && !(await ev(`!!document.querySelector('#setxProfile input')`)));
    await click('#setxTheme [data-pick="dark"]');
    eq('Theme → Dark: the page dark, saved under the same key (selloraTheme), the top-bar button pressed too',
      [await ev(`document.documentElement.getAttribute('data-theme')`), await ev(`localStorage.getItem('selloraTheme')`), await ev(`document.getElementById('themeBtn').getAttribute('aria-pressed')`), await ev(`document.querySelector('#setxTheme [data-pick="dark"]').getAttribute('aria-checked')`)],
      ['dark', 'dark', 'true', 'true']);
    await sleep(400);
    await shot('profile-dark');
    await click('#setxTheme [data-pick="system"]');
    eq('Theme → System: no choice saved (the key removed), the page follows the computer (light here)', [await ev(`document.documentElement.getAttribute('data-theme')`), await ev(`localStorage.getItem('selloraTheme')`), await ev(`document.getElementById('themeBtn').getAttribute('aria-pressed')`)], [null, null, 'false']);
    await ev(`document.getElementById('themeBtn').click()`);
    await sleep(100);
    ok('the top-bar button changes Settings\' choice too (dark)', (await ev(`document.querySelector('#setxTheme [aria-checked="true"]').dataset.pick`)) === 'dark');
    await ev(`document.querySelector('#setxTheme [data-pick="dark"]').focus()`);
    await key(S, 'ArrowRight', 'ArrowRight', 39);
    ok('← → move along the theme choice and pick it, as a radio group', (await ev(`document.documentElement.getAttribute('data-theme')`)) === null && (await ev(`document.activeElement.dataset.pick`)) === 'system');
    await click('#setxTheme [data-pick="light"]');
    ok('…Light', (await ev(`document.documentElement.getAttribute('data-theme')`)) === 'light' && (await ev(`localStorage.getItem('selloraTheme')`)) === 'light');
    ok('Motion ✨: on, as the ✨ button', (await ev(`document.getElementById('setxFx').getAttribute('aria-checked')`)) === 'true' && (await ev(`document.getElementById('fxBtn').getAttribute('aria-pressed')`)) === 'true');
    await click('#setxFx');
    await sleep(100);
    eq('Motion off: the ✨ button\'s own key (selloraDashFx 0), the button unpressed, the menu still (sb-still)',
      [await ev(`localStorage.getItem('selloraDashFx')`), await ev(`document.getElementById('fxBtn').getAttribute('aria-pressed')`), await ev(`document.documentElement.classList.contains('sb-still')`), await ev(`document.getElementById('setxFx').getAttribute('aria-checked')`)],
      ['0', 'false', true, 'false']);
    await click('#fxBtn');
    await sleep(100);
    ok('…and the ✨ button turns Settings\' switch back on', (await ev(`document.getElementById('setxFx').getAttribute('aria-checked')`)) === 'true' && (await ev(`localStorage.getItem('selloraDashFx')`)) === '1');
    await shot('profile');

    /* ---------- Brands & ad targets ---------- */
    await click('#setxNav [data-sec="ads"]');
    await until(`!!document.getElementById('setxTgtSP')`, 10000, 'the ad targets');
    eq('Brands & ad targets: Ridhi\'s target and break-even from adsSettings/SP; CPC not set', [await ev(`document.getElementById('setxTgtSP').value`), await ev(`document.getElementById('setxBeSP').value`), await ev(`document.getElementById('setxTgtCPC').value`)], ['20', '35', '']);
    ok('…who saved them last, and CPC says what "not set" means', /Last saved 1 h ago by someone@example\.com/.test(await txt('#setxAdsAtSP')) && /Not set yet/.test(await txt('#setxAdsAtCPC')));
    await shot('ads');
    await ev(setVal('setxTgtSP', '22'));
    await ev(setVal('setxBeSP', '40'));
    const adWrites = () => ev(`window.__FB.writes.filter(p => /^adsSettings\\//.test(p)).length`);
    const w0 = await adWrites();
    await click('[data-setx="ads-save"][data-b="SP"]');
    await until(`/Saved/.test(document.getElementById('setxAdsMsgSP').textContent)`, 5000, 'saved');
    const d = await ev(`window.__FB.STORE.get('adsSettings/SP')`);
    ok('Save Ridhi: adsSettings/SP has 22 and 40, every other field kept (brand terms, blocked, Inventory Guard), stamped by the account',
      d.fallbackTgt === 22 && d.fallbackBe === 40 && d.brandTerms[0] === 'ridhi' && d.blocked[0] === 'cheap' && d.ig.low === 14 && d.by === 'tester@example.com' && d.up > Date.now() - 60e3, d);
    ok('…one write, "Saved ✅", "Last saved just now"', (await adWrites()) === w0 + 1 && (await txt('#setxAdsMsgSP')) === 'Saved ✅' && /Last saved just now/.test(await txt('#setxAdsAtSP')));
    await ev(setVal('setxBeSP', '15'));
    await click('[data-setx="ads-save"][data-b="SP"]');
    ok('break-even under the target: Search Terms\' own words, the field marked, nothing written', (await txt('#setxAdsMsgSP')) === 'Break-even must be above the target.'
      && (await ev(`document.getElementById('setxBeSP').getAttribute('aria-invalid')`)) === 'true' && (await adWrites()) === w0 + 1);
    await ev(`window.__FB.deny = ['adsSettings']`);
    await ev(setVal('setxBeSP', '45'));
    await ev(`document.getElementById('setxBeSP').focus()`);
    await key(S, 'Enter', 'Enter', 13);
    await until(`document.getElementById('setxAdsMsgSP').textContent.length > 0 && !/Saving/.test(document.querySelector('[data-setx="ads-save"][data-b="SP"]').textContent)`, 5000, 'refused');
    eq('the database refusing (no adsSettings rule yet), Enter in the field: the plain words, never the raw error', await txt('#setxAdsMsgSP'), DENIED);
    await ev(`window.__FB.deny = []`);

    /* ---------- Data & refresh ---------- */
    const w2 = await ev('window.__FB.writes.slice()');
    await click('#setxNav [data-sec="data"]');
    await until(`document.querySelectorAll('#setxDataBody .setx-src').length === 5 && !document.querySelector('#setxDataBody .setx-src.is-busy')`, 20000, 'the five sources');
    const rows = await ev(`[...document.querySelectorAll('#setxDataBody .setx-src')].map(r => ({ name: r.querySelector('.setx-l b').textContent, state: r.className.replace(/.*is-/, ''), when: r.querySelector('.setx-when') ? r.querySelector('.setx-when').textContent : '', na: !!r.querySelector('.setx-na'), why: (r.querySelector('.setx-why') || {}).textContent || '', st: r.querySelector('.setx-st').textContent, dot: getComputedStyle(r.querySelector('.setx-dot')).backgroundColor }))`);
    eq('Data & refresh: orders, stock, catalog, listings, sales reports / PPC', rows.map(r => r.name), ['Orders', 'Stock', 'Catalog', 'Listings', 'Sales reports / PPC']);
    ok('each one: a time ("… ago") or "—" with the reason beside it, and its state in words (not colour alone)', rows.every(r => (r.when && /ago|just now|, \d\d:\d\d/.test(r.when)) || (r.na && r.why.length > 5)) && rows.every(r => /Up to date|Older than expected|Could not be read|Not known/.test(r.st)), rows);
    ok('…green for up to date, grey for not known (the dot\'s colour follows the state)', rows.filter(r => r.state === 'ok').length >= 1 && new Set(rows.map(r => r.dot)).size >= 2, rows.map(r => r.state + ' ' + r.dot));
    ok('the orders row reads the Sales Dashboard\'s orders history (loaded with the page): up to date', rows[0].state === 'ok', rows[0]);
    ok('how often each refreshes, as written down for the jobs', /every 6 h/.test(await txt('#setxDataBody')) && /every 3 h/.test(await txt('#setxDataBody')) && /daily at 06:00/.test(await txt('#setxDataBody'))
      && /Light pass every 5–10 min · full pass daily at 18:00/.test(await txt('#setxDataBody')) && /every 15 min/.test(await txt('#setxDataBody')));
    ok('nothing was written for it', JSON.stringify((await ev('window.__FB.writes.slice()')).filter(p => /^(settings|adsSettings|perms)\//.test(p))) === JSON.stringify(w2.filter(p => /^(settings|adsSettings|perms)\//.test(p))));
    await shot('data');

    /* ---------- the menu with the keyboard, the search ---------- */
    await ev(`document.querySelector('#setxNav [data-sec="profile"]').focus()`);
    await key(S, 'ArrowDown', 'ArrowDown', 40);
    ok('↓ in the section menu moves to the next section', (await ev('document.activeElement.dataset.sec')) === 'access');
    await ev('document.activeElement.blur()');
    await key(S, '/', 'Slash', 191, '/');
    ok('"/" goes to the search box', (await ev('document.activeElement.id')) === 'setxQ');
    await S.send('Input.insertText', { text: 'loses money' });
    await sleep(300);
    eq('searching "loses money": only Brands & ad targets, and in it only the break-even fields', [await sec(S), await ev(`[...document.querySelectorAll('#setxAds .setx-row')].filter(r => !r.hidden).map(r => r.querySelector('label').textContent).join()`)],
      ['ads', 'Break-even ACoS,Break-even ACoS']);
    ok('…the other sections dimmed in the menu, none marked as open', (await ev(`document.querySelectorAll('#setxNav .setx-link.is-dim').length`)) === 4 && !(await ev(`document.querySelector('#setxNav [aria-current]')`)));
    await key(S, 'Escape', 'Escape', 27);
    ok('Esc clears it: back to the one section (Data & refresh)', (await ev(`document.getElementById('setxQ').value`)) === '' && (await sec(S)) === 'data');
    await ev(`document.getElementById('setxQ').focus()`);
    await S.send('Input.insertText', { text: 'theme' });
    await sleep(200);
    ok('searching "theme": Profile with its theme row', (await sec(S)) === 'profile' && /Theme/.test(await ev(`[...document.querySelectorAll('#setxProfile .setx-row')].filter(r => !r.hidden).map(r => r.textContent).join()`)));
    await ev(`(() => { const q = document.getElementById('setxQ'); q.value = 'zzqx'; q.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(200);
    ok('nothing found: says so, with how to get out', (await sec(S)) === '' && (await ev(visible('#setxNone'))) && /No settings match “zzqx”.*Esc/.test(await txt('#setxNone')));
    await ev(`(() => { const q = document.getElementById('setxQ'); q.value = 'access'; q.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(200);
    ok('searching "access": the Access section as one row with "Open Access" (its own screen has its own search)', (await sec(S)) === 'access' && (await ev(visible('#setxAccessFind'))) && !(await ev(visible('#accessCard'))));
    await click('#setxAccessFind a');
    await sleep(500);
    ok('"Open Access" opens it: the search cleared, the Access screen there', (await ev(`document.getElementById('setxQ').value`)) === '' && (await ev('location.hash')) === '#settings/access' && (await ev(visible('#accessCard'))));

    /* ---------- Back / Forward ---------- */
    await ev('history.back()');
    await sleep(500);
    eq('Back: the section before (Data & refresh)', [await ev('location.hash'), await sec(S)], ['#settings/data', 'data']);
    await ev('history.back()');
    await sleep(500);
    eq('Back again: Brands & ad targets', [await ev('location.hash'), await sec(S)], ['#settings/ads', 'ads']);
    await ev('history.forward()');
    await sleep(500);
    eq('Forward: Data & refresh', [await ev('location.hash'), await sec(S)], ['#settings/data', 'data']);
    await Hm(`showTab('sales')`);
    await sleep(300);
    await click('#profBtn');
    await click('#openSettings');
    await sleep(400);
    eq('the Account menu\'s Settings: Profile', [await ev('location.hash'), await sec(S)], ['#settings/profile', 'profile']);
    await ev('history.back()');
    await sleep(600);
    ok('Back from Settings: the screen before (Sales Dashboard), Settings gone', (await ev('location.hash')) === '#sales' && (await ev(visible('#paneSales'))) && !(await ev(visible('#settingsCard'))));
    await click('#profBtn');
    await click('#openAccess');
    await sleep(500);
    ok('the Account menu\'s Access: Settings on its Access section, the Access screen loaded', (await ev('location.hash')) === '#settings/access' && (await ev(visible('#accessCard'))) && (await ev(visible('#setxNav [data-sec="access"]'))));
    await shot('access');

    /* ---------- Access: "Apply at Amazon" stays saved (24 Dec 2026; the record itself: tests/access-apply-test.js) ---------- */
    const PAT = 'pat@example.com', recOf = () => ev(`JSON.parse(JSON.stringify(window.__FB.STORE.get('perms/${PAT}') || null))`);
    const people = rec => Hm(`window.confirm = () => true; ACCESS_ROWS = [${JSON.stringify(Object.assign({ email: PAT }, rec))}]; acxMount(ACCESS_ROWS); 1`);
    const box = v => `#acx-drawerBody input[value="${v}"]`;
    await Hm(`permMirror = async () => {}; 1`);   // the factory database's copy is an outside address
    await people({ tabs: ['st'], replTabs: ['fgi'], adsApply: true });
    await click('#acx-sidenav [data-nav="special"]');
    await click(`#acx-content [data-open-person="${PAT}"]`);
    ok('Access: a person who has "Apply at Amazon" is shown with it', /Apply at Amazon/.test(await txt('#acx-drawerBody')), await txt('#acx-drawerBody'));
    await click('#acx-drawerFoot [data-edit]');
    ok('…Edit boxes: its box is there, ticked', await ev(`document.querySelector('${box('adsApply')}').checked`));
    await ev(`document.querySelector('${box('adsApply')}').scrollIntoView({ block: 'center' })`);
    await shot('access-apply');
    await click(box('trends'));
    await click('#acx-drawerFoot [data-save]');
    await until(`window.__FB.writes.includes('perms/${PAT}')`, 5000, 'the access record saved');
    let rec = await recOf();
    eq('…another box ticked and saved: "Apply at Amazon" is still in the record', [rec.adsApply, rec.tabs.sort(), rec.replTabs], [true, ['st', 'trends'], ['fgi']]);
    await people(rec);
    await click('#acx-sidenav [data-nav="special"]');
    await click(`#acx-content [data-open-person="${PAT}"]`);
    await click('#acx-drawerFoot [data-edit]');
    await click(box('adsApply'));
    await ev('window.__FB.writes.length = 0');
    await click('#acx-drawerFoot [data-save]');
    await until(`window.__FB.writes.includes('perms/${PAT}')`, 5000, 'the access record saved again');
    rec = await recOf();
    eq('…unticked and saved: taken away, the rest kept', [rec.adsApply, rec.tabs.sort(), rec.replTabs], [false, ['st', 'trends'], ['fgi']]);

    /* ---------- Access: a person's brand in Advertising (2 Jan 2027) ---------- */
    await people(rec);
    await click('#acx-sidenav [data-nav="special"]');
    await click(`#acx-content [data-open-person="${PAT}"]`);
    eq('Access: "Brand in Advertising" stands at Both brands for a person with none saved', await ev(`(s => [s.value, [...s.options].map(o => o.text).join()])(document.getElementById('acx-pBrand'))`), ['', 'Both brands,Ridhi only,Cotton Print Club only']);
    await ev(`(s => { s.value = 'SP'; s.scrollIntoView({ block: 'center' }); })(document.getElementById('acx-pBrand'))`);
    await shot('access-brand');
    await ev('window.__FB.writes.length = 0');
    await click('#acx-drawerBody [data-brand]');
    await until(`window.__FB.writes.includes('perms/${PAT}')`, 5000, 'the brand saved');
    const was = rec;
    rec = await recOf();
    eq('…Ridhi only, saved: the brand is in the record, the screens and the rest as they were', [rec.brands, rec.tabs.sort(), rec.replTabs, rec.adsApply], [['SP'], was.tabs, was.replTabs, was.adsApply]);
    await people(rec);
    await click('#acx-sidenav [data-nav="special"]');
    await click(`#acx-content [data-open-person="${PAT}"]`);
    await size(390, 844, true);
    await sleep(300);
    await ev(`document.getElementById('acx-pBrand').scrollIntoView({ block: 'center' })`);
    ok('…opened again on a phone: Ridhi only is picked, and the choice and its button are whole on the screen', await ev(`(s => s.value === 'SP' && [s, document.querySelector('#acx-drawerBody [data-brand]')].every(e => { const r = e.getBoundingClientRect(); return r.width > 40 && r.left >= 0 && r.right <= 390; }))(document.getElementById('acx-pBrand'))`));
    await shot('access-brand-phone');
    await ev(`document.querySelector('#acx-drawerHead [data-close], #acx-drawerHead button').click()`);
    await size(1440, 900);
    await sleep(300);

    /* ---------- the access list cannot be read (2 Jan 2027; every case: tests/sellora-access-read-test.js) ---------- */
    const unread = () => ev(`(e => e.hidden ? '' : e.innerText.replace(/\\s+/g, ' ').trim())(document.getElementById('acx-unread'))`);
    const canAdd = () => ev(visible('#acx-addBtn'));
    ok('Access, read: no notice, and Add user is there', (await unread()) === '' && (await canAdd()), await unread());
    await ev(`window.__FB.down = ['perms']`);
    await Hm(`loadAccessList(); 1`);
    await sleep(500);
    ok('Access: the database does not answer: it says so at once, tries again, and Add user is gone', /^Sellora can’t reach its database right now .*Trying again…$/.test(await unread()) && !(await canAdd()), await unread());
    await until(`!document.getElementById('acx-unreadAgain').hidden`, 20000, 'Try again');
    ok('…and after a few tries: nobody\'s access has changed, Try again', /Nobody’s access has changed.*Try again$/.test(await unread()) && !(await canAdd()) && (await ev(visible('#acx-unreadAgain'))), await unread());
    await shot('access-not-read');
    await size(390, 844, true);
    await sleep(300);
    ok('…on a phone too, no wider than the screen', (await ev(visible('#acx-unreadAgain'))) && (await ev('document.documentElement.scrollWidth')) <= 391);
    await shot('access-not-read-phone');
    await size(1440, 900);
    await ev(`window.__FB.down = []`);
    await click('#acx-unreadAgain');
    await until(`document.getElementById('acx-unread').hidden`, 5000, 'the list read again');
    ok('Try again, and it is back: the notice gone, Add user there', await canAdd());

    /* ---------- dark ---------- */
    await theme('dark');
    for (const s of ['profile', 'ads', 'data', 'ai']) { await click(`#setxNav [data-sec="${s}"]`); await sleep(300); await shot(s + '-dark'); }
    ok('dark: the cards and the text take the dark tokens', await ev(`(() => { const c = getComputedStyle(document.querySelector('#setxAi .setx-card')).backgroundColor, t = getComputedStyle(document.querySelector('#setxAiH')).color;
      const lum = s => { const m = s.match(/\\d+/g).map(Number); return (m[0] + m[1] + m[2]) / 3; }; return lum(c) < 60 && lum(t) > 180; })()`));
    await theme('light');

    /* ---------- a phone ---------- */
    await size(390, 844, true);
    await click('#setxNav [data-sec="ai"]');
    await sleep(400);
    ok('a phone: nothing wider than the screen', (await ev('document.documentElement.scrollWidth')) <= 390, await ev('document.documentElement.scrollWidth'));
    ok('…the section menu is one row, scrolled so the section picked is in view', await ev(`(() => { const n = document.getElementById('setxNav'), a = n.querySelector('.on'); const r = a.getBoundingClientRect(), nr = n.getBoundingClientRect();
      return getComputedStyle(n).flexDirection === 'row' && r.left >= nr.left - 1 && r.right <= nr.right + 1; })()`));
    await shot('ai-phone');
    await click('#setxNav [data-sec="ads"]');
    await sleep(300);
    ok('…the ad targets fit too', (await ev('document.documentElement.scrollWidth')) <= 390);
    ok('…and each field row stays compact (the label, its hint and the field one under the other, no gap)', (await ev(`Math.max(...[...document.querySelectorAll('#setxAds .setx-brand .setx-row')].map(r => r.getBoundingClientRect().height))`)) < 150);
    await shot('ads-phone');
    await size(1366, 900);

    /* ---------- New Product → Defaults ---------- */
    await Hm(`showTab('new')`);
    await sleep(300);
    ok('Settings is gone and New Product shows "Defaults" right beside Calculate', !(await ev(visible('#settingsCard'))) && (await ev(`document.getElementById('nGo').nextElementSibling.id`)) === 'cdOpen' && (await ev(visible('#cdOpen'))));
    eq('the form starts from the saved defaults, as before (Target profit margin 22)', await ev(`document.getElementById('n_margin').value`), '22');
    await click('#cdOpen');
    await sleep(400);
    eq('Defaults opens the panel: shown, aria-expanded, the focus on its first field (22, from settings/default)',
      [await ev(visible('#cdDrawer')), await ev(`document.getElementById('cdOpen').getAttribute('aria-expanded')`), await ev('document.activeElement.id'), await ev(`document.getElementById('s_profit').value`)], [true, 'true', 's_profit', '22']);
    ok('…over the page: it sits on the right, full height, with the shade behind', await ev(`(() => { const r = document.getElementById('cdDrawer').getBoundingClientRect(); return r.right >= innerWidth - 1 && r.top <= 0 && r.bottom >= innerHeight - 1 && r.width <= 561; })()`)
      && (await ev(visible('#cdScrim'))));
    await shot('defaults');
    await ev(`document.getElementById('saveSettings').focus()`);
    await key(S, 'Tab', 'Tab', 9);
    ok('Tab stays inside the panel (from the last button back to the first control)', await ev(`document.getElementById('cdDrawer').contains(document.activeElement)`));
    await key(S, 'Escape', 'Escape', 27);
    await sleep(400);
    ok('Esc closes it and gives the focus back to Defaults', !(await ev(visible('#cdDrawer'))) && (await ev('document.activeElement.id')) === 'cdOpen' && (await ev(`document.getElementById('cdOpen').getAttribute('aria-expanded')`)) === 'false');
    await click('#cdOpen');
    await sleep(300);
    await ev(setVal('s_profit', '27'));
    ok('a change says what it means (Calculate uses it now; Save to share it)', /Calculate uses these now/.test(await txt('#setMsg')));
    const sdWrites = () => ev(`window.__FB.writes.filter(p => p === 'settings/default').length`);   // other screens write their own stores meanwhile
    const w1 = await sdWrites();
    await click('#saveSettings');
    await until(`/Saved/.test(document.getElementById('setMsg').textContent)`, 5000, 'saved');
    const sd = await ev(`window.__FB.STORE.get('settings/default')`);
    ok('Save as team default: settings/default, the same keys (profit 27, the rest kept), one write', sd.profit === 27 && sd.tacos === 16 && sd.pm === 1.25 && Array.isArray(sd.cats) && Array.isArray(sd.tiers)
      && ['profit', 'tacos', 'return', 'oh', 'salary', 'ship', 'duty', 'fx', 'factoh', 'pm', 'cats', 'tiers'].every(k => k in sd) && Object.keys(sd).length === 12 && (await sdWrites()) === w1 + 1, sd);
    eq('…"Saved as the team default ✅"', await txt('#setMsg'), 'Saved as the team default ✅');
    await click('#cdReset');
    eq('Reset to defaults: Sellora\'s starting values back in the fields (20, 16 …), nothing written, Save still needed',
      [await ev(`document.getElementById('s_profit').value`), await ev(`document.getElementById('s_tacos').value`), (await sdWrites()) === w1 + 1, /Nothing is saved yet/.test(await txt('#setMsg'))], ['20', '16', true, true]);
    await ev(`window.__FB.deny = ['settings/']`);
    await click('#saveSettings');
    await until(`/Not saved/.test(document.getElementById('setMsg').textContent)`, 5000, 'refused');
    ok('a refused save: "Not saved:" and why, the button usable again', /^Not saved: /.test(await txt('#setMsg')) && !(await ev(`document.getElementById('saveSettings').disabled`)) && (await txt('#saveSettings')) === 'Save as team default');
    await ev(`window.__FB.deny = []`);
    await click('#cdScrim');
    await sleep(400);
    ok('the shade closes it', !(await ev(visible('#cdDrawer'))));
    await size(390, 844, true);
    await click('#cdOpen');
    await sleep(400);
    ok('a phone: the panel takes the whole width, nothing wider than the screen', (await ev(`Math.round(document.getElementById('cdDrawer').getBoundingClientRect().width)`)) === 390 && (await ev('document.documentElement.scrollWidth')) <= 390);
    await shot('defaults-phone');
    await key(S, 'Escape', 'Escape', 27);
    await size(1366, 900);

    eq('no page error; nothing outside this computer asked but the Sales charts\' own libraries (blocked here)', [S.errs, S.blocked.filter(u => !/^https:\/\/cdn\.jsdelivr\.net\/npm\/(gsap|lenis|echarts)@/.test(u))], [[], []]);
  } catch (e) { ok('the admin run finished', false, e.stack || e.message); }
  S.stop();
}

async function limitedRun() {
  console.log('== as an account with Sales only (no Access right, no ad right, no New Product right) ==');
  const S = await start({ out: OUT, docs: Object.assign({}, DOCS, { 'perms/tester@example.com': { admin: false, tabs: ['sales'] } }), backend: q => (q.ai === 'ask' && q.task === 'status' ? { ok: false, reason: 'AI is switched off on this backend' } : undefined) });
  const { ev, Hm, until, txt, click, shot } = S;
  try {
    await S.send('Page.navigate', { url: S.BASE + '/#settings/access' });
    await S.signedIn();
    await until(visible('#settingsCard'), 15000, 'Settings open from the address');
    ok('a link to Access without the right: the section says Access is for admins, the Access screen not there', (await ev(visible('#setxAccessNo'))) && /Access is for admins/.test(await txt('#setxAccessNo')) && !(await ev(visible('#accessCard'))));
    ok('…no Access item in the section menu, nor in the Account menu', !(await ev(visible('#setxNav [data-sec="access"]'))) && (await ev(`document.getElementById('openAccess').hidden`)));
    await shot('noaccess');
    await click('#setxNav [data-sec="ads"]');
    await until(`!!document.getElementById('setxTgtSP')`, 10000, 'the ad targets');
    ok('Brands & ad targets read only: the values shown, the fields disabled, no Save, a note on who may', (await ev(`document.getElementById('setxTgtSP').value`)) === '20' && (await ev(`document.getElementById('setxTgtSP').disabled`))
      && !(await ev(`!!document.querySelector('[data-setx="ads-save"]')`)) && /View only/.test(await txt('#setxAdsBody')));
    await ev(`window.__FB.deny = ['adsSettings']; window.localStorage.setItem('staSettings', JSON.stringify({ SP: { fallbackTgt: 18, fallbackBe: 33 } }))`);
    await Hm('setxAdsLoad(true)');
    await until(`/rule/.test(document.getElementById('setxAdsBody').textContent)`, 5000, 'refused read');
    ok('a refused read: Search Terms\' copy in this browser (18), and why (the adsSettings rule)', (await ev(`document.getElementById('setxTgtSP').value`)) === '18' && /adsSettings rule is not in the live Firebase rules/.test(await txt('#setxAdsBody')));
    await click('#setxNav [data-sec="ai"]');
    await until(`/switched off/.test(document.getElementById('setxAiBody').textContent)`, 10000, 'the AI answer');
    ok('AI when the backend says no: every figure "—" with its reason', (await ev(`document.querySelectorAll('#setxAiBody .setx-na').length`)) === 3 && /AI is switched off on this backend/.test(await txt('#setxAiBody')));
    await shot('ai-none');
    await Hm(`showTab('new')`);
    await sleep(300);
    await click('#cdOpen');
    await sleep(400);
    ok('the Defaults panel without the New Product right: read only (fields disabled, no Save, no Reset, the note)', (await ev(`document.getElementById('cdBody').disabled`)) && !(await ev(visible('#saveSettings'))) && !(await ev(visible('#cdReset')))
      && /View only/.test(await txt('#cdRo')) && (await ev('document.activeElement.id')) === 'cdClose');
    await shot('defaults-readonly');
    eq('no page error; nothing outside this computer asked but the Sales charts\' own libraries (blocked here)', [S.errs, S.blocked.filter(u => !/^https:\/\/cdn\.jsdelivr\.net\/npm\/(gsap|lenis|echarts)@/.test(u))], [[], []]);
  } catch (e) { ok('the limited run finished', false, e.stack || e.message); }
  S.stop();
}

(async () => {
  await adminRun();
  await limitedRun();
  console.log(`\n${pass} passed, ${fail} failed`);
  setTimeout(() => process.exit(fail ? 1 : 0), 400);
})();
