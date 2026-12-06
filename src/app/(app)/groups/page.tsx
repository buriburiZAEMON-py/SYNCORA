import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";

import { GroupBadge } from "@/components/app/group-badge";
import { Countdown } from "@/components/events/countdown";
import { EnablePushCard } from "@/components/pwa/enable-push-card";
import { OpenSheetButton, Sheet } from "@/components/ui/sheet";
import { getCurrentUser } from "@/lib/auth/current-user";
import { isDueSoon } from "@/lib/events/due-soon";
import { getMyTimezone } from "@/lib/profiles/queries";

import { CreateGroupForm } from "./create-group-form";
import { JoinLinkForm } from "./join-link-form";

export const metadata: Metadata = { title: "Your groups · SYNCORA" };

const LEFT_MESSAGES: Record<string, string> = {
  left: "You left the group.",
  deleted: "The group was deleted with everything in it.",
};

type NextEvent = {
  id: string;
  title: string;
  deadline_at: string;
  done: number;
  mine: boolean;
};

/**
 * Home (glass dock, owner pick D, 2026-12-06): your groups first, as a mosaic of glass tiles.
 * Each tile shows only that group's next deadline; the group with the most urgent one gets
 * the big tile. A new user (no groups) gets three steps and the two ways in.
 */
export default async function GroupsPage({ searchParams }: PageProps<"/groups">) {
  const query = await searchParams;
  const leftKey = Array.isArray(query.left) ? query.left[0] : query.left;
  const leftMessage = leftKey ? (LEFT_MESSAGES[leftKey] ?? null) : null;
  const { supabase, user } = await getCurrentUser();
  if (!user) return null;

  const [{ data: memberships }, { data: me }, timezone] = await Promise.all([
    supabase
      .from("memberships")
      .select("groups(id, name, memberships(count))")
      .eq("user_id", user.id)
      .order("joined_at", { ascending: true }),
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
    getMyTimezone(supabase, user.id),
  ]);

  const groups = (memberships ?? []).flatMap((m) =>
    m.groups ? [{ ...m.groups, memberCount: m.groups.memberships[0]?.count ?? 1 }] : [],
  );
  const firstName = me?.display_name.trim().split(/\s+/)[0];
  const sheets = (
    <>
      <Sheet
        id="new-group"
        title="New group"
        description="Name it after your team, class or friends."
      >
        <CreateGroupForm />
      </Sheet>
      <Sheet
        id="join-group"
        title="Join with a link"
        description="Paste the invite link a friend sent you."
      >
        <JoinLinkForm />
      </Sheet>
    </>
  );

  if (groups.length === 0) {
    return (
      <section className="mx-auto flex max-w-4xl flex-col items-center pt-4 text-center sm:pt-10">
        {leftMessage && (
          <p role="status" className="mb-6 text-sm text-zinc-300">
            {leftMessage}
          </p>
        )}
        {firstName && <p className="font-marker text-2xl text-accent">welcome, {firstName}!</p>}
        <h1 className="mt-2 text-4xl leading-[1.05] font-bold tracking-tight sm:text-5xl">
          Three steps and your crew
          <br className="max-sm:hidden" /> never misses a deadline
        </h1>
        <ol className="mt-10 grid w-full gap-4 text-left sm:grid-cols-3">
          {[
            ["Create a group", "Your team, class, flat or family."],
            ["Add a deadline", "Everyone gets reminded before it's due."],
            ["Invite your crew", "See who's done at a glance."],
          ].map(([title, text], i) => (
            <li key={title} className={`panel p-6 ${i === 0 ? "panel-lime border-accent/35" : ""}`}>
              <span
                className={`text-[13px] font-semibold ${i === 0 ? "text-accent" : "text-zinc-400"}`}
              >
                Step {i + 1}
                {i === 0 ? " · now" : ""}
              </span>
              <p className={`mt-2.5 text-xl font-semibold ${i === 0 ? "" : "text-zinc-300"}`}>
                {title}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{text}</p>
            </li>
          ))}
        </ol>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <OpenSheetButton target="new-group" className="btn btn-primary min-h-13 px-8 text-[15px]">
            Create a group
          </OpenSheetButton>
          <OpenSheetButton
            target="join-group"
            className="btn min-h-13 bg-white/[0.04] px-7 text-[15px]"
          >
            I have an invite link
          </OpenSheetButton>
        </div>
        {sheets}
      </section>
    );
  }

  const now = DateTime.utc();
  const nowIso = now.toISO() ?? "";

  // RLS: only your groups. Ended events are deleted, so these are all still ahead.
  const { data: upcoming } = await supabase
    .from("events")
    .select("id, group_id, title, deadline_at, completions(user_id)")
    .in(
      "group_id",
      groups.map((g) => g.id),
    )
    .gt("deadline_at", nowIso)
    .order("deadline_at", { ascending: true })
    .limit(200);

  const nextByGroup = new Map<string, NextEvent>();
  for (const e of upcoming ?? []) {
    if (nextByGroup.has(e.group_id)) continue;
    nextByGroup.set(e.group_id, {
      id: e.id,
      title: e.title,
      deadline_at: e.deadline_at,
      done: e.completions.length,
      mine: e.completions.some((c) => c.user_id === user.id),
    });
  }

  // The group whose next deadline comes first gets the big tile; the rest keep join order.
  const urgent = (upcoming ?? [])[0]?.group_id;
  const ordered = [
    ...groups.filter((g) => g.id === urgent),
    ...groups.filter((g) => g.id !== urgent),
  ];
  const hour = now.setZone(timezone).hour;
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <section className="flex flex-col gap-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[15px] text-zinc-400">
            {greeting}
            {firstName ? `, ${firstName}` : ""}
          </p>
          <h1 className="mt-1 text-4xl font-bold tracking-tight sm:text-[2.5rem]">Your groups</h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <OpenSheetButton target="join-group" className="btn bg-white/[0.04] px-5">
            Join with a link
          </OpenSheetButton>
          <OpenSheetButton target="new-group" className="btn btn-primary px-6">
            New group
          </OpenSheetButton>
        </div>
      </div>

      {leftMessage && (
        <p role="status" className="text-sm text-zinc-300">
          {leftMessage}
        </p>
      )}

      <ul className="grid gap-4 sm:grid-cols-2 lg:auto-rows-[12rem] lg:grid-cols-4">
        {ordered.map((g, i) => {
          const next = nextByGroup.get(g.id);
          const big = i === 0 && !!next;
          const soon = next ? isDueSoon(next.deadline_at, nowIso) : false;
          const members = `${g.memberCount} ${g.memberCount === 1 ? "member" : "members"}`;
          return (
            <li key={g.id} className={big ? "sm:col-span-2 lg:row-span-2" : ""}>
              <Link
                href={`/groups/${g.id}`}
                className={`panel flex h-full flex-col transition-colors hover:border-white/20 ${
                  big ? "panel-lime min-h-72 rounded-[1.75rem] p-7" : "min-h-44 p-5"
                }`}
              >
                <span className="flex items-center gap-3">
                  <GroupBadge id={g.id} name={g.name} size={big ? 52 : 38} />
                  <span className="min-w-0">
                    <span className={`block truncate font-semibold ${big ? "text-xl" : ""}`}>
                      {g.name}
                    </span>
                    {big && <span className="block text-[13px] text-zinc-400">{members}</span>}
                  </span>
                </span>
                <span className="flex-1" />
                {!next ? (
                  <>
                    <span className="mt-6 text-sm text-zinc-400">No deadlines yet</span>
                    <span className="mt-1 text-[13px] text-zinc-500">
                      {g.memberCount === 1 ? "Just you so far" : members}
                    </span>
                  </>
                ) : big ? (
                  <>
                    <span className={`eyebrow mt-8 ${soon ? "text-spray" : "text-zinc-400"}`}>
                      Next
                    </span>
                    <span className="mt-2 text-2xl font-semibold break-words">{next.title}</span>
                    <span className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-3xl font-semibold sm:text-[2.1rem] ${soon ? "text-spray" : "text-white"}`}
                      >
                        <Countdown deadline={next.deadline_at} nowIso={nowIso} />
                      </span>
                      <span className="text-sm text-zinc-300">
                        {next.mine ? "✓ You're done · " : ""}
                        {next.done} of {g.memberCount} done
                      </span>
                    </span>
                    <span aria-hidden="true" className="mt-3 block h-1.5 rounded-full bg-white/8">
                      <span
                        className="block h-full rounded-full bg-accent"
                        style={{
                          width: `${Math.round((next.done / Math.max(g.memberCount, 1)) * 100)}%`,
                        }}
                      />
                    </span>
                  </>
                ) : (
                  <>
                    <span className="mt-6 truncate text-sm">{next.title}</span>
                    <span
                      className={`mt-1 text-[13px] ${next.mine ? "text-accent" : soon ? "font-semibold text-spray" : "text-zinc-400"}`}
                    >
                      {next.mine ? (
                        "✓ You're done"
                      ) : (
                        <Countdown deadline={next.deadline_at} nowIso={nowIso} />
                      )}
                    </span>
                  </>
                )}
              </Link>
            </li>
          );
        })}
      </ul>

      {/* 7.2 Ask about notifications once reminders matter (you're in a group). */}
      <EnablePushCard />
      {sheets}
    </section>
  );
}
