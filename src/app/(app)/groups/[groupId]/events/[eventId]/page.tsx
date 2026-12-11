import { DateTime } from "luxon";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Countdown } from "@/components/events/countdown";
import { EventForm } from "@/components/events/event-form";
import { EventUpdates, type EventUpdateView } from "@/components/events/event-updates";
import { LiveGroupRefresh } from "@/components/live-group-refresh";
import { SenderScene } from "@/components/events/sender-scene";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { Avatar } from "@/components/ui/avatar";
import { CloseSheetButton, OpenSheetButton, Sheet } from "@/components/ui/sheet";
import { getCurrentUser } from "@/lib/auth/current-user";
import { buildStatus, NUDGE_MESSAGES } from "@/lib/events/status";
import { isDueSoon } from "@/lib/events/due-soon";
import { categoryLabel } from "@/lib/events/templates";
import { canManageEvent } from "@/lib/groups/permissions";
import { getMyRole } from "@/lib/groups/queries";
import { avatarFor } from "@/lib/profiles/avatars";
import { getMyTimezone } from "@/lib/profiles/queries";
import { availableSnoozes, SNOOZE_MESSAGES } from "@/lib/reminders/snooze";
import { formatInZone, formatOffset, reminderTime, toLocalInputValue } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";
import { UPDATE_MESSAGES } from "@/lib/updates/text";
import { uuidSchema } from "@/lib/validation/groups";

import {
  cancelSnooze,
  deleteEvent,
  markDone,
  snoozeReminders,
  undoDone,
  updateEvent,
} from "./actions";
import { MarkDoneButton } from "./mark-done-button";
import { StatusPanel } from "./status-panel";
import {
  deleteReply,
  deleteUpdate,
  editReply,
  editUpdate,
  postUpdate,
  reactToReply,
  reactToUpdate,
  replyToUpdate,
} from "./update-actions";

export const metadata: Metadata = { title: "Event · SYNCORA" };

/**
 * Event page (glass dock, owner pick D, 2026-12-06): one deadline card with a progress ring,
 * countdown and Mark as done; who has finished, done, nudge and assignments (5.1-5.4) below
 * it; reminder rules (4.5), edit/delete (4.4), live updates (5.5) and Event Updates (9A).
 */
export default async function EventPage({
  params,
  searchParams,
}: PageProps<"/groups/[groupId]/events/[eventId]">) {
  const { groupId: rawGroupId, eventId: rawEventId } = await params;
  const query = await searchParams;
  const groupId = uuidSchema.safeParse(rawGroupId);
  const eventId = uuidSchema.safeParse(rawEventId);
  if (!groupId.success || !eventId.success) notFound();

  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  // RLS: only members of the event's group can see it.
  const { data: event, error } = await supabase
    .from("events")
    .select(
      "id, group_id, title, description, category, deadline_at, created_by, updated_at, groups(name), creator:profiles!events_created_by_fkey(display_name), reminder_rules(offset_minutes, escalation_level)",
    )
    .eq("id", eventId.data)
    .eq("group_id", groupId.data)
    .maybeSingle();
  if (error) throw new Error("Could not load the event.");
  if (!event) notFound();
  // Ended events are deleted with everything about them (owner decision 2026-12-05). Until
  // the cleanup job runs, send people back to the group instead of showing it.
  if (DateTime.fromISO(event.deadline_at) <= DateTime.utc()) {
    redirect(`/groups/${event.group_id}?error=event_ended`);
  }

  const [role, timezone, members, completions, assignments, nudges, snooze, updates] =
    await Promise.all([
      getMyRole(supabase, event.group_id, user.id),
      getMyTimezone(supabase, user.id),
      supabase
        .from("memberships")
        .select("user_id, role, profiles(display_name, avatar_key)")
        .eq("group_id", event.group_id),
      supabase.from("completions").select("user_id, done_at").eq("event_id", event.id),
      supabase.from("event_assignments").select("user_id, note").eq("event_id", event.id),
      // RLS: you only see nudges you sent or received; keep the ones sent to you.
      supabase
        .from("nudges")
        .select("id, created_at, sender:profiles!nudges_from_user_fkey(display_name)")
        .eq("event_id", event.id)
        .eq("to_user", user.id)
        .order("created_at", { ascending: false })
        .limit(3),
      // 9.3 RLS: only your own snooze.
      supabase
        .from("snoozes")
        .select("until")
        .eq("event_id", event.id)
        .eq("user_id", user.id)
        .is("delivered_at", null)
        .maybeSingle(),
      // 9A RLS: members only, and only while the deadline has not passed. Newest first.
      supabase
        .from("event_updates")
        .select(
          "id, author_id, body, created_at, edited_at, author:profiles!event_updates_author_id_fkey(display_name), event_update_replies(id, author_id, body, created_at, edited_at, author:profiles!event_update_replies_author_id_fkey(display_name), event_update_reply_reactions(user_id, reaction)), event_update_reactions(user_id, reaction)",
        )
        .eq("event_id", event.id)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
  if (!role) notFound();
  const canManage = canManageEvent(role, event.created_by === user.id);

  const now = DateTime.utc();
  const nowIso = now.toISO() ?? "";
  const rules = [...event.reminder_rules].sort((a, b) => b.offset_minutes - a.offset_minutes);
  const isPast = DateTime.fromISO(event.deadline_at) <= now;
  const errorKey = Array.isArray(query.error) ? query.error[0] : query.error;
  const nudgeKey = Array.isArray(query.nudge) ? query.nudge[0] : query.nudge;
  const nudgeMessage = nudgeKey ? (NUDGE_MESSAGES[nudgeKey] ?? "Couldn't send the nudge.") : null;
  const snoozeKey = Array.isArray(query.snooze) ? query.snooze[0] : query.snooze;
  const snoozeMessage = snoozeKey ? (SNOOZE_MESSAGES[snoozeKey] ?? null) : null;
  const typeLabel = categoryLabel(event.category);
  const chosenRules = rules.filter((r) => r.escalation_level === 0);
  const escalates = rules.some((r) => r.escalation_level > 0);

  const status = buildStatus(
    (members.data ?? []).map((m) => ({
      user_id: m.user_id,
      name: m.profiles?.display_name || "Unnamed member",
    })),
    completions.data ?? [],
    assignments.data ?? [],
  );
  const meDone = status.rows.some((r) => r.userId === user.id && r.done);
  const myNudges = meDone ? [] : (nudges.data ?? []);
  const mySnooze = snooze.data && DateTime.fromISO(snooze.data.until) > now ? snooze.data : null;
  const snoozeChoices = meDone || isPast ? [] : availableSnoozes(event.deadline_at, timezone, now);

  // 9A Event Updates.
  if (updates.error) throw new Error("Could not load the updates.");
  const avatarKeys = new Map(
    (members.data ?? []).map((m) => [m.user_id, m.profiles?.avatar_key ?? null]),
  );
  const roles = Object.fromEntries((members.data ?? []).map((m) => [m.user_id, m.role]));
  const updateKey = Array.isArray(query.update) ? query.update[0] : query.update;
  const updateMessage = updateKey ? (UPDATE_MESSAGES[updateKey] ?? null) : null;
  const updateViews: EventUpdateView[] = (updates.data ?? []).map((u) => ({
    id: u.id,
    authorId: u.author_id,
    authorName: u.author?.display_name || "Former member",
    body: u.body,
    createdAt: u.created_at,
    edited: !!u.edited_at,
    replies: [...u.event_update_replies]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((r) => ({
        id: r.id,
        authorId: r.author_id,
        authorName: r.author?.display_name || "Former member",
        body: r.body,
        createdAt: r.created_at,
        edited: !!r.edited_at,
        reactions: r.event_update_reply_reactions.map((x) => ({
          userId: x.user_id,
          reaction: x.reaction,
        })),
      })),
    reactions: u.event_update_reactions.map((r) => ({ userId: r.user_id, reaction: r.reaction })),
  }));

  const eventMenu: MoreMenuItem[] = canManage
    ? [
        { label: "Edit event", sheet: "edit-event" },
        { label: "Delete event", sheet: "delete-event", danger: true },
      ]
    : [];

  const dueSoon = !isPast && isDueSoon(event.deadline_at, nowIso);
  const ringLength = 2 * Math.PI * 40;
  const ringDone = status.total === 0 ? 0 : (status.doneCount / status.total) * ringLength;
  // Up to 5 faces for the summary: people who are done first.
  const whoFaces = [...status.rows].sort((a, b) => Number(b.done) - Number(a.done)).slice(0, 5);

  return (
    // Desktop: the page fits the window (no page scroll); the updates thread scrolls inside.
    <section className="flex flex-col gap-4 lg:h-[calc(100dvh-9.75rem)] lg:min-h-[36rem]">
      <LiveGroupRefresh groupId={event.group_id} />
      <Link
        href={`/groups/${event.group_id}`}
        className="-my-2.5 inline-flex min-h-10 items-center self-start text-sm text-zinc-400 hover:text-white"
      >
        ‹ {event.groups?.name ?? "Group"}
      </Link>

      {/* Glass dock (owner pick D): the event card on the left, the updates on the right;
          both columns start on the same line. */}
      {/* Messages sit above both columns, so they never push one column down. */}
      {errorKey === "forbidden" && (
        <p
          role="alert"
          className="rounded-2xl border border-amber-300/40 bg-amber-300/10 px-4 py-3 text-sm text-amber-100"
        >
          Only the event&apos;s creator and group admins can change this event.
        </p>
      )}
      {errorKey === "rate_limited" && (
        <p
          role="alert"
          className="rounded-2xl border border-amber-300/40 bg-amber-300/10 px-4 py-3 text-sm text-amber-100"
        >
          Too many changes in a short time. Please wait a few minutes and try again.
        </p>
      )}
      {myNudges.length > 0 && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-spray/40 bg-spray/14 px-4 py-3 text-[15px]"
        >
          <span className="font-marker text-[#ff8cc4]">psst!</span>
          {myNudges[0]?.sender?.display_name || "Someone"} nudged you{" "}
          {formatRelative(myNudges[0]?.created_at ?? nowIso)}. Mark it done when you&apos;ve
          finished.
        </p>
      )}
      {(nudgeMessage || snoozeMessage) && (
        <p
          role="status"
          className="rounded-2xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm"
        >
          {nudgeMessage ?? snoozeMessage}
        </p>
      )}

      <div className="grid items-start gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[27.5rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:items-stretch">
        <div className="flex min-w-0 flex-col gap-4 lg:min-h-0">
          <div className="panel relative rounded-[1.75rem] border-white/10! bg-[linear-gradient(160deg,rgb(255_79_163/0.14),rgb(255_255_255/0.03)_55%)]! p-6 sm:p-7 short:p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="eyebrow text-zinc-300">
                {[typeLabel, escalates ? "Escalating" : null].filter(Boolean).join(" · ") ||
                  "Event"}
              </p>
              {eventMenu.length > 0 && <MoreMenu label="Event options" items={eventMenu} />}
            </div>
            <h1 className="mt-2.5 text-[1.75rem] leading-tight font-bold tracking-tight break-words short:mt-1 short:text-2xl">
              {event.title}
            </h1>
            <p className="mt-1.5 text-sm text-zinc-400">
              {formatInZone(event.deadline_at, timezone)} · by{" "}
              {event.creator?.display_name || "a former member"}
            </p>

            <div className="mt-6 flex items-center gap-5 short:mt-3">
              <svg
                width="96"
                height="96"
                viewBox="0 0 96 96"
                role="img"
                aria-label={`${status.doneCount} of ${status.total} done`}
                className="shrink-0 short:size-[76px]"
              >
                <circle
                  cx="48"
                  cy="48"
                  r="40"
                  fill="none"
                  stroke="rgb(255 255 255 / 0.08)"
                  strokeWidth="8"
                />
                <circle
                  cx="48"
                  cy="48"
                  r="40"
                  fill="none"
                  stroke="#c6ff3d"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={`${ringDone} ${ringLength}`}
                  transform="rotate(-90 48 48)"
                />
                <text
                  x="48"
                  y="54"
                  textAnchor="middle"
                  fill="#f4f4f5"
                  fontSize="18"
                  fontWeight="600"
                >
                  {status.doneCount}/{status.total}
                </text>
              </svg>
              <div className="min-w-0">
                <p className="eyebrow text-zinc-400">Time left</p>
                <p
                  className={`mt-1 text-[1.9rem] leading-tight font-semibold short:text-[1.6rem] ${dueSoon ? "text-spray" : "text-white"}`}
                >
                  <Countdown deadline={event.deadline_at} nowIso={nowIso} accentSeconds={!isPast} />
                </p>
                <OpenSheetButton
                  target="who-done"
                  className="mt-1 inline-flex min-h-6 items-center text-[13px] text-zinc-300 hover:text-white"
                >
                  See who&apos;s done ›
                </OpenSheetButton>
              </div>
            </div>

            {event.description && (
              <p className="mt-5 text-sm whitespace-pre-wrap text-zinc-300 short:mt-3 short:line-clamp-2">
                {event.description}
              </p>
            )}

            {/* Short desktop windows: Mark done and Reminders share one row. */}
            <div className="short:mt-3 short:flex short:items-center short:gap-3">
              {status.rows.some((r) => r.userId === user.id) && (
                <div className="mt-6 short:mt-0 short:flex-1">
                  <MarkDoneButton
                    groupId={event.group_id}
                    eventId={event.id}
                    done={meDone}
                    markDone={markDone}
                    undoDone={undoDone}
                  />
                </div>
              )}

              {/* One quiet button; the reminder times and snooze open in a sheet. */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-zinc-400 short:mt-0 short:shrink-0">
                <OpenSheetButton target="reminders" className="btn min-h-10 px-4 text-sm">
                  Reminders
                </OpenSheetButton>
                {mySnooze && (
                  <span className="short:sr-only">
                    Snoozed until {formatInZone(mySnooze.until, timezone)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Who's done: a short summary; the full list (nudge, assign) opens in a sheet. */}
          <div
            id="who"
            className="panel flex items-center justify-between gap-4 px-5 py-4 short:py-3"
          >
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="flex shrink-0">
                {whoFaces.map((r, i) => (
                  <span
                    key={r.userId}
                    className={`rounded-full border-2 border-[#16161b] ${i > 0 ? "-ml-2.5" : ""} ${r.done ? "shadow-[0_0_0_2px_#c6ff3d]" : "opacity-70"}`}
                  >
                    <Avatar kind={avatarFor(r.userId, avatarKeys.get(r.userId))} size={32} />
                  </span>
                ))}
              </div>
              <div className="min-w-0">
                <p className="eyebrow">Who&apos;s done</p>
                <p className="mt-0.5 text-sm font-semibold tabular-nums">
                  <span className="text-accent">{status.doneCount}</span> of {status.total} done
                </p>
              </div>
            </div>
            <OpenSheetButton target="who-done" className="btn min-h-10 shrink-0 px-4 text-sm">
              View
            </OpenSheetButton>
          </div>
          <p className="px-1 text-xs text-zinc-400">
            Updated {formatRelative(event.updated_at)} · times in {timezone}
          </p>
          {/* Always shown: full width on phones, filling the free space on desktop. */}
          <SenderScene className="flex lg:min-h-0 lg:flex-1" />
        </div>

        <div className="flex min-w-0 flex-col gap-4 lg:min-h-0">
          <div className="panel rounded-[1.75rem] p-5 sm:p-6 lg:min-h-0 lg:flex-1">
            {isPast ? (
              <p className="text-sm text-zinc-400">
                This event is over, so its updates have been removed.
              </p>
            ) : (
              <EventUpdates
                groupId={event.group_id}
                eventId={event.id}
                meId={user.id}
                myRole={role}
                roles={roles}
                avatars={(id) => avatarFor(id, avatarKeys.get(id))}
                updates={updateViews}
                message={updateMessage}
                actions={{
                  postUpdate,
                  editUpdate,
                  deleteUpdate,
                  replyToUpdate,
                  editReply,
                  deleteReply,
                  reactToUpdate,
                  reactToReply,
                }}
              />
            )}
          </div>
        </div>
      </div>

      <Sheet id="reminders" title="Reminders">
        {rules.length === 0 ? (
          <p className="text-sm text-zinc-400">This event has no reminders.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <ul className="flex flex-col gap-2 text-sm">
              {rules.map((r) => {
                const at = reminderTime(event.deadline_at, r.offset_minutes, now);
                return (
                  <li
                    key={r.offset_minutes}
                    className={`flex justify-between gap-3 ${at.passed ? "text-zinc-400" : "text-zinc-200"}`}
                  >
                    <span>
                      {formatOffset(r.offset_minutes)}
                      {r.escalation_level > 0 && (
                        <span className="ml-1.5 font-semibold text-spray">
                          {r.escalation_level >= 2 ? "urgent" : "escalation"}
                        </span>
                      )}
                    </span>
                    <span>{at.passed ? "passed" : formatInZone(at.iso, timezone)}</span>
                  </li>
                );
              })}
            </ul>
            {escalates && (
              <p className="text-xs text-zinc-400">
                Escalation reminders only go to people who haven&apos;t marked it done.
              </p>
            )}
          </div>
        )}

        {mySnooze ? (
          <form
            action={cancelSnooze}
            className="flex flex-col gap-2.5 border-t border-white/10 pt-4"
          >
            <input type="hidden" name="groupId" value={event.group_id} />
            <input type="hidden" name="eventId" value={event.id} />
            <p className="text-sm text-zinc-300">
              Your reminders are snoozed until {formatInZone(mySnooze.until, timezone)}.
            </p>
            <button type="submit" className="btn min-h-11 w-full">
              Cancel snooze
            </button>
          </form>
        ) : (
          snoozeChoices.length > 0 && (
            <form
              action={snoozeReminders}
              className="flex flex-col gap-2.5 border-t border-white/10 pt-4"
            >
              <input type="hidden" name="groupId" value={event.group_id} />
              <input type="hidden" name="eventId" value={event.id} />
              <p className="eyebrow">Snooze my reminders</p>
              <p className="-mt-1 text-xs text-zinc-400">
                Pause your reminders for this event. Nobody else is affected.
              </p>
              <div className="flex flex-wrap gap-2">
                {snoozeChoices.map((c) => (
                  <button
                    key={c.option}
                    type="submit"
                    name="option"
                    value={c.option}
                    className="btn min-h-11 flex-1 px-4"
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </form>
          )
        )}
      </Sheet>

      <Sheet id="who-done" title="Who's done">
        <StatusPanel
          groupId={event.group_id}
          eventId={event.id}
          meId={user.id}
          rows={status.rows}
          avatars={Object.fromEntries(
            status.rows.map((r) => [r.userId, avatarFor(r.userId, avatarKeys.get(r.userId))]),
          )}
          doneCount={status.doneCount}
          total={status.total}
          canManage={canManage}
          isPast={isPast}
          inSheet
        />
      </Sheet>

      {canManage && (
        <>
          <Sheet id="edit-event" title="Edit event" wide>
            <EventForm
              action={updateEvent}
              groupId={event.group_id}
              eventId={event.id}
              timezone={timezone}
              defaults={{
                title: event.title,
                description: event.description,
                deadlineLocal: toLocalInputValue(event.deadline_at, timezone),
                offsets: chosenRules.map((r) => r.offset_minutes),
                category: event.category,
                escalate: escalates,
              }}
              submitLabel="Save changes"
            />
          </Sheet>
          <Sheet id="delete-event" title={`Delete "${event.title}"?`}>
            <form action={deleteEvent} className="flex flex-col gap-3">
              <p className="text-zinc-400">
                It disappears for everyone, with its reminders and updates. This can&apos;t be
                undone.
              </p>
              <input type="hidden" name="groupId" value={event.group_id} />
              <input type="hidden" name="eventId" value={event.id} />
              <button
                type="submit"
                className="btn min-h-12 w-full border-transparent bg-[#ff5d5d] font-bold text-[#141418] hover:bg-[#ff7a7a]"
              >
                Delete event
              </button>
              <CloseSheetButton className="btn min-h-11 w-full">Cancel</CloseSheetButton>
            </form>
          </Sheet>
        </>
      )}
    </section>
  );
}
