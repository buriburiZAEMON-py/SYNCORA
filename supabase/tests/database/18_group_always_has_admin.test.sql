-- A group with 2+ members always has one owner and at least one admin (owner request
-- 2026-12-06). Automatic when people join / are removed; the only admin picks the next admin
-- before leaving; the owner can't demote the last admin.
begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000008a0', 'ga-olga@example.com', '{"full_name": "Olga"}'),
  ('00000000-0000-0000-0000-0000000008b0', 'ga-sam@example.com', '{"full_name": "Sam"}'),
  ('00000000-0000-0000-0000-0000000008c0', 'ga-mia@example.com', '{"full_name": "Mia"}'),
  ('00000000-0000-0000-0000-0000000008d0', 'ga-zed@example.com', '{"full_name": "Zed"}'),
  ('00000000-0000-0000-0000-0000000008e0', 'ga-ann@example.com', '{"full_name": "Ann"}');
insert into public.groups (id, name, owner_id) values
  ('9000008a-0000-0000-0000-000000000001', 'Crew', '00000000-0000-0000-0000-0000000008a0');

select ok(not has_function_privilege('authenticated', 'public.ensure_group_admin(uuid)', 'execute'), 'clients cannot call the internal fill function');
select ok(not has_function_privilege('anon', 'public.hand_over_admin_and_leave(uuid, uuid)', 'execute'), 'signed-out visitors cannot hand over');

-- ===== Joining ==============================================================================
insert into public.memberships (group_id, user_id, role, joined_at) values
  ('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a0', 'owner', now() - interval '5 days');
select is((select count(*)::int from public.memberships where group_id = '9000008a-0000-0000-0000-000000000001' and role = 'admin'), 0, 'a group of one has only its owner');
insert into public.memberships (group_id, user_id, role, joined_at) values
  ('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008b0', 'member', now() - interval '4 days');
select is((select role::text from public.memberships where user_id = '00000000-0000-0000-0000-0000000008b0'), 'admin', 'the second person to join becomes admin');
insert into public.memberships (group_id, user_id, role, joined_at) values
  ('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008c0', 'member', now() - interval '3 days'),
  ('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008d0', 'member', now() - interval '2 days');
select is((select role::text from public.memberships where user_id = '00000000-0000-0000-0000-0000000008c0'), 'member', 'later joiners stay members');

-- ===== The only admin leaving ==================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000008b0", "role": "authenticated"}', true);
select results_eq($$ select status from public.leave_group('9000008a-0000-0000-0000-000000000001') $$,
  $$ values ('needs_new_admin'::text) $$, 'the only admin must pick the next admin first');
select results_eq($$ select status from public.hand_over_admin_and_leave('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008b0') $$,
  $$ values ('invalid_input'::text) $$, '... not themselves');
select results_eq($$ select status from public.hand_over_admin_and_leave('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008e0') $$,
  $$ values ('not_member'::text) $$, '... not an outsider');
select results_eq($$ select status from public.hand_over_admin_and_leave('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008a0') $$,
  $$ values ('not_member'::text) $$, '... not the owner');
select results_eq($$ select status from public.hand_over_admin_and_leave('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008d0') $$,
  $$ values ('left'::text) $$, 'Sam names Zed and leaves');
reset role;
select is((select role::text from public.memberships where user_id = '00000000-0000-0000-0000-0000000008d0'), 'admin', 'Zed (picked) is admin');
select is((select role::text from public.memberships where user_id = '00000000-0000-0000-0000-0000000008c0'), 'member', 'Mia (longer in the group) stays member: the pick wins');
select is((select count(*)::int from public.memberships where user_id = '00000000-0000-0000-0000-0000000008b0'), 0, 'Sam is out');

-- A member (not admin) can't hand over.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000008c0", "role": "authenticated"}', true);
select results_eq($$ select status from public.hand_over_admin_and_leave('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008d0') $$,
  $$ values ('forbidden'::text) $$, 'a plain member cannot use admin hand-over');

-- ===== Demoting the last admin =================================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000008a0", "role": "authenticated"}', true);
select is(public.set_member_role('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008d0', 'member'),
  'last_admin', 'the owner cannot demote the last admin');
select is(public.set_member_role('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008c0', 'admin'),
  'updated', 'promote Mia');
select is(public.set_member_role('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008d0', 'member'),
  'updated', 'now Zed can be demoted');

-- ===== Removing the only admin ================================================================
select is(public.set_member_role('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008c0', 'admin'),
  'updated', 'Mia stays the only admin');
select results_eq(
  $$ with d as (delete from public.memberships where user_id = '00000000-0000-0000-0000-0000000008c0' and group_id = '9000008a-0000-0000-0000-000000000001' returning 1) select count(*)::int from d $$,
  $$ values (1) $$, 'the owner removes Mia');
reset role;
select is((select role::text from public.memberships where user_id = '00000000-0000-0000-0000-0000000008d0'), 'admin', 'Zed fills the empty admin seat automatically');

-- ===== Last admin with only the owner left: just leaves =======================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000008d0", "role": "authenticated"}', true);
select results_eq($$ select status from public.leave_group('9000008a-0000-0000-0000-000000000001') $$,
  $$ values ('left'::text) $$, 'the admin leaves freely when only the owner would stay');
reset role;
select is((select count(*)::int from public.memberships where group_id = '9000008a-0000-0000-0000-000000000001'), 1, 'only the owner is left, no admin needed');

-- ===== Owner hands over to the only admin ======================================================
insert into public.memberships (group_id, user_id, role, joined_at) values
  ('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008b0', 'member', now() - interval '1 day'),
  ('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008e0', 'member', now());
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000008a0", "role": "authenticated"}', true);
select results_eq($$ select status from public.transfer_ownership_and_leave('9000008a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000008b0') $$,
  $$ values ('left'::text) $$, 'Olga makes Sam (the admin) owner and leaves');
reset role;
select is((select role::text from public.memberships where user_id = '00000000-0000-0000-0000-0000000008e0'), 'admin', 'Ann fills the admin seat Sam left');

select * from finish();
rollback;
