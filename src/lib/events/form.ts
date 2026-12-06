import { DateTime } from "luxon";

import { type ActionResult, firstIssue } from "@/lib/actions";
import { parseLocalDeadline } from "@/lib/time/deadline";
import {
  createEventSchema,
  MAX_DEADLINE_YEARS_AHEAD,
  resolveCategory,
  updateEventSchema,
} from "@/lib/validation/events";

export type EventInput = {
  groupId: string;
  eventId?: string;
  title: string;
  description: string;
  deadlineUtc: string;
  offsets: number[];
  category: string | null;
  escalate: boolean;
};

function fields(formData: FormData) {
  return {
    groupId: formData.get("groupId"),
    eventId: formData.get("eventId"),
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    deadlineLocal: formData.get("deadlineLocal"),
    offsets: formData.getAll("offsets"),
    category: formData.get("category") ?? "",
    customCategory: formData.get("customCategory") ?? "",
    escalate: formData.get("escalate"),
  };
}

/**
 * Validates an event form and converts the typed local deadline (in the user's own
 * timezone, read from their profile on the server) to UTC.
 * New deadlines must be in the future. An edit may keep a deadline that has already passed
 * (e.g. fixing a typo in an old event), but can't move it to another past time.
 */
export function parseEventForm(
  formData: FormData,
  zone: string,
  options: { mode: "create" } | { mode: "update"; currentDeadlineUtc: string },
  now: DateTime = DateTime.utc(),
): ActionResult<EventInput> {
  const parsed =
    options.mode === "create"
      ? createEventSchema.safeParse(fields(formData))
      : updateEventSchema.safeParse(fields(formData));
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };

  const category = resolveCategory(parsed.data.category, parsed.data.customCategory);
  if (!category.ok) return { ok: false, message: category.message };

  const deadline = parseLocalDeadline(parsed.data.deadlineLocal, zone);
  if (!deadline.ok) {
    return {
      ok: false,
      message:
        deadline.reason === "nonexistent"
          ? "That time doesn't exist in your timezone (the clocks jump forward). Pick another time."
          : "Pick a valid date and time.",
    };
  }

  const unchanged =
    options.mode === "update" &&
    DateTime.fromISO(options.currentDeadlineUtc, { zone: "utc" }).toMillis() ===
      deadline.utc.toMillis();
  if (!unchanged && deadline.utc <= now)
    return { ok: false, message: "The deadline must be in the future." };
  if (deadline.utc > now.plus({ years: MAX_DEADLINE_YEARS_AHEAD })) {
    return { ok: false, message: `The deadline must be within ${MAX_DEADLINE_YEARS_AHEAD} years.` };
  }

  return {
    ok: true,
    data: {
      groupId: parsed.data.groupId,
      ...("eventId" in parsed.data && typeof parsed.data.eventId === "string"
        ? { eventId: parsed.data.eventId }
        : {}),
      title: parsed.data.title,
      description: parsed.data.description,
      deadlineUtc: deadline.utc.toISO() ?? "",
      offsets: parsed.data.offsets,
      category: category.category,
      escalate: parsed.data.escalate,
    },
  };
}
