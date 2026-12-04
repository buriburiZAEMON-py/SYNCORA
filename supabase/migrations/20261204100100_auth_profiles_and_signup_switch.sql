-- New-user handling (Milestones 2.3 and 2.4).
--   1. A profile row is created automatically for every new auth user.
--   2. The signup switch: when app_settings.signups_enabled is false, Supabase Auth refuses to
--      create brand-new users. Existing users are never created again, so they still log in.

-- ---------------------------------------------------------------------------
-- 1. Profile on sign-up
-- ---------------------------------------------------------------------------
-- security definer: runs with the table owner's rights because the signing-up user has no
-- session yet. search_path is empty so every name must be schema-qualified (prevents hijacking).
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  tz text := meta ->> 'timezone';
begin
  insert into public.profiles (id, email, display_name, avatar_url, timezone)
  values (
    new.id,
    new.email,
    left(coalesce(meta ->> 'full_name', meta ->> 'name', split_part(coalesce(new.email, ''), '@', 1), ''), 100),
    -- Google returns the photo as avatar_url (older payloads use picture).
    left(coalesce(meta ->> 'avatar_url', meta ->> 'picture'), 2048),
    -- Google doesn't send a timezone. The app sets the browser's timezone right after the
    -- first login; until then the profile uses UTC.
    case when tz is not null and public.is_valid_timezone(tz) then tz else 'UTC' end
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 2. Signup switch: Supabase Auth "Before User Created" hook
-- ---------------------------------------------------------------------------
-- Auth calls this before inserting a new user. Returning {} allows the signup.
-- Returning {"error": {...}} rejects it, and no user is created.
create function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  enabled boolean;
begin
  select (value #>> '{}')::boolean
    into enabled
    from public.app_settings
   where key = 'signups_enabled';

  -- A missing setting counts as "open". Freezing signups is always an explicit decision.
  if enabled is false then
    return jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'Signups are closed. Existing accounts can still log in.'
      )
    );
  end if;

  return '{}'::jsonb;
end;
$$;

-- Only Supabase Auth may call the hook.
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
