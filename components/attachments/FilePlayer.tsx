"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowLeft } from "lucide-react";
import { AttachmentIcon } from "@/components/attachments/AttachmentIcon";
import {
  Passage,
  PlayerBar,
  SpeechKeyNotice,
  useMediaSession,
  usePassageRefs,
  usePlayerKeys,
} from "@/components/speech/Player";
import { useSectionPlayer } from "@/components/speech/useSectionPlayer";
import { CHARS_PER_SECOND } from "@/components/speech/clip-queue";

export function FilePlayer({
  attachmentId,
  filename,
  kind,
  conversationId,
  conversationTitle,
  passages,
  noKeyReason,
}: {
  attachmentId: string;
  filename: string;
  kind: string;
  conversationId: string;
  conversationTitle: string | null;
  passages: string[];
  noKeyReason: string | null;
}) {
  const canPlay = noKeyReason === null && passages.length > 0;
  const lengths = useMemo(() => passages.map((p) => p.length), [passages]);
  const player = useSectionPlayer(
    `/api/attachments/${attachmentId}/speech`,
    lengths,
    canPlay,
  );
  const { current, status, progress, play, audioProps } = player;
  const passageRef = usePassageRefs(player);
  const active = status !== "idle";

  usePlayerKeys(player, canPlay);
  useMediaSession(player, canPlay, {
    title: filename,
    artist: conversationTitle ?? "",
    album: "Splat",
  });

  const minutes = Math.max(
    1,
    Math.round(
      lengths.reduce((sum, length) => sum + length, 0) / CHARS_PER_SECOND / 60,
    ),
  );

  return (
    <>
      <audio {...audioProps} className="hidden" />
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto px-6 pt-12 pb-6">
          <div className="mx-auto w-full max-w-2xl space-y-6">
            <div className="space-y-3">
              <Link
                href={`/c/${conversationId}`}
                className="inline-flex max-w-full items-center gap-1 rounded-sm text-xs text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <ArrowLeft className="size-3.5 shrink-0" />
                <span className="truncate">{conversationTitle ?? "Canvas"}</span>
              </Link>
              <div className="flex items-start gap-3">
                <AttachmentIcon
                  kind={kind}
                  className="mt-1.5 size-5 shrink-0 text-muted-foreground"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <h1 className="text-2xl font-semibold tracking-tight break-words">
                    {filename}
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    {passages.length > 0
                      ? `About ${minutes} min to listen`
                      : "No text to read aloud"}
                  </p>
                </div>
              </div>
              {noKeyReason && passages.length > 0 && (
                <SpeechKeyNotice reason={noKeyReason} />
              )}
            </div>

            {passages.length === 0 ? (
              <p className="rounded-lg border p-3 text-sm text-muted-foreground">
                Splat could not read any text from this file, so there is
                nothing to read aloud.
              </p>
            ) : (
              <ol data-player className="space-y-1">
                {passages.map((text, index) => (
                  <li key={index}>
                    <Passage
                      ref={passageRef(index)}
                      text={text}
                      current={active && index === current}
                      progress={progress}
                      disabled={!canPlay}
                      onPlay={() => play(index)}
                    />
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
        <PlayerBar player={player} count={passages.length} canPlay={canPlay}>
          {active
            ? `Passage ${current + 1} of ${passages.length}`
            : "Press play, or pick any passage to start from there."}
        </PlayerBar>
      </div>
    </>
  );
}
