-- Custom event types: 'custom:<text>' besides the template keys.
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000016a1', 'ct-alice@example.com', '{"full_name": "Alice"}');
insert into public.groups (id, name, owner_id) values
  ('90000016-0000-0000-0000-000000000001', 'Crew', '00000000-0000-0000-0000-0000000016a1');
insert into public.memberships (group_id, user_id, role) values
  ('90000016-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000016a1', 'owner');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-0000000016a1", "role": "authenticated"}', true);

select lives_ok(
  $$ select public.create_event('90000016-0000-0000-0000-000000000001', 'Lab', '', now() + interval '3 days',
       '{}', 'custom:Lab report', false) $$,
  'a typed-in type is accepted');
select is((select category from public.events where title = 'Lab'), 'custom:Lab report', '... and stored as custom:<text>');
select lives_ok(
  $$ select public.create_event('90000016-0000-0000-0000-000000000001', 'Hack', '', now() + interval '3 days',
       '{}', 'hackathon', false) $$,
  'template keys still work');
select lives_ok(
  $$ select public.create_event('90000016-0000-0000-0000-000000000001', 'Exact', '', now() + interval '3 days',
       '{}', 'custom:' || repeat('x', 30), false) $$,
  '30 characters is fine');
select throws_ok(
  $$ select public.create_event('90000016-0000-0000-0000-000000000001', 'Long', '', now() + interval '3 days',
       '{}', 'custom:' || repeat('x', 31), false) $$,
  '23514', null, 'more than 30 characters is refused');
select throws_ok(
  $$ select public.create_event('90000016-0000-0000-0000-000000000001', 'Empty', '', now() + interval '3 days',
       '{}', 'custom:', false) $$,
  '23514', null, 'an empty custom type is refused');
select throws_ok(
  $$ select public.create_event('90000016-0000-0000-0000-000000000001', 'Spaces', '', now() + interval '3 days',
       '{}', 'custom: Lab ', false) $$,
  '23514', null, 'leading/trailing spaces are refused');
select throws_ok(
  $$ select public.create_event('90000016-0000-0000-0000-000000000001', 'Ctrl', '', now() + interval '3 days',
       '{}', 'custom:a' || chr(10) || 'b', false) $$,
  '23514', null, 'control characters are refused');
select throws_ok(
  $$ select public.create_event('90000016-0000-0000-0000-000000000001', 'Zw', '', now() + interval '3 days',
       '{}', 'custom:a' || chr(8203) || 'b', false) $$,
  '23514', null, 'zero-width characters are refused');
select throws_ok(
  $$ select public.create_event('90000016-0000-0000-0000-000000000001', 'Party', '', now() + interval '3 days',
       '{}', 'party', false) $$,
  '23514', null, 'an unknown plain key is still refused');

select * from finish();
rollback;
