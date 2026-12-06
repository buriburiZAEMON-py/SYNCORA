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
 * members just leave; an admin leaves freely unless they are the only admin and plain members
 * would stay (then they pick the next admin first, since a group of 2+ always has an admin);
 * the owner of a group with other members hands it over first; an owner who is the only
 * member deletes the group by leaving. `roles` = everyone's role, including yours.
 */
export type LeaveKind = "leave" | "pick_admin" | "hand_over" | "leave_and_delete";

export function leaveKind(role: GroupRole, roles: readonly GroupRole[]): LeaveKind {
  if (role === "owner") return roles.length > 1 ? "hand_over" : "leave_and_delete";
  if (role === "admin") {
    const admins = roles.filter((r) => r === "admin").length;
    const plainMembers = roles.filter((r) => r === "member").length;
    if (admins <= 1 && plainMembers > 0) return "pick_admin";
  }
  return "leave";
}

/** The owner can't demote the last admin of a group (mirrors set_member_role). */
export function isLastAdmin(targetRole: GroupRole, roles: readonly GroupRole[]): boolean {
  return targetRole === "admin" && roles.filter((r) => r === "admin").length <= 1;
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
