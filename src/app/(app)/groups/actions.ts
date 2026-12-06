"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  type ActionResult,
  firstIssue,
  GENERIC_ERROR,
  RATE_LIMITED,
  SIGNED_OUT,
} from "@/lib/actions";
import { getCurrentUser } from "@/lib/auth/current-user";
import { requestGoogleCalendarSync } from "@/lib/google/notify";
import { canRemoveMember } from "@/lib/groups/permissions";
import { getMyRole } from "@/lib/groups/queries";
import {
  createGroupSchema,
  deleteGroupSchema,
  memberActionSchema,
  uuidSchema,
} from "@/lib/validation/groups";

/** 3.1 Create a group. The creator becomes its owner (one atomic database function). */
export async function createGroup(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SIGNED_OUT };

  const parsed = createGroupSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") ?? "",
  });
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };

  const { data, error } = await supabase.rpc("create_group", {
    p_name: parsed.data.name,
    p_description: parsed.data.description,
  });
  const result = data?.[0];
  if (error || !result) return { ok: false, message: GENERIC_ERROR };
  if (result.status === "rate_limited") return { ok: false, message: RATE_LIMITED };
  if (result.status !== "created") return { ok: false, message: GENERIC_ERROR };

  revalidatePath("/groups");
  redirect(`/groups/${result.group_id}`);
}

/**
 * Leave a group yourself (owner decision 2026-12-05). Members and admins just leave. An owner
 * who is the only member deletes the group by leaving; an owner with other members must hand
 * the group over first (transferOwnershipAndLeave). The database decides, under a lock.
 */
export async function leaveGroup(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const groupId = uuidSchema.safeParse(formData.get("groupId"));
  if (!groupId.success) redirect("/groups");

  const { data, error } = await supabase.rpc("leave_group", { p_group_id: groupId.data });
  const status = data?.[0]?.status;
  if (error || !status) redirect(`/groups/${groupId.data}?error=leave_failed`);
  if (status === "needs_new_owner") redirect(`/groups/${groupId.data}?error=needs_new_owner`);
  if (status === "needs_new_admin") redirect(`/groups/${groupId.data}?error=needs_new_admin`);
  if (status !== "left" && status !== "group_deleted") redirect("/groups");

  // 8.3 The group's deadlines leave your Google Calendar.
  await requestGoogleCalendarSync([user.id]);
  revalidatePath("/groups");
  redirect("/groups");
}

/**
 * The only admin names the next admin and leaves, in one database transaction (a group of
 * 2+ members always has an admin; owner request 2026-12-06).
 */
export async function handOverAdminAndLeave(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const parsed = memberActionSchema.safeParse({
    groupId: formData.get("groupId"),
    userId: formData.get("newAdminId"),
  });
  if (!parsed.success) {
    const groupId = uuidSchema.safeParse(formData.get("groupId"));
    redirect(groupId.success ? `/groups/${groupId.data}?error=pick_admin` : "/groups");
  }
  const { groupId, userId } = parsed.data;

  const { data, error } = await supabase.rpc("hand_over_admin_and_leave", {
    p_group_id: groupId,
    p_new_admin_id: userId,
  });
  const status = data?.[0]?.status;
  if (error || status !== "left") redirect(`/groups/${groupId}?error=admin_handover_failed`);

  await requestGoogleCalendarSync([user.id]);
  revalidatePath("/groups");
  redirect("/groups");
}

/** The owner hands the group to another member and leaves, in one database transaction. */
export async function transferOwnershipAndLeave(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const parsed = memberActionSchema.safeParse({
    groupId: formData.get("groupId"),
    userId: formData.get("newOwnerId"),
  });
  if (!parsed.success) {
    const groupId = uuidSchema.safeParse(formData.get("groupId"));
    redirect(groupId.success ? `/groups/${groupId.data}?error=pick_owner` : "/groups");
  }
  const { groupId, userId } = parsed.data;

  const { data, error } = await supabase.rpc("transfer_ownership_and_leave", {
    p_group_id: groupId,
    p_new_owner_id: userId,
  });
  const status = data?.[0]?.status;
  if (error || status !== "left") redirect(`/groups/${groupId}?error=transfer_failed`);

  await requestGoogleCalendarSync([user.id]);
  revalidatePath("/groups");
  redirect("/groups");
}

/** Only the owner deletes a group, after typing its name. Everything in it is deleted. */
export async function deleteGroup(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const parsed = deleteGroupSchema.safeParse({
    groupId: formData.get("groupId"),
    confirmName: formData.get("confirmName"),
  });
  if (!parsed.success) {
    const groupId = uuidSchema.safeParse(formData.get("groupId"));
    redirect(groupId.success ? `/groups/${groupId.data}?error=name_mismatch` : "/groups");
  }
  const { groupId, confirmName } = parsed.data;

  // Read the members first (RLS: you can see your own group's members): their Google
  // calendars must drop the group's deadlines once it is gone.
  const { data: members } = await supabase
    .from("memberships")
    .select("user_id")
    .eq("group_id", groupId);

  const { data, error } = await supabase.rpc("delete_group", {
    p_group_id: groupId,
    p_confirm_name: confirmName,
  });
  const status = data?.[0]?.status;
  if (status === "name_mismatch") redirect(`/groups/${groupId}?error=name_mismatch`);
  if (error || status !== "deleted") redirect(`/groups/${groupId}?error=delete_failed`);

  await requestGoogleCalendarSync((members ?? []).map((m) => m.user_id));
  revalidatePath("/groups");
  redirect("/groups");
}

/** 3.5 Remove someone else. Owner removes admins/members; admins remove members. */
export async function removeMember(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const parsed = memberActionSchema.safeParse({
    groupId: formData.get("groupId"),
    userId: formData.get("userId"),
  });
  if (!parsed.success) redirect("/groups");
  const { groupId, userId } = parsed.data;

  const [myRole, targetRole] = await Promise.all([
    getMyRole(supabase, groupId, user.id),
    getMyRole(supabase, groupId, userId),
  ]);
  if (!myRole || !targetRole || !canRemoveMember(myRole, targetRole, userId === user.id)) {
    redirect(`/groups/${groupId}?error=cannot_remove`);
  }

  // RLS enforces the same rule again in the database.
  await supabase.from("memberships").delete().eq("group_id", groupId).eq("user_id", userId);
  await requestGoogleCalendarSync([userId]);

  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}
