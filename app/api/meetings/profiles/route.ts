import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { decryptSecret } from "@/lib/crypto";
import { getAdapter } from "@/lib/providers";
import { meetingProfilePrompt } from "@/lib/providers/meeting-profile";
import type { Provider } from "@/lib/providers/models";
import { sourceConnection, sourceFailure } from "@/lib/meetings/connections";
import {
  isMeetingSource,
  isSourceMeetingId,
  type MeetingSource,
} from "@/lib/meetings/sources";
import {
  MAX_PROFILE_BATCH,
  PROFILE_STATUS_COLUMNS,
} from "@/lib/meetings/profiles";
import type { MeetingProfile } from "@/lib/providers/meeting-profile";

export const maxDuration = 120;

const SOURCE_BUDGET_MS = 60_000;

const PROVIDER_PREFERENCE: Provider[] = ["anthropic", "openai", "openrouter"];

// A key that's refused, out of credit or rate limited fails every meeting
// after it too, so the table stops asking. Anything else is the model
// stumbling on one meeting, which is left for the next visit.
const STOPPING_STATUSES = new Set<unknown>([401, 402, 403, 429]);

const MAX_TITLE_LENGTH = 500;

type Requested = {
  sourceMeetingId: string;
  updatedAt: string | null;
  title: string;
  metAt: string;
};

function isDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function parseBody(
  body: unknown,
): { source: MeetingSource; meetings: Requested[] } | null {
  const { source, meetings } = (body ?? {}) as {
    source?: unknown;
    meetings?: unknown;
  };
  if (
    !isMeetingSource(source) ||
    !Array.isArray(meetings) ||
    meetings.length === 0 ||
    meetings.length > MAX_PROFILE_BATCH
  ) {
    return null;
  }
  const parsed: Requested[] = [];
  for (const item of meetings) {
    const { sourceMeetingId, updatedAt, title, metAt } = (item ??
      {}) as Record<string, unknown>;
    if (
      !isSourceMeetingId(source, sourceMeetingId) ||
      typeof title !== "string" ||
      !isDate(metAt)
    ) {
      return null;
    }
    parsed.push({
      sourceMeetingId: sourceMeetingId as string,
      updatedAt: isDate(updatedAt) ? updatedAt : null,
      title: title.slice(0, MAX_TITLE_LENGTH),
      metAt,
    });
  }
  return { source, meetings: parsed };
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let body: ReturnType<typeof parseBody>;
  try {
    body = parseBody(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body) {
    return NextResponse.json(
      { error: `Send between 1 and ${MAX_PROFILE_BATCH} meetings from one source.` },
      { status: 400 },
    );
  }

  const { data: creds } = await supabase
    .from("provider_creds")
    .select("provider, encrypted_key");
  const cred = PROVIDER_PREFERENCE.map((provider) =>
    creds?.find((row) => row.provider === provider),
  ).find(Boolean);
  if (!cred) {
    return NextResponse.json(
      {
        error:
          "Reading which company a meeting was with takes a model. Add an API key in Settings.",
      },
      { status: 422 },
    );
  }
  let apiKey: string;
  try {
    apiKey = decryptSecret(cred.encrypted_key);
  } catch {
    return NextResponse.json(
      {
        error:
          "A stored API key could not be decrypted. Re-add it in Settings.",
      },
      { status: 500 },
    );
  }
  const adapter = getAdapter(cred.provider as Provider);

  const { source, meetings: requested } = body;
  const connection = await sourceConnection(supabase, user.id, source);
  if (!connection.ok) {
    return NextResponse.json(
      { error: connection.error },
      { status: connection.status },
    );
  }

  const byId = new Map(requested.map((m) => [m.sourceMeetingId, m]));
  const profiling: Promise<
    MeetingProfile & {
      source: MeetingSource;
      source_meeting_id: string;
      title: string;
      met_at: string;
      source_updated_at: string | null;
      profiled_at: string;
    }
  >[] = [];
  try {
    await connection.api.notes(
      connection.access,
      requested.map((m) => m.sourceMeetingId),
      Date.now() + SOURCE_BUDGET_MS,
      (sourceMeetingId, notes) => {
        if (!notes) return;
        const profiled = adapter
          .profileMeeting({ apiKey, prompt: meetingProfilePrompt(notes) })
          .then((profile) => {
            const meeting = byId.get(sourceMeetingId)!;
            return {
              source,
              source_meeting_id: sourceMeetingId,
              ...profile,
              title: meeting.title,
              met_at: meeting.metAt,
              source_updated_at: meeting.updatedAt,
              profiled_at: new Date().toISOString(),
            };
          });
        profiled.catch(() => {});
        profiling.push(profiled);
      },
    );
  } catch (err) {
    await Promise.allSettled(profiling);
    return sourceFailure(err, connection);
  }

  const settled = await Promise.allSettled(profiling);
  const profiled = settled.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  const blocking = settled.find(
    (result) =>
      result.status === "rejected" &&
      STOPPING_STATUSES.has((result.reason as { status?: unknown })?.status),
  );
  if (profiled.length === 0 && blocking?.status === "rejected") {
    const reason = blocking.reason;
    return NextResponse.json(
      {
        error: `Could not read these meetings: ${reason instanceof Error ? reason.message : "unknown error"}`,
      },
      { status: 502 },
    );
  }
  if (profiled.length === 0) return NextResponse.json({ profiles: [] });

  const { data, error } = await supabase
    .from("meeting_profiles")
    .upsert(
      profiled.map((row) => ({ ...row, updated_at: new Date().toISOString() })),
      { onConflict: "user_id,source,source_meeting_id" },
    )
    .select(PROFILE_STATUS_COLUMNS);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ profiles: data });
}
