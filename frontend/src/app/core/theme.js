/* ================= CORE · THEME: the light / dark switch =================
 * Screens: every screen — the sun / moon button in the top bar (themeBtn).
 * Does: sets data-theme="light" or "dark" on <html> when somebody picks one, remembers the choice in this
 * browser (localStorage selloraTheme), and keeps the button's aria-pressed (dark = pressed) and title in
 * step; the icon follows aria-pressed in styles.css. With no choice saved nothing is set, and the page
 * follows the computer (styles.css reads prefers-color-scheme).
 * The switch itself is instant: while the theme flips, <html> wears .theme-swap, which turns every CSS transition off
 * (styles.css), until the browser has drawn two frames in the new colours. Without it Chrome left some elements that fade
 * their colour (a link in a column menu, a table's cells) in the OLD theme's colour until the page was reloaded
 * (tests/sellora-dark-chrome-test.js checks every screen after a real press of the button).
 * SETTINGS → PROFILE (21 Dec 2026) picks Light, Dark or System through window.selloraTheme ({ mode(), set(mode) }): the same
 * saved key; System removes the choice, so the page follows the computer again. Every change (the button, Settings, the
 * computer switching) fires a 'sellora-theme' event on window, so both switches show the same thing.
 * Touches nothing else — not the menu, not a screen, not any app state — and everything sits inside the
 * one function below, so it adds no name to the app's shared scope. */
(() => {
  try {
    const KEY = 'selloraTheme';
    const root = document.documentElement;
    const btn = document.getElementById('themeBtn');
    const osDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    // The saved choice: 'light' or 'dark'. Anything else counts as no choice.
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    if (saved === 'light' || saved === 'dark') root.setAttribute('data-theme', saved);
    // The theme on screen right now: the choice, or else the computer's.
    const now = () => root.getAttribute('data-theme') || (osDark && osDark.matches ? 'dark' : 'light');
    // Keep the button saying what it shows and what a press does.
    const sync = () => {
      try { window.dispatchEvent(new CustomEvent('sellora-theme')); } catch (e) { /* an old browser: Settings reads it when drawn */ }
      if (!btn) return;
      const dark = now() === 'dark';
      btn.setAttribute('aria-pressed', String(dark));
      btn.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
    };
    // Every colour on the page changes at once, with no fade: transitions off, the new style worked out, transitions back on.
    let swapT = 0;
    const swap = fn => {
      root.classList.add('theme-swap');
      if (fn) fn();
      void (document.body || root).offsetHeight;      // the new style worked out now, while nothing can fade
      // transitions come back only after the browser has drawn two frames in the new colours (a quarter of a second at least)
      clearTimeout(swapT);
      const back = () => { clearTimeout(swapT); swapT = setTimeout(() => root.classList.remove('theme-swap'), 250); };
      if (window.requestAnimationFrame) requestAnimationFrame(() => requestAnimationFrame(back)); else back();
    };
    // A press flips the theme on screen and remembers it.
    if (btn) btn.addEventListener('click', () => {
      const next = now() === 'dark' ? 'light' : 'dark';
      swap(() => root.setAttribute('data-theme', next));
      try { localStorage.setItem(KEY, next); } catch (e) {}
      sync();
    });
    // Settings → Profile: 'light', 'dark' or 'system' (no choice saved: follow the computer).
    window.selloraTheme = {
      mode: () => { const v = root.getAttribute('data-theme'); return v === 'light' || v === 'dark' ? v : 'system'; },
      set: mode => {
        if (mode !== 'light' && mode !== 'dark' && mode !== 'system') return;
        swap(() => { if (mode === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', mode); });
        try { if (mode === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, mode); } catch (e) {}
        sync();
      },
    };
    // With no choice made, the page and the button follow the computer when the computer switches.
    const osChange = () => { swap(); sync(); };
    if (osDark) {
      if (osDark.addEventListener) osDark.addEventListener('change', osChange);
      else if (osDark.addListener) osDark.addListener(osChange);
    }
    sync();
  } catch (e) { /* a convenience only: if anything here fails, the page simply follows the computer */ }
})();
