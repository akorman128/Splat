export const MEETING_SOURCES = ["granola", "circleback"] as const;

export type MeetingSource = (typeof MEETING_SOURCES)[number];

export const SOURCE_LABELS: Record<MeetingSource, string> = {
  granola: "Granola",
  circleback: "Circleback",
};

export function isMeetingSource(value: unknown): value is MeetingSource {
  return (MEETING_SOURCES as readonly unknown[]).includes(value);
}

export function sourceLabel(source: string): string {
  return isMeetingSource(source) ? SOURCE_LABELS[source] : source;
}

export function sourceLabels(
  sources: readonly MeetingSource[],
  conjunction: "and" | "or" = "or",
): string {
  const labels = (sources.length > 0 ? sources : MEETING_SOURCES).map(
    (source) => SOURCE_LABELS[source],
  );
  return labels.length > 1
    ? `${labels.slice(0, -1).join(", ")} ${conjunction} ${labels.at(-1)}`
    : labels[0];
}

// Granola lists notes by public ID (not_…); meetings imported before its MCP
// moved to them carry UUIDs, which it still accepts.
export const LEGACY_GRANOLA_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ID_PATTERNS: Record<MeetingSource, RegExp> = {
  granola:
    /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|not_[a-z0-9]{6,40})$/i,
  circleback: /^[A-Za-z0-9_-]{1,64}$/,
};

export function isSourceMeetingId(source: MeetingSource, id: unknown) {
  return typeof id === "string" && ID_PATTERNS[source].test(id);
}

export function sourceKey(source: string, id: string): string {
  return `${source}:${id}`;
}

export function connectedSources(
  rows: readonly { source: string }[] | null,
): MeetingSource[] {
  const sources = new Set((rows ?? []).map((row) => row.source));
  return MEETING_SOURCES.filter((source) => sources.has(source));
}
