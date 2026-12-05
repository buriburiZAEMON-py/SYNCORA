import { Avatar } from "@/components/ui/avatar";
import type { MemberStatus } from "@/lib/events/status";
import type { AvatarKey } from "@/lib/profiles/avatars";
import { formatRelative } from "@/lib/time/format";

import { assignMember, sendNudge, unassignMember } from "./actions";

const smallButton = "btn min-h-9 px-3 text-xs";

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
};

/**
 * 5.2 who has finished, 5.3 nudge, 5.4 assignments (9B.4 look). Your own Mark as done button
 * sits in the event card at the top. The bar animates to its new width when someone finishes.
 */
export function StatusPanel(props: Props) {
  const { groupId, eventId, meId, rows, avatars, doneCount, total, canManage, isPast } = props;
  const percent = total === 0 ? 0 : Math.round((doneCount / total) * 100);
  const hidden = (
    <>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="eventId" value={eventId} />
    </>
  );

  return (
    <section className="glass flex flex-col gap-3.5 p-5" aria-labelledby="done-heading">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="done-heading" className="text-lg font-bold">
          Who&apos;s done
        </h2>
        <span className="font-bold tabular-nums">
          {doneCount} of {total}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={doneCount}
        aria-label={`${doneCount} of ${total} members done`}
        className="h-2.5 w-full overflow-hidden rounded-full bg-white/10"
      >
        <div
          className="h-full rounded-full bg-accent shadow-[0_0_16px_rgb(198_255_61/0.5)] transition-[width] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>

      <ul className="flex flex-col divide-y divide-white/8">
        {rows.map((r) => (
          <li key={r.userId} className="flex flex-col gap-2 py-3 first:pt-1 last:pb-0">
            <div className="flex items-center gap-3">
              <Avatar kind={avatars[r.userId] ?? "rocket"} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {r.name}
                  {r.userId === meId && <span className="font-normal text-zinc-400"> (you)</span>}
                </p>
                <p className="text-xs text-zinc-400">
                  {r.done && r.doneAt ? `Finished ${formatRelative(r.doneAt)}` : "Not done yet"}
                  {r.assigned && (
                    <>
                      {" · "}
                      <span className="font-medium text-zinc-200">
                        Assigned{r.note ? `: ${r.note}` : ""}
                      </span>
                    </>
                  )}
                </p>
              </div>
              {!r.done && !isPast && r.userId !== meId ? (
                <form action={sendNudge}>
                  {hidden}
                  <input type="hidden" name="userId" value={r.userId} />
                  <button type="submit" className={`${smallButton} text-[#ffb8dc]`}>
                    Nudge
                  </button>
                </form>
              ) : (
                <span
                  className={`text-[13px] font-semibold ${r.done ? "text-accent" : "text-zinc-400"}`}
                >
                  {r.done ? "Done" : "Pending"}
                </span>
              )}
            </div>

            {canManage &&
              (r.assigned ? (
                <form action={unassignMember} className="flex justify-end">
                  {hidden}
                  <input type="hidden" name="userId" value={r.userId} />
                  <button type="submit" className={smallButton}>
                    Unassign
                  </button>
                </form>
              ) : (
                <form action={assignMember} className="flex justify-end gap-2 pl-[2.875rem]">
                  {hidden}
                  <input type="hidden" name="userId" value={r.userId} />
                  <input
                    name="note"
                    maxLength={200}
                    placeholder="Task (optional)"
                    aria-label={`Task for ${r.name}`}
                    className="field min-h-9 min-w-0 flex-1 text-xs"
                  />
                  <button type="submit" className={smallButton}>
                    Assign
                  </button>
                </form>
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
