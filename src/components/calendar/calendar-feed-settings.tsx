"use client";

import { useActionState, useState, useSyncExternalStore } from "react";

import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import type { ActionResult } from "@/lib/actions";

// The page origin, read only in the browser ("" during server rendering).
const noSubscribe = () => () => {};
const useOrigin = () =>
  useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "",
  );

type Props = {
  /** The working link, if there is one (its address is never shown again). */
  active: { created: string; lastUsed: string | null } | null;
  createCalendarFeed: (
    prev: ActionResult<{ token: string }> | null,
    formData: FormData,
  ) => Promise<ActionResult<{ token: string }>>;
  revokeCalendarFeed: (formData: FormData) => Promise<void>;
};

const button =
  "rounded-md border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-900";

/** 8.2 Your private calendar feed: create, copy once, replace or turn off. */
export function CalendarFeedSettings({ active, createCalendarFeed, revokeCalendarFeed }: Props) {
  const [state, formAction, pending] = useActionState<
    ActionResult<{ token: string }> | null,
    FormData
  >(createCalendarFeed, null);
  const [copied, setCopied] = useState(false);
  const origin = useOrigin();

  const link = state?.ok && origin ? `${origin}/api/calendar/${state.data.token}` : null;
  // Only show the fresh link while it is still the active one (not after "Turn off").
  const showLink = link && active;
  const webcal = link?.replace(/^https?:/, "webcal:");
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Add all your group deadlines to Google Calendar, Apple Calendar or Outlook. Your calendar
        keeps them up to date and alerts you at your reminder times, even without notifications on
        this device.
      </p>

      {active ? (
        <p className="text-sm">
          Your calendar link is <span className="font-medium">on</span>. Created {active.created}
          {active.lastUsed ? `, last checked by a calendar ${active.lastUsed}` : ", not used yet"}.
        </p>
      ) : (
        <p className="text-sm">You don&apos;t have a calendar link.</p>
      )}

      <div className="flex flex-wrap gap-2">
        <form action={formAction} onSubmit={() => setCopied(false)}>
          {active ? (
            <ConfirmSubmitButton
              confirmMessage="Get a new link? The old link stops working, so calendars using it stop updating."
              className={button}
            >
              Get a new link
            </ConfirmSubmitButton>
          ) : (
            <button
              type="submit"
              disabled={pending}
              className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
            >
              {pending ? "Creating…" : "Create calendar link"}
            </button>
          )}
        </form>
        {active && (
          <form action={revokeCalendarFeed}>
            <ConfirmSubmitButton confirmMessage="Turn off your calendar link? Calendars using it stop updating.">
              Turn off
            </ConfirmSubmitButton>
          </form>
        )}
      </div>

      {state && !state.ok && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {state.message}
        </p>
      )}

      {showLink && webcal && (
        <div className="flex flex-col gap-3 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm dark:border-emerald-800 dark:bg-emerald-950">
          <p className="font-medium">
            Copy this link now. It won&apos;t be shown again. Anyone with it can see your group
            deadlines, so don&apos;t share it.
          </p>
          <div className="flex gap-2">
            <input
              readOnly
              value={link}
              aria-label="Calendar link"
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
            />
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(link).then(() => setCopied(true));
              }}
              className={button}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={button}
            >
              Add to Google Calendar
            </a>
            <a href={webcal} className={button}>
              Open in Apple Calendar / Outlook
            </a>
          </div>
          <ul className="list-disc pl-5 text-zinc-700 dark:text-zinc-300">
            <li>
              Google Calendar: or paste the link in Other calendars → + → From URL. Google checks
              for changes every few hours, not instantly.
            </li>
            <li>
              iPhone: Settings → Calendar → Accounts → Add Account → Other → Add Subscribed
              Calendar.
            </li>
          </ul>
          {isLocal && (
            <p className="text-amber-800 dark:text-amber-300">
              This is a local test address. Online calendars like Google can&apos;t reach it until
              SYNCORA is hosted.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
