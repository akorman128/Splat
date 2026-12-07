import { createClient } from "@/lib/supabase/server";
import { GranolaConnection } from "@/components/meetings/GranolaConnection";
import { MeetingsTable } from "@/components/meetings/MeetingsTable";
import { INDUSTRIES } from "@/lib/meetings/industries";
import { PROFILE_STATUS_COLUMNS } from "@/lib/meetings/profiles";

export default async function MeetingsPage(props: PageProps<"/meetings">) {
  const { granola_error } = await props.searchParams;

  const supabase = await createClient();
  const [{ data: granola }, { data: profiles }] = await Promise.all([
    supabase.from("granola_connections").select("email").maybeSingle(),
    supabase
      .from("meeting_profiles")
      .select(`${PROFILE_STATUS_COLUMNS}, company, industries`),
  ]);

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
            Every company you&apos;ve met in Granola, read from its notes. Open
            a row to read its notes or listen back to it.
          </p>
        </div>

        {!granola && (
          <GranolaConnection
            connected={false}
            email={null}
            error={typeof granola_error === "string" ? granola_error : null}
            returnTo="/meetings"
          />
        )}

        <MeetingsTable
          statuses={(profiles ?? []).map((p) => ({
            granola_meeting_id: p.granola_meeting_id,
            profiled_at: p.profiled_at,
            source_updated_at: p.source_updated_at,
            met_at: p.met_at,
          }))}
          industries={industries}
          connected={granola !== null}
        />
      </div>
    </div>
  );
}
