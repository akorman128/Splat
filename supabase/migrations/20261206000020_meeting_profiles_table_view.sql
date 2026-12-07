-- The meetings table pages and searches profiles in the database rather than
-- in the browser, so a profile carries the meeting's own title and start time,
-- and a lower-cased search_text that a trigger keeps in step with every column
-- search covers. A trigger rather than a generated column because
-- array_to_string is not immutable.

alter table public.meeting_profiles
  add column title text,
  add column met_at timestamptz,
  add column search_text text not null default '';

create function public.meeting_profiles_search_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search_text := lower(concat_ws(' ',
    new.company,
    array_to_string(new.people, ' '),
    new.blurb,
    array_to_string(new.industries, ' '),
    new.notes,
    new.title
  ));
  return new;
end;
$$;

create trigger meeting_profiles_search_text
  before insert or update on public.meeting_profiles
  for each row execute function public.meeting_profiles_search_text();

update public.meeting_profiles set notes = notes;

create index meeting_profiles_user_met_at_idx
  on public.meeting_profiles (user_id, met_at desc)
  where company is not null;
