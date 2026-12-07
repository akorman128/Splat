import type { McpServer, McpSession, OnRefresh } from "./mcp";
import type { TranscriptLine } from "./transcript";

export type SourceMeetingSummary = {
  id: string;
  title: string;
  meeting_at: string;
  updated_at: string | null;
  participants: string[];
  people: string;
};

export type SourceMeetingPage = {
  meetings: SourceMeetingSummary[];
  nextCursor: string | null;
};

export type SourceTranscript = {
  title: string;
  metAt: string;
  lines: TranscriptLine[];
};

export type SourceMeetingNotes = {
  title: string;
  metAt: string | null;
  summary: string | null;
  privateNotes: string | null;
};

export type SourceAccess = {
  session: McpSession;
  save: OnRefresh;
  email: string | null;
  saveEmail: (email: string) => Promise<void>;
};

export type SourceApi = {
  server: McpServer;
  email(session: McpSession): Promise<string | null>;
  signOut?(session: McpSession): Promise<void>;
  list(
    access: SourceAccess,
    page: { cursor: string | null; query: string | null },
  ): Promise<SourceMeetingPage>;
  transcript(access: SourceAccess, meetingId: string): Promise<SourceTranscript>;
  meeting(access: SourceAccess, meetingId: string): Promise<SourceMeetingNotes>;
  notes(
    access: SourceAccess,
    meetingIds: string[],
    deadline: number,
    onNotes: (meetingId: string, notes: string | null) => void,
  ): Promise<void>;
};
