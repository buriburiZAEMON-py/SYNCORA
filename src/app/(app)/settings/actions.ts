"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/current-user";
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
