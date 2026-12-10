/* Stand-ins for the one-time data copy (core/jobs/copy-once.ts): a stand-in OLD APPS SCRIPT (the GET routes the copy asks),
 * a stand-in FIRESTORE (list documents, typed values, page tokens, the Bearer token checked) and the hand-export files.
 * No network: anything they do not know fails the test. Not a test file itself. Vansh's (one-time copy) — not shared. */
import { MemoryListingChanges } from '../src/core/db/listing-changes.ts';
import { MemoryAiCallStore } from '../src/core/db/ai-calls.ts';
import { MemoryAiSavedStore } from '../src/core/db/ai-saved.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryReimbCopyStore } from '../src/core/db/reimb-copy.ts';
import type { CopyDeps } from '../src/core/jobs/copy-once.ts';

export const GAS_URL = 'https://script.google.com/macros/s/OLD/exec';
export const KEY = 'old-api-key';
export const TOKEN = 'person-id-token-0123456789';
export const PROJECT = 'price-research-48ff3';
/** 10 Dec 2026, 12:00 in India. */
export const NOW = Date.parse('2026-12-10T06:30:00.000Z');

type J = Record<string, unknown>;

/** Plain JSON → Firestore's typed value. */
export function toFirestore(v: unknown): J {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: v.length ? { values: v.map(toFirestore) } : {} };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v as J).map(([k, x]) => [k, toFirestore(x)])) } };
}

export interface OldSide {
  /** route answers by query ("limg=history") → JSON, or a function, or an Error to throw */
  routes: Record<string, unknown>;
  /** collection → [id, plain data][]; or a status number to refuse with */
  firestore: Record<string, [string, J][] | number>;
  files: Record<string, string>;
}

export function oldSellora(old: OldSide) {
  const asked: string[] = [];
  const fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    if ((init.method ?? 'GET') !== 'GET') throw new Error('the copy may only READ: ' + init.method + ' ' + url);
    const u = new URL(url);
    if (url.startsWith(GAS_URL)) {
      if (u.searchParams.get('key') !== KEY) return new Response(JSON.stringify({ ok: false, error: 'bad key' }));
      const q = [...u.searchParams].filter(([k]) => k !== 'key').map(([k, v]) => k + '=' + v).join('&');
      asked.push(q);
      if (!(q in old.routes)) throw new Error('the stand-in Apps Script does not know ?' + q);
      const a = old.routes[q];
      if (a instanceof Error) throw a;
      return new Response(typeof a === 'string' ? a : JSON.stringify(a));
    }
    const fs = /^\/v1\/projects\/([^/]+)\/databases\/\(default\)\/documents\/(\w+)$/.exec(decodeURIComponent(u.pathname));
    if (u.host === 'firestore.googleapis.com' && fs) {
      asked.push('firestore ' + fs[2] + (u.searchParams.get('pageToken') ? ' page ' + u.searchParams.get('pageToken') : ''));
      if ((init.headers as Record<string, string>)?.Authorization !== 'Bearer ' + TOKEN) return new Response(JSON.stringify({ error: { status: 'UNAUTHENTICATED' } }), { status: 401 });
      if (fs[1] !== PROJECT) return new Response('{}', { status: 404 });
      const c = old.firestore[fs[2]!] ?? [];
      if (typeof c === 'number') return new Response(JSON.stringify({ error: { code: c, status: 'PERMISSION_DENIED', message: 'Missing or insufficient permissions.' } }), { status: c });
      const size = Number(u.searchParams.get('pageSize')), from = Number(u.searchParams.get('pageToken') || 0);
      const page = c.slice(from, from + size);
      return new Response(JSON.stringify({
        documents: page.map(([id, data]) => ({ name: `projects/${PROJECT}/databases/(default)/documents/${fs[2]}/${id}`, fields: (toFirestore(data).mapValue as J).fields })),
        ...(from + size < c.length ? { nextPageToken: String(from + size) } : {}),
      }));
    }
    throw new Error('no network in tests: ' + url);
  };
  return { fetch, asked };
}

export function stores() {
  return { changes: new MemoryListingChanges(), aiCalls: new MemoryAiCallStore(), aiSaved: new MemoryAiSavedStore(), docs: new MemoryCacheDocStore(), reimb: new MemoryReimbCopyStore() };
}

/** The deps for one run against `old`, with these stores (pass the same stores again for a second run). */
export function deps(old: OldSide, st = stores(), more: Partial<CopyDeps> = {}) {
  const o = oldSellora(old);
  const d: CopyDeps = {
    dryRun: false, ask: { url: GAS_URL, apiKey: KEY, fetch: o.fetch }, ...st,
    firestore: { projectId: PROJECT, idToken: TOKEN, fetch: o.fetch, pageSize: 2 },
    readFile: async name => (name in old.files ? old.files[name]! : null), fromDir: '/copy-in', tz: 'Asia/Kolkata', now: () => NOW, ...more,
  };
  return { d, st, asked: o.asked };
}

/* ---------------------------------------------------------------- what old Sellora holds, both brands */

export const LIMG = [   // newest first, as the Property
  { at: '2026-12-08T09:00:00.000Z', by: 'a@ridhi.test', brand: 'CPC', sku: 'C-1', set: { MAIN: 'https://m/1.jpg' }, status: 'ACCEPTED', submissionId: 's2' },
  { at: '2026-12-01T09:00:00.000Z', by: 'b@ridhi.test', brand: 'SP', sku: 'S-1', set: { PT01: 'https://m/2.jpg' }, status: 'ACCEPTED', submissionId: 's1' },
];
export const LFIX = [
  { at: '2026-12-09T09:00:00.000Z', by: '', brand: 'SP', sku: 'S-9', paths: ['JSON_LISTINGS_FEED 777 (30 rows: S-9)'], status: 'SUBMITTED', submissionId: '777' },
  { at: '2026-12-08T09:00:00.000Z', by: '', brand: 'CPC', sku: 'C-5', paths: ['flat file patch 3 attributes'], status: 'ACCEPTED', submissionId: '' },
  { at: '2026-12-07T09:00:00.000Z', by: '', brand: 'SP', sku: 'S-8', paths: ['create PILLOW (12 attributes)'], status: 'ACCEPTED', submissionId: 'c1' },
  { at: '2026-12-06T09:00:00.000Z', by: '', brand: 'CPC', sku: 'C-4', paths: ['replace /attributes/item_name'], status: 'INVALID', submissionId: '' },
];
/** lfeed:log's answer (newest first), as Apps Script gives it — `at` once as text, once as a Date cell turned into text. */
export const FEED = [
  { at: '2026-12-09T10:00:00.000Z', by: 'a@ridhi.test', brand: 'SP', pt: 'PILLOW', way: 'feed', n: 30, partial: 30, full: 0, result: 'FEED SUBMITTED — Amazon is processing it', feedId: '777', skus: 'S-9, S-10', each: [{ sku: 'S-9', op: 'patch', ok: null, status: '', id: '', msg: '' }] },
  { at: 'Mon Dec 07 2026 15:30:00 GMT+0530 (India Standard Time)', by: '', brand: 'CPC', pt: '', way: 'feed report', n: 0, partial: 0, full: 0, result: 'DONE — {}', feedId: '555', skus: '', each: [] },
];
export const SAI = { 'SP|2026-11-29': { h: 'h1', text: 'Revenue rose $1,200.', model: 'claude-haiku-5-5', at: 1765000000000 }, 'CPC|2026-11-29': { h: 'h2', text: 'Flat.', model: 'claude-haiku-5-5', at: 1765000000001 } };
export const STYLE = { v: 1, run: 1764000000000, status: 'draft', guides: { PILLOW: { at: 1764000000000, text: 'House style for PILLOW' } }, costUsd: 0.4 };
export const STYLE_WORK = { run: 1764000000000, notes: { PILLOW: ['note "a", with a comma'] } };
/** lmPut_: the JSON in cells of CACHE_CELL; a downloaded CSV has one cell a line (quoted where it holds commas / quotes). */
export function lmCsv(v: unknown, cell = 20): string {
  const s = JSON.stringify(v), out: string[] = [];
  for (let i = 0; i < s.length; i += cell) { const c = s.slice(i, i + cell); out.push(/[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c); }
  return out.join('\r\n') + '\r\n';
}
export const AI_HEAD = 'time,route,model,input tokens,output tokens,cache read,cache write,US$,who,result';
export const AI_LOG = [AI_HEAD,
  '2026-11-30 23:59:00,ask title,claude-sonnet-5-5,1000,200,0,0,0.5,page (SP R-1),ok',             // November in India
  '2026-12-01 00:00:00,plan CPC,claude-haiku-5-5,500,100,50,10,0.25,b@ridhi.test,ok',
  '2026-12-09 18:00:00,sales_insight SP,claude-haiku-5-5,800,100,0,0,0.75,a@ridhi.test,"refused: a number, not in the facts"',
  '2026-12-09 18:00:00,learn style,claude-sonnet-5-5,0,0,0,0,0,editor,ok',
].join('\r\n') + '\r\n';
export const DOC = (brand: string, report: string, n: number, of: number, at: number, rows: unknown[], head: J = {}) =>
  [`${brand}_${report}_${n}`, { brand, report, n, of, uploadedAt: at, rows, ...head }] as [string, J];
export const REIMB_DATA: [string, J][] = [
  DOC('SP', 'payouts', 0, 2, 1765100000000, [{ id: 1 }, { id: 2 }], { trail: [{ act: 'uploaded', email: 'a@ridhi.test' }], meta: { file: 'p.csv' } }),
  DOC('SP', 'payouts', 1, 2, 1765100000000, [{ id: 3 }]),
  DOC('SP', 'payouts', 2, 3, 1765000000000, [{ id: 'old leftover' }]),                         // a leftover of an older, longer upload
  DOC('CPC', 'ledger', 0, 1, 1765200000000, [{ fnsku: 'X1' }], { trail: [], meta: {} }),
  DOC('CPC', 'inbound', 0, 2, 1765300000000, [{ s: 1 }], { trail: [], meta: {} }),             // broken off: part 1 never written
];
export const REIMB_CASES: [string, J][] = [
  ['SP_inbound_FBA19AAA', { brand: 'SP', type: 'inbound', itemKey: 'FBA19AAA', status: 'in_case', caseId: '123', estimate: 40, checks: { pod: true }, trail: [{ act: 'case' }], up: 1765100000000 }],
  ['CPC_lost_X00B', { brand: 'CPC', type: 'lost', itemKey: 'X00B', status: 'draft', caseId: '', estimate: 12.5, checks: {}, trail: [], up: 1765000000000 }],
];

export function fullOld(): OldSide {
  return {
    routes: {
      'limg=history': { ok: true, rows: LIMG },
      'lfix=history': { ok: true, rows: LFIX },
      'lfeed=log': { ok: true, rows: FEED },
      'ai=ask&task=style_get': { ok: true, style: STYLE, learning: { run: 1764000000000, at: 1764000000000, done: 4, of: 4, finished: true, stopped: '', costUsd: 0.4 } },
      'ai=ask&task=status': { ok: true, ready: true, monthUsd: 3.5, limitUsd: 50, tasks: [], price: {} },
    },
    firestore: { reimbData: REIMB_DATA, reimbCases: REIMB_CASES },
    files: { 'SAI_KEEP.json': JSON.stringify(SAI), 'lmAiStyleWork.csv': lmCsv(STYLE_WORK), 'ai-log.csv': AI_LOG },
  };
}
