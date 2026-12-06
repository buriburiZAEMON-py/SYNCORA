import { z } from "zod";

import { AVATAR_KEYS } from "@/lib/profiles/avatars";

export const DISPLAY_NAME_MAX = 40;

// Control characters, zero-width characters and text-direction overrides.
export const HIDDEN_CHARACTERS = new RegExp(
  "[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]",
);

/**
 * Profile form (9B.2): your name as your crew sees it, and one of the built-in avatars.
 * Whitespace is collapsed and control characters are refused, so a name can't hide text or
 * break a layout.
 */
export const profileSchema = z.object({
  displayName: z
    .string()
    .transform((s) => s.normalize("NFC").replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(1, "Enter a name.")
        .max(DISPLAY_NAME_MAX, `Use at most ${DISPLAY_NAME_MAX} characters.`)
        .refine((s) => !HIDDEN_CHARACTERS.test(s), {
          message: "That name has characters we can't show.",
        }),
    ),
  avatar: z.enum(AVATAR_KEYS),
});
