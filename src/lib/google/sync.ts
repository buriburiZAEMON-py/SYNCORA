import "server-only";

import { getGoogleEnv } from "@/lib/env.server";
import {
  createCalendar,
  deleteEvent,
  GoogleApiError,
  listEventHashes,
  upsertEvent,
} from "@/lib/google/calendar-api";
import { buildGoogleEvent } from "@/lib/google/event-body";
import { GoogleAuthError, refreshAccessToken } from "@/lib/google/oauth";
import { decryptToken } from "@/lib/google/token-crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 8.3 Bring one user's SYNCORA calendar in Google up to date (architecture.md §7.9 item 3).
 * A full reconcile: whatever should be there (the same deadlines as their feed) is written,
 * anything else in SYNCORA's calendar is removed, unchanged entries are skipped. Running it
 * twice, or after a crash halfway, is harmless. Returns counts only (no titles, no tokens).
 */

const PARALLEL = 5;

export type SyncResult =
  | { status: "not_connected" }
  | { status: "needs_reconnect" }
  | { status: "synced"; written: number; removed: number; unchanged: number };

export const CALENDAR_NAME = "SYNCORA";

/** Exchanges the stored refresh token for a short-lived access token. */
export async function accessTokenFor(userId: string, sealedRefreshToken: string): Promise<string> {
  const env = getGoogleEnv();
  return refreshAccessToken({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    refreshToken: decryptToken(sealedRefreshToken, userId, env.GOOGLE_TOKEN_ENCRYPTION_KEY),
  });
}

export async function createSyncoraCalendar(accessToken: string, timeZone: string) {
  return createCalendar(accessToken, {
    summary: CALENDAR_NAME,
    description: "Deadlines from your SYNCORA groups. Kept up to date by SYNCORA.",
    timeZone,
  });
}

async function inBatches<T>(items: T[], run: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += PARALLEL) {
    await Promise.all(items.slice(i, i + PARALLEL).map(run));
  }
}

function shortReason(error: unknown): string {
  if (error instanceof GoogleApiError) return `google ${error.status} ${error.reason}`.trim();
  if (error instanceof GoogleAuthError) return `google auth ${error.code}`;
  return "sync error";
}

export async function syncGoogleCalendar(userId: string): Promise<SyncResult> {
  const admin = createAdminClient();
  const { data: link, error } = await admin
    .from("google_calendar_links")
    .select("calendar_id, refresh_token_encrypted, status, app_url")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`load link failed (${error.code})`);
  if (!link || link.status !== "active") return { status: "not_connected" };

  const record = (fields: { last_error: string | null; last_synced_at?: string }) =>
    admin.from("google_calendar_links").update(fields).eq("user_id", userId);

  let accessToken: string;
  try {
    accessToken = await accessTokenFor(userId, link.refresh_token_encrypted);
  } catch (err) {
    // The user removed SYNCORA's access in Google, or the grant expired: stop until they
    // reconnect (never retry forever).
    if (err instanceof GoogleAuthError && err.code === "invalid_grant") {
      await admin
        .from("google_calendar_links")
        .update({ status: "needs_reconnect", last_error: "access removed or expired" })
        .eq("user_id", userId);
      return { status: "needs_reconnect" };
    }
    await record({ last_error: shortReason(err) });
    throw err;
  }

  try {
    const { data: rows, error: eventsError } = await admin.rpc("calendar_feed_events", {
      p_user_id: userId,
    });
    if (eventsError) throw new Error(`load events failed (${eventsError.code})`);
    const desired = (rows ?? []).map((r) =>
      buildGoogleEvent(
        {
          id: r.event_id,
          groupId: r.group_id,
          groupName: r.group_name,
          title: r.title,
          description: r.description,
          deadlineAt: r.deadline_at,
          sequence: r.ics_sequence,
          updatedAt: r.updated_at,
          offsets: r.offsets,
          done: r.done,
        },
        link.app_url,
      ),
    );

    let calendarId = link.calendar_id;
    let existing = new Map<string, string>();
    if (calendarId) {
      try {
        existing = await listEventHashes(accessToken, calendarId);
      } catch (err) {
        // The user deleted SYNCORA's calendar in Google: make a new one below.
        if (!(err instanceof GoogleApiError && (err.status === 404 || err.status === 410))) {
          throw err;
        }
        calendarId = null;
      }
    }
    if (!calendarId) {
      const { data: profile } = await admin
        .from("profiles")
        .select("timezone")
        .eq("id", userId)
        .maybeSingle();
      calendarId = await createSyncoraCalendar(accessToken, profile?.timezone ?? "UTC");
      const { error: saveError } = await admin
        .from("google_calendar_links")
        .update({ calendar_id: calendarId })
        .eq("user_id", userId);
      if (saveError) throw new Error(`save calendar failed (${saveError.code})`);
    }
    const target = calendarId;

    const toWrite = desired.filter(
      (b) => existing.get(b.id) !== b.extendedProperties.private.syncoraHash,
    );
    const keep = new Set(desired.map((b) => b.id));
    const toRemove = [...existing.keys()].filter((id) => !keep.has(id));

    await inBatches(toWrite, (b) => upsertEvent(accessToken, target, b));
    await inBatches(toRemove, (id) => deleteEvent(accessToken, target, id));

    await record({ last_error: null, last_synced_at: new Date().toISOString() });
    return {
      status: "synced",
      written: toWrite.length,
      removed: toRemove.length,
      unchanged: desired.length - toWrite.length,
    };
  } catch (err) {
    await record({ last_error: shortReason(err) });
    throw err;
  }
}
