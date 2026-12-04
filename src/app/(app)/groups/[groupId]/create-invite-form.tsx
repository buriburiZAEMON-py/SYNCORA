"use client";

import { useActionState, useState, useSyncExternalStore } from "react";

import type { ActionResult } from "@/lib/actions";
import { INVITE_EXPIRY_OPTIONS, INVITE_MAX_USES_OPTIONS } from "@/lib/validation/groups";

import { createInvite } from "./actions";

// The page origin, read only in the browser ("" during server rendering, so no crash and no
// hydration mismatch when the form is submitted without JavaScript).
const noSubscribe = () => () => {};
const useOrigin = () =>
  useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "",
  );

const selectClass =
  "rounded-md border border-zinc-300 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-950";

/** 3.3 Make an invite link. The full link is shown once; after that only its status is visible. */
export function CreateInviteForm({ groupId }: { groupId: string }) {
  const [state, formAction, pending] = useActionState<
    ActionResult<{ token: string }> | null,
    FormData
  >(createInvite, null);
  const [copied, setCopied] = useState(false);
  const origin = useOrigin();
  const link = state?.ok ? `${origin}/join/${state.data.token}` : null;

  return (
    <div className="flex flex-col gap-3">
      <form
        action={formAction}
        onSubmit={() => setCopied(false)}
        className="flex flex-wrap items-end gap-3"
      >
        <input type="hidden" name="groupId" value={groupId} />
        <label className="flex flex-col gap-1 text-sm">
          Expires after
          <select name="expiresInHours" defaultValue="168" className={selectClass}>
            {INVITE_EXPIRY_OPTIONS.map((o) => (
              <option key={o.hours} value={o.hours}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Max uses
          <select name="maxUses" defaultValue="" className={selectClass}>
            <option value="">No limit</option>
            {INVITE_MAX_USES_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n === 1 ? "1 (single use)" : n}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? "Creating…" : "Create invite link"}
        </button>
      </form>

      {state && !state.ok && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {state.message}
        </p>
      )}

      {link && (
        <div className="flex flex-col gap-2 rounded-md border border-emerald-300 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950">
          <p className="text-sm font-medium">Copy this link now. It won&apos;t be shown again.</p>
          <div className="flex gap-2">
            <input
              readOnly
              value={link}
              aria-label="Invite link"
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
            />
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(link).then(() => setCopied(true));
              }}
              className="rounded-md border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
