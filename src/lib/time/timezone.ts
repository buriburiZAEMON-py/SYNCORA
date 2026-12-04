import { z } from "zod";

/**
 * True when `tz` is a real IANA timezone name (for example "Asia/Kolkata").
 * Fixed offsets like "+05:30" are rejected: they break when daylight saving changes.
 */
export function isValidIanaTimezone(tz: string): boolean {
  if (!/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const ianaTimezoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine(isValidIanaTimezone, { message: "Not a valid IANA timezone" });
