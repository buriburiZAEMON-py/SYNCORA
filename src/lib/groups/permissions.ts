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

/**
 * How you leave a group (mirrors the database function leave_group):
 * members and admins just leave; the owner of a group with other members hands it over
 * first; an owner who is the only member deletes the group by leaving.
 */
export type LeaveKind = "leave" | "hand_over" | "leave_and_delete";

export function leaveKind(role: GroupRole, memberCount: number): LeaveKind {
  if (role !== "owner") return "leave";
  return memberCount > 1 ? "hand_over" : "leave_and_delete";
}

/** Only the owner deletes a group. */
export function canDeleteGroup(role: GroupRole): boolean {
  return role === "owner";
}

export function canManageInvites(role: GroupRole): boolean {
  return role === "owner" || role === "admin";
}

/** Event creators (while members) and the owner/admins may edit or delete an event. */
export function canManageEvent(role: GroupRole, isCreator: boolean): boolean {
  return isCreator || role === "owner" || role === "admin";
}

/** Only the owner promotes members to admin or demotes admins (unlimited admins). */
export function canChangeRole(actorRole: GroupRole, targetRole: GroupRole): boolean {
  return actorRole === "owner" && targetRole !== "owner";
}
