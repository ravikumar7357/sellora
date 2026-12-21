-- 0012 — THE CHANGE LOG (Vansh, 21 Dec 2026): what the team changed on a listing, when, why, and what came of it — the
-- "Change Log" tab of the manager's "Ridhi Dashboard" sheet, now in Sellora (Sales → Parent Listing Review → Change log).
-- (backend/src/core/db/change-log.ts; the routes chlog:list, POST chlog:add / chlog:edit / chlog:delete in
-- backend/src/modules/changelog/.) Only people write these rows, through the page; nothing is read from Amazon. The
-- before / after figures (7 or 14 days around change_date) are worked out on the page from the sales caches: not kept here.
--
-- Asked as 0011_change_log.sql; 0011 was already taken (0011_datadive_cache.sql), so it is the next free number in
-- Vansh's range (CLAUDE.md rule 9).
--
-- Run it AFTER 0001–0011, in the Supabase SQL editor. Safe to run twice: every step is "if not exists" or repeats
-- safely; it changes no row that exists. Until it is run the page says "Change log not set up yet".
--
-- RIGHTS, as 0002: row-level security ON, no access for anon / authenticated, only service_role (the backend).

create table if not exists sellora.change_log (
  id          uuid        primary key default gen_random_uuid(),
  brand       text        not null check (brand in ('SP', 'CPC')),
  asin        text        not null,
  parent_asin text,
  change_date date        not null,
  change_type text        not null check (change_type in ('A+ content', 'Title', 'Bullets', 'Keywords', 'Images', 'Price', 'Coupon-Deal', 'Other')),
  what        text        not null,
  why         text,
  status      text        not null default 'Planned' check (status in ('Planned', 'Done', 'Reverted')),
  notes       text,
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table sellora.change_log is 'Listing changes the team made (Change Log): brand, ASIN (parent or child), date, type, what, why, status, notes. Written only through the backend (chlog:* routes).';
create index if not exists change_log_brand_date_idx on sellora.change_log (brand, change_date desc);
create index if not exists change_log_parent_idx on sellora.change_log (parent_asin);

alter table sellora.change_log enable row level security;
revoke all on sellora.change_log from anon, authenticated;
grant select, insert, update, delete on sellora.change_log to service_role;
