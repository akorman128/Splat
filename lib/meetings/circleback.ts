import "server-only";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { SourceError, mcpServer, type McpSession } from "./mcp";
import type {
  SourceAccess,
  SourceApi,
  SourceMeetingSummary,
} from "./source-api";
import { isSourceMeetingId } from "./sources";

// The MCP tools' arguments aren't documented; these are the ones Circleback's
// own CLI (@circleback/cli) sends. https://circleback.ai/docs/mcp
const ORIGIN = "https://circleback.ai";
const server = mcpServer({
  name: "Circleback",
  url: `${ORIGIN}/api/mcp`,
  scope: "user",
});

type Attendee = {
  name: string | null;
  email: string | null;
  title: string | null;
  companyName: string | null;
};

type Meeting = {
  id: string;
  name: string | null;
  createdAt: string;
  updatedAt: string | null;
  attendees: Attendee[];
  notes: string | null;
  privateNotes: string | null;
  actionItems: string[];
};

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asMeeting(value: unknown): Meeting | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const createdAt = text(raw.createdAt);
  if (
    !isSourceMeetingId("circleback", raw.id) ||
    !createdAt ||
    Number.isNaN(Date.parse(createdAt))
  ) {
    return null;
  }
  const attendees = Array.isArray(raw.attendees) ? raw.attendees : [];
  const actionItems = Array.isArray(raw.actionItems) ? raw.actionItems : [];
  return {
    id: raw.id as string,
    name: text(raw.name),
    createdAt,
    updatedAt: text(raw.updatedAt),
    attendees: attendees.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const a = item as Record<string, unknown>;
      const attendee = {
        name: text(a.name),
        email: text(a.email),
        title: text(a.title),
        companyName: text(a.companyName),
      };
      return attendee.name || attendee.email ? [attendee] : [];
    }),
    notes: text(raw.notes),
    privateNotes: text(raw.privateNotes),
    actionItems: actionItems.flatMap((item) => {
      const title = text((item as { title?: unknown } | null)?.title);
      return title ? [title] : [];
    }),
  };
}

function parseArray(raw: string, what: string): unknown[] {
  const trimmed = raw.trim();
  if (!/^[[{]/.test(trimmed)) {
    if (!trimmed || /\bno\b.*\bfound\b/i.test(trimmed)) return [];
    throw server.unreadable(what);
  }
  try {
    const value: unknown = JSON.parse(trimmed);
    if (Array.isArray(value)) return value;
  } catch {}
  throw server.unreadable(what);
}

function isSelf(attendee: Attendee, email: string | null): boolean {
  return (
    email !== null && attendee.email?.toLowerCase() === email.toLowerCase()
  );
}

function describe(attendee: Attendee, email: string | null): string {
  const name = attendee.name ?? attendee.email!;
  return [
    name,
    isSelf(attendee, email) ? " (note creator)" : "",
    attendee.companyName ? ` from ${attendee.companyName}` : "",
    attendee.name && attendee.email ? ` (${attendee.email})` : "",
  ].join("");
}

function summarise(meeting: Meeting, email: string | null) {
  const others = meeting.attendees.filter((a) => !isSelf(a, email));
  return {
    id: meeting.id,
    title: meeting.name ?? "Untitled meeting",
    meeting_at: meeting.createdAt,
    updated_at: meeting.updatedAt,
    participants: others.map((a) => a.name ?? a.email!),
    people: meeting.attendees.map((a) => describe(a, email)).join(", "),
  } satisfies SourceMeetingSummary;
}

function notesDocument(meeting: Meeting, email: string | null): string | null {
  if (!meeting.notes && meeting.actionItems.length === 0) return null;
  const attendees = meeting.attendees.map((a) => {
    const role = [a.title, a.companyName].filter(Boolean).join(" at ");
    return `- ${describe(a, email)}${role ? `, ${role}` : ""}`;
  });
  return [
    `# ${meeting.name ?? "Untitled meeting"}`,
    `Date: ${meeting.createdAt}`,
    ...(attendees.length ? ["Attendees:", ...attendees] : []),
    ...(meeting.notes ? ["", meeting.notes] : []),
    ...(meeting.actionItems.length
      ? ["", "Action items:", ...meeting.actionItems.map((t) => `- ${t}`)]
      : []),
  ].join("\n");
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const HISTORY_START = "2020-01-01";
const DAY_MS = 86_400_000;
const MAX_PAGES = 500;
const NOTES_TIMEOUT_MS = 30_000;

function pageIndex(cursor: string | null): number {
  const index = cursor ? Number(cursor) : 0;
  if (!Number.isInteger(index) || index < 0 || index > MAX_PAGES) {
    throw new SourceError("That page of Circleback meetings is unknown.", 400);
  }
  return index;
}

async function accountEmail(session: McpSession): Promise<string | null> {
  const response = await fetch(`${ORIGIN}/api/oauth/test`, {
    headers: { Authorization: `Bearer ${session.tokens.access_token}` },
  });
  if (!response.ok) return null;
  const data = (await response.json().catch(() => null)) as {
    email?: unknown;
  } | null;
  return text(data?.email);
}

// Attendees carry no "this is you" flag, so the account email is what marks
// the note creator for the company profile; one missed at sign-in is looked up
// again rather than profiling without it.
async function selfEmail(access: SourceAccess): Promise<string | null> {
  if (access.email) return access.email;
  const email = await accountEmail(access.session).catch(() => null);
  if (email) {
    access.email = email;
    await access.saveEmail(email).catch(() => {});
  }
  return email;
}

export const circleback: SourceApi = {
  server,
  email: accountEmail,

  list: (access, page) =>
    server.connect(access.session, access.save, async (client) => {
      const email = await selfEmail(access);
      const index = pageIndex(page.cursor);
      const raw = parseArray(
        await server.callTool(client, "SearchMeetings", {
          intent: page.query
            ? `Finding meetings about ${page.query} to import a transcript.`
            : "Listing meetings to import a transcript.",
          pageIndex: index,
          ownership: "Mine",
          ...(page.query
            ? { searchTerm: page.query }
            : {
                startDate: HISTORY_START,
                endDate: isoDate(new Date(Date.now() + DAY_MS)),
              }),
        }),
        "a meeting list",
      );
      return {
        meetings: raw.flatMap((item) => {
          const meeting = asMeeting(item);
          return meeting ? [summarise(meeting, email)] : [];
        }),
        nextCursor:
          raw.length > 0 && index < MAX_PAGES ? String(index + 1) : null,
      };
    }),

  meeting: ({ session, save }, meetingId) =>
    server.connect(session, save, async (client) => {
      const meeting = parseArray(
        await server.callTool(client, "ReadMeetings", {
          intent: "Reading a meeting's notes.",
          meetingIds: [meetingId],
        }),
        "meeting notes",
      )
        .map(asMeeting)
        .find((m) => m?.id === meetingId);
      if (!meeting) {
        throw new SourceError("Circleback has no meeting with this ID.", 404);
      }
      return {
        title: meeting.name ?? "Untitled meeting",
        metAt: meeting.createdAt,
        summary: meeting.notes,
        privateNotes: meeting.privateNotes,
      };
    }),

  transcript: ({ session, save }, meetingId) =>
    server.connect(session, save, async (client) => {
      const intent = "Importing a meeting's transcript to listen back to.";
      const [details, transcripts] = await Promise.all([
        server.callTool(client, "ReadMeetings", {
          intent,
          meetingIds: [meetingId],
        }),
        server.callTool(client, "GetTranscriptsForMeetings", {
          intent,
          meetingIds: [meetingId],
        }),
      ]);
      const meeting = parseArray(details, "a meeting")
        .map(asMeeting)
        .find((m) => m?.id === meetingId);
      const entry = parseArray(transcripts, "a transcript").find(
        (item) => (item as { id?: unknown } | null)?.id === meetingId,
      ) as { meetingName?: unknown; transcript?: unknown } | undefined;
      if (!meeting) {
        throw new SourceError("Circleback has no meeting with this ID.", 404);
      }
      if (entry && !Array.isArray(entry.transcript)) {
        throw server.unreadable("a transcript");
      }

      return {
        title: meeting.name ?? text(entry?.meetingName) ?? "Untitled meeting",
        metAt: meeting.createdAt,
        lines: ((entry?.transcript as unknown[]) ?? []).flatMap((item) => {
          const line = item as { speaker?: unknown; text?: unknown } | null;
          return typeof line?.text === "string"
            ? [{ speaker: text(line.speaker) ?? "Unknown", text: line.text }]
            : [];
        }),
      };
    }),

  notes: (access, meetingIds, deadline, onNotes) =>
    server.connect(access.session, access.save, async (client) => {
      if (Date.now() > deadline) return;
      const email = await selfEmail(access);
      let meetings: Meeting[];
      try {
        meetings = parseArray(
          await server.callTool(
            client,
            "ReadMeetings",
            {
              intent: "Reading meeting notes to find the company met.",
              meetingIds,
            },
            NOTES_TIMEOUT_MS,
          ),
          "meeting notes",
        ).flatMap((item) => asMeeting(item) ?? []);
      } catch (err) {
        const refused =
          (err instanceof SourceError && err.status !== 401) ||
          (err instanceof McpError && err.code === ErrorCode.RequestTimeout);
        if (!refused) throw err;
        meetings = [];
      }
      const byId = new Map(meetings.map((m) => [m.id, m]));
      for (const meetingId of meetingIds) {
        const meeting = byId.get(meetingId);
        onNotes(meetingId, meeting ? notesDocument(meeting, email) : null);
      }
    }),
};
