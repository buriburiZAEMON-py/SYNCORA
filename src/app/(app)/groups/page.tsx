import type { Metadata } from "next";

import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your groups · SYNCORA" };

// Placeholder until Phase 3 (groups). Shows the profile created at sign-up.
export default async function GroupsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = user
    ? await supabase.from("profiles").select("display_name, timezone").eq("id", user.id).single()
    : { data: null };

  return (
    <section className="flex flex-col gap-3">
      <h1 className="text-2xl font-semibold">Your groups</h1>
      <p className="text-zinc-700 dark:text-zinc-300">
        Signed in as <strong>{profile?.display_name || user?.email}</strong>
        {profile && <span className="text-zinc-500"> · timezone {profile.timezone}</span>}
      </p>
      <p className="text-sm text-zinc-500">Groups arrive in Phase 3.</p>
    </section>
  );
}
