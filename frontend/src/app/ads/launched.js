/* ================= ADS · CAMPAIGN BUILDER, THE LAUNCHED TAB (PR 21, 23 Dec 2026) =================
 * The third tab of ads/builder.js: the drafts the whole team shares, the words that can be blocked in the old campaigns now, and every campaign
 * made here with where it stands, 25 a page. The maths: ads/launched-calc.js.
 *
 * Everything is in the shared review list (ST_RL, adsActions): a draft is a launch with the status 'draft' (on no other list of Sellora), a negative
 * suggested here becomes an ordinary "Add negative" change there (kind 'neg', lid: the launch it came from), approved and downloaded like
 * every other. Nothing goes to Amazon from here.
 * It reads one thing more, once a visit: adCampDays, each campaign's figures a day (saved every night with the budgets), as PPC History does (rslLoad).
 * Main functions: lndDraw, lndBlocks, lndClick (its buttons, called by cbWire), lndSheets (its part of the Excel file). */

// asked: adCampDays was asked for in this visit; open: the word whose old campaigns are listed; del: the draft whose Delete was pressed once.
// busy: what is being sent to the review list, a word's id or 'all'; '' = nothing.
const LNDS = { asked: false, open: '', del: '', busy: '' };
const lndDraft = id => ST_RL.items.find(x => x && x.id === id && x.status === 'draft') || null;
// Who touched a draft last, and when: "Vansh, 23 Dec, 10:32".
const lndWhoTxt = x => { const e = (x.trail || []).filter(Boolean).slice(-1)[0] || {}; return [e.person || staWho(e.email) || x.by, STA_DTL.format(x.up || x.at || Date.now())].filter(Boolean).join(', '); };
const lndWho = x => staEsc(lndWhoTxt(x));

/* ---------- the words that can be blocked ---------- */
// A negative for this row's word stands or waits already, in its ad group or its whole campaign.
const lndNegAt = r => ['ag|' + r.ag, 'cp|' + r.cid].some(w => staNegAtAmazon(r.brand, w, r.term, 'nx') === true);
const lndNegOpen = r => ST_RL.items.some(x => x && x.kind === 'neg' && STA_OPEN_ST.includes(x.status) && x.brand === r.brand && staLow(x.term) === r.tl && ((x.neg || {}).level === 'cp' ? x.cid === r.cid : x.ag === r.ag));
function lndBlocks(M) {
  if (M.blocks) return M.blocks;
  if (!ST_RL.items.some(x => x && x.kind === 'launch' && ['exported', 'done'].includes(x.status))) return (M.blocks = []);
  return (M.blocks = lndFind({ items: ST_RL.items, rows: cbSta('30').rows, ent: staEnt, tgts: b => ['30', '30y'].map(w => staTgtsOf(b, w).rows), negAt: lndNegAt, open: lndNegOpen }));
}
// Send the negatives of some words to the review list: as many as the day's limit of the brand leaves room for. which: the button pressed, a word's id or 'all'.
async function lndBlock(list, which) {
  if (LNDS.busy || !list.length) return;
  LNDS.busy = which || 'all';
  const left = {}, items = [];
  let over = 0;
  list.forEach(w => w.old.forEach(r => {
    if (left[r.brand] == null) left[r.brand] = Math.max(0, STA.DAY_MAX - staDayCount(r.brand));
    if (left[r.brand] < 1) { over++; return; }
    left[r.brand]--;
    items.push(Object.assign(staNegItem(r, 'negativeExact', 'ag'), { lid: w.x.id, why: `"${w.t}" has its own exact campaign now, with ${cbS(w.o, 'order')} there: ${w.cn}`, ev: { c: r.c, sp: staR2(r.sp), o: r.o, s: staR2(r.s), win: cbSta('30').settled ? 'settled' : '30d' } }));
  }));
  if (items.length) renderBuilder();
  try {
    if (items.length) await staRlSaveMany(items);
    const say = (items.length ? `${cbS(items.length, 'negative')} sent to the review list.` : '') + (over ? ` ${cbS(over, 'negative')} not sent: the limit is ${STA.DAY_MAX} a day for a brand.` : '');
    if (items.length) staSayAdded(cbEsc(say), staAdded(items, { view: 'cbuild' })); else pkMsg(say, true);
  } catch (e) { pkMsg(`Not sent: ${saveErrWhy(e)}`, true); }
  LNDS.busy = '';
  staRlBadge();
  renderBuilder();
}
function lndBlocksHtml(M, L) {
  if (!L.length) return '';
  const n = L.reduce((t, w) => t + w.old.length, 0);
  const row = w => {
    const on = LNDS.open === w.id;
    return `<li class="lnd-w${on ? ' on' : ''}"><span class="cb-wn"><button type="button" class="cb-openb" data-lndopen="${cbEsc(w.id)}" aria-expanded="${on}"><b>${cbEsc(w.t)}</b> ${on ? '▴' : '▾'}</button><small>${cbS(w.o, 'order')} in its new campaign · ${cbS(new Set(w.old.map(r => r.cid)).size, 'old campaign')}, ${staMoney0(w.sp)} in 30 days</small></span>`
      + `<button type="button" class="sta-btn sm" data-lndblock="${cbEsc(w.id)}"${LNDS.busy ? ' disabled' : ''}${LNDS.busy === w.id ? ' data-saving="1"' : ''} aria-label="Block ${cbEsc(w.t)} in the old campaigns">${LNDS.busy === w.id ? STA_SAVING : 'Block'}</button>`
      + (on ? `<ul class="lnd-old">${w.old.map(r => `<li><span>${cbEsc(r.cn || 'Campaign ' + r.cid)}<small>${cbEsc(r.agn || '')}${r.mt ? ' · ' + cbKind(r.mt) : ''}</small></span><em>${cbS(r.o, 'order')} · ${staMoney0(r.sp)}</em></li>`).join('')}</ul>` : '') + '</li>';
  };
  return `<section class="lnd-sec lnd-neg"><h3 class="cb-h">Block in the old campaigns <span class="sta-n">${staInt(L.length)}</span></h3>`
    + `<p class="cb-dim">These words sell in their new campaign now. Blocked in the old ones, all their clicks go there. The change waits in the review list first.</p><div class="lnd-lock">${adsKit(() => pkLockSet('Use Block for now.', ' sm'))}</div><ul class="cb-wl">${L.slice(0, 25).map(row).join('')}</ul>`
    + (L.length > 1 ? `<button type="button" class="ghost" data-lndall="1"${LNDS.busy ? ' disabled' : ''}${LNDS.busy === 'all' ? ' data-saving="1"' : ''}>${LNDS.busy === 'all' ? STA_SAVING : `Block all: ${cbS(n, 'negative')}`}</button>` : '') + '</section>';
}

/* ---------- drafts ---------- */
function lndDraftsHtml(M, L) {
  if (!L.length) return '';
  return `<section class="lnd-sec"><h3 class="cb-h">Drafts <small>Everyone sees these</small></h3><div class="cb-ps lnd-ds">${L.map(x => {
    const l = x.launch, s = lnfSum(l), name = cbName(M, x.brand, l.pk), del = LNDS.del === x.id;
    return `<div class="cb-p lnd-d">${cbPic(M, x.brand, l.pk)}<span><b>${cbEsc(name)}</b><small>${LNF_GOALS[l.goal] || LNF_GOALS.best} · ${staBrandName(x.brand)}</small><small>${cbS(s.camps, 'campaign')}, ${lnfHolds(s)} · ${staMoney0(s.bud)} a day</small><small>${lndWho(x)}</small></span>`
      + `<span class="lnd-db"><button type="button" class="sta-btn sm" data-lnddraft="${cbEsc(x.id)}" aria-label="Open the draft of ${cbEsc(name)}">Open</button><button type="button" class="sta-linkbtn${del ? ' lnd-sure' : ''}" data-lnddel="${cbEsc(x.id)}" aria-label="${del ? 'Yes, delete' : 'Delete'} the draft of ${cbEsc(name)}">${del ? 'Yes, delete' : 'Delete'}</button></span></div>`;
  }).join('')}</div></section>`;
}
// Deleted: off the list, its content kept in the record (as every removed change).
async function lndDelete(id) {
  const x = lndDraft(id);
  LNDS.del = '';
  if (x) {
    const bad = await staRlMove(x, ['draft'], { status: 'removed', removedAt: Date.now(), removedBy: String(ME.email || '') });
    if (bad) pkMsg(`Not deleted: ${bad}`, true);
    else if (CB.b && CB.b.id === id) Object.assign(CB.b, { id: '', up: 0, born: '' });   // (what is on screen is in no draft any more)
  }
  renderBuilder();
}

/* ---------- the campaigns ---------- */
function lndList() {
  return lndCamps({ items: ST_RL.items.filter(x => x && cbBrands().includes(x.brand)), ent: staEnt, pack: b => (RSLS.d || {})[b] || null, tg: b => staTgtsOf(b, '30y') });
}
const LND_CLS = { review: 'info', wait: 'warn', late: 'bad', paused: 'warn', new: 'info', on: 'ok', gone: '', back: '', test: 'ok', ask: '' };
function lndRowHtml(M, r) {
  const L = r.x.launch, f = r.fig, old = r.st.k === 'on', col = !old || !f || f.acos == null || !(r.tgt > 0) ? '' : atgR(f.acos) <= r.tgt ? 'cb-good' : 'cb-over', list = ['review', 'wait', 'late'].includes(r.st.k), v = (x, t) => (f ? t(x) : '—');
  const name = cbEsc((r.rec && r.rec[0]) || r.c.n);
  return `<tr class="lnd-row"><td class="cb-w">${r.rec ? `<a href="${cbEsc(`#camp?brand=${encodeURIComponent(r.brand)}&cp=${encodeURIComponent(r.cid)}`)}" title="Open it in Campaigns"><b>${name}</b></a>` : `<b>${name}</b>`}<small>${cbEsc(cbName(M, r.brand, L.pk))} · ${staBrandName(r.brand)}</small></td>`
    + `<td data-l="Goal">${L.test ? 'Test file' : LNF_GOALS[r.goal] || LNF_GOALS.best}</td>`
    + `<td class="lnd-st">${staBadge(r.st.t, LND_CLS[r.st.k])}${r.st.day && r.st.k === 'new' ? `<span class="bud-bar" aria-hidden="true"><i style="width:${Math.round(r.st.day / STA.AGE_DAYS * 100)}%"></i></span>` : ''}<small>${cbEsc(r.st.s)}</small></td>`
    + `<td class="num" data-l="Spend">${v(f && f.sp, staMoney0)}</td><td class="num" data-l="Orders">${v(f && f.o, staInt)}</td><td class="num" data-l="ACoS"><span class="${col}">${v(f && f.acos, staPct)}</span></td>`
    + `<td class="cb-next lnd-next" data-l="Next step">${list ? '<button type="button" class="sta-btn sm" data-cbrl="1">Review list</button>' : ''}<span class="cb-why">${lndNext(r)}</span></td></tr>`;
}
function lndDraw(M) {
  if (!LNDS.asked) { LNDS.asked = true; rslLoad().then(cbAfterChange); }   // each campaign's days, once a visit; the table does not wait for them
  const bs = cbBrands(), D = lndDrafts(ST_RL.items).filter(x => bs.includes(x.brand)), W = lndBlocks(M).filter(w => bs.includes(w.brand)), R = lndList(), pg = adsPage('cbTable', R.length, ['launched', CB.brand]);
  const F = R.map(r => r.fig).filter(Boolean), days = F.some(f => f.src === 'days'), to = F.map(f => f.to).sort().pop() || '';
  const table = R.length ? `<div class="sta-wrap cb-wrap"><table id="cbTable" class="xl lnd-t"><thead><tr><th>Campaign</th><th>Goal</th><th>Where it stands</th><th class="num">Spend</th><th class="num">Orders</th><th class="num">ACoS</th><th>Next step</th></tr></thead><tbody>${R.slice(pg.from, pg.to).map(r => lndRowHtml(M, r)).join('')}</tbody></table></div>`
      + (F.length ? `<p class="cb-rule">${days ? 'Spend, orders and ACoS since each campaign began' : 'Spend, orders and ACoS of the last 30 days'}${to ? `, to ${staShortDay(to)}` : ''}. The last 7 days still gain orders.</p>` : '')
    : pkEmpty('No campaign was launched from here yet.', '<button type="button" class="sta-btn sm" data-cbtab="build">Build one</button>');
  $('cbBody').innerHTML = `<div class="lnd">${lndDraftsHtml(M, D)}${lndBlocksHtml(M, W)}<section class="lnd-sec"><h3 class="cb-h">Launched</h3>${table}</section></div>`;
  adsPager('cbTable', R.length, 'campaigns', renderBuilder);
}

/* ---------- its buttons ---------- */
// at(selector): the pressed element; again(selector): draw, and keep the focus there. → true when it was one of this tab's.
async function lndClick(at, again) {
  let b;
  if ((b = at('[data-lndopen]'))) { LNDS.open = LNDS.open === b.dataset.lndopen ? '' : b.dataset.lndopen; again(`[data-lndopen="${b.dataset.lndopen}"]`); return true; }
  if ((b = at('[data-lndblock]')) || at('[data-lndall]')) {
    const bs = cbBrands(), all = lndBlocks(cbModel()).filter(w => bs.includes(w.brand));
    await lndBlock(b ? all.filter(w => w.id === b.dataset.lndblock) : all, b ? b.dataset.lndblock : 'all');
    return true;
  }
  if ((b = at('[data-lnddraft]'))) { const x = lndDraft(b.dataset.lnddraft); if (x) cbDraftOpen(x); renderBuilder(); cbUpTop(); return true; }
  if ((b = at('[data-lnddel]'))) {
    const id = b.dataset.lnddel;
    if (LNDS.del === id) { staSaving(b, 'Deleting…'); await lndDelete(id); } else { LNDS.del = id; again(`[data-lnddel="${id}"]`); }
    return true;
  }
  return false;
}

/* ---------- the Excel file ---------- */
function lndSheets(M) {
  const R = lndList(), W = lndBlocks(M).filter(w => cbBrands().includes(w.brand)), r1 = v => (v == null ? null : Math.round(v * 10) / 10), of = k => r => (r.fig ? r.fig[k] : null);
  return (R.length ? [pkSheet('Launched', [['Campaign', 'text', r => (r.rec && r.rec[0]) || r.c.n], ['Brand', 'text', r => staBrandName(r.brand)], ['Product ASIN', 'text', r => r.x.launch.pk], ['Goal', 'text', r => (r.x.launch.test ? 'Test file' : LNF_GOALS[r.goal] || '')],
    ['Where it stands', 'text', r => [r.st.t, r.st.s].filter(Boolean).join('. ')], ['Budget a day', 'money', r => r.c.bud], ['Ad spend', 'money', of('sp')], ['Clicks', 'int', of('c')], ['Orders', 'int', of('o')], ['Sales', 'money', of('s')], ['ACoS', 'pct', r => r1(r.fig && r.fig.acos)],
    ['Target ACoS', 'pct', r => r.tgt], ['Next step', 'text', lndNext]], R)] : [])
    .concat(W.length ? [pkSheet('Block in old campaigns', [['Word', 'text', r => r.w.t], ['New campaign', 'text', r => r.w.cn], ['Orders there', 'int', r => r.w.o], ['Old campaign', 'text', r => r.r.cn], ['Old ad group', 'text', r => r.r.agn], ['Orders', 'int', r => r.r.o], ['Ad spend', 'money', r => r.r.sp],
      ['ACoS', 'pct', r => r1(r.r.acos)]], W.flatMap(w => w.old.map(r => ({ w, r }))))] : []);
}
