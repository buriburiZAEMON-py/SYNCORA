-- Delete account (owner request 2026-12-06): everything about you goes; groups you own alone
-- go with you; in a group you own with others the longest-serving admin takes over.
begin;
create extension if not exists pgtap with schema extensions;

select plan(25);

-- Olga owns Crew (Sam admin, Mia member), Duo (Zed only) and Solo (alone), and is the only
-- admin of Sam's Club (where Mia is a member).
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000007a0', 'ad-olga@example.com', '{"full_name": "Olga"}'),
  ('00000000-0000-0000-0000-0000000007b0', 'ad-sam@example.com', '{"full_name": "Sam"}'),
  ('00000000-0000-0000-0000-0000000007c0', 'ad-mia@example.com', '{"full_name": "Mia"}'),
  ('00000000-0000-0000-0000-0000000007d0', 'ad-zed@example.com', '{"full_name": "Zed"}');
insert into public.groups (id, name, owner_id) values
  ('9000007a-0000-0000-0000-000000000001', 'Crew', '00000000-0000-0000-0000-0000000007a0'),
  ('9000007a-0000-0000-0000-000000000002', 'Solo', '00000000-0000-0000-0000-0000000007a0'),
  ('9000007a-0000-0000-0000-000000000003', 'Club', '00000000-0000-0000-0000-0000000007b0'),
  ('9000007a-0000-0000-0000-000000000004', 'Duo', '00000000-0000-0000-0000-0000000007a0');
insert into public.memberships (group_id, user_id, role, joined_at) values
  ('9000007a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000007a0', 'owner', now() - interval '3 days'),
  ('9000007a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000007b0', 'admin', now() - interval '2 days'),
  ('9000007a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000007c0', 'member', now() - interval '1 day'),
  ('9000007a-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000007a0', 'owner', now()),
  ('9000007a-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000007b0', 'owner', now() - interval '3 days'),
  ('9000007a-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000007a0', 'admin', now() - interval '2 days'),
  ('9000007a-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000007c0', 'member', now() - interval '1 day'),
  ('9000007a-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000007a0', 'owner', now() - interval '1 day'),
  ('9000007a-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000007d0', 'member', now());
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

-- Setup check: Zed, the second person in Duo, was made admin automatically.
select is((select role::text from public.memberships where group_id = '9000007a-0000-0000-0000-000000000004' and user_id = '00000000-0000-0000-0000-0000000007d0'), 'admin', 'Duo: the second member became admin');

-- ===== Who may call it ======================================================================
select ok(not has_function_privilege('anon', 'public.delete_my_account(text)', 'execute'), 'signed-out visitors cannot call it');
select ok(has_function_privilege('authenticated', 'public.delete_my_account(text)', 'execute'), 'signed-in users can');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000007a0", "role": "authenticated"}', true);
select results_eq($$ select status from public.delete_my_account('delete') $$,
  $$ values ('invalid_input'::text) $$, 'the confirmation must be DELETE exactly');
select results_eq($$ select status from public.delete_my_account(null) $$,
  $$ values ('invalid_input'::text) $$, '... and not empty');
reset role;
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000007a0'), 1, 'nothing was deleted yet');

-- ===== Delete (never blocked) ===============================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000007a0", "role": "authenticated"}', true);
select results_eq($$ select status from public.delete_my_account(' DELETE ') $$,
  $$ values ('deleted'::text) $$, 'the account is deleted without handing groups over first');
reset role;
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000007a0'), 0, 'the login is gone');
select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000007a0'), 0, 'the profile is gone');
select is((select count(*)::int from public.memberships where user_id = '00000000-0000-0000-0000-0000000007a0'), 0, 'all memberships are gone');

-- Crew: Sam (the admin) takes over; Mia fills the admin seat.
select is((select owner_id from public.groups where id = '9000007a-0000-0000-0000-000000000001'), '00000000-0000-0000-0000-0000000007b0'::uuid, 'Crew: the admin becomes the owner');
select is((select role::text from public.memberships where group_id = '9000007a-0000-0000-0000-000000000001' and user_id = '00000000-0000-0000-0000-0000000007b0'), 'owner', '... in memberships too');
select is((select role::text from public.memberships where group_id = '9000007a-0000-0000-0000-000000000001' and user_id = '00000000-0000-0000-0000-0000000007c0'), 'admin', '... and Mia becomes admin so Crew still has one');
-- Duo: Zed takes over and is alone: no admin needed.
select is((select owner_id from public.groups where id = '9000007a-0000-0000-0000-000000000004'), '00000000-0000-0000-0000-0000000007d0'::uuid, 'Duo: Zed takes over');
select is((select count(*)::int from public.memberships where group_id = '9000007a-0000-0000-0000-000000000004'), 1, '... and is its only member');
-- Club: Olga was its only admin; Mia fills the seat.
select is((select role::text from public.memberships where group_id = '9000007a-0000-0000-0000-000000000003' and user_id = '00000000-0000-0000-0000-0000000007c0'), 'admin', 'Club: Mia becomes admin when its only admin goes');

select is((select count(*)::int from public.groups where id = '9000007a-0000-0000-0000-000000000002'), 0, 'Solo (owned alone) is deleted');
select is((select count(*)::int from public.events where id = 'e000007a-0000-0000-0000-000000000002'), 0, '... with its event');
select is((select created_by from public.events where id = 'e000007a-0000-0000-0000-000000000001'), null, 'events Olga created stay, without her name');
select is((select count(*)::int from public.completions where user_id = '00000000-0000-0000-0000-0000000007a0'), 0, 'her done marks are gone');
select is((select count(*)::int from public.completions where user_id = '00000000-0000-0000-0000-0000000007b0'), 1, '... Sam''s stay');
select is((select count(*)::int from public.event_updates where author_id = '00000000-0000-0000-0000-0000000007a0'), 0, 'her updates are gone');
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-0000000007a0')
        + (select count(*)::int from public.google_calendar_links where user_id = '00000000-0000-0000-0000-0000000007a0'), 0, 'her notifications and Google link are gone');
select is((select from_user from public.nudges where to_user = '00000000-0000-0000-0000-0000000007b0'), null, 'a nudge she sent stays, without her name');
select is((select count(*)::int from public.rate_limits where key like '%:00000000-0000-0000-0000-0000000007a0'), 0, 'her rate-limit counters are gone');

select * from finish();
rollback;
