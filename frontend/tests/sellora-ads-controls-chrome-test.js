/* OUR OWN TEST (never touched by the sync): the same controls and the same cards on every Advertising page (UI review,
 * 21 Dec 2026), in a real browser (headless Chrome). The stand-ins are in tests/sellora-ads-harness.js: the page as the
 * Sellora build makes it (the PPC layout on) with a stand-in backend and an in-memory Firebase; every outside address is
 * blocked and nothing is clicked that saves.
 * On each of the 12 Advertising pages (the 11 of the harness and Campaigns), in light and in dark, it checks:
 *   - the brand: ONE switch, first in the bar, "Both | Ridhi | CPC" in one pill (23 Dec 2026; a drop-down before), the same size, font,
 *     colours and place on every page; it sets the drop-down behind it, or presses the page's own brand buttons (Live vs Last Year,
 *     Product Performance), which stay in the page, out of sight;
 *   - the dates (22 Dec 2026): BUTTONS in one row under the filters, in the same place, height, font and colours on every page with
 *     dates, over the page's own date controls (ids as they were); the one picked in solid blue; the less used ranges behind one More
 *     button; beside them the days on screen in words. Inventory Guard has no dates, so no row;
 *   - the title: the h1 in one size, weight and spacing, the freshness dot and the ⓘ right after it;
 *   - the cards: one radius (--r-card), one hairline border (--card-line), one shadow (--sh-1), --sx-pad inside (20 px since 22 Dec); a card's
 *     heading 15 px; a tile's label 12 px, not in capitals; its figure 28 px bold;
 * and: the switch on Live vs Last Year and Product Performance changes the brand as the page's own buttons do (and the
 * page's saved choice), Live vs Last Year's "By product" hides it (the page hides its brand there), the Deal Calendar's
 * dates follow its mode (Planner, Completed: the weeks; Events, HDA: none), a drop-down of ranges shown as buttons works as the
 * drop-down did (PPC History, Deal Calendar), no date button is cut off, covered or past the window at any width from 1440 to
 * 390 px, also with the developer setting on (a zoomed-in browser is a narrower window: 22 Dec 2026, N-Gram's list of ranges ran
 * off the screen), and the off switch ('sellora.layout' = 'classic') gives the page's own controls back.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0 — except in CI (CI=true), where it is required.
 *   node tests/sellora-ads-controls-chrome-test.js */
'use strict';
process.env.SELLORA_CLOCK_MONTH = '1';   // on the 1st of a month "This month" is rightly off ("from tomorrow"): this suite starts on the 2nd then
const { canRun, start, sleep, ADS_PAGES, CACHE, TODAY, YEST, add } = require('./sellora-ads-harness.js');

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
// the 12 pages of the harness and Campaigns (the Advertising menu's tabs but PPC & Organic and Budgets)
const PAGES = ADS_PAGES.slice(0, 4).concat([['camp', 'paneCamp', 'Campaigns']], ADS_PAGES.slice(4));
const NO_DATES = ['invguard', 'today'];   // Inventory Guard: stock and spend now; Today: its suggestions' own 30 days. No date range to pick
const NO_WORDS = ['deals'];      // the Deal Calendar's weeks ahead: its buttons say how many, its columns which
const NOTHING_READ = ['yoy', 'daypart'];   // the harness has no hourly figures for these two: no figures, so no days may be claimed
const WORDS = ['Both', 'Ridhi', 'CPC'], NAMES = ['Both brands', 'Ridhi', 'Cotton Print Club'];   // on the pill; in each button's tip
// the page's own date controls, found inside the row (ids as they were)
const OWN_DATES = { trends: '#tSpan', yoy: '#yoyPeriod', st: '#stWin', camp: '#campsWin', cbuild: '#cbWin', ngram: '#ngWin', plc: '#plcWinSeg', daypart: '#dpPeriod', deals: '#dWeeks', ppch: '#ppchRange' };

const CARDS = '.card, .adx-box, .sta-box, .sd-card, .sd-panel, .yoy-sec, .yoy-evcard, .px-card:not(.px-toolbar), .camps-tile, .sta-sum > div, .kpi';
const HEADS = '.ui-card-title, .sta-thead .tt > b, .adh-tt > b, .adx-fold-tt > b, .card.dp-empty > h3, .sd-h2, .kpi .kpiname, .px-chart-t';
const LABELS = '.adx-l, .sd-card .lbl, .camps-tile > small, .sta-sum > div > small, .metric .l';
const FIGS = '.adx-v > b, .sta-big b, .sd-card .val, .metric .v, .camps-tile > b, .sta-sum > div:not(.sta-bline) > b, .plx-big b, .adh-stat > b';

// Everything the checks need from one page, as the browser draws it.
const PROBE = pane => `(() => {
  const P = document.getElementById(${J(pane)});
  const vis = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const px = v => Math.round(parseFloat(v) * 10) / 10;
  const look = (e, keys) => { const s = getComputedStyle(e), o = {}; keys.forEach(k => { o[k] = s[k]; }); return o; };
  const outside = e => !!e.closest('.sx-drawer, .sx-pop, .modal, .px-row2, .px-hbar, .px-toolbar > .sx-dates, [hidden], .hide');
  // the tokens, as this theme gives them
  const t = document.createElement('div');
  t.style.cssText = 'position:absolute;visibility:hidden;border:1px solid var(--card-line);border-radius:var(--r-card);box-shadow:var(--sh-1);color:var(--muted);padding:var(--sx-pad)';
  P.appendChild(t);
  const tok = look(t, ['borderTopColor', 'borderTopLeftRadius', 'boxShadow', 'color']);
  tok.pad = px(getComputedStyle(t).paddingTop);
  t.style.background = 'var(--brand)';
  t.style.color = 'var(--on-brand)';
  Object.assign(tok, { blue: getComputedStyle(t).backgroundColor, onBlue: getComputedStyle(t).color });
  t.style.background = 'var(--ink)';
  t.style.color = 'var(--card)';
  Object.assign(tok, { ink: getComputedStyle(t).backgroundColor, onInk: getComputedStyle(t).color });
  t.remove();
  const bar = P.querySelector('.sx-bar') || P.querySelector('.px-toolbar > .px-tb');
  // places are counted from the bar's own edge (the slim bar; Product Performance: its toolbar card)
  const edge = P.querySelector('.sx-bar') || P.querySelector('.px-toolbar');
  const bl = edge ? edge.getBoundingClientRect().left : 0;
  const ctl = bar ? [...bar.querySelectorAll('select, button, input')].filter(e => vis(e) && !outside(e) && !e.closest('.sx-src') && e.getAttribute('aria-hidden') !== 'true') : [];
  const brand = P.querySelector('.sx-bpill:not(.hide)');
  const date = edge ? [...edge.querySelectorAll('.sx-dates')].find(e => vis(e) || [...e.children].some(vis)) : null;
  const where = e => { const r = e.getBoundingClientRect(); return { dx: Math.round(r.left - bl), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }; };
  const bb = brand ? [...brand.querySelectorAll('button')] : [], bon = bb.find(e => e.getAttribute('aria-pressed') === 'true');
  const B = brand ? Object.assign(where(brand), look(brand, ['backgroundColor', 'borderTopLeftRadius', 'paddingLeft']),
    { words: bb.map(e => e.textContent.trim()), names: bb.map(e => e.title), ws: bb.map(e => Math.round(e.getBoundingClientRect().width)), on: bon && look(bon, ['fontSize', 'fontWeight', 'color', 'backgroundColor', 'borderTopLeftRadius']),
      off: bb.filter(e => e !== bon).map(e => look(e, ['fontSize', 'fontWeight', 'color', 'backgroundColor']))[0],
      value: bon && bon.dataset.b, n: P.querySelectorAll('.sx-bpill:not(.hide)').length, behind: [...P.querySelectorAll('select.sx-brandsel')].filter(e => e.getBoundingClientRect().width > 1).length }) : null;
  const BT = '.segbtn, .sd-toggle button, .px-dchip', db = date ? [...date.querySelectorAll(BT)].filter(vis) : [];
  const isOn = e => e.classList.contains('on') || e.getAttribute('aria-pressed') === 'true';
  const btnLook = e => (e ? look(e, ['fontSize', 'fontWeight', 'color', 'backgroundColor']) : null);
  const D = date && db.length ? { dx: Math.round(db[0].getBoundingClientRect().left - bl), mid: brand ? Math.round(Math.abs((db[0].getBoundingClientRect().top + db[0].getBoundingClientRect().bottom - brand.getBoundingClientRect().top - brand.getBoundingClientRect().bottom) / 2)) : 99,
    n: db.length, h: [...new Set(db.map(e => Math.round(e.getBoundingClientRect().height)))], on: btnLook(db.find(isOn)), off: btnLook(db.find(e => !isOn(e) && !e.disabled)),
    small: [...new Set([...date.querySelectorAll('.segbtn:not(:disabled) small')].filter(vis).map(e => getComputedStyle(e).fontSize))], words: db.map(e => e.textContent.replace(/\\s+/g, ' ').trim()).join(' | ') } : null;
  const h1 = document.getElementById('pageTitle'), hdr = document.querySelector('.main > .topbar .sx-hdr');
  const hr = h1.getBoundingClientRect(), dr = hdr && vis(hdr) ? hdr.getBoundingClientRect() : null;
  const T = Object.assign(look(h1, ['fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'color']), { text: h1.textContent.trim(),
    gap: dr ? Math.round(dr.left - hr.right) : null, mid: dr ? Math.round(Math.abs((dr.top + dr.bottom) / 2 - (hr.top + hr.bottom) / 2)) : null });
  const name = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + '.' + String(e.className).trim().split(/\\s+/).slice(0, 2).join('.');
  // (not the Overview's folded table: it is the open fold's own lower half, drawn flush in its card)
  const cards = [...P.querySelectorAll(${J(CARDS)})].filter(e => vis(e) && !outside(e) && !e.matches('.adx-fold > .xlwrap')).map(e => { const s = getComputedStyle(e);
    const flush = e.matches('.px-flush, .px-clip');
    return { on: e.matches('[aria-pressed="true"]'), e: name(e), r: s.borderTopLeftRadius, bw: s.borderTopWidth + ' ' + s.borderBottomWidth, bc: s.borderTopColor + ' ' + s.borderBottomColor, sh: s.boxShadow,
      pad: flush ? 'flush' : px(s.paddingTop) + ' ' + px(s.paddingLeft) }; });
  const each = (sel, keys) => [...P.querySelectorAll(sel)].filter(e => vis(e) && !outside(e) && e.textContent.trim()).map(e => Object.assign({ e: name(e) }, look(e, keys)));
  return { tok, ctl: ctl.slice(0, 2).map(e => brand && brand.contains(e) ? 'brand' : name(e)), B, D, T, cards,
    heads: each(${J(HEADS)}, ['fontSize', 'fontWeight']), labels: each(${J(LABELS)}, ['fontSize', 'fontWeight', 'textTransform', 'color']),
    figs: each(${J(FIGS)}, ['fontSize', 'fontWeight']) };
})()`;

// the keys that must be the same on every page (one theme)
const same = (rows, pick) => { const v = rows.map(([tab, x]) => [tab, J(pick(x))]); const first = v[0][1]; const off = v.filter(([, s]) => s !== first); return { ok: !off.length, why: first + ' but ' + off.map(([t, s]) => t + ' ' + s).join(' | ') }; };

let H = null;
(async () => {
  H = await start();
  const { LAYOUT, ev, open, click, shot, theme, size, OUT } = H;
  ok('the build has Sellora\'s PPC layout (as people see the pages)', LAYOUT);

  for (const th of ['light', 'dark']) {
    console.log(`== every Advertising page, ${th}: one brand switch, one row of date buttons, one title, one card ==`);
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
      ok(`${title} (${th}): one brand switch, first in the bar, "${WORDS.join(' | ')}", the one picked in the ink colour, the whole names in the tips`, !!p.B && p.B.n === 1 && p.B.behind === 0 && p.ctl[0] === 'brand' && J(p.B.words) === J(WORDS) && J(p.B.names) === J(NAMES)
        && !!p.B.on && p.B.on.backgroundColor === p.tok.ink && p.B.on.color === p.tok.onInk && p.B.h === 36, { ctl: p.ctl, B: p.B });
      if (dates) {
        console.log(`  (${title}: ${p.D ? p.D.words : 'no row'})`);
        ok(`${title} (${th}): its dates are buttons in the bar's first row, right after the brand switch, 36 px tall, one line each`, !!p.D && p.D.n >= 2 && p.D.mid <= (tab === 'yoy' ? 12 : 3) && p.D.dx > p.B.dx + p.B.w && p.D.h.join() === '36' && !p.D.small.length, p.D);
        ok(`${title} (${th}): the button picked is solid blue, with white words on it (dark ones in dark)`, !!p.D && !!p.D.on && p.D.on.backgroundColor === p.tok.blue && p.D.on.color === p.tok.onBlue, [p.D && p.D.on, p.tok]);
        const says = await ev(`(() => { const e = document.querySelector(${J(tab === 'ppcn' ? '#panePpcn .px-when .px-rlabel' : `#${pane} .sx-dates .sx-when`)}); return e && e.getClientRects().length ? e.textContent.replace(/\\s+/g, ' ').trim() : ''; })()`);
        if (NOTHING_READ.includes(tab)) ok(`${title} (${th}): nothing read here, so no days are claimed beside the buttons`, says === '', says);
        else if (!NO_WORDS.includes(tab)) ok(`${title} (${th}): the days on screen in words, beside the buttons${tab === 'ppcn' ? ' (here over the boxes)' : ''} ("${says}")`, /\d+ (\w{3}|to \d+ \w{3})/.test(says), says);
      } else ok(`${title} (${th}): no dates on this page, so no row`, !p.D, p.D);
      ok(`${title} (${th}): the freshness dot and the ⓘ right after the title, on its middle`, p.T.gap !== null && p.T.gap >= 0 && p.T.gap <= 24 && p.T.mid <= 4, p.T);
      // inside: --sx-pad, the same on every card (16 px in PR 49; 20 px since the 22 Dec review, "a bit more empty space")
      // a box is 16 px round (--r-card), a card that holds a table or a chart 20 px; a box's inside is its own (12 to 24 px)
      // the box picked wears its own ring (N-Gram and Inventory Guard open on one, PR 18)
      const badCards = p.cards.filter(c => (c.r !== p.tok.borderTopLeftRadius && c.r !== '20px') || c.bw !== '1px 1px' || c.bc !== p.tok.borderTopColor + ' ' + p.tok.borderTopColor || (c.sh !== p.tok.boxShadow && !c.on) || (c.pad !== 'flush' && c.pad.split(' ').some(x => Number(x) < 12 || Number(x) > p.tok.pad + 4)));
      ok(`${title} (${th}): ${p.cards.length} cards, every one: radius ${p.tok.borderTopLeftRadius} (20px with a table in it), a 1 px --card-line border, --sh-1, ${p.tok.pad} px inside (--sx-pad), a box 12 to 24`, p.cards.length > 0 && p.tok.pad === 20 && !badCards.length, badCards.slice(0, 4));
      const badH = p.heads.filter(x => x.fontSize !== '15px');
      ok(`${title} (${th}): ${p.heads.length} card headings, all 15 px`, !badH.length, badH.slice(0, 4));
      const badL = p.labels.filter(x => !['12px', '12.5px', '13px'].includes(x.fontSize) || x.fontWeight !== '600' || x.textTransform !== 'none' || (x.color !== p.tok.color && x.color !== p.tok.ink));
      const badF = p.figs.filter(x => x.fontSize !== '28px' || x.fontWeight !== '700');
      ok(`${title} (${th}): ${p.labels.length} tile labels 12 or 13 px, muted or ink, not in capitals; ${p.figs.length} figures 28 px bold`, !badL.length && !badF.length, badL.slice(0, 3).concat(badF.slice(0, 3)));
      if (th === 'light' && ['trends', 'ppcn', 'yoy', 'camp', 'deals', 'ppch'].includes(tab)) await shot(`controls-${tab}-${th}`);
    }
    const withB = all.filter(([, p]) => p.B), withD = all.filter(([, p]) => p.D);
    const sb = same(withB, p => [p.B.dx, p.B.w, p.B.h, p.B.ws, p.B.on, p.B.off, p.B.backgroundColor, p.B.borderTopLeftRadius, p.B.paddingLeft]);
    ok(`${th}: the brand switch is the same on all ${withB.length} pages — place, width, height, font, colours`, withB.length === PAGES.length && sb.ok, sb.why);
    const offs = withD.map(([, p]) => p.D.off).filter(Boolean);                            // (Campaigns here has read one stretch only: its other button waits, so it has no plain one to compare)
    const sd = same(withD, p => [p.D.dx, p.D.h, p.D.on, p.D.off || offs[0]]);
    ok(`${th}: the date buttons are the same on all ${withD.length} pages with dates — place, height, font, colours, the one picked`, withD.length === PAGES.length - NO_DATES.length && sd.ok, sd.why);
    const st = same(all, p => [p.T.fontSize, p.T.fontWeight, p.T.letterSpacing, p.T.lineHeight, p.T.color]);
    ok(`${th}: the title is the same on every page — size, weight, letter spacing, colour`, st.ok, st.why);
  }
  await theme('light');

  console.log('== the buttons are the page\'s own date controls ==');
  for (const [tab, pane, title] of PAGES) {
    if (NO_DATES.includes(tab)) continue;
    await open(tab, 8000);
    if (tab === 'ppcn') {
      const px = () => ev(`(() => { const r = document.querySelector('#panePpcn .px-toolbar > .sx-dates'), on = r && r.querySelector('.px-dchip[aria-pressed="true"]'); return { n: document.querySelectorAll('#panePpcn .px-dchips').length, on: on && on.dataset.pxdk, days: on && on.dataset.pxdays, range: (document.querySelector('#panePpcn .px-when .px-rlabel') || {}).textContent }; })()`);
      const a = await px();
      await click('#panePpcn .sx-dates [data-pxdk="d14"]');
      await sleep(700);
      const b = await px();
      ok(`${title}: the page's own date row in the bar, once; 14 days picked with one click; the row is there again after the page has drawn itself`, a.n === 1 && a.on === 'd7' && b.n === 1 && b.on === 'd14' && !!a.range && b.range !== a.range, [a, b]);
      await click('#panePpcn .sx-dates [data-pxdk="d7"]');
      await sleep(500);
      continue;
    }
    ok(`${title}: the page's own ${OWN_DATES[tab]} is in the row, on view without a click`, await ev(`!!document.querySelector(${J(`#${pane} .sx-bar .sx-dates ${OWN_DATES[tab]}`)})`));
  }
  for (const [tab, pane, sel, v] of [['ppch', 'panePpch', 'ppchRange', '30'], ['deals', 'paneDeals', 'dWeeks', '8']]) {
    await open(tab, 8000);
    await ev(`(() => { window.__chg = 0; document.getElementById(${J(sel)}).addEventListener('change', () => { window.__chg++; }); })()`);
    await click(`#${pane} .sx-selchips [data-v="${v}"]`);
    await sleep(400);
    const r = await ev(`({ v: document.getElementById(${J(sel)}).value, n: window.__chg, on: [...document.querySelectorAll('#${pane} .sx-selchips:not(.hide) button.on')].map(b => b.dataset.v).join(), seen: document.getElementById(${J(sel)}).getBoundingClientRect().width })`);
    ok(`${tab === 'ppch' ? 'PPC History' : 'Deal Calendar'}: a button sets the page's own drop-down (#${sel}) and tells the page once; the drop-down itself is out of sight`, r.v === v && r.n === 1 && r.on === v && r.seen <= 1, r);
  }

  console.log('== Live vs Last Year and Product Performance: the switch presses the page\'s own brand buttons ==');
  await open('yoy', 8000);
  const pickYoy = async v => { await click(`#paneYoy .sx-bpill [data-b="${v}"]`); await sleep(500); };
  const PILL = pane => `(document.querySelector('#${pane} .sx-bpill [aria-pressed="true"]') || { dataset: {} }).dataset.b`;
  await pickYoy('SP');
  const y1 = await ev(`({ on: (document.querySelector('#yoyBrand button.on') || {}).dataset.ch, saved: localStorage.getItem('yoy.brand'), sel: ${PILL('paneYoy')} })`);
  ok('Live vs Last Year: "Ridhi" on the switch presses the page\'s Ridhi button (and keeps the choice, as the button does)', y1.on === 'SP' && y1.saved === 'SP' && y1.sel === 'SP', y1);
  await ev(`document.querySelector('#yoyBrand button[data-ch="CPC"]').click()`);
  await sleep(400);
  ok('…and the page\'s own button moves the switch with it', await ev(`${PILL('paneYoy')} === 'CPC'`));
  await pickYoy('ALL');
  ok('…back to both brands', await ev(`document.querySelector('#yoyBrand button.on').dataset.ch === 'ALL'`));
  await ev(`document.querySelector('#yoyPeriod button[data-p="products"]').click()`);
  await sleep(600);
  ok('Live vs Last Year, "By product": no brand switch (the page has no brand there)', await ev(`!document.querySelector('#paneYoy .sx-bpill').getClientRects().length`));
  await ev(`document.querySelector('#yoyPeriod button[data-p="day"]').click()`);
  await sleep(600);
  ok('…"Today": the switch is back', await ev(`!!document.querySelector('#paneYoy .sx-bpill').getClientRects().length`));

  await open('ppcn', 8000);
  await click('#panePpcn .sx-bpill [data-b="CPC"]');
  await sleep(900);
  const p1 = await ev(`({ sel: ${PILL('panePpcn')}, n: document.querySelectorAll('#panePpcn .sx-bpill').length, focus: !!document.activeElement.closest('.sx-bpill'),
    on: ([...document.querySelectorAll('#panePpcn [data-pxbrand]')].find(b => b.getAttribute('aria-pressed') === 'true') || { getAttribute: () => null }).getAttribute('data-pxbrand') })`);
  ok('Product Performance: "CPC" on the switch presses the page\'s CPC button; the page draws itself again and the switch comes back with it, once, and keeps the focus', p1.sel === 'CPC' && p1.n === 1 && p1.on === 'CPC' && p1.focus, p1);
  await click('#panePpcn .sx-bpill [data-b="ALL"]');
  await sleep(900);
  ok('…back to both brands', await ev(`${PILL('panePpcn')} === 'ALL'`));

  console.log('== Deal Calendar: the dates follow the mode ==');
  await open('deals', 8000);
  const dealDate = () => ev(`(() => { const b = [...document.querySelectorAll('#paneDeals .sx-bar .sx-dates .segbtn')].filter(x => x.getClientRects().length); return b.length ? b.map(x => x.textContent.replace(/\\s+/g, ' ').trim()).join(' | ') : null; })()`);
  ok('Planner: the weeks ahead', /weeks/.test(await dealDate() || ''), await dealDate());
  for (const [id, has] of [['dModeEvents', false], ['dModeDone', true], ['dModeHda', false], ['dModePlan', true]]) {
    await ev(`document.getElementById(${J(id)}).click()`);
    await sleep(500);
    const w = await dealDate();
    ok(`${id.slice(5)}: ${has ? 'that mode\'s own weeks, as buttons' : 'no dates (this mode has no weeks to pick)'}`, has ? !!w : w === null, w);
  }

  console.log('== More: the less used ranges, in one list ==');
  // the search-term pages' reports of every window, as the backend has them: the stand-ins' 30 settled days, under each one's days
  const win = (from, name, n) => { CACHE[name] = { at: CACHE[from].at, d: Object.fromEntries(Object.entries(CACHE[from].d).map(([b, x]) => [b, Object.assign({}, x, { from: add(TODAY, -n), to: YEST })])) }; };
  for (const [name, n] of [['srchTerm', 30], ['stD14', 14], ['stD60', 60]]) win('stSettled', name, n);
  for (const [name, n] of [['targeting', 30], ['tgtRecent', 7], ['tgtD14', 14], ['tgtD60', 60]]) win('tgtSettled', name, n);
  await H.fresh();
  const more = pane => ev(`(() => { const r = [...document.querySelectorAll('#${pane} .sx-dates')].find(e => e.getClientRects().length || [...e.children].some(c => c.getClientRects().length)), b = r && r.querySelector('.sx-dmore-btn'), p = r && r.querySelector('.sx-dmore-pop'), vis = e => e.getClientRects().length > 0;
    return !b || !vis(b) ? null : { says: b.firstChild.textContent, on: b.classList.contains('on'), open: vis(p), row: [...r.querySelectorAll('.segbtn, .px-dchip')].filter(vis).map(e => e.firstChild.textContent.trim()).join(' | '),
      list: [...p.querySelectorAll('.sx-dmore-list button')].map(e => e.textContent.replace(/\\s+/g, ' ').trim()), in: !vis(p) || (x => x.left >= 0 && x.right <= document.documentElement.clientWidth)(p.getBoundingClientRect()), when: (r.querySelector('.sx-when') || document.querySelector('#${pane} .px-rlabel') || {}).textContent }; })()`);
  const press = async (pane, name) => { await click(`#${pane} .sx-dates .sx-dmore-btn`); await sleep(200); const was = await more(pane); await ev(`[...document.querySelectorAll('#${pane} .sx-dmore-list button')].find(b => b.textContent.startsWith(${J(name)})).click()`); await sleep(700); return was; };
  for (const [tab, pane, title, row, list, pickOne] of [
    ['trends', 'paneTrends', 'Overview', 'Yesterday | 7 days | 14 days | 30 days | This month', ['Last week', 'Last month', '60 days', '13 weeks', 'Your own dates'], 'Last month'],
    ['ppcn', 'panePpcn', 'Product Performance', 'Yesterday | 7 days | 14 days | 30 days | This month', ['Last week', 'Last 4 weeks', 'Last month', '13 weeks', 'Today', 'Your own dates'], 'Last 4 weeks'],
    ['camp', 'paneCamp', 'Campaigns', '7 days | 14 days | 30 days', ['60 days', '30 days to yesterday'], '30 days to yesterday'],
    ['st', 'paneSt', 'Search Term Analysis', '7 days | 14 days | 30 days', ['60 days', '30 days to yesterday'], '30 days to yesterday'],
  ]) {
    await open(tab, 8000);
    await sleep(600);
    // (14 and 60 days are read last: their buttons come a moment after the page)
    if (tab === 'st') for (let i = 0; i < 40 && (await more(pane) || {}).row !== row; i++) await sleep(150);
    const a = await more(pane);
    // (on the 1st, This month waits: its button is there all the same)
    ok(`${title}: on view ${row}; the rest behind More`, !!a && a.row === row && a.says === 'More' && !a.on && !a.open, a);
    const o = await press(pane, pickOne);
    ok(`…More opens on ${list.join(', ')}`, !!o && o.open && o.in && o.list.length === list.length && list.every((x, i) => o.list[i].startsWith(x)), o);
    const z = await more(pane);
    ok(`…${pickOne} picked there: the page shows those days, More says "${pickOne}" in solid blue, and the list is shut`, !!z && z.says === pickOne && z.on && !z.open && z.when !== a.when, [a && a.when, z]);
  }
  // the page draws its buttons anew after each read: the row must not grow by a line for that moment (the page would jump)
  const redrawn = await ev(`(async () => { const r = document.querySelector('#paneSt .sx-dates'), h = () => Math.round(r.getBoundingClientRect().height), a = h(); window.__H("staWinBar('stWin')"); await 0; return [a, h()]; })()`);
  ok('Search Term Analysis: its date buttons drawn anew, the row keeps its one line at once', redrawn[0] > 0 && redrawn[0] === redrawn[1], redrawn);
  await open('trends', 8000);
  await press('paneTrends', 'Your own dates');
  const own = await ev(`(() => { const i = [...document.querySelectorAll('#tCustom input')]; return { span: document.getElementById('tSpan').value, seen: i.filter(x => x.getClientRects().length).length, says: document.querySelector('#paneTrends .sx-dmore-btn').firstChild.textContent, cal: !!document.querySelector('#tCustom .acal-pop .acal-d') && document.querySelector('#tCustom .acal-pop').getClientRects().length > 0 }; })()`);
  ok('Overview, "Your own dates": the two date boxes show in the row, and the sales calendar opens under them', own.span === 'custom' && own.seen === 2 && own.says === 'Your own dates' && own.cal, own);
  await shot('dates-own-1440');
  await click('#paneTrends .sx-dates .sx-dmore-btn');
  await sleep(200);
  await shot('dates-more-1440');
  await size(390, 844, true);
  await sleep(400);
  await ev(`(() => { const p = document.querySelector('#paneTrends .sx-dmore-pop'); if (p.hidden) document.querySelector('#paneTrends .sx-dmore-btn').click(); })()`);
  await sleep(200);
  ok('…on a phone the list of More is inside the window', (await more('paneTrends') || {}).in === true, await more('paneTrends'));
  await size(1440, 900);
  await ev(`document.querySelector('#tRangeSeg [data-trange="y"]').click()`);

  console.log('== any width, also zoomed in: every date button whole, on screen and not covered ==');
  // each button's middle and both its ends must be itself (nothing over it), inside the window and inside the bar
  const DATES_SEEN = pane => `(() => { const P = document.getElementById(${J(pane)}), W = document.documentElement.clientWidth, row = [...P.querySelectorAll('.sx-dates')].find(e => e.getClientRects().length || [...e.children].some(c => c.getClientRects().length)), bar = P.querySelector('.sx-bar') || P.querySelector('.px-toolbar');
    window.scrollTo(0, 0);
    const all = row ? [...row.querySelectorAll('.segbtn, .sd-toggle button, .px-dchip, .sx-dmore-btn, select, input')].filter(e => e.getClientRects().length && !e.closest('.px-pop') && e.getBoundingClientRect().width > 1) : [];
    const bad = all.filter(e => { const r = e.getBoundingClientRect(), y = (r.top + r.bottom) / 2, b = bar.getBoundingClientRect();
      return r.left < 0 || r.right > W + 0.5 || r.right > b.right + 0.5 || r.bottom > b.bottom + 0.5 || e.scrollWidth > e.clientWidth + 1 || [r.left + 4, (r.left + r.right) / 2, r.right - 4].some(x => { const t = document.elementFromPoint(x, y); return !t || !(e === t || e.contains(t)); }); });
    const L = P.querySelector('.sx-bar-l'), R = P.querySelector('.sx-bar-r'), lr = L && L.getBoundingClientRect(), rr = R && R.getBoundingClientRect();
    return { n: all.length, bad: bad.map(e => e.textContent.trim().slice(0, 30) || e.id), wide: document.documentElement.scrollWidth - W, bar: Math.round(bar.getBoundingClientRect().height), row: row ? Math.round(row.getBoundingClientRect().height) : 0,
      past: document.documentElement.scrollWidth - W <= 1 ? [] : [...P.querySelectorAll('*')].filter(e => { if (!e.getClientRects().length || e.getBoundingClientRect().right <= W + 1) return false; for (let a = e.parentElement; a && a !== P; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible') return false; return true; }).slice(0, 5).map(e => (e.className && e.className.baseVal === undefined ? '.' + e.className : e.tagName) + ' ' + Math.round(e.getBoundingClientRect().right)),
      cross: !!(lr && rr && rr.width && rr.left < lr.right - 1 && rr.top < lr.bottom - 1 && rr.bottom > lr.top + 1) }; })()`;
  const WIDTHS = [1440, 1280, 1100, 980, 820, 600, 390];
  for (const dev of [false, true]) {
    await ev(dev ? `localStorage.setItem('sellora.dev', '1')` : `localStorage.removeItem('sellora.dev')`);
    await size(1440, 900);
    await H.send('Page.reload');
    await H.signedIn();
    for (const [tab, pane, title] of PAGES) {
      if (NO_DATES.includes(tab)) continue;
      await open(tab, 8000);
      const got = [];
      for (const w of WIDTHS) { await size(w, 900, w < 500); await sleep(260); got.push([w, await ev(DATES_SEEN(pane))]); if (!dev && w === 980 && ['ngram', 'trends', 'ppcn'].includes(tab)) await shot(`dates-${tab}-${w}`); if (dev && w === 980 && tab === 'ngram') await shot('dates-ngram-dev-980'); }
      await size(1440, 900);
      console.log(`  (${title}${dev ? ', developer setting' : ''}: bar height by width ${got.map(([w, x]) => w + ':' + x.bar + (x.row ? '/' + x.row : '')).join(' ')})`);
      const off = got.filter(([, x]) => !x.n || x.bad.length || x.wide > 1 || x.cross);
      ok(`${title}${dev ? ', developer setting on (the greyed ranges too)' : ''}: ${got[0][1].n} date controls, whole and clickable at ${WIDTHS.join(', ')} px`, !off.length, off);
      // the bar stays on screen while the page scrolls (above 860 px), so it stays slim: one line of filters and one of dates
      // on a full window (Product Performance too since 22 Dec 2026), one more of dates at most at 1280
      const h = w => got.find(([x]) => x === w)[1];
      if (!dev) ok(`${title}: the bar stays slim (one line of dates at 1440 px, two at most at 1280)`, h(1440).row <= 60 && h(1440).bar <= 130 && h(1280).row <= 105 && h(1280).bar <= 160, got.map(([w, x]) => `${w}: ${x.bar}/${x.row}`));
    }
  }
  await ev(`localStorage.removeItem('sellora.dev')`);
  await H.send('Page.reload');
  await H.signedIn();

  console.log('== phone width: the brand switch on screen, nothing past the window ==');
  await size(390, 844, true);
  for (const [tab, pane, title] of PAGES) {
    await open(tab, 8000);
    await sleep(400);
    const m = await ev(`(() => { const W = document.documentElement.clientWidth, P = document.getElementById(${J(pane)});
      const r = e => e && e.getClientRects().length ? e.getBoundingClientRect() : null;
      const b = r(P.querySelector('.sx-bpill:not(.hide)')), d = r([...P.querySelectorAll('.sx-dates .sx-dmore-btn')].find(e => e.getClientRects().length));   // one button on a phone, every range in it
      return { W, wide: document.documentElement.scrollWidth - W, b: b && [Math.round(b.left), Math.round(b.right)], d: d && [Math.round(d.left), Math.round(d.right)] }; })()`);
    const inW = x => !!x && x[0] >= 0 && x[1] <= m.W;
    ok(`${title} at 390 px: the brand switch${NO_DATES.includes(tab) ? '' : ' and the dates'} on screen, the page no wider than the window`, m.wide <= 1 && inW(m.b) && (NO_DATES.includes(tab) || inW(m.d)), m);
    if (['ppcn', 'st'].includes(tab)) await shot(`controls-${tab}-390`);
  }
  await size(1440, 900);

  console.log('== the off switch ==');
  await ev(`localStorage.setItem('sellora.layout', 'classic')`);
  await H.send('Page.reload');
  await H.signedIn();
  await open('yoy', 6000);
  const off = await ev(`({ on: document.documentElement.classList.contains('sx-on'), proxy: document.querySelectorAll('.sx-bpill, select.sx-brandsel:not(#tBrand):not(#dBrand):not(.sta-brandsel):not(#ppchBrand)').length, own: !!document.querySelector('#yoyBrand').getClientRects().length && document.querySelector('#yoyBrand').getAttribute('aria-hidden') !== 'true' })`);
  ok('with \'sellora.layout\' = \'classic\': no layout, no added switch, the page\'s own brand buttons on screen', !off.on && off.proxy === 0 && off.own, off);
  await ev(`localStorage.removeItem('sellora.layout')`);
  console.log('  (screenshots in ' + OUT + ')');

  console.log(`\n${pass} passed, ${fail} failed`);
  H.stop();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); if (H) H.stop(); console.log(`\n${pass} passed, ${fail + 1} failed`); process.exit(1); });
