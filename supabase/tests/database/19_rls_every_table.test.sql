-- 10.1 / rules 16: for EVERY table in public, prove that a signed-in outsider (user A, who
-- shares no group with B) cannot select, insert, update or delete B's group's rows, and that
-- a signed-out visitor can read nothing. Table-driven: a table added later without a seeded
-- row here makes the "every table is covered" test fail, so it can't be forgotten.
--
-- An attempt counts as blocked when it touches 0 rows or the database refuses it with
-- 42501 (no privilege / row-level security). Any other error fails the test, so a
-- constraint error can't hide a missing policy.
begin;
create extension if not exists pgtap with schema extensions;

select plan(118);

-- --- Setup (as postgres): B owns GB with C; A is in no group with them ----------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000019a0', 'rls-a@example.com', '{"full_name": "Outsider A"}'),
  ('00000000-0000-0000-0000-0000000019b0', 'rls-b@example.com', '{"full_name": "Owner B"}'),
  ('00000000-0000-0000-0000-0000000019c0', 'rls-c@example.com', '{"full_name": "Member C"}');
insert into public.groups (id, name, owner_id) values
  ('90000019-0000-0000-0000-00000000000b', 'Group B', '00000000-0000-0000-0000-0000000019b0');
insert into public.memberships (group_id, user_id, role) values
  ('90000019-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019b0', 'owner'),
  ('90000019-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019c0', 'member');
insert into public.invites (group_id, token_hash, created_by, expires_at) values
  ('90000019-0000-0000-0000-00000000000b', repeat('19', 32), '00000000-0000-0000-0000-0000000019b0', now() + interval '1 day');
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e0000019-0000-0000-0000-00000000000b', '90000019-0000-0000-0000-00000000000b', 'Secret B event', now() + interval '3 days', '00000000-0000-0000-0000-0000000019b0');
insert into public.reminder_rules (id, event_id, offset_minutes) values
  ('a0000019-0000-0000-0000-00000000000b', 'e0000019-0000-0000-0000-00000000000b', 60);
insert into public.reminders (id, event_id, user_id, rule_id, send_at, channel) values
  ('b0000019-0000-0000-0000-00000000000b', 'e0000019-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019c0', 'a0000019-0000-0000-0000-00000000000b', now() + interval '2 days', 'in_app');
insert into public.completions (event_id, user_id) values
  ('e0000019-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019b0');
insert into public.event_assignments (event_id, user_id, note) values
  ('e0000019-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019c0', 'slides');
insert into public.nudges (event_id, from_user, to_user) values
  ('e0000019-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019b0', '00000000-0000-0000-0000-0000000019c0');
insert into public.notifications (user_id, kind, event_id, title, link) values
  ('00000000-0000-0000-0000-0000000019c0', 'reminder', 'e0000019-0000-0000-0000-00000000000b', 'Secret B reminder', '/groups');
insert into public.notification_channels (user_id, type, endpoint, p256dh, auth) values
  ('00000000-0000-0000-0000-0000000019b0', 'push', 'https://push.example.com/b', 'key', 'auth');
insert into public.calendar_feeds (user_id, token_hash) values
  ('00000000-0000-0000-0000-0000000019b0', repeat('1b', 32));
insert into public.google_calendar_links (user_id, google_email, refresh_token_encrypted, app_url) values
  ('00000000-0000-0000-0000-0000000019b0', 'rls-b@example.com', 'v1.aaaa.bbbb.cccc', 'http://localhost:3000');
insert into public.snoozes (user_id, event_id, until) values
  ('00000000-0000-0000-0000-0000000019c0', 'e0000019-0000-0000-0000-00000000000b', now() + interval '1 day');
insert into public.digests (user_id, local_date) values
  ('00000000-0000-0000-0000-0000000019b0', current_date);
insert into public.event_updates (id, event_id, group_id, author_id, body) values
  ('c0000019-0000-0000-0000-00000000000b', 'e0000019-0000-0000-0000-00000000000b', '90000019-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019b0', 'Secret update');
insert into public.event_update_replies (id, update_id, event_id, group_id, author_id, body) values
  ('d0000019-0000-0000-0000-00000000000b', 'c0000019-0000-0000-0000-00000000000b', 'e0000019-0000-0000-0000-00000000000b', '90000019-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019c0', 'Secret reply');
insert into public.event_update_reactions (update_id, user_id, event_id, group_id, reaction) values
  ('c0000019-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019c0', 'e0000019-0000-0000-0000-00000000000b', '90000019-0000-0000-0000-00000000000b', 'like');
insert into public.event_update_reply_reactions (reply_id, user_id, event_id, group_id, reaction) values
  ('d0000019-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019b0', 'e0000019-0000-0000-0000-00000000000b', '90000019-0000-0000-0000-00000000000b', 'love');
insert into public.reminder_log (event_id, rule_id, send_at, stage) values
  ('e0000019-0000-0000-0000-00000000000b', 'a0000019-0000-0000-0000-00000000000b', now() + interval '2 days', 'scheduled');
insert into public.rate_limits (key, window_start) values
  ('rls_test:00000000-0000-0000-0000-0000000019b0', now());

-- Every table, with the filter that picks B's world (A's own profile row is not B's data).
create temporary table matrix (tbl text primary key, b_rows text not null) on commit drop;
insert into matrix values
  ('app_settings', 'true'),
  ('calendar_feeds', $$user_id = '00000000-0000-0000-0000-0000000019b0'$$),
  ('completions', $$event_id = 'e0000019-0000-0000-0000-00000000000b'$$),
  ('digests', $$user_id = '00000000-0000-0000-0000-0000000019b0'$$),
  ('event_assignments', $$event_id = 'e0000019-0000-0000-0000-00000000000b'$$),
  ('event_update_reactions', $$group_id = '90000019-0000-0000-0000-00000000000b'$$),
  ('event_update_replies', $$group_id = '90000019-0000-0000-0000-00000000000b'$$),
  ('event_update_reply_reactions', $$group_id = '90000019-0000-0000-0000-00000000000b'$$),
  ('event_updates', $$group_id = '90000019-0000-0000-0000-00000000000b'$$),
  ('events', $$group_id = '90000019-0000-0000-0000-00000000000b'$$),
  ('google_calendar_links', $$user_id = '00000000-0000-0000-0000-0000000019b0'$$),
  ('groups', $$id = '90000019-0000-0000-0000-00000000000b'$$),
  ('invites', $$group_id = '90000019-0000-0000-0000-00000000000b'$$),
  ('memberships', $$group_id = '90000019-0000-0000-0000-00000000000b'$$),
  ('notification_channels', $$user_id = '00000000-0000-0000-0000-0000000019b0'$$),
  ('notifications', $$user_id = '00000000-0000-0000-0000-0000000019c0'$$),
  ('nudges', $$event_id = 'e0000019-0000-0000-0000-00000000000b'$$),
  ('profiles', $$id in ('00000000-0000-0000-0000-0000000019b0', '00000000-0000-0000-0000-0000000019c0')$$),
  ('rate_limits', $$key like '%:00000000-0000-0000-0000-0000000019b0'$$),
  ('reminder_log', $$event_id = 'e0000019-0000-0000-0000-00000000000b'$$),
  ('reminder_rules', $$event_id = 'e0000019-0000-0000-0000-00000000000b'$$),
  ('reminders', $$event_id = 'e0000019-0000-0000-0000-00000000000b'$$),
  ('snoozes', $$event_id = 'e0000019-0000-0000-0000-00000000000b'$$);
grant select on matrix to authenticated, anon;

-- B's rows as JSON (taken as postgres), used to forge inserts below.
create temporary table b_row (tbl text primary key, j jsonb) on commit drop;
do $$
declare r record; v jsonb;
begin
  for r in select * from matrix loop
    execute format('select to_jsonb(t) from public.%I t where %s limit 1', r.tbl, r.b_rows) into v;
    insert into b_row values (r.tbl, v);
  end loop;
end $$;
grant select on b_row to authenticated, anon;

-- Run a statement as the current role: the number of rows it touched, or -1 when the
-- database refused it with 42501. Any other error propagates (and fails the test).
create schema rls_test;
grant usage on schema rls_test to authenticated, anon;
create function rls_test.touched(p_sql text) returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
exception when insufficient_privilege then
  return -1;
end $$;
create function rls_test.counted(p_sql text) returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  execute p_sql into n;
  return n;
exception when insufficient_privilege then
  return -1;
end $$;
grant execute on all functions in schema rls_test to authenticated, anon;

-- ===== Coverage: every public table is in the matrix and has B's row seeded ================
select is(
  (select array_agg(tablename::text order by tablename) from pg_tables where schemaname = 'public'),
  (select array_agg(tbl order by tbl) from matrix),
  'every public table is covered by this test (add new tables to the matrix)');
select is((select count(*)::int from b_row where j is null), 0, 'every table has one of B''s rows seeded');

-- ===== Signed-in outsider A ===================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000019a0", "role": "authenticated"}', true);

select ok(rls_test.counted(format('select count(*)::int from public.%I where %s', tbl, b_rows)) <= 0,
          tbl || ': outsider cannot read B''s rows')
  from matrix order by tbl;

-- Update: set a column the client is allowed to update (else the first column) to itself,
-- on B's rows only, so the row-level policy itself is what gets tested.
select ok(rls_test.touched(format('update public.%I set %I = %I where %s', m.tbl, c.col, c.col, m.b_rows)) <= 0,
          m.tbl || ': outsider cannot update B''s rows')
  from matrix m
  cross join lateral (select a.attname::text as col
                        from pg_attribute a
                       where a.attrelid = ('public.' || m.tbl)::regclass and a.attnum > 0
                         and not a.attisdropped
                       order by not has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE'),
                                a.attnum
                       limit 1) c
  order by m.tbl;

select ok(rls_test.touched(format('delete from public.%I where %s', tbl, b_rows)) <= 0,
          tbl || ': outsider cannot delete B''s rows')
  from matrix order by tbl;

-- Insert: B's row with a fresh id and every "who" column set to A (e.g. A adds themselves to
-- B's group, marks B's event done, posts on B's event). Must be refused, not merely fail a
-- constraint.
select is(rls_test.touched(format(
            'insert into public.%I select * from jsonb_populate_record(null::public.%I, %L::jsonb)',
            b.tbl, b.tbl,
            (select jsonb_object_agg(k, case
                      when k = 'id' then to_jsonb(gen_random_uuid())
                      when k in ('user_id', 'author_id', 'from_user', 'to_user', 'created_by', 'owner_id')
                        then to_jsonb('00000000-0000-0000-0000-0000000019a0'::text)
                      when k = 'key' then to_jsonb('rls_test:00000000-0000-0000-0000-0000000019a0'::text)
                      when k = 'token_hash' then to_jsonb(repeat('ab', 32))
                      else v end)
               from jsonb_each(b.j) as e(k, v)))),
          -1, b.tbl || ': outsider cannot insert into B''s world')
  from b_row b where b.tbl <> 'profiles' order by b.tbl;

-- profiles: a row for someone else (B's id is taken; any other id is not an auth user).
select is(rls_test.touched($$insert into public.profiles (id, display_name) values ('00000000-0000-0000-0000-0000000019c1', 'Fake')$$),
  -1, 'profiles: nobody inserts profile rows directly');

reset role;

-- ===== Signed-out visitor =====================================================================
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select ok(rls_test.counted(format('select count(*)::int from public.%I', tbl)) <= 0,
          tbl || ': a signed-out visitor reads nothing')
  from matrix order by tbl;
reset role;

-- B's world is untouched after all of that.
select is((select count(*)::int from public.memberships where group_id = '90000019-0000-0000-0000-00000000000b'), 2, 'B''s group still has exactly its two members');

select * from finish();
rollback;
