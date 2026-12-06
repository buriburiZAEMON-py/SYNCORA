import "server-only";

import { deleteCalendar } from "@/lib/google/calendar-api";
import { revokeToken } from "@/lib/google/oauth";
import { accessTokenFor } from "@/lib/google/sync";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Remove SYNCORA's calendar from the user's Google account, give the access back to Google
 * (revoke) and delete the stored token. Google steps are best effort (e.g. the user already
 * removed access in Google); the row is always deleted. Used by Disconnect and Delete account.
 */
export async function disconnectGoogleFor(userId: string): Promise<void> {
  const admin = createAdminClient();
  const { data: link } = await admin
    .from("google_calendar_links")
    .select("calendar_id, refresh_token_encrypted")
    .eq("user_id", userId)
    .maybeSingle();
  if (!link) return;
  try {
    const accessToken = await accessTokenFor(userId, link.refresh_token_encrypted);
    if (link.calendar_id) await deleteCalendar(accessToken, link.calendar_id).catch(() => {});
    await revokeToken(accessToken);
  } catch {
    // Access already gone or Google unreachable: nothing more to clean up on Google's side.
  }
  await admin.from("google_calendar_links").delete().eq("user_id", userId);
}
