"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { saveMeetingNotes } from "@/app/(app)/meetings/actions";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useUrlQuery } from "@/hooks/use-url-query";
import { apiFetch, postJson } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import { INDUSTRIES } from "@/lib/meetings/industries";
import {
  MAX_MEETING_NOTES_LENGTH,
  MAX_PROFILE_BATCH,
  type CompanyRow,
  type ProfileStatus,
} from "@/lib/meetings/profiles";
import {
  sourceKey,
  sourceLabels,
  type MeetingSource,
} from "@/lib/meetings/sources";
import { cn } from "@/lib/utils";
import { LoadMore } from "./LoadMore";
import { MeetingDate } from "./MeetingDate";
import { useCompanies } from "./useCompanies";
import {
  isImporting,
  useImportMeeting,
  useMeetingRows,
  type ImportedMeeting,
  type MeetingRow,
} from "./useMeetingRows";

const SEARCH_DELAY_MS = 300;

// A note its source rewrote since it was read — a summary that finished after
// the first look, say — is read again, as is one read before profiles kept
// the meeting's date.
function needsProfile(
  row: MeetingRow,
  status: ProfileStatus | undefined,
  now: number,
): boolean {
  if (!row.listed || Date.parse(row.at) > now) return false;
  if (!status?.profiled_at || !status.met_at) return true;
  if (!row.updatedAt) return false;
  return (
    !status.source_updated_at ||
    Date.parse(row.updatedAt) > Date.parse(status.source_updated_at)
  );
}

// Each source is walked newest first in the background, a page at a time,
// and each page's meetings that have no current profile are read before the
// next page is asked for. The table itself comes from the profiles already
// saved, so it fills in as this goes.
function useProfileWalker(
  imported: ImportedMeeting[],
  connected: MeetingSource[],
  initialStatuses: ProfileStatus[],
  onProfiled: () => void,
) {
  const meetings = useMeetingRows(imported, connected);
  const [statuses, setStatuses] = useState(
    () =>
      new Map(
        initialStatuses.map((s) => [sourceKey(s.source, s.source_meeting_id), s]),
      ),
  );
  const [now] = useState(() => Date.now());
  const attempted = useRef(new Set<string>());

  const profileBatch = useMutation({
    mutationFn: (batch: MeetingRow[]) =>
      apiFetch<{ profiles: ProfileStatus[] }>(
        "/api/meetings/profiles",
        postJson({
          source: batch[0].source,
          meetings: batch.map((row) => ({
            sourceMeetingId: row.sourceId,
            updatedAt: row.updatedAt,
            title: row.title,
            metAt: row.at,
          })),
        }),
      ),
    onSuccess: ({ profiles }) => {
      if (profiles.length === 0) return;
      setStatuses((prev) => {
        const next = new Map(prev);
        for (const status of profiles) {
          next.set(sourceKey(status.source, status.source_meeting_id), status);
        }
        return next;
      });
      onProfiled();
    },
  });

  const unprofiled = useMemo(
    () =>
      meetings.rows.filter((row) =>
        needsProfile(row, statuses.get(row.key), now),
      ),
    [meetings.rows, statuses, now],
  );

  // A meeting is sent once per visit: one its source has no notes for, or
  // the model failed on, is not retried until the page is opened again.
  const { isPending: profiling, isError: failed } = profileBatch;
  const profileNext = profileBatch.mutate;
  const { hasMore, loadingMore, loadMore, loading } = meetings;
  useEffect(() => {
    if (profiling || failed || loading) return;
    const waiting = unprofiled.filter((row) => !attempted.current.has(row.key));
    const batch = waiting
      .filter((row) => row.source === waiting[0].source)
      .slice(0, MAX_PROFILE_BATCH);
    if (batch.length > 0) {
      for (const row of batch) attempted.current.add(row.key);
      profileNext(batch);
    } else if (hasMore && !loadingMore) {
      loadMore();
    }
  }, [
    unprofiled,
    profiling,
    failed,
    loading,
    profileNext,
    hasMore,
    loadingMore,
    loadMore,
  ]);

  return {
    working: loading || profiling || loadingMore || (!failed && hasMore),
    sourceError: meetings.error,
    sourceStalled: meetings.stalled,
    retrySource: meetings.retry,
    sources: meetings.available,
    profileError: failed ? profileBatch.error.message : null,
    retry: () => {
      attempted.current.clear();
      profileBatch.reset();
    },
  };
}

export function MeetingsTable({
  imported,
  statuses,
  industries: initialIndustries,
  connected,
}: {
  imported: ImportedMeeting[];
  statuses: ProfileStatus[];
  industries: string[];
  connected: MeetingSource[];
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const importMeeting = useImportMeeting();
  const [query, setQuery] = useUrlQuery();
  const search = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<CompanyRow | null>(null);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.meetingCompanies() });
  const walker = useProfileWalker(imported, connected, statuses, refresh);

  const companies = useCompanies(search, selected);
  const { rows } = companies;

  const industries = useMemo(() => {
    const seen = new Set([
      ...initialIndustries,
      ...selected,
      ...rows.flatMap((row) => row.industries),
    ]);
    return INDUSTRIES.filter((industry) => seen.has(industry));
  }, [initialIndustries, selected, rows]);

  function toggleIndustry(industry: string) {
    setSelected((prev) =>
      prev.includes(industry)
        ? prev.filter((i) => i !== industry)
        : [...prev, industry],
    );
  }

  function open(row: CompanyRow) {
    if (row.meeting_id) {
      router.push(`/meetings/${row.meeting_id}`);
    } else if (!importMeeting.isPending) {
      importMeeting.mutate({
        source: row.source,
        sourceMeetingId: row.source_meeting_id,
        title: row.title,
        metAt: row.met_at,
      });
    }
  }

  const filtering = search.length > 0 || selected.length > 0;
  let summary: string | null = null;
  if (!companies.isPending && rows.length === 0) {
    summary = filtering
      ? "No companies match."
      : walker.working
        ? null
        : "No companies yet.";
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search companies, people, what they build, or your notes"
          aria-label="Search companies"
          className="pl-8"
        />
      </div>

      {industries.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter by industry"
        >
          {industries.map((industry) => (
            <IndustryTag
              key={industry}
              industry={industry}
              active={selected.includes(industry)}
              onClick={() => toggleIndustry(industry)}
            />
          ))}
          {selected.length > 0 && (
            <Button size="xs" variant="ghost" onClick={() => setSelected([])}>
              <X />
              Clear
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {summary && <span>{summary}</span>}
        {walker.working && (
          <span className="flex items-center gap-1">
            <Loader2 className="size-3 animate-spin" />
            Finding the companies in your{" "}
            {sourceLabels(walker.sources, "and")} meetings…
          </span>
        )}
      </div>
      {walker.sourceError && (
        <div className="flex items-center gap-2 text-sm text-destructive">
          <span>{walker.sourceError}</span>
          {walker.sourceStalled && (
            <Button size="xs" variant="outline" onClick={walker.retrySource}>
              Try again
            </Button>
          )}
        </div>
      )}
      {walker.profileError && (
        <div className="flex items-center gap-2 text-sm text-destructive">
          <span>{walker.profileError}</span>
          <Button size="xs" variant="outline" onClick={walker.retry}>
            Try again
          </Button>
        </div>
      )}
      {companies.isError && (
        <p className="text-sm text-destructive">{companies.error.message}</p>
      )}

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Company</th>
                <th className="px-3 py-2 font-medium">Met with</th>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">What they build</th>
                <th className="px-3 py-2 font-medium">Industry</th>
                <th className="px-3 py-2 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((row) => {
                const importing = isImporting(
                  importMeeting,
                  row.source,
                  row.source_meeting_id,
                );
                return (
                  <tr
                    key={sourceKey(row.source, row.source_meeting_id)}
                    tabIndex={0}
                    title={row.title ?? undefined}
                    onClick={() => open(row)}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Enter" &&
                        event.target === event.currentTarget
                      ) {
                        open(row);
                      }
                    }}
                    className="cursor-pointer align-top outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
                  >
                    <td className="px-3 py-2 font-medium">
                      <span className="flex items-center gap-1.5">
                        {row.company}
                        {importing && (
                          <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                        )}
                      </span>
                    </td>
                    <td className="min-w-32 px-3 py-2 text-muted-foreground">
                      {row.people.join(", ")}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                      <MeetingDate iso={row.met_at} dayOnly />
                    </td>
                    <td className="min-w-64 px-3 py-2">{row.blurb}</td>
                    <td className="px-3 py-2">
                      <div className="flex min-w-24 flex-wrap gap-1">
                        {row.industries.map((industry) => (
                          <IndustryTag
                            key={industry}
                            industry={industry}
                            active={selected.includes(industry)}
                            onClick={(event) => {
                              event.stopPropagation();
                              toggleIndustry(industry);
                            }}
                          />
                        ))}
                      </div>
                    </td>
                    <td className="min-w-40 px-3 py-2">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setEditing(row);
                        }}
                        className={cn(
                          "line-clamp-3 w-full rounded-md text-left whitespace-pre-line outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50",
                          !row.notes && "text-muted-foreground",
                        )}
                      >
                        {row.notes || "Add note"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <LoadMore
        hasMore={companies.hasNextPage}
        loading={companies.isFetchingNextPage}
        onLoad={() => void companies.fetchNextPage()}
      />

      {editing && (
        <NotesDialog
          key={sourceKey(editing.source, editing.source_meeting_id)}
          company={editing.company}
          source={editing.source}
          sourceId={editing.source_meeting_id}
          notes={editing.notes}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}
    </div>
  );
}

function IndustryTag({
  industry,
  active,
  onClick,
}: {
  industry: string;
  active: boolean;
  onClick: (event: React.MouseEvent) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-background hover:bg-muted",
      )}
    >
      {industry}
    </button>
  );
}

function NotesDialog({
  company,
  source,
  sourceId,
  notes,
  onClose,
  onSaved,
}: {
  company: string;
  source: string;
  sourceId: string;
  notes: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(notes);
  const [saving, startSaving] = useTransition();

  function save() {
    startSaving(async () => {
      const result = await saveMeetingNotes(source, sourceId, draft);
      if ("error" in result) {
        toast.error("Could not save the notes", { description: result.error });
        return;
      }
      onSaved();
      onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Notes on {company}</DialogTitle>
          <DialogDescription>
            Kept with this meeting in Splat. Search finds them too.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              save();
            }
          }}
          maxLength={MAX_MEETING_NOTES_LENGTH}
          placeholder="What stood out, next steps, how it compares…"
          aria-label={`Notes on ${company}`}
          className="min-h-32"
          autoFocus
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || draft.trim() === notes}>
            {saving && <Loader2 className="animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
