import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";

import { GettingStarted } from "@/components/app/getting-started";
import { SprayMark } from "@/components/app/spray-mark";
import { Countdown } from "@/components/events/countdown";
import { EnablePushCard } from "@/components/pwa/enable-push-card";
import { OpenSheetButton, Sheet } from "@/components/ui/sheet";
import { getCurrentUser } from "@/lib/auth/current-user";
import { buildAgenda, SOON_KEY } from "@/lib/events/agenda";
import { groupColor } from "@/lib/groups/colors";
import { getMyTimezone } from "@/lib/profiles/queries";

import { CreateGroupForm } from "./create-group-form";
import { JoinLinkForm } from "./join-link-form";

export const metadata: Metadata = { title: "Home · SYNCORA" };

const LEFT_MESSAGES: Record<string, string> = {
  left: "You left the group.",
  deleted: "The group was deleted with everything in it.",
};

/**
 * Home (9B clean layouts + declutter pass, owner decisions 2026-12-05): your groups first,
 * then "What's due", one agenda of the upcoming deadlines from all of them. A small checklist
 * ticks itself until you have a deadline and a crew. A new user (no groups) gets one sentence,
 * one button and the same checklist. Adding or joining a group opens in a sheet.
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
  const status = leftMessage && (
    <p role="status" className="text-sm text-zinc-300">
      {leftMessage}
    </p>
  );

  if (groups.length === 0) {
    return (
      <section className="mx-auto flex max-w-xl flex-col items-center gap-6 pt-6 text-center sm:pt-12">
        {status}
        <SprayMark size={72} />
        <div>
          {firstName && <p className="font-marker text-xl text-accent">welcome, {firstName}!</p>}
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight sm:text-4xl">
            Your crew starts here
          </h1>
          <p className="mx-auto mt-3 max-w-md leading-relaxed text-zinc-400">
            Make a group, add a deadline, and everyone sees who is done.
          </p>
        </div>
        <div className="flex flex-col items-center gap-2">
          <OpenSheetButton target="new-group" className="btn btn-primary min-h-12 px-7 text-[15px]">
            Create a group
          </OpenSheetButton>
          <OpenSheetButton
            target="join-group"
            className="min-h-11 px-3 text-sm font-semibold text-zinc-300 underline-offset-4 hover:text-white hover:underline"
          >
            I have an invite link
          </OpenSheetButton>
        </div>
        <div className="mt-2 w-full border-t border-white/10 pt-5 text-left">
          <GettingStarted
            steps={[
              { label: "Create a group", done: false },
              { label: "Add a deadline", done: false },
              { label: "Invite your crew", done: false },
            ]}
          />
        </div>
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
      </section>
    );
  }

  const byId = new Map(groups.map((g) => [g.id, g]));
  const now = DateTime.utc();
  const nowIso = now.toISO() ?? "";

  // RLS: only your groups. Ended events are deleted, so this is everything that is left.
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
  const events = upcoming ?? [];
  const agenda = buildAgenda(events, timezone, now);
  const nextByGroup = new Map<string, (typeof events)[number]>();
  for (const e of events) if (!nextByGroup.has(e.group_id)) nextByGroup.set(e.group_id, e);

  const firstGroup = groups[0];
  const soloGroup = groups.find((g) => g.memberCount < 2);
  const hasDeadline = events.length > 0;
  const hasCrew = groups.some((g) => g.memberCount >= 2);
  const showChecklist = !hasDeadline || !hasCrew;

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-8">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            {firstName && (
              <p className="origin-left -rotate-2 font-marker text-lg text-accent">
                hey {firstName}!
              </p>
            )}
            <h1 className="mt-0.5 text-3xl font-bold tracking-tight sm:text-4xl">Your groups</h1>
          </div>
          <OpenSheetButton target="add-group" className="btn min-h-11 px-4">
            <span aria-hidden="true" className="text-lg leading-none">
              +
            </span>
            Group
          </OpenSheetButton>
        </div>
        {status}

        <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0">
          {groups.map((g) => {
            const next = nextByGroup.get(g.id);
            return (
              <li key={g.id} className="w-64 shrink-0 snap-start sm:w-auto">
                <Link
                  href={`/groups/${g.id}`}
                  className="card flex h-full flex-col gap-1 rounded-2xl! p-4 transition-colors hover:border-white/25"
                >
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-[3px]"
                      style={{ background: groupColor(g.id) }}
                    />
                    <span className="truncate font-bold">{g.name}</span>
                  </span>
                  <span className="text-[13px] text-zinc-400">
                    {g.memberCount < 2 ? "Just you so far" : `${g.memberCount} members`}
                  </span>
                  <span className="mt-1.5 truncate text-[13px] text-zinc-300">
                    {next ? (
                      <>
                        Next: {next.title} ·{" "}
                        <Countdown deadline={next.deadline_at} nowIso={nowIso} short />
                      </>
                    ) : (
                      <span className="text-zinc-400">No deadlines yet</span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      {showChecklist && firstGroup && (
        <GettingStarted
          steps={[
            { label: "Create a group", done: true },
            {
              label: "Add a deadline",
              done: hasDeadline,
              href: `/groups/${firstGroup.id}?new=1`,
            },
            {
              label: "Invite your crew",
              done: hasCrew,
              href: `/groups/${(soloGroup ?? firstGroup).id}`,
            },
          ]}
        />
      )}

      {/* 7.2 Ask about notifications once there is a deadline to be reminded of. */}
      {events[0] && <EnablePushCard eventTitle={events[0].title} />}

      <section aria-labelledby="due-heading" className="flex flex-col gap-4">
        <h2 id="due-heading" className="text-2xl font-bold tracking-tight">
          What&apos;s due
        </h2>
        {agenda.length === 0 ? (
          <div className="text-zinc-400">
            <p className="font-semibold text-zinc-200">All caught up.</p>
            <p className="mt-1 text-sm">
              Nothing is due in your groups. Ended deadlines are removed automatically.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {agenda.map((section) => {
              const soon = section.key === SOON_KEY;
              return (
                <section key={section.key} aria-labelledby={`day-${section.key}`}>
                  <div className="flex items-baseline gap-3">
                    <h3
                      id={`day-${section.key}`}
                      className={`text-base font-bold ${soon ? "text-spray" : ""}`}
                    >
                      {section.title}
                    </h3>
                    {section.subtitle && (
                      <span className="text-sm text-zinc-400">{section.subtitle}</span>
                    )}
                  </div>
                  <ul className="mt-1 flex flex-col divide-y divide-white/[0.07]">
                    {section.items.map(({ item: e, when }) => {
                      const g = byId.get(e.group_id);
                      const mine = e.completions.some((c) => c.user_id === user.id);
                      return (
                        <li key={e.id}>
                          <Link
                            href={`/groups/${e.group_id}/events/${e.id}`}
                            className="-mx-3 grid min-h-14 grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.04]"
                          >
                            <span className="text-sm font-semibold text-zinc-300 tabular-nums">
                              {when}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate font-semibold">{e.title}</span>
                              <span className="flex items-center gap-1.5 text-[13px] text-zinc-400">
                                <span
                                  aria-hidden="true"
                                  className="size-2 shrink-0 rounded-[2px]"
                                  style={{ background: groupColor(e.group_id) }}
                                />
                                <span className="truncate">{g?.name ?? "Group"}</span>
                              </span>
                            </span>
                            <span className="text-right text-sm font-semibold whitespace-nowrap">
                              {mine ? (
                                <span className="text-zinc-400">✓ Done</span>
                              ) : soon ? (
                                <span className="text-spray">
                                  <Countdown deadline={e.deadline_at} nowIso={nowIso} short />
                                </span>
                              ) : null}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </section>

      <Sheet id="add-group" title="Add a group">
        <CreateGroupForm />
        <div className="mt-2 flex flex-col gap-3 border-t border-white/10 pt-5">
          <p className="text-sm font-semibold text-zinc-300">Or join with an invite link</p>
          <JoinLinkForm secondary />
        </div>
      </Sheet>
    </section>
  );
}
