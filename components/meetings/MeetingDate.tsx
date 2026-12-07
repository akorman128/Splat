"use client";

const WITH_TIME: Intl.DateTimeFormatOptions = {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
};

const DAY_ONLY: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  year: "numeric",
};

export function MeetingDate({
  iso,
  dayOnly = false,
}: {
  iso: string;
  dayOnly?: boolean;
}) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {new Date(iso).toLocaleString(undefined, dayOnly ? DAY_ONLY : WITH_TIME)}
    </time>
  );
}
