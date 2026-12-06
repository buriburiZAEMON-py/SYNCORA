-- 10.2: event writes, done toggles and assignments are rate limited per user; server jobs and
-- cascades (deleting a group) are not.
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000020a0', 'wr-olga@example.com', '{"full_name": "Olga"}'),
  ('00000000-0000-0000-0000-0000000020b0', 'wr-sam@example.com', '{"full_name": "Sam"}');
insert into public.groups (id, name, owner_id) values
  ('90000020-0000-0000-0000-000000000001', 'Busy', '00000000-0000-0000-0000-0000000020a0');
insert into public.memberships (group_id, user_id, role) values
  ('90000020-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000020a0', 'owner'),
  ('90000020-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000020b0', 'member');

select ok(not has_function_privilege('authenticated', 'public.limit_client_writes()', 'execute'), 'clients cannot call the limiter');

-- ===== Events: 60 writes per hour ==============================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000020a0", "role": "authenticated"}', true);
select lives_ok(
  $$ insert into public.events (group_id, title, deadline_at, created_by)
     select '90000020-0000-0000-0000-000000000001', 'E' || n, now() + interval '2 days', '00000000-0000-0000-0000-0000000020a0'
       from generate_series(1, 60) n $$,
  '60 event writes in an hour are fine');
select throws_ok(
  $$ insert into public.events (group_id, title, deadline_at, created_by)
     values ('90000020-0000-0000-0000-000000000001', 'One too many', now() + interval '2 days', '00000000-0000-0000-0000-0000000020a0') $$,
  'P0429', 'rate_limited', 'the 61st is refused');
select throws_ok(
  $$ update public.events set title = 'Renamed' where title = 'E1' $$,
  'P0429', 'rate_limited', 'edits count too');

-- Sam has his own allowance.
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000020b0", "role": "authenticated"}', true);
select lives_ok(
  $$ insert into public.events (group_id, title, deadline_at, created_by)
     values ('90000020-0000-0000-0000-000000000001', 'Sam''s event', now() + interval '2 days', '00000000-0000-0000-0000-0000000020b0') $$,
  'another user is not affected');

-- ===== Done toggles: 120 per hour ==============================================================
select lives_ok(
  $$ do $d$ declare e uuid; begin
       for e in select id from public.events where title like 'E%' order by title loop
         insert into public.completions (event_id, user_id) values (e, '00000000-0000-0000-0000-0000000020b0');
         delete from public.completions where event_id = e and user_id = '00000000-0000-0000-0000-0000000020b0';
       end loop;
     end $d$ $$,
  '120 done/undo toggles in an hour are fine');
select throws_ok(
  $$ insert into public.completions (event_id, user_id)
     select id, '00000000-0000-0000-0000-0000000020b0' from public.events where title = 'E1' $$,
  'P0429', 'rate_limited', 'the 121st toggle is refused');
reset role;

-- ===== Server jobs and cascades are not limited ===============================================
select lives_ok(
  $$ insert into public.events (group_id, title, deadline_at, created_by)
     values ('90000020-0000-0000-0000-000000000001', 'Server-made', now() + interval '2 days', null) $$,
  'server jobs (no signed-in user) are not limited');
select is((select count(*)::int from public.events where group_id = '90000020-0000-0000-0000-000000000001'), 62, 'the group has 62 events');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000020a0", "role": "authenticated"}', true);
select results_eq(
  $$ select status from public.delete_group('90000020-0000-0000-0000-000000000001', 'Busy') $$,
  $$ values ('deleted'::text) $$,
  'deleting a group with 62 events works although Olga is over her limit (cascades are not counted)');

select * from finish();
rollback;
