import type { MemberStatus } from "@/lib/events/status";
import { formatRelative } from "@/lib/time/format";

import { assignMember, markDone, sendNudge, undoDone, unassignMember } from "./actions";

const smallButton =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900";

type Props = {
  groupId: string;
  eventId: string;
  meId: string;
  rows: MemberStatus[];
  doneCount: number;
  total: number;
  canManage: boolean;
  isPast: boolean;
};

/** 5.1 Done/Undo, 5.2 who has finished, 5.3 nudge, 5.4 assignments. */
export function StatusPanel(props: Props) {
  const { groupId, eventId, meId, rows, doneCount, total, canManage, isPast } = props;
  const me = rows.find((r) => r.userId === meId);
  const percent = total === 0 ? 0 : Math.round((doneCount / total) * 100);
  const hidden = (
    <>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="eventId" value={eventId} />
    </>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Who has finished</h2>
        {me && (
          <form action={me.done ? undoDone : markDone}>
            {hidden}
            <button
              type="submit"
              className={
                me.done
                  ? "rounded-md border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700"
                  : "rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              }
            >
              {me.done ? "Undo done" : "Mark as done"}
            </button>
          </form>
        )}
      </div>

      <div>
        <p className="text-sm font-medium">
          {doneCount} of {total} done
        </p>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={doneCount}
          aria-label={`${doneCount} of ${total} members done`}
          className="mt-1 h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
        >
          <div className="h-full bg-emerald-600" style={{ width: `${percent}%` }} />
        </div>
      </div>

      <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
        {rows.map((r) => (
          <li key={r.userId} className="flex flex-col gap-2 p-3">
            <div className="flex items-center gap-3">
              <span
                className={
                  r.done
                    ? "rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                    : "rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                }
              >
                {r.done ? "Done" : "Pending"}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {r.name}
                  {r.userId === meId && <span className="text-zinc-500"> (you)</span>}
                </p>
                <p className="text-xs text-zinc-500">
                  {r.done && r.doneAt ? `Finished ${formatRelative(r.doneAt)}` : "Not done yet"}
                  {r.assigned && (
                    <>
                      {" · "}
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        Assigned{r.note ? `: ${r.note}` : ""}
                      </span>
                    </>
                  )}
                </p>
              </div>
              {!r.done && !isPast && r.userId !== meId && (
                <form action={sendNudge}>
                  {hidden}
                  <input type="hidden" name="userId" value={r.userId} />
                  <button type="submit" className={smallButton}>
                    Nudge
                  </button>
                </form>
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
                <form action={assignMember} className="flex justify-end gap-2">
                  {hidden}
                  <input type="hidden" name="userId" value={r.userId} />
                  <input
                    name="note"
                    maxLength={200}
                    placeholder="Task (optional)"
                    aria-label={`Task for ${r.name}`}
                    className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs sm:max-w-56 dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <button type="submit" className={smallButton}>
                    Assign
                  </button>
                </form>
              ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
