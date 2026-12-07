# Module: reimbursement — owner Vishesh

**No code yet (Step 1).** This module will port, one route at a time, what Pricing-API (Apps Script) does today for the
Reimbursement screens: Reimbursement overview, claims, shipments (src/app/reimb). Until a route is ported, this backend answers it with 501 "not ported yet" and the
pages keep calling Apps Script (`frontend/config/backend.js`).

How a route moves: [docs/migration-plan.md](../../../../docs/migration-plan.md). Source of these lists:
[docs/ownership.md](../../../../docs/ownership.md) (built from Pricing-API/Code.gs doGet / doPost on 4 Dec 2026 — re-read
Code.gs before porting; it keeps changing until Step 4).

## Routes to port (0)

None: no Pricing-API route serves these screens today. They read cache tabs (below) through `?cache=`, which the core
router serves.

## Pricing-API .gs files (0)

None of its own.

## Cache tabs it reads or writes (1, via `?cache=`)

| Tab | What it is | Written by | Status |
|---|---|---|---|
| reimbPaid, reimbLedger, reimbInbound | Reimbursement payouts, ledger, inbound | **no writer** | NEW |
