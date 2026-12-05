import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { notFound, redirect } from "next/navigation";

import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { EventForm } from "@/components/events/event-form";
import { Countdown } from "@/components/events/countdown";
import { isDueSoon } from "@/lib/events/due-soon";
import { LiveGroupRefresh } from "@/components/live-group-refresh";
import { Avatar } from "@/components/ui/avatar";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { OpenSheetButton, Sheet } from "@/components/ui/sheet";
import { categoryLabel, EVENT_TEMPLATES } from "@/lib/events/templates";
import { getCurrentUser } from "@/lib/auth/current-user";
import {
  canChangeRole,
  canDeleteGroup,
  canManageInvites,
  canRemoveMember,
  leaveKind,
} from "@/lib/groups/permissions";
import { inviteState } from "@/lib/invites/status";
import { avatarFor } from "@/lib/profiles/avatars";
import { getMyTimezone } from "@/lib/profiles/queries";
import { formatInZone, LOCAL_INPUT_FORMAT } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";
import { DEFAULT_REMINDER_OFFSETS } from "@/lib/validation/events";
import { uuidSchema } from "@/lib/validation/groups";

import { deleteGroup, leaveGroup, removeMember, transferOwnershipAndLeave } from "../actions";
import { createEvent, revokeInvite, setMemberRole } from "./actions";
import { CreateInviteForm } from "./create-invite-form";
import { markDone, undoDone } from "./events/[eventId]/actions";
import { MarkDoneButton } from "./events/[eventId]/mark-done-button";
import { DELETE_SHEET, GroupDialogs, LEAVE_SHEET } from "./group-dialogs";

export const metadata: Metadata = { title: "Group · SYNCORA" };

const ROLE_LABEL = { owner: "Owner", admin: "Admin", member: "Member" } as const;
const YOU_ARE = { owner: "the owner", admin: "an admin", member: "a member" } as const;
const ROLE_ORDER = { owner: 0, admin: 1, member: 2 } as const;
const STATE_LABEL = {
  active: "Active",
  expired: "Expired",
  used_up: "Used up",
  revoked: "Revoked",
} as const;
const ERROR_MESSAGES = {
  cannot_remove: "You can't remove that member.",
  forbidden: "You don't have permission to do that.",
  needs_new_owner: "Pick a new owner before you leave.",
  pick_owner: "Pick who becomes the new owner.",
  name_mismatch: "The name didn't match, so the group was not deleted.",
  leave_failed: "Couldn't leave the group. Please try again.",
  transfer_failed: "Couldn't hand over the group. Please try again.",
  delete_failed: "Couldn't delete the group. Please try again.",
  event_ended: "That event has ended, so it was removed with everything in it.",
} as const;
/** After these errors the matching dialog opens again. */
const REOPEN = {
  needs_new_owner: "leave",
  pick_owner: "leave",
  transfer_failed: "leave",
  name_mismatch: "delete",
} as const;

const PLUS = (
  <svg
    aria-hidden="true"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
  >
    <path d="M12 5v14M5 12h14" />
  </svg>
);

/**
 * Group page (9B clean layouts "next deadline spotlight" + declutter pass, owner decisions
 * 2026-12-05): one card for the deadline that matters most with the page's only lime button
 * (Mark as done), the rest as plain rows. A new group shows "Add your first deadline" and,
 * while you're alone, "Invite your crew". Members, invite links, leave and delete open in
 * sheets from "Group options".
 */
export default async function GroupPage({ params, searchParams }: PageProps<"/groups/[groupId]">) {
  const { groupId: rawId } = await params;
  const query = await searchParams;
  const groupId = uuidSchema.safeParse(rawId);
  if (!groupId.success) notFound();

  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  // RLS returns nothing for groups you don't belong to, so outsiders get a plain 404.
  const { data: group } = await supabase
    .from("groups")
    .select("id, name, description")
    .eq("id", groupId.data)
    .maybeSingle();
  if (!group) notFound();

  const { data: memberRows } = await supabase
    .from("memberships")
    .select("user_id, role, joined_at, profiles(display_name, avatar_key)")
    .eq("group_id", group.id);
  const members = (memberRows ?? [])
    .map((m) => ({
      ...m,
      name: m.profiles?.display_name || "Unnamed member",
      avatar: avatarFor(m.user_id, m.profiles?.avatar_key),
    }))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name));

  const myRole = members.find((m) => m.user_id === user.id)?.role;
  if (!myRole) notFound();
  const managesInvites = canManageInvites(myRole);

  const { data: invites } = managesInvites
    ? await supabase
        .from("invites")
        .select("id, created_at, expires_at, uses, max_uses, revoked")
        .eq("group_id", group.id)
        .order("created_at", { ascending: false })
        .limit(20)
    : { data: null };

  // Events: upcoming only, soonest first. Ended events are deleted (owner decision 2026-12-05);
  // until the cleanup job runs they are simply not shown.
  const now = DateTime.utc();
  const nowIso = now.toISO() ?? "";
  const [timezone, { data: upcoming }] = await Promise.all([
    getMyTimezone(supabase, user.id),
    supabase
      .from("events")
      .select("id, title, deadline_at, category, completions(user_id)")
      .eq("group_id", group.id)
      .gt("deadline_at", nowIso)
      .order("deadline_at", { ascending: true })
      .limit(100),
  ]);
  const suggestedDeadline = now
    .setZone(timezone)
    .plus({ days: 1 })
    .startOf("hour")
    .toFormat(LOCAL_INPUT_FORMAT);

  const errorKey = Array.isArray(query.error) ? query.error[0] : query.error;
  const errorMessage =
    errorKey && errorKey in ERROR_MESSAGES
      ? ERROR_MESSAGES[errorKey as keyof typeof ERROR_MESSAGES]
      : null;
  const reopen = errorKey && errorKey in REOPEN ? REOPEN[errorKey as keyof typeof REOPEN] : null;
  const openNewEvent = query.new === "1";
  // "Add your first deadline" template links: ?new=1&type=hackathon pre-fills the form.
  const typeKey = Array.isArray(query.type) ? query.type[0] : query.type;
  const template = EVENT_TEMPLATES.find((t) => t.key === typeKey);
  const ownerCandidates = members
    .filter((m) => m.user_id !== user.id)
    .map((m) => ({ id: m.user_id, name: m.name, role: ROLE_LABEL[m.role], avatar: m.avatar }));

  const [spotlight, ...later] = upcoming ?? [];
  const meDoneWith = (e: { completions: { user_id: string }[] }) =>
    e.completions.some((c) => c.user_id === user.id);
  const menu: MoreMenuItem[] = [
    { label: "Members", sheet: "members" },
    ...(managesInvites ? [{ label: "Invite links", sheet: "invites" }] : []),
    { label: "Leave group", sheet: LEAVE_SHEET, danger: true },
    ...(canDeleteGroup(myRole)
      ? [{ label: "Delete group", sheet: DELETE_SHEET, danger: true }]
      : []),
  ];
  const alone = members.length < 2;

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-8">
      <LiveGroupRefresh groupId={group.id} />
      <div className="flex flex-col gap-3">
        <Link
          href="/groups"
          className="-my-2.5 inline-flex min-h-10 items-center self-start text-sm text-zinc-400 hover:text-white"
        >
          ‹ Home
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-3xl font-bold tracking-tight break-words sm:text-4xl">
              {group.name}
            </h1>
            {group.description && <p className="mt-1.5 text-zinc-300">{group.description}</p>}
            <OpenSheetButton
              target="members"
              className="mt-2 -ml-1 inline-flex min-h-11 items-center gap-2.5 rounded-full py-1 pr-3 pl-1 text-sm text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            >
              <span aria-hidden="true" className="flex -space-x-2">
                {members.slice(0, 4).map((m) => (
                  <span key={m.user_id} className="rounded-full ring-2 ring-[#131317]">
                    <Avatar kind={m.avatar} size={26} />
                  </span>
                ))}
              </span>
              {members.length} {members.length === 1 ? "member" : "members"} · you&apos;re{" "}
              {YOU_ARE[myRole]} ›
            </OpenSheetButton>
          </div>
          <div className="flex items-center gap-2.5">
            {spotlight && (
              <OpenSheetButton target="new-event" className="btn min-h-11 px-4">
                {PLUS}
                New event
              </OpenSheetButton>
            )}
            <MoreMenu label="Group options" items={menu} />
          </div>
        </div>
      </div>

      {errorMessage && (
        <p
          role="alert"
          className="rounded-2xl border border-amber-300/40 bg-amber-300/10 px-4 py-3 text-sm text-amber-100"
        >
          {errorMessage}
        </p>
      )}

      {spotlight ? (
        <section
          aria-labelledby="spotlight-title"
          className="card relative overflow-hidden p-6 sm:p-8"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 -right-24 size-72 rounded-full bg-accent opacity-[.08] blur-[80px]"
          />
          <p className="text-xs font-semibold tracking-[0.12em] text-zinc-400 uppercase">
            Next deadline
          </p>
          <h2
            id="spotlight-title"
            className="mt-2 text-2xl font-bold tracking-tight break-words sm:text-3xl"
          >
            <Link href={`/groups/${group.id}/events/${spotlight.id}`} className="hover:text-accent">
              {spotlight.title}
            </Link>
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            {formatInZone(spotlight.deadline_at, timezone)}
            {categoryLabel(spotlight.category) && ` · ${categoryLabel(spotlight.category)}`}
          </p>
          <p
            className={`mt-5 text-3xl font-bold tracking-tight sm:text-4xl ${isDueSoon(spotlight.deadline_at, nowIso) ? "text-spray" : ""}`}
          >
            <Countdown deadline={spotlight.deadline_at} nowIso={nowIso} accentSeconds />
          </p>
          <div className="mt-5 sm:max-w-xs">
            <MarkDoneButton
              groupId={group.id}
              eventId={spotlight.id}
              done={meDoneWith(spotlight)}
              markDone={markDone}
              undoDone={undoDone}
              back="group"
            />
          </div>
          <div className="mt-5 flex items-center gap-3.5">
            <div
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"
              role="progressbar"
              aria-label="Members done"
              aria-valuemin={0}
              aria-valuemax={members.length}
              aria-valuenow={spotlight.completions.length}
            >
              <div
                className="h-full rounded-full bg-accent"
                style={{
                  width: `${Math.min(100, Math.round((spotlight.completions.length / members.length) * 100))}%`,
                }}
              />
            </div>
            <Link
              href={`/groups/${group.id}/events/${spotlight.id}?who=1`}
              className="inline-flex min-h-10 items-center text-sm font-semibold whitespace-nowrap text-zinc-200 hover:text-accent"
            >
              {spotlight.completions.length} of {members.length} done ›
            </Link>
          </div>
        </section>
      ) : (
        <section aria-labelledby="first-deadline" className="card flex flex-col gap-4 p-6 sm:p-8">
          <div>
            <h2 id="first-deadline" className="text-2xl font-bold tracking-tight">
              Add your first deadline
            </h2>
            <p className="mt-1 text-zinc-400">
              Everyone gets reminded until they tick it off. Pick a type to start faster.
            </p>
          </div>
          <ul className="flex flex-wrap gap-2">
            {EVENT_TEMPLATES.map((t) => (
              <li key={t.key}>
                <Link
                  href={`/groups/${group.id}?new=1&type=${t.key}`}
                  className="inline-flex min-h-11 items-center rounded-full border border-white/16 px-4 text-sm text-zinc-200 hover:border-white/35 hover:text-white"
                >
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
          <OpenSheetButton target="new-event" className="btn btn-primary min-h-12 self-start px-6">
            {PLUS}
            Add a deadline
          </OpenSheetButton>
        </section>
      )}

      {alone && managesInvites && (
        <section aria-labelledby="invite-crew" className="flex flex-col gap-3">
          <div>
            <h2 id="invite-crew" className="text-lg font-bold">
              Invite your crew
            </h2>
            <p className="text-sm text-zinc-400">
              It&apos;s just you so far. Make a link and send it to your friends.
            </p>
          </div>
          <div className="sm:max-w-md">
            <CreateInviteForm groupId={group.id} secondary />
          </div>
        </section>
      )}

      {later.length > 0 && (
        <section aria-labelledby="later-heading">
          <h2
            id="later-heading"
            className="text-xs font-semibold tracking-[0.12em] text-zinc-400 uppercase"
          >
            Later
          </h2>
          <ul className="mt-1 flex flex-col divide-y divide-white/[0.07]">
            {later.map((e) => {
              const mine = meDoneWith(e);
              return (
                <li key={e.id}>
                  <Link
                    href={`/groups/${group.id}/events/${e.id}`}
                    className="-mx-3 grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/[0.04]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{e.title}</span>
                      <span className="block truncate text-[13px] text-zinc-400">
                        {formatInZone(e.deadline_at, timezone)}
                      </span>
                    </span>
                    <span
                      className={`text-right text-sm font-semibold whitespace-nowrap ${mine ? "text-zinc-400" : isDueSoon(e.deadline_at, nowIso) ? "text-spray" : "text-zinc-300"}`}
                    >
                      {mine ? (
                        "✓ Done"
                      ) : (
                        <Countdown deadline={e.deadline_at} nowIso={nowIso} short />
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Sheet
        key={template?.key ?? "none"}
        id="new-event"
        title="New event"
        wide
        openOnLoad={openNewEvent}
      >
        <EventForm
          action={createEvent}
          groupId={group.id}
          timezone={timezone}
          defaults={{
            title: "",
            description: "",
            deadlineLocal: suggestedDeadline,
            offsets: template?.offsets ?? DEFAULT_REMINDER_OFFSETS,
            category: template?.key ?? null,
            escalate: template?.escalate ?? false,
          }}
          submitLabel="Create event"
          applyTemplates
        />
      </Sheet>

      <Sheet id="members" title={`Members (${members.length})`}>
        <ul className="flex flex-col divide-y divide-white/8">
          {members.map((m) => (
            <li
              key={m.user_id}
              className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
            >
              <Avatar kind={m.avatar} size={38} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {m.name}
                  {m.user_id === user.id && (
                    <span className="font-normal text-zinc-400"> (you)</span>
                  )}
                </p>
                <p className="text-xs text-zinc-400">
                  {ROLE_LABEL[m.role]} · joined {formatRelative(m.joined_at)}
                </p>
              </div>
              {(canChangeRole(myRole, m.role) ||
                canRemoveMember(myRole, m.role, m.user_id === user.id)) && (
                <div className="flex w-full flex-wrap gap-2 pl-[3.125rem]">
                  {canChangeRole(myRole, m.role) && (
                    <form action={setMemberRole}>
                      <input type="hidden" name="groupId" value={group.id} />
                      <input type="hidden" name="userId" value={m.user_id} />
                      <input
                        type="hidden"
                        name="role"
                        value={m.role === "admin" ? "member" : "admin"}
                      />
                      <button type="submit" className="btn min-h-10 px-3.5">
                        {m.role === "admin" ? "Remove admin" : "Make admin"}
                      </button>
                    </form>
                  )}
                  {canRemoveMember(myRole, m.role, m.user_id === user.id) && (
                    <form action={removeMember}>
                      <input type="hidden" name="groupId" value={group.id} />
                      <input type="hidden" name="userId" value={m.user_id} />
                      <ConfirmSubmitButton confirmMessage={`Remove ${m.name} from ${group.name}?`}>
                        Remove
                      </ConfirmSubmitButton>
                    </form>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Sheet>

      {managesInvites && (
        <Sheet
          id="invites"
          title="Invite links"
          description="Anyone with an active link can join. The link is shown once."
        >
          <CreateInviteForm groupId={group.id} />
          {invites && invites.length > 0 && (
            <ul className="flex flex-col divide-y divide-white/8 border-t border-white/10 text-sm">
              {invites.map((inv) => {
                const state = inviteState(inv);
                return (
                  <li key={inv.id} className="flex items-center gap-3 py-3 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        <span className={state === "active" ? "text-accent" : "text-zinc-400"}>
                          {STATE_LABEL[state]}
                        </span>
                        <span className="font-normal text-zinc-400">
                          {" · "}
                          {inv.uses}
                          {inv.max_uses === null
                            ? inv.uses === 1
                              ? " use"
                              : " uses"
                            : ` of ${inv.max_uses} uses`}
                        </span>
                      </p>
                      <p className="text-xs text-zinc-400">
                        Created {formatRelative(inv.created_at)} ·{" "}
                        {state === "expired" ? "expired" : "expires"}{" "}
                        {formatRelative(inv.expires_at)}
                      </p>
                    </div>
                    {state === "active" && (
                      <form action={revokeInvite}>
                        <input type="hidden" name="groupId" value={group.id} />
                        <input type="hidden" name="inviteId" value={inv.id} />
                        <ConfirmSubmitButton confirmMessage="Revoke this invite link? It will stop working immediately.">
                          Revoke
                        </ConfirmSubmitButton>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Sheet>
      )}

      <GroupDialogs
        groupId={group.id}
        groupName={group.name}
        memberCount={members.length}
        leave={leaveKind(myRole, members.length)}
        canDelete={canDeleteGroup(myRole)}
        candidates={ownerCandidates}
        reopen={reopen}
        actions={{ leaveGroup, transferOwnershipAndLeave, deleteGroup }}
      />
    </section>
  );
}
