import { DateTime } from "luxon";

/**
 * "in 6 days" / "3 hours ago". Relative times need no timezone label because they mean
 * the same thing everywhere. Absolute times (Phase 4) are always shown with the timezone.
 */
export function formatRelative(iso: string, now: DateTime = DateTime.utc()): string {
  return DateTime.fromISO(iso).toRelative({ base: now, locale: "en" }) ?? "";
}
