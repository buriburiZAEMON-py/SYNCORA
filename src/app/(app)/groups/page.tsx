import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";

import { SprayMark } from "@/components/app/spray-mark";
import { Countdown } from "@/components/events/countdown";
import { isDueSoon } from "@/lib/events/due-soon";
import { EnablePushCard } from "@/components/pwa/enable-push-card";
import { OpenSheetButton, Sheet } from "@/components/ui/sheet";
import { getCurrentUser } from "@/lib/auth/current-user";
import { buildAgenda } from "@/lib/events/agenda";
import { groupColor } from "@/lib/groups/colors";
import { getMyTimezone } from "@/lib/profiles/queries";
import { uuidSchema } from "@/lib/validation/groups";

import { CreateGroupForm } from "./create-group-form";
import { JoinLinkForm } from "./join-link-form";

export const metadata: Metadata = { title: "Your groups · SYNCORA" };

const LEFT_MESSAGES: Record<string, string> = {
  left: "You left the group.",
  deleted: "The group was deleted with everything in it.",
};

const PLUS = (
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
);

/**
 * Main page (9B clean layouts, owner pick 2026-12-05): "What's due", one agenda of the
 * upcoming deadlines from all your groups, grouped by day, with the groups as filter chips.
 * A new user (no groups) gets "Your crew starts here" with the two ways in and three steps.
 * New group / invite link open in sheets instead of a big form on the page.
 */
export default async function GroupsPage({ searchParams }: PageProps<"/groups">) {
  const query = await searchParams;
  const leftKey = Array.isArray(query.left) ? query.left[0] : query.left;
  const leftMessage = leftKey ? (LEFT_MESSAGES[leftKey] ?? null) : null;
  const rawFilter = Array.isArray(query.group) ? query.group[0] : query.group;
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
      <section className="mx-auto flex max-w-3xl flex-col items-center gap-6 pt-6 text-center sm:pt-12">
        {leftMessage && (
          <p role="status" className="text-sm text-zinc-300">
            {leftMessage}
          </p>
        )}
        <div aria-hidden="true" className="flex items-center gap-3">
          <span className="size-11 rounded-full border-2 border-dashed border-white/25" />
          <SprayMark size={72} />
          <span className="size-11 rounded-full border-2 border-dashed border-white/25" />
        </div>
        <div>
          {firstName && <p className="font-marker text-xl text-accent">welcome, {firstName}!</p>}
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight sm:text-4xl">
            Your crew starts here
          </h1>
          <p className="mx-auto mt-3 max-w-md leading-relaxed text-zinc-400">
            Make a group for your team, class or friends. Add deadlines, and everyone sees who is
            done.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <OpenSheetButton target="new-group" className="btn btn-primary min-h-12 px-6 text-[15px]">
            Create a group
          </OpenSheetButton>
          <OpenSheetButton target="join-group" className="btn min-h-12 px-6 text-[15px]">
            I have an invite link
          </OpenSheetButton>
        </div>
        <ol className="mt-4 grid w-full gap-6 text-left sm:grid-cols-3">
          {[
            ["Create a group", "Give it a name. That's it."],
            ["Share the invite link", "Friends join in one tap."],
            ["Add a deadline", "Reminders and ticks do the rest."],
          ].map(([title, text], i) => (
            <li key={title} className="border-t border-white/10 pt-3.5">
              <span className="font-bold text-accent">{i + 1}</span>
              <p className="font-bold">{title}</p>
              <p className="text-[13px] text-zinc-400">{text}</p>
            </li>
          ))}
        </ol>
        {sheets}
      </section>
    );
  }

  const filter = groups.find((g) => g.id === rawFilter && uuidSchema.safeParse(rawFilter).success);
  const shownIds = filter ? [filter.id] : groups.map((g) => g.id);
  const byId = new Map(groups.map((g) => [g.id, g]));
  const now = DateTime.utc();
  const nowIso = now.toISO() ?? "";

  // RLS: only your groups. Ended events are deleted, so this is everything that is left.
  const { data: upcoming } = await supabase
    .from("events")
    .select("id, group_id, title, deadline_at, completions(user_id)")
    .in("group_id", shownIds)
    .gt("deadline_at", nowIso)
    .order("deadline_at", { ascending: true })
    .limit(200);
  const agenda = buildAgenda(upcoming ?? [], timezone, now);

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          {firstName && (
            <p className="origin-left -rotate-2 font-marker text-xl text-accent">
              hey {firstName}!
            </p>
          )}
          <h1 className="mt-1 text-4xl font-bold tracking-tight">What&apos;s due</h1>
        </div>
        <OpenSheetButton target="new-group" className="btn btn-primary min-h-12 px-5 text-base">
          {PLUS}
          New group
        </OpenSheetButton>
      </div>

      {leftMessage && (
        <p role="status" className="text-sm text-zinc-300">
          {leftMessage}
        </p>
      )}

      <nav aria-label="Filter by group" className="-mx-1 flex flex-wrap gap-2 px-1">
        <Chip href="/groups" active={!filter}>
          All groups
        </Chip>
        {groups.map((g) => (
          <Chip key={g.id} href={`/groups?group=${g.id}`} active={filter?.id === g.id}>
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ background: groupColor(g.id) }}
            />
            <span className="max-w-48 truncate">{g.name}</span>
          </Chip>
        ))}
      </nav>

      {filter && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-y border-white/10 py-3">
          <p className="text-sm text-zinc-400">
            {filter.memberCount} {filter.memberCount === 1 ? "member" : "members"} ·{" "}
            {upcoming?.length ?? 0} upcoming
          </p>
          <Link href={`/groups/${filter.id}`} className="btn min-h-10 px-4">
            Open {filter.name} ›
          </Link>
        </div>
      )}

      {/* 7.2 Ask about notifications once reminders matter (you're in a group). */}
      <EnablePushCard />

      {agenda.length === 0 ? (
        <p className="py-6 text-zinc-400">
          {filter
            ? `Nothing due in ${filter.name}. Open the group to add a deadline.`
            : "Nothing due. Enjoy the quiet, or open a group to add a deadline."}
        </p>
      ) : (
        <div className="flex flex-col">
          {agenda.map((section, i) => (
            <section
              key={section.key}
              aria-labelledby={`day-${section.key}`}
              className={i > 0 ? "mt-2 border-t border-white/10 pt-5" : ""}
            >
              <div className="flex items-baseline gap-3">
                <h2 id={`day-${section.key}`} className="text-xl font-bold">
                  {section.title}
                </h2>
                {section.subtitle && (
                  <span className="text-sm text-zinc-400">{section.subtitle}</span>
                )}
              </div>
              <ul className="flex flex-col divide-y divide-white/[0.07]">
                {section.items.map(({ item: e, when }) => {
                  const g = byId.get(e.group_id);
                  const total = g?.memberCount ?? 1;
                  const mine = e.completions.some((c) => c.user_id === user.id);
                  return (
                    <li key={e.id}>
                      <Link
                        href={`/groups/${e.group_id}/events/${e.id}`}
                        className="-mx-3 grid grid-cols-[3.75rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-2xl px-3 py-4 transition-colors hover:bg-white/[0.04] sm:grid-cols-[4.5rem_minmax(0,1fr)_7.5rem_5.5rem]"
                      >
                        <span className="font-bold tabular-nums">{when}</span>
                        <span className="min-w-0">
                          <span className="block truncate font-bold">{e.title}</span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-zinc-400">
                            <span
                              aria-hidden="true"
                              className="size-2.5 shrink-0 rounded-[3px]"
                              style={{ background: groupColor(e.group_id) }}
                            />
                            <span className="truncate">
                              {g?.name ?? "Group"} · {e.completions.length} of {total} done
                            </span>
                          </span>
                        </span>
                        <span
                          className={`col-start-2 text-[13px] font-semibold sm:col-start-auto ${mine ? "text-zinc-400" : "text-accent"}`}
                        >
                          {mine ? "✓ You're done" : "Your turn"}
                        </span>
                        <span
                          className={`col-start-3 row-span-2 row-start-1 text-right font-bold whitespace-nowrap sm:col-start-auto sm:row-span-1 sm:row-start-auto ${isDueSoon(e.deadline_at, nowIso) ? "text-spray" : "text-white"}`}
                        >
                          <Countdown deadline={e.deadline_at} nowIso={nowIso} short />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      {sheets}
    </section>
  );
}

function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm transition-colors ${
        active
          ? "border-white bg-white font-semibold text-[#141418]"
          : "border-white/16 text-zinc-300 hover:border-white/35 hover:text-white"
      }`}
    >
      {children}
    </Link>
  );
}
