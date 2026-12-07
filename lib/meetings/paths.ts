export const MEETING_TABS = [
  { id: "notes", label: "Notes" },
  { id: "transcript", label: "Transcript" },
] as const;

export type MeetingTab = (typeof MEETING_TABS)[number]["id"];

export function asMeetingTab(value: unknown): MeetingTab {
  return value === "transcript" ? "transcript" : "notes";
}

export function meetingPath(granolaMeetingId: string, tab?: MeetingTab) {
  const path = `/meetings/${granolaMeetingId}`;
  return tab === "transcript" ? `${path}?tab=transcript` : path;
}

export function granolaNoteUrl(granolaMeetingId: string) {
  return `https://notes.granola.ai/d/${granolaMeetingId}`;
}
