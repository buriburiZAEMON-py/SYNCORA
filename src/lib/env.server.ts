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
