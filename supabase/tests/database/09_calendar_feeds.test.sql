-- Phase 8 calendar sync: SEQUENCE on edits (8.1), private feed links stored as hashes,
-- only the owner's groups in the feed, revoke/regenerate and rate limits (8.2).
begin;
create extension if not exists pgtap with schema extensions;

select plan(38);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'cal-alice@example.com', '{"full_name": "Alice"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'cal-bob@example.com', '{"full_name": "Bob"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'cal-carol@example.com', '{"full_name": "Carol"}');

-- Alice and Bob share "Study"; Carol alone has "Secret".
insert into public.groups (id, name, owner_id) values
  ('9000000c-0000-0000-0000-000000000001', 'Study', '00000000-0000-0000-0000-0000000000c1'),
  ('9000000c-0000-0000-0000-000000000002', 'Secret', '00000000-0000-0000-0000-0000000000c3');
insert into public.memberships (group_id, user_id, role) values
  ('9000000c-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'owner'),
  ('9000000c-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c2', 'member'),
  ('9000000c-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c3', 'owner');
insert into public.events (id, group_id, title, deadline_at, created_by, ics_sequence) values
  ('e000000c-0000-0000-0000-000000000001', '9000000c-0000-0000-0000-000000000001', 'Essay', now() + interval '3 days', '00000000-0000-0000-0000-0000000000c1', 99),
  ('e000000c-0000-0000-0000-000000000002', '9000000c-0000-0000-0000-000000000001', 'Quiz', now() - interval '10 days', '00000000-0000-0000-0000-0000000000c1', 0),
  ('e000000c-0000-0000-0000-000000000003', '9000000c-0000-0000-0000-000000000001', 'Old exam', now() - interval '40 days', '00000000-0000-0000-0000-0000000000c1', 0),
  ('e000000c-0000-0000-0000-000000000004', '9000000c-0000-0000-0000-000000000002', 'Carol private', now() + interval '1 day', '00000000-0000-0000-0000-0000000000c3', 0);
insert into public.reminder_rules (event_id, offset_minutes) values
  ('e000000c-0000-0000-0000-000000000001', 60),
  ('e000000c-0000-0000-0000-000000000001', 1440);
insert into public.completions (event_id, user_id) values
  ('e000000c-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1');

-- ===== Privileges ===================================================================
select ok(has_function_privilege('authenticated', 'public.create_calendar_feed(text)', 'execute'),
  'signed-in users can create their feed link');
select ok(not has_function_privilege('anon', 'public.create_calendar_feed(text)', 'execute'),
  'visitors cannot create feed links');
select ok(not has_function_privilege('authenticated', 'public.open_calendar_feed(text, text)', 'execute'),
  'signed-in users cannot look feeds up by token (only the server can)');
select ok(not has_function_privilege('anon', 'public.calendar_feed_events(uuid)', 'execute'),
  'visitors cannot read anyone''s feed events directly');
select ok(not has_function_privilege('authenticated', 'public.calendar_feed_events(uuid)', 'execute'),
  'signed-in users cannot read another user''s feed events by user id');
select ok(not has_column_privilege('authenticated', 'public.calendar_feeds', 'token_hash', 'select'),
  'the token hash is not readable by clients');

-- ===== 8.1 SEQUENCE ===================================================================
select is((select ics_sequence from public.events where id = 'e000000c-0000-0000-0000-000000000001'), 0,
  'a new event starts at SEQUENCE 0 (whatever was sent)');
update public.events set title = 'Essay draft' where id = 'e000000c-0000-0000-0000-000000000001';
select is((select ics_sequence from public.events where id = 'e000000c-0000-0000-0000-000000000001'), 1,
  'an edit raises SEQUENCE, so calendars replace the old version');
update public.events set ics_sequence = 500 where id = 'e000000c-0000-0000-0000-000000000001';
select is((select ics_sequence from public.events where id = 'e000000c-0000-0000-0000-000000000001'), 2,
  'SEQUENCE cannot be set to an arbitrary value (it only goes up by one)');

-- ===== 8.2 Creating a feed link ===========================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000c1", "role": "authenticated"}', true);

select throws_ok(
  $$ insert into public.calendar_feeds (user_id, token_hash) values ('00000000-0000-0000-0000-0000000000c1', repeat('a', 64)) $$,
  '42501', null, 'feed links cannot be inserted directly');
select is(public.create_calendar_feed('not-a-hash'), 'invalid_input', 'only a SHA-256 hash is accepted');
select is(public.create_calendar_feed(repeat('a', 64)), 'created', 'a user creates their feed link');
select is((select count(*)::int from public.calendar_feeds where revoked_at is null), 1, '... it is active');
select is(public.create_calendar_feed(repeat('b', 64)), 'created', 'getting a new link ...');
select is((select count(*)::int from public.calendar_feeds where revoked_at is null), 1,
  '... still leaves exactly one active link');
select throws_ok(
  $$ update public.calendar_feeds set revoked_at = null $$,
  '42501', null, 'feed rows cannot be changed directly');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000c2", "role": "authenticated"}', true);
select is((select count(*)::int from public.calendar_feeds), 0, 'another user cannot see Alice''s feed link');
select is(public.revoke_calendar_feed(), 'not_found', '... and cannot turn it off (only their own)');
select is(public.create_calendar_feed(repeat('c', 64)), 'created', 'Bob creates his own link');

-- ===== Opening the feed (what calendar apps call) =============================================
reset role;
set local role service_role;
select results_eq(
  $$ select status, user_id from public.open_calendar_feed(repeat('b', 64), repeat('1', 32)) $$,
  $$ values ('ok'::text, '00000000-0000-0000-0000-0000000000c1'::uuid) $$,
  'the current link opens Alice''s feed');
select is((select status from public.open_calendar_feed(repeat('a', 64), repeat('1', 32))), 'not_found',
  'the replaced link no longer works');
select is((select status from public.open_calendar_feed(repeat('f', 64), repeat('1', 32))), 'not_found',
  'an unknown link gets the same answer');
select is((select status from public.open_calendar_feed('', repeat('1', 32))), 'not_found',
  'a malformed link gets the same answer');
select is((select status from public.open_calendar_feed(repeat('b', 64), 'raw-ip-1.2.3.4')), 'not_found',
  'the caller key must be a hash, never a raw IP');
reset role;
select isnt((select last_used_at from public.calendar_feeds where token_hash = repeat('b', 64)), null,
  'opening the feed records when a calendar last checked it');

-- ===== Feed content =========================================================================
set local role service_role;
select results_eq(
  $$ select title, offsets, done from public.calendar_feed_events('00000000-0000-0000-0000-0000000000c1') $$,
  $$ values ('Quiz'::text, '{}'::integer[], true), ('Essay draft'::text, '{1440,60}'::integer[], false) $$,
  'the feed has the user''s group deadlines (recent past and future), alarms and done state');
select is(
  (select count(*)::int from public.calendar_feed_events('00000000-0000-0000-0000-0000000000c1') where title = 'Carol private'), 0,
  'events of groups the user is not in are never in their feed');
select is(
  (select count(*)::int from public.calendar_feed_events('00000000-0000-0000-0000-0000000000c1') where title = 'Old exam'), 0,
  'deadlines more than 30 days past are left out');
select is(
  (select done from public.calendar_feed_events('00000000-0000-0000-0000-0000000000c2') where title = 'Quiz'), false,
  'the done state is per person (Bob has not finished the quiz)');

reset role;
delete from public.memberships where group_id = '9000000c-0000-0000-0000-000000000001' and user_id = '00000000-0000-0000-0000-0000000000c2';
set local role service_role;
select is((select count(*)::int from public.calendar_feed_events('00000000-0000-0000-0000-0000000000c2')), 0,
  'after leaving a group, its deadlines disappear from the feed');

-- ===== Turning the link off ===================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000c1", "role": "authenticated"}', true);
select is(public.revoke_calendar_feed(), 'revoked', 'Alice turns her link off');
select is(public.revoke_calendar_feed(), 'not_found', '... a second time there is nothing to turn off');
reset role;
set local role service_role;
select is((select status from public.open_calendar_feed(repeat('b', 64), repeat('1', 32))), 'not_found',
  'a turned-off link stops working at once');
select is((select status from public.open_calendar_feed(repeat('c', 64), repeat('1', 32))), 'ok',
  'Bob''s link is unaffected');

-- ===== Rate limits =============================================================================
select is(
  -- lateral + a reference to g: the function really runs once per row.
  (select count(*)::int from generate_series(1, 125) g
    cross join lateral public.open_calendar_feed(repeat('c', 64), repeat('2', 32) || left(g::text, 0)) o
    where o.status = 'rate_limited'),
  5, 'one caller can open feeds at most 120 times an hour');
select is((select status from public.open_calendar_feed(repeat('c', 64), repeat('3', 32))), 'ok',
  '... other callers are not affected');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000c3", "role": "authenticated"}', true);
select is(
  (select count(*)::int from generate_series(1, 11) g
    where public.create_calendar_feed(md5(g::text) || md5((g + 100)::text)) = 'created'),
  10, 'creating links is rate limited (10 per hour)');
select is((select count(*)::int from public.calendar_feeds where revoked_at is null), 1,
  '... and there is still only one active link');

select * from finish();
rollback;
