-- Meeting profiles: the company behind each Granola meeting, for the meetings
-- table.
--
-- Keyed by the Granola meeting rather than by meetings.id, because a meeting
-- is profiled from Granola's notes whether or not its transcript was imported.
-- company, people, blurb and industries are written by a model reading those
-- notes; profiled_at is null until it has, which is the case for a row that
-- exists only because notes were written first. source_updated_at is
-- Granola's updated_at for the note that was read, so a note Granola rewrites
-- later is read again. notes is the user's own and no profiling touches it.

create table public.meeting_profiles (
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  granola_meeting_id text not null,
  company text,
  people text[] not null default '{}',
  blurb text,
  industries text[] not null default '{}',
  notes text not null default '' check (char_length(notes) <= 10000),
  source_updated_at timestamptz,
  profiled_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, granola_meeting_id)
);

alter table public.meeting_profiles enable row level security;

create policy "meeting_profiles_all_own" on public.meeting_profiles
  for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
