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
import { canLeaveGroup, canRemoveMember } from "@/lib/groups/permissions";
import { getMyRole } from "@/lib/groups/queries";
import { createGroupSchema, memberActionSchema, uuidSchema } from "@/lib/validation/groups";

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

/** 3.5 Leave a group yourself. Owners can't leave. */
export async function leaveGroup(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const groupId = uuidSchema.safeParse(formData.get("groupId"));
  if (!groupId.success) redirect("/groups");

  const role = await getMyRole(supabase, groupId.data, user.id);
  if (!role || !canLeaveGroup(role)) redirect(`/groups/${groupId.data}?error=cannot_leave`);

  await supabase.from("memberships").delete().eq("group_id", groupId.data).eq("user_id", user.id);
  // 8.3 The group's deadlines leave your Google Calendar.
  await requestGoogleCalendarSync([user.id]);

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
