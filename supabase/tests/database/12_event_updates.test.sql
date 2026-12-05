-- Phase 9A Event Updates: who can post, reply, react, edit and delete; the 25-reply cap;
-- members-only and open-events-only reading; notifications exactly once; purge after deadline.
begin;
create extension if not exists pgtap with schema extensions;

select plan(68);

-- Owner Olga, admins Ann and Abe, members Mia and Max, outsider Xan.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000001a0', 'u-olga@example.com', '{"full_name": "Olga"}'),
  ('00000000-0000-0000-0000-0000000001a1', 'u-ann@example.com', '{"full_name": "Ann"}'),
  ('00000000-0000-0000-0000-0000000001a2', 'u-abe@example.com', '{"full_name": "Abe"}'),
  ('00000000-0000-0000-0000-0000000001b1', 'u-mia@example.com', '{"full_name": "Mia"}'),
  ('00000000-0000-0000-0000-0000000001b2', 'u-max@example.com', '{"full_name": "Max"}'),
  ('00000000-0000-0000-0000-0000000001c1', 'u-xan@example.com', '{"full_name": "Xan"}');
insert into public.groups (id, name, owner_id) values
  ('9000001a-0000-0000-0000-000000000001', 'Hack team', '00000000-0000-0000-0000-0000000001a0'),
  ('9000001a-0000-0000-0000-000000000002', 'Xan group', '00000000-0000-0000-0000-0000000001c1');
insert into public.memberships (group_id, user_id, role) values
  ('9000001a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000001a0', 'owner'),
  ('9000001a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000001a1', 'admin'),
  ('9000001a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000001a2', 'admin'),
  ('9000001a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000001b1', 'member'),
  ('9000001a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000001b2', 'member'),
  ('9000001a-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000001c1', 'owner');
-- E: open (in 2 days). P: already over. F: open, later pushed into the past for the purge test.
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e000001a-0000-0000-0000-00000000000e', '9000001a-0000-0000-0000-000000000001', 'Hackathon registration', now() + interval '2 days', '00000000-0000-0000-0000-0000000001a0'),
  ('e000001a-0000-0000-0000-00000000000f', '9000001a-0000-0000-0000-000000000001', 'Pitch', now() + interval '1 day', '00000000-0000-0000-0000-0000000001a0'),
  ('e000001a-0000-0000-0000-000000000009', '9000001a-0000-0000-0000-000000000001', 'Old quiz', now() - interval '1 hour', '00000000-0000-0000-0000-0000000001a0');
-- An update left on the finished event (as if posted before its deadline).
insert into public.event_updates (id, event_id, group_id, author_id, body) values
  ('a000001a-0000-0000-0000-000000000009', 'e000001a-0000-0000-0000-000000000009', '9000001a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000001a0', 'Old news');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function pg_temp.as_user(uuid) to authenticated;

-- ===== Privileges ========================================================================
select ok(has_function_privilege('authenticated', 'public.post_event_update(uuid, text)', 'execute'), 'signed-in users call the checked post function');
select ok(not has_function_privilege('anon', 'public.post_event_update(uuid, text)', 'execute'), 'visitors cannot post');
select ok(not has_function_privilege('authenticated', 'public.fan_out_event_update(uuid)', 'execute'), 'only the server sends update notifications');
select ok(not has_function_privilege('authenticated', 'public.purge_ended_event_updates()', 'execute'), 'only the server purges');
select ok(not has_table_privilege('anon', 'public.event_updates', 'select'), 'visitors cannot read updates');
select has_trigger('public', 'event_updates', 'event_updates_broadcast', 'new updates refresh open pages');

-- ===== Posting: owner and admins only ======================================================
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000001b1');
select throws_ok(
  $$ insert into public.event_updates (event_id, group_id, author_id, body) values
     ('e000001a-0000-0000-0000-00000000000e', '9000001a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000001b1', 'hi') $$,
  '42501', null, 'updates cannot be written directly');
select is((select status from public.post_event_update('e000001a-0000-0000-0000-00000000000e', 'I am a member')),
  'forbidden', 'members cannot post updates');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001c1');
select is((select status from public.post_event_update('e000001a-0000-0000-0000-00000000000e', 'hello')),
  'not_found', 'outsiders cannot post (and learn nothing)');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001a1');
select is((select status from public.post_event_update('e000001a-0000-0000-0000-00000000000e', '   ')),
  'invalid_input', 'an empty update is refused');
select is((select status from public.post_event_update('e000001a-0000-0000-0000-00000000000e', repeat('x', 501))),
  'invalid_input', 'updates are at most 500 characters');
select is((select status from public.post_event_update('e000001a-0000-0000-0000-00000000000e', repeat('x', 500))),
  'posted', '... exactly 500 is fine');
select is((select status from public.post_event_update('e000001a-0000-0000-0000-00000000000e', '  Use this link: https://example.org/register  ')),
  'posted', 'an admin posts an update');
select is((select status from public.post_event_update('e000001a-0000-0000-0000-000000000009', 'Too late')),
  'closed', 'nothing can be posted once the deadline has passed');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001a0');
select is((select status from public.post_event_update('e000001a-0000-0000-0000-00000000000e', 'Deadline extended to Sunday')),
  'posted', 'the owner posts an update');

reset role;
create temporary table u on commit drop as
  select (select id from public.event_updates where body like 'Use this link%') as ann,
         (select id from public.event_updates where body = 'Deadline extended to Sunday') as olga,
         (select id from public.event_updates where body = repeat('x', 500)) as long;
grant select on u to authenticated, service_role;
select is((select body from public.event_updates where id = (select ann from u)), 'Use this link: https://example.org/register',
  'spaces around an update are trimmed');

-- ===== Reading: members only, open events only ==============================================
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000001b1');
select is((select count(*)::int from public.event_updates where event_id = 'e000001a-0000-0000-0000-00000000000e'), 3,
  'members see the event''s updates');
select is((select count(*)::int from public.event_updates where event_id = 'e000001a-0000-0000-0000-000000000009'), 0,
  'once the deadline has passed, updates are hidden at once');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001c1');
select is((select count(*)::int from public.event_updates), 0, 'outsiders see no updates');

-- ===== Replies: any member, one level, 100 characters, 25 per update =========================
select pg_temp.as_user('00000000-0000-0000-0000-0000000001b1');
select is((select status from public.reply_to_event_update((select ann from u), 'Registered!')), 'replied',
  'a member replies to a specific update');
select is((select status from public.reply_to_event_update((select ann from u), repeat('y', 101))), 'invalid_input',
  'replies are at most 100 characters');
select is((select status from public.reply_to_event_update((select ann from u), E'see\n\n  you')), 'replied',
  'a reply with line breaks ...');
select is((select body from public.event_update_replies where body like 'see%'), 'see you', '... is kept as one line');
select is((select status from public.reply_to_event_update('a000001a-0000-0000-0000-000000000009', 'late')), 'closed',
  'no replies once the event is over');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001c1');
select is((select status from public.reply_to_event_update((select ann from u), 'hi')), 'not_found',
  'outsiders cannot reply');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001b2');
select is(
  (select count(*)::int from generate_series(1, 24) g
    where (select status from public.reply_to_event_update((select ann from u), 'r' || g)) = 'full'),
  1, 'each update takes at most 25 replies in total ...');
select is((select count(*)::int from public.event_update_replies where update_id = (select ann from u)), 25,
  '... from everyone together');

-- ===== Reactions: six, one per person ===================================================
select pg_temp.as_user('00000000-0000-0000-0000-0000000001b1');
select is(public.set_event_update_reaction((select olga from u), 'like'), 'set', 'a member reacts');
select is(public.set_event_update_reaction((select olga from u), 'heart'), 'invalid_input', 'only the six reactions exist');
select is(public.set_event_update_reaction((select olga from u), 'done'), 'set', 'changing the reaction ...');
select results_eq(
  $$ select user_id, reaction from public.event_update_reactions where update_id = (select olga from u) $$,
  $$ values ('00000000-0000-0000-0000-0000000001b1'::uuid, 'done'::text) $$,
  '... keeps one reaction per person');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001b2');
select is(public.set_event_update_reaction((select olga from u), 'love'), 'set', 'another member reacts too');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001b1');
select is(public.set_event_update_reaction((select olga from u), null), 'removed', 'a reaction can be removed');
select is((select count(*)::int from public.event_update_reactions where update_id = (select olga from u)), 1,
  '... only your own');
select throws_ok(
  $$ insert into public.event_update_reactions (update_id, user_id, event_id, group_id, reaction)
     values ((select olga from u), '00000000-0000-0000-0000-0000000001b1', 'e000001a-0000-0000-0000-00000000000e', '9000001a-0000-0000-0000-000000000001', 'like') $$,
  '42501', null, 'reactions cannot be written directly');

-- ===== Editing: your own messages only ===================================================
select is(public.edit_event_update_reply((select id from public.event_update_replies where body = 'Registered!'), 'Registered, team Owls'),
  'edited', 'a member edits their own reply');
select isnt((select edited_at from public.event_update_replies where body = 'Registered, team Owls'), null,
  '... and it shows as edited');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001b2');
select is(public.edit_event_update_reply((select id from public.event_update_replies where body = 'Registered, team Owls'), 'hacked'),
  'forbidden', 'nobody edits someone else''s reply');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001a1');
select is(public.edit_event_update((select olga from u), 'changed'), 'forbidden',
  'an admin cannot edit the owner''s update');
select is(public.edit_event_update((select ann from u), repeat('z', 501)), 'invalid_input', 'edits keep the 500 limit');
select is(public.edit_event_update((select ann from u), 'Use this link (updated): https://example.org/r'), 'edited',
  'an admin edits their own update');
select throws_ok(
  $$ update public.event_updates set body = 'sneaky' $$,
  '42501', null, 'updates cannot be changed directly');

-- ===== Deleting: author; owner anything; admins only members' messages ======================
select pg_temp.as_user('00000000-0000-0000-0000-0000000001b2');
select is(public.delete_event_update_reply((select id from public.event_update_replies where body = 'Registered, team Owls')),
  'forbidden', 'a member cannot delete another member''s reply');
select is(public.delete_event_update_reply((select id from public.event_update_replies where body = 'r1')),
  'deleted', 'a member deletes their own reply');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001a2');
select is(public.delete_event_update((select olga from u)), 'forbidden', 'an admin cannot delete the owner''s update');
select is(public.delete_event_update((select ann from u)), 'forbidden', 'an admin cannot delete another admin''s update');
select is(public.delete_event_update_reply((select id from public.event_update_replies where body = 'Registered, team Owls')),
  'deleted', 'an admin deletes a member''s reply');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001a1');
select is((select status from public.reply_to_event_update((select olga from u), 'Thanks boss')), 'replied', 'admins can reply too');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001a2');
select is(public.delete_event_update_reply((select id from public.event_update_replies where body = 'Thanks boss')),
  'forbidden', 'an admin cannot delete another admin''s reply');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001a0');
select is(public.delete_event_update_reply((select id from public.event_update_replies where body = 'Thanks boss')),
  'deleted', 'the owner can delete anyone''s reply');

-- ===== Notifications (server) ==============================================================
reset role;
set local role service_role;
select is((select count(*)::int from public.fan_out_event_update((select olga from u))), 4,
  'a new update notifies every other member (not the author)');
select is((select count(*)::int from public.fan_out_event_update((select olga from u))), 4,
  'a retry finds the same waiting pushes ...');
select is((select count(*)::int from public.notifications where update_id = (select olga from u)), 4,
  '... and never creates a second notification');
select results_eq(
  $$ select distinct kind, title, body, link from public.notifications where update_id = (select olga from u) $$,
  $$ values ('update'::text, 'Update · Hackathon registration'::text, 'Deadline extended to Sunday'::text,
             '/groups/9000001a-0000-0000-0000-000000000001/events/e000001a-0000-0000-0000-00000000000e'::text) $$,
  'the notification has the event, the update text and the event link');
select is((select count(*)::int from public.notifications where update_id = (select olga from u)
            and user_id = '00000000-0000-0000-0000-0000000001a0'), 0, 'the author is not notified');
select is((select count(*)::int from public.fan_out_event_update((select long from u))), 4, 'a long update notifies too ...');
select results_eq(
  $$ select distinct char_length(body), right(body, 1) from public.notifications where update_id = (select long from u) $$,
  $$ values (120, '…'::text) $$,
  '... with only a short preview of it');
select is((select count(*)::int from public.fan_out_event_update('a000001a-0000-0000-0000-000000000009')), 0,
  'no notifications for an event that is over');

reset role;
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000001a0');
select is(public.delete_event_update((select ann from u)), 'deleted', 'the owner deletes an admin''s update');
reset role;
select results_eq(
  $$ select (select count(*)::int from public.event_update_replies where update_id = (select ann from u)),
            (select count(*)::int from public.notifications where update_id = (select ann from u)) $$,
  $$ values (0, 0) $$, '... its replies and notifications go with it');

-- ===== Purge when the event is over ========================================================
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000001a0');
select is((select status from public.post_event_update('e000001a-0000-0000-0000-00000000000f', 'Slides due at noon')), 'posted',
  'an update on another event');
select pg_temp.as_user('00000000-0000-0000-0000-0000000001b1');
select is((select status from public.reply_to_event_update((select id from public.event_updates where body = 'Slides due at noon'), 'ok')),
  'replied', '... with a reply');
select is(public.set_event_update_reaction((select id from public.event_updates where body = 'Slides due at noon'), 'pray'),
  'set', '... and a reaction');
reset role;
set local role service_role;
select is((select count(*)::int from public.fan_out_event_update((select id from public.event_updates where body = 'Slides due at noon'))), 4,
  '... and notifications');
reset role;
update public.events set deadline_at = now() - interval '1 minute' where id = 'e000001a-0000-0000-0000-00000000000f';
set local role service_role;
select is(public.purge_ended_event_updates(), 2, 'the hourly purge deletes updates of events that are over');
reset role;
select results_eq(
  $$ select (select count(*)::int from public.event_updates where event_id in ('e000001a-0000-0000-0000-00000000000f', 'e000001a-0000-0000-0000-000000000009')),
            (select count(*)::int from public.event_update_replies where event_id = 'e000001a-0000-0000-0000-00000000000f'),
            (select count(*)::int from public.event_update_reactions where event_id = 'e000001a-0000-0000-0000-00000000000f'),
            (select count(*)::int from public.notifications where kind = 'update' and event_id = 'e000001a-0000-0000-0000-00000000000f') $$,
  $$ values (0, 0, 0, 0) $$,
  '... with all their replies, reactions and update notifications, permanently');
select is((select count(*)::int from public.event_updates where event_id = 'e000001a-0000-0000-0000-00000000000e'), 2,
  'updates of events that are still open stay');

-- ===== Rate limit ============================================================================
set local role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000001a2');
select is(
  (select count(*)::int from generate_series(1, 21) g
    where (select status from public.post_event_update('e000001a-0000-0000-0000-00000000000e', 'spam ' || g)) = 'rate_limited'),
  1, 'posting is rate limited (20 per hour)');

select * from finish();
rollback;
