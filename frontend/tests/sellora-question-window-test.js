/* ONE WINDOW FOR A QUESTION (2 Jan 2027): core/page-kit.js pkAsk, in place of the browser's grey boxes.   node tests/sellora-question-window-test.js
 * On a small stand-in page: the answer it gives, Esc and Cancel, the keyboard inside it and back where it stood, a typed answer that is checked,
 * "type the count", and two questions at once. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } };
const eq = (n, got, want) => ok(n, JSON.stringify(got) === JSON.stringify(want), { got, want });
const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'core', 'page-kit.js'), 'utf8');
const code = SRC.slice(SRC.indexOf('let PK_ASK = null;'), SRC.indexOf('/* ---------- where it runs: one row per campaign'));
const esc = SRC.match(/^const pkEsc = .*$/m)[0];

function page() {
  const doc = { activeElement: null }, body = [], keys = [];
  const el = (tag, name) => ({ tag, name, value: '', disabled: false, textContent: '', isConnected: true, on: {}, addEventListener(t, f) { this.on[t] = f; }, focus() { doc.activeElement = this; }, select() { this.selected = true; } });
  const opener = el('button', 'opener');
  opener.focus();
  doc.createElement = () => {
    const parts = {}, box = { remove() { body.splice(body.indexOf(box), 1); }, querySelector: q => parts[q] || null,
      set innerHTML(h) { this.html = h; parts.form = el('form', 'form'); if (/<input/.test(h)) { parts.input = el('input', 'input'); parts.input.value = (h.match(/value="([^"]*)"/) || [])[1]; } parts['[data-pkask]'] = el('button', 'cancel'); parts['[type="submit"]'] = el('button', 'ok'); parts['.pk-askwhy'] = el('p', 'why'); } };
    box.parts = parts;
    return box;
  };
  doc.body = { appendChild: b => body.push(b) };
  const win = { addEventListener: (t, f) => keys.push(f), removeEventListener: (t, f) => keys.splice(keys.indexOf(f), 1) };
  const ctx = vm.createContext({ document: doc, window: win, Promise });
  vm.runInContext(esc + '\n' + code + '\n;globalThis.ask = pkAsk;', ctx);
  const top = () => body[body.length - 1];
  return { ask: o => ctx.ask(o), body, keys, doc, opener, html: () => top().html, part: q => top().parts[q], at: () => doc.activeElement.name,
    key(k, shift) { const e = { key: k, shiftKey: !!shift, stopped: false, kept: false, stopImmediatePropagation() { e.stopped = true; }, preventDefault() { e.kept = true; } }; keys.slice().forEach(f => f(e)); return e; },
    press(name) { if (name === 'cancel') top().parts['[data-pkask]'].on.click(); else top().parts.form.on.submit({ preventDefault() {} }); },
    type(v) { const i = top().parts.input; i.value = v; if (i.on.input) i.on.input(); } };
}

(async () => {
  console.log('== yes or no ==');
  {
    const P = page(), a = P.ask({ title: 'Put <b> back?', text: 'For "everybody".', ok: 'Put back' });
    ok('a dialog with its title, its words and two buttons, every word as text', /role="dialog" aria-modal="true" aria-labelledby="pkAskT" aria-describedby="pkAskP"/.test(P.html()) && P.html().includes('Put &lt;b&gt; back?') && P.html().includes('For &quot;everybody&quot;.') && />Cancel<\/button><button type="submit">Put back<\/button>/.test(P.html()), P.html());
    eq('the keyboard stands on its button', P.at(), 'ok');
    P.press('ok');
    eq('pressed: yes; the window is gone and the keyboard back where it was', [await a, P.body.length, P.keys.length, P.at()], [true, 0, 0, 'opener']);
    const b = P.ask({ title: 'Delete this?', ok: 'Delete', danger: true });
    ok('a dangerous one: read as an alert, its button red, the keyboard on Cancel', /role="alertdialog"/.test(P.html()) && /type="submit" class="pk-askdel">Delete/.test(P.html()) && P.at() === 'cancel');
    P.press('cancel');
    eq('Cancel: null', await b, null);
  }
  console.log('== the keyboard ==');
  {
    const P = page(), a = P.ask({ title: 'Sure?', field: { label: 'Why' } });
    eq('a field: the keyboard is in it, what stands there is selected', [P.at(), P.part('input').selected], ['input', true]);
    P.part('[type="submit"]').focus();
    let e = P.key('Tab');
    eq('Tab after the last goes to the first', [P.at(), e.kept], ['input', true]);
    e = P.key('Tab', true);
    eq('Shift+Tab before the first goes to the last', [P.at(), e.kept], ['ok', true]);
    P.part('input').focus();
    e = P.key('Tab');
    eq('…in between the browser moves it', [P.at(), e.kept], ['input', false]);
    P.opener.focus();
    P.key('Tab');
    eq('a keyboard that got out comes back in', P.at(), 'input');
    eq('other keys are left alone', P.key('a').stopped, false);
    P.opener.isConnected = false;
    P.doc.activeElement = P.part('input');
    e = P.key('Escape');
    eq('Esc: null, and nothing behind the window hears it', [await a, e.stopped, P.body.length], [null, true, 0]);
    eq('…the button it was opened from is gone: the keyboard is left where it is', P.at(), 'input');
  }
  console.log('== a typed answer ==');
  {
    const P = page(), a = P.ask({ title: 'Unit cost', ok: 'Save', field: { label: 'US dollars', value: 5.2, mode: 'decimal', hint: 'Empty clears it.', check: v => (v && !(Number(v) > 0) ? 'A positive number, please.' : '') } });
    ok('its label, its hint, the value of now, a number pad on a phone', /<label for="pkAskI">US dollars<\/label><input id="pkAskI" type="text" autocomplete="off" inputmode="decimal" value="5\.2" aria-describedby="pkAskW pkAskH">/.test(P.html()) && P.html().includes('Empty clears it.'), P.html());
    P.type('abc');
    P.press('ok');
    eq('not a number: the reason, and the window stays', [P.part('.pk-askwhy').textContent, P.body.length, P.at()], ['A positive number, please.', 1, 'input']);
    P.type(' 6.1 ');
    eq('typing takes the reason away', P.part('.pk-askwhy').textContent, '');
    P.press('ok');
    eq('a good one: the words, without the spaces around them', await a, '6.1');
    const b = P.ask({ title: 'Unit cost', field: { label: 'US dollars', value: null } });
    P.press('ok');
    eq('left empty: an empty text, not null', await b, '');
  }
  console.log('== a very large send; two at once ==');
  {
    const P = page(), a = P.ask({ title: 'Send 1200 changes?', count: 1200, ok: 'Send' });
    ok('the number has to be typed first', /Type 1200 to go on/.test(P.html()) && P.part('[type="submit"]').disabled === true);
    P.press('ok');
    eq('…Enter before that does nothing', P.body.length, 1);
    P.type('120');
    ok('…another number neither', P.part('[type="submit"]').disabled === true);
    P.type('1,200');
    P.press('ok');
    eq('…1,200 is 1200', await a, true);
    const b = P.ask({ title: 'First' }), c = P.ask({ title: 'Second' });
    eq('a second question takes the place of the first, which is left unanswered', [await b, P.body.length, /Second/.test(P.html())], [null, 1, true]);
    P.press('ok');
    eq('…and is answered itself', [await c, P.body.length, P.keys.length], [true, 0, 0]);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
