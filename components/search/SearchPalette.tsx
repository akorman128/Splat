"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Autocomplete } from "@base-ui/react/autocomplete";
import {
  ArrowRight,
  Building2,
  Headphones,
  Loader2,
  Search,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { LoadMore } from "@/components/meetings/LoadMore";
import { MeetingDate } from "@/components/meetings/MeetingDate";
import { useCompanies } from "@/components/meetings/useCompanies";
import {
  importTarget,
  isImporting,
  useImportMeeting,
  useMeetingRows,
  type ImportedMeeting,
  type MeetingRow,
} from "@/components/meetings/useMeetingRows";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { createClient } from "@/lib/supabase/client";
import { likePattern, searchTerms } from "@/lib/supabase/like";
import { queryKeys } from "@/lib/query/keys";
import { useSearchStore } from "@/lib/store/search-store";
import type { ImportTarget } from "@/lib/meetings/import-target";
import type { CompanyRow } from "@/lib/meetings/profiles";
import {
  MEETING_SOURCES,
  sourceKey,
  sourceLabels,
  type MeetingSource,
} from "@/lib/meetings/sources";

const SEARCH_DELAY_MS = 250;
const COMPANY_LIMIT = 5;
const IMPORTED_LIMIT = 50;
const NO_MEETINGS: ImportedMeeting[] = [];

type Item =
  | { kind: "company"; id: string; label: string; row: CompanyRow }
  | { kind: "all-companies"; id: string; label: string }
  | { kind: "meeting"; id: string; label: string; row: MeetingRow };

type Group = { value: string; items: Item[] };

export function SearchPalette({
  connected,
}: {
  connected: MeetingSource[];
}) {
  const open = useSearchStore((s) => s.open);
  const setOpen = useSearchStore((s) => s.setOpen);

  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (event.shiftKey || event.altKey || !(event.metaKey || event.ctrlKey)) {
        return;
      }
      if (event.key.toLowerCase() !== "k") return;
      const { open, setOpen } = useSearchStore.getState();
      if (
        !open &&
        document.querySelector('[data-slot="dialog-content"][data-open]')
      ) {
        return;
      }
      event.preventDefault();
      setOpen(!open);
    }

    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="top-[12dvh] flex max-h-[min(36rem,80dvh)] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        <DialogTitle className="sr-only">Search companies and meetings</DialogTitle>
        <SearchResults
          connected={connected}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

function useImportedMatches(search: string): ImportedMeeting[] {
  const { data } = useQuery({
    queryKey: queryKeys.importedMeetings(search),
    queryFn: async () => {
      let query = createClient()
        .from("meetings")
        .select("id, title, met_at, source, source_meeting_id");
      for (const term of searchTerms(search)) {
        query = query.ilike("title", likePattern(term));
      }
      const { data, error } = await query
        .order("met_at", { ascending: false })
        .limit(IMPORTED_LIMIT);
      if (error) throw new Error(error.message);
      return data;
    },
    placeholderData: (previous) => previous,
  });
  return data ?? NO_MEETINGS;
}

function SearchResults({
  connected,
  onDone,
}: {
  connected: MeetingSource[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query.trim(), SEARCH_DELAY_MS);
  const companies = useCompanies(search);
  const imported = useImportedMatches(search);
  const meetings = useMeetingRows(imported, connected, search);
  const importMeeting = useImportMeeting();

  const companyItems: Item[] = companies.rows
    .slice(0, COMPANY_LIMIT)
    .map((row) => ({
      kind: "company",
      id: `company:${sourceKey(row.source, row.source_meeting_id)}`,
      label: row.company,
      row,
    }));
  if (companies.rows.length > COMPANY_LIMIT) {
    companyItems.push({
      kind: "all-companies",
      id: "all-companies",
      label: search ? `See all companies matching “${search}”` : "See all companies",
    });
  }
  const meetingItems: Item[] = meetings.rows.map((row) => ({
    kind: "meeting",
    id: `meeting:${row.key}`,
    label: row.title,
    row,
  }));
  const groups: Group[] = [
    { value: "Companies", items: companyItems },
    { value: "Meetings", items: meetingItems },
  ].filter((group) => group.items.length > 0);

  const searching =
    query.trim() !== search || companies.isFetching || meetings.loading;

  function activate(item: Item) {
    if (importMeeting.isPending) return;
    if (item.kind === "all-companies") {
      const params = new URLSearchParams({ view: "table" });
      if (search) params.set("q", search);
      router.push(`/meetings?${params}`);
      onDone();
      return;
    }
    const meetingId =
      item.kind === "company" ? item.row.meeting_id : item.row.meetingId;
    if (meetingId) {
      router.push(`/meetings/${meetingId}`);
      onDone();
      return;
    }
    const target: ImportTarget =
      item.kind === "company"
        ? {
            source: item.row.source,
            sourceMeetingId: item.row.source_meeting_id,
            title: item.row.title,
            metAt: item.row.met_at,
          }
        : importTarget(item.row);
    importMeeting.mutate(target, { onSuccess: onDone });
  }

  return (
    <Autocomplete.Root
      open
      inline
      items={groups}
      filter={null}
      value={query}
      onValueChange={(value, details) => {
        if (details.reason !== "item-press") setQuery(value);
      }}
      itemToStringValue={(item: Item) => item.label}
      autoHighlight="always"
      keepHighlight
    >
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <Autocomplete.Input
          placeholder="Search companies and meetings"
          aria-label="Search companies and meetings"
          className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
        {searching && (
          <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1 [scroll-padding-block:0.25rem]">
        {groups.length === 0 && !searching && (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            {search
              ? "No companies or meetings match."
              : "No companies or meetings yet."}
          </p>
        )}

        <Autocomplete.List>
          {(group: Group) => (
            <Autocomplete.Group
              key={group.value}
              items={group.items}
              className="not-last:mb-1"
            >
              <Autocomplete.GroupLabel className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                {group.value}
              </Autocomplete.GroupLabel>
              <Autocomplete.Collection>
                {(item: Item) => (
                  <Autocomplete.Item
                    key={item.id}
                    value={item}
                    onClick={() => activate(item)}
                    className="flex cursor-default items-center gap-3 rounded-md px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <ItemBody
                      item={item}
                      pending={(source, id) =>
                        isImporting(importMeeting, source, id)
                      }
                    />
                  </Autocomplete.Item>
                )}
              </Autocomplete.Collection>
            </Autocomplete.Group>
          )}
        </Autocomplete.List>

        {connected.length === 0 && (
          <p className="px-2 py-2 text-xs text-muted-foreground">
            Only meetings already in Splat are searched.{" "}
            <Link
              href="/meetings"
              onClick={onDone}
              className="underline underline-offset-2 hover:text-foreground"
            >
              Sign in to {sourceLabels(MEETING_SOURCES)}
            </Link>{" "}
            to search all of them.
          </p>
        )}
        {meetings.error && (
          <p className="px-2 py-2 text-xs text-muted-foreground">
            {meetings.error}
          </p>
        )}
        <LoadMore
          hasMore={meetings.hasMore}
          loading={meetings.loadingMore}
          onLoad={meetings.loadMore}
        />
      </div>

      <div className="flex items-center gap-3 border-t px-3 py-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          to move
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Enter</Kbd>
          to open
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Esc</Kbd>
          to close
        </span>
      </div>
    </Autocomplete.Root>
  );
}

function ItemBody({
  item,
  pending,
}: {
  item: Item;
  pending: (source: string, id: string) => boolean;
}) {
  if (item.kind === "all-companies") {
    return (
      <>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate text-muted-foreground">{item.label}</span>
      </>
    );
  }

  if (item.kind === "company") {
    const { row } = item;
    return (
      <>
        <Building2 className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block truncate">
            <span className="font-medium">{row.company}</span>
            {row.people.length > 0 && (
              <span className="text-muted-foreground">
                {" "}
                · {row.people.join(", ")}
              </span>
            )}
          </span>
          {row.blurb && (
            <span className="block truncate text-xs text-muted-foreground">
              {row.blurb}
            </span>
          )}
        </span>
        <Trailing
          pending={pending(row.source, row.source_meeting_id)}
          iso={row.met_at}
        />
      </>
    );
  }

  const { row } = item;
  return (
    <>
      <Headphones className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{row.title}</span>
        {row.participants.length > 0 && (
          <span className="block truncate text-xs text-muted-foreground">
            {row.participants.join(", ")}
          </span>
        )}
      </span>
      <Trailing pending={pending(row.source, row.sourceId)} iso={row.at} />
    </>
  );
}

function Trailing({ pending, iso }: { pending: boolean; iso: string }) {
  return (
    <span className="shrink-0 text-xs text-muted-foreground">
      {pending ? (
        <Loader2 className="size-3.5 animate-spin" />
      ) : (
        <MeetingDate iso={iso} dayOnly />
      )}
    </span>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 font-sans text-[0.625rem] font-medium">
      {children}
    </kbd>
  );
}
