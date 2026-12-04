import ical, { ICalAlarmType, ICalEventTransparency } from "ical-generator";

import { formatOffset } from "@/lib/time/deadline";

/**
 * .ics building (rules.md §13, RFC 5545). ical-generator does the escaping, line folding at
 * 75 octets and CRLF endings; this module decides what goes in.
 *
 *  - UID is stable per event, so an update replaces the entry instead of adding a copy.
 *  - SEQUENCE comes from events.ics_sequence (raised by the database on every edit).
 *  - DTSTAMP is the event's last change, so the same data always gives the same file.
 *  - Times are UTC ("Z"); each calendar app shows them in the user's own timezone.
 *  - A deadline is a moment, so the entry has a start and no end (zero length, RFC 5545
 *    §3.6.1), and it is marked "free" so it never blocks the user's schedule.
 *  - Each reminder time of the event becomes an alarm, so the calendar app itself alerts.
 */

export type IcsEvent = {
  id: string;
  groupId: string;
  groupName: string;
  title: string;
  description: string;
  deadlineAt: string;
  sequence: number;
  updatedAt: string;
  /** Minutes before the deadline. */
  offsets: number[];
  /** The user already marked it done (feed only): shown with a tick, no alarms. */
  done?: boolean;
};

/** Calendar apps handle a few alarms per entry well; more is noise. */
const MAX_ALARMS = 10;

export function eventUid(eventId: string): string {
  return `${eventId}@syncora`;
}

export function dueInLabel(offsetMinutes: number): string {
  return offsetMinutes === 0
    ? "Due now"
    : `Due in ${formatOffset(offsetMinutes).replace(/ before$/, "")}`;
}

function eventUrl(origin: string, e: IcsEvent): string {
  return `${origin}/groups/${e.groupId}/events/${e.id}`;
}

export function buildCalendar(options: {
  /** e.g. "https://syncora.example": used for links back to the event. */
  origin: string;
  events: IcsEvent[];
  /** The subscription feed: calendar name and a refresh hint (apps may poll less often). */
  feed?: boolean;
}): string {
  const calendar = ical({
    prodId: { company: "SYNCORA", product: "SYNCORA", language: "EN" },
    ...(options.feed ? { name: "SYNCORA deadlines", ttl: 60 * 60 } : {}),
  });

  for (const e of options.events) {
    const url = eventUrl(options.origin, e);
    const description = [e.description.trim(), `Group: ${e.groupName}`, `Open in SYNCORA: ${url}`]
      .filter(Boolean)
      .join("\n\n");
    const offsets = e.done
      ? []
      : [...new Set(e.offsets)]
          .filter((m) => Number.isInteger(m) && m >= 0)
          .sort((a, b) => b - a)
          .slice(0, MAX_ALARMS);

    calendar.createEvent({
      id: eventUid(e.id),
      sequence: e.sequence,
      stamp: new Date(e.updatedAt),
      start: new Date(e.deadlineAt),
      summary: e.done ? `✓ ${e.title}` : e.title,
      description,
      url,
      transparency: ICalEventTransparency.TRANSPARENT,
      alarms: offsets.map((m) => ({
        type: ICalAlarmType.display,
        // Seconds before the start.
        trigger: m * 60,
        description: `${e.title}: ${dueInLabel(m).toLowerCase()}`,
      })),
    });
  }

  // RFC 5545: every line ends with CRLF, the last one too.
  return `${calendar.toString()}\r\n`;
}

/** A safe download name: "syncora-submit-report.ics" (ASCII letters, digits, dashes). */
export function icsFilename(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "") // drop accent marks: é -> e
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");
  return `syncora${slug ? `-${slug}` : ""}.ics`;
}
