import { Avatar } from "@/components/ui/avatar";
import { OpenSheetButton } from "@/components/ui/sheet";
import type { MemberStatus } from "@/lib/events/status";
import type { AvatarKey } from "@/lib/profiles/avatars";
import { formatRelative } from "@/lib/time/format";

import { assignMember, sendNudge, unassignMember } from "./actions";

export const WHO_SHEET = "who-is-done";

/**
 * 5.2 "3 of 5 done": the count and bar on the page, the names one tap away (declutter pass:
 * apps like Google Classroom show the count first and the list on tap). The bar animates to
 * its new width when someone finishes (approved motion).
 */
export function DoneSummary({ doneCount, total }: { doneCount: number; total: number }) {
  const percent = total === 0 ? 0 : Math.round((doneCount / total) * 100);
  return (
    <OpenSheetButton
      target={WHO_SHEET}
      className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] flex-col gap-2 rounded-xl px-2 py-1.5 text-left hover:bg-white/[0.05]"
    >
      <span className="flex w-full items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold">
          {doneCount} of {total} done
        </span>
        <span className="text-zinc-400">See who ›</span>
      </span>
      {/* Inside a button the bar is decoration; the text above says the same. */}
      <span
        aria-hidden="true"
        className="block h-1.5 w-full overflow-hidden rounded-full bg-white/10"
      >
        <span
          className="block h-full rounded-full bg-accent transition-[width] duration-700 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </span>
    </OpenSheetButton>
  );
}

type Props = {
  groupId: string;
  eventId: string;
  meId: string;
  rows: MemberStatus[];
  avatars: Record<string, AvatarKey>;
  canManage: boolean;
  isPast: boolean;
};

/**
 * 5.2 who has finished, 5.3 nudge, 5.4 assignments, inside the "Who's done" sheet. Pending
 * people come first, since they are the ones you might nudge.
 */
export function WhoIsDone(props: Props) {
  const { groupId, eventId, meId, rows, avatars, canManage, isPast } = props;
  const pending = rows.filter((r) => !r.done);
  const done = rows.filter((r) => r.done);
  const hidden = (
    <>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="eventId" value={eventId} />
    </>
  );

  const row = (r: MemberStatus) => (
    <li key={r.userId} className="flex flex-col gap-1.5 py-2.5">
      <div className="flex items-center gap-3">
        <span className={`rounded-full ${r.done ? "shadow-[0_0_0_2px_#c6ff3d]" : ""}`}>
          <Avatar kind={avatars[r.userId] ?? "rocket"} size={32} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{r.userId === meId ? "You" : r.name}</p>
          <p className="truncate text-xs text-zinc-400">
            {r.done && r.doneAt ? `Done ${formatRelative(r.doneAt)}` : "Not done yet"}
            {r.assigned && <span className="text-zinc-200"> · {r.note ? r.note : "assigned"}</span>}
          </p>
        </div>
        {!r.done && !isPast && r.userId !== meId && (
          <form action={sendNudge}>
            {hidden}
            <input type="hidden" name="userId" value={r.userId} />
            <button
              type="submit"
              aria-label={`Nudge ${r.name}`}
              className="btn min-h-10 px-4 text-sm"
            >
              Nudge
            </button>
          </form>
        )}
      </div>

      {canManage &&
        (r.assigned ? (
          <form action={unassignMember} className="pl-11">
            {hidden}
            <input type="hidden" name="userId" value={r.userId} />
            <button type="submit" className="min-h-8 text-xs text-zinc-400 hover:text-white">
              Remove task
            </button>
          </form>
        ) : (
          <details className="group pl-11">
            <summary className="inline-flex min-h-8 cursor-pointer list-none items-center text-xs text-zinc-400 hover:text-white [&::-webkit-details-marker]:hidden">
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
                className="field min-h-10 min-w-0 flex-1 text-sm"
              />
              <button type="submit" className="btn min-h-10 px-3.5 text-sm">
                Assign
              </button>
            </form>
          </details>
        ))}
    </li>
  );

  return (
    <div className="flex flex-col gap-5">
      {pending.length > 0 && (
        <section aria-labelledby="pending-heading">
          <h3
            id="pending-heading"
            className="text-xs font-semibold tracking-[0.12em] text-zinc-400 uppercase"
          >
            Not done yet ({pending.length})
          </h3>
          <ul className="flex flex-col divide-y divide-white/8">{pending.map(row)}</ul>
        </section>
      )}
      {done.length > 0 && (
        <section aria-labelledby="done-heading">
          <h3
            id="done-heading"
            className="text-xs font-semibold tracking-[0.12em] text-zinc-400 uppercase"
          >
            Done ({done.length})
          </h3>
          <ul className="flex flex-col divide-y divide-white/8">{done.map(row)}</ul>
        </section>
      )}
    </div>
  );
}
