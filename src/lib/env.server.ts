import "server-only";

import { z } from "zod";

/**
 * Server-only secrets. `import "server-only"` makes the build fail if any browser code
 * imports this file, so these values can never end up in the browser bundle.
 *
 * Validated lazily (on first use) so pages that don't need a secret still work when it
 * isn't configured, while any code that does need it fails loudly.
 */
const serverEnvSchema = z.object({
  // Supabase secret key (sb_secret_...) or legacy service_role key. Bypasses RLS.
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
});

let cached: z.infer<typeof serverEnvSchema> | undefined;

export function getServerEnv(): z.infer<typeof serverEnvSchema> {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing server environment variables.\n${z.prettifyError(parsed.error)}`,
    );
  }
  cached = parsed.data;
  return cached;
}

/**
 * Web push secrets (rules.md §12), validated on first use so the rest of the app works
 * without them. The subject is how push services can contact the sender: an https URL or
 * mailto: address.
 */
const pushEnvSchema = z.object({
  VAPID_PRIVATE_KEY: z.string().regex(/^[A-Za-z0-9_-]{40,50}$/),
  VAPID_SUBJECT: z.string().regex(/^(https:\/\/|mailto:)\S+$/),
});

let cachedPush: z.infer<typeof pushEnvSchema> | undefined;

export function getPushEnv(): z.infer<typeof pushEnvSchema> {
  if (cachedPush) return cachedPush;
  const parsed = pushEnvSchema.safeParse({
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
  });
  if (!parsed.success) {
    throw new Error(`Invalid or missing web push variables.\n${z.prettifyError(parsed.error)}`);
  }
  cachedPush = parsed.data;
  return cachedPush;
}

/**
 * Google Calendar connection (8.3, rules.md §13). The OAuth client is the same Google client
 * used for login. The encryption key (32 random bytes, base64url) protects stored refresh
 * tokens. Optional: without these, the "Connect Google Calendar" option is hidden.
 */
const googleEnvSchema = z.object({
  GOOGLE_CLIENT_ID: z.string().regex(/^[0-9]+-[A-Za-z0-9_]+\.apps\.googleusercontent\.com$/),
  GOOGLE_CLIENT_SECRET: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/),
  GOOGLE_TOKEN_ENCRYPTION_KEY: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

let cachedGoogle: z.infer<typeof googleEnvSchema> | undefined;

function readGoogleEnv() {
  return googleEnvSchema.safeParse({
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_TOKEN_ENCRYPTION_KEY: process.env.GOOGLE_TOKEN_ENCRYPTION_KEY,
  });
}

export function isGoogleCalendarConfigured(): boolean {
  return readGoogleEnv().success;
}

export function getGoogleEnv(): z.infer<typeof googleEnvSchema> {
  if (cachedGoogle) return cachedGoogle;
  const parsed = readGoogleEnv();
  if (!parsed.success) {
    throw new Error(
      `Invalid or missing Google Calendar variables.\n${z.prettifyError(parsed.error)}`,
    );
  }
  cachedGoogle = parsed.data;
  return cachedGoogle;
}
