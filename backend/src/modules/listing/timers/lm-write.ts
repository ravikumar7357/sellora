/* lmTick's WRITE (batch 12a-4, Vishesh): ListingMatch.gs lmWrite_, lmMerge_, lmOldPart_, lmDropNew_, lmJoin_, lmStale_,
 * lmSup_, lmCounts_, lmFinishFull_, translated line for line. Step 4 of a full pass, per brand, once its reports are in and
 * its listings and catalog are read:
 *   - the part tabs lmListings_<b>_<P>_<i> and lmCatalog_<b>_<P>_<i>: a SKU / an ASIN goes to part lmHash_(it) % P. Each
 *     listing is this pass's read joined with the reports' facts (status, quantity, price, channel, the Suppressed report,
 *     FBA stock); where a read failed, the last good record marked stale; never read at all: noRead.
 *   - the layout (P parts) is the last pass's, unless a part would pass 1,000,000 characters: then the brand is laid out
 *     again in twice the parts, under new names (a note in LM_STATE).
 *   - then lmMeta names the new parts, with the brand's counts. A pass ends with lmFinishFull_: lmMeta's lastFull, and an
 *     alert (jobAlert_: mailed only with MAIL_OUT = 1) when a brand gave up.
 * The caches: sellora.cache_doc, store 'lm', through the timer's naming (a side run writes side_ names only and reads its
 * old records from Apps Script's mirrored copies while it has none of its own). Nothing here calls Amazon. */
import type { Brand } from '../../../core/amazon/types.ts';
import { msgOf } from '../../ads/plumbing.ts';
import { cacheRead_, cacheWrite_ } from '../../ads/timers/deps.ts';
import { lmHash_ } from '../ai.ts';
import type { J } from '../plumbing.ts';
import {
  LM_BRANDS, LM_JOB, LM_LABEL, LM_PART_MAX, LM_PART_SKUS, LM_TRIES, lmDropScratch_, lmErr_, lmIso_, lmNextRun_, lmNote_, lmNow_,
  lmScr_, lmScrAll_, lmScrGet_, lmTab_, type LmCtx,
} from './lm-core.ts';
import { lmIsAsin_ } from './lm-read.ts';

/** lmGet_ / lmPut_ of a cache tab (lmMeta, the part tabs), through the timer's naming. A tab written is named in the
 *  tick's result (its real name). */
const lmGet_ = (x: LmCtx, name: string): Promise<J> => cacheRead_(x.d, name);
async function lmPut_(x: LmCtx, name: string, obj: unknown): Promise<void> {
  await cacheWrite_(x.d, LM_JOB, name, obj);
  if (!x.wrote.includes(name)) x.wrote.push(name);
}
/** lmDropTab_ of a cache tab. sellora.cache_doc has no delete (core/gas/cache-doc.ts): the tab is left as it is. No lmMeta
 *  names it, so nothing reads it (Apps Script deletes it; listed in the README). */
function lmDropTab_(x: LmCtx, name: string): void {
  x.d.log.info({ job: x.d.nm.job(LM_JOB), tab: x.d.nm.cache(name) }, 'lmTick: an older layout\'s tab is kept (no delete in sellora.cache_doc).');
}

/* ----- step 4: the parts ----- */
export async function lmWrite_(x: LmCtx, st: J, b: Brand, xb: J, left: () => number): Promise<void> {
  const R: J = (await lmScrGet_(x, lmScr_(b, 'R'))) || {};
  const L: J = (R.L && (R.L.m || R.L)) || {};
  const meta: J = (await lmGet_(x, 'lmMeta')) || {};
  const oldL: string[] = ((meta.parts || {}).listings || {})[b] || [], oldC: string[] = ((meta.parts || {}).catalog || {})[b] || [];
  const fresh: J = {}, freshC: J = {};
  const Ls = await lmScrAll_(x, lmScr_(b, 'L')), Cs = await lmScrAll_(x, lmScr_(b, 'C'));
  for (let n = 0; n < xb.nL; n++) { const p = Ls.get(n); lmMerge_(fresh, p && p.items); }
  for (let m = 0; m < xb.nC; m++) { const q = Cs.get(m); lmMerge_(freshC, q && q.items); }
  const A: J = (await lmScrGet_(x, lmScr_(b, 'A'))) || { list: [] };
  const skus = Object.keys(L).sort();
  // Only the ASINs of the report's SKUs and their parents: a SKU read from the last pass's list but gone from the
  // report takes its catalog entry with it.
  const want: Record<string, number> = {};
  skus.forEach(s => { const a = (L[s] || [])[0], f = fresh[s]; if (lmIsAsin_(a)) want[a] = 1; if (f && lmIsAsin_(f.asin)) want[f.asin] = 1; });
  Object.keys(want).forEach(a => { ((freshC[a] || {}).pa || []).forEach((p: string) => { want[p] = 1; }); });
  const asins: string[] = A.list.filter((a: string) => want[a]);
  // The layout: kept unless a part would pass LM_PART_MAX (then twice the parts, under new tab names).
  if (!xb.P) {
    xb.P = Math.max(oldL.length || 0, Math.ceil(skus.length / LM_PART_SKUS) || 1);
    xb.PC = Math.max(oldC.length || 0, Math.ceil(asins.length / LM_PART_SKUS) || 1);
  }
  const ctx = { b, L, F: R.F, S: R.S, rAt: (R.L && R.L.at) || 0, fresh };
  const oldAll: J = {};                                   // a new layout: every old record, read once a tick
  while (xb.wp < xb.P && left() > 30000) {
    const tab = lmTab_('lmListings', b, xb.P, xb.wp);
    const old = await lmOldPart_(x, oldL, xb.P, xb.wp, oldAll);
    const items: J = {};
    skus.forEach(s => { if (lmHash_(s) % xb.P === xb.wp) items[s] = lmJoin_(ctx, s, old[s]); });
    const obj = { b, part: xb.wp, of: xb.P, at: lmNow_(x), items };
    if (JSON.stringify(obj).length > LM_PART_MAX && xb.P < 512) {        // too big: lay the brand out again in twice the parts
      lmDropNew_(x, oldL, 'lmListings', b, xb.P, xb.wp);
      xb.P = xb.P * 2; xb.wp = 0; lmNote_(x, st, LM_LABEL[b] + ': listings laid out in ' + xb.P + ' parts');
      continue;
    }
    await lmPut_(x, tab, obj);
    xb.wp++;
  }
  if (xb.wp < xb.P) return;
  const oldAllC: J = {};
  while (xb.wc < xb.PC && left() > 30000) {
    const ctab = lmTab_('lmCatalog', b, xb.PC, xb.wc);
    const oldc = await lmOldPart_(x, oldC, xb.PC, xb.wc, oldAllC);
    const citems: J = {};
    asins.forEach(a => {
      if (lmHash_(a) % xb.PC !== xb.wc) return;
      const c = freshC[a] || (oldc[a] ? lmStale_(oldc[a]) : null);
      if (c) citems[a] = c;
    });
    const cobj = { b, part: xb.wc, of: xb.PC, at: lmNow_(x), items: citems };
    if (JSON.stringify(cobj).length > LM_PART_MAX && xb.PC < 512) {
      lmDropNew_(x, oldC, 'lmCatalog', b, xb.PC, xb.wc);
      xb.PC = xb.PC * 2; xb.wc = 0; lmNote_(x, st, LM_LABEL[b] + ': catalog laid out in ' + xb.PC + ' parts');
      continue;
    }
    await lmPut_(x, ctab, cobj);
    xb.wc++;
  }
  if (xb.wc < xb.PC) return;
  // Every part is written: lmMeta now names them (read fresh — the other brand may have just written its own).
  const tabsL: string[] = [], tabsC: string[] = [];
  for (let i = 0; i < xb.P; i++) tabsL.push(lmTab_('lmListings', b, xb.P, i));
  for (let j = 0; j < xb.PC; j++) tabsC.push(lmTab_('lmCatalog', b, xb.PC, j));
  const counts = await lmCounts_(x, b, tabsL, tabsC, xb);
  const M: J = (await lmGet_(x, 'lmMeta')) || {};
  M.v = 1; M.hash = 'h31';
  M.parts = M.parts || {}; M.parts.listings = M.parts.listings || {}; M.parts.catalog = M.parts.catalog || {};
  M.parts.listings[b] = tabsL; M.parts.catalog[b] = tabsC;
  M.counts = M.counts || {}; M.counts[b] = counts;
  M.readAt = M.readAt || {};
  M.readAt[b] = { listings: st.run.startedAt, reports: { L: lmIso_(x.d.tz, R.L && R.L.at), F: R.F ? lmIso_(x.d.tz, R.F.at) : '', S: R.S ? lmIso_(x.d.tz, R.S.at) : '' } };
  await lmPut_(x, 'lmMeta', M);
  // Tabs of an older layout go only now, after lmMeta has moved on.
  [[oldL, tabsL], [oldC, tabsC]].forEach(pr => { pr[0]!.forEach(t => { if (pr[1]!.indexOf(t) < 0) lmDropTab_(x, t); }); });
  await lmDropScratch_(x, b);
  xb.ph = 'done';
}

export function lmMerge_(into: J, items: J): void { Object.keys(items || {}).forEach(k => { into[k] = items[k]; }); }

/** The last good records for new part i: the same part when the layout is unchanged, else every old part (read once,
 *  into `all`). */
export async function lmOldPart_(x: LmCtx, oldTabs: string[], P: number, i: number, all: J): Promise<J> {
  if (!oldTabs.length) return {};
  if (oldTabs.length === P) { const o = await lmGet_(x, oldTabs[i]!); return (o && o.items) || {}; }
  if (!all.__read) {
    for (const t of oldTabs) { const p = await lmGet_(x, t); lmMerge_(all, p && p.items); }
    Object.defineProperty(all, '__read', { value: 1, enumerable: false });
  }
  return all;
}

/** Parts of this pass already written under a layout that turned out too small (never a tab lmMeta still names). */
export function lmDropNew_(x: LmCtx, oldTabs: string[], base: string, b: Brand, P: number, upTo: number): void {
  for (let i = 0; i < upTo; i++) { const t = lmTab_(base, b, P, i); if (oldTabs.indexOf(t) < 0) lmDropTab_(x, t); }
}

/** A listing's record: this pass's read (else the last good one, marked stale), the report's facts, suppression, stock. */
export function lmJoin_(ctx: J, sku: string, old: J): J {
  const rep = ctx.L[sku] || [];
  const rec = ctx.fresh[sku] || (old ? lmStale_(old) : { sku, asin: rep[0] || '', readAt: 0, noRead: 1 });
  rec.b = ctx.b;
  rec.rs = rep[1] || ''; rec.qty = rep[2] == null ? null : rep[2]; rec.price = rep[3] == null ? null : rep[3]; rec.ch = rep[4] || '';
  if (!rec.asin && rep[0]) rec.asin = rep[0];
  rec.rAt = ctx.rAt;
  if (ctx.F) {
    const f = (ctx.F.m || {})[sku];
    rec.fyp = f ? { r: f[0], d: f[1], at: f[2] } : null;
    delete rec.fypStale;
  } else if (old && old.fyp !== undefined) { rec.fyp = old.fyp; rec.fypStale = 1; }
  // In Amazon's Suppressed listings report: true / false; null when that report has never been read for this SKU.
  rec.inSupReport = rec.fyp === undefined ? null : !!rec.fyp;
  if (ctx.S) {
    const m = ctx.S.m || {};
    rec.fba = Object.prototype.hasOwnProperty.call(m, sku) ? m[sku] : null;
    delete rec.fbaStale;
  } else if (old && old.fba !== undefined) { rec.fba = old.fba; rec.fbaStale = 1; }
  rec.sup = lmSup_(rec);
  return rec;
}

export function lmStale_(old: J): J { const r = JSON.parse(JSON.stringify(old)); r.stale = 1; return r; }

/** "Suppressed" — the same three-part rule as Sellora's lrShopOf: a status that is BUYABLE without DISCOVERABLE, an issue
 *  whose enforcement action is SEARCH_SUPPRESSED or LISTING_SUPPRESSED, or the Suppressed listings report. An ERROR alone
 *  never is. */
export const LM_SUPPRESS_ACTS = ['SEARCH_SUPPRESSED', 'LISTING_SUPPRESSED'];
export function lmSup_(rec: J): J {
  const s = String(rec.as || '');
  if (/BUYABLE/.test(s) && !/DISCOVERABLE/.test(s)) return { src: 'status', why: 'Buyable but not discoverable (Amazon status ' + s + ')' };
  const hit = (rec.iss || []).filter((i: J) => (i.e || []).some((a: string) => LM_SUPPRESS_ACTS.indexOf(a) >= 0))[0];
  if (hit) return { src: 'enforcement', why: hit.e.filter((a: string) => LM_SUPPRESS_ACTS.indexOf(a) >= 0)[0] + ' (' + hit.c + ') — ' + String(hit.m || '').slice(0, 140) };
  if (rec.fyp) return { src: 'report', why: rec.fyp.r + (rec.fyp.d ? ' — ' + rec.fyp.d : '') };
  return null;
}

/** The brand's counts for lmMeta, from the part tabs just written (`_b`: the .gs passes the brand too, and does not use it). */
export async function lmCounts_(x: LmCtx, _b: Brand, tabsL: string[], tabsC: string[], xb: J): Promise<J> {
  const c: J = { skus: 0, status: {}, supReport: 0, supStatus: 0, fba: 0, stale: 0, noRead: 0, asins: 0, missing: xb ? xb.miss || 0 : 0 };
  for (const t of tabsL) {
    const p = await lmGet_(x, t);
    Object.keys((p && p.items) || {}).forEach(s => {
      const r = p.items[s];
      c.skus++;
      c.status[r.rs || '(none)'] = (c.status[r.rs || '(none)'] || 0) + 1;
      if (r.inSupReport) c.supReport++;                 // Amazon's own count: everything its report lists
      if (r.sup && r.sup.src === 'status') c.supStatus++;
      else if (r.sup && r.sup.src === 'enforcement') c.supEnforced = (c.supEnforced || 0) + 1;
      if (r.fba != null) c.fba++;
      if (r.stale) c.stale++;
      if (r.noRead) c.noRead++;
    });
  }
  for (const t of tabsC) { const p = await lmGet_(x, t); c.asins += Object.keys((p && p.items) || {}).length; }
  return c;
}

export async function lmFinishFull_(x: LmCtx, st: J): Promise<void> {
  const run = st.run;
  const M: J = (await lmGet_(x, 'lmMeta')) || {};
  const gave = LM_BRANDS.filter(b => run.B[b].ph === 'gave');
  M.kind = 'full'; M.startedAt = run.startedAt; M.finishedAt = lmNow_(x); M.upTo = run.startedAt;
  M.errors = (run.errors || []).slice(-8);
  M.notes = (run.notes || []).slice(-6);
  M.lastFull = { startedAt: run.startedAt, finishedAt: M.finishedAt, brands: LM_BRANDS.filter(b => run.B[b].ph === 'done'), gaveUp: gave };
  st.run = null;
  st.lightAt = x.d.now();
  st.lightFrom = st.lightFrom || {};
  LM_BRANDS.forEach(b => { if (M.lastFull.brands.indexOf(b) >= 0) st.lightFrom[b] = run.startMs; });
  M.nextRun = lmNextRun_(st, x.d.now(), x.d.tz);
  try { await lmPut_(x, 'lmMeta', M); } catch (e) { lmErr_(x, st, 'could not write lmMeta: ' + msgOf(e).slice(0, 120)); }
  if (gave.length) {
    await x.d.alert('ListingMatch', 'The full listing pass could not read ' + gave.map(b => LM_LABEL[b]).join(' and ')
      + ' (All Listings report failed ' + LM_TRIES + ' times). The cache keeps the last good data.');
  }
  x.d.log.info({ job: x.d.nm.job(LM_JOB) }, 'lmTick: full pass finished.');
}
