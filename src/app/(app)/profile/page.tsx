import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { CalendarFeedSettings } from "@/components/calendar/calendar-feed-settings";
import { GoogleCalendarCard } from "@/components/calendar/google-calendar-card";
import { InstallApp } from "@/components/pwa/install-app";
import { LogoutButton } from "@/components/pwa/logout-button";
import { PushSettings } from "@/components/pwa/push-settings";
import { Avatar } from "@/components/ui/avatar";
import { OpenSheetButton, Sheet } from "@/components/ui/sheet";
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
 * Profile (glass dock, owner pick D, 2026-12-06): a grid of tiles, each with its status;
 * the settings open in sheets. Name + avatar, push per device (7.4), weekly summary (9.4),
 * Google Calendar (8.3), calendar feed (8.2), install, log out.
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

  // RLS: your own memberships.
  const { count: groupCount } = await supabase
    .from("memberships")
    .select("group_id", { count: "exact", head: true })
    .eq("user_id", user.id);

  const onDevices = devices.filter((d) => d.enabled).length;
  const calendarStatus =
    google?.status === "active"
      ? "Google Calendar connected"
      : google?.status === "needs_reconnect"
        ? "Google Calendar needs reconnecting"
        : feed
          ? "Calendar link is on"
          : "Not connected";
  const calendarDetail =
    google?.status === "active" && google.last_synced_at
      ? `Synced ${formatRelative(google.last_synced_at)}`
      : "Google, Apple, Outlook and others";
  const myAvatar = avatarFor(user.id, me.avatar_key);
  const TILE = "panel flex min-h-48 flex-col p-6";

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-4xl font-bold tracking-tight sm:text-[2.4rem]">Profile</h1>

      {(profileMessage || digestMessage) && (
        <p role="status" className="panel rounded-2xl px-4 py-3 text-sm">
          {profileMessage ?? digestMessage}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <section
          aria-labelledby="me-heading"
          className="panel panel-lime flex flex-col items-center justify-center rounded-[1.75rem] p-7 text-center md:row-span-2"
        >
          <span className="rounded-full shadow-[0_20px_50px_rgb(198_255_61/0.2)]">
            <Avatar kind={myAvatar} size={110} />
          </span>
          <h2 id="me-heading" className="mt-4 text-2xl font-bold break-words">
            {me.display_name || "You"}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            In {groupCount ?? 0} {groupCount === 1 ? "group" : "groups"} · {profile.timezone}
          </p>
          <OpenSheetButton target="edit-profile" className="btn mt-5 bg-white/[0.04] px-5">
            Edit name &amp; avatar
          </OpenSheetButton>
        </section>

        <section aria-labelledby="notifications-heading" className={TILE}>
          <h2 id="notifications-heading" className="text-[17px] font-semibold">
            Notifications
          </h2>
          <span className="flex-1" />
          <p className="mt-6 text-2xl font-semibold">
            {onDevices === 0 ? "Off" : `${onDevices} ${onDevices === 1 ? "device" : "devices"}`}
          </p>
          <OpenSheetButton
            target="notifications"
            className="mt-1 -mb-1 inline-flex min-h-7 items-center self-start text-[13px] text-zinc-300 underline hover:text-white"
          >
            {onDevices === 0 ? "Turn on" : "Manage"}
          </OpenSheetButton>
        </section>

        <section aria-labelledby="summary-heading" className={TILE}>
          <h2 id="summary-heading" className="text-[17px] font-semibold">
            Weekly summary
          </h2>
          <span className="flex-1" />
          <p className="mt-6 text-2xl font-semibold">
            {profile.digest_enabled
              ? `${DIGEST_DAYS[profile.digest_day - 1] ?? "Weekly"}s, ${hourLabel(profile.digest_hour)}`
              : "Off"}
          </p>
          <OpenSheetButton
            target="summary"
            className="mt-1 -mb-1 inline-flex min-h-7 items-center self-start text-[13px] text-zinc-300 underline hover:text-white"
          >
            Change
          </OpenSheetButton>
        </section>

        <section aria-labelledby="calendar-heading" className={TILE}>
          <h2 id="calendar-heading" className="text-[17px] font-semibold">
            Calendar
          </h2>
          <span className="flex-1" />
          <p className="mt-6 flex items-center gap-2 font-medium">
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${google?.status === "active" || feed ? "bg-accent" : "bg-zinc-600"}`}
            />
            {calendarStatus}
          </p>
          <p className="mt-1 text-[13px] text-zinc-400">{calendarDetail}</p>
          <OpenSheetButton
            target="calendar"
            className="mt-1 -mb-1 inline-flex min-h-7 items-center self-start text-[13px] text-zinc-300 underline hover:text-white"
          >
            Manage
          </OpenSheetButton>
        </section>

        <div className="grid gap-4">
          <section
            aria-labelledby="install-heading"
            className="panel flex flex-col gap-2 p-5 [@media(display-mode:standalone)]:hidden"
          >
            <h2 id="install-heading" className="font-semibold">
              Install the app
            </h2>
            <InstallApp />
          </section>
          <LogoutButton
            action={signOut}
            className="min-h-14 w-full rounded-3xl border border-[#ff8a8a]/25 bg-[#ff8a8a]/5 font-medium text-[#ff8a8a] hover:bg-[#ff8a8a]/10"
          />
        </div>
      </div>

      <Sheet id="edit-profile" title="Name & avatar" wide openOnLoad={profileResult === "invalid"}>
        <ProfileForm name={me.display_name} avatar={myAvatar} action={updateProfile} />
      </Sheet>

      <Sheet id="notifications" title="Notifications" wide>
        <PushSettings
          devices={devices}
          setDeviceEnabled={setDeviceEnabled}
          removeDevice={removeDevice}
        />
      </Sheet>

      <Sheet
        id="summary"
        title="Weekly summary"
        description={`What's due in the next 7 days, once a week (${profile.timezone}).`}
        openOnLoad={digest === "invalid" || digest === "error"}
      >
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
          </div>
          <button type="submit" className="btn btn-primary mt-2 min-h-12 w-full">
            Save
          </button>
        </form>
      </Sheet>

      <Sheet id="calendar" title="Calendar" wide openOnLoad={typeof calendar === "string"}>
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
      </Sheet>

      <p className="mt-2 text-center text-sm text-zinc-400">
        <Link href="/privacy" className="underline underline-offset-2 hover:text-white">
          Privacy Policy
        </Link>
        <span aria-hidden="true"> · </span>
        <Link href="/terms" className="underline underline-offset-2 hover:text-white">
          Terms of Service
        </Link>
      </p>
    </section>
  );
}
