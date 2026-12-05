import "server-only";

import { DateTime } from "luxon";

import { inngest, snoozeSet } from "@/inngest/client";
import type { getCurrentUser } from "@/lib/auth/current-user";
import { getMyTimezone } from "@/lib/profiles/queries";
import { snoozeUntil, type SnoozeOption } from "@/lib/reminders/snooze";

type Supabase = Awaited<ReturnType<typeof getCurrentUser>>["supabase"];

/**
 * 9.3 Snooze one event's reminders for the signed-in user. The database checks membership,
 * done state and that the time is before the deadline; then an Inngest run delivers one
 * reminder at that time. If that run can't be started, the snooze is undone, so a snooze
 * can never silently swallow reminders.
 */
export async function snoozeForUser(
  supabase: Supabase,
  userId: string,
  eventId: string,
  option: SnoozeOption,
): Promise<string> {
  const timezone = await getMyTimezone(supabase, userId);
  const until = snoozeUntil(option, DateTime.utc(), timezone).toISO() ?? "";
  const { data: status, error } = await supabase.rpc("snooze_event", {
    p_event_id: eventId,
    p_until: until,
  });
  if (error || !status) return "not_found";
  if (status !== "snoozed") return status;

  try {
    await inngest.send(snoozeSet.create({ userId, eventId, until }));
  } catch {
    // RLS: your own snooze only.
    await supabase.from("snoozes").delete().eq("user_id", userId).eq("event_id", eventId);
    return "not_found";
  }
  return "snoozed";
}
