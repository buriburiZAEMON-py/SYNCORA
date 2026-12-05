import { z } from "zod";

/** 9.4 Weekly digest settings: on/off, local weekday (1 = Monday ... 7 = Sunday), local hour. */
export const DIGEST_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;
export const DIGEST_HOUR_MIN = 6;
export const DIGEST_HOUR_MAX = 22;

export const digestSettingsSchema = z.object({
  enabled: z.union([z.literal("on"), z.null()]).transform((v) => v === "on"),
  day: z.coerce.number().int().min(1).max(7),
  hour: z.coerce.number().int().min(DIGEST_HOUR_MIN).max(DIGEST_HOUR_MAX),
});
export type DigestSettings = z.infer<typeof digestSettingsSchema>;

/** "9 AM", "12 PM", "6 PM". */
export function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "AM" : "PM";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${suffix}`;
}
