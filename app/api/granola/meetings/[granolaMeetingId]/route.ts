import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import {
  MEETING_ID_PATTERN,
  getGranolaMeetingNotes,
  type GranolaMeetingNotes,
} from "@/lib/meetings/granola";
import { granolaConnection, granolaFailure } from "@/lib/meetings/keys";

export async function GET(
  _request: Request,
  ctx: RouteContext<"/api/granola/meetings/[granolaMeetingId]">,
) {
  const { granolaMeetingId } = await ctx.params;
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }
  if (!MEETING_ID_PATTERN.test(granolaMeetingId)) {
    return NextResponse.json(
      { error: "Unknown Granola meeting" },
      { status: 400 },
    );
  }

  const connection = await granolaConnection(supabase, user.id);
  if (!connection.ok) {
    return NextResponse.json(
      { error: connection.error },
      { status: connection.status },
    );
  }

  let notes: GranolaMeetingNotes;
  try {
    notes = await getGranolaMeetingNotes(
      connection.session,
      connection.save,
      granolaMeetingId,
    );
  } catch (err) {
    return granolaFailure(err, connection);
  }
  return NextResponse.json(notes);
}
