-- Row Level Security policies (Milestone 2.5).
-- RLS is already ON for every table (enabled in the migration that created it). This file adds
-- the rules that decide who may read or change each row. Anything not allowed here is denied.
--
-- Rows created through special flows have NO insert policy on purpose:
--   * profiles      -> created by the on_auth_user_created trigger
--   * groups,
--     memberships   -> created by SECURITY DEFINER functions in Phase 3 (create group, join via invite),
--                      so a group and its owner membership are always created together, atomically
--   * reminders,
--     app_settings  -> written only by the server with the service role

-- ---------------------------------------------------------------------------
-- Logged-out visitors (anon) never touch app tables directly.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;

-- app_settings is server-only (service role). Even signed-in users get no access.
revoke all on table public.app_settings from authenticated;

-- ---------------------------------------------------------------------------
-- Helper functions used by policies.
-- security definer: they read memberships without triggering memberships' own policies
-- (which would recurse). They only ever answer about the CURRENT user (auth.uid()).
-- ---------------------------------------------------------------------------
create function public.is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
     where m.group_id = p_group_id and m.user_id = (select auth.uid())
  );
$$;

create function public.is_group_admin(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
     where m.group_id = p_group_id
       and m.user_id = (select auth.uid())
       and m.role in ('owner', 'admin')
  );
$$;

create function public.is_group_owner(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
     where m.group_id = p_group_id
       and m.user_id = (select auth.uid())
       and m.role = 'owner'
  );
$$;

-- True when the current user shares at least one group with p_user_id (or is that user).
create function public.shares_group_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id = (select auth.uid())
      or exists (
        select 1
          from public.memberships mine
          join public.memberships theirs on theirs.group_id = mine.group_id
         where mine.user_id = (select auth.uid())
           and theirs.user_id = p_user_id
      );
$$;

-- Group of an event, read without the caller needing access to the events row.
create function public.event_group_id(p_event_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.group_id from public.events e where e.id = p_event_id;
$$;

-- The current user may manage an event: they created it (and are still a member) or are a group admin.
create function public.can_manage_event(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.events e
     where e.id = p_event_id
       and (
         public.is_group_admin(e.group_id)
         or (e.created_by = (select auth.uid()) and public.is_group_member(e.group_id))
       )
  );
$$;

-- Functions are executable by PUBLIC by default; allow only signed-in users.
revoke execute on function
  public.is_group_member(uuid),
  public.is_group_admin(uuid),
  public.is_group_owner(uuid),
  public.shares_group_with(uuid),
  public.event_group_id(uuid),
  public.can_manage_event(uuid)
from public;

grant execute on function
  public.is_group_member(uuid),
  public.is_group_admin(uuid),
  public.is_group_owner(uuid),
  public.shares_group_with(uuid),
  public.event_group_id(uuid),
  public.can_manage_event(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- Co-members may see display fields. The email column is hidden from everyone through the API
-- (column privileges): users read their own email from their verified auth session instead.
-- ---------------------------------------------------------------------------
revoke select, insert, update, delete on table public.profiles from authenticated;
grant select (id, display_name, avatar_url, timezone, created_at, updated_at)
  on table public.profiles to authenticated;
grant update (display_name, avatar_url, timezone) on table public.profiles to authenticated;

create policy "profiles: read self and co-members"
  on public.profiles for select to authenticated
  using (public.shares_group_with(id));

create policy "profiles: update own row"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- groups
-- ---------------------------------------------------------------------------
create policy "groups: members read"
  on public.groups for select to authenticated
  using (public.is_group_member(id));

create policy "groups: owners and admins update"
  on public.groups for update to authenticated
  using (public.is_group_admin(id))
  with check (public.is_group_admin(id));

create policy "groups: owner deletes"
  on public.groups for delete to authenticated
  using (public.is_group_owner(id));

-- Ownership can't be changed with a plain UPDATE (that needs a dedicated, audited flow).
revoke update on table public.groups from authenticated;
grant update (name, description) on table public.groups to authenticated;

-- ---------------------------------------------------------------------------
-- memberships
-- ---------------------------------------------------------------------------
create policy "memberships: members read their group"
  on public.memberships for select to authenticated
  using (public.is_group_member(group_id));

-- Leave a group yourself (the owner can't just leave), or remove someone:
-- the owner may remove admins and members; admins may remove members.
create policy "memberships: leave or remove"
  on public.memberships for delete to authenticated
  using (
    role <> 'owner'
    and (
      user_id = (select auth.uid())
      or public.is_group_owner(group_id)
      or (public.is_group_admin(group_id) and role = 'member')
    )
  );

-- No direct insert (join function only) and no direct update (role changes come later).
revoke insert, update on table public.memberships from authenticated;

-- ---------------------------------------------------------------------------
-- invites (owners and admins only)
-- ---------------------------------------------------------------------------
create policy "invites: admins read"
  on public.invites for select to authenticated
  using (public.is_group_admin(group_id));

create policy "invites: admins create"
  on public.invites for insert to authenticated
  with check (public.is_group_admin(group_id) and created_by = (select auth.uid()));

create policy "invites: admins revoke"
  on public.invites for update to authenticated
  using (public.is_group_admin(group_id))
  with check (public.is_group_admin(group_id));

create policy "invites: admins delete"
  on public.invites for delete to authenticated
  using (public.is_group_admin(group_id));

-- Only `revoked` may be changed directly. `uses` changes only inside the join function.
revoke update on table public.invites from authenticated;
grant update (revoked) on table public.invites to authenticated;

-- ---------------------------------------------------------------------------
-- events
-- ---------------------------------------------------------------------------
create policy "events: members read"
  on public.events for select to authenticated
  using (public.is_group_member(group_id));

create policy "events: members create as themselves"
  on public.events for insert to authenticated
  with check (public.is_group_member(group_id) and created_by = (select auth.uid()));

create policy "events: creator or admin update"
  on public.events for update to authenticated
  using (public.can_manage_event(id))
  with check (public.is_group_member(group_id));

create policy "events: creator or admin delete"
  on public.events for delete to authenticated
  using (public.can_manage_event(id));

-- An event can't be moved to another group, and its creator can't be rewritten.
revoke update on table public.events from authenticated;
grant update (title, description, category, deadline_at) on table public.events to authenticated;

-- ---------------------------------------------------------------------------
-- event_assignments and reminder_rules: members read, creator/admin manage
-- ---------------------------------------------------------------------------
create policy "event_assignments: members read"
  on public.event_assignments for select to authenticated
  using (public.is_group_member(public.event_group_id(event_id)));

create policy "event_assignments: manager inserts members only"
  on public.event_assignments for insert to authenticated
  with check (
    public.can_manage_event(event_id)
    and exists (
      select 1 from public.memberships m
       where m.user_id = event_assignments.user_id
         and m.group_id = public.event_group_id(event_id)
    )
  );

create policy "event_assignments: manager updates"
  on public.event_assignments for update to authenticated
  using (public.can_manage_event(event_id))
  with check (public.can_manage_event(event_id));

create policy "event_assignments: manager deletes"
  on public.event_assignments for delete to authenticated
  using (public.can_manage_event(event_id));

revoke update on table public.event_assignments from authenticated;
grant update (note) on table public.event_assignments to authenticated;

create policy "reminder_rules: members read"
  on public.reminder_rules for select to authenticated
  using (public.is_group_member(public.event_group_id(event_id)));

create policy "reminder_rules: manager inserts"
  on public.reminder_rules for insert to authenticated
  with check (public.can_manage_event(event_id));

create policy "reminder_rules: manager updates"
  on public.reminder_rules for update to authenticated
  using (public.can_manage_event(event_id))
  with check (public.can_manage_event(event_id));

create policy "reminder_rules: manager deletes"
  on public.reminder_rules for delete to authenticated
  using (public.can_manage_event(event_id));

revoke update on table public.reminder_rules from authenticated;
grant update (offset_minutes, escalation_level) on table public.reminder_rules to authenticated;

-- ---------------------------------------------------------------------------
-- reminders: users see their own; only the server (service role) writes them
-- ---------------------------------------------------------------------------
create policy "reminders: read own"
  on public.reminders for select to authenticated
  using (user_id = (select auth.uid()));

revoke insert, update, delete on table public.reminders from authenticated;

-- ---------------------------------------------------------------------------
-- completions: members read; you can only mark yourself done (or undo)
-- ---------------------------------------------------------------------------
create policy "completions: members read"
  on public.completions for select to authenticated
  using (public.is_group_member(public.event_group_id(event_id)));

create policy "completions: mark yourself done"
  on public.completions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_group_member(public.event_group_id(event_id))
  );

create policy "completions: undo your own"
  on public.completions for delete to authenticated
  using (user_id = (select auth.uid()));

revoke update on table public.completions from authenticated;

-- ---------------------------------------------------------------------------
-- notification_channels: each user manages only their own devices
-- ---------------------------------------------------------------------------
create policy "notification_channels: read own"
  on public.notification_channels for select to authenticated
  using (user_id = (select auth.uid()));

create policy "notification_channels: add own"
  on public.notification_channels for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "notification_channels: update own"
  on public.notification_channels for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "notification_channels: delete own"
  on public.notification_channels for delete to authenticated
  using (user_id = (select auth.uid()));

revoke update on table public.notification_channels from authenticated;
grant update (enabled, device_label) on table public.notification_channels to authenticated;
