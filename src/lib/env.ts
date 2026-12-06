import { z } from "zod";

/**
 * Public (browser-safe) environment variables, validated once when this module loads.
 *
 * Next.js only exposes NEXT_PUBLIC_* values to the browser when they are written out
 * literally (process.env.NEXT_PUBLIC_X), so each variable is listed by name below
 * instead of passing the whole process.env object.
 *
 * Server-only secrets must NEVER be added here. They live in `env.server.ts`.
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  // Supabase "publishable" key (sb_publishable_...). Safe for the browser; RLS protects the data.
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  // Web push VAPID PUBLIC key (base64url, 65 bytes). Public by design; the private half is
  // server-only (env.server.ts).
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().regex(/^[A-Za-z0-9_-]{80,100}$/),
  // 10.3 Sentry DSN (public by design: it only lets someone SEND errors to our project).
  // Optional: empty turns Sentry off.
  NEXT_PUBLIC_SENTRY_DSN: z.union([z.literal(""), z.url()]).optional(),
});

const parsed = publicEnvSchema.safeParse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
});

if (!parsed.success) {
  // Fail fast with the variable names only. Values are never printed.
  throw new Error(
    `Invalid or missing environment variables. Copy .env.example to .env.local and fill it in.\n${z.prettifyError(parsed.error)}`,
  );
}

export const publicEnv = parsed.data;
