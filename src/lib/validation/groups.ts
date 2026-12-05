import { z } from "zod";

/** Shared zod schemas for group and invite input. The database re-checks the same limits. */

export const uuidSchema = z.uuid();

export const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the group a name.")
    .max(80, "Group names can be at most 80 characters."),
  description: z
    .string()
    .trim()
    .max(500, "Descriptions can be at most 500 characters.")
    .default(""),
});

/** Invite lifetimes offered in the UI (hours). The database allows 1 hour to 30 days. */
export const INVITE_EXPIRY_OPTIONS = [
  { hours: 24, label: "1 day" },
  { hours: 168, label: "7 days" },
  { hours: 720, label: "30 days" },
] as const;

export const INVITE_MAX_USES_OPTIONS = [1, 5, 10, 25, 50] as const;

export const createInviteSchema = z.object({
  groupId: uuidSchema,
  expiresInHours: z.coerce
    .number()
    .int()
    .refine((h) => INVITE_EXPIRY_OPTIONS.some((o) => o.hours === h), "Pick an expiry."),
  // "" from the form means "no limit".
  maxUses: z
    .union([z.literal(""), z.coerce.number().int()])
    .transform((v) => (v === "" ? null : v))
    .refine(
      (v) => v === null || (INVITE_MAX_USES_OPTIONS as readonly number[]).includes(v),
      "Pick a limit.",
    ),
});

export const memberActionSchema = z.object({
  groupId: uuidSchema,
  userId: uuidSchema,
});

/** Delete a group: the owner types its name (the database compares it again). */
export const deleteGroupSchema = z.object({
  groupId: uuidSchema,
  confirmName: z.string().trim().min(1).max(80),
});

export const inviteActionSchema = z.object({
  groupId: uuidSchema,
  inviteId: uuidSchema,
});
