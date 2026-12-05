import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CalendarFeedSettings } from "@/components/calendar/calendar-feed-settings";
import { GoogleCalendarCard } from "@/components/calendar/google-calendar-card";
import { InstallApp } from "@/components/pwa/install-app";
import { PushSettings } from "@/components/pwa/push-settings";
import { getCurrentUser } from "@/lib/auth/current-user";
import { isGoogleCalendarConfigured } from "@/lib/env.server";
import { formatRelative } from "@/lib/time/format";
import { DIGEST_DAYS, DIGEST_HOUR_MAX, DIGEST_HOUR_MIN, hourLabel } from "@/lib/validation/digest";

import {
  createCalendarFeed,
  disconnectGoogleCalendar,
  removeDevice,
  revokeCalendarFeed,
  setDeviceEnabled,
  syncGoogleCalendarNow,
  updateDigestSettings,
} from "./actions";

export const metadata: Metadata = { title: "Settings · SYNCORA" };

/** Settings: push per device (7.4), Google Calendar (8.3), calendar feed (8.2), install. */
export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ calendar?: string | string[]; digest?: string | string[] }>;
}) {
  const { calendar, digest } = await searchParams;
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  // RLS: only your own devices.
  const { data, error } = await supabase
    .from("notification_channels")
    .select("id, endpoint, device_label, enabled, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  if (error) throw new Error("Could not load your devices.");

  // RLS: only your own feed (the token hash isn't even readable).
  const { data: feed, error: feedError } = await supabase
    .from("calendar_feeds")
    .select("created_at, last_used_at")
    .eq("user_id", user.id)
    .is("revoked_at", null)
    .maybeSingle();
  if (feedError) throw new Error("Could not load your calendar link.");

  // RLS: only your own connection, and never the token column.
  const { data: google, error: googleError } = await supabase
    .from("google_calendar_links")
    .select("google_email, status, last_synced_at, last_error")
    .eq("user_id", user.id)
    .maybeSingle();
  if (googleError) throw new Error("Could not load your Google Calendar connection.");

  // 9.4 RLS: your own profile.
  // (Read through a function: these columns aren't readable by co-members.)
  const { data: profile, error: profileError } = await supabase.rpc("my_digest_settings").single();
  if (profileError || !profile) throw new Error("Could not load your settings.");
  const digestMessage =
    digest === "saved"
      ? "Weekly summary settings saved."
      : digest === "invalid" || digest === "error"
        ? "Couldn't save those settings. Please try again."
        : null;
  const hours = Array.from(
    { length: DIGEST_HOUR_MAX - DIGEST_HOUR_MIN + 1 },
    (_, i) => DIGEST_HOUR_MIN + i,
  );

  const devices = (data ?? []).map((d) => ({
    id: d.id,
    endpoint: d.endpoint,
    label: d.device_label,
    enabled: d.enabled,
    added: formatRelative(d.created_at),
  }));

  return (
    <section className="flex flex-col gap-8">
      <h1 className="text-2xl font-semibold">Settings</h1>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Notifications</h2>
        <PushSettings
          devices={devices}
          setDeviceEnabled={setDeviceEnabled}
          removeDevice={removeDevice}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Weekly summary</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Once a week: what&apos;s due in the next 7 days that you haven&apos;t finished. Times are
          in your timezone ({profile.timezone}).
        </p>
        {digestMessage && (
          <p role="status" className="rounded-md bg-zinc-100 p-3 text-sm dark:bg-zinc-900">
            {digestMessage}
          </p>
        )}
        <form action={updateDigestSettings} className="flex flex-wrap items-end gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="enabled" defaultChecked={profile.digest_enabled} />
            Send me a weekly summary
          </label>
          <label className="flex flex-col gap-1">
            Day
            <select
              name="day"
              defaultValue={profile.digest_day}
              className="rounded-md border border-zinc-300 bg-transparent px-2 py-1.5 dark:border-zinc-700"
            >
              {DIGEST_DAYS.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Time
            <select
              name="hour"
              defaultValue={profile.digest_hour}
              className="rounded-md border border-zinc-300 bg-transparent px-2 py-1.5 dark:border-zinc-700"
            >
              {hours.map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-3 py-1.5 font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Save
          </button>
        </form>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Calendar</h2>
        <GoogleCalendarCard
          configured={isGoogleCalendarConfigured()}
          link={
            google
              ? {
                  email: google.google_email,
                  status: google.status === "needs_reconnect" ? "needs_reconnect" : "active",
                  lastSynced: google.last_synced_at ? formatRelative(google.last_synced_at) : null,
                  lastError: google.last_error,
                }
              : null
          }
          result={typeof calendar === "string" ? calendar : null}
          disconnect={disconnectGoogleCalendar}
          syncNow={syncGoogleCalendarNow}
        />
        <h3 className="mt-2 font-medium">Apple Calendar, Outlook and others</h3>
        <CalendarFeedSettings
          active={
            feed
              ? {
                  created: formatRelative(feed.created_at),
                  lastUsed: feed.last_used_at ? formatRelative(feed.last_used_at) : null,
                }
              : null
          }
          createCalendarFeed={createCalendarFeed}
          revokeCalendarFeed={revokeCalendarFeed}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Install the app</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Install SYNCORA to open it like an app, full screen, from your home screen or desktop.
        </p>
        <InstallApp />
      </section>
    </section>
  );
}
