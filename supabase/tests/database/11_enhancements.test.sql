-- Phase 9: templates (category), escalating reminders, snooze, weekly digest.
begin;
create extension if not exists pgtap with schema extensions;

select plan(68);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000f1', 'p9-alice@example.com', '{"full_name": "Alice"}'),
  ('00000000-0000-0000-0000-0000000000f2', 'p9-bob@example.com', '{"full_name": "Bob"}'),
  ('00000000-0000-0000-0000-0000000000f3', 'p9-carol@example.com', '{"full_name": "Carol"}'),
  ('00000000-0000-0000-0000-0000000000f4', 'p9-dave@example.com', '{"full_name": "Dave"}'),
  ('00000000-0000-0000-0000-0000000000f5', 'p9-eve@example.com', '{"full_name": "Eve"}');

-- Alice (owner), Bob and Dave share "Crew"; Carol alone has "Secret"; Eve has no group.
insert into public.groups (id, name, owner_id) values
  ('9000000f-0000-0000-0000-000000000001', 'Crew', '00000000-0000-0000-0000-0000000000f1'),
  ('9000000f-0000-0000-0000-000000000002', 'Secret', '00000000-0000-0000-0000-0000000000f3');
insert into public.memberships (group_id, user_id, role) values
  ('9000000f-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f1', 'owner'),
  ('9000000f-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f2', 'member'),
  ('9000000f-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f4', 'member'),
  ('9000000f-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000f3', 'owner');

-- E2: a deadline in 2 days with one escalated rule (90 min, level 2). Dave already finished.
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e000000f-0000-0000-0000-000000000002', '9000000f-0000-0000-0000-000000000001', 'Pitch deck',
   date_trunc('minute', now()) + interval '2 days', '00000000-0000-0000-0000-0000000000f1');
insert into public.reminder_rules (id, event_id, offset_minutes, escalation_level) values
  ('b000000f-0000-0000-0000-000000000001', 'e000000f-0000-0000-0000-000000000002', 90, 2);
insert into public.completions (event_id, user_id) values
  ('e000000f-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000f4');
insert into public.notification_channels (id, user_id, endpoint, p256dh, auth, enabled) values
  ('c000000f-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f1', 'https://push.example/p9-a', repeat('B', 87), repeat('a', 22), true),
  ('c000000f-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000f2', 'https://push.example/p9-b', repeat('B', 87), repeat('a', 22), true),
  ('c000000f-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000f4', 'https://push.example/p9-d', repeat('B', 87), repeat('a', 22), true);

-- ===== Privileges ======================================================================
select ok(has_function_privilege('authenticated', 'public.snooze_event(uuid, timestamptz)', 'execute'),
  'signed-in users can snooze');
select ok(not has_function_privilege('anon', 'public.snooze_event(uuid, timestamptz)', 'execute'),
  'visitors cannot snooze');
select ok(not has_function_privilege('authenticated', 'public.deliver_snoozed_reminder(uuid, uuid, timestamptz)', 'execute'),
  'only the server delivers snoozed reminders');
select ok(not has_function_privilege('authenticated', 'public.claim_notification_push(uuid)', 'execute'),
  'only the server reads device keys for a notification push');
select ok(not has_function_privilege('authenticated', 'public.deliver_digest(uuid, date)', 'execute'),
  'only the server builds digests');
select ok(not has_function_privilege('authenticated', 'public.due_digest_users(timestamptz)', 'execute'),
  'clients cannot list who gets a digest when');
select ok(not has_column_privilege('authenticated', 'public.profiles', 'digest_day', 'select'),
  'co-members cannot read when someone gets their summary');
select ok(has_column_privilege('authenticated', 'public.profiles', 'digest_hour', 'update'),
  'users can change their own summary settings');

-- ===== 9.2 Escalation rules ==============================================================
select results_eq(
  $$ select offset_minutes, level from public.escalation_schedule() $$,
  $$ values (360, 1::smallint), (180, 1::smallint), (90, 2::smallint), (30, 2::smallint), (10, 3::smallint) $$,
  'the escalation schedule (same as ESCALATION_SCHEDULE in the app)');
select results_eq(
  $$ select offset_minutes, level from public.desired_reminder_rules('{1440,180}', true) order by offset_minutes desc $$,
  $$ values (1440, 0::smallint), (360, 1::smallint), (180, 1::smallint), (90, 2::smallint), (30, 2::smallint), (10, 3::smallint) $$,
  'escalating adds the schedule; a time in both keeps the higher level');
select results_eq(
  $$ select offset_minutes, level from public.desired_reminder_rules('{1440}', false) $$,
  $$ values (1440, 0::smallint) $$,
  'without escalation only the chosen times');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000f1", "role": "authenticated"}', true);
select lives_ok(
  $$ select public.create_event('9000000f-0000-0000-0000-000000000001', 'Hack reg', '', now() + interval '3 days',
       '{1440,120}', 'hackathon', true) $$,
  'a member creates an event from the hackathon template, escalating');
select results_eq(
  $$ select r.offset_minutes, r.escalation_level from public.reminder_rules r
       join public.events e on e.id = r.event_id where e.title = 'Hack reg' order by r.offset_minutes desc $$,
  $$ values (1440, 0::smallint), (360, 1::smallint), (180, 1::smallint), (120, 0::smallint),
            (90, 2::smallint), (30, 2::smallint), (10, 3::smallint) $$,
  '... it gets the chosen reminders plus the escalation ones');
select is((select category from public.events where title = 'Hack reg'), 'hackathon', '... and its type');
select throws_ok(
  $$ select public.create_event('9000000f-0000-0000-0000-000000000001', 'Party', '', now() + interval '3 days',
       '{}', 'party', false) $$,
  '23514', null, 'an unknown type is refused');

create temporary table r1440 on commit drop as
  select r.id from public.reminder_rules r join public.events e on e.id = r.event_id
   where e.title = 'Hack reg' and r.offset_minutes = 1440;
select ok(public.update_event((select id from public.events where title = 'Hack reg'), 'Hack reg', '',
  (select deadline_at from public.events where title = 'Hack reg'), '{1440,120}', 'hackathon', false),
  'turning escalation off ...');
select results_eq(
  $$ select r.offset_minutes, r.escalation_level from public.reminder_rules r
       join public.events e on e.id = r.event_id where e.title = 'Hack reg' order by r.offset_minutes desc $$,
  $$ values (1440, 0::smallint), (120, 0::smallint) $$,
  '... removes the escalation reminders');
select is((select r.id from public.reminder_rules r join public.events e on e.id = r.event_id
            where e.title = 'Hack reg' and r.offset_minutes = 1440), (select id from r1440),
  '... and keeps the unchanged ones (same id, history stays)');
select ok(public.update_event((select id from public.events where title = 'Hack reg'), 'Hack reg', '',
  (select deadline_at from public.events where title = 'Hack reg'), '{1440,120}', 'hackathon', true),
  'turning it back on');

reset role;
set local role service_role;
select is(
  (select offsets from public.calendar_feed_events('00000000-0000-0000-0000-0000000000f1') where title = 'Hack reg'),
  '{1440,120}'::integer[],
  'calendars only get alarms for the chosen times, not the escalation ones');
reset role;

select ok(public.escalation_note(0::smallint) is null, 'normal reminders get no extra note');
select is(public.escalation_note(3::smallint), 'Last call: you haven''t marked this done', 'the last level says so');

-- ===== 9.3 Snooze ==========================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000f3", "role": "authenticated"}', true);
select is(public.snooze_event('e000000f-0000-0000-0000-000000000002', now() + interval '1 hour'), 'not_found',
  'people outside the group cannot snooze its events');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000f4", "role": "authenticated"}', true);
select is(public.snooze_event('e000000f-0000-0000-0000-000000000002', now() + interval '1 hour'), 'already_done',
  'nothing to snooze once you have finished');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000f2", "role": "authenticated"}', true);
select is(public.snooze_event('e000000f-0000-0000-0000-000000000002', now() + interval '30 seconds'), 'invalid_time',
  'a snooze must be at least a minute');
select is(public.snooze_event('e000000f-0000-0000-0000-000000000002',
  (select deadline_at from public.events where id = 'e000000f-0000-0000-0000-000000000002')), 'invalid_time',
  'a snooze must end before the deadline');
select is(public.snooze_event('e000000f-0000-0000-0000-000000000002', now() + interval '9 days'), 'invalid_time',
  'a snooze is at most 8 days');
select is(public.snooze_event('e000000f-0000-0000-0000-000000000002',
  (select deadline_at - interval '60 minutes' from public.events where id = 'e000000f-0000-0000-0000-000000000002')), 'snoozed',
  'Bob snoozes until an hour before the deadline');
select throws_ok(
  $$ insert into public.snoozes (user_id, event_id, until)
     values ('00000000-0000-0000-0000-0000000000f2', 'e000000f-0000-0000-0000-000000000002', now() + interval '1 day') $$,
  '42501', null, 'snoozes cannot be written directly (only through the checked function)');
select throws_ok(
  $$ update public.snoozes set until = now() + interval '7 days' $$,
  '42501', null, '... nor changed directly');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000f1", "role": "authenticated"}', true);
select is((select count(*)::int from public.snoozes), 0, 'others cannot see Bob''s snooze');

-- Delivery of the escalated 90-minute reminder.
reset role;
set local role service_role;
select results_eq(
  $$ select status, delivered, skipped from public.deliver_reminder_slot('e000000f-0000-0000-0000-000000000002',
       'b000000f-0000-0000-0000-000000000001',
       (select deadline_at - interval '90 minutes' from public.events where id = 'e000000f-0000-0000-0000-000000000002')) $$,
  $$ values ('delivered'::text, 1, 2) $$,
  'reminder time: Alice gets it; Dave (done) and Bob (snoozed past it) are skipped');
select is(
  (select last_error from public.reminders where rule_id = 'b000000f-0000-0000-0000-000000000001'
     and user_id = '00000000-0000-0000-0000-0000000000f2' and channel = 'in_app'),
  'snoozed', '... Bob''s is marked as snoozed');
select ok(
  (select body from public.notifications where user_id = '00000000-0000-0000-0000-0000000000f1'
     and event_id = 'e000000f-0000-0000-0000-000000000002') like '% · Still not done: please finish it soon',
  'an escalated reminder says it is urgent');
select results_eq(
  $$ select urgent from public.claim_push_targets('b000000f-0000-0000-0000-000000000001',
       (select deadline_at - interval '90 minutes' from public.events where id = 'e000000f-0000-0000-0000-000000000002')) $$,
  $$ values (true) $$,
  'its push is marked urgent (stays on screen)');

-- Bob's one snoozed reminder.
select is(
  (select status from public.deliver_snoozed_reminder('00000000-0000-0000-0000-0000000000f2',
     'e000000f-0000-0000-0000-000000000002', now() + interval '5 hours')),
  'replaced', 'a run for an older snooze time delivers nothing');
select is(
  (select status from public.deliver_snoozed_reminder('00000000-0000-0000-0000-0000000000f2',
     'e000000f-0000-0000-0000-000000000002',
     (select deadline_at - interval '60 minutes' from public.events where id = 'e000000f-0000-0000-0000-000000000002'))),
  'delivered', 'at the snooze time Bob gets one reminder');
select is(
  (select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-0000000000f2'
     and body like 'Snoozed reminder · %' and push_status = 'pending' and link like '/groups/%/events/%'),
  1, '... in the app, with its push waiting');
select is(
  (select status from public.deliver_snoozed_reminder('00000000-0000-0000-0000-0000000000f2',
     'e000000f-0000-0000-0000-000000000002',
     (select deadline_at - interval '60 minutes' from public.events where id = 'e000000f-0000-0000-0000-000000000002'))),
  'replaced', 'a retried run does not deliver it twice');

create temporary table bn on commit drop as
  select id from public.notifications where user_id = '00000000-0000-0000-0000-0000000000f2' and body like 'Snoozed reminder%';
select results_eq(
  $$ select channel_id, title from public.claim_notification_push((select id from bn)) $$,
  $$ values ('c000000f-0000-0000-0000-000000000002'::uuid, 'Pitch deck'::text) $$,
  'its push goes to Bob''s device only');
select public.record_notification_push((select id from bn), 'retry', '{}');
select is((select push_status from public.notifications where id = (select id from bn)), 'pending',
  'a failed attempt leaves it waiting for the retry');
select public.record_notification_push((select id from bn), 'sent', '{}');
select results_eq(
  $$ select push_status, push_attempts from public.notifications where id = (select id from bn) $$,
  $$ values ('sent'::text, 1) $$, 'once sent it is recorded');
select is((select count(*)::int from public.claim_notification_push((select id from bn))), 0,
  '... and never sent again');

select results_eq(
  $$ select public.time_left_label(x) from unnest(array[4319, 1500, 330, 60, 45]) x $$,
  $$ values ('Due in 2 days 23 hours'), ('Due in 1 day 1 hour'), ('Due in 5 hours 30 minutes'), ('Due in 1 hour'), ('Due in 45 minutes') $$,
  'snoozed reminders say how long is left in plain words');
select ok(not has_function_privilege('authenticated', 'public.time_left_label(integer)', 'execute'),
  'internal helper: not callable by clients');

-- A snoozed reminder for someone who finished in the meantime is not delivered.
reset role;
insert into public.snoozes (user_id, event_id, until) values
  ('00000000-0000-0000-0000-0000000000f1', 'e000000f-0000-0000-0000-000000000002', now() + interval '2 hours');
insert into public.completions (event_id, user_id) values
  ('e000000f-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000f1');
set local role service_role;
select is(
  (select status from public.deliver_snoozed_reminder('00000000-0000-0000-0000-0000000000f1',
     'e000000f-0000-0000-0000-000000000002', now() + interval '2 hours')),
  'already_done', 'finished in the meantime: no snoozed reminder');

-- A queued push for something already finished is skipped, not sent.
reset role;
insert into public.notifications (id, user_id, kind, event_id, title, body, link, push_status) values
  ('a000000f-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000f4', 'reminder',
   'e000000f-0000-0000-0000-000000000002', 'Pitch deck', 'x', '/groups', 'pending');
set local role service_role;
select is((select count(*)::int from public.claim_notification_push('a000000f-0000-0000-0000-000000000004')), 0,
  'no push for a reminder the person has finished ...');
select is((select push_status from public.notifications where id = 'a000000f-0000-0000-0000-000000000004'), 'skipped',
  '... it is marked skipped');

-- Cancelling and the rate limit.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000f2", "role": "authenticated"}', true);
delete from public.snoozes where event_id = 'e000000f-0000-0000-0000-000000000002';
select is((select count(*)::int from public.snoozes), 0, 'Bob cancels his snooze');
select is(
  (select count(*)::int from generate_series(1, 30) g
    where public.snooze_event('e000000f-0000-0000-0000-000000000002',
      (select deadline_at - make_interval(mins => 60 + g) from public.events where id = 'e000000f-0000-0000-0000-000000000002')) = 'rate_limited'),
  1, 'snoozing is rate limited (30 per hour; 1 was used above)');

-- ===== 9.4 Weekly digest ===================================================================
reset role;
update public.profiles set timezone = 'Asia/Kolkata', digest_enabled = true, digest_day = 1, digest_hour = 9
 where id = '00000000-0000-0000-0000-0000000000f1';
update public.profiles set timezone = 'UTC', digest_enabled = true, digest_day = 1, digest_hour = 9
 where id = '00000000-0000-0000-0000-0000000000f2';
update public.profiles set digest_enabled = true where id = '00000000-0000-0000-0000-0000000000f5';

select throws_ok(
  $$ update public.profiles set digest_hour = 23 where id = '00000000-0000-0000-0000-0000000000f1' $$,
  '23514', null, 'summary hours are 6 AM to 10 PM only');

set local role service_role;
-- 2026-12-07 is a Monday. 03:30 UTC = 09:00 in Kolkata.
select results_eq(
  $$ select user_id, local_date from public.due_digest_users('2026-12-07 03:30+00')
      where user_id::text like '00000000-0000-0000-0000-0000000000f%' order by user_id $$,
  $$ values ('00000000-0000-0000-0000-0000000000f1'::uuid, '2026-12-07'::date) $$,
  'Monday 9 AM in Kolkata: Alice is due (Bob is not yet: it is 3 AM for him)');
select results_eq(
  $$ select user_id from public.due_digest_users('2026-12-07 09:10+00')
      where user_id::text like '00000000-0000-0000-0000-0000000000f%' order by user_id $$,
  $$ values ('00000000-0000-0000-0000-0000000000f2'::uuid), ('00000000-0000-0000-0000-0000000000f5'::uuid) $$,
  'Monday 9 AM UTC: Bob and Eve (default: Monday 9 AM) are due, Alice is not');
select is(
  (select count(*)::int from public.due_digest_users('2026-12-06 03:30+00')
    where user_id::text like '00000000-0000-0000-0000-0000000000f%'), 0,
  'other days: nobody');

-- Alice's week: Hack reg (+3d), plus these. Pitch deck is done; +10d is too far; Carol's is not hers.
reset role;
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e000000f-0000-0000-0000-000000000003', '9000000f-0000-0000-0000-000000000001', 'Read ch 1', now() + interval '1 day', '00000000-0000-0000-0000-0000000000f1'),
  ('e000000f-0000-0000-0000-000000000004', '9000000f-0000-0000-0000-000000000001', 'Lab report', now() + interval '4 days', '00000000-0000-0000-0000-0000000000f1'),
  ('e000000f-0000-0000-0000-000000000005', '9000000f-0000-0000-0000-000000000001', 'Quiz prep', now() + interval '6 days', '00000000-0000-0000-0000-0000000000f1'),
  ('e000000f-0000-0000-0000-000000000006', '9000000f-0000-0000-0000-000000000001', 'Far away', now() + interval '10 days', '00000000-0000-0000-0000-0000000000f1'),
  ('e000000f-0000-0000-0000-000000000007', '9000000f-0000-0000-0000-000000000002', 'Carol secret', now() + interval '2 days', '00000000-0000-0000-0000-0000000000f3');

set local role service_role;
select results_eq(
  $$ select status, deadlines from public.deliver_digest('00000000-0000-0000-0000-0000000000f1', '2026-12-07') $$,
  $$ values ('delivered'::text, 4) $$,
  'Alice''s digest: her 4 unfinished deadlines in the next 7 days');
create temporary table dn on commit drop as
  select id, title, body, push_status from public.notifications
   where user_id = '00000000-0000-0000-0000-0000000000f1' and kind = 'digest';
grant select on dn to service_role;
select results_eq(
  $$ select title, push_status from dn $$,
  $$ values ('Your week: 4 deadlines'::text, 'pending'::text) $$,
  '... one notification, its push waiting');
select ok(
  (select body from dn) like 'Read ch 1 (' || to_char((now() + interval '1 day') at time zone 'Asia/Kolkata', 'Dy HH24:MI') || '), Hack reg (%',
  '... soonest first, times in her own timezone');
select ok((select body from dn) like '% and 1 more', '... the top 3, then how many more');
select ok((select body from dn) not like '%Carol secret%' and (select body from dn) not like '%Pitch deck%'
          and (select body from dn) not like '%Far away%',
  '... never other groups'' events, finished ones or ones further away');
select is((select status from public.deliver_digest('00000000-0000-0000-0000-0000000000f1', '2026-12-07')),
  'already_sent', 'a retried run never sends a second digest');
select is(
  (select count(*)::int from public.due_digest_users('2026-12-07 03:30+00')
    where user_id = '00000000-0000-0000-0000-0000000000f1'), 0,
  '... and the hourly check no longer lists her today');
select is((select status from public.deliver_digest('00000000-0000-0000-0000-0000000000f4', '2026-12-07')),
  'disabled', 'no digest for people who did not turn it on');
select is((select status from public.deliver_digest('00000000-0000-0000-0000-0000000000f5', '2026-12-07')),
  'empty', 'nothing due: no digest ...');
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-0000000000f5'), 0,
  '... and no empty notification');

-- ===== Own settings and RLS ================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000f1", "role": "authenticated"}', true);
update public.profiles set digest_hour = 18 where id = '00000000-0000-0000-0000-0000000000f1';
select results_eq(
  $$ select digest_enabled, digest_day, digest_hour, timezone from public.my_digest_settings() $$,
  $$ values (true, 1::smallint, 18::smallint, 'Asia/Kolkata'::text) $$,
  'Alice changes and reads her own summary settings');
update public.profiles set digest_hour = 20 where id = '00000000-0000-0000-0000-0000000000f2';
select throws_ok(
  $$ select digest_day from public.profiles $$,
  '42501', null, 'the summary columns cannot be read through profiles');
select throws_ok(
  $$ insert into public.digests (user_id, local_date) values ('00000000-0000-0000-0000-0000000000f1', '2026-12-14') $$,
  '42501', null, 'digest records cannot be written by clients');
reset role;
select is((select digest_hour from public.profiles where id = '00000000-0000-0000-0000-0000000000f2'), 9::smallint,
  'nobody can change someone else''s summary settings');

select * from finish();
rollback;
