-- Phase 9A: Event Updates (prd.md F20, architecture.md §5 + §7.10.1, rules.md §7, §9, §14).
-- Each event has an "Updates" section. Only the group owner and admins post updates; any
-- member reacts (fixed set of six) and replies (one level, at most 25 per update). Text and
-- links only. Everything is readable only by group members while the deadline has not
-- passed, and is permanently deleted after that (hourly purge).
-- All writes go through the checked functions below; clients cannot write the tables.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.event_updates (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index event_updates_event_created_idx on public.event_updates (event_id, created_at desc);
create index event_updates_group_idx on public.event_updates (group_id);
create index event_updates_author_idx on public.event_updates (author_id);

-- One level only: a reply always belongs to an update (never to another reply).
create table public.event_update_replies (
  id uuid primary key default gen_random_uuid(),
  update_id uuid not null references public.event_updates (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 100),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index event_update_replies_update_created_idx on public.event_update_replies (update_id, created_at);
create index event_update_replies_event_idx on public.event_update_replies (event_id);
create index event_update_replies_group_idx on public.event_update_replies (group_id);
create index event_update_replies_author_idx on public.event_update_replies (author_id);

-- The six reactions, stored as keys (the app shows 👍 ❤️ 😂 😮 🙏 ✅). One per person per update.
create table public.event_update_reactions (
  update_id uuid not null references public.event_updates (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  reaction text not null check (reaction in ('like', 'love', 'laugh', 'wow', 'pray', 'done')),
  created_at timestamptz not null default now(),
  primary key (update_id, user_id)
);
create index event_update_reactions_user_idx on public.event_update_reactions (user_id);
create index event_update_reactions_event_idx on public.event_update_reactions (event_id);
create index event_update_reactions_group_idx on public.event_update_reactions (group_id);

alter table public.event_updates enable row level security;
alter table public.event_update_replies enable row level security;
alter table public.event_update_reactions enable row level security;

-- ---------------------------------------------------------------------------
-- Read access: group members, and only while the event's deadline has not passed.
-- ---------------------------------------------------------------------------
create function public.event_is_open(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.events e where e.id = p_event_id and e.deadline_at > now());
$$;

create policy "event_updates: members read while open"
  on public.event_updates for select to authenticated
  using (public.is_group_member(group_id) and public.event_is_open(event_id));
create policy "event_update_replies: members read while open"
  on public.event_update_replies for select to authenticated
  using (public.is_group_member(group_id) and public.event_is_open(event_id));
create policy "event_update_reactions: members read while open"
  on public.event_update_reactions for select to authenticated
  using (public.is_group_member(group_id) and public.event_is_open(event_id));

revoke all on table public.event_updates, public.event_update_replies, public.event_update_reactions
  from anon, authenticated;
grant select on table public.event_updates, public.event_update_replies, public.event_update_reactions
  to authenticated;

-- Who may delete a message: its author; the group owner (anything); an admin (only messages
-- whose author is not the owner or an admin, i.e. members' messages). Nobody else.
create function public.can_delete_event_message(p_group_id uuid, p_author_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_group_member(p_group_id) and (
    (select auth.uid()) = p_author_id
    or public.is_group_owner(p_group_id)
    or (public.is_group_admin(p_group_id) and not exists (
          select 1 from public.memberships m
           where m.group_id = p_group_id and m.user_id = p_author_id and m.role in ('owner', 'admin')))
  );
$$;

-- ---------------------------------------------------------------------------
-- Posting (owner and admins only)
-- Statuses: posted, not_found, forbidden, closed, invalid_input, rate_limited.
-- ---------------------------------------------------------------------------
create function public.post_event_update(p_event_id uuid, p_body text)
returns table (status text, update_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
begin
  select * into v_event from public.events e where e.id = p_event_id;
  if v_uid is null or v_event.id is null or not public.is_group_member(v_event.group_id) then
    return query select 'not_found'::text, null::uuid; return;
  end if;
  if not public.is_group_admin(v_event.group_id) then
    return query select 'forbidden'::text, null::uuid; return;
  end if;
  if v_event.deadline_at <= now() then
    return query select 'closed'::text, null::uuid; return;
  end if;
  if char_length(v_body) not between 1 and 500 then
    return query select 'invalid_input'::text, null::uuid; return;
  end if;
  if not public.rate_limit_check('event_update_post:' || v_uid, 20, 3600) then
    return query select 'rate_limited'::text, null::uuid; return;
  end if;

  insert into public.event_updates (event_id, group_id, author_id, body)
  values (v_event.id, v_event.group_id, v_uid, v_body)
  returning id into v_id;
  return query select 'posted'::text, v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Replying (any member, one level, at most 25 replies per update in total)
-- Statuses: replied, not_found, closed, full, invalid_input, rate_limited.
-- ---------------------------------------------------------------------------
create function public.reply_to_event_update(p_update_id uuid, p_body text)
returns table (status text, reply_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_update public.event_updates;
  -- Replies are one short line.
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  -- Lock the update: simultaneous replies queue here, so the cap can never be passed.
  select * into v_update from public.event_updates u where u.id = p_update_id for update;
  if v_uid is null or v_update.id is null or not public.is_group_member(v_update.group_id) then
    return query select 'not_found'::text, null::uuid; return;
  end if;
  if not public.event_is_open(v_update.event_id) then
    return query select 'closed'::text, null::uuid; return;
  end if;
  if char_length(v_body) not between 1 and 100 then
    return query select 'invalid_input'::text, null::uuid; return;
  end if;
  if (select count(*) from public.event_update_replies r where r.update_id = p_update_id) >= 25 then
    return query select 'full'::text, null::uuid; return;
  end if;
  if not public.rate_limit_check('event_update_reply:' || v_uid, 60, 3600) then
    return query select 'rate_limited'::text, null::uuid; return;
  end if;

  insert into public.event_update_replies (update_id, event_id, group_id, author_id, body)
  values (v_update.id, v_update.event_id, v_update.group_id, v_uid, v_body)
  returning id into v_id;
  return query select 'replied'::text, v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reacting (own reaction only; null removes it)
-- Statuses: set, removed, not_found, closed, invalid_input, rate_limited.
-- ---------------------------------------------------------------------------
create function public.set_event_update_reaction(p_update_id uuid, p_reaction text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_update public.event_updates;
begin
  select * into v_update from public.event_updates u where u.id = p_update_id;
  if v_uid is null or v_update.id is null or not public.is_group_member(v_update.group_id) then
    return 'not_found';
  end if;
  if not public.event_is_open(v_update.event_id) then return 'closed'; end if;
  if p_reaction is not null and p_reaction not in ('like', 'love', 'laugh', 'wow', 'pray', 'done') then
    return 'invalid_input';
  end if;
  if not public.rate_limit_check('event_update_react:' || v_uid, 120, 3600) then
    return 'rate_limited';
  end if;

  if p_reaction is null then
    delete from public.event_update_reactions r where r.update_id = p_update_id and r.user_id = v_uid;
    return 'removed';
  end if;
  insert into public.event_update_reactions (update_id, user_id, event_id, group_id, reaction)
  values (v_update.id, v_uid, v_update.event_id, v_update.group_id, p_reaction)
  on conflict (update_id, user_id) do update set reaction = excluded.reaction, created_at = now();
  return 'set';
end;
$$;

-- ---------------------------------------------------------------------------
-- Editing (own messages only; nobody edits someone else's)
-- Statuses: edited, not_found, forbidden, closed, invalid_input, rate_limited.
-- ---------------------------------------------------------------------------
create function public.edit_event_update(p_update_id uuid, p_body text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_update public.event_updates;
  v_body text := btrim(coalesce(p_body, ''));
begin
  select * into v_update from public.event_updates u where u.id = p_update_id for update;
  if v_uid is null or v_update.id is null or not public.is_group_member(v_update.group_id) then
    return 'not_found';
  end if;
  if v_update.author_id <> v_uid then return 'forbidden'; end if;
  if not public.event_is_open(v_update.event_id) then return 'closed'; end if;
  if char_length(v_body) not between 1 and 500 then return 'invalid_input'; end if;
  if v_body = v_update.body then return 'edited'; end if;
  if not public.rate_limit_check('event_update_edit:' || v_uid, 60, 3600) then
    return 'rate_limited';
  end if;
  update public.event_updates set body = v_body, edited_at = now() where id = p_update_id;
  return 'edited';
end;
$$;

create function public.edit_event_update_reply(p_reply_id uuid, p_body text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_reply public.event_update_replies;
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
begin
  select * into v_reply from public.event_update_replies r where r.id = p_reply_id for update;
  if v_uid is null or v_reply.id is null or not public.is_group_member(v_reply.group_id) then
    return 'not_found';
  end if;
  if v_reply.author_id <> v_uid then return 'forbidden'; end if;
  if not public.event_is_open(v_reply.event_id) then return 'closed'; end if;
  if char_length(v_body) not between 1 and 100 then return 'invalid_input'; end if;
  if v_body = v_reply.body then return 'edited'; end if;
  if not public.rate_limit_check('event_update_edit:' || v_uid, 60, 3600) then
    return 'rate_limited';
  end if;
  update public.event_update_replies set body = v_body, edited_at = now() where id = p_reply_id;
  return 'edited';
end;
$$;

-- ---------------------------------------------------------------------------
-- Deleting (author; owner: anything; admin: members' messages only)
-- Deleting an update deletes its replies, reactions and notifications (cascade).
-- Statuses: deleted, not_found, forbidden.
-- ---------------------------------------------------------------------------
create function public.delete_event_update(p_update_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_update public.event_updates;
begin
  select * into v_update from public.event_updates u where u.id = p_update_id;
  if auth.uid() is null or v_update.id is null or not public.is_group_member(v_update.group_id) then
    return 'not_found';
  end if;
  if not public.can_delete_event_message(v_update.group_id, v_update.author_id) then
    return 'forbidden';
  end if;
  delete from public.event_updates where id = p_update_id;
  return 'deleted';
end;
$$;

create function public.delete_event_update_reply(p_reply_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reply public.event_update_replies;
begin
  select * into v_reply from public.event_update_replies r where r.id = p_reply_id;
  if auth.uid() is null or v_reply.id is null or not public.is_group_member(v_reply.group_id) then
    return 'not_found';
  end if;
  if not public.can_delete_event_message(v_reply.group_id, v_reply.author_id) then
    return 'forbidden';
  end if;
  delete from public.event_update_replies where id = p_reply_id;
  return 'deleted';
end;
$$;

revoke execute on function
  public.event_is_open(uuid),
  public.can_delete_event_message(uuid, uuid),
  public.post_event_update(uuid, text),
  public.reply_to_event_update(uuid, text),
  public.set_event_update_reaction(uuid, text),
  public.edit_event_update(uuid, text),
  public.edit_event_update_reply(uuid, text),
  public.delete_event_update(uuid),
  public.delete_event_update_reply(uuid)
from public, anon;
grant execute on function
  public.event_is_open(uuid),
  public.can_delete_event_message(uuid, uuid),
  public.post_event_update(uuid, text),
  public.reply_to_event_update(uuid, text),
  public.set_event_update_reaction(uuid, text),
  public.edit_event_update(uuid, text),
  public.edit_event_update_reply(uuid, text),
  public.delete_event_update(uuid),
  public.delete_event_update_reply(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- Notifications: a new update notifies every other member (in-app + push), exactly once.
-- The notification belongs to the update, so deleting or purging it removes them too.
-- ---------------------------------------------------------------------------
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications
  add constraint notifications_kind_check check (kind in ('reminder', 'nudge', 'digest', 'update')),
  add column update_id uuid references public.event_updates (id) on delete cascade,
  add constraint notifications_update_user_key unique (update_id, user_id);

-- Service role (Inngest). Returns the notifications whose push is still waiting.
create function public.fan_out_event_update(p_update_id uuid)
returns table (notification_id uuid)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_update public.event_updates;
  v_event public.events;
  v_preview text;
begin
  select * into v_update from public.event_updates u where u.id = p_update_id;
  if v_update.id is null then return; end if;
  select * into v_event from public.events e where e.id = v_update.event_id;
  if v_event.id is null or v_event.deadline_at <= now() then return; end if;

  -- A short preview only (rules.md §14): one line, at most 120 characters.
  v_preview := regexp_replace(v_update.body, '\s+', ' ', 'g');
  if char_length(v_preview) > 120 then v_preview := left(v_preview, 119) || '…'; end if;

  insert into public.notifications (user_id, kind, event_id, update_id, title, body, link, push_status)
  select m.user_id, 'update', v_event.id, v_update.id, left('Update · ' || v_event.title, 200), v_preview,
         '/groups/' || v_event.group_id || '/events/' || v_event.id, 'pending'
    from public.memberships m
   where m.group_id = v_update.group_id and m.user_id <> v_update.author_id
  on conflict (update_id, user_id) do nothing;

  return query
  select n.id from public.notifications n
   where n.update_id = p_update_id and n.push_status = 'pending'
   order by n.id;
end;
$$;

-- Service role (hourly). Everything about events whose deadline has passed is deleted for good.
create function public.purge_ended_event_updates()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.event_updates u
   using public.events e
   where e.id = u.event_id and e.deadline_at <= now();
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke execute on function
  public.fan_out_event_update(uuid),
  public.purge_ended_event_updates()
from public, anon, authenticated;
grant execute on function
  public.fan_out_event_update(uuid),
  public.purge_ended_event_updates()
to service_role;

-- ---------------------------------------------------------------------------
-- Live updates: the same signals-only broadcast as the other group tables.
-- ---------------------------------------------------------------------------
create trigger event_updates_broadcast after insert or update or delete on public.event_updates
  for each row execute function public.broadcast_group_change();
create trigger event_update_replies_broadcast after insert or update or delete on public.event_update_replies
  for each row execute function public.broadcast_group_change();
create trigger event_update_reactions_broadcast after insert or update or delete on public.event_update_reactions
  for each row execute function public.broadcast_group_change();
