import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { sourceConnection } from "@/lib/meetings/connections";
import { isMeetingSource } from "@/lib/meetings/sources";

export async function DELETE(
  _request: Request,
  ctx: RouteContext<"/api/sources/[source]/connection">,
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

  const connection = await sourceConnection(supabase, user.id, source);
  if (connection.ok && connection.api.signOut) {
    await connection.api.signOut(connection.access.session).catch((err) =>
      console.warn(
        `[${source}] sign_out failed: ${err instanceof Error ? err.message : String(err)}`,
      ),
    );
  }

  const { error } = await supabase
    .from("meeting_connections")
    .delete()
    .eq("user_id", user.id)
    .eq("source", source);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
