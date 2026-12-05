import { DateTime } from "luxon";

/**
 * "What's due" agenda (9B clean layouts): upcoming deadlines from every group, grouped by
 * day in the viewer's timezone. The next 7 days get one heading per day ("Today",
 * "Tomorrow", "Monday"); anything after that goes under "Later". Rows show the time for a
 * day heading and the date ("15 Dec") under "Later".
 */
export type AgendaSection<T> = {
  key: string;
  title: string;
  /** "Sat 5 Dec" next to a day heading; empty for "Later". */
  subtitle: string;
  items: { item: T; when: string }[];
};

const DAY_HEADINGS = 7;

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
    const days = Math.floor(at.startOf("day").diff(today, "days").days);
    const later = days >= DAY_HEADINGS;
    const key = later ? "later" : (at.toISODate() ?? "later");
    let section = sections.get(key);
    if (!section) {
      section = {
        key,
        title: later
          ? "Later"
          : days <= 0
            ? "Today"
            : days === 1
              ? "Tomorrow"
              : at.toFormat("cccc"),
        subtitle: later ? "" : at.toFormat("ccc d LLL"),
        items: [],
      };
      sections.set(key, section);
    }
    section.items.push({ item, when: later ? at.toFormat("d LLL") : at.toFormat("HH:mm") });
  }
  return [...sections.values()];
}
