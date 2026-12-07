import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { INDUSTRIES } from "@/lib/meetings/industries";
import { likePattern, searchTerms } from "@/lib/supabase/like";
import {
  COMPANY_COLUMNS,
  COMPANY_PAGE_SIZE,
  type CompanyPage,
} from "@/lib/meetings/profiles";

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

  const page: CompanyPage = {
    rows: data.map((row) => ({
      ...row,
      company: row.company!,
      met_at: row.met_at!,
    })),
    nextOffset:
      data.length === COMPANY_PAGE_SIZE ? offset + COMPANY_PAGE_SIZE : null,
  };
  return NextResponse.json(page);
}
