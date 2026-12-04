import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { GroupRole } from "@/lib/groups/permissions";
import type { Database } from "@/lib/supabase/database.types";

/** The caller's role in a group, or null if they aren't a member (RLS hides other groups). */
export async function getMyRole(
  supabase: SupabaseClient<Database>,
  groupId: string,
  userId: string,
): Promise<GroupRole | null> {
  const { data } = await supabase
    .from("memberships")
    .select("role")
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .maybeSingle();
  return data?.role ?? null;
}
