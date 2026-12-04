-- RLS isolation (Milestone 2.5 checkpoint): user A cannot read or change user B's groups,
-- events or other private rows, and logged-out visitors can't read anything.
--
-- Users: A owns group GA (C is a member of GA). B owns group GB. A and B share no group.
-- "Acting as" a user = switch to the `authenticated` role and set the JWT claims that
-- auth.uid() reads, exactly like a real signed-in request through the Supabase API.
begin;
create extension if not exists pgtap with schema extensions;

select plan(26);

-- --- Setup (as postgres, RLS not applied) -----------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.com', '{"full_name": "User A"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.com', '{"full_name": "User B"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@example.com', '{"full_name": "User C"}');

insert into public.groups (id, name, owner_id) values
  ('0000000a-0000-0000-0000-00000000000a', 'Group A', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('0000000b-0000-0000-0000-00000000000b', 'Group B', 'bbbbbbbb-0000-0000-0000-000000000002');

insert into public.memberships (user_id, group_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '0000000a-0000-0000-0000-00000000000a', 'owner'),
  ('cccccccc-0000-0000-0000-000000000003', '0000000a-0000-0000-0000-00000000000a', 'member'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '0000000b-0000-0000-0000-00000000000b', 'owner');

insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e000000a-0000-0000-0000-00000000000a', '0000000a-0000-0000-0000-00000000000a', 'Event A', now() + interval '3 days', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('e000000b-0000-0000-0000-00000000000b', '0000000b-0000-0000-0000-00000000000b', 'Event B', now() + interval '3 days', 'bbbbbbbb-0000-0000-0000-000000000002');

insert into public.reminder_rules (id, event_id, offset_minutes) values
  ('f000000b-0000-0000-0000-00000000000b', 'e000000b-0000-0000-0000-00000000000b', 1440);

insert into public.invites (group_id, token_hash, created_by, expires_at) values
  ('0000000b-0000-0000-0000-00000000000b', repeat('ab', 32), 'bbbbbbbb-0000-0000-0000-000000000002', now() + interval '7 days');

insert into public.reminders (event_id, user_id, rule_id, send_at, channel) values
  ('e000000b-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'f000000b-0000-0000-0000-00000000000b', now() + interval '2 days', 'in_app');

insert into public.completions (event_id, user_id) values
  ('e000000b-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002');

insert into public.notification_channels (user_id, endpoint, p256dh, auth) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'https://push.example.com/b', 'key', 'secret');

-- --- Act as user A ----------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "aaaaaaaa-0000-0000-0000-000000000001", "role": "authenticated"}', true);

-- Reads: only A's own group data is visible.
select results_eq('select id from public.groups', $$ values ('0000000a-0000-0000-0000-00000000000a'::uuid) $$,
  'A sees only their own group');
select results_eq('select id from public.events', $$ values ('e000000a-0000-0000-0000-00000000000a'::uuid) $$,
  'A sees only events of their own group');
select is_empty($$ select 1 from public.memberships where group_id = '0000000b-0000-0000-0000-00000000000b' $$,
  'A cannot see who is in group B');
select is_empty($$ select 1 from public.reminder_rules where event_id = 'e000000b-0000-0000-0000-00000000000b' $$,
  'A cannot see reminder rules of B''s event');
select is_empty('select 1 from public.invites', 'A cannot see B''s invites');
select is_empty('select 1 from public.reminders', 'A cannot see B''s reminders');
select is_empty('select 1 from public.completions', 'A cannot see completions in B''s group');
select is_empty('select 1 from public.notification_channels', 'A cannot see B''s push subscriptions');
select results_eq('select id from public.profiles order by id',
  $$ values ('aaaaaaaa-0000-0000-0000-000000000001'::uuid), ('cccccccc-0000-0000-0000-000000000003'::uuid) $$,
  'A sees their own profile and co-member C, but not B');

-- Writes against B's data change nothing or are refused.
select results_eq(
  $$ with u as (update public.groups set name = 'hacked' where id = '0000000b-0000-0000-0000-00000000000b' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$, 'A cannot rename group B');
select results_eq(
  $$ with u as (update public.events set title = 'hacked' where id = 'e000000b-0000-0000-0000-00000000000b' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$, 'A cannot edit B''s event');
select results_eq(
  $$ with d as (delete from public.events where id = 'e000000b-0000-0000-0000-00000000000b' returning 1)
     select count(*)::int from d $$,
  $$ values (0) $$, 'A cannot delete B''s event');
select results_eq(
  $$ with d as (delete from public.groups where id = '0000000b-0000-0000-0000-00000000000b' returning 1)
     select count(*)::int from d $$,
  $$ values (0) $$, 'A cannot delete group B');
select throws_ok(
  $$ insert into public.events (group_id, title, deadline_at, created_by)
     values ('0000000b-0000-0000-0000-00000000000b', 'sneaky', now() + interval '1 day', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
  '42501', null, 'A cannot add an event to group B');
select throws_ok(
  $$ insert into public.memberships (user_id, group_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '0000000b-0000-0000-0000-00000000000b') $$,
  '42501', null, 'A cannot add themselves to group B directly');
select throws_ok(
  $$ insert into public.completions (event_id, user_id) values ('e000000a-0000-0000-0000-00000000000a', 'cccccccc-0000-0000-0000-000000000003') $$,
  '42501', null, 'A cannot mark someone else as done');
select throws_ok(
  $$ insert into public.completions (event_id, user_id) values ('e000000b-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
  '42501', null, 'A cannot mark themselves done on an event in a group they are not in');
select throws_ok(
  $$ insert into public.groups (name, owner_id) values ('direct', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
  '42501', null, 'groups cannot be created with a direct insert (Phase 3 uses a safe function)');
select throws_ok('select value from public.app_settings', '42501', null,
  'signed-in users cannot read app_settings');
select throws_ok('select email from public.profiles', '42501', null,
  'the email column is not readable through the API');

-- Sanity: the policies allow A's legitimate actions (they don't just deny everything).
select lives_ok(
  $$ insert into public.completions (event_id, user_id) values ('e000000a-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
  'A can mark themselves done on their own group''s event');
select results_eq(
  $$ with u as (update public.groups set name = 'Group A renamed' where id = '0000000a-0000-0000-0000-00000000000a' returning 1)
     select count(*)::int from u $$,
  $$ values (1) $$, 'A (owner) can rename their own group');

-- --- Act as user B: B still sees their own data -----------------------------
select set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select results_eq('select title from public.events', $$ values ('Event B'::text) $$,
  'B''s event is untouched and visible to B');
select results_eq('select name from public.groups', $$ values ('Group B'::text) $$,
  'group B kept its name');

-- --- Logged-out visitor (anon) ----------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select throws_ok('select 1 from public.groups', '42501', null, 'logged-out visitors cannot read groups');
select throws_ok('select 1 from public.events', '42501', null, 'logged-out visitors cannot read events');

select * from finish();
rollback;
