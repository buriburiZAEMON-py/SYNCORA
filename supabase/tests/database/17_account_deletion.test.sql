-- Delete account (owner request 2026-12-06): everything about you goes, groups you own alone
-- go with you, a group you own with others blocks it until you hand it over.
begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

-- Olga owns Crew (with Sam) and Solo (alone), is a member of Sam's Club. Sam owns Club.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000007a0', 'ad-olga@example.com', '{"full_name": "Olga"}'),
  ('00000000-0000-0000-0000-0000000007b0', 'ad-sam@example.com', '{"full_name": "Sam"}');
insert into public.groups (id, name, owner_id) values
  ('9000007a-0000-0000-0000-000000000001', 'Crew', '00000000-0000-0000-0000-0000000007a0'),
  ('9000007a-0000-0000-0000-000000000002', 'Solo', '00000000-0000-0000-0000-0000000007a0'),
  ('9000007a-0000-0000-0000-000000000003', 'Club', '00000000-0000-0000-0000-0000000007b0');
insert into public.memberships (group_id, user_id, role) values
  ('9000007a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000007a0', 'owner'),
  ('9000007a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000007b0', 'member'),
  ('9000007a-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000007a0', 'owner'),
  ('9000007a-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000007b0', 'owner'),
  ('9000007a-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000007a0', 'admin');
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e000007a-0000-0000-0000-000000000001', '9000007a-0000-0000-0000-000000000003', 'Club night', now() + interval '2 days', '00000000-0000-0000-0000-0000000007a0'),
  ('e000007a-0000-0000-0000-000000000002', '9000007a-0000-0000-0000-000000000002', 'Solo task', now() + interval '2 days', '00000000-0000-0000-0000-0000000007a0');
insert into public.completions (event_id, user_id) values
  ('e000007a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000007a0'),
  ('e000007a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000007b0');
insert into public.event_updates (event_id, group_id, author_id, body) values
  ('e000007a-0000-0000-0000-000000000001', '9000007a-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000007a0', 'Olga says hi');
insert into public.nudges (event_id, from_user, to_user) values
  ('e000007a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000007a0', '00000000-0000-0000-0000-0000000007b0');
insert into public.notifications (user_id, kind, event_id, title) values
  ('00000000-0000-0000-0000-0000000007a0', 'reminder', 'e000007a-0000-0000-0000-000000000001', 'Olga reminder');
insert into public.google_calendar_links (user_id, google_email, refresh_token_encrypted, app_url) values
  ('00000000-0000-0000-0000-0000000007a0', 'ad-olga@example.com', 'v1.aaaa.bbbb.cccc', 'http://localhost:3000');

-- ===== Who may call it ======================================================================
select ok(not has_function_privilege('anon', 'public.delete_my_account(text)', 'execute'), 'signed-out visitors cannot call it');
select ok(not has_function_privilege('anon', 'public.account_deletion_blockers()', 'execute'), '... nor list blockers');
select ok(has_function_privilege('authenticated', 'public.delete_my_account(text)', 'execute'), 'signed-in users can');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000007a0", "role": "authenticated"}', true);

-- ===== Blocked while you own a group with others ============================================
select results_eq($$ select group_name from public.account_deletion_blockers() $$,
  $$ values ('Crew'::text) $$, 'blockers list only the owned group that has other members');
select results_eq($$ select status from public.delete_my_account('delete') $$,
  $$ values ('invalid_input'::text) $$, 'the confirmation must be DELETE exactly');
select results_eq($$ select status from public.delete_my_account(null) $$,
  $$ values ('invalid_input'::text) $$, '... and not empty');
select results_eq($$ select status from public.delete_my_account('DELETE') $$,
  $$ values ('needs_new_owner'::text) $$, 'owning Crew with Sam blocks it');
reset role;
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000007a0'), 1, 'nothing was deleted');
select is((select count(*)::int from public.groups where id = '9000007a-0000-0000-0000-000000000002'), 1, '... not even Solo');

-- Olga hands Crew to Sam (the existing leave flow).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000007a0", "role": "authenticated"}', true);
select results_eq($$ select status from public.transfer_ownership_and_leave('9000007a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000007b0') $$,
  $$ values ('left'::text) $$, 'hand Crew over to Sam');
select is((select count(*)::int from public.account_deletion_blockers()), 0, 'no blockers left');

-- ===== Delete =================================================================================
select results_eq($$ select status from public.delete_my_account(' DELETE ') $$,
  $$ values ('deleted'::text) $$, 'now the account is deleted');
reset role;
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000007a0'), 0, 'the login is gone');
select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000007a0'), 0, 'the profile is gone');
select is((select count(*)::int from public.memberships where user_id = '00000000-0000-0000-0000-0000000007a0'), 0, 'all memberships are gone');
select is((select count(*)::int from public.groups where id = '9000007a-0000-0000-0000-000000000002'), 0, 'Solo (owned alone) is deleted');
select is((select count(*)::int from public.events where id = 'e000007a-0000-0000-0000-000000000002'), 0, '... with its event');
select is((select count(*)::int from public.groups where id in ('9000007a-0000-0000-0000-000000000001', '9000007a-0000-0000-0000-000000000003')), 2, 'Crew and Club stay for Sam');
select is((select created_by from public.events where id = 'e000007a-0000-0000-0000-000000000001'), null, 'events Olga created stay, without her name');
select is((select count(*)::int from public.completions where user_id = '00000000-0000-0000-0000-0000000007a0'), 0, 'her done marks are gone, Sam''s stay');
select is((select count(*)::int from public.event_updates where author_id = '00000000-0000-0000-0000-0000000007a0'), 0, 'her updates are gone');
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-0000000007a0')
        + (select count(*)::int from public.google_calendar_links where user_id = '00000000-0000-0000-0000-0000000007a0'), 0, 'her notifications and Google link are gone');
select is((select from_user from public.nudges where to_user = '00000000-0000-0000-0000-0000000007b0'), null, 'a nudge she sent stays, without her name');
select is((select count(*)::int from public.rate_limits where key like '%:00000000-0000-0000-0000-0000000007a0'), 0, 'her rate-limit counters are gone');

select * from finish();
rollback;
