"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { GENERIC_ERROR, RATE_LIMITED, SIGNED_OUT, type ActionResult } from "@/lib/actions";
import { getCurrentUser } from "@/lib/auth/current-user";
import { deleteCalendar } from "@/lib/google/calendar-api";
import { requestGoogleCalendarSync } from "@/lib/google/notify";
import { revokeToken } from "@/lib/google/oauth";
import { accessTokenFor } from "@/lib/google/sync";
import { generateFeedToken } from "@/lib/ics/feed-token";
import { createAdminClient } from "@/lib/supabase/admin";
import { deviceIdSchema, deviceToggleSchema } from "@/lib/notify/subscription";
import { digestSettingsSchema } from "@/lib/validation/digest";
import { profileSchema } from "@/lib/validation/profile";

/**
 * 7.4 Push on/off per device and removing a device. RLS limits both to your own devices
 * (and only the `enabled` column can be changed). Takes effect at once: the push step
 * reads `enabled` at send time.
 */
export async function setDeviceEnabled(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const parsed = deviceToggleSchema.safeParse({
    id: formData.get("id"),
    enabled: formData.get("enabled"),
  });
  if (!parsed.success) return;

  await supabase
    .from("notification_channels")
    .update({ enabled: parsed.data.enabled })
    .eq("id", parsed.data.id)
    .eq("user_id", user.id);
  revalidatePath("/profile");
}

export async function removeDevice(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const parsed = deviceIdSchema.safeParse({ id: formData.get("id") });
  if (!parsed.success) return;

  await supabase
    .from("notification_channels")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", user.id);
  revalidatePath("/profile");
}

/**
 * 8.2 Create (or replace) your private calendar feed link. The raw token is returned once
 * and never stored: the database only gets its SHA-256 hash. The old link stops working.
 */
export async function createCalendarFeed(): Promise<ActionResult<{ token: string }>> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SIGNED_OUT };

  const { token, tokenHash } = generateFeedToken();
  const { data: status, error } = await supabase.rpc("create_calendar_feed", {
    p_token_hash: tokenHash,
  });
  if (error || !status) return { ok: false, message: GENERIC_ERROR };
  if (status === "rate_limited") return { ok: false, message: RATE_LIMITED };
  if (status !== "created") return { ok: false, message: GENERIC_ERROR };

  revalidatePath("/profile");
  return { ok: true, data: { token } };
}

/** 8.2 Turn the calendar feed link off. Calendars subscribed to it stop updating. */
export async function revokeCalendarFeed(): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  await supabase.rpc("revoke_calendar_feed");
  revalidatePath("/profile");
}

/**
 * 8.3 Disconnect Google Calendar: remove SYNCORA's calendar from the user's Google account,
 * give the access back to Google (revoke), and delete the stored token. Google steps are
 * best effort (e.g. the user already removed access in Google); the row is always deleted.
 */
export async function disconnectGoogleCalendar(): Promise<void> {
  const { user } = await getCurrentUser();
  if (!user) redirect("/login");

  const admin = createAdminClient();
  const { data: link } = await admin
    .from("google_calendar_links")
    .select("calendar_id, refresh_token_encrypted")
    .eq("user_id", user.id)
    .maybeSingle();
  if (link) {
    try {
      const accessToken = await accessTokenFor(user.id, link.refresh_token_encrypted);
      if (link.calendar_id) await deleteCalendar(accessToken, link.calendar_id).catch(() => {});
      await revokeToken(accessToken);
    } catch {
      // Access already gone or Google unreachable: nothing more to clean up on Google's side.
    }
    await admin.from("google_calendar_links").delete().eq("user_id", user.id);
  }
  revalidatePath("/profile");
  redirect("/profile?calendar=disconnected");
}

/** 8.3 "Sync now": the same sync that runs after every change. */
export async function syncGoogleCalendarNow(): Promise<void> {
  const { user } = await getCurrentUser();
  if (!user) redirect("/login");
  await requestGoogleCalendarSync([user.id]);
  redirect("/profile?calendar=syncing");
}

/**
 * 9.4 Weekly digest settings. RLS + column grants: you can only change your own three
 * digest columns. The hourly job picks it up from the next hour on.
 */
export async function updateDigestSettings(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const parsed = digestSettingsSchema.safeParse({
    enabled: formData.get("enabled"),
    day: formData.get("day"),
    hour: formData.get("hour"),
  });
  if (!parsed.success) redirect("/profile?digest=invalid");

  const { error } = await supabase
    .from("profiles")
    .update({
      digest_enabled: parsed.data.enabled,
      digest_day: parsed.data.day,
      digest_hour: parsed.data.hour,
    })
    .eq("id", user.id);
  revalidatePath("/profile");
  redirect(`/profile?digest=${error ? "error" : "saved"}`);
}

/**
 * 9B.2 Your name and avatar. RLS + column grants: only your own row, and the database only
 * accepts the 10 built-in avatar keys. The header and every member list pick it up.
 */
export async function updateProfile(formData: FormData): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  const parsed = profileSchema.safeParse({
    displayName: formData.get("displayName"),
    avatar: formData.get("avatar"),
  });
  if (!parsed.success) redirect("/profile?profile=invalid");

  const { error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.displayName, avatar_key: parsed.data.avatar })
    .eq("id", user.id);
  revalidatePath("/", "layout");
  redirect(`/profile?profile=${error ? "error" : "saved"}`);
}
