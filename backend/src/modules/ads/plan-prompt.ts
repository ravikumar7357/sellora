/* PLAN MY MOVES — the prompt and the task, copied CHARACTER FOR CHARACTER from ListingAI.gs (lines 1058–1073; batch 8,
 * 8 Dec 2026). test/ads-8-plan.test.ts runs the read-only ListingAI.gs and checks every one of them against it.
 * Change nothing here: a change would make the new backend's plans differ from Apps Script's. */
import { aiObj_, type AiTask } from '../listing/ai.ts';

const AI_STR = { type: 'string' };

/** ListingAI.gs AI_PLAN_MAX_DAY: Plan my moves' Claude calls per brand per day (one is expected; a kept answer is free). */
export const AI_PLAN_MAX_DAY = 6;
/** The Script Property that holds today's count, { day, n: { SP, CPC, ALL } } — a stored value in sellora.job_cursor now. */
export const AI_PLAN_DAY = 'AI_PLAN_DAY';

/** ListingAI.gs AI_PLAN: the task's settings (fast, low effort) and the JSON the answer must have. */
export const AI_PLAN: AiTask = { fast: true, effort: 'low', schema: aiObj_({ moves: { type: 'array', items: aiObj_({ title: AI_STR, why: AI_STR, keys: { type: 'array', items: AI_STR } }) } }) };

/** ListingAI.gs AI_PLAN_SYSTEM: Plan my moves' own short system prompt (not the listing-writing one). */
export const AI_PLAN_SYSTEM = [
  'You order an Amazon Sponsored Products to-do list for a seller of hand block print home textiles and clothing (brands Ridhi and CPC).',
  'FACTS.rows are the changes the seller\'s own rules already suggest (k = the row\'s key; what/type/next/kind = the change; c clicks,',
  'sp spend $, o orders, s sales $, acos % (null = no sales yet), tgt the target ACoS %, be the break-even ACoS %, brandLimit the ACoS %',
  'limit for our own brand terms, cp the campaign, season, brandTerm = a search for our own brand).',
  'TARGETS: tgt and be are the ONLY target and break-even there are, and only for the row that carries them. A row with tgt null has no',
  'target and a row with be null has no break-even: for such a row never mention a target ACoS, a break-even, or "under / over target",',
  'and never assume or work one out (there is no default target). The same holds for every row of a brand listed in FACTS.noTarget.',
  'When no row carries tgt or be, do not mention target ACoS or break-even anywhere in the answer.',
  'FACTS.rules is the seller\'s own plan, a hint. FACTS.want is what the person asked for, if anything.',
  'Answer with at most 7 moves, the most money first. Group rows by pattern (the same word, the same campaign, the season). Each move:',
  'title = a short plain name for it; why = ONE sentence in plain words with the numbers that matter; keys = the k of every row it covers.',
  'Use ONLY keys from FACTS.rows, never invent one, never a number that is not in FACTS. Never suggest pausing or negating our own brand',
  'terms (brandTerm). Answer ONLY with the JSON object.',
].join('\n');
