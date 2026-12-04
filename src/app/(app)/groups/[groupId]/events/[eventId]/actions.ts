"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { type ActionResult, GENERIC_ERROR, SIGNED_OUT } from "@/lib/actions";
import { getCurrentUser } from "@/lib/auth/current-user";
import { parseEventForm } from "@/lib/events/form";
import { canManageEvent } from "@/lib/groups/permissions";
import { getMyRole } from "@/lib/groups/queries";
import { getMyTimezone } from "@/lib/profiles/queries";
import { eventActionSchema } from "@/lib/validation/events";

const NOT_ALLOWED = "Only the event's creator and group admins can change this event.";

/** The event (as RLS lets the caller see it) and whether the caller may manage it. */
async function loadForManage(
  supabase: Awaited<ReturnType<typeof getCurrentUser>>["supabase"],
  userId: string,
  groupId: string,
  eventId: string,
) {
  const [{ data: event }, role] = await Promise.all([
    supabase
      .from("events")
      .select("id, group_id, created_by, deadline_at")
      .eq("id", eventId)
      .eq("group_id", groupId)
      .maybeSingle(),
    getMyRole(supabase, groupId, userId),
  ]);
  const allowed = !!event && !!role && canManageEvent(role, event.created_by === userId);
  return { event, allowed };
}

/** 4.4 + 4.5 Edit an event and its reminder rules (one transaction). */
export async function updateEvent(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SIGNED_OUT };

  const ids = eventActionSchema.safeParse({
    groupId: formData.get("groupId"),
    eventId: formData.get("eventId"),
  });
  if (!ids.success) return { ok: false, message: GENERIC_ERROR };
  const { groupId, eventId } = ids.data;

  const { event, allowed } = await loadForManage(supabase, user.id, groupId, eventId);
  if (!event || !allowed) return { ok: false, message: NOT_ALLOWED };

  const timezone = await getMyTimezone(supabase, user.id);
  const input = parseEventForm(formData, timezone, {
    mode: "update",
    currentDeadlineUtc: event.deadline_at,
  });
  if (!input.ok) return input;

  const { data: updated, error } = await supabase.rpc("update_event", {
    p_event_id: eventId,
    p_title: input.data.title,
    p_description: input.data.description,
    p_deadline_at: input.data.deadlineUtc,
    p_offsets: input.data.offsets,
  });
  if (error) return { ok: false, message: GENERIC_ERROR };
  if (!updated) return { ok: false, message: NOT_ALLOWED };

  revalidatePath(`/groups/${groupId}`);
  revalidatePath(`/groups/${groupId}/events/${eventId}`);
  redirect(`/groups/${groupId}/events/${eventId}`);
}

/** 4.4 Delete an event (its reminder rules and reminders go with it). */
export async function deleteEvent(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const ids = eventActionSchema.safeParse({
    groupId: formData.get("groupId"),
    eventId: formData.get("eventId"),
  });
  if (!ids.success) redirect("/groups");
  const { groupId, eventId } = ids.data;

  const { event, allowed } = await loadForManage(supabase, user.id, groupId, eventId);
  if (!event || !allowed) redirect(`/groups/${groupId}/events/${eventId}?error=forbidden`);

  await supabase.from("events").delete().eq("id", eventId).eq("group_id", groupId);

  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}
