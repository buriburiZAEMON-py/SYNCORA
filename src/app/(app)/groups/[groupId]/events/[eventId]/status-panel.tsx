import { Avatar } from "@/components/ui/avatar";
import type { MemberStatus } from "@/lib/events/status";
import type { AvatarKey } from "@/lib/profiles/avatars";
import { formatRelative } from "@/lib/time/format";

import { assignMember, sendNudge, unassignMember } from "./actions";

type Props = {
  groupId: string;
  eventId: string;
  meId: string;
  rows: MemberStatus[];
  avatars: Record<string, AvatarKey>;
  doneCount: number;
  total: number;
  canManage: boolean;
  isPast: boolean;
  /** Shown in the "Who's done" sheet, whose title already names it. */
  inSheet?: boolean;
};

/**
 * 5.2 who has finished, 5.3 nudge, 5.4 assignments, compact for the event page's summary
 * rail (9B clean layouts). Your own Mark as done button sits in the card above. The bar
 * animates to its new width when someone finishes.
 */
export function StatusPanel(props: Props) {
  const { groupId, eventId, meId, rows, avatars, doneCount, total, canManage, isPast, inSheet } =
    props;
  const percent = total === 0 ? 0 : Math.round((doneCount / total) * 100);
  const hidden = (
    <>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="eventId" value={eventId} />
    </>
  );

  return (
    <section className="flex flex-col gap-3" aria-labelledby="done-heading">
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="done-heading"
          className={`text-xs font-semibold tracking-[0.12em] text-zinc-400 uppercase ${inSheet ? "sr-only" : ""}`}
        >
          Who&apos;s done
        </h2>
        <span className="text-sm font-bold tabular-nums">
          <span className="text-accent">{doneCount}</span> of {total}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={doneCount}
        aria-label={`${doneCount} of ${total} members done`}
        className="h-2 w-full overflow-hidden rounded-full bg-white/10"
      >
        <div
          className="h-full rounded-full bg-[linear-gradient(90deg,#c6ff3d,#e4ff9a)] shadow-[0_0_16px_rgb(198_255_61/0.5)] transition-[width] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>

      <ul className="flex flex-col">
        {rows.map((r) => (
          <li key={r.userId} className="flex flex-col gap-1.5 py-2">
            <div className="flex items-center gap-2.5">
              <span
                className={`rounded-full ${r.done ? "shadow-[0_0_0_2px_#c6ff3d]" : "opacity-70"}`}
              >
                <Avatar kind={avatars[r.userId] ?? "rocket"} size={30} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {r.userId === meId ? "You" : r.name}
                </p>
                <p className="truncate text-xs text-zinc-400">
                  {r.done && r.doneAt ? `Done ${formatRelative(r.doneAt)}` : "Not done yet"}
                  {r.assigned && (
                    <span className="text-zinc-200"> · {r.note ? r.note : "assigned"}</span>
                  )}
                </p>
              </div>
              {!r.done && !isPast && r.userId !== meId ? (
                <form action={sendNudge}>
                  {hidden}
                  <input type="hidden" name="userId" value={r.userId} />
                  <button
                    type="submit"
                    aria-label={`Nudge ${r.name}`}
                    className="btn min-h-9 border-spray/45 px-3 text-xs text-[#ffb8dc] hover:bg-spray/15"
                  >
                    Nudge
                  </button>
                </form>
              ) : (
                <span
                  className={`text-xs font-semibold ${r.done ? "text-accent" : "text-zinc-400"}`}
                >
                  {r.done ? "✓ Done" : "Pending"}
                </span>
              )}
            </div>

            {canManage &&
              (r.assigned ? (
                <form action={unassignMember} className="pl-10">
                  {hidden}
                  <input type="hidden" name="userId" value={r.userId} />
                  <button type="submit" className="text-xs text-zinc-400 hover:text-white">
                    Remove task
                  </button>
                </form>
              ) : (
                <details className="group pl-10">
                  <summary className="cursor-pointer list-none text-xs text-zinc-400 hover:text-white [&::-webkit-details-marker]:hidden">
                    Assign a task
                  </summary>
                  <form action={assignMember} className="mt-1.5 flex gap-2">
                    {hidden}
                    <input type="hidden" name="userId" value={r.userId} />
                    <input
                      name="note"
                      maxLength={200}
                      placeholder="Task (optional)"
                      aria-label={`Task for ${r.name}`}
                      className="field min-h-9 min-w-0 flex-1 text-xs"
                    />
                    <button type="submit" className="btn min-h-9 px-3 text-xs">
                      Assign
                    </button>
                  </form>
                </details>
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
