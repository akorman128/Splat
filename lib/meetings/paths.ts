export const MEETING_TABS = [
  { id: "notes", label: "Notes" },
  { id: "transcript", label: "Transcript" },
] as const;

export type MeetingTab = (typeof MEETING_TABS)[number]["id"];

export function asMeetingTab(value: unknown): MeetingTab {
  return value === "transcript" ? "transcript" : "notes";
}

export function meetingPath(
  source: string,
  sourceMeetingId: string,
  tab?: MeetingTab,
) {
  const path =
    source === "granola"
      ? `/meetings/${sourceMeetingId}`
      : `/meetings/${source}/${sourceMeetingId}`;
  return tab === "transcript" ? `${path}?tab=transcript` : path;
}

export function sourceNoteUrl(source: string, sourceMeetingId: string) {
  return source === "granola"
    ? `https://notes.granola.ai/d/${sourceMeetingId}`
    : `https://circleback.ai/meetings/${sourceMeetingId}`;
}
