import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { speechResponse } from "@/lib/speech";
import {
  ATTACHMENT_AUDIO_BUCKET,
  FILE_VOICE,
  attachmentAudioPath,
  toPassages,
} from "@/lib/attachments/speech";

export async function GET(
  request: Request,
  ctx: RouteContext<"/api/attachments/[attachmentId]/speech">,
) {
  const { attachmentId } = await ctx.params;
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const index = Number(new URL(request.url).searchParams.get("section"));
  if (!Number.isInteger(index) || index < 0) {
    return NextResponse.json({ error: "Unknown passage" }, { status: 400 });
  }

  const { data: attachment } = await supabase
    .from("attachments")
    .select("extracted_text")
    .eq("id", attachmentId)
    .maybeSingle();
  if (!attachment) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const passage = toPassages(attachment.extracted_text ?? "")[index];
  if (!passage) {
    return NextResponse.json({ error: "Unknown passage" }, { status: 404 });
  }

  return speechResponse({
    supabase,
    bucket: ATTACHMENT_AUDIO_BUCKET,
    path: attachmentAudioPath(user.id, attachmentId, index),
    text: passage,
    voice: FILE_VOICE,
    signal: request.signal,
  });
}
