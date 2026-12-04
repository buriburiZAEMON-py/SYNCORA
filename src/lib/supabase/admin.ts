import "server-only";

import { createClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";
import { getServerEnv } from "@/lib/env.server";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Admin client: secret (service role) key. Acts as the SYSTEM and BYPASSES RLS.
 *
 * Allowed only in Inngest functions and a few reviewed trusted routes (architecture.md §4).
 * Every caller must check authorization in code first, because the database won't.
 */
export function createAdminClient() {
  return createClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    getServerEnv().SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        // No user session: never store, refresh or read tokens for this client.
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}
