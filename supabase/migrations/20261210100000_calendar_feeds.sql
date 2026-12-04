-- Phase 8: calendar sync (architecture.md §7.9, rules.md §13).
--  8.1 events.ics_sequence: the .ics SEQUENCE, raised whenever what a calendar shows changes.
--  8.2 calendar_feeds: one private feed link per user. Only the SHA-256 hash of the secret
--      token is stored; the link is shown once. The feed route is called by calendar apps
--      (no login), so it reads through service-role-only functions.

-- ---------------------------------------------------------------------------
-- 8.1 SEQUENCE for calendar updates. Server-managed: these triggers always set it, whatever
-- a client sends. Every saved edit (title, description, deadline or reminder times, which
-- update_event saves together with the event) raises it.
-- ---------------------------------------------------------------------------
alter table public.events add column ics_sequence integer not null default 0;

create function public.events_set_ics_sequence()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.ics_sequence := 0;
  else
    new.ics_sequence := old.ics_sequence + 1;
  end if;
  return new;
end;
$$;

create trigger events_set_ics_sequence before insert or update on public.events
  for each row execute function public.events_set_ics_sequence();

-- ---------------------------------------------------------------------------
-- 8.2 Personal calendar feeds
-- ---------------------------------------------------------------------------
create table public.calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table public.calendar_feeds enable row level security;
-- One working link per user.
create unique index calendar_feeds_one_active_per_user
  on public.calendar_feeds (user_id) where revoked_at is null;

create policy "calendar_feeds: read own"
  on public.calendar_feeds for select to authenticated
  using (user_id = (select auth.uid()));
-- Writes only through the functions below. The hash is never readable by clients.
revoke all on table public.calendar_feeds from authenticated;
grant select (id, user_id, created_at, last_used_at, revoked_at)
  on table public.calendar_feeds to authenticated;

-- Create (or replace) your feed link. The old link stops working at once.
create function public.create_calendar_feed(p_token_hash text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return 'forbidden'; end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return 'invalid_input'; end if;
  if not public.rate_limit_check('calendar_feed_create:' || v_uid, 10, 3600) then
    return 'rate_limited';
  end if;

  -- Keep at most the newest revoked row as history.
  delete from public.calendar_feeds where user_id = v_uid and revoked_at is not null;
  update public.calendar_feeds set revoked_at = now()
   where user_id = v_uid and revoked_at is null;
  insert into public.calendar_feeds (user_id, token_hash) values (v_uid, p_token_hash);
  return 'created';
end;
$$;

-- Turn your feed link off.
create function public.revoke_calendar_feed()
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
  if v_uid is null then return 'forbidden'; end if;
  update public.calendar_feeds set revoked_at = now()
   where user_id = v_uid and revoked_at is null;
  get diagnostics v_n = row_count;
  return case when v_n > 0 then 'revoked' else 'not_found' end;
end;
$$;

revoke execute on function
  public.create_calendar_feed(text),
  public.revoke_calendar_feed()
from public, anon;
grant execute on function
  public.create_calendar_feed(text),
  public.revoke_calendar_feed()
to authenticated;

-- Feed route, step 1: check the caller's rate limit, then find the feed's user.
-- p_client_key is a hash of the caller's IP (made by the route), never the raw IP.
-- Statuses: ok, not_found (unknown, revoked or malformed: all look the same), rate_limited.
create function public.open_calendar_feed(p_token_hash text, p_client_key text)
returns table (status text, user_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_feed public.calendar_feeds;
begin
  if p_client_key is null or p_client_key !~ '^[0-9a-f]{16,64}$' then
    return query select 'not_found'::text, null::uuid;
    return;
  end if;
  -- Per caller: stops anyone hammering the route with guesses.
  if not public.rate_limit_check('calendar_feed_ip:' || p_client_key, 120, 3600) then
    return query select 'rate_limited'::text, null::uuid;
    return;
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return query select 'not_found'::text, null::uuid;
    return;
  end if;

  select * into v_feed from public.calendar_feeds cf
   where cf.token_hash = p_token_hash and cf.revoked_at is null;
  if not found then
    return query select 'not_found'::text, null::uuid;
    return;
  end if;
  -- Per feed: a leaked link polled from many places can't overload the database.
  if not public.rate_limit_check('calendar_feed_use:' || v_feed.id, 240, 3600) then
    return query select 'rate_limited'::text, null::uuid;
    return;
  end if;

  -- "Last used" for the settings page, written at most every 15 minutes.
  update public.calendar_feeds set last_used_at = now()
   where id = v_feed.id
     and (last_used_at is null or last_used_at < now() - interval '15 minutes');
  return query select 'ok'::text, v_feed.user_id;
end;
$$;

-- Feed route, step 2: the user's deadlines from groups they belong to right now.
-- Past events stay for 30 days; at most 500 events.
create function public.calendar_feed_events(p_user_id uuid)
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
              from public.reminder_rules r where r.event_id = e.id),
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

revoke execute on function
  public.open_calendar_feed(text, text),
  public.calendar_feed_events(uuid)
from public, anon, authenticated;
grant execute on function
  public.open_calendar_feed(text, text),
  public.calendar_feed_events(uuid)
to service_role;
