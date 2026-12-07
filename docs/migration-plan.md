# Migration plan

Four steps. Today's Sellora (Pricing-App + Pricing-API) answers every request until a route is switched, and any
switched route can be switched back at once.

## Step 1 — Foundation (done; 7 Dec 2026 it moved into its own repo, ravikumar7357/sellora)

- `frontend`: a one-way copy of Pricing-App, its own build, a per-route switch with every route on Apps Script,
  nginx + Docker. The copied tests pass on the copy.
- `backend`: the same door as Code.gs (every route answers 501), core pieces (auth, SP-API gateway stub, Ads login
  stub, settings, Supabase, jobs, logs, timezones), six empty modules, each with a README listing its routes.
- Migration 0001 (`sellora.job_runs`), `tools/parity.ts`, docker compose, CI, deploy workflows (off until secrets exist),
  CODEOWNERS, [ownership.md](ownership.md).

## Step 2 — Port modules, one route at a time, with parity

For each route, the owner of its module (see [ownership.md](ownership.md), table 3):

1. **Read** the Apps Script function behind it (the module README names it). Write down what it answers, including the
   odd parts: rounding, empty answers, error texts.
2. **Record** a real answer: `node tools/parity.ts <route> <params> --record --only-apps-script`. Check the file holds
   nothing private, then commit it as `backend/test/golden/<route>.json`.
3. **Build** it in `backend/src/modules/<module>/`, add it to that module's `routes`, and write a test that compares with
   the golden file. Amazon calls go through `core/amazon` only. Ads calls go through `core/ads` only. Jobs go through
   `core/jobs` only.
4. **Deploy to test**: push to `dev`. `sellora-deploy-test.yml` deploys once its secrets exist.
5. **Shadow**: run `node tools/parity.ts <route> …` against the test server on real data until it says **"Same answer."**,
   on both brands and on a quiet day and a busy one. Set its row in ownership.md to **SHADOW**.

Order: read-only routes first (cache reads, catalogue, periods), then Amazon "ask, then collect" reports, then writes
(POST `lfix:patch`, `limg:patch`, `lfeed:send` …), which are tested with test data and never with parity.

## Step 3 — Switch each route

1. In `frontend/config/backend.js`, set `newBackendUrl` once. Then set **one** route to `"new"`.
2. Build, test and deploy the page. Watch the route for a week: errors, speed, `sellora.job_runs`.
3. Set its row in ownership.md to **NEW**.
4. **To roll back**, delete the line. The page asks Apps Script again on the next load.

A job (a Nightly.gs part, a timer) moves the same way: run it here in shadow and compare its cache with Apps Script's,
then switch the readers, then turn the Apps Script trigger off.

## Step 4 — Remove the Sellora files from Pricing-API / Pricing-App

Only when every Sellora row in ownership.md is **NEW** or **retire**, and has been for two quiet weeks:

1. The new frontend becomes the live page. The hosting moves, and `sellora-hosting.yml` is retired with Ravi's go-ahead.
2. Delete the Sellora `.gs` files and their routes from Pricing-API. The ERP rows ("ERP (not Sellora)") stay.
3. Delete Pricing-App, the sync script and the test path fixes.
4. Retire the Apps Script triggers and the Sheets caches nothing reads any more.

## Rules all the way

- Never edit ridhi-apps (`Pricing-App/`, `Pricing-API/`) from this repo. Their changes come over with the sync.
- Branches in this repo: agreed with Ravi (main is protected once the test server exists). Nothing here deploys
  without the deploy workflows, which run only by hand.
- One route per change, with its parity result in the commit message.
