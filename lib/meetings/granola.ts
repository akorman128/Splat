import "server-only";
import { randomBytes } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  UnauthorizedError,
  auth,
  type OAuthClientProvider,
} from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import type { TranscriptLine } from "./transcript";

// Granola's public API only takes API keys; its MCP server is the one that
// signs a user in through the browser.
// https://docs.granola.ai/help-center/sharing/integrations/mcp
const MCP_URL = "https://mcp.granola.ai/mcp";
const SCOPE = "mcp offline_access";

export type GranolaSession = {
  client: OAuthClientInformationMixed;
  tokens: OAuthTokens;
  redirectUrl: string;
};

export type PendingSignIn = {
  client: OAuthClientInformationMixed;
  verifier: string;
  state: string;
  redirectUrl: string;
  returnTo: string;
};

export type GranolaMeetingSummary = {
  id: string;
  title: string;
  meeting_at: string;
  updated_at: string | null;
  participants: string[];
  people: string;
};

export class GranolaError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GranolaError";
    this.status = status;
  }
}

function signedOut(): GranolaError {
  return new GranolaError(
    "Granola signed Splat out. Reconnect it in Settings.",
    401,
  );
}

// Notes listed by search_meetings carry public IDs (not_…); meetings imported
// before Granola's MCP moved to them carry UUIDs, which it still accepts.
export const LEGACY_MEETING_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MEETING_ID_PATTERN =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|not_[a-z0-9]{6,40})$/i;

function clientMetadata(redirectUrl: string): OAuthClientMetadata {
  return {
    client_name: "Splat",
    redirect_uris: [redirectUrl],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: SCOPE,
  };
}

// The client is registered afresh on every sign-in rather than once per
// deployment: the registration names the callback URL, and a preview
// deployment or localhost has a different one.
export async function beginSignIn(
  redirectUrl: string,
  returnTo: string,
): Promise<{ url: URL; pending: PendingSignIn }> {
  const state = randomBytes(24).toString("base64url");
  let client: OAuthClientInformationMixed | undefined;
  let verifier: string | undefined;
  let url: URL | undefined;
  const provider: OAuthClientProvider = {
    redirectUrl,
    clientMetadata: clientMetadata(redirectUrl),
    state: () => state,
    clientInformation: () => client,
    saveClientInformation: (info) => {
      client = info;
    },
    tokens: () => undefined,
    saveTokens: () => {},
    saveCodeVerifier: (value) => {
      verifier = value;
    },
    codeVerifier: () => verifier ?? "",
    redirectToAuthorization: (authorizationUrl) => {
      url = authorizationUrl;
    },
  };

  await auth(provider, { serverUrl: MCP_URL, scope: SCOPE });
  if (!url || !client || !verifier) {
    throw new GranolaError("Granola did not start a sign-in.", 502);
  }
  return { url, pending: { client, verifier, state, redirectUrl, returnTo } };
}

export async function finishSignIn(
  pending: PendingSignIn,
  code: string,
): Promise<GranolaSession> {
  let tokens: OAuthTokens | undefined;
  const provider: OAuthClientProvider = {
    redirectUrl: pending.redirectUrl,
    clientMetadata: clientMetadata(pending.redirectUrl),
    clientInformation: () => pending.client,
    tokens: () => undefined,
    saveTokens: (value) => {
      tokens = value;
    },
    saveCodeVerifier: () => {},
    codeVerifier: () => pending.verifier,
    redirectToAuthorization: () => {
      throw signedOut();
    },
  };

  await auth(provider, {
    serverUrl: MCP_URL,
    authorizationCode: code,
    scope: SCOPE,
  });
  if (!tokens) throw new GranolaError("Granola did not sign you in.", 502);
  return { client: pending.client, tokens, redirectUrl: pending.redirectUrl };
}

// onRefresh is how a rotated token reaches storage: the transport refreshes
// an expired access token by itself, and the old refresh token may stop
// working the moment it does.
async function withGranola<T>(
  session: GranolaSession,
  onRefresh: (session: GranolaSession) => Promise<void>,
  run: (client: Client) => Promise<T>,
): Promise<T> {
  const provider: OAuthClientProvider = {
    redirectUrl: session.redirectUrl,
    clientMetadata: clientMetadata(session.redirectUrl),
    clientInformation: () => session.client,
    saveClientInformation: (info) => {
      session.client = info;
    },
    tokens: () => session.tokens,
    saveTokens: async (tokens) => {
      session.tokens = tokens;
      await onRefresh(session);
    },
    saveCodeVerifier: () => {},
    codeVerifier: () => "",
    redirectToAuthorization: () => {
      throw signedOut();
    },
  };

  const client = new Client({ name: "splat", version: "0.1.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(MCP_URL), {
        authProvider: provider,
      }),
    );
    return await run(client);
  } catch (err) {
    if (err instanceof GranolaError) throw err;
    if (err instanceof UnauthorizedError) throw signedOut();
    throw new GranolaError(
      `Could not reach Granola: ${err instanceof Error ? err.message : "unknown error"}`,
      502,
    );
  } finally {
    await client.close().catch(() => {});
  }
}

async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
  timeout?: number,
): Promise<string> {
  const result = await client.callTool(
    { name, arguments: args },
    undefined,
    timeout ? { timeout } : undefined,
  );
  const parts = Array.isArray(result.content) ? result.content : [];
  const text = parts
    .flatMap((part: { type?: string; text?: string }) =>
      part.type === "text" && part.text ? [part.text] : [],
    )
    .join("\n");
  if (result.isError) {
    throw new GranolaError(text || `Granola's ${name} tool failed.`, 502);
  }
  return text;
}

// The tools answer in text written for a model to read rather than a
// versioned schema, so anything unexpected is reported as unreadable instead
// of being imported half-parsed.
function unreadable(what: string): GranolaError {
  return new GranolaError(
    `Granola sent ${what} Splat couldn't read. Its format may have changed.`,
    502,
  );
}

function parseJson(text: string, what: string): Record<string, unknown> {
  const start = text.indexOf("{");
  try {
    const value: unknown = JSON.parse(start >= 0 ? text.slice(start) : text);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {}
  throw unreadable(what);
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
function parseMeetingList(text: string): GranolaMeetingSummary[] {
  if (!text.includes("<meetings_data")) throw unreadable("a meeting list");
  const meetings: GranolaMeetingSummary[] = [];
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
    if (!id || !MEETING_ID_PATTERN.test(id) || !meetingAt) continue;
    const people = decodeEntities(
      body.match(
        /<known_participants[^>]*>([\s\S]*?)<\/known_participants>/,
      )?.[1] ?? "",
    )
      .replace(/\s+/g, " ")
      .trim();
    meetings.push({
      id,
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

function attribute(text: string, element: string, name: string) {
  const tag = text.match(new RegExp(`<${element}\\s[^>]*>`))?.[0] ?? "";
  const value = tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
  return value ? decodeEntities(value) : null;
}

export type GranolaMeetingPage = {
  meetings: GranolaMeetingSummary[];
  nextCursor: string | null;
};

// Without a query the meetings come newest first; with one, most relevant
// first. A cursor carries the filters of the page it came from. The range ends
// tomorrow in UTC so that today is covered wherever the user's Granola
// timezone puts it, and attended_only keeps out notes colleagues shared that
// the user wasn't in.
export function listGranolaMeetings(
  session: GranolaSession,
  onRefresh: (session: GranolaSession) => Promise<void>,
  page: { cursor?: string | null; query?: string | null },
): Promise<GranolaMeetingPage> {
  return withGranola(session, onRefresh, async (client) => {
    const text = await callTool(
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
  });
}

export function getGranolaTranscript(
  session: GranolaSession,
  onRefresh: (session: GranolaSession) => Promise<void>,
  meetingId: string,
): Promise<{ title: string; metAt: string; lines: TranscriptLine[] }> {
  return withGranola(session, onRefresh, async (client) => {
    let data: Record<string, unknown> = {};
    let transcript = "";
    for (let offset = 0, page = 0; page < MAX_TRANSCRIPT_PAGES; page++) {
      data = parseJson(
        await callTool(client, "get_meeting_transcript", {
          meeting_id: meetingId,
          offset,
        }),
        "a transcript",
      );
      if (typeof data.transcript !== "string") throw unreadable("a transcript");
      transcript += data.transcript;
      if (data.truncated !== true || typeof data.next_offset !== "number") {
        break;
      }
      if (data.ends_mid_utterance !== true) transcript += "\n";
      offset = data.next_offset;
    }

    const context = data.recording_context as
      { recorder?: { name?: unknown } } | undefined;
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
  });
}

const NOTES_TIMEOUT_MS = 20_000;

// One meeting per call: get_meetings cuts a batch to a byte budget and leaves
// the rest for another call, so asking one at a time is what reliably returns
// each meeting whole. A meeting Granola refuses or times out on is null
// rather than failing the rest, and once the deadline passes the meetings
// left are skipped: Granola has been seen taking a minute a call, which ten
// times over outlives the request.
export function getGranolaNotes(
  session: GranolaSession,
  onRefresh: (session: GranolaSession) => Promise<void>,
  meetingIds: string[],
  deadline: number,
  onNotes: (meetingId: string, notes: string | null) => void,
): Promise<void> {
  return withGranola(session, onRefresh, async (client) => {
    for (const meetingId of meetingIds) {
      if (Date.now() > deadline) return;
      let notes: string | null;
      try {
        notes =
          (
            await callTool(
              client,
              "get_meetings",
              { meeting_ids: [meetingId] },
              NOTES_TIMEOUT_MS,
            )
          ).trim() || null;
      } catch (err) {
        const refused =
          (err instanceof GranolaError && err.status !== 401) ||
          (err instanceof McpError && err.code === ErrorCode.RequestTimeout);
        if (!refused) throw err;
        notes = null;
      }
      onNotes(meetingId, notes);
    }
  });
}

export type GranolaMeetingNotes = {
  title: string;
  metAt: string | null;
  summary: string | null;
  privateNotes: string | null;
};

function element(text: string, name: string): string | null {
  const body = text.match(
    new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`),
  )?.[1];
  const value = body ? decodeEntities(body).trim() : "";
  return value || null;
}

export function getGranolaMeetingNotes(
  session: GranolaSession,
  onRefresh: (session: GranolaSession) => Promise<void>,
  meetingId: string,
): Promise<GranolaMeetingNotes> {
  return withGranola(session, onRefresh, async (client) => {
    const text = await callTool(client, "get_meetings", {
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
        throw new GranolaError("Granola has no meeting with this ID.", 404);
      }
      throw unreadable("meeting notes");
    }
    return {
      title: attribute(text, "meeting", "title")?.trim() || "Untitled meeting",
      metAt:
        attribute(text, "meeting", "meeting_at") ??
        attribute(text, "meeting", "created_at"),
      summary: element(text, "summary"),
      privateNotes: element(text, "private_notes"),
    };
  });
}

export function getGranolaEmail(
  session: GranolaSession,
  onRefresh: (session: GranolaSession) => Promise<void>,
): Promise<string | null> {
  return withGranola(session, onRefresh, async (client) => {
    const data = parseJson(
      await callTool(client, "get_account_info"),
      "account details",
    );
    return typeof data.email === "string" ? data.email : null;
  });
}

// Revokes this connection's grant on Granola's side, so disconnecting in
// Splat is not just forgetting a token that still works.
export function signOutOfGranola(session: GranolaSession): Promise<void> {
  return withGranola(
    session,
    async () => {},
    async (client) => {
      await callTool(client, "sign_out");
    },
  );
}
