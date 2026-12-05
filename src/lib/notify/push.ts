import "server-only";

import { sendNotification } from "web-push";

import { publicEnv } from "@/lib/env";
import { getPushEnv } from "@/lib/env.server";
import { classifyPushError, pushErrorReason, type PushOutcome } from "@/lib/notify/outcome";
import { buildPushMessage, pushTopic, type PushMessage } from "@/lib/notify/payload";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Web push sender (rules.md §12). Runs only inside Inngest functions.
 * Endpoints and keys stay in memory here: never logged, never returned from a step.
 */

/** A reminder that hasn't reached a device within this time is dropped by the push service. */
const PUSH_TTL_SECONDS = 12 * 60 * 60;
const SEND_TIMEOUT_MS = 10_000;
const PARALLEL_SENDS = 10;

type Device = { channel_id: string; endpoint: string; p256dh: string; auth: string };

async function sendOne(
  device: Device,
  message: PushMessage,
  topicId: string,
): Promise<{ outcome: PushOutcome; reason?: string }> {
  const { VAPID_PRIVATE_KEY, VAPID_SUBJECT } = getPushEnv();
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(message),
      {
        vapidDetails: {
          subject: VAPID_SUBJECT,
          publicKey: publicEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
          privateKey: VAPID_PRIVATE_KEY,
        },
        TTL: PUSH_TTL_SECONDS,
        urgency: "high",
        topic: pushTopic(topicId),
        timeout: SEND_TIMEOUT_MS,
      },
    );
    return { outcome: "sent" };
  } catch (error) {
    return { outcome: classifyPushError(error), reason: pushErrorReason(error) };
  }
}

/**
 * Send to many devices, 10 at a time. Groups outcomes per key (a person's reminder, or one
 * notification) and collects devices the push service says are gone.
 */
async function sendAll<T extends Device>(
  targets: T[],
  keyOf: (t: T) => string,
  messageOf: (t: T) => PushMessage,
) {
  const outcomes = new Map<string, PushOutcome[]>();
  const deadChannels: string[] = [];
  const reasons = new Set<string>();
  for (let i = 0; i < targets.length; i += PARALLEL_SENDS) {
    const batch = targets.slice(i, i + PARALLEL_SENDS);
    const results = await Promise.all(batch.map((t) => sendOne(t, messageOf(t), keyOf(t))));
    batch.forEach((t, j) => {
      const outcome = results[j]?.outcome ?? "retry";
      const reason = results[j]?.reason;
      if (outcome === "retry" && reason) reasons.add(reason);
      if (outcome === "gone") deadChannels.push(t.channel_id);
      outcomes.set(keyOf(t), [...(outcomes.get(keyOf(t)) ?? []), outcome]);
    });
  }
  return { outcomes, deadChannels, reasons };
}

/** Per key: sent if any device accepted it, retry if any may still work, else no device. */
function summarize(list: PushOutcome[]): "sent" | "retry" | "no_device" {
  if (list.includes("sent")) return "sent";
  if (list.includes("retry")) return "retry";
  return "no_device";
}

function retryError(count: number, reasons: Set<string>): Error {
  // Counts only (no endpoints). Inngest retries the step; sent ones are not resent.
  return new Error(
    `${count} push(es) not delivered yet (${[...reasons].join(", ") || "unknown"}); retrying`,
  );
}

export type PushStepResult = {
  people: number;
  sent: number;
  expired: number;
  retrying: number;
  devicesRemoved: number;
};

/**
 * 7.3 Send the pushes for one reminder slot (rule at send time) and record the results.
 * Per person: sent if at least one device accepted it; expired if none of their devices
 * exist any more; otherwise it stays pending and this function throws, so Inngest retries
 * the step (already-sent people are not sent again).
 */
export async function sendReminderPushes(ruleId: string, sendAt: string): Promise<PushStepResult> {
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("claim_push_targets", {
    p_rule_id: ruleId,
    p_send_at: sendAt,
  });
  if (error) throw new Error(`claim_push_targets failed (${error.code})`);
  const targets = data ?? [];

  const { outcomes, deadChannels, reasons } = await sendAll(
    targets,
    (t) => t.reminder_id,
    (t) =>
      buildPushMessage({
        title: t.title,
        body: t.body,
        link: t.link,
        tag: `reminder-${t.reminder_id}`,
        // 9.2 Escalation level 2+ stays on screen until dismissed.
        urgent: t.urgent,
        snooze: true,
      }),
  );

  const sent: string[] = [];
  const noDevice: string[] = [];
  let retrying = 0;
  for (const [reminderId, list] of outcomes) {
    const result = summarize(list);
    if (result === "sent") sent.push(reminderId);
    else if (result === "retry") retrying += 1;
    else noDevice.push(reminderId);
  }

  const { error: recordError } = await supabase.rpc("record_push_results", {
    p_sent: sent,
    p_no_device: noDevice,
    p_dead_channels: deadChannels,
  });
  if (recordError) throw new Error(`record_push_results failed (${recordError.code})`);

  if (retrying > 0) throw retryError(retrying, reasons);
  return {
    people: outcomes.size,
    sent: sent.length,
    expired: noDevice.length,
    retrying,
    devicesRemoved: deadChannels.length,
  };
}

/**
 * 9.3 + 9.4 Push one notification (a snoozed reminder or a weekly digest) to its owner's
 * devices. Same claim -> send -> record pattern: a retry never sends a second copy.
 */
export async function sendNotificationPush(
  notificationId: string,
  options: { snooze?: boolean } = {},
): Promise<{ result: "sent" | "no_device" | "skipped"; devicesRemoved: number }> {
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("claim_notification_push", {
    p_notification_id: notificationId,
  });
  if (error) throw new Error(`claim_notification_push failed (${error.code})`);
  const targets = data ?? [];
  if (targets.length === 0) return { result: "skipped", devicesRemoved: 0 };

  const { outcomes, deadChannels, reasons } = await sendAll(
    targets,
    () => notificationId,
    (t) =>
      buildPushMessage({
        title: t.title,
        body: t.body,
        link: t.link,
        tag: `n-${notificationId}`,
        snooze: options.snooze,
      }),
  );
  const result = summarize(outcomes.get(notificationId) ?? []);

  const { error: recordError } = await supabase.rpc("record_notification_push", {
    p_notification_id: notificationId,
    // A retry leaves it pending (nothing recorded but the dead devices).
    p_outcome: result === "retry" ? "retry" : result,
    p_dead_channels: deadChannels,
  });
  if (recordError) throw new Error(`record_notification_push failed (${recordError.code})`);

  if (result === "retry") throw retryError(1, reasons);
  return { result, devicesRemoved: deadChannels.length };
}
