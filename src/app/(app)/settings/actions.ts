"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { GENERIC_ERROR, RATE_LIMITED, SIGNED_OUT, type ActionResult } from "@/lib/actions";
import { getCurrentUser } from "@/lib/auth/current-user";
import { generateFeedToken } from "@/lib/ics/feed-token";
import { deviceIdSchema, deviceToggleSchema } from "@/lib/notify/subscription";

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
  revalidatePath("/settings");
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
  revalidatePath("/settings");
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

  revalidatePath("/settings");
  return { ok: true, data: { token } };
}

/** 8.2 Turn the calendar feed link off. Calendars subscribed to it stop updating. */
export async function revokeCalendarFeed(): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  await supabase.rpc("revoke_calendar_feed");
  revalidatePath("/settings");
}
