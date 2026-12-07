"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useUrlQuery } from "@/hooks/use-url-query";
import { LoadMore } from "./LoadMore";
import { MeetingDate } from "./MeetingDate";
import {
  importTarget,
  useImportMeeting,
  useMeetingRows,
  type ImportedMeeting,
} from "./useMeetingRows";
import { Headphones, Loader2, Search } from "lucide-react";

const SEARCH_DELAY_MS = 300;

export function MeetingsList({
  imported,
  connected,
}: {
  imported: ImportedMeeting[];
  connected: boolean;
}) {
  const [query, setQuery] = useUrlQuery();
  const search = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const { rows, loading, loadingMore, hasMore, loadMore, error } =
    useMeetingRows(imported, connected, search);
  const importMeeting = useImportMeeting();

  let summary: string | null = null;
  if (!loading) {
    if (rows.length === 0) {
      summary = search ? "No meetings match." : "No meetings yet.";
    } else if (search) {
      summary = "Most relevant first.";
    }
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search meetings by title, person, or company"
          aria-label="Search meetings"
          className="pl-8"
        />
      </div>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {summary && <span>{summary}</span>}
        {loading && (
          <span className="flex items-center gap-1">
            <Loader2 className="size-3 animate-spin" />
            Loading from Granola…
          </span>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}

      {rows.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {rows.map((row) => {
            const importing =
              importMeeting.isPending &&
              importMeeting.variables?.granolaMeetingId === row.granolaId;
            return (
              <li key={row.key} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{row.title}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    <MeetingDate iso={row.at} />
                    {row.participants.length > 0 &&
                      ` · ${row.participants.join(", ")}`}
                  </p>
                </div>
                {row.meetingId ? (
                  <Button
                    size="sm"
                    variant="outline"
                    nativeButton={false}
                    render={<Link href={`/meetings/${row.meetingId}`} />}
                  >
                    <Headphones />
                    Listen
                  </Button>
                ) : row.inGranola ? (
                  <Button
                    size="sm"
                    disabled={importMeeting.isPending}
                    onClick={() => importMeeting.mutate(importTarget(row))}
                  >
                    {importing ? <Loader2 className="animate-spin" /> : null}
                    Import
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      <LoadMore hasMore={hasMore} loading={loadingMore} onLoad={loadMore} />
    </div>
  );
}
