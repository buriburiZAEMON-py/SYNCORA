import { NextResponse, type NextRequest } from "next/server";

import { buildCalendar } from "@/lib/ics/calendar";
import { clientIp, clientKey, feedTokenSchema, hashFeedToken } from "@/lib/ics/feed-token";
import { icsHeaders } from "@/lib/ics/response";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 8.2 The private calendar feed (architecture.md §7.9, rules.md §13). Calendar apps call it
 * without a login; the secret token in the URL is the only key. Only its hash is looked up.
 * Unknown, revoked and malformed tokens all get the same 404. Rate limited per caller and
 * per feed. Never cached. The token is never logged.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const plain = (status: number, text: string, extra: Record<string, string> = {}) =>
    new NextResponse(text, {
      status,
      headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", ...extra },
    });

  const { token: raw } = await params;
  // Some apps like the address to end in .ics; both forms work.
  const token = raw.replace(/\.ics$/, "");
  const parsed = feedTokenSchema.safeParse(token);
  const supabase = createAdminClient();

  const { data, error } = await supabase.rpc("open_calendar_feed", {
    // A malformed token still counts against the caller's rate limit.
    p_token_hash: parsed.success ? hashFeedToken(parsed.data) : "",
    p_client_key: clientKey(clientIp(request.headers)),
  });
  const opened = data?.[0];
  if (error || !opened) return plain(500, "Something went wrong");
  if (opened.status === "rate_limited")
    return plain(429, "Too many requests", { "Retry-After": "3600" });
  if (opened.status !== "ok" || !opened.user_id) return plain(404, "Not found");

  const { data: rows, error: eventsError } = await supabase.rpc("calendar_feed_events", {
    p_user_id: opened.user_id,
  });
  if (eventsError) return plain(500, "Something went wrong");

  const body = buildCalendar({
    origin: new URL(request.url).origin,
    feed: true,
    events: (rows ?? []).map((r) => ({
      id: r.event_id,
      groupId: r.group_id,
      groupName: r.group_name,
      title: r.title,
      description: r.description,
      deadlineAt: r.deadline_at,
      sequence: r.ics_sequence,
      updatedAt: r.updated_at,
      offsets: r.offsets,
      done: r.done,
    })),
  });
  return new NextResponse(body, { headers: icsHeaders("syncora.ics", "inline") });
}
