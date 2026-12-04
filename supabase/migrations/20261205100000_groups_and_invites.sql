-- Groups and invite links (Phase 3).
--
-- Rows that must be created together, or under special rules, are created only through
-- SECURITY DEFINER functions below. Each function identifies the caller with auth.uid()
-- (never a user id passed in), checks permissions and rate limits, then acts:
--   create_group            group + owner membership, atomically            (3.1)
--   create_invite           invite row with a token HASH, admins only       (3.3)
--   get_invite_preview      group name for a VALID invite, for the join page (3.4)
--   join_group_with_invite  one atomic, row-locked join                      (3.4)
-- Rate limiting (3.5) uses a database-backed fixed-window limiter.

-- ---------------------------------------------------------------------------
-- Rate limiter
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  key text not null check (char_length(key) <= 200),
  window_start timestamptz not null,
  count integer not null default 0 check (count >= 0),
  created_at timestamptz not null default now(),
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;
-- No policies: only SECURITY DEFINER functions (running as the table owner) touch this table.
revoke all on table public.rate_limits from anon, authenticated;

-- Counts one attempt for `p_key` in the current fixed window and returns true while the
-- count is within `p_limit`. Internal only: callers can't pick someone else's key.
create function public.rate_limit_check(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_window_start timestamptz := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds
  );
  v_count integer;
begin
  insert into public.rate_limits as rl (key, window_start, count)
  values (p_key, v_window_start, 1)
  on conflict (key, window_start) do update set count = rl.count + 1
  returning rl.count into v_count;

  -- Housekeeping: drop this key's old windows so the table stays small.
  delete from public.rate_limits
   where key = p_key and window_start < v_window_start;

  return v_count <= p_limit;
end;
$$;
revoke execute on function public.rate_limit_check(text, integer, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3.1 Create a group (and its owner membership) in one transaction
-- ---------------------------------------------------------------------------
create function public.create_group(p_name text, p_description text default '')
returns table (status text, group_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_group_id uuid;
begin
  if v_uid is null then
    return query select 'not_authenticated'::text, null::uuid;
    return;
  end if;
  if not public.rate_limit_check('group_create:' || v_uid, 10, 3600) then
    return query select 'rate_limited'::text, null::uuid;
    return;
  end if;

  insert into public.groups (name, description, owner_id)
  values (btrim(p_name), coalesce(btrim(p_description), ''), v_uid)
  returning id into v_group_id;

  insert into public.memberships (user_id, group_id, role)
  values (v_uid, v_group_id, 'owner');

  return query select 'created'::text, v_group_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3.3 Create an invite. The app generates the token (crypto.randomBytes) and sends only its
-- SHA-256 hash, so the database never sees a usable token.
-- ---------------------------------------------------------------------------
create function public.create_invite(
  p_group_id uuid,
  p_token_hash text,
  p_expires_in_hours integer,
  p_max_uses integer default null
)
returns table (status text, invite_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_invite_id uuid;
begin
  if v_uid is null then
    return query select 'not_authenticated'::text, null::uuid;
    return;
  end if;
  if not public.is_group_admin(p_group_id) then
    return query select 'forbidden'::text, null::uuid;
    return;
  end if;
  if p_token_hash !~ '^[0-9a-f]{64}$'
     or p_expires_in_hours not between 1 and 720       -- 1 hour to 30 days
     or (p_max_uses is not null and p_max_uses not between 1 and 1000) then
    return query select 'invalid_input'::text, null::uuid;
    return;
  end if;
  if not public.rate_limit_check('invite_create:' || v_uid, 20, 3600) then
    return query select 'rate_limited'::text, null::uuid;
    return;
  end if;

  insert into public.invites (group_id, token_hash, created_by, expires_at, max_uses)
  values (p_group_id, p_token_hash, v_uid, now() + make_interval(hours => p_expires_in_hours), p_max_uses)
  returning id into v_invite_id;

  return query select 'created'::text, v_invite_id;
end;
$$;

-- Invites are now created only through create_invite (rate limited, validated).
drop policy "invites: admins create" on public.invites;
revoke insert on table public.invites from authenticated;

-- ---------------------------------------------------------------------------
-- Invite status, shared by preview and join.
-- Unknown and revoked tokens give the same answer ('invalid') so the response never confirms
-- that a token exists. Expired and used-up links get a friendlier, specific answer (rules.md §8).
-- ---------------------------------------------------------------------------
create function public.invite_status(p_invite public.invites)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_invite.id is null or p_invite.revoked then 'invalid'
    when p_invite.expires_at <= now() then 'expired'
    when p_invite.max_uses is not null and p_invite.uses >= p_invite.max_uses then 'used_up'
    else 'valid'
  end;
$$;
revoke execute on function public.invite_status(public.invites) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3.4 Join-page preview: group name and size, only for a VALID invite.
-- ---------------------------------------------------------------------------
create function public.get_invite_preview(p_token_hash text)
returns table (status text, group_id uuid, group_name text, member_count integer, already_member boolean)
language plpgsql
volatile -- writes a rate-limit row
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.invites;
  v_status text;
begin
  if v_uid is null then
    return query select 'not_authenticated'::text, null::uuid, null::text, null::integer, false;
    return;
  end if;
  if not public.rate_limit_check('invite_preview:' || v_uid, 30, 600) then
    return query select 'rate_limited'::text, null::uuid, null::text, null::integer, false;
    return;
  end if;

  select * into v_invite from public.invites i where i.token_hash = p_token_hash;
  v_status := public.invite_status(v_invite);

  if v_status <> 'valid' then
    return query select v_status, null::uuid, null::text, null::integer, false;
    return;
  end if;

  return query
    select 'valid'::text, g.id, g.name,
           (select count(*)::integer from public.memberships m where m.group_id = g.id),
           exists (select 1 from public.memberships m where m.group_id = g.id and m.user_id = v_uid)
      from public.groups g
     where g.id = v_invite.group_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3.4 Join through an invite: ONE atomic operation.
-- `for update` locks the invite row, so simultaneous joins run one after another and can
-- never push `uses` past `max_uses`. (The CHECK on invites is a second safety net.)
-- ---------------------------------------------------------------------------
create function public.join_group_with_invite(p_token_hash text)
returns table (status text, group_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.invites;
  v_status text;
begin
  if v_uid is null then
    return query select 'not_authenticated'::text, null::uuid;
    return;
  end if;
  if not public.rate_limit_check('join:' || v_uid, 10, 600) then
    return query select 'rate_limited'::text, null::uuid;
    return;
  end if;

  select * into v_invite from public.invites i where i.token_hash = p_token_hash for update;
  v_status := public.invite_status(v_invite);

  if v_status = 'invalid' then
    return query select 'invalid'::text, null::uuid;
    return;
  end if;

  -- Already in the group: nothing to do, and no use is consumed.
  if exists (select 1 from public.memberships m where m.group_id = v_invite.group_id and m.user_id = v_uid) then
    return query select 'already_member'::text, v_invite.group_id;
    return;
  end if;

  if v_status <> 'valid' then
    return query select v_status, null::uuid;
    return;
  end if;

  insert into public.memberships (user_id, group_id, role)
  values (v_uid, v_invite.group_id, 'member');

  update public.invites set uses = uses + 1 where id = v_invite.id;

  return query select 'joined'::text, v_invite.group_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
revoke execute on function
  public.create_group(text, text),
  public.create_invite(uuid, text, integer, integer),
  public.get_invite_preview(text),
  public.join_group_with_invite(text)
from public, anon;

grant execute on function
  public.create_group(text, text),
  public.create_invite(uuid, text, integer, integer),
  public.get_invite_preview(text),
  public.join_group_with_invite(text)
to authenticated;
