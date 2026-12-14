/* A STAND-IN REPLENISH SNAPSHOT for the replrows bridge's tests (core/erp/repl.ts): the documents ReplSnap.gs writes and
 * SbMirror.gs copies into core.fs_docs (repl/<B> + replrows/<B>_<i>), as sellora.repl_docs (migration 0020) hands them
 * back. Also a stand-in Supabase answering only that one call, reached through the real Supabase client. Not a test file
 * itself (no .test. in the name). Vishesh's batch file: nobody else's stand-in is changed. */
import type { Brand } from '../src/core/amazon/types.ts';
import { createDb } from '../src/core/db/supabase.ts';
import { MemoryReplDocsStore, type ReplDoc } from '../src/core/db/repl-docs.ts';

export const REPL_AT = '2026-12-12T06:30:00.000Z';
export const REC_COLS = ["Dec '26 Rec.", "Jan '27 Rec."];

/** One row as ReplSnap.gs replSnapRows_ builds it (every field it writes, with its own figures too). */
export function replRow(sku: string, o: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sku, image: 'https://img.example/' + sku + '.jpg', status: '', stopped: false, stopReason: '',
    asin: 'B0' + sku.replace(/[^A-Z0-9]/gi, '').toUpperCase().padEnd(8, 'X').slice(0, 8), parent: 'B0PARENT01',
    color: 'Blue', size: 'Queen', subcat: 'Duvet Cover',
    totalStock: 40, warehouse: 30, fulfillable: 28, unsellable: 2, resOrders: 3, inbReceiving: 5, awdAvail: 10, awdTransit: 4,
    rec: { [REC_COLS[0]!]: 6, [REC_COLS[1]!]: 0 },
    last7: 4, last14: 9, last30: 20, last90: 61, l90amt: 1830.5,
    airDos: 12, airQty: 15, airIndia: 0, seaDos: 0, seaQty: 30, seaIndia: 0,
    category: 'A', monthlyAmt: 610, avgSale: 0.68, lym: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], oosDays: 3,
    decision: 'Air', coverDos: 70,
    ...o,
  };
}

export interface SnapOpts {
  /** rows per chunk (ReplSnap.gs: 700) */
  chunk?: number;
  at?: unknown;
  recCols?: string[];
  /** the header's n / chunks, when they should not match the rows */
  n?: number;
  chunks?: number;
  /** chunk numbers left out (a snapshot half written) */
  drop?: number[];
  /** chunk numbers past the header's count, left over from a bigger snapshot */
  extra?: number[];
  /** no header document */
  noHeader?: boolean;
  updateTime?: string;
}

/** One brand's documents, as sellora.repl_docs gives them back. */
export function snapDocs(b: Brand, rows: Record<string, unknown>[], o: SnapOpts = {}): ReplDoc[] {
  const size = o.chunk ?? 700, t = o.updateTime ?? REPL_AT;
  const n = Math.ceil(rows.length / size) || 1;
  const docs: ReplDoc[] = [];
  for (let i = 0; i < n; i++) {
    if (o.drop?.includes(i)) continue;
    docs.push({ doc_id: b + '_' + i, coll: 'replrows', value: { r: rows.slice(i * size, (i + 1) * size) }, update_time: t });
  }
  for (const i of o.extra ?? []) docs.push({ doc_id: b + '_' + i, coll: 'replrows', value: { r: [replRow('OLD-' + i)] }, update_time: '2026-11-01T00:00:00.000Z' });
  if (!o.noHeader) {
    docs.push({ doc_id: b, coll: 'repl', update_time: t, value: {
      chunks: o.chunks ?? n, n: o.n ?? rows.length, recCols: o.recCols ?? REC_COLS, catalogSkus: rows.map(r => r.sku), rows: null,
      at: o.at === undefined ? REPL_AT : o.at, source: 'fabricrush-inventory', histDiag: {},
    } });
  }
  return docs.reverse();   // the function gives no fixed order
}

/** A memory store holding a snapshot for SP and CPC. */
export function replStandIn(sp: Record<string, unknown>[] = [replRow('SP-DUV-Q-BLU'), replRow('SP-DUV-K-RED', { color: 'Red', size: 'King', fulfillable: 0, last30: 7 })],
  cpc: Record<string, unknown>[] = [replRow('CPC-CUR-84-WHT', { subcat: 'Curtain', color: 'White', size: '84' })]): MemoryReplDocsStore {
  return new MemoryReplDocsStore().set('SP', snapDocs('SP', sp)).set('CPC', snapDocs('CPC', cpc));
}

/** A stand-in Supabase that answers only POST /rest/v1/rpc/repl_docs, through the real client (createDb with a test fetch). */
export function replDbStandIn(byBrand: Partial<Record<string, unknown[]>>, o: { fail?: string; asText?: boolean } = {}) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const u = new URL(req.url);
    const fn = /^\/rest\/v1\/rpc\/(\w+)$/.exec(u.pathname)?.[1] ?? '';
    const args = JSON.parse((await req.text()) || '{}') as Record<string, unknown>;
    calls.push({ fn, args });
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    if (fn !== 'repl_docs') return json(404, { code: 'PGRST202', message: 'stand-in: no function ' + fn });
    if (o.fail) return json(400, { code: 'P0001', message: o.fail });
    const rows = (byBrand[String(args.p_brand)] ?? []).map(d => (o.asText ? { ...(d as object), value: JSON.stringify((d as { value: unknown }).value) } : d));
    return json(200, rows);
  }) as typeof fetch;
  return { db: createDb({ SUPABASE_URL: 'https://standin.supabase.co', SUPABASE_SERVICE_KEY: 'standin-key' }, { fetch: f })!, calls };
}
