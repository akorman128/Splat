import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { currentUser } from "@/lib/supabase/dal";
import { decryptSecret } from "@/lib/crypto";
import type { PendingSignIn } from "@/lib/meetings/mcp";
import { SOURCES, saveSourceSession } from "@/lib/meetings/connections";
import { SOURCE_LABELS, isMeetingSource } from "@/lib/meetings/sources";
import { signinCookie, withSourceError } from "@/lib/meetings/signin";

function readPending(value: string | undefined): PendingSignIn | null {
  if (!value) return null;
  try {
    return JSON.parse(decryptSecret(value)) as PendingSignIn;
  } catch {
    return null;
  }
}

function sameState(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/sources/[source]/callback">,
) {
  const { source } = await ctx.params;
  if (!isMeetingSource(source)) {
    return NextResponse.json({ error: "Unknown source" }, { status: 404 });
  }
  const user = await currentUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const label = SOURCE_LABELS[source];
  const cookie = signinCookie(source);
  const pending = readPending(request.cookies.get(cookie.name)?.value);
  const params = request.nextUrl.searchParams;
  const returnTo = pending?.returnTo ?? "/meetings";

  const finish = (url: URL) => {
    const response = NextResponse.redirect(url);
    response.cookies.delete(cookie);
    return response;
  };
  const fail = (message: string) =>
    finish(withSourceError(source, returnTo, request.url, message));

  if (!pending) {
    return fail(`The ${label} sign-in expired. Try connecting again.`);
  }
  if (params.get("error")) {
    return fail(
      params.get("error") === "access_denied"
        ? `${label} access was not granted.`
        : `${label} sign-in failed: ${params.get("error_description") ?? params.get("error")}`,
    );
  }
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state || !sameState(state, pending.state)) {
    return fail(`The ${label} sign-in could not be verified. Try again.`);
  }

  const supabase = await createClient();
  const api = SOURCES[source];
  try {
    const session = await api.server.finishSignIn(pending, code);
    const email = await api.email(session).catch(() => null);
    await saveSourceSession(supabase, user.id, source, session, email);
  } catch (err) {
    return fail(
      err instanceof Error ? err.message : `Could not finish the ${label} sign-in.`,
    );
  }

  return finish(new URL(returnTo, request.url));
}
