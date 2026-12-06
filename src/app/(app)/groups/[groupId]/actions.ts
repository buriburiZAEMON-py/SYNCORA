"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  type ActionResult,
  firstIssue,
  GENERIC_ERROR,
  RATE_LIMITED,
  SIGNED_OUT,
  isRateLimited,
} from "@/lib/actions";
import { getCurrentUser } from "@/lib/auth/current-user";
import { parseEventForm } from "@/lib/events/form";
import { canChangeRole, canManageInvites } from "@/lib/groups/permissions";
import { getMyRole } from "@/lib/groups/queries";
import { generateInviteToken } from "@/lib/invites/token";
import { getMyTimezone } from "@/lib/profiles/queries";
import { notifyEventChanged } from "@/lib/reminders/notify";
import { setRoleSchema } from "@/lib/validation/events";
import { createInviteSchema, inviteActionSchema } from "@/lib/validation/groups";

/**
 * 3.3 Create an invite link. The raw token is returned to the admin exactly once and never
 * stored: the database only gets its SHA-256 hash.
 */
export async function createInvite(
  _prev: ActionResult<{ token: string }> | null,
  formData: FormData,
): Promise<ActionResult<{ token: string }>> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SIGNED_OUT };

  const parsed = createInviteSchema.safeParse({
    groupId: formData.get("groupId"),
    expiresInHours: formData.get("expiresInHours"),
    maxUses: formData.get("maxUses") ?? "",
  });
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const { groupId, expiresInHours, maxUses } = parsed.data;

  const role = await getMyRole(supabase, groupId, user.id);
  if (!role || !canManageInvites(role)) {
    return { ok: false, message: "Only the group owner and admins can create invites." };
  }

  const { token, tokenHash } = generateInviteToken();
  const { data, error } = await supabase.rpc("create_invite", {
    p_group_id: groupId,
    p_token_hash: tokenHash,
    p_expires_in_hours: expiresInHours,
    ...(maxUses === null ? {} : { p_max_uses: maxUses }),
  });
  const status = data?.[0]?.status;
  if (error || !status) return { ok: false, message: GENERIC_ERROR };
  if (status === "rate_limited") return { ok: false, message: RATE_LIMITED };
  if (status === "forbidden") {
    return { ok: false, message: "Only the group owner and admins can create invites." };
  }
  if (status !== "created") return { ok: false, message: GENERIC_ERROR };

  revalidatePath(`/groups/${groupId}`);
  return { ok: true, data: { token } };
}

/** 3.5 Revoke an invite. The link stops working at once (RLS: admins may only set `revoked`). */
export async function revokeInvite(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const parsed = inviteActionSchema.safeParse({
    groupId: formData.get("groupId"),
    inviteId: formData.get("inviteId"),
  });
  if (!parsed.success) redirect("/groups");
  const { groupId, inviteId } = parsed.data;

  const role = await getMyRole(supabase, groupId, user.id);
  if (!role || !canManageInvites(role)) redirect(`/groups/${groupId}?error=forbidden`);

  await supabase
    .from("invites")
    .update({ revoked: true })
    .eq("id", inviteId)
    .eq("group_id", groupId);

  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}

/** 4.1 + 4.5 Create an event with its reminder rules (one transaction in the database). */
export async function createEvent(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SIGNED_OUT };

  const timezone = await getMyTimezone(supabase, user.id);
  const input = parseEventForm(formData, timezone, { mode: "create" });
  if (!input.ok) return input;
  const { groupId, title, description, deadlineUtc, offsets, category, escalate } = input.data;

  // Any member may create events (RLS checks it again).
  const role = await getMyRole(supabase, groupId, user.id);
  if (!role) return { ok: false, message: "You are not a member of this group." };

  const { data: eventId, error } = await supabase.rpc("create_event", {
    p_group_id: groupId,
    p_title: title,
    p_description: description,
    p_deadline_at: deadlineUtc,
    p_offsets: offsets,
    ...(category ? { p_category: category } : {}),
    p_escalate: escalate,
  });
  if (isRateLimited(error)) return { ok: false, message: RATE_LIMITED };
  if (error || !eventId) return { ok: false, message: GENERIC_ERROR };

  // 6.2 Plan the reminders (ids only).
  await notifyEventChanged(eventId, groupId);
  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}/events/${eventId}`);
}

/** 4.6 Make a member an admin, or an admin a member again. Owner only; unlimited admins. */
export async function setMemberRole(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const parsed = setRoleSchema.safeParse({
    groupId: formData.get("groupId"),
    userId: formData.get("userId"),
    role: formData.get("role"),
  });
  if (!parsed.success) redirect("/groups");
  const { groupId, userId, role } = parsed.data;

  const [myRole, targetRole] = await Promise.all([
    getMyRole(supabase, groupId, user.id),
    getMyRole(supabase, groupId, userId),
  ]);
  if (!myRole || !targetRole || !canChangeRole(myRole, targetRole)) {
    redirect(`/groups/${groupId}?error=forbidden`);
  }

  // The database function re-checks that the caller is the owner.
  const { data: status } = await supabase.rpc("set_member_role", {
    p_group_id: groupId,
    p_user_id: userId,
    p_role: role,
  });
  if (status === "last_admin") redirect(`/groups/${groupId}?error=last_admin`);
  if (status !== "updated") redirect(`/groups/${groupId}?error=forbidden`);

  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}
