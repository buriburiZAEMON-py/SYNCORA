import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import type { GroupRole } from "@/lib/groups/permissions";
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
export type EventUpdateView = UpdateMessage & {
  replies: UpdateMessage[];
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
            className="break-all text-sky-700 underline dark:text-sky-400"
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

function Hidden({ groupId, eventId }: { groupId: string; eventId: string }) {
  return (
    <>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="eventId" value={eventId} />
    </>
  );
}

const smallButton =
  "rounded-md border border-zinc-300 px-2 py-0.5 text-xs hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900";
const smallDanger =
  "rounded-md border border-red-300 px-2 py-0.5 text-xs text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950";

export function EventUpdates({
  groupId,
  eventId,
  meId,
  myRole,
  roles,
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
  };
}) {
  const canDelete = (authorId: string) =>
    canDeleteMessage(myRole, authorId === meId, roles[authorId] ?? null);

  return (
    <section
      id="updates"
      aria-labelledby="updates-heading"
      className="flex scroll-mt-4 flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <div>
        <h2 id="updates-heading" className="text-lg font-semibold">
          Updates
        </h2>
        <p className="text-xs text-zinc-500">
          News about this deadline from the group owner and admins. Removed once the deadline
          passes.
        </p>
      </div>

      {message && (
        <p role="status" className="rounded-md bg-zinc-100 p-2 text-sm dark:bg-zinc-900">
          {message}
        </p>
      )}

      {canPostUpdate(myRole) && (
        <form action={actions.postUpdate} className="flex flex-col gap-2">
          <Hidden groupId={groupId} eventId={eventId} />
          <label htmlFor="new-update" className="text-sm font-medium">
            Post an update
          </label>
          <textarea
            id="new-update"
            name="body"
            required
            maxLength={UPDATE_MAX}
            rows={3}
            placeholder="e.g. Deadline extended to Sunday, or a registration link"
            className="rounded-md border border-zinc-300 bg-transparent p-2 text-sm dark:border-zinc-700"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-500">
              Text and links only, up to {UPDATE_MAX} characters. Everyone is notified.
            </span>
            <button
              type="submit"
              className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Post update
            </button>
          </div>
        </form>
      )}

      {updates.length === 0 ? (
        <p className="text-sm text-zinc-500">No updates yet.</p>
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
                className="flex scroll-mt-4 flex-col gap-2 rounded-md bg-zinc-50 p-3 dark:bg-zinc-900"
              >
                <p className="text-xs text-zinc-500">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    {u.authorName}
                  </span>{" "}
                  · {formatRelative(u.createdAt)}
                  {u.edited && " · edited"}
                </p>
                <p className="text-sm break-words whitespace-pre-wrap">
                  <LinkifiedText text={u.body} />
                </p>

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
                        className={`rounded-full border px-2 py-0.5 text-sm ${
                          isMine
                            ? "border-sky-500 bg-sky-100 dark:bg-sky-950"
                            : "border-zinc-200 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                        }`}
                      >
                        <span aria-hidden>{r.emoji}</span>
                        {count > 0 && <span className="ml-1 text-xs tabular-nums">{count}</span>}
                      </button>
                    );
                  })}
                </form>

                {(u.authorId === meId || canDelete(u.authorId)) && (
                  <div className="flex flex-wrap items-start gap-2">
                    {u.authorId === meId && (
                      <details className="w-full sm:w-auto">
                        <summary className={`${smallButton} inline-block cursor-pointer`}>
                          Edit
                        </summary>
                        <form action={actions.editUpdate} className="mt-2 flex flex-col gap-2">
                          <Hidden groupId={groupId} eventId={eventId} />
                          <input type="hidden" name="updateId" value={u.id} />
                          <label className="sr-only" htmlFor={`edit-${u.id}`}>
                            Edit update
                          </label>
                          <textarea
                            id={`edit-${u.id}`}
                            name="body"
                            required
                            maxLength={UPDATE_MAX}
                            rows={3}
                            defaultValue={u.body}
                            className="rounded-md border border-zinc-300 bg-transparent p-2 text-sm dark:border-zinc-700"
                          />
                          <button type="submit" className={`${smallButton} self-start`}>
                            Save
                          </button>
                        </form>
                      </details>
                    )}
                    {canDelete(u.authorId) && (
                      <form action={actions.deleteUpdate}>
                        <Hidden groupId={groupId} eventId={eventId} />
                        <input type="hidden" name="updateId" value={u.id} />
                        <ConfirmSubmitButton
                          confirmMessage="Delete this update and its replies?"
                          className={smallDanger}
                        >
                          Delete
                        </ConfirmSubmitButton>
                      </form>
                    )}
                  </div>
                )}

                {u.replies.length > 0 && (
                  <ul
                    aria-label="Replies"
                    className="ml-3 flex flex-col gap-2 border-l-2 border-zinc-200 pl-3 dark:border-zinc-700"
                  >
                    {u.replies.map((r) => (
                      <li key={r.id} className="text-sm">
                        <p className="text-xs text-zinc-500">
                          <span className="font-medium text-zinc-700 dark:text-zinc-300">
                            {r.authorName}
                          </span>{" "}
                          · {formatRelative(r.createdAt)}
                          {r.edited && " · edited"}
                        </p>
                        <p className="break-words">
                          <LinkifiedText text={r.body} />
                        </p>
                        {(r.authorId === meId || canDelete(r.authorId)) && (
                          <div className="mt-1 flex flex-wrap items-start gap-2">
                            {r.authorId === meId && (
                              <details>
                                <summary className={`${smallButton} inline-block cursor-pointer`}>
                                  Edit
                                </summary>
                                <form
                                  action={actions.editReply}
                                  className="mt-1 flex flex-wrap gap-2"
                                >
                                  <Hidden groupId={groupId} eventId={eventId} />
                                  <input type="hidden" name="replyId" value={r.id} />
                                  <label className="sr-only" htmlFor={`edit-reply-${r.id}`}>
                                    Edit reply
                                  </label>
                                  <input
                                    id={`edit-reply-${r.id}`}
                                    name="body"
                                    required
                                    maxLength={REPLY_MAX}
                                    defaultValue={r.body}
                                    className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
                                  />
                                  <button type="submit" className={smallButton}>
                                    Save
                                  </button>
                                </form>
                              </details>
                            )}
                            {canDelete(r.authorId) && (
                              <form action={actions.deleteReply}>
                                <Hidden groupId={groupId} eventId={eventId} />
                                <input type="hidden" name="replyId" value={r.id} />
                                <ConfirmSubmitButton
                                  confirmMessage="Delete this reply?"
                                  className={smallDanger}
                                >
                                  Delete
                                </ConfirmSubmitButton>
                              </form>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {full ? (
                  <p className="text-xs text-zinc-500">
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
                      className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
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
