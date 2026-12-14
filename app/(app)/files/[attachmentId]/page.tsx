import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { FilePlayer } from "@/components/attachments/FilePlayer";
import { toPassages } from "@/lib/attachments/speech";
import { noSpeechKeyReason } from "@/lib/speech";

export default async function FilePage(
  props: PageProps<"/files/[attachmentId]">,
) {
  const { attachmentId } = await props.params;
  const supabase = await createClient();

  const [{ data: file }, { data: creds }] = await Promise.all([
    supabase
      .from("attachments")
      .select("id, filename, kind, conversation_id, extracted_text, conversations(title)")
      .eq("id", attachmentId)
      .maybeSingle(),
    supabase
      .from("provider_creds")
      .select("provider")
      .in("provider", ["openrouter", "anthropic"]),
  ]);
  if (!file) notFound();

  const providers = (creds ?? []).map((row) => row.provider);
  return (
    <FilePlayer
      key={file.id}
      attachmentId={file.id}
      filename={file.filename}
      kind={file.kind}
      conversationId={file.conversation_id}
      conversationTitle={file.conversations?.title ?? null}
      passages={toPassages(file.extracted_text ?? "")}
      noKeyReason={
        providers.includes("openrouter")
          ? null
          : noSpeechKeyReason(providers.includes("anthropic"), "files")
      }
    />
  );
}
