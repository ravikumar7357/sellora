# Architecture — the new Sellora

## Today (stays running until Step 4)

```
browser ── Sellora page (Pricing-App/public/index.html, Firebase Hosting)
   │  reads Firestore config/api = { url, key, writeKey }
   ├── GET  <Apps Script url>?key=…&lh=poll …        ┐
   └── POST <Apps Script url>  text/plain JSON body   ┘ Pricing-API (Apps Script): Code.gs doGet / doPost → *.gs
                                                         → SP-API, Ads API, Sheets caches, Drive, Firestore REST
   Firestore / Supabase (ERP data mode), Sellora-Backend (Firebase Functions → Supabase sellora.*) for Live vs Last Year
```

## Side by side (Steps 1–3)

```
browser ── new Sellora page (frontend, nginx :8081 / later the droplet)
   │  same Firestore config/api, same sign-in
   │  runtime/backend-switch.js wraps fetch:
   │     route "apps-script" (default, every route in Step 1) → Apps Script, untouched
   │     route "new"                                          → backend, same query + body
   │
   └── backend (Fastify :3000, Docker)
         core/router   the same door as Code.gs: same keys, same answers, 501 until ported
         core/auth     writerOf (Firebase ID token → perms/<email>)
         core/amazon   SP-API gateway: per brand+operation token buckets, retries (stub transport in Step 1)
         core/ads      Ads login (stub)
         core/jobs     runner → sellora.job_runs; keepOldIfEmpty
         core/db       Supabase (schema sellora)
         modules/      listing · sales · research · ads · reimbursement · inventory
```

## Decisions

| Decision | Why |
|---|---|
| A **copy** of Pricing-App/src, one way, synced by a script | Pricing-App stays live and keeps changing. A copy means nothing here can break it, and `sync --check` shows how far behind the copy is |
| **Same door** as Code.gs, not a new API | The page does not change. A route moves by changing one line in `config/backend.js`, and moves back the same way |
| Routes named the way Code.gs decides them (`lh:poll`, `cache=daily`, `POST lfix:patch`) | Code.gs has no route table: the first `if` that matches answers. `route-key.ts` is that order, and a test re-reads Code.gs |
| **501** for an unported route | A request sent to the new backend too early can never look like a real answer |
| Errors keep Code.gs's shape (HTTP 200 + `ok:false`) | Every screen reads `ok`, not the status |
| One SP-API gateway | Two screens can never together exceed Amazon's limits; retries live in one place |
| Settings only from the environment, checked with zod, logged by name | No key in code, git, logs or `/health` |
| Pacific day + IST helpers | Amazon's day is Pacific (with summer time); the team's day is IST. Never use server time |
| Node 24 runs `.ts` directly in dev and tests; `tsc` builds `dist/` for Docker | Same as `Backend/` (R-one), so there is no extra build tool |
| Supabase schema `sellora`, shared with Sellora-Backend | One database for Sellora. Migration 0001 only adds `job_runs` |

## What is not here yet

Real Amazon / Ads calls, any ported route, any scheduled job, the droplet, HTTPS, alerting. See
[migration-plan.md](migration-plan.md) and [runbook.md](runbook.md).
