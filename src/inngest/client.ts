import "server-only";

import { eventType, Inngest } from "inngest";
import { z } from "zod";

/**
 * Inngest client and the events SYNCORA sends (rules.md §11: ids only, never content).
 *
 * Locally, INNGEST_DEV=1 (in .env.local) points the SDK at the Inngest Dev Server. Dev mode
 * switches OFF request-signature checks, so it must never be on in a deployment: we refuse to
 * start if it is. Deployed, the SDK reads INNGEST_EVENT_KEY / INNGEST_SIGNING_KEY (server-only)
 * and verifies every call to /api/inngest with the signing key.
 */
if (process.env.VERCEL_ENV && process.env.INNGEST_DEV) {
  throw new Error("INNGEST_DEV must not be set on a deployment (it disables signature checks).");
}

export const inngest = new Inngest({ id: "syncora" });

/** An event was created, edited or deleted: cancel its sleeping runs and plan again. */
export const eventChangedData = z.object({ eventId: z.uuid(), groupId: z.uuid() });
export const eventChanged = eventType("syncora/event.changed", { schema: eventChangedData });

/** One reminder (rule at send time) to sleep for and then deliver. */
export const reminderDueData = z.object({
  eventId: z.uuid(),
  ruleId: z.uuid(),
  sendAt: z.iso.datetime({ offset: true }),
});
export const reminderDue = eventType("syncora/reminder.due", { schema: reminderDueData });

/** 6.1 connectivity check. */
export const ping = eventType("syncora/test.ping");

/** 8.3 Bring one user's Google Calendar up to date (debounced per user). */
export const googleCalendarSyncData = z.object({ userId: z.uuid() });
export const googleCalendarSync = eventType("syncora/google-calendar.sync", {
  schema: googleCalendarSyncData,
});

/** 9.3 Someone snoozed an event: deliver one reminder to them at `until`. */
export const snoozeSetData = z.object({
  userId: z.uuid(),
  eventId: z.uuid(),
  until: z.iso.datetime({ offset: true }),
});
export const snoozeSet = eventType("syncora/snooze.set", { schema: snoozeSetData });

/** 9.4 One person's weekly digest is due (their local date). */
export const digestDueData = z.object({
  userId: z.uuid(),
  localDate: z.iso.date(),
});
export const digestDue = eventType("syncora/digest.due", { schema: digestDueData });

/** 9A An owner or admin posted an Event Update: notify the other members (ids only). */
export const updatePostedData = z.object({ updateId: z.uuid() });
export const updatePosted = eventType("syncora/update.posted", { schema: updatePostedData });
