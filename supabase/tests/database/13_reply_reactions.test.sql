-- Phase 9A: reactions on replies (one per person per reply, the same six, members only,
-- open events only, removed with the reply and by the purge).
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000002a0', 'rr-olga@example.com', '{"full_name": "Olga"}'),
  ('00000000-0000-0000-0000-0000000002b1', 'rr-mia@example.com', '{"full_name": "Mia"}'),
  ('00000000-0000-0000-0000-0000000002c1', 'rr-xan@example.com', '{"full_name": "Xan"}');
insert into public.groups (id, name, owner_id) values
  ('9000002a-0000-0000-0000-000000000001', 'Crew', '00000000-0000-0000-0000-0000000002a0');
insert into public.memberships (group_id, user_id, role) values
  ('9000002a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000002a0', 'owner'),
  ('9000002a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000002b1', 'member');
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e000002a-0000-0000-0000-000000000001', '9000002a-0000-0000-0000-000000000001', 'Hack', now() + interval '2 days', '00000000-0000-0000-0000-0000000002a0');
insert into public.event_updates (id, event_id, group_id, author_id, body) values
  ('a000002a-0000-0000-0000-000000000001', 'e000002a-0000-0000-0000-000000000001', '9000002a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000002a0', 'Register today');
insert into public.event_update_replies (id, update_id, event_id, group_id, author_id, body) values
  ('b000002a-0000-0000-0000-000000000001', 'a000002a-0000-0000-0000-000000000001', 'e000002a-0000-0000-0000-000000000001', '9000002a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000002b1', 'Done!');

select ok(not has_table_privilege('anon', 'public.event_update_reply_reactions', 'select'), 'visitors cannot read reply reactions');
select has_trigger('public', 'event_update_reply_reactions', 'event_update_reply_reactions_broadcast', 'reply reactions refresh open pages');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000002a0", "role": "authenticated"}', true);
select is(public.set_event_update_reply_reaction('b000002a-0000-0000-0000-000000000001', 'love'), 'set', 'the owner reacts to a member''s reply');
select is(public.set_event_update_reply_reaction('b000002a-0000-0000-0000-000000000001', 'fire'), 'invalid_input', 'only the six reactions');
select is(public.set_event_update_reply_reaction('b000002a-0000-0000-0000-000000000001', 'done'), 'set', 'changing it ...');
select results_eq(
  $$ select user_id, reaction from public.event_update_reply_reactions $$,
  $$ values ('00000000-0000-0000-0000-0000000002a0'::uuid, 'done'::text) $$,
  '... keeps one per person');
select throws_ok(
  $$ insert into public.event_update_reply_reactions (reply_id, user_id, event_id, group_id, reaction)
     values ('b000002a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000002a0', 'e000002a-0000-0000-0000-000000000001', '9000002a-0000-0000-0000-000000000001', 'like') $$,
  '42501', null, 'reply reactions cannot be written directly');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000002b1", "role": "authenticated"}', true);
select is(public.set_event_update_reply_reaction('b000002a-0000-0000-0000-000000000001', 'like'), 'set', 'you can react to your own reply too');
select is(public.set_event_update_reply_reaction('b000002a-0000-0000-0000-000000000001', null), 'removed', 'and remove only your own reaction');
select is((select count(*)::int from public.event_update_reply_reactions), 1, '... the owner''s stays');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000002c1", "role": "authenticated"}', true);
select is(public.set_event_update_reply_reaction('b000002a-0000-0000-0000-000000000001', 'like'), 'not_found', 'outsiders cannot react');
select is((select count(*)::int from public.event_update_reply_reactions), 0, 'outsiders see no reactions');

reset role;
update public.events set deadline_at = now() - interval '1 minute' where id = 'e000002a-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000002b1", "role": "authenticated"}', true);
select is(public.set_event_update_reply_reaction('b000002a-0000-0000-0000-000000000001', 'like'), 'closed', 'no reacting once the event is over');
reset role;
set local role service_role;
select public.purge_ended_event_updates();
reset role;
select is((select count(*)::int from public.event_update_reply_reactions where event_id = 'e000002a-0000-0000-0000-000000000001'), 0,
  'the purge removes reply reactions too');

select * from finish();
rollback;
