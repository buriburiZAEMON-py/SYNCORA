import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/database.types";
import { isValidIanaTimezone } from "@/lib/time/timezone";

/** The user's IANA timezone from their profile ("UTC" if missing or somehow invalid). */
export async function getMyTimezone(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<string> {
  const { data } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", userId)
    .maybeSingle();
  const tz = data?.timezone;
  return tz && isValidIanaTimezone(tz) ? tz : "UTC";
}
