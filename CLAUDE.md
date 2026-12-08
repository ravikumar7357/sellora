# Sellora — rules for every Claude working in this repo

This repo is the NEW Sellora: today's page (a copy of ridhi-apps/Pricing-App) + a NEW backend in Node.js (TypeScript),
data in Sellora's own Supabase, hosted on DigitalOcean. Old Sellora (ridhi-apps + Apps Script) keeps running unchanged
until the team switches. Two people work on it: **Vansh** writes all the backend code, **Vishesh** owns Supabase.
Explain things to them in simple English; they often ask "what does this do?".

Read first: `README.md`, `docs/port-map.md` (every route, timer, data store and the 15 batches), `docs/ownership.md`,
`docs/runbook.md`, `docs/live-updates.md`, and `docs/providers.md` once it exists.

## Who does what (from 7 Dec 2026)
| Vansh: ALL the backend code | Vishesh: Supabase |
|---|---|
| Every batch 0–14: `core/`, every module (`backend/src/modules/*`), the timers, `infra/`, `.github/workflows/` | Reviews each migration, then runs it in the Supabase SQL editor |
| Writes the migrations (`supabase/migrations/`, through his Claude) | Keeps the tables, the project's settings and the backups |
| The server + deploy to DigitalOcean (droplet, Caddy, `infra/server/`, automatic test deploys) | |
| The one-time data copy, the page connection + Supabase sign-in (after the freeze), go-live | |

**Order of the work left:** server + deploy (batch 0, moved up on 8 Dec so real data can be tested early) → 5 → 4 → 6 →
8 → 9 → 10 → 11 → 12 → 13 → 14 → data copy → page connection. Done: the foundation (Step B), 7a, 7b, 7c, 2, 3, live
updates, providers.

Before starting a batch, check `git log` and `docs/ownership.md`: never redo a route already marked SHADOW.

## Rules for every task
1. **Git:** `git pull` before starting. At the end: run every check, then `git pull --rebase`, then `git push origin main`.
   Small batches, pushed often. On a clash in a shared file (`docs/ownership.md`, `docs/port-map.md`, `tools/parity.ts`,
   `backend/src/modules/index.ts`, `backend/src/core/amazon/writes.ts`), keep BOTH people's lines.
2. **Never edit** ridhi-apps, `frontend/src`, `frontend/public` or the copied frontend tests (the page changes only after
   the freeze). Never touch the live Apps Script: no `clasp push`, ever; `backend/apps-script/` is a read-only copy.
3. **No key values anywhere**: not in files in git, not in logs, not in chat. **There is NO `.env` on our PCs**: every
   setting and key lives only in the droplet's environment on DigitalOcean. Never ask anyone to fill a `.env`.
   `.env.example` is the list of NAMES: add NEW names there with no value. A missing key → list its NAME, skip that
   part, go on.
4. **The three switches stay 0** on PCs and the test server: `AMAZON_WRITES`, `MAIL_OUT`, `TIMERS`. Every call that
   changes Amazon must be refused unless `AMAZON_WRITES=1`; a call that only reads is added to the read-only list in
   `core/amazon/writes.ts` with a test.
5. **Translate, don't redesign.** Each route keeps the old request parameters, calculations, JSON answer (field names,
   order, types) and error texts. Odd old behaviour is kept and listed in the module's `README.md`, never "fixed".
6. **Modules never talk to the database directly**: they go through the stores in `core/` (once Providers lands, a lint
   rule checks this).
7. **Tests use stand-ins only** (no real Amazon, Supabase, Claude or mail). For each route: normal, empty, error,
   missing parameter, both brands (Ridhi and CPC); reports also "in progress" and FATAL.
8. **Parity, ready for the end:** add each route to `tools/parity.ts` with 2 example requests (values from `PARITY_*`
   names in the droplet's environment; parity itself runs on the droplet). Mark ported routes **SHADOW** in `docs/ownership.md` and `docs/port-map.md`.
9. **Migrations:** Vansh's Claude writes them; Vishesh reviews and runs them in the Supabase SQL editor. `git pull`
   first and take the next free number. Service_role only, RLS on, safe to run twice. Never run SQL on Supabase
   yourself: name the file in the report for Vishesh to run.
10. **No new npm packages** unless truly needed (the office network may block npm): list them instead.
11. **No hidden background servers.** A server you start for a check runs in the foreground and is stopped after.
12. **Timers move in one go** at switch time (off in Apps Script, on here, the same day), never both at once.
13. **On a PC: build and test only, with stand-ins** (`npm run check`, `npm run build --prefix backend`). **Real runs
    happen on the droplet**: `npm run mirror`, `tools/parity.ts`, `/health` with real settings (`docs/runbook.md`).

## Every report ends with, in simple English
What was built (one line each) · test results (lint, typecheck, tests, build) · odd behaviour kept · Amazon calls added
to the read-only list · new setting names (added to `.env.example`) · migrations to run · packages to install later · the commit id.
