/**
 * The 10 built-in avatars (Phase 9B.2). The keys match the profiles_avatar_key_known check in
 * the database. Avatars have no visible names: screen readers hear "Avatar 1" to "Avatar 10".
 */
export const AVATAR_KEYS = [
  "spray",
  "plane",
  "clock",
  "bolt",
  "rocket",
  "cassette",
  "cactus",
  "ghost",
  "planet",
  "phones",
] as const;

export type AvatarKey = (typeof AVATAR_KEYS)[number];

export function isAvatarKey(value: unknown): value is AvatarKey {
  return typeof value === "string" && (AVATAR_KEYS as readonly string[]).includes(value);
}

/**
 * The avatar to show: the one the person picked, else a stable one chosen from their user id,
 * so a new member still gets a distinct picture before visiting their profile.
 */
export function avatarFor(userId: string, picked: string | null | undefined): AvatarKey {
  if (isAvatarKey(picked)) return picked;
  let hash = 0;
  for (const ch of userId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_KEYS[hash % AVATAR_KEYS.length] ?? "rocket";
}
