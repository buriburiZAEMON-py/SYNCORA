-- Custom event types (owner request 2026-12-06): besides the template keys, an event may
-- carry a type the creator typed in, stored as 'custom:<text>' (1-30 characters, no
-- leading/trailing spaces, no control or invisible characters). The app normalises the
-- text first; these checks stop anything else from being stored directly.

alter table public.events drop constraint events_category_check;
alter table public.events drop constraint events_category_known;

alter table public.events
  add constraint events_category_known
  check (
    category is null
    or category in ('hackathon', 'birthday', 'exam_week', 'meeting')
    or (
      category like 'custom:%'
      and char_length(substr(category, 8)) between 1 and 30
      and substr(category, 8) = btrim(substr(category, 8))
      and substr(category, 8) !~ '[[:cntrl:]​-‏‪-‮⁦-⁩]'
    )
  );
