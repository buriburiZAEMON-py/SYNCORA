-- 10.3 / rules.md §17: every reminder has a traceable record (scheduled, delivered/skipped,
-- push, failed, with attempt count), including reminders that failed before any reminder
-- rows existed. Only the service role can read or write the log.
begin;
create extension if not exists pgtap with schema extensions;

select plan(30);

-- --- Setup: owner O with member M, one event two days away with a 1-day reminder ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000021a0', 'log-o@example.com', '{"full_name": "Log Owner"}'),
  ('00000000-0000-0000-0000-0000000021b0', 'log-m@example.com', '{"full_name": "Log Member"}');
insert into public.groups (id, name, owner_id) values
  ('90000021-0000-0000-0000-00000000000a', 'Log group', '00000000-0000-0000-0000-0000000021a0');
insert into public.memberships (group_id, user_id, role) values
  ('90000021-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000021a0', 'owner'),
  ('90000021-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000021b0', 'member');
insert into public.events (id, group_id, title, deadline_at, created_by) values
  ('e0000021-0000-0000-0000-00000000000a', '90000021-0000-0000-0000-00000000000a', 'Log event',
   date_trunc('minute', now()) + interval '2 days', '00000000-0000-0000-0000-0000000021a0');
insert into public.reminder_rules (id, event_id, offset_minutes) values
  ('a0000021-0000-0000-0000-00000000000a', 'e0000021-0000-0000-0000-00000000000a', 1440),
  ('a0000021-0000-0000-0000-00000000000b', 'e0000021-0000-0000-0000-00000000000a', 60);

create temporary table slot on commit drop as
  select r.id as rule_id, e.deadline_at - make_interval(mins => r.offset_minutes) as send_at
    from public.reminder_rules r join public.events e on e.id = r.event_id
   where e.id = 'e0000021-0000-0000-0000-00000000000a';

create function pg_temp.log_lines(p_stage text) returns integer
language sql as $$
  select count(*)::int from public.reminder_log
   where rule_id in ('a0000021-0000-0000-0000-00000000000a', 'a0000021-0000-0000-0000-00000000000b')
     and stage = p_stage
$$;

-- ===== Access: nobody but the service role ===================================================
select ok(not has_table_privilege('authenticated', 'public.reminder_log', 'select'), 'signed-in users cannot read the log');
select ok(not has_table_privilege('anon', 'public.reminder_log', 'select'), 'visitors cannot read the log');
select ok(not has_table_privilege('authenticated', 'public.reminder_log', 'insert'), 'signed-in users cannot write the log');
select ok(has_table_privilege('service_role', 'public.reminder_log', 'select'), 'the service role reads the log');
select ok(not has_function_privilege('authenticated', 'public.deliver_reminder_slot_logged(uuid, uuid, timestamptz, integer)', 'execute'),
  'clients cannot run a delivery');
select ok(not has_function_privilege('authenticated', 'public.fail_reminder_slot_logged(uuid, uuid, timestamptz, integer, text)', 'execute'),
  'clients cannot record failures');
select ok(not has_function_privilege('service_role', 'public.write_reminder_log(text, uuid, uuid, timestamptz, integer, integer, integer, text)', 'execute'),
  'the raw log writer is internal only');
select ok(has_function_privilege('service_role', 'public.prune_reminder_log(integer)', 'execute'), 'the service role can prune');

-- ===== Scheduled ==============================================================================
select is(public.mark_reminder_slots_scheduled(array(select rule_id from slot order by send_at),
                                               array(select send_at from slot order by send_at)),
          2, 'two slots marked scheduled');
select is(pg_temp.log_lines('scheduled'), 2, 'each scheduled slot gets a scheduled line');
select is((select count(*)::int from public.reminder_log
            where stage = 'scheduled' and event_id = 'e0000021-0000-0000-0000-00000000000a'),
          2, 'scheduled lines carry the event id');

-- ===== Delivered ==============================================================================
-- Member M already finished: one delivered, one skipped.
insert into public.completions (event_id, user_id) values
  ('e0000021-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000021b0');
select results_eq(
  $$select status, delivered, skipped from public.deliver_reminder_slot_logged(
      'e0000021-0000-0000-0000-00000000000a', 'a0000021-0000-0000-0000-00000000000a',
      (select send_at from slot where rule_id = 'a0000021-0000-0000-0000-00000000000a'), 2)$$,
  $$values ('delivered'::text, 1, 1)$$,
  'the logged delivery returns what deliver_reminder_slot returns');
select results_eq(
  $$select stage, attempt, sent, skipped, detail from public.reminder_log
     where rule_id = 'a0000021-0000-0000-0000-00000000000a' and stage <> 'scheduled'$$,
  $$values ('delivered'::text, 2, 1, 1, null::text)$$,
  'the delivery is logged with its attempt number and counts');
select is((select count(*)::int from public.notifications where event_id = 'e0000021-0000-0000-0000-00000000000a'),
  1, 'the reminder itself was really delivered (one in-app notification)');

-- Running it again (a retry) delivers nothing new, but the try is still logged.
select results_eq(
  $$select delivered from public.deliver_reminder_slot_logged(
      'e0000021-0000-0000-0000-00000000000a', 'a0000021-0000-0000-0000-00000000000a',
      (select send_at from slot where rule_id = 'a0000021-0000-0000-0000-00000000000a'), 3)$$,
  $$values (0)$$, 'a repeated delivery sends nothing new');
select is((select max(attempt) from public.reminder_log
            where rule_id = 'a0000021-0000-0000-0000-00000000000a' and stage = 'delivered'),
  3, 'the repeated try is logged as attempt 3');

-- ===== Skipped ================================================================================
select results_eq(
  $$select status from public.deliver_reminder_slot_logged(
      'e0000021-0000-0000-0000-00000000000a', 'a0000021-0000-0000-0000-00000000000b',
      now() + interval '1 hour', 1)$$,
  $$values ('stale'::text)$$, 'a run for an old send time is stale');
select results_eq(
  $$select stage, detail from public.reminder_log
     where rule_id = 'a0000021-0000-0000-0000-00000000000b' and stage <> 'scheduled'$$,
  $$values ('skipped'::text, 'stale'::text)$$,
  'a stale run is logged as skipped with the reason');

-- ===== Push ===================================================================================
select public.log_reminder_push('e0000021-0000-0000-0000-00000000000a', 'a0000021-0000-0000-0000-00000000000a',
  (select send_at from slot where rule_id = 'a0000021-0000-0000-0000-00000000000a'), 1, 3, 1, null);
select results_eq(
  $$select sent, skipped, detail from public.reminder_log
     where rule_id = 'a0000021-0000-0000-0000-00000000000a' and stage = 'push'$$,
  $$values (3, 1, '1 without a device'::text)$$, 'push results are logged as counts');

-- ===== Failed =================================================================================
-- (a) A failure before any reminder rows existed (rule B was never delivered): still logged.
select is(public.fail_reminder_slot_logged('e0000021-0000-0000-0000-00000000000a', 'a0000021-0000-0000-0000-00000000000b',
            (select send_at from slot where rule_id = 'a0000021-0000-0000-0000-00000000000b'), 5,
            'failed after retries: deliver_reminder_slot failed (57014)'),
          0, 'no reminder rows to mark');
select results_eq(
  $$select stage, attempt, detail from public.reminder_log
     where rule_id = 'a0000021-0000-0000-0000-00000000000b' and stage = 'failed'$$,
  $$values ('failed'::text, 5, 'failed after retries: deliver_reminder_slot failed (57014)'::text)$$,
  'a reminder that failed before reaching anyone is still visible, with its attempt count');

-- (b) With pending push rows: they are marked failed as before.
select is(public.fail_reminder_slot_logged('e0000021-0000-0000-0000-00000000000a', 'a0000021-0000-0000-0000-00000000000a',
            (select send_at from slot where rule_id = 'a0000021-0000-0000-0000-00000000000a'), 5,
            'failed after retries: 1 push(es) not delivered yet (503); retrying'),
          1, 'the pending push row is marked failed');
select is((select status from public.reminders
            where rule_id = 'a0000021-0000-0000-0000-00000000000a' and channel = 'push'),
  'failed', 'the person''s push reminder row says failed');
select is(pg_temp.log_lines('failed'), 2, 'both failures are in the log');

-- An event that is deleted later keeps its history (no foreign key).
delete from public.events where id = 'e0000021-0000-0000-0000-00000000000a';
select is((select count(*)::int from public.reminder_log where event_id = 'e0000021-0000-0000-0000-00000000000a'),
  8, 'the log survives the event being deleted');

-- Long details are cut to 200 characters; attempt numbers are kept in range.
select public.log_reminder_push(null, 'a0000021-0000-0000-0000-00000000000c', now(), 999, 0, 0, repeat('x', 500));
select is((select char_length(detail) from public.reminder_log where rule_id = 'a0000021-0000-0000-0000-00000000000c'),
  200, 'details are capped at 200 characters');
select is((select attempt from public.reminder_log where rule_id = 'a0000021-0000-0000-0000-00000000000c'),
  100, 'attempt numbers are capped');

-- ===== Pruning ================================================================================
update public.reminder_log set logged_at = now() - interval '31 days'
 where rule_id = 'a0000021-0000-0000-0000-00000000000b';
select ok(public.prune_reminder_log(30) >= 3, 'lines older than 30 days are pruned');
select is((select count(*)::int from public.reminder_log where rule_id = 'a0000021-0000-0000-0000-00000000000b'),
  0, 'the old lines are gone');
select ok((select count(*)::int from public.reminder_log where rule_id = 'a0000021-0000-0000-0000-00000000000a') > 0,
  'recent lines are kept');

select * from finish();
rollback;
