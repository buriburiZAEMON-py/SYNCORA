import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DateTime } from "luxon";

import { snoozeReminders } from "@/app/(app)/groups/[groupId]/events/[eventId]/actions";

import { getCurrentUser } from "@/lib/auth/current-user";
import { getMyTimezone } from "@/lib/profiles/queries";
import { availableSnoozes, SNOOZE_MESSAGES } from "@/lib/reminders/snooze";
import { formatInZone } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";

import { markAllRead } from "./actions";

export const metadata: Metadata = { title: "Reminders · SYNCORA" };

/**
 * 6.4 In-app reminder list: newest first, unread highlighted, each links to its event.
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
  // 9A Update notifications disappear once their event is over (then the purge deletes them).
  const nowIso = new Date().toISOString();
  const items = (notifications ?? []).filter(
    (n) => n.kind !== "update" || (n.events?.deadline_at ?? "") > nowIso,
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

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Reminders</h1>
        {unread > 0 && (
          <form action={markAllRead}>
            <button
              type="submit"
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Mark all as read
            </button>
          </form>
        )}
      </div>

      {snoozeMessage && (
        <p role="status" className="rounded-md bg-zinc-100 p-3 text-sm dark:bg-zinc-900">
          {snoozeMessage}
        </p>
      )}

      {items.length === 0 ? (
        <p className="text-zinc-600 dark:text-zinc-400">
          No reminders yet. They appear here at the times set on each event.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {items.map((n) => {
            const content = (
              <div className="flex items-start gap-3 p-3">
                <span
                  aria-hidden
                  className={`mt-2 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-sky-600"}`}
                />
                <div className="min-w-0 flex-1">
                  <p className={`truncate ${n.read_at ? "" : "font-semibold"}`}>
                    {n.kind === "update" && (
                      <span className="mr-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                        Update
                      </span>
                    )}
                    {n.kind === "digest" && (
                      <span className="mr-2 rounded bg-violet-100 px-1.5 py-0.5 text-xs font-medium text-violet-800 dark:bg-violet-950 dark:text-violet-200">
                        Weekly
                      </span>
                    )}
                    {n.title}
                    {!n.read_at && <span className="sr-only"> (unread)</span>}
                  </p>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    {n.body}
                    {n.events?.deadline_at && ` · ${formatInZone(n.events.deadline_at, timezone)}`}
                  </p>
                  <p className="text-xs text-zinc-500">{formatRelative(n.created_at)}</p>
                </div>
              </div>
            );
            const choices = snoozable.get(n.id);
            return (
              <li key={n.id}>
                {n.link ? (
                  <Link
                    href={n.link}
                    className="block hover:bg-zinc-50 focus-visible:outline-2 dark:hover:bg-zinc-900"
                  >
                    {content}
                  </Link>
                ) : (
                  content
                )}
                {choices && n.events && n.event_id && (
                  <form
                    action={snoozeReminders}
                    className="flex flex-wrap items-center gap-2 px-3 pb-3 pl-8 text-sm"
                  >
                    <input type="hidden" name="groupId" value={n.events.group_id} />
                    <input type="hidden" name="eventId" value={n.event_id} />
                    <input type="hidden" name="back" value="notifications" />
                    <span className="text-zinc-600 dark:text-zinc-400">Snooze:</span>
                    {choices.map((c) => (
                      <button
                        key={c.option}
                        type="submit"
                        name="option"
                        value={c.option}
                        className="rounded-md border border-zinc-300 px-2 py-1 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                      >
                        {c.label}
                      </button>
                    ))}
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
