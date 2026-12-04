import { NextResponse, type NextRequest } from "next/server";

import { safeNextPath } from "@/lib/auth/redirects";
import { createClient } from "@/lib/supabase/server";
import { ianaTimezoneSchema } from "@/lib/time/timezone";

/**
 * Google sends the user back here (via Supabase) after sign-in.
 *   ?code=...   one-time code, exchanged for a session cookie (PKCE flow)
 *   ?next=...   where to go afterwards (same-site paths only)
 *   ?tz=...     the browser's IANA timezone, stored on first login
 *   ?error=...  set by Supabase when sign-in was refused (e.g. signups are closed)
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const loginWithError = (code: "signups_closed" | "auth_failed") =>
    NextResponse.redirect(new URL(`/login?error=${code}`, request.url));

  const errorDescription = searchParams.get("error_description") ?? "";
  if (searchParams.get("error")) {
    // The signup-switch hook rejects new accounts with a "Signups are closed" message.
    const closed =
      searchParams.get("error_code") === "signup_disabled" ||
      /signups are closed/i.test(errorDescription);
    return loginWithError(closed ? "signups_closed" : "auth_failed");
  }

  const code = searchParams.get("code");
  if (!code) return loginWithError("auth_failed");

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return loginWithError("auth_failed");

  // Store the browser's timezone, but only while the profile still has the default (UTC),
  // so a timezone the user picked later in settings is never overwritten.
  const tz = ianaTimezoneSchema.safeParse(searchParams.get("tz"));
  if (tz.success && tz.data !== "UTC") {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await supabase
        .from("profiles")
        .update({ timezone: tz.data })
        .eq("id", user.id)
        .eq("timezone", "UTC");
    }
  }

  return NextResponse.redirect(new URL(safeNextPath(searchParams.get("next")), request.url));
}
