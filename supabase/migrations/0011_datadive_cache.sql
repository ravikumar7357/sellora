-- 0011 — DATADIVE, KEPT (Vansh, 17 Dec 2026): what Sellora keeps of its DataDive READS, so asking again is free
-- (backend/src/core/db/dd-cache.ts; used by the search terms from DataDive, backend/src/modules/listing/st-dd.ts, and by
-- Create Listing · DataDive, create-dd.ts). Nothing here is DataDive's own data store: every row can be read again from
-- DataDive (GET only — Sellora never starts or repeats a dive) or typed again (a hand pick).
--
-- Run it AFTER 0001–0010, in the Supabase SQL editor. Safe to run twice: every step is "if not exists" or repeats
-- safely; it changes no row that exists.
--
-- sellora.dd_cache — ONE ROW PER KEPT THING, key = '<kind>:<name>':
--   niche:<nicheId>    one niche's Master Keyword List, roots, competitors and Ranking Juice   (read again after 7 days,
--                      or on Refresh)
--   index:all          every niche of our DataDive account and the ASINs in each one (ASIN → niche, product type →
--                      niche); index:build is the one being built, 25 niches a step              (7 days, or Refresh)
--   find:<ASIN>        DataDive's own "niches whose competitors hold this ASIN" answer            (7 days; 1 day when none)
--   pick:<B>|<ASIN>    the niche a person chose for a product (the parent ASIN, else the ASIN)    (kept until changed)
-- data is json, not jsonb: kept as written. read_at = when DataDive was read (or the pick was made); by = who picked.
--
-- RIGHTS, as 0002: row-level security ON, no access for anon / authenticated, only service_role (the backend).

create table if not exists sellora.dd_cache (
  key        text        primary key,
  kind       text        not null check (kind in ('niche', 'index', 'find', 'pick')),
  data       json        not null,
  read_at    timestamptz not null default now(),
  by         text,
  size_bytes integer
);
comment on table sellora.dd_cache is 'What Sellora keeps of its DataDive reads (niches, the ASIN index, ASIN lookups) and the niches people picked. key = <kind>:<name>. Read again after 7 days or on Refresh; a pick stays until changed.';
create index if not exists dd_cache_kind_idx on sellora.dd_cache (kind);

alter table sellora.dd_cache enable row level security;
revoke all on sellora.dd_cache from anon, authenticated;
grant select, insert, update, delete on sellora.dd_cache to service_role;
