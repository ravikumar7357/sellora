/* OUR OWN TEST (never touched by the sync): the calmer look of the 10 Advertising pages (UI 1, 17 Dec 2026), in a real browser
 * (headless Chrome), with real key presses. The stand-ins are in tests/sellora-ads-harness.js: the page as the Sellora build
 * makes it (the PPC layout on, as people see it) WITHOUT the backend switch, served on 127.0.0.1 with a stand-in backend
 * (made-up ads caches for Ridhi and CPC) and an in-memory Firebase. Every outside address is blocked: nothing goes to Amazon,
 * Supabase, Firebase, Claude, mail or any other site. Nothing is clicked that saves.
 * What it checks, on each of the 10 pages (Overview, Product Performance, Live vs Last Year, Search Term Analysis, N-Gram
 * Analysis, Placement, Dayparting, Inventory Guard, Deal Calendar, PPC History):
 *   - no visible text under 12 px, and every text at least 4.5:1 against what is behind it (3:1 for large text), in light;
 *   - no glow circle on a card or tile; a tile's own colour only as a 3 px top band and a faint wash (UI review, 22 Dec 2026:
 *     "a bit more colours" — it was "the cards plain" in UI 1);
 * and: Overview's six tiles in one row and four more under More (23 Dec 2026; ten in two rows of five before), each sparkline in its tile's colour (one colour, --brand, until 22 Dec), the
 * room at the top (the breadcrumb off the top edge, the slim bar 16 px or more below the top bar), the change badges coloured good or bad
 * (spend grey), Money at stake in one look on the Overview and Search Term Analysis, the keyboard shortcuts ("/", "f", "?",
 * Esc, never while typing), and the off switch ('sellora.layout' = 'classic') still gives the old page.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 * Screenshots: ADS_SHOTS=<dir>, else <OS temp>/sellora-ads-chrome.   CHROME=<path> for another browser.
 *   node tests/sellora-ads-look-chrome-test.js */
'use strict';
process.env.SELLORA_CLOCK_MONTH = '1';   // on the 1st of a month "This month" is rightly off ("from tomorrow"): this suite starts on the 2nd then
const { canRun, start, sleep, ADS_PAGES } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 600) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

let H = null;
(async () => {
  H = await start();
  const { LAYOUT, LOG, errs, blocked, ev, open, measure, key, click, shot, OUT } = H;
  const fmt = l => l.slice(0, 6).map(x => `${x.sel} "${x.text}" ${x.size}px ${x.ratio != null ? x.ratio + ':1' : ''} (${x.color} on ${x.bg})`).join(' | ');

  console.log('== every page: no text under 12 px, every text 4.5:1, plain cards ==');
  ok('the build has Sellora\'s PPC layout (as people see the pages)', LAYOUT);
  for (const [tab, pane, title] of ADS_PAGES) {
    await open(tab, 8000);
    await sleep(900);
    // the tiles rise in (a short fade) once the page has drawn: measure the colours after it ends, not half-faded
    for (let i = 0; i < 20 && await ev(`document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)`); i++) await sleep(150);
    ok(`${title}: on screen, the layout on (sx-on, sx-ads)`, await ev(`document.documentElement.classList.contains('sx-on') && document.body.classList.contains('sx-ads') && !document.getElementById('${pane}').classList.contains('hide')`));
    const m = await measure('#' + pane);
    const small = m.filter(x => x.size < 12), low = m.filter(x => x.ratio != null && x.ratio < x.need);
    ok(`${title}: ${m.length} pieces of text read, none under 12 px`, m.length > 5 && !small.length, fmt(small));
    ok(`${title}: every one at least 4.5:1 against its background (3:1 when large)`, !low.length, fmt(low));
    const glow = await ev(`[...document.querySelectorAll('#${pane} *')].filter(e => e.getClientRects().length).flatMap(e => [null, '::after', '::before'].map(p => [e, p, getComputedStyle(e, p)]))
      .filter(([e, p, s]) => !(p && (s.display === 'none' || s.content === 'none')))
      // a tile's colour (22 Dec): its first layer the 3 px band, the next a wash that ends in the card's own colour
      .filter(([e, p, s]) => /radial-gradient/.test(s.backgroundImage) || (/linear-gradient/.test(s.backgroundImage) && !/repeating/.test(s.backgroundImage) && e.matches('.adx-box, .sta-box, .sd-card, .px-pcard, .px-bcard, .kpi, .yoy-sec, .adh-stat')
        && !(p === null && /^100% 3px,/.test(s.backgroundSize) && (s.backgroundImage.match(/linear-gradient/g) || []).length === 2)))
      .map(([e, p]) => e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0] + (p || '')).slice(0, 8)`);
    ok(`${title}: no glow circle on a tile or card; a tile's colour only as its 3 px band and a faint wash`, !glow.length, glow.join(', '));
    await shot('look-' + tab, true);
  }

  console.log('== Overview: tiles, sparklines, change badges, Potential Budget Recovery ==');
  await open('trends', 8000);
  await sleep(800);
  const tiles = await ev(`(() => { const all = [...document.querySelectorAll('#tBoxes .adx-box')], b = all.filter(x => x.getClientRects().length); const tops = b.map(x => Math.round(x.getBoundingClientRect().top)); const first = tops.filter(t => t === tops[0]).length;
    const v = getComputedStyle(document.querySelector('#tBoxes .adx-v>b')), l = getComputedStyle(document.querySelector('#tBoxes .adx-l'));
    return { all: all.length, n: b.length, first, rows: new Set(tops).size, big: parseFloat(v.fontSize), weight: Number(v.fontWeight), label: parseFloat(l.fontSize) }; })()`);
  ok('six tiles in one row; four more under More', tiles.all === 10 && tiles.n === 6 && tiles.first === 6 && tiles.rows === 1, JSON.stringify(tiles));
  ok('…each a 13 px label and a number about 28 px, bold', tiles.label === 13 && tiles.big >= 26 && tiles.big <= 30 && tiles.weight >= 600, JSON.stringify(tiles));
  // each sparkline in its tile's own colour (--c), as its 3 px band (22 Dec 2026, "a bit more colours")
  const sp = await ev(`[...document.querySelectorAll('#tBoxes .adx-box')].map(b => { const probe = document.createElement('i'); probe.style.color = 'var(--c)'; b.appendChild(probe); const want = getComputedStyle(probe).color; probe.remove();
    const s = getComputedStyle(b); return { k: b.dataset.k || 'sessions', want, band: /^100% 3px,/.test(s.backgroundSize) && s.backgroundImage.startsWith('linear-gradient(' + want + ', ' + want + ')'), got: [...new Set([...b.querySelectorAll('.adx-spark path:not(.adx-a)')].map(p => getComputedStyle(p).stroke))] }; })`);
  ok('each tile wears its own colour: a 3 px band on top and its sparkline in that colour — ten tiles, ten colours', sp.length === 10 && new Set(sp.map(x => x.want)).size === 10 && sp.every(x => x.band && x.got.length <= 1 && (!x.got.length || x.got[0] === x.want)), JSON.stringify(sp.filter(x => !x.band || x.got[0] !== x.want).slice(0, 3)));
  const PILLS = `[...document.querySelectorAll('#tBoxes .adx-box')].map(b => { const p = b.querySelector('.pk-chg'); return { k: b.dataset.k || 'sessions', t: p ? p.textContent : '', c: p ? p.className : '' }; })`;
  let pills = await ev(PILLS);
  const pillOf = k => pills.find(p => p.k === k) || {};
  ok('change badges: Spend is grey (neither good nor bad)', /pk-chg-(neutral|flat)/.test(pillOf('spend').c), JSON.stringify(pillOf('spend')));
  const lessIsGood = k => { const p = pillOf(k); return !p.t || (/▼/.test(p.t) ? /pk-chg-good/.test(p.c) : /▲/.test(p.t) ? /pk-chg-bad/.test(p.c) : true); };
  // yesterday's ACoS is not final (25 Dec 2026): too high until its sales are in, so its change says nothing good or bad yet
  ok('…TACoS: down is good (green), up is bad (red); yesterday\'s ACoS is not final, so its change is grey', lessIsGood('tacos') && /pk-chg-(neutral|flat)/.test(pillOf('acos').c), JSON.stringify([pillOf('acos'), pillOf('tacos')]));
  ok('…Sales and Orders: up is good, down is bad', ['sales', 'orders'].every(k => { const p = pillOf(k); return !p.t || (/▲/.test(p.t) ? /pk-chg-good/.test(p.c) : /▼/.test(p.t) ? /pk-chg-bad/.test(p.c) : true); }), JSON.stringify([pillOf('sales'), pillOf('orders')]));
  await H.Hm(`tRangePick('13w')`);   // the page opens on Yesterday (22 Dec 2026): a large value needs a longer range
  pills = await ev(PILLS);
  ok('…over 13 weeks ACoS has its colours too: down is good (green), up is bad (red)', ['acos', 'tacos'].every(lessIsGood) && !/pk-chg-neutral/.test(pillOf('acos').c), JSON.stringify([pillOf('acos'), pillOf('tacos')]));
  const big = await ev(`(() => { const s = document.querySelector('#tBoxes [data-k="sales"] .adx-v>b'); const sh = s.querySelector('.pk-short'); return { t: s.textContent, tip: sh ? sh.title : '', v: Number(s.dataset.v) }; })()`);
  ok('large values short on a tile ("$856k"), the exact figure in its tip', /^\$[\d.]+[kMB]$/.test(big.t) && big.tip === '$' + Math.round(big.v).toLocaleString('en-US'), JSON.stringify(big));
  const stakeOv = await ev(`(() => { const c = document.querySelector('#tStake .pk-stake-chip'); return c ? { t: c.textContent, bg: getComputedStyle(c).backgroundColor, h: Math.round(c.getBoundingClientRect().height), tip: c.title } : null; })()`);
  ok('Potential Budget Recovery on the Overview: one big number and a small chip ("+ $X to confirm"), what it is in its tip', stakeOv && /^\+ \$[\d,.kM]+ to confirm$/.test(stakeOv.t) && /To confirm/.test(stakeOv.tip), JSON.stringify(stakeOv));

  // what the page itself writes as it loads (its own audit and history records) goes to the in-memory stand-in; from here on,
  // nothing may be written at all
  const writes0 = await ev('window.__FB.writes.filter(p => !/^(history[/](lsync_state|adstoday|tasknames)$|bsrweeks[/])/.test(p)).length');   // not what the page keeps by itself on a timer, in the middle of this check: the Listing sync's record (core/auth.js), Today's list, the Action Tracker's names list, the daily BSR snapshot (30 seconds after opening)
  console.log('== Search Term Analysis: Potential Budget Recovery in the same look; the keyboard ==');
  await open('st', 8000);
  await sleep(800);
  const stakeSt = await ev(`(() => { const c = document.querySelector('#stParts .pk-stake-chip'); return c ? { t: c.textContent, bg: getComputedStyle(c).backgroundColor } : null; })()`);
  ok('Potential Budget Recovery on Search Term Analysis: the same chip, the same colours', stakeSt && stakeOv && /to confirm/.test(stakeSt.t) && stakeSt.bg === stakeOv.bg, JSON.stringify([stakeSt, stakeOv]));
  await ev(`document.activeElement && document.activeElement.blur && document.activeElement.blur()`);
  await key('/');
  ok('"/" puts the cursor in the page\'s search', (await ev('document.activeElement && document.activeElement.id')) === 'stFilter', await ev('document.activeElement && document.activeElement.id'));
  await key('f');
  ok('…typing "f" in the search types it, and opens nothing', !(await ev(`document.documentElement.classList.contains('sx-dr-open')`)) && /f$/.test(await ev(`document.getElementById('stFilter').value`)), await ev(`document.getElementById('stFilter').value`));
  await ev(`(() => { const f = document.getElementById('stFilter'); f.value = ''; f.dispatchEvent(new Event('input', { bubbles: true })); f.blur(); })()`);
  await sleep(300);
  await key('f');
  ok('"f" opens the Filters drawer', await ev(`document.documentElement.classList.contains('sx-dr-open') && !document.querySelector('#paneSt .sx-dr-filters').hidden`));
  await key('Escape');
  ok('…Esc closes it', !(await ev(`document.documentElement.classList.contains('sx-dr-open')`)));
  await key('?');
  ok('"?" shows the list of shortcuts', await ev(`(() => { const k = document.querySelector('.sx-keys'); return !!k && !k.hidden && /Search this page/.test(k.textContent) && /Open the filters/.test(k.textContent); })()`));
  await shot('look-keys');
  await key('Escape');
  ok('…Esc closes it', await ev(`document.querySelector('.sx-keys').hidden`));

  console.log('== nothing saved, nothing outside, the off switch ==');
  ok('the shortcuts and the checks wrote nothing (Firebase stand-in)', (await ev('window.__FB.writes.filter(p => !/^(history[/](lsync_state|adstoday|tasknames)$|bsrweeks[/])/.test(p)).length')) === writes0, await ev('JSON.stringify(window.__FB.writes)'));
  ok('the backend was only read (no POST, no apply, no save)', LOG.every(l => l.method === 'GET' && !/apply|save|upload|send/i.test(JSON.stringify(l.q))), JSON.stringify(LOG.filter(l => l.method !== 'GET').slice(0, 3)));
  console.log(`  (${blocked.length} outside address${blocked.length === 1 ? '' : 'es'} asked for and blocked)`);
  console.log('== the header: a real page title, the dot in words, smaller once scrolled, one-row bar (UI review 3, 4, 9, 14) ==');
  await open('trends', 8000);
  // (grey, "Checking", while anything newer is on its way; its colour and words once everything asked for has been answered)
  for (let i = 0; i < 40 && await ev(`(document.querySelector('.sx-dot-txt') || {}).textContent === 'Checking'`); i++) await sleep(250);
  const hd = await ev(`(() => { const t = document.getElementById('pageTitle'), c = document.getElementById('pageCrumb'), d = document.querySelector('.sx-dot-btn'), x = d && d.querySelector('.sx-dot-txt');
    return { tag: t.tagName, size: parseFloat(getComputedStyle(t).fontSize), weight: Number(getComputedStyle(t).fontWeight), crumb: parseFloat(getComputedStyle(c).fontSize), dot: x && x.getClientRects().length ? x.textContent : '',
      days: (y => (y && y.getClientRects().length ? y.textContent : ''))(d && d.querySelector('.sx-dot-days')) }; })()`);
  ok('the page title is an h1, about 29 px and bold; the breadcrumb 14 px', hd.tag === 'H1' && hd.size >= 28 && hd.size <= 30 && hd.weight >= 700 && hd.crumb === 14, JSON.stringify(hd));
  ok('…the freshness dot says its level in words beside it, and the last day of the sales and of the ads', /^Data is (fresh|getting old|old)$/.test(hd.dot) && /^sales to \d+ \w{3}, ads to \d+ \w{3}$/.test(hd.days), JSON.stringify(hd));
  // more room at the top (UI review, 22 Dec 2026: "keep more space on the upside"): the breadcrumb off the top edge, the slim bar
  // well below the top bar, and the page's first card well below the bar
  const room = await ev(`(() => { window.scrollTo(0, 0); const r = s => document.querySelector(s).getBoundingClientRect();
    const tb = r('#appView .main > .topbar'), c = r('#pageCrumb'), bar = r('#paneTrends .sx-bar'), next = r('#tBoxes');
    return { crumbTop: Math.round(c.top - tb.top), topbar: Math.round(tb.height), barGap: Math.round(bar.top - tb.bottom), under: Math.round(next.top - bar.bottom) }; })()`);
  ok('…room at the top: the breadcrumb 14 px or more off the top edge, the top bar 88 px or more, the bar 16 px or more below it, the first card 16–28 px below the bar', room.crumbTop >= 14 && room.topbar >= 88 && room.barGap >= 16 && room.under >= 16 && room.under <= 28, JSON.stringify(room));
  const topH = () => ev(`Math.round(document.querySelector('#appView .main > .topbar').getBoundingClientRect().height)`);
  const h0 = await topH();
  await ev('window.scrollTo(0, 600)');
  await sleep(500);
  const h1 = await topH();
  ok('…scrolled, the header turns compact (html.sx-scrolled, a shorter top bar)', (await ev(`document.documentElement.classList.contains('sx-scrolled')`)) && h1 < h0, JSON.stringify([h0, h1]));
  await ev('window.scrollTo(0, 0)');
  await sleep(500);
  ok('…back at the top, full size again', !(await ev(`document.documentElement.classList.contains('sx-scrolled')`)) && (await topH()) === h0);
  await H.size(1180, 900);
  await open('invguard', 8000);
  const igRows = await ev(`(() => { const b = document.querySelector('#paneInvguard .sx-bar'); return b ? new Set([...b.querySelectorAll('.sx-bar-l > *, .sx-bar-r > *')].filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return Math.round((r.top + r.height / 2) / 12); })).size : 0; })()`);
  ok('Inventory Guard: its bar keeps to one row on a narrower window', igRows === 1, igRows);
  await H.size(1440, 900);

  ok('no error on any page', !errs.length, errs.slice(0, 4).join(' | '));
  // after the "wrote nothing" check: the listing sync's heartbeat (history/lsync_state) writes on a timer, and these pages take a few seconds
  console.log('== Data notes: developer notes and Demo data for an admin only (UI review, 21 Dec 2026) ==');
  const devNote = () => ev(`/adPortfolios|from the backend|side run/.test(document.querySelector('main').innerText)`);
  const asAdmin = on => ev(`Object.defineProperty(window, '__sxAdmin', { configurable: true, value: () => ${on ? 'true' : 'false'} }); document.body.classList.toggle('sx-test-tick'); true`);
  {
    const seen = sel => ev(`[...document.querySelectorAll(${JSON.stringify(sel)})].some(e => e.getClientRects().length > 0)`);
    const demoSeen = () => ev(`[...document.querySelectorAll('button')].some(b => /^Demo data$/.test(b.textContent.trim()) && b.getClientRects().length > 0)`);
    await open('daypart', 8000);
    await sleep(600);
    // Data notes is an item of the ⋯ menu since 22 Dec 2026 (cleaner pages: one row of filters)
    ok('an admin (the test account): no "Data notes" button in Dayparting\'s bar itself', !(await seen('#paneDaypart .sx-bar .sx-notes-btn')));
    await click('#paneDaypart .sx-more-btn');
    ok('…it is in the ⋯ menu, the last of it', await seen('#paneDaypart .sx-menu .sx-notes-btn') && await ev(`document.querySelector('#paneDaypart .sx-menu').lastElementChild.matches('.sx-notes-btn')`));
    ok('…and no Demo data button in the bar itself', !(await seen('#paneDaypart .sx-bar-r > #dpDemoBtn')) && !(await demoSeen()));
    await click('#paneDaypart .sx-notes-btn');
    ok('…its pop-up holds the Demo data button', await ev(`(() => { const p = document.querySelector('#paneDaypart .sx-notes-pop'); return !!p && !p.hidden && [...p.querySelectorAll('button')].some(b => /Demo data/.test(b.textContent) && b.getClientRects().length > 0); })()`));
    await key('Escape');
    await asAdmin(false);
    await sleep(400);
    await click('#paneDaypart .sx-more-btn');
    ok('not an admin: no "Data notes" in the menu', await seen('#paneDaypart .sx-menu') && !(await seen('.sx-notes-btn')));
    await key('Escape');
    ok('…no Demo data button anywhere on Dayparting', !(await demoSeen()));
    await ev(`(() => { const p = document.createElement('div'); p.className = 'sta-smallline'; p.id = 'sxTestNote'; p.textContent = 'Small terms: $8 — needs per-campaign clicks from the backend.'; document.querySelector('#paneDaypart').appendChild(p); return true; })()`);
    ok('…no developer note (Search Term Analysis\'s small-terms paragraph, hidden wherever it is drawn)', !(await seen('#sxTestNote')) && !(await devNote()));
    await ev(`document.getElementById('sxTestNote').remove(), true`);
    await open('invguard', 8000);
    await sleep(600);
    ok('…no Demo data button on Inventory Guard', !(await demoSeen()));
    await asAdmin(true);
    await sleep(400);
    await click('#paneInvguard .sx-more-btn');
    ok('an admin again: "Data notes" is back in the menu (ME read on every pass)', await seen('#paneInvguard .sx-menu .sx-notes-btn'));
    await key('Escape');
  }

  // Campaigns: its developer notes
  await asAdmin(false);
  await open('camp', 8000);
  await sleep(800);
  ok('not an admin: no developer note on Campaigns (the backend\'s adPortfolios, a side run)', !(await devNote()), await ev(`(document.querySelector('#campsMsg') || {}).innerText`));
  await asAdmin(true);
  await sleep(400);
  ok('an admin: Campaigns\' Data notes holds the portfolio note', await ev(`(() => { const p = document.querySelector('#paneCamp .sx-notes-pop'); return !document.querySelector('#paneCamp .camps-note') || (!!p && /Portfolios/.test(p.textContent)); })()`));
  await ev(`localStorage.setItem('sellora.layout', 'classic')`);
  await H.send('Page.reload');
  await H.signedIn();
  await sleep(600);
  ok('the off switch: with \'sellora.layout\' = \'classic\' the layout and its look are off', !(await ev(`document.documentElement.classList.contains('sx-on')`)));
  await ev(`localStorage.removeItem('sellora.layout')`);
  console.log('  (screenshots in ' + OUT + ')');

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
