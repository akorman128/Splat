import "server-only";
import { decryptSecret } from "@/lib/crypto";
import type { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export type KeyResult =
  { ok: true; apiKey: string } | { ok: false; status: number; error: string };

export async function openrouterKey(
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
        "Meetings are read aloud through OpenRouter. Add an OpenRouter key in Settings.",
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

export function noSpeechKeyReason(hasAnthropicKey: boolean): string {
  return hasAnthropicKey
    ? "Anthropic doesn't offer text-to-speech, so meetings are read aloud through OpenRouter."
    : "Meetings are read aloud through OpenRouter.";
}
