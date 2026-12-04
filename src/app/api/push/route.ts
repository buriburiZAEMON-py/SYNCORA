import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";

import { getCurrentUser } from "@/lib/auth/current-user";
import { isSameOrigin } from "@/lib/http/same-origin";
import { deviceLabel } from "@/lib/notify/device-label";
import { removePushBodySchema, savePushBodySchema } from "@/lib/notify/subscription";

/**
 * 7.2 Save (POST) or remove (DELETE) this device's push subscription (architecture.md §7.8).
 * Same-origin only, signed-in only, small validated JSON only. Saving goes through the
 * database function (validation, 20-device cap, rate limit); removing is RLS (own rows).
 * Responses never echo the endpoint or keys.
 */

const MAX_BODY_BYTES = 4096;

function reply(status: number, body: Record<string, string>) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function sameOrigin(request: NextRequest) {
  return isSameOrigin({
    origin: request.headers.get("origin"),
    host: request.headers.get("host"),
    secFetchSite: request.headers.get("sec-fetch-site"),
  });
}

async function readBody<T extends z.ZodType>(request: NextRequest, schema: T) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? (parsed.data as z.infer<T>) : null;
  } catch {
    return null;
  }
}

const STATUS_CODES: Record<string, number> = {
  saved: 200,
  not_found: 404,
  invalid_input: 400,
  rate_limited: 429,
  too_many_devices: 409,
  forbidden: 401,
};

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return reply(403, { status: "forbidden" });
  const { supabase, user } = await getCurrentUser();
  if (!user) return reply(401, { status: "forbidden" });

  const body = await readBody(request, savePushBodySchema);
  if (!body) return reply(400, { status: "invalid_input" });

  const { data, error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: body.subscription.endpoint,
    p_p256dh: body.subscription.keys.p256dh,
    p_auth: body.subscription.keys.auth,
    p_device_label: deviceLabel(request.headers.get("user-agent")),
    // The generated types don't model optional args as nullable.
    p_old_endpoint: (body.oldEndpoint ?? null) as string,
    p_turn_on: body.mode === "on",
  });
  if (error) return reply(500, { status: "error" });
  const status = typeof data === "string" ? data : "error";
  return reply(STATUS_CODES[status] ?? 500, { status });
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return reply(403, { status: "forbidden" });
  const { supabase, user } = await getCurrentUser();
  if (!user) return reply(401, { status: "forbidden" });

  const body = await readBody(request, removePushBodySchema);
  if (!body) return reply(400, { status: "invalid_input" });

  // RLS: only your own device can be deleted.
  const { error } = await supabase
    .from("notification_channels")
    .delete()
    .eq("user_id", user.id)
    .eq("endpoint", body.endpoint);
  if (error) return reply(500, { status: "error" });
  return reply(200, { status: "removed" });
}
