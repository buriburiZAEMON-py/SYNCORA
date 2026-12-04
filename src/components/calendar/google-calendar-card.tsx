import { ConfirmSubmitButton } from "@/components/confirm-submit-button";

type Props = {
  /** False when this server has no Google Calendar settings. */
  configured: boolean;
  link: {
    email: string;
    status: "active" | "needs_reconnect";
    lastSynced: string | null;
    lastError: string | null;
  } | null;
  /** Result of the last connect / disconnect (from ?calendar=...). */
  result: string | null;
  disconnect: () => Promise<void>;
  syncNow: () => Promise<void>;
};

const RESULTS: Record<string, { text: string; ok: boolean }> = {
  connected: {
    text: "Google Calendar is connected. Your deadlines will appear in the SYNCORA calendar in a minute.",
    ok: true,
  },
  syncing: { text: "Syncing now. Changes appear in Google Calendar in a minute.", ok: true },
  disconnected: { text: "Google Calendar is disconnected.", ok: true },
  denied: { text: "You didn't allow calendar access, so nothing was connected.", ok: false },
  wrong_account: {
    text: "Please choose the same Google account you log in to SYNCORA with.",
    ok: false,
  },
  missing_permission: {
    text: "Calendar access was not ticked on Google's screen. Please try again and allow it.",
    ok: false,
  },
  api_disabled: {
    text: "Google Calendar isn't switched on for this app yet (Google Cloud Console → enable the Google Calendar API).",
    ok: false,
  },
  expired: { text: "That took too long or came from another tab. Please try again.", ok: false },
  unavailable: { text: "Google Calendar isn't set up on this server.", ok: false },
  error: { text: "Something went wrong while connecting. Please try again.", ok: false },
};

const button =
  "rounded-md border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-900";
const primary =
  "inline-block rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300";

/** 8.3 Connect Google Calendar (the same Google account as the login). */
export function GoogleCalendarCard({ configured, link, result, disconnect, syncNow }: Props) {
  const message = result ? RESULTS[result] : undefined;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <h3 className="font-medium">Google Calendar</h3>

      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={`text-sm ${message.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}
        >
          {message.text}
        </p>
      )}

      {!configured ? (
        <p className="text-sm text-zinc-500">Google Calendar isn&apos;t set up on this server.</p>
      ) : !link ? (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Adds a &quot;SYNCORA&quot; calendar to the Google account you log in with. Your
            deadlines then appear there and stay up to date by themselves, with alerts at your
            reminder times. SYNCORA can only see and change that one calendar, never your other
            events.
          </p>
          <div>
            {/* A plain link: the server sends you to Google's permission screen. */}
            <a href="/api/google-calendar/connect" className={primary}>
              Connect Google Calendar
            </a>
          </div>
        </>
      ) : link.status === "needs_reconnect" ? (
        <>
          <p className="text-sm text-amber-800 dark:text-amber-300">
            Google stopped SYNCORA&apos;s access to {link.email} (it was removed in your Google
            account, or it expired). Reconnect to keep your calendar up to date.
          </p>
          <div className="flex flex-wrap gap-2">
            <a href="/api/google-calendar/connect" className={primary}>
              Reconnect
            </a>
            <form action={disconnect}>
              <ConfirmSubmitButton confirmMessage="Disconnect Google Calendar?">
                Disconnect
              </ConfirmSubmitButton>
            </form>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm">
            Connected to <span className="font-medium">{link.email}</span>.{" "}
            {link.lastSynced ? `Last synced ${link.lastSynced}.` : "First sync on its way."}
          </p>
          {link.lastError && (
            <p className="text-sm text-amber-800 dark:text-amber-300">
              The last sync didn&apos;t finish. It will try again by itself.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <form action={syncNow}>
              <button type="submit" className={button}>
                Sync now
              </button>
            </form>
            <form action={disconnect}>
              <ConfirmSubmitButton confirmMessage="Disconnect Google Calendar? The SYNCORA calendar is removed from your Google account.">
                Disconnect
              </ConfirmSubmitButton>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
