import { type NextRequest } from "next/server";

import { isSameOrigin } from "@/lib/http/same-origin";
import { sentryDsn } from "@/lib/monitoring/sentry-options";
import { clientIp } from "@/lib/ics/feed-token";
import { logEvent } from "@/lib/monitoring/log";
import { getCurrentUser } from "@/lib/auth/current-user";
import {
  checkEnvelope,
  MAX_ENVELOPE_BYTES,
  reportSenderKey,
  secondsUntilUtcMidnight,
} from "@/lib/monitoring/tunnel";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 10.3 Sentry tunnel: the browser sends error reports here (same origin), and we pass them on
 * to our Sentry project only. Public (errors on /login matter too), same-origin only, size
 * capped, and limited to 5 reports per sender per day plus a total cap (10.S). The reports were already scrubbed in the browser (beforeSend).
 */
function empty(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const sameOrigin = isSameOrigin({
    origin: request.headers.get("origin"),
    host: request.headers.get("host"),
    secFetchSite: request.headers.get("sec-fetch-site"),
  });
  if (!sameOrigin) return empty(403);

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_ENVELOPE_BYTES) return empty(413);

  const body = await request.text();
  const check = checkEnvelope(body, sentryDsn());
  if (!check.ok) return empty(check.status);

  // Spam limit. If the limiter itself can't be reached, the report still goes through:
  // error reports matter most exactly when something is broken.
  // The sender is the signed-in user, or the IP for signed-out visitors (e.g. on /login).
  const { user } = await getCurrentUser().catch(() => ({ user: null }));
  const { data: allowed, error } = await createAdminClient().rpc("allow_monitoring_report", {
    p_client_key: reportSenderKey({ userId: user?.id ?? null, ip: clientIp(request.headers) }),
  });
  if (error) logEvent("warn", "monitoring report limiter unavailable", { code: error.code });
  else if (!allowed)
    return new Response(null, {
      status: 429,
      headers: { "Cache-Control": "no-store", "Retry-After": String(secondsUntilUtcMidnight()) },
    });

  try {
    const upstream = await fetch(check.envelopeUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      body,
      signal: AbortSignal.timeout(5000),
    });
    return empty(upstream.ok ? 200 : upstream.status === 429 ? 429 : 502);
  } catch {
    return empty(502);
  }
}
