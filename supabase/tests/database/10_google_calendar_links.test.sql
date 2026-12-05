-- Phase 8.3 Google Calendar connection: own row readable (never the token), writes only by
-- the server, and the "who to sync" lookup only returns connected members of that group.
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'g-alice@example.com', '{"full_name": "Alice"}'),
  ('00000000-0000-0000-0000-0000000000d2', 'g-bob@example.com', '{"full_name": "Bob"}'),
  ('00000000-0000-0000-0000-0000000000d3', 'g-carol@example.com', '{"full_name": "Carol"}');
insert into public.groups (id, name, owner_id) values
  ('9000000d-0000-0000-0000-000000000001', 'Study', '00000000-0000-0000-0000-0000000000d1'),
  ('9000000d-0000-0000-0000-000000000002', 'Other', '00000000-0000-0000-0000-0000000000d3');
insert into public.memberships (group_id, user_id, role) values
  ('9000000d-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d1', 'owner'),
  ('9000000d-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d2', 'member'),
  ('9000000d-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000d3', 'owner');

-- The server stores connections (service role).
set local role service_role;
insert into public.google_calendar_links (user_id, google_email, calendar_id, refresh_token_encrypted, app_url) values
  ('00000000-0000-0000-0000-0000000000d1', 'g-alice@example.com', 'c1@group.calendar.google.com', 'v1.aaaa.bbbb.cccc', 'http://localhost:3000'),
  ('00000000-0000-0000-0000-0000000000d3', 'g-carol@example.com', 'c3@group.calendar.google.com', 'v1.aaaa.bbbb.cccc', 'http://localhost:3000');
insert into public.google_calendar_links (user_id, google_email, refresh_token_encrypted, app_url, status) values
  ('00000000-0000-0000-0000-0000000000d2', 'g-bob@example.com', 'v1.aaaa.bbbb.cccc', 'http://localhost:3000', 'needs_reconnect');

select throws_ok(
  $$ insert into public.google_calendar_links (user_id, google_email, refresh_token_encrypted, app_url)
     values ('00000000-0000-0000-0000-0000000000d1', 'x@example.com', 'plain-refresh-token', 'http://localhost:3000') $$,
  '23514', null, 'a token that is not in the encrypted format is refused');
select throws_ok(
  $$ update public.google_calendar_links set status = 'whatever' where user_id = '00000000-0000-0000-0000-0000000000d1' $$,
  '23514', null, 'status is active or needs_reconnect only');
select throws_ok(
  $$ update public.google_calendar_links set app_url = 'javascript:alert(1)' where user_id = '00000000-0000-0000-0000-0000000000d1' $$,
  '23514', null, 'links in calendar entries can only point to an http(s) site');

-- ===== Privileges ======================================================================
reset role;
select ok(not has_column_privilege('authenticated', 'public.google_calendar_links', 'refresh_token_encrypted', 'select'),
  'clients can never read the stored token, not even their own');
select ok(not has_table_privilege('anon', 'public.google_calendar_links', 'select'),
  'visitors cannot read connections');
select ok(not has_function_privilege('authenticated', 'public.google_calendar_users_in_group(uuid)', 'execute'),
  'clients cannot list who is connected');
select ok(has_function_privilege('service_role', 'public.google_calendar_users_in_group(uuid)', 'execute'),
  'the server can find who to sync');

-- ===== RLS ===============================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000d1", "role": "authenticated"}', true);
select results_eq(
  $$ select google_email, status from public.google_calendar_links $$,
  $$ values ('g-alice@example.com'::text, 'active'::text) $$,
  'a user sees only their own connection');
select throws_ok(
  $$ select refresh_token_encrypted from public.google_calendar_links $$,
  '42501', null, '... and selecting the token column is refused');
select throws_ok(
  $$ insert into public.google_calendar_links (user_id, google_email, refresh_token_encrypted, app_url)
     values ('00000000-0000-0000-0000-0000000000d1', 'x@example.com', 'v1.a.b.c', 'http://localhost:3000') $$,
  '42501', null, 'clients cannot create a connection (only the server, after Google says yes)');
select throws_ok(
  $$ update public.google_calendar_links set status = 'active' $$,
  '42501', null, 'clients cannot change a connection');
select throws_ok(
  $$ delete from public.google_calendar_links $$,
  '42501', null, 'clients cannot delete it directly (disconnect goes through the server)');

-- ===== Who to sync ===========================================================================
reset role;
set local role service_role;
select results_eq(
  $$ select * from public.google_calendar_users_in_group('9000000d-0000-0000-0000-000000000001') $$,
  $$ values ('00000000-0000-0000-0000-0000000000d1'::uuid) $$,
  'after a change in a group: only its members with a working connection (Bob needs to reconnect)');
select is(
  (select count(*)::int from public.google_calendar_users_in_group('9000000d-0000-0000-0000-000000000002') u
    where u = '00000000-0000-0000-0000-0000000000d1'), 0,
  'people outside the group are never synced for it');

-- Deleting an account removes its connection.
reset role;
delete from public.memberships where user_id = '00000000-0000-0000-0000-0000000000d2';
delete from auth.users where id = '00000000-0000-0000-0000-0000000000d2';
select is((select count(*)::int from public.google_calendar_links where user_id = '00000000-0000-0000-0000-0000000000d2'), 0,
  'deleting an account deletes its Google connection');
select is((select count(*)::int from public.google_calendar_links where user_id in ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d3')), 2,
  '... and nobody else''s');

select * from finish();
rollback;
