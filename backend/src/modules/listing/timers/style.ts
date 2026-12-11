/* aiLearnStyleTick — THE HOUSE-STYLE LEARNING (batch 12d, Vansh; ListingAI.gs aiLearnStyle, aiLearnStyleTick, aiStyleWork_,
 * aiStyleReal_, translated line for line).
 *
 * It reads EVERY listing of both brands from the Listing cache (lmMeta and its listing tabs, under their real names), groups
 * them by product type, and for each type asks Claude: the fast model (Haiku) writes short notes on 60 listings at a time,
 * then the main model (Sonnet) writes ONE house-style guide for the type from those notes and our best titles. The guides
 * are drafts; a person approves them in Listing Rules, and a writing task (ai:ask) then follows an approved guide.
 *
 * WRITES (live: the real names, Listing cache store `lm`; a side run: side_ copies in store `main`):
 *   lmAiStyle       { v, run, startedAt, status: learning | draft | stopped, read, costUsd, stopped, finishedAt,
 *                     guides: { <PT>: { pt, n, good, at, run, status: 'draft', costUsd, guide, text } } }
 *   lmAiStyleWork   { run, notes: { <PT>: [note, …] } }   (the notes so far: a step goes on from them)
 *   AI_STYLE_STATE  sellora.job_cursor { run, at, by, queue: [PT …], i, batch, read, cost, finished, stopped }
 *
 * THE SAME CLAUDE RULES AS ai:ask (listing/ai.ts): aiClaude_ with AI_SYSTEM, the schemas AI_LEARN.notes / AI_LEARN.guide
 * (copied exactly), ONE sellora.ai_calls row per call ('learn style'), and this month's spend against AI_MONTH_LIMIT_USD
 * checked BEFORE every call (a safe guess: AI_EST_NOTES / AI_EST_GUIDE): at the limit the learning STOPS, as in Apps Script.
 *
 * HOW IT RUNS — it never starts by itself:
 *   start       by hand: `sellora adsjobs style --start --spend-ok` (= aiLearnStyle: a new learning, then its first step);
 *               it prints the estimate in US dollars and refuses without --spend-ok, and refuses while Apps Script's own
 *               learning is running (?ai=ask&task=style_get), unless --force. Or "Learn again" on the page (ai:ask
 *               task=learn_style), once this timer is live.
 *   the chain   a step works ~4.5 minutes (AI_STYLE_STEP_MS); unfinished, it answers againInMs = 60 s and the scheduler runs
 *               the next step 60 s later (Apps Script's one-off trigger aiStyleTrigger_), through the runner and its lease —
 *               only with TIMERS=1 and live. A step by hand ignores it (--until-done: a step a minute).
 *   lost chain  SELLORA ONLY: the scheduler's hourly run of `style` (styleRate_) resumes a learning whose chain was lost (the
 *               server restarted): only when AI_STYLE_STATE says it is running and its last step is more than 10 minutes
 *               old. Otherwise the hourly run does nothing. The AI limit is checked by the step itself, as always.
 * NOT PORTED: aiStyleTrigger_ (the scheduler's kick and chain), aiTest / aiStatus (editor only). */
import type { Services } from '../../../core/services.ts';
import type { JobResult } from '../../../core/jobs/runner.ts';
import { NEEDS } from '../../../core/config/env.ts';
import { askAppsScript } from '../../../core/jobs/side-run.ts';
import type { AdsTimer } from '../../ads/timers/jobs.ts';
import type { TimerDeps } from '../../ads/timers/deps.ts';
import {
  AI_EST_GUIDE, AI_EST_NOTES, AI_LEARN, AI_STYLE_BATCH, AI_STYLE_CHAIN, AI_STYLE_JOB, AI_STYLE_NEXT_MS, AI_STYLE_STATE, AI_STYLE_STEP_MS,
  AI_STYLE_TAB, AI_STYLE_WORK, AI_STYLE_WRITES, aiClaude_, aiCost_, aiGuideText_, aiLog_, aiMonth_, aiRound_, aiStyleEstimate_,
  aiStyleGetDoc_, aiStyleListings_, aiStyleNew_, aiStylePut_, aiStyleSaveState_, aiStyleState_,
} from '../ai.ts';
import type { J } from '../plumbing.ts';

const MIN = 60_000;
export const STYLE_JOB = AI_STYLE_JOB;
/** The hourly check resumes a learning only when its last step is older than this (a chain step comes every minute). */
export const STYLE_LOST_MS = 10 * MIN;
/** aiLearnStart_'s "running" rule, for Apps Script's learning: not finished, not stopped, a step within 30 minutes. */
export const STYLE_RUNNING_MS = 30 * MIN;
/** The by-hand command's words (--spend-ok, --force): the timer's actions get only the deps. Tests replace it. */
export const styleHandArgs = { get: (): string[] => process.argv.slice(2) };

// Words of a guide that are really in our listings of that type (in 2 or more) — the guide never names a word we do not write.
export function aiStyleReal_(words: unknown, list: J[], min?: number): string[] {
  const text = list.map(x => [x.t, x.bl.join(' '), x.d].join(' ').toLowerCase());
  return ((words || []) as unknown[]).map(w => String(w || '').trim()).filter(w => {
    const k = w.toLowerCase();
    return k && text.filter(t => t.indexOf(k) >= 0).length >= (min || 2);
  });
}

/** One step: Haiku batches of one product type, then its Sonnet guide; the next type; until the time is up, the money is out
 *  or all done. again = unfinished, the next step in a minute (aiStyleTrigger_(true)). */
export async function aiStyleWork_(d: TimerDeps, st: J, g: { n: number; groups: Record<string, J[]> }): Promise<{ st: J; again: boolean }> {
  const t0 = d.now();
  let work: J = (await aiStyleGetDoc_(d, AI_STYLE_WORK)) || { run: st.run, notes: {} };
  if (work.run !== st.run) work = { run: st.run, notes: {} };
  const tab: J = (await aiStyleGetDoc_(d, AI_STYLE_TAB)) || { guides: {} };
  tab.guides = tab.guides || {};
  const fast = d.config.AI_MODEL_FAST || 'claude-haiku-5-5', big = d.config.AI_MODEL || 'claude-sonnet-5-5';
  // what Claude used is paid even when the answer is not usable: one ai_calls row per call (the log and the month's spend)
  const pay = async (reply: J, model: string): Promise<number> => {
    const c = reply.usage ? aiCost_(reply.model || model, reply.usage) : 0;
    st.cost += c;
    await aiLog_(d, 'learn style', reply.model || model, reply.usage, c, 'ALL', st.by || 'editor', !!reply.ok, reply.ok ? 'ok' : reply.reason);
    return c;
  };
  const afford = async (est: number) => { const m = await aiMonth_(d); return m.usd + est <= m.limit; };
  const save = async () => {
    st.at = d.now(); await aiStyleSaveState_(d, st); await aiStylePut_(d, AI_STYLE_WORK, work); tab.costUsd = aiRound_(st.cost); await aiStylePut_(d, AI_STYLE_TAB, tab);
  };
  const stop = async (why: string) => {
    st.stopped = why; tab.status = 'stopped'; tab.stopped = why; await save();
    d.log.info({ job: d.nm.job(STYLE_JOB) }, 'aiLearnStyle stopped: ' + why);
    return { st, again: false };
  };
  while (st.i < st.queue.length) {
    if (d.now() - t0 > AI_STYLE_STEP_MS) {
      await save();
      d.log.info({ job: d.nm.job(STYLE_JOB) }, 'aiLearnStyle: ' + st.i + ' of ' + st.queue.length + ' product types — goes on in a minute.');
      return { st, again: true };
    }
    const pt = st.queue[st.i];
    const list = ((g.groups[pt] || []) as J[]).slice().sort((a, b) => b.good - a.good || (a.sku < b.sku ? -1 : 1));
    const batches = Math.ceil(list.length / AI_STYLE_BATCH);
    if (st.batch < batches) {
      if (!(await afford(AI_EST_NOTES))) return stop('Monthly AI limit reached — learning stopped at ' + pt);
      const slice = list.slice(st.batch * AI_STYLE_BATCH, (st.batch + 1) * AI_STYLE_BATCH);
      const r = await aiClaude_(d, fast, AI_LEARN.notes, 'TASK: style_notes\nFACTS: ' + JSON.stringify({ productType: pt, listings: slice }));
      await pay(r, fast);
      if (r.ok) work.notes[pt] = (work.notes[pt] || []).concat(((r.json.notes || []) as unknown[]).slice(0, 12).map(x => String(x).slice(0, 300)));
      st.batch++;
      await save();
      continue;
    }
    if (!(await afford(AI_EST_GUIDE))) return stop('Monthly AI limit reached — learning stopped at ' + pt);
    const best = list.filter(x => x.good).concat(list.filter(x => !x.good)).slice(0, 10).map(x => x.t);
    const rg = await aiClaude_(d, big, AI_LEARN.guide, 'TASK: style_guide\nFACTS: ' + JSON.stringify({ productType: pt, n: list.length, good: list.filter(x => x.good).length,
      notes: (work.notes[pt] || []).slice(0, 150), bestTitles: best }));
    const cost = await pay(rg, big);
    if (rg.ok) {
      const gd = rg.json;
      const titles: Record<string, number> = {};
      list.forEach(x => { titles[x.t] = 1; });
      // facts only from our own listings: examples that are our real titles, words we really write
      gd.examples = ((gd.examples || []) as J[]).filter(t => titles[t]).slice(0, 3);
      if (!gd.examples.length) gd.examples = best.slice(0, 2);
      gd.always = aiStyleReal_(gd.always, list, 2).slice(0, 15);
      gd.never = ((gd.never || []) as unknown[]).map(w => String(w).slice(0, 40)).slice(0, 15);
      const at = d.now();
      tab.guides[pt] = { pt: pt, n: list.length, good: list.filter(x => x.good).length, at: at, run: st.run, status: 'draft', costUsd: aiRound_(cost), guide: gd, text: aiGuideText_(gd, pt) };
    }
    st.i++;
    st.batch = 0;
    await save();
  }
  st.finished = true;
  tab.status = 'draft';
  tab.finishedAt = d.now();
  await save();
  d.log.info({ job: d.nm.job(STYLE_JOB) }, 'aiLearnStyle done: ' + st.read + ' listings, ' + Object.keys(tab.guides).length + ' guides (draft — approve them in Listing Rules), $' + aiRound_(st.cost) + '.');
  return { st, again: false };
}

/** aiLearnStyleTick: carries a learning on (one step). No learning under way → nothing (aiStyleTrigger_(false)). An unfinished
 *  step answers againInMs: the scheduler runs the next step 60 s later (and marks it as this server's chain). */
export async function styleTick(d: TimerDeps): Promise<JobResult> {
  const st = await aiStyleState_(d);
  if (!st || st.finished || st.stopped) {
    return { details: { note: 'no house-style learning under way' + (!st ? '' : st.finished ? ' (the last one finished)' : ' (the last one stopped: ' + st.stopped + ')') } };
  }
  const r = await aiStyleWork_(d, st, await aiStyleListings_(d));
  if (r.again) AI_STYLE_CHAIN.set(d.nm.job(STYLE_JOB), d.now() + AI_STYLE_NEXT_MS);
  return { rows: AI_STYLE_WRITES.length,
    details: { wrote: [...AI_STYLE_WRITES], done: st.i, of: st.queue.length, costUsd: aiRound_(st.cost), finished: !!st.finished, stopped: st.stopped || '',
      ...(r.again ? { note: 'goes on in a minute' } : {}) },
    ...(r.again ? { againInMs: AI_STYLE_NEXT_MS } : {}) };
}

/** Is Apps Script's own learning running (aiLearnStart_'s rule on its ?ai=ask&task=style_get answer)? */
export function styleAppsRunning_(a: J, now: number): boolean {
  const l = (a && a.learning) || null;
  return !!l && !l.finished && !l.stopped && now - (Number(l.at) || 0) < STYLE_RUNNING_MS;
}
const appsLine_ = (a: J) => {
  const l = (a && a.learning) || null;
  return l ? l.done + ' of ' + l.of + ' product types, $' + aiRound_(l.costUsd) + (l.finished ? ', finished' : l.stopped ? ', stopped: ' + l.stopped : '') : 'never learnt there';
};

/** --start = aiLearnStyle (by hand): a new learning, unless one is under way (it carries on); the tick that follows is its first
 *  step. It spends real AI money from this month's limit: it prints the estimate in US dollars and refuses without --spend-ok;
 *  it refuses while Apps Script's own learning is running, unless --force. */
export async function styleStart(d: TimerDeps): Promise<string> {
  const args = styleHandArgs.get(), spendOk = args.includes('--spend-ok'), force = args.includes('--force');
  if (!d.config.CLAUDE_API_KEY) return 'aiLearnStyle: CLAUDE_API_KEY is not set — nothing learnt.';
  const st = await aiStyleState_(d);
  const g = await aiStyleListings_(d);
  if (!g.n) return 'aiLearnStyle: the listing cache is empty — run lmSetup and wait for the first pass.';
  if (st && !st.finished && !st.stopped) {
    return 'A learning is under way (' + st.i + ' of ' + st.queue.length + ' product types, $' + aiRound_(st.cost) + ' so far): it carries on — nothing new started.';
  }
  const est = aiStyleEstimate_(g), month = await aiMonth_(d);
  const line = 'Estimate: ' + g.n + ' listings, ' + Object.keys(g.groups).length + ' product types — about $' + aiRound_(est).toFixed(2)
    + ' (this month: $' + aiRound_(month.usd).toFixed(2) + ' of $' + month.limit + ' spent).';
  if (month.usd + est > month.limit) return line + '\naiLearnStyle: about $' + aiRound_(est) + ' needed, $' + aiRound_(month.limit - month.usd) + ' left this month — not started.';
  if (!spendOk) return line + '\nRefused: learning the house style spends real AI money from this month\'s limit. Add --spend-ok to start it.';
  if (!force) {
    const url = d.config.APPS_SCRIPT_URL, key = d.config.API_KEY;
    if (!url || !key) return line + '\nRefused: cannot ask Apps Script whether its own learning is running (not set: ' + [url ? '' : 'APPS_SCRIPT_URL', key ? '' : 'API_KEY'].filter(Boolean).join(', ') + '). Or add --force.';
    let a: J;
    try { a = await askAppsScript({ url, apiKey: key, fetch: d.fetch }, { ai: 'ask', task: 'style_get' }); }
    catch (e) { return line + '\nRefused: could not ask Apps Script whether its own learning is running (' + String((e as Error)?.message || e).slice(0, 160) + '). Or add --force.'; }
    if (!a || !a.ok) return line + '\nRefused: Apps Script\'s ?ai=ask&task=style_get did not answer (' + String((a && (a.reason || a.error)) || 'no answer').slice(0, 120) + '). Or add --force.';
    if (styleAppsRunning_(a, d.now())) return line + '\nRefused: Apps Script\'s own house-style learning is running (' + appsLine_(a) + '). Wait for it to finish, or add --force.';
  }
  const nst = await aiStyleNew_(d, g, 'editor');
  return line + '\naiLearnStyle: ' + g.n + ' listings, ' + nst.queue.length + ' product types, about $' + aiRound_(est) + '. Started: the first step follows now.';
}

/** The scheduler's own check before a run of `style` (the hourly run, a chained step, Learn again's first step). A step of
 *  this server's chain goes; otherwise (SELLORA ONLY) the hourly run resumes a LOST chain — a learning that is running whose
 *  last step is more than 10 minutes old (the server restarted). A run by hand always goes (it does not come here). */
export async function styleRate_(d: TimerDeps): Promise<string | null> {
  const st = await aiStyleState_(d);
  const k = d.nm.job(STYLE_JOB);
  if (!st || st.finished || st.stopped) { AI_STYLE_CHAIN.delete(k); return 'no house-style learning under way'; }
  if (AI_STYLE_CHAIN.has(k)) { AI_STYLE_CHAIN.delete(k); return null; }
  const age = d.now() - (Number(st.at) || 0);
  if (age > STYLE_LOST_MS) {
    d.log.info({ job: k, lastStepMinutesAgo: Math.round(age / MIN) }, 'style: resuming a lost chain (Sellora only: the hourly check)');
    return null;
  }
  return 'the learning\'s last step was ' + Math.round(age / MIN) + ' min ago: its own chain carries it on (the hourly check resumes it only after 10 minutes)';
}

/** One line about AI_STYLE_STATE (for the screen). */
export function styleSummary(st: J): string {
  if (!st || !st.queue) return 'no learning yet';
  const where = st.i + ' of ' + st.queue.length + ' product types, ' + st.read + ' listings, $' + aiRound_(st.cost) + (st.by ? ', by ' + st.by : '');
  return st.finished ? 'finished (' + where + ')' : st.stopped ? 'stopped: ' + st.stopped + ' (' + where + ')' : 'learning: ' + where;
}

/** The setting names it needs that are not set: the Claude key and the database (the caches, the state, the AI log). */
export function styleNeeds(s: Services): string[] {
  const c = s.config;
  const missing = [...(c.CLAUDE_API_KEY ? [] : ['CLAUDE_API_KEY']), ...NEEDS['the database (cache, state, job log)']!(c).filter(n => !c[n]).map(String)];
  if (!missing.length && (!s.cacheDocs || !s.props || !s.aiCalls)) missing.push('SUPABASE_URL', 'SUPABASE_SERVICE_KEY');
  return missing;
}

export const STYLE_TIMER: AdsTimer = {
  name: STYLE_JOB,
  replaces: 'aiLearnStyle / aiLearnStyleTick (ListingAI.gs, a one-off timer a minute after each step): the house-style learning (lmAiStyle)',
  schedule: { everyHours: 1 },                        // Sellora only: the hourly check that resumes a lost chain (styleRate_)
  leaseMs: 10 * MIN,                                  // job:style: a step works ~4.5 minutes, plus one Claude call that may take long
  stateKey: AI_STYLE_STATE,
  readState: async d => (await aiStyleState_(d)) || {},
  writes: [...AI_STYLE_WRITES],
  waiting: () => [],
  needs: styleNeeds,
  tick: styleTick,
  /** A side run only while Apps Script's own learning is NOT running (its ?ai=ask&task=style_get, read-only — never
   *  learn_style, which would start a paid learning there). */
  async appsScriptDone(ask, d) {
    const a = await askAppsScript(ask, { ai: 'ask', task: 'style_get' });
    if (!a.ok) return { done: false, why: 'Apps Script\'s ?ai=ask&task=style_get did not answer (' + String(a.reason || a.error || 'no answer').slice(0, 120) + ')' };
    if (styleAppsRunning_(a, d.now())) return { done: false, why: 'Apps Script\'s own house-style learning is running (' + appsLine_(a) + ')' };
    return { done: true, why: 'Apps Script\'s house-style learning is not running (' + appsLine_(a) + ')' };
  },
  passDone: st => !st || !st.queue || !!st.finished || !!st.stopped,
  rate: styleRate_,
  actions: { '--start': styleStart },
  tickGapMs: () => AI_STYLE_NEXT_MS,                  // --until-done: a step a minute, as the chain
  noAmazon: true,                                     // Claude only: a refused side run does not mention Amazon's limits
  summary: styleSummary,
};
