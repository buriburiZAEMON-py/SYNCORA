import { DateTime } from "luxon";

/**
 * "What's due" agenda (9B clean layouts, declutter pass): upcoming deadlines from every
 * group in the viewer's timezone. Everything due in the next 24 hours comes first under one
 * heading; after that one heading per day for the next 7 days ("Tomorrow", "Monday"), then
 * "Later". Rows show the time under a day heading and the date ("15 Dec") under "Later".
 */
export type AgendaSection<T> = {
  key: string;
  title: string;
  /** "Sat 5 Dec" next to a day heading; empty for "next 24 hours" and "Later". */
  subtitle: string;
  items: { item: T; when: string }[];
};

const DAY_HEADINGS = 7;
const SOON_MS = 24 * 60 * 60 * 1000;
export const SOON_KEY = "soon";

export function buildAgenda<T extends { deadline_at: string }>(
  items: readonly T[],
  zone: string,
  now: DateTime,
): AgendaSection<T>[] {
  const today = now.setZone(zone).startOf("day");
  const sections = new Map<string, AgendaSection<T>>();
  const sorted = [...items].sort((a, b) => a.deadline_at.localeCompare(b.deadline_at));

  for (const item of sorted) {
    const at = DateTime.fromISO(item.deadline_at, { zone: "utc" }).setZone(zone).setLocale("en-GB");
    const soon = at.toMillis() - now.toMillis() < SOON_MS;
    const days = Math.floor(at.startOf("day").diff(today, "days").days);
    const later = !soon && days >= DAY_HEADINGS;
    const key = soon ? SOON_KEY : later ? "later" : (at.toISODate() ?? "later");
    let section = sections.get(key);
    if (!section) {
      section = {
        key,
        title: soon
          ? "Due in the next 24 hours"
          : later
            ? "Later"
            : days <= 0
              ? "Today"
              : days === 1
                ? "Tomorrow"
                : at.toFormat("cccc"),
        subtitle: soon || later ? "" : at.toFormat("ccc d LLL"),
        items: [],
      };
      sections.set(key, section);
    }
    section.items.push({ item, when: later ? at.toFormat("d LLL") : at.toFormat("HH:mm") });
  }
  return [...sections.values()];
}
