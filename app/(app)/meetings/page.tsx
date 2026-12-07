import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { GranolaConnection } from "@/components/meetings/GranolaConnection";
import { MeetingsList } from "@/components/meetings/MeetingsList";
import { MeetingsTable } from "@/components/meetings/MeetingsTable";
import { INDUSTRIES } from "@/lib/meetings/industries";
import { PROFILE_STATUS_COLUMNS } from "@/lib/meetings/profiles";
import { cn } from "@/lib/utils";

const VIEWS = [
  { id: "list", label: "List", href: "/meetings" },
  { id: "table", label: "Table", href: "/meetings?view=table" },
] as const;

export default async function MeetingsPage(props: PageProps<"/meetings">) {
  const { granola_error, view: viewParam } = await props.searchParams;
  const view = viewParam === "table" ? "table" : "list";

  const supabase = await createClient();
  const [{ data: imported }, { data: granola }, { data: profiles }] =
    await Promise.all([
      supabase
        .from("meetings")
        .select("id, title, met_at, granola_meeting_id")
        .order("met_at", { ascending: false }),
      supabase.from("granola_connections").select("email").maybeSingle(),
      view === "table"
        ? supabase
            .from("meeting_profiles")
            .select(`${PROFILE_STATUS_COLUMNS}, company, industries`)
        : Promise.resolve({ data: [] }),
    ]);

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
                ? "Every company you've met in Granola, read from its notes. Open a row to listen back to the meeting."
                : "Import a transcript from Granola and listen back to it, read aloud through your OpenRouter key."}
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

        {!granola && (
          <GranolaConnection
            connected={false}
            email={null}
            error={typeof granola_error === "string" ? granola_error : null}
            returnTo={view === "table" ? "/meetings?view=table" : "/meetings"}
          />
        )}

        {view === "table" ? (
          <MeetingsTable
            imported={imported ?? []}
            statuses={(profiles ?? []).map((p) => ({
              granola_meeting_id: p.granola_meeting_id,
              profiled_at: p.profiled_at,
              source_updated_at: p.source_updated_at,
              met_at: p.met_at,
            }))}
            industries={industries}
            connected={granola !== null}
          />
        ) : (
          <MeetingsList
            imported={imported ?? []}
            connected={granola !== null}
          />
        )}
      </div>
    </div>
  );
}
