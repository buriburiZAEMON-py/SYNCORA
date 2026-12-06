"use client";

import Link from "next/link";
import { useActionState, useId } from "react";

import type { DeleteAccountState } from "@/app/(app)/actions";
import { CloseSheetButton, Sheet } from "@/components/ui/sheet";

export const DELETE_ACCOUNT_SHEET = "delete-account";

/**
 * The confirm window for Delete account, opened only from the avatar menu. You type DELETE;
 * if you still own groups with other members, they are listed with a link to hand them over.
 */
export function DeleteAccountSheet({
  action,
}: {
  action: (prev: DeleteAccountState, formData: FormData) => Promise<DeleteAccountState>;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const inputId = useId();
  const errorId = useId();

  return (
    <Sheet id={DELETE_ACCOUNT_SHEET} title="Delete account?" description="This can't be undone.">
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-zinc-300">
        <li>Your profile, done marks, reminders, devices and calendar links are deleted.</li>
        <li>Your updates and replies are removed from every event.</li>
        <li>You leave every group. A group you own alone is deleted.</li>
        <li>If you own a group with other members, hand it over first.</li>
      </ul>

      <form action={formAction} className="flex flex-col gap-3">
        <label htmlFor={inputId} className="text-sm font-semibold">
          Type <span className="font-mono text-[#ffb3b3]">DELETE</span> to confirm
        </label>
        <input
          id={inputId}
          name="confirm"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={state.message ? true : undefined}
          aria-describedby={state.message ? errorId : undefined}
          className="field"
        />

        {state.message ? (
          <div
            id={errorId}
            role="alert"
            className="rounded-2xl border border-amber-300/40 bg-amber-300/10 px-4 py-3 text-sm text-amber-100"
          >
            <p>{state.message}</p>
            {state.groups?.length ? (
              <ul className="mt-2 flex flex-col gap-1">
                {state.groups.map((g) => (
                  <li key={g.id}>
                    <Link
                      href={`/groups/${g.id}`}
                      onClick={(e) => e.currentTarget.closest("dialog")?.close()}
                      className="font-semibold underline underline-offset-2 hover:text-white"
                    >
                      {g.name}
                    </Link>{" "}
                    <span className="text-amber-100/70">(⋯ → Leave group to hand it over)</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        <div className="mt-1 flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={pending}
            className="btn min-h-11 flex-1 border-red-400/50 bg-red-500/15 text-[#ffb3b3] hover:bg-red-500/25 disabled:opacity-60"
          >
            {pending ? "Deleting…" : "Delete my account"}
          </button>
          <CloseSheetButton className="btn min-h-11 flex-1">Cancel</CloseSheetButton>
        </div>
      </form>
    </Sheet>
  );
}
