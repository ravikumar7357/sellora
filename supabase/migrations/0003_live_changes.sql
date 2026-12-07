-- 0003 — LIVE UPDATES: the change signals (backend/src/core/live, docs/live-updates.md).
--
-- Run it AFTER 0001 and 0002, in the Supabase SQL editor (or `psql -f`). Safe to run twice: "if not exists", "or
-- replace", and the publication is only added to when the table is not in it yet. It changes nothing that exists.
--
-- One row per "this changed" signal: topic (cache:<name>, table:<name>, job:<name>), brand (SP / CPC, or null when it is
-- not one brand's), at. No data is kept here — only that something changed. Kept 7 days: the backend deletes older rows
-- (at most once an hour) and never answers from further back.
--
-- Only the backend reads and writes it (service_role, which bypasses row-level security). The pages never see it: RLS is
-- on, anon and authenticated have no rights. The pages hear about changes through the backend's /events and /changes.

create schema if not exists sellora;

create table if not exists sellora.live_changes (
  id     bigint      generated always as identity primary key,
  topic  text        not null,
  brand  text        check (brand in ('SP', 'CPC')),
  at     timestamptz not null default now()
);
comment on table sellora.live_changes is
  'New Sellora backend: one row per change signal (topic + brand + time), kept 7 days. Read by /changes; every insert also sends NOTIFY sellora_changes and goes out on Supabase Realtime.';
create index if not exists live_changes_at_idx on sellora.live_changes (at, id);

-- Rights: the backend only.
alter table sellora.live_changes enable row level security;
revoke all on sellora.live_changes from anon, authenticated;
grant select, insert, delete on sellora.live_changes to service_role;
grant usage, select on all sequences in schema sellora to service_role;

-- Every insert sends a Postgres NOTIFY on channel "sellora_changes" with the row as JSON: any process holding a LISTEN
-- connection hears it (try it: LISTEN sellora_changes; in psql).
create or replace function sellora.live_changes_notify() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_notify('sellora_changes',
    json_build_object('id', new.id, 'topic', new.topic, 'brand', new.brand, 'at', new.at)::text);
  return new;
end;
$$;
revoke all on function sellora.live_changes_notify() from public, anon, authenticated;

drop trigger if exists live_changes_notify on sellora.live_changes;
create trigger live_changes_notify
  after insert on sellora.live_changes
  for each row execute function sellora.live_changes_notify();

-- Every insert also goes out on Supabase Realtime, which is how the backend's server processes hear each other's
-- changes today (backend/src/core/live/realtime.ts: LISTEN would need the `pg` package and the database password).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'sellora' and tablename = 'live_changes') then
    alter publication supabase_realtime add table sellora.live_changes;
  end if;
end $$;
