/* ================= SALES · VARIATION INSIGHTS — THE MOTION (Sales Dashboard's Story view, on this screen) =================
 * Sellora's own (16 Dec 2026, made in this repo). The same libraries, timings and safety net as Sales Dashboard
 * (sales/sales-charts.js), reusing its helpers: sdcLoadMotion (GSAP + ScrollTrigger + Lenis from jsDelivr, loaded once for both
 * screens), sdcWords, sdcCountEnd, sdcUnstyle, sdcProg, sdcReduce, sdcPhone, sdcFxSaved. Sales Dashboard's own code is unchanged.
 * WHAT MOVES (the app's ✨ on, the computer not asking for reduced motion): each section's title word by word, its subtitle, its
 * cards rising in; its background lines drawing as you scroll and the glow taking the section's colour; the dots rising behind
 * (laptop); the headline numbers counting up to their exact text; the bars growing and the trend line drawing in — once per
 * visit; Lenis smooth scrolling. Phone: no lines, no dots, no smooth scrolling (as Sales Dashboard).
 * NEVER HIDDEN: anything on screen for 1 s whose entrance has not started is shown at once, and one not finished 3 s later
 * too; without the libraries (blocked, offline) nothing moves and everything is shown as drawn.
 * Main functions: vinsMotionStart (once), vinsMotionSetup / vinsMotionTeardown (the page shown / hidden), vinsMotionDrawn
 * (after every draw), vinsMotionScroll (a jump). */

const VM = { started: false, up: false, anim: false, fx: true, gen: 0, st: [], tw: [], rev: [], par: {}, io: null, lenis: null, tick: null,
  dots: null, dotsRaf: 0, lines: false, seen: {}, played: {}, vis: '', refT: 0 };
const vinsMPane = () => (typeof document !== 'undefined' && document.getElementById ? document.getElementById('paneVins') : null);
const vinsMotionOn = () => sdcFxSaved() && !sdcReduce();
const vinsBgMotion = () => vinsMotionOn() && !sdcPhone();

/* ----- once: the page shown / hidden, its width, ✨, the tab coming back ----- */
function vinsMotionStart() {
  if (VM.started || typeof document === 'undefined' || !document.addEventListener || !vinsMPane()) return;
  VM.started = true;
  if (typeof MutationObserver === 'function') new MutationObserver(() => { if (vinsVisible()) vinsMotionSetup(); else vinsMotionTeardown(); }).observe(vinsMPane(), { attributes: true, attributeFilter: ['class'] });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => vinsEdges()).observe(vinsMPane());
  // the app's ✨ (core/dashboard.js has already saved the new choice): this page follows at once
  document.addEventListener('click', e => {
    const t = e.target && e.target.closest ? e.target.closest('#fxBtn') : null;
    if (!t || !VM.up) return;
    if (sdcFxSaved() !== VM.fx) vinsMotionRestart();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && VM.up && vinsBgMotion()) vinsDotsStart(); });
  let rT = 0;
  addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { if (VM.up) vinsApplyState(); }, 150); });
  if (vinsVisible()) vinsMotionSetup();
}
const vinsMotionRestart = () => { vinsMotionTeardown(); vinsMotionSetup(); };

/* ----- the page's edges and the sticky bar's place (Sales Dashboard's sdcApplyState / sdcEdges, for this page) ----- */
function vinsApplyState() {
  const p = vinsMPane();
  if (!p) return;
  p.classList.toggle('sdx-still', !vinsBgMotion());
  const side = document.querySelector('.side');
  const top = side && getComputedStyle(side).position === 'sticky' ? side.offsetHeight : 0;
  p.style.setProperty('--sdx-top', top + 'px');
  vinsEdges();
}
function vinsEdges() {
  const p = vinsMPane();
  if (!p || !vinsVisible() || !p.querySelector) return;
  const ch = p.querySelector('.sdx-ch:not([hidden])'), root = document.documentElement;
  if (!ch || !root) return;
  const l = Math.round(ch.getBoundingClientRect().left), vw = root.clientWidth;
  if (p.style.getPropertyValue('--sdx-l') !== l + 'px') p.style.setProperty('--sdx-l', l + 'px');
  if (p.style.getPropertyValue('--sdx-vw') !== vw + 'px') p.style.setProperty('--sdx-vw', vw + 'px');
}

/* ----- the background: the lines per section, the rising dots (Sales Dashboard's sdcTrendLines / sdcDotsStart) ----- */
function vinsTrendLines() {
  if (VM.lines) return;
  VM.lines = true;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  document.querySelectorAll('#paneVins .sdx-lines').forEach(svg => {
    let html = '';
    for (let k = 0; k < 3; k++) {
      let y = 330 - k * 60 - rnd() * 30, d = `M0,${y.toFixed(0)}`;
      for (let x = 80; x <= 1200; x += 80) { y = Math.max(30, y - 8 - rnd() * 26 + rnd() * 14); d += ` S${x - 40},${(y + 18).toFixed(0)} ${x},${y.toFixed(0)}`; }
      html += `<path d="${d}" pathLength="1" stroke-opacity="${(0.9 - k * 0.25).toFixed(2)}"/>`;
    }
    svg.innerHTML = html;
  });
}
function vinsDotsStart() {
  const cv = document.getElementById('vinsDots'), ctx = cv && cv.getContext && cv.getContext('2d');
  if (!ctx || VM.dotsRaf) return;
  if (!VM.dots) VM.dots = Array.from({ length: 30 }, () => ({ x: Math.random(), y: Math.random(), r: 1.5 + Math.random() * 2.5, s: 0.00012 + Math.random() * 0.00028 }));
  const step = () => {
    VM.dotsRaf = 0;
    if (!VM.up || !vinsBgMotion() || document.hidden || !vinsVisible()) { ctx.clearRect(0, 0, cv.width, cv.height); return; }
    if (cv.width !== innerWidth * devicePixelRatio) { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; }
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = getComputedStyle(vinsMPane()).getPropertyValue('--sx-dot').trim();
    VM.dots.forEach(q => { q.y -= q.s; if (q.y < -0.02) { q.y = 1.02; q.x = Math.random(); } ctx.beginPath(); ctx.arc(q.x * cv.width, q.y * cv.height, q.r * devicePixelRatio, 0, 6.283); ctx.fill(); });
    VM.dotsRaf = requestAnimationFrame(step);
  };
  VM.dotsRaf = requestAnimationFrame(step);
}

/* ----- the entrances, each kept with the element whose scroll starts it (Sales Dashboard's sdcReveal and its safety net) ----- */
const vinsTrig = t => { if (t) VM.st.push(t); return t; };
const vinsTween = t => { if (t) { VM.tw.push(t); if (t.scrollTrigger) VM.st.push(t.scrollTrigger); } return t; };
const vinsReveal = (tw, at, els) => {
  if (tw && at) { VM.rev.push({ tw, at, els: Array.from(els && els.length != null ? els : [els]), done: false }); if (VM.io) VM.io.observe(at); }
  return vinsTween(tw);
};
function vinsShowNow(r) {
  if (r.done) return;
  r.done = true;
  try { if (r.tw.scrollTrigger) r.tw.scrollTrigger.kill(); } catch (e) { /* gone */ }
  try { r.tw.kill(); } catch (e) { /* gone */ }
  sdcUnstyle(r.els);
}
// On screen for 1 s: an entrance not started is shown now; one still not finished 3 s later too.
function vinsNetCheck(el) {
  if (!VM.up) return;
  const mine = VM.rev.filter(r => r.at === el && !r.done);
  const stuck = window.gsap && window.gsap.globalTimeline && window.gsap.globalTimeline.paused();
  mine.forEach(r => { if (stuck || sdcProg(r.tw) === 0) vinsShowNow(r); });
  const gen = VM.gen;
  if (mine.some(r => !r.done)) setTimeout(() => { if (VM.up && gen === VM.gen) mine.forEach(r => { if (sdcProg(r.tw) < 1) vinsShowNow(r); }); }, 3000);
}
function vinsWatch() {
  if (typeof IntersectionObserver !== 'function') return false;
  VM.io = new IntersectionObserver(list => list.forEach(e => {
    const el = e.target;
    if (!e.isIntersecting) { clearTimeout(el._sdxNet); el._sdxNet = 0; return; }
    if (!el._sdxNet) el._sdxNet = setTimeout(() => { el._sdxNet = 0; if (VM.io) VM.io.unobserve(el); vinsNetCheck(el); }, 1000);
  }), { rootMargin: '0px 0px -16px 0px' });
  new Set(VM.rev.map(r => r.at)).forEach(el => VM.io.observe(el));
  return true;
}

/* ----- the numbers count up from 0 and END ON THEIR EXACT TEXT ($5,300 · 1,234 · 5,678 units); a newer number written
 * meanwhile stops the count and stays (Sales Dashboard's sdcCountUp, for any whole number with a $ before or a word after) ----- */
function vinsCountUp(els) {
  Array.from(els).forEach((el, i) => {
    if (el._sdxCount || !window.gsap) return;
    const final = el.textContent, m = /^(\$?)(\d{1,3}(?:,\d{3})*)(\D*)$/.exec(final);
    if (!m) return;
    const to = Number(m[2].replace(/,/g, '')), o = { v: 0 }, fmt = v => m[1] + Math.round(v).toLocaleString('en-US') + m[3];
    el._sdxFinal = final;
    el._sdxWrote = fmt(0);
    el.textContent = el._sdxWrote;
    el._sdxCount = window.gsap.to(o, { v: to, duration: 1.4, delay: i * 0.08, ease: 'power3.out',
      onUpdate() { if (el.textContent !== el._sdxWrote) { sdcCountEnd(el, false); return; } el._sdxWrote = fmt(o.v); el.textContent = el._sdxWrote; },
      onComplete() { sdcCountEnd(el, true); } });
    const tw = el._sdxCount;
    setTimeout(() => { if (el._sdxCount === tw) sdcCountEnd(el, true); }, (1.4 + i * 0.08) * 1000 + 1500);
  });
}
// A section reached: its bars grow, its trend line draws, its numbers count — once per visit, and only once it has figures.
function vinsDrawIn(id) {
  const gsap = window.gsap, sec = document.getElementById('vinsSec-' + id);
  if (!VM.up || !VM.anim || VM.played[id] || !gsap || !sec || sec.hidden) return;
  const bars = sec.querySelectorAll('.vins-bt > i'), lines = sec.querySelectorAll('path.vins-ln:not(.vins-ln-thin)'), nums = sec.querySelectorAll('.sdx-kpi-v');
  if (!bars.length && !lines.length && !nums.length) return;           // still reading: it plays when the figures come
  VM.played[id] = true;
  if (bars.length) vinsReveal(gsap.from(bars, { scaleX: 0, duration: 0.9, stagger: 0.04, ease: 'power3.out' }), sec, bars);
  if (lines.length) {
    gsap.set(lines, { strokeDasharray: 1, strokeDashoffset: 1 });
    // autoRound off: gsap rounds a px value to whole pixels, and the dash runs 1 → 0, so it would pop in halfway, not draw
    vinsReveal(gsap.to(lines, { strokeDashoffset: 0, duration: 1.6, ease: 'power2.out', autoRound: false }), sec, lines);
  }
  if (nums.length) vinsCountUp(nums);
}
// The cards' slow drift as they pass (Sales Dashboard's), made again for a section whose cards were drawn again.
function vinsParallax(ids) {
  const gsap = window.gsap;
  if (!VM.up || !VM.anim || !gsap || sdcPhone()) return;
  ids.forEach(id => {
    (VM.par[id] || []).forEach(t => { try { if (t.scrollTrigger) t.scrollTrigger.kill(); t.kill(); } catch (e) { /* gone */ } });
    VM.par[id] = [];
    document.querySelectorAll('#vinsBody-' + id + ' .sdx-card').forEach(card => {
      if (card.firstElementChild) VM.par[id].push(gsap.fromTo(card.firstElementChild, { y: 14 }, { y: -14, ease: 'none', scrollTrigger: { trigger: card, start: 'top bottom', end: 'bottom top', scrub: true } }));
    });
  });
}

function vinsAnimate() {
  const gsap = window.gsap, ST = window.ScrollTrigger;
  if (gsap.globalTimeline.paused()) gsap.globalTimeline.resume();
  if (window.Lenis && !sdcPhone() && !VM.lenis) {
    try {
      VM.lenis = new window.Lenis({ lerp: 0.11, smoothWheel: true });
      VM.lenis.on('scroll', ST.update);
      VM.tick = t => { if (VM.lenis) VM.lenis.raf(t * 1000); };
      gsap.ticker.add(VM.tick);
      gsap.ticker.lagSmoothing(0);
    } catch (e) { VM.lenis = null; }
  }
  const secs = [...document.querySelectorAll('#paneVins .vins-sec')];
  VM.vis = secs.map(s => (s.hidden ? 0 : 1)).join('');
  secs.forEach(ch => {
    if (ch.hidden) return;
    const id = ch.dataset.sec, h = ch.querySelector('.sdx-h'), sub = ch.querySelector('.sdx-sub'), body = ch.querySelector('.vins-body');
    const words = sdcWords(h);
    vinsReveal(gsap.from(words, { yPercent: 110, opacity: 0, duration: 0.9, stagger: 0.07, ease: 'power4.out', scrollTrigger: { trigger: h, start: 'top 88%' } }), h, words);
    if (sub) vinsReveal(gsap.from(sub, { y: 24, opacity: 0, duration: 0.9, delay: 0.15, ease: 'power3.out', scrollTrigger: { trigger: h, start: 'top 88%' } }), h, sub);
    if (body) vinsReveal(gsap.from(body, { y: 60, scale: 0.96, opacity: 0, duration: 1.1, delay: 0.12, ease: 'power3.out', scrollTrigger: { trigger: body, start: 'top 90%' } }), body, body);
    const lines = ch.querySelectorAll('.sdx-lines path');
    if (lines.length && vinsBgMotion()) {
      gsap.set(lines, { strokeDasharray: 1, strokeDashoffset: 1 });
      vinsTween(gsap.to(lines, { strokeDashoffset: 0, ease: 'none', stagger: 0.1, scrollTrigger: { trigger: ch, start: 'top 90%', end: 'center 40%', scrub: 1 } }));
      vinsTween(gsap.to(ch.querySelector('.sdx-lines'), { y: -60, ease: 'none', scrollTrigger: { trigger: ch, start: 'top bottom', end: 'bottom top', scrub: true } }));
    }
    vinsTrig(ST.create({ trigger: ch, start: 'top 55%', end: 'bottom 55%', onToggle: self => { if (self.isActive) { const g = document.getElementById('vinsGlow'); if (g) g.style.backgroundColor = ch.dataset.glow; } } }));
    vinsTrig(ST.create({ trigger: ch, start: 'top 80%', once: true, onEnter: () => { VM.seen[id] = true; vinsDrawIn(id); } }));
  });
  vinsParallax(secs.filter(s => !s.hidden).map(s => s.dataset.sec));
  ST.refresh();
  try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(vinsRefresh); } catch (e) { /* measured once */ }
}

/** Everything that moves stops, and every element is left as drawn (leaving the page, and a motion that failed). */
function vinsUnmove() {
  document.querySelectorAll('#paneVins .sdx-kpi-v').forEach(el => sdcCountEnd(el, true));
  if (VM.io) { try { VM.io.disconnect(); } catch (e) { /* gone */ } VM.io = null; }
  VM.rev.forEach(r => { clearTimeout(r.at._sdxNet); r.at._sdxNet = 0; });
  VM.rev = [];
  clearTimeout(VM.refT);
  Object.values(VM.par).forEach(list => list.forEach(t => { try { if (t.scrollTrigger) t.scrollTrigger.kill(); t.kill(); } catch (e) { /* gone */ } }));
  VM.par = {};
  VM.st.forEach(t => { try { t.kill(); } catch (e) { /* gone */ } });
  VM.tw.forEach(t => { try { t.kill(); } catch (e) { /* gone */ } });
  VM.st = []; VM.tw = [];
  if (VM.lenis) {
    try { window.gsap.ticker.remove(VM.tick); window.gsap.ticker.lagSmoothing(500, 33); VM.lenis.destroy(); } catch (e) { /* gone */ }
    VM.lenis = null; VM.tick = null;
  }
  if (VM.dotsRaf) { cancelAnimationFrame(VM.dotsRaf); VM.dotsRaf = 0; }
  sdcUnstyle(document.querySelectorAll('#paneVins .vins-body, #paneVins .sdx-card > *, #paneVins .sdx-h .sdx-w, #paneVins .sdx-sub, #paneVins .sdx-lines, #paneVins .sdx-lines path, #paneVins .vins-bt > i, #paneVins path.vins-ln'));
}
/** Content changed height: ScrollTrigger measures again (a moment later, once for many changes). */
function vinsRefresh() {
  if (!VM.up || !VM.anim || typeof window === 'undefined' || !window.ScrollTrigger) return;
  clearTimeout(VM.refT);
  VM.refT = setTimeout(() => { try { if (VM.up && VM.st.length) window.ScrollTrigger.refresh(); } catch (e) { /* the safety net still shows it */ } }, 150);
}

/** The page is on screen: the background and (with motion) the scroll story. */
async function vinsMotionSetup() {
  if (VM.up || !vinsVisible()) return;
  VM.up = true;
  VM.anim = false;
  VM.fx = sdcFxSaved();
  VM.seen = {};
  VM.played = {};
  const gen = ++VM.gen;                              // a set-up overtaken by a newer one (two quick switches) stops
  vinsApplyState();
  vinsTrendLines();
  let animate = false;
  try { animate = vinsMotionOn() && typeof IntersectionObserver === 'function' && await sdcLoadMotion(); } catch (e) { animate = false; }
  if (!VM.up || gen !== VM.gen) return;             // left again, or switched again, while loading
  if (!animate) return;                             // no motion: every element is shown as drawn
  try { VM.anim = true; vinsAnimate(); vinsWatch(); if (vinsBgMotion()) vinsDotsStart(); }
  catch (e) { VM.anim = false; vinsUnmove(); const p = vinsMPane(); if (p) p.classList.add('sdx-still'); }   // the motion threw: everything shown
}
/** The page went away (or ✨ changed): everything that moves stops, and every element is left as drawn. */
function vinsMotionTeardown() {
  VM.up = false;
  VM.anim = false;
  VM.gen++;
  vinsUnmove();
}
/** After a draw (variation-insights.js vinsDraw): sections that were waiting for figures draw in, redrawn cards drift again,
 *  and ScrollTrigger measures again. A section shown or hidden since the set-up (no figures → figures): the story is set up again. */
function vinsMotionDrawn(changed) {
  if (!VM.up) return;
  vinsEdges();
  if (!VM.anim) return;
  const vis = [...document.querySelectorAll('#paneVins .vins-sec')].map(s => (s.hidden ? 0 : 1)).join('');
  if (vis !== VM.vis) { vinsMotionRestart(); return; }
  Object.keys(VM.seen).forEach(vinsDrawIn);
  vinsParallax(changed || []);
  vinsRefresh();
}
/** Scroll the page to y: smoothly through Lenis when it runs, else the browser's own scroll (at once with reduced motion). */
function vinsMotionScroll(y, smooth) {
  const top = Math.max(0, Math.round(y));
  if (VM.lenis) {
    try { VM.lenis.scrollTo(top, smooth ? { duration: 1 } : { immediate: true }); return; } catch (e) { /* the browser's own */ }
  }
  window.scrollTo({ top, behavior: smooth && vinsMotionOn() ? 'smooth' : 'auto' });
}
