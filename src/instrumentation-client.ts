import * as Sentry from "@sentry/nextjs";

import { baseSentryOptions } from "@/lib/monitoring/sentry-options";

/**
 * 10.3 Browser error reporting. Events go to our own /api/monitoring route (same origin), which
 * passes them on to Sentry: the strict CSP needs no extra origin and ad blockers don't drop
 * them. Off when NEXT_PUBLIC_SENTRY_DSN is empty.
 */
Sentry.init({
  ...baseSentryOptions(),
  tunnel: "/api/monitoring",
});
