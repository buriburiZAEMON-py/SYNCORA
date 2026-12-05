import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/current-user";
import { getGoogleEnv, isGoogleCalendarConfigured } from "@/lib/env.server";
import {
  encodeFlow,
  FLOW_COOKIE,
  FLOW_COOKIE_MAX_AGE,
  FLOW_COOKIE_PATH,
} from "@/lib/google/flow-cookie";
import { buildAuthUrl, createPkce, createState } from "@/lib/google/oauth";

/**
 * 8.3 "Connect Google Calendar": send the signed-in user to Google's consent screen, with
 * their login account pre-selected. Nothing is stored yet.
 */
export async function GET(request: NextRequest) {
  const origin = new URL(request.url).origin;
  const { user } = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login?next=/settings", origin));
  if (!isGoogleCalendarConfigured()) {
    return NextResponse.redirect(new URL("/settings?calendar=unavailable", origin));
  }

  const { GOOGLE_CLIENT_ID } = getGoogleEnv();
  const state = createState();
  const { verifier, challenge } = createPkce();
  const response = NextResponse.redirect(
    buildAuthUrl({
      clientId: GOOGLE_CLIENT_ID,
      redirectUri: `${origin}/api/google-calendar/callback`,
      state,
      codeChallenge: challenge,
      loginHint: user.email,
    }),
  );
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(FLOW_COOKIE, encodeFlow({ state, verifier, userId: user.id }), {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: FLOW_COOKIE_PATH,
    maxAge: FLOW_COOKIE_MAX_AGE,
  });
  return response;
}
