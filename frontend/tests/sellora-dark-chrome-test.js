/* OUR OWN TEST (never touched by the sync): EVERY screen in the menu, in light and in dark, in a real browser (headless Chrome).
 * The stand-ins are tests/sellora-variation-harness.js's: the page as the Sellora build makes it WITHOUT the backend switch,
 * served by this process on 127.0.0.1 with a stand-in backend (made-up figures, every call logged) and an in-memory Firebase
 * (one admin test account). Every outside address is blocked: nothing goes to Amazon, Supabase, Firebase, Claude, mail or any
 * other site. Nothing is clicked but the sun / moon button (it only remembers the theme in this browser), and nothing is saved.
 * The colour checks themselves are in tests/sellora-theme-audit.js.
 *
 * For each screen (the page's own TABS, less the hidden ones), opened the way the menu opens it (showTab):
 *   - the theme is switched with the real sun / moon button, so each screen is seen in light AND in dark, and every other
 *     screen is first seen in the theme the last one ended in (both directions of the switch are checked, live);
 *   - every piece of visible text is at least 4.5:1 against what is behind it (3:1 for 18px+ or bold 14px+);
 *   - in dark, no white or near-white card, table or box (a photo's frame is allowed: photos are shot on white);
 *   - a chart on the screen (an <svg> at least 160 x 80) takes new colours when the theme switches;
 *   - a screenshot of each screen in each theme (DARK_SHOTS=<dir>, else <OS temp>/sellora-dark-chrome), and the list of
 *     screens checked at the end.
 * Without Chrome (or a Node without WebSocket): SKIP, exit 0, except in CI (CI=true), where it is required.
 *   node tests/sellora-dark-chrome-test.js            every screen
 *   node tests/sellora-dark-chrome-test.js trends,st  only these tabs */
'use strict';
const os = require('os'), path = require('path');
const { canRun, start, sleep } = require('./sellora-variation-harness.js');
const { AUDIT, CHART, SCREENS } = require('./sellora-theme-audit.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' — ' + String(extra).slice(0, 900) : '')); } };

const why = canRun();
if (why) {
  if (process.env.CI) { console.log('  FAIL the real-browser check cannot run: ' + why + ' — it is required in CI'); console.log('\n0 passed, 1 failed'); process.exit(1); }
  console.log('  SKIP the real-browser check: ' + why);
  console.log('\n0 passed, 0 failed (skipped)');
  process.exit(0);
}

// what a list of failures looks like in one line each
const textLine = f => `"${f.t}" ${f.el} ${f.fg} on ${f.bg} = ${f.ratio}:1 (needs ${f.need}, ${f.px}px)`;
const whiteLine = f => `${f.el} ${f.w}x${f.h} ${f.bg}`;
const many = (list, line) => list.length + ': ' + list.slice(0, 6).map(line).join(' · ') + (list.length > 6 ? ' · …' : '');
// the same failure repeated down a column counts once in the message, not 80 times
const uniq = (list, key) => { const seen = new Set(); return list.filter(f => { const k = key(f); if (seen.has(k)) return false; seen.add(k); return true; }); };

let H = null;
(async () => {
  H = await start({ out: process.env.DARK_SHOTS || path.join(os.tmpdir(), 'sellora-dark-chrome') });
  const { send, ev, Hm, until, shot, LOG, errs, blocked } = H;
  const only = (process.argv[2] || '').split(',').filter(Boolean);

  await send('Page.navigate', { url: H.BASE + '/' });
  await H.signedIn();
  await sleep(1500);                                                                        // the first screen's own reads and writes
  const theme = () => ev(`document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')`);
  // the real sun / moon button (core/theme.js): it flips the theme and remembers the choice in this browser
  const flip = async () => { await ev(`document.getElementById('themeBtn').click()`); await sleep(700); };

  console.log('== the sun / moon button ==');
  const writes0 = await ev('window.__FB.writes.length');
  ok('the computer is set to light here: the page starts light', (await theme()) === 'light');
  await flip();
  ok('a press: dark, remembered in this browser, the button says so', (await theme()) === 'dark' && (await ev(`localStorage.getItem('selloraTheme')`)) === 'dark'
    && (await ev(`document.getElementById('themeBtn').getAttribute('aria-pressed')`)) === 'true');
  ok('…and the switch is instant: no fade is left running after it', await ev(`!document.documentElement.classList.contains('theme-swap') && !document.getAnimations().some(a => a instanceof CSSTransition && a.playState === 'running' && /color|background/.test(a.transitionProperty))`));
  await flip();
  ok('a second press: light again', (await theme()) === 'light');
  ok('…and the switch saved nothing (only the choice, in this browser)', (await ev('window.__FB.writes.length')) === writes0, await ev('JSON.stringify(window.__FB.writes.slice(' + writes0 + '))'));

  const screens = (await Hm(SCREENS)).filter(s => !only.length || only.includes(s.tab));
  ok('the menu lists the screens to check', screens.length >= (only.length || 30), screens.length);
  const checked = [];
  for (const s of screens) {
    console.log(`== ${s.title} (#${s.tab}) ==`);
    await Hm(`showTab(${JSON.stringify(s.tab)})`);
    await until(`!!document.getElementById(${JSON.stringify(s.pane)}) && !document.getElementById(${JSON.stringify(s.pane)}).classList.contains('hide')`, 8000, s.title + ' shown').catch(() => {});
    await sleep(1800);                                                                      // its first reads and drawing
    const root = (await ev(`!!document.getElementById(${JSON.stringify(s.pane)})`)) ? '#' + s.pane : 'body';
    const seen = {};
    for (let k = 0; k < 2; k++) {
      const th = await theme();
      const before = k ? seen.charts : null;
      const a = await ev(`(${AUDIT})({ root: ${JSON.stringify(root)}, dark: ${th === 'dark'} })`);
      const charts = await ev(`(${CHART})(${JSON.stringify(root)})`);
      const text = uniq(a.text, f => f.el + f.fg + f.bg);
      ok(`${s.title}, ${th}: every text at least 4.5:1 (3:1 large) — ${a.counted} measured`, !text.length, many(text, textLine));
      if (th === 'dark') ok(`${s.title}, dark: no white card, table or box`, !a.white.length, many(a.white, whiteLine));
      if (before) {
        const stuck = charts.filter(c => c.n > 3 && before.some(b => b.id === c.id && b.cols === c.cols));
        ok(`${s.title}: ${charts.length} chart(s) took the ${th} colours when the theme switched`, !stuck.length, stuck.map(c => c.id).join(', '));
      }
      seen.charts = charts;
      await shot(`${s.tab}-${th}`);
      if (!k) await flip();
    }
    checked.push(s.title);
  }

  console.log('== nothing saved, nothing outside reached ==');
  // opening a screen keeps its own bookkeeping (the last sync, the week read): only in the in-memory stand-in, listed here
  console.log('  (written by the screens themselves, to the in-memory stand-in only: ' + (await ev('[...new Set(window.__FB.writes)].join(", ")')) + ')');
  ok('no backend call that changes anything (apply, put, drop, act, undo, save)', !LOG.some(l => /^(apply|put|drop|act|undo)$/.test(l.q.ads || '') || /save|write|set/i.test(l.q.action || '')),
    JSON.stringify(LOG.filter(l => l.method === 'POST').map(l => l.q)).slice(0, 400));
  ok('no page error', !errs.length, errs.slice(0, 5).join(' | '));
  console.log(`  (outside addresses blocked: ${blocked.length})`);
  console.log(`\nScreens checked in light and dark (${checked.length}): ${checked.join(', ')}`);
  console.log(`Screenshots: ${H.OUT}`);
})().catch(e => { fail++; console.log('  FAIL the check stopped: ' + (e && e.stack || e)); })
  .finally(() => { if (H) H.stop(); console.log(`\n${pass} passed, ${fail} failed`); process.exitCode = fail ? 1 : 0; });
