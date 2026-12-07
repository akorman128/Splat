import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { INDUSTRIES } from "@/lib/meetings/industries";
import { likePattern, searchTerms } from "@/lib/supabase/like";
import { sourceKey } from "@/lib/meetings/sources";
import {
  COMPANY_COLUMNS,
  COMPANY_PAGE_SIZE,
  type CompanyPage,
} from "@/lib/meetings/profiles";

function sameMeeting(source: string, title: string, at: string): string {
  return `${source}|${Date.parse(at)}|${title}`;
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  if (!(await currentUser())) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const params = request.nextUrl.searchParams;
  const offset = Math.max(
    0,
    Number.parseInt(params.get("offset") ?? "0", 10) || 0,
  );
  const terms = searchTerms(params.get("q") ?? "");
  const industries = params
    .getAll("industry")
    .filter((industry) => (INDUSTRIES as readonly string[]).includes(industry));

  let query = supabase
    .from("meeting_profiles")
    .select(COMPANY_COLUMNS)
    .not("company", "is", null)
    .not("met_at", "is", null);
  for (const term of terms)
    query = query.ilike("search_text", likePattern(term));
  if (industries.length > 0) query = query.overlaps("industries", industries);
  const { data, error } = await query
    .order("met_at", { ascending: false })
    .order("source")
    .order("source_meeting_id")
    .range(offset, offset + COMPANY_PAGE_SIZE - 1);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // A meeting imported before Granola listed notes by public ID is stored
  // under its old UUID, so it is found by title and start time instead.
  const ids = data.map((row) => row.source_meeting_id);
  const times = data.flatMap((row) => (row.met_at ? [row.met_at] : []));
  const { data: imported } = data.length
    ? await supabase
        .from("meetings")
        .select("id, source, source_meeting_id, title, met_at")
        .or(
          `source_meeting_id.in.(${ids.join(",")}),met_at.in.(${times.map((t) => `"${t}"`).join(",")})`,
        )
    : { data: [] };
  const byId = new Map(
    (imported ?? []).map((m) => [sourceKey(m.source, m.source_meeting_id), m.id]),
  );
  const byTime = new Map(
    (imported ?? []).map((m) => [
      sameMeeting(m.source, m.title, m.met_at),
      m.id,
    ]),
  );

  const page: CompanyPage = {
    rows: data.map((row) => ({
      ...row,
      company: row.company!,
      met_at: row.met_at!,
      meeting_id:
        byId.get(sourceKey(row.source, row.source_meeting_id)) ??
        (row.title
          ? byTime.get(sameMeeting(row.source, row.title, row.met_at!))
          : null) ??
        null,
    })),
    nextOffset:
      data.length === COMPANY_PAGE_SIZE ? offset + COMPANY_PAGE_SIZE : null,
  };
  return NextResponse.json(page);
}
