-- Circleback joins Granola as a place meetings are imported from.
--
-- A meeting is now named by its source and that source's own ID, so the
-- Granola-only column is renamed rather than joined by a second one, and the
-- sign-ins live in one table with a row per source. source has no default:
-- every writer says where a meeting came from.

alter table public.granola_connections rename to meeting_connections;
alter policy "granola_connections_all_own" on public.meeting_connections
  rename to "meeting_connections_all_own";
alter table public.meeting_connections
  add column source text not null default 'granola'
    check (source in ('granola', 'circleback'));
alter table public.meeting_connections alter column source drop default;
alter table public.meeting_connections drop constraint granola_connections_pkey;
alter table public.meeting_connections add primary key (user_id, source);

alter table public.meetings rename column granola_meeting_id to source_meeting_id;
alter table public.meetings
  add column source text not null default 'granola'
    check (source in ('granola', 'circleback'));
alter table public.meetings alter column source drop default;
alter table public.meetings
  drop constraint meetings_user_id_granola_meeting_id_key;
alter table public.meetings
  add constraint meetings_user_id_source_meeting_key
    unique (user_id, source, source_meeting_id);

alter table public.meeting_profiles
  rename column granola_meeting_id to source_meeting_id;
alter table public.meeting_profiles
  add column source text not null default 'granola'
    check (source in ('granola', 'circleback'));
alter table public.meeting_profiles alter column source drop default;
alter table public.meeting_profiles drop constraint meeting_profiles_pkey;
alter table public.meeting_profiles
  add primary key (user_id, source, source_meeting_id);
