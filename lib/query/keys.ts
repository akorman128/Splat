import type { Provider } from "@/lib/providers/models";

export const queryKeys = {
  models: (provider: Provider | null) => ["models", provider] as const,
  suggestions: (nodeId: string) => ["suggestions", nodeId] as const,
  attachmentUrls: (ids: string[]) =>
    ["attachment-urls", ids.join(",")] as const,
  attachmentLibrary: () => ["attachment-library"] as const,
  granolaMeetings: (query?: string) =>
    query === undefined
      ? (["granola-meetings"] as const)
      : (["granola-meetings", query] as const),
  importedMeetings: (query?: string) =>
    query === undefined
      ? (["imported-meetings"] as const)
      : (["imported-meetings", query] as const),
  meetingNotes: (granolaMeetingId: string) =>
    ["meeting-notes", granolaMeetingId] as const,
  importTranscript: (granolaMeetingId: string) =>
    ["import-transcript", granolaMeetingId] as const,
  meetingCompanies: (query?: string, industries?: string[]) =>
    query === undefined
      ? (["meeting-companies"] as const)
      : (["meeting-companies", query, (industries ?? []).join(",")] as const),
};
