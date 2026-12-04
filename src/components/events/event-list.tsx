import Link from "next/link";

import { Countdown } from "@/components/events/countdown";
import { formatInZone } from "@/lib/time/deadline";

export type EventListItem = { id: string; title: string; deadline_at: string };

/** 4.3 One list of events (upcoming or past) with each deadline in the viewer's zone. */
export function EventList({
  groupId,
  events,
  timezone,
  nowIso,
  emptyText,
}: {
  groupId: string;
  events: EventListItem[];
  timezone: string;
  nowIso: string;
  emptyText: string;
}) {
  if (events.length === 0) return <p className="text-sm text-zinc-500">{emptyText}</p>;
  return (
    <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {events.map((e) => (
        <li key={e.id}>
          <Link
            href={`/groups/${groupId}/events/${e.id}`}
            className="flex items-center justify-between gap-3 p-3 hover:bg-zinc-50 focus-visible:outline-2 dark:hover:bg-zinc-900"
          >
            <div className="min-w-0">
              <p className="truncate font-medium">{e.title}</p>
              <p className="text-xs text-zinc-500">{formatInZone(e.deadline_at, timezone)}</p>
            </div>
            <span className="shrink-0 text-sm font-medium tabular-nums">
              <Countdown deadline={e.deadline_at} nowIso={nowIso} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
