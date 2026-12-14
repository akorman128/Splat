import "server-only";
import { after } from "next/server";
import { decryptSecret } from "@/lib/crypto";
import { attributionHeaders } from "@/lib/providers/openrouter";
import type { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

// https://openrouter.ai/docs/guides/overview/multimodal/tts
const SPEECH_URL = "https://openrouter.ai/api/v1/audio/speech";

// Priced per input character, and a meeting runs to tens of thousands of them:
// at $0.62 per million an hour of transcript costs a few cents to hear, where
// the ElevenLabs and Gemini voices cost around a dollar.
export const SPEECH_MODEL = "hexgrad/kokoro-82m";

// The text behind a stored clip is never rewritten, so the audio at a path is
// that passage's audio for as long as it is kept.
const AUDIO_HEADERS = {
  "Content-Type": "audio/mpeg",
  "Cache-Control": "private, max-age=604800, immutable",
};

type KeyResult =
  | { ok: true; apiKey: string }
  | { ok: false; status: number; error: string };

async function openrouterKey(
  supabase: SupabaseServerClient,
): Promise<KeyResult> {
  const { data } = await supabase
    .from("provider_creds")
    .select("encrypted_key")
    .eq("provider", "openrouter")
    .maybeSingle();
  if (!data) {
    return {
      ok: false,
      status: 422,
      error:
        "Text is read aloud through OpenRouter. Add an OpenRouter key in Settings.",
    };
  }
  try {
    return { ok: true, apiKey: decryptSecret(data.encrypted_key) };
  } catch {
    return {
      ok: false,
      status: 500,
      error:
        "Stored OpenRouter key could not be decrypted. Re-add it in Settings.",
    };
  }
}

export function noSpeechKeyReason(
  hasAnthropicKey: boolean,
  subject: "meetings" | "files",
): string {
  return hasAnthropicKey
    ? `Anthropic doesn't offer text-to-speech, so ${subject} are read aloud through OpenRouter.`
    : `${subject[0].toUpperCase()}${subject.slice(1)} are read aloud through OpenRouter.`;
}

async function synthesize(opts: {
  apiKey: string;
  text: string;
  voice: string;
  signal?: AbortSignal;
}): Promise<ReadableStream<Uint8Array>> {
  const res = await fetch(SPEECH_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
      "Content-Type": "application/json",
      ...attributionHeaders(),
    },
    body: JSON.stringify({
      model: SPEECH_MODEL,
      input: opts.text,
      voice: opts.voice,
      response_format: "mp3",
    }),
    signal: opts.signal,
  });
  if (!res.ok || !res.body) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new Error(
      res.status === 401 || res.status === 403
        ? "OpenRouter rejected the stored API key. Replace it in Settings."
        : `OpenRouter could not read this aloud (HTTP ${res.status})${
            body.error?.message ? `: ${body.error.message}` : ""
          }`,
    );
  }
  return res.body;
}

export async function speechResponse(opts: {
  supabase: SupabaseServerClient;
  bucket: string;
  path: string;
  text: string;
  voice: string;
  signal: AbortSignal;
}): Promise<Response> {
  const bucket = opts.supabase.storage.from(opts.bucket);
  const { data: stored } = await bucket.download(opts.path);
  if (stored && stored.size > 0) {
    return new Response(stored, { headers: AUDIO_HEADERS });
  }

  const key = await openrouterKey(opts.supabase);
  if (!key.ok) {
    return Response.json({ error: key.error }, { status: key.status });
  }

  let audio: ReadableStream<Uint8Array>;
  try {
    audio = await synthesize({
      apiKey: key.apiKey,
      text: opts.text,
      voice: opts.voice,
      signal: opts.signal,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Speech request failed" },
      { status: 502 },
    );
  }

  // Kept only once the whole clip has arrived: a listener skipping ahead
  // aborts the provider request, and half a clip must not be served as the
  // passage forever after.
  const [toListener, toStorage] = audio.tee();
  const saving = new Response(toStorage)
    .arrayBuffer()
    .then(async (bytes) => {
      if (bytes.byteLength === 0) return;
      const { error } = await bucket.upload(opts.path, bytes, {
        contentType: "audio/mpeg",
        upsert: false,
      });
      if (error && !/exists|duplicate/i.test(error.message)) {
        console.warn(`[speech] could not keep ${opts.path}: ${error.message}`);
      }
    })
    .catch(() => {});
  after(() => saving);

  return new Response(toListener, { headers: AUDIO_HEADERS });
}
