-- Phase 7: web push (architecture.md §7.5 + §7.8, rules.md §12).
-- A device's push subscription lives in notification_channels. Each reminder is delivered
-- to the in-app list (Phase 6) and, for people with push on, as one push per person (sent to
-- each of their enabled devices).

-- ---------------------------------------------------------------------------
-- 7.2 Saving a subscription goes through one function (validation, device cap, rate limit,
-- and moving a browser's subscription to whoever is signed in on it now).
-- Clients can still read, switch on/off and delete their own rows directly (RLS).
-- ---------------------------------------------------------------------------
revoke insert on table public.notification_channels from authenticated;

-- p_turn_on = true : the user pressed "Turn on" (creates or re-enables this device).
-- p_turn_on = false: background refresh of the keys; only updates a row the user already
--                    has, so a device removed in settings never comes back by itself.
-- p_old_endpoint   : the browser replaced its subscription (pushsubscriptionchange).
create function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_device_label text,
  p_old_endpoint text default null,
  p_turn_on boolean default true
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_n integer;
begin
  if v_uid is null then
    return 'forbidden';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://[^\s]+$' or char_length(p_endpoint) > 2048
     or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{16,32}$'
     or char_length(coalesce(p_device_label, '')) > 100
     or (p_old_endpoint is not null and (p_old_endpoint !~ '^https://[^\s]+$' or char_length(p_old_endpoint) > 2048)) then
    return 'invalid_input';
  end if;
  if not public.rate_limit_check('push_subscription:' || v_uid, 60, 3600) then
    return 'rate_limited';
  end if;

  if p_turn_on then
    -- At most 20 devices per person.
    if (select count(*) from public.notification_channels c
         where c.user_id = v_uid and c.endpoint <> p_endpoint
           and c.endpoint is distinct from p_old_endpoint) >= 20 then
      return 'too_many_devices';
    end if;
    if p_old_endpoint is not null and p_old_endpoint <> p_endpoint then
      delete from public.notification_channels c where c.user_id = v_uid and c.endpoint = p_old_endpoint;
    end if;
    insert into public.notification_channels as c (user_id, type, endpoint, p256dh, auth, device_label, enabled)
    values (v_uid, 'push', p_endpoint, p_p256dh, p_auth, coalesce(p_device_label, ''), true)
    on conflict (endpoint) do update
      set user_id = excluded.user_id,
          p256dh = excluded.p256dh,
          auth = excluded.auth,
          device_label = excluded.device_label,
          enabled = true;
    return 'saved';
  end if;

  -- Refresh: only rows this user already has.
  if p_old_endpoint is not null and p_old_endpoint <> p_endpoint then
    if exists (select 1 from public.notification_channels c where c.endpoint = p_endpoint and c.user_id <> v_uid) then
      return 'not_found';
    end if;
    delete from public.notification_channels c where c.user_id = v_uid and c.endpoint = p_endpoint;
    update public.notification_channels c
       set endpoint = p_endpoint, p256dh = p_p256dh, auth = p_auth
     where c.user_id = v_uid and c.endpoint = p_old_endpoint;
  else
    update public.notification_channels c
       set p256dh = p_p256dh, auth = p_auth
     where c.user_id = v_uid and c.endpoint = p_endpoint;
  end if;
  get diagnostics v_n = row_count;
  return case when v_n > 0 then 'saved' else 'not_found' end;
end;
$$;
revoke execute on function public.save_push_subscription(text, text, text, text, text, boolean) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 7.3 Delivery. Same as Phase 6, plus: the in-app steps now touch only in_app rows, and
-- everyone who got the in-app reminder also gets a 'push' row, sent by the next step.
-- ---------------------------------------------------------------------------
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

  -- Claim and deliver: mark sent and write the in-app notification together.
  with claimed as (
    update public.reminders rm
       set status = 'sent', sent_at = now(), attempt_count = rm.attempt_count + 1, last_error = null
     where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.channel = 'in_app'
       and rm.status in ('pending', 'failed')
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

  -- Everyone who got the in-app reminder is due a push too (sent by the push step).
  insert into public.reminders (event_id, user_id, rule_id, send_at, channel)
  select p_event_id, rm.user_id, p_rule_id, p_send_at, 'push'
    from public.reminders rm
   where rm.rule_id = p_rule_id and rm.send_at = p_send_at and rm.channel = 'in_app' and rm.status = 'sent'
  on conflict (event_id, user_id, rule_id, send_at, channel) do nothing;

  return query select 'delivered'::text, v_delivered, v_skipped;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7.3 The push step: what to send right now. Re-checks "done" and "push on" at this
-- moment, so turning push off (or marking done) stops the push immediately.
-- Returns one row per (person, enabled device); content = that person's in-app reminder.
-- ---------------------------------------------------------------------------
create function public.claim_push_targets(p_rule_id uuid, p_send_at timestamptz)
returns table (reminder_id uuid, channel_id uuid, endpoint text, p256dh text, auth text,
               title text, body text, link text)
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
  select rm.id, nc.id, nc.endpoint, nc.p256dh, nc.auth, n.title, n.body, n.link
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

-- Record what happened: sent (at least one device accepted it), no working device left
-- (every device was gone), and devices the push service said no longer exist (404/410).
create function public.record_push_results(
  p_sent uuid[],
  p_no_device uuid[],
  p_dead_channels uuid[]
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  delete from public.notification_channels nc where nc.id = any(coalesce(p_dead_channels, '{}'));

  update public.reminders rm
     set status = 'sent', sent_at = now(), attempt_count = rm.attempt_count + 1, last_error = null
   where rm.id = any(coalesce(p_sent, '{}')) and rm.channel = 'push' and rm.status = 'pending';

  update public.reminders rm
     set status = 'skipped', last_error = 'push expired'
   where rm.id = any(coalesce(p_no_device, '{}')) and rm.channel = 'push' and rm.status = 'pending';
end;
$$;

revoke execute on function
  public.claim_push_targets(uuid, timestamptz),
  public.record_push_results(uuid[], uuid[], uuid[])
from public, anon, authenticated;
grant execute on function
  public.claim_push_targets(uuid, timestamptz),
  public.record_push_results(uuid[], uuid[], uuid[])
to service_role;
