import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { sourceConnection, sourceFailure } from "@/lib/meetings/connections";
import { isMeetingSource } from "@/lib/meetings/sources";

const MAX_QUERY_LENGTH = 500;

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/sources/[source]/meetings">,
) {
  const { source } = await ctx.params;
  if (!isMeetingSource(source)) {
    return NextResponse.json({ error: "Unknown source" }, { status: 404 });
  }
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const params = request.nextUrl.searchParams;
  const cursor = params.get("cursor");
  const query = params.get("q")?.trim().slice(0, MAX_QUERY_LENGTH) || null;

  const connection = await sourceConnection(supabase, user.id, source);
  if (!connection.ok) {
    return NextResponse.json(
      { error: connection.error },
      { status: connection.status },
    );
  }

  try {
    return NextResponse.json(
      await connection.api.list(connection.access, { cursor, query }),
    );
  } catch (err) {
    return sourceFailure(err, connection);
  }
}
