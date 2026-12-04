import { createHash } from "node:crypto";

import type { IcsEvent } from "@/lib/ics/calendar";

/**
 * How one SYNCORA deadline looks in Google Calendar (8.3). Same content as the .ics feed:
 * a zero-length, "free" entry at the deadline, a link back, the user's done state, and a
 * popup reminder at the reminder times.
 */

/** Google allows at most 5 reminders per entry, each at most 4 weeks before. */
const MAX_REMINDERS = 5;
const MAX_REMINDER_MINUTES = 40_320;

export type GoogleEventBody = {
  id: string;
  status: "confirmed";
  summary: string;
  description: string;
  start: { dateTime: string };
  end: { dateTime: string };
  transparency: "transparent";
  reminders: { useDefault: false; overrides: { method: "popup"; minutes: number }[] };
  source: { title: string; url: string };
  extendedProperties: { private: { syncora: "1"; syncoraHash: string } };
};

/**
 * Google event ids use the characters 0-9 and a-v. A SYNCORA event id (UUID) without its
 * dashes fits, so each deadline always maps to the same Google entry (no duplicates).
 */
export function googleEventId(eventId: string): string {
  const id = eventId.toLowerCase().replace(/-/g, "");
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error("Not a UUID");
  return id;
}

export function buildGoogleEvent(e: IcsEvent, appUrl: string): GoogleEventBody {
  const url = `${appUrl}/groups/${e.groupId}/events/${e.id}`;
  const description = [e.description.trim(), `Group: ${e.groupName}`, `Open in SYNCORA: ${url}`]
    .filter(Boolean)
    .join("\n\n");
  // The reminders closest to the deadline matter most when only 5 fit.
  const minutes = e.done
    ? []
    : [...new Set(e.offsets)]
        .filter((m) => Number.isInteger(m) && m >= 0 && m <= MAX_REMINDER_MINUTES)
        .sort((a, b) => a - b)
        .slice(0, MAX_REMINDERS);

  const body: Omit<GoogleEventBody, "extendedProperties"> = {
    id: googleEventId(e.id),
    status: "confirmed",
    summary: e.done ? `✓ ${e.title}` : e.title,
    description,
    start: { dateTime: new Date(e.deadlineAt).toISOString() },
    end: { dateTime: new Date(e.deadlineAt).toISOString() },
    transparency: "transparent",
    reminders: {
      useDefault: false,
      overrides: minutes.map((m) => ({ method: "popup" as const, minutes: m })),
    },
    source: { title: "SYNCORA", url },
  };
  // A fingerprint of the content: unchanged entries are skipped on the next sync.
  const syncoraHash = createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 32);
  return { ...body, extendedProperties: { private: { syncora: "1", syncoraHash } } };
}
