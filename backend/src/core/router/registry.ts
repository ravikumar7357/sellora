/* THE PORTED ROUTES. A module adds a route by listing a RouteHandler in its src/modules/<module>/index.ts (the core's own
 * three are in core/routes.ts); anything not listed answers 501 "not ported yet". */
import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config/env.ts';
import type { Writer } from '../auth/writer-of.ts';
import type { Query } from './route-key.ts';
import type { Services } from '../services.ts';

export interface RouteContext {
  route: string;
  query: Query;
  /** POST only: the JSON body, with idToken already removed. */
  body: Record<string, unknown>;
  /** POST only: who is writing (Firebase ID token checked). */
  who: Writer | null;
  config: Config;
  log: FastifyBaseLogger;
  /** The Apps Script services in Node, the Amazon clients, the stores (core/services.ts). */
  services: Services;
}

export interface RouteHandler {
  /** As route-key.ts names it: "lh:poll", "cache=daily", "POST lfix:patch". A cache route may end in "*": "cache=lm*". */
  key: string;
  /** The module that owns it (src/modules/<module>). */
  module: string;
  /** The Apps Script function it replaces, for the docs and the parity tool. */
  replaces: string;
  /** A cache read: its answer carries an ETag, and an unchanged answer is 304 Not Modified (core/http/fast.ts). A handler
   *  may also return a Prepared answer (already JSON, with its ETag) — the cache route does, from its memo. */
  etag?: boolean;
  handle(ctx: RouteContext): Promise<unknown>;
}

export class Registry {
  private exact = new Map<string, RouteHandler>();
  private prefixes: RouteHandler[] = [];

  constructor(handlers: RouteHandler[] = []) {
    for (const h of handlers) this.add(h);
  }

  add(h: RouteHandler): void {
    if (this.exact.has(h.key) || this.prefixes.some(p => p.key === h.key)) throw new Error(`route ${h.key} is registered twice`);
    if (h.key.endsWith('*')) this.prefixes.push(h);
    else this.exact.set(h.key, h);
  }

  find(route: string): RouteHandler | undefined {
    return this.exact.get(route) ?? this.prefixes.find(p => route.startsWith(p.key.slice(0, -1)));
  }

  get size(): number { return this.exact.size + this.prefixes.length; }
  list(): RouteHandler[] { return [...this.exact.values(), ...this.prefixes]; }
}
