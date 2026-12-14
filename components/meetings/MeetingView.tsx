import "server-only";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { MeetingPlayer } from "@/components/meetings/MeetingPlayer";
import { MeetingFrame } from "@/components/meetings/MeetingFrame";
import { TranscriptImport } from "@/components/meetings/TranscriptImport";
import { asTranscript, toSections } from "@/lib/meetings/transcript";
import { noSpeechKeyReason } from "@/lib/speech";
import { sourceConnection } from "@/lib/meetings/connections";
import { SourceError } from "@/lib/meetings/mcp";
import type { SourceMeetingNotes } from "@/lib/meetings/source-api";
import {
  LEGACY_GRANOLA_ID_PATTERN,
  isSourceMeetingId,
  type MeetingSource,
} from "@/lib/meetings/sources";
import { findLegacyMeeting } from "@/lib/meetings/imported";
import { asMeetingTab, meetingPath } from "@/lib/meetings/paths";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// Only a meeting Splat knows nothing about is checked with its source before
// the page renders: a mistyped or deleted one is a 404 rather than an empty
// page. When the source can't be asked, the page renders and the Notes tab
// says why.
async function notesOrNotFound(
  supabase: SupabaseServerClient,
  source: MeetingSource,
  sourceMeetingId: string,
): Promise<SourceMeetingNotes | undefined> {
  const user = await currentUser();
  if (!user) return undefined;
  const connection = await sourceConnection(supabase, user.id, source);
  if (!connection.ok) return undefined;
  try {
    return await connection.api.meeting(connection.access, sourceMeetingId);
  } catch (err) {
    if (err instanceof SourceError && err.status === 404) notFound();
    return undefined;
  }
}

export async function MeetingView({
  source,
  sourceMeetingId,
  tab,
}: {
  source: MeetingSource;
  sourceMeetingId: string;
  tab: unknown;
}) {
  if (!isSourceMeetingId(source, sourceMeetingId)) notFound();
  const supabase = await createClient();

  const [{ data: meeting }, { data: profile }, { data: creds }] =
    await Promise.all([
      supabase
        .from("meetings")
        .select("id, title, met_at, transcript")
        .eq("source", source)
        .eq("source_meeting_id", sourceMeetingId)
        .maybeSingle(),
      supabase
        .from("meeting_profiles")
        .select("title, met_at, people")
        .eq("source", source)
        .eq("source_meeting_id", sourceMeetingId)
        .maybeSingle(),
      supabase
        .from("provider_creds")
        .select("provider")
        .in("provider", ["openrouter", "anthropic"]),
    ]);

  if (!meeting && source === "granola") {
    // Links from before meetings were opened by their Granola ID carry
    // Splat's own, and a transcript imported under Granola's old UUID for a
    // note lives at that UUID.
    const moved =
      (LEGACY_GRANOLA_ID_PATTERN.test(sourceMeetingId)
        ? (
            await supabase
              .from("meetings")
              .select("source, source_meeting_id")
              .eq("id", sourceMeetingId)
              .maybeSingle()
          ).data
        : null) ??
      (profile?.title && profile.met_at
        ? await findLegacyMeeting(supabase, profile.title, profile.met_at)
        : null);
    if (moved) {
      redirect(
        meetingPath(
          "source" in moved ? moved.source : "granola",
          moved.source_meeting_id,
          asMeetingTab(tab),
        ),
      );
    }
  }

  const notes =
    meeting || profile
      ? undefined
      : await notesOrNotFound(supabase, source, sourceMeetingId);
  const header = {
    source,
    sourceMeetingId,
    title: profile?.title ?? meeting?.title ?? notes?.title ?? null,
    metAt: profile?.met_at ?? meeting?.met_at ?? notes?.metAt ?? null,
    people: profile?.people ?? [],
  };

  if (!meeting) {
    return (
      <MeetingFrame {...header} initialNotes={notes}>
        <TranscriptImport
          source={source}
          sourceMeetingId={sourceMeetingId}
          title={header.title}
          metAt={header.metAt}
        />
      </MeetingFrame>
    );
  }

  const providers = (creds ?? []).map((row) => row.provider);
  return (
    <MeetingPlayer
      key={meeting.id}
      {...header}
      meetingId={meeting.id}
      sections={toSections(asTranscript(meeting.transcript))}
      noKeyReason={
        providers.includes("openrouter")
          ? null
          : noSpeechKeyReason(providers.includes("anthropic"), "meetings")
      }
    />
  );
}
