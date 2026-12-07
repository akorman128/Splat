import "server-only";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { SourceError, mcpServer, type McpSession } from "./mcp";
import type { SourceApi, SourceMeetingSummary } from "./source-api";
import { isSourceMeetingId } from "./sources";
import type { TranscriptLine } from "./transcript";

// Granola's public API only takes API keys; its MCP server is the one that
// signs a user in through the browser.
// https://docs.granola.ai/help-center/sharing/integrations/mcp
const server = mcpServer({
  name: "Granola",
  url: "https://mcp.granola.ai/mcp",
  scope: "mcp offline_access",
});

function parseJson(text: string, what: string): Record<string, unknown> {
  const start = text.indexOf("{");
  try {
    const value: unknown = JSON.parse(start >= 0 ? text.slice(start) : text);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {}
  throw server.unreadable(what);
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|\w+);/gi,
    (match, entity: string) => {
      if (entity[0] === "#") {
        const code =
          entity[1]?.toLowerCase() === "x"
            ? parseInt(entity.slice(2), 16)
            : parseInt(entity.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      return ENTITIES[entity.toLowerCase()] ?? match;
    },
  );
}

// "Alexander Korman (note creator) from Blueyard (alex@…), Sam Kanner from
// Aikido (sam@…), david@…": the names are what the list shows, and the whole
// line is what search matches, so a company or an email finds the meeting too.
function participantNames(people: string): string[] {
  return people
    .split(/,\s*/)
    .filter((person) => !person.includes("(note creator)"))
    .map((person) =>
      person
        .replace(/\s*\([^)]*@[^)]*\)\s*$/, "")
        .replace(/\s+from\s+.*$/, "")
        .trim(),
    )
    .filter(Boolean);
}

// Upcoming meetings ride along in their own <upcoming_meeting> elements, which
// the <meeting> pattern leaves out: there is nothing to import from them yet.
function parseMeetingList(text: string): SourceMeetingSummary[] {
  if (!text.includes("<meetings_data")) {
    throw server.unreadable("a meeting list");
  }
  const meetings: SourceMeetingSummary[] = [];
  for (const [, attributes, body] of text.matchAll(
    /<meeting\s([^>]*)>([\s\S]*?)<\/meeting>/g,
  )) {
    const fields = new Map(
      [...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [
        key,
        decodeEntities(value),
      ]),
    );
    const id = fields.get("id");
    const meetingAt = fields.get("meeting_at") ?? fields.get("created_at");
    if (!isSourceMeetingId("granola", id) || !meetingAt) continue;
    const people = decodeEntities(
      body.match(
        /<known_participants[^>]*>([\s\S]*?)<\/known_participants>/,
      )?.[1] ?? "",
    )
      .replace(/\s+/g, " ")
      .trim();
    meetings.push({
      id: id!,
      title: fields.get("title")?.trim() || "Untitled meeting",
      meeting_at: meetingAt,
      updated_at: fields.get("updated_at") ?? null,
      participants: participantNames(people),
      people,
    });
  }
  return meetings;
}

// Labels look like "Microphone", "System audio" or "System audio (Name)",
// with mobile recordings using "Speaker A". The microphone is the recorder's,
// which is the note's owner and not necessarily the person signed in.
function speakerFor(label: string, recorder: string | null): string {
  const named = label.match(/^(?:Microphone|System audio)\s*\((.+)\)$/);
  if (named) return named[1].trim();
  if (label === "Microphone") return recorder ?? "You";
  if (label === "System audio") return "Them";
  return label;
}

// Desktop transcripts put a blank line between turns and mobile ones only a
// newline, so every line is a candidate turn. A label is short and has no
// sentence punctuation, which keeps "So the plan: ..." inside its turn.
const TURN = /^([^:.,?!\n]{1,60}):\s+(.*)$/;

function parseTranscriptText(
  transcript: string,
  recorder: string | null,
): TranscriptLine[] {
  const lines: TranscriptLine[] = [];
  for (const raw of transcript.split("\n")) {
    const text = raw.trim();
    if (!text) continue;
    const turn = text.match(TURN);
    if (turn) {
      lines.push({
        speaker: speakerFor(turn[1].trim(), recorder),
        text: turn[2].trim(),
      });
    } else if (lines.length > 0) {
      lines[lines.length - 1].text += ` ${text}`;
    } else {
      lines.push({ speaker: "Unknown", text });
    }
  }
  return lines;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Granola's own history starts after this, so it is "everything".
const HISTORY_START = "2020-01-01";
const DAY_MS = 86_400_000;
const PAGE_SIZE = 30;
const MAX_TRANSCRIPT_PAGES = 50;
const NOTES_TIMEOUT_MS = 20_000;

function element(text: string, name: string): string | null {
  const body = text.match(
    new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`),
  )?.[1];
  const value = body ? decodeEntities(body).trim() : "";
  return value || null;
}

function attribute(text: string, element: string, name: string) {
  const tag = text.match(new RegExp(`<${element}\\s[^>]*>`))?.[0] ?? "";
  const value = tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
  return value ? decodeEntities(value) : null;
}

async function email(session: McpSession): Promise<string | null> {
  return server.connect(
    session,
    async () => {},
    async (client) => {
      const data = parseJson(
        await server.callTool(client, "get_account_info"),
        "account details",
      );
      return typeof data.email === "string" ? data.email : null;
    },
  );
}

export const granola: SourceApi = {
  server,
  email,

  // Revokes this connection's grant on Granola's side, so disconnecting in
  // Splat is not just forgetting a token that still works.
  signOut: (session) =>
    server.connect(
      session,
      async () => {},
      async (client) => {
        await server.callTool(client, "sign_out");
      },
    ),

  // A cursor carries the filters of the page it came from. The range ends
  // tomorrow in UTC so that today is covered wherever the user's Granola
  // timezone puts it, and attended_only keeps out notes colleagues shared that
  // the user wasn't in.
  list: ({ session, save }, page) =>
    server.connect(session, save, async (client) => {
      const text = await server.callTool(
        client,
        "search_meetings",
        page.cursor
          ? { cursor: page.cursor }
          : {
              from_date: HISTORY_START,
              to_date: isoDate(new Date(Date.now() + DAY_MS)),
              attended_only: true,
              limit: PAGE_SIZE,
              max_participants: 20,
              ...(page.query ? { query: page.query } : {}),
            },
      );
      return {
        meetings: parseMeetingList(text),
        nextCursor: attribute(text, "pagination", "next_cursor"),
      };
    }),

  transcript: ({ session, save }, meetingId) =>
    server.connect(session, save, async (client) => {
      let data: Record<string, unknown> = {};
      let transcript = "";
      for (let offset = 0, page = 0; page < MAX_TRANSCRIPT_PAGES; page++) {
        data = parseJson(
          await server.callTool(client, "get_meeting_transcript", {
            meeting_id: meetingId,
            offset,
          }),
          "a transcript",
        );
        if (typeof data.transcript !== "string") {
          throw server.unreadable("a transcript");
        }
        transcript += data.transcript;
        if (data.truncated !== true || typeof data.next_offset !== "number") {
          break;
        }
        if (data.ends_mid_utterance !== true) transcript += "\n";
        offset = data.next_offset;
      }

      const context = data.recording_context as
        | { recorder?: { name?: unknown } }
        | undefined;
      const recorder =
        typeof context?.recorder?.name === "string"
          ? context.recorder.name
          : null;
      const metAt =
        typeof data.meeting_at === "string"
          ? data.meeting_at
          : typeof data.created_at === "string"
            ? data.created_at
            : new Date().toISOString();

      return {
        title:
          (typeof data.title === "string" && data.title.trim()) ||
          "Untitled meeting",
        metAt,
        lines: parseTranscriptText(transcript, recorder),
      };
    }),

  meeting: ({ session, save }, meetingId) =>
    server.connect(session, save, async (client) => {
      const text = await server.callTool(client, "get_meetings", {
        meeting_ids: [meetingId],
        attachments: "none",
      });
      // A meeting it can't find comes back as {"meetings":[],"not_found":[…]}
      // (or "invalid_ids") rather than as an empty <meetings_data>.
      if (!text.includes("<meetings_data") || !text.includes("<meeting ")) {
        if (
          text.includes("<meetings_data") ||
          /"(?:not_found|invalid_ids)"\s*:\s*\[\s*"/.test(text)
        ) {
          throw new SourceError("Granola has no meeting with this ID.", 404);
        }
        throw server.unreadable("meeting notes");
      }
      return {
        title:
          attribute(text, "meeting", "title")?.trim() || "Untitled meeting",
        metAt:
          attribute(text, "meeting", "meeting_at") ??
          attribute(text, "meeting", "created_at"),
        summary: element(text, "summary"),
        privateNotes: element(text, "private_notes"),
      };
    }),

  // One meeting per call: get_meetings cuts a batch to a byte budget and
  // leaves the rest for another call, so asking one at a time is what reliably
  // returns each meeting whole. Granola has been seen taking a minute a call,
  // which ten times over outlives the request.
  notes: ({ session, save }, meetingIds, deadline, onNotes) =>
    server.connect(session, save, async (client) => {
      for (const meetingId of meetingIds) {
        if (Date.now() > deadline) return;
        let notes: string | null;
        try {
          notes =
            (
              await server.callTool(
                client,
                "get_meetings",
                { meeting_ids: [meetingId] },
                NOTES_TIMEOUT_MS,
              )
            ).trim() || null;
        } catch (err) {
          const refused =
            (err instanceof SourceError && err.status !== 401) ||
            (err instanceof McpError && err.code === ErrorCode.RequestTimeout);
          if (!refused) throw err;
          notes = null;
        }
        onNotes(meetingId, notes);
      }
    }),
};
