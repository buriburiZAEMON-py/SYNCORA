import "server-only";

import { createClient } from "@/lib/supabase/server";

/**
 * The verified signed-in user plus a server Supabase client acting as them.
 * `getUser()` checks the session with the Auth server; ids from forms are never trusted.
 */
export async function getCurrentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}
