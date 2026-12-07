"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, apiFetch, postJson } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type { ImportTarget } from "@/lib/meetings/import-target";
import { sourceKey, type MeetingSource } from "@/lib/meetings/sources";

export type ImportedMeeting = {
  id: string;
  title: string;
  met_at: string;
  source: string;
  source_meeting_id: string;
};

type SourceMeeting = {
  id: string;
  title: string;
  meeting_at: string;
  updated_at: string | null;
  participants: string[];
  people: string;
};

type SourcePage = { meetings: SourceMeeting[]; nextCursor: string | null };

export type MeetingRow = {
  key: string;
  title: string;
  at: string;
  updatedAt: string | null;
  participants: string[];
  meetingId: string | null;
  source: string;
  sourceId: string;
  listed: boolean;
};

type Listing = {
  source: MeetingSource;
  meetings: SourceMeeting[];
  loading: boolean;
  hasMore: boolean;
};

const NO_MEETINGS: SourceMeeting[] = [];

function useSourceMeetings(
  source: MeetingSource,
  enabled: boolean,
  query: string,
) {
  const router = useRouter();
  const pages = useInfiniteQuery({
    queryKey: queryKeys.sourceMeetings(source, query),
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam);
      if (query) params.set("q", query);
      return apiFetch<SourcePage>(`/api/sources/${source}/meetings?${params}`);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });

  const status = pages.error instanceof ApiError ? pages.error.status : null;
  const revoked = status === 401;
  useEffect(() => {
    if (revoked) router.refresh();
  }, [router, revoked]);

  const meetings = useMemo(() => {
    if (!pages.data) return NO_MEETINGS;
    const byId = new Map<string, SourceMeeting>();
    for (const page of pages.data.pages) {
      for (const meeting of page.meetings) byId.set(meeting.id, meeting);
    }
    return [...byId.values()];
  }, [pages.data]);

  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } =
    pages;
  const stalled = enabled && isFetchNextPageError;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !stalled) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, stalled, fetchNextPage]);
  const retry = useCallback(() => {
    if (stalled && !isFetchingNextPage) void fetchNextPage();
  }, [stalled, isFetchingNextPage, fetchNextPage]);

  const loading = enabled && pages.isPending;
  const hasMore = enabled && hasNextPage && !stalled;
  const unavailable = !enabled || status === 401 || status === 422;
  const listing = useMemo<Listing | null>(
    () => (unavailable ? null : { source, meetings, loading, hasMore }),
    [unavailable, source, meetings, loading, hasMore],
  );

  return {
    listing,
    loadingMore: isFetchingNextPage,
    loadMore,
    retry,
    stalled,
    error: unavailable ? null : pages.error,
  };
}

function sameMeeting(source: string, title: string, at: string): string {
  return `${source}|${Date.parse(at)}|${title}`;
}

function readBackTo(listings: Listing[]): number {
  return Math.max(
    -Infinity,
    ...listings.flatMap((listing) => {
      if (listing.loading) return [Infinity];
      if (!listing.hasMore) return [];
      const dates = listing.meetings
        .map((m) => Date.parse(m.meeting_at))
        .filter(Number.isFinite);
      return dates.length > 0 ? [Math.min(...dates)] : [];
    }),
  );
}

// One imported under the UUID Granola used to list it by is matched to its
// listing by title and start time instead.
function toRows(
  listings: Listing[],
  imported: ImportedMeeting[],
  terms: string[],
  complete: boolean,
): MeetingRow[] {
  const importedById = new Map(
    imported.map((m) => [sourceKey(m.source, m.source_meeting_id), m]),
  );
  const importedByTime = new Map(
    imported.map((m) => [sameMeeting(m.source, m.title, m.met_at), m]),
  );
  const matched = new Set<string>();
  const rows: MeetingRow[] = listings.flatMap(({ source, meetings }) =>
    meetings.map((m) => {
      const local =
        importedById.get(sourceKey(source, m.id)) ??
        importedByTime.get(sameMeeting(source, m.title, m.meeting_at));
      if (local) matched.add(local.id);
      return {
        key: sourceKey(source, m.id),
        title: m.title,
        at: m.meeting_at,
        updatedAt: m.updated_at,
        participants: m.participants,
        meetingId: local?.id ?? null,
        source,
        sourceId: m.id,
        listed: true,
      };
    }),
  );

  const oldest = complete ? -Infinity : readBackTo(listings);
  const local = imported
    .filter(
      (m) =>
        !matched.has(m.id) &&
        terms.every((term) => m.title.toLowerCase().includes(term)),
    )
    .map((m) => ({
      key: m.id,
      title: m.title,
      at: m.met_at,
      updatedAt: null,
      participants: [],
      meetingId: m.id,
      source: m.source,
      sourceId: m.source_meeting_id,
      listed: false,
    }));

  if (terms.length > 0) return [...rows, ...(complete ? local : [])];
  return [...rows, ...local]
    .filter((row) => !(Date.parse(row.at) < oldest))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function useMeetingRows(
  imported: ImportedMeeting[],
  connected: readonly MeetingSource[],
  query = "",
) {
  const granola = useSourceMeetings(
    "granola",
    connected.includes("granola"),
    query,
  );
  const circleback = useSourceMeetings(
    "circleback",
    connected.includes("circleback"),
    query,
  );
  const sources = [granola, circleback];
  const listings = useMemo(
    () =>
      [granola.listing, circleback.listing].filter(
        (listing): listing is Listing => listing !== null,
      ),
    [granola.listing, circleback.listing],
  );
  const loading = listings.some((l) => l.loading);
  const hasMore = listings.some((l) => l.hasMore);
  const complete = !loading && !hasMore;

  const rows = useMemo(
    () =>
      toRows(
        listings,
        imported,
        query.toLowerCase().split(/\s+/).filter(Boolean),
        complete,
      ),
    [listings, imported, query, complete],
  );

  const granolaMore = granola.loadMore;
  const circlebackMore = circleback.loadMore;
  const loadMore = useCallback(() => {
    granolaMore();
    circlebackMore();
  }, [granolaMore, circlebackMore]);
  const granolaRetry = granola.retry;
  const circlebackRetry = circleback.retry;
  const retry = useCallback(() => {
    granolaRetry();
    circlebackRetry();
  }, [granolaRetry, circlebackRetry]);

  const errors = sources.flatMap((s) => (s.error ? [s.error.message] : []));

  return {
    rows,
    loading,
    loadingMore: sources.some((s) => s.loadingMore),
    hasMore,
    loadMore,
    error: errors.length > 0 ? errors.join(" ") : null,
    stalled: sources.some((s) => s.stalled),
    retry,
    available: listings.map((l) => l.source),
  };
}

export function importTarget(row: MeetingRow): ImportTarget {
  return {
    source: row.source,
    sourceMeetingId: row.sourceId,
    title: row.title,
    metAt: row.at,
  };
}

export function useImportMeeting() {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: ImportTarget) =>
      apiFetch<{ id: string }>("/api/meetings", postJson(target)),
    onSuccess: ({ id }) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.importedMeetings(),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.meetingCompanies(),
      });
      router.push(`/meetings/${id}`);
      router.refresh();
    },
    onError: (error) =>
      toast.error("Could not import the transcript", {
        description: error.message,
      }),
  });
}

export function isImporting(
  mutation: ReturnType<typeof useImportMeeting>,
  source: string,
  sourceId: string,
): boolean {
  return (
    mutation.isPending &&
    mutation.variables?.source === source &&
    mutation.variables.sourceMeetingId === sourceId
  );
}
