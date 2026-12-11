import { type NextRequest } from "next/server";

import { isSameOrigin } from "@/lib/http/same-origin";
import { sentryDsn } from "@/lib/monitoring/sentry-options";
import { checkEnvelope, MAX_ENVELOPE_BYTES } from "@/lib/monitoring/tunnel";

/**
 * 10.3 Sentry tunnel: the browser sends error reports here (same origin), and we pass them on
 * to our Sentry project only. Public (errors on /login matter too), same-origin only, size
 * capped. The reports were already scrubbed in the browser (beforeSend).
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
