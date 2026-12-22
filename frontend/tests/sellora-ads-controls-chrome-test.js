/* OUR OWN TEST (never touched by the sync): the same controls and the same cards on every Advertising page (UI review,
 * 21 Dec 2026), in a real browser (headless Chrome). The stand-ins are in tests/sellora-ads-harness.js: the page as the
 * Sellora build makes it (the PPC layout on) with a stand-in backend and an in-memory Firebase; every outside address is
 * blocked and nothing is clicked that saves.
 * On each of the 11 Advertising pages (the 10 of the harness and Campaigns), in light and in dark, it checks:
 *   - the brand: ONE drop-down, first in the bar, "Both brands / Ridhi / Cotton Print Club", the same width, height, font,
 *     border and place on every page (Live vs Last Year and Product Performance: a drop-down that presses the page's own
 *     brand buttons, which stay in the page, out of sight);
 *   - the dates: ONE button, second in the bar, the same height, font, border and place on every page with dates; it opens
 *     the page's own date controls (ids as they were); Inventory Guard has no dates, so no button;
 *   - the title: the h1 in one size, weight and spacing, the freshness dot and the ⓘ right after it;
 *   - the cards: one radius (--r-card), one hairline border (--card-line), one shadow (--sh-1), --sx-pad inside (20 px since 22 Dec); a card's
 *     heading 15 px; a tile's label 12 px, not in capitals; its figure 28 px bold;
 * and: the drop-down on Live vs Last Year and Product Performance changes the brand as the page's own buttons do (and the
 * page's saved choice), Live vs Last Year's "By product" hides it (the page hides its brand there), the Deal Calendar's
 * date button follows its mode (Planner, Completed: the weeks; Events, HDA: none), every page at phone width keeps them on
 * screen, and the off switch ('sellora.layout' = 'classic') gives the page's own controls back.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-controls-chrome-test.js */
'use strict';
const { canRun, start, sleep, ADS_PAGES } = require('./sellora-ads-harness.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 700) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

const J = JSON.stringify;
// the 10 pages of the harness and Campaigns (the Advertising menu's 11 tabs)
const PAGES = ADS_PAGES.slice(0, 4).concat([['camp', 'paneCamp', 'Campaigns']], ADS_PAGES.slice(4));
const NO_DATES = ['invguard'];   // Inventory Guard: stock and spend now, no date range to pick
const WORDS = ['Both brands', 'Ridhi', 'Cotton Print Club'];
// the page's own date controls, found inside the pop-up (ids as they were)
const OWN_DATES = { trends: '#tSpan', yoy: '#yoyPeriod', st: '#stWin', camp: '#campsWin', ngram: '#ngWin', plc: '#plcWinSeg', daypart: '#dpPeriod', deals: '#dWeeks', ppch: '#ppchRange' };

const CARDS = '.card, .adx-box, .sta-box, .sd-card, .sd-panel, .yoy-sec, .yoy-evcard, .px-card:not(.px-toolbar), .px-pcard, .px-bcard, .camps-tile, .sta-sum > div, .kpi';
const HEADS = '.ui-card-title, .sta-thead .tt > b, .adh-tt > b, .adx-fold-tt > b, .card.dp-empty > h3, .sd-h2, .kpi .kpiname, .px-chart-t, .px-pc-h > b, .px-bc-h > b';
const LABELS = '.adx-l, .sd-card .lbl, .camps-tile > small, .sta-sum > div > small, .metric .l, .px-bc-nums small, .px-pc-l small';
const FIGS = '.adx-v > b, .sta-big b, .sd-card .val, .px-pc-big, .px-bc-nums b, .metric .v, .camps-tile > b, .sta-sum > div:not(.sta-bline) > b, .plx-big b, .adh-stat > b';

// Everything the checks need from one page, as the browser draws it.
const PROBE = pane => `(() => {
  const P = document.getElementById(${J(pane)});
  const vis = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const px = v => Math.round(parseFloat(v) * 10) / 10;
  const look = (e, keys) => { const s = getComputedStyle(e), o = {}; keys.forEach(k => { o[k] = s[k]; }); return o; };
  const outside = e => !!e.closest('.sx-drawer, .sx-pop, .modal, .px-row2, .px-hbar, [hidden], .hide');
  // the tokens, as this theme gives them
  const t = document.createElement('div');
  t.style.cssText = 'position:absolute;visibility:hidden;border:1px solid var(--card-line);border-radius:var(--r-card);box-shadow:var(--sh-1);color:var(--muted);padding:var(--sx-pad)';
  P.appendChild(t);
  const tok = look(t, ['borderTopColor', 'borderTopLeftRadius', 'boxShadow', 'color']);
  tok.pad = px(getComputedStyle(t).paddingTop);
  t.remove();
  const bar = P.querySelector('.sx-bar') || P.querySelector('.px-toolbar > .px-tb');
  // places are counted from the bar's own edge (the slim bar; Product Performance: its toolbar card)
  const edge = P.querySelector('.sx-bar') || P.querySelector('.px-toolbar');
  const bl = edge ? edge.getBoundingClientRect().left : 0;
  const ctl = bar ? [...bar.querySelectorAll('select, button, input')].filter(e => vis(e) && !outside(e) && !e.closest('.sx-src') && e.getAttribute('aria-hidden') !== 'true') : [];
  const brand = P.querySelector('select.sx-brandsel:not(.hide)');
  const date = bar ? [...bar.querySelectorAll('.sx-date-btn')].find(vis) : null;
  const where = e => { const r = e.getBoundingClientRect(); return { dx: Math.round(r.left - bl), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }; };
  const B = brand ? Object.assign(where(brand), look(brand, ['fontSize', 'fontWeight', 'color', 'backgroundColor', 'borderTopColor', 'borderTopWidth', 'borderTopLeftRadius', 'paddingLeft']),
    { words: [...brand.options].map(o => o.textContent.trim()), value: brand.value, n: P.querySelectorAll('select.sx-brandsel:not(.hide)').length }) : null;
  const D = date ? Object.assign(where(date), look(date, ['fontSize', 'fontWeight', 'color', 'backgroundColor', 'borderTopColor', 'borderTopWidth', 'borderTopLeftRadius']),
    { words: date.textContent.replace(/\\s+/g, ' ').trim() }) : null;
  const h1 = document.getElementById('pageTitle'), hdr = document.querySelector('.main > .topbar .sx-hdr');
  const hr = h1.getBoundingClientRect(), dr = hdr && vis(hdr) ? hdr.getBoundingClientRect() : null;
  const T = Object.assign(look(h1, ['fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'color']), { text: h1.textContent.trim(),
    gap: dr ? Math.round(dr.left - hr.right) : null, mid: dr ? Math.round(Math.abs((dr.top + dr.bottom) / 2 - (hr.top + hr.bottom) / 2)) : null });
  const name = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + '.' + String(e.className).trim().split(/\\s+/).slice(0, 2).join('.');
  // (not the Overview's folded table: it is the open fold's own lower half, drawn flush in its card)
  const cards = [...P.querySelectorAll(${J(CARDS)})].filter(e => vis(e) && !outside(e) && !e.matches('.adx-fold > .xlwrap')).map(e => { const s = getComputedStyle(e);
    const flush = e.matches('.px-flush, .px-clip');
    return { e: name(e), r: s.borderTopLeftRadius, bw: s.borderTopWidth + ' ' + s.borderBottomWidth, bc: s.borderTopColor + ' ' + s.borderBottomColor, sh: s.boxShadow,
      pad: flush ? 'flush' : px(s.paddingTop) + ' ' + px(s.paddingLeft) }; });
  const each = (sel, keys) => [...P.querySelectorAll(sel)].filter(e => vis(e) && !outside(e) && e.textContent.trim()).map(e => Object.assign({ e: name(e) }, look(e, keys)));
  return { tok, ctl: ctl.slice(0, 2).map(e => e === brand ? 'brand' : e === date ? 'date' : name(e)), B, D, T, cards,
    heads: each(${J(HEADS)}, ['fontSize', 'fontWeight']), labels: each(${J(LABELS)}, ['fontSize', 'fontWeight', 'textTransform', 'color']),
    figs: each(${J(FIGS)}, ['fontSize', 'fontWeight']) };
})()`;

// the keys that must be the same on every page (one theme)
const same = (rows, pick) => { const v = rows.map(([tab, x]) => [tab, J(pick(x))]); const first = v[0][1]; const off = v.filter(([, s]) => s !== first); return { ok: !off.length, why: first + ' but ' + off.map(([t, s]) => t + ' ' + s).join(' | ') }; };

let H = null;
(async () => {
  H = await start();
  const { LAYOUT, ev, open, click, key, shot, theme, size, OUT } = H;
  ok('the build has Sellora\'s PPC layout (as people see the pages)', LAYOUT);

  for (const th of ['light', 'dark']) {
    console.log(`== every Advertising page, ${th}: one brand drop-down, one date button, one title, one card ==`);
    await theme(th);
    const all = [];
    for (const [tab, pane, title] of PAGES) {
      await open(tab, 8000);
      await sleep(700);
      await ev('window.scrollTo(0, 0)');
      for (let i = 0; i < 20 && await ev(`document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)`); i++) await sleep(150);
      const p = await ev(PROBE(pane));
      all.push([tab, p]);
      const dates = !NO_DATES.includes(tab);
      ok(`${title} (${th}): one brand drop-down, first in the bar, "${WORDS.join(' / ')}"`, !!p.B && p.B.n === 1 && p.ctl[0] === 'brand' && J(p.B.words) === J(WORDS), { ctl: p.ctl, B: p.B });
      if (dates) ok(`${title} (${th}): one date button, second in the bar, as tall as the drop-down, the same border`, !!p.D && !!p.B && p.ctl[1] === 'date' && p.D.h === p.B.h && p.D.top === p.B.top && p.D.borderTopColor === p.B.borderTopColor && p.D.borderTopLeftRadius === p.B.borderTopLeftRadius, { ctl: p.ctl, D: p.D, B: p.B && [p.B.h, p.B.top, p.B.borderTopColor] });
      else ok(`${title} (${th}): no dates on this page, so no date button`, !p.D, p.D);
      ok(`${title} (${th}): the freshness dot and the ⓘ right after the title, on its middle`, p.T.gap !== null && p.T.gap >= 0 && p.T.gap <= 24 && p.T.mid <= 4, p.T);
      // inside: --sx-pad, the same on every card (16 px in PR 49; 20 px since the 22 Dec review, "a bit more empty space")
      const badCards = p.cards.filter(c => c.r !== p.tok.borderTopLeftRadius || c.bw !== '1px 1px' || c.bc !== p.tok.borderTopColor + ' ' + p.tok.borderTopColor || c.sh !== p.tok.boxShadow || (c.pad !== 'flush' && c.pad !== p.tok.pad + ' ' + p.tok.pad));
      ok(`${title} (${th}): ${p.cards.length} cards, every one: radius ${p.tok.borderTopLeftRadius}, a 1 px --card-line border, --sh-1, ${p.tok.pad} px inside (--sx-pad)`, p.cards.length > 0 && p.tok.pad === 20 && !badCards.length, badCards.slice(0, 4));
      const badH = p.heads.filter(x => x.fontSize !== '15px');
      ok(`${title} (${th}): ${p.heads.length} card headings, all 15 px`, !badH.length, badH.slice(0, 4));
      const badL = p.labels.filter(x => x.fontSize !== '12px' || x.fontWeight !== '600' || x.textTransform !== 'none' || x.color !== p.tok.color);
      const badF = p.figs.filter(x => x.fontSize !== '28px' || x.fontWeight !== '700');
      ok(`${title} (${th}): ${p.labels.length} tile labels 12 px, muted, not in capitals; ${p.figs.length} figures 28 px bold`, !badL.length && !badF.length, badL.slice(0, 3).concat(badF.slice(0, 3)));
      if (th === 'light' && ['trends', 'ppcn', 'yoy', 'camp', 'deals', 'ppch'].includes(tab)) await shot(`controls-${tab}-${th}`);
    }
    const withB = all.filter(([, p]) => p.B), withD = all.filter(([, p]) => p.D);
    const sb = same(withB, p => [p.B.dx, p.B.w, p.B.h, p.B.fontSize, p.B.fontWeight, p.B.color, p.B.backgroundColor, p.B.borderTopColor, p.B.borderTopWidth, p.B.borderTopLeftRadius, p.B.paddingLeft]);
    ok(`${th}: the brand drop-down is the same on all ${withB.length} pages — place, width, height, font, colours, border`, withB.length === PAGES.length && sb.ok, sb.why);
    const sd = same(withD, p => [p.D.dx, p.D.h, p.D.fontSize, p.D.fontWeight, p.D.color, p.D.backgroundColor, p.D.borderTopColor, p.D.borderTopWidth, p.D.borderTopLeftRadius]);
    ok(`${th}: the date button is the same on all ${withD.length} pages with dates — place, height, font, colours, border`, withD.length === PAGES.length - NO_DATES.length && sd.ok, sd.why);
    const st = same(all, p => [p.T.fontSize, p.T.fontWeight, p.T.letterSpacing, p.T.lineHeight, p.T.color]);
    ok(`${th}: the title is the same on every page — size, weight, letter spacing, colour`, st.ok, st.why);
  }
  await theme('light');

  console.log('== the date button opens the page\'s own date controls ==');
  for (const [tab, pane, title] of PAGES) {
    if (NO_DATES.includes(tab)) continue;
    await open(tab, 8000);
    if (tab === 'ppcn') {
      await click('#panePpcn .sx-pxd');
      await sleep(300);
      ok(`${title}: the date button opens the page's own date row (its period buttons)`, await ev(`document.getElementById('panePpcn').classList.contains('sx-pxd-open') && !!document.querySelector('#panePpcn .px-hbar').getClientRects().length`));
      await key('Escape');
      await sleep(250);
      ok(`${title}: Esc closes it`, !(await ev(`document.getElementById('panePpcn').classList.contains('sx-pxd-open')`)));
      continue;
    }
    await click(`#${pane} .sx-bar .sx-date-btn`);
    await sleep(250);
    const pop = await ev(`(() => { const p = document.querySelector('#${pane} .sx-date-pop'); return p && !p.hidden && { own: !!p.querySelector(${J(OWN_DATES[tab])}), exp: document.querySelector('#${pane} .sx-bar .sx-date-btn').getAttribute('aria-expanded') }; })()`);
    ok(`${title}: the date button opens its pop-up, with the page's own ${OWN_DATES[tab]} in it`, !!pop && pop.own && pop.exp === 'true', pop);
    await key('Escape');
    await sleep(200);
    ok(`${title}: Esc closes it`, await ev(`document.querySelector('#${pane} .sx-date-pop').hidden`));
  }

  console.log('== Live vs Last Year and Product Performance: the drop-down presses the page\'s own brand buttons ==');
  await open('yoy', 8000);
  const pickYoy = async v => { await ev(`(() => { const s = document.querySelector('#paneYoy select.sx-brandsel'); s.value = ${J(v)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`); await sleep(500); };
  await pickYoy('SP');
  const y1 = await ev(`({ on: (document.querySelector('#yoyBrand button.on') || {}).dataset.ch, saved: localStorage.getItem('yoy.brand'), sel: document.querySelector('#paneYoy select.sx-brandsel').value })`);
  ok('Live vs Last Year: "Ridhi" in the drop-down presses the page\'s Ridhi button (and keeps the choice, as the button does)', y1.on === 'SP' && y1.saved === 'SP' && y1.sel === 'SP', y1);
  await ev(`document.querySelector('#yoyBrand button[data-ch="CPC"]').click()`);
  await sleep(400);
  ok('…and the page\'s own button moves the drop-down with it', await ev(`document.querySelector('#paneYoy select.sx-brandsel').value === 'CPC'`));
  await pickYoy('ALL');
  ok('…back to both brands', await ev(`document.querySelector('#yoyBrand button.on').dataset.ch === 'ALL'`));
  await ev(`document.querySelector('#yoyPeriod button[data-p="products"]').click()`);
  await sleep(600);
  ok('Live vs Last Year, "By product": no brand drop-down (the page has no brand there)', await ev(`(() => { const s = document.querySelector('#paneYoy select.sx-brandsel'); return !s.getClientRects().length; })()`));
  await ev(`document.querySelector('#yoyPeriod button[data-p="day"]').click()`);
  await sleep(600);
  ok('…"Today": the drop-down is back', await ev(`!!document.querySelector('#paneYoy select.sx-brandsel').getClientRects().length`));

  await open('ppcn', 8000);
  await ev(`(() => { const s = document.querySelector('#panePpcn select.sx-pxbrand'); s.value = 'CPC'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(900);
  const p1 = await ev(`({ sel: (document.querySelector('#panePpcn select.sx-pxbrand') || {}).value, n: document.querySelectorAll('#panePpcn select.sx-pxbrand').length,
    on: ([...document.querySelectorAll('#panePpcn [data-pxbrand]')].find(b => b.getAttribute('aria-pressed') === 'true') || { getAttribute: () => null }).getAttribute('data-pxbrand') })`);
  ok('Product Performance: "Cotton Print Club" in the drop-down presses the page\'s CPC button; the page draws itself again and the drop-down comes back with it, once', p1.sel === 'CPC' && p1.n === 1 && p1.on === 'CPC', p1);
  await ev(`(() => { const s = document.querySelector('#panePpcn select.sx-pxbrand'); s.value = 'ALL'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await sleep(900);
  ok('…back to both brands', await ev(`document.querySelector('#panePpcn select.sx-pxbrand').value === 'ALL'`));

  console.log('== Deal Calendar: the date button follows the mode ==');
  await open('deals', 8000);
  const dealDate = () => ev(`(() => { const b = document.querySelector('#paneDeals .sx-bar .sx-date-btn'); return b && b.getClientRects().length ? b.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
  ok('Planner: the weeks ahead', /weeks/.test(await dealDate() || ''), await dealDate());
  for (const [id, has] of [['dModeEvents', false], ['dModeDone', true], ['dModeHda', false], ['dModePlan', true]]) {
    await ev(`document.getElementById(${J(id)}).click()`);
    await sleep(500);
    const w = await dealDate();
    ok(`${id.slice(5)}: ${has ? 'the date button, with that mode\'s own weeks' : 'no date button (this mode has no weeks to pick)'}`, has ? !!w : w === null, w);
  }

  console.log('== phone width: the drop-down and the date button on screen, nothing past the window ==');
  await size(390, 844, true);
  for (const [tab, pane, title] of PAGES) {
    await open(tab, 8000);
    await sleep(400);
    const m = await ev(`(() => { const W = document.documentElement.clientWidth, P = document.getElementById(${J(pane)});
      const r = e => e && e.getClientRects().length ? e.getBoundingClientRect() : null;
      const b = r(P.querySelector('select.sx-brandsel:not(.hide)')), d = r([...P.querySelectorAll('.sx-date-btn')].find(e => e.getClientRects().length));
      return { W, wide: document.documentElement.scrollWidth - W, b: b && [Math.round(b.left), Math.round(b.right)], d: d && [Math.round(d.left), Math.round(d.right)] }; })()`);
    const inW = x => !!x && x[0] >= 0 && x[1] <= m.W;
    ok(`${title} at 390 px: the drop-down${NO_DATES.includes(tab) ? '' : ' and the date button'} on screen, the page no wider than the window`, m.wide <= 1 && inW(m.b) && (NO_DATES.includes(tab) || inW(m.d)), m);
    if (['ppcn', 'st'].includes(tab)) await shot(`controls-${tab}-390`);
  }
  await size(1440, 900);

  console.log('== the off switch ==');
  await ev(`localStorage.setItem('sellora.layout', 'classic')`);
  await H.send('Page.reload');
  await H.signedIn();
  await open('yoy', 6000);
  const off = await ev(`({ on: document.documentElement.classList.contains('sx-on'), proxy: document.querySelectorAll('select.sx-brandsel:not(#tBrand):not(#dBrand):not(.sta-brandsel):not(#ppchBrand)').length, own: !!document.querySelector('#yoyBrand').getClientRects().length && document.querySelector('#yoyBrand').getAttribute('aria-hidden') !== 'true' })`);
  ok('with \'sellora.layout\' = \'classic\': no layout, no added drop-down, the page\'s own brand buttons on screen', !off.on && off.proxy === 0 && off.own, off);
  await ev(`localStorage.removeItem('sellora.layout')`);
  console.log('  (screenshots in ' + OUT + ')');

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
