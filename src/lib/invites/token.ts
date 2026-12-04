import { createHash, randomBytes } from "node:crypto";

import { z } from "zod";

/**
 * Invite tokens (rules.md §8):
 *   - 32 random bytes from the OS's cryptographic generator, base64url-encoded (43 chars).
 *     That's 256 bits: guessing one is practically impossible.
 *   - Only the SHA-256 hash is stored. A database leak exposes no working links.
 */
export const inviteTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Invalid invite token");

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInviteToken(token) };
}
