# Sellora — rules for every Claude working in this repo

This repo is the NEW Sellora: today's page (a copy of ridhi-apps/Pricing-App) + a NEW backend in Node.js (TypeScript),
data in Sellora's own Supabase, hosted on DigitalOcean. Old Sellora (ridhi-apps + Apps Script) keeps running unchanged
until the team switches. Two people convert the old Apps Script backend in parallel, on two PCs:
**Vansh** and **Vishesh**. Explain things to them in simple English; they often ask "what does this do?".

Read first: `README.md`, `docs/port-map.md` (every route, timer, data store and the 15 batches), `docs/ownership.md`,
`docs/runbook.md`, `docs/live-updates.md`, and `docs/providers.md` once it exists.

## Who does what (the 50/50 split of the work left on 7 Dec 2026)
| Vansh | Vishesh |
|---|---|
| `core/` (the shared foundation; Vishesh asks Vansh before changing it) | **Batch 0** server: droplet, Caddy, `infra/server/` (setup script, `deploy.sh`), turning on automatic test deploys |
| Providers (database + sign-in chosen by settings, `docs/providers.md`) | **Batch 2** orders + catalog data (`orders`, `catalog` tables + a `bookOpen_`-shaped reader) |
| Batch 7c listing reads (the rest) | **Batch 4** inventory reads (`age:create`, `age:poll`) |
| Batch 3 research reads | **Batch 6** ads reads (16 routes) |
| Batch 5 sales reads | **Batch 8** ads writes (`POST ai:plan`) |
| Batch 9 sales writes, Batch 10 listing writes | **Batch 13** ads timers (`nightlyTick`, `v2Tick`, `matchTick`, `entTick`, `decStart`/`decTick`) |
| Batch 11 sales timers, Batch 12 listing timers | **Batch 14** reimbursement |
| After the freeze: the page connection + Supabase sign-in | The one-time data copy at the end, the live server, go-live |

Folders: Vansh works in `backend/src/modules/listing|sales|research` and `core/`; Vishesh in
`backend/src/modules/ads|inventory|reimbursement`, `infra/`, `supabase/` (data), `.github/workflows/deploy-*`.
Before starting a batch, check `git log` and `docs/ownership.md`: never redo a route someone else marked SHADOW.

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
9. **Migrations:** `git pull` first and take the next free number. Service_role only, RLS on, safe to run twice.
   Never run SQL on Supabase yourself: tell the person to run it in the SQL editor.
10. **No new npm packages** unless truly needed (the office network may block npm): list them instead.
11. **No hidden background servers.** A server you start for a check runs in the foreground and is stopped after.
12. **Timers move in one go** at switch time (off in Apps Script, on here, the same day), never both at once.
13. **On a PC: build and test only, with stand-ins** (`npm run check`, `npm run build --prefix backend`). **Real runs
    happen on the droplet**: `npm run mirror`, `tools/parity.ts`, `/health` with real settings (`docs/runbook.md`).

## Every report ends with, in simple English
What was built (one line each) · test results (lint, typecheck, tests, build) · odd behaviour kept · Amazon calls added
to the read-only list · new setting names (added to `.env.example`) · migrations to run · packages to install later · the commit id.
