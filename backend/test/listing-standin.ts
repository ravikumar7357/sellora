/* The stand-in Amazon and the test server shared by the listing tests (batches 7a, 7b). Not a test file itself.
 * The stand-in answers in the shapes the old code reads; it tells the brands apart by their login (tok-SP / tok-CPC) and
 * their seller id in the path. No network: anything it does not know fails the test. */
import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config/env.ts';
import { buildServer } from '../src/server.ts';
import { createServices } from '../src/core/services.ts';
import { MemoryPropertyStore } from '../src/core/gas/properties.ts';
import { MemoryCacheDocStore } from '../src/core/gas/cache-doc.ts';
import { MemoryListingChanges } from '../src/core/db/listing-changes.ts';
import { LWA_URL, SP_HOSTS } from '../src/core/amazon/types.ts';
import type { MailTransport } from '../src/core/gas/mail.ts';
import type { Db } from '../src/core/db/supabase.ts';
import type { Writer } from '../src/core/auth/writer-of.ts';
import type { CatalogStore } from '../src/core/db/catalog.ts';
import type { AiCallStore } from '../src/core/db/ai-calls.ts';
import type { OrdersStore } from '../src/core/db/orders.ts';
import type { Registry } from '../src/core/router/registry.ts';

export const MP = 'ATVPDKIKX0DER';
export const CREDS = {
  SP_CLIENT_ID: 'id-SP', SP_CLIENT_SECRET: 's', SP_REFRESH_TOKEN: 'r',
  CPC_CLIENT_ID: 'id-CPC', CPC_CLIENT_SECRET: 's', CPC_REFRESH_TOKEN: 'r',
};
export const SELLERS = { SP_SELLER_ID: 'SELLERSP', CPC_SELLER_ID: 'SELLERCPC' };

export interface Req { method: string; path: string; brand: string; body: unknown }
export type Answer = { status?: number; json?: unknown; text?: string; bytes?: Buffer };
export type Handler = (r: Req) => Answer | undefined;

/** The stand-in Amazon (+ the plain URLs Amazon hands out: schema files, feed reports). */
export function standIn(handler: Handler, files: Record<string, Answer> = {}) {
  const calls: Req[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    const body = typeof init.body === 'string' ? init.body : '';
    if (url === LWA_URL) {
      const brand = /client_id=id-CPC/.test(body) ? 'CPC' : 'SP';
      return new Response(JSON.stringify({ access_token: 'tok-' + brand }), { status: 200 });
    }
    let a: Answer | undefined;
    if (url.startsWith(SP_HOSTS.na)) {
      const tok = (init.headers as Record<string, string>)['x-amz-access-token'] ?? '';
      const r: Req = { method: String(init.method), path: url.slice(SP_HOSTS.na.length), brand: tok.replace('tok-', ''), body: body ? JSON.parse(body) : undefined };
      calls.push(r);
      a = handler(r);
      if (!a) throw new Error('the stand-in Amazon does not know ' + r.method + ' ' + r.path);
    } else {
      a = files[url];
      if (!a) throw new Error('no network in tests: ' + url);
    }
    const payload = a.bytes ?? (a.text !== undefined ? a.text : JSON.stringify(a.json ?? {}));
    return new Response(payload as BodyInit, { status: a.status ?? 200 });
  };
  return { fetch, calls };
}

const nobody = async (): Promise<Writer> => ({ why: 'no token sent' });

export async function server(handler: Handler, opts: { files?: Record<string, Answer>; env?: Record<string, string>; noDb?: boolean;
  db?: Db; mailTransport?: MailTransport; cacheDocs?: MemoryCacheDocStore; registry?: Registry;
  /** batch 7c: the catalog, the AI log, the orders (null = that store is missing, as with no database) */
  catalog?: CatalogStore | null; aiCalls?: AiCallStore | null; orders?: OrdersStore | null } = {}) {
  const amazon = standIn(handler, opts.files);
  const config = loadConfig({ LOG_LEVEL: 'silent', API_KEY: 'k', ...CREDS, ...SELLERS, ...(opts.env ?? {}) });
  const props = new MemoryPropertyStore(), changes = new MemoryListingChanges(), docs = opts.cacheDocs ?? new MemoryCacheDocStore();
  const logs: { o: object; msg: string }[] = [];
  const logger = { info: (o: object, msg: string) => { logs.push({ o, msg }); }, warn: (o: object, msg: string) => { logs.push({ o, msg }); }, error: () => undefined };
  const services = createServices(config, {
    fetch: amazon.fetch, logger: logger as never, ...(opts.mailTransport ? { mailTransport: opts.mailTransport } : {}),
    overrides: { props, cacheDocs: docs, listingChanges: opts.noDb ? null : changes, sleep: async () => undefined, ...(opts.db ? { db: opts.db } : {}),
      ...(opts.catalog !== undefined ? { catalog: opts.catalog } : {}), ...(opts.aiCalls !== undefined ? { aiCalls: opts.aiCalls } : {}),
      ...(opts.orders !== undefined ? { orders: opts.orders } : {}) },
  });
  const app = await buildServer(config, { writerOf: nobody, services, ...(opts.registry ? { registry: opts.registry } : {}) });
  const get = async (q: string) => {
    const r = await app.inject({ method: 'GET', url: '/exec?key=k&' + q });
    assert.equal(r.statusCode, 200, q + ' → ' + r.payload);
    return r.json();
  };
  return { app, get, calls: amazon.calls, props, changes, logs, docs };
}

/** Same JSON text: names, order, types. */
export const same = (actual: unknown, expected: unknown) => assert.equal(JSON.stringify(actual), JSON.stringify(expected));
export const errorsBody = (code: string, message: string) => ({ errors: [{ code, message }] });
export const ROLE = ' (403 means the SP-API app does not have the Product Listing role for this brand, or the refresh token was issued before the role was added and must be re-authorised.)';
