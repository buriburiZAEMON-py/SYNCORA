"use server";

import { DateTime } from "luxon";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/current-user";

/** 6.4 Mark all of your own notifications as read (RLS: only your rows, only read_at). */
export async function markAllRead(): Promise<void> {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  await supabase
    .from("notifications")
    .update({ read_at: DateTime.utc().toISO() })
    .eq("user_id", user.id)
    .is("read_at", null);

  revalidatePath("/", "layout");
  redirect("/notifications");
}
