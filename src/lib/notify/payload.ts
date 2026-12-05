/**
 * The push message (rules.md §12): small and non-sensitive. Event title, "Due in ..." text,
 * an in-app link and a tag. Never tokens, emails or other people's names.
 */
export type PushMessage = {
  title: string;
  body: string;
  /** In-app path opened when the notification is tapped. */
  url: string;
  /** Same tag = the device replaces, not stacks, a repeated notification. */
  tag: string;
  /** 9.2 Escalated reminder: stays on screen until the user acts on it. */
  urgent?: true;
  /** 9.3 A reminder that can be snoozed from the notification (not updates or digests). */
  snooze?: true;
};

const IN_APP_PATH = /^\/[A-Za-z0-9/_-]*$/;

/** Only an in-app path is allowed as the click target; anything else opens the reminder list. */
export function safeInAppPath(link: string | null | undefined): string {
  return link && IN_APP_PATH.test(link) && !link.startsWith("//") ? link : "/notifications";
}

export function buildPushMessage(input: {
  title: string;
  body: string;
  link: string | null;
  tag: string;
  urgent?: boolean;
  snooze?: boolean;
}): PushMessage {
  return {
    title: input.title.slice(0, 120) || "SYNCORA",
    body: input.body.slice(0, 240),
    url: safeInAppPath(input.link),
    tag: input.tag.slice(0, 64),
    ...(input.urgent ? { urgent: true as const } : {}),
    ...(input.snooze ? { snooze: true as const } : {}),
  };
}

/**
 * Web Push "Topic" header: lets the push service replace an undelivered copy of the same
 * message. At most 32 URL-safe characters; a uuid without dashes is exactly 32.
 */
export function pushTopic(id: string): string {
  return id.replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
}
