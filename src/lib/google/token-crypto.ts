import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encryption for stored Google refresh tokens (rules.md §13): AES-256-GCM with a server-only
 * key. The user id is bound in as "additional authenticated data", so a token copied into
 * another user's row cannot be decrypted. Format: v1.<iv>.<tag>.<ciphertext> (base64url).
 */
const VERSION = "v1";

function keyFrom(base64url: string): Buffer {
  const key = Buffer.from(base64url, "base64url");
  if (key.length !== 32) throw new Error("The token encryption key must be 32 bytes.");
  return key;
}

export function encryptToken(plain: string, userId: string, keyBase64url: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(keyBase64url), iv);
  cipher.setAAD(Buffer.from(userId, "utf8"));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), data]
    .map((p) => (typeof p === "string" ? p : p.toString("base64url")))
    .join(".");
}

/** Throws if the value was changed, belongs to another user or uses another key. */
export function decryptToken(sealed: string, userId: string, keyBase64url: string): string {
  const [version, iv, tag, data] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || !data) throw new Error("Unknown token format.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyFrom(keyBase64url),
    Buffer.from(iv, "base64url"),
    // Refuse shortened authentication tags (they would weaken the integrity check).
    { authTagLength: 16 },
  );
  decipher.setAAD(Buffer.from(userId, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(data, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
