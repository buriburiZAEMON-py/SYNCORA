import * as Sentry from "@sentry/nextjs";

import { baseSentryOptions } from "@/lib/monitoring/sentry-options";

/**
 * 10.3 Server error reporting (Node.js runtime: pages, route handlers, server actions, the
 * proxy and the Inngest functions). Off when NEXT_PUBLIC_SENTRY_DSN is empty.
 */
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    Sentry.init(baseSentryOptions());
  }
}

/** Errors thrown while rendering or handling a request. */
export const onRequestError = Sentry.captureRequestError;
