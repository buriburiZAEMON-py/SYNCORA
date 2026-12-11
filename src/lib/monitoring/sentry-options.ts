import type { BrowserOptions, NodeOptions } from "@sentry/nextjs";

import { scrubBreadcrumb, scrubEvent } from "@/lib/monitoring/scrub";

/**
 * 10.3 Shared Sentry settings for the browser and the server.
 *
 * - No DSN (NEXT_PUBLIC_SENTRY_DSN empty) = Sentry is off; the app works the same.
 * - Errors only: no performance tracing, no session replay, no default personal data
 *   (free Developer plan: about 5,000 errors a month, 1 user).
 * - Every event and breadcrumb goes through the scrubber first (rules.md §12, §17).
 */
export function sentryDsn(): string | undefined {
  // Written out literally so Next.js inlines it into the browser bundle.
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
  return dsn ? dsn : undefined;
}

export function sentryEnvironment(): string {
  return process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development";
}

export function baseSentryOptions(): BrowserOptions & NodeOptions {
  const dsn = sentryDsn();
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: sentryEnvironment(),
    // Sentry v11 collects all of these by default: switch every one off (the scrubber below
    // is the second line of defence).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
    },
    // Errors only. Leaving tracesSampleRate unset keeps performance tracing off.
    maxBreadcrumbs: 30,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
  };
}

/** Where the Sentry project from a DSN accepts envelopes, or null for a malformed DSN. */
export function parseDsn(
  dsn: string | undefined,
): { envelopeUrl: string; publicKey: string; projectId: string } | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\/+/, "");
    if (!url.username || !/^\d+$/.test(projectId)) return null;
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return {
      envelopeUrl: `${url.protocol}//${url.host}/api/${projectId}/envelope/`,
      publicKey: url.username,
      projectId,
    };
  } catch {
    return null;
  }
}
