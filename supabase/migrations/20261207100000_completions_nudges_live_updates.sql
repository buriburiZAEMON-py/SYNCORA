-- Phase 5: nudges (5.3), clean-up when someone leaves a group (5.1/5.2/5.4 stay correct),
-- and live updates through Supabase Realtime (5.5).
-- Completions and event_assignments already exist with RLS (20261204100200): members read,
-- you mark only yourself done, creators/admins manage assignments.

-- ---------------------------------------------------------------------------
-- 5.3 Nudges: a record of every nudge, used to enforce the limit.
-- ---------------------------------------------------------------------------
create table public.nudges (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  from_user uuid references public.profiles (id) on delete set null,
  to_user uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (from_user is distinct from to_user)
);
alter table public.nudges enable row level security;
create index nudges_event_to_user_created_idx on public.nudges (event_id, to_user, created_at desc);
create index nudges_from_user_idx on public.nudges (from_user);
create index nudges_to_user_idx on public.nudges (to_user);

-- You see nudges you sent or received. Nobody writes directly: only send_nudge does.
create policy "nudges: sender and receiver read"
  on public.nudges for select to authenticated
  using (to_user = (select auth.uid()) or from_user = (select auth.uid()));
revoke insert, update, delete on table public.nudges from authenticated;

-- One nudge per pending member per event every 12 hours (from anyone), and at most
-- 20 nudges per sender per hour. Only before the deadline, only to members who aren't done.
create function public.send_nudge(p_event_id uuid, p_to_user uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_group uuid;
  v_deadline timestamptz;
begin
  if v_uid is null then
    return 'not_authenticated';
  end if;
  if not public.rate_limit_check('nudge:' || v_uid, 20, 3600) then
    return 'rate_limited';
  end if;

  select e.group_id, e.deadline_at into v_group, v_deadline
    from public.events e where e.id = p_event_id;
  if v_group is null or not public.is_group_member(v_group) then
    return 'not_found';
  end if;
  if p_to_user is null or p_to_user = v_uid then
    return 'invalid_input';
  end if;
  if not exists (select 1 from public.memberships m where m.group_id = v_group and m.user_id = p_to_user) then
    return 'not_found';
  end if;
  if v_deadline <= now() then
    return 'closed';
  end if;
  if exists (select 1 from public.completions c where c.event_id = p_event_id and c.user_id = p_to_user) then
    return 'already_done';
  end if;

  -- Serialize nudges for the same (event, person) so two people clicking at once can't both
  -- get through the 12-hour check.
  perform pg_advisory_xact_lock(hashtextextended(p_event_id::text || ':' || p_to_user::text, 0));
  if exists (
    select 1 from public.nudges n
     where n.event_id = p_event_id and n.to_user = p_to_user
       and n.created_at > now() - interval '12 hours'
  ) then
    return 'too_soon';
  end if;

  insert into public.nudges (event_id, from_user, to_user) values (p_event_id, v_uid, p_to_user);
  return 'sent';
end;
$$;

revoke execute on function public.send_nudge(uuid, uuid) from public, anon;
grant execute on function public.send_nudge(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- When someone leaves or is removed, drop their completions and assignments in that group,
-- so "3 of 5 done" only ever counts current members.
-- ---------------------------------------------------------------------------
create function public.cleanup_after_membership_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.completions c
   using public.events e
   where c.event_id = e.id and e.group_id = old.group_id and c.user_id = old.user_id;
  delete from public.event_assignments a
   using public.events e
   where a.event_id = e.id and e.group_id = old.group_id and a.user_id = old.user_id;
  return null;
end;
$$;

revoke execute on function public.cleanup_after_membership_removed() from public, anon, authenticated;

create trigger memberships_cleanup_after_delete
  after delete on public.memberships
  for each row execute function public.cleanup_after_membership_removed();

-- ---------------------------------------------------------------------------
-- 5.5 Live updates (architecture.md §7.12, rules.md §7).
-- Every change in a group sends a SIGNAL (table, kind of change, ids; no content) to the
-- private Realtime topic "group:<group_id>". Pages then re-read through the normal RLS path.
-- ---------------------------------------------------------------------------

-- "group:<uuid>" -> uuid, anything else -> null (so a malformed topic can never error or match).
create function public.group_id_from_topic(p_topic text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_topic ~ '^group:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then substr(p_topic, 7)::uuid
  end;
$$;

grant execute on function public.group_id_from_topic(text) to authenticated;

create function public.broadcast_group_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_group uuid;
  v_event uuid;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;

  if tg_table_name = 'events' then
    v_group := r.group_id;
    v_event := r.id;
  elsif tg_table_name in ('memberships', 'invites') then
    v_group := r.group_id;
  else
    -- completions, event_assignments, reminder_rules, nudges. If the event itself is being
    -- deleted (cascade), it's gone already: the events trigger sends that signal.
    v_event := r.event_id;
    v_group := public.event_group_id(v_event);
  end if;

  if v_group is null then
    return null;
  end if;

  -- A live-update hiccup must never block or undo a real change.
  begin
    perform realtime.send(
      jsonb_build_object('table', tg_table_name, 'op', tg_op, 'event_id', v_event),
      'changed',
      'group:' || v_group::text,
      true
    );
  exception when others then
    null;
  end;
  return null;
end;
$$;

revoke execute on function public.broadcast_group_change() from public, anon, authenticated;

create trigger events_broadcast after insert or update or delete on public.events
  for each row execute function public.broadcast_group_change();
create trigger memberships_broadcast after insert or update or delete on public.memberships
  for each row execute function public.broadcast_group_change();
create trigger invites_broadcast after insert or update or delete on public.invites
  for each row execute function public.broadcast_group_change();
create trigger completions_broadcast after insert or update or delete on public.completions
  for each row execute function public.broadcast_group_change();
create trigger event_assignments_broadcast after insert or update or delete on public.event_assignments
  for each row execute function public.broadcast_group_change();
create trigger reminder_rules_broadcast after insert or update or delete on public.reminder_rules
  for each row execute function public.broadcast_group_change();
create trigger nudges_broadcast after insert or update or delete on public.nudges
  for each row execute function public.broadcast_group_change();

-- Who may LISTEN: only members of the group in the topic. No insert policy, so browsers can't
-- send broadcasts themselves. realtime.messages is created by the Realtime service; this
-- migration requires it (Supabase hosted and `supabase start` both provide it).
create policy "group members receive their group's signals"
  on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and public.is_group_member(public.group_id_from_topic((select realtime.topic())))
  );
