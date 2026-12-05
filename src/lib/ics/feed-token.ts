import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";

/**
 * Calendar feed tokens (rules.md §8 + §13): same rules as invite links. 32 random bytes from
 * the OS's cryptographic generator, base64url (43 chars). Only the SHA-256 hash is stored, so
 * a database leak exposes no working feed link.
 */
export const feedTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export function hashFeedToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateFeedToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashFeedToken(token) };
}

/** Rate-limit key for a caller: a hash of the IP (the raw IP is never stored). */
export function clientKey(ip: string): string {
  return createHash("sha256").update(`calendar-feed:${ip}`, "utf8").digest("hex").slice(0, 32);
}

/** The caller's IP as the hosting platform reports it (first x-forwarded-for entry). */
export function clientIp(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}
