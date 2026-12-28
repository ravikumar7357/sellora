/* ================= SALES · LIVE VS LAST YEAR: a day by the hour against the matching day last year, live from Amazon =================
 * Screens: Live vs Last Year (ensureYoy runs when the tab opens — core/nav.js). In the Advertising menu; comes with PPC & Organic or Sales Dashboard (TAB_INHERIT).
 * Does: the Prime Day tracker (public/prime.html) made general — for any day, not only the sale. Asks the backend
 * (?live=yoy → Pricing-API/SalesLive.gs → Amazon's Sales API getOrderMetrics) for each brand: the day by hour so far, the
 * matching day last year by hour (same weekday = 364 days back, or the same date) and the same day last week by hour; and
 * (?live=range) a From–To run of days — 15 Nov to 1 Dec by default, the Black Friday / Cyber Monday weeks — against the
 * same run last year. Paints six sales cards and six advertising cards (yoyRenderAds — ad spend, TACoS, ACoS from the
 * Ads API report the backend stores every 15 minutes), an hourly chart, a running-total chart, the run's totals + day chart + day table,
 * and an hourly table, for Ridhi, CPC or both. Every date is Amazon.com's day (Pacific). Re-reads every 5 minutes while open on today.
 * "Same time" on a live day = last year's completed hours plus the same fraction of the current hour.
 * NO SHOPIFY (19 Dec 2026, Vansh — a deliberate change, not a translation): we sell only on Amazon (Ridhi and CPC). The
 * Shopify section, the Total (Amazon + Shopify) section and the channel toggle are gone: every card, chart and table here
 * is Amazon's. A shop / SHOP / SHOP_CPC part still in a backend answer is never read.
 * Main functions: ensureYoy, yoyLoad, yoyView, yoyRender, yoyBars, yoyLines, yoyTable. */

let YOY = {};              // brand → the backend's answer for the day on view
let YOY_KEY = '';          // the day + comparison it was read for
let YOY_AT = 0;            // when it was read (ms)
let YOY_BUSY = false;
let YOY_TIMER = null;
let YOY_BRAND = 'ALL';     // ALL (Ridhi + CPC), SP or CPC
let YOY_R = {};            // brand → the backend's answer for the From–To run (?live=range)
let YOY_R_KEY = '';        // the run + comparison it was read for
const YOY_BRANDS = { SP: 'Ridhi', CPC: 'CPC' };
const YOY_EVERY = 5 * 60 * 1000;

const yoyMoney = v => '$' + Math.round(v || 0).toLocaleString('en-US');
const yoyK = v => v >= 1000 ? '$' + (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : '$' + Math.round(v || 0);
// A card's money (PR 18): from $100,000 short, "$1.68M", the exact figure in its tip (core/page-kit.js pkShort); tables and Excel keep it whole.
const yoyBig = v => (v >= 1e5 && typeof pkShort === 'function' ? pkShort(v) : yoyMoney(v));
const yoyPut = (id, v, pre) => { if (v >= 1e5) $(id).innerHTML = (pre || '') + yoyBig(v); else $(id).textContent = (pre || '') + yoyMoney(v); };
const yoyInt = v => Math.round(v || 0).toLocaleString('en-US');
const yoyZero = () => ({ orders: 0, units: 0, sales: 0 });
const yoyAdd = (a, b) => ({ orders: a.orders + (b ? b.orders : 0), units: a.units + (b ? b.units : 0), sales: a.sales + (b ? b.sales : 0) });
const yoyScale = (r, f) => ({ orders: r.orders * f, units: r.units * f, sales: r.sales * f });
const yoyHour = h => (h % 12 || 12) + (h < 12 ? 'a' : 'p');
const yoyNice = v => { if (!(v > 0)) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p; return 10 * p; };
// "Thu 20 Nov 2025" for a YYYY-MM-DD.
const yoyDate = (iso, year) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: year === false ? undefined : 'numeric' });
const yoyTime = iso => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });

// Window and scope after a money card's label, as on the Ads pages (" · to 3:40 PM PT · both brands"): `win` = the days
// on view in words, or from–to calendar days. Nothing where the page kit is not loaded.
const yoyBrandTxt = () => (YOY_BRAND === 'ALL' ? 'both brands' : YOY_BRANDS[YOY_BRAND] || YOY_BRAND);
const yoyScope = (win, to) => (typeof pkScope === 'function' ? pkScope(to ? pkWinTxt('calendar', win, to) : win, yoyBrandTxt()) : '');
// A card label with its scope, in one span (the label is a flex row: its icon, then this).
const yoyLbl = (t, sc) => (sc ? '<span>' + t + sc + '</span>' : t);

// The message line: grey normally, red when bad.
// again: what "Try again" after the words reads (core/page-kit.js pkRetryBtn).
function yoyMsg(text, bad, again) {
  const m = $('yoyMsg');
  m.textContent = text || '';
  m.className = bad ? 'err' : 'muted';
  if (again) adsKit(() => m.insertAdjacentHTML('beforeend', ' ' + pkRetryBtn('yoy', again)));
}
// What could not be read, in words: [[what, error]] → "Ridhi and Cotton Print Club could not be read: …" (the same reason once).
const yoyBad = errs => adsKit(() => pkUnread(errs.map(([what, e]) => ({ what, why: readErrWhy(e) })))) || 'Could not read ' + errs.map(([what, e]) => what + ': ' + ((e && e.message) || e)).join(' · ');

// Last year's matching day: the same weekday (364 days back — what Amazon's own YoY uses) or the same calendar date.
function yoyLyDay(day, mode) {
  if (mode !== 'date') return sdShift(day, -364);
  const y = Number(day.slice(0, 4)) - 1, md = day.slice(5) === '02-29' ? '02-28' : day.slice(5);
  return y + '-' + md;
}
// Black Friday (the day after the fourth Thursday of November) and Cyber Monday, as YYYY-MM-DD.
function yoyBfCm(year) {
  const nov1 = new Date(Date.UTC(year, 10, 1)).getUTCDay();          // 0 = Sunday
  const thu4 = 1 + ((4 - nov1 + 7) % 7) + 21;
  const iso = d => new Date(Date.UTC(year, 10, d)).toISOString().slice(0, 10);
  return { bf: iso(thu4 + 1), cm: iso(thu4 + 4) };
}
// The default run: 15 November to 1 December of the year on view (the Black Friday / Cyber Monday weeks).
function yoyRangeDefaults() {
  if ($('yoyFrom').value && $('yoyTo').value) return;
  const y = ($('yoyDay').value || sdToday()).slice(0, 4);
  $('yoyFrom').value = y + '-11-15';
  $('yoyTo').value = y + '-12-01';
}

/* ---------- opening the tab ---------- */
function ensureYoy() {
  const today = sdToday();
  if (!$('yoyDay').value) $('yoyDay').value = today;
  $('yoyDay').max = today;
  yoyRangeDefaults();
  const key = $('yoyDay').value + '|' + $('yoyMode').value;
  const old = key !== YOY_KEY || Date.now() - YOY_AT > YOY_EVERY;
  // the figures read before, at once (the page was emptied when it was left: ads/ads-leave.js), then newer ones when old
  if (YOY_KEY && (!old || !$('yoyHours').innerHTML)) { yoyRender(); yoyRenderRange(); }
  if (old) yoyLoad();
  if (!YOY_TIMER) YOY_TIMER = setInterval(() => {
    if (TAB_NOW === 'yoy' && document.visibilityState === 'visible' && $('yoyDay').value === sdToday()) yoyLoad();
  }, YOY_EVERY);
}

/* ---------- reading the figures (both brands at once) ----------
 * From Sellora's own backend first (Ravi, 21 Nov 2026: "switch both to the new backend") — Supabase sellora.page_data,
 * filled every 10 minutes; public/live-data.js turns it into the same answers Apps Script gave, so nothing below changed.
 * Apps Script (?live=yoy / range / hist) only where the new backend cannot answer: a past day from before it kept hours,
 * or the "same date" comparison (it keeps last year's same WEEKDAY by the hour). */
let YOY_PD = null;          // the new backend's answer the screen is drawn from, or null when it is Apps Script's
async function yoyLoadNew(day, mode, key) {
  if (!window.LiveData || mode === 'date') return false;
  try {
    const pd = await LiveData.load(day);
    if (!LiveData.ready(pd, day)) return false;
    const next = {};
    Object.keys(YOY_BRANDS).forEach(b => { next[b] = LiveData.brandYoy(pd, b); });
    YOY_PD = pd; YOY = next; YOY_KEY = key; YOY_AT = Date.now();
    YOY_HIST = LiveData.hist(pd); YOY_HIST_AT = Date.now(); YOY_HIST_ERR = '';
    await yoyLoadRange(true);
    yoyRender();
    return true;
  } catch (e) { console.warn('Live vs Last Year: new backend not available, asking Apps Script —', e.message || e); return false; }
}
async function yoyLoad() {
  if (YOY_BUSY) return;
  YOY_BUSY = true;
  const day = $('yoyDay').value || sdToday(), mode = $('yoyMode').value, ly = yoyLyDay(day, mode);
  const key = day + '|' + mode;
  const btn = $('yoyRefresh');
  btn.disabled = true; btn.textContent = 'Loading…';
  yoyMsg('');
  YOY_LOST = null;
  YOY_R_SAID = false;
  if (!Object.keys(YOY).length) adsKit(() => adsLoadOn('yoy'));   // the first time: the loading screen (ads/ads-loading.js), not cards full of "—"
  const errs = [];
  try {
    if (await yoyLoadNew(day, mode, key)) return;
    YOY_PD = null;
    btn.textContent = 'Asking Amazon…';
    const rangeDone = yoyLoadRange(true);            // the From–To run, asked at the same time
    const got = await Promise.all(Object.keys(YOY_BRANDS).map(b =>
      baCall({ live: 'yoy', brand: b, day, ly })
        .then(r => [b, r])
        .catch(e => { errs.push([YOY_BRANDS[b] + '\'s figures', e]); return [b, null]; })));
    const own = errs.length;
    errs.push(...(await rangeDone).filter(r => !errs.some(x => r[0].startsWith(x[0]))));      // (a brand that failed is named once)
    // A new day or comparison replaces everything; a refresh of the same one keeps a brand that failed this time.
    const next = key === YOY_KEY ? Object.assign({}, YOY) : {};
    got.forEach(([b, r]) => { if (r) next[b] = r; });
    YOY = next; YOY_KEY = key; YOY_AT = Date.now();
    yoyRender();
    YOY_LOST = own ? yoyBad(errs.slice(0, own)) : null;
    if (errs.length) { yoyMsg(yoyBad(errs), true, yoyLoad); YOY_R_SAID = !own; }
  } finally {
    YOY_BUSY = false;
    adsKit(() => adsLoadOff('yoy'));
    btn.disabled = false; btn.textContent = 'Refresh';
  }
}

/* The From–To run for both brands. quiet = called from yoyLoad, which shows the errors itself (they are returned). */
let YOY_R_SAID = false, YOY_R_RUN = 0;             // the line on view is about this run: gone once it is read; an older run says and draws nothing any more
let YOY_LOST = null;                               // what yoyLoad said of the brands' own figures: back on view once the run is read
async function yoyLoadRange(quiet) {
  const from = $('yoyFrom').value, to = $('yoyTo').value;
  const run = ++YOY_R_RUN, well = () => { if (!quiet && YOY_R_SAID && run === YOY_R_RUN) { YOY_R_SAID = false; yoyMsg(YOY_LOST || '', !!YOY_LOST, YOY_LOST ? yoyLoad : null); } };
  if (!from || !to || from > to) { if (!quiet) { yoyMsg('Pick a From date on or before the To date.', true); YOY_R_SAID = true; } return []; }
  const day = $('yoyDay').value || sdToday(), mode = $('yoyMode').value;
  const shift = Math.round((Date.parse(day) - Date.parse(yoyLyDay(day, mode))) / 864e5);
  const key = from + '|' + to + '|' + shift, errs = [];
  if (YOY_PD && window.LiveData) {                  // the new backend: the run from its days, no extra call
    const next = {};
    Object.keys(YOY_BRANDS).forEach(b => { next[b] = LiveData.range(YOY_PD, b, from, to, shift); });
    YOY_R = next; YOY_R_KEY = key;
    well();
    yoyRenderRange();
    return [];
  }
  const got = await Promise.all(Object.keys(YOY_BRANDS).map(b =>
    baCall({ live: 'range', brand: b, from, to, shift })
      .then(r => [b, r])
      .catch(e => { errs.push([YOY_BRANDS[b] + '\'s figures day by day', e]); return [b, null]; })));
  if (run !== YOY_R_RUN) return [];                  // (other dates were picked meanwhile)
  const next = key === YOY_R_KEY ? Object.assign({}, YOY_R) : {};
  got.forEach(([b, r]) => { if (r) next[b] = r; });
  YOY_R = next; YOY_R_KEY = key;
  yoyRenderRange();
  if (!errs.length) well();
  else if (!quiet) { yoyMsg(yoyBad(errs), true, () => yoyLoadRange(false)); YOY_R_SAID = true; }
  return errs;
}

/* ---------- the run, day by day ---------- */
function yoyRenderRange() {
  if (adsLeft('yoy')) return;
  const keys = (YOY_BRAND === 'ALL' ? Object.keys(YOY_BRANDS) : [YOY_BRAND]).filter(k => YOY_R[k]);
  if (!keys.length) return;
  const A = YOY_R[keys[0]], dates = A.dates || [], lyDates = A.lyDates || [];
  // Summed across the brands on view, by date; null where this year has no figure yet (a day still to come).
  const sum = (field, d) => {
    let t = null;
    keys.forEach(k => { const r = (YOY_R[k][field] || {})[d]; if (r) t = yoyAdd(t || yoyZero(), r); });
    return t;
  };
  const now = dates.map(d => sum('now', d)), last = lyDates.map(d => sum('last', d) || yoyZero());
  const today = sdToday(), shift = Math.round((Date.parse(dates[0]) - Date.parse(lyDates[0])) / 864e5);
  $('yoyLgRange').textContent = 'Last year, ' + (shift === 364 ? 'same weekday' : 'same date') + ' (' + yoyDate(lyDates[0], false) + ' – ' + yoyDate(lyDates[lyDates.length - 1]) + ')';

  // --- the four figures: days already finished, against the same days last year (today is on the cards above) ---
  let done = yoyZero(), lyDone = yoyZero(), nDone = 0;
  dates.forEach((d, i) => { if (d < today && now[i]) { done = yoyAdd(done, now[i]); lyDone = yoyAdd(lyDone, last[i]); nDone++; } });
  const lyAll = last.reduce(yoyAdd, yoyZero());
  $('yoyRsNowLbl').textContent = 'This year, ' + nDone + ' day' + (nDone === 1 ? '' : 's') + ' done';
  $('yoyRsNow').textContent = nDone ? yoyMoney(done.sales) : '—';
  $('yoyRsNowSub').textContent = nDone ? yoyInt(done.orders) + ' orders · ' + yoyInt(done.units) + ' units' : 'the run has not started yet';
  $('yoyRsLy').textContent = nDone ? yoyMoney(lyDone.sales) : '—';
  $('yoyRsLySub').textContent = nDone ? yoyInt(lyDone.orders) + ' orders' : '';
  const chg = $('yoyRsChg');
  if (nDone && lyDone.sales) {
    const p = Math.round((done.sales / lyDone.sales - 1) * 100);
    chg.textContent = (p > 0 ? '+' : '') + p + '%'; chg.className = 'val ' + (p >= 0 ? 'yoy-up' : 'yoy-down');
    $('yoyRsChgSub').textContent = (done.sales >= lyDone.sales ? '+' : '−') + yoyMoney(Math.abs(done.sales - lyDone.sales)) + ' in sales';
  } else { chg.textContent = '—'; chg.className = 'val'; $('yoyRsChgSub').textContent = ''; }
  $('yoyRsLyAll').textContent = yoyMoney(lyAll.sales);
  $('yoyRsLyAllSub').textContent = yoyInt(lyAll.orders) + ' orders over ' + dates.length + ' days' + (nDone && lyAll.sales ? ' · ' + Math.round(done.sales / lyAll.sales * 100) + '% matched so far' : '');

  // --- chart: this year beside last year, Black Friday / Cyber Monday marked ---
  const ev = yoyBfCm(Number(dates[0].slice(0, 4)));
  const marks = dates.map((d, i) => (d === ev.bf ? { i, text: 'Black Friday' } : d === ev.cm ? { i, text: 'Cyber Monday' } : null)).filter(Boolean);
  yoyBars($('yoyDays'), dates.map(d => yoyDate(d, false).replace(/^(\w+) /, '$1\n')), [
    { vals: now.map(r => (r ? r.sales : null)), fill: 'var(--yoy-now)', name: 'This year', part: dates.indexOf(today), dates },
    { vals: last.map(r => r.sales), fill: 'var(--yoy-ly)', name: 'Last year', dates: lyDates },
  ], null, null, marks);

  // --- the days ---
  const pct = (a, b) => { if (!b) return '—'; const p = Math.round((a / b - 1) * 100); return `<span class="${p >= 0 ? 'yoy-up' : 'yoy-down'}">${p > 0 ? '+' : ''}${p}%</span>`; };
  $('yoyRangeTable').innerHTML = `<table class="yoy-tbl"><thead><tr><th>Day</th><th>Sales</th><th>Orders</th><th>Units</th><th>Last year</th><th>Sales</th><th>Orders</th><th>Change</th></tr></thead><tbody>`
    + dates.map((d, i) => {
      const a = now[i], b = last[i], isToday = d === today;
      return `<tr><td>${yoyDate(d, false)}${d === ev.bf ? ' · BF' : d === ev.cm ? ' · CM' : ''}</td>`
        + `<td>${a ? yoyMoney(a.sales) + (isToday ? ' <span class="muted">(so far)</span>' : '') : '<span class="muted">—</span>'}</td><td>${a ? yoyInt(a.orders) : ''}</td><td>${a ? yoyInt(a.units) : ''}</td>`
        + `<td>${yoyDate(lyDates[i])}</td><td>${yoyMoney(b.sales)}</td><td>${yoyInt(b.orders)}</td><td>${a && !isToday ? pct(a.sales, b.sales) : ''}</td></tr>`;
    }).join('') + '</tbody></table>';
}

/* ---------- the page's answer in one line (PR 18): ahead of last year or behind, from the two figures the cards show ----------
 * name: "Today", "October 2026 to date"; a and b: this year's and last year's sales; when: up to when, in words. No line without last year's sales. */
function yoyAnswer(name, a, b, when) {
  const el = $('yoyAns');
  if (!el) return;
  if (!name || !(b > 0)) { el.innerHTML = ''; return; }
  const p = Math.round((a / b - 1) * 100), up = a >= b;
  el.innerHTML = `${name}: ` + (p === 0 ? '<b>level with last year</b>' : `<b class="${up ? 'yoy-up' : 'yoy-down'}">${Math.abs(p)}% ${up ? 'ahead of' : 'behind'} last year</b>, ${yoyBig(Math.abs(a - b))} ${up ? 'more' : 'less'}`)
    + (when ? ` <small>${when}</small>` : '');
}

/* ---------- the brands on view, merged hour by hour ---------- */
function yoyView() {
  const keys = (YOY_BRAND === 'ALL' ? Object.keys(YOY_BRANDS) : [YOY_BRAND]).filter(k => YOY[k]);
  if (!keys.length) return null;
  const merge = f => {
    const lists = keys.map(k => YOY[k][f] || []);
    const n = Math.max(0, ...lists.map(l => l.length));
    return [...Array(n).keys()].map(i => lists.reduce((t, l) => yoyAdd(t, l[i]), yoyZero()));
  };
  const A = YOY[keys[0]];
  return { keys, day: A.day, ly: A.ly, lw: A.lw, asOf: A.asOf, now: merge('now'), last: merge('last'), lastWeek: merge('lastWeek') };
}

/* ---------- painting ---------- */
// Stage 6: the data line (core/page-kit.js): Amazon's orders to when, and the ad report asked when — a red dot when a live day's
// figures are over 24 h old. A past day is whole: no age.
function yoyDataLine(V, live) {
  const el = $('yoyDataLine');
  if (!el || typeof pkDataLine !== 'function') return;
  const adAt = V.keys.map(k => YOY[k] && YOY[k].ads && YOY[k].ads.at).filter(Boolean).sort()[0] || '';
  el.innerHTML = pkDataLine([
    { name: 'Amazon orders', at: live ? V.asOf : '', txt: live ? 'to ' + yoyTime(V.asOf) + ' PT' : yoyDate(V.day, false) + ' (whole day)' },
    { name: 'Ad report', at: live ? adAt : '', txt: adAt ? 'asked ' + yoyTime(adAt) + ' PT' : '' },
  ], { label: 'Data' });
}
function yoyRender() {
  if (adsLeft('yoy')) return;
  const V = yoyView();
  if (!V) return;
  const live = V.day === sdToday();
  yoyDataLine(V, live);
  const n = V.now.length;                                     // hours read so far (the last one is a part hour when live)
  const pt = sdPT(Date.parse(V.asOf));
  const frac = live ? Math.max(0.02, (pt.getMinutes() + pt.getSeconds() / 60) / 60) : 1;
  // Last year (or last week) by the same moment: its completed hours, plus the same share of the current one.
  const sameTime = rows => {
    if (!live) return rows.reduce(yoyAdd, yoyZero());
    let t = yoyZero();
    rows.forEach((r, i) => { if (i < n - 1) t = yoyAdd(t, r); else if (i === n - 1) t = yoyAdd(t, yoyScale(r, frac)); });
    return t;
  };
  const today = V.now.reduce(yoyAdd, yoyZero());
  const lySame = sameTime(V.last), lwSame = sameTime(V.lastWeek);
  const lyDay = V.last.reduce(yoyAdd, yoyZero());
  const upTo = live ? ' by ' + yoyTime(V.asOf) : '';

  // --- cards ---
  const delta = (id, a, b) => {
    const el = $(id);
    if (!b) { el.textContent = '—'; el.className = 'val'; return; }
    const p = Math.round((a / b - 1) * 100);
    el.textContent = (p > 0 ? '+' : '') + p + '%';
    el.className = 'val ' + (p >= 0 ? 'yoy-up' : 'yoy-down');
  };
  // Layout A (2026-11-20): short card lines ("was $X"); the dates once, in the comparison line above the sections.
  const dayWin = live ? 'to ' + yoyTime(V.asOf) + ' PT' : yoyDate(V.day, false);
  $('yoyTodayLbl').innerHTML = yoyLbl(live ? 'Sales today' : 'Sales', yoyScope(dayWin));
  if ($('yoyPaceLbl')) $('yoyPaceLbl').innerHTML = yoyLbl('Pace for the day', yoyScope(live ? 'whole day' : yoyDate(V.day, false)));
  yoyPut('yoyToday', today.sales);
  $('yoyTodaySub').textContent = yoyInt(today.orders) + ' orders';
  delta('yoyVsLy', today.sales, lySame.sales);
  yoyPut('yoyVsLySub', lySame.sales, 'was ');
  delta('yoyVsLw', today.sales, lwSame.sales);
  yoyPut('yoyVsLwSub', lwSame.sales, 'was ');
  yoyAnswer(live ? 'Today' : yoyDate(V.day, false), today.sales, lySame.sales, live ? 'to ' + yoyTime(V.asOf) + ' PT, both years' : 'the whole day');
  $('yoyCmp').textContent = (live ? 'Today, ' + yoyDate(V.day, false) + ', to ' + yoyTime(V.asOf) + ' PT' : yoyDate(V.day))
    + ' · compared with ' + yoyDate(V.ly) + ' (same weekday last year) and ' + yoyDate(V.lw, false) + ' (last week)' + (live ? ', both to the same time' : '');
  $('yoyLyDay').textContent = yoyMoney(lyDay.sales);
  $('yoyLyDaySub').textContent = (lyDay.sales ? Math.round(today.sales / lyDay.sales * 100) + '% of it reached · ' : '') + yoyInt(lyDay.orders) + ' orders';
  if (live && lySame.sales > 0) {
    yoyPut('yoyPace', today.sales * lyDay.sales / lySame.sales);
    yoyPut('yoyPaceSub', lyDay.sales, 'last year’s whole day ');
  } else {
    if (live) $('yoyPace').textContent = '—'; else yoyPut('yoyPace', today.sales);
    $('yoyPaceSub').textContent = live ? 'needs last year’s sales by this hour' : 'the day is closed';
  }
  // Average order: sales ÷ orders, against last year by the same time.
  const aov = r => (r.orders ? r.sales / r.orders : 0);
  $('yoyAov').textContent = today.orders ? '$' + aov(today).toFixed(2) : '—';
  $('yoyAovSub').textContent = (today.orders ? (today.units / today.orders).toFixed(2) + ' units an order' : '')
    + (lySame.orders ? ' · last year $' + aov(lySame).toFixed(2) : '');
  $('yoySalesNote').textContent = live ? 'to ' + yoyTime(V.asOf) + ' PT' : yoyDate(V.day);

  const amzAds = yoyRenderAds(V, today);
  // The table beside the hourly chart: every measure for the day on view, last year and last week.
  const pace = live && lySame.sales > 0 ? today.sales * lyDay.sales / lySame.sales : null;
  const lwDayA = V.lastWeek.reduce(yoyAdd, yoyZero()), money2 = r => (r.orders ? '$' + aov(r).toFixed(2) : '—');
  yoyTableCard('yoyAmzTbl', 'Today against', [live ? 'Today' : yoyDate(V.day, false), 'Last year', 'Last week'], [
    ['Sales', [yoyMoney(today.sales), yoyMoney(lySame.sales), yoyMoney(lwSame.sales)]],
    ['Orders', [yoyInt(today.orders), yoyInt(lySame.orders), yoyInt(lwSame.orders)]],
    ['Units', [yoyInt(today.units), yoyInt(lySame.units), yoyInt(lwSame.units)]],
    ['Average order', [money2(today), money2(lySame), money2(lwSame)]],
    ['Whole day', [pace ? 'pace ' + yoyMoney(pace) : yoyMoney(today.sales), yoyMoney(lyDay.sales), yoyMoney(lwDayA.sales)]],
    ['Ad spend', [amzAds ? yoyMoney(amzAds.spend) : '—', '—', amzAds && amzAds.lwSpend != null ? yoyMoney(amzAds.lwSpend) + ' (day)' : '—']],
    ['Organic sales', [amzAds ? yoyMoney(Math.max(0, today.sales - amzAds.sales)) : '—', '—', '—']],
    ['Clicks · CPC', [amzAds ? yoyInt(amzAds.clicks) + (amzAds.clicks ? ' · $' + (amzAds.spend / amzAds.clicks).toFixed(2) : '') : '—', '—', '—']],
  ]);
  yoyRenderPeriod(V, today, lySame, lyDay);
  try { yoyRenderTrend(V, today, lySame, lyDay); } catch (e) { $('yoyTrendNote').textContent = 'Could not draw the trend (' + e.message + ')'; }

  // --- legends ---
  $('yoyLgNow').textContent = live ? 'Today' : yoyDate(V.day);
  $('yoyLgLy').textContent = yoyDate(V.ly) + ' (last year)';
  $('yoyLgLw').textContent = yoyDate(V.lw, false) + ' (last week)';

  // --- charts ---
  const hours = [...Array(24).keys()];
  yoyBars($('yoyHours'), hours.map(yoyHour), [
    { vals: hours.map(h => V.now[h] ? V.now[h].sales : null), fill: 'var(--yoy-now)', name: live ? 'Today' : yoyDate(V.day, false), part: live ? n - 1 : -1 },
    { vals: hours.map(h => V.last[h] ? V.last[h].sales : 0), fill: 'var(--yoy-ly)', name: yoyDate(V.ly) },
  ], { vals: hours.map(h => V.lastWeek[h] ? V.lastWeek[h].sales : 0), name: yoyDate(V.lw, false) }, h => yoyHour(h) + '–' + yoyHour((h + 1) % 24));

  const cum = rows => { let t = 0; return hours.map(h => (rows[h] ? (t += rows[h].sales) : null)); };
  const cNow = cum(V.now), cLy = cum(V.last), cLw = cum(V.lastWeek);
  yoyLines($('yoyCum'), hours.map(yoyHour), [
    { vals: cLy, stroke: 'var(--yoy-ly)', name: yoyDate(V.ly), end: yoyK(lyDay.sales) + ' last year' },
    { vals: cLw, stroke: 'var(--yoy-lw)', dash: true, name: yoyDate(V.lw, false), end: yoyK(cLw.filter(v => v != null).pop() || 0) + ' last week' },
    { vals: cNow, stroke: 'var(--yoy-now)', width: 3, name: live ? 'Today' : yoyDate(V.day, false), end: yoyK(today.sales) + (live ? ' so far' : '') },
  ]);

  yoyTable(V, live, n);
}

/* Layout A's table beside each hourly chart: rows = measures, columns = the day on view and its comparisons (first bold). */
function yoyTableCard(id, title, cols, rows) {
  $(id).innerHTML = `<h2 class="sd-h2">${title}</h2><table><thead><tr><th></th>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>`
    + rows.map(r => `<tr><td>${r[0]}</td>${r[1].map((v, i) => `<td>${i === 0 ? '<b>' + v + '</b>' : v}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
}

/* ---------- the advertising row: Sponsored Products + Brands + Display from the Ads API, stored by the backend ----------
 * YOY[brand].ads = { at, types, days: { 'YYYY-MM-DD': { impressions, clicks, spend, orders, sales } }, err } and
 * YOY[brand].week = the 7 days to the day on view, by day, from the Sales API (Pricing-API/SalesLive.gs).
 * The big figure is the day on view; under it, yesterday and the 7 days (Ravi, 2026-11-20: "do for this day and this week").
 * Amazon's ad figures for today run behind the sales figures, so TACoS today reads a little low early in the day. */
function yoyRenderAds(V, today) {
  const ads = V.keys.map(k => YOY[k].ads).filter(a => a && a.days);
  const Z = () => ({ impressions: 0, clicks: 0, spend: 0, orders: 0, sales: 0 });
  const sum = d => { let t = null; ads.forEach(a => { const r = a.days[d]; if (r) { t = t || Z(); for (const f in t) t[f] += Number(r[f]) || 0; } }); return t; };
  const salesOn = {};                                            // date → all Amazon sales (Sales API), brands on view
  V.keys.forEach(k => (YOY[k].week || []).forEach(r => { const d = String(r.t).slice(0, 10); salesOn[d] = (salesOn[d] || 0) + (r.sales || 0); }));
  salesOn[V.day] = today.sales;                                  // the hourly figure is the freshest for the day on view
  const yd = sdShift(V.day, -1), week = [...Array(7).keys()].map(i => sdShift(V.day, i - 6));
  const A = sum(V.day), Y = sum(yd);
  const Wk = week.reduce((t, d) => { const r = sum(d); if (r) for (const f in t) t[f] += r[f]; return t; }, Z());
  const wkSales = week.reduce((t, d) => t + (salesOn[d] || 0), 0), haveWk = week.every(d => salesOn[d] != null);
  const ids = ['yoyAdSpend', 'yoyTacos', 'yoyAcos', 'yoyAdSales', 'yoyOrganic', 'yoyClicks'];
  const pc = (a, b) => (b > 0 ? (a / b * 100).toFixed(1) + '%' : '—');
  // The ad cards' window and scope: the day on view (its ad report runs behind the sales), the brands.
  const adWin = yoyScope(V.day === sdToday() ? 'today' : yoyDate(V.day, false));
  if ($('yoyAdSpendLbl')) $('yoyAdSpendLbl').innerHTML = yoyLbl('Ad spend', adWin);
  if ($('yoyAdSalesLbl')) $('yoyAdSalesLbl').innerHTML = yoyLbl('Ad sales', adWin);
  if (!A) {
    ids.forEach(id => { $(id).textContent = '—'; $(id + 'Sub').textContent = ''; });
    const err = V.keys.map(k => YOY[k].ads && YOY[k].ads.err).filter(Boolean)[0];
    $('yoyAdsNote').textContent = err ? 'Could not read the ad report (' + err + ')' : 'Waiting for Amazon’s ad report (it can take up to an hour)';
    $('yoyAdSpendSub').textContent = 'waiting for Amazon’s ad report';
    return null;
  }
  const at = ads.map(a => a.at).filter(Boolean).sort()[0];
  const types = [...new Set(ads.flatMap(a => a.types || ['Products']))];
  $('yoyAdsNote').textContent = 'Ads: Sponsored ' + types.join(' + ') + (at ? ' · report asked at ' + yoyTime(at) + ' PT, so it runs behind the sales' : '');
  const sub = (y, w) => [Y ? 'Yesterday ' + y : '', haveWk || w !== null ? '7 days ' + w : ''].filter(Boolean).join(' · ');
  yoyPut('yoyAdSpend', A.spend);
  $('yoyAdSpendSub').innerHTML = sub(Y && yoyBig(Y.spend), yoyBig(Wk.spend));
  $('yoyTacos').textContent = pc(A.spend, today.sales);
  $('yoyTacosSub').textContent = sub(Y && pc(Y.spend, salesOn[yd]), haveWk ? pc(Wk.spend, wkSales) : null) || 'ad spend ÷ all sales';
  $('yoyAcos').textContent = pc(A.spend, A.sales);
  $('yoyAcosSub').textContent = (A.spend ? 'ROAS ' + (A.sales / A.spend).toFixed(2) : '') + (Y && Y.sales ? ' · yesterday ' + pc(Y.spend, Y.sales) : '');
  yoyPut('yoyAdSales', A.sales);
  $('yoyAdSalesSub').textContent = yoyInt(A.orders) + ' ad orders · ' + pc(A.sales, today.sales) + ' of all sales';
  const org = Math.max(0, today.sales - A.sales);
  $('yoyOrganic').textContent = yoyMoney(org);
  $('yoyOrganicSub').textContent = pc(org, today.sales) + ' of all sales' + (haveWk ? ' · 7 days ' + pc(Math.max(0, wkSales - Wk.sales), wkSales) : '');
  $('yoyClicks').textContent = yoyInt(A.clicks);
  $('yoyClicksSub').textContent = (A.clicks ? 'CPC $' + (A.spend / A.clicks).toFixed(2) : 'CPC —') + ' · CTR ' + pc(A.clicks, A.impressions) + ' · 7 days CPC ' + (Wk.clicks ? '$' + (Wk.spend / Wk.clicks).toFixed(2) : '—');
  A.lwSpend = (sum(V.lw) || {}).spend;            // last week's same day, for the table beside the chart
  return A;
}

/* One finished Amazon day for a brand, as [sales, units, orders] (2026-11-21 fix, the same as live.html's amzDay). The
 * nightly history starts at 5 AM IST, mid-afternoon of the day before in Pacific time, so its newest day is only part of a
 * day (19 Nov CPC read $23,114 against Amazon's whole $38,900). The Sales API's 7 days to the day on view come first, the
 * history after; a day still running in Pacific time is never taken from either. */
function yoyAmzDay(H, k, d, T) {
  if (d === sdToday()) return null;
  if (d < T) { const w = ((YOY[k] || {}).week || []).find(x => String(x.t).slice(0, 10) === d); if (w) return [w.sales || 0, w.units || 0, w.orders || 0]; }
  return ((H && H.d && H.d[k]) || {})[d] || null;
}

/* ---------- WEEK / MONTH / QUARTER / YEAR to date (Ravi, 2026-11-20) — the same as live.html's renderPeriod ----------
 * YOY_HIST = ?live=hist → { through, d: { SP, CPC: { date: [sales, units, orders] } }, ads: { SP, CPC: { date: [impr,
 * clicks, spend, orders, sales] } } } — the nightly history (Pricing-API/SalesLive.gs liveHist_), read once and again every
 * ten minutes while a period is on view. A period to date = its finished days from that history (Amazon days it has not
 * reached yet come from the live week) + today's live figures. Last year: week = the same weekdays 364 days back; month,
 * quarter and year = the same calendar dates; last year's "today" is scaled to the same moment by last year's Amazon shape.
 * Ad spend: the live report (Products + Brands
 * + Display) where it reaches, the nightly Sponsored Products figure before; TACoS only over the days that have ad figures. */
let YOY_PERIOD = 'day';
// Named YOY_HIST*, not YOY_H*: YOY_H is the charts' height further down this file.
let YOY_HIST = null, YOY_HIST_AT = 0, YOY_HIST_BUSY = false, YOY_HIST_ERR = '';
// At most one read per ten minutes, failed or not — a failing read must not be retried on every redraw.
async function yoyLoadHist(force) {
  if (YOY_HIST_BUSY || (!force && YOY_HIST_AT && Date.now() - YOY_HIST_AT < 10 * 60 * 1000)) return;
  YOY_HIST_BUSY = true; YOY_HIST_AT = Date.now();
  try {
    // The new backend's history whenever it answers (whole days, Meta included) — even when the day on view came from Apps Script.
    let h = null;
    if (window.LiveData) { try { h = LiveData.hist(YOY_PD || await LiveData.load()); } catch (e) { h = null; } }
    YOY_HIST = h || await baCall({ live: 'hist', day: $('yoyDay').value || sdToday() }); YOY_HIST_ERR = '';
  }
  catch (e) { YOY_HIST_ERR = readErrWhy(e); }
  finally { YOY_HIST_BUSY = false; }
  yoyRender();
}
// The history could not be read: why, and "Try again" (it is not asked for again by itself for ten minutes).
function yoyHistNote(id, what) {
  const el = $(id);
  el.textContent = YOY_HIST_ERR ? `${what} could not be read: ${YOY_HIST_ERR}.` : 'Reading the history…';
  if (YOY_HIST_ERR) adsKit(() => el.insertAdjacentHTML('beforeend', ' ' + pkRetryBtn('yoy-hist', () => yoyLoadHist(true))));
}
function yoyCard(cls, k, v, sub, vcls, title) {
  return `<div class="sd-card ${cls}"${title ? ` title="${title}"` : ''}><div class="lbl">${k}</div><div class="val${vcls ? ' ' + vcls : ''}">${v}</div><div class="sub">${sub || ''}</div></div>`;
}
/* The periods (Ravi, 2026-11-20: "add yesterday; week Sunday to Saturday; month 1 to 30/31; a quarter we can change; our
 * year runs April to March") — the same as live.html's periodRange. Weeks run Sunday–Saturday against the same weekdays a
 * year back (364 days); months, quarters and years against the same dates. Quarters and years are the financial ones: Q1
 * Apr–Jun, Q2 Jul–Sep, Q3 Oct–Dec, Q4 Jan–Mar; FY 2026-27 = 1 Apr 2026 – 31 Mar 2027. A past month or quarter counts whole. */
const YOY_PICK = { month: '', quarter: '' };
function yoyFyQ(mk) { const y = Number(mk.slice(0, 4)), m = Number(mk.slice(5, 7)); return { fy: m >= 4 ? y : y - 1, q: m >= 4 ? Math.floor((m - 4) / 3) + 1 : 4, qStart: y + '-' + String(m >= 4 ? Math.floor((m - 4) / 3) * 3 + 4 : 1).padStart(2, '0') }; }
const yoyFyName = fy => 'FY ' + fy + '-' + String((fy + 1) % 100).padStart(2, '0');
const yoyMonthEnd = mk => { const [y, m] = mk.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const yoyAddMonths = (mk, n) => { const [y, m] = mk.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const yoyMLabel = (mk, short) => new Date(mk + '-15T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', month: short ? 'short' : 'long', year: 'numeric' });
function yoyPeriodRange(P, T, pick) {
  const sh = (d, n) => sdShift(d, n);
  if (P === 'yesterday') { const y = sh(T, -1); return { start: y, end: y, today: false, sameWeekday: true, name: 'Yesterday', label: 'Yesterday, ' + yoyDate(y) }; }
  if (P === 'week') return { start: sh(T, -new Date(T + 'T12:00:00Z').getUTCDay()), end: T, today: true, sameWeekday: true, name: 'Week', label: 'This week, Sunday to today' };
  if (P === 'month') {
    const mk = pick && pick < T.slice(0, 7) ? pick : T.slice(0, 7), cur = mk === T.slice(0, 7);
    return { start: mk + '-01', end: cur ? T : yoyMonthEnd(mk), today: cur, name: 'Month', label: yoyMLabel(mk) + (cur ? ' to date' : ' (whole month)') };
  }
  if (P === 'quarter') {
    const now = yoyFyQ(T.slice(0, 7)).qStart, qs = pick && pick < now ? pick : now, f = yoyFyQ(qs), qe = yoyMonthEnd(yoyAddMonths(qs, 2)), cur = T <= qe;
    return { start: qs + '-01', end: cur ? T : qe, today: cur, name: 'Q' + f.q, label: `Q${f.q} ${yoyFyName(f.fy)} · ${yoyMLabel(qs, true).split(' ')[0]}–${yoyMLabel(yoyAddMonths(qs, 2), true)}${cur ? ' to date' : ' (whole quarter)'}` };
  }
  const f = yoyFyQ(T.slice(0, 7));
  return { start: f.fy + '-04-01', end: T, today: true, name: 'Year', label: yoyFyName(f.fy) + ' to date (from 1 April)' };
}
function yoyFillPick(H, T) {
  const sel = $('yoyPick'), P = YOY_PERIOD;
  if (P !== 'month' && P !== 'quarter') { sel.hidden = true; return; }
  const first = (Object.keys((H && H.d && H.d.SP) || {}).sort()[0] || T).slice(0, 7), now = T.slice(0, 7), opts = [];
  if (P === 'month') for (let mk = now; mk >= first; mk = yoyAddMonths(mk, -1)) opts.push([mk, yoyMLabel(mk) + (mk === now ? ' (this month)' : '')]);
  else { const seen = {}; for (let mk = now; mk >= first; mk = yoyAddMonths(mk, -1)) { const f = yoyFyQ(mk); if (seen[f.qStart] || f.qStart < first) continue; seen[f.qStart] = 1; opts.push([f.qStart, `Q${f.q} ${yoyFyName(f.fy)} · ${yoyMLabel(f.qStart, true).split(' ')[0]}–${yoyMLabel(yoyAddMonths(f.qStart, 2), true)}`]); } }
  if (!opts.length) { sel.hidden = true; return; }
  const want = YOY_PICK[P] || opts[0][0];
  if (sel.dataset.p !== P || sel.dataset.n !== String(opts.length)) { sel.innerHTML = opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join(''); sel.dataset.p = P; sel.dataset.n = String(opts.length); }
  sel.value = want; sel.hidden = false;
}
function yoyRenderPeriod(V, tot, lySame, lyDay) {
  $('paneYoy').dataset.period = YOY_PERIOD;
  if (!['month', 'quarter'].includes(YOY_PERIOD)) $('yoyPick').hidden = true;
  // the dates in words beside the buttons (ads/ads-dates.js): the day or the period on screen and the days of last year it is against
  const says = (a, z, la, lz) => adsKit(() => adsWhen('yoyWhen', a, z, { was: { from: la, to: lz } }));
  says(YOY_PERIOD === 'day' ? V.day : '', V.day, V.ly, V.ly);
  if (YOY_PERIOD === 'day') return;
  yoyAnswer('');                                     // the period's own line comes with its figures below
  if (YOY_PERIOD === 'products') { yoyRenderProducts(); return; }
  const H = YOY_HIST, amzK = V.keys, T = V.day;
  yoyLoadHist();                                     // a no-op unless ten minutes have passed
  if (YOY_PERIOD === 'events') { if (H && H.d) yoyRenderEvents(V, tot, lySame, lyDay, H); else { yoyHistNote('yoyPnote', 'The history'); $('yoyEvents').innerHTML = ''; } return; }
  if (!H || !H.d) { yoyHistNote('yoyPnote', 'The history for the period'); $('yoyPAmz').innerHTML = ''; return; }
  const sh = (d, n) => sdShift(d, n);
  const lyDate = d => { const y = Number(d.slice(0, 4)) - 1, md = d.slice(5) === '02-29' ? '02-28' : d.slice(5); return y + '-' + md; };
  const PR = yoyPeriodRange(YOY_PERIOD, T, YOY_PICK[YOY_PERIOD]), start = PR.start, end = PR.end, live = PR.today;
  const lyOf = d => (PR.sameWeekday ? sh(d, -364) : lyDate(d));
  says(start, end, lyOf(start), lyOf(end));
  // The whole days of the period; the day on view, when it is in it, is added from its live figures below.
  const days = []; for (let d = start; d <= end; d = sh(d, 1)) if (d !== T) days.push(d);
  if (!live) tot = yoyZero();
  const lyFrac = V.day === sdToday() && lyDay.sales > 0 ? lySame.sales / lyDay.sales : 1;
  yoyFillPick(H, T);
  const Z = () => ({ sales: 0, units: 0, orders: 0 });
  const addRow = (t, r, f) => { if (r) { t.sales += (r[0] || 0) * (f || 1); t.units += (r[1] || 0) * (f || 1); t.orders += (r[2] || 0) * (f || 1); } return t; };
  const best = { amz: null }, byDay = {};
  const amz = Z(), amzLy = Z();
  days.forEach(d => { const t = Z(); amzK.forEach(k => addRow(t, yoyAmzDay(H, k, d, T))); addRow(amz, [t.sales, t.units, t.orders]); byDay[d] = { a: t.sales }; if (!best.amz || t.sales > best.amz[1]) best.amz = [d, t.sales]; });
  amz.sales += tot.sales; amz.units += tot.units; amz.orders += tot.orders; if (live) byDay[T] = { a: tot.sales };
  days.forEach(d => amzK.forEach(k => addRow(amzLy, (H.d[k] || {})[lyOf(d)])));
  if (live) amzK.forEach(k => addRow(amzLy, (H.d[k] || {})[lyOf(T)], lyFrac));
  let spend = 0, adFrom = '';
  days.concat(live ? [T] : []).forEach(d => amzK.forEach(k => {
    const live = (((YOY[k].ads || {}).days) || {})[d], old = ((H.ads || {})[k] || {})[d];
    const s = live ? live.spend : old ? old[2] : null;
    if (s != null) { spend += Number(s) || 0; if (!adFrom || d < adFrom) adFrom = d; }
  }));
  let adA = 0; Object.keys(byDay).forEach(d => { if (adFrom && d >= adFrom) adA += byDay[d].a; });
  const NAME = PR.name;
  const range = (a, b) => (a === b ? yoyDate(a) : yoyDate(a, false) + ' – ' + yoyDate(b));
  const first = Object.keys(H.d.SP || {}).sort()[0] || '';
  $('yoyPnote').innerHTML = `<b>${PR.label}</b> · ${range(start, end)} against ${range(lyOf(start), lyOf(end))}${PR.sameWeekday ? ' (same weekdays)' : ''}`
    + (live && V.day === sdToday() ? ` · today to ${yoyTime(V.asOf)} PT, last year to the same time` : live ? '' : ' · whole days')
    + ` · history to ${H.through ? yoyDate(H.through, false) : '—'}`
    + (first && lyOf(start) < first ? ` · <b>last year is only partly in the history</b> (it starts ${yoyDate(first)})` : '');
  const pc = (a, b) => (b > 0 ? (a / b * 100).toFixed(1) + '%' : '—');
  const chg = (a, b) => { if (!b) return ['—', '']; const p = Math.round((a / b - 1) * 100); return [(p > 0 ? '+' : '') + p + '%', p >= 0 ? 'yoy-up' : 'yoy-down']; };
  const aov = r => (r.orders ? '$' + (r.sales / r.orders).toFixed(2) : '—');
  const adNote = adFrom && adFrom > start ? ' · ads from ' + yoyDate(adFrom, false) : '';
  const [cZ, kZ] = chg(amz.sales, amzLy.sales);
  yoyAnswer(PR.label.replace(/ \((whole|from)[^)]*\)$/, ''), amz.sales, amzLy.sales, live && V.day === sdToday() ? 'to ' + yoyTime(V.asOf) + ' PT, both years' : 'whole days');
  const sc = yoyScope(start, end);   // the period's calendar days and the brands, after each money card's label
  $('yoyPAmz').innerHTML =
    yoyCard('sd-b-cyan', yoyLbl(NAME + ' sales', sc), yoyBig(amz.sales), yoyInt(amz.orders) + ' orders · ' + yoyInt(amz.units) + ' units')
    + yoyCard('sd-b-orange', 'vs last year', cZ, 'last year ' + yoyBig(amzLy.sales) + ' · ' + yoyInt(amzLy.orders) + ' orders', kZ)
    + yoyCard('sd-b-pink', 'Average order', aov(amz), amzLy.orders ? 'last year ' + aov(amzLy) : '')
    + yoyCard('yoy-b-spend', yoyLbl('Ad spend', sc), spend ? yoyBig(spend) : '—', adNote ? adNote.slice(3) : 'Products + Brands + Display')
    + yoyCard('yoy-b-tacos', 'TACoS', spend ? pc(spend, adA) : '—', 'ad spend ÷ Amazon sales' + adNote)
    + yoyCard('sd-b-indigo', 'Best day', best.amz ? yoyBig(best.amz[1]) : '—', best.amz ? yoyDate(best.amz[0], false) : 'today is the first day');
}

/* ---------- BY PRODUCT (Ravi, 2026-11-20: "Jan'25 to May'25 Ridhi month on month, Jan'25 to Mar'26 CPC — sales, ads /
 * organic, spend, orders, units, ASIN SKU wise") ----------
 * ?live=months (Pricing-API/SalesLive.gs liveMonths_), drawn by public/products.js (window.ProdReport, shared with live.html).
 * Here, unlike live.html, old Ads console reports can be uploaded (POST lads=put) and taken out again (lads=drop): Amazon's
 * Ads API keeps about 95 days, so that is the only way ad spend and organic sales reach the older months. Read once, then
 * every ten minutes; redrawn only when the data changed, so a search or scroll survives the five-minute refresh. */
let YOY_PROD = null, YOY_PROD_AT = 0, YOY_PROD_BUSY = false, YOY_PROD_ERR = '', YOY_PROD_DRAWN = '';
async function yoyPost(body) {
  if (!API || !API.url) throw new Error('Backend not configured — ' + (API_ERR || 'its address could not be read'));
  // text/plain keeps it a simple request: Apps Script cannot answer a CORS preflight.
  const res = await fetch(API.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(Object.assign({ key: API.key }, body)), redirect: 'follow' });
  const text = await res.text();
  try { return JSON.parse(text); } catch (e) { throw new Error('The backend did not answer with data: ' + text.slice(0, 120)); }
}
async function yoyLoadProducts(force) {
  // (one that failed waits a minute, or for "Try again": its own redraw asked for it again at once, without end)
  if (YOY_PROD_BUSY || (!force && (YOY_PROD || YOY_PROD_ERR) && Date.now() - YOY_PROD_AT < (YOY_PROD_ERR ? 1 : 10) * 60 * 1000)) return;
  YOY_PROD_BUSY = true; YOY_PROD_AT = Date.now();
  try { YOY_PROD = await baCall({ live: 'months' }); YOY_PROD_ERR = ''; }
  catch (e) { YOY_PROD_ERR = readErrWhy(e); }
  finally { YOY_PROD_BUSY = false; YOY_PROD_AT = Date.now(); }      // (from its answer: a slow one was asked for again at once)
  if (YOY_PERIOD === 'products') yoyRenderProducts();
}
function yoyRenderProducts() {
  if (adsLeft('yoy')) return;
  $('yoyPnote').innerHTML = '<b>By product</b> · Amazon.com sales month by month per ASIN or SKU since January 2025 · pick the brand and months below';
  const host = $('yoyProd');
  if (!window.ProdReport) { host.textContent = 'The report script did not load — reload Sellora.'; return; }
  yoyLoadProducts();
  if (!YOY_PROD) { host.innerHTML = `<p class="muted">${YOY_PROD_ERR ? `The report could not be read: ${staEsc(YOY_PROD_ERR)}. ${adsKit(() => pkRetryBtn('yoy-prod', () => yoyLoadProducts(true))) || ''}` : 'Reading the report…'}</p>`; return; }
  const stamp = YOY_PROD.at + '|' + YOY_PROD.adsAt + '|' + JSON.stringify(YOY_PROD.building);
  if (stamp === YOY_PROD_DRAWN && host.firstElementChild) return;
  YOY_PROD_DRAWN = stamp;
  window.ProdReport.render(host, YOY_PROD, {
    readFile: async file => (/\.xlsx$/i.test(file.name) ? lcReadXlsx(new Uint8Array(await file.arrayBuffer())) : lcCsv(await file.text())),
    upload: body => yoyPost(Object.assign({ lads: 'put' }, body)),
    drop: body => yoyPost(Object.assign({ lads: 'drop' }, body)),
    reload: () => { YOY_PROD_DRAWN = ''; yoyLoadProducts(true); },
  });
}

/* ---------- TREND (Ravi, 2026-11-20: "add day by day and week by week") ----------
 * The same as live.html's renderTrend: the last 30 days, or the last 26 weeks Monday to Sunday, this year beside the same
 * weekday last year (364 days back), for the brand on view (Amazon only). Days before the day on view come from the history
 * (?live=hist: Amazon SP/CPC), the day on view from the live figures; last
 * year's match for a live day is cut to the same time of day, as everywhere else on the screen. */
let YOY_TREND = 'day';
function yoyRenderTrend(V, tot, lySame, lyDay) {
  yoyLoadHist();                                     // a no-op unless ten minutes have passed
  const H = YOY_HIST;
  if (!H || !H.d) { yoyHistNote('yoyTrendNote', 'The history'); ['yoyTrendK', 'yoyTrendChart', 'yoyTrendTable'].forEach(id => { $(id).innerHTML = ''; }); return; }
  const amzK = V.keys, T = V.day, sh = (d, n) => sdShift(d, n);
  const lyFrac = T === sdToday() && lyDay.sales > 0 ? lySame.sales / lyDay.sales : 1;
  const Z = () => ({ a: 0, o: 0, haveA: false, spend: 0, adDays: 0 });
  const put = (t, r, f) => { if (!r) return; f = f || 1; t.a += (r[0] || 0) * f; t.haveA = true; t.o += (r[2] || 0) * f; };
  const day = (t, d) => {
    if (d === T) { t.a += tot.sales; t.o += tot.orders; t.haveA = true; }
    else amzK.forEach(k => put(t, yoyAmzDay(H, k, d, T)));
    { let s = null; amzK.forEach(k => { const live = (((YOY[k] || {}).ads || {}).days || {})[d], old = ((H.ads || {})[k] || {})[d]; const v = live ? live.spend : old ? old[2] : null; if (v != null) s = (s || 0) + Number(v); }); if (s != null) { t.spend += s; t.adDays++; } }
  };
  const lyDayOf = (t, d) => { const L = sh(d, -364), f = d === T ? lyFrac : 1; amzK.forEach(k => put(t, (H.d[k] || {})[L], f)); };
  const dow = (new Date(T + 'T12:00:00Z').getUTCDay() + 6) % 7, B = [];
  if (YOY_TREND === 'week') { const mon = sh(T, -dow); for (let w = 25; w >= 0; w--) { const a = sh(mon, -7 * w), ds = []; for (let i = 0; i < 7; i++) { const d = sh(a, i); if (d <= T) ds.push(d); } B.push({ a, ds }); } }
  else for (let i = 29; i >= 0; i--) { const d = sh(T, -i); B.push({ a: d, ds: [d] }); }
  B.forEach(b => { b.ty = Z(); b.ly = Z(); b.ds.forEach(d => { day(b.ty, d); lyDayOf(b.ly, d); }); b.part = b.ds.includes(T); b.v = b.ty.haveA ? b.ty.a : null; b.lv = b.ly.a; });
  const wk = YOY_TREND === 'week', unit = wk ? 'week' : 'day';
  const dn = (d, yr) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: yr ? 'numeric' : undefined });
  const lab = b => (wk ? dn(b.a, false).replace(/^\w+ /, '').replace(' ', '\n') : dn(b.a, false).replace(/^(\w+) /, '$1\n'));
  const name = b => (wk ? 'Week of ' + dn(b.a, true) + (b.part ? ' (to today)' : '') : dn(b.a, true));
  const partIdx = B[B.length - 1].part && T === sdToday() ? B.length - 1 : -1;
  yoyBars($('yoyTrendChart'), B.map(lab), [
    { vals: B.map(b => b.v), fill: 'var(--yoy-now)', name: 'This year', part: partIdx },
    { vals: B.map(b => b.lv), fill: 'var(--yoy-ly)', name: 'Last year (' + (wk ? 'week of ' : '') + '364 days back)' },
  ], null, i => name(B[i]));
  const has = B.filter(b => b.v != null), done = has.filter(b => !b.part);
  const tySum = has.reduce((t, b) => t + b.v, 0), lySum = has.reduce((t, b) => t + b.lv, 0);
  const chg = (a, b) => { if (!b) return ['—', '']; const p = Math.round((a / b - 1) * 100); return [(p > 0 ? '+' : '') + p + '%', p >= 0 ? 'yoy-up' : 'yoy-down']; };
  const [c, k] = chg(tySum, lySum), best = done.slice().sort((x, y) => y.v - x.v)[0];
  const avg = done.length ? done.reduce((t, b) => t + b.v, 0) / done.length : 0, lyAvg = done.length ? done.reduce((t, b) => t + b.lv, 0) / done.length : 0;
  const span = wk ? 'Last 26 weeks' : 'Last 30 days';
  $('yoyTrendK').innerHTML =
    yoyCard('sd-b-indigo', yoyLbl(span, yoyScope(B[0].a, T)), yoyBig(tySum), yoyInt(has.reduce((t, b) => t + b.ty.o, 0)) + ' orders')
    + yoyCard('sd-b-orange', 'vs last year', c, 'last year ' + yoyBig(lySum), k)
    + yoyCard('sd-b-teal', 'Average a ' + unit, done.length ? yoyBig(avg) : '—', done.length ? 'last year ' + yoyBig(lyAvg) + ' · finished ' + unit + 's' : '')
    + yoyCard('sd-b-pink', 'Best ' + unit, best ? yoyBig(best.v) : '—', best ? name(best) : '');
  const missA = B.some(b => !b.part && !b.ty.haveA);
  $('yoyTrendNote').textContent = `${span}${wk ? ', Monday to Sunday' : ''} · Amazon, ${amzK.map(x => YOY_BRANDS[x]).join(' + ')} · against the same weekday last year`
    + (missA ? ' · days the history has not reached yet show no bar' : '');
  const pct = (a, b) => { if (!b) return '—'; const p = Math.round((a / b - 1) * 100); return `<span class="${p >= 0 ? 'yoy-up' : 'yoy-down'}">${p > 0 ? '+' : ''}${p}%</span>`; };
  const pc = (a, b) => (b > 0 ? (a / b * 100).toFixed(1) + '%' : '—');
  $('yoyTrendTable').innerHTML = `<table class="yoy-tbl"><thead><tr><th>${wk ? 'Week of' : 'Day'}</th><th>Sales</th><th>Orders</th><th>Last year</th><th>Change</th><th>Ad spend</th><th>TACoS</th></tr></thead><tbody>`
    + B.slice().reverse().map(b => { const t = b.ty, so = b.part ? ' <span class="muted">(so far)</span>' : '';
      return `<tr><td>${dn(b.a, wk)}${wk && b.part ? ' · to today' : ''}</td><td>${b.v != null ? yoyMoney(b.v) + so : '—'}</td><td>${b.v != null ? yoyInt(t.o) : ''}</td><td>${yoyMoney(b.lv)}</td><td>${b.v != null ? pct(b.v, b.lv) : ''}</td>`
        + `<td>${t.adDays ? yoyMoney(t.spend) + (t.adDays < b.ds.length ? ' (' + t.adDays + 'd)' : '') : '—'}</td><td>${t.adDays && b.v ? pc(t.spend, b.v) : '—'}</td>` + '</tr>'; }).join('')
    + '</tbody></table>';
}

/* ---------- EVENTS (Ravi, 2026-11-20: "a literal Events tab — what the events are, and how we did") ----------
 * The same as live.html's renderEvents. Amazon's US shopping events, this year and last; to add next year's, one more line in
 * d, by year, [first day, last day] in Pacific dates. Each card: what the event is; Amazon sales on its days (from
 * the nightly history and today's live figures); against last year's event (a running one: the same number of days, the last
 * cut to the same moment); against our normal days (the 14 before it); ad spend and TACoS where ad figures reach; the best
 * day; and the days side by side with last year's. */
const YOY_EVENTS = [
  { name: 'Big Spring Sale', what: '7 days · open to all shoppers, with Prime-exclusive deals', d: { 2025: ['2025-03-25', '2025-03-31'], 2026: ['2026-03-25', '2026-03-31'] } },
  { name: 'Prime Day', what: '4 days · Prime members only', d: { 2025: ['2025-07-08', '2025-07-11'], 2026: ['2026-06-23', '2026-06-26'] } },
  { name: 'Prime Big Deal Days', what: '48 hours · Prime members only, early holiday deals', d: { 2025: ['2025-10-07', '2025-10-08'], 2026: ['2026-10-06', '2026-10-07'] } },
  { name: 'Black Friday Week & Cyber Monday', what: '12 days · Thanksgiving 26 Nov, Black Friday 27 Nov, Cyber Monday 30 Nov', d: { 2025: ['2025-11-20', '2025-12-01'], 2026: ['2026-11-19', '2026-11-30'] } },
];
function yoyRenderEvents(V, tot, lySame, lyDay, H) {
  const T = V.day, Y = Number(T.slice(0, 4)), amzK = V.keys, live = T === sdToday();
  const lyFrac = live && lyDay.sales > 0 ? lySame.sales / lyDay.sales : 1;
  const span = (a, b) => { const r = []; for (let d = a; d <= b; d = sdShift(d, 1)) r.push(d); return r; };
  const pc = (a, b) => (b > 0 ? (a / b * 100).toFixed(1) + '%' : '—');
  const chg = (a, b) => { if (!b) return ['—', '']; const p = Math.round((a / b - 1) * 100); return [(p > 0 ? '+' : '') + p + '%', p >= 0 ? 'yoy-up' : 'yoy-down']; };
  const day = d => {
    let a = 0, o = 0;
    if (d === T) { a = tot.sales; o += tot.orders; }
    else amzK.forEach(k => {
      const r = yoyAmzDay(H, k, d, T);
      if (r) { a += r[0]; o += r[2]; }
    });
    return { s: a, o, a };
  };
  const adOn = d => { let s = null; amzK.forEach(k => { const lv = ((YOY[k].ads || {}).days || {})[d], old = ((H.ads || {})[k] || {})[d]; const v = lv ? lv.spend : old ? old[2] : null; if (v != null) s = (s || 0) + Number(v); }); return s; };
  const sum = ds => ds.reduce((t, d) => { const x = day(d); t.s += x.s; t.o += x.o; t.a += x.a; return t; }, { s: 0, o: 0, a: 0 });
  const cards = YOY_EVENTS.map(ev => {
    const [a, b] = ev.d[Y] || [], [la, lb] = ev.d[Y - 1] || [];
    if (!a) return null;
    const all = span(a, b), n = all.length, done = all.filter(d => d <= T), k = done.length;
    const state = T < a ? 'soon' : T > b ? 'done' : 'live';
    const ly = la ? span(la, lb) : [], lyCmp = state === 'live' ? ly.slice(0, k) : ly;
    const ty = sum(done), lyT = sum(lyCmp), lyAll = sum(ly);
    if (state === 'live' && lyCmp.length === k && k) { const l = day(lyCmp[k - 1]); lyT.s -= l.s * (1 - lyFrac); lyT.o -= l.o * (1 - lyFrac); }
    // Per day: a live event's today counts as the part of a day that has gone by (last year's shape), not as a whole day.
    const daysIn = state === 'live' && done.includes(T) ? k - 1 + lyFrac : k;
    const base = sum(span(sdShift(a, -14), sdShift(a, -1))), baseDay = base.s / 14, perDay = daysIn > 0 ? ty.s / daysIn : 0;
    let spend = 0, adDays = 0; done.forEach(d => { const v = adOn(d); if (v != null) { spend += v; adDays++; } });
    const best = done.map(d => [d, day(d).s]).sort((x, y) => y[1] - x[1])[0];
    const pill = state === 'live' ? `Live · day ${k} of ${n}` : state === 'done' ? 'Done' : `In ${Math.round((Date.parse(a) - Date.parse(T)) / 864e5)} days`;
    const [cL, kL] = chg(ty.s, lyT.s);
    const N = (k2, v, s, cls) => `<div class="yoy-ev-n"><div class="k">${k2}</div><div class="v${cls ? ' ' + cls : ''}">${v}</div><div class="s">${s}</div></div>`;
    const nums = state === 'soon'
      ? N('Last year’s event', yoyMoney(lyAll.s), la ? yoyDate(la, false) + ' – ' + yoyDate(lb) : '—')
        + N('Last year per day', ly.length ? yoyMoney(lyAll.s / ly.length) : '—', yoyInt(lyAll.o) + ' orders')
        + N('Our normal day now', yoyMoney(baseDay), 'average of the last 14 days')
        + N('Starts', yoyDate(a, false), n + ' days')
      : N('Sales' + (state === 'live' ? ' so far' : ''), yoyMoney(ty.s), yoyInt(ty.o) + ' orders')
        + N('vs last year', cL, (state === 'live' ? 'first ' + k + ' days' : 'whole event') + ': ' + yoyMoney(lyT.s), kL)
        + N('Lift vs normal', baseDay > 0 && k ? (perDay / baseDay).toFixed(1) + '×' : '—', yoyMoney(perDay) + '/day vs ' + yoyMoney(baseDay) + '/day before')
        + N('Ad spend · TACoS', adDays ? yoyK(spend) : '—', adDays ? 'TACoS ' + pc(spend, ty.a) + (adDays < k ? ' · ' + adDays + ' of ' + k + ' days' : '') : 'no ad figures for these days');
    const W2 = 420, H2 = 96, m = Math.max(n, ly.length), slot = (W2 - 10) / m, bw = Math.min(26, slot / 2.4);
    const vals = all.map(d => (d <= T ? day(d).s : null)), lv = ly.map(d => day(d).s), mx = Math.max(1, ...vals.filter(v => v != null), ...lv);
    let svg = `<svg viewBox="0 0 ${W2} ${H2 + 14}" role="img" aria-label="${ev.name} day by day">`;
    for (let i = 0; i < m; i++) {
      const x = 5 + slot * i + slot / 2, hL = lv[i] != null ? lv[i] / mx * H2 : 0, hT = vals[i] != null ? vals[i] / mx * H2 : 0;
      if (lv[i] != null) svg += `<rect class="yoy-bar" x="${x - bw - 1}" y="${H2 - hL}" width="${bw}" height="${hL}" rx="2" fill="var(--yoy-ly)" opacity=".55"/>`;
      if (vals[i] != null) svg += `<rect class="yoy-bar" x="${x + 1}" y="${H2 - hT}" width="${bw}" height="${hT}" rx="2" fill="${state === 'live' && i === k - 1 ? 'var(--live)' : 'var(--yoy-now)'}"/>`;
      svg += `<rect x="${x - slot / 2}" y="0" width="${slot}" height="${H2}" fill="transparent" class="yoy-hit"/>`;
      if (m <= 14 && i < n) svg += `<text x="${x}" y="${H2 + 12}" text-anchor="middle">${yoyDate(all[i], false).split(' ')[1]}</text>`;
    }
    svg += '</svg>';
    // The mini chart's hover tip (page-kit.js, the same tip as every chart): the day, this year and last year, a gap as "no data".
    const tip = i => pkTipHtml(i < n ? yoyDate(all[i], false) : 'Day ' + (i + 1), [
      { c: state === 'live' && i === k - 1 ? '#E11D48' : 'var(--yoy-now)', t: 'This year', v: vals[i] != null ? yoyMoney(vals[i]) : null, sq: true },
      { c: 'var(--yoy-ly)', t: 'Last year' + (ly[i] ? ' (' + yoyDate(ly[i], false) + ')' : ''), v: lv[i] != null ? yoyMoney(lv[i]) : null, sq: true }]);
    const wire = { n: m, W: W2, at: i => 5 + slot * i + slot / 2, html: tip, label: ev.name + ' day by day' };
    return { state, a, wire, html: `<article class="yoy-evcard ${state}">
      <div class="yoy-ev-h"><h3>${ev.name}</h3><span class="yoy-ev-pill">${pill}</span></div>
      <p class="yoy-ev-what">${yoyDate(a, false)} – ${yoyDate(b)} · ${ev.what}</p>
      <div class="yoy-ev-nums">${nums}</div>
      ${state === 'soon' ? '' : `<div class="yoy-ev-mini">${svg}</div>`}
      <div class="yoy-ev-foot">${state === 'soon' ? 'Last year’s figures shown until it starts.' : `Best day ${best ? yoyDate(best[0], false) + ' ' + yoyMoney(best[1]) : '—'} · ${yoyInt(ty.o)} orders · blue this year, orange last year (${la ? yoyDate(la, false) + ' – ' + yoyDate(lb, false) : '—'})`}</div>
    </article>` };
  }).filter(Boolean);
  const order = { live: 0, soon: 1, done: 2 };
  cards.sort((x, y) => order[x.state] - order[y.state] || (x.state === 'done' ? y.a.localeCompare(x.a) : x.a.localeCompare(y.a)));
  $('yoyEvents').innerHTML = cards.map(c => c.html).join('');
  const arts = [...$('yoyEvents').querySelectorAll('.yoy-evcard')];
  cards.forEach((c, j) => {
    const box = arts[j] && arts[j].querySelector('.yoy-ev-mini'), svg = box && box.querySelector('svg');
    if (svg) yoyWire(box, svg, c.wire);
  });
  $('yoyPnote').innerHTML = `<b>Amazon shopping events ${Y}</b> · Amazon · `
    + (live ? `today to ${yoyTime(V.asOf)} PT · ` : '') + `history to ${H.through ? yoyDate(H.through, false) : '—'} · lift = sales a day during the event ÷ the 14 days before it`;
}

/* ---------- SVG helpers ---------- */
const YOY_NS = 'http://www.w3.org/2000/svg';
function yoyEl(tag, attrs, parent, text) {
  const e = document.createElementNS(YOY_NS, tag);
  for (const k in attrs) if (attrs[k] != null && attrs[k] !== '') e.setAttribute(k, attrs[k]);
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}
// The drawing's width. On a phone it is narrower (PR 18), so the words on the axis stay readable instead of shrinking with the chart.
let YOY_W = 960;
const yoyPhone = () => { const w = $('paneYoy').clientWidth; return w > 0 && w <= 620; };
const YOY_H = 280, YOY_L = 54, YOY_RM = 14, YOY_T = 14, YOY_B = 34;
function yoyFrame(host, max) {
  host.innerHTML = '';
  YOY_W = yoyPhone() ? 380 : 960;
  const svg = yoyEl('svg', { viewBox: `0 0 ${YOY_W} ${YOY_H}`, role: 'img' }, host);
  const y = v => YOY_T + (YOY_H - YOY_T - YOY_B) * (1 - v / max);
  for (let i = 0; i <= 4; i++) {
    const v = max * i / 4;
    yoyEl('line', { x1: YOY_L, x2: YOY_W - YOY_RM, y1: y(v), y2: y(v), class: 'ck-gl yoy-grid', 'stroke-width': 1 }, svg);
    yoyEl('text', { x: YOY_L - 8, y: y(v) + 4, 'text-anchor': 'end' }, svg, yoyK(v));
  }
  return { svg, y };
}
function yoyXLabels(svg, labels, xc, every) {
  labels.forEach((l, i) => {
    if (i % every) return;
    const t = yoyEl('text', { x: xc(i), y: YOY_H - YOY_B + 15, 'text-anchor': 'middle' }, svg);
    String(l).split('\n').forEach((part, j) => yoyEl('tspan', { x: xc(i), dy: j ? 12 : 0 }, t, part));
  });
}
// Grouped bars (one group per label), with an optional dashed line on top. A null value draws no bar.
// marks: [{ i, text }] — a shaded band behind slot i with a label at the top (Black Friday, Cyber Monday).
function yoyBars(host, labels, groups, line, tipLabel, marks) {
  const all = groups.flatMap(g => g.vals).concat(line ? line.vals : []).filter(v => v != null);
  const max = yoyNice(Math.max(0, ...all) * (marks && marks.length ? 1.08 : 1));
  const { svg, y } = yoyFrame(host, max);
  const slot = (YOY_W - YOY_L - YOY_RM) / labels.length;
  const bw = Math.min(26, slot * 0.8 / groups.length);
  const xc = i => YOY_L + slot * i + slot / 2;
  (marks || []).forEach(m => {
    yoyEl('rect', { x: xc(m.i) - slot / 2 + 1, y: YOY_T, width: slot - 2, height: y(0) - YOY_T, class: 'yoy-evband', rx: 4 }, svg);
    yoyEl('text', { x: xc(m.i), y: YOY_T + 11, 'text-anchor': 'middle', class: 'yoy-evtxt' }, svg, yoyPhone() ? m.text.replace(/(\w)\w*\s*/g, '$1') : m.text);   // "BF", "CM" on a phone, where the two names touch
  });
  groups.forEach((g, gi) => g.vals.forEach((v, i) => {
    if (v == null) return;
    const x = xc(i) - (bw * groups.length) / 2 + gi * bw;
    yoyEl('rect', { x: x + 1, y: y(v), width: Math.max(1, bw - 2), height: Math.max(0, y(0) - y(v)), rx: 3, fill: g.fill,
      opacity: i === g.part ? 0.55 : 1, class: 'yoy-bar', style: `animation-delay:${Math.min(i * 14, 400)}ms` }, svg);
  }));
  if (line) {
    // A gap breaks the line (UI 4: never a dive to 0): one polyline per run of known values.
    const runs = [[]];
    line.vals.forEach((v, i) => { if (v == null) runs.push([]); else runs[runs.length - 1].push(`${xc(i)},${y(v)}`); });
    runs.filter(r => r.length).forEach(r => yoyEl('polyline', { points: r.join(' '), fill: 'none', stroke: line.stroke || 'var(--yoy-lw)', 'stroke-width': 1.8, 'stroke-dasharray': '4 3' }, svg));
  }
  // The hour (or day) running now: a small "now" over its slot.
  const part = groups.map(g => g.part).find(p => p != null && p >= 0);
  if (part != null && part >= 0) yoyEl('text', { x: xc(part), y: YOY_T + 2, 'text-anchor': 'middle', class: 'yoy-now' }, svg, 'now');
  // One hover area per slot, telling every series at once (2026-11-20: "make charts more readable"); since UI 4 (17 Dec 2026)
  // the one tip of every chart (page-kit.js): every series listed, a missing one as "no data", and the keyboard reaches it.
  labels.forEach((l, i) => {
    yoyEl('rect', { x: xc(i) - slot / 2, y: YOY_T, width: slot, height: y(0) - YOY_T, fill: 'transparent', class: 'yoy-hit' }, svg);
  });
  yoyXLabels(svg, labels, xc, yoyPhone() ? Math.ceil(labels.length / 6) : labels.length > 16 ? 2 : 1);
  yoyWire(host, svg, { n: labels.length, W: YOY_W, at: xc, html: i => {
    const when = groups[0].dates && groups[0].dates[i] ? yoyDate(groups[0].dates[i], false) : (tipLabel ? tipLabel(i) : String(labels[i]).replace('\n', ' '));
    const rows = groups.map(g => ({ c: g.fill, sq: true, t: g.name + (g.dates && g.dates[i] && g !== groups[0] ? ' (' + yoyDate(g.dates[i], false) + ')' : ''),
      v: g.vals[i] == null ? null : yoyMoney(g.vals[i]) + (i === g.part ? ' so far' : '') }));
    if (line) rows.push({ c: line.stroke || 'var(--yoy-lw)', t: line.name, v: line.vals[i] == null ? null : yoyMoney(line.vals[i]) });
    return pkTipHtml(when, rows);
  } });
}
// The shared tip on one of this page's charts (page-kit.js pkChartWire); the slot under it is shaded, as the mouse used to.
function yoyWire(host, svg, o) {
  const hits = svg && svg.querySelectorAll ? [...svg.querySelectorAll('.yoy-hit')] : [];
  pkChartWire(host, Object.assign({ svg, mark: i => hits.forEach((h, j) => h.classList.toggle('on', j === i)) }, o));
}
// Running-total lines; a null ends a line (today stops at the hour it has reached). Each line is labelled at its end.
function yoyLines(host, labels, lines) {
  const all = lines.flatMap(l => l.vals).filter(v => v != null);
  const max = yoyNice(Math.max(0, ...all));
  const { svg, y } = yoyFrame(host, max);
  const step = (YOY_W - YOY_L - YOY_RM - 110) / (labels.length - 1);
  const xc = i => YOY_L + step * i;
  const ends = [];
  lines.forEach(l => {
    const pts = l.vals.map((v, i) => (v == null ? null : [xc(i), y(v)])).filter(Boolean);
    if (!pts.length) return;
    yoyEl('polyline', { points: pts.map(p => p.join(',')).join(' '), fill: 'none', stroke: l.stroke, 'stroke-width': l.width || 2,
      'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': l.dash ? '5 4' : '', class: l.dash ? '' : 'yoy-draw', pathLength: l.dash ? null : 1000 }, svg);
    const last = pts[pts.length - 1];
    yoyEl('circle', { cx: last[0], cy: last[1], r: 3.5, fill: l.stroke }, svg);
    ends.push({ x: last[0] + 8, y: last[1] + 4, text: l.end, fill: l.stroke });
  });
  // Keep the end labels from sitting on top of each other.
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14 && Math.abs(ends[i].x - ends[i - 1].x) < 120) ends[i].y = ends[i - 1].y + 14;
  ends.forEach(e => yoyEl('text', { x: e.x, y: e.y, class: 'yoy-lbl', style: 'fill:' + e.fill }, svg, e.text));
  // One hover area per hour with every line's running total at that hour (page-kit.js: a line not there yet says "no data").
  labels.forEach((l, i) => {
    yoyEl('rect', { x: xc(i) - step / 2, y: YOY_T, width: step, height: YOY_H - YOY_T - YOY_B, fill: 'transparent', class: 'yoy-hit' }, svg);
  });
  yoyXLabels(svg, labels, xc, yoyPhone() ? 6 : 3);
  yoyWire(host, svg, { n: labels.length, W: YOY_W, at: xc,
    html: i => pkTipHtml('By the end of ' + labels[i], lines.map(x => ({ c: x.stroke, t: x.name, v: x.vals[i] == null ? null : yoyMoney(x.vals[i]) }))) });
}

/* ---------- the numbers ---------- */
function yoyTable(V, live, n) {
  const pct = (a, b) => { if (!b) return '—'; const p = Math.round((a / b - 1) * 100); return `<span class="${p >= 0 ? 'yoy-up' : 'yoy-down'}">${p > 0 ? '+' : ''}${p}%</span>`; };
  let tNow = yoyZero(), tLy = yoyZero(), tLw = yoyZero();
  const rows = [...Array(24).keys()].map(h => {
    const a = V.now[h], b = V.last[h] || yoyZero(), c = V.lastWeek[h] || yoyZero();
    tLy = yoyAdd(tLy, b); tLw = yoyAdd(tLw, c);
    if (a) tNow = yoyAdd(tNow, a);
    const part = live && h === n - 1 ? ' <span class="muted">(so far)</span>' : '';
    return `<tr><td>${yoyHour(h)}–${yoyHour((h + 1) % 24)}</td>`
      + `<td>${a ? yoyMoney(a.sales) + part : '<span class="muted">—</span>'}</td><td>${a ? a.orders : ''}</td>`
      + `<td>${yoyMoney(b.sales)}</td><td>${b.orders}</td><td>${a && !part ? pct(a.sales, b.sales) : ''}</td>`
      + `<td>${yoyMoney(c.sales)}</td></tr>`;
  }).join('');
  $('yoyTable').innerHTML = `<table class="yoy-tbl"><thead><tr><th>Hour (PT)</th><th>${live ? 'Today' : yoyDate(V.day, false)}</th><th>Orders</th>`
    + `<th>${yoyDate(V.ly)}</th><th>Orders</th><th>Change</th><th>${yoyDate(V.lw, false)}</th></tr></thead><tbody>${rows}</tbody>`
    + `<tfoot><tr><th>Day</th><th>${yoyMoney(tNow.sales)}</th><th>${yoyInt(tNow.orders)}</th><th>${yoyMoney(tLy.sales)}</th><th>${yoyInt(tLy.orders)}</th>`
    + `<th></th><th>${yoyMoney(tLw.sales)}</th></tr></tfoot></table>`;
}

/* ---------- controls ---------- */
$('yoyRefresh').onclick = () => yoyLoad();
$('yoyDay').onchange = () => { YOY_HIST = null; YOY_HIST_AT = 0; yoyLoad(); };   // the history is cut at the day on view
$('yoyMode').onchange = () => yoyLoad();
$('yoyFrom').onchange = () => yoyLoadRange(false);
$('yoyTo').onchange = () => yoyLoadRange(false);
$('yoyBrand').querySelectorAll('button').forEach(b => b.onclick = () => {
  YOY_BRAND = b.dataset.ch;
  $('yoyBrand').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  try { localStorage.setItem('yoy.brand', YOY_BRAND); } catch (e) { /* no storage */ }
  yoyRender();
  yoyRenderRange();
});
// Chart hover box (2026-11-20): one box that follows the pointer and lists every series at that hour — the browser's own
// title tooltip took a second to appear and showed one bar at a time.
const YOY_TIP = document.createElement('div');
YOY_TIP.className = 'yoy-tip'; YOY_TIP.hidden = true; document.body.appendChild(YOY_TIP);
$('paneYoy').addEventListener('mousemove', e => {
  const t = e.target.closest && e.target.closest('[data-tip]');
  if (!t) { YOY_TIP.hidden = true; return; }
  YOY_TIP.textContent = t.getAttribute('data-tip'); YOY_TIP.hidden = false;
  YOY_TIP.style.left = Math.min(e.clientX + 14, innerWidth - YOY_TIP.offsetWidth - 8) + 'px';
  YOY_TIP.style.top = Math.max(8, e.clientY - YOY_TIP.offsetHeight - 10) + 'px';
});
$('paneYoy').addEventListener('mouseleave', () => { YOY_TIP.hidden = true; });
// A figure that changes on a refresh glows once, so the eye finds what moved. Only a real change: the same text set again is left alone.
new MutationObserver(ms => ms.forEach(m => {
  const el = m.target.nodeType === 3 ? m.target.parentElement : m.target;
  if (!el || !el.classList || !el.classList.contains('val') || el.dataset.was === el.textContent) return;
  const first = el.dataset.was == null || el.dataset.was === '—';
  el.dataset.was = el.textContent;
  if (first) return;
  el.classList.remove('yoy-flash'); void el.offsetWidth; el.classList.add('yoy-flash');
})).observe($('paneYoy'), { subtree: true, childList: true, characterData: true });

// No channel toggle since 19 Dec 2026 (no Shopify): the screen is Amazon's only. An old "yoy.chan" choice in the browser is dropped.
try { localStorage.removeItem('yoy.chan'); } catch (e) { /* no storage */ }
// The period picker: Day = today by the hour; the others read the history (once, then every ten minutes) and redraw.
function yoySetPeriod(p) {
  YOY_PERIOD = p; $('paneYoy').dataset.period = p;
  $('yoyPeriod').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.p === p));
  if (YOY_KEY) yoyRender();                          // draws, and reads the history when a period needs it
}
$('yoyPeriod').querySelectorAll('button').forEach(b => b.onclick = () => {
  yoySetPeriod(b.dataset.p);
  try { localStorage.setItem('yoy.period', b.dataset.p); } catch (e) { /* no storage */ }
});
// The trend switch: day by day or week by week. Remembered per browser.
function yoySetTrend(t) {
  YOY_TREND = t; $('yoyTrendSeg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.t === t));
  if (YOY_KEY) yoyRender();
}
$('yoyTrendSeg').querySelectorAll('button').forEach(b => b.onclick = () => {
  yoySetTrend(b.dataset.t);
  try { localStorage.setItem('yoy.trend', b.dataset.t); } catch (e) { /* no storage */ }
});
try { yoySetTrend(localStorage.getItem('yoy.trend') === 'week' ? 'week' : 'day'); } catch (e) { yoySetTrend('day'); }
try { const p = localStorage.getItem('yoy.period'); yoySetPeriod(['day', 'yesterday', 'week', 'month', 'quarter', 'year', 'events', 'products'].includes(p) ? p : 'day'); } catch (e) { yoySetPeriod('day'); }
$('yoyPick').onchange = e => { YOY_PICK[YOY_PERIOD] = e.target.value; if (YOY_KEY) yoyRender(); };
try {
  const saved = localStorage.getItem('yoy.brand');
  if (saved && $('yoyBrand').querySelector(`[data-ch="${saved}"]`)) {
    YOY_BRAND = saved;
    $('yoyBrand').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.ch === saved));
  }
} catch (e) { /* no storage */ }

/* EXCEL (3 Dec 2026, the page kit): Live vs Last Year's "Download Excel" (#yoyXl, data-pkxl="yoy"), Amazon's figures as the
 * screen has them for the brand(s) on view: the day by the hour against the matching day last year and the same day last
 * week (the hourly table, with the running totals the line chart draws), and the From–To run day by day against the same
 * days last year (the run's table). Summary: the day, the comparison, the cards' figures (by the same time on a live day,
 * exactly as yoyRender works them out), the day's ad figures and the run's four figures. The other periods and By
 * product (drawn by public/products.js, which keeps its own CSV) are not in it. Reads only: no figure on the page changes. */
function yoyXlSpec() {
  const V = yoyView();
  if (!V) return null;
  const live = V.day === sdToday(), n = V.now.length;
  const pt = sdPT(Date.parse(V.asOf));
  const frac = live ? Math.max(0.02, (pt.getMinutes() + pt.getSeconds() / 60) / 60) : 1;
  const sameTime = rows => {
    if (!live) return rows.reduce(yoyAdd, yoyZero());
    let t = yoyZero();
    rows.forEach((r, i) => { if (i < n - 1) t = yoyAdd(t, r); else if (i === n - 1) t = yoyAdd(t, yoyScale(r, frac)); });
    return t;
  };
  const today = V.now.reduce(yoyAdd, yoyZero()), lySame = sameTime(V.last), lwSame = sameTime(V.lastWeek);
  const lyDay = V.last.reduce(yoyAdd, yoyZero()), lwDay = V.lastWeek.reduce(yoyAdd, yoyZero());
  const chg = (a, b) => (b ? (a / b - 1) * 100 : null), aov = r => (r.orders ? r.sales / r.orders : null);
  // --- the day by the hour ---
  let cN = 0, cL = 0, cW = 0;
  const hours = [...Array(24).keys()].map(h => {
    const a = V.now[h] || null, b = V.last[h] || yoyZero(), c = V.lastWeek[h] || yoyZero();
    if (a) cN += a.sales;
    cL += b.sales;
    cW += c.sales;
    return { h, a, b, c, part: live && h === n - 1, cN: a ? cN : null, cL, cW };
  });
  const sheets = [pkSheet('Hours', [['Hour (PT)', 'text', x => `${yoyHour(x.h)}–${yoyHour((x.h + 1) % 24)}`], ['Hour', 'int', x => x.h],
    ['Sales', 'money', x => (x.a ? x.a.sales : null)], ['Orders', 'int', x => (x.a ? x.a.orders : null)], ['Units', 'int', x => (x.a ? x.a.units : null)],
    ['Hour finished', 'text', x => (!x.a ? null : x.part ? 'no, so far' : 'yes')],
    ['Last year · sales', 'money', x => x.b.sales], ['Last year · orders', 'int', x => x.b.orders], ['Last year · units', 'int', x => x.b.units],
    ['Change vs last year', 'pct', x => (x.a && !x.part ? chg(x.a.sales, x.b.sales) : null)],
    ['Last week · sales', 'money', x => x.c.sales], ['Last week · orders', 'int', x => x.c.orders], ['Last week · units', 'int', x => x.c.units],
    ['Running total', 'money', x => x.cN], ['Running total · last year', 'money', x => x.cL], ['Running total · last week', 'money', x => x.cW]], hours)];
  // --- the run, day by day, as yoyRenderRange sums it ---
  const rk = (YOY_BRAND === 'ALL' ? Object.keys(YOY_BRANDS) : [YOY_BRAND]).filter(k => YOY_R[k]);
  const totals = [['Sales', today.sales, 'money'], ['Orders', today.orders, 'int'], ['Units', today.units, 'int'], ['Average order', aov(today), 'money'],
    [`Last year${live ? ', by the same time' : ''} · sales`, lySame.sales, 'money'], ['vs last year', chg(today.sales, lySame.sales), 'pct'],
    [`Last week${live ? ', by the same time' : ''} · sales`, lwSame.sales, 'money'], ['vs last week', chg(today.sales, lwSame.sales), 'pct'],
    ['Last year · the whole day', lyDay.sales, 'money'], ['Last week · the whole day', lwDay.sales, 'money'],
    ['Pace (the whole day at last year\'s shape)', live && lySame.sales > 0 ? today.sales * lyDay.sales / lySame.sales : live ? null : today.sales, 'money']];
  // the day's ad figures (Sponsored Products + Brands + Display, the backend's copy of the Ads API report)
  let A = null;
  V.keys.map(k => YOY[k].ads).filter(a => a && a.days).forEach(a => {
    const r = a.days[V.day];
    if (!r) return;
    A = A || { impressions: 0, clicks: 0, spend: 0, orders: 0, sales: 0 };
    Object.keys(A).forEach(f => { A[f] += Number(r[f]) || 0; });
  });
  if (A) {
    totals.push(['Ad spend', A.spend, 'money'], ['Ad sales', A.sales, 'money'], ['TACoS', today.sales > 0 ? A.spend / today.sales * 100 : null, 'pct'],
      ['ACoS', A.sales > 0 ? A.spend / A.sales * 100 : null, 'pct'], ['Organic sales', Math.max(0, today.sales - A.sales), 'money'], ['Ad clicks', A.clicks, 'int']);
  }
  let runTxt = '';
  if (rk.length) {
    const R0 = YOY_R[rk[0]], dates = R0.dates || [], lyDates = R0.lyDates || [], tday = sdToday();
    const sum = (field, d) => {
      let t = null;
      rk.forEach(k => { const r = (YOY_R[k][field] || {})[d]; if (r) t = yoyAdd(t || yoyZero(), r); });
      return t;
    };
    const ev = dates.length ? yoyBfCm(Number(dates[0].slice(0, 4))) : {};
    const days = dates.map((d, i) => ({ d, ly: lyDates[i], a: sum('now', d), b: sum('last', lyDates[i]) || yoyZero() }));
    sheets.push(pkSheet('Days of the run', [['Day', 'date', x => x.d], ['Weekday', 'text', x => yoyDate(x.d, false).split(' ')[0].replace(',', '')],
      ['Event', 'text', x => (x.d === ev.bf ? 'Black Friday' : x.d === ev.cm ? 'Cyber Monday' : null)],
      ['Sales', 'money', x => (x.a ? x.a.sales : null)], ['Orders', 'int', x => (x.a ? x.a.orders : null)], ['Units', 'int', x => (x.a ? x.a.units : null)],
      ['Day finished', 'text', x => (!x.a ? null : x.d === tday ? 'no, so far' : 'yes')], ['Last year · day', 'date', x => x.ly],
      ['Last year · sales', 'money', x => x.b.sales], ['Last year · orders', 'int', x => x.b.orders], ['Last year · units', 'int', x => x.b.units],
      ['Change', 'pct', x => (x.a && x.d !== tday ? chg(x.a.sales, x.b.sales) : null)]], days));
    let done = yoyZero(), lyDone = yoyZero(), nDone = 0;
    days.forEach(x => { if (x.d < tday && x.a) { done = yoyAdd(done, x.a); lyDone = yoyAdd(lyDone, x.b); nDone++; } });
    const lyAll = days.reduce((t, x) => yoyAdd(t, x.b), yoyZero());
    totals.push([`Run · this year, ${nDone} day${nDone === 1 ? '' : 's'} done · sales`, nDone ? done.sales : null, 'money'], ['Run · this year · orders', nDone ? done.orders : null, 'int'],
      ['Run · last year, the same days · sales', nDone ? lyDone.sales : null, 'money'], ['Run · change', nDone && lyDone.sales ? chg(done.sales, lyDone.sales) : null, 'pct'],
      [`Run · last year, all ${dates.length} days · sales`, lyAll.sales, 'money']);
    if (dates.length) runTxt = ` · the run: ${dates[0]} to ${dates[dates.length - 1]}, against ${lyDates[0]} to ${lyDates[lyDates.length - 1]}`;
  }
  const mode = $('yoyMode').value === 'date' ? 'same date last year' : 'same weekday last year';
  const adAt = V.keys.map(k => YOY[k].ads && YOY[k].ads.at).filter(Boolean).sort()[0] || '';
  return {
    page: 'Live vs Last Year', brand: YOY_BRAND === 'ALL' ? 'All' : YOY_BRANDS[YOY_BRAND] || YOY_BRAND, from: V.day, to: V.day,
    winNote: `${live ? `today to ${yoyTime(V.asOf)} PT` : 'the whole day'} (Amazon.com's day, Pacific) · compared with ${V.ly} (${mode}) and ${V.lw} (last week)${live ? ', both by the same time' : ''}${runTxt}`,
    sources: [['Amazon sales (Sales API)', V.asOf || ''], ['Amazon ad report', adAt], ['Read from', YOY_PD ? 'Sellora backend' : 'old backend']],
    filters: [['Brand', YOY_BRAND === 'ALL' ? 'Ridhi + CPC' : YOY_BRANDS[YOY_BRAND] || YOY_BRAND], ['Compared with', mode], ['Run', `${$('yoyFrom').value} to ${$('yoyTo').value}`],
      ['Period on screen', YOY_PERIOD === 'day' ? '' : YOY_PERIOD]],
    totals,
    note: 'Amazon only. The Week / Month / Quarter / Year / Events periods and By product (its own CSV) are not in this file.',
    sheets,
  };
}
if (typeof pkExportReg === 'function') pkExportReg('yoy', yoyXlSpec);
