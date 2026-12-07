import "server-only";
import type { MeetingSource } from "./sources";

export const SIGNIN_MAX_AGE_SECONDS = 600;

export function signinCookie(source: MeetingSource) {
  return { name: `${source}_signin`, path: `/api/sources/${source}` };
}

export function safeReturnTo(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return "/meetings";
  }
  if (value.includes("\\")) return "/meetings";
  return value;
}

export function withSourceError(
  source: MeetingSource,
  returnTo: string,
  base: string,
  message: string,
): URL {
  const url = new URL(returnTo, base);
  url.searchParams.set(`${source}_error`, message);
  return url;
}
