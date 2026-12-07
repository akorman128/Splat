"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  MEETING_TABS,
  asMeetingTab,
  sourceNoteUrl,
  type MeetingTab,
} from "@/lib/meetings/paths";
import type { SourceMeetingNotes } from "@/lib/meetings/source-api";
import { sourceLabel } from "@/lib/meetings/sources";
import { MeetingDate } from "./MeetingDate";
import { MeetingNotes, useMeetingNotes } from "./MeetingNotes";

export function useMeetingTab(): MeetingTab {
  return asMeetingTab(useSearchParams().get("tab"));
}

export function MeetingFrame({
  source,
  sourceMeetingId,
  title,
  metAt,
  people,
  hasTranscript = false,
  initialNotes,
  actions,
  notice,
  footer,
  children,
}: {
  source: string;
  sourceMeetingId: string;
  title: string | null;
  metAt: string | null;
  people: string[];
  hasTranscript?: boolean;
  initialNotes?: SourceMeetingNotes;
  actions?: React.ReactNode;
  notice?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const tab = useMeetingTab();
  const fallback = useMeetingNotes(source, sourceMeetingId, {
    enabled: title === null,
    initialData: initialNotes,
  }).data;
  const shownTitle = title ?? fallback?.title;
  const shownMetAt = metAt ?? fallback?.metAt;

  function showTab(next: MeetingTab) {
    const search = new URLSearchParams(window.location.search);
    if (next === "transcript") search.set("tab", next);
    else search.delete("tab");
    const query = search.toString();
    window.history.replaceState(
      null,
      "",
      query ? `?${query}` : window.location.pathname,
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-6 pt-12 pb-6">
        <div className="mx-auto w-full max-w-2xl space-y-6">
          <div className="space-y-3">
            <Link
              href="/meetings"
              className="inline-flex items-center gap-1 rounded-sm text-xs text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ArrowLeft className="size-3.5" />
              Meetings
            </Link>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <h1 className="text-2xl font-semibold tracking-tight">
                  {shownTitle ?? " "}
                </h1>
                <p className="text-sm text-muted-foreground">
                  {shownMetAt && <MeetingDate iso={shownMetAt} />}
                  {shownMetAt && people.length > 0 && " · "}
                  {people.join(", ")}
                </p>
              </div>
              <div className="flex items-center">
                <a
                  href={sourceNoteUrl(source, sourceMeetingId)}
                  target="_blank"
                  rel="noreferrer"
                  title={`Open in ${sourceLabel(source)}`}
                  className={buttonVariants({
                    variant: "ghost",
                    size: "icon-sm",
                  })}
                >
                  <ExternalLink />
                  <span className="sr-only">
                    Open in {sourceLabel(source)}
                  </span>
                </a>
                {actions}
              </div>
            </div>
            {notice}
          </div>

          <nav
            aria-label="Meeting view"
            className="flex w-fit rounded-lg border bg-muted/40 p-0.5 text-sm"
          >
            {MEETING_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-current={tab === t.id ? "page" : undefined}
                onClick={() => showTab(t.id)}
                className={cn(
                  "rounded-md px-3 py-1 font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  tab === t.id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </nav>

          {tab === "notes" ? (
            <MeetingNotes
              source={source}
              sourceMeetingId={sourceMeetingId}
              initialNotes={initialNotes}
              onShowTranscript={
                hasTranscript ? () => showTab("transcript") : undefined
              }
            />
          ) : (
            children
          )}
        </div>
      </div>
      {footer}
    </div>
  );
}
