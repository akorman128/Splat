"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MeetingDate } from "@/components/meetings/MeetingDate";
import { LoadMore } from "@/components/meetings/LoadMore";
import {
  importTarget,
  useMeetingRows,
  type ImportedMeeting,
  type MeetingRow,
} from "@/components/meetings/useMeetingRows";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  MEETING_SOURCES,
  SOURCE_LABELS,
  connectedSources,
  sourceLabels,
  type MeetingSource,
} from "@/lib/meetings/sources";
import { queryKeys } from "@/lib/query/keys";
import { createClient } from "@/lib/supabase/client";
import { useAttachmentStore } from "@/lib/store/attachment-store";

const SEARCH_DELAY_MS = 300;
const NO_MEETINGS: ImportedMeeting[] = [];
const NO_SOURCES: MeetingSource[] = [];

export function TranscriptPicker({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const [query, setQuery] = useState("");

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setQuery("");
  }

  const search = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const connections = useQuery({
    queryKey: queryKeys.meetingConnections(),
    queryFn: async () => {
      const { data, error } = await createClient()
        .from("meeting_connections")
        .select("source");
      if (error) throw new Error(error.message);
      return connectedSources(data);
    },
    enabled: open,
  });
  const {
    rows: matches,
    loading,
    loadingMore,
    hasMore,
    loadMore,
    error,
    available,
  } = useMeetingRows(
    NO_MEETINGS,
    open ? (connections.data ?? NO_SOURCES) : NO_SOURCES,
    search,
  );
  const isPending = connections.isPending || loading;
  const signedOut = !isPending && available.length === 0;

  function attach(row: MeetingRow) {
    useAttachmentStore
      .getState()
      .transcript({ ...importTarget(row), title: row.title });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[80dvh] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Attach a meeting transcript</DialogTitle>
        </DialogHeader>

        {signedOut ? (
          <div className="space-y-3 py-4 text-center">
            <p className="text-sm text-muted-foreground">
              Sign in to {sourceLabels(MEETING_SOURCES)} to attach a
              meeting&apos;s transcript.
            </p>
            <div className="flex justify-center gap-2">
              {MEETING_SOURCES.map((source) => (
                <Button
                  key={source}
                  nativeButton={false}
                  render={
                    <a
                      href={`/api/sources/${source}/connect?returnTo=${encodeURIComponent(pathname)}`}
                    />
                  }
                >
                  Sign in with {SOURCE_LABELS[source]}
                </Button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <Input
              autoFocus
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by title, person, or company"
              autoComplete="off"
            />

            <div className="-mx-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1">
              {isPending ? (
                <div className="flex h-40 items-center justify-center">
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                </div>
              ) : error ? (
                <p className="py-8 text-center text-sm text-destructive">
                  {error}
                </p>
              ) : matches.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {search
                    ? "No meeting matches that."
                    : `No meetings in ${sourceLabels(available)} yet.`}
                </p>
              ) : (
                matches.map((meeting) => (
                  <button
                    key={meeting.key}
                    type="button"
                    onClick={() => attach(meeting)}
                    className="block w-full rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent/60 focus-visible:bg-accent/60"
                  >
                    <span className="block truncate">{meeting.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      <MeetingDate iso={meeting.at} />
                      {meeting.participants.length > 0 &&
                        ` · ${meeting.participants.join(", ")}`}
                    </span>
                  </button>
                ))
              )}
              <LoadMore
                hasMore={hasMore}
                loading={loadingMore}
                onLoad={loadMore}
              />
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
