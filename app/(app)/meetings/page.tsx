import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { SourceConnection } from "@/components/meetings/SourceConnection";
import { MeetingsTable } from "@/components/meetings/MeetingsTable";
import { INDUSTRIES } from "@/lib/meetings/industries";
import { PROFILE_STATUS_COLUMNS } from "@/lib/meetings/profiles";
import {
  MEETING_SOURCES,
  connectedSources,
  sourceLabels,
} from "@/lib/meetings/sources";

export default async function MeetingsPage(props: PageProps<"/meetings">) {
  const searchParams = await props.searchParams;

  const supabase = await createClient();
  const [{ data: connections }, { data: profiles }] = await Promise.all([
    supabase.from("meeting_connections").select("source"),
    supabase
      .from("meeting_profiles")
      .select(`${PROFILE_STATUS_COLUMNS}, company, industries`),
  ]);

  const connected = connectedSources(connections);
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
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Meetings</h1>
          <p className="text-sm text-muted-foreground">
            Every company you&apos;ve met in {sourceLabels(connected, "and")},
            read from its notes. Open a row to read its notes or listen back to
            it.
          </p>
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
              returnTo="/meetings"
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
            to read its meetings here.
          </p>
        )}

        <MeetingsTable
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
      </div>
    </div>
  );
}
