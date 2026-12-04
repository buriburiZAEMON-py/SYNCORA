/**
 * The few Google Calendar API calls SYNCORA needs (8.3). Plain fetch, no SDK. Works only on
 * the calendar SYNCORA created (scope calendar.app.created). Errors carry only the HTTP
 * status and Google's reason code: never tokens or event content.
 */
import type { GoogleEventBody } from "@/lib/google/event-body";

const API = "https://www.googleapis.com/calendar/v3";
const TIMEOUT_MS = 10_000;

export class GoogleApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(`Google Calendar request failed (${status}${reason ? ` ${reason}` : ""})`);
  }
}

async function call(
  accessToken: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new GoogleApiError(0, "network");
  }
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as {
      error?: { errors?: { reason?: unknown }[] };
    };
    const reason = json.error?.errors?.[0]?.reason;
    throw new GoogleApiError(
      res.status,
      typeof reason === "string" && /^[A-Za-z]{1,40}$/.test(reason) ? reason : "",
    );
  }
  return res;
}

const enc = encodeURIComponent;

export async function createCalendar(
  accessToken: string,
  options: { summary: string; description: string; timeZone: string },
): Promise<string> {
  const res = await call(accessToken, "POST", "/calendars", options);
  const json = (await res.json()) as { id?: string };
  if (!json.id) throw new GoogleApiError(500, "noCalendarId");
  return json.id;
}

/** Removes SYNCORA's calendar (and every entry in it). Gone already counts as done. */
export async function deleteCalendar(accessToken: string, calendarId: string): Promise<void> {
  try {
    await call(accessToken, "DELETE", `/calendars/${enc(calendarId)}`);
  } catch (error) {
    if (error instanceof GoogleApiError && (error.status === 404 || error.status === 410)) return;
    throw error;
  }
}

/** Every live entry in the calendar: id -> the SYNCORA hash stored on it ("" if none). */
export async function listEventHashes(
  accessToken: string,
  calendarId: string,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  let pageToken: string | undefined;
  for (let page = 0; page < 20; page++) {
    const query = new URLSearchParams({
      maxResults: "2500",
      showDeleted: "false",
      fields: "items(id,extendedProperties),nextPageToken",
      ...(pageToken ? { pageToken } : {}),
    });
    const res = await call(accessToken, "GET", `/calendars/${enc(calendarId)}/events?${query}`);
    const json = (await res.json()) as {
      items?: { id: string; extendedProperties?: { private?: Record<string, string> } }[];
      nextPageToken?: string;
    };
    for (const item of json.items ?? []) {
      out.set(item.id, item.extendedProperties?.private?.syncoraHash ?? "");
    }
    pageToken = json.nextPageToken;
    if (!pageToken) break;
  }
  return out;
}

/**
 * Create or update an entry under its fixed id. Updating also brings back an entry that was
 * deleted earlier (Google keeps deleted ids), so repeated runs never make duplicates.
 */
export async function upsertEvent(
  accessToken: string,
  calendarId: string,
  body: GoogleEventBody,
): Promise<void> {
  const path = `/calendars/${enc(calendarId)}/events`;
  try {
    await call(accessToken, "PUT", `${path}/${enc(body.id)}`, body);
    return;
  } catch (error) {
    if (!(error instanceof GoogleApiError) || error.status !== 404) throw error;
  }
  try {
    await call(accessToken, "POST", path, body);
  } catch (error) {
    // Created in the meantime by another run: update it instead.
    if (error instanceof GoogleApiError && error.status === 409) {
      await call(accessToken, "PUT", `${path}/${enc(body.id)}`, body);
      return;
    }
    throw error;
  }
}

/** Gone already counts as done. */
export async function deleteEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
): Promise<void> {
  try {
    await call(accessToken, "DELETE", `/calendars/${enc(calendarId)}/events/${enc(eventId)}`);
  } catch (error) {
    if (error instanceof GoogleApiError && (error.status === 404 || error.status === 410)) return;
    throw error;
  }
}
