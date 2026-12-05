-- Phase 9B.2: built-in avatars. A profile picks one of 10 drawn avatars by key (no uploads,
-- no URLs). NULL means "not picked yet": the app then shows one chosen from the user id.
-- Co-members see it like the display name; only the owner of the row can change it.

alter table public.profiles
  add column avatar_key text
  constraint profiles_avatar_key_known check (
    avatar_key is null
    or avatar_key in (
      'spray', 'plane', 'clock', 'bolt', 'rocket', 'cassette', 'cactus', 'ghost', 'planet', 'phones'
    )
  );

grant select (avatar_key) on table public.profiles to authenticated;
grant update (avatar_key) on table public.profiles to authenticated;
