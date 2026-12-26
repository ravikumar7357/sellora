/* ================= SALES · VARIATION INSIGHTS — THE STAGE AND THE MOTION (25 Dec 2026: one section at a time) =================
 * The background is Sales Dashboard's, from its own shared helpers (sales/sales-charts.js sdcLinePaths, sdcSeeded, sdcDotsRun, sdcEdgesOf) — the
 * same as Parent Performance's plrStage. The moves are core/reveal.js's (rvCount, rvAnim, RV_MS) and only on top of what is drawn: a section
 * fades in, its big numbers count up, its bars grow. ✨ off, or the computer asks for reduced motion (plrMoves): everything is simply there.
 * Main functions: vinsMotionStart (once), vinsStage (the background), vinsPlace (where the bar and the menu stick), vinsMotionDrawn (after a draw). */

const VM = { started: false, bg: {}, ro: null };

/** Once: the page shown again, ✨ pressed, the tab coming back, the bar's height changing. */
function vinsMotionStart() {
  vinsStage();
  if (VM.started || typeof document === 'undefined' || !document.addEventListener) return;
  VM.started = true;
  document.addEventListener('visibilitychange', () => { if (!document.hidden && vinsVisible()) vinsStage(); });
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#fxBtn') && vinsVisible()) setTimeout(vinsStage, 0); });
  if (typeof ResizeObserver === 'function' && $('vinsBar')) { VM.ro = new ResizeObserver(() => vinsPlace()); VM.ro.observe($('vinsBar')); }
}
function vinsStage() {
  const pane = $('paneVins');
  if (!pane || !pane.style || typeof sdcEdgesOf !== 'function') return;
  vinsPlace();
  const svg = pane.querySelector('.sdx-lines');
  if (svg && !svg.firstChild) svg.innerHTML = sdcLinePaths(sdcSeeded(7));
  const still = !plrMoves() || sdcPhone();
  pane.classList.toggle('sdx-still', still);
  if (still) return;
  const colour = () => { if (!VM.bg.c || ++VM.bg.n % 60 === 0) { VM.bg.n = VM.bg.n || 0; VM.bg.c = getComputedStyle(pane).getPropertyValue('--sx-dot').trim(); } return VM.bg.c; };
  sdcDotsRun({ cv: $('vinsDots'), st: VM.bg, alive: () => vinsVisible() && plrMoves() && !sdcPhone(), colour });
}
// Where things stick: the bar under the app's top bar, the menu (and a wide Breakdown) under the bar
function vinsPlace() {
  const pane = $('paneVins'), bar = $('vinsBar');
  if (!pane || !pane.style || !bar || !vinsVisible()) return;
  const set = (k, v) => { if (pane.style.getPropertyValue(k) !== v) pane.style.setProperty(k, v); };
  set('--sdx-top', (typeof navTopH === 'function' ? navTopH() : 0) + 'px');
  set('--vins-bar', bar.offsetHeight + 'px');
  sdcEdgesOf(pane);
}
/** After a draw. fresh: the section has just been opened (or its first figures came): it fades in, its numbers count, its bars grow. */
function vinsMotionDrawn(fresh) {
  const body = $('vinsBody');
  if (!fresh || !body || !body.querySelectorAll || !plrMoves()) return;
  rvAnim(body, [{ opacity: 0.2, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: RV_MS.card, easing: RV_OUT });
  body.querySelectorAll('.vins-kv[data-n]').forEach(el => { const m = el.dataset.m; rvCount(el, 0, +el.dataset.n, v => vinsMetTxt(m, m === 'u' || m === 'o' ? Math.round(v) : v)); });
  [...body.querySelectorAll('.vins-bt > i, .sdx-mv-bar > i')].slice(0, 80).forEach((el, i) => rvAnim(el, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: RV_MS.card, delay: Math.min(i, 12) * RV_MS.stagger, easing: RV_OUT, fill: 'backwards' }));
}
