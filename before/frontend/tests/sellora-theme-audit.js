/* OUR OWN TEST HELPER (never touched by the sync; not a test itself: run-tests.js runs *-test.js only). The colour checks a real
 * browser runs on one screen, for tests/sellora-dark-chrome-test.js. Everything here is read-only: it looks at the page, it never
 * clicks, types or saves.
 *
 *   AUDIT     an expression that, evaluated in the page as `(${AUDIT})({ root: '#paneTrends', dark: true })`, returns
 *             { text: [...], white: [...], counted }:
 *             - text: every piece of visible text under 4.5:1 against what is behind it (3:1 for 18px and over, or bold 14px
 *               and over), with its colour, its background, the ratio and a few words of it;
 *             - white (dark only): every white or near-white surface (a card, a table, a box) bigger than a button, except a
 *               photo's frame (a box with a picture in it: product photos are shot on white in both themes) and a control
 *               (a button or a link: the app's main buttons are filled with the ink colour, which is light in dark);
 *             - counted: how many pieces of text were measured (a screen with 0 is listed, so an empty screen is seen).
 *             The colour behind a piece of text is its own background over each parent's, down to the page. Opacity is
 *             counted. Text the browser does not draw (in a closed <details>), disabled controls, aria-hidden text and text inside an <svg> are skipped (WCAG: no contrast rule for
 *             disabled controls; a chart's text is checked by the chart check). Fades and transitions are finished first,
 *             so the measured colour is the one that stays.
 *   CHART     an expression returning, for every chart on the screen (an <svg> at least 160 x 80), the colours its text,
 *             lines and shapes are painted in right now. Taken before and after a theme switch: a chart whose colours did
 *             not change at all was left in the old theme.
 *   SCREENS   an expression returning every screen in the menu: the page's own TABS, less the hidden ones, with the
 *             pane each one shows. */
'use strict';

const AUDIT = `(function audit(opts) {
  document.getAnimations().forEach(a => { try { if (a.effect && a.effect.getTiming().iterations !== Infinity) a.finish(); } catch (e) { /* cannot finish */ } });
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const memo = new Map();
  // any CSS colour (rgb, color(srgb …), color-mix …) → [r, g, b, a] through a 1-pixel canvas
  const rgba = s => {
    if (memo.has(s)) return memo.get(s);
    let r = null;
    if (s && s !== 'transparent' && s !== 'rgba(0, 0, 0, 0)') {
      cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = s;
      cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data;
      r = [d[0], d[1], d[2], d[3] / 255];
      if (r[3] === 0) r = null;
    }
    memo.set(s, r); return r;
  };
  const over = (top, under) => { const a = top[3]; return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const page = rgba(getComputedStyle(document.body).backgroundColor) || rgba(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255, 1];
  const bgMemo = new Map();
  const bgOf = el => {
    if (!el || el === document.documentElement) return page;
    if (bgMemo.has(el)) return bgMemo.get(el);
    const c = rgba(getComputedStyle(el).backgroundColor);
    const res = c && c[3] >= 0.999 ? c : c ? over(c, bgOf(el.parentElement)) : bgOf(el.parentElement);
    bgMemo.set(el, res); return res;
  };
  const opac = el => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
  const name = el => {
    const one = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : '');
    return (el.parentElement ? one(el.parentElement) + ' > ' : '') + one(el);
  };
  const rgb = c => 'rgb(' + c.slice(0, 3).map(Math.round).join(', ') + ')';
  const root = document.querySelector(opts.root) || document.body;
  const text = [], white = [];
  let counted = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.closest('svg,script,style,noscript,template,option,select')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility !== 'visible') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || !el.getClientRects().length) continue;
    if (el.checkVisibility && !el.checkVisibility()) continue;                              // not drawn (a closed <details>)
    if (opts.dark && !/^(IMG|VIDEO|CANVAS|PICTURE|IFRAME|BUTTON|A|INPUT|SELECT|SUMMARY)$/.test(el.tagName) && el.getAttribute('role') !== 'button' && r.width * r.height >= 4000 && !el.querySelector('img,canvas,video')) {
      const b = rgba(cs.backgroundColor);
      if (b && b[3] > 0.6 && lum(b) > 0.7 && opac(el) > 0.3) white.push({ el: name(el), w: Math.round(r.width), h: Math.round(r.height), bg: cs.backgroundColor });
    }
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    if (el.closest(':disabled,[aria-disabled="true"],[aria-hidden="true"]')) continue;
    if (cs.position === 'absolute' && cs.clip !== 'auto') continue;                         // text for screen readers only
    const o = opac(el);
    if (o < 0.05) continue;
    let fg = rgba(cs.color);
    if (!fg) continue;
    const bg = bgOf(el);
    fg = over([fg[0], fg[1], fg[2], fg[3] * o], bg);
    const px = parseFloat(cs.fontSize), wt = +cs.fontWeight || 400;
    const need = px >= 18 || (wt >= 700 && px >= 14) ? 3 : 4.5;
    const rt = ratio(fg, bg);
    counted++;
    if (rt + 0.005 < need) {
      const t = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\\s+/g, ' ').trim().slice(0, 40);
      text.push({ el: name(el), t, ratio: Math.round(rt * 100) / 100, need, fg: rgb(fg), bg: rgb(bg), px });
    }
  }
  return { text, white, counted };
})`;

const CHART = `((root) => {
  const box = document.querySelector(root) || document.body;
  return [...box.querySelectorAll('svg')].filter(s => { const r = s.getBoundingClientRect(); return r.width >= 160 && r.height >= 80 && !s.parentElement.closest('svg'); })
    .map((s, i) => {
      const cols = [...s.querySelectorAll('text,line,path,rect,circle,polyline,polygon')].slice(0, 400).map(e => { const c = getComputedStyle(e); return e.tagName + ':' + c.fill + '|' + c.stroke; });
      const host = s.closest('[id]');
      return { id: (host ? '#' + host.id : '') + ' svg ' + (s.getAttribute('class') || i), n: cols.length, cols: cols.join(';') };
    });
})`;

const SCREENS = `TABS.filter(t => !HIDDEN_TABS.includes(t) && document.getElementById('tab' + capId(t))).map(t => ({ tab: t, title: TAB_TITLE[t] || t, pane: 'pane' + capId(t) }))`;

module.exports = { AUDIT, CHART, SCREENS };
