-- 0004 — PERMS: who may save, for the Supabase sign-in (AUTH_PROVIDER=supabase; backend/src/core/auth/who-is.ts,
-- docs/providers.md). Part of batch PROVIDERS (Vansh). Not used until the page moves to Supabase sign-in after the freeze:
-- until then AUTH_PROVIDER stays firebase and Firestore perms/<email> decides, as today.
--
-- Run it AFTER 0001–0003, in the Supabase SQL editor (or `psql -f`). Safe to run twice: "if not exists"; it changes
-- nothing that exists.
--
-- One row per email, in lower case: a row means "may save", as a Firestore perms/<email> document does today.
-- `data` keeps that Firestore document as it was, when the list is copied over at the end (the one-time data copy).
--
-- Only the backend reads it (service_role, which bypasses row-level security). The pages never see it: RLS is on, anon
-- and authenticated have no rights — a signed-in person cannot read or change who has rights.

create schema if not exists sellora;

create table if not exists sellora.perms (
  email       text        primary key check (email = lower(email) and email like '%@%'),
  data        jsonb,
  updated_at  timestamptz not null default now()
);
comment on table sellora.perms is
  'New Sellora backend: who may save (one row per lower-case email), for AUTH_PROVIDER=supabase. Copied from Firestore perms/<email>.';

alter table sellora.perms enable row level security;
revoke all on sellora.perms from anon, authenticated;
grant select, insert, update, delete on sellora.perms to service_role;
