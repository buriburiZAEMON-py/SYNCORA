-- 9.3 A snoozed reminder can be due at any minute ("Due in 4319 minutes" reads badly).
-- time_left_label gives the two largest units: "Due in 2 days 23 hours", "Due in 5 hours
-- 30 minutes", "Due in 45 minutes". Rule-based reminders keep reminder_offset_label.
create function public.time_left_label(p_minutes integer)
returns text
language sql
immutable
set search_path = ''
as $$
  with p as (
    select greatest(p_minutes, 0) / 1440 as d, (greatest(p_minutes, 0) % 1440) / 60 as h,
           greatest(p_minutes, 0) % 60 as m
  )
  select 'Due in ' || case
    when d > 0 then d || case when d = 1 then ' day' else ' days' end
                  || case when h = 0 then '' when h = 1 then ' 1 hour' else ' ' || h || ' hours' end
    when h > 0 then h || case when h = 1 then ' hour' else ' hours' end
                  || case when m = 0 then '' when m = 1 then ' 1 minute' else ' ' || m || ' minutes' end
    else m || case when m = 1 then ' minute' else ' minutes' end
  end
  from p;
$$;

create or replace function public.deliver_snoozed_reminder(p_user_id uuid, p_event_id uuid, p_until timestamptz)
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
          'Snoozed reminder · ' || public.time_left_label(v_minutes),
          '/groups/' || v_event.group_id || '/events/' || v_event.id, 'pending')
  returning id into v_id;
  return query select 'delivered'::text, v_id;
end;
$$;

revoke execute on function public.time_left_label(integer) from public, anon, authenticated;
