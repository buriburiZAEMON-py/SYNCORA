import { createBrowserClient } from "@supabase/ssr";

import { publicEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Browser client: publishable key, acts as the signed-in user, RLS applies.
 * Use only where the browser itself must talk to Supabase (starting Google sign-in,
 * listening for live-update signals).
 * Everything else goes through the server client.
 */
export function createClient() {
  return createBrowserClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
