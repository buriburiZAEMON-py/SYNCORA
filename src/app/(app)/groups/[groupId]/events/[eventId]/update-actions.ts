"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { inngest, updatePosted } from "@/inngest/client";
import { getCurrentUser } from "@/lib/auth/current-user";
import {
  editReplySchema,
  editUpdateSchema,
  postUpdateSchema,
  reactReplySchema,
  reactSchema,
  replyIdSchema,
  replySchema,
  updateIdSchema,
} from "@/lib/updates/text";

/**
 * 9A Event Updates. Every action: session user (never from the form) -> zod -> a checked
 * database function that re-checks role, membership, deadline, limits and rate limits.
 * Then back to the event's Updates section with a status message.
 */
function back(groupId: string, eventId: string, status: string): never {
  // Fresh data for the page (a redirect that only changes the #fragment would not redraw it).
  revalidatePath(`/groups/${groupId}/events/${eventId}`);
  redirect(`/groups/${groupId}/events/${eventId}?update=${encodeURIComponent(status)}#updates`);
}

function fields(formData: FormData, names: string[]) {
  return Object.fromEntries(names.map((n) => [n, formData.get(n) ?? ""]));
}

async function signedIn() {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");
  return supabase;
}

/** Owner/admin posts an update; the other members are notified (push + in-app). */
export async function postUpdate(formData: FormData): Promise<void> {
  const supabase = await signedIn();
  const parsed = postUpdateSchema.safeParse(fields(formData, ["groupId", "eventId", "body"]));
  if (!parsed.success) return invalid(formData);
  const { groupId, eventId, body } = parsed.data;

  const { data, error } = await supabase.rpc("post_event_update", {
    p_event_id: eventId,
    p_body: body,
  });
  const row = data?.[0];
  if (error || !row) back(groupId, eventId, "not_found");
  if (row.status !== "posted" || !row.update_id) back(groupId, eventId, row.status);

  try {
    await inngest.send(updatePosted.create({ updateId: row.update_id }));
  } catch {
    back(groupId, eventId, "posted_quiet");
  }
  back(groupId, eventId, "posted");
}

export async function editUpdate(formData: FormData): Promise<void> {
  const supabase = await signedIn();
  const parsed = editUpdateSchema.safeParse(
    fields(formData, ["groupId", "eventId", "updateId", "body"]),
  );
  if (!parsed.success) return invalid(formData);
  const { groupId, eventId, updateId, body } = parsed.data;
  const { data } = await supabase.rpc("edit_event_update", { p_update_id: updateId, p_body: body });
  back(groupId, eventId, data ?? "not_found");
}

export async function deleteUpdate(formData: FormData): Promise<void> {
  const supabase = await signedIn();
  const parsed = updateIdSchema.safeParse(fields(formData, ["groupId", "eventId", "updateId"]));
  if (!parsed.success) redirect("/groups");
  const { groupId, eventId, updateId } = parsed.data;
  const { data } = await supabase.rpc("delete_event_update", { p_update_id: updateId });
  back(groupId, eventId, data ?? "not_found");
}

export async function replyToUpdate(formData: FormData): Promise<void> {
  const supabase = await signedIn();
  const parsed = replySchema.safeParse(
    fields(formData, ["groupId", "eventId", "updateId", "body"]),
  );
  if (!parsed.success) return invalid(formData);
  const { groupId, eventId, updateId, body } = parsed.data;
  const { data } = await supabase.rpc("reply_to_event_update", {
    p_update_id: updateId,
    p_body: body,
  });
  back(groupId, eventId, data?.[0]?.status ?? "not_found");
}

export async function editReply(formData: FormData): Promise<void> {
  const supabase = await signedIn();
  const parsed = editReplySchema.safeParse(
    fields(formData, ["groupId", "eventId", "replyId", "body"]),
  );
  if (!parsed.success) return invalid(formData);
  const { groupId, eventId, replyId, body } = parsed.data;
  const { data } = await supabase.rpc("edit_event_update_reply", {
    p_reply_id: replyId,
    p_body: body,
  });
  back(groupId, eventId, data ?? "not_found");
}

export async function deleteReply(formData: FormData): Promise<void> {
  const supabase = await signedIn();
  const parsed = replyIdSchema.safeParse(fields(formData, ["groupId", "eventId", "replyId"]));
  if (!parsed.success) redirect("/groups");
  const { groupId, eventId, replyId } = parsed.data;
  const { data } = await supabase.rpc("delete_event_update_reply", { p_reply_id: replyId });
  back(groupId, eventId, data ?? "not_found");
}

/** Set, change or (reaction = "") remove your own reaction. */
export async function reactToUpdate(formData: FormData): Promise<void> {
  const supabase = await signedIn();
  const parsed = reactSchema.safeParse(
    fields(formData, ["groupId", "eventId", "updateId", "reaction"]),
  );
  if (!parsed.success) return invalid(formData);
  const { groupId, eventId, updateId, reaction } = parsed.data;
  const { data } = await supabase.rpc("set_event_update_reaction", {
    p_update_id: updateId,
    // null removes the reaction.
    p_reaction: reaction as string,
  });
  const status = data ?? "not_found";
  // Reacting is quick: no banner for it.
  if (status === "set" || status === "removed") {
    revalidatePath(`/groups/${groupId}/events/${eventId}`);
    redirect(`/groups/${groupId}/events/${eventId}#update-${updateId}`);
  }
  back(groupId, eventId, status);
}

/** Set, change or (reaction = "") remove your own reaction to a reply. */
export async function reactToReply(formData: FormData): Promise<void> {
  const supabase = await signedIn();
  const parsed = reactReplySchema.safeParse(
    fields(formData, ["groupId", "eventId", "replyId", "reaction"]),
  );
  if (!parsed.success) return invalid(formData);
  const { groupId, eventId, replyId, reaction } = parsed.data;
  const { data } = await supabase.rpc("set_event_update_reply_reaction", {
    p_reply_id: replyId,
    // null removes the reaction.
    p_reaction: reaction as string,
  });
  const status = data ?? "not_found";
  if (status === "set" || status === "removed") {
    revalidatePath(`/groups/${groupId}/events/${eventId}`);
    redirect(`/groups/${groupId}/events/${eventId}#reply-${replyId}`);
  }
  back(groupId, eventId, status);
}

function invalid(formData: FormData): never {
  const ids = updateIdSchema
    .pick({ groupId: true, eventId: true })
    .safeParse(fields(formData, ["groupId", "eventId"]));
  if (!ids.success) redirect("/groups");
  back(ids.data.groupId, ids.data.eventId, "invalid_input");
}
