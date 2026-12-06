-- 10.2 security review: rate limits for the client writes that had none and that fan out to
-- other people or background jobs (live refresh for the whole group, reminder planning,
-- Google Calendar sync). Enforced by triggers, so every path (server action, RPC, direct
-- PostgREST call) is covered. Only signed-in users are counted: server jobs (service role,
-- no auth.uid()) are never limited, and neither are rows removed by a cascade (deleting a
-- group or an account removes many rows at once; only direct writes count: trigger depth 1).
--
--   events (create, edit, delete)                  60 per hour per user
--   completions (mark done, undo)                  120 per hour per user
--   event_assignments (assign, change, unassign)   120 per hour per user
--
-- Over the limit the write fails with SQLSTATE P0429 ("rate_limited"); the app shows the
-- usual "too many attempts" message.

create function public.limit_client_writes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := tg_argv[1]::integer;
begin
  if v_uid is not null
     and pg_trigger_depth() = 1
     and not public.rate_limit_check(tg_argv[0] || ':' || v_uid, v_limit, 3600) then
    raise exception 'rate_limited' using errcode = 'P0429';
  end if;
  return coalesce(new, old);
end;
$$;

revoke execute on function public.limit_client_writes() from public, anon, authenticated;

create trigger events_rate_limit
  before insert or update or delete on public.events
  for each row execute function public.limit_client_writes('event_write', '60');

create trigger completions_rate_limit
  before insert or delete on public.completions
  for each row execute function public.limit_client_writes('done_toggle', '120');

create trigger event_assignments_rate_limit
  before insert or update or delete on public.event_assignments
  for each row execute function public.limit_client_writes('assignment', '120');
