"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch, postJson } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { meetingPath } from "@/lib/meetings/paths";
import { sourceLabel } from "@/lib/meetings/sources";

// The import outlives this component: switching to Notes and back while it
// runs finds it still going instead of starting another.
export function TranscriptImport({
  source,
  sourceMeetingId,
  title,
  metAt,
}: {
  source: string;
  sourceMeetingId: string;
  title: string | null;
  metAt: string | null;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const mutationKey = queryKeys.importTranscript(source, sourceMeetingId);
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: () =>
      apiFetch<{ id: string; sourceMeetingId: string }>(
        "/api/meetings",
        postJson({ source, sourceMeetingId, title, metAt }),
      ),
    onSuccess: (imported) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.importedMeetings(),
      });
      if (imported.sourceMeetingId === sourceMeetingId) {
        router.refresh();
      } else {
        router.replace(
          meetingPath(source, imported.sourceMeetingId, "transcript"),
        );
      }
    },
  });
  const latest = useMutationState({
    filters: { mutationKey },
    select: (mutation) => mutation.state,
  }).at(-1);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (queryClient.isMutating({ mutationKey }) === 0) mutate();
  });

  if (latest?.status === "error") {
    return (
      <div className="flex items-center gap-2 px-3 text-sm text-destructive">
        <span>{latest.error?.message}</span>
        <Button size="xs" variant="outline" onClick={() => mutate()}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <p className="flex items-center gap-2 px-3 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      {latest?.status === "success"
        ? "Loading the transcript…"
        : `Importing the transcript from ${sourceLabel(source)}…`}
    </p>
  );
}
