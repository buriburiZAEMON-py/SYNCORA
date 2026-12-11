import { createHash } from "node:crypto";

import { parseDsn } from "@/lib/monitoring/sentry-options";

/** Browser error envelopes are a few KB; anything bigger is not ours (or is abuse). */
export const MAX_ENVELOPE_BYTES = 200 * 1024;

export type EnvelopeCheck =
  { ok: true; envelopeUrl: string } | { ok: false; status: 400 | 404 | 413 };

/**
 * 10.3 Decide whether /api/monitoring may pass an envelope on to Sentry. It only ever forwards
 * to OUR project (the DSN in the envelope header must be ours), so the route can't be used to
 * send data anywhere else.
 */
export function checkEnvelope(body: string, ourDsn: string | undefined): EnvelopeCheck {
  const ours = parseDsn(ourDsn);
  if (!ours) return { ok: false, status: 404 };
  if (body.length > MAX_ENVELOPE_BYTES) return { ok: false, status: 413 };

  const firstLine = body.split("\n", 1)[0] ?? "";
  let header: unknown;
  try {
    header = JSON.parse(firstLine);
  } catch {
    return { ok: false, status: 400 };
  }
  const dsn =
    typeof header === "object" && header !== null && "dsn" in header
      ? (header as { dsn: unknown }).dsn
      : undefined;
  const theirs = parseDsn(typeof dsn === "string" ? dsn : undefined);
  if (
    !theirs ||
    theirs.publicKey !== ours.publicKey ||
    theirs.projectId !== ours.projectId ||
    theirs.envelopeUrl !== ours.envelopeUrl
  ) {
    return { ok: false, status: 400 };
  }
  return { ok: true, envelopeUrl: ours.envelopeUrl };
}

/**
 * 10.S Rate-limit key for an error-report sender: the signed-in user, or the IP for signed-out
 * visitors. Only a hash is used, so neither the user id nor the IP is stored with the count.
 */
export function reportSenderKey(sender: { userId: string | null; ip: string }): string {
  const who = sender.userId ? `user:${sender.userId}` : `ip:${sender.ip}`;
  return createHash("sha256").update(`monitoring:${who}`, "utf8").digest("hex").slice(0, 32);
}

/** Seconds until the next UTC midnight, when a sender's daily allowance starts again. */
export function secondsUntilUtcMidnight(now = new Date()): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}
