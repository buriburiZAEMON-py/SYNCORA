"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { inviteTokenFromInput } from "@/lib/invites/link";

/** Paste an invite link from a friend and go to its join page (which checks it). */
export function JoinLinkForm({ secondary = false }: { secondary?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState(false);
  const inputId = useId();

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const value = new FormData(e.currentTarget).get("link");
        const token = typeof value === "string" ? inviteTokenFromInput(value) : null;
        setError(!token);
        if (token) router.push(`/join/${token}`);
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="text-sm text-zinc-300">
          Invite link
        </label>
        <input
          id={inputId}
          name="link"
          required
          autoComplete="off"
          placeholder="https://…/join/…"
          aria-invalid={error}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className="field"
        />
        {error && (
          <p id={`${inputId}-error`} role="alert" className="text-sm text-[#ff9a9a]">
            That doesn&apos;t look like a SYNCORA invite link. Copy the whole link and try again.
          </p>
        )}
      </div>
      <button type="submit" className={`btn min-h-12 w-full ${secondary ? "" : "btn-primary"}`}>
        Open invite
      </button>
    </form>
  );
}
