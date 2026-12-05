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

const selectClass = "field";

/**
 * 3.3 Make an invite link (the group's "Invite your crew" card and the Invite links sheet).
 * The full link is shown once; after that only its status is visible.
 */
export function CreateInviteForm({
  groupId,
  secondary = false,
}: {
  groupId: string;
  /** Outline button, when the page already has its one lime button. */
  secondary?: boolean;
}) {
  const [state, formAction, pending] = useActionState<
    ActionResult<{ token: string }> | null,
    FormData
  >(createInvite, null);
  const [copied, setCopied] = useState(false);
  const origin = useOrigin();
  const link = state?.ok ? `${origin}/join/${state.data.token}` : null;

  return (
    <div className="flex flex-col gap-3">
      <form action={formAction} onSubmit={() => setCopied(false)} className="flex flex-col gap-3">
        <input type="hidden" name="groupId" value={groupId} />
        {/* Declutter pass: the defaults (a week, no limit) suit most groups. */}
        <details className="group">
          <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-sm text-zinc-400 hover:text-white [&::-webkit-details-marker]:hidden">
            Link options: expires in a week, no use limit
            <span aria-hidden="true" className="group-open:rotate-180">
              ▾
            </span>
          </summary>
          <div className="mt-2 flex flex-wrap gap-2.5">
            <label className="flex flex-1 flex-col gap-1.5 text-sm text-zinc-300">
              Expires after
              <select name="expiresInHours" defaultValue="168" className={selectClass}>
                {INVITE_EXPIRY_OPTIONS.map((o) => (
                  <option key={o.hours} value={o.hours}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-1 flex-col gap-1.5 text-sm text-zinc-300">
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
          </div>
        </details>
        <button
          type="submit"
          disabled={pending}
          className={`btn min-h-12 w-full ${secondary ? "" : "btn-primary"}`}
        >
          {pending ? "Creating…" : "Create invite link"}
        </button>
      </form>

      {state && !state.ok && (
        <p role="alert" className="text-sm text-[#ff9a9a]">
          {state.message}
        </p>
      )}

      {link && (
        <div className="flex flex-col gap-2 rounded-2xl border border-accent/40 bg-accent/10 p-3">
          <p className="text-sm font-medium">Copy this link now. It won&apos;t be shown again.</p>
          <div className="flex gap-2">
            <input
              readOnly
              value={link}
              aria-label="Invite link"
              onFocus={(e) => e.currentTarget.select()}
              className="field min-w-0 flex-1 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(link).then(() => setCopied(true));
              }}
              className="btn"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
