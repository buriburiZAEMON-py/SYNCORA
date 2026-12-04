"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/current-user";
import { requestGoogleCalendarSync } from "@/lib/google/notify";
import { hashInviteToken, inviteTokenSchema } from "@/lib/invites/token";

/** 3.4 Join a group with an invite link. All checks + the join run in one locked DB call. */
export async function joinGroup(formData: FormData): Promise<void> {
  const token = inviteTokenSchema.safeParse(formData.get("token"));
  if (!token.success) redirect("/groups");

  const { supabase, user } = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/join/${token.data}`)}`);

  const { data, error } = await supabase.rpc("join_group_with_invite", {
    p_token_hash: hashInviteToken(token.data),
  });
  const result = data?.[0];

  if (
    !error &&
    result?.group_id &&
    (result.status === "joined" || result.status === "already_member")
  ) {
    // 8.3 The new group's deadlines join your Google Calendar.
    if (result.status === "joined") await requestGoogleCalendarSync([user.id]);
    revalidatePath("/groups");
    redirect(`/groups/${result.group_id}`);
  }
  // Re-render the join page, which explains what went wrong (expired, used up, ...).
  const reason = result?.status === "rate_limited" ? "rate_limited" : "failed";
  redirect(`/join/${token.data}?error=${reason}`);
}
