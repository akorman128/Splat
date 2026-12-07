import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { sourceConnection, sourceFailure } from "@/lib/meetings/connections";
import type { SourceTranscript } from "@/lib/meetings/source-api";
import { findLegacyMeeting } from "@/lib/meetings/imported";
import {
  SOURCE_LABELS,
  isMeetingSource,
  isSourceMeetingId,
} from "@/lib/meetings/sources";

export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let body: {
    source?: unknown;
    sourceMeetingId?: unknown;
    title?: unknown;
    metAt?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { source, sourceMeetingId } = body;
  if (
    !isMeetingSource(source) ||
    !isSourceMeetingId(source, sourceMeetingId)
  ) {
    return NextResponse.json({ error: "Unknown meeting" }, { status: 400 });
  }
  const meetingId = sourceMeetingId as string;

  const { data: existing } = await supabase
    .from("meetings")
    .select("id")
    .eq("source", source)
    .eq("source_meeting_id", meetingId)
    .maybeSingle();
  if (existing) {
    return NextResponse.json({ id: existing.id, sourceMeetingId: meetingId });
  }

  const title = typeof body.title === "string" ? body.title : null;
  const metAt =
    typeof body.metAt === "string" && !Number.isNaN(Date.parse(body.metAt))
      ? body.metAt
      : null;
  if (source === "granola" && title && metAt) {
    const legacy = await findLegacyMeeting(supabase, title, metAt);
    if (legacy) return importedAs(legacy);
  }

  const connection = await sourceConnection(supabase, user.id, source);
  if (!connection.ok) {
    return NextResponse.json(
      { error: connection.error },
      { status: connection.status },
    );
  }

  let meeting: SourceTranscript;
  try {
    meeting = await connection.api.transcript(connection.access, meetingId);
  } catch (err) {
    return sourceFailure(err, connection);
  }
  if (source === "granola") {
    const legacy = await findLegacyMeeting(
      supabase,
      meeting.title,
      meeting.metAt,
    );
    if (legacy) return importedAs(legacy);
  }
  if (!meeting.lines.some((line) => line.text.trim())) {
    return NextResponse.json(
      { error: `${SOURCE_LABELS[source]} has no transcript for this meeting.` },
      { status: 422 },
    );
  }

  const { data, error } = await supabase
    .from("meetings")
    .upsert(
      {
        source,
        source_meeting_id: meetingId,
        title: meeting.title,
        met_at: meeting.metAt,
        transcript: meeting.lines,
      },
      { onConflict: "user_id,source,source_meeting_id" },
    )
    .select("id")
    .single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ id: data.id, sourceMeetingId: meetingId });
}

function importedAs(meeting: { id: string; source_meeting_id: string }) {
  return NextResponse.json({
    id: meeting.id,
    sourceMeetingId: meeting.source_meeting_id,
  });
}
