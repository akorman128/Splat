"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  Passage,
  PlayerBar,
  SpeechKeyNotice,
  useMediaSession,
  usePassageRefs,
  usePlayerKeys,
} from "@/components/speech/Player";
import { useSectionPlayer } from "@/components/speech/useSectionPlayer";
import { cn } from "@/lib/utils";
import { MeetingFrame, useMeetingTab } from "./MeetingFrame";
import type { Section } from "@/lib/meetings/transcript";
import { sourceLabel } from "@/lib/meetings/sources";
import { meetingPath } from "@/lib/meetings/paths";
import { Trash2 } from "lucide-react";

const SPEAKER_COLORS = [
  "text-sky-700 dark:text-sky-400",
  "text-amber-700 dark:text-amber-400",
  "text-emerald-700 dark:text-emerald-400",
  "text-rose-700 dark:text-rose-400",
  "text-violet-700 dark:text-violet-400",
  "text-orange-700 dark:text-orange-400",
];

export function MeetingPlayer({
  source,
  sourceMeetingId,
  title,
  metAt,
  people,
  meetingId,
  sections,
  noKeyReason,
}: {
  source: string;
  sourceMeetingId: string;
  title: string | null;
  metAt: string | null;
  people: string[];
  meetingId: string;
  sections: Section[];
  noKeyReason: string | null;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const tab = useMeetingTab();
  const canPlay = noKeyReason === null;
  const lengths = useMemo(() => sections.map((s) => s.text.length), [sections]);
  const player = useSectionPlayer(
    `/api/meetings/${meetingId}/speech`,
    lengths,
    canPlay,
  );
  const { current, status, progress, play, audioProps } = player;
  const passageRef = usePassageRefs(player);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const speakers = [...new Set(sections.map((s) => s.speaker))];
  const active = status !== "idle";

  usePlayerKeys(player, canPlay && tab === "transcript");
  useMediaSession(player, canPlay, {
    title: title ?? "Meeting",
    artist: sections[current]?.speaker ?? "",
    album: "Splat meetings",
  });

  async function deleteTranscript() {
    setDeleting(true);
    try {
      await apiFetch(`/api/meetings/${meetingId}`, { method: "DELETE" });
    } catch (error) {
      toast.error("Could not delete the transcript", {
        description: error instanceof Error ? error.message : undefined,
      });
      return;
    } finally {
      setDeleting(false);
    }
    setConfirmingDelete(false);
    void queryClient.invalidateQueries({
      queryKey: queryKeys.importedMeetings(),
    });
    router.replace(meetingPath(source, sourceMeetingId));
    router.refresh();
  }

  return (
    <>
      <audio {...audioProps} className="hidden" />
      <MeetingFrame
        source={source}
        sourceMeetingId={sourceMeetingId}
        title={title}
        metAt={metAt}
        people={people.length > 0 ? people : speakers}
        hasTranscript
        actions={
          <Button
            variant="ghost"
            size="icon-sm"
            title="Delete transcript"
            onClick={() => setConfirmingDelete(true)}
          >
            <Trash2 />
            <span className="sr-only">Delete transcript</span>
          </Button>
        }
        notice={noKeyReason && <SpeechKeyNotice reason={noKeyReason} />}
        footer={
          <PlayerBar player={player} count={sections.length} canPlay={canPlay}>
            {active ? (
              <>
                <span className="text-foreground">
                  {sections[current]?.speaker}
                </span>{" "}
                · section {current + 1} of {sections.length}
              </>
            ) : tab === "notes" ? (
              "Press play to listen to the transcript."
            ) : (
              "Press play, or pick any passage to start from there."
            )}
          </PlayerBar>
        }
      >
        <ol data-player className="space-y-1">
          {sections.map((section, index) => (
            <li key={index}>
              <Passage
                ref={passageRef(index)}
                label={
                  <span
                    className={cn(
                      "text-xs font-medium",
                      SPEAKER_COLORS[
                        speakers.indexOf(section.speaker) %
                          SPEAKER_COLORS.length
                      ],
                    )}
                  >
                    {section.speaker}
                  </span>
                }
                text={section.text}
                current={active && index === current}
                progress={progress}
                disabled={!canPlay}
                onPlay={() => play(index)}
              />
            </li>
          ))}
        </ol>
      </MeetingFrame>

      <ConfirmDialog
        open={confirmingDelete}
        onOpenChange={(open) => {
          if (!open && !deleting) setConfirmingDelete(false);
        }}
        title="Delete transcript?"
        description={
          <>
            The transcript of{" "}
            <span className="font-medium text-foreground">
              {title ?? "this meeting"}
            </span>{" "}
            and its audio will be removed from Splat. The meeting stays in{" "}
            {sourceLabel(source)}, and opening its transcript imports it again.
          </>
        }
        confirmLabel={deleting ? "Deleting…" : "Delete"}
        pending={deleting}
        onConfirm={deleteTranscript}
      />
    </>
  );
}
