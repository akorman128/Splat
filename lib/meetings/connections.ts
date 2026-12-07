import "server-only";
import { NextResponse } from "next/server";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import type { createClient } from "@/lib/supabase/server";
import { circleback } from "./circleback";
import { granola } from "./granola";
import { SourceError, type McpSession } from "./mcp";
import type { SourceAccess, SourceApi } from "./source-api";
import { SOURCE_LABELS, type MeetingSource } from "./sources";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export const SOURCES: Record<MeetingSource, SourceApi> = {
  granola,
  circleback,
};

export type SourceConnection =
  | {
      ok: true;
      source: MeetingSource;
      api: SourceApi;
      access: SourceAccess;
      forget: () => Promise<void>;
    }
  | { ok: false; status: number; error: string };

export async function saveSourceSession(
  supabase: SupabaseServerClient,
  userId: string,
  source: MeetingSource,
  session: McpSession,
  email?: string | null,
): Promise<void> {
  const { error } = await supabase.from("meeting_connections").upsert(
    {
      user_id: userId,
      source,
      encrypted_session: encryptSecret(JSON.stringify(session)),
      updated_at: new Date().toISOString(),
      ...(email !== undefined ? { email } : {}),
    },
    { onConflict: "user_id,source" },
  );
  if (error) {
    throw new Error(
      `Could not save the ${SOURCE_LABELS[source]} sign-in: ${error.message}`,
    );
  }
}

export async function sourceConnection(
  supabase: SupabaseServerClient,
  userId: string,
  source: MeetingSource,
): Promise<SourceConnection> {
  const label = SOURCE_LABELS[source];
  const { data } = await supabase
    .from("meeting_connections")
    .select("encrypted_session, email")
    .eq("source", source)
    .maybeSingle();
  if (!data) {
    return {
      ok: false,
      status: 422,
      error: `${label} isn't connected. Sign in to it in Settings.`,
    };
  }

  let session: McpSession;
  try {
    session = JSON.parse(decryptSecret(data.encrypted_session));
  } catch {
    return {
      ok: false,
      status: 500,
      error: `The stored ${label} sign-in could not be read. Reconnect it in Settings.`,
    };
  }

  return {
    ok: true,
    source,
    api: SOURCES[source],
    access: {
      session,
      email: data.email,
      save: (next) => saveSourceSession(supabase, userId, source, next),
      saveEmail: async (email) => {
        await supabase
          .from("meeting_connections")
          .update({ email })
          .eq("user_id", userId)
          .eq("source", source);
      },
    },
    forget: async () => {
      await supabase
        .from("meeting_connections")
        .delete()
        .eq("user_id", userId)
        .eq("source", source);
    },
  };
}

// A 401 means the grant is gone on the source's side, so the stored session
// is dropped and Settings offers a fresh sign-in instead of a dead "Connected".
export async function sourceFailure(
  err: unknown,
  connection: Extract<SourceConnection, { ok: true }>,
): Promise<NextResponse> {
  const status = err instanceof SourceError ? err.status : 502;
  if (status === 401) await connection.forget();
  return NextResponse.json(
    {
      error:
        err instanceof Error
          ? err.message
          : `${SOURCE_LABELS[connection.source]} request failed`,
    },
    { status: status >= 500 ? 502 : status },
  );
}
