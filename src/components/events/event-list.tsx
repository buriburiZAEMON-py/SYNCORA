import Link from "next/link";
import { DateTime } from "luxon";

import { Countdown } from "@/components/events/countdown";
import { EVENT_TEMPLATES } from "@/lib/events/templates";
import { formatInZone } from "@/lib/time/deadline";

export type EventListItem = {
  id: string;
  title: string;
  deadline_at: string;
  category?: string | null;
  completions: { user_id: string }[];
};

/** Under a day left: the countdown turns pink so the urgent ones stand out. */
export function isDueSoon(deadline: string, nowIso: string): boolean {
  const hours = DateTime.fromISO(deadline).diff(DateTime.fromISO(nowIso), "hours").hours;
  return hours >= 0 && hours < 24;
}

export function categoryLabel(category: string | null | undefined): string | null {
  return EVENT_TEMPLATES.find((t) => t.key === category)?.label ?? null;
}

/**
 * 4.3 One list of events (upcoming or past) as glass cards (9B.3): type, deadline in the
 * viewer's zone, how many members are done (5.2), a live countdown and whether you're done.
 * Completions only ever belong to current members.
 */
export function EventList({
  groupId,
  events,
  timezone,
  nowIso,
  memberCount,
  meId,
  emptyText,
}: {
  groupId: string;
  events: EventListItem[];
  timezone: string;
  nowIso: string;
  memberCount: number;
  meId: string;
  emptyText: string;
}) {
  if (events.length === 0) return <p className="text-sm text-zinc-400">{emptyText}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {events.map((e) => {
        const done = e.completions.length;
        const mine = e.completions.some((c) => c.user_id === meId);
        const pct = memberCount > 0 ? Math.min(100, Math.round((done / memberCount) * 100)) : 0;
        const past = e.deadline_at < nowIso;
        const soon = isDueSoon(e.deadline_at, nowIso);
        const label = categoryLabel(e.category);
        return (
          <li key={e.id}>
            <Link
              href={`/groups/${groupId}/events/${e.id}`}
              className="glass flex flex-wrap items-center gap-4 rounded-[1.25rem]! px-5 py-4 transition-colors hover:border-white/35"
            >
              <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[13px] text-zinc-400">
                  {label && (
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-zinc-300">
                      {label}
                    </span>
                  )}
                  <span>{formatInZone(e.deadline_at, timezone)}</span>
                </div>
                <p className="truncate text-lg font-bold">{e.title}</p>
                <div className="flex max-w-80 items-center gap-2.5">
                  <div
                    className="h-1.5 flex-1 rounded-full bg-white/10"
                    role="progressbar"
                    aria-label="Members done"
                    aria-valuemin={0}
                    aria-valuemax={memberCount}
                    aria-valuenow={done}
                  >
                    <div className="h-1.5 rounded-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-[13px] whitespace-nowrap text-zinc-300">
                    {done} of {memberCount} done
                  </span>
                </div>
              </div>
              <div className="ml-auto text-right">
                <p
                  className={`text-xl font-bold tabular-nums ${past ? "text-zinc-400" : soon ? "text-spray" : "text-white"}`}
                >
                  <Countdown deadline={e.deadline_at} nowIso={nowIso} />
                </p>
                <p
                  className={`mt-0.5 text-[13px] font-semibold ${mine ? "text-accent" : "text-zinc-400"}`}
                >
                  {mine ? "✓ You're done" : past ? "Ended" : "Your turn"}
                </p>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
