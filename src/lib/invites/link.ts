/**
 * "I have an invite link" (9B clean layouts): pull the token out of whatever was pasted,
 * a full link (".../join/<token>") or the bare token. Returns null when nothing in it looks
 * like a token. The join page validates the token again; this only decides where to go.
 */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function inviteTokenFromInput(input: string): string | null {
  const text = input.trim();
  if (TOKEN.test(text)) return text;
  const match = /\/join\/([A-Za-z0-9_-]{43})(?:[/?#]|$)/.exec(text);
  return match?.[1] ?? null;
}
