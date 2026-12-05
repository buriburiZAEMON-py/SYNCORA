import type { GroupRole } from "@/lib/groups/permissions";

/**
 * 9A Who may delete an update or reply (mirrors can_delete_event_message in the database,
 * which is what really decides): its author; the owner (anything); an admin (only messages
 * whose author is not the owner or an admin, i.e. members' messages, including people who
 * have left). Only the page's buttons use this.
 */
export function canDeleteMessage(
  myRole: GroupRole,
  isMine: boolean,
  authorRole: GroupRole | null,
): boolean {
  if (isMine || myRole === "owner") return true;
  return myRole === "admin" && authorRole !== "owner" && authorRole !== "admin";
}

/** Only the owner and admins post updates. */
export function canPostUpdate(myRole: GroupRole): boolean {
  return myRole === "owner" || myRole === "admin";
}
