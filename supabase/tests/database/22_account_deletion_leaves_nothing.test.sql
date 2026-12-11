-- 10.4 checkpoint: deleting an account removes the person's data and memberships, and leaves
-- NOTHING about them anywhere in the database: every column that points at a user, the
-- non-foreign-key places (rate-limit keys, Supabase Auth's login log, sign-in hand-off and
-- refresh tokens), and finally a sweep of every row of every table for their id, e-mail
-- and name.
--
-- Table-driven like 19_rls_every_table: a NEW table with a user column that this seed
-- doesn't fill makes the coverage test fail, so it can't be forgotten.
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

-- X (Xavia Gonewith) is deleted. Y and Z stay.
--   Crew: owned by Y, X is admin, Z member.   Hand: owned by X with Z (Z takes over).
--   Solo: owned by X alone (deleted with X).
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000022a0', 'xavia.gonewith@example.com', '{"full_name": "Xavia Gonewith"}'),
  ('00000000-0000-0000-0000-0000000022b0', 'del-y@example.com', '{"full_name": "Yan Stays"}'),
  ('00000000-0000-0000-0000-0000000022c0', 'del-z@example.com', '{"full_name": "Zoe Stays"}');
insert into public.groups (id, name, owner_id) values
  ('90000022-0000-0000-0000-000000000001', 'Crew', '00000000-0000-0000-0000-0000000022b0'),
  ('90000022-0000-0000-0000-000000000002', 'Hand', '00000000-0000-0000-0000-0000000022a0'),
  ('90000022-0000-0000-0000-000000000003', 'Solo', '00000000-0000-0000-0000-0000000022a0');
insert into public.memberships (group_id, user_id, role, joined_at) values
  ('90000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022b0', 'owner', now() - interval '3 days'),
  ('90000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022a0', 'admin', now() - interval '2 days'),
  ('90000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022c0', 'member', now() - interval '1 day'),
  ('90000022-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000022a0', 'owner', now() - interval '2 days'),
  ('90000022-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000022c0', 'member', now() - interval '1 day'),
  ('90000022-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000022a0', 'owner', now());
insert into public.invites (group_id, token_hash, created_by, expires_at) values
  ('90000022-0000-0000-0000-000000000001', repeat('22', 32), '00000000-0000-0000-0000-0000000022a0', now() + interval '1 day');
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e0000022-0000-0000-0000-000000000001', '90000022-0000-0000-0000-000000000001', 'Crew launch', now() + interval '3 days', '00000000-0000-0000-0000-0000000022a0'),
  ('e0000022-0000-0000-0000-000000000003', '90000022-0000-0000-0000-000000000003', 'Solo plan', now() + interval '3 days', '00000000-0000-0000-0000-0000000022a0');
insert into public.reminder_rules (id, event_id, offset_minutes) values
  ('a0000022-0000-0000-0000-000000000001', 'e0000022-0000-0000-0000-000000000001', 60);
insert into public.reminders (event_id, user_id, rule_id, send_at, channel) values
  ('e0000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022a0', 'a0000022-0000-0000-0000-000000000001', now() + interval '2 days', 'in_app'),
  ('e0000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022b0', 'a0000022-0000-0000-0000-000000000001', now() + interval '2 days', 'in_app');
insert into public.completions (event_id, user_id) values
  ('e0000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022a0'),
  ('e0000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022b0');
insert into public.event_assignments (event_id, user_id, note) values
  ('e0000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022a0', 'slides');
insert into public.nudges (event_id, from_user, to_user) values
  ('e0000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022a0', '00000000-0000-0000-0000-0000000022c0'),
  ('e0000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022b0', '00000000-0000-0000-0000-0000000022a0');
insert into public.notifications (user_id, kind, event_id, title, link) values
  ('00000000-0000-0000-0000-0000000022a0', 'reminder', 'e0000022-0000-0000-0000-000000000001', 'Crew launch', '/groups');
insert into public.notification_channels (user_id, type, endpoint, p256dh, auth) values
  ('00000000-0000-0000-0000-0000000022a0', 'push', 'https://push.example.com/xavia', 'key', 'auth');
insert into public.calendar_feeds (user_id, token_hash) values
  ('00000000-0000-0000-0000-0000000022a0', repeat('2a', 32));
insert into public.google_calendar_links (user_id, google_email, refresh_token_encrypted, app_url) values
  ('00000000-0000-0000-0000-0000000022a0', 'xavia.gonewith@example.com', 'v1.aaaa.bbbb.cccc', 'http://localhost:3000');
insert into public.snoozes (user_id, event_id, until) values
  ('00000000-0000-0000-0000-0000000022a0', 'e0000022-0000-0000-0000-000000000001', now() + interval '1 day');
insert into public.digests (user_id, local_date) values
  ('00000000-0000-0000-0000-0000000022a0', current_date);
insert into public.event_updates (id, event_id, group_id, author_id, body) values
  ('c0000022-0000-0000-0000-000000000001', 'e0000022-0000-0000-0000-000000000001', '90000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022a0', 'Xavia here: bring snacks'),
  ('c0000022-0000-0000-0000-000000000002', 'e0000022-0000-0000-0000-000000000001', '90000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022b0', 'Yan''s update');
insert into public.event_update_replies (id, update_id, event_id, group_id, author_id, body) values
  ('d0000022-0000-0000-0000-000000000001', 'c0000022-0000-0000-0000-000000000002', 'e0000022-0000-0000-0000-000000000001', '90000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022a0', 'Xavia replies'),
  ('d0000022-0000-0000-0000-000000000002', 'c0000022-0000-0000-0000-000000000002', 'e0000022-0000-0000-0000-000000000001', '90000022-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000022c0', 'Zoe replies');
insert into public.event_update_reactions (update_id, user_id, event_id, group_id, reaction) values
  ('c0000022-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000022a0', 'e0000022-0000-0000-0000-000000000001', '90000022-0000-0000-0000-000000000001', 'like');
insert into public.event_update_reply_reactions (reply_id, user_id, event_id, group_id, reaction) values
  ('d0000022-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000022a0', 'e0000022-0000-0000-0000-000000000001', '90000022-0000-0000-0000-000000000001', 'love');
-- A notification Y got about X's update (goes with the update).
insert into public.notifications (user_id, kind, event_id, update_id, title, body, link) values
  ('00000000-0000-0000-0000-0000000022b0', 'update', 'e0000022-0000-0000-0000-000000000001', 'c0000022-0000-0000-0000-000000000001', 'Crew launch', 'Xavia here: bring snacks', '/groups');
insert into public.rate_limits (key, window_start) values
  ('group_create:00000000-0000-0000-0000-0000000022a0', now());

-- Supabase Auth: a Google identity, a session with its refresh token, a sign-in hand-off,
-- a one-time token, and login-log lines (with name and e-mail).
insert into auth.identities (id, provider_id, user_id, identity_data, provider) values
  (gen_random_uuid(), 'g-xavia', '00000000-0000-0000-0000-0000000022a0',
   '{"sub": "g-xavia", "email": "xavia.gonewith@example.com", "full_name": "Xavia Gonewith"}', 'google');
insert into auth.sessions (id, user_id) values
  ('5e550022-0000-0000-0000-0000000000a0', '00000000-0000-0000-0000-0000000022a0');
insert into auth.refresh_tokens (token, user_id, session_id) values
  ('rt-xavia', '00000000-0000-0000-0000-0000000022a0', '5e550022-0000-0000-0000-0000000000a0');
insert into auth.flow_state (id, user_id, provider_type, authentication_method, provider_access_token) values
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000022a0', 'google', 'oauth', 'ya29.xavia-google-token');
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to) values
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000022a0', 'reauthentication_token', 'ott-xavia', 'xavia.gonewith@example.com');
insert into auth.audit_log_entries (id, payload, created_at) values
  (gen_random_uuid(), '{"action": "login", "actor_id": "00000000-0000-0000-0000-0000000022a0", "actor_name": "Xavia Gonewith", "actor_username": "xavia.gonewith@example.com", "traits": {"provider": "google"}}', now()),
  (gen_random_uuid(), '{"action": "user_signedup", "actor_id": "00000000-0000-0000-0000-000000000000", "traits": {"user_id": "00000000-0000-0000-0000-0000000022a0", "user_email": "xavia.gonewith@example.com"}}', now()),
  (gen_random_uuid(), '{"action": "login", "actor_id": "00000000-0000-0000-0000-0000000022b0", "actor_name": "Yan Stays", "actor_username": "del-y@example.com"}', now());

-- Every column in public that points at a user (found from the foreign keys, so new
-- tables are picked up automatically), plus the places without a foreign key.
create temporary table user_cols on commit drop as
  select c.conrelid::regclass::text as tbl, a.attname::text as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
   where c.contype = 'f'
     and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass);

create function pg_temp.rows_for(p_tbl text, p_col text, p_uid uuid) returns integer
language plpgsql as $$
declare n integer;
begin
  execute format('select count(*)::int from %s where %I::text = %L', p_tbl, p_col, p_uid::text) into n;
  return n;
end $$;

-- Tables (in every non-system schema) with a row mentioning X's id, e-mail or name.
create function pg_temp.tables_mentioning_x() returns text[]
language plpgsql as $$
declare r record; n integer; hits text[] := '{}';
begin
  for r in
    select n2.nspname, c.relname
      from pg_class c join pg_namespace n2 on n2.oid = c.relnamespace
     where c.relkind = 'r' and c.relpersistence = 'p'
       and n2.nspname not in ('pg_catalog', 'information_schema', 'pg_toast', 'extensions')
     order by 1, 2
  loop
    execute format(
      'select count(*)::int from %I.%I t where t::text ilike any (array[%L, %L, %L, %L])',
      r.nspname, r.relname,
      '%00000000-0000-0000-0000-0000000022a0%', '%xavia.gonewith%', '%Xavia%', '%Gonewith%')
      into n;
    if n > 0 then hits := hits || (r.nspname || '.' || r.relname); end if;
  end loop;
  return hits;
end $$;

-- ===== Before: the seed really covers every user column ========================================
select is(
  (select coalesce(array_agg(tbl || '.' || col order by tbl, col), '{}')
     from user_cols
    where tbl not like 'auth.%'
      and pg_temp.rows_for(tbl, col, '00000000-0000-0000-0000-0000000022a0') = 0),
  '{}'::text[],
  'every public column that points at a user has a row for X before deletion (seed new tables here)');
select ok(cardinality(pg_temp.tables_mentioning_x()) >= 20,
  'before deletion X shows up in many tables (the sweep can see them)');

-- ===== Delete X's account, as X ==============================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000022a0", "role": "authenticated"}', true);
select results_eq($$select status from public.delete_my_account('DELETE')$$, $$values ('deleted'::text)$$,
  'X deletes their account');
reset role;

-- ===== After: nothing about X anywhere =========================================================
select is(
  (select coalesce(array_agg(tbl || '.' || col order by tbl, col), '{}')
     from user_cols
    where pg_temp.rows_for(tbl, col, '00000000-0000-0000-0000-0000000022a0') > 0),
  '{}'::text[],
  'no column that points at a user still points at X (public and Supabase Auth)');
select is((select count(*)::int from public.rate_limits where key like '%00000000-0000-0000-0000-0000000022a0%'),
  0, 'X''s rate-limit counters are gone');
select is((select count(*)::int from auth.audit_log_entries
            where payload::text like '%00000000-0000-0000-0000-0000000022a0%' or payload::text like '%xavia.gonewith%'),
  0, 'Supabase Auth''s login log has no lines about X (name and e-mail removed)');
select is((select count(*)::int from auth.flow_state where user_id = '00000000-0000-0000-0000-0000000022a0'),
  0, 'the sign-in hand-off (with its Google token) is gone');
select is((select count(*)::int from auth.refresh_tokens where user_id = '00000000-0000-0000-0000-0000000022a0'),
  0, 'no refresh tokens are left');
select is(pg_temp.tables_mentioning_x(), '{}'::text[],
  'a sweep of every row of every table finds X''s id, e-mail or name nowhere');

-- ===== Everyone else is untouched ==============================================================
select is((select count(*)::int from public.groups where id = '90000022-0000-0000-0000-000000000003'), 0,
  'Solo (owned by X alone) is deleted');
select is((select owner_id from public.groups where id = '90000022-0000-0000-0000-000000000002'),
  '00000000-0000-0000-0000-0000000022c0'::uuid, 'Hand passed to Zoe');
select results_eq(
  $$select created_by is null, title from public.events where id = 'e0000022-0000-0000-0000-000000000001'$$,
  $$values (true, 'Crew launch'::text)$$, 'the event X created stays in Crew, without X''s name');
select is((select count(*)::int from public.memberships where group_id = '90000022-0000-0000-0000-000000000001'), 2,
  'Crew keeps Yan and Zoe');
select is(
  (select count(*)::int from auth.audit_log_entries where payload->>'actor_id' = '00000000-0000-0000-0000-0000000022b0')
  + (select count(*)::int from public.completions where user_id = '00000000-0000-0000-0000-0000000022b0')
  + (select count(*)::int from public.event_update_replies where author_id = '00000000-0000-0000-0000-0000000022c0'),
  3, 'other people''s log lines, done marks and replies stay');

select * from finish();
rollback;
