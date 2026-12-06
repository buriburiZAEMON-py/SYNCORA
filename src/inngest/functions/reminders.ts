import { cron } from "inngest";

import { eventChanged, inngest, reminderDue, reminderDueData } from "@/inngest/client";
import { logEvent } from "@/lib/monitoring/log";
import { sendReminderPushes, type PushStepResult } from "@/lib/notify/push";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The reminder engine (architecture.md §7.5 + daily planner note, rules.md §11).
 *
 *  plan-event-reminders   an event changed: plan its reminders due within 25 days
 *  plan-upcoming          daily cron: plan reminders that just entered the 25-day window
 *  deliver-reminder       sleep until send time, deliver in-app in ONE database transaction,
 *                         then send web push (Phase 7) in its own retried step
 *
 * Inngest Free allows a run to last 30 days in total (sleep included), so no run is started
 * for a reminder more than 25 days away. Planning is find -> start runs -> mark: a crash in
 * between can only cause a duplicate run, which delivers nothing extra (exactly-once).
 * Step results hold ids, times and counts only; never titles or names.
 *
 * 10.3 Every step of every reminder is written to reminder_log (scheduled, delivered or
 * skipped, push, failed, with the attempt number) by the database functions, so a reminder
 * that failed before it reached anyone is still visible. Final failures also go to Sentry
 * (report-function-failure).
 */

/** Reminder log lines are kept this long (pruned by the daily planner). */
export const REMINDER_LOG_KEEP_DAYS = 30;

/** Reminders further away than this are left for the daily planner. */
export const PLANNING_HORIZON_SECONDS = 25 * 24 * 60 * 60;

/** Inngest retries a delivery this many times before giving up (5 tries in total). */
const DELIVERY_RETRIES = 4;

type Slot = { event_id: string; rule_id: string; send_at: string };

async function dueSlots(eventId: string | null): Promise<Slot[]> {
  const { data, error } = await createAdminClient().rpc("due_reminder_slots", {
    // null = the daily planner (all events). The generated types don't model nullable args.
    p_event_id: eventId as string,
    p_horizon_seconds: PLANNING_HORIZON_SECONDS,
  });
  if (error) throw new Error(`due_reminder_slots failed (${error.code})`);
  return data ?? [];
}

async function markScheduled(slots: Slot[]): Promise<number> {
  const { data, error } = await createAdminClient().rpc("mark_reminder_slots_scheduled", {
    p_rule_ids: slots.map((s) => s.rule_id),
    p_send_ats: slots.map((s) => s.send_at),
  });
  if (error) throw new Error(`mark_reminder_slots_scheduled failed (${error.code})`);
  return data ?? 0;
}

function toDueEvents(slots: Slot[]) {
  return slots.map((s) =>
    reminderDue.create({ eventId: s.event_id, ruleId: s.rule_id, sendAt: s.send_at }),
  );
}

/** 6.2 + 6.6 An event was created, edited or deleted. Its old sleeping runs are cancelled by
 * `cancelOn` below; here we start fresh runs for whatever the event looks like now. */
export const planEventReminders = inngest.createFunction(
  { id: "plan-event-reminders", triggers: [eventChanged], retries: 4 },
  async ({ event, step }) => {
    const slots = await step.run("find-due-reminders", () => dueSlots(event.data.eventId));
    if (slots.length === 0) return { scheduled: 0 };
    await step.sendEvent("start-reminder-runs", toDueEvents(slots));
    await step.run("mark-scheduled", () => markScheduled(slots));
    logEvent("info", "reminders scheduled", { eventId: event.data.eventId, count: slots.length });
    return { scheduled: slots.length };
  },
);

/** Daily planner: reminders that have come within 25 days since yesterday. */
export const planUpcomingReminders = inngest.createFunction(
  { id: "plan-upcoming-reminders", triggers: [cron("TZ=UTC 15 3 * * *")], retries: 4 },
  async ({ step }) => {
    const pruned = await step.run("prune-reminder-log", async () => {
      const { data, error } = await createAdminClient().rpc("prune_reminder_log", {
        p_keep_days: REMINDER_LOG_KEEP_DAYS,
      });
      if (error) throw new Error(`prune_reminder_log failed (${error.code})`);
      return data ?? 0;
    });
    const slots = await step.run("find-due-reminders", () => dueSlots(null));
    if (slots.length === 0) return { scheduled: 0, pruned };
    await step.sendEvent("start-reminder-runs", toDueEvents(slots));
    await step.run("mark-scheduled", () => markScheduled(slots));
    logEvent("info", "daily reminder planning", { count: slots.length, pruned });
    return { scheduled: slots.length, pruned };
  },
);

/** 6.3 + 6.4 + 6.5 Sleep until the reminder time, then deliver. The database function
 * re-checks everything (event exists, deadline unchanged, rule present, member, not done) and
 * delivers to each person exactly once, so retries and duplicate runs are safe. */
export const deliverReminder = inngest.createFunction(
  {
    id: "deliver-reminder",
    triggers: [reminderDue],
    retries: DELIVERY_RETRIES,
    // Any change to the event cancels its sleeping runs (they are planned again).
    cancelOn: [{ event: eventChanged, if: "async.data.eventId == event.data.eventId" }],
    onFailure: async ({ event, error }) => {
      // All retries used up: mark the reminder rows failed and ALWAYS write a log line, even
      // when delivery never got as far as creating rows. Error text = codes and counts only.
      const original = reminderDueData.safeParse(event.data.event.data);
      if (!original.success) return;
      const { error: rpcError } = await createAdminClient().rpc("fail_reminder_slot_logged", {
        p_event_id: original.data.eventId,
        p_rule_id: original.data.ruleId,
        p_send_at: original.data.sendAt,
        p_attempts: DELIVERY_RETRIES + 1,
        p_error: `failed after retries: ${error.message}`.slice(0, 200),
      });
      logEvent("error", "reminder failed", {
        eventId: original.data.eventId,
        ruleId: original.data.ruleId,
        sendAt: original.data.sendAt,
        recorded: !rpcError,
      });
      if (rpcError) throw new Error(`fail_reminder_slot_logged failed (${rpcError.code})`);
    },
  },
  async ({ event, step, attempt }) => {
    await step.sleepUntil("wait-until-send-time", event.data.sendAt);
    const ids = {
      eventId: event.data.eventId,
      ruleId: event.data.ruleId,
      sendAt: event.data.sendAt,
    };

    const delivered = await step.run("deliver", async () => {
      // Delivery and its reminder_log line in one database transaction.
      const { data, error } = await createAdminClient().rpc("deliver_reminder_slot_logged", {
        p_event_id: event.data.eventId,
        p_rule_id: event.data.ruleId,
        p_send_at: event.data.sendAt,
        p_attempt: attempt + 1,
      });
      if (error) throw new Error(`deliver_reminder_slot failed (${error.code})`);
      const row = data?.[0];
      return {
        status: row?.status ?? "unknown",
        delivered: row?.delivered ?? 0,
        skipped: row?.skipped ?? 0,
      };
    });
    logEvent("info", "reminder delivery", { ...ids, attempt: attempt + 1, ...delivered });
    if (delivered.status !== "delivered") return delivered;

    // 7.3 Then the push to everyone who got it in-app and has push on (re-checked inside).
    // A separate step: a push failure retries only the pushes, never the in-app delivery.
    const push = await step.run("send-push", async () => {
      let result: PushStepResult;
      try {
        result = await sendReminderPushes(event.data.ruleId, event.data.sendAt);
      } catch (err) {
        // A try that will be retried: log it (reason = HTTP status / error code only).
        await logPush(ids, attempt + 1, 0, 0, err instanceof Error ? err.message : "push failed");
        throw err;
      }
      await logPush(ids, attempt + 1, result.sent, result.expired, null);
      return result;
    });
    return { ...delivered, push };
  },
);

/** One push try in reminder_log. Never fails the step itself (the log is best effort here). */
async function logPush(
  ids: { eventId: string; ruleId: string; sendAt: string },
  attempt: number,
  sent: number,
  noDevice: number,
  detail: string | null,
) {
  const { error } = await createAdminClient().rpc("log_reminder_push", {
    p_event_id: ids.eventId,
    p_rule_id: ids.ruleId,
    p_send_at: ids.sendAt,
    p_attempt: attempt,
    p_sent: sent,
    p_no_device: noDevice,
    p_detail: detail as string,
  });
  logEvent(detail ? "warn" : "info", "reminder push", {
    ...ids,
    attempt,
    sent,
    noDevice,
    detail,
    logged: !error,
  });
}

export const reminderFunctions = [planEventReminders, planUpcomingReminders, deliverReminder];
