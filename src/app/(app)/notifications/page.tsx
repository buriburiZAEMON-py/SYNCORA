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
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">Reminders</h1>
          <p className="mt-1 text-sm text-zinc-400">
            {unread > 0 ? `${unread} unread` : "You're all caught up."}
          </p>
        </div>
        {unread > 0 && (
          <form action={markAllRead}>
            <button type="submit" className="btn min-h-10 px-4 text-sm">
              Mark all as read
            </button>
          </form>
        )}
      </div>

      {snoozeMessage && (
        <p role="status" className="glass rounded-2xl! px-4 py-3 text-sm">
          {snoozeMessage}
        </p>
      )}

      {items.length === 0 ? (
        <p className="glass p-6 text-center text-zinc-400">
          No reminders yet. They appear here at the times set on each event.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((n) => {
            const content = (
              <div className="flex items-start gap-3.5 p-4">
                <span
                  aria-hidden
                  className={`mt-2 size-2.5 shrink-0 rounded-full ${n.read_at ? "bg-white/15" : "bg-accent shadow-[0_0_10px_rgb(198_255_61/0.7)]"}`}
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className={`truncate ${n.read_at ? "text-zinc-300" : "font-bold"}`}>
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
                  </p>
                  <p className="text-sm text-zinc-400">
                    {n.body}
                    {n.events?.deadline_at && ` · ${formatInZone(n.events.deadline_at, timezone)}`}
                  </p>
                  <p className="text-xs text-zinc-500">{formatRelative(n.created_at)}</p>
                </div>
              </div>
            );
            const choices = snoozable.get(n.id);
            return (
              <li
                key={n.id}
                className={`glass overflow-hidden ${n.read_at ? "opacity-80" : "border-accent/30!"}`}
              >
                {n.link ? (
                  <Link href={n.link} className="block rounded-[inherit] hover:bg-white/4">
                    {content}
                  </Link>
                ) : (
                  content
                )}
                {choices && n.events && n.event_id && (
                  <form
                    action={snoozeReminders}
                    className="flex flex-wrap items-center gap-2 px-4 pb-4 pl-10 text-sm"
                  >
                    <input type="hidden" name="groupId" value={n.events.group_id} />
                    <input type="hidden" name="eventId" value={n.event_id} />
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
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
