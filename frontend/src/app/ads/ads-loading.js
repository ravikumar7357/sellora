/* ================= ADS · LOADING: the one loading screen of the Advertising pages (22 Dec 2026) =================
 * Screens: the pages of the Advertising menu (Today, Overview, Product Performance, Live vs Last Year, Search Term Analysis,
 * Campaigns, N-Gram Analysis, Placement, Dayparting, PPC History, Deal Calendar, Inventory Guard). Any other page can have the same card
 * (2 Jan 2027, Inventory Age the first): it gives adsLoadOn its own words and the element the card stands after (words, after).
 * WHY: until its figures were in, each page showed something else: N-Gram Analysis a red "No answer from the backend" (it was
 * drawn once before the reading had started), Search Term Analysis and Placement an empty table, Live vs Last Year cards full
 * of "—", the others one grey line.
 * Does: adsLoadOn(tab, …) puts one card under the page's bar — what is being read, how much of it is in, a moving picture — and
 * a grey outline of the page to come; the page's own blocks under it are hidden meanwhile (styles.css, "ADS · LOADING").
 * adsLoadOff(tab) takes it away. Each page calls Off just BEFORE it draws, so its charts can measure themselves.
 * THE PROGRESS IS REAL: a step is ticked when that read has come back, and the bar is the share of the reads that are in. A
 * page that makes one read has no steps: its bar only moves to and fro. No time is promised and no percentage is made up.
 * A failed read never shows here: the page's own error card says it (adsLoadOff first). A read being tried again does (note).
 * MOTION follows the app's one switch, ✨ in the top bar (core/reveal.js: html.sb-still): off, the same card, still.
 * Only a look on top: every page keeps its own loading words underneath, so if this file fails nothing else does (every call
 * goes through adsKit). Reads nothing, saves nothing.
 * Main functions: adsLoadOn, adsLoadOff, adsLoadShown, adsLoadSteps, adsSettled. */

// Each page's words, and the outline drawn under them: 'table' (tiles and rows), 'chart' (tiles and bars), 'hours' (a week by hour).
const ADL_TXT = {
  today: ['Making today\'s list', 'What to do first, from every Advertising page', 'table'],
  trends: ['Getting your ads overview ready', 'Sales, ad spend, ACoS and TACoS, side by side', 'chart'],
  ppcn: ['Getting your products ready', 'Sales, ads and sessions for every product', 'table'],
  yoy: ['Lining up today with last year', 'Every hour of sales, next to the same day a year ago', 'chart'],
  st: ['Reading your search terms', 'What shoppers typed, what it cost and what it sold', 'table'],
  camp: ['Opening your campaigns', 'Portfolios, campaigns, ad groups and targets', 'table'],
  cbuild: ['Finding your best words', 'Words that sell and have no exact keyword yet', 'table'],
  ngram: ['Finding the word patterns', 'Which words waste money and which ones sell', 'table'],
  plc: ['Reading your ad placements', 'Top of search, product pages and the rest', 'table'],
  daypart: ['Reading your hours', 'When customers buy, hour by hour', 'hours'],
  budgets: ['Checking your budgets', 'Ad spend, your monthly plan and each campaign\'s daily budget', 'table'],
  ppch: ['Opening your PPC history', 'Every change made from Sellora, and who made it', 'table'],
  deals: ['Getting your deal calendar ready', 'Your products, their deals and what each deal did', 'table'],
  invguard: ['Checking your stock against your ads', 'Where ads are spending on products about to run out', 'table'],
};
const ADL = {};                       // tab → its card (the same element until it is taken away, so its motion never restarts)
const adlEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const adlPane = tab => $('pane' + tab[0].toUpperCase() + tab.slice(1));
const adsLoadShown = tab => !!ADL[tab];

/* ---------- what can wait until the page is up (22 Dec 2026, Speed) ---------- */
// Is the Advertising page on screen still reading what it shows? The loading screen, then what it draws after it: the Overview's
// campaigns and suggestions, and the load Search Term Analysis, N-Gram, Campaigns, Placement and the Overview share.
// A page that still waits for its code (ads/ads-code.js) has read nothing yet: busy.
const adsBusy = () => (typeof adsCodeWaits === 'function' && adsCodeWaits(TAB_NOW)) || adsLoadShown(TAB_NOW) || !!STA_LOADING || !!STA_SURE
  || (TAB_NOW === 'trends' && (!!T_BUSY || ADSX.busy() || ADSH.busy())) || (TAB_NOW === 'today' && !!TDY.p);
// A promise for work the person is not waiting for: what every sign-in starts for the other screens (the listing sync, core/auth.js;
// the Dashboard's figures, core/dashboard.js; the bell's fixes and tasks, listing/fix-status.js and sales/tasks.js) and the
// Overview's fresh listing statuses. Kept when the Advertising page on screen has read what it shows, at once when another page is
// on screen, and after 20 seconds at most; now(): somebody is waiting for it after all (the bell was pressed) — at once too.
function adsSettled(now) {
  const t0 = Date.now();
  return new Promise(done => {
    let calm = 0;
    const look = () => {
      let busy = false;
      try { busy = !!ADL_TXT[TAB_NOW] && Date.now() - t0 < 20000 && !(now && now()) && (adsBusy() || ++calm < 4); } catch (e) { /* not known: nothing waits */ }
      if (!busy) { done(); return; }
      if (adsBusy()) calm = 0;
      setTimeout(look, 250);
    };
    look();
  });
}

/* ---------- the picture and the outline (looks only: hidden from screen readers) ---------- */
const adlSpans = (n, cls) => Array.from({ length: n }, (_, i) => `<i${cls ? ` class="${cls}"` : ''} style="--i:${i}"></i>`).join('');
// Seven bars breathing, a line over them, and a dot running along the line.
const ADL_ART = '<div class="adl-art" aria-hidden="true"><svg viewBox="0 0 168 112">'
  + [30, 46, 38, 60, 50, 74, 66].map((h, i) => `<rect class="adl-b" style="--i:${i}" x="${15 + i * 20}" y="${100 - h}" width="12" height="${h}" rx="4"/>`).join('')
  + '<path class="adl-l" pathLength="100" d="M21 58C34 58 32 40 46 42S68 52 81 36S108 20 121 24S140 14 151 10"/></svg><b class="adl-dot"></b></div>';
function adlGhost(kind) {
  const tiles = `<div class="adl-tiles">${adlSpans(5).replace(/><\/i>/g, '><u></u><u></u><u></u></i>')}</div>`;
  if (kind === 'chart') return tiles + `<div class="adl-box adl-chart">${adlSpans(26)}</div>`;
  if (kind === 'hours') return `<div class="adl-box adl-hours">${adlSpans(7 * 24)}</div>`;
  const row = i => `<div class="adl-row" style="--i:${i}">${'<u></u>'.repeat(7)}</div>`;
  return tiles + `<div class="adl-box adl-rows">${Array.from({ length: 8 }, (_, i) => row(i)).join('')}</div>`;
}

/* ---------- on, and its progress ---------- */
// Steps made one after the other, from their names and how many are done: the next one is being read now.
const adsLoadSteps = (names, done) => names.map((t, i) => ({ t, s: i < done ? 'done' : i === done ? 'now' : 'wait' }));
// The card itself, from a page's words [title, line under it, outline]: the picture, the words, an empty bar and list of steps, and
// the outline. adsLoadOn fills in the bar and the steps; ads/ads-code.js shows the card while a page waits for its code.
function adlCard(T) {
  const el = document.createElement('section');
  el.className = 'adl';
  el.setAttribute('aria-busy', 'true');
  el.innerHTML = `<div class="adl-hero"><div class="adl-sky" aria-hidden="true"><i></i><i></i><i></i></div>${ADL_ART}<div class="adl-main">`
    + `<div role="status"><h3 class="adl-t">${adlEsc(T[0])}</h3><p class="adl-s">${adlEsc(T[1])}</p></div>`
    + '<div class="adl-pr"><div class="adl-bar" role="progressbar" aria-label="Loading"><i></i></div><span class="adl-n"></span></div>'
    + `<ul class="adl-steps"></ul><p class="adl-note" role="status" hidden></p></div></div><div class="adl-ghost" aria-hidden="true">${adlGhost(T[2])}</div>`;
  return el;
}
/** Show the page's loading card, or bring the one on screen up to date.
 *  steps: [{ t: words, s: 'done' | 'now' | 'wait' }] (none: one read); n, of: the reads in and all of them (default: the
 *  steps); note: words when a read is tried again; why: the last try's reason (its tip).
 *  words: [title, line under it, outline] and after: a selector in the page, from a page that is not in ADL_TXT. */
function adsLoadOn(tab, o) {
  o = o || {};
  const pane = adlPane(tab), T = o.words || ADL_TXT[tab];
  if (!pane || !T || typeof document === 'undefined' || !document.createElement) return;
  // Product Performance draws its whole page into one box, its bar included; the others have their bar in the page.
  const bar = pane.querySelector(o.after || (tab === 'ppcn' ? '.px-toolbar' : '.pk-controls'));
  if (!bar) return;
  let el = ADL[tab];
  if (!el) el = adlCard(T);
  // --- the steps: the list is made once, then only their marks change (so a tick can move) ---
  const steps = o.steps || [], ul = el.querySelector('.adl-steps'), sig = steps.map(x => x.t).join('|');
  if (el.__adlSig !== sig) { el.__adlSig = sig; ul.innerHTML = steps.map(x => `<li><i aria-hidden="true"></i>${adlEsc(x.t)}</li>`).join(''); }
  steps.forEach((x, i) => { const li = ul.children[i], c = 'is-' + x.s; if (li && li.className !== c) li.className = c; });
  // --- the bar: the share that is in, or to and fro when there is nothing to count ---
  const of = o.of || steps.length, n = Math.min(of, o.of ? o.n || 0 : steps.filter(x => x.s === 'done').length);
  const b = el.querySelector('.adl-bar');
  b.classList.toggle('is-any', !of);
  b.style.setProperty('--p', of ? String(Math.max(0.03, n / of)) : '1');
  if (of) { b.setAttribute('aria-valuemax', String(of)); b.setAttribute('aria-valuenow', String(n)); }
  el.querySelector('.adl-n').textContent = of ? `${n} of ${of}` : '';
  // --- a read being tried again ---
  const note = el.querySelector('.adl-note');
  if (note.textContent !== (o.note || '')) note.textContent = o.note || '';
  note.title = o.why || '';
  note.hidden = !o.note;
  // --- on the page: right after its bar (Product Performance's draws itself anew: the same card goes back in) ---
  if (el.previousElementSibling !== bar) bar.after(el);
  ADL[tab] = el;
  pane.classList.add('adl-on');
}
/** Take the page's loading card away (nothing when there is none). */
function adsLoadOff(tab) {
  const el = ADL[tab];
  if (!el) return;
  delete ADL[tab];
  el.remove();
  const pane = adlPane(tab);
  if (pane) pane.classList.remove('adl-on');
}
