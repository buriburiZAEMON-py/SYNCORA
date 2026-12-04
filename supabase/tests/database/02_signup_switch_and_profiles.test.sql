-- New-user handling (Milestones 2.3 and 2.4):
--   * a profile row is created automatically with name, avatar and a valid timezone
--   * the before-user-created hook allows signups when enabled and refuses them when disabled
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

-- --- Profile trigger -------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data)
values (
  '11111111-1111-1111-1111-111111111111',
  'asha@example.com',
  '{"full_name": "Asha", "avatar_url": "https://example.com/a.png", "timezone": "Asia/Kolkata"}'
);

select results_eq(
  $$ select display_name, email, avatar_url, timezone from public.profiles
      where id = '11111111-1111-1111-1111-111111111111' $$,
  $$ values ('Asha'::text, 'asha@example.com'::text, 'https://example.com/a.png'::text, 'Asia/Kolkata'::text) $$,
  'a new auth user gets a profile with name, email, avatar and timezone'
);

insert into auth.users (id, email, raw_user_meta_data)
values ('22222222-2222-2222-2222-222222222222', 'ben@example.com', '{"timezone": "Mars/Base"}');

select is(
  (select timezone from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  'UTC',
  'an invalid timezone falls back to UTC'
);
select is(
  (select display_name from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
  'ben',
  'without a name, the display name comes from the email'
);

-- --- Signup switch hook ----------------------------------------------------
select is(
  public.hook_before_user_created('{"user": {"email": "new@example.com"}}'::jsonb),
  '{}'::jsonb,
  'signups enabled: the hook allows a new user'
);

update public.app_settings set value = 'false'::jsonb where key = 'signups_enabled';

select is(
  public.hook_before_user_created('{"user": {"email": "new@example.com"}}'::jsonb) #>> '{error,http_code}',
  '403',
  'signups disabled: the hook rejects a new user with 403'
);
select ok(
  public.hook_before_user_created('{"user": {}}'::jsonb) #>> '{error,message}' like 'Signups are closed%',
  'the rejection carries a clear message'
);

delete from public.app_settings where key = 'signups_enabled';
select is(
  public.hook_before_user_created('{"user": {}}'::jsonb),
  '{}'::jsonb,
  'a missing setting counts as open (freezing is always explicit)'
);

-- --- Who may call the hook -------------------------------------------------
select ok(
  has_function_privilege('supabase_auth_admin', 'public.hook_before_user_created(jsonb)', 'execute'),
  'Supabase Auth can call the hook'
);
select ok(
  not has_function_privilege('authenticated', 'public.hook_before_user_created(jsonb)', 'execute'),
  'signed-in users cannot call the hook'
);
select ok(
  not has_function_privilege('anon', 'public.hook_before_user_created(jsonb)', 'execute'),
  'logged-out visitors cannot call the hook'
);

select * from finish();
rollback;
