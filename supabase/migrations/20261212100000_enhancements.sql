-- Phase 9: templates (category), escalating reminders, snooze, weekly digest
-- (prd.md F13-F16, architecture.md §7.10, rules.md §11-12).

-- ===========================================================================
-- 9.2 Escalation schedule: extra reminders near the deadline, each more urgent. They are
-- ordinary reminder rules with escalation_level > 0, so the planner, the send-time
-- re-check (done people are skipped) and exactly-once all apply unchanged.
-- ===========================================================================
create function public.escalation_schedule()
returns table (offset_minutes integer, level smallint)
language sql
immutable
set search_path = ''
as $$
  values (360, 1::smallint), (180, 1::smallint), (90, 2::smallint), (30, 2::smallint), (10, 3::smallint);
$$;

-- The rules an event should have: the chosen offsets (level 0) plus, when escalating, the
-- schedule above. If an offset is in both, the higher level wins.
create function public.desired_reminder_rules(p_offsets integer[], p_escalate boolean)
returns table (offset_minutes integer, level smallint)
language sql
immutable
set search_path = ''
as $$
  select o, max(l)::smallint
    from (
      select distinct unnest(p_offsets) as o, 0::smallint as l
      union all
      select s.offset_minutes, s.level from public.escalation_schedule() s where p_escalate
    ) x
   group by o;
$$;

drop function public.create_event(uuid, text, text, timestamptz, integer[]);
drop function public.update_event(uuid, text, text, timestamptz, integer[]);

create function public.create_event(
  p_group_id uuid,
  p_title text,
  p_description text,
  p_deadline_at timestamptz,
  p_offsets integer[],
  p_category text default null,
  p_escalate boolean default false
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
  insert into public.events (group_id, title, description, category, deadline_at, created_by)
  values (p_group_id, btrim(p_title), coalesce(p_description, ''), p_category, p_deadline_at,
          (select auth.uid()))
  returning id into v_event_id;

  insert into public.reminder_rules (event_id, offset_minutes, escalation_level)
  select v_event_id, d.offset_minutes, d.level
    from public.desired_reminder_rules(p_offsets, coalesce(p_escalate, false)) d;

  return v_event_id;
end;
$$;

create function public.update_event(
  p_event_id uuid,
  p_title text,
  p_description text,
  p_deadline_at timestamptz,
  p_offsets integer[],
  p_category text default null,
  p_escalate boolean default false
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
         category = p_category,
         deadline_at = p_deadline_at
   where id = p_event_id;
  if not found then
    return false;
  end if;

  -- Removed rules go (their reminders cascade); unchanged ones keep their id (history stays);
  -- a changed escalation level is updated in place; new ones are added.
  delete from public.reminder_rules r
   where r.event_id = p_event_id
     and r.offset_minutes not in (
       select d.offset_minutes from public.desired_reminder_rules(p_offsets, coalesce(p_escalate, false)) d
     );

  update public.reminder_rules r
     set escalation_level = d.level
    from public.desired_reminder_rules(p_offsets, coalesce(p_escalate, false)) d
   where r.event_id = p_event_id and r.offset_minutes = d.offset_minutes
     and r.escalation_level <> d.level;

  insert into public.reminder_rules (event_id, offset_minutes, escalation_level)
  select p_event_id, d.offset_minutes, d.level
    from public.desired_reminder_rules(p_offsets, coalesce(p_escalate, false)) d
  on conflict (event_id, offset_minutes) do nothing;

  return true;
end;
$$;

revoke execute on function
  public.create_event(uuid, text, text, timestamptz, integer[], text, boolean),
  public.update_event(uuid, text, text, timestamptz, integer[], text, boolean)
from public, anon;
grant execute on function
  public.create_event(uuid, text, text, timestamptz, integer[], text, boolean),
  public.update_event(uuid, text, text, timestamptz, integer[], text, boolean)
to authenticated;

-- Template keys (9.1). The column already allowed any short key; now only known ones.
alter table public.events
  add constraint events_category_known
  check (category is null or category in ('hackathon', 'birthday', 'exam_week', 'meeting'));

-- What an escalated reminder says (in-app and push).
create function public.escalation_note(p_level smallint)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_level >= 3 then 'Last call: you haven''t marked this done'
    when p_level = 2 then 'Still not done: please finish it soon'
    when p_level = 1 then 'You haven''t marked this done yet'
    else null
  end;
$$;

-- Calendars get alarms only for the chosen reminder times, not the escalation ones
-- (those are for people who haven't finished, which a shared calendar entry can't know).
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
   where e.deadline_at >= now() - interval '30 days'
   order by e.deadline_at
   limit 500;
$$;

-- ===========================================================================
-- 9.3 Snooze: one active snooze per person per event. Reminders due before `until` are
-- skipped for that person; one reminder is delivered at `until` instead (if still pending).
-- ===========================================================================
create table public.snoozes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  until timestamptz not null,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  primary key (user_id, event_id)
);
alter table public.snoozes enable row level security;
create index snoozes_event_id_idx on public.snoozes (event_id);

create policy "snoozes: read own"
  on public.snoozes for select to authenticated
  using (user_id = (select auth.uid()));
create policy "snoozes: cancel own"
  on public.snoozes for delete to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update on table public.snoozes from authenticated;

-- Statuses: snoozed, not_found (no such event or not a member), already_done,
-- invalid_time (not between 1 minute and 8 days ahead, or not before the deadline),
-- rate_limited.
create function public.snooze_event(p_event_id uuid, p_until timestamptz)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
begin
  if v_uid is null then return 'not_found'; end if;
  select * into v_event from public.events e where e.id = p_event_id;
  if v_event.id is null or not exists (
    select 1 from public.memberships m where m.group_id = v_event.group_id and m.user_id = v_uid
  ) then
    return 'not_found';
  end if;
  if exists (select 1 from public.completions c where c.event_id = p_event_id and c.user_id = v_uid) then
    return 'already_done';
  end if;
  if p_until is null or p_until < now() + interval '1 minute' or p_until > now() + interval '8 days'
     or p_until >= v_event.deadline_at then
    return 'invalid_time';
  end if;
  if not public.rate_limit_check('snooze:' || v_uid, 30, 3600) then
    return 'rate_limited';
  end if;

  insert into public.snoozes as s (user_id, event_id, until)
  values (v_uid, p_event_id, p_until)
  on conflict (user_id, event_id)
  do update set until = excluded.until, created_at = now(), delivered_at = null;
  return 'snoozed';
end;
$$;

revoke execute on function public.snooze_event(uuid, timestamptz) from public, anon;
grant execute on function public.snooze_event(uuid, timestamptz) to authenticated;

-- ===========================================================================
-- Push for single notifications (snoozed reminders, digests): the notification row carries
-- its own push state, so claim -> send -> record works exactly like reminder pushes.
-- ===========================================================================
alter table public.notifications
  add column push_status text check (push_status is null or push_status in ('pending', 'sent', 'skipped')),
  add column push_attempts integer not null default 0 check (push_attempts >= 0);

create function public.claim_notification_push(p_notification_id uuid)
returns table (channel_id uuid, endpoint text, p256dh text, auth text,
               title text, body text, link text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n public.notifications;
begin
  select * into v_n from public.notifications n
   where n.id = p_notification_id and n.push_status = 'pending'
   for update;
  if v_n.id is null then return; end if;

  -- A reminder for something you've since finished is not pushed.
  if v_n.kind = 'reminder' and v_n.event_id is not null and exists (
    select 1 from public.completions c where c.event_id = v_n.event_id and c.user_id = v_n.user_id
  ) then
    update public.notifications set push_status = 'skipped' where id = v_n.id;
    return;
  end if;
  if not exists (select 1 from public.notification_channels nc where nc.user_id = v_n.user_id and nc.enabled) then
    update public.notifications set push_status = 'skipped' where id = v_n.id;
    return;
  end if;

  return query
  select nc.id, nc.endpoint, nc.p256dh, nc.auth, v_n.title, v_n.body, v_n.link
    from public.notification_channels nc
   where nc.user_id = v_n.user_id and nc.enabled
   order by nc.id;
end;
$$;

-- p_outcome: 'sent' (a device accepted it) or 'no_device' (every device is gone).
-- Retryable failures are not recorded: the row stays pending and the step is retried.
create function public.record_notification_push(
  p_notification_id uuid,
  p_outcome text,
  p_dead_channels uuid[]
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from public.notification_channels where id = any (coalesce(p_dead_channels, '{}'));
  update public.notifications
     set push_status = case when p_outcome = 'sent' then 'sent' else 'skipped' end,
         push_attempts = push_attempts + 1
   where id = p_notification_id and push_status = 'pending'
     and p_outcome in ('sent', 'no_device');
end;
$$;

-- Deliver a snoozed reminder at `until` (service role, from the Inngest snooze run).
-- Statuses: delivered, replaced (snoozed again or cancelled), event_gone, not_member,
-- already_done, passed (the deadline is over).
create function public.deliver_snoozed_reminder(p_user_id uuid, p_event_id uuid, p_until timestamptz)
returns table (status text, notification_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_snooze public.snoozes;
  v_event public.events;
  v_minutes integer;
  v_id uuid;
begin
  select * into v_snooze from public.snoozes s
   where s.user_id = p_user_id and s.event_id = p_event_id
   for update;
  if v_snooze.user_id is null or v_snooze.until <> p_until or v_snooze.delivered_at is not null then
    return query select 'replaced'::text, null::uuid;
    return;
  end if;

  select * into v_event from public.events e where e.id = p_event_id;
  if v_event.id is null then
    return query select 'event_gone'::text, null::uuid;
    return;
  end if;

  update public.snoozes set delivered_at = now() where user_id = p_user_id and event_id = p_event_id;

  if not exists (select 1 from public.memberships m where m.group_id = v_event.group_id and m.user_id = p_user_id) then
    return query select 'not_member'::text, null::uuid;
    return;
  end if;
  if exists (select 1 from public.completions c where c.event_id = p_event_id and c.user_id = p_user_id) then
    return query select 'already_done'::text, null::uuid;
    return;
  end if;
  if v_event.deadline_at <= now() then
    return query select 'passed'::text, null::uuid;
    return;
  end if;

  v_minutes := greatest(1, round(extract(epoch from (v_event.deadline_at - now())) / 60)::integer);
  insert into public.notifications (user_id, kind, event_id, title, body, link, push_status)
  values (p_user_id, 'reminder', p_event_id, v_event.title,
          'Snoozed reminder · ' || public.reminder_offset_label(v_minutes),
          '/groups/' || v_event.group_id || '/events/' || v_event.id, 'pending')
  returning id into v_id;
  return query select 'delivered'::text, v_id;
end;
$$;

-- ===========================================================================
-- 9.2 + 9.3 Delivery now (a) skips people with an active snooze and (b) adds the escalation
-- note. Otherwise identical to the Phase 7 version.
-- ===========================================================================
create or replace function public.deliver_reminder_slot(p_event_id uuid, p_rule_id uuid, p_send_at timestamptz)
returns table (status text, delivered integer, skipped integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event public.events;
  v_offset integer;
  v_level smallint;
  v_body text;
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

  select r.offset_minutes, r.escalation_level into v_offset, v_level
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

  -- One in-app row per current member (members who joined after scheduling are included).
  insert into public.reminders (event_id, user_id, rule_id, send_at, channel)
  select p_event_id, m.user_id, p_rule_id, p_send_at, 'in_app'
    from public.memberships m
   where m.group_id = v_event.group_id
  on conflict (event_id, user_id, rule_id, send_at, channel) do nothing;

  -- Skip people who already finished.
  update public.reminders rm
     set status = 'skipped', last_error = 'already done'
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.channel = 'in_app'
     and rm.status in ('pending', 'failed')
     and exists (select 1 from public.completions c where c.event_id = p_event_id and c.user_id = rm.user_id);
  get diagnostics v_n = row_count;
  v_skipped := v_skipped + v_n;

  -- Skip people who are no longer in the group.
  update public.reminders rm
     set status = 'skipped', last_error = 'not a member'
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.channel = 'in_app'
     and rm.status in ('pending', 'failed')
     and not exists (select 1 from public.memberships m where m.group_id = v_event.group_id and m.user_id = rm.user_id);
  get diagnostics v_n = row_count;
  v_skipped := v_skipped + v_n;

  -- 9.3 Skip people who snoozed this event past this reminder (they get one at `until`).
  update public.reminders rm
     set status = 'skipped', last_error = 'snoozed'
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.channel = 'in_app'
     and rm.status in ('pending', 'failed')
     and exists (select 1 from public.snoozes s
                  where s.event_id = p_event_id and s.user_id = rm.user_id
                    and s.delivered_at is null and s.until > p_send_at);
  get diagnostics v_n = row_count;
  v_skipped := v_skipped + v_n;

  -- 9.2 Escalated reminders say so.
  v_body := public.reminder_offset_label(v_offset)
            || coalesce(' · ' || public.escalation_note(v_level), '');

  -- Claim and deliver: mark sent and write the in-app notification together.
  with claimed as (
    update public.reminders rm
       set status = 'sent', sent_at = now(), attempt_count = rm.attempt_count + 1, last_error = null
     where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.channel = 'in_app'
       and rm.status in ('pending', 'failed')
    returning rm.id, rm.user_id
  ), written as (
    insert into public.notifications (user_id, kind, event_id, reminder_id, title, body, link)
    select c.user_id, 'reminder', p_event_id, c.id, v_event.title, v_body,
           '/groups/' || v_event.group_id || '/events/' || v_event.id
      from claimed c
    on conflict (reminder_id) do nothing
    returning 1
  )
  select count(*)::integer into v_delivered from written;

  -- Everyone who got the in-app reminder is due a push too (sent by the push step).
  insert into public.reminders (event_id, user_id, rule_id, send_at, channel)
  select p_event_id, rm.user_id, p_rule_id, p_send_at, 'push'
    from public.reminders rm
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.channel = 'in_app' and rm.status = 'sent'
  on conflict (event_id, user_id, rule_id, send_at, channel) do nothing;

  return query select 'delivered'::text, v_delivered, v_skipped;
end;
$$;

-- The push step also returns how urgent the reminder is (level 2+ stays on screen).
drop function public.claim_push_targets(uuid, timestamptz);
create function public.claim_push_targets(p_rule_id uuid, p_send_at timestamptz)
returns table (reminder_id uuid, channel_id uuid, endpoint text, p256dh text, auth text,
               title text, body text, link text, urgent boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update public.reminders rm
     set status = 'skipped', last_error = 'already done'
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.channel = 'push' and rm.status = 'pending'
     and exists (select 1 from public.completions c where c.event_id = rm.event_id and c.user_id = rm.user_id);

  update public.reminders rm
     set status = 'skipped', last_error = 'push off'
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.channel = 'push' and rm.status = 'pending'
     and not exists (select 1 from public.notification_channels nc where nc.user_id = rm.user_id and nc.enabled);

  return query
  select rm.id, nc.id, nc.endpoint, nc.p256dh, nc.auth, n.title, n.body, n.link,
         coalesce((select r.escalation_level >= 2 from public.reminder_rules r where r.id = p_rule_id), false)
    from public.reminders rm
    join public.notification_channels nc on nc.user_id = rm.user_id and nc.enabled
    join public.reminders inapp
      on inapp.rule_id = rm.rule_id and inapp.send_at = rm.send_at
     and inapp.user_id = rm.user_id and inapp.channel = 'in_app'
    join public.notifications n on n.reminder_id = inapp.id
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.channel = 'push' and rm.status = 'pending'
   order by rm.id, nc.id;
end;
$$;

-- ===========================================================================
-- 9.4 Weekly digest: chosen local weekday and hour, in the user's own timezone.
-- ===========================================================================
alter table public.profiles
  add column digest_enabled boolean not null default false,
  -- ISO weekday: 1 = Monday ... 7 = Sunday.
  add column digest_day smallint not null default 1 check (digest_day between 1 and 7),
  -- Local hour. 6-22 only: avoids the night hours that daylight-saving changes skip or repeat.
  add column digest_hour smallint not null default 9 check (digest_hour between 6 and 22);
grant update (digest_enabled, digest_day, digest_hour) on table public.profiles to authenticated;

-- One digest per person per local date, ever (exactly-once, also across retries).
create table public.digests (
  user_id uuid not null references public.profiles (id) on delete cascade,
  local_date date not null,
  notification_id uuid references public.notifications (id) on delete set null,
  deadlines integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, local_date)
);
alter table public.digests enable row level security;
create policy "digests: read own"
  on public.digests for select to authenticated
  using (user_id = (select auth.uid()));
revoke insert, update, delete on table public.digests from authenticated;

-- Who is due a digest at this moment (their local weekday and hour match, not sent today).
create function public.due_digest_users(p_now timestamptz)
returns table (user_id uuid, local_date date)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, (p_now at time zone p.timezone)::date
    from public.profiles p
   where p.digest_enabled
     and extract(isodow from (p_now at time zone p.timezone)) = p.digest_day
     and extract(hour from (p_now at time zone p.timezone)) = p.digest_hour
     and not exists (select 1 from public.digests d
                      where d.user_id = p.id and d.local_date = (p_now at time zone p.timezone)::date);
$$;

-- Build and deliver one digest: the person's unfinished deadlines in the next 7 days, across
-- their groups, times in their own timezone. Statuses: delivered, empty (nothing due: no
-- notification), already_sent, disabled.
create function public.deliver_digest(p_user_id uuid, p_local_date date)
returns table (status text, notification_id uuid, deadlines integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_count integer;
  v_list text;
  v_id uuid;
begin
  select * into v_profile from public.profiles p where p.id = p_user_id;
  if v_profile.id is null or not v_profile.digest_enabled then
    return query select 'disabled'::text, null::uuid, 0;
    return;
  end if;

  insert into public.digests (user_id, local_date) values (p_user_id, p_local_date)
  on conflict do nothing;
  if not found then
    return query select 'already_sent'::text, null::uuid, 0;
    return;
  end if;

  with upcoming as (
    select e.title, e.deadline_at
      from public.events e
      join public.memberships m on m.group_id = e.group_id and m.user_id = p_user_id
     where e.deadline_at > now() and e.deadline_at <= now() + interval '7 days'
       and not exists (select 1 from public.completions c where c.event_id = e.id and c.user_id = p_user_id)
  )
  select count(*)::integer,
         string_agg(left(u.title, 40) || ' (' || to_char(u.deadline_at at time zone v_profile.timezone, 'Dy HH24:MI') || ')',
                    ', ' order by u.deadline_at) filter (where u.rn <= 3)
    into v_count, v_list
    from (select upcoming.*, row_number() over (order by deadline_at) as rn from upcoming) u;

  if v_count = 0 then
    return query select 'empty'::text, null::uuid, 0;
    return;
  end if;

  insert into public.notifications (user_id, kind, title, body, link, push_status)
  values (
    p_user_id, 'digest',
    'Your week: ' || v_count || case when v_count = 1 then ' deadline' else ' deadlines' end,
    left(v_list || case when v_count > 3 then ' and ' || (v_count - 3) || ' more' else '' end, 480),
    '/groups', 'pending'
  )
  returning id into v_id;
  update public.digests set notification_id = v_id, deadlines = v_count
   where user_id = p_user_id and local_date = p_local_date;
  return query select 'delivered'::text, v_id, v_count;
end;
$$;

revoke execute on function
  public.claim_notification_push(uuid),
  public.record_notification_push(uuid, text, uuid[]),
  public.deliver_snoozed_reminder(uuid, uuid, timestamptz),
  public.claim_push_targets(uuid, timestamptz),
  public.due_digest_users(timestamptz),
  public.deliver_digest(uuid, date)
from public, anon, authenticated;
grant execute on function
  public.claim_notification_push(uuid),
  public.record_notification_push(uuid, text, uuid[]),
  public.deliver_snoozed_reminder(uuid, uuid, timestamptz),
  public.claim_push_targets(uuid, timestamptz),
  public.due_digest_users(timestamptz),
  public.deliver_digest(uuid, date)
to service_role;
