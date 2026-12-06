-- 10.3 / rules.md §17: every reminder has a traceable record (scheduled, sent, skipped,
-- failed, with attempt count).
--
-- The per-person `reminders` rows already say sent/skipped/failed, but they only exist once a
-- delivery has run: a reminder that was scheduled, or that failed before it could write its
-- rows, left no trace. `reminder_log` is one line per step of one reminder slot (one rule at
-- one send time). Ids, times, counts and short status words only: never titles, names or
-- message text. Readable by the operator only (Supabase Studio, `npm run reminders:log`);
-- clients have no access at all. Lines older than 30 days are pruned daily.
--
-- It deliberately has no foreign keys: ended events are deleted with everything, but their
-- reminder history should stay until it is pruned.

create table public.reminder_log (
  id uuid primary key default gen_random_uuid(),
  logged_at timestamptz not null default now(),
  event_id uuid,
  rule_id uuid not null,
  send_at timestamptz not null,
  stage text not null check (stage in ('scheduled', 'delivered', 'skipped', 'push', 'failed')),
  attempt integer not null default 1 check (attempt between 1 and 100),
  sent integer not null default 0 check (sent >= 0),
  skipped integer not null default 0 check (skipped >= 0),
  detail text check (char_length(detail) <= 200)
);
create index reminder_log_slot_idx on public.reminder_log (rule_id, send_at);
create index reminder_log_recent_idx on public.reminder_log (logged_at desc);
create index reminder_log_failed_idx on public.reminder_log (logged_at desc) where stage = 'failed';

alter table public.reminder_log enable row level security;
-- No policies: only the service role (which bypasses RLS) reads or writes it.
revoke all on public.reminder_log from anon, authenticated;

-- Internal writer (not callable by anyone but the functions below and the service role).
create function public.write_reminder_log(
  p_stage text, p_event_id uuid, p_rule_id uuid, p_send_at timestamptz,
  p_attempt integer, p_sent integer, p_skipped integer, p_detail text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.reminder_log (stage, event_id, rule_id, send_at, attempt, sent, skipped, detail)
  values (p_stage, p_event_id, p_rule_id, p_send_at,
          least(greatest(coalesce(p_attempt, 1), 1), 100),
          greatest(coalesce(p_sent, 0), 0), greatest(coalesce(p_skipped, 0), 0),
          left(p_detail, 200));
$$;

-- Scheduling: same as before, plus one 'scheduled' line per slot.
create or replace function public.mark_reminder_slots_scheduled(p_rule_ids uuid[], p_send_ats timestamptz[])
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

  insert into public.reminder_log (stage, event_id, rule_id, send_at)
  select 'scheduled', r.event_id, x.rule_id, x.send_at
    from unnest(p_rule_ids, p_send_ats) as x(rule_id, send_at)
    left join public.reminder_rules r on r.id = x.rule_id;

  return v_n;
end;
$fn$;

-- Delivery + its log line in ONE transaction (deliver_reminder_slot itself is unchanged).
-- p_attempt = which try this is (1 = first), from Inngest.
create function public.deliver_reminder_slot_logged(
  p_event_id uuid, p_rule_id uuid, p_send_at timestamptz, p_attempt integer)
returns table (status text, delivered integer, skipped integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_delivered integer;
  v_skipped integer;
begin
  select d.status, d.delivered, d.skipped into v_status, v_delivered, v_skipped
    from public.deliver_reminder_slot(p_event_id, p_rule_id, p_send_at) d;

  perform public.write_reminder_log(
    case when v_status = 'delivered' then 'delivered' else 'skipped' end,
    p_event_id, p_rule_id, p_send_at, p_attempt, v_delivered, v_skipped,
    case when v_status = 'delivered' then null else v_status end);

  return query select v_status, v_delivered, v_skipped;
end;
$$;

-- One try of the push step for one slot: counts, plus a short reason when some are retried
-- (HTTP status or error code only, never endpoints).
create function public.log_reminder_push(
  p_event_id uuid, p_rule_id uuid, p_send_at timestamptz, p_attempt integer,
  p_sent integer, p_no_device integer, p_detail text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  select public.write_reminder_log('push', p_event_id, p_rule_id, p_send_at, p_attempt,
                                   p_sent, p_no_device,
                                   coalesce(p_detail,
                                            case when p_no_device > 0 then p_no_device || ' without a device' end));
$$;

-- All retries used up: mark the reminder rows failed (as before) and ALWAYS log it, even when
-- the delivery never got far enough to write any reminder rows.
create function public.fail_reminder_slot_logged(
  p_event_id uuid, p_rule_id uuid, p_send_at timestamptz, p_attempts integer, p_error text)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  v_n := public.fail_reminder_slot(p_rule_id, p_send_at, p_error);
  perform public.write_reminder_log('failed', p_event_id, p_rule_id, p_send_at, p_attempts,
                                    0, 0, coalesce(p_error, 'unknown error'));
  return v_n;
end;
$$;

-- Keep the log small (free tier: 500 MB database).
create function public.prune_reminder_log(p_keep_days integer)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if p_keep_days is null or p_keep_days < 1 or p_keep_days > 365 then
    raise exception 'keep days must be between 1 and 365' using errcode = '22023';
  end if;
  delete from public.reminder_log where logged_at < now() - make_interval(days => p_keep_days);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke execute on function
  public.write_reminder_log(text, uuid, uuid, timestamptz, integer, integer, integer, text),
  public.deliver_reminder_slot_logged(uuid, uuid, timestamptz, integer),
  public.log_reminder_push(uuid, uuid, timestamptz, integer, integer, integer, text),
  public.fail_reminder_slot_logged(uuid, uuid, timestamptz, integer, text),
  public.prune_reminder_log(integer)
  from public, anon, authenticated;
-- The raw writer is internal: only the functions above (running as their owner) call it.
revoke execute on function
  public.write_reminder_log(text, uuid, uuid, timestamptz, integer, integer, integer, text)
  from service_role;
grant execute on function
  public.deliver_reminder_slot_logged(uuid, uuid, timestamptz, integer),
  public.log_reminder_push(uuid, uuid, timestamptz, integer, integer, integer, text),
  public.fail_reminder_slot_logged(uuid, uuid, timestamptz, integer, text),
  public.prune_reminder_log(integer)
  to service_role;
