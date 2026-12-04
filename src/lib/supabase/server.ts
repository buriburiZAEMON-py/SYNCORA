import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { publicEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Server client: publishable key + the user's auth cookies. Acts as the signed-in user,
 * so RLS applies. Use it in Server Components, Server Actions and Route Handlers.
 * Create a new one per request (never share it between users).
 *
 * For authorization, always call `supabase.auth.getUser()` (verified with the Auth server),
 * never trust `getSession()` on the server.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Server Components can't set cookies. That's fine: the proxy (src/proxy.ts)
            // refreshes the session and writes the cookies on every request.
          }
        },
      },
    },
  );
}
