"use client";

import { useId, useState } from "react";

import { Avatar } from "@/components/ui/avatar";
import { CloseSheetButton, Sheet } from "@/components/ui/sheet";
import type { LeaveKind } from "@/lib/groups/permissions";
import type { AvatarKey } from "@/lib/profiles/avatars";

type Action = (formData: FormData) => Promise<void>;

export type OwnerCandidate = { id: string; name: string; role: string; avatar: AvatarKey };

type Props = {
  groupId: string;
  groupName: string;
  memberCount: number;
  leave: LeaveKind;
  canDelete: boolean;
  /** Other members, admins first: who can become the owner. */
  candidates: OwnerCandidate[];
  /** Re-open a dialog after the server sent you back (e.g. the typed name didn't match). */
  reopen: "leave" | "delete" | null;
  actions: { leaveGroup: Action; transferOwnershipAndLeave: Action; deleteGroup: Action };
};

export const LEAVE_SHEET = "leave-group";
export const DELETE_SHEET = "delete-group";

const ghost = "btn min-h-11 w-full";
const danger =
  "btn min-h-12 w-full border-transparent bg-[#ff5d5d] font-bold text-[#141418] hover:bg-[#ff7a7a]";

/**
 * Leave group (everyone) and Delete group (owner only), each confirmed in a sheet opened from
 * the group's ⋯ menu (owner decisions 2026-12-05, 9B clean layouts). The database checks
 * every rule again.
 */
export function GroupDialogs(props: Props) {
  const { groupId, groupName, memberCount, leave, canDelete, candidates, reopen, actions } = props;

  return (
    <>
      <Sheet id={LEAVE_SHEET} title={leaveTitle(leave, groupName)} openOnLoad={reopen === "leave"}>
        {leave === "leave" && (
          <form action={actions.leaveGroup} className="flex flex-col gap-3">
            <p className="text-zinc-400">
              You&apos;ll stop getting its reminders. Someone with an invite link can add you back.
            </p>
            <input type="hidden" name="groupId" value={groupId} />
            <button type="submit" className="btn btn-primary min-h-12 w-full">
              Leave group
            </button>
            <CancelButton />
          </form>
        )}
        {leave === "leave_and_delete" && (
          <form action={actions.leaveGroup} className="flex flex-col gap-3">
            <p className="text-zinc-400">
              You&apos;re the only member, so there&apos;s no one to hand it to. Leaving deletes the
              group and everything in it.
            </p>
            <input type="hidden" name="groupId" value={groupId} />
            <button type="submit" className={danger}>
              Leave and delete group
            </button>
            <CancelButton />
          </form>
        )}
        {leave === "hand_over" && (
          <HandOver
            groupId={groupId}
            groupName={groupName}
            candidates={candidates}
            action={actions.transferOwnershipAndLeave}
          />
        )}
      </Sheet>

      {canDelete && (
        <Sheet id={DELETE_SHEET} title={`Delete ${groupName}?`} openOnLoad={reopen === "delete"}>
          <DeleteForm
            groupId={groupId}
            groupName={groupName}
            memberCount={memberCount}
            action={actions.deleteGroup}
          />
        </Sheet>
      )}
    </>
  );
}

function leaveTitle(kind: LeaveKind, groupName: string): string {
  return kind === "hand_over" ? "Pick the new owner first" : `Leave ${groupName}?`;
}

function HandOver({
  groupId,
  groupName,
  candidates,
  action,
}: {
  groupId: string;
  groupName: string;
  candidates: OwnerCandidate[];
  action: Action;
}) {
  const [picked, setPicked] = useState(candidates[0]?.id ?? "");
  const chosen = candidates.find((c) => c.id === picked);
  const firstName = chosen?.name.split(" ")[0] ?? "them";

  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-zinc-400">
        You own {groupName}. Before you leave, choose who takes over. They can manage events, admins
        and invites, and delete the group.
      </p>
      <input type="hidden" name="groupId" value={groupId} />
      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-2 text-sm text-zinc-400">New owner</legend>
        {candidates.map((c) => (
          <label
            key={c.id}
            className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-white/12 bg-white/[0.03] px-3.5 has-checked:border-accent/55 has-checked:bg-accent/8 has-focus-visible:outline-2 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name="newOwnerId"
              value={c.id}
              checked={picked === c.id}
              onChange={() => setPicked(c.id)}
              className="size-4.5 accent-accent"
            />
            <Avatar kind={c.avatar} size={36} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-semibold">{c.name}</span>
              <span className="text-xs text-zinc-400">{c.role}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <button type="submit" className="btn btn-primary min-h-12 w-full" disabled={!chosen}>
        Make {firstName} owner and leave
      </button>
      <CancelButton />
    </form>
  );
}

function DeleteForm({
  groupId,
  groupName,
  memberCount,
  action,
}: {
  groupId: string;
  groupName: string;
  memberCount: number;
  action: Action;
}) {
  const [typed, setTyped] = useState("");
  const inputId = useId();
  const matches = typed.trim() === groupName.trim();
  const everyone = memberCount === 1 ? "you" : `all ${memberCount} members`;

  return (
    <form action={action} className="flex flex-col gap-4">
      <p className="text-zinc-400">
        This removes the group for {everyone}, with every event, reminder, update and invite link in
        it. It can&apos;t be undone.
      </p>
      <input type="hidden" name="groupId" value={groupId} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="text-sm text-zinc-300">
          Type <b className="text-zinc-100">{groupName}</b> to confirm
        </label>
        <input
          id={inputId}
          name="confirmName"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          maxLength={80}
          className="field"
        />
      </div>
      <button type="submit" className={danger} disabled={!matches}>
        Delete group
      </button>
      <CancelButton />
    </form>
  );
}

function CancelButton() {
  return <CloseSheetButton className={ghost}>Cancel</CloseSheetButton>;
}
