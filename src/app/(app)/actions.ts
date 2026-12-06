"use server";

import { redirect } from "next/navigation";

import { GENERIC_ERROR, RATE_LIMITED, SIGNED_OUT } from "@/lib/actions";
import { getCurrentUser } from "@/lib/auth/current-user";
import { disconnectGoogleFor } from "@/lib/google/disconnect";
import { createClient } from "@/lib/supabase/server";

/** Logs the user out: ends the Supabase session and clears the auth cookies. */
export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export type DeleteAccountState = {
  message?: string;
  /** Groups you own that still have other members: hand them over first. */
  groups?: { id: string; name: string }[];
};

/**
 * Delete account (owner request 2026-12-06, part of 10.4). Groups you own with other members
 * block it until you hand them over. Otherwise: remove SYNCORA's Google calendar and token,
 * then one database transaction deletes the user and everything about them (see migration
 * 20261217100000), then the session cookies are cleared.
 */
export async function deleteAccount(
  _prev: DeleteAccountState,
  formData: FormData,
): Promise<DeleteAccountState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: SIGNED_OUT };

  const confirm = formData.get("confirm");
  if (typeof confirm !== "string" || confirm.trim() !== "DELETE") {
    return { message: "Type DELETE in capitals to confirm." };
  }

  const { data: blockers, error: blockersError } = await supabase.rpc("account_deletion_blockers");
  if (blockersError) return { message: GENERIC_ERROR };
  if (blockers.length > 0) {
    return {
      message: "You own groups with other members. Hand each one over first.",
      groups: blockers.map((g) => ({ id: g.group_id, name: g.group_name })),
    };
  }

  await disconnectGoogleFor(user.id);

  const { data, error } = await supabase.rpc("delete_my_account", { p_confirm: confirm });
  const status = data?.[0]?.status;
  if (error || !status) return { message: GENERIC_ERROR };
  if (status === "rate_limited") return { message: RATE_LIMITED };
  if (status === "needs_new_owner") {
    return { message: "You own groups with other members. Hand each one over first." };
  }
  if (status !== "deleted") return { message: GENERIC_ERROR };

  // The user no longer exists; this just clears the session cookies on this browser.
  await supabase.auth.signOut().catch(() => {});
  redirect("/login");
}
