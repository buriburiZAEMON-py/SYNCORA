import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/current-user";
import { getMyTimezone } from "@/lib/profiles/queries";
import { formatInZone } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";

import { markAllRead } from "./actions";

export const metadata: Metadata = { title: "Reminders · SYNCORA" };

/** 6.4 In-app reminder list: newest first, unread highlighted, each links to its event. */
export default async function NotificationsPage() {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  const [timezone, { data: notifications, error }] = await Promise.all([
    getMyTimezone(supabase, user.id),
    supabase
      .from("notifications")
      .select("id, kind, title, body, link, read_at, created_at, events(deadline_at)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  if (error) throw new Error("Could not load reminders.");
  const items = notifications ?? [];
  const unread = items.filter((n) => !n.read_at).length;

  return (
    <section className="flex flex-col gap-4">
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
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
