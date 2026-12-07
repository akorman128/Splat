import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { sourceConnection, sourceFailure } from "@/lib/meetings/connections";
import type { SourceTranscript } from "@/lib/meetings/source-api";
import {
  LEGACY_GRANOLA_ID_PATTERN,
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
  if (existing) return NextResponse.json({ id: existing.id });

  // A meeting imported before Granola listed notes by public ID is stored
  // under its old UUID, so it is found by title and start time instead.
  // Only UUID rows qualify: two current notes of one calendar event share both.
  const title = typeof body.title === "string" ? body.title : null;
  const metAt =
    typeof body.metAt === "string" && !Number.isNaN(Date.parse(body.metAt))
      ? new Date(body.metAt).toISOString()
      : null;
  if (source === "granola" && title && metAt) {
    const { data: sameEvent } = await supabase
      .from("meetings")
      .select("id, source_meeting_id")
      .eq("source", source)
      .eq("title", title)
      .eq("met_at", metAt);
    const legacy = sameEvent?.find((m) =>
      LEGACY_GRANOLA_ID_PATTERN.test(m.source_meeting_id),
    );
    if (legacy) return NextResponse.json({ id: legacy.id });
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
  return NextResponse.json({ id: data.id });
}
