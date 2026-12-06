/** Result a Server Action returns to the form that called it. */
export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; message: string };

export const GENERIC_ERROR = "Something went wrong. Please try again.";
export const RATE_LIMITED = "Too many attempts. Please wait a few minutes and try again.";
export const SIGNED_OUT = "Your session ended. Please log in again.";

/** First validation message from a zod error, safe to show to the user. */
export function firstIssue(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? "Please check the form and try again.";
}

/** The database refused a write because of a per-user rate limit (trigger, SQLSTATE P0429). */
export function isRateLimited(error: { code?: string } | null | undefined): boolean {
  return error?.code === "P0429";
}
