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
  reminderId: string;
}): PushMessage {
  return {
    title: input.title.slice(0, 120) || "SYNCORA",
    body: input.body.slice(0, 240),
    url: safeInAppPath(input.link),
    tag: `reminder-${input.reminderId}`,
  };
}

/**
 * Web Push "Topic" header: lets the push service replace an undelivered copy of the same
 * message. At most 32 URL-safe characters; a uuid without dashes is exactly 32.
 */
export function pushTopic(reminderId: string): string {
  return reminderId.replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
}
