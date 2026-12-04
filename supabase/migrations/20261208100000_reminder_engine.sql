-- Phase 6: reminder engine (architecture.md §7.5 + the daily-planner note, rules.md §11).
-- Only the server (service role, inside Inngest functions) calls these functions.

-- ---------------------------------------------------------------------------
-- 6.4 In-app notifications (the reminder list; also used for nudges/digest later).
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('reminder', 'nudge', 'digest')),
  event_id uuid references public.events (id) on delete set null,
  reminder_id uuid references public.reminders (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  body text not null default '' check (char_length(body) <= 500),
  -- In-app links only (never an external URL).
  link text check (link is null or link ~ '^/[A-Za-z0-9/_-]*$'),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  -- Exactly-once: one notification per reminder row.
  unique (reminder_id)
);
alter table public.notifications enable row level security;
create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_event_id_idx on public.notifications (event_id);

create policy "notifications: read own"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "notifications: mark own read"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "notifications: delete own"
  on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update on table public.notifications from authenticated;
grant update (read_at) on table public.notifications to authenticated;

-- ---------------------------------------------------------------------------
-- Reminder identity includes send_at (rules.md §5): a rescheduled reminder is a new
-- reminder, so it can fire again at its new time; the old one stays as history.
-- ---------------------------------------------------------------------------
alter table public.reminders drop constraint reminders_event_id_user_id_rule_id_channel_key;
alter table public.reminders
  add constraint reminders_event_user_rule_send_at_channel_key
  unique (event_id, user_id, rule_id, send_at, channel);
create index reminders_rule_send_at_idx on public.reminders (rule_id, send_at);

-- Which send_at the planner has already started a sleeping run for (server-managed;
-- authenticated users can only update offset_minutes and escalation_level).
alter table public.reminder_rules add column scheduled_send_at timestamptz;

-- ---------------------------------------------------------------------------
-- Planner, in three steps so nothing is ever lost (find -> schedule in Inngest -> mark):
-- a crash between steps can at most cause a duplicate sleeping run, and duplicates are
-- harmless because delivery is exactly-once.
--  * p_event_id given (event created/changed): every rule of that event inside the window.
--    Its old runs were cancelled, so all are scheduled again.
--  * p_event_id null (daily cron): rules whose current send_at isn't scheduled yet.
-- ---------------------------------------------------------------------------
create function public.due_reminder_slots(p_event_id uuid, p_horizon_seconds integer)
returns table (event_id uuid, rule_id uuid, send_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
begin
  if p_horizon_seconds is null or p_horizon_seconds < 60 or p_horizon_seconds > 2592000 then
    raise exception 'horizon must be between 1 minute and 30 days' using errcode = '22023';
  end if;

  return query
  select e.id, r.id, e.deadline_at - make_interval(mins => r.offset_minutes)
    from public.reminder_rules r
    join public.events e on e.id = r.event_id
   where e.deadline_at - make_interval(mins => r.offset_minutes) > now()
     and e.deadline_at - make_interval(mins => r.offset_minutes)
           <= now() + make_interval(secs => p_horizon_seconds)
     and (
       e.id = p_event_id
       or (p_event_id is null
           and r.scheduled_send_at is distinct from e.deadline_at - make_interval(mins => r.offset_minutes))
     )
   order by 3;
end;
$fn$;

-- Record that runs were started for these (rule, send_at) pairs.
create function public.mark_reminder_slots_scheduled(p_rule_ids uuid[], p_send_ats timestamptz[])
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $fn$
declare
  v_n integer;
begin
  if cardinality(p_rule_ids) is distinct from cardinality(p_send_ats) then
    raise exception 'rule ids and send times must pair up' using errcode = '22023';
  end if;
  update public.reminder_rules r
     set scheduled_send_at = x.send_at
    from unnest(p_rule_ids, p_send_ats) as x(rule_id, send_at)
   where r.id = x.rule_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$fn$;

-- "3 days before" style text for the notification body (mirrors src/lib/time formatOffset).
create function public.reminder_offset_label(p_minutes integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_minutes = 0 then 'Due now'
    when p_minutes % 10080 = 0 then 'Due in ' || (p_minutes / 10080) || case when p_minutes = 10080 then ' week' else ' weeks' end
    when p_minutes % 1440 = 0 then 'Due in ' || (p_minutes / 1440) || case when p_minutes = 1440 then ' day' else ' days' end
    when p_minutes % 60 = 0 then 'Due in ' || (p_minutes / 60) || case when p_minutes = 60 then ' hour' else ' hours' end
    else 'Due in ' || p_minutes || case when p_minutes = 1 then ' minute' else ' minutes' end
  end;
$$;

-- ---------------------------------------------------------------------------
-- 6.3 + 6.4 + 6.5 Deliver one reminder (one rule at one send_at) to every current member,
-- in ONE transaction. It re-reads everything first, so a stale or cancelled-too-late run
-- does nothing. Running it twice (a retry, a duplicate run) delivers nothing new.
-- ---------------------------------------------------------------------------
create function public.deliver_reminder_slot(p_event_id uuid, p_rule_id uuid, p_send_at timestamptz)
returns table (status text, delivered integer, skipped integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event public.events;
  v_offset integer;
  v_delivered integer := 0;
  v_skipped integer := 0;
  v_n integer;
begin
  -- One delivery per slot at a time (two duplicate runs waking together queue up here).
  perform pg_advisory_xact_lock(hashtextextended(p_rule_id::text || '@' || p_send_at::text, 0));

  select * into v_event from public.events e where e.id = p_event_id;
  if v_event.id is null then
    return query select 'event_gone'::text, 0, 0;
    return;
  end if;

  select r.offset_minutes into v_offset
    from public.reminder_rules r where r.id = p_rule_id and r.event_id = p_event_id;
  if v_offset is null then
    return query select 'rule_gone'::text, 0, 0;
    return;
  end if;

  -- The deadline (or the rule's offset) changed after this run was scheduled.
  if v_event.deadline_at - make_interval(mins => v_offset) <> p_send_at then
    update public.reminders rm
       set status = 'skipped', last_error = 'rescheduled'
     where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.status in ('pending', 'failed');
    return query select 'stale'::text, 0, 0;
    return;
  end if;

  -- One row per current member (members who joined after scheduling are included).
  insert into public.reminders (event_id, user_id, rule_id, send_at, channel)
  select p_event_id, m.user_id, p_rule_id, p_send_at, 'in_app'
    from public.memberships m
   where m.group_id = v_event.group_id
  on conflict (event_id, user_id, rule_id, send_at, channel) do nothing;

  -- Skip people who already finished.
  update public.reminders rm
     set status = 'skipped', last_error = 'already done'
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.status in ('pending', 'failed')
     and exists (select 1 from public.completions c where c.event_id = p_event_id and c.user_id = rm.user_id);
  get diagnostics v_n = row_count;
  v_skipped := v_skipped + v_n;

  -- Skip people who are no longer in the group.
  update public.reminders rm
     set status = 'skipped', last_error = 'not a member'
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.status in ('pending', 'failed')
     and not exists (select 1 from public.memberships m where m.group_id = v_event.group_id and m.user_id = rm.user_id);
  get diagnostics v_n = row_count;
  v_skipped := v_skipped + v_n;

  -- Claim and deliver: mark sent and write the in-app notification together.
  with claimed as (
    update public.reminders rm
       set status = 'sent', sent_at = now(), attempt_count = rm.attempt_count + 1, last_error = null
     where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.status in ('pending', 'failed')
    returning rm.id, rm.user_id
  ), written as (
    insert into public.notifications (user_id, kind, event_id, reminder_id, title, body, link)
    select c.user_id, 'reminder', p_event_id, c.id, v_event.title,
           public.reminder_offset_label(v_offset),
           '/groups/' || v_event.group_id || '/events/' || v_event.id
      from claimed c
    on conflict (reminder_id) do nothing
    returning 1
  )
  select count(*)::integer into v_delivered from written;

  return query select 'delivered'::text, v_delivered, v_skipped;
end;
$$;

-- After Inngest has given up retrying: record the failure (no personal content in the text).
create function public.fail_reminder_slot(p_rule_id uuid, p_send_at timestamptz, p_error text)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  update public.reminders rm
     set status = 'failed',
         attempt_count = rm.attempt_count + 1,
         last_error = left(coalesce(p_error, 'unknown error'), 500)
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.status = 'pending';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke execute on function
  public.due_reminder_slots(uuid, integer),
  public.mark_reminder_slots_scheduled(uuid[], timestamptz[]),
  public.deliver_reminder_slot(uuid, uuid, timestamptz),
  public.fail_reminder_slot(uuid, timestamptz, text)
from public, anon, authenticated;
grant execute on function
  public.due_reminder_slots(uuid, integer),
  public.mark_reminder_slots_scheduled(uuid[], timestamptz[]),
  public.deliver_reminder_slot(uuid, uuid, timestamptz),
  public.fail_reminder_slot(uuid, timestamptz, text)
to service_role;
