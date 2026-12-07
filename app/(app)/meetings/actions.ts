"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { isMeetingSource, isSourceMeetingId } from "@/lib/meetings/sources";
import { MAX_MEETING_NOTES_LENGTH } from "@/lib/meetings/profiles";

export async function saveMeetingNotes(
  source: string,
  sourceMeetingId: string,
  notes: string,
): Promise<{ notes: string } | { error: string }> {
  const supabase = await createClient();
  if (!(await currentUser())) {
    redirect("/login");
  }
  if (!isMeetingSource(source) || !isSourceMeetingId(source, sourceMeetingId)) {
    return { error: "Unknown meeting." };
  }
  const cleaned = notes.trim();
  if (cleaned.length > MAX_MEETING_NOTES_LENGTH) {
    return {
      error: `Notes can be at most ${MAX_MEETING_NOTES_LENGTH.toLocaleString()} characters.`,
    };
  }

  const { error } = await supabase.from("meeting_profiles").upsert(
    {
      source,
      source_meeting_id: sourceMeetingId,
      notes: cleaned,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,source,source_meeting_id" },
  );
  if (error) return { error: error.message };
  return { notes: cleaned };
}
