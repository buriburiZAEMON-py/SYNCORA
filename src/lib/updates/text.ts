import { z } from "zod";

/**
 * 9A Event Updates (prd.md F20): text and links only. Limits match the database checks.
 * Only the owner and admins post updates; members react and reply.
 */
export const UPDATE_MAX = 500;
export const REPLY_MAX = 100;
export const REPLIES_PER_UPDATE = 25;

/** The six reactions. The database stores the key; the page shows the emoji. */
export const REACTIONS = [
  { key: "like", emoji: "👍", label: "Like" },
  { key: "love", emoji: "❤️", label: "Love" },
  { key: "laugh", emoji: "😂", label: "Laugh" },
  { key: "wow", emoji: "😮", label: "Wow" },
  { key: "pray", emoji: "🙏", label: "Thanks" },
  { key: "done", emoji: "✅", label: "Done" },
] as const;
export type ReactionKey = (typeof REACTIONS)[number]["key"];
export const reactionSchema = z.enum(
  REACTIONS.map((r) => r.key) as [ReactionKey, ...ReactionKey[]],
);

const uuid = z.uuid();
const ids = { groupId: uuid, eventId: uuid };

/** Update text: trimmed, 1-500 characters, line breaks kept. */
export const updateBodySchema = z.string().trim().min(1).max(UPDATE_MAX);
/** Reply text: one line (whitespace collapsed), 1-100 characters. */
export const replyBodySchema = z
  .string()
  .transform((s) => s.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(1).max(REPLY_MAX));

export const postUpdateSchema = z.object({ ...ids, body: updateBodySchema });
export const editUpdateSchema = z.object({ ...ids, updateId: uuid, body: updateBodySchema });
export const updateIdSchema = z.object({ ...ids, updateId: uuid });
export const replySchema = z.object({ ...ids, updateId: uuid, body: replyBodySchema });
export const editReplySchema = z.object({ ...ids, replyId: uuid, body: replyBodySchema });
export const replyIdSchema = z.object({ ...ids, replyId: uuid });
/** "" = remove your reaction. */
export const reactSchema = z.object({
  ...ids,
  updateId: uuid,
  reaction: z.union([reactionSchema, z.literal("").transform(() => null)]),
});

export type TextPart =
  { type: "text"; value: string } | { type: "link"; value: string; href: string };

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING = /[.,;:!?)\]}'"]+$/;

/**
 * Split text into plain parts and http(s) links (rules.md §14). Everything is rendered as
 * escaped text by React; only links that parse as http/https become anchors.
 */
export function linkify(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const start = match.index ?? 0;
    let raw = match[0];
    const trail = TRAILING.exec(raw)?.[0] ?? "";
    raw = raw.slice(0, raw.length - trail.length);
    let href: string | null = null;
    try {
      const url = new URL(raw);
      if ((url.protocol === "http:" || url.protocol === "https:") && url.hostname) href = url.href;
    } catch {
      href = null;
    }
    if (!href) continue;
    if (start > last) parts.push({ type: "text", value: text.slice(last, start) });
    parts.push({ type: "link", value: raw, href });
    last = start + raw.length;
  }
  if (last < text.length) parts.push({ type: "text", value: text.slice(last) });
  return parts;
}

/** Same, for a reaction to a reply. */
export const reactReplySchema = z.object({
  ...ids,
  replyId: uuid,
  reaction: z.union([reactionSchema, z.literal("").transform(() => null)]),
});

/** Shown after an action (?update=<status>). */
export const UPDATE_MESSAGES: Record<string, string> = {
  posted: "Update posted. Everyone in the group is notified.",
  posted_quiet: "Update posted, but notifications couldn't be sent right now.",
  replied: "Reply posted.",
  edited: "Saved.",
  deleted: "Deleted.",
  forbidden: "You can't do that.",
  closed: "This event is over, so its updates are closed.",
  full: "This update already has the maximum of 25 replies.",
  invalid_input: `Updates can be up to ${UPDATE_MAX} characters and replies up to ${REPLY_MAX}.`,
  rate_limited: "You're doing that too often. Please wait a while.",
  not_found: "That update no longer exists.",
};
