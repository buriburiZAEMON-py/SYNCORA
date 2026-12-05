import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/current-user";
import { isSameOrigin } from "@/lib/http/same-origin";
import { snoozeOptionSchema } from "@/lib/reminders/snooze";
import { snoozeForUser } from "@/lib/reminders/snooze-server";

/**
 * 9.3 Snooze from the notification's "Snooze 3 hours" button (the service worker calls
 * this). Same-origin and signed-in only; the database does every other check.
 */
const bodySchema = z.object({ eventId: z.uuid(), option: snoozeOptionSchema });
const MAX_BODY_BYTES = 1024;

function reply(status: number, body: Record<string, string>) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  const sameOrigin = isSameOrigin({
    origin: request.headers.get("origin"),
    host: request.headers.get("host"),
    secFetchSite: request.headers.get("sec-fetch-site"),
  });
  if (!sameOrigin) return reply(403, { status: "forbidden" });

  const { supabase, user } = await getCurrentUser();
  if (!user) return reply(401, { status: "signed_out" });

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return reply(400, { status: "invalid_input" });
  let parsed: z.infer<typeof bodySchema>;
  try {
    const result = bodySchema.safeParse(JSON.parse(text));
    if (!result.success) return reply(400, { status: "invalid_input" });
    parsed = result.data;
  } catch {
    return reply(400, { status: "invalid_input" });
  }

  const status = await snoozeForUser(supabase, user.id, parsed.eventId, parsed.option);
  const code =
    status === "snoozed"
      ? 200
      : status === "rate_limited"
        ? 429
        : status === "not_found"
          ? 404
          : 409;
  return reply(code, { status });
}
