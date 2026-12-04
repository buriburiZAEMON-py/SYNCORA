-- Phase 4: events with reminder rules (4.1, 4.4, 4.5) and admin roles (4.6).
--
-- create_event / update_event run as the CALLER (security invoker), so the RLS policies on
-- events and reminder_rules from 20261204100200 still decide who may do what. They exist only
-- to make "event + its reminder rules" one transaction: either everything is saved or nothing.

-- ---------------------------------------------------------------------------
-- 4.1 + 4.5 Create an event and its reminder rules atomically.
-- ---------------------------------------------------------------------------
create function public.create_event(
  p_group_id uuid,
  p_title text,
  p_description text,
  p_deadline_at timestamptz,
  p_offsets integer[]
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_event_id uuid;
begin
  if p_offsets is null or cardinality(p_offsets) > 10 then
    raise exception 'between 0 and 10 reminder offsets are allowed' using errcode = '22023';
  end if;

  -- RLS: only members may insert, and only as themselves.
  insert into public.events (group_id, title, description, deadline_at, created_by)
  values (p_group_id, btrim(p_title), coalesce(p_description, ''), p_deadline_at, (select auth.uid()))
  returning id into v_event_id;

  insert into public.reminder_rules (event_id, offset_minutes)
  select v_event_id, o from (select distinct unnest(p_offsets) as o) s;

  return v_event_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4.4 + 4.5 Edit an event and replace its reminder rules atomically.
-- Returns false when the event doesn't exist or the caller may not manage it (RLS hid it).
-- ---------------------------------------------------------------------------
create function public.update_event(
  p_event_id uuid,
  p_title text,
  p_description text,
  p_deadline_at timestamptz,
  p_offsets integer[]
)
returns boolean
language plpgsql
volatile
security invoker
set search_path = ''
as $$
begin
  if p_offsets is null or cardinality(p_offsets) > 10 then
    raise exception 'between 0 and 10 reminder offsets are allowed' using errcode = '22023';
  end if;

  -- RLS: only the creator (still a member) or a group admin/owner can update.
  update public.events
     set title = btrim(p_title),
         description = coalesce(p_description, ''),
         deadline_at = p_deadline_at
   where id = p_event_id;
  if not found then
    return false;
  end if;

  -- Rules removed from the list go away (their reminders cascade); new ones are added;
  -- unchanged ones keep their id so their reminder history stays intact.
  delete from public.reminder_rules
   where event_id = p_event_id
     and offset_minutes <> all (p_offsets);

  insert into public.reminder_rules (event_id, offset_minutes)
  select p_event_id, o from (select distinct unnest(p_offsets) as o) s
  on conflict (event_id, offset_minutes) do nothing;

  return true;
end;
$$;

revoke execute on function
  public.create_event(uuid, text, text, timestamptz, integer[]),
  public.update_event(uuid, text, text, timestamptz, integer[])
from public, anon;
grant execute on function
  public.create_event(uuid, text, text, timestamptz, integer[]),
  public.update_event(uuid, text, text, timestamptz, integer[])
to authenticated;

-- ---------------------------------------------------------------------------
-- 4.4 A changed deadline marks the event's pending reminders for rebuild.
-- They are kept (traceable) as 'skipped' with the reason; the reminder engine (Phase 6)
-- schedules fresh ones from the new deadline.
-- ---------------------------------------------------------------------------
create function public.mark_reminders_for_rebuild()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reminders
     set status = 'skipped',
         last_error = 'rescheduled: deadline changed'
   where event_id = new.id
     and status = 'pending';
  return null;
end;
$$;

revoke execute on function public.mark_reminders_for_rebuild() from public, anon, authenticated;

create trigger events_deadline_changed
  after update of deadline_at on public.events
  for each row
  when (old.deadline_at is distinct from new.deadline_at)
  execute function public.mark_reminders_for_rebuild();

-- ---------------------------------------------------------------------------
-- 4.6 Admin roles. Only the owner promotes or demotes; unlimited admins; the owner's own
-- row never changes. Direct updates on memberships stay revoked (20261204100200).
-- ---------------------------------------------------------------------------
create function public.set_member_role(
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

  update public.memberships
     set role = p_role
   where group_id = p_group_id and user_id = p_user_id;
  return 'updated';
end;
$$;

revoke execute on function public.set_member_role(uuid, uuid, public.membership_role) from public, anon;
grant execute on function public.set_member_role(uuid, uuid, public.membership_role) to authenticated;
