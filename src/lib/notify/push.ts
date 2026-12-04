import "server-only";

import { sendNotification } from "web-push";

import { publicEnv } from "@/lib/env";
import { getPushEnv } from "@/lib/env.server";
import { classifyPushError, pushErrorReason, type PushOutcome } from "@/lib/notify/outcome";
import { buildPushMessage, pushTopic } from "@/lib/notify/payload";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Web push sender (rules.md §12). Runs only inside the Inngest reminder function.
 * Endpoints and keys stay in memory here: never logged, never returned from a step.
 */

/** A reminder that hasn't reached a device within this time is dropped by the push service. */
const PUSH_TTL_SECONDS = 12 * 60 * 60;
const SEND_TIMEOUT_MS = 10_000;
const PARALLEL_SENDS = 10;

type Target = {
  reminder_id: string;
  channel_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  title: string;
  body: string;
  link: string | null;
};

async function sendOne(target: Target): Promise<{ outcome: PushOutcome; reason?: string }> {
  const { VAPID_PRIVATE_KEY, VAPID_SUBJECT } = getPushEnv();
  const message = buildPushMessage({
    title: target.title,
    body: target.body,
    link: target.link,
    reminderId: target.reminder_id,
  });
  try {
    await sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(message),
      {
        vapidDetails: {
          subject: VAPID_SUBJECT,
          publicKey: publicEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
          privateKey: VAPID_PRIVATE_KEY,
        },
        TTL: PUSH_TTL_SECONDS,
        urgency: "high",
        topic: pushTopic(target.reminder_id),
        timeout: SEND_TIMEOUT_MS,
      },
    );
    return { outcome: "sent" };
  } catch (error) {
    return { outcome: classifyPushError(error), reason: pushErrorReason(error) };
  }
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
  const targets: Target[] = data ?? [];

  const outcomes = new Map<string, PushOutcome[]>();
  const deadChannels: string[] = [];
  const reasons = new Set<string>();
  for (let i = 0; i < targets.length; i += PARALLEL_SENDS) {
    const batch = targets.slice(i, i + PARALLEL_SENDS);
    const results = await Promise.all(batch.map(sendOne));
    batch.forEach((t, j) => {
      const outcome = results[j]?.outcome ?? "retry";
      const reason = results[j]?.reason;
      if (outcome === "retry" && reason) reasons.add(reason);
      if (outcome === "gone") deadChannels.push(t.channel_id);
      outcomes.set(t.reminder_id, [...(outcomes.get(t.reminder_id) ?? []), outcome]);
    });
  }

  const sent: string[] = [];
  const noDevice: string[] = [];
  let retrying = 0;
  for (const [reminderId, list] of outcomes) {
    if (list.includes("sent")) sent.push(reminderId);
    else if (list.includes("retry")) retrying += 1;
    else noDevice.push(reminderId);
  }

  const { error: recordError } = await supabase.rpc("record_push_results", {
    p_sent: sent,
    p_no_device: noDevice,
    p_dead_channels: deadChannels,
  });
  if (recordError) throw new Error(`record_push_results failed (${recordError.code})`);

  if (retrying > 0) {
    // Counts only (no endpoints). Inngest retries the step; sent ones are not resent.
    throw new Error(
      `${retrying} push(es) not delivered yet (${[...reasons].join(", ") || "unknown"}); retrying`,
    );
  }
  return {
    people: outcomes.size,
    sent: sent.length,
    expired: noDevice.length,
    retrying,
    devicesRemoved: deadChannels.length,
  };
}
