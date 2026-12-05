"use client";

import { useRef, type ReactNode } from "react";

import { forgetThisDevice } from "@/lib/pwa/push-client";

/**
 * Log out, first removing this device's push subscription (at most 3 seconds), so the next
 * person on a shared computer doesn't get your reminders. Without JavaScript the form still
 * logs out normally.
 */
export function LogoutButton({
  action,
  className,
  role,
  children = "Log out",
}: {
  action: () => Promise<void>;
  className?: string;
  role?: "menuitem";
  children?: ReactNode;
}) {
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
      <button type="submit" className={className} role={role}>
        {children}
      </button>
    </form>
  );
}
