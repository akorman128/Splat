import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { decryptSecret } from "@/lib/crypto";
import { getAdapter } from "@/lib/providers";
import { meetingProfilePrompt } from "@/lib/providers/meeting-profile";
import type { Provider } from "@/lib/providers/models";
import { MEETING_ID_PATTERN, getGranolaNotes } from "@/lib/meetings/granola";
import { granolaConnection, granolaFailure } from "@/lib/meetings/keys";
import {
  MAX_PROFILE_BATCH,
  PROFILE_STATUS_COLUMNS,
} from "@/lib/meetings/profiles";
import type { MeetingProfile } from "@/lib/providers/meeting-profile";

export const maxDuration = 120;

const GRANOLA_BUDGET_MS = 60_000;

const PROVIDER_PREFERENCE: Provider[] = ["anthropic", "openai", "openrouter"];

// A key that's refused, out of credit or rate limited fails every meeting
// after it too, so the table stops asking. Anything else is the model
// stumbling on one meeting, which is left for the next visit.
const STOPPING_STATUSES = new Set<unknown>([401, 402, 403, 429]);

const MAX_TITLE_LENGTH = 500;

type Requested = {
  granolaMeetingId: string;
  updatedAt: string | null;
  title: string;
  metAt: string;
};

function isDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function parseBody(body: unknown): Requested[] | null {
  const meetings = (body as { meetings?: unknown } | null)?.meetings;
  if (
    !Array.isArray(meetings) ||
    meetings.length === 0 ||
    meetings.length > MAX_PROFILE_BATCH
  ) {
    return null;
  }
  const parsed: Requested[] = [];
  for (const item of meetings) {
    const { granolaMeetingId, updatedAt, title, metAt } = (item ??
      {}) as Record<string, unknown>;
    if (
      typeof granolaMeetingId !== "string" ||
      !MEETING_ID_PATTERN.test(granolaMeetingId) ||
      typeof title !== "string" ||
      !isDate(metAt)
    ) {
      return null;
    }
    parsed.push({
      granolaMeetingId,
      updatedAt: isDate(updatedAt) ? updatedAt : null,
      title: title.slice(0, MAX_TITLE_LENGTH),
      metAt,
    });
  }
  return parsed;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let requested: Requested[] | null;
  try {
    requested = parseBody(await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!requested) {
    return NextResponse.json(
      { error: `Send between 1 and ${MAX_PROFILE_BATCH} Granola meetings.` },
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

  const connection = await granolaConnection(supabase, user.id);
  if (!connection.ok) {
    return NextResponse.json(
      { error: connection.error },
      { status: connection.status },
    );
  }

  const byId = new Map(requested.map((m) => [m.granolaMeetingId, m]));
  const profiling: Promise<
    MeetingProfile & {
      granola_meeting_id: string;
      title: string;
      met_at: string;
      source_updated_at: string | null;
      profiled_at: string;
    }
  >[] = [];
  try {
    await getGranolaNotes(
      connection.session,
      connection.save,
      requested.map((m) => m.granolaMeetingId),
      Date.now() + GRANOLA_BUDGET_MS,
      (granolaMeetingId, notes) => {
        if (!notes) return;
        const profiled = adapter
          .profileMeeting({ apiKey, prompt: meetingProfilePrompt(notes) })
          .then((profile) => {
            const meeting = byId.get(granolaMeetingId)!;
            return {
              granola_meeting_id: granolaMeetingId,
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
    return granolaFailure(err, connection);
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
      { onConflict: "user_id,granola_meeting_id" },
    )
    .select(PROFILE_STATUS_COLUMNS);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ profiles: data });
}
