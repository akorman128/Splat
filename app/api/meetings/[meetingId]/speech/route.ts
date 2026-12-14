import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { speechResponse } from "@/lib/speech";
import {
  MEETING_AUDIO_BUCKET,
  meetingAudioPath,
  voiceFor,
} from "@/lib/meetings/speech";
import {
  asTranscript,
  speakersInOrder,
  toSections,
} from "@/lib/meetings/transcript";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/meetings/[meetingId]/speech">,
) {
  const { meetingId } = await ctx.params;
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const index = Number(new URL(request.url).searchParams.get("section"));
  if (!Number.isInteger(index) || index < 0) {
    return NextResponse.json({ error: "Unknown section" }, { status: 400 });
  }

  const { data: meeting } = await supabase
    .from("meetings")
    .select("transcript")
    .eq("id", meetingId)
    .maybeSingle();
  if (!meeting) {
    return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }

  const sections = toSections(asTranscript(meeting.transcript));
  const section = sections[index];
  if (!section) {
    return NextResponse.json({ error: "Unknown section" }, { status: 404 });
  }

  return speechResponse({
    supabase,
    bucket: MEETING_AUDIO_BUCKET,
    path: meetingAudioPath(user.id, meetingId, index),
    text: section.text,
    voice: voiceFor(section.speaker, speakersInOrder(sections)),
    signal: request.signal,
  });
}
