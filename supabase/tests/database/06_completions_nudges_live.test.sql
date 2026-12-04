-- Phase 5: mark done / undo (5.1), status stays correct when people leave (5.2), nudges and
-- their limits (5.3), assignments (5.4), and live-update signals + who may listen (5.5).
begin;
create extension if not exists pgtap with schema extensions;

select plan(39);

-- O owns G. M and P are members. X owns another group (outsider here).
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'o@example.com', '{"full_name": "Owner"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'm@example.com', '{"full_name": "Member"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'p@example.com', '{"full_name": "Pending"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'x@example.com', '{"full_name": "Outsider"}');
insert into public.groups (id, name, owner_id) values
  ('9000000a-0000-0000-0000-00000000000a', 'G', '00000000-0000-0000-0000-0000000000a1'),
  ('9000000b-0000-0000-0000-00000000000b', 'Other', '00000000-0000-0000-0000-0000000000a4');
insert into public.memberships (group_id, user_id, role) values
  ('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('9000000b-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000a4', 'owner');
-- E: future event by M. PAST: already over. OTHER: in X's group.
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e000000a-0000-0000-0000-00000000000a', '9000000a-0000-0000-0000-00000000000a', 'Secret title', now() + interval '3 days', '00000000-0000-0000-0000-0000000000a2'),
  ('e000000c-0000-0000-0000-00000000000c', '9000000a-0000-0000-0000-00000000000a', 'Past', now() - interval '1 day', '00000000-0000-0000-0000-0000000000a2'),
  ('e000000b-0000-0000-0000-00000000000b', '9000000b-0000-0000-0000-00000000000b', 'Other', now() + interval '3 days', '00000000-0000-0000-0000-0000000000a4');

set local role authenticated;

-- ===== 5.1 Mark done / undo ======================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select lives_ok(
  $$ insert into public.completions (event_id, user_id) values ('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2') $$,
  'a member marks themselves done');
select throws_ok(
  $$ insert into public.completions (event_id, user_id) values ('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3') $$,
  '42501', null, 'nobody can mark someone else done');
select throws_ok(
  $$ insert into public.completions (event_id, user_id) values ('e000000b-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000a2') $$,
  '42501', null, 'you cannot mark done in a group you are not in');
select throws_ok(
  $$ update public.completions set done_at = now() - interval '9 days' $$,
  '42501', null, 'completion times cannot be rewritten');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select results_eq(
  $$ with d as (delete from public.completions where user_id = '00000000-0000-0000-0000-0000000000a2' returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'not even the owner can undo someone else''s done mark');
select results_eq(
  $$ select user_id from public.completions where event_id = 'e000000a-0000-0000-0000-00000000000a' $$,
  $$ values ('00000000-0000-0000-0000-0000000000a2'::uuid) $$, '5.2 every member sees who is done');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select results_eq(
  $$ with d as (delete from public.completions where event_id = 'e000000a-0000-0000-0000-00000000000a' and user_id = '00000000-0000-0000-0000-0000000000a2' returning 1) select count(*)::int from d $$,
  $$ values (1) $$, 'a member can undo their own done mark');
insert into public.completions (event_id, user_id) values ('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a4", "role": "authenticated"}', true);
select is_empty($$ select 1 from public.completions where event_id = 'e000000a-0000-0000-0000-00000000000a' $$,
  'an outsider cannot see who is done');

-- ===== 5.4 Assignments ==========================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated"}', true);
select throws_ok(
  $$ insert into public.event_assignments (event_id, user_id) values ('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3') $$,
  '42501', null, 'a plain member cannot assign (not creator or admin)');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select lives_ok(
  $$ insert into public.event_assignments (event_id, user_id, note) values ('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'Registers the team') $$,
  'the event creator assigns a member with a note');
select throws_ok(
  $$ insert into public.event_assignments (event_id, user_id) values ('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a4') $$,
  '42501', null, 'only group members can be assigned');
select throws_ok(
  $$ insert into public.event_assignments (event_id, user_id, note) values ('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', repeat('x', 201)) $$,
  '23514', null, 'assignment notes are limited to 200 characters');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select lives_ok(
  $$ update public.event_assignments set note = 'Books the venue' where user_id = '00000000-0000-0000-0000-0000000000a3' $$,
  'the owner (admin rights) can edit an assignment note');
select throws_ok(
  $$ update public.event_assignments set user_id = '00000000-0000-0000-0000-0000000000a1' $$,
  '42501', null, 'an assignment cannot be moved to another person by update');
select results_eq(
  $$ select note from public.event_assignments where event_id = 'e000000a-0000-0000-0000-00000000000a' $$,
  $$ values ('Books the venue'::text) $$, 'members see the assignment and its note');

-- ===== 5.3 Nudges ================================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select is(public.send_nudge('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3'), 'sent',
  'a member nudges a pending member');
select is(public.send_nudge('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3'), 'too_soon',
  'the same person cannot be nudged again for 12 hours');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select is(public.send_nudge('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3'), 'too_soon',
  '... not by anyone else either (limit is per person, per event)');
select is(public.send_nudge('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1'), 'sent',
  'a different pending member can still be nudged');
select is(public.send_nudge('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2'), 'invalid_input',
  'you cannot nudge yourself');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated"}', true);
select is(public.send_nudge('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2'), 'already_done',
  'someone who is already done cannot be nudged');
select is(public.send_nudge('e000000c-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000a1'), 'closed',
  'no nudges after the deadline');
select is(public.send_nudge('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a4'), 'not_found',
  'a non-member cannot be nudged');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a4", "role": "authenticated"}', true);
select is(public.send_nudge('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3'), 'not_found',
  'an outsider cannot nudge into a group (and learns nothing about it)');
select throws_ok(
  $$ insert into public.nudges (event_id, from_user, to_user) values ('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a3') $$,
  '42501', null, 'nudges cannot be inserted directly');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated"}', true);
select results_eq(
  $$ select from_user from public.nudges $$, $$ values ('00000000-0000-0000-0000-0000000000a1'::uuid) $$,
  'the nudged person sees who nudged them, and nothing else');

-- Sender rate limit: 20 per hour (fill the window as the system, then try once more).
reset role;
insert into public.rate_limits (key, window_start, count)
values ('nudge:00000000-0000-0000-0000-0000000000a1', to_timestamp(floor(extract(epoch from now()) / 3600) * 3600), 20)
on conflict (key, window_start) do update set count = 20;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select is(public.send_nudge('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2'), 'rate_limited',
  'a sender is limited to 20 nudges per hour');

-- ===== Leaving cleans up (keeps "3 of 5 done" honest) =============================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated"}', true);
insert into public.completions (event_id, user_id) values ('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3');
delete from public.memberships where user_id = '00000000-0000-0000-0000-0000000000a3' and group_id = '9000000a-0000-0000-0000-00000000000a';
reset role;
select is_empty($$ select 1 from public.completions where user_id = '00000000-0000-0000-0000-0000000000a3' $$,
  'leaving a group removes your done marks there');
select is_empty($$ select 1 from public.event_assignments where user_id = '00000000-0000-0000-0000-0000000000a3' $$,
  'leaving a group removes your assignments there');

-- ===== 5.5 Live-update signals ===================================================
select ok(
  exists (select 1 from realtime.messages where topic = 'group:9000000a-0000-0000-0000-00000000000a' and private),
  'changes in the group send private signals on its topic');
select ok(
  not exists (
    select 1 from realtime.messages
     where topic = 'group:9000000a-0000-0000-0000-00000000000a'
       and (payload::text ilike '%Secret title%' or payload::text ilike '%Books the venue%' or payload::text ilike '%@example.com%')
  ),
  'signals carry no titles, notes or emails');
select ok(
  exists (select 1 from realtime.messages where topic = 'group:9000000a-0000-0000-0000-00000000000a'
           and payload ->> 'table' = 'memberships' and payload ->> 'op' = 'DELETE'),
  'a signal says what kind of thing changed (someone left)');
select ok(
  not exists (select 1 from realtime.messages where topic = 'group:9000000b-0000-0000-0000-00000000000b'
     and inserted_at > now() - interval '1 minute' and payload ->> 'event_id' = 'e000000a-0000-0000-0000-00000000000a'),
  'signals go only to the group that changed');

-- Who may listen. The Realtime server checks the policy with the topic in `realtime.topic`.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select set_config('realtime.topic', 'group:9000000a-0000-0000-0000-00000000000a', true);
select ok(exists (select 1 from realtime.messages where topic = 'group:9000000a-0000-0000-0000-00000000000a'),
  'a member may listen to their group''s channel');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a4", "role": "authenticated"}', true);
select ok(not exists (select 1 from realtime.messages), 'a non-member may not listen to the group''s channel');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a3", "role": "authenticated"}', true);
select ok(not exists (select 1 from realtime.messages), 'a member who left loses access to the channel');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select set_config('realtime.topic', 'group:not-a-uuid'' or 1=1', true);
select ok(not exists (select 1 from realtime.messages), 'a malformed topic matches nothing');
select throws_ok(
  $$ insert into realtime.messages (topic, extension, payload, event, private)
     values ('group:9000000a-0000-0000-0000-00000000000a', 'broadcast', '{}', 'changed', true) $$,
  '42501', null, 'browsers cannot send signals themselves');

reset role;
select ok(not has_function_privilege('anon', 'public.send_nudge(uuid, uuid)', 'execute'),
  'logged-out visitors cannot nudge');

select * from finish();
rollback;
