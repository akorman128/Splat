import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { sourceConnection, sourceFailure } from "@/lib/meetings/connections";
import type { SourceMeetingNotes } from "@/lib/meetings/source-api";
import { isMeetingSource, isSourceMeetingId } from "@/lib/meetings/sources";

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/sources/[source]/meetings/[meetingId]">,
) {
  const { source, meetingId } = await ctx.params;
  if (!isMeetingSource(source)) {
    return NextResponse.json({ error: "Unknown source" }, { status: 404 });
  }
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  if (!isSourceMeetingId(source, meetingId)) {
    return NextResponse.json({ error: "Unknown meeting" }, { status: 400 });
  }

  const connection = await sourceConnection(supabase, user.id, source);
  if (!connection.ok) {
    return NextResponse.json(
      { error: connection.error },
      { status: connection.status },
    );
  }

  let notes: SourceMeetingNotes;
  try {
    notes = await connection.api.meeting(connection.access, meetingId);
  } catch (err) {
    return sourceFailure(err, connection);
  }
  return NextResponse.json(notes);
}
