import { WebPushError } from "web-push";

export type PushOutcome = "sent" | "gone" | "rejected" | "retry";

/** Push service answer -> what to do. 404/410: the subscription no longer exists. */
export function classifyPushError(error: unknown): PushOutcome {
  if (error instanceof WebPushError) {
    if (error.statusCode === 404 || error.statusCode === 410) return "gone";
    // Permanent for this message (bad request, auth/key mismatch, too large): don't retry.
    if ([400, 401, 403, 413].includes(error.statusCode)) return "rejected";
  }
  // 429, 5xx, timeouts, network errors: try again later.
  return "retry";
}

/** A short, safe description of a failure for logs and step errors: never the endpoint,
 * keys or response body (they can identify a device). */
export function pushErrorReason(error: unknown): string {
  if (error instanceof WebPushError) return `HTTP ${error.statusCode}`;
  if (error instanceof Error) {
    const code = (error as Error & { code?: unknown }).code;
    if (typeof code === "string" && /^[A-Z0-9_]{2,40}$/.test(code)) return code;
    return error.name.slice(0, 40);
  }
  return "unknown";
}
