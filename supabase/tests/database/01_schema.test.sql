-- Schema checks (Milestone 2.2): every core table exists, RLS is on for ALL public tables,
-- and the default settings are present. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

select has_table('public', 'profiles', 'profiles exists');
select has_table('public', 'groups', 'groups exists');
select has_table('public', 'memberships', 'memberships exists');
select has_table('public', 'invites', 'invites exists');
select has_table('public', 'events', 'events exists');
select has_table('public', 'event_assignments', 'event_assignments exists');
select has_table('public', 'reminder_rules', 'reminder_rules exists');
select has_table('public', 'reminders', 'reminders exists');
select has_table('public', 'completions', 'completions exists');
select has_table('public', 'notification_channels', 'notification_channels exists');
select has_table('public', 'app_settings', 'app_settings exists');

select is(
  (select count(*)::int
     from pg_catalog.pg_class c
     join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0,
  'RLS is enabled on every table in the public schema'
);

select is(
  (select value from public.app_settings where key = 'signups_enabled'),
  'true'::jsonb,
  'signups_enabled defaults to true'
);

select col_is_unique(
  'public', 'reminders', array['event_id', 'user_id', 'rule_id', 'send_at', 'channel'],
  'a reminder can exist only once per event, user, rule, send time and channel (rules.md 5)'
);

select ok(public.is_valid_timezone('Asia/Kolkata'), 'IANA timezone names are accepted');
select ok(not public.is_valid_timezone('+05:30'), 'fixed offsets are rejected as timezones');

select * from finish();
rollback;
