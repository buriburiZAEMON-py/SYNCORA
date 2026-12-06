-- Delete account (owner request 2026-12-06, part of 10.4): removes the user and every row
-- about them in one transaction. Follows the group lifecycle rules (7.13): a group you own
-- alone is deleted with you; a group you own with other members must be handed over first.
--
-- Deleting the auth.users row cascades to profiles, and from there to memberships,
-- completions, reminders, notifications, devices, calendar feeds, Google links, snoozes,
-- digests, updates, replies and reactions. Events, invites and nudges you created stay with
-- their group, with the creator set to null. The Google side (calendar + token) is cleaned
-- up by the server action before this runs.

-- ---------------------------------------------------------------------------
-- Groups that block deleting your account: you own them and others are still in them.
-- ---------------------------------------------------------------------------
create function public.account_deletion_blockers()
returns table (group_id uuid, group_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name
    from public.groups g
   where auth.uid() is not null
     and g.owner_id = auth.uid()
     and exists (select 1 from public.memberships m
                  where m.group_id = g.id and m.user_id <> auth.uid())
   order by g.name;
$$;

-- ---------------------------------------------------------------------------
-- Delete your account after typing DELETE.
--   deleted / needs_new_owner / invalid_input (confirmation text) / rate_limited / forbidden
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

  -- Lock every group you own, so nobody joins one between the check and the delete.
  perform 1 from public.groups g where g.owner_id = v_uid order by g.id for update;

  if exists (select 1 from public.groups g
              where g.owner_id = v_uid
                and exists (select 1 from public.memberships m
                             where m.group_id = g.id and m.user_id <> v_uid)) then
    return query select 'needs_new_owner'::text;
    return;
  end if;

  -- Groups you own alone go with you (groups.owner_id would otherwise block the delete).
  delete from public.groups g where g.owner_id = v_uid;
  -- Rate-limit counters carry the user id in their key (e.g. 'group_create:<id>').
  delete from public.rate_limits rl where rl.key like '%:' || v_uid::text;
  -- Everything else cascades from the user row.
  delete from auth.users u where u.id = v_uid;
  return query select 'deleted'::text;
end;
$$;

revoke execute on function
  public.account_deletion_blockers(),
  public.delete_my_account(text)
from public, anon;
grant execute on function
  public.account_deletion_blockers(),
  public.delete_my_account(text)
to authenticated;
