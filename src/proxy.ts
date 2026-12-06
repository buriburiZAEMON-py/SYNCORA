import type { NextRequest } from "next/server";

import { publicEnv } from "@/lib/env";
import { buildCsp, createNonce } from "@/lib/http/csp";
import { updateSession } from "@/lib/supabase/session";

// Next.js 16 "proxy" (formerly middleware): runs before every matched request.
// 10.2: every page gets a Content-Security-Policy with a fresh nonce. It is set on the request
// (so Next.js puts the nonce on its own scripts, and the layout can read `x-nonce`) and on the
// response (so the browser enforces it).
export async function proxy(request: NextRequest) {
  const nonce = createNonce();
  const csp = buildCsp(nonce, {
    supabaseUrl: publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    dev: process.env.NODE_ENV !== "production",
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = await updateSession(request, requestHeaders);
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    // Everything except Next.js internals and static files (images, icons, the manifest and
    // the service worker, which must load before login and carries no user data).
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)",
  ],
};
