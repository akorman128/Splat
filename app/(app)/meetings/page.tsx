import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { SourceConnection } from "@/components/meetings/SourceConnection";
import { MeetingsList } from "@/components/meetings/MeetingsList";
import { MeetingsTable } from "@/components/meetings/MeetingsTable";
import { INDUSTRIES } from "@/lib/meetings/industries";
import { PROFILE_STATUS_COLUMNS } from "@/lib/meetings/profiles";
import {
  MEETING_SOURCES,
  connectedSources,
  sourceLabels,
} from "@/lib/meetings/sources";
import { cn } from "@/lib/utils";

const VIEWS = [
  { id: "list", label: "List", href: "/meetings" },
  { id: "table", label: "Table", href: "/meetings?view=table" },
] as const;

export default async function MeetingsPage(props: PageProps<"/meetings">) {
  const searchParams = await props.searchParams;
  const viewParam = searchParams.view;
  const view = viewParam === "table" ? "table" : "list";

  const supabase = await createClient();
  const [{ data: imported }, { data: connections }, { data: profiles }] =
    await Promise.all([
      supabase
        .from("meetings")
        .select("id, title, met_at, source, source_meeting_id")
        .order("met_at", { ascending: false }),
      supabase.from("meeting_connections").select("source"),
      view === "table"
        ? supabase
            .from("meeting_profiles")
            .select(`${PROFILE_STATUS_COLUMNS}, company, industries`)
        : Promise.resolve({ data: [] }),
    ]);

  const connected = connectedSources(connections);

  const returnTo = view === "table" ? "/meetings?view=table" : "/meetings";
  const offered = MEETING_SOURCES.filter(
    (source) =>
      connected.length === 0 ||
      typeof searchParams[`${source}_error`] === "string",
  );
  const unconnected = MEETING_SOURCES.filter(
    (source) => !connected.includes(source) && !offered.includes(source),
  );

  const used = new Set(
    (profiles ?? []).flatMap((p) => (p.company ? p.industries : [])),
  );
  const industries = INDUSTRIES.filter((industry) => used.has(industry));

  return (
    <div className="flex-1 overflow-y-auto px-6 py-12">
      <div
        className={cn(
          "mx-auto w-full space-y-6",
          view === "table" ? "max-w-6xl" : "max-w-2xl",
        )}
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Meetings</h1>
            <p className="text-sm text-muted-foreground">
              {view === "table"
                ? `Every company you've met in ${sourceLabels(connected, "and")}, read from its notes. Open a row to listen back to the meeting.`
                : `Import a transcript from ${sourceLabels(connected)} and listen back to it, read aloud through your OpenRouter key.`}
            </p>
          </div>
          <nav
            aria-label="Meetings view"
            className="flex rounded-lg border bg-muted/40 p-0.5 text-sm"
          >
            {VIEWS.map((v) => (
              <Link
                key={v.id}
                href={v.href}
                aria-current={view === v.id ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1 font-medium transition-colors",
                  view === v.id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v.label}
              </Link>
            ))}
          </nav>
        </div>

        {offered.map((source) => {
          const error = searchParams[`${source}_error`];
          return (
            <SourceConnection
              key={source}
              source={source}
              connected={connected.includes(source)}
              email={null}
              error={typeof error === "string" ? error : null}
              returnTo={returnTo}
            />
          );
        })}
        {unconnected.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Use {sourceLabels(unconnected)} too?{" "}
            <Link
              href="/settings"
              className="underline underline-offset-2 hover:text-foreground"
            >
              Connect it in Settings
            </Link>{" "}
            to list its meetings here.
          </p>
        )}

        {view === "table" ? (
          <MeetingsTable
            imported={imported ?? []}
            statuses={(profiles ?? []).map((p) => ({
              source: p.source,
              source_meeting_id: p.source_meeting_id,
              profiled_at: p.profiled_at,
              source_updated_at: p.source_updated_at,
              met_at: p.met_at,
            }))}
            industries={industries}
            connected={connected}
          />
        ) : (
          <MeetingsList
            imported={imported ?? []}
            connected={connected}
          />
        )}
      </div>
    </div>
  );
}
