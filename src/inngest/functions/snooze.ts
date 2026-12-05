import { inngest, snoozeSet } from "@/inngest/client";
import { sendNotificationPush } from "@/lib/notify/push";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 9.3 A snoozed reminder (prd.md F15). Sleeps until the snooze ends (8 days at most, well
 * inside the free plan's run limit), then delivers ONE reminder to that person, if they
 * still haven't finished. A newer snooze or a cancel makes this run find nothing to do
 * ("replaced"), so no cancellation is needed.
 */
export const deliverSnoozedReminder = inngest.createFunction(
  { id: "deliver-snoozed-reminder", triggers: [snoozeSet], retries: 4 },
  async ({ event, step }) => {
    await step.sleepUntil("wait-until-snooze-ends", event.data.until);

    const delivered = await step.run("deliver", async () => {
      const { data, error } = await createAdminClient().rpc("deliver_snoozed_reminder", {
        p_user_id: event.data.userId,
        p_event_id: event.data.eventId,
        p_until: event.data.until,
      });
      if (error) throw new Error(`deliver_snoozed_reminder failed (${error.code})`);
      const row = data?.[0];
      return { status: row?.status ?? "unknown", notificationId: row?.notification_id ?? null };
    });
    if (delivered.status !== "delivered" || !delivered.notificationId) return delivered;

    const notificationId = delivered.notificationId;
    const push = await step.run("send-push", () =>
      sendNotificationPush(notificationId, { snooze: true }),
    );
    return { status: delivered.status, push };
  },
);
