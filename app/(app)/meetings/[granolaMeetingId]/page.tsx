import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { MeetingPlayer } from "@/components/meetings/MeetingPlayer";
import { MeetingFrame } from "@/components/meetings/MeetingFrame";
import { TranscriptImport } from "@/components/meetings/TranscriptImport";
import { asTranscript, toSections } from "@/lib/meetings/transcript";
import { granolaConnection, noSpeechKeyReason } from "@/lib/meetings/keys";
import {
  GranolaError,
  LEGACY_MEETING_ID_PATTERN,
  MEETING_ID_PATTERN,
  getGranolaMeetingNotes,
  type GranolaMeetingNotes,
} from "@/lib/meetings/granola";
import { findLegacyMeeting } from "@/lib/meetings/imported";
import { asMeetingTab, meetingPath } from "@/lib/meetings/paths";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// Only a meeting Splat knows nothing about is checked with Granola before the
// page renders: a mistyped or deleted one is a 404 rather than an empty page.
// When Granola can't be asked, the page renders and the Notes tab says why.
async function notesOrNotFound(
  supabase: SupabaseServerClient,
  granolaMeetingId: string,
): Promise<GranolaMeetingNotes | undefined> {
  const user = await currentUser();
  if (!user) return undefined;
  const connection = await granolaConnection(supabase, user.id);
  if (!connection.ok) return undefined;
  try {
    return await getGranolaMeetingNotes(
      connection.session,
      connection.save,
      granolaMeetingId,
    );
  } catch (err) {
    if (err instanceof GranolaError && err.status === 404) notFound();
    return undefined;
  }
}

export default async function MeetingPage(
  props: PageProps<"/meetings/[granolaMeetingId]">,
) {
  const [{ granolaMeetingId }, { tab }] = await Promise.all([
    props.params,
    props.searchParams,
  ]);
  if (!MEETING_ID_PATTERN.test(granolaMeetingId)) notFound();
  const supabase = await createClient();

  const [{ data: meeting }, { data: profile }, { data: creds }] =
    await Promise.all([
      supabase
        .from("meetings")
        .select("id, title, met_at, transcript")
        .eq("granola_meeting_id", granolaMeetingId)
        .maybeSingle(),
      supabase
        .from("meeting_profiles")
        .select("title, met_at, people")
        .eq("granola_meeting_id", granolaMeetingId)
        .maybeSingle(),
      supabase
        .from("provider_creds")
        .select("provider")
        .in("provider", ["openrouter", "anthropic"]),
    ]);

  if (!meeting) {
    // Links from before meetings were opened by their Granola ID carry
    // Splat's own, and a transcript imported under Granola's old UUID for a
    // note lives at that UUID.
    const moved =
      (LEGACY_MEETING_ID_PATTERN.test(granolaMeetingId)
        ? (
            await supabase
              .from("meetings")
              .select("granola_meeting_id")
              .eq("id", granolaMeetingId)
              .maybeSingle()
          ).data
        : null) ??
      (profile?.title && profile.met_at
        ? await findLegacyMeeting(supabase, profile.title, profile.met_at)
        : null);
    if (moved)
      redirect(meetingPath(moved.granola_meeting_id, asMeetingTab(tab)));
  }

  const notes =
    meeting || profile
      ? undefined
      : await notesOrNotFound(supabase, granolaMeetingId);
  const header = {
    granolaMeetingId,
    title: profile?.title ?? meeting?.title ?? notes?.title ?? null,
    metAt: profile?.met_at ?? meeting?.met_at ?? notes?.metAt ?? null,
    people: profile?.people ?? [],
  };

  if (!meeting) {
    return (
      <MeetingFrame {...header} initialNotes={notes}>
        <TranscriptImport granolaMeetingId={granolaMeetingId} />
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
          : noSpeechKeyReason(providers.includes("anthropic"))
      }
    />
  );
}
