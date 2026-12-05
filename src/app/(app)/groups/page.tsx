import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";

import { Countdown } from "@/components/events/countdown";
import { isDueSoon } from "@/components/events/event-list";
import { EnablePushCard } from "@/components/pwa/enable-push-card";
import { Avatar } from "@/components/ui/avatar";
import { getCurrentUser } from "@/lib/auth/current-user";
import { avatarFor } from "@/lib/profiles/avatars";

import { CreateGroupForm } from "./create-group-form";

export const metadata: Metadata = { title: "Your groups · SYNCORA" };

const ROLE_LABEL = { owner: "Owner", admin: "Admin", member: "Member" } as const;
const ROLE_STYLE = {
  owner: "bg-accent text-[#141418]",
  admin: "bg-spray/20 text-[#ffb8dc]",
  member: "bg-white/10 text-zinc-300",
} as const;
const FACES = 4;

/**
 * 3.1 Every group the user belongs to (RLS only returns those) as glass cards (9B.3): the
 * next deadline with its countdown and how many are done, a few member avatars, and the
 * create form.
 */
const LEFT_MESSAGES: Record<string, string> = {
  left: "You left the group.",
  deleted: "The group was deleted with everything in it.",
};

export default async function GroupsPage({ searchParams }: PageProps<"/groups">) {
  const query = await searchParams;
  const leftKey = Array.isArray(query.left) ? query.left[0] : query.left;
  const leftMessage = leftKey ? (LEFT_MESSAGES[leftKey] ?? null) : null;
  const { supabase, user } = await getCurrentUser();
  if (!user) return null;

  const [{ data: memberships }, { data: me }] = await Promise.all([
    supabase
      .from("memberships")
      .select("role, groups(id, name, description, memberships(count))")
      .eq("user_id", user.id)
      .order("joined_at", { ascending: false }),
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
  ]);

  const groups = (memberships ?? []).flatMap((m) =>
    m.groups
      ? [{ role: m.role, ...m.groups, memberCount: m.groups.memberships[0]?.count ?? 1 }]
      : [],
  );
  const ids = groups.map((g) => g.id);
  const nowIso = DateTime.utc().toISO() ?? "";

  // The next deadline per group and a few faces (RLS: only your groups and co-members).
  const [{ data: upcoming }, { data: people }] = ids.length
    ? await Promise.all([
        supabase
          .from("events")
          .select("id, group_id, title, deadline_at, completions(user_id)")
          .in("group_id", ids)
          .gt("deadline_at", nowIso)
          .order("deadline_at", { ascending: true })
          .limit(500),
        supabase
          .from("memberships")
          .select("group_id, user_id, profiles(avatar_key)")
          .in("group_id", ids)
          .order("joined_at", { ascending: true })
          .limit(1000),
      ])
    : [{ data: [] }, { data: [] }];

  const next = new Map<string, NonNullable<typeof upcoming>[number]>();
  const openCount = new Map<string, number>();
  for (const e of upcoming ?? []) {
    if (!next.has(e.group_id)) next.set(e.group_id, e);
    openCount.set(e.group_id, (openCount.get(e.group_id) ?? 0) + 1);
  }
  const faces = new Map<string, { id: string; avatar: string | null | undefined }[]>();
  for (const p of people ?? []) {
    const list = faces.get(p.group_id) ?? [];
    if (list.length < FACES) list.push({ id: p.user_id, avatar: p.profiles?.avatar_key });
    faces.set(p.group_id, list);
  }

  const firstName = me?.display_name.trim().split(/\s+/)[0];

  return (
    <section className="flex flex-col gap-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {firstName && (
            <p className="origin-left -rotate-2 font-marker text-xl text-accent">
              hey {firstName}!
            </p>
          )}
          <h1 className="mt-1 text-4xl font-bold tracking-tight">Your groups</h1>
        </div>
        <Link href="#create-group" className="btn btn-primary min-h-12 px-5 text-base">
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          New group
        </Link>
      </div>

      {leftMessage && (
        <p role="status" className="glass rounded-2xl! px-4 py-3 text-sm">
          {leftMessage}
        </p>
      )}

      {/* 7.2 Ask about notifications once reminders matter (you're in a group). */}
      {groups.length > 0 && <EnablePushCard />}

      {groups.length === 0 ? (
        <p className="glass p-5 text-zinc-300">
          No groups yet. Create one below, or open an invite link from a friend.
        </p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2">
          {groups.map((g) => {
            const e = next.get(g.id);
            const done = e?.completions.length ?? 0;
            const mine = e?.completions.some((c) => c.user_id === user.id) ?? false;
            const pct = e ? Math.min(100, Math.round((done / g.memberCount) * 100)) : 0;
            const open = openCount.get(g.id) ?? 0;
            const shown = faces.get(g.id) ?? [];
            return (
              <li key={g.id} className="min-w-0">
                <Link
                  href={`/groups/${g.id}`}
                  className="glass flex h-full flex-col gap-4 p-5 transition-colors hover:border-white/35"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-xl font-bold">{g.name}</p>
                      <p className="mt-1 truncate text-[13px] text-zinc-400">
                        {g.memberCount} {g.memberCount === 1 ? "member" : "members"} · {open}{" "}
                        {open === 1 ? "deadline" : "deadlines"}
                        {g.description && ` · ${g.description}`}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${ROLE_STYLE[g.role]}`}
                    >
                      {ROLE_LABEL[g.role]}
                    </span>
                  </div>

                  <div className="flex flex-col gap-2.5 rounded-2xl bg-black/25 p-3.5">
                    {e ? (
                      <>
                        <div className="flex justify-between gap-2.5 text-sm">
                          <span className="text-zinc-300">Next up</span>
                          <span
                            className={`font-bold tabular-nums ${isDueSoon(e.deadline_at, nowIso) ? "text-spray" : "text-accent"}`}
                          >
                            <Countdown deadline={e.deadline_at} nowIso={nowIso} />
                          </span>
                        </div>
                        <p className="truncate font-semibold">{e.title}</p>
                        <div className="flex items-center gap-2.5">
                          <div className="h-1.5 flex-1 rounded-full bg-white/10">
                            <div
                              className="h-1.5 rounded-full bg-accent"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[13px] text-zinc-300">
                            {done} of {g.memberCount} done
                          </span>
                        </div>
                      </>
                    ) : (
                      <p className="text-sm text-zinc-400">Nothing due. Enjoy the quiet.</p>
                    )}
                  </div>

                  <div className="mt-auto flex items-center justify-between gap-3">
                    <div className="flex">
                      {shown.map((p) => (
                        <span key={p.id} className="-mr-2 rounded-full shadow-[0_0_0_2px_#1a1a20]">
                          <Avatar kind={avatarFor(p.id, p.avatar)} size={30} />
                        </span>
                      ))}
                      {g.memberCount > shown.length && (
                        <span className="ml-3 self-center text-xs text-zinc-400">
                          +{g.memberCount - shown.length}
                        </span>
                      )}
                    </div>
                    {e && (
                      <span
                        className={`text-[13px] font-semibold ${mine ? "text-accent" : "text-zinc-300"}`}
                      >
                        {mine ? "✓ You're done" : "Your turn"}
                      </span>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <CreateGroupForm />
    </section>
  );
}
