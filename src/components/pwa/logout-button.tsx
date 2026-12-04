"use client";

import { useRef } from "react";

import { forgetThisDevice } from "@/lib/pwa/push-client";

/**
 * Log out, first removing this device's push subscription (at most 3 seconds), so the next
 * person on a shared computer doesn't get your reminders. Without JavaScript the form still
 * logs out normally.
 */
export function LogoutButton({ action }: { action: () => Promise<void> }) {
  const form = useRef<HTMLFormElement>(null);
  const cleaned = useRef(false);

  return (
    <form
      ref={form}
      action={action}
      onSubmit={(e) => {
        if (cleaned.current) return;
        e.preventDefault();
        cleaned.current = true;
        void forgetThisDevice().finally(() => form.current?.requestSubmit());
      }}
    >
      <button
        type="submit"
        className="rounded-md px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 dark:text-zinc-300 dark:hover:bg-zinc-900"
      >
        Log out
      </button>
    </form>
  );
}
