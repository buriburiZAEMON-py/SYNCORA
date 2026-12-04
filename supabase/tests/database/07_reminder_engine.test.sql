-- Phase 6 reminder engine: planning (25-day window, no double scheduling), delivery with the
-- send-time re-check (6.3), in-app notifications (6.4), exactly-once + retry (6.5) and
-- rescheduling (6.6). Parallel duplicate deliveries: tests/integration/reminder-delivery.test.ts.
begin;
create extension if not exists pgtap with schema extensions;

select plan(38);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'o@example.com', '{"full_name": "Owner"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'm@example.com', '{"full_name": "Member"}'),
  ('00000000-0000-0000-0000-0000000000a3', 'd@example.com', '{"full_name": "Done"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'l@example.com', '{"full_name": "Late joiner"}');
insert into public.groups (id, name, owner_id) values
  ('9000000a-0000-0000-0000-00000000000a', 'G', '00000000-0000-0000-0000-0000000000a1');
insert into public.memberships (group_id, user_id, role) values
  ('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'member');

-- SOON: deadline in 3 days, rules 1 day (due in 2 days) + 1 week (already passed).
-- FAR: deadline in 60 days, rule 1 day (due in 59 days: outside the 25-day window).
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e000000a-0000-0000-0000-00000000000a', '9000000a-0000-0000-0000-00000000000a', 'Submit project', date_trunc('minute', now()) + interval '3 days', '00000000-0000-0000-0000-0000000000a1'),
  ('e000000f-0000-0000-0000-00000000000f', '9000000a-0000-0000-0000-00000000000a', 'Far away', date_trunc('minute', now()) + interval '60 days', '00000000-0000-0000-0000-0000000000a1');
insert into public.reminder_rules (id, event_id, offset_minutes) values
  ('a000000a-0000-0000-0000-00000000000a', 'e000000a-0000-0000-0000-00000000000a', 1440),
  ('a000000b-0000-0000-0000-00000000000b', 'e000000a-0000-0000-0000-00000000000a', 10080),
  ('a000000f-0000-0000-0000-00000000000f', 'e000000f-0000-0000-0000-00000000000f', 1440);
insert into public.completions (event_id, user_id) values
  ('e000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3');

create temporary table slot (k text primary key, rule_id uuid, send_at timestamptz) on commit drop;
grant all on slot to service_role, authenticated;

-- ===== Only the server may run the engine ==========================================
select ok(not has_function_privilege('authenticated', 'public.due_reminder_slots(uuid, integer)', 'execute'),
  'signed-in users cannot plan reminders');
select ok(not has_function_privilege('authenticated', 'public.mark_reminder_slots_scheduled(uuid[], timestamptz[])', 'execute'),
  'signed-in users cannot mark reminders as scheduled');
select ok(not has_function_privilege('authenticated', 'public.deliver_reminder_slot(uuid, uuid, timestamptz)', 'execute'),
  'signed-in users cannot deliver reminders');
select ok(not has_function_privilege('anon', 'public.fail_reminder_slot(uuid, timestamptz, text)', 'execute'),
  'visitors cannot touch reminder state');
select ok(has_function_privilege('service_role', 'public.deliver_reminder_slot(uuid, uuid, timestamptz)', 'execute'),
  'the server (service role) can deliver');

set local role service_role;

-- ===== 6.2 Planning ===============================================================
insert into slot select 'soon', rule_id, send_at from public.due_reminder_slots('e000000a-0000-0000-0000-00000000000a', 25 * 86400);
-- Inngest started the run, so the planner records it:
select public.mark_reminder_slots_scheduled(array(select rule_id from slot where k = 'soon'), array(select send_at from slot where k = 'soon'));
select results_eq(
  $$ select rule_id, send_at from slot $$,
  $$ values ('a000000a-0000-0000-0000-00000000000a'::uuid, date_trunc('minute', now()) + interval '2 days') $$,
  'a new event schedules its 1-day reminder at deadline minus 1 day (UTC); the passed 1-week one is skipped');
select is_empty($$ select * from public.due_reminder_slots(null, 25 * 86400) where event_id = 'e000000a-0000-0000-0000-00000000000a' $$,
  'the daily planner does not schedule it a second time');
select is_empty($$ select * from public.due_reminder_slots('e000000f-0000-0000-0000-00000000000f', 25 * 86400) $$,
  'a reminder 59 days away is not scheduled yet (outside the 25-day window)');
select is((select scheduled_send_at from public.reminder_rules where id = 'a000000f-0000-0000-0000-00000000000f'), null,
  '... and is left for the daily planner');
-- Time passes: the far deadline is now 20 days away (moved as the system to simulate it).
reset role;
update public.events set deadline_at = date_trunc('minute', now()) + interval '20 days' where id = 'e000000f-0000-0000-0000-00000000000f';
set local role service_role;
select results_eq(
  $$ select rule_id from public.due_reminder_slots(null, 25 * 86400) where event_id in ('e000000a-0000-0000-0000-00000000000a', 'e000000f-0000-0000-0000-00000000000f') $$,
  $$ values ('a000000f-0000-0000-0000-00000000000f'::uuid) $$,
  'once inside the window, the daily planner picks it up');
select throws_ok($$ select * from public.due_reminder_slots(null, 31 * 86400) $$, '22023', null,
  'a run can never be planned beyond the 30-day free-tier limit');

-- ===== 6.3 + 6.4 Delivery with re-check ==============================================
select results_eq(
  $$ select status, delivered, skipped from public.deliver_reminder_slot('e000000a-0000-0000-0000-00000000000a',
       (select rule_id from slot where k = 'soon'), (select send_at from slot where k = 'soon')) $$,
  $$ values ('delivered'::text, 2, 1) $$,
  'delivers to the 2 pending members and skips the one already done');
select results_eq(
  $$ select user_id::text, title, body, link from public.notifications where event_id = 'e000000a-0000-0000-0000-00000000000a' order by user_id $$,
  $$ values ('00000000-0000-0000-0000-0000000000a1', 'Submit project', 'Due in 1 day', '/groups/9000000a-0000-0000-0000-00000000000a/events/e000000a-0000-0000-0000-00000000000a'),
            ('00000000-0000-0000-0000-0000000000a2', 'Submit project', 'Due in 1 day', '/groups/9000000a-0000-0000-0000-00000000000a/events/e000000a-0000-0000-0000-00000000000a') $$,
  'in-app notifications have the event title, how far away it is, and an in-app link');
select results_eq(
  $$ select user_id::text, status::text, attempt_count, (sent_at is not null) from public.reminders
      where rule_id = 'a000000a-0000-0000-0000-00000000000a' and channel = 'in_app' order by user_id $$,
  $$ values ('00000000-0000-0000-0000-0000000000a1', 'sent', 1, true),
            ('00000000-0000-0000-0000-0000000000a2', 'sent', 1, true),
            ('00000000-0000-0000-0000-0000000000a3', 'skipped', 0, false) $$,
  'every reminder is tracked: sent (with time and attempt count) or skipped');
select is((select last_error from public.reminders where user_id = '00000000-0000-0000-0000-0000000000a3'), 'already done',
  'the skip reason is recorded');

-- ===== 6.5 Exactly once ================================================================
select results_eq(
  $$ select status, delivered from public.deliver_reminder_slot('e000000a-0000-0000-0000-00000000000a',
       (select rule_id from slot where k = 'soon'), (select send_at from slot where k = 'soon')) $$,
  $$ values ('delivered'::text, 0) $$,
  'running the same delivery again (a retry) delivers nothing new');
select is((select count(*)::int from public.notifications where event_id = 'e000000a-0000-0000-0000-00000000000a'), 2, 'still exactly one notification per person');

-- A late joiner is included the next time; a failed row is retried exactly once.
reset role;
insert into public.memberships (group_id, user_id, role) values
  ('9000000a-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a4', 'member');
insert into public.reminder_rules (id, event_id, offset_minutes) values
  ('a000000c-0000-0000-0000-00000000000c', 'e000000a-0000-0000-0000-00000000000a', 120);
set local role service_role;
insert into slot select 'two_hours', rule_id, send_at from public.due_reminder_slots(null, 25 * 86400) where rule_id = 'a000000c-0000-0000-0000-00000000000c';
-- Simulate a first attempt that created rows and then failed for good.
reset role;
insert into public.reminders (event_id, user_id, rule_id, send_at, channel)
select 'e000000a-0000-0000-0000-00000000000a', m.user_id, s.rule_id, s.send_at, 'in_app'
  from public.memberships m, slot s where s.k = 'two_hours' and m.group_id = '9000000a-0000-0000-0000-00000000000a';
set local role service_role;
select is(public.fail_reminder_slot((select rule_id from slot where k = 'two_hours'), (select send_at from slot where k = 'two_hours'), 'push service timeout'),
  4, 'after the retries run out, the pending reminders are marked failed');
select results_eq(
  $$ select distinct status::text, last_error from public.reminders where rule_id = 'a000000c-0000-0000-0000-00000000000c' $$,
  $$ values ('failed'::text, 'push service timeout'::text) $$, 'failure and reason are recorded');
select results_eq(
  $$ select delivered, skipped from public.deliver_reminder_slot('e000000a-0000-0000-0000-00000000000a',
       (select rule_id from slot where k = 'two_hours'), (select send_at from slot where k = 'two_hours')) $$,
  $$ values (3, 1) $$, 'a later retry delivers the failed ones (incl. the late joiner), still skipping the done member');
select is((select count(*)::int from public.notifications where reminder_id in (select id from public.reminders where rule_id = 'a000000c-0000-0000-0000-00000000000c')),
  3, 'forced failure then retry = exactly one notification each');
select is((select max(attempt_count) from public.reminders where rule_id = 'a000000c-0000-0000-0000-00000000000c'), 2,
  'attempt count shows the failed try and the successful one');

-- ===== 6.6 Rebuild on change ============================================================
reset role;
update public.events set deadline_at = deadline_at + interval '1 day' where id = 'e000000a-0000-0000-0000-00000000000a';
set local role service_role;
select results_eq(
  $$ select status from public.deliver_reminder_slot('e000000a-0000-0000-0000-00000000000a',
       'a000000a-0000-0000-0000-00000000000a', (select send_at from slot where k = 'soon') + interval '0 seconds') $$,
  $$ values ('stale'::text) $$,
  'an old run for the previous deadline delivers nothing (send-time re-check)');
insert into slot select 'moved', rule_id, send_at from public.due_reminder_slots('e000000a-0000-0000-0000-00000000000a', 25 * 86400) where rule_id = 'a000000a-0000-0000-0000-00000000000a';
select is((select send_at from slot where k = 'moved'), (select send_at from slot where k = 'soon') + interval '1 day',
  're-planning schedules the 1-day reminder at the new time');
select results_eq(
  $$ select delivered from public.deliver_reminder_slot('e000000a-0000-0000-0000-00000000000a',
       (select rule_id from slot where k = 'moved'), (select send_at from slot where k = 'moved')) $$,
  $$ values (3) $$, 'the new schedule fires (a rescheduled reminder is a new reminder)');
select is((select count(*)::int from public.reminders where rule_id = 'a000000a-0000-0000-0000-00000000000a' and status = 'sent'), 5,
  'the old delivery stays as history next to the new one');

-- Event plan reset: re-planning the event re-claims rules even if send_at is unchanged.
select is((select count(*)::int from public.due_reminder_slots('e000000a-0000-0000-0000-00000000000a', 25 * 86400)), 2,
  'an event change re-plans all its rules in the window (old runs were cancelled)');

-- Rule removed / event deleted after scheduling.
reset role;
delete from public.reminder_rules where id = 'a000000c-0000-0000-0000-00000000000c';
set local role service_role;
select results_eq(
  $$ select status from public.deliver_reminder_slot('e000000a-0000-0000-0000-00000000000a',
       'a000000c-0000-0000-0000-00000000000c', (select send_at from slot where k = 'two_hours')) $$,
  $$ values ('rule_gone'::text) $$, 'a removed reminder rule sends nothing');
reset role;
delete from public.events where id = 'e000000f-0000-0000-0000-00000000000f';
set local role service_role;
select results_eq(
  $$ select status, delivered from public.deliver_reminder_slot('e000000f-0000-0000-0000-00000000000f',
       'a000000f-0000-0000-0000-00000000000f', now() + interval '19 days') $$,
  $$ values ('event_gone'::text, 0) $$, 'a deleted event sends nothing');

-- ===== Notifications: users read and mark their own only =================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a2", "role": "authenticated"}', true);
select ok((select count(*) from public.notifications) > 0 and not exists (select 1 from public.notifications where user_id <> '00000000-0000-0000-0000-0000000000a2'),
  'a user sees only their own notifications');
select lives_ok($$ update public.notifications set read_at = now() $$, 'a user can mark their notifications read');
select throws_ok($$ update public.notifications set title = 'changed' $$, '42501', null,
  'a user cannot rewrite a notification');
select throws_ok(
  $$ insert into public.notifications (user_id, kind, title) values ('00000000-0000-0000-0000-0000000000a2', 'reminder', 'fake') $$,
  '42501', null, 'users cannot create notifications');
select throws_ok($$ update public.reminders set status = 'pending' $$, '42501', null,
  'users cannot change reminder state');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select is_empty($$ select 1 from public.notifications where user_id = '00000000-0000-0000-0000-0000000000a2' $$,
  'nobody can read someone else''s notifications');
select throws_ok($$ select * from public.deliver_reminder_slot(gen_random_uuid(), gen_random_uuid(), now()) $$, '42501', null,
  'a signed-in user cannot trigger a delivery');
select throws_ok($$ update public.reminder_rules set scheduled_send_at = null $$, '42501', null,
  'users cannot touch the planner''s schedule marker');

reset role;
select throws_ok(
  $$ insert into public.notifications (user_id, kind, title, link) values ('00000000-0000-0000-0000-0000000000a2', 'reminder', 'x', 'https://evil.example') $$,
  '23514', null, 'notification links must be in-app paths');

select * from finish();
rollback;
