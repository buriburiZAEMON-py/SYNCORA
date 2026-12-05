import { createHash, randomBytes } from "node:crypto";

/**
 * Google OAuth for the Calendar connection (8.3, rules.md §13). Plain fetch, no SDK.
 * Errors carry only an HTTP status or Google's error code: never a token.
 */

/** Least privilege: only calendars SYNCORA creates; openid + email confirm the account. */
export const GOOGLE_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.app.created";
export const GOOGLE_SCOPES = ["openid", "email", GOOGLE_CALENDAR_SCOPE];

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const TIMEOUT_MS = 10_000;

export class GoogleAuthError extends Error {
  constructor(
    /** e.g. "invalid_grant" (access revoked or expired), or "http_500". */
    readonly code: string,
  ) {
    super(`Google sign-in failed (${code})`);
  }
}

/** PKCE (RFC 7636): a one-time secret kept in a cookie, only its hash goes to Google. */
export function createPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function createState(): string {
  return randomBytes(32).toString("base64url");
}

export function buildAuthUrl(options: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  /** Pre-selects the Google account the user logged in with. */
  loginHint?: string;
}): string {
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    // A refresh token, so syncing works later without the user present.
    access_type: "offline",
    // Always show consent, so Google always returns a refresh token (also on reconnect).
    prompt: "consent",
    state: options.state,
    code_challenge: options.codeChallenge,
    code_challenge_method: "S256",
    ...(options.loginHint ? { login_hint: options.loginHint } : {}),
  }).toString();
  return url.toString();
}

async function postForm(url: string, form: Record<string, string>): Promise<Response> {
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new GoogleAuthError("network");
  }
}

async function errorCode(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: unknown };
  return typeof body.error === "string" && /^[a-z_]{1,40}$/.test(body.error)
    ? body.error
    : `http_${res.status}`;
}

type IdTokenClaims = { email?: unknown; email_verified?: unknown; aud?: unknown; iss?: unknown };

/**
 * Reads the account's email from the ID token. The token came straight from Google's token
 * endpoint over TLS in this same request, so its signature need not be re-checked (OpenID
 * Connect Core §3.1.3.7); the audience and issuer still are.
 */
export function verifiedEmailFromIdToken(idToken: string, clientId: string): string | null {
  const payload = idToken.split(".")[1];
  if (!payload) return null;
  let claims: IdTokenClaims;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as IdTokenClaims;
  } catch {
    return null;
  }
  const issuerOk =
    claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!issuerOk || claims.aud !== clientId) return null;
  if (claims.email_verified !== true || typeof claims.email !== "string") return null;
  return claims.email.toLowerCase();
}

export async function exchangeCode(options: {
  clientId: string;
  clientSecret: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<{ refreshToken: string; accessToken: string; scopes: string[]; email: string | null }> {
  const res = await postForm(TOKEN_URL, {
    grant_type: "authorization_code",
    code: options.code,
    code_verifier: options.codeVerifier,
    redirect_uri: options.redirectUri,
    client_id: options.clientId,
    client_secret: options.clientSecret,
  });
  if (!res.ok) throw new GoogleAuthError(await errorCode(res));
  const body = (await res.json()) as {
    refresh_token?: string;
    access_token?: string;
    scope?: string;
    id_token?: string;
  };
  if (!body.refresh_token || !body.access_token) throw new GoogleAuthError("no_refresh_token");
  return {
    refreshToken: body.refresh_token,
    accessToken: body.access_token,
    scopes: (body.scope ?? "").split(" ").filter(Boolean),
    email: body.id_token ? verifiedEmailFromIdToken(body.id_token, options.clientId) : null,
  };
}

/** A short-lived access token (never stored). "invalid_grant" = access revoked or expired. */
export async function refreshAccessToken(options: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<string> {
  const res = await postForm(TOKEN_URL, {
    grant_type: "refresh_token",
    refresh_token: options.refreshToken,
    client_id: options.clientId,
    client_secret: options.clientSecret,
  });
  if (!res.ok) throw new GoogleAuthError(await errorCode(res));
  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) throw new GoogleAuthError("no_access_token");
  return body.access_token;
}

/** Best effort: tells Google to drop SYNCORA's access. Never throws. */
export async function revokeToken(token: string): Promise<boolean> {
  const res = await postForm(REVOKE_URL, { token }).catch(() => null);
  return Boolean(res?.ok);
}
