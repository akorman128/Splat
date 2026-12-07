import type { Provider } from "@/lib/providers/models";

export const queryKeys = {
  models: (provider: Provider | null) => ["models", provider] as const,
  suggestions: (nodeId: string) => ["suggestions", nodeId] as const,
  attachmentUrls: (ids: string[]) =>
    ["attachment-urls", ids.join(",")] as const,
  attachmentLibrary: () => ["attachment-library"] as const,
  meetingConnections: () => ["meeting-connections"] as const,
  sourceMeetings: (source: string, query: string) =>
    ["source-meetings", source, query] as const,
  importedMeetings: (query?: string) =>
    query === undefined
      ? (["imported-meetings"] as const)
      : (["imported-meetings", query] as const),
  meetingNotes: (source: string, sourceMeetingId: string) =>
    ["meeting-notes", source, sourceMeetingId] as const,
  importTranscript: (source: string, sourceMeetingId: string) =>
    ["import-transcript", source, sourceMeetingId] as const,
  meetingCompanies: (query?: string, industries?: string[]) =>
    query === undefined
      ? (["meeting-companies"] as const)
      : (["meeting-companies", query, (industries ?? []).join(",")] as const),
};
