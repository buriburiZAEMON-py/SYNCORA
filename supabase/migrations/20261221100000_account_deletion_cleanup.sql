-- 10.4 Privacy: deleting an account must leave nothing about the person behind.
--
-- Found while checking 10.4: two Supabase Auth tables are NOT cleaned up when auth.users
-- rows are deleted:
--   * auth.audit_log_entries keeps the name and e-mail of every login, logout and token
--     refresh (payload actor_name / actor_username, or traits.user_email), with no foreign key.
--   * auth.flow_state (the sign-in hand-off) has a user_id but no foreign key, and can hold
--     Google provider tokens.
-- delete_my_account now removes both (plus any stray refresh tokens) in the same transaction.
-- If the hosting platform doesn't let this function touch those Auth tables, that step is
-- skipped instead of blocking the deletion (rules.md: deletion is never blocked).
--
-- Unchanged otherwise (see 20261217100000_account_deletion.sql).

create or replace function public.delete_my_account(p_confirm text)
returns table (status text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_group uuid;
  v_heir uuid;
begin
  if v_uid is null or not exists (select 1 from public.profiles p where p.id = v_uid) then
    return query select 'forbidden'::text;
    return;
  end if;
  if not public.rate_limit_check('account_delete:' || v_uid, 10, 3600) then
    return query select 'rate_limited'::text;
    return;
  end if;
  if p_confirm is null or btrim(p_confirm) <> 'DELETE' then
    return query select 'invalid_input'::text;
    return;
  end if;

  -- Lock every group you own, so nobody joins or leaves one while it changes hands.
  perform 1 from public.groups g where g.owner_id = v_uid order by g.id for update;

  for v_group in select g.id from public.groups g where g.owner_id = v_uid order by g.id loop
    select m.user_id into v_heir
      from public.memberships m
     where m.group_id = v_group and m.user_id <> v_uid
     order by (m.role = 'admin') desc, m.joined_at, m.user_id
     limit 1;
    if v_heir is null then
      -- You are alone in it: the group goes with you.
      delete from public.groups g where g.id = v_group;
    else
      -- One owner per group: your row out first, then the heir in.
      delete from public.memberships m where m.group_id = v_group and m.user_id = v_uid;
      update public.memberships m set role = 'owner'
       where m.group_id = v_group and m.user_id = v_heir;
      update public.groups g set owner_id = v_heir where g.id = v_group;
    end if;
  end loop;

  -- Rate-limit counters carry the user id in their key (e.g. 'group_create:<id>').
  delete from public.rate_limits rl where rl.key like '%:' || v_uid::text;

  -- 10.4 Supabase Auth leftovers that don't cascade (see the header).
  select u.email into v_email from auth.users u where u.id = v_uid;
  begin
    delete from auth.audit_log_entries a
     where a.payload->>'actor_id' = v_uid::text
        or a.payload->'traits'->>'user_id' = v_uid::text
        or (v_email is not null and (a.payload->>'actor_username' = v_email
                                     or a.payload->'traits'->>'user_email' = v_email));
    delete from auth.flow_state f where f.user_id = v_uid;
    delete from auth.refresh_tokens r where r.user_id = v_uid::text;
  exception when insufficient_privilege or undefined_table or undefined_column then
    -- Not allowed (or not present) on this platform: the rest still goes ahead.
    null;
  end;

  -- Everything else cascades from the user row.
  delete from auth.users u where u.id = v_uid;
  return query select 'deleted'::text;
end;
$$;

revoke execute on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;

-- One-time clean-up: remove what earlier deletions left behind (accounts that no longer
-- exist). Skipped where the platform doesn't allow it.
do $$
begin
  delete from auth.audit_log_entries a
   where coalesce(a.payload->>'actor_id', a.payload->'traits'->>'user_id') is not null
     and not exists (
       select 1 from auth.users u
        where u.id::text in (a.payload->>'actor_id', a.payload->'traits'->>'user_id'));
  delete from auth.flow_state f
   where f.user_id is not null and not exists (select 1 from auth.users u where u.id = f.user_id);
exception when insufficient_privilege or undefined_table or undefined_column then
  null;
end $$;
