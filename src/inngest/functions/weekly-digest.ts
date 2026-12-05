import { cron } from "inngest";

import { digestDue, inngest } from "@/inngest/client";
import { sendNotificationPush } from "@/lib/notify/push";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 9.4 Weekly digest (architecture.md §7.10). Every hour: find people whose chosen local
 * weekday and hour (in their own timezone) is now, and start one digest run each. The
 * digests table allows one per person per local date, so retries, duplicate cron runs and
 * daylight-saving changes never send two.
 */
export const weeklyDigest = inngest.createFunction(
  { id: "weekly-digest", triggers: [cron("TZ=UTC 0 * * * *")], retries: 4 },
  async ({ step }) => {
    const due = await step.run("find-due-people", async () => {
      const { data, error } = await createAdminClient().rpc("due_digest_users", {
        p_now: new Date().toISOString(),
      });
      if (error) throw new Error(`due_digest_users failed (${error.code})`);
      return data ?? [];
    });
    if (due.length === 0) return { due: 0 };
    await step.sendEvent(
      "start-digests",
      due.map((d) => digestDue.create({ userId: d.user_id, localDate: d.local_date })),
    );
    return { due: due.length };
  },
);

export const deliverDigest = inngest.createFunction(
  { id: "deliver-digest", triggers: [digestDue], retries: 4 },
  async ({ event, step }) => {
    const delivered = await step.run("build-and-deliver", async () => {
      const { data, error } = await createAdminClient().rpc("deliver_digest", {
        p_user_id: event.data.userId,
        p_local_date: event.data.localDate,
      });
      if (error) throw new Error(`deliver_digest failed (${error.code})`);
      const row = data?.[0];
      return {
        status: row?.status ?? "unknown",
        notificationId: row?.notification_id ?? null,
        deadlines: row?.deadlines ?? 0,
      };
    });
    if (delivered.status !== "delivered" || !delivered.notificationId) return delivered;

    const notificationId = delivered.notificationId;
    const push = await step.run("send-push", () => sendNotificationPush(notificationId));
    return { status: delivered.status, deadlines: delivered.deadlines, push };
  },
);

export const digestFunctions = [weeklyDigest, deliverDigest];
