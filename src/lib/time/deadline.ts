import { DateTime, FixedOffsetZone } from "luxon";

/**
 * Deadline helpers (rules.md §10). Deadlines are stored in UTC. People type and read them
 * in their own IANA timezone; conversion happens only here, with Luxon, never with raw Date.
 */

/** The value format of <input type="datetime-local">: "2026-12-12T18:00". */
export const LOCAL_INPUT_FORMAT = "yyyy-MM-dd'T'HH:mm";
const LOCAL_INPUT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export type ParsedDeadline =
  { ok: true; utc: DateTime } | { ok: false; reason: "invalid" | "nonexistent" };

/**
 * Turns a local wall-clock time typed in `zone` into a UTC instant.
 * Times skipped by a daylight-saving jump (e.g. 02:30 on the night clocks go forward) don't
 * exist; Luxon would silently move them, so we refuse them instead and ask the user.
 * Times that happen twice (clocks go back) resolve to the first occurrence.
 */
export function parseLocalDeadline(local: string, zone: string): ParsedDeadline {
  if (!LOCAL_INPUT_RE.test(local)) return { ok: false, reason: "invalid" };
  const dt = DateTime.fromFormat(local, LOCAL_INPUT_FORMAT, { zone });
  if (!dt.isValid) return { ok: false, reason: "invalid" };
  if (dt.toFormat(LOCAL_INPUT_FORMAT) !== local) return { ok: false, reason: "nonexistent" };

  // Repeated hour: try the offsets in force a day before and a day after, keep the earliest
  // instant that really shows this wall-clock time in `zone`.
  const offsets = new Set([dt.minus({ days: 1 }).offset, dt.plus({ days: 1 }).offset, dt.offset]);
  let earliest: DateTime = dt;
  for (const offset of offsets) {
    const candidate = DateTime.fromFormat(local, LOCAL_INPUT_FORMAT, {
      zone: FixedOffsetZone.instance(offset),
    }).setZone(zone);
    if (candidate.toFormat(LOCAL_INPUT_FORMAT) === local && candidate < earliest)
      earliest = candidate;
  }
  return { ok: true, utc: earliest.toUTC() };
}

/** UTC ISO string -> the "2026-12-12T18:00" value for a datetime-local input in `zone`. */
export function toLocalInputValue(iso: string, zone: string): string {
  return DateTime.fromISO(iso, { zone: "utc" }).setZone(zone).toFormat(LOCAL_INPUT_FORMAT);
}

/**
 * "Sat 12 Dec 2026, 18:00 GMT+5:30" in the viewer's zone. The offset label is always part
 * of the text, so a time is never shown without saying which timezone it is in.
 */
export function formatInZone(iso: string, zone: string): string {
  const dt = DateTime.fromISO(iso, { zone: "utc" }).setZone(zone).setLocale("en-GB");
  return `${dt.toFormat("ccc d LLL yyyy, HH:mm")} ${dt.offsetNameShort ?? dt.toFormat("ZZ")}`;
}

/**
 * Countdown text. Leading zero units are left out: "3d 4h 15m 42s left", "2h 0m 5s left",
 * "14m 59s left", "42s left"; then "Ended just now", "Ended 2 days ago". Seconds are rounded
 * down, so at exactly 15 minutes before the deadline (when a "15 minutes before" reminder
 * fires) it reads "15m 0s left".
 */
export function formatCountdown(deadlineIso: string, now: DateTime = DateTime.utc()): string {
  const deadline = DateTime.fromISO(deadlineIso, { zone: "utc" });
  const ms = deadline.toMillis() - now.toMillis();
  if (ms <= 0) {
    if (ms > -60_000) return "Ended just now";
    return `Ended ${deadline.toRelative({ base: now, locale: "en" }) ?? ""}`.trim();
  }
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m ${seconds}s left`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s left`;
  if (minutes > 0) return `${minutes}m ${seconds}s left`;
  return `${seconds}s left`;
}

/**
 * Short countdown for list rows (9B clean layouts): the two largest units only, no "left":
 * "9d 23h", "4h 58m", "14m 59s", "42s"; "Ended" once it has passed.
 */
export function formatCountdownShort(deadlineIso: string, now: DateTime = DateTime.utc()): string {
  const ms = DateTime.fromISO(deadlineIso, { zone: "utc" }).toMillis() - now.toMillis();
  if (ms <= 0) return "Ended";
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** The live seconds countdown only runs in the last day (owner decision 2026-12-05). */
export const LIVE_COUNTDOWN_MS = 24 * 60 * 60 * 1000;

/**
 * Calm "time left" for deadlines more than a day away (declutter pass): "in 1 day",
 * "in 3 days", rounded down like the countdown. Inside the last day it returns null, and the
 * caller shows the live countdown instead.
 */
export function formatDueIn(deadlineIso: string, now: DateTime = DateTime.utc()): string | null {
  const ms = DateTime.fromISO(deadlineIso, { zone: "utc" }).toMillis() - now.toMillis();
  if (ms < LIVE_COUNTDOWN_MS) return null;
  const days = Math.floor(ms / LIVE_COUNTDOWN_MS);
  return `in ${days} ${days === 1 ? "day" : "days"}`;
}

/** "3 days before", "2 hours before", "1 week before", "At the deadline". */
export function formatOffset(minutes: number): string {
  if (minutes === 0) return "At the deadline";
  const units: [number, string][] = [
    [10080, "week"],
    [1440, "day"],
    [60, "hour"],
    [1, "minute"],
  ];
  for (const [size, name] of units) {
    if (minutes % size === 0) {
      const n = minutes / size;
      return `${n} ${name}${n === 1 ? "" : "s"} before`;
    }
  }
  return `${minutes} minutes before`;
}

/** When a reminder with this offset fires (UTC ISO), and whether that moment has passed. */
export function reminderTime(
  deadlineIso: string,
  offsetMinutes: number,
  now: DateTime = DateTime.utc(),
): { iso: string; passed: boolean } {
  const at = DateTime.fromISO(deadlineIso, { zone: "utc" }).minus({ minutes: offsetMinutes });
  return { iso: at.toISO() ?? deadlineIso, passed: at <= now };
}
