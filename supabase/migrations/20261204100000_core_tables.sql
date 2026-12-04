-- SYNCORA core tables (Milestone 2.2).
-- All times are timestamptz (UTC). RLS is enabled on every table right here, in the
-- migration that creates it: with no policies yet, nobody (except the service role)
-- can read or write anything. Access rules are added in the RLS migration (2.5).

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.membership_role as enum ('owner', 'admin', 'member');
create type public.reminder_channel as enum ('push', 'in_app');
create type public.reminder_status as enum ('pending', 'sent', 'failed', 'skipped');
create type public.notification_channel_type as enum ('push');

-- True when the text is a real IANA timezone name (e.g. 'Asia/Kolkata'), never an offset like '+05:30'.
create function public.is_valid_timezone(tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = tz);
$$;

-- Keeps updated_at current on every UPDATE.
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user (created by a trigger on sign-up)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 100),
  email text,
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 2048),
  timezone text not null default 'UTC' check (public.is_valid_timezone(timezone)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- groups and memberships
-- ---------------------------------------------------------------------------
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  -- restrict: an owner's account can't vanish silently while they still own a group (handled in Phase 10).
  owner_id uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.groups enable row level security;
create index groups_owner_id_idx on public.groups (owner_id);
create trigger groups_set_updated_at before update on public.groups
  for each row execute function public.set_updated_at();

create table public.memberships (
  user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  role public.membership_role not null default 'member',
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, group_id)
);
alter table public.memberships enable row level security;
create index memberships_group_id_idx on public.memberships (group_id);
-- Exactly one owner per group.
create unique index memberships_one_owner_per_group on public.memberships (group_id)
  where role = 'owner';

-- ---------------------------------------------------------------------------
-- invites: only the SHA-256 hash of the token is stored, never the token itself
-- ---------------------------------------------------------------------------
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz not null,
  max_uses integer check (max_uses is null or max_uses > 0),
  uses integer not null default 0 check (uses >= 0),
  revoked boolean not null default false,
  created_at timestamptz not null default now(),
  check (max_uses is null or uses <= max_uses)
);
alter table public.invites enable row level security;
create index invites_group_id_idx on public.invites (group_id);
create index invites_created_by_idx on public.invites (created_by);

-- ---------------------------------------------------------------------------
-- events and what hangs off them
-- ---------------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  category text check (category is null or category ~ '^[a-z0-9_]{1,40}$'),
  deadline_at timestamptz not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.events enable row level security;
create index events_group_id_deadline_at_idx on public.events (group_id, deadline_at);
create index events_created_by_idx on public.events (created_by);
create trigger events_set_updated_at before update on public.events
  for each row execute function public.set_updated_at();

create table public.event_assignments (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.event_assignments enable row level security;
create index event_assignments_user_id_idx on public.event_assignments (user_id);

create table public.reminder_rules (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  -- Minutes before the deadline (a duration, not a local time). Max one year.
  offset_minutes integer not null check (offset_minutes between 0 and 525600),
  escalation_level smallint not null default 0 check (escalation_level between 0 and 10),
  created_at timestamptz not null default now(),
  unique (event_id, offset_minutes)
);
alter table public.reminder_rules enable row level security;

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  rule_id uuid not null references public.reminder_rules (id) on delete cascade,
  send_at timestamptz not null,
  channel public.reminder_channel not null,
  status public.reminder_status not null default 'pending',
  attempt_count integer not null default 0 check (attempt_count >= 0),
  sent_at timestamptz,
  snoozed_until timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  -- Exactly-once: the same reminder can never exist twice.
  unique (event_id, user_id, rule_id, channel)
);
alter table public.reminders enable row level security;
create index reminders_user_id_idx on public.reminders (user_id);
create index reminders_rule_id_idx on public.reminders (rule_id);
create index reminders_status_send_at_idx on public.reminders (status, send_at);

create table public.completions (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  done_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.completions enable row level security;
create index completions_user_id_idx on public.completions (user_id);

-- ---------------------------------------------------------------------------
-- push subscriptions (one row per device)
-- ---------------------------------------------------------------------------
create table public.notification_channels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.notification_channel_type not null default 'push',
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth text not null,
  device_label text not null default '' check (char_length(device_label) <= 100),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.notification_channels enable row level security;
create index notification_channels_user_id_idx on public.notification_channels (user_id);

-- ---------------------------------------------------------------------------
-- app_settings: server-only key/value settings (e.g. signups_enabled)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key text primary key check (key ~ '^[a-z0-9_]{1,64}$'),
  value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
create trigger app_settings_set_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

insert into public.app_settings (key, value) values ('signups_enabled', 'true'::jsonb);
