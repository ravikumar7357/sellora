/* BATCH 12a (Vishesh): the stand-ins for lmTick (ListingMatch.gs). Stand-ins only — no network, no real Amazon:
 *   timers12      the services (the clock, stores, runner and Amazon stand-in of my batch-13 file ads-13-standin.ts)
 *   gsLm          the old ListingMatch.gs itself (read-only copy) in a sandbox, with its own clock, Script Properties, time
 *                 zone and account: a port is checked against what the .gs gives on the same input
 *   lmStubs       the same stand-in steps for the .gs and for Sellora's parts (they record what ran, and do the same thing)
 *   withLmParts   lmTick's parts switched for a test (a part not built yet is null in LM_PARTS) */
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDate } from '../src/core/gas/utilities.ts';
import { LM_PARTS, type LmParts } from '../src/modules/listing/timers/lm.ts';
import { Amazon13, Clock, timers13, type J } from './ads-13-standin.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const LM_GS = readFileSync(join(HERE, '..', 'apps-script', 'ListingMatch.gs'), 'utf8');

/** A time in India (the script's time zone): IST('12:30') = 8 Dec 2026 12:30 IST. */
export const IST = (hhmm: string, day = '2026-12-08'): number => Date.parse(day + 'T' + hhmm + ':00+05:30');

/** The services for lmTick: both brands' SP-API logins, the memory stores, a clock (default 8 Dec 2026 12:00 IST). */
export function timers12(o: { env?: Record<string, string>; clock?: Clock; amazon?: Amazon13 } = {}) {
  const amazon = o.amazon ?? new Amazon13();
  const t = timers13(amazon, { clock: o.clock ?? new Clock(IST('12:00')), ...(o.env ? { env: o.env } : {}) });
  return { ...t, amazon };
}

/** ListingMatch.gs in a sandbox. Its clock is `now` (new Date(), Date.now()), its Script Properties `props`. */
export function gsLm(o: { now: () => number; props?: Map<string, string>; tz?: string; mail?: string; logs?: string[] }): J {
  const props = o.props ?? new Map<string, string>(), now = o.now, RealDate = Date;
  class GsDate extends RealDate {
    constructor(...a: J[]) { super(...((a.length ? a : [now()]) as [])); }
    static override now(): number { return now(); }
  }
  const ctx: J = {
    Date: GsDate, Math, JSON, String, Number, Object, Array, console,
    Logger: { log: (s: unknown) => { o.logs?.push(String(s)); } },
    Utilities: { formatDate: (d: Date, z: string, f: string) => formatDate(new RealDate(d.getTime()), z, f), sleep: () => undefined },
    Session: { getScriptTimeZone: () => o.tz ?? 'Asia/Kolkata', getEffectiveUser: () => ({ getEmail: () => o.mail ?? '' }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props.get(k) ?? null,
        setProperty: (k: string, v: unknown) => { props.set(k, String(v)); },
        deleteProperty: (k: string) => { props.delete(k); },
      }),
    },
    setBrand_: () => undefined,
  };
  vm.createContext(ctx);
  vm.runInContext(LM_GS, ctx);
  ctx.props = props;
  return ctx;
}

/** What a stand-in step does to LM_STATE (the same on both sides). */
export type LmEffect = (st: J, b: string, xb: J) => void;
export type LmEffects = Partial<Record<keyof LmParts, LmEffect>> & {
  /** lmAplusDue_'s answer (default false), lmReportsIn_'s (default: the .gs's own). */
  apDue?: (st: J, today: string, mins: number) => boolean;
  reportsIn?: (xb: J) => boolean;
};

/** The same stand-in steps twice: `gs` for the sandbox (sync, the .gs's argument order), `ours` for LM_PARTS. Each records
 *  '<part> <brand>' in `log` and then does its effect. lmReportsIn_: `fx.reportsIn` if given (both sides); else the .gs
 *  keeps its own and ours is `gsIn` (the .gs's own, taken from a sandbox), or false. */
export function lmStubs(log: string[], fx: LmEffects = {}, gsIn?: (xb: J) => boolean): { gs: J; ours: Partial<LmParts> } {
  const rec = (k: keyof LmParts, st: J, b: string, xb: J) => { log.push(k + (b ? ' ' + b : '')); fx[k]?.(st, b, xb); };
  const reportsIn = fx.reportsIn ?? gsIn ?? (() => false);
  return {
    gs: {
      lmReports_: (st: J, b: string, xb: J) => rec('lmReports_', st, b, xb),
      lmSkuList_: (st: J, b: string, xb: J) => rec('lmSkuList_', st, b, xb),
      lmItems_: (st: J, b: string, xb: J) => rec('lmItems_', st, b, xb),
      lmCatalogStep_: (st: J, b: string, xb: J) => rec('lmCatalogStep_', st, b, xb),
      lmWrite_: (st: J, b: string, xb: J) => rec('lmWrite_', st, b, xb),
      lmFinishFull_: (st: J) => rec('lmFinishFull_', st, '', null),
      lmLight_: (st: J) => rec('lmLight_', st, '', null),
      lmAplusDue_: (st: J, today: string, mins: number) => { log.push('lmAplusDue_'); return fx.apDue ? fx.apDue(st, today, mins) : false; },
      lmAplusPlan_: (today: string) => { log.push('lmAplusPlan_'); return { day: today, B: {} }; },
      lmAplusStep_: (st: J) => rec('lmAplusStep_', st, '', null),
      ...(fx.reportsIn ? { lmReportsIn_: fx.reportsIn } : {}),
      lmDropScratch_: () => undefined, lmDropTab_: () => undefined,
    },
    ours: {
      lmReports_: async (_x, st, b, xb) => rec('lmReports_', st, b, xb),
      lmSkuList_: async (_x, st, b, xb) => rec('lmSkuList_', st, b, xb),
      lmItems_: async (_x, st, b, xb) => rec('lmItems_', st, b, xb),
      lmCatalogStep_: async (_x, st, b, xb) => rec('lmCatalogStep_', st, b, xb),
      lmWrite_: async (_x, st, b, xb) => rec('lmWrite_', st, b, xb),
      lmFinishFull_: async (_x, st) => rec('lmFinishFull_', st, '', null),
      lmLight_: async (_x, st) => rec('lmLight_', st, '', null),
      lmAplusDue_: async (_x, st, today, mins) => { log.push('lmAplusDue_'); return fx.apDue ? fx.apDue(st, today, mins) : false; },
      lmAplusPlan_: (_x, today) => { log.push('lmAplusPlan_'); return { day: today, B: {} }; },
      lmAplusStep_: async (_x, st) => rec('lmAplusStep_', st, '', null),
      lmReportsIn_: reportsIn,
    },
  };
}

/** Run `fn` with lmTick's parts switched (the rest as they are); put back after. */
export async function withLmParts<T>(parts: Partial<LmParts>, fn: () => Promise<T>): Promise<T> {
  const was = { ...LM_PARTS };
  Object.assign(LM_PARTS, parts);
  try { return await fn(); } finally { Object.assign(LM_PARTS, was); }
}
