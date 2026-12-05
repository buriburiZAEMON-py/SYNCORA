-- Phase 9B.2: built-in avatar keys on profiles.
begin;
create extension if not exists pgtap with schema extensions;

select plan(7);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000003a0', 'av-olga@example.com', '{"full_name": "Olga"}'),
  ('00000000-0000-0000-0000-0000000003b1', 'av-mia@example.com', '{"full_name": "Mia"}'),
  ('00000000-0000-0000-0000-0000000003c1', 'av-xan@example.com', '{"full_name": "Xan"}');
insert into public.groups (id, name, owner_id) values
  ('9000003a-0000-0000-0000-000000000001', 'Crew', '00000000-0000-0000-0000-0000000003a0');
insert into public.memberships (group_id, user_id, role) values
  ('9000003a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000003a0', 'owner'),
  ('9000003a-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000003b1', 'member');

select ok(not has_column_privilege('anon', 'public.profiles', 'avatar_key', 'select'), 'visitors cannot read avatars');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000003a0", "role": "authenticated"}', true);

update public.profiles set avatar_key = 'rocket' where id = '00000000-0000-0000-0000-0000000003a0';
select is((select avatar_key from public.profiles where id = '00000000-0000-0000-0000-0000000003a0'), 'rocket', 'you pick your own avatar');

select throws_ok(
  $$ update public.profiles set avatar_key = 'https://evil.example/x.png' where id = '00000000-0000-0000-0000-0000000003a0' $$,
  '23514', null, 'only the 10 built-in avatars');

update public.profiles set avatar_key = 'ghost' where id = '00000000-0000-0000-0000-0000000003b1';
select is((select avatar_key from public.profiles where id = '00000000-0000-0000-0000-0000000003b1'), null, 'you cannot change someone else''s avatar');

update public.profiles set display_name = 'Olga K' where id = '00000000-0000-0000-0000-0000000003a0';
select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000003a0'), 'Olga K', 'you change your own name');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000003b1", "role": "authenticated"}', true);
select is((select avatar_key from public.profiles where id = '00000000-0000-0000-0000-0000000003a0'), 'rocket', 'co-members see your avatar');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000003c1", "role": "authenticated"}', true);
select is((select count(*) from public.profiles where id = '00000000-0000-0000-0000-0000000003a0')::int, 0, 'strangers do not');

select * from finish();
rollback;
