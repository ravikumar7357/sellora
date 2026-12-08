/* The stand-in Amazon, the test server and THE PAGE'S OWN CODE for the reimbursement tests (batch 14, Vishesh). Not a test
 * file itself. Its own file (CLAUDE.md rule 16): nobody else's stand-in is changed.
 *
 *   reimbServer(amazon, opts)   a backend on the memory data provider (cache_doc, job_cursor, job_runs, leases in memory),
 *                               the stand-in Amazon below, a fixed clock and no waiting. get(q) = GET /exec?key=k&q, as the
 *                               page calls it. Every Amazon request is kept in `calls`, every log line in `logs`.
 *   StandInAmazon               reports (createReport → getReport → getReportDocument → the file, zipped or not) planned per
 *                               request by `reports(...)`, and FBA inbound v0 shipments + items, two per page (NextToken).
 *                               Brands are told apart by their login (tok-SP / tok-CPC). No network: anything it does not
 *                               know fails the test. Download links carry a fake signature that must never reach a log.
 *   pageCode()                  frontend/src/app/reimb/reimb-core.js and reimb-data.js, READ ONLY, run in a sandbox (node:vm,
 *                               no package): the page's own rbParseReport, rbInboundShipments and rbLoad. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import vm from 'node:vm';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { createServices, type Services } from '../src/core/services.ts';
import { LWA_URL, SP_HOSTS } from '../src/core/amazon/types.ts';
import { MemoryCatalogStore, type CatalogRow } from '../src/core/db/catalog.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';
import { reimbDeps, type ReimbDeps } from '../src/modules/reimbursement/plumbing.ts';

export const MP = 'ATVPDKIKX0DER';
export const NOW = new Date('2026-12-08T01:00:00.000Z');   // 06:30 in India
const CREDS = {
  SP_CLIENT_ID: 'id-SP', SP_CLIENT_SECRET: 's', SP_REFRESH_TOKEN: 'r',
  CPC_CLIENT_ID: 'id-CPC', CPC_CLIENT_SECRET: 's', CPC_REFRESH_TOKEN: 'r',
};
export const SIGNATURE = 'X-Amz-Signature=standin-secret';

export interface Req { method: string; path: string; brand: string; body: Record<string, unknown> | undefined }
/** What one report request gets: its state (DONE unless said), its file, zipped or not, its charset; or createReport's error. */
export interface ReportPlan { status?: 'DONE' | 'CANCELLED' | 'FATAL' | 'IN_PROGRESS'; text?: string; bytes?: Buffer; gzip?: boolean; charset?: string;
  createError?: { status: number; json: unknown } }
export interface ReportAsk { brand: string; type: string; start: string; end: string; n: number }
export interface Shipment { ShipmentId: string; ShipmentName?: string; ShipmentStatus?: string; DestinationFulfillmentCenterId?: string;
  items: Record<string, unknown>[] }

export class StandInAmazon {
  readonly calls: Req[] = [];
  readonly asked: ReportAsk[] = [];
  reports: (a: ReportAsk) => ReportPlan = () => ({ text: '' });
  shipments: Record<string, Shipment[]> = { SP: [], CPC: [] };
  /** Shipment IDs whose items answer 500. */
  failItems = new Set<string>();
  private readonly plans = new Map<string, ReportPlan>();
  private n = 0;

  answer(r: Req): { status?: number; json?: unknown } | undefined {
    if (r.method === 'POST' && r.path === '/reports/2021-06-30/reports') {
      const b = r.body ?? {};
      assert.deepEqual(b.marketplaceIds, [MP]);
      const ask: ReportAsk = { brand: r.brand, type: String(b.reportType), start: String(b.dataStartTime), end: String(b.dataEndTime), n: this.asked.length };
      this.asked.push(ask);
      const plan = this.reports(ask);
      if (plan.createError) return { status: plan.createError.status, json: plan.createError.json };
      const id = 'R' + ++this.n;
      this.plans.set(id, plan);
      return { status: 202, json: { reportId: id } };
    }
    let m = /^\/reports\/2021-06-30\/reports\/(R\d+)$/.exec(r.path);
    if (r.method === 'GET' && m) {
      const p = this.plans.get(m[1]!);
      if (!p) return { status: 404, json: { errors: [{ code: 'NotFound', message: 'no report ' + m[1] }] } };
      const st = p.status ?? 'DONE';
      return { json: { reportId: m[1], processingStatus: st, ...(st === 'DONE' ? { reportDocumentId: 'D' + m[1] } : {}) } };
    }
    m = /^\/reports\/2021-06-30\/documents\/D(R\d+)$/.exec(r.path);
    if (r.method === 'GET' && m) {
      const p = this.plans.get(m[1]!)!;
      return { json: { reportDocumentId: 'D' + m[1], url: `https://files.standin/D${m[1]}?${SIGNATURE}`, ...(p.gzip ? { compressionAlgorithm: 'GZIP' } : {}) } };
    }
    if (r.method === 'GET' && r.path.startsWith('/fba/inbound/v0/')) return this.inbound(r);
    return undefined;
  }

  /** The file behind a download link. */
  file(url: string): { bytes: Buffer; type: string } | undefined {
    const m = /^https:\/\/files\.standin\/D(R\d+)\?/.exec(url);
    const p = m && this.plans.get(m[1]!);
    if (!p) return undefined;
    const raw = p.bytes ?? Buffer.from(p.text ?? '', 'utf8');
    return { bytes: p.gzip ? gzipSync(raw) : raw, type: 'text/plain' + (p.charset ? ';charset=' + p.charset : '') };
  }

  private inbound(r: Req) {
    const u = new URL('https://x' + r.path);
    assert.equal(u.searchParams.get('MarketplaceId'), MP);
    const page = <T>(list: T[], tok: string | null, key: string) => {
      const at = tok ? Number(tok.split(':')[1]) : 0;
      const next = at + 2 < list.length ? key + ':' + (at + 2) : undefined;
      return { slice: list.slice(at, at + 2), next };
    };
    const all = this.shipments[r.brand] ?? [];
    if (u.pathname === '/fba/inbound/v0/shipments') {
      const tok = u.searchParams.get('QueryType') === 'NEXT_TOKEN' ? u.searchParams.get('NextToken') : null;
      if (!tok) {
        assert.equal(u.searchParams.get('QueryType'), 'DATE_RANGE');
        assert.ok(u.searchParams.get('ShipmentStatusList')!.split(',').includes('CLOSED'));
      }
      const p = page(all, tok, 'S');
      return { json: { payload: { ShipmentData: p.slice.map(({ items: _i, ...s }) => s), ...(p.next ? { NextToken: p.next } : {}) } } };
    }
    let id: string | null = null, tok: string | null = null;
    const m = /^\/fba\/inbound\/v0\/shipments\/([^/]+)\/items$/.exec(u.pathname);
    if (m) id = decodeURIComponent(m[1]!);
    else if (u.pathname === '/fba/inbound/v0/shipmentItems') { tok = u.searchParams.get('NextToken'); id = tok!.split(':')[0]!.slice(1); }
    const s = all.find(x => x.ShipmentId === id);
    if (!s) return undefined;
    if (this.failItems.has(s.ShipmentId)) return { status: 500, json: { errors: [{ code: 'InternalFailure', message: 'boom' }] } };
    const p = page(s.items, tok, 'I' + s.ShipmentId);
    return { json: { payload: { ItemData: p.slice, ...(p.next ? { NextToken: p.next } : {}) } } };
  }
}

const nobody = async (): Promise<Writer> => ({ why: 'no token sent' });

export interface Log { level: 'info' | 'warn'; o: Record<string, unknown>; msg: string }

export async function reimbServer(amazon: StandInAmazon, opts: { env?: Record<string, string>; catalog?: CatalogRow[] | null;
  overrides?: Partial<Services>; now?: () => Date } = {}) {
  const fetched: string[] = [];
  const doFetch = async (url: string, init: RequestInit) => {
    const body = typeof init.body === 'string' ? init.body : '';
    if (url === LWA_URL) {
      const brand = /client_id=id-CPC/.test(body) ? 'CPC' : 'SP';
      return new Response(JSON.stringify({ access_token: 'tok-' + brand }), { status: 200 });
    }
    if (url.startsWith(SP_HOSTS.na)) {
      const tok = (init.headers as Record<string, string>)['x-amz-access-token'] ?? '';
      const r: Req = { method: String(init.method), path: url.slice(SP_HOSTS.na.length), brand: tok.replace('tok-', ''), body: body ? JSON.parse(body) : undefined };
      amazon.calls.push(r);
      const a = amazon.answer(r);
      if (!a) throw new Error('the stand-in Amazon does not know ' + r.method + ' ' + r.path);
      return new Response(JSON.stringify(a.json ?? {}), { status: a.status ?? 200 });
    }
    fetched.push(url);
    const f = amazon.file(url);
    if (!f) throw new Error('no network in tests: ' + url.split('?')[0]);
    return new Response(f.bytes as BodyInit, { status: 200, headers: { 'Content-Type': f.type } });
  };
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', DATA_PROVIDER: 'memory', ...CREDS, ...(opts.env ?? {}) });
  const logs: Log[] = [];
  const log = {
    info: (o: object, msg: string) => { logs.push({ level: 'info', o: o as Record<string, unknown>, msg }); },
    warn: (o: object, msg: string) => { logs.push({ level: 'warn', o: o as Record<string, unknown>, msg }); },
  };
  const sleeps: number[] = [];
  const catalog = opts.catalog === null ? { catalog: null } : { catalog: new MemoryCatalogStore((opts.catalog ?? []).map(r => ({ ...r }))) };
  const services = createServices(config, {
    fetch: doFetch,
    overrides: { sleep: async (ms: number) => { sleeps.push(ms); }, ...catalog, ...(opts.overrides ?? {}) },
  });
  const app = await buildServer(config, { writerOf: nobody, services });
  const get = async (q: string) => {
    const r = await app.inject({ method: 'GET', url: '/exec?key=k&' + q });
    assert.equal(r.statusCode, 200, q + ' → ' + r.payload.slice(0, 300));
    return r.json();
  };
  let clock = opts.now ?? (() => NOW);
  const deps = (): ReimbDeps => reimbDeps(services, { log, now: () => clock() });
  return { app, get, services, config, logs, log, sleeps, fetched, deps, setNow: (t: Date) => { clock = () => t; } };
}

/* ---- the page's own code ---- */

const REIMB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend', 'src', 'app', 'reimb');

/** The page's reimb-core.js + reimb-data.js in a sandbox. baCall answers ?cache= (rbLoad's only backend call); the uploads,
 *  the costs and the address are stand-ins (no Firestore, no browser). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function pageCode(baCall: (p: { cache: string }) => Promise<unknown> = async () => ({ ok: false })): any {
  const ctx = vm.createContext({ console, location: { search: '' }, baCall, Date, Math, JSON, Promise });
  for (const f of ['reimb-core.js', 'reimb-data.js']) vm.runInContext(readFileSync(join(REIMB, f), 'utf8'), ctx, { filename: f });
  vm.runInContext('globalThis.rbUploadsLoad = async () => undefined;'
    + 'globalThis.__page = { rbParseReport, rbInboundShipments, rbInboundRecv, rbLoad, rbRowKey, RB, RBX };', ctx);
  return (ctx as { __page: unknown }).__page;
}

/** A JSON copy (the sandbox's objects come from another realm: deepEqual compares their prototypes). */
export const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/* ---- reports as Amazon writes them ---- */

/** A tab-separated file; quoted = every cell in double quotes (the ledger's API file), else bare (the reimbursements file). */
export function tsv(head: string[], rows: (string | number)[][], o: { quoted?: boolean; sep?: string; crlf?: boolean } = {}): string {
  const sep = o.sep ?? '\t', q = (v: string | number) => (o.quoted ? '"' + String(v).replace(/"/g, '""') + '"' : String(v));
  return [head, ...rows].map(r => r.map(q).join(sep)).join(o.crlf ? '\r\n' : '\n') + (o.crlf ? '\r\n' : '\n');
}

/** GET_FBA_REIMBURSEMENTS_DATA's columns, as the SP-API file has them. */
export const PAID_HEAD = ['approval-date', 'reimbursement-id', 'case-id', 'amazon-order-id', 'reason', 'sku', 'fnsku', 'asin', 'product-name',
  'condition', 'currency-unit', 'amount-per-unit', 'amount-total', 'quantity-reimbursed-cash', 'quantity-reimbursed-inventory',
  'quantity-reimbursed-total', 'original-reimbursement-id', 'original-reimbursement-type'];
export function paidRow(date: string, id: string, sku: string, amount: string, o: Partial<Record<string, string | number>> = {}): (string | number)[] {
  const x: Record<string, string | number> = { 'approval-date': date, 'reimbursement-id': id, 'case-id': '', 'amazon-order-id': '', reason: 'Lost_Warehouse',
    sku, fnsku: 'X00' + sku, asin: 'B0' + sku, 'product-name': 'Title ' + sku, condition: 'NewItem', 'currency-unit': 'USD',
    'amount-per-unit': amount, 'amount-total': amount, 'quantity-reimbursed-cash': 1, 'quantity-reimbursed-inventory': 0,
    'quantity-reimbursed-total': 1, 'original-reimbursement-id': '', 'original-reimbursement-type': '', ...o } as Record<string, string | number>;
  return PAID_HEAD.map(h => x[h] ?? '');
}

/** GET_LEDGER_DETAIL_VIEW_DATA's columns, as the SP-API file has them (quoted, "Event Type" …, US dates). */
export const LEDGER_HEAD = ['Date', 'FNSKU', 'ASIN', 'MSKU', 'Title', 'Event Type', 'Reference ID', 'Quantity', 'Fulfillment Center',
  'Disposition', 'Reason', 'Country', 'Reconciled Quantity', 'Unreconciled Quantity', 'Date and Time'];
export function ledgerRow(date: string, sku: string, event: string, ref: string, qty: number, reason: string, unrec: string | number = ''): (string | number)[] {
  const [y, m, d] = date.split('-');
  return [`${m}/${d}/${y}`, 'X00' + sku, 'B0' + sku, sku, 'Title ' + sku, event, ref, qty, 'ABE8', 'SELLABLE', reason, 'US', '', unrec, date + 'T10:00:00-08:00'];
}
