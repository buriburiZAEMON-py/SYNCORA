import { z } from "zod";

/**
 * What the browser sends to /api/push (7.2). Never trusted: validated here and again in
 * the database function. Endpoints are secret-ish URLs: never log them (rules.md §1).
 */

const endpoint = z
  .string()
  .max(2048)
  .regex(/^https:\/\/\S+$/, "Push endpoints must be https URLs.");

// Browsers send base64url keys; some add "=" padding, which we drop.
const base64url = (min: number, max: number) =>
  z
    .string()
    .max(200)
    .transform((s) => s.replace(/=+$/, ""))
    .pipe(z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${min},${max}}$`)));

/** PushSubscription.toJSON() */
export const pushSubscriptionSchema = z.object({
  endpoint,
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    // P-256 public key: 65 bytes = 87 base64url characters.
    p256dh: base64url(80, 100),
    // Auth secret: 16 bytes = 22 base64url characters.
    auth: base64url(16, 32),
  }),
});

/**
 * mode "on": the user pressed "Turn on notifications" on this device.
 * mode "refresh": the service worker reports a replaced subscription (never creates one).
 */
export const savePushBodySchema = z.object({
  mode: z.enum(["on", "refresh"]),
  subscription: pushSubscriptionSchema,
  oldEndpoint: endpoint.optional(),
});

export const removePushBodySchema = z.object({ endpoint });

/** Device ids for the settings page actions. */
export const deviceIdSchema = z.object({ id: z.uuid() });
export const deviceToggleSchema = z.object({
  id: z.uuid(),
  enabled: z.enum(["true", "false"]).transform((v) => v === "true"),
});
