/* ================= ADS · TARGETS: what each brand aims for, both brands side by side, in one small window (26 Dec 2026) =================
 * Screens: every Advertising page. "Change" beside the target ACoS a page goes by (atgLine, ads/ads-numbers.js) and every "Set a target ACoS" open it
 * (data-settgt, ads/search-terms.js; tgbOpen); until now they opened the long form of Lists & settings, one brand at a time. Step 1 of the final plan.
 * Three figures a brand: target ACoS, break-even ACoS, target TACoS.
 * WHERE THEY ARE KEPT: where the first two always were, in the shared document adsSettings/{brand} (fallbackTgt, fallbackBe; the third beside them,
 * fallbackTacos). So Lists & settings, and Settings → Brands & ad targets, read and save the very same two figures, and both leave the third as it is.
 * NOTHING IS FILLED IN: an empty box stays empty, says "Not set" in orange and what is used meanwhile (break-even: target + STA_BE_GAP points, as before;
 * target TACoS: TTG_OLD %, the figure every page had until now).
 * SAVED like the lists (staSetSaveOver): the document is read again inside the save and only what was changed here goes on top of it, so nothing that a
 * colleague saved meanwhile is undone. Only the brands that were changed are written. One-brand accounts: the other brand's boxes are shut here too.
 * CHANGES NOTHING AT AMAZON.
 * While a save is on its way the boxes are shut, so nothing typed meanwhile is lost; and nothing can be saved before the shared lists are read.
 * Main functions: tgbOpen, tgbDraw, tgbRead, tgbSave, tgbShut. */

// [field, the part of its box's id, name, what it is, the most it can be (the target ACoS is picked from a list)]
const TGB_ROWS = [
  ['fallbackTgt', 'Tgt', 'Target ACoS', 'Ad spend ÷ ad sales. Above it is too high.'],
  ['fallbackBe', 'Be', 'Break-even ACoS', 'Above this a sale loses money.', 150],
  ['fallbackTacos', 'Tac', 'Target TACoS', 'Ad spend ÷ all sales. For totals and products, not for bids.', 100]];
// was: the figures as the window was drawn, per brand; at: the brand it was opened on; from: the button that opened it; busy: a save is on its way.
const TGB = { was: {}, at: 'SP', from: null, busy: false };
const tgbNum = v => (Number(v) > 0 ? Number(v) : null);
const tgbOf = b => { const S = staSet(b); return Object.fromEntries(TGB_ROWS.map(([k]) => [k, tgbNum(S[k])])); };
const tgbId = (k, b) => 'tgb' + TGB_ROWS.find(r => r[0] === k)[1] + b;

/* ---------- the window ---------- */
function tgbEl() {
  let el = $('tgBox');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'tgBox';
  el.className = 'modal sta-modal tgb hide';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'tgBoxT');
  ($('staModals') || document.body).appendChild(el);
  el.addEventListener('click', e => {
    const x = e.target.closest('[data-tgb]');
    if (!x) return;
    if (x.dataset.tgb === 'save') tgbSave(); else if (x.dataset.tgb === 'lists') tgbLists(); else tgbShut();
  });
  el.addEventListener('input', () => { tgbSay(); tgbNote(); });
  // Enter in a box saves, as in any small form
  el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); tgbSave(); } });
  document.addEventListener('keydown', e => {
    if (el.classList.contains('hide')) return;
    if (e.key === 'Escape') tgbShut(); else staTabIn(el, e);
  });
  return el;
}
const tgbShown = () => { const el = $('tgBox'); return !!el && !el.classList.contains('hide'); };

/** Draw the window. now: { brand: what stands in its boxes }, left out: what is saved. */
function tgbDraw(now) {
  const field = ([k, , name, , max], b) => {
    const v = ((now && now[b]) || TGB.was[b])[k], id = tgbId(k, b), at = `id="${id}" aria-label="${name} for ${staEsc(staBrandName(b))}, in percent" aria-describedby="${id}N"${staLockShut(b) ? ' disabled' : ''}`;
    return `<div class="tgb-c sta-f">${max ? `<span class="tgb-in"><input ${at} type="number" inputmode="decimal" min="1" max="${max}" step="any" value="${v == null ? '' : v}"><i aria-hidden="true">%</i></span>`
      : `<select ${at}>${staTgtOpts(v, 'None')}</select>`}<small id="${id}N"></small></div>`;
  };
  // with Sellora's layout switched off its style file is not there: the columns stand here
  const root = document.documentElement, plain = root && !root.classList.contains('sx-on') ? ' style="display:grid;grid-template-columns:1.25fr 1fr 1fr;gap:16px"' : '';
  const verdict = [['Good', 'Good', 'Scale'], ['High', 'Good', 'Cut only the weak search terms'], ['Good', 'High', 'Work on organic sales first'], ['High', 'High', 'Reduce']];
  $('tgBox').innerHTML = '<div class="modalbox"><div class="sta-mh"><div><b id="tgBoxT">Targets</b><small>What each brand aims for. Every Advertising page goes by it.</small></div>'
    + '<button type="button" class="sta-x" id="tgbX" data-tgb="x" title="Close" aria-label="Close">✕</button></div>'
    + `<div class="sta-mb" id="tgbIn"><div class="tgb-grid"${plain}><span class="tgb-h"></span>${['SP', 'CPC'].map(b => `<b class="tgb-h">${staEsc(staBrandName(b))}${staLockShut(b) ? ' <small>View only</small>' : ''}</b>`).join('')}`
    + TGB_ROWS.map(r => `<div class="tgb-l"><b>${r[2]}</b><small>${r[3]}</small></div>${['SP', 'CPC'].map(b => field(r, b)).join('')}`).join('') + '</div>'
    + `<details class="tgb-how"><summary id="tgbHow">ACoS and TACoS read together</summary><table><thead><tr><th scope="col">ACoS</th><th scope="col">TACoS</th><th scope="col">What to do</th></tr></thead><tbody>${verdict.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`
    + '<p class="tgb-more">Blocked words and stock limits: <button type="button" class="sta-linkbtn" id="tgbMore" data-tgb="lists">Lists &amp; settings</button></p></div>'
    + '<div class="sta-mf"><small id="tgbNote" role="status"></small><div class="btns"><button type="button" class="ghost" id="tgbNo" data-tgb="x">Cancel</button><button type="button" id="tgbOk" data-tgb="save">Save</button></div></div></div>';
  $('tgbIn').inert = !STS.where;       // the shared targets are not read yet: shut until they are
  tgbSay();
  tgbNote();
}
// The line at the foot: who sees it; a bad word in red instead.
function tgbNote(bad) {
  const shut = ['SP', 'CPC'].find(staLockShut);
  $('tgbNote').innerHTML = bad ? `<span class="sta-bad">${staEsc(bad)}</span>` : staEsc(!STS.where ? 'Reading the saved targets…' : STS.where === 'local' ? 'The shared lists could not be read. What is saved here stays in this browser, and no page goes by a target from it.'
    : shut ? staLockWhy(shut) : 'Shared with everyone who has this tab.');
}
/** What stands in a brand's boxes: { fallbackTgt, fallbackBe, fallbackTacos }, null for an empty one. bad: [field, why] of the first that cannot be saved.
 * A figure that is saved already and was not touched here never stops a save (a break-even over 150 can come from Settings). */
function tgbRead(b) {
  const out = {};
  let bad = null;
  TGB_ROWS.forEach(([k, , , , max]) => {
    const f = $(tgbId(k, b)), v = Number(f.value);
    out[k] = tgbNum(f.value);
    if (out[k] && out[k] === TGB.was[b][k]) return;
    // what is no number reads as an empty box: said, never saved as "none"
    if (!bad && max && ((f.validity && f.validity.badInput) || (f.value !== '' && !(v >= 1 && v <= max)))) bad = [k, `Type a number from 1 to ${max}, or leave it empty.`];
  });
  const same = k => out[k] === TGB.was[b][k];
  if (!bad && out.fallbackTgt && out.fallbackBe && out.fallbackBe <= out.fallbackTgt && !(same('fallbackTgt') && same('fallbackBe'))) bad = ['fallbackBe', 'Break-even must be above the target.'];
  return { now: out, bad };
}
// Under each box: what is used while it is empty, following what is typed beside it; or why it cannot be saved.
function tgbSay() {
  ['SP', 'CPC'].forEach(b => {
    const { now, bad } = tgbRead(b), t = now.fallbackTgt, e = now.fallbackBe;
    const used = {
      fallbackTgt: t ? '' : e ? `${atgR(Math.max(1, e - STA_BE_GAP))}% used: break-even − ${STA_BE_GAP}` : `${ATG.LOW} to ${ATG.HIGH}% counts as good`,
      fallbackBe: e ? '' : t ? `${atgR(t + STA_BE_GAP)}% used: target + ${STA_BE_GAP}` : 'no profit verdicts',
      fallbackTacos: now.fallbackTacos ? '' : `${TTG_OLD}% used` };
    TGB_ROWS.forEach(([k]) => {
      const el = $(tgbId(k, b) + 'N'), no = bad && bad[0] === k;
      el.innerHTML = no ? `<span class="sta-bad">${bad[1]}</span>` : used[k] ? `<span class="atg-nobe">Not set.</span> ${used[k]}` : '';
      $(tgbId(k, b)).setAttribute('aria-invalid', no ? 'true' : 'false');
    });
  });
}
const tgbChanged = b => !staLockShut(b) && !staSetSame(tgbRead(b).now, TGB.was[b]);
// Has the person changed anything? (also what cannot be saved as it stands)
const tgbTyped = () => ['SP', 'CPC'].some(b => tgbChanged(b) || (!staLockShut(b) && !!tgbRead(b).bad));
const tgbFocus = id => { const f = $(id); if (f) f.focus({ preventScroll: true }); };

/** Open it, with the keyboard on the target ACoS of a brand ('SP' / 'CPC'; else the one picked on Search Term Analysis). */
function tgbOpen(brand) {
  // unread: the shared targets are not read yet (a page still loading), so the boxes stay shut until they are
  const el = tgbEl(), unread = !STS.where, b = brand === 'SP' || brand === 'CPC' ? brand : $('stBrand').value === 'CPC' ? 'CPC' : 'SP';
  if (!tgbShown()) TGB.from = document.activeElement;
  const fresh = () => { TGB.was = { SP: tgbOf('SP'), CPC: tgbOf('CPC') }; tgbDraw(); };
  fresh();
  el.classList.remove('hide');
  TGB.at = staLockShut(b) ? ['SP', 'CPC'].find(x => !staLockShut(x)) || b : b;
  tgbFocus(tgbId('fallbackTgt', TGB.at));
  // drawn again behind the person: the keyboard stays in the box it was in
  const again = draw => {
    if (!tgbShown()) return;
    const on = document.activeElement, id = on && el.contains(on) ? on.id : '';
    draw();
    if (id) tgbFocus(id);
  };
  // an account of one brand: is the other one shut? (One-brand accounts, ads/search-terms.js)
  if (staMyBrands().length < 2) staLockLoad().then(() => { if (['SP', 'CPC'].some(staLockShut)) again(() => tgbDraw(Object.fromEntries(['SP', 'CPC'].filter(x => !staLockShut(x)).map(x => [x, tgbRead(x).now])))); });
  // what a colleague saved since: drawn as soon as it is read, unless something was typed here already (the save looks again)
  atgAgain().then(changed => { if ((changed || unread) && tgbShown() && !tgbTyped()) again(fresh); if (unread && tgbShown()) tgbFocus(tgbId('fallbackTgt', TGB.at)); });
}
function tgbShut() {
  if (!tgbShown() || TGB.busy) return;
  $('tgBox').classList.add('hide');
  const to = staSetBack(TGB.from);
  TGB.from = null;
  if (to) to.focus({ preventScroll: true });
}
// Lists & settings, for the words and Inventory Guard's limits. What was typed here is not dropped without a word.
function tgbLists() {
  if (tgbTyped()) { tgbNote('Save or cancel what you changed here first.'); return; }
  tgbShut();
  staSetOpen(TGB.at);
}

/* ---------- saving ---------- */
// Every brand that was changed, each in its own save. What cannot be saved stops everything before the first one. A save that fails is said, with what
// was saved before it.
async function tgbSave() {
  if (TGB.busy) return;
  if (!STS.where) { tgbNote('The saved targets are still being read. Try again in a moment.'); return; }
  const bs = ['SP', 'CPC'].filter(b => !staLockShut(b)), X = Object.fromEntries(bs.map(b => [b, tgbRead(b)])), wrong = bs.find(b => X[b].bad);
  if (wrong) { tgbSay(); tgbFocus(tgbId(X[wrong].bad[0], wrong)); return; }
  const todo = bs.filter(tgbChanged), done = [];
  if (!todo.length) { tgbShut(); return; }
  let stopped = null;
  const on = document.activeElement, boxes = $('tgbIn');
  TGB.busy = boxes.inert = $('tgbOk').disabled = true;
  $('tgbNote').textContent = STA_SAVING;
  for (const b of todo) {
    // the lists as this page holds them, with the three figures before and after: only what differs is written (staSetMerge)
    const lists = Object.assign({}, staSet(b));
    try { await staSetSaveOver(b, Object.assign({}, lists, TGB.was[b]), Object.assign({}, lists, X[b].now)); } catch (e) { stopped = { b, e }; break; }
    TGB.was[b] = X[b].now;
    done.push(b);
  }
  TGB.busy = boxes.inert = $('tgbOk').disabled = false;
  if (!stopped) $('tgBox').classList.add('hide');
  if (done.length) staSetSaved();
  if (!stopped) {
    const to = staSetBack(TGB.from);
    TGB.from = null;
    if (to) to.focus({ preventScroll: true });
    return;
  }
  const { b, e } = stopped;
  if (e.shut) tgbDraw(Object.fromEntries(bs.filter(x => x !== b).map(x => [x, X[x].now])));      // the brand turned out to be shut: view only from here on
  tgbFocus(on && on.id && $(on.id) && !$(on.id).disabled ? on.id : 'tgbOk');      // the keyboard back where it was
  tgbNote(`${e.said || saveErrWords(e)} ${done.length ? `${done.map(staBrandName).join(' and ')}'s targets are saved, ${staBrandName(b)}'s are not.` : 'Nothing changed.'}`);
}
