"use client";

import { useQuery } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type { SourceMeetingNotes } from "@/lib/meetings/source-api";
import { sourceLabel } from "@/lib/meetings/sources";

const PROSE =
  "prose prose-sm max-w-none dark:prose-invert prose-headings:text-base prose-headings:font-semibold prose-li:my-0.5";

export function useMeetingNotes(
  source: string,
  sourceMeetingId: string,
  {
    enabled = true,
    initialData,
  }: {
    enabled?: boolean;
    initialData?: SourceMeetingNotes;
  } = {},
) {
  return useQuery({
    queryKey: queryKeys.meetingNotes(source, sourceMeetingId),
    queryFn: () =>
      apiFetch<SourceMeetingNotes>(
        `/api/sources/${source}/meetings/${sourceMeetingId}`,
      ),
    enabled,
    initialData,
  });
}

export function MeetingNotes({
  source,
  sourceMeetingId,
  initialNotes,
  onShowTranscript,
}: {
  source: string;
  sourceMeetingId: string;
  initialNotes?: SourceMeetingNotes;
  onShowTranscript?: () => void;
}) {
  const notes = useMeetingNotes(source, sourceMeetingId, {
    initialData: initialNotes,
  });

  if (notes.isPending) {
    return (
      <p className="flex items-center gap-2 px-3 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Reading the notes from {sourceLabel(source)}…
      </p>
    );
  }
  if (notes.isError) {
    return (
      <div className="flex flex-wrap items-center gap-2 px-3 text-sm text-destructive">
        <span>{notes.error.message}</span>
        <Button size="xs" variant="outline" onClick={() => notes.refetch()}>
          Try again
        </Button>
        {onShowTranscript && (
          <Button size="xs" variant="outline" onClick={onShowTranscript}>
            Show transcript
          </Button>
        )}
      </div>
    );
  }

  const { summary, privateNotes } = notes.data;
  if (!summary && !privateNotes) {
    return (
      <p className="px-3 text-sm text-muted-foreground">
        {sourceLabel(source)} has no notes for this meeting yet.
      </p>
    );
  }
  return (
    <div className="space-y-6 px-3">
      {privateNotes && (
        <section className="space-y-2">
          <h2 className="text-xs font-medium text-muted-foreground">
            Your notes
          </h2>
          <div className={PROSE}>
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {privateNotes}
            </ReactMarkdown>
          </div>
        </section>
      )}
      {summary && (
        <section className="space-y-2">
          {privateNotes && (
            <h2 className="text-xs font-medium text-muted-foreground">
              {sourceLabel(source)}&apos;s summary
            </h2>
          )}
          <div className={PROSE}>
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{summary}</ReactMarkdown>
          </div>
        </section>
      )}
    </div>
  );
}
