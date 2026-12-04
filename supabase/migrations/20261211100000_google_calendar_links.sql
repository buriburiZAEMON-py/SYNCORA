-- Phase 8.3: connect Google Calendar (architecture.md §7.9 item 3, rules.md §13).
-- One connection per user. The Google refresh token is stored ENCRYPTED by the app
-- (AES-256-GCM, key only on the server), so this table alone never exposes a usable token.
-- Clients can read their own row (never the token); only the server writes.

create table public.google_calendar_links (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  google_email text not null check (char_length(google_email) between 3 and 320),
  -- The "SYNCORA" calendar the app created in the user's Google account.
  calendar_id text check (calendar_id is null or char_length(calendar_id) between 1 and 1024),
  refresh_token_encrypted text not null
    check (char_length(refresh_token_encrypted) <= 4096
           and refresh_token_encrypted ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
  status text not null default 'active' check (status in ('active', 'needs_reconnect')),
  -- Where links in calendar entries point (the site the user connected from).
  app_url text not null check (app_url ~ '^https?://[A-Za-z0-9.:\[\]-]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_synced_at timestamptz,
  -- Short, content-free reason (an HTTP status or error code), shown in settings.
  last_error text check (last_error is null or char_length(last_error) <= 200)
);
alter table public.google_calendar_links enable row level security;
create trigger google_calendar_links_set_updated_at before update on public.google_calendar_links
  for each row execute function public.set_updated_at();

create policy "google_calendar_links: read own"
  on public.google_calendar_links for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on table public.google_calendar_links from authenticated;
grant select (user_id, google_email, status, created_at, last_synced_at, last_error)
  on table public.google_calendar_links to authenticated;

-- Who to sync after a change in a group: connected (active) members of that group.
create function public.google_calendar_users_in_group(p_group_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select l.user_id
    from public.google_calendar_links l
    join public.memberships m on m.user_id = l.user_id and m.group_id = p_group_id
   where l.status = 'active';
$$;

revoke execute on function public.google_calendar_users_in_group(uuid)
  from public, anon, authenticated;
grant execute on function public.google_calendar_users_in_group(uuid) to service_role;
