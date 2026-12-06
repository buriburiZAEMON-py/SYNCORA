-- Groups and invite links (Phase 3): create group, invites, preview, atomic join,
-- leave/remove rules and rate limits. Simultaneous joins are tested separately in
-- tests/integration/join-concurrency.test.ts (needs several real connections).
begin;
create extension if not exists pgtap with schema extensions;

select plan(43);

-- Users: O owns the group, M joins as a member, X is an outsider.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'o@example.com', '{"full_name": "Owner"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'm@example.com', '{"full_name": "Member"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'x@example.com', '{"full_name": "Outsider"}'),
  ('00000000-0000-0000-0000-0000000000d4', 'y@example.com', '{"full_name": "Second"}'),
  ('00000000-0000-0000-0000-0000000000e5', 'h@example.com', '{"full_name": "Helper"}');

-- Remember ids created during the test.
create temporary table t (k text primary key, v uuid) on commit drop;
grant all on t to authenticated;

set local role authenticated;

-- ===== 3.1 Create a group =====================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);

insert into t select 'group', group_id from public.create_group('Hackathon crew', 'Winter hackathons');
select isnt((select v from t where k = 'group'), null, 'create_group returns the new group id');
select results_eq(
  $$ select role::text from public.memberships where group_id = (select v from t where k = 'group') $$,
  $$ values ('owner') $$, 'the creator is the owner (one memberships row, role owner)');
select results_eq(
  $$ select name from public.groups $$, $$ values ('Hackathon crew'::text) $$,
  'the owner sees the new group in their list');
select throws_ok(
  $$ select * from public.create_group('   ') $$, '23514', null,
  'a blank group name is rejected by the database');

-- ===== 3.3 Invites: only owners/admins, hash only, bounded =====================
select results_eq(
  $$ select status from public.create_invite((select v from t where k = 'group'), repeat('a1', 32), 168, null) $$,
  $$ values ('created'::text) $$, 'the owner can create an invite');
select results_eq(
  $$ select status from public.create_invite((select v from t where k = 'group'), 'not-a-hash', 168, null) $$,
  $$ values ('invalid_input'::text) $$, 'a value that is not a SHA-256 hex hash is refused');
select results_eq(
  $$ select status from public.create_invite((select v from t where k = 'group'), repeat('a2', 32), 24 * 31, null) $$,
  $$ values ('invalid_input'::text) $$, 'invites cannot last longer than 30 days');
select results_eq(
  $$ select status from public.create_invite((select v from t where k = 'group'), repeat('a3', 32), 1, 0) $$,
  $$ values ('invalid_input'::text) $$, 'max uses must be at least 1');
select throws_ok(
  $$ insert into public.invites (group_id, token_hash, created_by, expires_at)
     values ((select v from t where k = 'group'), repeat('a4', 32), '00000000-0000-0000-0000-0000000000a1', now() + interval '1 day') $$,
  '42501', null, 'invites cannot be inserted directly (only via create_invite)');

-- Test invites in every state (inserted as the system to control expiry/uses).
reset role;
insert into public.invites (group_id, token_hash, created_by, expires_at, max_uses, uses, revoked) values
  ((select v from t where k = 'group'), repeat('b1', 32), '00000000-0000-0000-0000-0000000000a1', now() + interval '1 day', 1, 0, false),    -- single use
  ((select v from t where k = 'group'), repeat('b2', 32), '00000000-0000-0000-0000-0000000000a1', now() - interval '1 minute', null, 0, false), -- expired
  ((select v from t where k = 'group'), repeat('b3', 32), '00000000-0000-0000-0000-0000000000a1', now() + interval '1 day', null, 0, true),   -- revoked
  ((select v from t where k = 'group'), repeat('b4', 32), '00000000-0000-0000-0000-0000000000a1', now() + interval '1 day', 2, 2, false);    -- used up
set local role authenticated;

-- ===== 3.4 Preview and join (as member-to-be M) =================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000b2", "role": "authenticated"}', true);

select results_eq(
  $$ select status, group_name, member_count, already_member from public.get_invite_preview(repeat('b1', 32)) $$,
  $$ values ('valid'::text, 'Hackathon crew'::text, 1, false) $$,
  'a valid invite shows the group name and size before joining');
select results_eq(
  $$ select status, group_name from public.get_invite_preview(repeat('ff', 32)) $$,
  $$ values ('invalid'::text, null::text) $$, 'an unknown token reveals nothing');
select results_eq(
  $$ select status, group_name from public.get_invite_preview(repeat('b3', 32)) $$,
  $$ values ('invalid'::text, null::text) $$, 'a revoked token looks exactly like an unknown one');
select results_eq(
  $$ select status, group_name from public.get_invite_preview(repeat('b2', 32)) $$,
  $$ values ('expired'::text, null::text) $$, 'an expired token says expired, without the group name');

select is_empty($$ select 1 from public.groups $$, 'before joining, M cannot see the group');

select results_eq(
  $$ select status from public.join_group_with_invite(repeat('b2', 32)) $$,
  $$ values ('expired'::text) $$, 'joining with an expired link fails with "expired"');
select results_eq(
  $$ select status from public.join_group_with_invite(repeat('b3', 32)) $$,
  $$ values ('invalid'::text) $$, 'joining with a revoked link fails with "invalid"');
select results_eq(
  $$ select status from public.join_group_with_invite(repeat('b4', 32)) $$,
  $$ values ('used_up'::text) $$, 'joining with a used-up link fails with "used_up"');
select results_eq(
  $$ select status from public.join_group_with_invite(repeat('b1', 32)) $$,
  $$ values ('joined'::text) $$, 'joining with a valid link succeeds');
select results_eq(
  $$ select status from public.join_group_with_invite(repeat('b1', 32)) $$,
  $$ values ('already_member'::text) $$, 'joining again reports already_member');
select results_eq(
  $$ select name from public.groups $$, $$ values ('Hackathon crew'::text) $$,
  'after joining, M can see the group');
select results_eq(
  $$ select role::text from public.memberships where user_id = '00000000-0000-0000-0000-0000000000b2' $$,
  $$ values ('admin') $$, 'M, the first to join, becomes admin (2+ members always have an admin)');

-- A second person can't use the single-use link any more.
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000d4", "role": "authenticated"}', true);
select results_eq(
  $$ select status from public.join_group_with_invite(repeat('b1', 32)) $$,
  $$ values ('used_up'::text) $$, 'a single-use link cannot be used by a second person');

reset role;
select results_eq(
  $$ select uses from public.invites where token_hash = repeat('b1', 32) $$, $$ values (1) $$,
  'the single-use link was counted exactly once (already_member did not consume a use)');
-- From here on Helper is the admin and M a plain member.
insert into public.memberships (user_id, group_id, role) values
  ('00000000-0000-0000-0000-0000000000e5', (select v from t where k = 'group'), 'admin');
update public.memberships set role = 'member' where user_id = '00000000-0000-0000-0000-0000000000b2';
set local role authenticated;

-- ===== 3.2 Members visible to members only =====================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000b2", "role": "authenticated"}', true);
select results_eq(
  $$ select p.display_name from public.memberships m join public.profiles p on p.id = m.user_id order by p.display_name $$,
  $$ values ('Helper'::text), ('Member'::text), ('Owner'::text) $$, 'a member sees every member of the group with names');
select results_eq(
  $$ select status from public.create_invite((select v from t where k = 'group'), repeat('c1', 32), 24, null) $$,
  $$ values ('forbidden'::text) $$, 'a plain member cannot create invites');
select is_empty($$ select 1 from public.invites $$, 'a plain member cannot see invites');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000c3", "role": "authenticated"}', true);
select is_empty($$ select 1 from public.memberships $$, 'an outsider sees no memberships');
select is_empty($$ select 1 from public.profiles where id <> '00000000-0000-0000-0000-0000000000c3' $$,
  'an outsider sees no other profiles');
select is_empty($$ select 1 from public.groups $$, 'an outsider sees no groups');

-- ===== 3.5 Revoke, remove, leave =================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select results_eq(
  $$ with u as (update public.invites set revoked = true where token_hash = repeat('a1', 32) returning 1) select count(*)::int from u $$,
  $$ values (1) $$, 'the owner can revoke an invite');
select throws_ok(
  $$ update public.invites set uses = 0 where token_hash = repeat('b1', 32) $$,
  '42501', null, 'nobody can reset an invite''s use count directly (column not writable)');
select results_eq(
  $$ with d as (delete from public.memberships where user_id = '00000000-0000-0000-0000-0000000000a1' returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'the owner cannot leave their own group');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
select results_eq(
  $$ with d as (delete from public.memberships where user_id = '00000000-0000-0000-0000-0000000000b2' returning 1) select count(*)::int from d $$,
  $$ values (1) $$, 'the owner can remove a member');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000b2", "role": "authenticated"}', true);
select is_empty($$ select 1 from public.groups $$, 'a removed member immediately loses access to the group');
select is_empty($$ select 1 from public.memberships $$, 'a removed member can no longer see the member list');

-- Rejoin, then a member can't remove the owner but can leave.
reset role;
insert into public.memberships (user_id, group_id, role) values
  ('00000000-0000-0000-0000-0000000000b2', (select v from t where k = 'group'), 'member'),
  ('00000000-0000-0000-0000-0000000000d4', (select v from t where k = 'group'), 'member');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000b2", "role": "authenticated"}', true);
select results_eq(
  $$ with d as (delete from public.memberships where user_id = '00000000-0000-0000-0000-0000000000d4' returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'a plain member cannot remove another member');
select results_eq(
  $$ with d as (delete from public.memberships where user_id = '00000000-0000-0000-0000-0000000000b2' returning 1) select count(*)::int from d $$,
  $$ values (1) $$, 'a member can leave the group');

-- ===== Rate limits =================================================================
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000000c3", "role": "authenticated"}', true);
select results_eq(
  $$ select array_agg(status order by n) from generate_series(1, 11) n, lateral public.join_group_with_invite(lpad(to_hex(n), 64, $h$e$h$)) $$,
  $$ values (array['invalid','invalid','invalid','invalid','invalid','invalid','invalid','invalid','invalid','invalid','rate_limited']::text[]) $$,
  'the 11th join attempt within 10 minutes is rate limited');
select is(
  (select count(*)::int
     from generate_series(1, 10) n
     cross join lateral public.create_group('Group ' || n) cg
    where cg.status = 'created'),
  10, 'ten group creations within an hour are allowed');
select results_eq(
  $$ select status from public.create_group('twelve') $$, $$ values ('rate_limited'::text) $$,
  'creating more than 10 groups per hour is rate limited');

-- ===== Function permissions ========================================================
select ok(not has_function_privilege('authenticated', 'public.rate_limit_check(text, integer, integer)', 'execute'),
  'signed-in users cannot call the rate limiter directly (they could exhaust someone else''s limit)');
select ok(not has_function_privilege('anon', 'public.join_group_with_invite(text)', 'execute'),
  'logged-out visitors cannot call join');
select ok(not has_function_privilege('anon', 'public.get_invite_preview(text)', 'execute'),
  'logged-out visitors cannot preview invites');

select * from finish();
rollback;
