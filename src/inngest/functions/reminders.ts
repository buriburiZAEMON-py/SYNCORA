import { cron } from "inngest";

import { eventChanged, inngest, reminderDue, reminderDueData } from "@/inngest/client";
import { sendReminderPushes } from "@/lib/notify/push";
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
 */

/** Reminders further away than this are left for the daily planner. */
export const PLANNING_HORIZON_SECONDS = 25 * 24 * 60 * 60;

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
    return { scheduled: slots.length };
  },
);

/** Daily planner: reminders that have come within 25 days since yesterday. */
export const planUpcomingReminders = inngest.createFunction(
  { id: "plan-upcoming-reminders", triggers: [cron("TZ=UTC 15 3 * * *")], retries: 4 },
  async ({ step }) => {
    const slots = await step.run("find-due-reminders", () => dueSlots(null));
    if (slots.length === 0) return { scheduled: 0 };
    await step.sendEvent("start-reminder-runs", toDueEvents(slots));
    await step.run("mark-scheduled", () => markScheduled(slots));
    return { scheduled: slots.length };
  },
);

/** 6.3 + 6.4 + 6.5 Sleep until the reminder time, then deliver. The database function
 * re-checks everything (event exists, deadline unchanged, rule present, member, not done) and
 * delivers to each person exactly once, so retries and duplicate runs are safe. */
export const deliverReminder = inngest.createFunction(
  {
    id: "deliver-reminder",
    triggers: [reminderDue],
    retries: 4,
    // Any change to the event cancels its sleeping runs (they are planned again).
    cancelOn: [{ event: eventChanged, if: "async.data.eventId == event.data.eventId" }],
    onFailure: async ({ event }) => {
      // All retries used up: record it on the reminder rows (no personal content).
      const original = reminderDueData.safeParse(event.data.event.data);
      if (!original.success) return;
      await createAdminClient().rpc("fail_reminder_slot", {
        p_rule_id: original.data.ruleId,
        p_send_at: original.data.sendAt,
        p_error: "delivery failed after retries",
      });
    },
  },
  async ({ event, step }) => {
    await step.sleepUntil("wait-until-send-time", event.data.sendAt);

    const delivered = await step.run("deliver", async () => {
      const { data, error } = await createAdminClient().rpc("deliver_reminder_slot", {
        p_event_id: event.data.eventId,
        p_rule_id: event.data.ruleId,
        p_send_at: event.data.sendAt,
      });
      if (error) throw new Error(`deliver_reminder_slot failed (${error.code})`);
      const row = data?.[0];
      return {
        status: row?.status ?? "unknown",
        delivered: row?.delivered ?? 0,
        skipped: row?.skipped ?? 0,
      };
    });
    if (delivered.status !== "delivered") return delivered;

    // 7.3 Then the push to everyone who got it in-app and has push on (re-checked inside).
    // A separate step: a push failure retries only the pushes, never the in-app delivery.
    const push = await step.run("send-push", () =>
      sendReminderPushes(event.data.ruleId, event.data.sendAt),
    );
    return { ...delivered, push };
  },
);

export const reminderFunctions = [planEventReminders, planUpcomingReminders, deliverReminder];
