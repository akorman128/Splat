import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { LEGACY_GRANOLA_ID_PATTERN } from "./sources";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// A meeting imported before Granola listed notes by public ID is stored under
// its old UUID, so it is found by title and start time instead. Only UUID rows
// qualify: two current notes of one calendar event share both.
export async function findLegacyMeeting(
  supabase: SupabaseServerClient,
  title: string,
  metAt: string,
): Promise<{ id: string; source_meeting_id: string } | null> {
  const { data } = await supabase
    .from("meetings")
    .select("id, source_meeting_id")
    .eq("source", "granola")
    .eq("title", title)
    .eq("met_at", new Date(metAt).toISOString());
  return (
    data?.find((m) => LEGACY_GRANOLA_ID_PATTERN.test(m.source_meeting_id)) ??
    null
  );
}
