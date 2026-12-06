-- Delete account (owner request 2026-12-06, part of 10.4): removes the user and every row
-- about them in one transaction. Never blocked: in a group you own with other members, the
-- longest-serving admin becomes the owner (no admin: the longest-serving member). A group you
-- own alone is deleted with you. The "always one admin" rule (20261218100000) then fills the
-- admin seat if needed.
--
-- Deleting the auth.users row cascades to profiles, and from there to memberships,
-- completions, reminders, notifications, devices, calendar feeds, Google links, snoozes,
-- digests, updates, replies and reactions. Events, invites and nudges you created stay with
-- their group, with the creator set to null. The Google side (calendar + token) is cleaned
-- up by the server action before this runs.

-- ---------------------------------------------------------------------------
-- Delete your account after typing DELETE.
--   deleted / invalid_input (confirmation text) / rate_limited / forbidden
-- ---------------------------------------------------------------------------
create function public.delete_my_account(p_confirm text)
returns table (status text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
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
  -- Everything else cascades from the user row.
  delete from auth.users u where u.id = v_uid;
  return query select 'deleted'::text;
end;
$$;

revoke execute on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
