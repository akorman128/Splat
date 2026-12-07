import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/supabase/dal";
import { encryptSecret } from "@/lib/crypto";
import { SOURCES } from "@/lib/meetings/connections";
import type { McpServer } from "@/lib/meetings/mcp";
import { SOURCE_LABELS, isMeetingSource } from "@/lib/meetings/sources";
import {
  SIGNIN_MAX_AGE_SECONDS,
  safeReturnTo,
  signinCookie,
  withSourceError,
} from "@/lib/meetings/signin";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/sources/[source]/connect">,
) {
  const { source } = await ctx.params;
  if (!isMeetingSource(source)) {
    return NextResponse.json({ error: "Unknown source" }, { status: 404 });
  }
  if (!(await currentUser())) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const returnTo = safeReturnTo(request.nextUrl.searchParams.get("returnTo"));
  const redirectUrl = new URL(
    `/api/sources/${source}/callback`,
    request.url,
  ).toString();

  let started: Awaited<ReturnType<McpServer["beginSignIn"]>>;
  try {
    started = await SOURCES[source].server.beginSignIn(redirectUrl, returnTo);
  } catch (err) {
    return NextResponse.redirect(
      withSourceError(
        source,
        returnTo,
        request.url,
        err instanceof Error
          ? err.message
          : `Could not start the ${SOURCE_LABELS[source]} sign-in.`,
      ),
    );
  }

  const cookie = signinCookie(source);
  const response = NextResponse.redirect(started.url);
  response.cookies.set(
    cookie.name,
    encryptSecret(JSON.stringify(started.pending)),
    {
      httpOnly: true,
      secure: request.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: cookie.path,
      maxAge: SIGNIN_MAX_AGE_SECONDS,
    },
  );
  return response;
}
