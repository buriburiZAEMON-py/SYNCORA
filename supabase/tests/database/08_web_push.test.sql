-- Phase 7 web push: saving subscriptions (7.2), push rows next to in-app reminders and the
-- send-time re-check (7.3), per-device on/off and dead-device clean-up (7.4).
begin;
create extension if not exists pgtap with schema extensions;

select plan(38);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000b1', 'alice@example.com', '{"full_name": "Alice"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'bob@example.com', '{"full_name": "Bob"}'),
  ('00000000-0000-0000-0000-0000000000b3', 'done@example.com', '{"full_name": "Done"}'),
  ('00000000-0000-0000-0000-0000000000b4', 'off@example.com', '{"full_name": "Push off"}'),
  ('00000000-0000-0000-0000-0000000000b5', 'none@example.com', '{"full_name": "No device"}'),
  ('00000000-0000-0000-0000-0000000000b6', 'many@example.com', '{"full_name": "Many devices"}');

-- Valid-looking keys: p256dh is 65 bytes (87 base64url chars), auth 16 bytes (22 chars).
create temporary table k (p256dh text, auth text) on commit drop;
insert into k values (repeat('B', 87), repeat('a', 22));
grant select on k to authenticated, service_role;

-- ===== Privileges =================================================================
select ok(has_function_privilege('authenticated', 'public.save_push_subscription(text, text, text, text, text, boolean)', 'execute'),
  'signed-in users can save their own device');
select ok(not has_function_privilege('anon', 'public.save_push_subscription(text, text, text, text, text, boolean)', 'execute'),
  'visitors cannot save devices');
select ok(not has_function_privilege('authenticated', 'public.claim_push_targets(uuid, timestamptz)', 'execute'),
  'signed-in users cannot read push targets (endpoints and keys)');
select ok(not has_function_privilege('authenticated', 'public.record_push_results(uuid[], uuid[], uuid[])', 'execute'),
  'signed-in users cannot record push results');
select ok(has_function_privilege('service_role', 'public.claim_push_targets(uuid, timestamptz)', 'execute'),
  'the server (service role) can send pushes');

-- ===== 7.2 Saving a subscription ====================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000b1", "role": "authenticated"}', true);

select throws_ok(
  $$ insert into public.notification_channels (user_id, endpoint, p256dh, auth)
     values ('00000000-0000-0000-0000-0000000000b1', 'https://push.example/x', (select p256dh from k), (select auth from k)) $$,
  '42501', null, 'devices cannot be inserted directly (only through the checked function)');
select is(public.save_push_subscription('https://push.example/alice-1', (select p256dh from k), (select auth from k), 'Chrome on Windows'),
  'saved', 'turning push on saves this device');
select is(public.save_push_subscription('http://push.example/alice-x', (select p256dh from k), (select auth from k), ''),
  'invalid_input', 'only https push endpoints are accepted');
select is(public.save_push_subscription('https://push.example/alice-x', 'not valid!', (select auth from k), ''),
  'invalid_input', 'malformed keys are rejected');
select is(public.save_push_subscription('https://push.example/alice-x', (select p256dh from k), (select auth from k), repeat('x', 101)),
  'invalid_input', 'device names are limited to 100 characters');
select is(public.save_push_subscription('https://push.example/alice-new', (select p256dh from k), (select auth from k), '', null, false),
  'not_found', 'a background refresh never creates a device (a removed device stays removed)');
select is((select count(*)::int from public.notification_channels where endpoint = 'https://push.example/alice-new'), 0,
  '... nothing was created');
select is(public.save_push_subscription('https://push.example/alice-1', repeat('C', 87), (select auth from k), '', null, false),
  'saved', 'a background refresh updates the keys of an existing device');
select is((select p256dh from public.notification_channels where endpoint = 'https://push.example/alice-1'), repeat('C', 87),
  '... the new keys are stored');
select is(public.save_push_subscription('https://push.example/alice-2', (select p256dh from k), (select auth from k), '', 'https://push.example/alice-1', false),
  'saved', 'when the browser replaces its subscription, the device moves to the new endpoint');
select results_eq($$ select endpoint from public.notification_channels order by endpoint $$,
  $$ values ('https://push.example/alice-2') $$, '... and the old endpoint is gone');

-- Per-device on/off is a plain update of your own row (RLS).
update public.notification_channels set enabled = false where endpoint = 'https://push.example/alice-2';
select is((select enabled from public.notification_channels where endpoint = 'https://push.example/alice-2'), false,
  'a user can turn push off for one of their devices');
select is(public.save_push_subscription('https://push.example/alice-2', (select p256dh from k), (select auth from k), ''),
  'saved', 'pressing "Turn on" again ...');
select is((select enabled from public.notification_channels where endpoint = 'https://push.example/alice-2'), true,
  '... switches it back on');

-- Someone else signs in on the same browser: the subscription now belongs to them.
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000b2", "role": "authenticated"}', true);
select is(public.save_push_subscription('https://push.example/alice-2', (select p256dh from k), (select auth from k), ''),
  'saved', 'a new person turning push on in the same browser takes the subscription over');
select is((select count(*)::int from public.notification_channels where endpoint = 'https://push.example/alice-2'), 1,
  '... it is now theirs');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000b1", "role": "authenticated"}', true);
select is((select count(*)::int from public.notification_channels), 0,
  '... and the previous person no longer has it (their pushes stop going to that browser)');
select is(public.save_push_subscription('https://push.example/alice-2', (select p256dh from k), (select auth from k), '', 'https://push.example/alice-old', false),
  'not_found', 'a refresh cannot take over a subscription that belongs to someone else');

-- Limits.
reset role;
insert into public.notification_channels (user_id, endpoint, p256dh, auth)
select '00000000-0000-0000-0000-0000000000b6', 'https://push.example/many-' || g, repeat('B', 87), repeat('a', 22)
  from generate_series(1, 20) g;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000b6", "role": "authenticated"}', true);
select is(public.save_push_subscription('https://push.example/many-21', (select p256dh from k), (select auth from k), ''),
  'too_many_devices', 'at most 20 devices per person');
select is(
  (select count(*)::int from generate_series(1, 60) g
    where public.save_push_subscription('https://push.example/many-1', (select p256dh from k), (select auth from k), '', null, false) = 'saved'),
  59, 'saving is rate limited (60 per hour; 1 was used above)');

-- ===== 7.3 Delivery: an in-app reminder for everyone, a push for people with push on =====
reset role;
delete from public.notification_channels;
insert into public.notification_channels (id, user_id, endpoint, p256dh, auth, enabled) values
  ('c0000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'https://push.example/a-phone', repeat('B', 87), repeat('a', 22), true),
  ('c0000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b1', 'https://push.example/a-laptop', repeat('B', 87), repeat('a', 22), true),
  ('c0000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2', 'https://push.example/b-phone', repeat('B', 87), repeat('a', 22), true),
  ('c0000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000b3', 'https://push.example/d-phone', repeat('B', 87), repeat('a', 22), true),
  ('c0000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-0000000000b4', 'https://push.example/o-phone', repeat('B', 87), repeat('a', 22), false);
insert into public.groups (id, name, owner_id) values
  ('9000000b-0000-0000-0000-00000000000b', 'Push crew', '00000000-0000-0000-0000-0000000000b1');
insert into public.memberships (group_id, user_id, role)
select '9000000b-0000-0000-0000-00000000000b', u, case when u = '00000000-0000-0000-0000-0000000000b1'::uuid then 'owner' else 'member' end::public.membership_role
  from unnest(array['00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b3',
                    '00000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-0000000000b5']::uuid[]) u;
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e000000b-0000-0000-0000-00000000000b', '9000000b-0000-0000-0000-00000000000b', 'Hand in report', date_trunc('minute', now()) + interval '2 days', '00000000-0000-0000-0000-0000000000b1');
insert into public.reminder_rules (id, event_id, offset_minutes) values
  ('b0000001-0000-0000-0000-000000000001', 'e000000b-0000-0000-0000-00000000000b', 1440),
  ('b0000002-0000-0000-0000-000000000002', 'e000000b-0000-0000-0000-00000000000b', 120),
  ('b0000003-0000-0000-0000-000000000003', 'e000000b-0000-0000-0000-00000000000b', 60);
insert into public.completions (event_id, user_id) values
  ('e000000b-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b3');

create temporary table s (rule_id uuid primary key, send_at timestamptz) on commit drop;
insert into s select r.id, e.deadline_at - make_interval(mins => r.offset_minutes)
  from public.reminder_rules r join public.events e on e.id = r.event_id where e.id = 'e000000b-0000-0000-0000-00000000000b';
grant select on s to service_role;

set local role service_role;
select results_eq(
  $$ select status, delivered, skipped from public.deliver_reminder_slot('e000000b-0000-0000-0000-00000000000b',
       'b0000001-0000-0000-0000-000000000001', (select send_at from s where rule_id = 'b0000001-0000-0000-0000-000000000001')) $$,
  $$ values ('delivered'::text, 4, 1) $$,
  'in-app delivery: 4 members, the one already done is skipped');
select results_eq(
  $$ select user_id, status::text from public.reminders where rule_id = 'b0000001-0000-0000-0000-000000000001' and channel = 'push' order by user_id $$,
  $$ values ('00000000-0000-0000-0000-0000000000b1'::uuid, 'pending'), ('00000000-0000-0000-0000-0000000000b2'::uuid, 'pending'),
            ('00000000-0000-0000-0000-0000000000b4'::uuid, 'pending'), ('00000000-0000-0000-0000-0000000000b5'::uuid, 'pending') $$,
  'everyone who got the in-app reminder has a push waiting (not the person who is done); the in-app claim never marks a push as sent');
select results_eq(
  $$ select delivered from public.deliver_reminder_slot('e000000b-0000-0000-0000-00000000000b',
       'b0000001-0000-0000-0000-000000000001', (select send_at from s where rule_id = 'b0000001-0000-0000-0000-000000000001')) $$,
  $$ values (0) $$, 'a retried delivery adds nothing ...');
select is((select count(*)::int from public.reminders where rule_id = 'b0000001-0000-0000-0000-000000000001' and channel = 'push' and status = 'pending'), 4,
  '... and leaves the pushes waiting for the push step');

-- Bob finishes in the seconds between the two steps.
reset role;
insert into public.completions (event_id, user_id) values ('e000000b-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b2');
set local role service_role;
create temporary table t1 on commit drop as
  select * from public.claim_push_targets('b0000001-0000-0000-0000-000000000001', (select send_at from s where rule_id = 'b0000001-0000-0000-0000-000000000001'));
select results_eq(
  $$ select channel_id, title, body, link from t1 order by channel_id $$,
  $$ values ('c0000000-0000-0000-0000-0000000000a1'::uuid, 'Hand in report', 'Due in 1 day', '/groups/9000000b-0000-0000-0000-00000000000b/events/e000000b-0000-0000-0000-00000000000b'),
            ('c0000000-0000-0000-0000-0000000000a2'::uuid, 'Hand in report', 'Due in 1 day', '/groups/9000000b-0000-0000-0000-00000000000b/events/e000000b-0000-0000-0000-00000000000b') $$,
  'push goes to each of Alice''s devices, with the same title, text and link as her in-app reminder');
select results_eq(
  $$ select user_id, status::text, last_error from public.reminders
      where rule_id = 'b0000001-0000-0000-0000-000000000001' and channel = 'push' and status = 'skipped' order by user_id $$,
  $$ values ('00000000-0000-0000-0000-0000000000b2'::uuid, 'skipped', 'already done'),
            ('00000000-0000-0000-0000-0000000000b4'::uuid, 'skipped', 'push off'),
            ('00000000-0000-0000-0000-0000000000b5'::uuid, 'skipped', 'push off') $$,
  'checked again at push time: done -> no push; push turned off or no device -> no push');

-- The phone accepted it; the laptop's subscription no longer exists (410).
select public.record_push_results(array(select distinct reminder_id from t1),
  '{}', array['c0000000-0000-0000-0000-0000000000a2'::uuid]);
select is((select status::text || ':' || attempt_count from public.reminders
            where rule_id = 'b0000001-0000-0000-0000-000000000001' and channel = 'push' and user_id = '00000000-0000-0000-0000-0000000000b1'),
  'sent:1', 'Alice''s push is marked sent');
select is((select count(*)::int from public.notification_channels where id = 'c0000000-0000-0000-0000-0000000000a2'), 0,
  'a device the push service says is gone (404/410) is removed automatically');
select is_empty($$ select * from public.claim_push_targets('b0000001-0000-0000-0000-000000000001',
  (select send_at from s where rule_id = 'b0000001-0000-0000-0000-000000000001')) $$,
  'exactly once: a retried push step finds nothing left to send');
select public.record_push_results(array(select distinct reminder_id from t1), '{}', '{}');
select is((select attempt_count from public.reminders
            where rule_id = 'b0000001-0000-0000-0000-000000000001' and channel = 'push' and user_id = '00000000-0000-0000-0000-0000000000b1'),
  1, 'recording the same result twice changes nothing');

-- Rule 2: every device of Alice's is gone -> recorded as expired, not as sent.
select public.deliver_reminder_slot('e000000b-0000-0000-0000-00000000000b', 'b0000002-0000-0000-0000-000000000002', (select send_at from s where rule_id = 'b0000002-0000-0000-0000-000000000002'));
create temporary table t2 on commit drop as
  select * from public.claim_push_targets('b0000002-0000-0000-0000-000000000002', (select send_at from s where rule_id = 'b0000002-0000-0000-0000-000000000002'));
select public.record_push_results('{}', array(select distinct reminder_id from t2), '{}');
select is((select status::text || ':' || last_error from public.reminders
            where rule_id = 'b0000002-0000-0000-0000-000000000002' and channel = 'push' and user_id = '00000000-0000-0000-0000-0000000000b1'),
  'skipped:push expired', 'when none of a person''s devices work any more, the push is recorded as expired');

-- 7.4 Rule 3: Alice turns push off on her phone -> no push, but the in-app reminder still arrives.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000b1", "role": "authenticated"}', true);
update public.notification_channels set enabled = false where id = 'c0000000-0000-0000-0000-0000000000a1';
reset role;
set local role service_role;
select public.deliver_reminder_slot('e000000b-0000-0000-0000-00000000000b', 'b0000003-0000-0000-0000-000000000003', (select send_at from s where rule_id = 'b0000003-0000-0000-0000-000000000003'));
select is_empty($$ select * from public.claim_push_targets('b0000003-0000-0000-0000-000000000003',
  (select send_at from s where rule_id = 'b0000003-0000-0000-0000-000000000003')) $$,
  'turning push off stops the push at once');
select is((select count(*)::int from public.notifications n join public.reminders r on r.id = n.reminder_id
            where r.rule_id = 'b0000003-0000-0000-0000-000000000003' and n.user_id = '00000000-0000-0000-0000-0000000000b1'),
  1, '... and the reminder still appears in the in-app list');

select * from finish();
rollback;
