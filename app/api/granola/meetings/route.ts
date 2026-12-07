import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { listGranolaMeetings } from "@/lib/meetings/granola";
import { granolaConnection, granolaFailure } from "@/lib/meetings/keys";

const MAX_QUERY_LENGTH = 500;

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const params = request.nextUrl.searchParams;
  const cursor = params.get("cursor");
  const query = params.get("q")?.trim().slice(0, MAX_QUERY_LENGTH) || null;

  const connection = await granolaConnection(supabase, user.id);
  if (!connection.ok) {
    return NextResponse.json(
      { error: connection.error },
      { status: connection.status },
    );
  }

  try {
    return NextResponse.json(
      await listGranolaMeetings(connection.session, connection.save, {
        cursor,
        query,
      }),
    );
  } catch (err) {
    return granolaFailure(err, connection);
  }
}
