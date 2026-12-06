import { z } from "zod";

import {
  CUSTOM_CATEGORY_MAX,
  CUSTOM_CATEGORY_PREFIX,
  EVENT_CATEGORIES,
} from "@/lib/events/templates";
import { uuidSchema } from "@/lib/validation/groups";
import { HIDDEN_CHARACTERS } from "@/lib/validation/profile";

/** Reminder offsets offered in the UI (minutes before the deadline). */
export const REMINDER_OFFSET_OPTIONS = [10080, 4320, 1440, 120, 60, 15] as const;
/** Pre-selected for a new event: 3 days, 1 day and 2 hours before. */
export const DEFAULT_REMINDER_OFFSETS = [4320, 1440, 120] as const;

/** Furthest deadline accepted (a sanity limit against typos like year 20266). */
export const MAX_DEADLINE_YEARS_AHEAD = 5;

const eventFields = {
  title: z
    .string()
    .trim()
    .min(1, "Give the event a title.")
    .max(120, "Titles can be at most 120 characters."),
  description: z
    .string()
    .trim()
    .max(2000, "Descriptions can be at most 2000 characters.")
    .default(""),
  // Local wall-clock time from <input type="datetime-local">; converted with the user's timezone.
  deadlineLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Pick a date and time."),
  offsets: z
    .array(z.coerce.number().int())
    .max(REMINDER_OFFSET_OPTIONS.length)
    .refine(
      (list) => list.every((o) => (REMINDER_OFFSET_OPTIONS as readonly number[]).includes(o)),
      "Pick reminder times from the list.",
    )
    .transform((list) => [...new Set(list)].sort((a, b) => b - a)),
  // 9.1 Template key, "custom" (typed in below), or "" for none.
  category: z.union([z.enum(EVENT_CATEGORIES), z.literal("custom"), z.literal("")]).default(""),
  customCategory: z
    .string()
    .default("")
    .transform((s) => s.normalize("NFC").replace(/\s+/g, " ").trim()),
  // 9.2 Checkbox: present ("on") when ticked.
  escalate: z
    .union([z.literal("on"), z.null()])
    .default(null)
    .transform((v) => v === "on"),
};

/** The stored type: a template key, "custom:<typed text>", or null. */
export function resolveCategory(
  category: string,
  customCategory: string,
): { ok: true; category: string | null } | { ok: false; message: string } {
  if (category === "") return { ok: true, category: null };
  if (category !== "custom") return { ok: true, category };
  if (customCategory.length === 0) return { ok: false, message: "Type your own event type." };
  if (customCategory.length > CUSTOM_CATEGORY_MAX)
    return { ok: false, message: `Types can be at most ${CUSTOM_CATEGORY_MAX} characters.` };
  if (HIDDEN_CHARACTERS.test(customCategory))
    return { ok: false, message: "That type has characters we can't show." };
  return { ok: true, category: CUSTOM_CATEGORY_PREFIX + customCategory };
}

export const createEventSchema = z.object({ groupId: uuidSchema, ...eventFields });

export const updateEventSchema = z.object({
  groupId: uuidSchema,
  eventId: uuidSchema,
  ...eventFields,
});

export const eventActionSchema = z.object({ groupId: uuidSchema, eventId: uuidSchema });

export const setRoleSchema = z.object({
  groupId: uuidSchema,
  userId: uuidSchema,
  role: z.enum(["admin", "member"]),
});

/** 5.3 Nudge one member about one event. */
export const nudgeSchema = z.object({
  groupId: uuidSchema,
  eventId: uuidSchema,
  userId: uuidSchema,
});

/** 5.4 Assign a member (optional short note, e.g. "registers the team"). */
export const assignSchema = z.object({
  groupId: uuidSchema,
  eventId: uuidSchema,
  userId: uuidSchema,
  note: z.string().trim().max(200, "Notes can be at most 200 characters.").default(""),
});
