import { DateTime } from "luxon";

/** Under a day left: the countdown turns pink so the urgent ones stand out. */
export function isDueSoon(deadline: string, nowIso: string): boolean {
  const hours = DateTime.fromISO(deadline).diff(DateTime.fromISO(nowIso), "hours").hours;
  return hours >= 0 && hours < 24;
}
