"use client";

import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/query/api";
import { queryKeys } from "@/lib/query/keys";
import type { CompanyPage } from "@/lib/meetings/profiles";

export function useCompanies(search: string, industries: string[] = []) {
  const companies = useInfiniteQuery({
    queryKey: queryKeys.meetingCompanies(search, industries),
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ offset: String(pageParam) });
      if (search) params.set("q", search);
      for (const industry of industries) params.append("industry", industry);
      return apiFetch<CompanyPage>(`/api/meetings/companies?${params}`);
    },
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset,
    placeholderData: (previous) => previous,
  });
  const rows = useMemo(
    () => companies.data?.pages.flatMap((page) => page.rows) ?? [],
    [companies.data],
  );
  return { ...companies, rows };
}
