-- Owner decision 2026-12-05 (rules: "only the owner deletes a group, and only after typing its
-- exact name"): a direct DELETE through the API would skip the name check, so the owner's
-- delete policy goes. Groups are deleted only by delete_group(), leave_group() (the last
-- member leaving) and the empty-group trigger. With RLS on and no delete policy, a direct
-- DELETE simply removes nothing.
drop policy "groups: owner deletes" on public.groups;
