-- Owner decisions 2026-12-05: ended events are deleted with everything about them, empty
-- groups are deleted, the owner hands over before leaving, only the owner deletes a group.
begin;
create extension if not exists pgtap with schema extensions;

select plan(32);

-- Olga owns Crew (Sam admin, Mia member). Xan owns Solo alone. Zed is in no group.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000005a0', 'gl-olga@example.com', '{"full_name": "Olga"}'),
  ('00000000-0000-0000-0000-0000000005b1', 'gl-sam@example.com', '{"full_name": "Sam"}'),
  ('00000000-0000-0000-0000-0000000005b2', 'gl-mia@example.com', '{"full_name": "Mia"}'),
  ('00000000-0000-0000-0000-0000000005c1', 'gl-xan@example.com', '{"full_name": "Xan"}'),
  ('00000000-0000-0000-0000-0000000005d1', 'gl-zed@example.com', '{"full_name": "Zed"}');
insert into public.groups (id, name, owner_id) values
  ('9000005a-0000-0000-0000-000000000001', 'Crew', '00000000-0000-0000-0000-0000000005a0'),
  ('9000005a-0000-0000-0000-000000000002', 'Solo', '00000000-0000-0000-0000-0000000005c1'),
  ('9000005a-0000-0000-0000-000000000003', 'Doomed', '00000000-0000-0000-0000-0000000005a0');
insert into public.memberships (group_id, user_id, role) values
  ('9000005a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000005a0', 'owner'),
  ('9000005a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000005b1', 'admin'),
  ('9000005a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000005b2', 'member'),
  ('9000005a-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000005c1', 'owner'),
  ('9000005a-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000005a0', 'owner'),
  ('9000005a-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000005b2', 'member');

-- Crew: one ended event with everything attached, one upcoming event.
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e000005a-0000-0000-0000-000000000001', '9000005a-0000-0000-0000-000000000001', 'Ended', now() - interval '1 minute', '00000000-0000-0000-0000-0000000005a0'),
  ('e000005a-0000-0000-0000-000000000002', '9000005a-0000-0000-0000-000000000001', 'Upcoming', now() + interval '2 days', '00000000-0000-0000-0000-0000000005a0'),
  ('e000005a-0000-0000-0000-000000000003', '9000005a-0000-0000-0000-000000000003', 'Doomed event', now() + interval '2 days', '00000000-0000-0000-0000-0000000005a0');
insert into public.reminder_rules (event_id, offset_minutes) values
  ('e000005a-0000-0000-0000-000000000001', 60), ('e000005a-0000-0000-0000-000000000002', 60);
insert into public.completions (event_id, user_id) values
  ('e000005a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000005b2');
insert into public.event_updates (event_id, group_id, author_id, body) values
  ('e000005a-0000-0000-0000-000000000001', '9000005a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000005a0', 'Old news');
insert into public.notifications (user_id, kind, event_id, title) values
  ('00000000-0000-0000-0000-0000000005b2', 'reminder', 'e000005a-0000-0000-0000-000000000001', 'Ended soon'),
  ('00000000-0000-0000-0000-0000000005b2', 'reminder', 'e000005a-0000-0000-0000-000000000002', 'Upcoming soon');
insert into public.google_calendar_links (user_id, google_email, refresh_token_encrypted, app_url) values
  ('00000000-0000-0000-0000-0000000005b1', 'gl-sam@example.com', 'v1.aaaa.bbbb.cccc', 'http://localhost:3000');

-- ===== Ended events are deleted with everything about them ===================================
select ok(not has_function_privilege('authenticated', 'public.purge_ended_events()', 'execute'),
  'only the server runs the cleanup');
set local role service_role;
select results_eq($$ select user_id from public.purge_ended_events() where user_id::text like '00000000-0000-0000-0000-0000000005%' $$,
  $$ values ('00000000-0000-0000-0000-0000000005b1'::uuid) $$,
  'cleanup returns the members with Google Calendar connected, to resync them');
reset role;
select is((select count(*)::int from public.events where id = 'e000005a-0000-0000-0000-000000000001'), 0, 'the ended event is gone');
select is((select count(*)::int from public.events where id = 'e000005a-0000-0000-0000-000000000002'), 1, 'the upcoming event stays');
select is((select count(*)::int from public.completions where event_id = 'e000005a-0000-0000-0000-000000000001'), 0, '... with who finished it');
select is((select count(*)::int from public.reminder_rules where event_id = 'e000005a-0000-0000-0000-000000000001'), 0, '... its reminders');
select is((select count(*)::int from public.event_updates where event_id = 'e000005a-0000-0000-0000-000000000001'), 0, '... its updates');
select is((select count(*)::int from public.notifications where title = 'Ended soon'), 0, '... and its notifications');
select is((select count(*)::int from public.notifications where title = 'Upcoming soon'), 1, 'notifications of upcoming events stay');
set local role service_role;
select is((select count(*)::int from public.purge_ended_events() where user_id::text like '00000000-0000-0000-0000-0000000005%'), 0, 'running the cleanup again changes nothing');
reset role;

delete from public.events where id = 'e000005a-0000-0000-0000-000000000002';
select is((select count(*)::int from public.notifications where title = 'Upcoming soon'), 0,
  'deleting an event also deletes its notifications');

-- ===== Leaving ================================================================================
select ok(not has_function_privilege('anon', 'public.leave_group(uuid)', 'execute'), 'visitors cannot call leave_group');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000005a0", "role": "authenticated"}', true);
select is((select status from public.leave_group('9000005a-0000-0000-0000-000000000001')), 'needs_new_owner',
  'an owner with other members must hand over first');
select is((select count(*)::int from public.memberships where group_id = '9000005a-0000-0000-0000-000000000001'), 3,
  '... and is still in the group');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000005d1", "role": "authenticated"}', true);
select is((select status from public.leave_group('9000005a-0000-0000-0000-000000000001')), 'not_member',
  'a stranger cannot leave a group they are not in');

-- ===== Handing over ===========================================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000005b1", "role": "authenticated"}', true);
select is((select status from public.transfer_ownership_and_leave('9000005a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000005b2')), 'forbidden',
  'an admin cannot hand over the group');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000005a0", "role": "authenticated"}', true);
select is((select status from public.transfer_ownership_and_leave('9000005a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000005a0')), 'invalid_input',
  'you cannot hand it to yourself');
select is((select status from public.transfer_ownership_and_leave('9000005a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000005d1')), 'not_member',
  'the new owner must be a member');
select is((select status from public.transfer_ownership_and_leave('9000005a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000005b2')), 'left',
  'the owner hands the group to Mia and leaves');
reset role;
select is((select role::text from public.memberships where group_id = '9000005a-0000-0000-0000-000000000001' and user_id = '00000000-0000-0000-0000-0000000005b2'), 'owner',
  'Mia is the owner now');
select is((select owner_id from public.groups where id = '9000005a-0000-0000-0000-000000000001'), '00000000-0000-0000-0000-0000000005b2'::uuid,
  '... in the group record too');
select is((select count(*)::int from public.memberships where group_id = '9000005a-0000-0000-0000-000000000001' and user_id = '00000000-0000-0000-0000-0000000005a0'), 0,
  'Olga is out');
select is((select count(*)::int from public.memberships where group_id = '9000005a-0000-0000-0000-000000000001' and role = 'owner'), 1,
  'still exactly one owner');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000005b1", "role": "authenticated"}', true);
select is((select status from public.leave_group('9000005a-0000-0000-0000-000000000001')), 'left', 'an admin just leaves');

-- ===== Deleting ===============================================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000005b2", "role": "authenticated"}', true);
select is((select status from public.delete_group('9000005a-0000-0000-0000-000000000003', 'Doomed')), 'forbidden',
  'a member cannot delete the group');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000005a0", "role": "authenticated"}', true);
select results_eq(
  $$ with d as (delete from public.groups where id = '9000005a-0000-0000-0000-000000000003' returning 1)
     select count(*)::int from d $$,
  $$ values (0) $$, 'even the owner cannot delete a group directly (only with its name, through delete_group)');
select is((select status from public.delete_group('9000005a-0000-0000-0000-000000000003', 'doomed')), 'name_mismatch',
  'the owner must type the name exactly');
select is((select status from public.delete_group('9000005a-0000-0000-0000-000000000003', ' Doomed ')), 'deleted',
  'the owner deletes the group (spaces around the name are fine)');
reset role;
select is((select count(*)::int from public.events where group_id = '9000005a-0000-0000-0000-000000000003'), 0,
  'its events are gone with it');

-- The only member leaving deletes the group.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000005c1", "role": "authenticated"}', true);
select is((select status from public.leave_group('9000005a-0000-0000-0000-000000000002')), 'group_deleted',
  'an owner who is the only member deletes the group by leaving');
reset role;
select is((select count(*)::int from public.groups where id = '9000005a-0000-0000-0000-000000000002'), 0, '... and it is gone');

-- Any other way the last member disappears also deletes the group.
delete from public.memberships where group_id = '9000005a-0000-0000-0000-000000000001';
select is((select count(*)::int from public.groups where id = '9000005a-0000-0000-0000-000000000001'), 0,
  'a group with no members left is deleted');

select * from finish();
rollback;
