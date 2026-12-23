/* ================= ADS · THE SALES CALENDAR TO PICK YOUR OWN DATES (23 Dec 2026, step 9 of the Advertising plan) =================
 * Screens: every Advertising page that takes dates of your own: the Overview (under More, "Your own dates"), Product Performance (the same,
 * inside its "Pick dates") and Live vs Last Year (its day). The pages that read a fixed report (Search Term Analysis, Campaigns, N-Gram
 * Analysis, Placement: 7, 14, 30 and 60 days) cannot show any two days until the server keeps their figures by day (step 14).
 * WHAT IT SHOWS: 13 weeks, Sunday to Saturday, the darker the day the more it sold, with a dot on the Deal Calendar's events and deal days, so
 * the busy days are seen before a range is picked. Click a day, drag from one day to another, or press the week's name for the whole
 * week. "Earlier" goes back 13 weeks. With the keyboard: the arrows move, Shift with them takes in more days, Enter picks.
 * THE SAME CALENDAR AS DAYPARTING'S: its model (daypart-cal.js dscModel, on TREND, a day with no figures is never a zero) and its events
 * (dscEvents); only how it is drawn and pressed is new. The two date boxes stay beside it, for typing.
 * Reads the store the Overview reads (once, when it is not in yet) and the Deal Calendar's one document; saves nothing.
 * Main functions: acalInto (a calendar in a box), acalAttach (a button and its pop-up beside a page's date boxes), acalModel (pure). */

const ACAL_WEEKS = 13;
// deals: the Deal Calendar's events and plan (null: not read yet); hosts: the calendars on the page, drawn again when something was read
const ACAL = { deals: null, p: null, hosts: new Set(), open: null };

/* ---------- the numbers (pure) ---------- */
/** o: { T (TREND's shape), brand, today, page (0: the newest 13 weeks), max, min: the last and first day that can be picked, events (Map) }.
 *  → { rows: [{ start, days: [{ d, h: 0 to 1, x: its figures or null, off, event, month: its name on the 1st }] }], first, last (days shown), older:
 *  is there anything to see before them } */
function acalModel(o) {
  const all = dscModel({ T: o.T, brand: o.brand, metric: 'sales', weeks: ACAL_WEEKS * (o.page + 1), today: o.today, events: o.events || new Map() }).rows.slice(0, ACAL_WEEKS);
  // the shade runs from the slow days shown to the busy ones (a tenth of them left out at each end, so one Prime Day does not pale all others)
  const v = all.flatMap(r => r.days).map(x => x.v || 0).filter(x => x > 0).sort((a, b) => a - b), lo = v[Math.floor(v.length * 0.1)] || 0, hi = v[Math.ceil(v.length * 0.9) - 1] || 0;
  const shade = x => (hi > lo ? 0.08 + 0.92 * Math.max(0, Math.min(1, (x - lo) / (hi - lo))) : 0.5);
  const rows = all.map(r => ({ start: r.start, days: r.days.map(x => ({ d: x.d, h: x.v > 0 ? shade(x.v) : 0, x: x.x, off: x.d > o.max || (!!o.min && x.d < o.min), event: x.event, month: x.d.slice(8) === '01' ? DSC_MON[Number(x.d.slice(5, 7)) - 1] : '' })) }));
  const first = rows[0].days[0].d;
  return { rows, first, last: rows[rows.length - 1].days[6].d, older: !o.min || first > o.min };
}
// Two days in order, inside what can be picked.
function acalRange(a, z, min, max) {
  let f = a <= z ? a : z, t = a <= z ? z : a;
  if (min && f < min) f = min;
  if (t > max) t = max;
  return f > t ? null : { from: f, to: t };
}

/* ---------- what it reads ---------- */
// The sales by day (the Overview's store, as Dayparting's calendar loads it) and the Deal Calendar's events: once a visit each.
function acalLoad() {
  if (ACAL.p) return ACAL.p;
  ACAL.p = (async () => {
    if (!TREND.at && !Object.keys(TREND.d.SP || {}).length && !Object.keys(TREND.d.CPC || {}).length) { try { await loadTrends(); } catch (e) { /* none kept, or not allowed: no shading */ } acalRedraw(); }
    if (Date.now() - T_NIGHT_RUN > 600000) { try { await tNightly(); } catch (e) { /* the kept days stay */ } }
    if (!ACAL.deals) {
      try {
        const s = Object.keys(D_PLAN || {}).length || Object.keys(D_EVENTS || {}).length ? null : await getDoc(doc(db, 'audit', 'deals')), d = s && s.exists() ? s.data() : null;
        ACAL.deals = { events: d ? d.events || {} : D_EVENTS || {}, plan: d ? d.plan || {} : D_PLAN || {} };
      } catch (e) { ACAL.deals = { events: {}, plan: {} }; }
    }
    acalRedraw();
  })().finally(() => { ACAL.p = null; });
  return ACAL.p;
}
function acalRedraw() {
  ACAL.hosts.forEach(h => { if (!h.isConnected) ACAL.hosts.delete(h); else if (h.getClientRects().length) acalDraw(h); });
}

/* ---------- drawn ---------- */
// The words under the calendar: the days picked, or how to pick.
function acalSay(r, one) {
  if (!r || !r.from) return one ? 'Click a day' : 'Click a day, or drag over several';
  const n = Math.round((Date.parse(r.to) - Date.parse(r.from)) / 864e5) + 1;
  return `<b>${adsEsc(adsDaysTxt(r.from, r.to))}</b>${n > 1 ? `, ${n} days` : ''}`;
}
const acalMax = o => (o.max ? o.max() : sdShift(sdToday(), -1));
function acalDraw(host) {
  const S = host.__acal, o = S.o, brand = o.brand ? o.brand() : 'ALL', max = acalMax(o), min = o.min ? o.min() : '', today = sdToday();
  const from = sdShift(today, -dscDow(today) - 7 * (ACAL_WEEKS * (S.page + 1) - 1));
  const ev = ACAL.deals ? dscEvents(from, max, brand, Object.assign(dscEventSrc(), ACAL.deals)) : new Map();
  const M = acalModel({ T: TREND, brand, today, page: S.page, max, min, events: ev });
  S.M = M;
  const days = M.rows.flatMap(r => r.days);
  if (!days.some(x => x.d === S.focus && !x.off)) { const g = S.sel && S.sel.to, u = days.filter(x => !x.off); S.focus = (u.find(x => x.d === g) || u[u.length - 1] || { d: '' }).d; }
  const had = host.contains(document.activeElement);
  const cell = x => {
    const say = `${adsDaysTxt(x.d)}: ${x.x ? `${sdcMoney(x.x.sales)} of sales, ${SDC_NF.format(x.x.units)} units` : 'no sales figures'}${x.event ? '. ' + x.event.slice(0, 4).join('; ') + (x.event.length > 4 ? ` and ${x.event.length - 4} more` : '') : ''}`;
    return `<td role="gridcell"><button type="button" class="acal-d${x.h > 0.55 ? ' is-hi' : ''}${x.month ? ' is-m1' : ''}" data-acd="${x.d}" style="--h:${x.h.toFixed(3)}" tabindex="${x.d === S.focus ? 0 : -1}"${x.off ? ' disabled' : ''} title="${adsEsc(say)}" aria-label="${adsEsc(say)}">`
      + `${x.month ? `<em>${x.month}</em>` : Number(x.d.slice(8))}${x.event ? '<i></i>' : ''}</button></td>`;
  };
  host.innerHTML = `<table class="acal-t" role="grid" aria-label="Sales calendar: ${o.one ? 'click a day' : 'click a day, or drag over several'}"><thead><tr><th></th>${SDC_DOW.map(d => `<th scope="col">${d}</th>`).join('')}</tr></thead><tbody>`
    + M.rows.map(r => `<tr><th scope="row">${o.one ? `<span>${dscShort(r.start)}</span>` : `<button type="button" class="acal-w" data-acw="${r.start}" title="The whole week, ${adsEsc(adsDaysTxt(r.start, sdShift(r.start, 6)))}">${dscShort(r.start)}</button>`}</th>${r.days.map(cell).join('')}</tr>`).join('')
    + `</tbody></table><div class="acal-f"><span class="acal-say" role="status">${acalSay(S.sel, o.one)}</span><span class="acal-nav"><button type="button" class="ghost" data-acp="1"${M.older ? '' : ' disabled'}>Earlier</button><button type="button" class="ghost" data-acp="-1"${S.page ? '' : ' disabled'}>Later</button></span></div>`
    + '<div class="acal-key"><span>Fewer sales</span><i style="--h:.1"></i><i style="--h:.4"></i><i style="--h:.7"></i><i style="--h:1"></i><span>More sales</span><span class="acal-ev"><u></u>Event or deal</span></div>';
  acalMark(host, S.sel);
  if (had) acalFocus(host, S.focus);
}
// The days from..to lit (no drawing anew: it follows the mouse).
function acalMark(host, r) {
  host.querySelectorAll('[data-acd]').forEach(b => {
    const d = b.dataset.acd, on = !!r && !!r.from && d >= r.from && d <= r.to;
    b.classList.toggle('is-in', on);
    b.classList.toggle('is-a', on && d === r.from);
    b.classList.toggle('is-z', on && d === r.to);
    b.parentElement.setAttribute('aria-selected', String(on));
  });
  const t = host.querySelector('.acal-say');
  if (t) t.innerHTML = acalSay(r, host.__acal.o.one);
}
function acalFocus(host, d) {
  const b = host.querySelector(`[data-acd="${d}"]`);
  if (!b || b.disabled) return false;
  host.querySelectorAll('[data-acd][tabindex="0"]').forEach(x => { x.tabIndex = -1; });
  b.tabIndex = 0;
  host.__acal.focus = d;
  b.focus({ preventScroll: true });
  return true;
}

/** A calendar in a box of the page. o: { get: () → { from, to } picked now, set(from, to): the days picked, brand: () → 'ALL' | 'SP' | 'CPC',
 *  min, max: () → the first and last day that can be picked (max: yesterday), one: one day only }. */
function acalInto(host, o) {
  const now = o.get() || null;
  const S = host.__acal || (host.__acal = {});
  S.o = o;
  S.sel = now && now.from ? { from: now.from, to: now.to || now.from } : null;
  // open where the days picked are
  S.page = S.sel ? Math.max(0, Math.min(40, Math.floor((Date.parse(sdShift(sdToday(), 6 - dscDow(sdToday()))) - Date.parse(S.sel.to)) / 864e5 / (7 * ACAL_WEEKS)))) : 0;
  S.focus = '';
  host.classList.add('acal');
  ACAL.hosts.add(host);
  if (!S.wired) { S.wired = true; acalWire(host); }
  acalDraw(host);
  acalLoad();
}
function acalWire(host) {
  const S = host.__acal, dayOf = el => { const b = el && el.closest ? el.closest('[data-acd]') : null; return b && host.contains(b) && !b.disabled ? b.dataset.acd : ''; };
  const pick = r => { if (!r) return; S.sel = r; S.a = ''; acalMark(host, r); S.o.set(r.from, r.to); };
  const lim = (a, z) => acalRange(a, S.o.one ? a : z, S.o.min ? S.o.min() : '', acalMax(S.o));
  // --- the mouse or a finger: press a day, move, let go ---
  host.addEventListener('pointerdown', e => {
    const d = e.button ? '' : dayOf(e.target);
    if (!d) return;
    S.a = d;
    S.z = d;
    S.focus = d;
    acalMark(host, lim(d, d));
    const move = v => {
      const x = dayOf(document.elementFromPoint(v.clientX, v.clientY));
      if (!x || x === S.z) return;
      if (S.o.one) S.a = x;
      S.z = x;
      acalMark(host, lim(S.a, S.z));
    };
    const done = v => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', done);
      window.removeEventListener('pointercancel', done);
      if (v.type === 'pointercancel') { S.a = ''; acalMark(host, S.sel); } else pick(lim(S.a, S.z));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', done);
    window.addEventListener('pointercancel', done);
  });
  host.addEventListener('click', e => {
    const p = e.target.closest('[data-acp]'), w = e.target.closest('[data-acw]');
    if (p) { S.page = Math.max(0, S.page + Number(p.dataset.acp)); acalDraw(host); const b = host.querySelector(`[data-acp="${p.dataset.acp}"]`); (b && !b.disabled ? b : host.querySelector('.acal-d[tabindex="0"]') || host).focus({ preventScroll: true }); return; }
    if (w) { pick(lim(w.dataset.acw, sdShift(w.dataset.acw, 6))); return; }
    // Enter or Space on a day (a mouse's click was taken above)
    const d = e.detail === 0 ? dayOf(e.target) : '';
    if (d) pick(S.a && !S.o.one ? lim(S.a, d) : lim(d, d));
  });
  host.addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], d = step ? dayOf(e.target) : '';
    if (!d) return;
    e.preventDefault();
    const to = sdShift(d, step);
    if (e.shiftKey && !S.o.one) { S.a = S.a || d; } else S.a = '';
    // past the edge of what is shown: the weeks before or after it
    if (!host.querySelector(`[data-acd="${to}"]`)) {
      if (to < S.M.first && S.M.older) S.page++; else if (to > S.M.last && S.page) S.page--; else return;
      S.focus = to;
      acalDraw(host);
    }
    if (acalFocus(host, to)) acalMark(host, S.a ? lim(S.a, to) : S.sel);
  });
}

/* ---------- beside a page's own date boxes: a button, and the calendar under it ---------- */
/** box: the element holding the page's date boxes (its position is the pop-up's); from, to: their ids (to: '' for one day). A pick is written into
 *  them and the page told as if it was typed. */
function acalAttach(box, from, to, o) {
  const el = $(box);
  if (!el || typeof el.append !== 'function' || el.__acalBtn || typeof document === 'undefined' || !document.createElement) return;
  const b = document.createElement('button');
  if (!b || typeof b.addEventListener !== 'function' || typeof b.setAttribute !== 'function') return;
  b.type = 'button';
  b.className = 'ghost acal-btn';
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/></svg><span>Calendar</span>';
  b.title = 'Pick the dates on the sales calendar: the darker the day, the more it sold';
  b.setAttribute('aria-label', 'Sales calendar');
  b.setAttribute('aria-haspopup', 'dialog');
  b.setAttribute('aria-expanded', 'false');
  const pop = document.createElement('div');
  pop.className = 'acal-pop';
  pop.hidden = true;
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Sales calendar');
  const host = document.createElement('div');
  pop.appendChild(host);
  el.classList.add('acal-box');
  el.append(b, pop);
  el.__acalBtn = b;
  const val = id => ($(id) || {}).value || '';
  const close = keep => {
    if (pop.hidden) return;
    pop.hidden = true;
    ACAL.open = null;
    b.setAttribute('aria-expanded', 'false');
    if (!keep) b.focus({ preventScroll: true });
  };
  el.__acalOpen = () => {
    if (ACAL.open && ACAL.open !== close) ACAL.open(true);
    pop.hidden = false;
    ACAL.open = close;
    b.setAttribute('aria-expanded', 'true');
    acalInto(host, Object.assign({
      get: () => ({ from: val(from), to: to ? val(to) : val(from) }),
      set: (a, z) => {
        const put = (id, v) => { const x = $(id); if (x && x.value !== v) { x.value = v; return x; } return null; };
        const ch = [put(from, a), to ? put(to, z) : null].filter(Boolean);
        close();
        // told once, when both are in
        if (ch.length) ch[ch.length - 1].dispatchEvent(new Event('change', { bubbles: true }));
      },
    }, o));
    // inside the window, also where the button stands at its right edge
    pop.style.left = '0px';
    pop.style.left = Math.min(0, document.documentElement.clientWidth - 8 - pop.getBoundingClientRect().right) + 'px';
    acalFocus(host, host.__acal.focus);
    // …and all of it on screen: the page moves up as much as the calendar goes past the window's foot
    if (pop.getBoundingClientRect().bottom > innerHeight && pop.scrollIntoView) pop.scrollIntoView({ block: 'nearest' });
  };
  b.addEventListener('click', () => { if (pop.hidden) el.__acalOpen(); else close(); });
  document.addEventListener('click', e => { if (!pop.hidden && e.target.isConnected && !el.contains(e.target)) close(true); }, true);
  pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
}

/* ---------- the pages ---------- */
adsKit(() => acalAttach('tCustom', 'tFrom', 'tTo', { brand: () => $('tBrand').value || 'ALL', min: () => tDayBounds().lo }));
adsKit(() => acalAttach('yoyDayBox', 'yoyDay', '', { one: true, max: () => sdToday(), brand: () => (YOY_BRAND === 'SP' || YOY_BRAND === 'CPC' ? YOY_BRAND : 'ALL') }));
// "Your own dates" on the Overview: its two boxes show, and the calendar opens under them.
adsKit(() => $('tSpan').addEventListener('change', () => { const el = $('tCustom'); if ($('tSpan').value === 'custom' && el.__acalOpen) setTimeout(() => { if (el.getClientRects().length) el.__acalOpen(); }, 0); }));
