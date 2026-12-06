-- Every group with two or more members has one owner AND at least one admin
-- (owner request 2026-12-06). A group with one member just has its owner.
--
--   * Automatic: whenever members join, leave, are removed, delete their account or change
--     role and no admin is left, the longest-serving non-owner member becomes admin
--     (so the second person to join a group becomes its admin).
--   * By choice: the only admin who leaves picks the next admin (hand_over_admin_and_leave);
--     leave_group answers needs_new_admin. The owner can't demote the last admin
--     (set_member_role answers last_admin); make someone else admin first.

-- ---------------------------------------------------------------------------
-- Fill the admin seat if it is empty. Internal: triggers and definer functions only.
-- ---------------------------------------------------------------------------
create function public.ensure_group_admin(p_group_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  -- The group is being deleted (cascade): nothing to fill.
  if not exists (select 1 from public.groups g where g.id = p_group_id) then
    return;
  end if;
  if exists (select 1 from public.memberships m
              where m.group_id = p_group_id and m.role = 'admin') then
    return;
  end if;
  update public.memberships m set role = 'admin'
   where m.group_id = p_group_id
     and m.user_id = (select m2.user_id from public.memberships m2
                       where m2.group_id = p_group_id and m2.role = 'member'
                       order by m2.joined_at, m2.user_id
                       limit 1);
end;
$$;

revoke execute on function public.ensure_group_admin(uuid) from public, anon, authenticated;

create function public.memberships_keep_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.ensure_group_admin(coalesce(new.group_id, old.group_id));
  return null;
end;
$$;

revoke execute on function public.memberships_keep_admin() from public, anon, authenticated;

create trigger memberships_keep_admin
  after insert or delete or update of role on public.memberships
  for each row execute function public.memberships_keep_admin();

-- Existing groups: fill the seat now.
select public.ensure_group_admin(g.id) from public.groups g;

-- ---------------------------------------------------------------------------
-- Leave a group (replaces 20261215100000): adds needs_new_admin for the only admin while
-- other members (not counting the owner) would stay.
--   left / group_deleted / needs_new_owner / needs_new_admin / not_member / not_found / forbidden
-- ---------------------------------------------------------------------------
create or replace function public.leave_group(p_group_id uuid)
returns table (status text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role public.membership_role;
begin
  if v_uid is null then
    return query select 'forbidden'::text;
    return;
  end if;
  -- Lock the group so two people leaving at once can't both think the other stays.
  perform 1 from public.groups g where g.id = p_group_id for update;
  if not found then
    return query select 'not_found'::text;
    return;
  end if;

  select m.role into v_role
    from public.memberships m where m.group_id = p_group_id and m.user_id = v_uid;
  if v_role is null then
    return query select 'not_member'::text;
    return;
  end if;

  if v_role = 'admin'
     and not exists (select 1 from public.memberships m
                      where m.group_id = p_group_id and m.role = 'admin' and m.user_id <> v_uid)
     and exists (select 1 from public.memberships m
                  where m.group_id = p_group_id and m.role = 'member') then
    return query select 'needs_new_admin'::text;
    return;
  end if;

  if v_role <> 'owner' then
    delete from public.memberships m where m.group_id = p_group_id and m.user_id = v_uid;
    return query select 'left'::text;
    return;
  end if;

  if exists (select 1 from public.memberships m
              where m.group_id = p_group_id and m.user_id <> v_uid) then
    return query select 'needs_new_owner'::text;
    return;
  end if;

  delete from public.groups g where g.id = p_group_id;
  return query select 'group_deleted'::text;
end;
$$;

-- ---------------------------------------------------------------------------
-- The only admin names the next admin and leaves, in one transaction.
--   left / forbidden (you are not an admin) / not_member (they aren't a plain member here)
--   / not_found / invalid_input (yourself)
-- ---------------------------------------------------------------------------
create function public.hand_over_admin_and_leave(p_group_id uuid, p_new_admin_id uuid)
returns table (status text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return query select 'forbidden'::text;
    return;
  end if;
  if p_new_admin_id is null or p_new_admin_id = v_uid then
    return query select 'invalid_input'::text;
    return;
  end if;
  perform 1 from public.groups g where g.id = p_group_id for update;
  if not found then
    return query select 'not_found'::text;
    return;
  end if;
  if not exists (select 1 from public.memberships m
                  where m.group_id = p_group_id and m.user_id = v_uid and m.role = 'admin') then
    return query select 'forbidden'::text;
    return;
  end if;
  if not exists (select 1 from public.memberships m
                  where m.group_id = p_group_id and m.user_id = p_new_admin_id
                    and m.role = 'member') then
    return query select 'not_member'::text;
    return;
  end if;

  -- New admin in first, so the automatic rule has nothing to fill.
  update public.memberships m set role = 'admin'
   where m.group_id = p_group_id and m.user_id = p_new_admin_id;
  delete from public.memberships m where m.group_id = p_group_id and m.user_id = v_uid;
  return query select 'left'::text;
end;
$$;

revoke execute on function public.hand_over_admin_and_leave(uuid, uuid) from public, anon;
grant execute on function public.hand_over_admin_and_leave(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4.6 roles (replaces 20261206100000): the last admin can't be demoted.
--   updated / last_admin / invalid_input / forbidden / not_found / not_authenticated
-- ---------------------------------------------------------------------------
create or replace function public.set_member_role(
  p_group_id uuid,
  p_user_id uuid,
  p_role public.membership_role
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target public.membership_role;
begin
  if v_uid is null then
    return 'not_authenticated';
  end if;
  if p_role is null or p_role not in ('admin', 'member') then
    return 'invalid_input';
  end if;
  if not exists (
    select 1 from public.memberships m
     where m.group_id = p_group_id and m.user_id = v_uid and m.role = 'owner'
  ) then
    return 'forbidden';
  end if;
  -- Lock the group so two demotions at once can't both pass the last-admin check.
  perform 1 from public.groups g where g.id = p_group_id for update;

  select m.role into v_target
    from public.memberships m
   where m.group_id = p_group_id and m.user_id = p_user_id
   for update;
  if v_target is null then
    return 'not_found';
  end if;
  if v_target = 'owner' then
    return 'forbidden';
  end if;
  if v_target = 'admin' and p_role = 'member'
     and not exists (select 1 from public.memberships m
                      where m.group_id = p_group_id and m.role = 'admin'
                        and m.user_id <> p_user_id) then
    return 'last_admin';
  end if;

  update public.memberships
     set role = p_role
   where group_id = p_group_id and user_id = p_user_id;
  return 'updated';
end;
$$;
