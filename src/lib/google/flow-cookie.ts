import { timingSafeEqual } from "node:crypto";

import { z } from "zod";

/**
 * The short-lived cookie that ties Google's answer to the browser and user that started the
 * connection (state = CSRF protection, verifier = PKCE). httpOnly, 10 minutes, only sent to
 * /api/google-calendar, deleted on return.
 */
export const FLOW_COOKIE = "syncora_gcal_flow";
export const FLOW_COOKIE_PATH = "/api/google-calendar";
export const FLOW_COOKIE_MAX_AGE = 600;

const flowSchema = z.object({
  state: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  verifier: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  userId: z.uuid(),
});
export type Flow = z.infer<typeof flowSchema>;

export function encodeFlow(flow: Flow): string {
  return Buffer.from(JSON.stringify(flow), "utf8").toString("base64url");
}

export function decodeFlow(value: string | undefined): Flow | null {
  if (!value || value.length > 1000) return null;
  try {
    const parsed = flowSchema.safeParse(
      JSON.parse(Buffer.from(value, "base64url").toString("utf8")),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Constant-time comparison of the state Google sent back with the one we stored. */
export function sameState(a: string | null, b: string): boolean {
  if (!a) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
