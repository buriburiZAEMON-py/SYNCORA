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

const ROLE_BADGE: Record<GroupRole, string | null> = {
  owner: "bg-accent/15 text-accent",
  admin: "bg-spray/15 text-[#ff8cc4]",
  member: null,
};

function MessageHeader({
  name,
  avatar,
  size,
  createdAt,
  edited,
  role,
}: {
  name: string;
  avatar: AvatarKey;
  size: number;
  createdAt: string;
  edited: boolean;
  role?: GroupRole | null;
}) {
  const badge = role ? ROLE_BADGE[role] : null;
  return (
    <div className="flex items-center gap-2.5">
      <Avatar kind={avatar} size={size} />
      <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-zinc-400">
        <span className="text-sm font-bold text-white">{name}</span>
        {badge && role && (
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge}`}>
            {role === "owner" ? "Owner" : "Admin"}
          </span>
        )}
        <span>
          · {formatRelative(createdAt)}
          {edited && " · edited"}
        </span>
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

const pill =
  "inline-flex min-h-9 items-center gap-1 rounded-full border px-2.5 text-sm transition-colors";

/**
 * The event page's chat column (9B clean layouts, owner pick "summary rail + chat"): composer
 * on top (newest first, prd F20), each update a tinted bubble with its role badge, only the
 * reactions in use shown (the rest behind "+"), replies tucked under a thread line and the
 * reply box folded away until you want it.
 */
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
      className="flex h-[32rem] scroll-mt-24 flex-col gap-4 lg:h-full"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="updates-heading" className="flex items-center gap-2.5 text-2xl font-bold">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-full bg-accent shadow-[0_0_12px_#c6ff3d]"
          />
          Updates
        </h2>
        <p className="text-xs text-zinc-400">
          From the owner and admins · cleared when the deadline passes
        </p>
      </div>

      {message && (
        <p
          role="status"
          className="rounded-2xl border border-accent/30 bg-accent/10 px-4 py-2.5 text-sm"
        >
          {message}
        </p>
      )}

      {updates.length === 0 ? (
        // Nothing posted yet: keep the space calm and empty.
        <div className="min-h-0 flex-1" />
      ) : (
        // The thread scrolls inside the fixed-height box.
        <ol className="-mr-2 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain pr-2">
          {updates.map((u, index) => {
            const counts = new Map<string, number>();
            for (const r of u.reactions) counts.set(r.reaction, (counts.get(r.reaction) ?? 0) + 1);
            const mine = u.reactions.find((r) => r.userId === meId)?.reaction as
              ReactionKey | undefined;
            const used = REACTIONS.filter((r) => counts.has(r.key));
            const full = u.replies.length >= REPLIES_PER_UPDATE;
            return (
              <li key={u.id} id={`update-${u.id}`} className="flex scroll-mt-24 flex-col gap-2">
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
                    size={36}
                    createdAt={u.createdAt}
                    edited={u.edited}
                    role={roles[u.authorId] ?? null}
                  />
                  <div
                    className={`mt-2 ml-[2.875rem] rounded-[6px_20px_20px_20px] border px-4 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap ${
                      index === 0
                        ? "border-accent/30 bg-[linear-gradient(135deg,rgb(198_255_61/0.12),rgb(255_255_255/0.04)_60%,rgb(255_79_163/0.08))]"
                        : "border-white/10 bg-white/[0.05]"
                    }`}
                  >
                    <LinkifiedText text={u.body} />
                  </div>
                </MessageMenu>

                <div className="ml-[2.875rem] flex flex-col gap-2.5">
                  <form
                    action={actions.reactToUpdate}
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    <Hidden groupId={groupId} eventId={eventId} />
                    <input type="hidden" name="updateId" value={u.id} />
                    {used.map((r) => {
                      const isMine = mine === r.key;
                      const count = counts.get(r.key) ?? 0;
                      return (
                        <button
                          key={r.key}
                          type="submit"
                          name="reaction"
                          value={isMine ? "" : r.key}
                          aria-pressed={isMine}
                          className={`${pill} ${isMine ? "border-accent/60 bg-accent/15" : "border-white/14 hover:bg-white/8"}`}
                        >
                          <span aria-hidden>{r.emoji}</span>
                          <span className="sr-only">{r.label}, </span>
                          <span className="text-xs text-zinc-200 tabular-nums">{count}</span>
                          {isMine && (
                            <span className="sr-only">, your reaction: tap to remove</span>
                          )}
                        </button>
                      );
                    })}
                    <details className="group relative">
                      <summary
                        aria-label="Add a reaction"
                        className={`${pill} cursor-pointer list-none border-white/14 text-zinc-400 hover:bg-white/8 hover:text-white [&::-webkit-details-marker]:hidden`}
                      >
                        <svg
                          aria-hidden="true"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                        >
                          <circle cx="11" cy="12" r="8" />
                          <path d="M8 14c1.5 1.6 4.5 1.6 6 0M8.5 9.5h.01M13.5 9.5h.01M20 3v5M17.5 5.5h5" />
                        </svg>
                      </summary>
                      <div className="absolute bottom-full left-0 z-20 mb-2 flex gap-1 rounded-full border border-white/14 bg-[#1c1c22] p-1.5 shadow-[0_16px_40px_rgb(0_0_0/0.55)]">
                        {REACTIONS.map((r) => {
                          const isMine = mine === r.key;
                          return (
                            <button
                              key={r.key}
                              type="submit"
                              name="reaction"
                              value={isMine ? "" : r.key}
                              aria-pressed={isMine}
                              aria-label={`${r.label}${isMine ? ", your reaction: tap to remove" : ""}`}
                              className={`flex size-10 items-center justify-center rounded-full text-lg hover:bg-white/10 ${isMine ? "bg-accent/20" : ""}`}
                            >
                              <span aria-hidden>{r.emoji}</span>
                            </button>
                          );
                        })}
                      </div>
                    </details>
                  </form>

                  {u.replies.length > 0 && (
                    <ul
                      aria-label="Replies"
                      className="flex flex-col gap-3 border-l-2 border-spray/30 pl-4"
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
                                size={24}
                                createdAt={r.createdAt}
                                edited={r.edited}
                              />
                              <p className="mt-1 ml-[2.125rem] break-words text-zinc-200">
                                <LinkifiedText text={r.body} />
                              </p>
                            </MessageMenu>
                            {replyCounts.size > 0 && (
                              <p className="mt-1 ml-[2.125rem] flex flex-wrap gap-1">
                                <span className="sr-only">Reactions: </span>
                                {REACTIONS.filter((x) => replyCounts.has(x.key)).map((x) => (
                                  <span
                                    key={x.key}
                                    className={`rounded-full border px-2 py-0.5 text-xs ${
                                      myReplyReaction === x.key
                                        ? "border-accent/60 bg-accent/15"
                                        : "border-white/15"
                                    }`}
                                  >
                                    <span aria-hidden>{x.emoji}</span>{" "}
                                    <span className="sr-only">{x.label} </span>
                                    <span className="tabular-nums">{replyCounts.get(x.key)}</span>
                                    {myReplyReaction === x.key && (
                                      <span className="sr-only"> (including you)</span>
                                    )}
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
                    <details className="group">
                      <summary className="inline-flex min-h-9 cursor-pointer list-none items-center text-sm font-semibold text-accent hover:underline group-open:hidden [&::-webkit-details-marker]:hidden">
                        Reply
                        {u.replies.length > 0 && (
                          <span className="ml-1.5 font-normal text-zinc-400">
                            ({u.replies.length}/{REPLIES_PER_UPDATE})
                          </span>
                        )}
                      </summary>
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
                        <button type="submit" className="btn min-h-10 rounded-xl px-3.5">
                          Send
                        </button>
                      </form>
                    </details>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {updates.length > 0 && (
        <p className="text-xs text-zinc-400">
          <span className="pointer-coarse:hidden">
            Double-click or right-click a message to edit, delete or react to a reply.
          </span>
          <span className="hidden pointer-coarse:inline">
            Double-tap a message to edit, delete or react to a reply.
          </span>
        </p>
      )}
      {/* The post box sits at the bottom, like a chat. */}
      {canPostUpdate(myRole) && (
        <form
          action={actions.postUpdate}
          className="flex shrink-0 items-end gap-2 rounded-[26px] border border-accent/30 bg-black/30 py-1.5 pr-1.5 pl-4 has-[textarea:focus]:border-accent has-[textarea:focus]:shadow-[0_0_0_3px_rgb(198_255_61/0.25)]"
        >
          <Hidden groupId={groupId} eventId={eventId} />
          <label htmlFor="new-update" className="sr-only">
            Post an update (text and links, up to {UPDATE_MAX} characters; everyone is notified)
          </label>
          {/* One line that grows while typing (field-sizing), up to about five lines. */}
          <textarea
            id="new-update"
            name="body"
            required
            maxLength={UPDATE_MAX}
            rows={1}
            placeholder="Write an update for the crew…"
            className="max-h-32 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-[15px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none [field-sizing:content]"
          />
          <button
            type="submit"
            aria-label="Post update"
            className="btn btn-primary flex size-11 shrink-0 items-center justify-center p-0"
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 12l16-8-6 16-3-7z" />
            </svg>
          </button>
        </form>
      )}
    </section>
  );
}
