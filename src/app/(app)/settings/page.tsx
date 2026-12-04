import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CalendarFeedSettings } from "@/components/calendar/calendar-feed-settings";
import { InstallApp } from "@/components/pwa/install-app";
import { PushSettings } from "@/components/pwa/push-settings";
import { getCurrentUser } from "@/lib/auth/current-user";
import { formatRelative } from "@/lib/time/format";

import { createCalendarFeed, removeDevice, revokeCalendarFeed, setDeviceEnabled } from "./actions";

export const metadata: Metadata = { title: "Settings · SYNCORA" };

/** Settings: push per device (7.4), calendar feed (8.2), installing the app. */
export default async function SettingsPage() {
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
        <h2 className="text-lg font-semibold">Calendar</h2>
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
