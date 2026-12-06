import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { notFound, redirect } from "next/navigation";

import { GroupBadge } from "@/components/app/group-badge";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { EventForm } from "@/components/events/event-form";
import { Countdown } from "@/components/events/countdown";
import { isDueSoon } from "@/lib/events/due-soon";
import { LiveGroupRefresh } from "@/components/live-group-refresh";
import { Avatar } from "@/components/ui/avatar";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { OpenSheetButton, Sheet } from "@/components/ui/sheet";
import { categoryLabel } from "@/lib/events/templates";
import { getCurrentUser } from "@/lib/auth/current-user";
import {
  canChangeRole,
  canDeleteGroup,
  canManageInvites,
  canRemoveMember,
  isLastAdmin,
  leaveKind,
} from "@/lib/groups/permissions";
import { inviteState } from "@/lib/invites/status";
import { avatarFor } from "@/lib/profiles/avatars";
import { getMyTimezone } from "@/lib/profiles/queries";
import { LOCAL_INPUT_FORMAT } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";
import { DEFAULT_REMINDER_OFFSETS } from "@/lib/validation/events";
import { uuidSchema } from "@/lib/validation/groups";

import {
  deleteGroup,
  handOverAdminAndLeave,
  leaveGroup,
  removeMember,
  transferOwnershipAndLeave,
} from "../actions";
import { createEvent, revokeInvite, setMemberRole } from "./actions";
import { CreateInviteForm } from "./create-invite-form";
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
  needs_new_admin: "You're the only admin. Pick the next admin before you leave.",
  pick_admin: "Pick who becomes the new admin.",
  admin_handover_failed: "Couldn't hand over the admin role. Please try again.",
  last_admin: "A group always needs an admin. Make someone else admin first.",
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
  needs_new_admin: "leave",
  pick_admin: "leave",
  admin_handover_failed: "leave",
  pick_owner: "leave",
  transfer_failed: "leave",
  name_mismatch: "delete",
} as const;

/**
 * Group page (glass dock, owner pick D, 2026-12-06): the deadlines on a timeline, the next one
 * glowing pink with its countdown, and a small Crew panel. New deadline, members (3.2, 4.6),
 * invite links (3.3), leave and delete open in sheets.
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
  const ownerCandidates = members
    .filter((m) => m.user_id !== user.id)
    .map((m) => ({ id: m.user_id, name: m.name, role: ROLE_LABEL[m.role], avatar: m.avatar }));
  // The only admin leaving picks the next admin from the plain members.
  const adminCandidates = members
    .filter((m) => m.role === "member")
    .map((m) => ({ id: m.user_id, name: m.name, role: ROLE_LABEL[m.role], avatar: m.avatar }));
  const roles = members.map((m) => m.role);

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
  const upcomingCount = upcoming?.length ?? 0;

  const faces = members.slice(0, 4);
  const admins = members.filter((m) => m.role === "admin");
  const roleLine =
    `You're ${YOU_ARE[myRole]}` +
    (admins.length > 0 && myRole !== "admin"
      ? ` · ${admins.length === 1 ? `${admins[0]?.name} is an admin` : `${admins.length} admins`}`
      : "");

  return (
    <section className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
      <LiveGroupRefresh groupId={group.id} />
      <div className="flex min-w-0 flex-col">
        <Link
          href="/groups"
          className="-my-2.5 inline-flex min-h-10 items-center self-start text-sm text-zinc-400 hover:text-white"
        >
          ‹ All groups
        </Link>
        {/* Phones and tablets: badge, name and ⋯ share one row so the name gets the width;
            New event drops to its own row below. Desktop keeps everything in one row. */}
        <div className="mt-4 flex items-center gap-3 sm:gap-4">
          <span className="sm:hidden">
            <GroupBadge id={group.id} name={group.name} size={48} />
          </span>
          <span className="hidden sm:block">
            <GroupBadge id={group.id} name={group.name} size={64} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl leading-tight font-bold tracking-tight [overflow-wrap:anywhere] sm:text-3xl lg:text-[2.1rem]">
              {group.name}
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              {upcomingCount} {upcomingCount === 1 ? "event" : "events"} · {members.length}{" "}
              {members.length === 1 ? "member" : "members"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 self-start lg:self-center">
            <OpenSheetButton target="new-event" className="btn btn-primary px-6 max-lg:hidden">
              New event
            </OpenSheetButton>
            <MoreMenu label="Group options" items={menu} />
          </div>
        </div>
        <OpenSheetButton
          target="new-event"
          className="btn btn-primary mt-5 w-full sm:w-auto sm:self-start sm:px-8 lg:hidden"
        >
          New event
        </OpenSheetButton>
        {group.description && <p className="mt-4 text-zinc-300">{group.description}</p>}

        {errorMessage && (
          <p
            role="alert"
            className="mt-6 rounded-2xl border border-amber-300/40 bg-amber-300/10 px-4 py-3 text-sm text-amber-100"
          >
            {errorMessage}
          </p>
        )}

        {spotlight ? (
          <ol aria-label="Events" className="relative mt-8 flex flex-col gap-3.5 pl-7">
            <span
              aria-hidden="true"
              className="absolute top-3 bottom-3 left-[7px] w-0.5 bg-[linear-gradient(#ff4fa3,rgb(255_255_255/0.08)_30%)]"
            />
            {[spotlight, ...later].map((e, i) => {
              const mine = meDoneWith(e);
              const soon = isDueSoon(e.deadline_at, nowIso);
              const href = `/groups/${group.id}/events/${e.id}`;
              const done = `${e.completions.length} of ${members.length} done`;
              return (
                <li key={e.id} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute top-6 rounded-full ${
                      i === 0
                        ? "-left-7 size-4 bg-spray shadow-[0_0_0_5px_rgb(255_79_163/0.18)]"
                        : mine
                          ? "-left-[26px] size-3 bg-accent"
                          : "-left-[26px] size-3 border-2 border-zinc-600 bg-[#0a0a0d]"
                    }`}
                  />
                  {i === 0 ? (
                    <Link
                      href={href}
                      className="panel panel-pink flex flex-wrap items-center gap-x-5 gap-y-3 rounded-[1.4rem] px-5 py-5 transition-colors hover:border-spray/50 sm:px-6"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="eyebrow block text-spray">
                          {dayLabel(e.deadline_at, timezone, now)}
                          {categoryLabel(e.category) ? ` · ${categoryLabel(e.category)}` : ""}
                        </span>
                        <span className="mt-1.5 block text-xl font-semibold break-words">
                          {e.title}
                        </span>
                        <span className="mt-1 block text-[13px] text-zinc-400">
                          {mine ? "✓ You're done · " : ""}
                          {done}
                        </span>
                      </span>
                      <span
                        className={`text-2xl font-semibold sm:text-[1.65rem] ${soon ? "text-spray" : "text-white"}`}
                      >
                        <Countdown deadline={e.deadline_at} nowIso={nowIso} />
                      </span>
                    </Link>
                  ) : (
                    <Link
                      href={href}
                      className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-[1.25rem] border border-white/8 bg-white/[0.04] px-5 py-4 transition-colors hover:border-white/20 sm:px-6"
                    >
                      <span className="w-32 text-[13px] text-zinc-400">
                        {dayLabel(e.deadline_at, timezone, now)}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">{e.title}</span>
                      <span
                        className={`text-[13px] ${mine ? "text-accent" : soon ? "font-semibold text-spray" : "text-zinc-400"}`}
                      >
                        {mine ? (
                          "✓ You're done"
                        ) : soon ? (
                          <Countdown deadline={e.deadline_at} nowIso={nowIso} short />
                        ) : (
                          done
                        )}
                      </span>
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="panel mt-8 flex flex-col items-start gap-4 p-7">
            <p className="text-xl font-semibold">Add your first event</p>
            <p className="-mt-2 text-zinc-400">
              Everyone gets reminded until they mark it as done.
            </p>
            <OpenSheetButton target="new-event" className="btn btn-primary px-6">
              Add an event
            </OpenSheetButton>
          </div>
        )}
        {upcomingCount > 0 && (
          <p className="mt-4 pl-7 text-xs text-zinc-500">Times in {timezone}</p>
        )}
      </div>

      <aside className="panel self-start p-6 lg:mt-[5.5rem]">
        <h2 className="eyebrow">Crew</h2>
        <div className="mt-3.5 flex">
          {faces.map((m, i) => (
            <span
              key={m.user_id}
              className={`rounded-full border-2 border-[#16161b] ${i > 0 ? "-ml-2.5" : ""}`}
            >
              <Avatar kind={m.avatar} size={40} />
            </span>
          ))}
          {members.length > faces.length && (
            <span className="-ml-2.5 flex size-11 items-center justify-center rounded-full border-2 border-[#16161b] bg-[#1d1d24] text-xs text-zinc-400">
              +{members.length - faces.length}
            </span>
          )}
        </div>
        <p className="mt-3 text-sm text-zinc-400">{roleLine}</p>
        <div className="mt-5 flex flex-col gap-2">
          {managesInvites && (
            <OpenSheetButton target="invites" className="btn w-full">
              Invite people
            </OpenSheetButton>
          )}
          <OpenSheetButton
            target="members"
            className="min-h-11 rounded-full text-sm text-zinc-400 hover:text-white"
          >
            {canChangeRole(myRole, "member") ? "Members & roles ›" : "See all members ›"}
          </OpenSheetButton>
        </div>
      </aside>

      <Sheet id="new-event" title="New event" wide openOnLoad={openNewEvent}>
        <EventForm
          action={createEvent}
          groupId={group.id}
          timezone={timezone}
          defaults={{
            title: "",
            description: "",
            deadlineLocal: suggestedDeadline,
            offsets: DEFAULT_REMINDER_OFFSETS,
            category: null,
            escalate: false,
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
                  {canChangeRole(myRole, m.role) && isLastAdmin(m.role, roles) && (
                    <p className="flex min-h-10 items-center text-xs text-zinc-400">
                      Only admin: make someone else admin to change this
                    </p>
                  )}
                  {canChangeRole(myRole, m.role) && !isLastAdmin(m.role, roles) && (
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
        leave={leaveKind(myRole, roles)}
        canDelete={canDeleteGroup(myRole)}
        candidates={ownerCandidates}
        adminCandidates={adminCandidates}
        reopen={reopen}
        actions={{ leaveGroup, transferOwnershipAndLeave, handOverAdminAndLeave, deleteGroup }}
      />
    </section>
  );
}

/** "Today · 6:00 PM", "Tomorrow · 9:30 AM", "Thu 10 Dec · 6:00 PM" in your time zone. */
function dayLabel(iso: string, timezone: string, now: DateTime): string {
  const at = DateTime.fromISO(iso, { zone: "utc" }).setZone(timezone);
  const today = now.setZone(timezone).startOf("day");
  const days = Math.round(at.startOf("day").diff(today, "days").days);
  const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : at.toFormat("ccc d LLL");
  return `${day} · ${at.toFormat("h:mm a")}`;
}
