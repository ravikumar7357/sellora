-- 0008 — THE ONE-TIME DATA COPY (Vansh, 10 Dec 2026): what `sellora copy-once` (backend/src/core/jobs/copy-once.ts) needs.
--
-- Run it AFTER 0001–0007, in the Supabase SQL editor. Safe to run twice: every step is "if not exists" / "on conflict";
-- it changes no row that exists.
--
-- 1. copy_key on listing_changes and ai_calls: the one-time copy gives every OLD row it brings over a key, so a second run
--    never adds it twice. Live rows (written by this backend) leave it empty (NULL); a unique index allows any number of
--    NULLs, so they are not affected.
-- 2. reimb_uploads + reimb_cases: the reimbursement screens' own data, until now only in the page's Firestore
--    (reimbData, reimbCases; port-map.md 3a row 13). Written only by the one-time copy until the page connection after
--    the freeze reads them. NOT one of the live MIS names (brands, sales_hourly, sales_daily, shop_breakdown, ads_daily,
--    events, job_state, fetch_runs, page_data).
--
-- RIGHTS, as 0002: row-level security ON, no access for anon / authenticated, only service_role (the backend).

-- 1. ---------------------------------------------------------------------------------------------------------------
alter table sellora.listing_changes add column if not exists copy_key text;
create unique index if not exists listing_changes_copy_key_uq on sellora.listing_changes (copy_key);
comment on column sellora.listing_changes.copy_key is 'Set only by the one-time copy: <log>:<hash of the old row>#<n>. NULL for live rows.';

alter table sellora.ai_calls add column if not exists copy_key text;
create unique index if not exists ai_calls_copy_key_uq on sellora.ai_calls (copy_key);
comment on column sellora.ai_calls.copy_key is 'Set only by the one-time copy: AILOG:<hash>#<n> (an "AI log" row) or AI_USAGE_<yyyyMM>:opening. NULL for live rows.';

-- 2. ---------------------------------------------------------------------------------------------------------------
-- One row per PART of the newest whole upload of one report of one brand, as Firestore kept it: reimbData/{key}_{n},
-- 1,500 rows a part. The page puts an upload back together from part 0 and the parts with the same uploaded_ms.
create table if not exists sellora.reimb_uploads (
  id           text        primary key,               -- the old Firestore document id: '<key>_<part>'
  key          text        not null,                  -- '<brand>_<report>', e.g. 'SP_payouts'
  part         integer     not null,                  -- the old n (0, 1, …)
  brand        text        not null,
  report       text        not null,
  parts        integer     not null,                  -- the old `of`: how many parts this upload has
  uploaded_ms  bigint      not null,                  -- the old `uploadedAt` (milliseconds), exactly as the page compares it
  rows         jsonb       not null,
  trail        jsonb,                                 -- part 0 only (who uploaded, when): the old chunk 0's trail
  meta         jsonb,                                 -- part 0 only
  copied_at    timestamptz not null default now()
);
create unique index if not exists reimb_uploads_key_part_uq on sellora.reimb_uploads (key, part);

-- One row per case record: reimbCases/{brand_type_itemKey}. `data` is the whole record as the page saved it; the other
-- columns are copied out of it to search by.
create table if not exists sellora.reimb_cases (
  id         text        primary key,                 -- the old Firestore document id, e.g. 'SP_inbound_FBA19XXXX'
  brand      text,
  type       text,
  item_key   text,
  status     text,                                    -- draft / in_case / paid / archived
  up_ms      bigint,                                  -- the record's `up` (milliseconds of its last change)
  data       jsonb       not null,
  copied_at  timestamptz not null default now()
);
create index if not exists reimb_cases_brand_idx on sellora.reimb_cases (brand, status);

do $$
declare t text;
begin
  foreach t in array array['reimb_uploads', 'reimb_cases'] loop
    execute format('alter table sellora.%I enable row level security', t);
    execute format('revoke all on sellora.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on sellora.%I to service_role', t);
  end loop;
end $$;
