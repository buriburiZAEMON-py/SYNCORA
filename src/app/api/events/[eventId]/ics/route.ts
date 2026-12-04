import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/current-user";
import { buildCalendar, icsFilename } from "@/lib/ics/calendar";
import { icsHeaders } from "@/lib/ics/response";

/**
 * 8.1 Download one event as an .ics file (architecture.md §7.9). Signed-in members only:
 * the query runs as the user, so RLS returns nothing for events of other groups.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ eventId: string }> },
) {
  const notFound = () =>
    new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  const { eventId } = await params;
  if (!z.uuid().safeParse(eventId).success) return notFound();

  const { supabase, user } = await getCurrentUser();
  if (!user) {
    return new NextResponse("Please log in", {
      status: 401,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const { data: event, error } = await supabase
    .from("events")
    .select(
      "id, group_id, title, description, deadline_at, ics_sequence, updated_at, groups(name), reminder_rules(offset_minutes)",
    )
    .eq("id", eventId)
    .maybeSingle();
  if (error) {
    return new NextResponse("Something went wrong", {
      status: 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
  if (!event) return notFound();

  const body = buildCalendar({
    origin: new URL(request.url).origin,
    events: [
      {
        id: event.id,
        groupId: event.group_id,
        groupName: event.groups?.name ?? "SYNCORA",
        title: event.title,
        description: event.description,
        deadlineAt: event.deadline_at,
        sequence: event.ics_sequence,
        updatedAt: event.updated_at,
        offsets: event.reminder_rules.map((r) => r.offset_minutes),
      },
    ],
  });
  return new NextResponse(body, { headers: icsHeaders(icsFilename(event.title), "attachment") });
}
