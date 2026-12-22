# Module: changelog — owner Vansh

The **Change log** of Sales → Parent Listing Review: the "Change Log" tab of the manager's "Ridhi Dashboard" sheet, kept in
Sellora. **NEW (21 Dec 2026), no Apps Script original:** never in parity.

Each row records a change the team made to a listing: when, which ASIN (parent or size), the type, what changed, why
(the idea behind it), the status, and the result.

| Route | What it does |
|---|---|
| `chlog:list` (`?route=chlog:list[&brand=SP\|CPC\|ALL]`) | every change, newest change date first |
| `POST chlog:add` (`{ change }`) | a new change; `created_by` = the signed-in person |
| `POST chlog:edit` (`{ id, change }`) | changes only the fields given |
| `POST chlog:delete` (`{ id }`) | deletes one change |

A `change` has these fields:

- `brand` (SP / CPC)
- `asin`
- `parent_asin`
- `change_date` (yyyy-MM-dd)
- `change_type` (A+ content · Title · Bullets · Keywords · Images · Price · Coupon-Deal · Other)
- `what`
- `why`
- `status` (Planned · Done · Reverted)
- `notes`

**Where the data lives:** `sellora.change_log` (migration `supabase/migrations/0012_change_log.sql`), always through core's
store `core/db/change-log.ts`. The module never talks to the database directly. Nothing goes to Amazon or Firebase.

**Before 0012 is run** (or with no database settings), every route answers
`{ ok: false, setup: false, error: "Change log not set up yet: …" }`. The page shows "Change log not set up yet", not an
error.

**Not kept here:** the before / after figures (sales, sessions and CVR for the 7 or 14 days before vs after `change_date`).
The page works them out from the sales caches it already reads (`frontend/src/app/sales/plr-chlog.js`).

**Tests:** `backend/test/changelog.test.ts`, with stand-ins only (the memory store and the Supabase stand-in).
