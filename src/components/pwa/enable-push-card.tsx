"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";

import { currentSubscription, pushSupport, turnOnPush } from "@/lib/pwa/push-client";

const DISMISSED_KEY = "syncora.push-card-dismissed";

/**
 * 7.2 "A sensible moment": shown on your groups list once you're in a group (so reminders
 * matter), only if this device hasn't decided yet. The browser's permission prompt appears
 * only after "Turn on" is pressed. "Not now" hides it on this device.
 */
export function EnablePushCard() {
  const [view, setView] = useState<"hidden" | "ask" | "ios" | "done" | "blocked">("hidden");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    void (async () => {
      if (localStorage.getItem(DISMISSED_KEY)) return;
      const support = pushSupport();
      if (support === "ios-install-first") {
        if (active) setView("ios");
        return;
      }
      if (support !== "ok" || Notification.permission !== "default") return;
      if (await currentSubscription()) return;
      if (active) setView("ask");
    })();
    return () => {
      active = false;
    };
  }, []);

  if (view === "hidden") return null;

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, "1");
    setView("hidden");
  };

  return (
    <aside className="flex flex-col gap-2 rounded-lg border border-sky-200 bg-sky-50 p-4 text-sm dark:border-sky-900 dark:bg-sky-950">
      {view === "done" ? (
        <p>Notifications are on for this device.</p>
      ) : view === "blocked" ? (
        <p>
          Notifications weren&apos;t turned on. You can change this any time in{" "}
          <Link href="/profile" className="underline">
            your profile
          </Link>
          .
        </p>
      ) : view === "ios" ? (
        <p>
          Want reminders on your iPhone? Add SYNCORA to your Home Screen first (Share → Add to Home
          Screen), then turn notifications on in{" "}
          <Link href="/profile" className="underline">
            your profile
          </Link>
          .
        </p>
      ) : (
        <p>Get a notification on this device when a deadline reminder is due.</p>
      )}
      <div className="flex gap-2">
        {view === "ask" && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await turnOnPush();
                setView(result === "saved" ? "done" : "blocked");
              })
            }
            className="rounded-md bg-zinc-900 px-3 py-1.5 font-medium text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {pending ? "Turning on…" : "Turn on"}
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          className="rounded-md px-3 py-1.5 text-zinc-700 hover:bg-sky-100 dark:text-zinc-300 dark:hover:bg-sky-900"
        >
          {view === "ask" || view === "ios" ? "Not now" : "Close"}
        </button>
      </div>
    </aside>
  );
}
