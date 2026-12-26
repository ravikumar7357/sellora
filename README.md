# Sellora — its own repo, built side by side with today's

**Today's Sellora keeps running exactly as it is**, from the `ridhi-apps` repo: the page in `Pricing-App/`, the backend
in `Pricing-API/` (Apps Script, shared with the ERP). The test site and the live site are not touched by anything here.

**This repo is the new Sellora.** It starts as an exact copy of today's page, and every request still goes to today's
Apps Script backend, so it works the same from day one. Then the backend moves here **one module at a time** (new Node
backend + Sellora's own Supabase database), and it gets deployed on DigitalOcean.

```
frontend/       the page: a one-way copy of ridhi-apps/Pricing-App (src, static pages, tests, docs), its own build,
                a per-route backend switch (every route → Apps Script for now), nginx + Dockerfile
                SYNCED-FROM.txt says which ridhi-apps commit the copy came from
backend/        the new backend: Node 24 + TypeScript + Fastify — the same door as Code.gs, six empty modules
  apps-script/  a COPY of today's Apps Script files that Sellora uses (reference for porting; nothing here is live)
supabase/       database migrations (schema "sellora")
tools/          parity.ts (does the new backend give the same answer as Apps Script?), check-ownership.js
infra/          docker-compose.yml: frontend :8081, backend :3000
docs/           architecture, migration plan, runbook, work split, ownership (who owns every file, route, store, timer)
.env.example    every setting by NAME only. The values live only in the droplet's environment on DigitalOcean: there
                is no .env on our PCs. Never put a key in a file in git.
```

## Set up (once)

This repo needs no other one: the old files that some tests compare with are kept in it (`frontend/README.md`, "The copied
tests").

```
cd Desktop
git clone https://github.com/ravikumar7357/sellora.git
cd sellora
npm ci
npm ci --prefix backend
```

Only `frontend/scripts/sync-from-pricing-app.js --check` ("Keep the copy fresh", below) looks at ridhi-apps: in the folder next to
this one, or in the folder that `RIDHI_APPS` names.

## On your PC: build and test only

There is **no `.env` on our PCs**, and nobody fills one in. Every setting and key lives only in the droplet's
environment on DigitalOcean. On a PC you build and test, with stand-ins (no real Amazon, Supabase, sign-in or mail):

```
npm run check                          # lint + typecheck + every test (stand-ins only)
npm run build --prefix backend         # the backend build (what the Docker image runs)
node frontend/scripts/assemble.js      # builds frontend/public/index.html
npm run dev:frontend                   # the page → http://localhost:8081   (Ctrl+C stops it)
```

`npm run dev:backend` (or Docker Desktop: `docker compose -f infra/docker-compose.yml up --build`) still starts on a
PC, but with no settings: a GET answers "API_KEY is not set on the backend." and `/health` lists the missing names.
**Real runs happen on the droplet**: `npm run mirror`, `tools/parity.ts`, `/health` with real settings
([docs/runbook.md](docs/runbook.md)).

**Careful: it is the same app on the same live data.** Sign-in, the database and the Apps Script backend are today's
ones, so a save here is a real save. Test with screens that only read until a module has moved.

## Keep the copy fresh

**New Sellora owns its page (since 16 Dec 2026).** Edit `frontend/src`, `frontend/public` and `frontend/tests` here,
on a branch, as a PR into `main`. The copy from ridhi-apps (Pricing-App) is switched off; ridhi-apps stays untouched and
keeps serving old Sellora until the switch. A fix made later in ridhi-apps is copied over by hand. To see which files
differ from Pricing-App:

```
node frontend/scripts/sync-from-pricing-app.js --check   # only lists what Pricing-App changed since the last copy; never copies
```

A plain run refuses. Only if Vansh and Vishesh agreed, `--copy` copies what ONLY Pricing-App changed: it never writes
into ridhi-apps, never overwrites or deletes a file changed or made here, and stops on a file changed on both sides
(`frontend/README.md`, "The sync and our page work"). The old `--overwrite-page` full copy, which wiped the page edits,
is gone.

## Check it

```
npm run lint                         # ESLint on everything written here, and the page's Advertising, Inventory and Reimbursement code
                                     # for names that exist nowhere and code that never runs (tools/check-page-code.js)
npm run typecheck                    # TypeScript strict
npm test                             # backend tests, the copied frontend tests, the ownership check
node frontend/scripts/run-tests.js   # only the frontend tests
```

The same checks run on GitHub for every push (`.github/workflows/ci.yml`).

## Roadmap

1. **Now:** this repo = today's Sellora (copy) + the new backend's foundation. Every route still on Apps Script.
2. **Test server:** DigitalOcean + a new, empty Supabase project for Sellora (separate from ERP data).
3. **Move module by module** — Vansh: listing, sales, research; Vishesh: ads, reimbursement, inventory. A route moves
   only when `tools/parity.ts` shows the same answer as Apps Script (`frontend/config/backend.js`, one route at a time).
4. **Switch:** when every route runs here and the team has tested it, the team uses the new Sellora; Pricing-App stops
   getting changes; Sellora's files leave Pricing-API (Ravi).

Read [docs/migration-plan.md](docs/migration-plan.md) before moving a route.
[docs/port-map.md](docs/port-map.md) maps every route, timer, data store and key of today's Apps Script backend to
Node.js + Supabase, with the order to convert them.
[docs/live-updates.md](docs/live-updates.md): how the page stays fresh with no refresh button (/events, /changes, /version).
[docs/providers.md](docs/providers.md): the database and the sign-in are chosen by settings (DATA_PROVIDER, AUTH_PROVIDER).
