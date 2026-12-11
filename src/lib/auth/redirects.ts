/**
 * Helpers for where users are sent before and after login. Plain functions (no Next.js
 * imports) so they are easy to unit test.
 */

/** Where signed-in users land by default. */
export const DEFAULT_AFTER_LOGIN = "/groups";

/**
 * Paths anyone may open without being logged in. Everything else requires login.
 * /api/inngest is called server-to-server by Inngest and verified by its signing key.
 * /api/calendar/<token> is polled by calendar apps; the secret token is its only key.
 * /api/monitoring passes browser error reports to Sentry (errors on /login matter too); it is
 * same-origin only and forwards to our own Sentry project only.
 * /privacy and /terms must be readable before signing up.
 */
const PUBLIC_PATHS = [
  "/login",
  "/auth/callback",
  "/api/inngest",
  "/api/calendar",
  "/api/monitoring",
  "/privacy",
  "/terms",
];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Returns `next` only if it is a safe path on THIS site, otherwise the default.
 * Blocks open redirects such as `//evil.com`, `/\evil.com` or `https://evil.com`.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return DEFAULT_AFTER_LOGIN;
  }
  if (next.length > 512 || /[\u0000-\u001f]/.test(next)) return DEFAULT_AFTER_LOGIN;
  return next;
}
