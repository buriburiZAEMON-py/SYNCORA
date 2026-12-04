import { DateTime } from "luxon";

export type InviteState = "active" | "expired" | "used_up" | "revoked";

/** Same rules as the SQL function public.invite_status, for showing invites to admins. */
export function inviteState(
  invite: { revoked: boolean; expires_at: string; uses: number; max_uses: number | null },
  now: DateTime = DateTime.utc(),
): InviteState {
  if (invite.revoked) return "revoked";
  if (DateTime.fromISO(invite.expires_at) <= now) return "expired";
  if (invite.max_uses !== null && invite.uses >= invite.max_uses) return "used_up";
  return "active";
}
