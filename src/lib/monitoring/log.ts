import { scrubText } from "@/lib/monitoring/scrub";

/**
 * 10.3 / rules.md §17 Structured server logs: one JSON line per entry, with ids, counts and
 * short status words. Never titles, names, message text, tokens or push endpoints; string
 * values still go through the scrubber as a safety net.
 */
export type LogFields = Record<string, string | number | boolean | null | undefined>;

export function logEvent(level: "info" | "warn" | "error", msg: string, fields: LogFields = {}) {
  const entry: Record<string, string | number | boolean | null> = {
    level,
    msg,
    at: new Date().toISOString(),
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    entry[key] = typeof value === "string" ? scrubText(value) : value;
  }
  const line = JSON.stringify(entry);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}
