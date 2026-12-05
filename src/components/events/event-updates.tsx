import { MessageMenu } from "@/components/events/message-menu";
import { Avatar } from "@/components/ui/avatar";
import type { GroupRole } from "@/lib/groups/permissions";
import type { AvatarKey } from "@/lib/profiles/avatars";
import { formatRelative } from "@/lib/time/format";
import { canDeleteMessage, canPostUpdate } from "@/lib/updates/permissions";
import {
  linkify,
  REACTIONS,
  REPLIES_PER_UPDATE,
  REPLY_MAX,
  UPDATE_MAX,
  type ReactionKey,
} from "@/lib/updates/text";

/**
 * 9A Event Updates (prd.md F20): the owner and admins post short text-and-link updates,
 * newest first; everyone reacts and replies (one level). All text is rendered escaped by
 * React; only http(s) links become anchors. Every button posts a plain form to a Server
 * Action, and the database re-checks every permission.
 */
export type UpdateMessage = {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
  edited: boolean;
};
export type ReplyView = UpdateMessage & { reactions: { userId: string; reaction: string }[] };
export type EventUpdateView = UpdateMessage & {
  replies: ReplyView[];
  reactions: { userId: string; reaction: string }[];
};
type Action = (formData: FormData) => Promise<void>;

export function LinkifiedText({ text }: { text: string }) {
  return (
    <>
      {linkify(text).map((part, i) =>
        part.type === "link" ? (
          <a
            key={i}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="break-all text-accent underline decoration-accent/40 underline-offset-2 hover:decoration-accent"
          >
            {part.value}
          </a>
        ) : (
          <span key={i}>{part.value}</span>
        ),
      )}
    </>
  );
}

function MessageHeader({
  name,
  avatar,
  size,
  createdAt,
  edited,
}: {
  name: string;
  avatar: AvatarKey;
  size: number;
  createdAt: string;
  edited: boolean;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <Avatar kind={avatar} size={size} />
      <p className="text-xs text-zinc-400">
        <span className="text-sm font-bold text-white">{name}</span> · {formatRelative(createdAt)}
        {edited && " · edited"}
      </p>
    </div>
  );
}

function Hidden({ groupId, eventId }: { groupId: string; eventId: string }) {
  return (
    <>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="eventId" value={eventId} />
    </>
  );
}

const smallButton = "btn min-h-10 rounded-xl px-3.5";

export function EventUpdates({
  groupId,
  eventId,
  meId,
  myRole,
  roles,
  avatars,
  updates,
  message,
  actions,
}: {
  groupId: string;
  eventId: string;
  meId: string;
  myRole: GroupRole;
  /** Current roles of group members (people who left have none). */
  roles: Record<string, GroupRole>;
  /** Avatar per author (people who left get a stable one from their id). */
  avatars: (userId: string) => AvatarKey;
  updates: EventUpdateView[];
  message: string | null;
  actions: {
    postUpdate: Action;
    editUpdate: Action;
    deleteUpdate: Action;
    replyToUpdate: Action;
    editReply: Action;
    deleteReply: Action;
    reactToUpdate: Action;
    reactToReply: Action;
  };
}) {
  const canDelete = (authorId: string) =>
    canDeleteMessage(myRole, authorId === meId, roles[authorId] ?? null);

  return (
    <section
      id="updates"
      aria-labelledby="updates-heading"
      className="flex scroll-mt-24 flex-col gap-3.5"
    >
      <div>
        <h2 id="updates-heading" className="text-2xl font-bold">
          Updates
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          News about this deadline from the group owner and admins. Removed once the deadline
          passes. Right-click or long-press a message to edit, delete or react to a reply.
        </p>
      </div>

      {message && (
        <p role="status" className="glass rounded-2xl! px-4 py-2.5 text-sm">
          {message}
        </p>
      )}

      {canPostUpdate(myRole) && (
        <form
          action={actions.postUpdate}
          className="glass flex flex-col gap-2.5 rounded-[1.25rem]! p-4"
        >
          <Hidden groupId={groupId} eventId={eventId} />
          <label htmlFor="new-update" className="text-sm text-zinc-300">
            Post an update
          </label>
          <textarea
            id="new-update"
            name="body"
            required
            maxLength={UPDATE_MAX}
            rows={3}
            placeholder="e.g. Deadline extended to Sunday, or a registration link"
            className="field resize-none py-2.5 text-sm"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-400">
              Text and links only, up to {UPDATE_MAX} characters. Everyone is notified.
            </span>
            <button
              type="submit"
              className="btn shrink-0 border-white bg-white text-[#141418] hover:bg-zinc-200"
            >
              Post update
            </button>
          </div>
        </form>
      )}

      {updates.length === 0 ? (
        <p className="text-sm text-zinc-400">No updates yet.</p>
      ) : (
        <ol className="flex flex-col gap-4">
          {updates.map((u) => {
            const counts = new Map<string, number>();
            for (const r of u.reactions) counts.set(r.reaction, (counts.get(r.reaction) ?? 0) + 1);
            const mine = u.reactions.find((r) => r.userId === meId)?.reaction as
              ReactionKey | undefined;
            const full = u.replies.length >= REPLIES_PER_UPDATE;
            return (
              <li
                key={u.id}
                id={`update-${u.id}`}
                className="glass flex scroll-mt-24 flex-col gap-3 rounded-[1.25rem]! px-5 py-4"
              >
                <MessageMenu
                  label={`Update by ${u.authorName}`}
                  hidden={{ groupId, eventId, updateId: u.id }}
                  edit={
                    u.authorId === meId
                      ? {
                          action: actions.editUpdate,
                          body: u.body,
                          maxLength: UPDATE_MAX,
                          multiline: true,
                        }
                      : undefined
                  }
                  remove={
                    canDelete(u.authorId)
                      ? {
                          action: actions.deleteUpdate,
                          confirm: "Delete this update and its replies?",
                        }
                      : undefined
                  }
                >
                  <MessageHeader
                    name={u.authorName}
                    avatar={avatars(u.authorId)}
                    size={34}
                    createdAt={u.createdAt}
                    edited={u.edited}
                  />
                  <p className="mt-1 text-[15px] leading-relaxed break-words whitespace-pre-wrap">
                    <LinkifiedText text={u.body} />
                  </p>
                </MessageMenu>

                <form action={actions.reactToUpdate} className="flex flex-wrap gap-1">
                  <Hidden groupId={groupId} eventId={eventId} />
                  <input type="hidden" name="updateId" value={u.id} />
                  {REACTIONS.map((r) => {
                    const count = counts.get(r.key) ?? 0;
                    const isMine = mine === r.key;
                    return (
                      <button
                        key={r.key}
                        type="submit"
                        name="reaction"
                        value={isMine ? "" : r.key}
                        aria-pressed={isMine}
                        aria-label={`${r.label}${count ? ` (${count})` : ""}${isMine ? ", your reaction: tap to remove" : ""}`}
                        className={`inline-flex min-h-9 items-center rounded-full border px-2.5 text-sm transition-colors ${
                          isMine
                            ? "border-accent/60 bg-accent/15"
                            : "border-white/15 hover:bg-white/8"
                        }`}
                      >
                        <span aria-hidden>{r.emoji}</span>
                        {count > 0 && (
                          <span className="ml-1 text-xs text-zinc-300 tabular-nums">{count}</span>
                        )}
                      </button>
                    );
                  })}
                </form>

                {u.replies.length > 0 && (
                  <ul
                    aria-label="Replies"
                    className="ml-2 flex flex-col gap-3 border-l-2 border-white/12 pl-4"
                  >
                    {u.replies.map((r) => {
                      const replyCounts = new Map<string, number>();
                      for (const x of r.reactions)
                        replyCounts.set(x.reaction, (replyCounts.get(x.reaction) ?? 0) + 1);
                      const myReplyReaction =
                        r.reactions.find((x) => x.userId === meId)?.reaction ?? null;
                      return (
                        <li key={r.id} id={`reply-${r.id}`} className="scroll-mt-4 text-sm">
                          <MessageMenu
                            label={`Reply by ${r.authorName}`}
                            hidden={{ groupId, eventId, replyId: r.id }}
                            react={{ action: actions.reactToReply, mine: myReplyReaction }}
                            edit={
                              r.authorId === meId
                                ? {
                                    action: actions.editReply,
                                    body: r.body,
                                    maxLength: REPLY_MAX,
                                    multiline: false,
                                  }
                                : undefined
                            }
                            remove={
                              canDelete(r.authorId)
                                ? { action: actions.deleteReply, confirm: "Delete this reply?" }
                                : undefined
                            }
                          >
                            <MessageHeader
                              name={r.authorName}
                              avatar={avatars(r.authorId)}
                              size={26}
                              createdAt={r.createdAt}
                              edited={r.edited}
                            />
                            <p className="break-words">
                              <LinkifiedText text={r.body} />
                            </p>
                          </MessageMenu>
                          {replyCounts.size > 0 && (
                            <p className="mt-1 flex flex-wrap gap-1" aria-label="Reactions">
                              {REACTIONS.filter((x) => replyCounts.has(x.key)).map((x) => (
                                <span
                                  key={x.key}
                                  aria-label={`${x.label} ${replyCounts.get(x.key)}${myReplyReaction === x.key ? " (including you)" : ""}`}
                                  className={`rounded-full border px-2 py-0.5 text-xs ${
                                    myReplyReaction === x.key
                                      ? "border-accent/60 bg-accent/15"
                                      : "border-white/15"
                                  }`}
                                >
                                  <span aria-hidden>{x.emoji}</span>{" "}
                                  <span className="tabular-nums">{replyCounts.get(x.key)}</span>
                                </span>
                              ))}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {full ? (
                  <p className="text-xs text-zinc-400">
                    Replies are closed ({REPLIES_PER_UPDATE} of {REPLIES_PER_UPDATE}).
                  </p>
                ) : (
                  <form action={actions.replyToUpdate} className="flex gap-2">
                    <Hidden groupId={groupId} eventId={eventId} />
                    <input type="hidden" name="updateId" value={u.id} />
                    <label className="sr-only" htmlFor={`reply-${u.id}`}>
                      Reply to this update
                    </label>
                    <input
                      id={`reply-${u.id}`}
                      name="body"
                      required
                      maxLength={REPLY_MAX}
                      placeholder={`Reply (${u.replies.length}/${REPLIES_PER_UPDATE})`}
                      className="field min-h-10 min-w-0 flex-1 rounded-xl text-sm"
                    />
                    <button type="submit" className={smallButton}>
                      Reply
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
