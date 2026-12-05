-- 9.4 Reading your own weekly-summary settings. profiles uses column grants and co-members
-- can read profiles, so the digest columns are NOT granted for select (nobody else needs to
-- know when you get your summary). This returns only the caller's own row.
create function public.my_digest_settings()
returns table (digest_enabled boolean, digest_day smallint, digest_hour smallint, timezone text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.digest_enabled, p.digest_day, p.digest_hour, p.timezone
    from public.profiles p
   where p.id = (select auth.uid());
$$;

revoke execute on function public.my_digest_settings() from public, anon;
grant execute on function public.my_digest_settings() to authenticated;
