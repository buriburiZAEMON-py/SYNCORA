"use client";

import { useOptimistic, useTransition } from "react";

type Action = (formData: FormData) => Promise<void>;

/**
 * 5.1 Mark as done / Undo with the approved micro-interaction (9B.6): the button turns into a
 * tick at once (optimistic), the tick pops in, and the progress bar on the page fills as the
 * server confirms. It is a plain form, so it also works before JavaScript loads.
 */
export function MarkDoneButton({
  groupId,
  eventId,
  done,
  markDone,
  undoDone,
  back,
}: {
  groupId: string;
  eventId: string;
  done: boolean;
  markDone: Action;
  undoDone: Action;
  /** "group": stay on the group page afterwards (its spotlight card). */
  back?: "group";
}) {
  const [shown, setShown] = useOptimistic(done);
  const [, startTransition] = useTransition();

  return (
    <form
      action={done ? undoDone : markDone}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(async () => {
          setShown(!done);
          await (done ? undoDone : markDone)(data);
        });
      }}
    >
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="eventId" value={eventId} />
      {back && <input type="hidden" name="back" value={back} />}
      <button
        type="submit"
        aria-pressed={shown}
        className={`flex min-h-14 w-full items-center justify-center gap-2.5 rounded-full px-6 text-[17px] font-bold transition-[background-color,color,transform] duration-300 active:scale-[.97] motion-reduce:transition-none motion-reduce:active:scale-100 ${
          shown
            ? "border border-accent/40 bg-accent/14 text-[#d9ff8a] hover:bg-accent/20"
            : "bg-accent text-[#141418] hover:bg-[#d6ff70]"
        }`}
      >
        <svg
          key={shown ? "tick-on" : "tick-off"}
          aria-hidden="true"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={
            shown ? "motion-safe:animate-[tick-pop_.45s_cubic-bezier(.2,1.6,.4,1)]" : undefined
          }
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
        {shown ? "Done · tap to undo" : "Mark as done"}
      </button>
    </form>
  );
}
