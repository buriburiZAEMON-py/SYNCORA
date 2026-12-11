import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DateTime } from "luxon";

import { snoozeReminders } from "@/app/(app)/groups/[groupId]/events/[eventId]/actions";

import { Countdown } from "@/components/events/countdown";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getMyTimezone } from "@/lib/profiles/queries";
import { availableSnoozes, SNOOZE_MESSAGES } from "@/lib/reminders/snooze";
import { formatInZone } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";

import { markAllRead } from "./actions";

export const metadata: Metadata = { title: "Reminders · SYNCORA" };

/**
 * 6.4 In-app reminder list (glass dock, owner pick D): the most urgent unfinished reminder on
 * top, then the rest under Today and Earlier, unread marked, each links to its event.
 * 9.3 The newest reminder of an unfinished, upcoming event can be snoozed from here.
 */
export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ snooze?: string | string[] }>;
}) {
  const query = await searchParams;
  const snoozeKey = Array.isArray(query.snooze) ? query.snooze[0] : query.snooze;
  const snoozeMessage = snoozeKey ? (SNOOZE_MESSAGES[snoozeKey] ?? null) : null;
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const [timezone, { data: notifications, error }] = await Promise.all([
    getMyTimezone(supabase, user.id),
    supabase
      .from("notifications")
      .select(
        "id, kind, title, body, link, read_at, created_at, event_id, events(group_id, deadline_at)",
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  if (error) throw new Error("Could not load reminders.");
  // Anything about an event disappears once its deadline passes (the cleanup job then deletes it).
  const nowIso = new Date().toISOString();
  const items = (notifications ?? []).filter(
    (n) => !n.event_id || (n.events?.deadline_at ?? "") > nowIso,
  );
  const unread = items.filter((n) => !n.read_at).length;

  // Snooze buttons: only on the newest reminder per event, if you haven't finished it.
  const eventIds = [...new Set(items.map((n) => n.event_id).filter((id) => id !== null))];
  const { data: done } = eventIds.length
    ? await supabase
        .from("completions")
        .select("event_id")
        .eq("user_id", user.id)
        .in("event_id", eventIds)
    : { data: [] };
  const doneIds = new Set((done ?? []).map((c) => c.event_id));
  const now = DateTime.utc();
  const seen = new Set<string>();
  const snoozable = new Map<string, ReturnType<typeof availableSnoozes>>();
  for (const n of items) {
    if (n.kind !== "reminder" || !n.event_id || !n.events || seen.has(n.event_id)) continue;
    seen.add(n.event_id);
    if (doneIds.has(n.event_id)) continue;
    const choices = availableSnoozes(n.events.deadline_at, timezone, now);
    if (choices.length > 0) snoozable.set(n.id, choices);
  }

  // Glass dock (owner pick D): the most urgent unfinished reminder gets the big pink card.
  const hero = items.find(
    (n) => n.kind === "reminder" && n.event_id && n.events && !doneIds.has(n.event_id),
  );
  const rest = items.filter((n) => n.id !== hero?.id);
  const startOfToday = now.setZone(timezone).startOf("day");
  const isToday = (iso: string) => DateTime.fromISO(iso, { zone: "utc" }) >= startOfToday;
  const sections = [
    { key: "today", title: "Today", rows: rest.filter((n) => isToday(n.created_at)) },
    { key: "earlier", title: "Earlier", rows: rest.filter((n) => !isToday(n.created_at)) },
  ].filter((x) => x.rows.length > 0);
  const heroChoices = hero ? snoozable.get(hero.id) : undefined;

  return (
    <section className="mx-auto flex w-full max-w-[56rem] flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold tracking-tight sm:text-[2.4rem]">Reminders</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {unread > 0 ? `${unread} unread` : "You're all caught up."}
          </p>
        </div>
        {unread > 0 && (
          <form action={markAllRead}>
            <button type="submit" className="btn bg-white/[0.04] px-5">
              Mark all as read
            </button>
          </form>
        )}
      </div>

      {snoozeMessage && (
        <p role="status" className="panel rounded-2xl px-4 py-3 text-sm">
          {snoozeMessage}
        </p>
      )}

      {items.length === 0 ? (
        <p className="panel p-8 text-center text-zinc-400">
          No reminders yet. They appear here at the times set on each deadline.
        </p>
      ) : (
        <>
          {hero && hero.events && (
            <section
              aria-label="Most urgent"
              className="panel panel-pink flex flex-wrap items-center gap-x-6 gap-y-4 rounded-[1.75rem] p-6"
            >
              <div className="min-w-0 flex-1 basis-72">
                <p className="eyebrow text-spray">
                  Due {formatInZone(hero.events.deadline_at, timezone)}
                </p>
                <p className="mt-2 text-xl font-semibold break-words">{hero.title}</p>
                <p className="mt-1 text-sm text-zinc-400">{hero.body}</p>
              </div>
              <p className="text-2xl font-semibold text-spray">
                <Countdown deadline={hero.events.deadline_at} nowIso={nowIso} short />
              </p>
              <div className="flex flex-col items-stretch gap-1.5">
                {hero.link && (
                  <Link href={hero.link} className="btn btn-primary px-6">
                    Open deadline
                  </Link>
                )}
                {heroChoices && hero.event_id && (
                  <details>
                    <summary className="flex min-h-9 cursor-pointer list-none items-center justify-center text-[13px] text-zinc-300 [&::-webkit-details-marker]:hidden">
                      Snooze
                    </summary>
                    <SnoozeForm
                      groupId={hero.events.group_id}
                      eventId={hero.event_id}
                      choices={heroChoices}
                    />
                  </details>
                )}
              </div>
            </section>
          )}

          {sections.length > 0 && (
            <div className="panel rounded-[1.75rem] px-5 py-2 sm:px-7">
              {sections.map((section) => (
                <section key={section.key} aria-labelledby={`n-${section.key}`}>
                  <h2 id={`n-${section.key}`} className="eyebrow mt-4 mb-1">
                    {section.title}
                  </h2>
                  <ul className="flex flex-col divide-y divide-white/[0.07]">
                    {section.rows.map((n) => {
                      const choices = snoozable.get(n.id);
                      const content = (
                        <span className="flex items-center gap-3.5 py-3.5">
                          <span className="min-w-0 flex-1">
                            <span
                              className={`block truncate ${n.read_at ? "text-zinc-300" : "font-semibold"}`}
                            >
                              {n.kind === "update" && (
                                <span className="mr-2 rounded-full bg-spray/16 px-2 py-0.5 text-xs font-semibold text-[#ff8cc4]">
                                  Update
                                </span>
                              )}
                              {n.kind === "digest" && (
                                <span className="mr-2 rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold text-zinc-200">
                                  Weekly
                                </span>
                              )}
                              {n.title}
                              {!n.read_at && <span className="sr-only"> (unread)</span>}
                            </span>
                            <span className="mt-0.5 block truncate text-[13px] text-zinc-400">
                              {n.body}
                            </span>
                          </span>
                          <span className="shrink-0 text-[13px] text-zinc-400">
                            {formatRelative(n.created_at)}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-accent"}`}
                          />
                        </span>
                      );
                      return (
                        <li key={n.id}>
                          {n.link ? (
                            <Link href={n.link} className="block hover:text-white">
                              {content}
                            </Link>
                          ) : (
                            content
                          )}
                          {choices && n.events && n.event_id && (
                            <div className="-mt-1 pb-3.5">
                              <SnoozeForm
                                groupId={n.events.group_id}
                                eventId={n.event_id}
                                choices={choices}
                              />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function SnoozeForm({
  groupId,
  eventId,
  choices,
}: {
  groupId: string;
  eventId: string;
  choices: ReturnType<typeof availableSnoozes>;
}) {
  return (
    <form action={snoozeReminders} className="flex flex-wrap items-center gap-2 text-sm">
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="back" value="notifications" />
      <span className="text-zinc-400">Snooze:</span>
      {choices.map((c) => (
        <button
          key={c.option}
          type="submit"
          name="option"
          value={c.option}
          className="btn min-h-9 px-3.5 text-xs"
        >
          {c.label}
        </button>
      ))}
    </form>
  );
}
