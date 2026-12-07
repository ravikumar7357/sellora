# backend — the new Sellora backend

Node 24 · TypeScript strict · Fastify 5 · zod · Supabase · pino. Docker, as a non-root user.

```
src/
  index.ts            start: read settings, listen on PORT (3000), stop cleanly
  server.ts           GET /health, CORS, the door
  core/
    router/           THE SAME DOOR AS Code.gs: route-key.ts (Code.gs's order), door.ts (keys, writerOf, 501), registry.ts
    auth/             writer-of.ts — Firebase ID-token check, the same steps and answers as Code.gs writerOf_
    amazon/           SP-API types, rate-limit table, token bucket, gateway (limits + retries); client.ts = STUB, no real call
    ads/              Amazon Ads login — STUB
    config/           env.ts — every setting, checked with zod; names only in logs
    db/               Supabase client (schema sellora); null when not configured
    jobs/             runner (one copy at a time, one job_runs row per run), keepOldIfEmpty
    lib/              logger (never a secret), errors, time (US Pacific day + IST), diff (parity)
  modules/            listing · sales · research (Vansh) · ads · reimbursement · inventory (Vishesh)
                      each: README.md (the routes, .gs files, cache tabs and timers it will port) + index.ts (routes: [])
test/                 node:test — npm test
```

## Run

```
npm ci
npm run dev        # http://localhost:3000/health: on a PC there are no settings (no .env), so it lists what is missing
npm test
npm run typecheck
npm run build      # → dist/ (what the Docker image runs)
```

## The door

`GET` and `POST` on `/` and `/exec` take what Apps Script takes: `?key=`, the route parameters (`?lh=poll`,
`?cache=daily`, `?children=…`), and POST bodies as `text/plain` JSON with `key` and `idToken`. There is also an explicit
`?route=lh:poll`. Every check gives the same answer as Code.gs: "Unauthorized.", "Body was not JSON.", "Unknown POST
action." and so on. A route that is not ported answers HTTP **501** `{"ok":false,"error":"not ported yet"}`, with its
name in the `x-sellora-route` header.

`test/route-key.test.ts` reads `Pricing-API/Code.gs` and fails when its route order no longer matches `route-key.ts`. It
also checks that the page's switch names every route the same way.

## Porting a route (Step 2)

Add a `RouteHandler` to the module's `index.ts`. The whole process is in [../docs/migration-plan.md](../docs/migration-plan.md).
