import { cron } from "inngest";

import { eventChanged, googleCalendarSync, inngest } from "@/inngest/client";
import { syncGoogleCalendar } from "@/lib/google/sync";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 8.3 Google Calendar sync (architecture.md §7.9 item 3).
 *
 *  sync-google-calendar         one user: full reconcile. Debounced (a burst of changes
 *                               becomes one run) and one run per user at a time.
 *  google-calendar-after-change an event changed: sync its group's connected members
 *  google-calendar-daily        once a day for everyone connected (catches anything missed
 *                               and drops deadlines older than 30 days)
 *
 * Step results hold ids and counts only.
 */

export const syncGoogleCalendarUser = inngest.createFunction(
  {
    id: "sync-google-calendar",
    triggers: [googleCalendarSync],
    retries: 4,
    debounce: { key: "event.data.userId", period: "5s", timeout: "1m" },
    concurrency: [{ key: "event.data.userId", limit: 1 }],
  },
  async ({ event, step }) => step.run("sync", () => syncGoogleCalendar(event.data.userId)),
);

function toSyncEvents(userIds: string[]) {
  return userIds.map((userId) => googleCalendarSync.create({ userId }));
}

export const googleCalendarAfterChange = inngest.createFunction(
  { id: "google-calendar-after-change", triggers: [eventChanged], retries: 4 },
  async ({ event, step }) => {
    const userIds = await step.run("find-connected-members", async () => {
      const { data, error } = await createAdminClient().rpc("google_calendar_users_in_group", {
        p_group_id: event.data.groupId,
      });
      if (error) throw new Error(`google_calendar_users_in_group failed (${error.code})`);
      return data ?? [];
    });
    if (userIds.length === 0) return { users: 0 };
    await step.sendEvent("sync-members", toSyncEvents(userIds));
    return { users: userIds.length };
  },
);

export const googleCalendarDaily = inngest.createFunction(
  { id: "google-calendar-daily", triggers: [cron("TZ=UTC 45 3 * * *")], retries: 4 },
  async ({ step }) => {
    const userIds = await step.run("find-connected-users", async () => {
      const { data, error } = await createAdminClient()
        .from("google_calendar_links")
        .select("user_id")
        .eq("status", "active");
      if (error) throw new Error(`load links failed (${error.code})`);
      return (data ?? []).map((r) => r.user_id);
    });
    if (userIds.length === 0) return { users: 0 };
    await step.sendEvent("sync-users", toSyncEvents(userIds));
    return { users: userIds.length };
  },
);

export const googleCalendarFunctions = [
  syncGoogleCalendarUser,
  googleCalendarAfterChange,
  googleCalendarDaily,
];
