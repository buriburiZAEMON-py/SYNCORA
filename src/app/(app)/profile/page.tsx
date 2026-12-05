import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CalendarFeedSettings } from "@/components/calendar/calendar-feed-settings";
import { GoogleCalendarCard } from "@/components/calendar/google-calendar-card";
import { InstallApp } from "@/components/pwa/install-app";
import { LogoutButton } from "@/components/pwa/logout-button";
import { PushSettings } from "@/components/pwa/push-settings";
import { avatarFor } from "@/lib/profiles/avatars";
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
  updateProfile,
} from "./actions";
import { signOut } from "../actions";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Profile · SYNCORA" };

/**
 * Profile, the "Me" tab (9B.2, replaces Settings; declutter pass): name + avatar, then one row
 * per feature with its status: push per device (7.4), weekly summary (9.4), Google Calendar
 * (8.3) and calendar feed (8.2), install; Log out last.
 */
export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    calendar?: string | string[];
    digest?: string | string[];
    profile?: string | string[];
  }>;
}) {
  const { calendar, digest, profile: profileResult } = await searchParams;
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

  // 9B.2 Your name and avatar (RLS: your own row).
  const { data: me, error: meError } = await supabase
    .from("profiles")
    .select("display_name, avatar_key")
    .eq("id", user.id)
    .single();
  if (meError) throw new Error("Could not load your profile.");
  const profileMessage =
    profileResult === "saved"
      ? "Profile saved."
      : profileResult === "invalid"
        ? "Enter a name of 1 to 40 characters and pick an avatar."
        : profileResult === "error"
          ? "Couldn't save your profile. Please try again."
          : null;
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

  const enabledDevices = devices.filter((d) => d.enabled).length;
  const pushStatus =
    enabledDevices === 0
      ? "Off"
      : `On for ${enabledDevices} ${enabledDevices === 1 ? "device" : "devices"}`;
  const digestStatus = profile.digest_enabled
    ? `${DIGEST_DAYS[profile.digest_day - 1] ?? "Weekly"}s at ${hourLabel(profile.digest_hour)}`
    : "Off";
  const calendarStatus =
    google?.status === "active"
      ? "Google Calendar connected"
      : google?.status === "needs_reconnect"
        ? "Google Calendar needs reconnecting"
        : feed
          ? "Calendar link on"
          : "Not connected";

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Profile</h1>

      {profileMessage && (
        <p
          role="status"
          className="rounded-2xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm"
        >
          {profileMessage}
        </p>
      )}
      <ProfileForm
        name={me.display_name}
        avatar={avatarFor(user.id, me.avatar_key)}
        action={updateProfile}
      />

      {/* Declutter pass: one row per feature with its status; details open on tap. */}
      <div className="flex flex-col divide-y divide-white/10 border-y border-white/10">
        <SettingRow id="notifications" title="Notifications" status={pushStatus}>
          <PushSettings
            devices={devices}
            setDeviceEnabled={setDeviceEnabled}
            removeDevice={removeDevice}
          />
        </SettingRow>

        <SettingRow id="summary" title="Weekly summary" status={digestStatus} open={!!digest}>
          <p className="text-sm text-zinc-400">
            What&apos;s due in the next 7 days, once a week ({profile.timezone}).
          </p>
          {digestMessage && (
            <p role="status" className="rounded-xl bg-white/8 px-3 py-2 text-sm">
              {digestMessage}
            </p>
          )}
          <form action={updateDigestSettings} className="flex flex-col gap-3 text-sm">
            <label className="flex min-h-11 items-center gap-2.5">
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={profile.digest_enabled}
                className="size-4 accent-accent"
              />
              Send me a weekly summary
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-[1_1_7rem] flex-col gap-1 text-zinc-300">
                Day
                <select name="day" defaultValue={profile.digest_day} className="field">
                  {DIGEST_DAYS.map((name, i) => (
                    <option key={name} value={i + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-[1_1_6rem] flex-col gap-1 text-zinc-300">
                Time
                <select name="hour" defaultValue={profile.digest_hour} className="field">
                  {hours.map((h) => (
                    <option key={h} value={h}>
                      {hourLabel(h)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="submit"
                className="btn border-white bg-white text-[#141418] hover:bg-zinc-200"
              >
                Save
              </button>
            </div>
          </form>
        </SettingRow>

        <SettingRow
          id="calendar"
          title="Calendar"
          status={calendarStatus}
          open={typeof calendar === "string"}
        >
          <GoogleCalendarCard
            configured={isGoogleCalendarConfigured()}
            link={
              google
                ? {
                    email: google.google_email,
                    status: google.status === "needs_reconnect" ? "needs_reconnect" : "active",
                    lastSynced: google.last_synced_at
                      ? formatRelative(google.last_synced_at)
                      : null,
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
        </SettingRow>

        {/* Hidden when SYNCORA already runs as an installed app. */}
        <div className="[@media(display-mode:standalone)]:hidden">
          <SettingRow id="install" title="Install the app" status="Open it from your home screen">
            <p className="text-sm text-zinc-400">
              Open SYNCORA like an app, full screen, from your home screen or desktop. On iPhone,
              installing it is also what lets reminders reach your phone.
            </p>
            <InstallApp />
          </SettingRow>
        </div>
      </div>

      <LogoutButton
        action={signOut}
        className="btn min-h-12 w-full border-white/16 text-[#ffb3b3] sm:w-auto sm:self-start sm:px-6"
      />
    </section>
  );
}

/** One feature of the profile: title and status on the row, the settings inside. */
function SettingRow({
  id,
  title,
  status,
  open = false,
  children,
}: {
  id: string;
  title: string;
  status: string;
  open?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details id={id} open={open} className="group scroll-mt-24">
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 hover:text-white [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-semibold">{title}</span>
          <span className="block truncate text-sm text-zinc-400">{status}</span>
        </span>
        <span aria-hidden="true" className="text-zinc-400 group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="flex flex-col gap-3 pb-5">{children}</div>
    </details>
  );
}
