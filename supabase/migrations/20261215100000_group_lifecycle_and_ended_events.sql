-- Owner decisions 2026-12-05 (prd F2/F4, architecture §5/§7, rules §7):
--   * An event whose deadline has passed is deleted with EVERYTHING about it (completions,
--     assignments, reminder rules, reminders, notifications, updates, replies, reactions,
--     nudges, snoozes). Pages hide it at once; a job deletes it every 10 minutes.
--   * A group with no members left is deleted (events, invites and the rest cascade).
--   * Everyone can leave a group. The owner of a group with other members first hands
--     ownership to one of them. An owner who is the only member deletes the group by leaving.
--   * Only the owner deletes a group, after typing its name.

-- ---------------------------------------------------------------------------
-- Notifications go with their event (they used to stay behind with event_id = null).
-- ---------------------------------------------------------------------------
delete from public.notifications where event_id is null and kind in ('reminder', 'nudge', 'update');

alter table public.notifications drop constraint notifications_event_id_fkey;
alter table public.notifications
  add constraint notifications_event_id_fkey
  foreign key (event_id) references public.events (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Calendar feed and Google Calendar: upcoming events only (ended ones are gone).
-- ---------------------------------------------------------------------------
create or replace function public.calendar_feed_events(p_user_id uuid)
returns table (
  event_id uuid,
  group_id uuid,
  group_name text,
  title text,
  description text,
  deadline_at timestamptz,
  ics_sequence integer,
  updated_at timestamptz,
  offsets integer[],
  done boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.group_id, g.name, e.title, e.description, e.deadline_at, e.ics_sequence,
         e.updated_at,
         coalesce(
           (select array_agg(r.offset_minutes order by r.offset_minutes desc)
              from public.reminder_rules r where r.event_id = e.id and r.escalation_level = 0),
           '{}'::integer[]
         ),
         exists (select 1 from public.completions c
                  where c.event_id = e.id and c.user_id = p_user_id)
    from public.events e
    join public.groups g on g.id = e.group_id
    join public.memberships m on m.group_id = e.group_id and m.user_id = p_user_id
   where e.deadline_at > now()
   order by e.deadline_at
   limit 500;
$$;

-- ---------------------------------------------------------------------------
-- Delete every ended event. Returns the members (with Google Calendar connected) of the
-- groups that lost events, so the job can remove the events from their Google calendars.
-- ---------------------------------------------------------------------------
create function public.purge_ended_events()
returns table (user_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_groups uuid[];
begin
  with gone as (
    delete from public.events e where e.deadline_at <= now() returning e.group_id
  )
  select coalesce(array_agg(distinct gone.group_id), '{}'::uuid[]) into v_groups from gone;

  return query
    select distinct m.user_id
      from public.memberships m
      join public.google_calendar_links l on l.user_id = m.user_id and l.status = 'active'
     where m.group_id = any (v_groups);
end;
$$;

revoke execute on function public.purge_ended_events() from public, anon, authenticated;
grant execute on function public.purge_ended_events() to service_role;

-- ---------------------------------------------------------------------------
-- A group with no members left is deleted.
-- ---------------------------------------------------------------------------
create function public.delete_group_when_empty()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.memberships m where m.group_id = old.group_id) then
    delete from public.groups g where g.id = old.group_id;
  end if;
  return null;
end;
$$;

revoke execute on function public.delete_group_when_empty() from public, anon, authenticated;

create trigger memberships_delete_empty_group
  after delete on public.memberships
  for each row execute function public.delete_group_when_empty();

-- ---------------------------------------------------------------------------
-- Leave a group.
--   left            -> you were a member or admin and have left
--   group_deleted   -> you were the owner and the only member: the group is deleted
--   needs_new_owner -> you own a group with other members: hand it over first
--   not_member / not_found / forbidden
-- ---------------------------------------------------------------------------
create function public.leave_group(p_group_id uuid)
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
-- The owner hands the group to another member and leaves, in one transaction.
--   left / forbidden (you are not the owner) / not_member (new owner isn't in the group)
--   / not_found / invalid_input (yourself)
-- ---------------------------------------------------------------------------
create function public.transfer_ownership_and_leave(p_group_id uuid, p_new_owner_id uuid)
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
  if p_new_owner_id is null or p_new_owner_id = v_uid then
    return query select 'invalid_input'::text;
    return;
  end if;
  perform 1 from public.groups g where g.id = p_group_id for update;
  if not found then
    return query select 'not_found'::text;
    return;
  end if;
  if not exists (select 1 from public.memberships m
                  where m.group_id = p_group_id and m.user_id = v_uid and m.role = 'owner') then
    return query select 'forbidden'::text;
    return;
  end if;
  if not exists (select 1 from public.memberships m
                  where m.group_id = p_group_id and m.user_id = p_new_owner_id) then
    return query select 'not_member'::text;
    return;
  end if;

  -- Old owner out first (one owner per group), then the new owner in.
  delete from public.memberships m where m.group_id = p_group_id and m.user_id = v_uid;
  update public.memberships m set role = 'owner'
   where m.group_id = p_group_id and m.user_id = p_new_owner_id;
  update public.groups g set owner_id = p_new_owner_id where g.id = p_group_id;
  return query select 'left'::text;
end;
$$;

-- ---------------------------------------------------------------------------
-- The owner deletes the group after typing its name exactly.
--   deleted / name_mismatch / forbidden / not_found
-- ---------------------------------------------------------------------------
create function public.delete_group(p_group_id uuid, p_confirm_name text)
returns table (status text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text;
begin
  if v_uid is null then
    return query select 'forbidden'::text;
    return;
  end if;
  select g.name into v_name from public.groups g where g.id = p_group_id for update;
  if not found then
    return query select 'not_found'::text;
    return;
  end if;
  if not exists (select 1 from public.memberships m
                  where m.group_id = p_group_id and m.user_id = v_uid and m.role = 'owner') then
    return query select 'forbidden'::text;
    return;
  end if;
  if p_confirm_name is null or btrim(p_confirm_name) <> btrim(v_name) then
    return query select 'name_mismatch'::text;
    return;
  end if;

  delete from public.groups g where g.id = p_group_id;
  return query select 'deleted'::text;
end;
$$;

revoke execute on function
  public.leave_group(uuid),
  public.transfer_ownership_and_leave(uuid, uuid),
  public.delete_group(uuid, text)
from public, anon;
grant execute on function
  public.leave_group(uuid),
  public.transfer_ownership_and_leave(uuid, uuid),
  public.delete_group(uuid, text)
to authenticated;
