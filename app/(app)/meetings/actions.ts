"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { MEETING_ID_PATTERN } from "@/lib/meetings/granola";
import { MAX_MEETING_NOTES_LENGTH } from "@/lib/meetings/profiles";

export async function saveMeetingNotes(
  granolaMeetingId: string,
  notes: string,
): Promise<{ notes: string } | { error: string }> {
  const supabase = await createClient();
  if (!(await currentUser())) {
    redirect("/login");
  }
  if (!MEETING_ID_PATTERN.test(granolaMeetingId)) {
    return { error: "Unknown Granola meeting." };
  }
  const cleaned = notes.trim();
  if (cleaned.length > MAX_MEETING_NOTES_LENGTH) {
    return {
      error: `Notes can be at most ${MAX_MEETING_NOTES_LENGTH.toLocaleString()} characters.`,
    };
  }

  const { error } = await supabase.from("meeting_profiles").upsert(
    {
      granola_meeting_id: granolaMeetingId,
      notes: cleaned,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,granola_meeting_id" },
  );
  if (error) return { error: error.message };
  return { notes: cleaned };
}
