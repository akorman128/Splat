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

export type ImportedMeeting = {
  id: string;
  title: string;
  met_at: string;
  granola_meeting_id: string;
};

export type GranolaMeeting = {
  id: string;
  title: string;
  meeting_at: string;
  updated_at: string | null;
  participants: string[];
  people: string;
};

type GranolaPage = { meetings: GranolaMeeting[]; nextCursor: string | null };

export type MeetingRow = {
  key: string;
  title: string;
  at: string;
  updatedAt: string | null;
  participants: string[];
  meetingId: string | null;
  granolaId: string;
  inGranola: boolean;
};

export function useGranolaMeetings(enabled: boolean, query = "") {
  const router = useRouter();
  const pages = useInfiniteQuery({
    queryKey: queryKeys.granolaMeetings(query),
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set("cursor", pageParam);
      else if (query) params.set("q", query);
      return apiFetch<GranolaPage>(`/api/granola/meetings?${params}`);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });

  const signedOut =
    pages.error instanceof ApiError && pages.error.status === 401;
  useEffect(() => {
    if (signedOut) router.refresh();
  }, [router, signedOut]);

  const meetings = useMemo(() => {
    const byId = new Map<string, GranolaMeeting>();
    for (const page of pages.data?.pages ?? []) {
      for (const meeting of page.meetings) byId.set(meeting.id, meeting);
    }
    return [...byId.values()];
  }, [pages.data]);

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = pages;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return {
    meetings,
    loading: enabled && pages.isPending,
    loadingMore: isFetchingNextPage,
    hasMore: enabled && hasNextPage,
    loadMore,
    error: pages.error,
    signedOut,
  };
}

function sameMeeting(title: string, at: string): string {
  return `${Date.parse(at)}|${title}`;
}

// Imported meetings are listed even when Granola no longer is — disconnected,
// or the note deleted there — since the transcript lives in Splat by then.
// One imported under the UUID Granola used to list it by is matched to its
// listing by title and start time instead. Granola comes a page at a time, so
// an imported meeting it doesn't list waits until the pages loaded reach back
// to its date, or until there are none left, to take its place in the list.
function toRows(
  granola: GranolaMeeting[],
  imported: ImportedMeeting[],
  terms: string[],
  complete: boolean,
): MeetingRow[] {
  const importedById = new Map(imported.map((m) => [m.granola_meeting_id, m]));
  const importedByTime = new Map(
    imported.map((m) => [sameMeeting(m.title, m.met_at), m]),
  );
  const matched = new Set<string>();
  const rows: MeetingRow[] = granola.map((m) => {
    const local =
      importedById.get(m.id) ??
      importedByTime.get(sameMeeting(m.title, m.meeting_at));
    if (local) matched.add(local.id);
    return {
      key: m.id,
      title: m.title,
      at: m.meeting_at,
      updatedAt: m.updated_at,
      participants: m.participants,
      meetingId: local?.id ?? null,
      granolaId: m.id,
      inGranola: true,
    };
  });

  const oldest = complete
    ? -Infinity
    : Math.min(...rows.map((row) => Date.parse(row.at)));
  const local = imported
    .filter(
      (m) =>
        !matched.has(m.id) &&
        Date.parse(m.met_at) >= oldest &&
        terms.every((term) => m.title.toLowerCase().includes(term)),
    )
    .map((m) => ({
      key: m.id,
      title: m.title,
      at: m.met_at,
      updatedAt: null,
      participants: [],
      meetingId: m.id,
      granolaId: m.granola_meeting_id,
      inGranola: false,
    }));

  if (terms.length > 0) return [...rows, ...(complete ? local : [])];
  return [...rows, ...local].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at),
  );
}

export function useMeetingRows(
  imported: ImportedMeeting[],
  connected: boolean,
  query = "",
) {
  const granola = useGranolaMeetings(connected, query);
  const complete = !granola.loading && !granola.hasMore;

  const rows = useMemo(
    () =>
      toRows(
        granola.meetings,
        imported,
        query.toLowerCase().split(/\s+/).filter(Boolean),
        complete,
      ),
    [granola.meetings, imported, query, complete],
  );

  return {
    rows,
    loading: granola.loading,
    loadingMore: granola.loadingMore,
    hasMore: granola.hasMore,
    loadMore: granola.loadMore,
    error: granola.error && !granola.signedOut ? granola.error.message : null,
  };
}

export function importTarget(row: MeetingRow): ImportTarget {
  return { granolaMeetingId: row.granolaId, title: row.title, metAt: row.at };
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
