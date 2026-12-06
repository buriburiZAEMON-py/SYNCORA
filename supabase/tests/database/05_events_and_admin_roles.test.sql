-- Phase 4: events + reminder rules (atomic create/update, who may edit/delete, deadline change
-- marks reminders for rebuild) and admin roles (owner-only promote/demote).
begin;
create extension if not exists pgtap with schema extensions;

select plan(44);

-- O owns group G. A will be promoted to admin. M is a member. X is an outsider.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'o@example.com', '{"full_name": "Owner"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'a@example.com', '{"full_name": "Admin"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'm@example.com', '{"full_name": "Member"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'x@example.com', '{"full_name": "Outsider"}');

insert into public.groups (id, name, owner_id) values
  ('9000000a-0000-0000-0000-00000000000a', 'G', '00000000-0000-0000-0000-0000000000a1'),
  ('9000000b-0000-0000-0000-00000000000b', 'Other', '00000000-0000-0000-0000-0000000000a4');
insert into public.memberships (group_id, user_id, role) values
  ('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('9000000b-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000a4', 'owner');

create temporary table t (k text primary key, v uuid) on commit drop;
grant all on t to authenticated;

set local role authenticated;

-- ===== 4.6 Admin roles =========================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated"}', true);
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'admin'),
  'forbidden', 'a member cannot promote anyone');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a4", "role": "authenticated"}', true);
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'admin'),
  'forbidden', 'the owner of another group cannot promote here');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'admin'),
  'updated', 'the owner promotes a member to admin');
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'admin'),
  'updated', 'there is no limit: a second admin is allowed');
select results_eq(
  $$ select count(*)::int from public.memberships where group_id = '9000000a-0000-0000-0000-00000000000a' and role = 'admin' $$,
  $$ values (2) $$, 'the group now has two admins');
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'member'),
  'updated', 'the owner demotes an admin back to member');
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'member'),
  'forbidden', 'the owner''s own role never changes');
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'owner'),
  'invalid_input', 'nobody can be made owner');
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a4', 'admin'),
  'not_found', 'a non-member cannot be promoted');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'admin'),
  'forbidden', 'an admin cannot promote others (owner only)');
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'member'),
  'forbidden', 'an admin cannot change roles, not even their own');
select throws_ok(
  $$ update public.memberships set role = 'admin' where user_id = '00000000-0000-0000-0000-0000000000a3' $$,
  '42501', null, 'roles cannot be changed by a direct update');

-- ===== 4.1 + 4.5 Create =========================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated"}', true);
insert into t values ('e1', public.create_event('9000000a-0000-0000-0000-00000000000a', '  Submit project  ',
  'Final upload', '2027-03-01 12:30:00+00', array[4320, 1440, 120, 120]));
select isnt((select v from t where k = 'e1'), null, 'a member creates an event');
select results_eq(
  $$ select title, deadline_at, created_by from public.events where id = (select v from t where k = 'e1') $$,
  $$ values ('Submit project'::text, '2027-03-01 12:30:00+00'::timestamptz, '00000000-0000-0000-0000-0000000000a3'::uuid) $$,
  'stored with a trimmed title, the UTC deadline, and the caller as creator');
select results_eq(
  $$ select offset_minutes from public.reminder_rules where event_id = (select v from t where k = 'e1') order by 1 $$,
  $$ values (120), (1440), (4320) $$, 'reminder rules saved once each (duplicates collapsed)');

insert into t values ('e0', public.create_event('9000000a-0000-0000-0000-00000000000a', 'No reminders', '',
  '2027-03-02 00:00:00+00', '{}'));
select is_empty($$ select 1 from public.reminder_rules where event_id = (select v from t where k = 'e0') $$,
  'an event may have no reminder rules');

select throws_ok(
  $$ select public.create_event('9000000a-0000-0000-0000-00000000000a', 'Bad', '', now(), array[-5]) $$,
  '23514', null, 'a negative offset is rejected and nothing is saved');
select is_empty($$ select 1 from public.events where title = 'Bad' $$,
  'the event of a failed create is rolled back too (atomic)');
select throws_ok(
  $$ select public.create_event('9000000a-0000-0000-0000-00000000000a', 'Bad', '', now(), array[1,2,3,4,5,6,7,8,9,10,11]) $$,
  '22023', null, 'more than 10 reminder offsets are rejected');
select throws_ok(
  $$ select public.create_event('9000000a-0000-0000-0000-00000000000a', '   ', '', now(), '{}') $$,
  '23514', null, 'a blank title is rejected');
select throws_ok(
  $$ select public.create_event('9000000b-0000-0000-0000-00000000000b', 'Sneaky', '', now(), '{}') $$,
  '42501', null, 'a non-member cannot create events in another group');
select throws_ok(
  $$ insert into public.events (group_id, title, deadline_at, created_by)
     values ('9000000a-0000-0000-0000-00000000000a', 'Forged', now(), '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'an event cannot be created in someone else''s name');

-- ===== 4.4 Edit and delete =====================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
insert into t values ('e2', public.create_event('9000000a-0000-0000-0000-00000000000a', 'Owner event', '',
  '2027-04-01 09:00:00+00', array[60]));

-- Pending + sent reminders for e1 (written by the system, as the engine will in Phase 6).
reset role;
insert into public.reminders (event_id, user_id, rule_id, send_at, channel, status)
select r.event_id, '00000000-0000-0000-0000-0000000000a3', r.id, now(), 'push',
       case when r.offset_minutes = 4320 then 'sent'::public.reminder_status else 'pending' end
  from public.reminder_rules r where r.event_id = (select v from t where k = 'e1');
set local role authenticated;

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated"}', true);
select is(public.update_event((select v from t where k = 'e2'), 'Hacked', '', now(), '{}'),
  false, 'a plain member cannot edit someone else''s event');
select is_empty($$ select 1 from public.events where title = 'Hacked' $$, '... and nothing changed');
select results_eq(
  $$ with d as (delete from public.events where id = (select v from t where k = 'e2') returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'a plain member cannot delete someone else''s event');

select is(public.update_event((select v from t where k = 'e1'), 'Submit project v2', 'Updated',
  '2027-03-05 12:30:00+00', array[1440, 60]), true, 'the creator edits their event');
select results_eq(
  $$ select offset_minutes from public.reminder_rules where event_id = (select v from t where k = 'e1') order by 1 $$,
  $$ values (60), (1440) $$, 'rules replaced: removed ones gone, new ones added, kept ones kept');

reset role;
select results_eq(
  $$ select status::text, last_error from public.reminders r join public.reminder_rules rr on rr.id = r.rule_id
      where r.event_id = (select v from t where k = 'e1') $$,
  $$ values ('skipped'::text, 'rescheduled: deadline changed'::text) $$,
  'deadline change marked the kept pending reminder for rebuild (removed rules took theirs with them)');
-- A title-only edit must NOT touch reminders.
update public.reminders set status = 'pending', last_error = null where event_id = (select v from t where k = 'e1');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated"}', true);
select public.update_event((select v from t where k = 'e1'), 'Renamed only', 'Updated', '2027-03-05 12:30:00+00', array[1440, 60]);
reset role;
select results_eq(
  $$ select status::text from public.reminders where event_id = (select v from t where k = 'e1') $$,
  $$ values ('pending'::text) $$, 'a change that keeps the deadline leaves reminders alone');
set local role authenticated;

-- A (admin) can edit and delete any event in the group.
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select is(public.update_event((select v from t where k = 'e2'), 'Edited by admin', '', '2027-04-02 09:00:00+00', array[60]),
  true, 'an admin can edit any event in the group');

-- Demote A: the right goes away immediately.
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'member'),
  'last_admin', 'the last admin cannot be demoted (2+ members always have an admin)');
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'admin'),
  'updated', 'the owner makes M admin first');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select is(public.set_member_role('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'member'),
  'updated', 'the owner demotes the admin');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select is(public.update_event((select v from t where k = 'e2'), 'Edited again', '', '2027-04-02 09:00:00+00', array[60]),
  false, 'a demoted admin can no longer edit others'' events');

-- Outsider sees nothing and changes nothing.
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a4", "role": "authenticated"}', true);
select is_empty($$ select 1 from public.events where group_id = '9000000a-0000-0000-0000-00000000000a' $$,
  'an outsider sees no events of the group');
select is(public.update_event((select v from t where k = 'e1'), 'x', '', now(), '{}'), false,
  'an outsider cannot edit');
select throws_ok(
  $$ insert into public.reminder_rules (event_id, offset_minutes) values ((select v from t where k = 'e1'), 5) $$,
  '42501', null, 'an outsider cannot add reminder rules');

-- The event can't move to another group or change creator.
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select throws_ok(
  $$ update public.events set group_id = '9000000b-0000-0000-0000-00000000000b' where id = (select v from t where k = 'e2') $$,
  '42501', null, 'an event cannot be moved to another group');

-- Owner deletes; rules go with it.
select results_eq(
  $$ with d as (delete from public.events where id = (select v from t where k = 'e1') returning 1) select count(*)::int from d $$,
  $$ values (1) $$, 'the owner can delete any event in the group');
select is_empty($$ select 1 from public.reminder_rules where event_id = (select v from t where k = 'e1') $$,
  'deleting an event removes its reminder rules');

-- ===== Function privileges =====================================================
reset role;
select ok(not has_function_privilege('anon', 'public.create_event(uuid, text, text, timestamptz, integer[], text, boolean)', 'execute'),
  'logged-out visitors cannot call create_event');
select ok(not has_function_privilege('anon', 'public.set_member_role(uuid, uuid, public.membership_role)', 'execute'),
  'logged-out visitors cannot call set_member_role');
select ok(not has_function_privilege('authenticated', 'public.mark_reminders_for_rebuild()', 'execute'),
  'the rebuild trigger function cannot be called directly');
select ok(has_function_privilege('authenticated', 'public.update_event(uuid, text, text, timestamptz, integer[], text, boolean)', 'execute'),
  'signed-in users can call update_event (RLS decides what it may change)');

select * from finish();
rollback;
