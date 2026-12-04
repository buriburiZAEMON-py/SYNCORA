/**
 * Who may remove whom from a group. Mirrors the RLS policy "memberships: leave or remove"
 * so the UI and the server action agree with the database (two layers, same rule).
 */
export type GroupRole = "owner" | "admin" | "member";

export function canRemoveMember(
  actorRole: GroupRole,
  targetRole: GroupRole,
  isSelf: boolean,
): boolean {
  if (isSelf) return false; // leaving yourself is a separate action
  if (targetRole === "owner") return false;
  if (actorRole === "owner") return true; // owner removes admins and members
  if (actorRole === "admin") return targetRole === "member";
  return false;
}

/** The owner can't leave (the group would have no owner). Everyone else can. */
export function canLeaveGroup(role: GroupRole): boolean {
  return role !== "owner";
}

export function canManageInvites(role: GroupRole): boolean {
  return role === "owner" || role === "admin";
}
