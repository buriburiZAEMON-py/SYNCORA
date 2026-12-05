import { DateTime } from "luxon";
import { z } from "zod";

/**
 * 9.3 Snooze options (prd.md F15): "in a few hours" or "until tomorrow". The browser only
 * sends the option's key; the server works out the time, so nobody can pick an odd one.
 * An option is offered only if it ends before the deadline.
 */
export const SNOOZE_OPTIONS = ["1h", "3h", "tomorrow"] as const;
export type SnoozeOption = (typeof SNOOZE_OPTIONS)[number];
export const snoozeOptionSchema = z.enum(SNOOZE_OPTIONS);

/** "Tomorrow" means 9 AM tomorrow in the user's own timezone. */
const TOMORROW_HOUR = 9;

export function snoozeUntil(option: SnoozeOption, now: DateTime, zone: string): DateTime {
  if (option === "1h") return now.plus({ hours: 1 });
  if (option === "3h") return now.plus({ hours: 3 });
  return now
    .setZone(zone)
    .plus({ days: 1 })
    .set({ hour: TOMORROW_HOUR, minute: 0, second: 0, millisecond: 0 })
    .toUTC();
}

export function snoozeLabel(option: SnoozeOption): string {
  return option === "1h" ? "1 hour" : option === "3h" ? "3 hours" : "Tomorrow 9 AM";
}

/** The options that still end before the deadline. */
export function availableSnoozes(
  deadlineIso: string,
  zone: string,
  now: DateTime = DateTime.utc(),
): { option: SnoozeOption; label: string; until: string }[] {
  const deadline = DateTime.fromISO(deadlineIso, { zone: "utc" });
  return SNOOZE_OPTIONS.map((option) => ({ option, until: snoozeUntil(option, now, zone) }))
    .filter((o) => o.until < deadline)
    .map((o) => ({ option: o.option, label: snoozeLabel(o.option), until: o.until.toISO() ?? "" }));
}

export const SNOOZE_MESSAGES: Record<string, string> = {
  snoozed: "Snoozed. You'll get one reminder then, if you haven't finished.",
  cancelled: "Snooze cancelled. Your reminders are back on.",
  already_done: "You've already finished this one.",
  invalid_time: "That's too close to the deadline to snooze.",
  rate_limited: "Too many snoozes. Please wait a while.",
  not_found: "Couldn't snooze this reminder.",
};
