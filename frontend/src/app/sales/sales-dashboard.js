/* ================= SALES · SALES DASHBOARD: today, this month and this year against last year, from the nightly cache =================
 * Screens: Sales Dashboard (ensureSales runs when the tab opens — core/nav.js). Also home to ensureTiktok and
 * ensureCarousel, which only point the TikTok Toolkit and Carousel Builder iframes at their pages, and to the
 * date helpers sdToday and sdShift, which the ads screens and the other sales screens use too.
 * Does: paints the cards (today, yesterday, last 7 days, MTD, YTD, where this month lands), the period and
 * monthly comparison tables, two SVG charts and the free date range, for one channel (Ridhi, CPC)
 * or both (All = Ridhi + CPC). The figures come from the nightly cache, kept in localStorage so a reopen paints with no
 * network; a live top-up then overwrites the last few days (today first, then the month so far). Every date
 * boundary is the marketplace's day (PT).
 * Main functions: ensureSales, sdTopUp, sdSum, sdSeries, renderSales, sdRange (the charts: sales/sales-charts.js sdcRender);
 * helpers sdMsg, sdUnread (what could not be read; "Try again": sdAgain), sdLoadLocal, sdSaveLocal, sdDefaults, sdPT, sdToday, sdShift, soStamp, sdLastYear, sdMoney,
 * sdNum, sdShort, sdDelta; ensureTiktok, ensureCarousel. */

/* ================= SALES DASHBOARD =================
 * Reads the nightly cache and nothing else — no scanning, no waiting. Two channels side by side:
 * the two Amazon accounts, each stored as [sales, units, orders] per day, so "All" is a plain sum.
 * NO SHOPIFY (19 Dec 2026, Vansh — a deliberate change, not a translation): we sell only on Amazon. The
 * Shopify channel is gone; a SHOP part still in a cache (the nightly's daily, the live top-up) is never
 * read: every sum here goes over SD_CHANS only, so All = Ridhi + CPC exactly.
 */
const SD_CHANS = ['SP', 'CPC'];
let SD = { at: '', d: {} };            // { SP: {date:[sales,units,orders]}, CPC: {…} }
let SD_CH = 'SP';                      // the channel on view: SP (Ridhi), CPC or ALL (both)
// State several functions here share, kept at the top of the section rather than beside the one
// function that fills it — a `let` read above its own line is a ReferenceError that kills the whole
// module, and this file has already been taken down that way twice.
let SD_LIVE = '';        // when the live top-up last ran, as the backend stamps it (shown beside "Last synced")
// Last night's order sheets as they came, their last 60 days (SD.d is topped up after it is read): what Numbers Check holds against Amazon's days.
let SD_SHEET = { at: '', d: {} };
function sdSheetKeep(data) {
  if (!data || !data.at || !data.d) return;
  const from = sdShift(sdToday(), -60), d = {};
  Object.entries(data.d).forEach(([b, days]) => { d[b] = Object.fromEntries(Object.entries(days || {}).filter(([day, v]) => day >= from && v).map(([day, v]) => [day, [...v]])); });
  SD_SHEET = { at: data.at, d };
}
let SD_LIVE_MS = 0;      // the same moment as a timestamp, for the ten-minute freshness check
// How long each leg of the load actually took, printed beside the stamps. Guessing at which of the
// three round trips is the slow one costs a deploy per guess; the screen can just say.
let SD_MS = {};

/* WHAT COULD NOT BE READ (2 Jan 2027). Two sentences used to stand for every failure: "the nightly run has not produced any sales data yet", also when
 * the line was down, and "could not refresh today". The second reading wiped the first one's words. And a brand whose order book the backend
 * could not open (it leaves that brand out of its answer, and says nothing) was not named: the page said "today refreshed" for both.
 *   hist  why the nightly history is not here, or only an old one is ('none yet': the nightly run has made none), '' when it is fine
 *   top   why the newest days could not be read from the order sheets, '' when they were
 *   late  { brand: the last day its order sheet gave, '' for none at all }, only for a brand whose sheet does not reach yesterday */
let SD_BAD = { hist: '', top: '', late: {} };
let SD_NOTE = '';        // what is being read at this moment, in words
// The message line above the cards: what is being read (blank: nothing), else what could not be, with "Try again".
function sdMsg(text) {
  SD_NOTE = text || '';
  sdSay();
}
function sdSay() {
  const msg = $('sdMsg'), bad = SD_NOTE ? '' : sdUnread();
  msg.className = bad ? 'err' : 'muted';
  if (bad) msg.innerHTML = `<span${pkAloud('sd', bad)}>${pkEsc(bad)}</span> ${pkRetryBtn('sd', sdAgain).replace('sta-btn sm', 'sdx-btn')}`;
  else msg.textContent = SD_NOTE;
}
const SD_NAME = { SP: 'Ridhi', CPC: 'CPC' };
// Are a brand's newest days and today here from Amazon itself (tLiveSales)? Then nothing on this screen waits for its order sheet.
const sdAmazon = b => !!tLiveAt() && typeof ADS_LIVE !== 'undefined' && ADS_LIVE.pd.day === sdToday() && tLiveSales(b).ok;
// What could not be read and matters to the figures on view, in whole sentences; '' when nothing.
function sdUnread() {
  const { hist, top, late } = SD_BAD, out = [], had = !!SD.at;
  if (hist === 'none yet') out.push('There are no sales figures yet: the nightly run makes them overnight.');
  else if (hist && had) out.push(`The sales history here is from ${sdShort(SD.at)}, and a newer one could not be read: ${hist}.`);
  else if (hist) out.push(`The sales history could not be read: ${hist}.${top ? '' : ' Older days can be missing here.'}`);
  const short = (SD_CH === 'ALL' ? SD_CHANS : [SD_CH]).filter(b => !sdAmazon(b));
  if (top && short.length && (had || top !== hist)) out.push(`The newest orders could not be read: ${top}.`
    + (had ? ` ${short.map(b => SD_NAME[b]).join(' and ')} ${short.length > 1 ? 'show' : 'shows'} last night's figures.` : ''));
  if (!top) short.filter(b => b in late).forEach(b => out.push(late[b]
    ? `${SD_NAME[b]}'s order sheet ends on ${sdShort(late[b])}, so its newest days can be missing here.`
    : `${SD_NAME[b]}'s order sheet could not be read${had ? `, so ${SD_NAME[b]} shows last night's figures` : ''}.`));
  return out.join(' ');
}
// "Try again": the history when it is not here or is old, then the newest days, without the ten minutes between two readings.
async function sdAgain() {
  SD_LIVE_MS = 0;
  await ensureSales();
  if (SD_BUSY) await SD_BUSY;
}

/* Re-opening the tab must not re-read a month of orders. The top-up is a server read of the tail of
 * both Orders books — seconds, not milliseconds — and nothing on this
 * screen moves enough in ten minutes to be worth paying that twice. "Refresh today" always forces it. */
const SD_FRESH_MS = 10 * 60 * 1000;
let SD_BUSY = null;

/* The nightly history is a few hundred KB that changes ONCE A NIGHT, and fetching it is a round trip
 * to Apps Script — which redirects to googleusercontent before it answers, so it is two trips and
 * rarely under a second and a half. Paying that before the first paint, on every page load, is most
 * of what "the dashboard is slow" actually was. It is kept in localStorage instead: a reopen paints
 * with NO network at all, and the fetch still happens behind it in case the nightly run has moved on.
 *
 * The live top-up stamp is saved with it, so reopening a few minutes later does not re-read a month
 * of orders either. Both are stamped on screen (`sdSynced`), so nothing here is shown as fresher
 * than it is. */
const SD_LS = 'sd.daily.v1';

// Read the saved copy from localStorage into SD, SD_LIVE and SD_LIVE_MS; false when there is none or it is
// unusable.
function sdLoadLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem(SD_LS) || 'null');
    if (!saved || !saved.at || !saved.d) return false;
    SD = { at: saved.at, d: saved.d };
    SD_LIVE = saved.live || '';
    SD_LIVE_MS = Number(saved.liveMs) || 0;
    return true;
  } catch (e) {
    return false;
  }
}

// Save SD and the live stamps to localStorage (quietly skipped when storage is not available).
function sdSaveLocal() {
  try {
    localStorage.setItem(SD_LS, JSON.stringify({ at: SD.at, d: SD.d, live: SD_LIVE, liveMs: SD_LIVE_MS }));
  } catch (e) { /* quota, or private browsing — the app works without it, just slower */ }
}

/** Sensible default range: this month so far. Set BEFORE any render, since renderSales reads them. */
function sdDefaults() {
  if ($('sdFrom').value) return;
  const today = sdToday();                         // the US day: on the 1st in India it is still last month there
  $('sdFrom').value = today.slice(0, 8) + '01';
  $('sdTo').value = today;
}

// Opening the tab: paint from the saved copy (or fetch the history once), then, behind the painted screen,
// check whether the nightly run moved on and top up the recent days.
async function ensureSales() {
  // PAINT FIRST, FETCH AFTER. Nothing on this screen is worth a blank page: last night's figures are
  // true for every day but the last few, and the line above always says what is still on its way.
  // --- 1. paint what is already here ---
  const fromDisk = !SD.at && sdLoadLocal();
  if (SD.at) {
    sdDefaults();
    renderSales();
  }

  // --- 2. nothing saved yet: fetch the nightly history now ---
  if (!SD.at) {
    sdMsg('Loading…');
    const t0 = Date.now();
    try {
      const reply = await baCall({ cache: 'daily' });
      sdSheetKeep(reply.data);
      SD = { at: (reply.data && reply.data.at) || '', d: (reply.data && reply.data.d) || {} };
      SD_MS.history = Date.now() - t0;
      SD_BAD.hist = '';
      sdSaveLocal();
    } catch (e) {
      SD_BAD.hist = /nothing cached/i.test(String((e && e.message) || e)) ? 'none yet' : readErrWhy(e);
    }
    SD_NOTE = '';
    sdDefaults();
    renderSales();
  }

  // --- 3. behind the painted screen: Amazon's own totals, a newer nightly run?, then the live top-up ---
  // Seller Central's day totals (sdDays lays them over the Amazon channels). Not awaited: the screen is already painted,
  // and it repaints once when they arrive. At most one round trip every ten minutes, shared with the Ad Console.
  tMatchEnsure().then(() => { if ((T_MATCH.biz || tLiveAt()) && SD.at) renderSales(); if (typeof ncSoon === 'function') ncSoon(); }).catch(() => { /* the workbook figures stay */ });
  if (SD_BUSY) return;                                  // already working from an earlier visit
  SD_BUSY = (async () => {
    try {
      // Did the nightly run move on since the copy on disk? Asked behind the painted screen, and it
      // REPLACES the history — which throws away the topped-up days, so a top-up must follow.
      let replaced = false;
      if (fromDisk || (SD.at && SD_BAD.hist)) {
        try {
          const reply = await baCall({ cache: 'daily' });
          SD_BAD.hist = '';
          sdSheetKeep(reply.data);
          const at = (reply.data && reply.data.at) || '';
          if (at && at !== SD.at) {
            SD = { at, d: (reply.data && reply.data.d) || {} };
            replaced = true;
            renderSales();
          }
        } catch (e) {
          // the saved copy is still good, unless it has missed a night (its stamp is the nightly run's, Indian time)
          SD_BAD.hist = Date.now() - Date.parse(SD.at.slice(0, 16).replace(' ', 'T') + ':00+05:30') > 36 * 3600000 ? readErrWhy(e) : '';
        }
      }
      if (!replaced && SD_LIVE_MS && Date.now() - SD_LIVE_MS < SD_FRESH_MS) {
        sdSaveLocal();
        sdMsg('');
        return;
      }

      // Today first: it is the figure being watched, and three days is a cheap read. Then the rest
      // of the month, which is the part that keeps MTD honest but costs the most.
      await sdTopUp(3, SD.at ? 'Showing last night’s figures — reading today…' : 'Reading the newest days…');
      const full = Math.min(40, Math.max(8, Number(sdToday().slice(8, 10)) + 7));
      if (full > 3) await sdTopUp(full, SD_BAD.top ? 'Reading the month so far…' : 'Today is live — correcting the month so far…');
      sdSaveLocal();
    } finally {
      SD_BUSY = null;
    }
  })();
}

/**
 * Bring the recent end up to the minute.
 *
 * The nightly cache is right for history and stale for today — sales arrive all day, and a figure
 * stamped at 05:47 is breakfast, not "today". This asks the backend for just the last few days,
 * read from the tail of the Orders sheets, and OVERWRITES those days.
 *
 * Overwrites, not adds: the top-up is a complete statement of each day it covers, so adding it to
 * whatever the nightly run already had would double every one of them.
 */
async function sdTopUp(days, note) {
  const t0 = Date.now();
  try {
    sdMsg(note || 'Topping up today…');
    // FIVE DAYS WAS A BOUNDARY NOBODY ASKED FOR. It kept today and yesterday honest and left every
    // older day on whatever the nightly run happened to leave — so MTD carried the first of the
    // month around all month, and no amount of pressing Refresh could correct it.
    //
    // The window now reaches back over the whole month plus the seven-day card, so every figure on
    // this screen except YTD is read from the sheet itself each time the tab is opened. It is sized
    // by the date rather than fixed, so it is one day's work on the 2nd and a fortnight's on the
    // 15th, and it stops at the backend's 40-day ceiling.
    const want = days || Math.min(40, Math.max(8, Number(sdToday().slice(8, 10)) + 7));
    const reply = await baCall({ daily: 'recent', days: want });
    Object.entries(reply.d || {}).forEach(([ch, byDay]) => {
      if (!SD_CHANS.includes(ch)) return;          // Ridhi and CPC only: no Shopify (SHOP, shopError are left out)
      const into = SD.d[ch] || (SD.d[ch] = {});
      Object.entries(byDay).forEach(([day, figures]) => {
        into[day] = figures;
      });
    });
    SD_LIVE = reply.at || '';
    SD_LIVE_MS = Date.now();
    SD_MS[want <= 3 ? 'today' : 'month'] = Date.now() - t0;
    SD_BAD.top = '';
    SD_BAD.late = {};
    SD_CHANS.forEach(b => {
      const last = Object.keys((reply.d || {})[b] || {}).sort().pop() || '';
      if (last < sdShift(sdToday(), -1)) SD_BAD.late[b] = last;
    });
  } catch (e) {
    // The cached figures are still on screen and still true for everything but today: the line above the cards says so, and for which brand.
    SD_BAD.top = readErrWhy(e);
  }
  SD_NOTE = '';
  renderSales();
}

/* ---------- dates ----------
 * Every boundary is worked out in the MARKETPLACE's day (PT), not the viewer's. Someone opening
 * this in India at 9am is looking at a US trading day that has barely started, and "today" has to
 * mean the same thing here as it does in Seller Central. */
// A Date whose year / month / day / hour fields read as the marketplace's (Pacific) clock for that moment.
const sdPT = ms => new Date(new Date(ms).toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
// Today's date in PT, as "YYYY-MM-DD".
function sdToday() {
  const date = sdPT(Date.now());
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
// An ISO date moved by `days` days (negative = earlier).
const sdShift = (iso, days) =>
  new Date(new Date(iso + 'T00:00:00Z').getTime() + days * 86400000).toISOString().slice(0, 10);
/**
 * A timestamp in the MARKETPLACE's day, not UTC.
 *
 * Everything that filters by date here — sdToday, the week keys, the adjustment window — works in
 * PT. Stamping the records themselves with toISOString() put them in UTC, so a job raised in the
 * evening PT was stamped with tomorrow's date and then filtered out by a window ending "today".
 * That is how one adjustment showed as "0 shown of 1 ever raised".
 *
 * Same rule everywhere: pick ONE zone for a day and never mix.
 */
function soStamp() {
  const date = sdPT(Date.now());
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Same calendar day one year earlier — used for every "LY" column. */
const sdLastYear = iso => (Number(iso.slice(0, 4)) - 1) + iso.slice(4);

/**
 * One channel's days as the screen shows them: { day: [sales, units, order items] }.
 *
 * AMAZON'S OWN TOTALS WIN (16 Nov 2026). For the two Amazon accounts, every day Seller Central's Business Report holds
 * (the backend's matchBiz cache, shared with the Ad Console through T_MATCH — ads/account-trends.js) replaces the day
 * added up from the Orders workbooks: Ordered Product Sales, Units Ordered and Total Order Items. That is what makes this
 * screen say what Seller Central says. The newest day or two, which the Business Report does not hold yet, and today so far
 * come from Amazon's Sales API (tAmzDays, 2 Jan 2027); the workbooks and the live top-up show only where that has no figure.
 * SD itself — and the copy saved in this browser — keeps the workbook figures.
 */
function sdDays(chan) {
  if (!SD_CHANS.includes(chan)) return {};       // no Shopify: only Ridhi and CPC have days
  const out = tAmzDays(chan, SD.d[chan]);
  Object.keys(out).forEach(day => {
    const v = out[day] || [];
    if (v.length !== 3) out[day] = [Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0];
  });
  return out;
}

/** Sum [sales, units, order items] across the chosen channel(s) between two dates, inclusive. */
function sdSum(from, to) {
  const chans = SD_CH === 'ALL' ? SD_CHANS : [SD_CH];
  const total = [0, 0, 0];
  chans.forEach(chan => {
    const byDay = sdDays(chan);
    Object.keys(byDay).forEach(day => {
      if (day < from || day > to) return;
      const figures = byDay[day];
      total[0] += figures[0] || 0;
      total[1] += figures[1] || 0;
      total[2] += figures[2] || 0;
    });
  });
  total[0] = Math.round(total[0] * 100) / 100;
  return total;
}
/** Daily series for the chosen channel(s), oldest first. */
// → [{ d: 'YYYY-MM-DD', v: sales }], the channels added together per day.
function sdSeries(from, to) {
  const chans = SD_CH === 'ALL' ? SD_CHANS : [SD_CH];
  const by = {};
  chans.forEach(chan => Object.entries(sdDays(chan)).forEach(([day, figures]) => {
    if (day < from || day > to) return;
    by[day] = (by[day] || 0) + (figures[0] || 0);
  }));
  return Object.keys(by).sort().map(d => ({ d, v: by[d] }));
}

// Whole dollars with thousands separators ("$12,345"), and a plain count, both "—" for nothing.
const sdMoney = value => (value == null ? '—' : '$' + Math.round(value).toLocaleString('en-US'));
const sdNum = value => (value == null ? '—' : Math.round(value).toLocaleString('en-US'));
/** "2026-08-04" → "4 Aug". Used where a card has to name the window it actually measured. */
const sdShort = iso => String(Number(iso.slice(8, 10))) + ' ' + W_MON[Number(iso.slice(5, 7)) - 1];
// The change from `was` to `now` as a coloured "▲12.3%" / "▼4.5%" span; "—" when there is no baseline.
function sdDelta(now, was) {
  // No baseline means no percentage. Showing +100% against a zero last year reads as growth when it
  // really means "there is nothing to compare with".
  if (!was) return '<span class="ui-dim">—</span>';
  const change = (now - was) / was * 100;
  return `<span class="${change < 0 ? 'ui-neg' : 'ui-pos'}">${change < 0 ? '▼' : '▲'}${Math.abs(change).toFixed(1)}%</span>`;
}

// Draw the whole screen from SD for the channel on view: cards, the two comparison tables, both charts, the
// date range, and the "Last synced" stamps.
function renderSales() {
  // --- the dates every window is built from ---
  const today = sdToday();
  const yest = sdShift(today, -1);
  const d = new Date(today + 'T00:00:00Z');
  const monthStart = today.slice(0, 8) + '01';
  const yearStart = today.slice(0, 4) + '-01-01';

  /* TODAY IS NOT A DAY YET, and every window here has to say so.
   *
   * At any hour before midnight PT, today holds a few hours of trading. Counting it as though it
   * were a day understates whatever window it sits in, and comparing that window against seven — or
   * ten, or two hundred — COMPLETE days last year understates the growth on top of that.
   *
   * So "Last 7 days" now means the seven complete days ending yesterday. It is what the card has
   * always claimed to be, what Seller Central means by it, and what the month projection below has
   * always used for its run rate — the two were disagreeing inside one screen.
   *
   * MTD and YTD still INCLUDE today, because month-to-date and year-to-date mean exactly that and
   * Seller Central agrees. Only their comparison is moved onto complete days, on both sides, so the
   * percentage answers "how are we doing against last year" rather than "how far through today is
   * it". The dollar figure and the percentage are deliberately measured over different windows here,
   * and the card says which. */
  const sevenTo = yest;
  const sevenFrom = sdShift(yest, -6);

  // --- the sums: each is [sales, units, orders] ---
  const T = sdSum(today, today);                                  // today
  const Y = sdSum(yest, yest);                                    // yesterday
  const W = sdSum(sevenFrom, sevenTo);                            // the last 7 complete days
  const Wl = sdSum(sdLastYear(sevenFrom), sdLastYear(sevenTo));   // … the same 7 days last year
  const M = sdSum(monthStart, today);                             // month to date
  const Yr = sdSum(yearStart, today);                             // year to date
  // Complete-day basis for the two "vs LY" percentages.
  const Mc = sdSum(monthStart, yest);                             // month to date without today
  const Ml = sdSum(sdLastYear(monthStart), sdLastYear(yest));     // … last year
  const Yrc = sdSum(yearStart, yest);                             // year to date without today
  const Yrl = sdSum(sdLastYear(yearStart), sdLastYear(yest));     // … last year

  // --- the cards ---
  $('sdToday').textContent = sdMoney(T[0]);
  $('sdYest').textContent = sdMoney(Y[0]);
  $('sd7').textContent = sdMoney(W[0]);
  $('sd7p').innerHTML = (Wl[0] ? sdDelta(W[0], Wl[0]) + ' vs LY' : '<span class="ui-dim">—</span>')
    + ` <span class="muted">· ${sdShort(sevenFrom)}–${sdShort(sevenTo)}</span>`;
  $('sdMtd').textContent = sdMoney(M[0]);
  $('sdMtdp').innerHTML = Ml[0]
    ? sdDelta(Mc[0], Ml[0]) + ' vs LY <span class="muted">· complete days</span>'
    : '<span class="ui-dim">—</span>';
  $('sdYtd').textContent = sdMoney(Yr[0]);
  $('sdYtdp').innerHTML = Yrl[0]
    ? sdDelta(Yrc[0], Yrl[0]) + ' vs LY <span class="muted">· complete days</span>'
    : '<span class="ui-dim">—</span>';

  /* ---------- where this month lands ----------
   * Built on COMPLETE days only, on both sides of every comparison. Today is hours behind all day
   * at Amazon's end, so a run rate that included it would read low every morning and climb towards
   * midnight — a projection that moves with the clock rather than with the business.
   *
   * The rate is the last seven complete days rather than the month so far: a month-to-date average
   * still carries the first week's trading three weeks later, and by then it is answering a question
   * nobody asked. Seven days also spans a whole week, so the weekend is neither counted twice nor
   * missed out. */
  const daysInMonth = Number(today.slice(8, 10)) === 0 ? 30
    : new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
  const doneDays = Number(today.slice(8, 10)) - 1;            // complete days of this month so far
  // The same seven complete days the card above now shows — one definition, used twice, so the two
  // halves of this screen can no longer drift apart.
  const rate7 = W[0] / 7;
  const mtdDone = doneDays > 0 ? Mc[0] : 0;
  const projected = mtdDone + rate7 * (daysInMonth - doneDays);

  // Last month: the whole of it, and the same number of days into it.
  const pmY = Number(today.slice(5, 7)) === 1 ? Number(today.slice(0, 4)) - 1 : Number(today.slice(0, 4));
  const pmM = Number(today.slice(5, 7)) === 1 ? 12 : Number(today.slice(5, 7)) - 1;
  const pm = pmY + '-' + String(pmM).padStart(2, '0');
  const pmDays = new Date(Date.UTC(pmY, pmM, 0)).getUTCDate();
  const prevWhole = sdSum(pm + '-01', pm + '-' + pmDays)[0];
  // Clamped: the 31st of a month compared against a February that stops at 28 would quietly measure
  // a shorter window on one side and call the difference growth.
  const prevSame = doneDays > 0
    ? sdSum(pm + '-01', pm + '-' + String(Math.min(doneDays, pmDays)).padStart(2, '0'))[0]
    : 0;

  const pmName = W_MON[pmM - 1];
  $('sdProj').textContent = rate7 ? sdMoney(projected) : '—';
  $('sdProjp').innerHTML = rate7
    ? (prevWhole
        ? sdDelta(projected, prevWhole) + ' vs ' + pmName
        : '<span class="muted">no ' + pmName + ' to compare</span>')
      + (prevSame ? ` · ${doneDays}d ${sdDelta(mtdDone, prevSame)}` : '')
    : '<span class="ui-dim">—</span>';

  const LABEL = { SP: 'Ridhi', CPC: 'CPC', ALL: 'All (Ridhi + CPC)' };
  $('sdBrandLabel').textContent = LABEL[SD_CH] || LABEL.SP;

  /* Period comparison — the same three windows, each against its own last-year equivalent. The %Δ of MTD and YTD is the cards' own (2 Jan 2027): finished
   * days on both sides. It used to count today here and not there, so one screen gave the same figure two answers. */
  const row = (name, i, fmt) => `<tr><td class="ui-strong">${name}</td>`
    + `<td class="num">${fmt(T[i])}</td><td class="num">${fmt(Y[i])}</td>`
    + `<td class="num">${fmt(W[i])}</td><td class="sd-ly num">${fmt(Wl[i])}</td><td class="num">${sdDelta(W[i], Wl[i])}</td>`
    + `<td class="num">${fmt(M[i])}</td><td class="sd-ly num">${fmt(Ml[i])}</td><td class="num">${sdDelta(Mc[i], Ml[i])}</td>`
    + `<td class="num">${fmt(Yr[i])}</td><td class="sd-ly num">${fmt(Yrl[i])}</td><td class="num">${sdDelta(Yrc[i], Yrl[i])}</td></tr>`;
  $('sdPeriodBody').innerHTML = row('Sales', 0, sdMoney) + row('Quantity', 1, sdNum) + row('Order items', 2, sdNum);

  /* Monthly comparison — this year's months against the same months last year. */
  const yr = today.slice(0, 4);
  const lyr = String(Number(yr) - 1);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let mrows = '';
  for (let m = 0; m < 12; m++) {
    const mm = String(m + 1).padStart(2, '0');
    const last = new Date(Date.UTC(Number(yr), m + 1, 0)).toISOString().slice(0, 10);
    const ty = sdSum(`${yr}-${mm}-01`, last)[0];
    const ly = sdSum(`${lyr}-${mm}-01`, `${lyr}-${mm}-31`)[0];
    if (!ty && !ly) continue;                       // a month neither year has is just noise
    const ahead = `${yr}-${mm}` > today.slice(0, 7), dash = '<span class="ui-dim">—</span>';   // a month still to come has no sales yet: not $0, not ▼100%
    mrows += `<tr><td class="ui-strong">${MON[m]}</td><td class="num">${ahead ? dash : sdMoney(ty)}</td><td class="sd-ly num">${sdMoney(ly)}</td>`
      + `<td class="num">${ahead ? dash : sdDelta(ty, ly)}</td></tr>`;
  }
  $('sdMonthlyBody').innerHTML = mrows || '<tr><td colspan="4" class="ui-empty">Nothing yet.</td></tr>';

  // --- the charts (sales/sales-charts.js: the KPI sparklines, the daily chart, the monthly chart), the date range, "Last synced" ---
  if (typeof sdcRender === 'function') sdcRender(today, yr, lyr);
  sdRange();
  // Two timestamps, because they mean different things: the nightly run owns the history, the
  // top-up owns today. One combined "last synced" would hide which half is stale.
  const late = Object.entries(SD_BAD.late).map(([b, day]) => `${SD_NAME[b]}'s order sheet ${day ? 'ends on ' + sdShort(day) : 'could not be read'}`).join(', ');
  const legs = Object.entries(SD_MS).map(([leg, took]) => `${leg} ${(took / 1000).toFixed(1)}s`).join(', ');
  $('sdSynced').textContent = (SD.at || '—') + (SD_LIVE ? ` · today refreshed ${SD_LIVE}${late ? ` (${late})` : ''}` : '')
    + (T_MATCH.biz ? ` · Amazon accounts: Seller Central's own totals as at ${T_MATCH.biz.at || '?'}` : '')
    + (tLiveAt() ? ' · newest days: Amazon\'s own sales, read every 10 minutes' : '')
    + (legs ? ` · read: ${legs}` : ' · read from this browser');
  sdSay();                                                        // (the channel on view decides whose failed reading is said)
  // "This week in plain English" (sales/sales-insight.js): the box above the cards, for the channel on view — it reads, never writes
  if (typeof viDraw === 'function') viDraw();
}

// The free date range at the bottom: sales, quantity, items and the average per item between the two dates.
function sdRange() {
  const from = $('sdFrom').value;
  const to = $('sdTo').value;
  if (!from || !to) return;
  const sum = sdSum(from, to);
  $('sdrSales').textContent = sdMoney(sum[0]);
  $('sdrQty').textContent = sdNum(sum[1]);
  $('sdrItems').textContent = sdNum(sum[2]);
  // Per ITEM, not per order — the label says item, and dividing by orders would quietly answer a
  // different question on a screen where both numbers are sitting side by side.
  $('sdrAvg').textContent = sum[1] ? '$' + (sum[0] / sum[1]).toFixed(2) : '—';
}

/* ---------- charts: sales/sales-charts.js draws them (sdcRender) — the daily and monthly charts lived here until 23 Nov 2026 ---------- */

/* ---------- the controls ---------- */
// The channel toggle (Ridhi / CPC / All): mark the button pressed and redraw.
$('sdBrand').addEventListener('click', e => {
  const btn = e.target.closest('[data-ch]');
  if (!btn) return;
  SD_CH = btn.dataset.ch === 'ALL' || SD_CHANS.includes(btn.dataset.ch) ? btn.dataset.ch : 'SP';
  [...$('sdBrand').querySelectorAll('button')].forEach(each => each.classList.toggle('on', each === btn));
  renderSales();
});
// Apply, for the free date range.
$('sdApply').onclick = sdRange;
// Refresh today: a forced live top-up of the last 7 days.
$('sdRefresh').onclick = async () => {
  const btn = $('sdRefresh');
  btn.disabled = true;
  btn.textContent = 'Refreshing…';
  await sdTopUp(7);
  sdSaveLocal();                        // so the next open starts from what was just read
  btn.disabled = false;
  btn.textContent = 'Refresh today';
};

/* Fetched only when somebody opens the tab. Nothing in there talks to the backend or to Firestore,
 * so there is no permission to check and nothing to load — which is why this is three lines rather
 * than an ensure() like the others. */
// TikTok Toolkit: point its iframe at toolkit.html the first time the tab opens.
function ensureTiktok() {
  const frame = $('tkFrame');
  if (frame && !frame.src) frame.src = 'toolkit.html';
}
// Carousel Builder: point its iframe at carousel.html the first time the tab opens.
function ensureCarousel() {
  const frame = $('carFrame');
  if (frame && !frame.src) frame.src = 'carousel.html';
}

