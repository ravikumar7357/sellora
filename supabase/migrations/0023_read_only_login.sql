-- 0023 — A LOGIN THAT CAN ONLY READ (Vishesh, 24 Dec 2026): the database login "sellora_reader", for looking things up and
-- checking figures by hand. It reads every table of the schema "sellora", also the ones made later: so also the team's email
-- addresses (who may save, who changed or asked what). It cannot add, change or delete anything, and it is given no other
-- schema's tables.
--
-- Run it AFTER 0001, in the Supabase SQL editor. Safe to run twice: it makes the login only if it is missing and repeats its
-- rights; it changes no table and no row, and no right of anyone else. It needs none of the other migrations.
--
-- THE PASSWORD IS NOT IN THIS FILE, and must never be in one. Until Vishesh sets it, nobody can sign in with this login.
-- Never type the password itself in the SQL editor: the database keeps the text of the queries it ran. Give it the password's
-- hash instead (alter role sellora_reader password 'SCRAM-SHA-256$...';). psql's \password sellora_reader does that by itself;
-- for a Windows PC without psql, docs/runbook.md "Database" has a few lines that make a password and its hash.
--
-- TO SIGN IN: Supabase → Connect → Session pooler: that host, port 5432, database postgres, the user
-- sellora_reader.<the project's ref, as in the postgres user shown there>, and the password you set.
--
-- WHY IT CANNOT CHANGE ANYTHING
--   1. its rights: SELECT only. No right to write in any table, to make a table, or to read outside "sellora";
--   2. every transaction it starts is read-only, so a change typed by mistake is refused even before the rights are looked at.
--      (Who is signed in with it can switch 2 off; 1 still holds.)
-- bypassrls: the tables have row-level security on with no rule for people, so without it every table would look empty. It
-- gives no right to a table by itself.
-- A question that runs longer than a minute is stopped, so it cannot slow the server's own work.

do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'sellora_reader') then
    create role sellora_reader;
  end if;
end $$;

alter role sellora_reader with login bypassrls;
alter role sellora_reader set default_transaction_read_only = on;
alter role sellora_reader set statement_timeout = '60s';
comment on role sellora_reader is 'Sellora: reads the schema sellora, changes nothing (migration 0023). For checks by hand.';

grant usage on schema sellora to sellora_reader;
grant select on all tables in schema sellora to sellora_reader;
alter default privileges in schema sellora grant select on tables to sellora_reader;   -- the tables made later

-- THE CHECK, shown when the file has run. Every line of "result" should be what "should_be" says; if one is not, find out why
-- before the login gets a password. (A right given to everybody counts for this login too: lines 2, 4 and 5 would show it.)
with t as (
  select c.oid, n.nspname, c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where c.relkind in ('r', 'p', 'v', 'm', 'f') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname !~ '^pg_(toast|temp)'
     and has_schema_privilege('sellora_reader', n.oid, 'usage')
), checks (nr, what, result, should_be) as (
  select 1, 'tables of sellora it can read',
         count(*) filter (where has_table_privilege('sellora_reader', oid, 'select')) || ' of ' || count(*), 'all of them'
    from t where nspname = 'sellora'
  union all
  select 2, 'tables it can change, in any schema', coalesce(string_agg(nspname || '.' || relname, ', ' order by nspname, relname), 'none'), 'none'
    from t where has_any_column_privilege('sellora_reader', oid, 'insert, update') or has_table_privilege('sellora_reader', oid, 'delete, truncate')
  union all
  select 3, 'schemas it can make things in', coalesce(string_agg(nspname, ', ' order by nspname), 'none'), 'none'
    from pg_catalog.pg_namespace where nspname !~ '^pg_(toast|temp)' and has_schema_privilege('sellora_reader', oid, 'create')
  union all
  select 4, 'functions it may call that work with their maker''s rights', coalesce(string_agg(n.nspname || '.' || p.proname, ', ' order by n.nspname, p.proname), 'none'),
         'none, or only ones that read'
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where p.prosecdef and n.nspname not in ('pg_catalog', 'information_schema')
     and has_schema_privilege('sellora_reader', n.oid, 'usage') and has_function_privilege('sellora_reader', p.oid, 'execute')
  union all
  select 5, 'tables it can read outside sellora', coalesce(string_agg(nspname || '.' || relname, ', ' order by nspname, relname), 'none'),
         'none, or only pg_stat_statements'
    from t where nspname <> 'sellora' and has_any_column_privilege('sellora_reader', oid, 'select')
)
select what, result, should_be from checks order by nr;

-- To take it back out:
--   alter default privileges in schema sellora revoke select on tables from sellora_reader;
--   revoke all on all tables in schema sellora from sellora_reader;
--   revoke all on schema sellora from sellora_reader;
--   drop role sellora_reader;
