"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  type ActionResult,
  GENERIC_ERROR,
  SIGNED_OUT,
  isRateLimited,
  RATE_LIMITED,
} from "@/lib/actions";
import { getCurrentUser } from "@/lib/auth/current-user";
import { parseEventForm } from "@/lib/events/form";
import { canManageEvent } from "@/lib/groups/permissions";
import { getMyRole } from "@/lib/groups/queries";
import { getMyTimezone } from "@/lib/profiles/queries";
import { requestGoogleCalendarSync } from "@/lib/google/notify";
import { notifyEventChanged } from "@/lib/reminders/notify";
import { snoozeOptionSchema } from "@/lib/reminders/snooze";
import { snoozeForUser } from "@/lib/reminders/snooze-server";
import { assignSchema, eventActionSchema, nudgeSchema } from "@/lib/validation/events";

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
    // null category = none (the database default clears it).
    ...(input.data.category ? { p_category: input.data.category } : {}),
    p_escalate: input.data.escalate,
  });
  if (isRateLimited(error)) return { ok: false, message: RATE_LIMITED };
  if (error) return { ok: false, message: GENERIC_ERROR };
  if (!updated) return { ok: false, message: NOT_ALLOWED };

  // 6.6 Cancel the old reminder runs and plan the new schedule.
  await notifyEventChanged(eventId, groupId);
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

  const { error } = await supabase
    .from("events")
    .delete()
    .eq("id", eventId)
    .eq("group_id", groupId);
  if (isRateLimited(error)) redirect(`/groups/${groupId}/events/${eventId}?error=rate_limited`);
  // Cancels its sleeping reminder runs (they would also find the event gone and do nothing).
  await notifyEventChanged(eventId, groupId);

  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}

function eventIds(formData: FormData) {
  return eventActionSchema.safeParse({
    groupId: formData.get("groupId"),
    eventId: formData.get("eventId"),
  });
}

/** 5.1 Mark yourself done. The user id comes from the session, never from the form. */
export async function markDone(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const ids = eventIds(formData);
  if (!ids.success) redirect("/groups");
  const { groupId, eventId } = ids.data;

  // RLS: only for yourself, only in your own groups. Pressing twice is harmless.
  const { error } = await supabase
    .from("completions")
    .upsert(
      { event_id: eventId, user_id: user.id },
      { onConflict: "event_id,user_id", ignoreDuplicates: true },
    );
  if (isRateLimited(error)) redirect(`/groups/${groupId}/events/${eventId}?error=rate_limited`);
  // 8.3 Your Google Calendar shows it as done (tick, no more alerts).
  await requestGoogleCalendarSync([user.id]);

  revalidatePath(`/groups/${groupId}`);
  // From the group page's spotlight card: stay on the group page.
  redirect(
    formData.get("back") === "group"
      ? `/groups/${groupId}`
      : `/groups/${groupId}/events/${eventId}`,
  );
}

/** 5.1 Undo your own done mark. */
export async function undoDone(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const ids = eventIds(formData);
  if (!ids.success) redirect("/groups");
  const { groupId, eventId } = ids.data;

  const { error } = await supabase
    .from("completions")
    .delete()
    .eq("event_id", eventId)
    .eq("user_id", user.id);
  if (isRateLimited(error)) redirect(`/groups/${groupId}/events/${eventId}?error=rate_limited`);
  await requestGoogleCalendarSync([user.id]);

  revalidatePath(`/groups/${groupId}`);
  // From the group page's spotlight card: stay on the group page.
  redirect(
    formData.get("back") === "group"
      ? `/groups/${groupId}`
      : `/groups/${groupId}/events/${eventId}`,
  );
}

/** 5.3 Nudge a pending member. Limits are enforced in the database function. */
export async function sendNudge(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const parsed = nudgeSchema.safeParse({
    groupId: formData.get("groupId"),
    eventId: formData.get("eventId"),
    userId: formData.get("userId"),
  });
  if (!parsed.success) redirect("/groups");
  const { groupId, eventId, userId } = parsed.data;

  const role = await getMyRole(supabase, groupId, user.id);
  if (!role) redirect("/groups");

  const { data: status } = await supabase.rpc("send_nudge", {
    p_event_id: eventId,
    p_to_user: userId,
  });
  const known = ["sent", "too_soon", "already_done", "closed", "rate_limited"];
  const notice = status && known.includes(status) ? status : "error";
  redirect(`/groups/${groupId}/events/${eventId}?nudge=${notice}`);
}

/** 5.4 Assign a member (creator or admins only). Re-assigning updates the note. */
export async function assignMember(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const parsed = assignSchema.safeParse({
    groupId: formData.get("groupId"),
    eventId: formData.get("eventId"),
    userId: formData.get("userId"),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) redirect("/groups");
  const { groupId, eventId, userId, note } = parsed.data;

  const { event, allowed } = await loadForManage(supabase, user.id, groupId, eventId);
  if (!event || !allowed) redirect(`/groups/${groupId}/events/${eventId}?error=forbidden`);

  // RLS also checks that the person is a member of this group.
  const { error } = await supabase
    .from("event_assignments")
    .insert({ event_id: eventId, user_id: userId, note });
  if (isRateLimited(error)) redirect(`/groups/${groupId}/events/${eventId}?error=rate_limited`);
  if (error?.code === "23505") {
    await supabase
      .from("event_assignments")
      .update({ note })
      .eq("event_id", eventId)
      .eq("user_id", userId);
  }

  revalidatePath(`/groups/${groupId}/events/${eventId}`);
  redirect(`/groups/${groupId}/events/${eventId}`);
}

/** 5.4 Remove an assignment (creator or admins only). */
export async function unassignMember(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const parsed = nudgeSchema.safeParse({
    groupId: formData.get("groupId"),
    eventId: formData.get("eventId"),
    userId: formData.get("userId"),
  });
  if (!parsed.success) redirect("/groups");
  const { groupId, eventId, userId } = parsed.data;

  const { event, allowed } = await loadForManage(supabase, user.id, groupId, eventId);
  if (!event || !allowed) redirect(`/groups/${groupId}/events/${eventId}?error=forbidden`);

  const { error } = await supabase
    .from("event_assignments")
    .delete()
    .eq("event_id", eventId)
    .eq("user_id", userId);
  if (isRateLimited(error)) redirect(`/groups/${groupId}/events/${eventId}?error=rate_limited`);

  revalidatePath(`/groups/${groupId}/events/${eventId}`);
  redirect(`/groups/${groupId}/events/${eventId}`);
}

/** 9.3 Snooze this event's reminders (1 hour, 3 hours or tomorrow 9 AM). */
export async function snoozeReminders(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const ids = eventIds(formData);
  const option = snoozeOptionSchema.safeParse(formData.get("option"));
  if (!ids.success || !option.success) redirect("/groups");
  const { groupId, eventId } = ids.data;

  const status = await snoozeForUser(supabase, user.id, eventId, option.data);
  const back =
    formData.get("back") === "notifications"
      ? "/notifications"
      : `/groups/${groupId}/events/${eventId}`;
  redirect(`${back}?snooze=${status}`);
}

/** 9.3 Cancel your snooze: reminders go back to normal (the waiting run finds nothing). */
export async function cancelSnooze(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const ids = eventIds(formData);
  if (!ids.success) redirect("/groups");
  const { groupId, eventId } = ids.data;

  await supabase.from("snoozes").delete().eq("user_id", user.id).eq("event_id", eventId);
  redirect(`/groups/${groupId}/events/${eventId}?snooze=cancelled`);
}
