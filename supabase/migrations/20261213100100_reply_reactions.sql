-- Phase 9A (owner request 2026-12-05): members can also react to a reply, with the same six
-- reactions, one per person per reply. Same rules as update reactions: group members only,
-- only while the event is open, written only through the checked function, gone with the
-- reply (and so with the update and the purge).
create table public.event_update_reply_reactions (
  reply_id uuid not null references public.event_update_replies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  reaction text not null check (reaction in ('like', 'love', 'laugh', 'wow', 'pray', 'done')),
  created_at timestamptz not null default now(),
  primary key (reply_id, user_id)
);
create index event_update_reply_reactions_user_idx on public.event_update_reply_reactions (user_id);
create index event_update_reply_reactions_event_idx on public.event_update_reply_reactions (event_id);
create index event_update_reply_reactions_group_idx on public.event_update_reply_reactions (group_id);
alter table public.event_update_reply_reactions enable row level security;

create policy "event_update_reply_reactions: members read while open"
  on public.event_update_reply_reactions for select to authenticated
  using (public.is_group_member(group_id) and public.event_is_open(event_id));
revoke all on table public.event_update_reply_reactions from anon, authenticated;
grant select on table public.event_update_reply_reactions to authenticated;

-- Set, change or (null) remove your own reaction to a reply.
-- Statuses: set, removed, not_found, closed, invalid_input, rate_limited.
create function public.set_event_update_reply_reaction(p_reply_id uuid, p_reaction text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_reply public.event_update_replies;
begin
  select * into v_reply from public.event_update_replies r where r.id = p_reply_id;
  if v_uid is null or v_reply.id is null or not public.is_group_member(v_reply.group_id) then
    return 'not_found';
  end if;
  if not public.event_is_open(v_reply.event_id) then return 'closed'; end if;
  if p_reaction is not null and p_reaction not in ('like', 'love', 'laugh', 'wow', 'pray', 'done') then
    return 'invalid_input';
  end if;
  -- Shares the reaction limit with update reactions.
  if not public.rate_limit_check('event_update_react:' || v_uid, 120, 3600) then
    return 'rate_limited';
  end if;

  if p_reaction is null then
    delete from public.event_update_reply_reactions r where r.reply_id = p_reply_id and r.user_id = v_uid;
    return 'removed';
  end if;
  insert into public.event_update_reply_reactions (reply_id, user_id, event_id, group_id, reaction)
  values (v_reply.id, v_uid, v_reply.event_id, v_reply.group_id, p_reaction)
  on conflict (reply_id, user_id) do update set reaction = excluded.reaction, created_at = now();
  return 'set';
end;
$$;

revoke execute on function public.set_event_update_reply_reaction(uuid, text) from public, anon;
grant execute on function public.set_event_update_reply_reaction(uuid, text) to authenticated;

create trigger event_update_reply_reactions_broadcast
  after insert or update or delete on public.event_update_reply_reactions
  for each row execute function public.broadcast_group_change();
