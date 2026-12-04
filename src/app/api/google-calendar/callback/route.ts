import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/current-user";
import { getGoogleEnv, isGoogleCalendarConfigured } from "@/lib/env.server";
import { GoogleApiError } from "@/lib/google/calendar-api";
import { decodeFlow, FLOW_COOKIE, FLOW_COOKIE_PATH, sameState } from "@/lib/google/flow-cookie";
import { requestGoogleCalendarSync } from "@/lib/google/notify";
import { exchangeCode, GOOGLE_CALENDAR_SCOPE, revokeToken } from "@/lib/google/oauth";
import { createSyncoraCalendar } from "@/lib/google/sync";
import { encryptToken } from "@/lib/google/token-crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 8.3 Google sends the user back here after the consent screen. Checks, in order: the same
 * browser and user started it (state cookie), Google said yes, it is the SAME Google account
 * as the login, and calendar access was actually granted. Then: create the SYNCORA calendar,
 * store the refresh token encrypted, start the first sync. Tokens never reach the browser.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const origin = url.origin;
  const done = (result: string) => {
    const response = NextResponse.redirect(new URL(`/settings?calendar=${result}`, origin));
    response.headers.set("Cache-Control", "no-store");
    response.cookies.set(FLOW_COOKIE, "", { path: FLOW_COOKIE_PATH, maxAge: 0 });
    return response;
  };

  const { user } = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/settings", origin));
  if (!isGoogleCalendarConfigured()) return done("unavailable");

  const flow = decodeFlow(request.cookies.get(FLOW_COOKIE)?.value);
  if (!flow || flow.userId !== user.id || !sameState(url.searchParams.get("state"), flow.state)) {
    return done("expired");
  }
  if (url.searchParams.get("error")) return done("denied");
  const code = url.searchParams.get("code");
  if (!code || code.length > 2048) return done("error");

  const env = getGoogleEnv();
  let tokens: Awaited<ReturnType<typeof exchangeCode>>;
  try {
    tokens = await exchangeCode({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      code,
      codeVerifier: flow.verifier,
      redirectUri: `${origin}/api/google-calendar/callback`,
    });
  } catch {
    return done("error");
  }

  // Same Google account as the login, and calendar access really granted (Google lets
  // people untick permissions). Otherwise give the access straight back.
  const loginEmail = user.email?.toLowerCase();
  if (!tokens.email || !loginEmail || tokens.email !== loginEmail) {
    await revokeToken(tokens.refreshToken);
    return done("wrong_account");
  }
  if (!tokens.scopes.includes(GOOGLE_CALENDAR_SCOPE)) {
    await revokeToken(tokens.refreshToken);
    return done("missing_permission");
  }

  const admin = createAdminClient();
  const [{ data: existing }, { data: profile }] = await Promise.all([
    admin.from("google_calendar_links").select("calendar_id").eq("user_id", user.id).maybeSingle(),
    admin.from("profiles").select("timezone").eq("id", user.id).maybeSingle(),
  ]);

  // Reconnecting keeps the existing SYNCORA calendar (the sync makes a new one if it's gone).
  let calendarId = existing?.calendar_id ?? null;
  if (!calendarId) {
    try {
      calendarId = await createSyncoraCalendar(tokens.accessToken, profile?.timezone ?? "UTC");
    } catch (error) {
      await revokeToken(tokens.refreshToken);
      const apiOff =
        error instanceof GoogleApiError &&
        error.status === 403 &&
        (error.reason === "accessNotConfigured" || error.reason === "forbidden");
      return done(apiOff ? "api_disabled" : "error");
    }
  }

  const { error } = await admin.from("google_calendar_links").upsert({
    user_id: user.id,
    google_email: tokens.email,
    calendar_id: calendarId,
    refresh_token_encrypted: encryptToken(
      tokens.refreshToken,
      user.id,
      env.GOOGLE_TOKEN_ENCRYPTION_KEY,
    ),
    status: "active",
    app_url: origin,
    last_error: null,
  });
  if (error) {
    await revokeToken(tokens.refreshToken);
    return done("error");
  }

  await requestGoogleCalendarSync([user.id]);
  return done("connected");
}
