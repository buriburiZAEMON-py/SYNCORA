import { cron } from "inngest";

import { inngest, updatePosted } from "@/inngest/client";
import { sendNotificationPush } from "@/lib/notify/push";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 9A.4 A new Event Update: one in-app notification for every other member, then a push
 * each. The database makes both exactly-once (one notification per person per update;
 * claim -> send -> record per push), so retries never notify twice.
 */
export const notifyEventUpdate = inngest.createFunction(
  { id: "notify-event-update", triggers: [updatePosted], retries: 4 },
  async ({ event, step }) => {
    const ids = await step.run("fan-out", async () => {
      const { data, error } = await createAdminClient().rpc("fan_out_event_update", {
        p_update_id: event.data.updateId,
      });
      if (error) throw new Error(`fan_out_event_update failed (${error.code})`);
      return (data ?? []).map((r) => r.notification_id);
    });
    if (ids.length === 0) return { notified: 0 };

    const pushed = await step.run("send-pushes", async () => {
      let sent = 0;
      let failed = 0;
      for (const id of ids) {
        try {
          const r = await sendNotificationPush(id);
          if (r.result === "sent") sent += 1;
        } catch {
          failed += 1;
        }
      }
      // Already-sent ones are skipped on the retry (claim finds them done).
      if (failed > 0) throw new Error(`${failed} update push(es) not delivered yet; retrying`);
      return { sent };
    });
    return { notified: ids.length, ...pushed };
  },
);

/**
 * 9A.5 Every hour: permanently delete the updates (with their replies, reactions and
 * notifications) of every event whose deadline has passed. Pages already hide them.
 */
export const purgeEventUpdates = inngest.createFunction(
  { id: "purge-event-updates", triggers: [cron("TZ=UTC 5 * * * *")], retries: 4 },
  async ({ step }) =>
    step.run("purge", async () => {
      const { data, error } = await createAdminClient().rpc("purge_ended_event_updates");
      if (error) throw new Error(`purge_ended_event_updates failed (${error.code})`);
      return { deleted: data ?? 0 };
    }),
);

export const eventUpdateFunctions = [notifyEventUpdate, purgeEventUpdates];
