"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";

import { currentSubscription, pushSupport, turnOnPush } from "@/lib/pwa/push-client";

const DISMISSED_KEY = "syncora.push-card-dismissed";

/**
 * 7.2 "A sensible moment": shown on Home once one of your groups has a deadline, so the
 * benefit is obvious (declutter pass), and only if this device hasn't decided yet. The browser's permission prompt appears
 * only after "Turn on" is pressed. "Not now" hides it on this device.
 */
export function EnablePushCard({ eventTitle }: { eventTitle?: string }) {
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
    <aside className="card flex flex-wrap items-center justify-between gap-4 rounded-[1.25rem]! px-5 py-4 text-sm">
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
        <p>
          {eventTitle
            ? `Want a ping on this device before "${eventTitle}" is due?`
            : "Get a notification on this device when a deadline reminder is due."}
        </p>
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
            className="btn border-white bg-white text-[#141418] hover:bg-zinc-200"
          >
            {pending ? "Turning on…" : "Turn on"}
          </button>
        )}
        <button type="button" onClick={dismiss} className="btn border-transparent text-zinc-300">
          {view === "ask" || view === "ios" ? "Not now" : "Close"}
        </button>
      </div>
    </aside>
  );
}
