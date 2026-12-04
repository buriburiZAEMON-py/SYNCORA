import type { Metadata } from "next";
import Link from "next/link";

import { EnablePushCard } from "@/components/pwa/enable-push-card";
import { getCurrentUser } from "@/lib/auth/current-user";

import { CreateGroupForm } from "./create-group-form";

export const metadata: Metadata = { title: "Your groups · SYNCORA" };

const ROLE_LABEL = { owner: "Owner", admin: "Admin", member: "Member" } as const;

/** 3.1 Every group the user belongs to (RLS only returns those), plus the create form. */
export default async function GroupsPage() {
  const { supabase, user } = await getCurrentUser();

  const { data: memberships } = user
    ? await supabase
        .from("memberships")
        .select("role, groups(id, name, description, memberships(count))")
        .eq("user_id", user.id)
        .order("joined_at", { ascending: false })
    : { data: null };

  const groups = (memberships ?? []).flatMap((m) =>
    m.groups ? [{ role: m.role, ...m.groups }] : [],
  );

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Your groups</h1>

      {/* 7.2 Ask about notifications once reminders matter (you're in a group). */}
      {groups.length > 0 && <EnablePushCard />}

      {groups.length === 0 ? (
        <p className="text-zinc-600 dark:text-zinc-400">
          No groups yet. Create one below, or open an invite link from a friend.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {groups.map((g) => (
            <li key={g.id}>
              <Link
                href={`/groups/${g.id}`}
                className="block rounded-lg border border-zinc-200 p-4 hover:border-zinc-400 focus-visible:outline-2 dark:border-zinc-800 dark:hover:border-zinc-600"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{g.name}</span>
                  <span className="rounded-full border border-zinc-300 px-2 text-xs dark:border-zinc-700">
                    {ROLE_LABEL[g.role]}
                  </span>
                </div>
                <p className="text-sm text-zinc-500">
                  {g.memberships[0]?.count ?? 1}{" "}
                  {g.memberships[0]?.count === 1 ? "member" : "members"}
                  {g.description && ` · ${g.description}`}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <CreateGroupForm />
    </section>
  );
}
